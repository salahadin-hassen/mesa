from decimal import Decimal

from app.models import MenuItem, Order, RestaurantSettings
from tests.conftest import idem, order_payload


def quote(client, menu, lines, fulfillment="pickup"):
    return client.post("/api/cart/quote", json={"fulfillment": fulfillment, "lines": lines}).json()


# ------------------------------------------------------------------ pricing


def test_quote_recalculates_with_decimal_precision(client, menu):
    q = quote(
        client,
        menu,
        [{"menu_item_id": menu["pizza"], "quantity": 2, "option_ids": [menu["large"], menu["burrata"]]}],
    )
    assert q["ok"] is True
    assert q["lines"][0]["unit_price"] == "28.00"
    assert q["subtotal"] == "56.00" and q["tax"] == "4.97" and q["total"] == "60.97"
    assert q["delivery_fee"] == "0.00"


def test_delivery_adds_fee_and_enforces_minimum(client, menu):
    small = quote(client, menu, [{"menu_item_id": menu["soup"], "quantity": 1}], "delivery")
    assert small["ok"] is False and "20.00" in small["blocking"][0]
    big = quote(client, menu, [{"menu_item_id": menu["soup"], "quantity": 2}], "delivery")
    assert big["ok"] is True
    assert big["delivery_fee"] == "4.99"
    assert Decimal(big["total"]) == Decimal("20.00") + Decimal("4.99") + Decimal("1.78")


def test_rounding_half_up_on_tax(client, menu, db):
    db.get(RestaurantSettings, 1).tax_rate = Decimal("8.875")
    db.commit()
    q = quote(client, menu, [{"menu_item_id": menu["soup"], "quantity": 1}])
    assert q["tax"] == "0.89"  # 0.8875 -> 0.89


def test_missing_required_modifier(client, menu):
    q = quote(client, menu, [{"menu_item_id": menu["pizza"], "quantity": 1, "option_ids": []}])
    assert q["lines"][0]["error_code"] == "invalid_modifier"
    assert q["ok"] is False


def test_too_many_in_group_and_duplicates(client, menu):
    too_many = [menu["small"], menu["burrata"], menu["chilli"], menu["large"]]
    q = quote(client, menu, [{"menu_item_id": menu["pizza"], "quantity": 1, "option_ids": too_many}])
    assert q["lines"][0]["error_code"] == "invalid_modifier"
    dup = [menu["small"], menu["burrata"], menu["burrata"]]
    q = quote(client, menu, [{"menu_item_id": menu["pizza"], "quantity": 1, "option_ids": dup}])
    assert q["lines"][0]["error_code"] == "invalid_modifier"


def test_option_from_another_item_rejected(client, menu):
    q = quote(client, menu, [{"menu_item_id": menu["soup"], "quantity": 1, "option_ids": [menu["burrata"]]}])
    assert q["lines"][0]["error_code"] == "invalid_modifier"


def test_unavailable_items_and_options(client, menu):
    q = quote(
        client,
        menu,
        [
            {"menu_item_id": menu["tart"], "quantity": 1},
            {"menu_item_id": menu["pizza"], "quantity": 1, "option_ids": [menu["small"], menu["truffle"]]},
            {"menu_item_id": menu["secret"], "quantity": 1},
            {"menu_item_id": 999999, "quantity": 1},
        ],
    )
    codes = [line["error_code"] for line in q["lines"]]
    assert codes == ["item_unavailable", "option_unavailable", "item_unavailable", "item_not_found"]
    assert q["subtotal"] == "0.00"


def test_quantity_bounds_validated(client, menu):
    for qty in (0, 51, -1):
        r = client.post("/api/cart/quote", json={"lines": [{"menu_item_id": menu["soup"], "quantity": qty}]})
        assert r.status_code == 422


# ------------------------------------------------------------------ checkout


def place(client, body, key=None):
    return client.post("/api/orders", json=body, headers={"Idempotency-Key": key or idem()})


def test_place_order_snapshots_and_tracks(client, menu, db):
    r = place(client, order_payload(menu, instructions="  Ring twice  "))
    assert r.status_code == 201, r.text
    data = r.json()
    assert data["total"] == "60.97" and len(data["reference"]) == 6
    order = db.query(Order).one()
    assert order.customer_email == "grace@example.com"
    assert order.instructions == "Ring twice"
    assert order.tracking_token_hash != data["tracking_token"]  # only the hash is stored
    item = order.items[0]
    assert (item.item_name, item.unit_price, item.quantity) == ("Margherita", Decimal("28.00"), 2)
    assert {(m.group_name, m.option_name) for m in item.modifiers} == {("Size", '16"'), ("Extras", "Burrata")}

    t = client.get(f"/api/orders/track/{data['tracking_token']}")
    assert t.status_code == 200
    body = t.json()
    assert body["status"] == "new" and body["history"][0]["to_status"] == "new"
    assert "customer_email" not in body and "customer_phone" not in body
    assert t.headers["cache-control"] == "no-store"


def test_client_prices_are_ignored(client, menu):
    body = order_payload(menu)
    body["lines"][0]["unit_price"] = "0.01"  # extra fields cannot influence anything
    body["expected_total"] = "1.00"
    r = place(client, body)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "price_changed"
    assert r.json()["detail"]["details"]["total"] == "60.97"


def test_order_rejects_invalid_cart(client, menu):
    body = order_payload(menu, lines=[{"menu_item_id": menu["tart"], "quantity": 1}], expected_total="11.98")
    r = place(client, body)
    assert r.status_code == 422
    detail = r.json()["detail"]
    assert detail["code"] == "cart_invalid" and detail["details"][0]["code"] == "item_unavailable"


def test_delivery_requires_address(client, menu):
    r = place(client, order_payload(menu, fulfillment="delivery"))
    assert r.status_code == 422
    assert "address" in r.json()["detail"]["message"].lower()


def test_delivery_order(client, menu):
    body = order_payload(
        menu,
        fulfillment="delivery",
        expected_total="65.96",
        address={"street": "12 Berry St", "city": "Brooklyn", "postal_code": "11211"},
    )
    r = place(client, body)
    assert r.status_code == 201, r.text


def test_customer_validation(client, menu):
    for customer in (
        {"full_name": "A", "email": "a@b.co", "phone": "5550101"},
        {"full_name": "Ann", "email": "not-an-email", "phone": "5550101"},
        {"full_name": "Ann", "email": "a@b.co", "phone": "call me"},
    ):
        assert place(client, order_payload(menu, customer=customer)).status_code == 422


def test_duplicate_submission_returns_same_order(client, menu, db):
    key = idem()
    first = place(client, order_payload(menu), key)
    second = place(client, order_payload(menu), key)
    assert first.status_code == 201 and second.status_code == 200
    assert first.json() == second.json()
    assert db.query(Order).count() == 1


def test_reused_key_with_different_cart_is_rejected(client, menu):
    key = idem()
    place(client, order_payload(menu), key)
    other = order_payload(menu, lines=[{"menu_item_id": menu["soup"], "quantity": 1}], expected_total="10.89")
    r = place(client, other, key)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "idempotency_mismatch"


def test_idempotency_key_required_and_validated(client, menu):
    assert client.post("/api/orders", json=order_payload(menu)).status_code == 422
    assert place(client, order_payload(menu), key="short").status_code == 422


def test_not_accepting_orders(client, menu, db):
    db.get(RestaurantSettings, 1).accepting_orders = False
    db.commit()
    r = place(client, order_payload(menu))
    assert r.status_code == 409 and r.json()["detail"]["code"] == "not_accepting_orders"
    assert client.get("/api/restaurant").json()["can_order_now"] is False


def test_disabled_fulfillment_blocks_checkout(client, menu, db):
    db.get(RestaurantSettings, 1).pickup_enabled = False
    db.commit()
    r = place(client, order_payload(menu))
    assert r.status_code == 422 and r.json()["detail"]["code"] == "checkout_blocked"


def test_simulated_card_is_marked_paid(client, menu, db):
    r = place(client, order_payload(menu, payment_method="simulated_card"))
    assert r.status_code == 201
    assert db.query(Order).one().payment_status.value == "paid"


def test_tracking_tokens_are_isolated(client, menu):
    a = place(client, order_payload(menu)).json()
    b = place(
        client,
        order_payload(
            menu,
            customer={"full_name": "Alan Turing", "email": "alan@example.com", "phone": "(718) 555-0199"},
        ),
    ).json()
    ta = client.get(f"/api/orders/track/{a['tracking_token']}").json()
    tb = client.get(f"/api/orders/track/{b['tracking_token']}").json()
    assert ta["reference"] == a["reference"] and tb["reference"] == b["reference"]
    assert ta["customer_name"] == "Grace Hopper" and tb["customer_name"] == "Alan Turing"
    # References and guessed tokens give nothing away.
    for bad in (a["reference"], a["tracking_token"][:-1] + "x", "x" * 200):
        assert client.get(f"/api/orders/track/{bad}").status_code == 404


def test_history_survives_menu_changes(client, menu, admin, db):
    token = place(client, order_payload(menu)).json()["tracking_token"]
    pizza = db.get(MenuItem, menu["pizza"])
    pizza.name, pizza.base_price = "Renamed", Decimal("99.00")
    db.commit()
    assert admin.delete(f"/api/admin/menu/items/{menu['pizza']}").status_code == 204
    item = client.get(f"/api/orders/track/{token}").json()["items"][0]
    assert item["item_name"] == "Margherita" and item["unit_price"] == "28.00"
    assert {m["option_name"] for m in item["modifiers"]} == {'16"', "Burrata"}
