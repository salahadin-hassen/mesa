from datetime import UTC, datetime

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import select

from app.deps import DB, StaffUser
from app.models import Order
from app.orders.schemas import OrderPublicOut, StatusChangeIn
from app.orders.service import ACTIVE_STATUSES, ORDER_LOAD, change_status

router = APIRouter(prefix="/kitchen", tags=["kitchen"])


class KitchenOrder(OrderPublicOut):
    id: int


class KitchenBoard(BaseModel):
    server_time: datetime
    orders: list[KitchenOrder]


@router.get("/orders", response_model=KitchenBoard)
def board(db: DB, _: StaffUser) -> dict:
    orders = db.scalars(
        select(Order)
        .options(*ORDER_LOAD)
        .where(Order.status.in_(ACTIVE_STATUSES))
        .order_by(Order.created_at.asc())
        .limit(200)
    ).all()
    return {"server_time": datetime.now(UTC), "orders": orders}


@router.post("/orders/{order_id}/status", response_model=KitchenOrder)
def advance(order_id: int, payload: StatusChangeIn, db: DB, user: StaffUser) -> Order:
    # Role rules live in change_status: kitchen staff may only move orders forward.
    return change_status(db, order_id, payload.to_status, user, payload.expected_status, payload.note)
