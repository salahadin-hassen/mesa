from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import BusinessHours, RestaurantSettings


def get_settings_row(db: Session) -> RestaurantSettings:
    row = db.get(RestaurantSettings, 1)
    if row is None:
        # An empty database still works: create defaults on first access. ON CONFLICT makes
        # this safe when several first requests arrive at once.
        db.execute(insert(RestaurantSettings).values(id=1, name="MESA").on_conflict_do_nothing())
        row = db.get(RestaurantSettings, 1)
        assert row is not None
    return row


def get_hours(db: Session) -> list[BusinessHours]:
    rows = list(db.scalars(select(BusinessHours).order_by(BusinessHours.weekday)))
    if len(rows) < 7:
        db.execute(
            insert(BusinessHours)
            .values(
                [
                    {"weekday": wd, "is_closed": False, "opens_at": time(11), "closes_at": time(22)}
                    for wd in range(7)
                ]
            )
            .on_conflict_do_nothing(index_elements=["weekday"])
        )
        rows = list(db.scalars(select(BusinessHours).order_by(BusinessHours.weekday)))
    return rows


def _within(now_t: time, opens: time, closes: time) -> bool:
    if opens < closes:
        return opens <= now_t < closes
    return now_t >= opens or now_t < closes  # crosses midnight


def is_open_at(hours: list[BusinessHours], local_now: datetime) -> bool:
    by_day = {h.weekday: h for h in hours}
    today = by_day.get(local_now.weekday())
    t = local_now.time()
    if today and not today.is_closed and today.opens_at and today.closes_at:
        if today.opens_at < today.closes_at:
            if _within(t, today.opens_at, today.closes_at):
                return True
        elif t >= today.opens_at:
            return True
    # Late-night tail of yesterday's overnight shift.
    yesterday = by_day.get((local_now - timedelta(days=1)).weekday())
    return bool(
        yesterday
        and not yesterday.is_closed
        and yesterday.opens_at
        and yesterday.closes_at
        and yesterday.opens_at > yesterday.closes_at
        and t < yesterday.closes_at
    )


def ordering_state(settings: RestaurantSettings, hours: list[BusinessHours]) -> tuple[bool, bool, str | None]:
    """Return (is_open_now, can_order_now, reason_if_not)."""
    local_now = datetime.now(ZoneInfo(settings.timezone))
    open_now = is_open_at(hours, local_now)
    if not settings.accepting_orders:
        return open_now, False, "We're not taking online orders right now."
    if settings.enforce_opening_hours and not open_now:
        return open_now, False, "We're closed at the moment. Online ordering opens with the kitchen."
    return open_now, True, None


def assert_can_order(db: Session) -> RestaurantSettings:
    settings = get_settings_row(db)
    _, can_order, reason = ordering_state(settings, get_hours(db))
    if not can_order:
        raise AppError(409, "not_accepting_orders", reason or "Ordering is unavailable")
    return settings
