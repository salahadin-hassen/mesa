from datetime import time
from decimal import Decimal
from typing import Self
from zoneinfo import available_timezones

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


class HoursIn(BaseModel):
    weekday: int = Field(ge=0, le=6)
    is_closed: bool = False
    opens_at: time | None = None
    closes_at: time | None = None

    @model_validator(mode="after")
    def check_times(self) -> Self:
        if not self.is_closed:
            if self.opens_at is None or self.closes_at is None:
                raise ValueError("Open days need an opening and closing time")
            if self.opens_at == self.closes_at:
                raise ValueError("Opening and closing time cannot be the same")
        return self


class HoursOut(HoursIn):
    model_config = ConfigDict(from_attributes=True)


class SettingsBase(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    tagline: str = Field(default="", max_length=160)
    description: str = Field(default="", max_length=2000)
    street: str = Field(default="", max_length=160)
    city: str = Field(default="", max_length=80)
    postal_code: str = Field(default="", max_length=20)
    phone: str = Field(default="", max_length=40)
    email: EmailStr | str = Field(default="", max_length=254)
    timezone: str = "UTC"
    currency: str = Field(default="USD", pattern=r"^[A-Z]{3}$")
    accepting_orders: bool = True
    enforce_opening_hours: bool = False
    pickup_enabled: bool = True
    delivery_enabled: bool = True
    delivery_fee: Decimal = Field(ge=0, le=1000, decimal_places=2)
    minimum_order: Decimal = Field(ge=0, le=10000, decimal_places=2)
    tax_rate: Decimal = Field(ge=0, lt=50, decimal_places=3)
    pickup_eta_minutes: int = Field(ge=5, le=240)
    delivery_eta_minutes: int = Field(ge=5, le=240)

    @field_validator("timezone")
    @classmethod
    def valid_tz(cls, v: str) -> str:
        if v not in available_timezones():
            raise ValueError("Unknown time zone")
        return v


class SettingsIn(SettingsBase):
    hours: list[HoursIn] = Field(min_length=7, max_length=7)

    @model_validator(mode="after")
    def check(self) -> Self:
        if sorted(h.weekday for h in self.hours) != list(range(7)):
            raise ValueError("Provide hours for each weekday exactly once")
        if not (self.pickup_enabled or self.delivery_enabled):
            raise ValueError("Enable at least one of pickup or delivery")
        return self


class SettingsOut(SettingsBase):
    model_config = ConfigDict(from_attributes=True)

    hours: list[HoursOut]
    is_open_now: bool
    can_order_now: bool
    closed_reason: str | None
