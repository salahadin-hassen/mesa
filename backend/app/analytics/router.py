from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Query
from pydantic import BaseModel
from sqlalchemy import Date, cast, func, select

from app.deps import DB, AdminUser
from app.models import Fulfillment, Order, OrderItem, OrderStatus
from app.orders.router import AdminOrderRow, _row
from app.restaurant.service import get_settings_row

router = APIRouter(prefix="/admin/analytics", tags=["analytics"])

PENDING = (OrderStatus.new, OrderStatus.preparing, OrderStatus.ready, OrderStatus.out_for_delivery)


class DayPoint(BaseModel):
    date: date
    orders: int
    revenue: Decimal


class PopularItem(BaseModel):
    name: str
    quantity: int
    revenue: Decimal


class PeriodTotals(BaseModel):
    orders: int
    revenue: Decimal
    average_order_value: Decimal
    completed: int
    cancelled: int
    pickup: int
    delivery: int


class Overview(BaseModel):
    days: int
    timezone: str
    currency: str
    period: PeriodTotals
    previous_period: PeriodTotals
    today_orders: int
    today_revenue: Decimal
    pending_orders: int
    lifetime_orders: int
    series: list[DayPoint]
    popular_items: list[PopularItem]
    recent_orders: list[AdminOrderRow]


def _totals(db: DB, start: datetime, end: datetime) -> PeriodTotals:
    live = Order.status != OrderStatus.cancelled
    row = db.execute(
        select(
            func.count(),
            func.coalesce(func.sum(Order.total).filter(live), 0),
            func.count().filter(live),
            func.count().filter(Order.status == OrderStatus.completed),
            func.count().filter(Order.status == OrderStatus.cancelled),
            func.count().filter(Order.fulfillment == Fulfillment.pickup),
            func.count().filter(Order.fulfillment == Fulfillment.delivery),
        ).where(Order.created_at >= start, Order.created_at < end)
    ).one()
    revenue = Decimal(row[1])
    aov = (revenue / row[2]).quantize(Decimal("0.01")) if row[2] else Decimal("0.00")
    return PeriodTotals(
        orders=row[0],
        revenue=revenue,
        average_order_value=aov,
        completed=row[3],
        cancelled=row[4],
        pickup=row[5],
        delivery=row[6],
    )


@router.get("/overview", response_model=Overview)
def overview(db: DB, _: AdminUser, days: Annotated[int, Query(ge=1, le=365)] = 30) -> Overview:
    settings = get_settings_row(db)
    tz = ZoneInfo(settings.timezone)
    today = datetime.now(tz).date()
    first_day = today - timedelta(days=days - 1)
    start = datetime.combine(first_day, time.min, tz)
    end = datetime.combine(today + timedelta(days=1), time.min, tz)
    prev_start = start - timedelta(days=days)
    live = Order.status != OrderStatus.cancelled

    local_day = cast(func.timezone(settings.timezone, Order.created_at), Date)
    by_day = {
        d: (n, Decimal(r))
        for d, n, r in db.execute(
            select(local_day, func.count().filter(live), func.coalesce(func.sum(Order.total).filter(live), 0))
            .where(Order.created_at >= start, Order.created_at < end)
            .group_by(local_day)
        )
    }
    series = [
        DayPoint(date=d, orders=by_day.get(d, (0, 0))[0], revenue=by_day.get(d, (0, Decimal(0)))[1])
        for d in (first_day + timedelta(days=i) for i in range(days))
    ]

    today_start = datetime.combine(today, time.min, tz)
    today_row = db.execute(
        select(func.count().filter(live), func.coalesce(func.sum(Order.total).filter(live), 0)).where(
            Order.created_at >= today_start
        )
    ).one()

    popular = db.execute(
        select(OrderItem.item_name, func.sum(OrderItem.quantity), func.sum(OrderItem.line_total))
        .join(Order)
        .where(Order.created_at >= start, Order.created_at < end, live)
        .group_by(OrderItem.item_name)
        .order_by(func.sum(OrderItem.quantity).desc(), OrderItem.item_name)
        .limit(6)
    ).all()

    count_sq = (
        select(OrderItem.order_id, func.sum(OrderItem.quantity).label("n"))
        .group_by(OrderItem.order_id)
        .subquery()
    )
    recent = db.execute(
        select(Order, func.coalesce(count_sq.c.n, 0))
        .outerjoin(count_sq, count_sq.c.order_id == Order.id)
        .order_by(Order.created_at.desc(), Order.id.desc())
        .limit(8)
    ).all()

    out = Overview(
        days=days,
        timezone=settings.timezone,
        currency=settings.currency,
        period=_totals(db, start, end),
        previous_period=_totals(db, prev_start, start),
        today_orders=today_row[0],
        today_revenue=Decimal(today_row[1]),
        pending_orders=db.scalar(select(func.count()).where(Order.status.in_(PENDING))) or 0,
        lifetime_orders=db.scalar(select(func.count()).select_from(Order)) or 0,
        series=series,
        popular_items=[PopularItem(name=n, quantity=int(q), revenue=Decimal(r)) for n, q, r in popular],
        recent_orders=[_row(o, int(n)) for o, n in recent],
    )
    db.commit()
    return out
