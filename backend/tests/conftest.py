import os
import uuid
from decimal import Decimal

os.environ["MESA_DATABASE_URL"] = os.environ.get(
    "MESA_TEST_DATABASE_URL", "postgresql+psycopg://mesa@127.0.0.1:5544/mesa_test"
)
os.environ.setdefault("MESA_SECRET_KEY", "test-secret-key-test-secret-key-test-secret")
# Tests must not depend on whatever a developer has in backend/.env.
os.environ["MESA_SHOW_DEMO_LOGINS"] = "false"
os.environ["MESA_ENVIRONMENT"] = "development"

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.auth.ratelimit import login_limiter
from app.core.config import BASE_DIR, get_settings
from app.core.db import SessionLocal, engine
from app.core.security import hash_password
from app.main import app
from app.models import (
    Category,
    MenuItem,
    ModifierGroup,
    ModifierOption,
    RestaurantSettings,
    Role,
    User,
)

assert "mesa_test" in get_settings().database_url, "Tests must never run against the dev database"

TABLES = (
    "order_item_modifiers, order_items, order_status_history, orders, customers, modifier_options, "
    "modifier_groups, menu_items, categories, business_hours, restaurant_settings, users"
)
ADMIN = ("admin@test.dev", "correct-horse-admin")
KITCHEN = ("kitchen@test.dev", "correct-horse-kitchen")


@pytest.fixture(scope="session", autouse=True)
def _migrate():
    cfg = Config(str(BASE_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BASE_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", get_settings().database_url)
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public"))
    command.upgrade(cfg, "head")
    yield


@pytest.fixture(autouse=True)
def _clean():
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {TABLES} RESTART IDENTITY CASCADE"))
    login_limiter.reset()
    yield


@pytest.fixture
def db():
    with SessionLocal() as session:
        yield session


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def staff(db):
    db.add_all(
        [
            User(
                email=ADMIN[0], full_name="Ada Admin", role=Role.admin, password_hash=hash_password(ADMIN[1])
            ),
            User(
                email=KITCHEN[0],
                full_name="Kit Chen",
                role=Role.kitchen,
                password_hash=hash_password(KITCHEN[1]),
            ),
        ]
    )
    db.commit()


def _login(email: str, password: str) -> TestClient:
    c = TestClient(app, headers={"X-MESA-Client": "web"})
    r = c.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return c


@pytest.fixture
def admin(staff) -> TestClient:
    return _login(*ADMIN)


@pytest.fixture
def kitchen(staff) -> TestClient:
    return _login(*KITCHEN)


@pytest.fixture
def restaurant(db):
    db.add(
        RestaurantSettings(
            id=1,
            name="MESA",
            timezone="America/New_York",
            delivery_fee=Decimal("4.99"),
            minimum_order=Decimal("20.00"),
            tax_rate=Decimal("8.875"),
            accepting_orders=True,
            pickup_enabled=True,
            delivery_enabled=True,
        )
    )
    db.commit()


@pytest.fixture
def menu(db, restaurant) -> dict:
    """A small menu: pizza with a required size and optional extras; a sold-out tart; soup."""
    mains = Category(name="Pizza", slug="pizza", position=0)
    sweets = Category(name="Desserts", slug="desserts", position=1)
    hidden = Category(name="Hidden", slug="hidden", position=2, is_active=False)
    pizza = MenuItem(
        category=mains, name="Margherita", slug="margherita", base_price=Decimal("16.00"), is_featured=True
    )
    size = ModifierGroup(
        name="Size",
        min_select=1,
        max_select=1,
        options=[
            ModifierOption(name='12"', price_delta=Decimal("0"), is_default=True, position=0),
            ModifierOption(name='16"', price_delta=Decimal("7.00"), position=1),
        ],
    )
    extras = ModifierGroup(
        name="Extras",
        min_select=0,
        max_select=2,
        position=1,
        options=[
            ModifierOption(name="Burrata", price_delta=Decimal("5.00"), position=0),
            ModifierOption(name="Chilli", price_delta=Decimal("1.50"), position=1),
            ModifierOption(name="Truffle", price_delta=Decimal("9.00"), position=2, is_available=False),
        ],
    )
    pizza.modifier_groups = [size, extras]
    tart = MenuItem(
        category=sweets, name="Lemon tart", slug="lemon-tart", base_price=Decimal("11.00"), is_available=False
    )
    soup = MenuItem(category=sweets, name="Soup", slug="soup", base_price=Decimal("10.00"))
    secret = MenuItem(category=hidden, name="Secret", slug="secret", base_price=Decimal("5.00"))
    db.add_all([mains, sweets, hidden, pizza, tart, soup, secret])
    db.commit()
    return {
        "pizza": pizza.id,
        "tart": tart.id,
        "soup": soup.id,
        "secret": secret.id,
        "small": size.options[0].id,
        "large": size.options[1].id,
        "burrata": extras.options[0].id,
        "chilli": extras.options[1].id,
        "truffle": extras.options[2].id,
        "pizza_cat": mains.id,
        "sweets_cat": sweets.id,
    }


def idem() -> str:
    return uuid.uuid4().hex


def order_payload(menu: dict, **overrides) -> dict:
    body = {
        "customer": {"full_name": "Grace Hopper", "email": "Grace@Example.com", "phone": "(718) 555-0101"},
        "fulfillment": "pickup",
        "payment_method": "cash",
        "lines": [
            {"menu_item_id": menu["pizza"], "quantity": 2, "option_ids": [menu["large"], menu["burrata"]]}
        ],
        "expected_total": "60.97",
    }
    body.update(overrides)
    return body
