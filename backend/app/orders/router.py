import re
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Header, Query, Response, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import ColumnElement, func, or_, select

from app.core.errors import not_found, unprocessable
from app.deps import DB, AdminUser
from app.models import Fulfillment, Order, OrderItem, OrderStatus, PaymentMethod, PaymentStatus
from app.orders.pricing import quote_cart
from app.orders.schemas import (
    OrderCreatedOut,
    OrderCreateIn,
    OrderPublicOut,
    QuoteIn,
    QuoteOut,
    StatusChangeIn,
    StatusEventOut,
)
from app.orders.service import (
    ORDER_LOAD,
    change_status,
    create_order,
    get_by_token,
    tracking_token_for,
)
from app.restaurant.service import get_settings_row

router = APIRouter(tags=["orders"])
KEY_RE = re.compile(r"^[A-Za-z0-9_-]{16,64}$")


@router.post("/cart/quote", response_model=QuoteOut)
def quote(payload: QuoteIn, db: DB) -> dict:
    q = quote_cart(db, payload.lines, payload.fulfillment, get_settings_row(db))
    db.commit()
    return {**q.__dict__, "lines": [line.__dict__ for line in q.lines], "ok": q.ok}


@router.post(
    "/orders",
    response_model=OrderCreatedOut,
    status_code=201,
    responses={200: {"description": "Replay of an already-created order"}},
)
def place_order(
    payload: OrderCreateIn,
    db: DB,
    response: Response,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key")],
) -> OrderCreatedOut:
    if not KEY_RE.match(idempotency_key):
        raise unprocessable("invalid_idempotency_key", "Idempotency-Key must be 16-64 URL-safe characters")
    order, created = create_order(db, payload, idempotency_key)
    if not created:
        response.status_code = status.HTTP_200_OK
    return OrderCreatedOut(
        reference=order.reference,
        total=order.total,
        status=order.status,
        tracking_token=tracking_token_for(order.reference, idempotency_key),
    )


@router.get("/orders/track/{token}", response_model=OrderPublicOut)
def track(token: str, db: DB, response: Response) -> Order:
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    return get_by_token(db, token)


# ------------------------------------------------------------------ admin


class AdminEventOut(StatusEventOut):
    changed_by_name: str | None


class AdminOrderRow(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    reference: str
    status: OrderStatus
    fulfillment: Fulfillment
    payment_method: PaymentMethod
    payment_status: PaymentStatus
    customer_name: str
    customer_phone: str
    total: Decimal
    item_count: int
    created_at: datetime


class AdminOrderPage(BaseModel):
    items: list[AdminOrderRow]
    total: int
    page: int
    page_size: int


class CustomerSummary(BaseModel):
    id: int
    full_name: str
    email: str
    phone: str
    order_count: int
    lifetime_value: Decimal
    first_order_at: datetime | None
    recent_orders: list[AdminOrderRow]


class AdminOrderOut(OrderPublicOut):
    id: int
    customer_email: str
    customer_phone: str
    delivery_notes: str | None
    tax_rate: Decimal
    updated_at: datetime
    tracking_path: str
    history: list[AdminEventOut]  # type: ignore[assignment]
    customer: CustomerSummary


def _local_bounds(db: DB, d_from: date | None, d_to: date | None) -> tuple[datetime | None, datetime | None]:
    tz = ZoneInfo(get_settings_row(db).timezone)
    start = datetime.combine(d_from, time.min, tz) if d_from else None
    end = datetime.combine(d_to + timedelta(days=1), time.min, tz) if d_to else None
    return start, end


def _row(order: Order, item_count: int) -> AdminOrderRow:
    return AdminOrderRow.model_validate(
        {
            **{c: getattr(order, c) for c in AdminOrderRow.model_fields if c != "item_count"},
            "item_count": item_count,
        }
    )


@router.get("/admin/orders", response_model=AdminOrderPage)
def list_orders(
    db: DB,
    _: AdminUser,
    status_: Annotated[list[OrderStatus] | None, Query(alias="status")] = None,
    fulfillment: Fulfillment | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    q: Annotated[str | None, Query(max_length=80)] = None,
    page: Annotated[int, Query(ge=1, le=10000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 25,
) -> AdminOrderPage:
    filters: list[ColumnElement[bool]] = []
    if status_:
        filters.append(Order.status.in_(status_))
    if fulfillment:
        filters.append(Order.fulfillment == fulfillment)
    start, end = _local_bounds(db, date_from, date_to)
    if start:
        filters.append(Order.created_at >= start)
    if end:
        filters.append(Order.created_at < end)
    if q and q.strip():
        term = q.strip().lstrip("#")
        like = f"%{term}%"
        filters.append(
            or_(
                Order.reference.ilike(like),
                Order.customer_name.ilike(like),
                Order.customer_email.ilike(like),
                Order.customer_phone.ilike(like),
            )
        )

    total = db.scalar(select(func.count()).select_from(Order).where(*filters)) or 0
    count_sq = (
        select(OrderItem.order_id, func.sum(OrderItem.quantity).label("n"))
        .group_by(OrderItem.order_id)
        .subquery()
    )
    rows = db.execute(
        select(Order, func.coalesce(count_sq.c.n, 0))
        .outerjoin(count_sq, count_sq.c.order_id == Order.id)
        .where(*filters)
        .order_by(Order.created_at.desc(), Order.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return AdminOrderPage(
        items=[_row(o, int(n)) for o, n in rows], total=total, page=page, page_size=page_size
    )


def _admin_detail(db: DB, order_id: int) -> AdminOrderOut:
    order = db.scalar(
        select(Order)
        .options(*ORDER_LOAD)
        .where(Order.id == order_id)
        .execution_options(populate_existing=True)
    )
    if order is None:
        raise not_found("Order")
    cust = order.customer
    stats = db.execute(
        select(
            func.count(),
            func.coalesce(func.sum(Order.total).filter(Order.status != OrderStatus.cancelled), 0),
            func.min(Order.created_at),
        ).where(Order.customer_id == cust.id)
    ).one()
    recent = db.execute(
        select(
            Order,
            select(func.coalesce(func.sum(OrderItem.quantity), 0))
            .where(OrderItem.order_id == Order.id)
            .scalar_subquery(),
        )
        .where(Order.customer_id == cust.id, Order.id != order.id)
        .order_by(Order.created_at.desc())
        .limit(5)
    ).all()
    data = OrderPublicOut.model_validate(order).model_dump()
    data["history"] = [
        {
            **StatusEventOut.model_validate(e).model_dump(),
            "changed_by_name": e.changed_by.full_name if e.changed_by else None,
        }
        for e in order.history
    ]
    return AdminOrderOut.model_validate(
        {
            **data,
            "id": order.id,
            "customer_email": order.customer_email,
            "customer_phone": order.customer_phone,
            "delivery_notes": order.delivery_notes,
            "tax_rate": order.tax_rate,
            "updated_at": order.updated_at,
            "tracking_path": f"/track/{tracking_token_for(order.reference, order.idempotency_key)}",
            "customer": {
                "id": cust.id,
                "full_name": cust.full_name,
                "email": cust.email,
                "phone": cust.phone,
                "order_count": stats[0],
                "lifetime_value": stats[1],
                "first_order_at": stats[2],
                "recent_orders": [_row(o, int(n)) for o, n in recent],
            },
        }
    )


@router.get("/admin/orders/{order_id}", response_model=AdminOrderOut)
def admin_order(order_id: int, db: DB, _: AdminUser) -> AdminOrderOut:
    return _admin_detail(db, order_id)


@router.post("/admin/orders/{order_id}/status", response_model=AdminOrderOut)
def admin_change_status(order_id: int, payload: StatusChangeIn, db: DB, user: AdminUser) -> AdminOrderOut:
    change_status(db, order_id, payload.to_status, user, payload.expected_status, payload.note)
    return _admin_detail(db, order_id)
