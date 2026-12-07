import hashlib
import hmac
import json
import secrets
from base64 import urlsafe_b64encode
from datetime import UTC, datetime, timedelta

from fastapi import status
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.core.errors import AppError, conflict, not_found, unprocessable
from app.core.security import hash_token
from app.models import (
    Customer,
    Fulfillment,
    Order,
    OrderItem,
    OrderItemModifier,
    OrderStatus,
    OrderStatusEvent,
    PaymentMethod,
    PaymentStatus,
    Role,
    User,
)
from app.orders.pricing import quote_cart
from app.orders.schemas import OrderCreateIn
from app.restaurant.service import assert_can_order

S = OrderStatus

# Allowed transitions. Delivery orders go ready -> out_for_delivery; pickup goes ready -> completed.
TRANSITIONS: dict[OrderStatus, set[OrderStatus]] = {
    S.new: {S.preparing, S.cancelled},
    S.preparing: {S.ready, S.cancelled},
    S.ready: {S.completed, S.out_for_delivery, S.cancelled},
    S.out_for_delivery: {S.completed, S.cancelled},
    S.completed: set(),
    S.cancelled: set(),
}
KITCHEN_TRANSITIONS = {
    (S.new, S.preparing),
    (S.preparing, S.ready),
    (S.ready, S.completed),
    (S.ready, S.out_for_delivery),
}
ACTIVE_STATUSES = (S.new, S.preparing, S.ready)

ORDER_LOAD = (
    selectinload(Order.items).selectinload(OrderItem.modifiers),
    selectinload(Order.history),
)

REF_ALPHABET = "ACDEFGHJKMNPQRTUVWXY34679"


def _new_reference() -> str:
    return "".join(secrets.choice(REF_ALPHABET) for _ in range(6))


def tracking_token_for(reference: str, idempotency_key: str) -> str:
    """Deterministic, unguessable token: lets an idempotent replay return the same link
    while the database stores only its SHA-256 hash."""
    mac = hmac.new(
        get_settings().secret_key.encode(), f"track:{reference}:{idempotency_key}".encode(), hashlib.sha256
    )
    return urlsafe_b64encode(mac.digest()).decode().rstrip("=")


def fingerprint(payload: OrderCreateIn) -> str:
    canonical = json.dumps(payload.model_dump(mode="json"), sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()


def _replay(db: Session, key: str, fp: str) -> Order | None:
    existing = db.scalar(select(Order).where(Order.idempotency_key == key))
    if existing is None:
        return None
    if existing.request_fingerprint != fp:
        raise conflict(
            "idempotency_mismatch",
            "This checkout was already submitted with different details. Refresh and try again.",
        )
    return existing


def create_order(db: Session, payload: OrderCreateIn, idempotency_key: str) -> tuple[Order, bool]:
    """Create an order in one transaction. Returns (order, created)."""
    fp = fingerprint(payload)
    if (existing := _replay(db, idempotency_key, fp)) is not None:
        return existing, False

    settings = assert_can_order(db)
    quote = quote_cart(db, payload.lines, payload.fulfillment, settings)
    line_errors = [
        {"index": line.index, "code": line.error_code, "message": line.error}
        for line in quote.lines
        if line.error
    ]
    if line_errors:
        raise unprocessable("cart_invalid", "Some items in your bag need attention", line_errors)
    if quote.blocking:
        raise unprocessable("checkout_blocked", quote.blocking[0], quote.blocking)
    if quote.total != payload.expected_total.quantize(quote.total):
        raise conflict(
            "price_changed",
            "Prices changed since you opened checkout. Review the new total.",
            {"total": str(quote.total)},
        )

    c = payload.customer
    email = c.email.lower()
    customer_id = db.execute(
        insert(Customer)
        .values(full_name=c.full_name, email=email, phone=c.phone)
        .on_conflict_do_update(
            index_elements=[Customer.email],
            set_={"full_name": c.full_name, "phone": c.phone, "updated_at": datetime.now(UTC)},
        )
        .returning(Customer.id)
    ).scalar_one()

    eta = (
        settings.delivery_eta_minutes
        if payload.fulfillment == Fulfillment.delivery
        else settings.pickup_eta_minutes
    )
    now = datetime.now(UTC)
    addr = payload.address
    order = Order(
        idempotency_key=idempotency_key,
        request_fingerprint=fp,
        customer_id=customer_id,
        status=S.new,
        fulfillment=payload.fulfillment,
        payment_method=payload.payment_method,
        # Simulated card is "authorised" immediately; cash is collected at hand-off.
        payment_status=PaymentStatus.paid
        if payload.payment_method == PaymentMethod.simulated_card
        else PaymentStatus.unpaid,
        customer_name=c.full_name,
        customer_email=email,
        customer_phone=c.phone,
        delivery_street=addr.street if addr else None,
        delivery_unit=addr.unit if addr else None,
        delivery_city=addr.city if addr else None,
        delivery_postal_code=addr.postal_code if addr else None,
        delivery_notes=addr.notes if addr else None,
        instructions=payload.instructions,
        subtotal=quote.subtotal,
        delivery_fee=quote.delivery_fee,
        tax=quote.tax,
        total=quote.total,
        tax_rate=quote.tax_rate,
        estimated_ready_at=now + timedelta(minutes=eta),
    )
    order.items = [
        OrderItem(
            menu_item_id=line.menu_item_id,
            item_name=line.name,
            base_price=line.base_price,
            unit_price=line.unit_price,
            quantity=line.quantity,
            line_total=line.line_total,
            instructions=line.instructions,
            modifiers=[
                OrderItemModifier(
                    modifier_option_id=m.option_id,
                    group_name=m.group_name,
                    option_name=m.option_name,
                    price_delta=m.price_delta,
                )
                for m in line.modifiers
            ],
        )
        for line in quote.lines
    ]
    order.history = [OrderStatusEvent(from_status=None, to_status=S.new, note="Order placed")]

    for _ in range(5):
        order.reference = _new_reference()
        order.tracking_token_hash = hash_token(tracking_token_for(order.reference, idempotency_key))
        try:
            with db.begin_nested():
                db.add(order)
                db.flush()
            break
        except IntegrityError as exc:
            # The savepoint rollback expunges the pending order; it can be re-added.
            constraint = getattr(getattr(exc.orig, "diag", None), "constraint_name", "") or ""
            if "idempotency" in constraint:
                db.rollback()
                replay = _replay(db, idempotency_key, fp)
                if replay is not None:
                    return replay, False
                raise
            if "reference" not in constraint:
                raise
    else:  # pragma: no cover - 25^6 space makes this practically unreachable
        raise AppError(status.HTTP_503_SERVICE_UNAVAILABLE, "busy", "Try again")
    db.commit()
    return order, True


def get_by_token(db: Session, token: str) -> Order:
    if not token or len(token) > 100:
        raise not_found("Order")
    order = db.scalar(
        select(Order).options(*ORDER_LOAD).where(Order.tracking_token_hash == hash_token(token))
    )
    if order is None:
        raise not_found("Order")
    return order


def change_status(
    db: Session,
    order_id: int,
    to: OrderStatus,
    actor: User,
    expected: OrderStatus | None = None,
    note: str | None = None,
) -> Order:
    # Row lock: two tablets tapping at once cannot both advance the same order.
    order = db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if order is None:
        raise not_found("Order")
    current = order.status
    if expected is not None and current != expected:
        raise conflict(
            "status_changed",
            f"Order {order.reference} is already {current.value.replace('_', ' ')}",
            {"status": current.value},
        )
    if to not in TRANSITIONS[current]:
        raise conflict(
            "invalid_transition",
            f"Cannot move an order from {current.value.replace('_', ' ')} to {to.value.replace('_', ' ')}",
        )
    if to == S.out_for_delivery and order.fulfillment != Fulfillment.delivery:
        raise conflict("invalid_transition", "Pickup orders are completed, not dispatched")
    if (
        (current, to) == (S.ready, S.completed)
        and order.fulfillment == Fulfillment.delivery
        and actor.role == Role.kitchen
    ):
        raise conflict("invalid_transition", "Delivery orders are handed to the driver first")
    if actor.role == Role.kitchen and (current, to) not in KITCHEN_TRANSITIONS:
        raise AppError(status.HTTP_403_FORBIDDEN, "forbidden", "Kitchen staff cannot make this change")

    order.status = to
    if to == S.cancelled:
        order.cancel_reason = note
        if order.payment_status == PaymentStatus.paid:
            order.payment_status = PaymentStatus.voided
    if to == S.completed and order.payment_method == PaymentMethod.cash:
        order.payment_status = PaymentStatus.paid
    db.add(
        OrderStatusEvent(
            order_id=order.id, from_status=current, to_status=to, changed_by_id=actor.id, note=note
        )
    )
    db.commit()
    return db.scalar(
        select(Order)
        .options(*ORDER_LOAD)
        .where(Order.id == order_id)
        .execution_options(populate_existing=True)
    )  # type: ignore[return-value]
