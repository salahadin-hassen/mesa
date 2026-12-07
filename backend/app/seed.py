"""Seed MESA with a realistic restaurant.

    python -m app.seed                 # settings, staff accounts, menu (idempotent)
    python -m app.seed --demo-orders   # also ~30 days of order history + live kitchen tickets
    python -m app.seed --reset ...     # wipe all data first

Staff passwords come from MESA_ADMIN_PASSWORD / MESA_KITCHEN_PASSWORD. Without them the
documented demo passwords are used, which is refused in production unless
MESA_ALLOW_DEMO_PASSWORDS=1 (for a public portfolio demo that shows them on the login page).
"""

import argparse
import os
import random
import secrets
from datetime import UTC, datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import SessionLocal
from app.core.security import hash_password, hash_token
from app.menu.service import slugify
from app.models import (
    BusinessHours,
    Category,
    Customer,
    Fulfillment,
    MenuItem,
    ModifierGroup,
    ModifierOption,
    Order,
    OrderItem,
    OrderItemModifier,
    OrderStatus,
    OrderStatusEvent,
    PaymentMethod,
    PaymentStatus,
    RestaurantSettings,
    Role,
    User,
)
from app.orders.pricing import quote_cart
from app.orders.schemas import CartLineIn
from app.orders.service import _new_reference, tracking_token_for

DEMO_ADMIN = ("admin@mesa.demo", "Rosa Delgado", "mesa-admin-demo")
DEMO_KITCHEN = ("kitchen@mesa.demo", "Theo Marchetti", "mesa-kitchen-demo")

D = Decimal
UNSPLASH = "Photo: Unsplash"

# (group name, min, max, [(option, delta, default)])
PIZZA = [
    ("Size", 1, 1, [('12" — serves one', D("0"), True), ('16" — for the table', D("7"), False)]),
    ("Base", 1, 1, [("Classic sourdough", D("0"), True), ("Gluten-free", D("3"), False)]),
    (
        "Extras",
        0,
        4,
        [
            ("Burrata", D("5"), False),
            ("Extra fior di latte", D("2.50"), False),
            ("Calabrian chilli", D("1.50"), False),
            ("Rocket", D("1.50"), False),
            ("Hot honey", D("1"), False),
        ],
    ),
]
PASTA = [
    ("Portion", 1, 1, [("Regular", D("0"), True), ("Large", D("6"), False)]),
    ("Pasta", 1, 1, [("Fresh egg pasta", D("0"), True), ("Gluten-free", D("2"), False)]),
    (
        "Finish with",
        0,
        2,
        [("Parmigiano Reggiano", D("2"), False), ("Burrata", D("5"), False), ("Chilli oil", D("1"), False)],
    ),
]
GRILL_SIDE = (
    "Side",
    1,
    1,
    [
        ("Crushed potatoes", D("0"), True),
        ("Charred broccolini", D("0"), False),
        ("Green salad", D("0"), False),
        ("Rosemary fries", D("1.50"), False),
    ],
)
GRILL_SAUCE = (
    "Sauce",
    0,
    2,
    [("Salsa verde", D("0"), True), ("Garlic aioli", D("0"), False), ("Chimichurri", D("1"), False)],
)
PROTEIN = (
    "Add protein",
    0,
    1,
    [
        ("Grilled chicken", D("6"), False),
        ("Seared salmon", D("8"), False),
        ("Grilled halloumi", D("5"), False),
    ],
)
DRINK_SIZE = ("Size", 1, 1, [("Regular", D("0"), True), ("Large", D("1.50"), False)])

MENU: list[dict] = [
    {
        "name": "Small plates",
        "description": "To share while the oven does its work.",
        "items": [
            dict(
                key="panzanella",
                name="Panzanella",
                price="13",
                tags=["vegetarian"],
                description="Ripe tomatoes, torn sourdough croutons, red onion, basil and aged red wine vinegar.",
                groups=[("Add", 0, 2, [("Burrata", D("5"), False), ("Anchovies", D("2"), False)])],
            ),
            dict(
                key="tomato-soup",
                name="Roasted tomato soup",
                price="10",
                tags=["vegetarian", "gluten-free"],
                description="Fire-roasted tomatoes and garlic, blended smooth, finished with basil oil.",
                groups=[("On the side", 0, 1, [("Grilled sourdough", D("3"), False)])],
            ),
            dict(
                key="meatballs",
                name="Pork & fennel meatballs",
                price="14",
                description="Braised in tomato sugo, served on little gem leaves with pecorino.",
                groups=[
                    ("Portion", 1, 1, [("Four", D("0"), True), ("Six", D("6"), False)]),
                    ("On the side", 0, 1, [("Grilled sourdough", D("3"), False)]),
                ],
            ),
            dict(
                key="spiedini",
                name="Chicken spiedini",
                price="15",
                tags=["gluten-free"],
                description="Lemon and oregano chicken skewers off the grill with charred peppers and toum.",
                groups=[("Skewers", 1, 1, [("Two", D("0"), True), ("Three", D("6"), False)])],
            ),
        ],
    },
    {
        "name": "Wood-fired pizza",
        "description": "48-hour sourdough, blistered in a 450° oven.",
        "items": [
            dict(
                key="margherita",
                name="Margherita",
                price="16",
                tags=["vegetarian"],
                featured=True,
                description="San Marzano tomato, fior di latte, basil and good olive oil.",
                groups=PIZZA,
            ),
            dict(
                key="salami-piccante",
                name="Salami piccante",
                price="19",
                tags=["spicy"],
                featured=True,
                description="Tomato, mozzarella, spicy salami and oregano.",
                groups=PIZZA,
            ),
            dict(
                key="quattro-formaggi",
                name="Quattro formaggi",
                price="19",
                tags=["vegetarian"],
                description="A white pie of mozzarella, gorgonzola, taleggio and parmesan with rosemary.",
                groups=PIZZA,
            ),
            dict(
                key="verde",
                name="Verde",
                price="18",
                tags=["vegetarian"],
                description="Garlic cream, wilted spinach, ricotta and lemon zest.",
                groups=PIZZA,
            ),
            dict(
                key="smoked-chicken-pizza",
                name="Smoked chicken & red onion",
                price="20",
                description="Smoked chicken, red onion, smoked scamorza and coriander.",
                groups=PIZZA,
            ),
        ],
    },
    {
        "name": "Pasta",
        "description": "Made in house every morning.",
        "items": [
            dict(
                key="pappardelle-ragu",
                name="Pappardelle, beef ragù",
                price="24",
                featured=True,
                description="Wide ribbons with an eight-hour beef shin ragù and parmigiano.",
                groups=PASTA,
            ),
            dict(
                key="prawn-spaghetti",
                name="Prawn spaghetti",
                price="26",
                tags=["spicy"],
                description="Wild prawns, cherry tomatoes, garlic, chilli and parsley.",
                groups=PASTA,
            ),
            dict(
                key="penne-arrabbiata",
                name="Penne arrabbiata",
                price="18",
                tags=["vegan", "spicy"],
                description="Tomato, garlic and plenty of dried chilli.",
                groups=PASTA,
            ),
            dict(
                key="pesto-farfalle",
                name="Farfalle, basil pesto",
                price="19",
                tags=["vegetarian", "contains-nuts"],
                description="Genovese pesto with pine nuts, cherry tomatoes and rocket.",
                groups=PASTA,
            ),
        ],
    },
    {
        "name": "From the grill",
        "description": "Cooked over oak and finished in the oven.",
        "items": [
            dict(
                key="hanger-steak",
                name="Hanger steak",
                price="32",
                tags=["gluten-free"],
                featured=True,
                description="Dry-aged hanger, sliced, with pickled red onion and dressed leaves.",
                groups=[
                    (
                        "Cooked",
                        1,
                        1,
                        [
                            ("Rare", D("0"), False),
                            ("Medium rare", D("0"), True),
                            ("Medium", D("0"), False),
                            ("Medium well", D("0"), False),
                        ],
                    ),
                    GRILL_SIDE,
                    GRILL_SAUCE,
                ],
            ),
            dict(
                key="roast-chicken",
                name="Wood-roasted chicken",
                price="27",
                tags=["gluten-free"],
                description="Brined half chicken roasted in the oven, with its own juices.",
                groups=[GRILL_SIDE, GRILL_SAUCE],
            ),
            dict(
                key="pork-chop",
                name="Grilled pork chop",
                price="29",
                tags=["gluten-free"],
                description="Thick-cut heritage chop with apple mostarda, broccolini and crushed potatoes.",
                groups=[("Cooked", 1, 1, [("Pink", D("0"), True), ("Well done", D("0"), False)])],
            ),
            dict(
                key="salmon",
                name="Salmon, saffron & tomato",
                price="30",
                tags=["gluten-free"],
                description="Seared salmon in a saffron and tomato broth with lemon and herbs.",
                groups=[
                    (
                        "On the side",
                        0,
                        1,
                        [("Grilled sourdough", D("3"), False), ("Steamed rice", D("2"), False)],
                    )
                ],
            ),
        ],
    },
    {
        "name": "Bowls & salads",
        "description": "Lighter plates from the cold section.",
        "items": [
            dict(
                key="grain-bowl",
                name="Market grain bowl",
                price="16",
                tags=["vegan"],
                description="Farro, chickpeas, roasted squash, avocado, radicchio and tahini dressing.",
                groups=[PROTEIN],
            ),
            dict(
                key="green-bowl",
                name="Green bowl, soft egg",
                price="17",
                tags=["vegetarian", "gluten-free"],
                description="Kale, avocado, cucumber, pickled radish, seeds and a jammy egg.",
                groups=[PROTEIN],
            ),
        ],
    },
    {
        "name": "Desserts",
        "description": "Baked here in the afternoon.",
        "items": [
            dict(
                key="tiramisu",
                name="Tiramisu",
                price="11",
                tags=["vegetarian"],
                featured=True,
                description="Espresso-soaked savoiardi, mascarpone cream and bitter cocoa.",
            ),
            dict(
                key="panna-cotta",
                name="Vanilla panna cotta",
                price="10",
                tags=["vegetarian", "gluten-free"],
                description="Set vanilla cream with macerated strawberries.",
            ),
            dict(
                key="lemon-tart",
                name="Lemon meringue tart",
                price="11",
                tags=["vegetarian"],
                available=False,
                description="Sharp lemon curd under torched Italian meringue.",
            ),
            dict(
                key="brownie",
                name="Dark chocolate brownie",
                price="9",
                tags=["vegetarian"],
                description="70% chocolate, sea salt, served warm.",
                groups=[("Add", 0, 1, [("Scoop of fior di latte gelato", D("3"), False)])],
            ),
            dict(
                key="gelato",
                name="Gelato, salted caramel",
                price="8",
                tags=["vegetarian", "gluten-free"],
                description="Our fior di latte gelato with warm salted caramel and a wafer.",
                groups=[("Scoops", 1, 1, [("Two scoops", D("0"), True), ("Three scoops", D("3"), False)])],
            ),
        ],
    },
    {
        "name": "Drinks",
        "description": "Made to order. Alcohol is served in the dining room only.",
        "items": [
            dict(
                key="lemonade",
                name="House lemonade",
                price="5",
                tags=["vegan"],
                description="Fresh lemon, mint and a little cane sugar.",
                groups=[DRINK_SIZE],
            ),
            dict(
                key="strawberry-soda",
                name="Strawberry & lime soda",
                price="6",
                tags=["vegan"],
                description="Strawberry shrub, lime and sparkling water.",
                groups=[DRINK_SIZE],
            ),
            dict(
                key="iced-tea",
                name="Iced black tea",
                price="5",
                tags=["vegan"],
                description="Cold-brewed Assam with lime.",
                groups=[
                    DRINK_SIZE,
                    ("Sweetness", 1, 1, [("Unsweetened", D("0"), True), ("Lightly sweet", D("0"), False)]),
                ],
            ),
            dict(
                key="flat-white",
                name="Flat white",
                price="4.50",
                description="Double ristretto with silky steamed milk.",
                groups=[
                    (
                        "Milk",
                        1,
                        1,
                        [
                            ("Whole milk", D("0"), True),
                            ("Oat", D("0.75"), False),
                            ("Almond", D("0.75"), False),
                        ],
                    ),
                    ("Extra", 0, 1, [("Extra shot", D("1"), False)]),
                ],
            ),
        ],
    },
]


def seed_settings(db: Session) -> None:
    if db.get(RestaurantSettings, 1) is None:
        db.add(
            RestaurantSettings(
                id=1,
                name="MESA",
                tagline="Wood-fired cooking for the whole table.",
                description=(
                    "MESA is a neighbourhood kitchen built around one long table and a wood-fired oven. "
                    "We make pasta every morning, ferment our pizza dough for two days, and cook "
                    "everything else over oak. Order for pickup or delivery, or come and sit with us."
                ),
                street="118 Calder Street",
                city="Brooklyn, NY",
                postal_code="11211",
                phone="(718) 555-0148",
                email="hello@mesa.example",
                timezone="America/New_York",
                currency="USD",
                accepting_orders=True,
                enforce_opening_hours=False,
                pickup_enabled=True,
                delivery_enabled=True,
                delivery_fee=D("4.99"),
                minimum_order=D("20.00"),
                tax_rate=D("8.875"),
                pickup_eta_minutes=20,
                delivery_eta_minutes=45,
            )
        )
    if not db.scalar(select(BusinessHours.id).limit(1)):
        hours = {0: None, 1: (17, 22), 2: (17, 22), 3: (17, 22), 4: (12, 23), 5: (12, 23), 6: (12, 21)}
        for wd, span in hours.items():
            db.add(
                BusinessHours(
                    weekday=wd,
                    is_closed=span is None,
                    opens_at=time(span[0]) if span else None,
                    closes_at=time(span[1]) if span else None,
                )
            )


def _password(env: str, default: str) -> str:
    value = os.environ.get(env)
    if value:
        if len(value) < 10:
            raise SystemExit(f"{env} must be at least 10 characters")
        return value
    if get_settings().is_production and os.environ.get("MESA_ALLOW_DEMO_PASSWORDS") != "1":
        raise SystemExit(f"Set {env} (or MESA_ALLOW_DEMO_PASSWORDS=1 for a public demo)")
    return default


def seed_users(db: Session) -> None:
    for (email, name, default), role, env in (
        (DEMO_ADMIN, Role.admin, "MESA_ADMIN_PASSWORD"),
        (DEMO_KITCHEN, Role.kitchen, "MESA_KITCHEN_PASSWORD"),
    ):
        if db.scalar(select(User).where(User.email == email)) is None:
            db.add(
                User(
                    email=email,
                    full_name=name,
                    role=role,
                    password_hash=hash_password(_password(env, default)),
                )
            )


def seed_menu(db: Session) -> None:
    if db.scalar(select(Category.id).limit(1)):
        return
    for cpos, cat in enumerate(MENU):
        category = Category(
            name=cat["name"], slug=slugify(cat["name"]), description=cat["description"], position=cpos
        )
        db.add(category)
        for ipos, it in enumerate(cat["items"]):
            item = MenuItem(
                category=category,
                name=it["name"],
                slug=slugify(it["name"]),
                description=it["description"],
                base_price=D(it["price"]),
                image_path=f"menu/seed-{it['key']}.webp",
                image_credit=UNSPLASH,
                dietary_tags=it.get("tags", []),
                is_available=it.get("available", True),
                is_featured=it.get("featured", False),
                position=ipos,
            )
            item.modifier_groups = [
                ModifierGroup(
                    name=g,
                    min_select=mn,
                    max_select=mx,
                    position=gpos,
                    options=[
                        ModifierOption(name=o, price_delta=d, is_default=df, position=opos)
                        for opos, (o, d, df) in enumerate(opts)
                    ],
                )
                for gpos, (g, mn, mx, opts) in enumerate(it.get("groups", []))
            ]
            db.add(item)


FIRST = [
    "Amara",
    "Ben",
    "Chloe",
    "Daniel",
    "Elif",
    "Farah",
    "Gabriel",
    "Hana",
    "Isaac",
    "Jonah",
    "Keisha",
    "Leo",
    "Maya",
    "Nikhil",
    "Olivia",
    "Priya",
    "Quinn",
    "Rafael",
    "Sofia",
    "Tomas",
    "Uma",
    "Victor",
    "Wen",
    "Yusuf",
    "Zara",
    "Marcus",
    "Ines",
    "Kofi",
    "Lucia",
    "Sam",
]
LAST = [
    "Okafor",
    "Silva",
    "Nguyen",
    "Cohen",
    "Haddad",
    "Ricci",
    "Moreno",
    "Kowalski",
    "Bauer",
    "Mensah",
    "Tanaka",
    "Park",
    "Rossi",
    "Ali",
    "Brennan",
    "Fischer",
    "Osei",
    "Lindqvist",
]
STREETS = [
    "Berry St",
    "Wythe Ave",
    "Grand St",
    "N 6th St",
    "Kent Ave",
    "Driggs Ave",
    "Bedford Ave",
    "Metropolitan Ave",
    "Havemeyer St",
    "S 4th St",
]
NOTES = [
    None,
    None,
    None,
    "Extra napkins please",
    "Ring the buzzer twice",
    "Leave with the doorman",
    "No cutlery needed",
    "It's a birthday!",
]
ITEM_NOTES = [None] * 8 + ["No onions", "Sauce on the side", "Well done crust", "Nut allergy"]


def _random_lines(rng: random.Random, items: list[MenuItem]) -> list[CartLineIn]:
    weights = [5 if i.is_featured else 2 for i in items]
    chosen: list[MenuItem] = []
    for _ in range(rng.choice([1, 2, 2, 3, 3, 4])):
        pick = rng.choices(items, weights=weights)[0]
        if pick not in chosen:
            chosen.append(pick)
    lines = []
    for item in chosen:
        option_ids: list[int] = []
        for g in item.modifier_groups:
            opts = [o for o in g.options if o.is_available]
            if g.min_select:
                defaults = [o for o in opts if o.is_default]
                option = defaults[0] if defaults and rng.random() < 0.7 else rng.choice(opts)
                option_ids.append(option.id)
            elif rng.random() < 0.3:
                option_ids.append(rng.choice(opts).id)
        lines.append(
            CartLineIn(
                menu_item_id=item.id,
                quantity=rng.choice([1, 1, 1, 2, 2, 3]),
                option_ids=option_ids,
                instructions=rng.choice(ITEM_NOTES),
            )
        )
    return lines or [
        CartLineIn(
            menu_item_id=items[0].id,
            quantity=1,
            option_ids=[g.options[0].id for g in items[0].modifier_groups if g.min_select],
        )
    ]


def seed_orders(db: Session, days: int = 30) -> int:
    if db.scalar(select(Order.id).limit(1)):
        return 0
    rng = random.Random(20261207)
    settings = db.get(RestaurantSettings, 1)
    assert settings is not None
    tz = ZoneInfo(settings.timezone)
    items = [i for i in db.scalars(select(MenuItem)) if i.is_available]
    staff = db.scalar(select(User).where(User.role == Role.kitchen))
    customers: list[tuple[str, str, str]] = []
    for _ in range(70):
        f, last = rng.choice(FIRST), rng.choice(LAST)
        customers.append(
            (
                f"{f} {last}",
                f"{f}.{last}{rng.randint(1, 99)}@example.com".lower(),
                f"(718) 555-{rng.randint(1000, 9999)}",
            )
        )
    now_local = datetime.now(tz)
    placements: list[datetime] = []
    for back in range(days, -1, -1):
        day = (now_local - timedelta(days=back)).date()
        n = rng.randint(*{0: (2, 5), 4: (12, 18), 5: (14, 20), 6: (10, 15)}.get(day.weekday(), (6, 11)))
        for _ in range(n):
            hour = rng.choices([12, 13, 17, 18, 19, 20, 21], weights=[2, 2, 3, 5, 6, 4, 2])[0]
            placed = datetime.combine(day, time(hour, rng.randint(0, 59)), tz)
            if placed < now_local - timedelta(minutes=45):
                placements.append(placed)
    # A handful of live tickets so the kitchen board has work on it right after seeding.
    placements += [now_local - timedelta(minutes=m) for m in (36, 24, 17, 9, 4, 1)]
    created = 0
    for placed in sorted(placements):
        age = now_local - placed
        name, email, phone = rng.choice(customers)
        fulfillment = Fulfillment.delivery if rng.random() < 0.45 else Fulfillment.pickup
        quote = quote_cart(db, _random_lines(rng, items), fulfillment, settings)
        if fulfillment == Fulfillment.delivery and quote.blocking:
            fulfillment = Fulfillment.pickup
            quote = quote_cart(
                db,
                [
                    CartLineIn(
                        menu_item_id=ln.menu_item_id,
                        quantity=ln.quantity,
                        option_ids=[m.option_id for m in ln.modifiers],
                        instructions=ln.instructions,
                    )
                    for ln in quote.lines
                ],
                fulfillment,
                settings,
            )
        # Status follows from age so today's tickets populate the kitchen board.
        if age < timedelta(minutes=12):
            path = [OrderStatus.new]
        elif age < timedelta(minutes=30):
            path = [OrderStatus.new, OrderStatus.preparing]
        elif age < timedelta(minutes=40):
            path = [OrderStatus.new, OrderStatus.preparing, OrderStatus.ready]
        elif rng.random() < 0.05:
            path = [OrderStatus.new, OrderStatus.cancelled]
        else:
            path = [OrderStatus.new, OrderStatus.preparing, OrderStatus.ready]
            if fulfillment == Fulfillment.delivery:
                path.append(OrderStatus.out_for_delivery)
            path.append(OrderStatus.completed)
        method = PaymentMethod.simulated_card if rng.random() < 0.6 else PaymentMethod.cash
        final = path[-1]
        pay = (
            PaymentStatus.voided
            if final == OrderStatus.cancelled and method == PaymentMethod.simulated_card
            else PaymentStatus.paid
            if method == PaymentMethod.simulated_card or final == OrderStatus.completed
            else PaymentStatus.unpaid
        )

        cust = db.scalar(select(Customer).where(Customer.email == email))
        if cust is None:
            cust = Customer(full_name=name, email=email, phone=phone)
            db.add(cust)
            db.flush()
        key = secrets.token_urlsafe(18)
        ref = _new_reference()
        placed_utc = placed.astimezone(UTC)
        order = Order(
            reference=ref,
            idempotency_key=key,
            tracking_token_hash=hash_token(tracking_token_for(ref, key)),
            request_fingerprint="seed",
            customer_id=cust.id,
            status=final,
            fulfillment=fulfillment,
            payment_method=method,
            payment_status=pay,
            customer_name=name,
            customer_email=email,
            customer_phone=phone,
            delivery_street=f"{rng.randint(10, 480)} {rng.choice(STREETS)}"
            if fulfillment == Fulfillment.delivery
            else None,
            delivery_unit=rng.choice([None, None, "Apt 3R", "Unit 2", "4F"])
            if fulfillment == Fulfillment.delivery
            else None,
            delivery_city="Brooklyn, NY" if fulfillment == Fulfillment.delivery else None,
            delivery_postal_code=rng.choice(["11211", "11249", "11206"])
            if fulfillment == Fulfillment.delivery
            else None,
            instructions=rng.choice(NOTES),
            subtotal=quote.subtotal,
            delivery_fee=quote.delivery_fee,
            tax=quote.tax,
            total=quote.total,
            tax_rate=quote.tax_rate,
            estimated_ready_at=placed_utc
            + timedelta(minutes=45 if fulfillment == Fulfillment.delivery else 20),
            cancel_reason="Customer called to cancel" if final == OrderStatus.cancelled else None,
            created_at=placed_utc,
            updated_at=placed_utc,
        )
        order.items = [
            OrderItem(
                menu_item_id=ln.menu_item_id,
                item_name=ln.name,
                base_price=ln.base_price,
                unit_price=ln.unit_price,
                quantity=ln.quantity,
                line_total=ln.line_total,
                instructions=ln.instructions,
                modifiers=[
                    OrderItemModifier(
                        modifier_option_id=m.option_id,
                        group_name=m.group_name,
                        option_name=m.option_name,
                        price_delta=m.price_delta,
                    )
                    for m in ln.modifiers
                ],
            )
            for ln in quote.lines
        ]
        t = placed_utc
        events = []
        for prev, nxt in zip([None, *path[:-1]], path, strict=True):
            events.append(
                OrderStatusEvent(
                    from_status=prev,
                    to_status=nxt,
                    created_at=t,
                    changed_by_id=staff.id if prev and staff else None,
                    note="Order placed"
                    if prev is None
                    else order.cancel_reason
                    if nxt == OrderStatus.cancelled
                    else None,
                )
            )
            t += timedelta(minutes=rng.randint(4, 16))
        order.history = events
        order.updated_at = events[-1].created_at
        db.add(order)
        created += 1
    return created


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--demo-orders", action="store_true")
    parser.add_argument("--reset", action="store_true")
    args = parser.parse_args()
    with SessionLocal() as db:
        if args.reset:
            db.execute(
                text(
                    "TRUNCATE order_item_modifiers, order_items, order_status_history, orders, customers, "
                    "modifier_options, modifier_groups, menu_items, categories, business_hours, "
                    "restaurant_settings, users RESTART IDENTITY CASCADE"
                )
            )
        seed_settings(db)
        seed_users(db)
        seed_menu(db)
        db.flush()
        n = seed_orders(db) if args.demo_orders else 0
        db.commit()
        print(f"Seeded MESA ({n} demo orders).")


if __name__ == "__main__":
    main()
