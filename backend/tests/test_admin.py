import io
from decimal import Decimal

from PIL import Image

from app.core.config import get_settings
from tests.conftest import idem, order_payload

ITEM = {
    "category_id": None,
    "name": "Clam pizza",
    "description": "Littlenecks, garlic, pecorino.",
    "base_price": "24.00",
    "dietary_tags": [],
    "modifier_groups": [
        {
            "name": "Size",
            "min_select": 1,
            "max_select": 1,
            "options": [
                {"name": '12"', "price_delta": "0", "is_default": True},
                {"name": '16"', "price_delta": "8"},
            ],
        },
        {
            "name": "Extras",
            "min_select": 0,
            "max_select": 2,
            "options": [{"name": "Lemon", "price_delta": "0"}, {"name": "Chilli", "price_delta": "1.25"}],
        },
    ],
}


def _png() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (40, 30), (200, 80, 40)).save(buf, "PNG")
    return buf.getvalue()


# ------------------------------------------------------------------ menu


def test_public_menu_hides_inactive_categories(client, menu):
    cats = client.get("/api/menu").json()["categories"]
    assert [c["name"] for c in cats] == ["Pizza", "Desserts"]
    tart = next(i for i in cats[1]["items"] if i["slug"] == "lemon-tart")
    assert tart["is_available"] is False  # unavailable items stay visible, marked sold out
    assert client.get("/api/menu/items/secret").status_code == 404
    assert client.get("/api/menu/items/margherita").json()["modifier_groups"][0]["name"] == "Size"


def test_menu_works_on_empty_database(client):
    assert client.get("/api/menu").json() == {"categories": []}
    r = client.get("/api/restaurant").json()
    assert r["name"] == "MESA" and len(r["hours"]) == 7


def test_category_crud(admin, menu):
    r = admin.post("/api/admin/menu/categories", json={"name": "Specials", "position": 9})
    assert r.status_code == 201 and r.json()["slug"] == "specials"
    cid = r.json()["id"]
    assert admin.post("/api/admin/menu/categories", json={"name": "Specials"}).json()["slug"] == "specials-2"
    assert (
        admin.patch(f"/api/admin/menu/categories/{cid}", json={"is_active": False}).json()["is_active"]
        is False
    )
    cats = admin.get("/api/admin/menu/categories").json()
    assert next(c for c in cats if c["id"] == menu["pizza_cat"])["item_count"] == 1
    r = admin.delete(f"/api/admin/menu/categories/{menu['pizza_cat']}")
    assert r.status_code == 409 and r.json()["detail"]["code"] == "category_not_empty"
    assert admin.delete(f"/api/admin/menu/categories/{cid}").status_code == 204
    assert admin.post("/api/admin/menu/categories", json={"name": ""}).status_code == 422


def test_item_create_update_keeps_option_ids(admin, client, menu):
    r = admin.post("/api/admin/menu/items", json={**ITEM, "category_id": menu["pizza_cat"]})
    assert r.status_code == 201, r.text
    item = r.json()
    assert item["slug"] == "clam-pizza" and len(item["modifier_groups"]) == 2
    size = item["modifier_groups"][0]
    large_id = size["options"][1]["id"]

    update = {
        **ITEM,
        "category_id": menu["pizza_cat"],
        "base_price": "25.50",
        "is_featured": True,
        "modifier_groups": [
            {
                **ITEM["modifier_groups"][0],
                "id": size["id"],
                "options": [
                    {**o, "id": size["options"][i]["id"]}
                    for i, o in enumerate(ITEM["modifier_groups"][0]["options"])
                ],
            }
        ],
    }
    r = admin.put(f"/api/admin/menu/items/{item['id']}", json=update)
    assert r.status_code == 200, r.text
    updated = r.json()
    assert updated["base_price"] == "25.50" and updated["is_featured"] is True
    assert len(updated["modifier_groups"]) == 1
    assert updated["modifier_groups"][0]["options"][1]["id"] == large_id
    q = client.post(
        "/api/cart/quote",
        json={"lines": [{"menu_item_id": item["id"], "quantity": 1, "option_ids": [large_id]}]},
    ).json()
    assert q["lines"][0]["unit_price"] == "33.50"


def test_item_validation(admin, menu):
    bad_groups = {
        **ITEM,
        "category_id": menu["pizza_cat"],
        "modifier_groups": [{"name": "Size", "min_select": 2, "max_select": 1, "options": [{"name": "A"}]}],
    }
    assert admin.post("/api/admin/menu/items", json=bad_groups).status_code == 422
    assert admin.post("/api/admin/menu/items", json={**ITEM, "category_id": 9999}).status_code == 422
    assert (
        admin.post(
            "/api/admin/menu/items", json={**ITEM, "category_id": menu["pizza_cat"], "base_price": "-1"}
        ).status_code
        == 422
    )
    assert (
        admin.post(
            "/api/admin/menu/items", json={**ITEM, "category_id": menu["pizza_cat"], "dietary_tags": ["keto"]}
        ).status_code
        == 422
    )
    foreign = {
        **ITEM,
        "category_id": menu["pizza_cat"],
        "modifier_groups": [{"id": 999, "name": "X", "options": [{"name": "Y"}]}],
    }
    r = admin.post("/api/admin/menu/items", json=foreign)
    assert r.status_code == 422 and r.json()["detail"]["code"] == "invalid_group"


def test_availability_toggle_blocks_checkout(admin, client, menu):
    r = admin.patch(f"/api/admin/menu/items/{menu['pizza']}", json={"is_available": False})
    assert r.json()["is_available"] is False
    r = client.post("/api/orders", json=order_payload(menu), headers={"Idempotency-Key": idem()})
    assert r.status_code == 422 and r.json()["detail"]["details"][0]["code"] == "item_unavailable"


def test_image_upload_validates_and_reencodes(admin, menu):
    url = f"/api/admin/menu/items/{menu['soup']}/image"
    r = admin.post(url, files={"file": ("soup.png", _png(), "image/png")})
    assert r.status_code == 200, r.text
    image_url = r.json()["image_url"]
    assert image_url.startswith("/media/menu/upload-") and image_url.endswith(".webp")
    path = get_settings().media_dir / image_url.removeprefix("/media/")
    assert path.exists()
    assert admin.get(image_url).status_code == 200

    fake = admin.post(url, files={"file": ("evil.png", b"<?php system($_GET[c]); ?>", "image/png")})
    assert fake.status_code == 422 and fake.json()["detail"]["code"] == "invalid_image"
    assert admin.delete(url).json()["image_url"] is None
    assert not path.exists()


# ------------------------------------------------------------------ settings


def _settings_body(**kw):
    hours = [
        {
            "weekday": d,
            "is_closed": d == 0,
            "opens_at": None if d == 0 else "17:00",
            "closes_at": None if d == 0 else "01:00",
        }
        for d in range(7)
    ]
    body = {
        "name": "MESA",
        "tagline": "t",
        "description": "d",
        "street": "1 A St",
        "city": "Brooklyn",
        "postal_code": "11211",
        "phone": "718",
        "email": "hi@mesa.example",
        "timezone": "America/New_York",
        "currency": "USD",
        "accepting_orders": True,
        "enforce_opening_hours": True,
        "pickup_enabled": True,
        "delivery_enabled": False,
        "delivery_fee": "3.50",
        "minimum_order": "15.00",
        "tax_rate": "8.875",
        "pickup_eta_minutes": 15,
        "delivery_eta_minutes": 40,
        "hours": hours,
    }
    body.update(kw)
    return body


def test_update_settings_and_hours(admin, client, restaurant):
    r = admin.put("/api/admin/restaurant", json=_settings_body())
    assert r.status_code == 200, r.text
    public = client.get("/api/restaurant").json()
    assert public["delivery_enabled"] is False and public["delivery_fee"] == "3.50"
    assert public["hours"][0]["is_closed"] is True and public["hours"][1]["closes_at"] == "01:00:00"


def test_settings_validation(admin, restaurant):
    assert admin.put("/api/admin/restaurant", json=_settings_body(timezone="Mars/Olympus")).status_code == 422
    assert admin.put("/api/admin/restaurant", json=_settings_body(hours=[])).status_code == 422
    assert (
        admin.put(
            "/api/admin/restaurant", json=_settings_body(pickup_enabled=False, delivery_enabled=False)
        ).status_code
        == 422
    )
    assert admin.put("/api/admin/restaurant", json=_settings_body(delivery_fee="-1")).status_code == 422
    open_no_times = _settings_body()
    open_no_times["hours"][2] = {"weekday": 2, "is_closed": False}
    assert admin.put("/api/admin/restaurant", json=open_no_times).status_code == 422


def test_opening_hours_logic():
    from datetime import datetime, time

    from app.models import BusinessHours
    from app.restaurant.service import is_open_at

    hours = [
        BusinessHours(
            weekday=d,
            is_closed=d == 0,
            opens_at=None if d == 0 else time(17),
            closes_at=None if d == 0 else time(1),
        )
        for d in range(7)
    ]
    tue = datetime(2026, 12, 8)  # a Tuesday; Monday is closed
    assert is_open_at(hours, tue.replace(hour=18))
    assert not is_open_at(hours, tue.replace(hour=12))
    assert not is_open_at(hours, tue.replace(hour=0, minute=30))  # no Monday shift to spill over
    assert not is_open_at(hours, datetime(2026, 12, 7, 18))  # Monday evening
    assert is_open_at(hours, datetime(2026, 12, 9, 0, 30))  # Tuesday's late shift spills into Wednesday
    assert not is_open_at(hours, datetime(2026, 12, 9, 1, 0))  # closing time is exclusive


# ------------------------------------------------------------------ analytics


def test_analytics_on_empty_database(admin):
    r = admin.get("/api/admin/analytics/overview", params={"days": 7}).json()
    assert r["period"]["orders"] == 0 and r["period"]["revenue"] == "0"
    assert len(r["series"]) == 7 and r["popular_items"] == [] and r["recent_orders"] == []


def test_analytics_reflect_real_orders(admin, client, menu, db):
    for _ in range(2):
        client.post("/api/orders", json=order_payload(menu), headers={"Idempotency-Key": idem()})
    soup = order_payload(menu, lines=[{"menu_item_id": menu["soup"], "quantity": 3}], expected_total="32.66")
    sid = client.post("/api/orders", json=soup, headers={"Idempotency-Key": idem()})
    assert sid.status_code == 201, sid.text
    from app.models import Order

    cancelled = db.query(Order).filter_by(reference=sid.json()["reference"]).one()
    admin.post(f"/api/admin/orders/{cancelled.id}/status", json={"to_status": "cancelled", "note": "test"})

    r = admin.get("/api/admin/analytics/overview").json()
    p = r["period"]
    assert p["orders"] == 3 and p["cancelled"] == 1
    assert Decimal(p["revenue"]) == Decimal("121.94")  # cancelled order excluded
    assert Decimal(p["average_order_value"]) == Decimal("60.97")
    assert r["today_orders"] == 2 and Decimal(r["today_revenue"]) == Decimal("121.94")
    assert r["pending_orders"] == 2
    assert r["popular_items"][0] == {"name": "Margherita", "quantity": 4, "revenue": "112.00"}
    assert sum(d["orders"] for d in r["series"]) == 2
    assert len(r["recent_orders"]) == 3
