"""Authoritative cart pricing. Client-submitted prices are never read; everything is recomputed."""

from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models import Category, Fulfillment, MenuItem, ModifierGroup, RestaurantSettings
from app.orders.schemas import CartLineIn

CENT = Decimal("0.01")


def money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


@dataclass
class PricedModifier:
    option_id: int
    group_name: str
    option_name: str
    price_delta: Decimal


@dataclass
class PricedLine:
    index: int
    menu_item_id: int
    quantity: int
    instructions: str | None
    name: str = ""
    slug: str = ""
    image_path: str | None = None
    base_price: Decimal = Decimal("0")
    unit_price: Decimal = Decimal("0")
    line_total: Decimal = Decimal("0")
    modifiers: list[PricedModifier] = field(default_factory=list)
    error_code: str | None = None
    error: str | None = None


@dataclass
class Quote:
    lines: list[PricedLine]
    subtotal: Decimal
    delivery_fee: Decimal
    tax: Decimal
    total: Decimal
    tax_rate: Decimal
    blocking: list[str]

    @property
    def ok(self) -> bool:
        return not self.blocking and all(line.error is None for line in self.lines)


def _price_line(index: int, line: CartLineIn, item: MenuItem | None) -> PricedLine:
    out = PricedLine(
        index=index, menu_item_id=line.menu_item_id, quantity=line.quantity, instructions=line.instructions
    )
    if item is None:
        out.error_code, out.error = "item_not_found", "This dish is no longer on the menu"
        return out
    out.name, out.slug, out.image_path, out.base_price = (
        item.name,
        item.slug,
        item.image_path,
        item.base_price,
    )
    if not item.is_available or not item.category.is_active:
        out.error_code, out.error = "item_unavailable", f"{item.name} is sold out right now"
        return out

    options = {o.id: (g, o) for g in item.modifier_groups for o in g.options}
    if len(set(line.option_ids)) != len(line.option_ids):
        out.error_code, out.error = "invalid_modifier", "The same option was chosen twice"
        return out
    chosen_by_group: dict[int, int] = {}
    for oid in line.option_ids:
        found = options.get(oid)
        if found is None:
            out.error_code, out.error = "invalid_modifier", f"An option for {item.name} is no longer offered"
            return out
        group, option = found
        if not option.is_available:
            out.error_code, out.error = "option_unavailable", f"{option.name} is unavailable right now"
            return out
        chosen_by_group[group.id] = chosen_by_group.get(group.id, 0) + 1
        out.modifiers.append(PricedModifier(option.id, group.name, option.name, option.price_delta))
    for group in item.modifier_groups:
        n = chosen_by_group.get(group.id, 0)
        if n < group.min_select:
            out.error_code, out.error = "invalid_modifier", f"Choose {group.name.lower()} for {item.name}"
            return out
        if n > group.max_select:
            out.error_code = "invalid_modifier"
            out.error = f"Choose at most {group.max_select} for {group.name.lower()}"
            return out

    out.unit_price = money(item.base_price + sum((m.price_delta for m in out.modifiers), Decimal("0")))
    out.line_total = money(out.unit_price * line.quantity)
    return out


def quote_cart(
    db: Session, lines: list[CartLineIn], fulfillment: Fulfillment, settings: RestaurantSettings
) -> Quote:
    ids = {line.menu_item_id for line in lines}
    items = {
        it.id: it
        for it in db.scalars(
            select(MenuItem)
            .options(
                selectinload(MenuItem.modifier_groups).selectinload(ModifierGroup.options),
                selectinload(MenuItem.category).load_only(Category.is_active),
            )
            .where(MenuItem.id.in_(ids))
        )
    }
    priced = [_price_line(i, line, items.get(line.menu_item_id)) for i, line in enumerate(lines)]
    subtotal = money(sum((p.line_total for p in priced if p.error is None), Decimal("0")))

    blocking: list[str] = []
    if fulfillment == Fulfillment.delivery:
        if not settings.delivery_enabled:
            blocking.append("Delivery is unavailable right now. Choose pickup.")
        delivery_fee = money(settings.delivery_fee)
        if subtotal < settings.minimum_order:
            blocking.append(
                f"Delivery orders start at {settings.minimum_order:.2f}. "
                f"Add {money(settings.minimum_order - subtotal):.2f} more or choose pickup."
            )
    else:
        if not settings.pickup_enabled:
            blocking.append("Pickup is unavailable right now. Choose delivery.")
        delivery_fee = Decimal("0.00")

    tax = money(subtotal * settings.tax_rate / Decimal(100))
    return Quote(
        lines=priced,
        subtotal=subtotal,
        delivery_fee=delivery_fee,
        tax=tax,
        total=money(subtotal + delivery_fee + tax),
        tax_rate=settings.tax_rate,
        blocking=blocking,
    )
