from fastapi import APIRouter
from sqlalchemy import select

from app.deps import DB, AdminUser
from app.models import BusinessHours
from app.restaurant.schemas import SettingsIn, SettingsOut
from app.restaurant.service import get_hours, get_settings_row, ordering_state

router = APIRouter(tags=["restaurant"])


def _serialize(db: DB) -> SettingsOut:
    settings = get_settings_row(db)
    hours = get_hours(db)
    open_now, can_order, reason = ordering_state(settings, hours)
    data = {c.name: getattr(settings, c.name) for c in settings.__table__.columns}
    return SettingsOut.model_validate(
        {**data, "hours": hours, "is_open_now": open_now, "can_order_now": can_order, "closed_reason": reason}
    )


@router.get("/restaurant", response_model=SettingsOut)
def public_settings(db: DB) -> SettingsOut:
    out = _serialize(db)
    db.commit()
    return out


@router.put("/admin/restaurant", response_model=SettingsOut)
def update_settings(payload: SettingsIn, db: DB, _: AdminUser) -> SettingsOut:
    settings = get_settings_row(db)
    for field, value in payload.model_dump(exclude={"hours"}).items():
        setattr(settings, field, value)
    existing = {h.weekday: h for h in db.scalars(select(BusinessHours))}
    for h in payload.hours:
        row = existing.get(h.weekday) or BusinessHours(weekday=h.weekday)
        row.is_closed = h.is_closed
        row.opens_at = None if h.is_closed else h.opens_at
        row.closes_at = None if h.is_closed else h.closes_at
        db.add(row)
    db.commit()
    return _serialize(db)
