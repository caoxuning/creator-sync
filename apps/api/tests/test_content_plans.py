from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
import time
from uuid import UUID, uuid4

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import IntegrityError

from app.main import create_app
from app.models import AuditEvent, Membership, Workspace
from test_catalog import auth, catalog, error, join, ok
from test_catalog_media import upload


def plan_data(brand, **changes):
    return {"name": " Launch ", "brand_id": brand["id"], "description": "Private strategy", "start_date": "2028-02-01", "end_date": "2028-03-31", **changes}


def item_data(**changes):
    return {"title": " Hero image ", "channel": "website", "content_type": "image", "quantity": 2, "due_date": "2028-02-29", **changes}


@pytest.fixture
def planning(client, catalog):
    cb, brand, _, product, sku, _, token = catalog
    base = cb.removesuffix("/catalog") + "/content-plans"
    plan = ok(client.post(base, json=plan_data(brand)), 201)
    return base, plan, cb, brand, product, sku, token


def test_plan_persistence_counts_search_and_exact_output(client, planning, database):
    base, plan, _, brand, _, _, token = planning
    assert plan["name"] == "Launch" and plan["status"] == "draft" and plan["version"] == 1
    assert set(plan) == {"id", "workspace_id", "brand_id", "name", "description", "start_date", "end_date", "status", "version", "created_at", "updated_at", "item_count", "planned_count", "cancelled_count"}
    path = base + "/" + plan["id"]
    item = ok(client.post(path + "/items", json=item_data()), 201)
    assert set(item) == {"id", "plan_id", "title", "product_id", "sku_id", "channel", "content_type", "quantity", "specification", "purpose", "due_date", "reference_media_ids", "status", "version", "created_at", "updated_at", "brief_id", "project_id", "execution_status", "engagement_id", "order_count", "allocated_quantity", "unallocated_quantity", "accepted_quantity", "orders", "demand_quantity", "demand_content_type"}
    assert (item['allocated_quantity'], item['unallocated_quantity'], item['accepted_quantity'], item['order_count']) == (0, 2, 0, 0)
    assert item['demand_quantity'] is None and item['demand_content_type'] is None
    assert item["title"] == "Hero image" and item["due_date"] == "2028-02-29"
    assert item["product_id"] is None and item["sku_id"] is None and item["reference_media_ids"] == []
    assert item["status"] == "planned" and item["version"] == 1
    parent = ok(client.get(path))
    assert [parent[k] for k in ["item_count", "planned_count", "cancelled_count", "version"]] == [1, 1, 0, 2]
    assert parent["updated_at"] > plan["updated_at"]
    for q in ["launch", "PRIVATE strategy"]:
        page = ok(client.get(base, params={"q": q, "brand_id": brand["id"], "status": "draft"}))
        assert page == {"items": [parent], "total": 1}
    assert ok(client.get(base, params={"q": "%"}))["total"] == 0
    assert ok(client.get(base, params={"offset": 1}))["items"] == []
    with TestClient(create_app(database=database)) as fresh:
        fresh.cookies.set("bcp_session", token)
        assert ok(fresh.get(path)) == parent
        assert ok(fresh.get(path + "/items")) == {"items": [item]}
    with database.sessions() as db:
        events = db.scalars(select(AuditEvent).where(AuditEvent.action.like("content_plan.%"))).all()
        assert {e.action for e in events} == {"content_plan.create", "content_plan.item.create"}
        assert all(set(e.details) <= {"plan_id", "item_id"} for e in events)
        assert "Private" not in str([e.details for e in events])


def test_plan_and_item_states_dates_and_parent_revision(client, planning):
    base, plan, *_ = planning
    path = base + "/" + plan["id"]
    error(client.patch(path, json={"version": 1, "status": "active"}), 409, "plan_empty")
    item = ok(client.post(path + "/items", json=item_data()), 201)
    ip = path + "/items/" + item["id"]
    error(client.patch(path, json={"version": 1, "name": "Stale"}), 409, "version_conflict")
    error(client.patch(path, json={"version": 2, "end_date": "2028-02-28"}), 409, "plan_dates_conflict")
    ok(client.patch(path, json={"version": 2, "status": "active"}))
    cancelled = ok(client.patch(ip, json={"version": 1, "status": "cancelled"}))
    assert cancelled["status"] == "cancelled" and cancelled["version"] == 2
    parent = ok(client.get(path))
    assert parent["status"] == "active"
    assert [parent[k] for k in ["version", "planned_count", "cancelled_count"]] == [4, 0, 1]
    ok(client.patch(path, json={"version": 4, "end_date": "2028-02-28"}))
    error(client.patch(ip, json={"version": 2, "status": "planned"}), 409, "plan_dates_conflict")
    ok(client.patch(ip, json={"version": 2, "status": "planned", "due_date": "2028-02-28"}))
    error(client.patch(ip, json={"version": 2, "title": "Stale"}), 409, "version_conflict")
    ok(client.patch(path, json={"version": 6, "status": "archived"}))
    error(client.post(path + "/items", json=item_data()), 409, "plan_archived")
    error(client.patch(ip, json={"version": 3, "title": "No"}), 409, "plan_archived")
    error(client.patch(path, json={"version": 7, "status": "draft", "name": "No"}), 409, "plan_archived")
    assert ok(client.get(base))["items"] == []
    assert ok(client.get(base, params={"status": "archived"}))["total"] == 1
    restored = ok(client.patch(path, json={"version": 7, "status": "draft"}))
    assert restored["version"] == 8
    assert client.delete(path).status_code == 405
    assert client.delete(ip).status_code == 405


@pytest.mark.parametrize("change", [
    {"name": " "}, {"name": "x" * 121}, {"name": None}, {"description": "x" * 2001},
    {"description": "\x00"}, {"start_date": "2028-03-01", "end_date": "2028-02-29"},
    {"start_date": "2028-01-01", "end_date": "2029-01-01"}, {"start_date": "2028-02-30"},
    {"start_date": "2028-02-01T00:00:00Z"}, {"start_date": 1832976000}, {"status": "active"},
    {"unknown": "no"},
])
def test_plan_invalid_create(client, catalog, change):
    cb, brand, *_ = catalog
    error(client.post(cb.removesuffix("/catalog") + "/content-plans", json=plan_data(brand, **change)), 422, "invalid_input")


@pytest.mark.parametrize("change", [
    {"quantity": True}, {"quantity": 0}, {"quantity": 1000}, {"quantity": "1"}, {"quantity": 1.0},
    {"title": " "}, {"title": "x" * 121}, {"title": "\x00"}, {"title": None},
    {"channel": "instagram"}, {"content_type": "complete"}, {"specification": "x" * 1001},
    {"purpose": "\x00"}, {"purpose": None}, {"due_date": "2028-02-29T00:00:00Z"},
    {"due_date": "2028-01-31"}, {"due_date": "2028-04-01"}, {"status": "cancelled"},
    {"reference_media_ids": [str(uuid4())] * 2}, {"reference_media_ids": [str(uuid4()) for _ in range(11)]},
    {"reference_media_ids": None}, {"sku_id": str(uuid4())}, {"plan_id": str(uuid4())},
])
def test_item_invalid_create(client, planning, change):
    base, plan, *_ = planning
    expected = 409 if change.get("due_date") in {"2028-01-31", "2028-04-01"} else 422
    code = "plan_dates_conflict" if expected == 409 else "invalid_input"
    error(client.post(base + "/" + plan["id"] + "/items", json=item_data(**change)), expected, code)


@pytest.mark.parametrize("change", [{"brand_id": str(uuid4())}, {"workspace_id": str(uuid4())}, {"version": True}, {"version": None}, {"name": None}, {"status": "completed"}, {"start_date": None}])
def test_plan_invalid_patch(client, planning, change):
    base, plan, *_ = planning
    error(client.patch(base + "/" + plan["id"], json={"version": 1, **change}), 422, "invalid_input")


def test_sources_combined_validation_and_archived_maintenance(client, planning):
    base, plan, cb, brand, product, sku, _ = planning
    path = base + "/" + plan["id"]
    bm = ok(upload(client, cb, brand), 201)
    pm = ok(upload(client, cb, brand, product), 201)
    sm = ok(upload(client, cb, brand, product, sku), 201)
    item = ok(client.post(path + "/items", json=item_data(product_id=product["id"], sku_id=sku["id"], reference_media_ids=[sm["id"], bm["id"], pm["id"]])), 201)
    ip = path + "/items/" + item["id"]
    assert item["reference_media_ids"] == [sm["id"], bm["id"], pm["id"]]
    error(client.patch(ip, json={"version": 1, "sku_id": None}), 404, "media_not_found")
    error(client.patch(ip, json={"version": 1, "product_id": None}), 422, "invalid_input")
    error(client.delete(cb + "/media/" + bm["id"]), 409, "media_in_use")
    ok(client.patch(cb + "/products/" + product["id"], json={"version": 1, "archived": True}))
    error(client.post(path + "/items", json=item_data(product_id=product["id"])), 409, "catalog_archived")
    revised = ok(client.patch(ip, json={"version": 1, "purpose": "Keep historical sources", "status": "cancelled"}))
    assert revised["reference_media_ids"] == item["reference_media_ids"]
    ok(client.patch(ip, json={"version": 2, "status": "planned", "due_date": "2028-03-01", "product_id": product["id"], "sku_id": sku["id"], "reference_media_ids": item["reference_media_ids"]}))
    error(client.patch(ip, json={"version": 3, "reference_media_ids": [bm["id"]]}), 409, "catalog_archived")
    ok(client.patch(ip, json={"version": 3, "product_id": None, "sku_id": None, "reference_media_ids": [bm["id"]]}))


def test_reference_forgery_and_parent_ids(client, planning):
    base, plan, cb, brand, product, sku, _ = planning
    path = base + "/" + plan["id"]
    other_brand = ok(client.post(cb + "/brands", json={"name": "Other"}), 201)
    op = ok(client.post(cb + "/products", json={"name": "Other", "brand_id": other_brand["id"]}), 201)
    osku = ok(client.post(cb + f"/products/{op['id']}/skus", json={"name": "Other", "code": "O"}), 201)
    om = ok(upload(client, cb, other_brand, op, osku), 201)
    same_brand_product = ok(client.post(cb + "/products", json={"name": "Second", "brand_id": brand["id"]}), 201)
    wrong_pm = ok(upload(client, cb, brand, same_brand_product), 201)
    for fields, code in [({"product_id": op["id"]}, "product_not_found"), ({"product_id": product["id"], "sku_id": osku["id"]}, "sku_not_found"), ({"reference_media_ids": [om["id"]]}, "media_not_found"), ({"product_id": product["id"], "reference_media_ids": [wrong_pm["id"]]}, "media_not_found")]:
        error(client.post(path + "/items", json=item_data(**fields)), 404, code)
    item = ok(client.post(path + "/items", json=item_data()), 201)
    ip = path + "/items/" + item["id"]
    for fields in [{"plan_id": plan["id"]}, {"workspace_id": str(uuid4())}, {"brand_id": brand["id"]}, {"status": "completed"}, {"quantity": True}, {"title": None}]:
        error(client.patch(ip, json={"version": 1, **fields}), 422, "invalid_input")
    other_plan = ok(client.post(base, json=plan_data(brand, name="Other")), 201)
    error(client.patch(base + f"/{other_plan['id']}/items/{item['id']}", json={"version": 1, "title": "No"}), 404, "plan_item_not_found")
    ws = ok(client.post("/api/v1/workspaces", json={"name": "Other workspace", "kind": "client"}))
    ob = f"/api/v1/workspaces/{ws['id']}/content-plans"
    error(client.get(ob + "/" + plan["id"]), 404, "plan_not_found")
    error(client.get(ob, params={"brand_id": brand["id"]}), 404, "brand_not_found")
    error(client.post(ob, json=plan_data(brand)), 404, "brand_not_found")


def test_archived_brand_only_allows_plan_archive(client, planning):
    base, plan, cb, brand, *_ = planning
    path = base + "/" + plan["id"]
    item = ok(client.post(path + "/items", json=item_data()), 201)
    ok(client.patch(cb + "/brands/" + brand["id"], json={"version": 1, "archived": True}))
    error(client.post(base, json=plan_data(brand)), 409, "catalog_archived")
    error(client.patch(path, json={"version": 2, "name": "No"}), 409, "catalog_archived")
    error(client.post(path + "/items", json=item_data()), 409, "catalog_archived")
    error(client.patch(path + "/items/" + item["id"], json={"version": 1, "status": "cancelled"}), 409, "catalog_archived")
    error(client.patch(path, json={"version": 2, "status": "archived", "name": "No"}), 409, "catalog_archived")
    ok(client.patch(path, json={"version": 2, "status": "archived"}))
    error(client.patch(path, json={"version": 3, "status": "draft"}), 409, "catalog_archived")
    assert ok(client.get(path))["item_count"] == 1
    ok(client.patch(cb + "/brands/" + brand["id"], json={"version": 2, "archived": False}))
    ok(client.patch(path, json={"version": 3, "status": "draft"}))


@pytest.mark.parametrize("role", ["admin", "member", "viewer"])
def test_roles_and_revocation_on_all_routes(client, planning, register, role):
    base, plan, cb, brand, _, _, owner_token = planning
    path = base + "/" + plan["id"]
    item = ok(client.post(path + "/items", json=item_data()), 201)
    _, token, member = join(client, register, cb, owner_token, role)
    for url, params in [(base, {}), (path, {}), (path + "/items", {}), (base + "/calendar", {"from_date": "2028-02-01", "to_date": "2028-03-01"})]:
        ok(client.get(url, params=params))
    assert client.post(base, json=plan_data(brand, name="Member")).status_code == (403 if role == "viewer" else 201)
    assert client.patch(path, json={"version": 2, "name": "Changed"}).status_code == (403 if role == "viewer" else 200)
    assert client.patch(path + "/items/" + item["id"], json={"version": 1, "purpose": "Changed"}).status_code == (403 if role == "viewer" else 200)
    version = ok(client.get(path))["version"]
    assert client.patch(path, json={"version": version, "status": "archived"}).status_code == (200 if role == "admin" else 403)
    auth(client, owner_token)
    ok(client.delete(cb.removesuffix("/catalog") + "/members/" + member["id"]))
    auth(client, token)
    error(client.get(path), 404, "workspace_not_found")
    error(client.patch(path, json={"version": version, "name": "No"}), 404, "workspace_not_found")


def test_server_rejects_creator_workspace_and_outsider(client, workspace, register):
    brand = ok(client.post(f"/api/v1/workspaces/{workspace[0]['id']}/catalog/brands", json={"name": "Private"}), 201)
    creator = ok(client.post("/api/v1/workspaces", json={"name": "Creator", "kind": "creator"}))
    cb = f"/api/v1/workspaces/{creator['id']}/catalog"
    error(client.post(cb + "/brands", json={"name": "Forbidden"}), 403, "brand_workspace_required")
    base = cb.removesuffix("/catalog") + "/content-plans"
    pid, iid = str(uuid4()), str(uuid4())
    requests = [("get", base, {}), ("post", base, {"json": plan_data(brand)}), ("get", base + "/calendar", {"params": {"from_date": "2028-02-01", "to_date": "2028-02-29"}}), ("get", base + "/" + pid, {}), ("patch", base + "/" + pid, {"json": {"version": 1, "name": "No"}}), ("get", base + f"/{pid}/items", {}), ("post", base + f"/{pid}/items", {"json": item_data()}), ("patch", base + f"/{pid}/items/{iid}", {"json": {"version": 1, "title": "No"}})]
    for method, url, kwargs in requests:
        error(getattr(client, method)(url, **kwargs), 403, "brand_workspace_required")
    register("outsider@example.com")
    for method, url, kwargs in requests:
        error(getattr(client, method)(url, **kwargs), 404, "workspace_not_found")


@pytest.mark.parametrize("params", [
    {}, {"from_date": "2028-03-01", "to_date": "2028-02-29"},
    {"from_date": "2028-01-01", "to_date": "2028-04-03"},
    {"from_date": "2028-02-01T00:00:00Z", "to_date": "2028-02-29"},
    {"from_date": "2028-02-01", "to_date": "2028-02-29", "channel": "invalid"},
])
def test_calendar_invalid_bounds(client, planning, params):
    error(client.get(planning[0] + "/calendar", params=params), 422, "invalid_input")


def test_calendar_all_results_leapday_filters_and_stable_order(client, planning):
    base, plan, _, brand, *_ = planning
    path = base + "/" + plan["id"]
    ids = []
    for i in range(105):
        ids.append(ok(client.post(path + "/items", json=item_data(title=f"Item {i}", due_date="2028-02-29", channel="douyin")), 201)["id"])
    cancelled = ok(client.post(path + "/items", json=item_data()), 201)
    ok(client.patch(path + "/items/" + cancelled["id"], json={"version": 1, "status": "cancelled"}))
    params = {"from_date": "2028-02-29", "to_date": "2028-02-29", "brand_id": brand["id"], "channel": "douyin"}
    events = ok(client.get(base + "/calendar", params=params))["items"]
    assert [e["id"] for e in events] == ids
    assert set(events[0]) == {"id", "plan_id", "plan_name", "brand_id", "title", "due_date", "channel", "content_type", "quantity", "product_id", "sku_id", "brief_id", "project_id", "execution_status", "engagement_id", "order_count", "allocated_quantity", "unallocated_quantity", "accepted_quantity", "orders", "demand_quantity", "demand_content_type"}
    assert all(e['demand_quantity'] is None and e['demand_content_type'] is None for e in events)
    assert events[0]["plan_id"] == plan["id"] and events[0]["plan_name"] == "Launch"
    assert ok(client.get(base + "/calendar", params={**params, "channel": "website"}))["items"] == []
    assert ok(client.get(base + "/calendar", params={**params, "from_date": "2028-03-01", "to_date": "2028-03-31"}))["items"] == []
    assert len(ok(client.get(path + "/items"))["items"]) == 106
    ok(client.get(base + "/calendar", params={"from_date": "2028-01-01", "to_date": "2028-04-02"}))
    parent = ok(client.get(path))
    ok(client.patch(path, json={"version": parent["version"], "status": "archived"}))
    assert ok(client.get(base + "/calendar", params=params))["items"] == []


@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 101}, {"offset": -1}, {"q": "\x00"}, {"status": "completed"}])
def test_plan_query_limits(client, planning, params):
    error(client.get(planning[0], params=params), 422, "invalid_input")


@pytest.mark.parametrize("target", ["plan", "item"])
def test_concurrent_plan_item_revisions_one_winner(client, planning, database, target):
    base, plan, _, _, _, _, token = planning
    path = base + "/" + plan["id"]
    if target == "item":
        item = ok(client.post(path + "/items", json=item_data()), 201)
        path += "/items/" + item["id"]
    barrier = Barrier(2)
    def update(i):
        with TestClient(create_app(database=database), headers={"Origin": "http://127.0.0.1:3000"}) as other:
            other.cookies.set("bcp_session", token)
            barrier.wait(timeout=10)
            return other.patch(path, json={"version": 1, "name" if target == "plan" else "title": f"Edit {i}"}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(update, range(2))) == [200, 409]
    parent = ok(client.get(base + "/" + plan["id"]))
    assert parent["version"] == (2 if target == "plan" else 3)


@pytest.mark.parametrize("mutation", ["demote", "remove", "kind"])
def test_planning_waits_for_current_workspace_membership(client, planning, register, database, mutation):
    base, plan, cb, brand, _, _, owner_token = planning
    user, token, _ = join(client, register, cb, owner_token, "member")
    def create():
        with TestClient(create_app(database=database), headers={"Origin": "http://127.0.0.1:3000"}) as other:
            other.cookies.set("bcp_session", token)
            return other.post(base, json=plan_data(brand))
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        ws = controller.scalar(select(Workspace).where(Workspace.id == UUID(plan["workspace_id"])).with_for_update())
        blocker = controller.scalar(text("SELECT pg_backend_pid()"))
        member = controller.scalar(select(Membership).where(Membership.user_id == UUID(user["id"])))
        if mutation == "demote":
            member.role = "viewer"
        elif mutation == "remove":
            controller.delete(member)
        else:
            ws.kind = "creator"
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
        assert blocked, "Planning write did not wait for workspace lock"
        status, code = {"demote": (403, "forbidden"), "remove": (404, "workspace_not_found"), "kind": (403, "brand_workspace_required")}[mutation]
        error(future.result(timeout=10), status, code)


def test_plan_audit_failure_rolls_back_item_and_parent(client, planning, database):
    base, plan, *_ = planning
    path = base + "/" + plan["id"]
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_plan_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_plan_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action LIKE 'content_plan.%') EXECUTE FUNCTION reject_plan_audit()"))
    error(client.post(path + "/items", json=item_data()), 503, "database_unavailable")
    assert ok(client.get(path)) == plan
    assert ok(client.get(path + "/items")) == {"items": []}


def test_module03_migration_preserves_existing_catalog(client, catalog, database):
    cb, brand, _, product, sku, *_ = catalog
    config = Config(str(Path(__file__).parents[1] / "alembic.ini"))
    config.set_main_option("script_location", str(Path(__file__).parents[1] / "migrations"))
    with database.engine.begin() as conn:
        config.attributes["connection"] = conn
        command.downgrade(config, "0002_module02")
        assert "content_plans" not in inspect(conn).get_table_names()
        command.upgrade(config, "head")
        assert {"content_plans", "content_plan_items", "content_plan_item_media"} <= set(inspect(conn).get_table_names())
    assert ok(client.get(cb + "/brands"))["items"] == [brand]
    assert ok(client.get(cb + "/products/" + product["id"]))["name"] == product["name"]
    assert ok(client.get(cb + f"/products/{product['id']}/skus"))["items"] == [sku]


def test_openapi_exact_planning_names_and_calendar_order():
    schema = create_app().openapi()
    assert {"ContentPlanOut", "ContentPlanItemOut", "ContentPlanCalendarItem"} <= set(schema["components"]["schemas"])
    root = "/api/v1/workspaces/{workspace_id}/content-plans"
    assert schema["paths"][root]["post"]["responses"]["201"]["content"]["application/json"]["schema"] == {"$ref": "#/components/schemas/ContentPlanOut"}


def test_original_e_same_product_multiple_types_calendar_and_source_idempotence(client, planning, database):
    base, plan, cb, brand, product, sku, _ = planning
    path = base + '/' + plan['id']
    items = [ok(client.post(path + '/items', json=item_data(
        title=kind, content_type=kind, product_id=product['id'], sku_id=sku['id'],
        purpose='Launch', specification='Explicit specification')), 201)
        for kind in ['image', 'detail_page', 'short_video']]
    parent = ok(client.get(path))
    ok(client.patch(path, json={'version': parent['version'], 'status': 'active'}))
    endpoint = cb.removesuffix('/catalog') + '/brand/briefs/from-plan-item'
    briefs = [ok(client.post(endpoint, json={'item_id': item['id']})) for item in items]
    assert len({b['id'] for b in briefs}) == 3
    for item, brief in zip(items, briefs):
        assert brief['source_item_id'] == item['id']
        assert (brief['content_type'], brief['product_id'], brief['sku_id']) == (
            item['content_type'], product['id'], sku['id'])
        assert ok(client.post(endpoint, json={'item_id': item['id']}))['id'] == brief['id']
    calendar = ok(client.get(base + '/calendar', params={
        'from_date': '2028-02-29', 'to_date': '2028-02-29'}))['items']
    assert {row['content_type'] for row in calendar} == {'image', 'detail_page', 'short_video'}
    assert {row['brief_id'] for row in calendar} == {b['id'] for b in briefs}
    assert all(row['execution_status'] == 'brief_draft' for row in calendar)
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM brand_briefs')) == 3


def test_original_e_one_brief_batches_and_revoked_invitation_progress(client, planning, register, database):
    from test_multi_cooperation import invite, quote
    from test_cooperations import action, confirm

    plans, plan, cb, brand, _, _, token = planning
    path = plans + '/' + plan['id']
    item = ok(client.post(path + '/items', json=item_data(
        quantity=5, purpose='Launch', specification='Five images')), 201)
    ok(client.patch(path, json={'version': 2, 'status': 'active'}))
    base = cb.removesuffix('/catalog') + '/brand'
    brief = ok(client.post(base + '/briefs/from-plan-item', json={'item_id': item['id']}))
    bp = base + '/briefs/' + brief['id']
    brief = ok(client.patch(bp, json={'version': brief['version'], 'status': 'ready'}))
    c = dict(base=base, cb=cb, brand=brand, bt=token, bw=base.removesuffix('/brand'),
             brief=brief, bp=bp, plan_path=path, item=item)
    cancelled = invite(client, c, register, 'CancelledBatch')
    ok(action(client, cancelled, '/respond', decision='accepted'))
    ok(action(client, cancelled, '/revoke', token=token))
    auth(client, token)
    before = ok(client.get(path + '/items'))['items'][0]
    assert (before['execution_status'], before['allocated_quantity'], before['accepted_quantity']) == (
        'awaiting_project', 0, 0)
    for label, quantity, allocated in [('BatchA', 2, 2), ('BatchB', 3, 5)]:
        party = invite(client, c, register, label)
        submitted = quote(client, party, quantity)
        auth(client, token)
        assert ok(client.get(bp))['allocated_quantity'] == allocated - quantity
        result = ok(confirm(client, party, submitted))
        assert ok(confirm(client, party, submitted))['project_id'] == result['project_id']
        auth(client, token)
        current = ok(client.get(path + '/items'))['items'][0]
        assert current['brief_id'] == brief['id']
        assert current['allocated_quantity'] == allocated
        assert current['accepted_quantity'] == 0 and current['execution_status'] == 'in_production'
    assert current['order_count'] == 2 and current['unallocated_quantity'] == 0
    assert current['status'] == 'planned' and current['version'] == item['version']
    assert ok(client.post(base + '/briefs/from-plan-item', json={'item_id': item['id']}))['id'] == brief['id']
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM brand_briefs')) == 1
        assert conn.scalar(text('SELECT count(*) FROM order_allocations')) == 2


def test_catalog_deletion_guards_preserve_cancelled_and_archived_references(client, planning):
    base, plan, cb, brand, product, sku, _ = planning
    path = base + "/" + plan["id"]
    media = ok(upload(client, cb, brand), 201)
    # A SKU with no catalog images must still be protected by its item reference.
    item = ok(client.post(path + "/items", json=item_data(product_id=product["id"], sku_id=sku["id"], reference_media_ids=[media["id"]])), 201)
    ip = path + "/items/" + item["id"]
    for state in ["planned", "cancelled", "archived"]:
        if state == "cancelled":
            item = ok(client.patch(ip, json={"version": 1, "status": "cancelled"}))
        elif state == "archived":
            ok(client.patch(path, json={"version": 3, "status": "archived"}))
        error(client.delete(cb + f"/products/{product['id']}/skus/{sku['id']}"), 409, "sku_in_use")
        error(client.delete(cb + "/media/" + media["id"]), 409, "media_in_use")
        assert ok(client.get(path + "/items"))["items"] == [item]
        assert client.get(media["content_url"]).status_code == 200
    ok(client.patch(path, json={"version": 4, "status": "draft"}))
    ok(client.patch(ip, json={"version": 2, "sku_id": None, "reference_media_ids": []}))
    ok(client.delete(cb + f"/products/{product['id']}/skus/{sku['id']}"))
    ok(client.delete(cb + "/media/" + media["id"]))
    retained = ok(client.get(path + "/items"))["items"][0]
    assert retained["id"] == item["id"] and retained["sku_id"] is None and retained["reference_media_ids"] == []


def test_cross_workspace_sources_cannot_be_forged_on_create_or_patch(client, planning):
    base, plan, cb, brand, product, sku, _ = planning
    path = base + "/" + plan["id"]
    item = ok(client.post(path + "/items", json=item_data()), 201)
    ws = ok(client.post("/api/v1/workspaces", json={"name": "Elsewhere", "kind": "client"}))
    ob = f"/api/v1/workspaces/{ws['id']}/catalog"
    brand2 = ok(client.post(ob + "/brands", json={"name": "External"}), 201)
    product2 = ok(client.post(ob + "/products", json={"name": "External", "brand_id": brand2["id"]}), 201)
    sku2 = ok(client.post(ob + f"/products/{product2['id']}/skus", json={"name": "External", "code": "E"}), 201)
    media2 = ok(upload(client, ob, brand2), 201)
    for fields, code in [({"product_id": product2["id"]}, "product_not_found"), ({"product_id": product["id"], "sku_id": sku2["id"]}, "sku_not_found"), ({"reference_media_ids": [media2["id"]]}, "media_not_found")]:
        error(client.post(path + "/items", json=item_data(**fields)), 404, code)
        error(client.patch(path + "/items/" + item["id"], json={"version": 1, **fields}), 404, code)
    error(client.get(base + "/calendar", params={"from_date": "2028-02-01", "to_date": "2028-02-29", "brand_id": brand2["id"]}), 404, "brand_not_found")
    assert ok(client.get(path))["version"] == 2
    assert ok(client.get(path + "/items"))["items"] == [item]


@pytest.mark.parametrize("change", [
    {"start_date": "2028-04-01"}, {"end_date": "2028-01-31"},
    {"start_date": "2027-01-01"}, {"end_date": "2029-03-31"},
])
def test_patch_period_is_validated_as_combined_final_state(client, planning, change):
    base, plan, *_ = planning
    path = base + "/" + plan["id"]
    error(client.patch(path, json={"version": 1, **change}), 422, "invalid_input")
    assert ok(client.get(path)) == plan


@pytest.mark.parametrize("change", [{"version": True}, {"version": None}, {"due_date": None}, {"status": None}, {"reference_media_ids": None}, {"reference_media_ids": [str(uuid4())] * 2}, {"quantity": "2"}, {"specification": "\x00"}])
def test_item_invalid_patch_preserves_parent_and_item(client, planning, change):
    base, plan, *_ = planning
    path = base + "/" + plan["id"]
    item = ok(client.post(path + "/items", json=item_data()), 201)
    error(client.patch(path + "/items/" + item["id"], json={"version": 1, **change}), 422, "invalid_input")
    assert ok(client.get(path))["version"] == 2
    assert ok(client.get(path + "/items"))["items"] == [item]


def test_maximum_period_and_due_date_boundaries_are_local_dates(client, catalog, database):
    cb, brand, *_ = catalog
    base = cb.removesuffix("/catalog") + "/content-plans"
    plan = ok(client.post(base, json=plan_data(brand, start_date="2028-01-01", end_date="2028-12-31")), 201)
    path = base + "/" + plan["id"]
    for due in ["2028-01-01", "2028-02-29", "2028-12-31"]:
        assert ok(client.post(path + "/items", json=item_data(due_date=due, quantity=999)), 201)["due_date"] == due
    assert [i["due_date"] for i in ok(client.get(path + "/items"))["items"]] == ["2028-01-01", "2028-02-29", "2028-12-31"]
    with database.engine.connect() as conn:
        types = {column["name"]: str(column["type"]) for column in inspect(conn).get_columns("content_plans")}
        assert types["start_date"] == types["end_date"] == "DATE"
        conn.execute(text("SET LOCAL TIME ZONE 'Pacific/Honolulu'"))
        assert conn.scalar(text("SELECT due_date::text FROM content_plan_items WHERE due_date = DATE '2028-02-29'")) == "2028-02-29"


def test_plan_draft_activation_gate_does_not_auto_complete(client, planning):
    base, plan, *_ = planning
    path = base + "/" + plan["id"]
    item = ok(client.post(path + "/items", json=item_data()), 201)
    ip = path + "/items/" + item["id"]
    ok(client.patch(path, json={"version": 2, "status": "active"}))
    ok(client.patch(ip, json={"version": 1, "status": "cancelled"}))
    assert ok(client.get(path))["status"] == "active"
    ok(client.patch(path, json={"version": 4, "status": "active"}))
    ok(client.patch(path, json={"version": 5, "name": "Still active"}))
    ok(client.patch(path, json={"version": 6, "status": "draft"}))
    error(client.patch(path, json={"version": 7, "status": "active"}), 409, "plan_empty")
    ok(client.patch(ip, json={"version": 2, "status": "planned"}))
    ok(client.patch(path, json={"version": 8, "status": "active"}))


def test_scoped_foreign_keys_reject_database_forgery(client, planning, database):
    from app.models import ContentPlan, ContentPlanItem, ContentPlanItemMedia
    base, plan, cb, brand, product, sku, _ = planning
    path = base + "/" + plan["id"]
    media = ok(upload(client, cb, brand), 201)
    item = ok(client.post(path + "/items", json=item_data(product_id=product["id"], sku_id=sku["id"], reference_media_ids=[media["id"]])), 201)
    other_brand = ok(client.post(cb + "/brands", json={"name": "Different"}), 201)
    for model, identifier, changes in [(ContentPlan, plan["id"], {"brand_id": UUID(other_brand["id"])}), (ContentPlanItem, item["id"], {"brand_id": UUID(other_brand["id"])}), (ContentPlanItemMedia, None, {"brand_id": UUID(other_brand["id"])})]:
        with database.sessions() as db:
            row = db.get(model, UUID(identifier)) if identifier else db.scalar(select(model))
            for key, value in changes.items():
                setattr(row, key, value)
            with pytest.raises(IntegrityError):
                db.flush()
            db.rollback()
    assert ok(client.get(path + "/items"))["items"] == [item]
