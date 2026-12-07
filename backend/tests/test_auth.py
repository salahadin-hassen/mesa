from fastapi.testclient import TestClient

from app.main import app
from tests.conftest import ADMIN, KITCHEN


def test_login_sets_httponly_cookie_and_me_works(client, staff):
    r = client.post("/api/auth/login", json={"email": ADMIN[0].upper(), "password": ADMIN[1]})
    assert r.status_code == 200
    assert r.json()["role"] == "admin"
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie
    assert "password" not in r.text
    assert client.get("/api/auth/me").json()["email"] == ADMIN[0]


def test_wrong_password_and_unknown_user_look_identical(client, staff):
    a = client.post("/api/auth/login", json={"email": ADMIN[0], "password": "nope"})
    b = client.post("/api/auth/login", json={"email": "ghost@test.dev", "password": "nope"})
    assert a.status_code == b.status_code == 401
    assert a.json() == b.json()


def test_login_is_rate_limited(client, staff):
    for _ in range(10):
        client.post("/api/auth/login", json={"email": ADMIN[0], "password": "wrong"})
    r = client.post("/api/auth/login", json={"email": ADMIN[0], "password": ADMIN[1]})
    assert r.status_code == 429


def test_password_is_hashed_with_argon2(db, staff):
    from app.models import User

    user = db.query(User).filter_by(email=ADMIN[0]).one()
    assert user.password_hash.startswith("$argon2") and ADMIN[1] not in user.password_hash


def test_anonymous_cannot_reach_staff_endpoints(client):
    for path in (
        "/api/auth/me",
        "/api/admin/orders",
        "/api/kitchen/orders",
        "/api/admin/analytics/overview",
        "/api/admin/menu/items",
    ):
        assert client.get(path).status_code == 401, path


def test_kitchen_staff_cannot_use_admin_functions(kitchen, menu):
    assert kitchen.get("/api/kitchen/orders").status_code == 200
    for method, path in (
        ("get", "/api/admin/orders"),
        ("get", "/api/admin/analytics/overview"),
        ("get", "/api/admin/menu/items"),
        ("post", "/api/admin/menu/categories"),
        ("put", "/api/admin/restaurant"),
        ("delete", f"/api/admin/menu/items/{menu['pizza']}"),
    ):
        r = getattr(kitchen, method)(path, **({"json": {}} if method in ("post", "put") else {}))
        assert r.status_code == 403, (method, path, r.status_code)


def test_writes_require_client_header(staff):
    c = TestClient(app)  # no X-MESA-Client header
    c.post("/api/auth/login", json={"email": ADMIN[0], "password": ADMIN[1]})
    r = c.post("/api/admin/menu/categories", json={"name": "Sneaky"})
    assert r.status_code == 403 and r.json()["detail"]["code"] == "csrf"


def test_logout_clears_session(admin):
    assert admin.post("/api/auth/logout").status_code == 204
    assert admin.get("/api/auth/me").status_code == 401


def test_bumping_token_version_revokes_sessions(db, admin):
    from app.models import User

    user = db.query(User).filter_by(email=ADMIN[0]).one()
    user.token_version += 1
    db.commit()
    assert admin.get("/api/auth/me").status_code == 401


def test_deactivated_user_is_locked_out(db, kitchen):
    from app.models import User

    db.query(User).filter_by(email=KITCHEN[0]).update({"is_active": False})
    db.commit()
    assert kitchen.get("/api/kitchen/orders").status_code == 401


def test_tampered_cookie_rejected(client, staff):
    client.cookies.set("mesa_session", "eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIn0.")
    assert client.get("/api/auth/me").status_code == 401


def test_demo_accounts_hidden_by_default(client):
    assert client.get("/api/auth/demo-accounts").json() == []


def test_database_url_accepts_host_style_scheme():
    from app.core.config import Settings

    assert Settings(database_url="postgres://u:p@h/db").database_url == "postgresql+psycopg://u:p@h/db"
    assert Settings(database_url="postgresql://u@h/db").database_url == "postgresql+psycopg://u@h/db"
    kept = "postgresql+psycopg://u@h/db"
    assert Settings(database_url=kept).database_url == kept


def test_hosted_database_urls_get_the_psycopg_driver():
    from app.core.config import Settings

    assert Settings(database_url="postgres://u:p@h/db").database_url == "postgresql+psycopg://u:p@h/db"
    assert Settings(database_url="postgresql://u@h/db").database_url == "postgresql+psycopg://u@h/db"
    kept = "postgresql+psycopg://u@h/db"
    assert Settings(database_url=kept).database_url == kept
