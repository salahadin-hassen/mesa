"""Order lifecycle across customer, kitchen and admin, plus concurrency."""

import threading

from fastapi.testclient import TestClient
from sqlalchemy import text

from app.main import app
from app.models import Order
from tests.conftest import idem, order_payload


def _place(client, menu, **kw):
    r = client.post("/api/orders", json=order_payload(menu, **kw), headers={"Idempotency-Key": idem()})
    assert r.status_code == 201, r.text
    return r.json()


def _order_id(db, reference):
    db.expire_all()
    return db.query(Order).filter_by(reference=reference).one().id


def _move(c, path_prefix, oid, to, expected=None, note=None):
    return c.post(
        f"{path_prefix}/{oid}/status", json={"to_status": to, "expected_status": expected, "note": note}
    )


def test_kitchen_flow_is_visible_to_customer_and_admin(client, menu, kitchen, admin, db):
    placed = _place(client, menu, payment_method="cash")
    oid = _order_id(db, placed["reference"])

    board = kitchen.get("/api/kitchen/orders").json()
    ticket = next(o for o in board["orders"] if o["reference"] == placed["reference"])
    assert ticket["status"] == "new" and ticket["items"][0]["quantity"] == 2
    assert {m["option_name"] for m in ticket["items"][0]["modifiers"]} == {'16"', "Burrata"}

    for frm, to in (("new", "preparing"), ("preparing", "ready"), ("ready", "completed")):
        r = _move(kitchen, "/api/kitchen/orders", oid, to, frm)
        assert r.status_code == 200, r.text
        tracked = client.get(f"/api/orders/track/{placed['tracking_token']}").json()
        assert tracked["status"] == to
        assert admin.get(f"/api/admin/orders/{oid}").json()["status"] == to

    tracked = client.get(f"/api/orders/track/{placed['tracking_token']}").json()
    assert [e["to_status"] for e in tracked["history"]] == ["new", "preparing", "ready", "completed"]
    assert tracked["payment_status"] == "paid"  # cash collected at hand-off
    detail = admin.get(f"/api/admin/orders/{oid}").json()
    assert detail["history"][1]["changed_by_name"] == "Kit Chen"
    assert all(
        o["reference"] != placed["reference"] for o in kitchen.get("/api/kitchen/orders").json()["orders"]
    )


def test_delivery_goes_out_for_delivery_before_completion(client, menu, kitchen, admin, db):
    placed = _place(
        client,
        menu,
        fulfillment="delivery",
        expected_total="65.96",
        address={"street": "12 Berry St", "city": "Brooklyn", "postal_code": "11211"},
    )
    oid = _order_id(db, placed["reference"])
    _move(kitchen, "/api/kitchen/orders", oid, "preparing")
    _move(kitchen, "/api/kitchen/orders", oid, "ready")
    assert _move(kitchen, "/api/kitchen/orders", oid, "completed").status_code == 409
    assert _move(kitchen, "/api/kitchen/orders", oid, "out_for_delivery").status_code == 200
    assert _move(kitchen, "/api/kitchen/orders", oid, "completed").status_code == 403
    assert _move(admin, "/api/admin/orders", oid, "completed").status_code == 200


def test_pickup_cannot_be_dispatched(client, menu, admin, db):
    oid = _order_id(db, _place(client, menu)["reference"])
    _move(admin, "/api/admin/orders", oid, "preparing")
    _move(admin, "/api/admin/orders", oid, "ready")
    assert _move(admin, "/api/admin/orders", oid, "out_for_delivery").status_code == 409


def test_invalid_transitions_rejected(client, menu, admin, db):
    oid = _order_id(db, _place(client, menu)["reference"])
    r = _move(admin, "/api/admin/orders", oid, "completed")
    assert r.status_code == 409 and r.json()["detail"]["code"] == "invalid_transition"
    assert _move(admin, "/api/admin/orders", oid, "new").status_code == 409


def test_stale_tablet_cannot_double_advance(client, menu, kitchen, db):
    oid = _order_id(db, _place(client, menu)["reference"])
    assert _move(kitchen, "/api/kitchen/orders", oid, "preparing", "new").status_code == 200
    r = _move(kitchen, "/api/kitchen/orders", oid, "preparing", "new")
    assert r.status_code == 409 and r.json()["detail"]["code"] == "status_changed"


def test_cancel_requires_reason_and_is_admin_only(client, menu, kitchen, admin, db):
    placed = _place(client, menu, payment_method="simulated_card")
    oid = _order_id(db, placed["reference"])
    assert _move(kitchen, "/api/kitchen/orders", oid, "cancelled", note="nope").status_code == 403
    assert _move(admin, "/api/admin/orders", oid, "cancelled").status_code == 422
    r = _move(admin, "/api/admin/orders", oid, "cancelled", note="Out of burrata")
    assert r.status_code == 200
    assert r.json()["payment_status"] == "voided"
    tracked = client.get(f"/api/orders/track/{placed['tracking_token']}").json()
    assert tracked["status"] == "cancelled" and tracked["cancel_reason"] == "Out of burrata"
    assert _move(admin, "/api/admin/orders", oid, "preparing").status_code == 409


def test_admin_order_search_filter_and_pagination(client, menu, admin):
    refs = [_place(client, menu)["reference"] for _ in range(3)]
    _place(
        client,
        menu,
        customer={"full_name": "Alan Turing", "email": "alan@example.com", "phone": "7185550199"},
    )
    page = admin.get("/api/admin/orders", params={"page_size": 2}).json()
    assert page["total"] == 4 and len(page["items"]) == 2 and page["items"][0]["item_count"] == 2
    assert admin.get("/api/admin/orders", params={"q": "turing"}).json()["total"] == 1
    assert admin.get("/api/admin/orders", params={"q": f"#{refs[0].lower()}"}).json()["total"] == 1
    assert admin.get("/api/admin/orders", params={"status": "new"}).json()["total"] == 4
    assert admin.get("/api/admin/orders", params={"status": ["ready", "completed"]}).json()["total"] == 0
    assert (
        admin.get("/api/admin/orders", params={"date_from": "2000-01-01", "date_to": "2000-01-02"}).json()[
            "total"
        ]
        == 0
    )
    assert admin.get("/api/admin/orders", params={"page_size": 500}).status_code == 422


def test_admin_detail_includes_customer_history(client, menu, admin, db):
    first = _place(client, menu)
    second = _place(client, menu)
    detail = admin.get(f"/api/admin/orders/{_order_id(db, second['reference'])}").json()
    assert detail["customer"]["order_count"] == 2
    assert detail["customer"]["recent_orders"][0]["reference"] == first["reference"]
    assert detail["customer_email"] == "grace@example.com"
    assert detail["tracking_path"] == f"/track/{second['tracking_token']}"


def test_concurrent_duplicate_submissions_create_one_order(menu, db):
    db.execute(text("DELETE FROM business_hours"))  # also exercises concurrent default creation
    db.commit()
    key, body = idem(), order_payload(menu)
    results: list[int] = []

    def submit():
        with TestClient(app) as c:
            results.append(c.post("/api/orders", json=body, headers={"Idempotency-Key": key}).status_code)

    threads = [threading.Thread(target=submit) for _ in range(6)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert len(results) == 6, results
    assert sorted(results).count(201) == 1 and set(results) <= {200, 201}
    db.expire_all()
    assert db.query(Order).count() == 1
