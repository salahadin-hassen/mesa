import re
from datetime import datetime
from decimal import Decimal
from typing import Self

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    computed_field,
    field_validator,
    model_validator,
)

from app.models import Fulfillment, OrderStatus, PaymentMethod, PaymentStatus

PHONE_RE = re.compile(r"^\+?[0-9 ()\-.]{7,20}$")


def _clean(v: str | None) -> str | None:
    if v is None:
        return None
    v = v.strip()
    return v or None


class CartLineIn(BaseModel):
    menu_item_id: int = Field(gt=0)
    quantity: int = Field(ge=1, le=50)
    option_ids: list[int] = Field(default_factory=list, max_length=40)
    instructions: str | None = Field(default=None, max_length=300)

    @field_validator("instructions")
    @classmethod
    def strip_instructions(cls, v: str | None) -> str | None:
        return _clean(v)


class QuoteIn(BaseModel):
    fulfillment: Fulfillment = Fulfillment.pickup
    lines: list[CartLineIn] = Field(max_length=60)


class ModifierOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    group_name: str
    option_name: str
    price_delta: Decimal


class QuoteLineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    index: int
    menu_item_id: int
    name: str
    slug: str
    quantity: int
    base_price: Decimal
    unit_price: Decimal
    line_total: Decimal
    modifiers: list[ModifierOut]
    instructions: str | None
    image_path: str | None = Field(exclude=True)
    error_code: str | None
    error: str | None

    @computed_field  # type: ignore[prop-decorator]
    @property
    def image_url(self) -> str | None:
        return f"/media/{self.image_path}" if self.image_path else None


class QuoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    lines: list[QuoteLineOut]
    subtotal: Decimal
    delivery_fee: Decimal
    tax: Decimal
    tax_rate: Decimal
    total: Decimal
    blocking: list[str]
    ok: bool


class CustomerIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(max_length=40)

    @field_validator("full_name")
    @classmethod
    def name_strip(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 2:
            raise ValueError("Enter your name")
        return v

    @field_validator("phone")
    @classmethod
    def phone_ok(cls, v: str) -> str:
        v = v.strip()
        if not PHONE_RE.match(v) or sum(c.isdigit() for c in v) < 7:
            raise ValueError("Enter a valid phone number")
        return v


class AddressIn(BaseModel):
    street: str = Field(min_length=3, max_length=160)
    unit: str | None = Field(default=None, max_length=40)
    city: str = Field(min_length=2, max_length=80)
    postal_code: str = Field(min_length=3, max_length=20)
    notes: str | None = Field(default=None, max_length=300)


class OrderCreateIn(BaseModel):
    customer: CustomerIn
    fulfillment: Fulfillment
    address: AddressIn | None = None
    instructions: str | None = Field(default=None, max_length=500)
    payment_method: PaymentMethod
    lines: list[CartLineIn] = Field(min_length=1, max_length=60)
    # The total the customer saw. If the server's total differs, the order is refused
    # so nobody is charged a price they did not confirm. It is never used for pricing.
    expected_total: Decimal = Field(ge=0)

    @model_validator(mode="after")
    def check(self) -> Self:
        if self.fulfillment == Fulfillment.delivery and self.address is None:
            raise ValueError("A delivery address is required for delivery orders")
        if self.fulfillment == Fulfillment.pickup:
            self.address = None
        self.instructions = _clean(self.instructions)
        return self


class StatusEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    to_status: OrderStatus
    from_status: OrderStatus | None
    note: str | None
    created_at: datetime


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    menu_item_id: int | None
    item_name: str
    unit_price: Decimal
    quantity: int
    line_total: Decimal
    instructions: str | None
    modifiers: list[ModifierOut]


class OrderPublicOut(BaseModel):
    """What the holder of a tracking link may see."""

    model_config = ConfigDict(from_attributes=True)
    reference: str
    status: OrderStatus
    fulfillment: Fulfillment
    payment_method: PaymentMethod
    payment_status: PaymentStatus
    customer_name: str
    delivery_street: str | None
    delivery_unit: str | None
    delivery_city: str | None
    delivery_postal_code: str | None
    instructions: str | None
    subtotal: Decimal
    delivery_fee: Decimal
    tax: Decimal
    total: Decimal
    created_at: datetime
    estimated_ready_at: datetime | None
    cancel_reason: str | None
    items: list[OrderItemOut]
    history: list[StatusEventOut]


class OrderCreatedOut(BaseModel):
    reference: str
    tracking_token: str
    total: Decimal
    status: OrderStatus


class StatusChangeIn(BaseModel):
    to_status: OrderStatus
    expected_status: OrderStatus | None = None
    note: str | None = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def check(self) -> Self:
        self.note = _clean(self.note)
        if self.to_status == OrderStatus.cancelled and not self.note:
            raise ValueError("Give a reason for cancelling")
        return self
