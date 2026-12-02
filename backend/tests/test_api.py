import os

os.environ["DATABASE_URL"] = "sqlite:///./test_artstore.db"
os.environ["SECRET_KEY"] = "test"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.db.seed import ADMIN_EMAIL, ADMIN_PASSWORD, MANAGER_EMAIL, MANAGER_PASSWORD, seed  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    seed(reset=True)
    with TestClient(app) as c:
        yield c
    os.remove("test_artstore.db")


def login(c, email, pw):
    r = c.post("/api/auth/login", data={"username": email, "password": pw})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_login_and_rejects_bad_password(client):
    assert client.post("/api/auth/login", data={"username": ADMIN_EMAIL, "password": "x"}).status_code == 401
    assert client.get("/api/products").status_code == 401


def test_roles(client):
    adm, mgr = login(client, ADMIN_EMAIL, ADMIN_PASSWORD), login(client, MANAGER_EMAIL, MANAGER_PASSWORD)
    assert client.get("/api/employees", headers=adm).status_code == 200
    assert client.get("/api/employees", headers=mgr).status_code == 403
    assert client.get("/api/orders", headers=mgr).status_code == 200
    body = {"category_id": 1, "sku": "X1", "name": "T", "base_price": 10}
    assert client.post("/api/products", json=body, headers=mgr).status_code == 403


def test_product_crud(client):
    h = login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    body = {"category_id": 2, "sku": "TEST-1", "name": "Тест", "base_price": 100, "images": ["http://x/y.png"],
            "characteristics": [{"name": "Колір", "value": "червоний"}]}
    r = client.post("/api/products", json=body, headers=h)
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    assert client.post("/api/products", json=body, headers=h).status_code == 409  # дубль SKU
    body["base_price"] = 120
    assert client.put(f"/api/products/{pid}", json=body, headers=h).json()["base_price"] == "120.00"
    assert client.delete(f"/api/products/{pid}", headers=h).status_code == 204


def test_receipt_increases_stock(client):
    h = login(client, MANAGER_EMAIL, MANAGER_PASSWORD)
    pending = client.get("/api/purchases?status=pending", headers=h).json()[0]
    po = client.get(f"/api/purchases/{pending['id']}", headers=h).json()
    item = po["items"][0]
    before = item["stock"]
    r = client.post(f"/api/purchases/{po['id']}/receive", headers=h,
                    json={"items": [{"item_id": item["id"], "received_quantity": item["quantity"] - 2}]})
    assert r.status_code == 200, r.text
    after = next(i for i in r.json()["items"] if i["id"] == item["id"])["stock"]
    assert after == before + item["quantity"] - 2
    assert client.post(f"/api/purchases/{po['id']}/receive", json={"items": []}, headers=h).status_code == 409


def test_order_cancel_returns_stock(client):
    h = login(client, MANAGER_EMAIL, MANAGER_PASSWORD)
    products = client.get("/api/products", headers=h).json()
    p = next(p for p in products if p["stock_quantity"] >= 3)
    r = client.post("/api/orders", headers=h, json={"client_id": 1, "items": [{"product_id": p["id"], "quantity": 2}]})
    assert r.status_code == 201, r.text
    oid = r.json()["id"]
    assert client.get(f"/api/products/{p['id']}", headers=h).json()["stock_quantity"] == p["stock_quantity"] - 2
    assert client.patch(f"/api/orders/{oid}/status", json={"status": "shipped"}, headers=h).status_code == 409
    assert client.patch(f"/api/orders/{oid}/status", json={"status": "cancelled"}, headers=h).status_code == 200
    assert client.get(f"/api/products/{p['id']}", headers=h).json()["stock_quantity"] == p["stock_quantity"]


def test_oversell_blocked(client):
    h = login(client, MANAGER_EMAIL, MANAGER_PASSWORD)
    p = client.get("/api/products", headers=h).json()[0]
    r = client.post("/api/orders", headers=h, json={"client_id": 1, "items": [{"product_id": p["id"], "quantity": 99999}]})
    assert r.status_code == 409


def test_dashboard_logs_shop(client):
    adm = login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    d = client.get("/api/dashboard", headers=adm).json()
    assert d["cards"]["products"] > 0 and len(d["series"]) == 30
    assert len(client.get("/api/logs", headers=adm).json()) > 0
    assert client.get("/api/reports/summary", headers=adm).status_code == 200
    assert client.get("/api/shop/home").json()["new_arrivals"]
