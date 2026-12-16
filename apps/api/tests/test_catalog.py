from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import time
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text

from app.main import create_app
from app.models import AuditEvent


def ok(response, status=200):
    assert response.status_code == status, response.text
    return response.json()


def error(response, status, code):
    assert response.status_code == status, response.text
    assert response.json()["error"]["code"] == code


def auth(client, token):
    client.cookies.clear()
    client.cookies.set("bcp_session", token, domain="testserver.local", path="/")


@pytest.fixture
def catalog(client, workspace):
    ws, owner, token = workspace
    base = f"/api/v1/workspaces/{ws['id']}/catalog"
    brand = ok(client.post(base + "/brands", json={"name": " Acme ", "guidelines": "Private style"}), 201)
    category = ok(client.post(base + "/categories", json={"name": "Tools"}), 201)
    product = ok(client.post(base + "/products", json={"name": "Camera", "brand_id": brand["id"], "category_id": category["id"], "description": "Private description"}), 201)
    sku = ok(client.post(base + f"/products/{product['id']}/skus", json={"code": " black-01 ", "name": "Black", "parameters": [{"key": " Color ", "value": "Black", "unit": ""}]}), 201)
    return base, brand, category, product, sku, owner, token


def join(client, register, base, owner_token, role, email="collaborator@example.com"):
    auth(client, owner_token)
    wid = base.split("/")[4]
    issued = ok(client.post(f"/api/v1/workspaces/{wid}/invitations", json={"email": email, "role": role}))
    user, token = register(email)
    ok(client.post("/api/v1/invitations/accept", json={"token": issued["token"]}))
    member = next(m for m in ok(client.get(f"/api/v1/workspaces/{wid}/members"))["items"] if m["user_id"] == user["id"])
    return user, token, member


def test_catalog_persists_searches_filters_and_serializes(client, catalog, database):
    base, brand, category, product, sku, _, token = catalog
    assert brand["name"] == "Acme" and brand["version"] == 1
    assert sku["code"] == "BLACK-01" and sku["parameters"][0]["key"] == "Color"
    assert set(brand) == {"id", "name", "description", "guidelines", "archived", "version", "created_at", "updated_at"}
    assert set(product) == {"id", "brand_id", "category_id", "name", "description", "archived", "version", "created_at", "updated_at", "sku_count"}
    second = ok(client.post(base + f"/products/{product['id']}/skus", json={"code": "white-02", "name": "White", "parameters": []}), 201)
    assert second["version"] == 1
    for q in ["camera", "private description", "black-01", "WHITE-02"]:
        listing = ok(client.get(base + "/products", params={"q": q, "brand_id": brand["id"], "category_id": category["id"]}))
        assert listing["total"] == 1 and listing["items"][0]["sku_count"] == 2
    assert ok(client.get(base + "/products", params={"q": "missing"}))["total"] == 0
    assert ok(client.get(base + "/products", params={"offset": 1}))["items"] == []
    with TestClient(create_app(database=database)) as fresh:
        fresh.cookies.set("bcp_session", token)
        assert ok(fresh.get(base + "/brands"))["items"] == [brand]
        assert ok(fresh.get(base + "/categories"))["items"] == [category]
        assert ok(fresh.get(base + f"/products/{product['id']}"))["sku_count"] == 2
        assert len(ok(fresh.get(base + f"/products/{product['id']}/skus"))["items"]) == 2
    with database.sessions() as db:
        events = db.scalars(select(AuditEvent).where(AuditEvent.action.like("catalog.%"))).all()
        assert {"catalog.brand.create", "catalog.category.create", "catalog.product.create", "catalog.sku.create"} <= {e.action for e in events}
        assert all(set(e.details) <= {"brand_id", "category_id", "product_id", "sku_id", "media_id"} for e in events)
        assert "Private" not in str([e.details for e in events])


def test_catalog_revisions_uniqueness_and_delete_guards(client, catalog):
    base, brand, category, product, sku, *_ = catalog
    error(client.post(base + "/brands", json={"name": " acME "}), 409, "brand_exists")
    error(client.post(base + "/categories", json={"name": " tools "}), 409, "category_exists")
    error(client.post(base + f"/products/{product['id']}/skus", json={"code": "black-01", "name": "Other", "parameters": []}), 409, "sku_exists")
    for path, data in [(f"/brands/{brand['id']}", {"description": "Revised"}), (f"/products/{product['id']}", {"name": "Revised"}), (f"/products/{product['id']}/skus/{sku['id']}", {"code": "revised"})]:
        error(client.patch(base + path, json=data), 422, "invalid_input")
        revised = ok(client.patch(base + path, json={"version": 1, **data}))
        assert revised["version"] == 2 and revised["updated_at"] >= revised["created_at"]
        error(client.patch(base + path, json={"version": 1, **data}), 409, "version_conflict")
    error(client.patch(base + f"/products/{product['id']}", json={"version": 2, "brand_id": str(uuid4())}), 422, "invalid_input")
    error(client.delete(base + f"/categories/{category['id']}"), 409, "category_in_use")
    ok(client.patch(base + f"/products/{product['id']}", json={"version": 2, "category_id": None}))
    assert ok(client.patch(base + f"/categories/{category['id']}", json={"name": "Accessories"}))["name"] == "Accessories"
    ok(client.delete(base + f"/categories/{category['id']}"))
    ok(client.delete(base + f"/products/{product['id']}/skus/{sku['id']}"))
    assert ok(client.get(base + f"/products/{product['id']}"))["sku_count"] == 0


def test_original_d_sku_parameters_remain_independent_after_update_and_reload(client, catalog, database):
    base, _, _, product, first, _, token = catalog
    path = base + f"/products/{product['id']}/skus"
    second = ok(client.post(path, json={'code': 'WHITE-02', 'name': 'White',
        'parameters': [{'key': 'Color', 'value': 'White'}, {'key': 'Capacity', 'value': '64', 'unit': 'GB'}]}), 201)
    updated = ok(client.patch(path + '/' + first['id'], json={'version': first['version'],
        'parameters': [{'key': 'Color', 'value': 'Black'}, {'key': 'Capacity', 'value': '128', 'unit': 'GB'}]}))
    with TestClient(create_app(database=database)) as fresh:
        fresh.cookies.set('bcp_session', token)
        rows = {r['id']: r for r in ok(fresh.get(path))['items']}
        assert rows[first['id']] == updated
        assert rows[second['id']] == second
        assert rows[first['id']]['parameters'][1] == {'key': 'Capacity', 'value': '128', 'unit': 'GB'}
        assert rows[second['id']]['parameters'][1] == {'key': 'Capacity', 'value': '64', 'unit': 'GB'}


def test_archived_catalog_is_readonly_except_manager_restore(client, catalog):
    base, brand, category, product, sku, *_ = catalog
    pp = base + f"/products/{product['id']}"
    ok(client.patch(pp, json={"version": 1, "archived": True}))
    assert ok(client.get(base + "/products"))["total"] == 0
    assert ok(client.get(base + "/products", params={"archived": "true"}))["total"] == 1
    error(client.delete(base + f"/categories/{category['id']}"), 409, "category_in_use")
    error(client.patch(pp, json={"version": 2, "name": "No"}), 409, "catalog_archived")
    error(client.post(pp + "/skus", json={"name": "No", "code": "NO", "parameters": []}), 409, "catalog_archived")
    error(client.patch(pp + f"/skus/{sku['id']}", json={"version": 1, "name": "No"}), 409, "catalog_archived")
    error(client.delete(pp + f"/skus/{sku['id']}"), 409, "catalog_archived")
    ok(client.patch(pp, json={"version": 2, "archived": False}))
    bp = base + f"/brands/{brand['id']}"
    ok(client.patch(bp, json={"version": 1, "archived": True}))
    error(client.patch(bp, json={"version": 2, "guidelines": "No"}), 409, "catalog_archived")
    error(client.patch(pp, json={"version": 3, "name": "No"}), 409, "catalog_archived")
    error(client.post(base + "/products", json={"name": "No", "brand_id": brand["id"]}), 409, "catalog_archived")
    ok(client.patch(bp, json={"version": 2, "archived": False}))
    assert ok(client.patch(pp, json={"version": 3, "name": "Allowed"}))["version"] == 4


@pytest.mark.parametrize("role", ["admin", "member", "viewer"])
def test_catalog_roles_and_current_membership(client, catalog, register, role):
    base, brand, category, product, sku, _, owner_token = catalog
    _, token, member = join(client, register, base, owner_token, role)
    for path in ["/brands", "/categories", "/products", f"/products/{product['id']}", f"/products/{product['id']}/skus"]:
        ok(client.get(base + path))
    expected = 201 if role == "admin" else 403
    assert client.post(base + "/brands", json={"name": "New"}).status_code == expected
    assert client.post(base + "/categories", json={"name": "New"}).status_code == expected
    for path, data in [(f"/brands/{brand['id']}", {"version": 1, "name": "New Brand"}), (f"/categories/{category['id']}", {"name": "New Category"}), (f"/products/{product['id']}", {"version": 1, "archived": True})]:
        assert client.patch(base + path, json=data).status_code == (200 if role == "admin" else 403)
    if role == "admin":
        ok(client.patch(base + f"/products/{product['id']}", json={"version": 2, "archived": False}))
    assert client.post(base + "/products", json={"name": "New", "brand_id": brand["id"]}).status_code == (403 if role == "viewer" else 201)
    assert client.patch(base + f"/products/{product['id']}/skus/{sku['id']}", json={"version": 1, "name": "Changed"}).status_code == (403 if role == "viewer" else 200)
    auth(client, owner_token)
    wid = base.split("/")[4]
    ok(client.delete(f"/api/v1/workspaces/{wid}/members/{member['id']}"))
    auth(client, token)
    error(client.get(base + "/brands"), 404, "workspace_not_found")
    error(client.patch(base + f"/products/{product['id']}", json={"version": 1, "name": "No"}), 404, "workspace_not_found")


def test_cross_workspace_references_and_filters_are_rejected(client, catalog):
    base, brand, category, product, sku, *_ = catalog
    other = ok(client.post("/api/v1/workspaces", json={"name": "Other", "kind": "client"}))
    ob = f"/api/v1/workspaces/{other['id']}/catalog"
    own_brand = ok(client.post(ob + "/brands", json={"name": "Own"}), 201)
    own_product = ok(client.post(ob + "/products", json={"brand_id": own_brand["id"], "name": "Own"}), 201)
    for path, code in [(f"/brands/{brand['id']}", "brand_not_found"), (f"/products/{product['id']}", "product_not_found")]:
        error(client.patch(ob + path, json={"version": 1, "name": "No"}), 404, code)
    error(client.post(ob + "/products", json={"brand_id": brand["id"], "name": "No"}), 404, "brand_not_found")
    error(client.patch(ob + f"/products/{own_product['id']}", json={"version": 1, "category_id": category["id"]}), 404, "category_not_found")
    error(client.patch(ob + f"/products/{own_product['id']}/skus/{sku['id']}", json={"version": 1, "name": "No"}), 404, "sku_not_found")
    error(client.get(ob + "/products", params={"brand_id": brand["id"]}), 404, "brand_not_found")
    error(client.get(ob + "/products", params={"category_id": category["id"]}), 404, "category_not_found")
    error(client.get(base + "/media", params={"brand_id": own_brand["id"]}), 404, "brand_not_found")


@pytest.mark.parametrize("resource,payload", [
    ("brands", {"name": " "}), ("brands", {"name": "x" * 101}),
    ("brands", {"name": "x", "guidelines": "x" * 4001}),
    ("brands", {"name": "x", "guidelines": "\x00"}),
    ("brands", {"name": "x", "description": "x" * 2001}),
    ("categories", {"name": "\x00"}), ("categories", {"name": " "}),
    ("products", {"name": " "}), ("products", {"name": "x", "description": "\x00"}),
    ("skus", {"code": " "}), ("skus", {"code": "x" * 65}),
    ("skus", {"parameters": [{"key": "Size", "value": "1"}, {"key": " size ", "value": "2"}]}),
    ("skus", {"parameters": [{"key": "Straße", "value": "1"}, {"key": "STRASSE", "value": "2"}]}),
    ("skus", {"parameters": [{"key": "x", "value": "\x00"}]}),
    ("skus", {"parameters": [{"key": str(i), "value": "1"} for i in range(31)]}),
])
def test_catalog_invalid_input_is_deterministic(client, catalog, resource, payload):
    base, brand, _, product, *_ = catalog
    if resource == "products":
        payload = {"brand_id": brand["id"], **payload}
    if resource == "skus":
        resource = f"products/{product['id']}/skus"
        payload = {"name": "Variant", "code": "CODE", "parameters": [], **payload}
    error(client.post(base + "/" + resource, json=payload), 422, "invalid_input")


@pytest.mark.parametrize("resource", ["brands", "categories"])
def test_unicode_casefold_uniqueness(client, workspace, resource):
    base = f"/api/v1/workspaces/{workspace[0]['id']}/catalog/{resource}"
    ok(client.post(base, json={"name": "Straße"}), 201)
    error(client.post(base, json={"name": " STRASSE "}), 409, resource[:-1] + "_exists" if resource == "brands" else "category_exists")


@pytest.mark.parametrize("params", [{"limit": 101}, {"limit": 0}, {"offset": -1}, {"q": "\x00"}])
def test_product_query_validation(client, catalog, params):
    error(client.get(catalog[0] + "/products", params=params), 422, "invalid_input")


def test_concurrent_stale_update_has_one_winner(client, catalog, database):
    base, _, _, product, _, _, token = catalog
    barrier = Barrier(2)
    def update(i):
        with TestClient(create_app(database=database), headers={"Origin": "http://127.0.0.1:3000"}) as other:
            other.cookies.set("bcp_session", token)
            barrier.wait(timeout=10)
            return other.patch(base + f"/products/{product['id']}", json={"version": 1, "name": f"Name {i}"}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(update, range(2))) == [200, 409]
    assert ok(client.get(base + f"/products/{product['id']}"))["version"] == 2


def test_catalog_audit_failure_rolls_back(client, catalog, database):
    base, brand, *_ = catalog
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_catalog_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_catalog_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action LIKE 'catalog.%') EXECUTE FUNCTION reject_catalog_audit()"))
    error(client.patch(base + f"/brands/{brand['id']}", json={"version": 1, "name": "Must rollback"}), 503, "database_unavailable")
    assert ok(client.get(base + "/brands"))["items"] == [brand]


@pytest.mark.parametrize("resource", ["brand", "sku"])
def test_stale_revision_wins_over_uniqueness_conflict(client, catalog, resource):
    base, brand, _, product, sku, *_ = catalog
    if resource == "brand":
        ok(client.post(base + "/brands", json={"name": "Reserved"}), 201)
        path = base + f"/brands/{brand['id']}"
        ok(client.patch(path, json={"version": 1, "name": "Updated"}))
        data = {"version": 1, "name": "Reserved"}
    else:
        path = base + f"/products/{product['id']}/skus/{sku['id']}"
        ok(client.post(base + f"/products/{product['id']}/skus", json={"code": "RESERVED", "name": "Reserved"}), 201)
        ok(client.patch(path, json={"version": 1, "name": "Updated"}))
        data = {"version": 1, "code": "RESERVED"}
    error(client.patch(path, json=data), 409, "version_conflict")


@pytest.mark.parametrize("mutation", ["demote", "remove"])
def test_catalog_write_waits_for_membership_transaction(client, catalog, database, register, mutation):
    from app.models import Membership, Workspace
    base, brand, _, _, _, _, owner_token = catalog
    user, token, _ = join(client, register, base, owner_token, "member")
    def create():
        with TestClient(create_app(database=database), headers={"Origin": "http://127.0.0.1:3000"}) as other:
            other.cookies.set("bcp_session", token)
            return other.post(base + "/products", json={"brand_id": brand["id"], "name": "Must not be created"})
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == UUID(base.split('/')[4])).with_for_update())
        blocker = controller.scalar(text("SELECT pg_backend_pid()"))
        member = controller.scalar(select(Membership).where(Membership.user_id == UUID(user["id"])))
        if mutation == "demote":
            member.role = "viewer"
        else:
            controller.delete(member)
        controller.flush()
        future = pool.submit(create)
        blocked = False
        try:
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                with database.engine.connect() as observer:
                    blocked = observer.scalar(text("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE :pid = ANY(pg_blocking_pids(pid)))"), {"pid": blocker})
                if blocked:
                    break
                time.sleep(0.02)
        finally:
            controller.commit()
        assert blocked, "Catalog write did not wait for the workspace lock"
        error(future.result(timeout=10), 403 if mutation == "demote" else 404, "forbidden" if mutation == "demote" else "workspace_not_found")


def test_module02_migration_preserves_module01_data(client, workspace, database):
    from pathlib import Path
    from alembic import command
    from alembic.config import Config
    from sqlalchemy import inspect
    config = Config(str(Path(__file__).parents[1] / "alembic.ini"))
    config.set_main_option("script_location", str(Path(__file__).parents[1] / "migrations"))
    with database.engine.begin() as connection:
        config.attributes["connection"] = connection
        command.downgrade(config, "0001_module01")
        assert "catalog_brands" not in inspect(connection).get_table_names()
        command.upgrade(config, "head")
    assert ok(client.get(f"/api/v1/workspaces/{workspace[0]['id']}")) == workspace[0]


@pytest.mark.parametrize("resource,payload", [
    ("brands", {"name": None}), ("brands", {"guidelines": None}),
    ("products", {"description": None}), ("skus", {"parameters": None}),
    ("skus", {"code": None}), ("brands", {"version": True}),
    ("skus", {"parameters": [{"key": "x", "value": " "}]}),
    ("skus", {"parameters": [{"key": "x", "value": "x", "unit": "x" * 31}]}),
])
def test_null_and_malformed_updates_are_redacted(client, catalog, resource, payload):
    base, brand, _, product, sku, *_ = catalog
    path = {"brands": f"/brands/{brand['id']}", "products": f"/products/{product['id']}", "skus": f"/products/{product['id']}/skus/{sku['id']}"}[resource]
    error(client.patch(base + path, json={"version": 1, **payload}), 422, "invalid_input")
