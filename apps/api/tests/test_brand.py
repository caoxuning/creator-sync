from uuid import UUID, uuid4

import pytest
from sqlalchemy import inspect, select

from test_catalog import auth, catalog, error, join, ok
from test_catalog_media import upload


def partner_data(**changes):
    return {"name": " Studio ", "kind": "team", "specialty": "Photography", "contact": "Private contact", "notes": "Private notes", **changes}


def brief_data(brand, **changes):
    return {"brand_id": brand["id"], "title": " Campaign ", "objective": "Launch", "audience": "Customers", "requirements": "Three photographs", "channel": "website", "content_type": "image", "quantity": 3, "due_date": "2028-03-31", "budget_minor": 10000, **changes}


@pytest.fixture
def brand_api(catalog):
    cb, brand, _, product, sku, owner, token = catalog
    return cb.removesuffix("/catalog") + "/brand", cb, brand, product, sku, owner, token


def test_brand_partner_persistence_and_revision(client, brand_api, database):
    base, *_ = brand_api
    partner = ok(client.post(base + "/partners", json=partner_data()), 201)
    assert partner["name"] == "Studio" and partner["version"] == 1
    assert partner["archived"] is False
    assert ok(client.get(base + "/partners")) == {"items": [partner], "total": 1}
    revised = ok(client.patch(base + "/partners/" + partner["id"], json={"version": 1, "notes": "Updated"}))
    assert revised["version"] == 2
    error(client.patch(base + "/partners/" + partner["id"], json={"version": 1, "notes": "Stale"}), 409, "version_conflict")
    with database.engine.connect() as conn:
        assert "brand_partners" in inspect(conn).get_table_names()


@pytest.fixture
def project_api(client, brand_api):
    base, cb, brand, *_ = brand_api
    partner = ok(client.post(base + "/partners", json=partner_data()), 201)
    brief = ok(client.post(base + "/briefs", json=brief_data(brand)), 201)
    bp = base + "/briefs/" + brief["id"]
    brief = ok(client.patch(bp, json={"version": 1, "status": "ready"}))
    proposal = ok(client.post(bp + "/proposals", json={"partner_id": partner["id"], "amount_minor": 8000, "due_date": "2028-03-31", "notes": "Recorded manually"}), 201)
    project = ok(client.post(bp + "/start-project", json={"version": brief["version"], "proposal_id": proposal["id"], "proposal_version": proposal["version"]}))
    return base, base + "/projects/" + project["id"], project, bp, brief, proposal, partner, cb, brand


def task_create(client, path, **changes):
    project = ok(client.get(path))
    return ok(client.post(path + "/tasks", json={"title": "Photograph", "specification": "White background", "due_date": "2028-03-01", "deliverable_id": project["deliverables"][0]["id"], **changes}), 201)


def test_conversion_snapshot_retry_and_frozen_sources(client, project_api):
    base, pp, project, bp, brief, proposal, partner, cb, brand = project_api
    assert project["scope_snapshot"]["brief"]["title"] == "Campaign"
    assert project["scope_snapshot"]["proposal"]["amount_minor"] == 8000
    assert project["scope_snapshot"]["partner"]["contact"] == "Private contact"
    assert ok(client.post(bp + "/start-project", json={"version": brief["version"], "proposal_id": proposal["id"], "proposal_version": proposal["version"]})) == project
    assert ok(client.get(base + "/projects"))["total"] == 1
    converted = ok(client.get(bp))
    assert converted["status"] == "converted" and converted["project_id"] == project["id"]
    assert client.patch(bp, json={"version": converted["version"], "title": "Changed"}).status_code == 409
    assert client.patch(bp + "/proposals/" + proposal["id"], json={"version": 1, "notes": "Changed"}).status_code == 409
    error(client.patch(base + "/partners/" + partner["id"], json={"version": 1, "contact": "New", "notes": "Rejected"}), 422, "invalid_input")
    assert ok(client.get(base + "/partners"))["items"] == [partner]
    ok(client.patch(base + "/partners/" + partner["id"], json={"version": 1, "notes": "New notes"}))
    assert ok(client.get(pp))["scope_snapshot"] == project["scope_snapshot"]
    assert client.patch(pp, json={"version": 1, "status": "archived"}).status_code == 405
    assert client.delete(pp).status_code == 405
    error(client.post(pp + "/archive", json={"version": 1}), 409, "project_incomplete")


def test_delivery_revision_review_change_archive_and_evidence(client, project_api, brand_api, database):
    base, pp, project, bp, *_rest, cb, brand = project_api
    task = task_create(client, pp)
    tp = pp + "/tasks/" + task["id"]
    assert task["version"] == 1 and task["submission_count"] == 0
    image = ok(upload(client, cb, brand), 201)
    proofs = [image["id"], *[ok(upload(client, cb, brand), 201)["id"] for _ in range(2)]]
    submission = ok(client.post(tp + "/submissions", json={"version": 1, "note": "First delivery", "media_ids": proofs}), 201)
    assert submission["sequence"] == 1 and submission["decision"] == "pending"
    assert submission["media_ids"] == proofs
    error(client.delete(cb + "/media/" + image["id"]), 409, "media_in_use")
    error(client.post(tp + "/submissions/" + submission["id"] + "/review", json={"version": 1, "decision": "accepted", "comment": ""}), 409, "version_conflict")
    assert client.patch(tp, json={"version": 2, "title": "No"}).status_code == 409
    assert client.post(tp + "/submissions/" + submission["id"] + "/review", json={"version": 2, "decision": "changes_requested", "comment": " "}).status_code == 422
    ok(client.post(tp + "/submissions/" + submission["id"] + "/review", json={"version": 2, "decision": "changes_requested", "comment": "Adjust lighting"}))
    second = ok(client.post(tp + "/submissions", json={"version": 3, "note": "Second delivery", "media_ids": proofs}), 201)
    assert second["sequence"] == 2
    assert client.post(tp + "/submissions/" + submission["id"] + "/review", json={"version": 4, "decision": "accepted", "comment": ""}).status_code == 409
    ok(client.post(tp + "/submissions/" + second["id"] + "/review", json={"version": 4, "decision": "accepted", "comment": "Approved"}))
    rows = ok(client.get(tp + "/submissions"))
    assert rows["total"] == 2
    first = next(s for s in rows["items"] if s["id"] == submission["id"])
    assert first["note"] == "First delivery" and first["decision"] == "changes_requested"
    assert client.patch(tp + "/submissions/" + second["id"], json={"note": "Changed"}).status_code == 404
    current = ok(client.get(pp))
    assert current["version"] == 6 and current["accepted_count"] == 1 and current["pending_review_count"] == 0
    change = ok(client.post(pp + "/changes", json={"project_version": current["version"], "title": "Extra crop", "reason": "New format", "scope": "Include square crop", "delta_amount_minor": 2000, "new_due_date": "2028-04-01"}), 201)
    assert ok(client.get(pp))["version"] == 7
    ok(client.post(pp + "/changes/" + change["id"] + "/review", json={"version": 1, "decision": "approved"}))
    current = ok(client.get(pp))
    assert current["amount_minor"] == 10000 and current["due_date"] == "2028-04-01"
    assert current["current_scope"] == "Include square crop" and current["scope_snapshot"] == project["scope_snapshot"]
    error(client.post(pp + "/archive", json={"version": 1}), 409, "version_conflict")
    archived = ok(client.post(pp + "/archive", json={"version": current["version"]}))
    assert archived["status"] == "archived"
    assert client.post(pp + "/tasks", json={"title": "No", "due_date": "2028-03-01"}).status_code == 409
    assert ok(client.get(base + "/projects"))["total"] == 0
    error(client.delete(cb + "/media/" + image["id"]), 409, "media_in_use")
    assert ok(client.post(pp + "/restore", json={"version": archived["version"]}))["status"] == "active"
    with database.sessions() as db:
        from app.models import AuditEvent
        events = db.scalars(select(AuditEvent).where(AuditEvent.action.like("brand.%"))).all()
        assert len(events) >= 12
        assert all(all(k.endswith("_id") for k in e.details) for e in events)
        assert "First delivery" not in str([e.details for e in events])


def test_change_outdated_negative_deadline_and_archive_pending(client, project_api):
    base, pp, *_ = project_api
    task = task_create(client, pp)
    change_data = {"project_version": 2, "title": "Change", "reason": "Reason", "scope": "Scope", "delta_amount_minor": 0}
    change = ok(client.post(pp + "/changes", json=change_data), 201)
    task_create(client, pp, title="New task")
    cp = pp + "/changes/" + change["id"] + "/review"
    ok(client.post(cp, json={"version": 1, "decision": "approved"}))
    assert next(c for c in ok(client.get(pp + "/changes"))["items"] if c["id"] == change["id"])["status"] == "approved"
    for extra, code, project_version in [({"delta_amount_minor": -8001}, "change_amount_invalid", 5), ({"new_due_date": "2028-02-01"}, "project_dates_conflict", 7)]:
        c = ok(client.post(pp + "/changes", json={**change_data, **extra, "project_version": project_version}), 201)
        error(client.post(pp + "/changes/" + c["id"] + "/review", json={"version": 1, "decision": "approved"}), 409, code)
        ok(client.post(pp + "/changes/" + c["id"] + "/review", json={"version": 1, "decision": "rejected"}))
    assert ok(client.get(pp))["amount_minor"] == 8000


def test_plan_conversion_idempotency_source_restrictions(client, brand_api):
    from test_content_plans import item_data, plan_data
    base, cb, brand, *_ = brand_api
    pb = cb.removesuffix("/catalog") + "/content-plans"
    plan = ok(client.post(pb, json=plan_data(brand)), 201)
    path = pb + "/" + plan["id"]
    item = ok(client.post(path + "/items", json=item_data(purpose="Objective", specification="Spec")), 201)
    assert client.post(base + "/briefs/from-plan-item", json={"item_id": item["id"]}).status_code == 409
    ok(client.patch(path, json={"version": 2, "status": "active"}))
    brief = ok(client.post(base + "/briefs/from-plan-item", json={"item_id": item["id"]}))
    assert [brief[k] for k in ["title", "objective", "requirements", "audience", "budget_minor", "source_item_id"]] == ["Hero image", "Objective", "Spec", "", 0, item["id"]]
    assert ok(client.post(base + "/briefs/from-plan-item", json={"item_id": item["id"]})) == brief
    assert ok(client.get(path + "/items"))["items"][0]["version"] == 1


def test_permissions_favorites_isolation_and_activity(client, brand_api, register):
    base, cb, brand, product, sku, owner, owner_token = brand_api
    image = ok(upload(client, cb, brand), 201)
    asset = ok(client.get(base + "/assets"))["items"][0]
    assert asset == {**image, "brand_name": brand["name"], "starred": False}
    _, viewer_token, _ = join(client, register, cb, owner_token, "viewer", "viewer@example.com")
    for route, data in [("/partners", partner_data()), ("/briefs", brief_data(brand))]:
        error(client.post(base + route, json=data), 403, "forbidden")
    favorite = base + "/assets/" + image["id"] + "/favorite"
    assert ok(client.put(favorite, json={"starred": True}))["starred"] is True
    ok(client.put(favorite, json={"starred": True}))
    assert ok(client.get(base + "/assets", params={"favorites": True}))["total"] == 1
    auth(client, owner_token)
    assert ok(client.get(base + "/assets", params={"favorites": True}))["total"] == 0
    activities = ok(client.get(base + "/activity"))
    assert activities["total"] >= len(activities["items"])
    assert "owner@example.com" not in str(activities)
    assert not any(event["action"] == "brand.asset.favorite" for event in activities["items"])
    ok(client.delete(cb + "/media/" + image["id"]))
    auth(client, viewer_token)
    assert ok(client.get(base + "/assets", params={"favorites": True}))["total"] == 0
    register("outsider@example.com")
    for route in ["/partners", "/briefs", "/projects", "/assets", "/overview", "/activity"]:
        error(client.get(base + route), 404, "workspace_not_found")
    creator = ok(client.post("/api/v1/workspaces", json={"name": "Creator", "kind": "creator"}))
    error(client.get(f"/api/v1/workspaces/{creator['id']}/brand/overview"), 403, "brand_workspace_required")


def test_task_transitions_assignment_overview_and_filters(client, project_api, register, brand_api):
    base, pp, project, bp, brief, proposal, partner, cb, brand = project_api
    *_, owner, owner_token = brand_api
    task = task_create(client, pp, assignee_id=owner["id"])
    assert task["assignee_name"] == "Owner"
    tp = pp + "/tasks/" + task["id"]
    for status in ["accepted", "submitted", "changes_requested"]:
        assert client.patch(tp, json={"version": 1, "status": status}).status_code == 422
    assert client.post(pp + "/tasks", json={"title": "Late", "due_date": "2028-04-01"}).status_code == 409
    assert client.patch(tp, json={"version": 1, "assignee_id": str(uuid4())}).status_code == 404
    task = ok(client.patch(tp, json={"version": 1, "status": "in_progress"}))
    task = ok(client.patch(tp, json={"version": 2, "status": "cancelled"}))
    task = ok(client.patch(tp, json={"version": 3, "status": "todo", "assignee_id": None}))
    assert task["assignee_id"] is None and task["assignee_name"] is None
    overview = ok(client.get(base + "/overview", params={"as_of": "2028-03-02"}))
    assert [overview[k] for k in ["brief_count", "active_project_count", "pending_review_count", "overdue_task_count", "asset_count", "partner_count"]] == [1, 1, 0, 1, 0, 1]
    assert overview["recent_projects"][0]["id"] == project["id"]
    assert ok(client.get(base + "/partners", params={"q": "%"}))["total"] == 0
    assert ok(client.get(base + "/briefs", params={"q": "campaign"}))["total"] == 1
    assert ok(client.get(base + "/projects", params={"q": "campaign", "offset": 1}))["items"] == []


@pytest.mark.parametrize("data", [{"name": None}, {"name": " "}, {"name": "x" * 121}, {"notes": "x" * 4001}, {"contact": "\x00"}, {"kind": "agency"}, {"archived": True}, {"unknown": 1}])
def test_partner_invalid_create(client, brand_api, data):
    error(client.post(brand_api[0] + "/partners", json=partner_data(**data)), 422, "invalid_input")


@pytest.mark.parametrize("data", [{"title": None}, {"objective": None}, {"budget_minor": -1}, {"budget_minor": 100000001}, {"budget_minor": True}, {"quantity": 0}, {"quantity": 1000}, {"due_date": "2028-03-31T00:00:00Z"}, {"requirements": "\x00"}, {"status": "ready"}, {"audience": "x" * 4001}])
def test_brief_invalid_create(client, brand_api, data):
    error(client.post(brand_api[0] + "/briefs", json=brief_data(brand_api[2], **data)), 422, "invalid_input")


@pytest.mark.parametrize("field", ["name", "kind", "specialty", "contact", "email", "id", "workspace_id", "notes", "archived"])
def test_partner_patch_explicit_null(client, brand_api, field):
    base = brand_api[0]
    partner = ok(client.post(base + "/partners", json=partner_data()), 201)
    error(client.patch(base + "/partners/" + partner["id"], json={"version": 1, field: None}), 422, "invalid_input")


def test_foreign_references_and_archived_sources(client, project_api, brand_api):
    base, pp, project, bp, brief, proposal, partner, cb, brand = project_api
    other_brand = ok(client.post(cb + "/brands", json={"name": "Other"}), 201)
    image = ok(upload(client, cb, other_brand), 201)
    task = task_create(client, pp)
    tp = pp + "/tasks/" + task["id"]
    error(client.post(tp + "/submissions", json={"version": 1, "note": "", "media_ids": [image["id"]]}), 404, "media_not_found")
    for media_ids in [[], [image["id"], image["id"]], [str(uuid4()) for _ in range(11)]]:
        assert client.post(tp + "/submissions", json={"version": 1, "note": "", "media_ids": media_ids}).status_code == 422
    assert client.post(base + "/briefs", json=brief_data({"id": str(uuid4())})).status_code == 404
    ok(client.patch(cb + "/brands/" + brand["id"], json={"version": 1, "archived": True}))
    error(client.post(base + "/briefs", json=brief_data(brand)), 409, "catalog_archived")
    assert client.post(pp + "/tasks", json={"title": "No", "due_date": "2028-03-01"}).status_code == 409


def test_brief_ready_archive_restore_and_partner_managers(client, brand_api, register):
    base, cb, brand, *_, owner_token = brand_api
    brief = ok(client.post(base + "/briefs", json=brief_data(brand, objective="")), 201)
    bp = base + "/briefs/" + brief["id"]
    assert client.patch(bp, json={"version": 1, "status": "ready"}).status_code == 409
    partner = ok(client.post(base + "/partners", json=partner_data()), 201)
    _, member_token, _ = join(client, register, cb, owner_token, "member")
    error(client.patch(base + "/partners/" + partner["id"], json={"version": 1, "archived": True}), 403, "forbidden")
    error(client.patch(bp, json={"version": 1, "status": "archived"}), 403, "forbidden")
    auth(client, owner_token)
    brief = ok(client.patch(bp, json={"version": 1, "status": "archived"}))
    assert ok(client.get(base + "/briefs"))["total"] == 0
    assert ok(client.get(base + "/briefs", params={"status": "archived"}))["total"] == 1
    assert ok(client.patch(bp, json={"version": brief["version"], "status": "draft"}))["status"] == "draft"
    partner = ok(client.patch(base + "/partners/" + partner["id"], json={"version": 1, "archived": True}))
    assert client.post(bp + "/proposals", json={"partner_id": partner["id"], "amount_minor": 1, "due_date": "2028-03-31"}).status_code == 409


def test_foreign_workspace_nested_references_are_hidden(client, project_api, brand_api):
    base, pp, project, bp, brief, proposal, partner, cb, brand = project_api
    other = ok(client.post("/api/v1/workspaces", json={"name": "Other", "kind": "client"}))
    ob = f"/api/v1/workspaces/{other['id']}/brand"
    oc = ob.removesuffix("/brand") + "/catalog"
    other_brand = ok(client.post(oc + "/brands", json={"name": "Foreign"}), 201)
    other_partner = ok(client.post(ob + "/partners", json=partner_data()), 201)
    other_brief = ok(client.post(ob + "/briefs", json=brief_data(other_brand)), 201)
    foreign_proposal = ok(client.post(ob + "/briefs/" + other_brief["id"] + "/proposals", json={"partner_id": other_partner["id"], "amount_minor": 1, "due_date": "2028-03-31"}), 201)
    assert client.get(ob + "/projects/" + project["id"]).status_code == 404
    assert client.get(ob + "/briefs/" + brief["id"]).status_code == 404
    assert client.post(ob + "/briefs", json=brief_data(brand)).status_code == 404
    assert client.post(ob + "/briefs/" + other_brief["id"] + "/proposals", json={"partner_id": partner["id"], "amount_minor": 1, "due_date": "2028-03-31"}).status_code == 404
    assert client.patch(bp + "/proposals/" + foreign_proposal["id"], json={"version": 1, "notes": "No"}).status_code == 409  # Converted parent is locked before child lookup.
    for path in ["/assets", "/briefs", "/projects"]:
        error(client.get(base + path, params={"brand_id": other_brand["id"]}), 404, "brand_not_found")


@pytest.mark.parametrize("role", ["member", "viewer"])
def test_manager_actions_and_delivery_permissions(client, project_api, brand_api, register, role):
    base, pp, project, bp, brief, proposal, partner, cb, brand = project_api
    owner_token = brand_api[-1]
    task = task_create(client, pp)
    tp = pp + "/tasks/" + task["id"]
    image = ok(upload(client, cb, brand), 201)
    sub = ok(client.post(tp + "/submissions", json={"version": 1, "media_ids": [image["id"]]}), 201)
    change = ok(client.post(pp + "/changes", json={"project_version": 3, "title": "Change", "reason": "New format", "scope": "Three photographs", "delta_amount_minor": 0}), 201)
    _, token, _ = join(client, register, cb, owner_token, role, role + "@example.com")
    for path, data in [(bp + "/start-project", {"version": 2, "proposal_id": proposal["id"], "proposal_version": proposal["version"]}), (pp + "/archive", {"version": 1}), (pp + "/restore", {"version": 1}), (tp + "/submissions/" + sub["id"] + "/review", {"version": 2, "decision": "accepted"}), (pp + "/changes/" + change["id"] + "/review", {"version": 1, "decision": "approved"})]:
        error(client.post(path, json=data), 403, "forbidden")
    for path in [pp, pp + "/tasks", tp + "/submissions", pp + "/changes", bp + "/proposals"]:
        assert client.get(path).status_code == 200
    response = client.post(pp + "/tasks", json={"title": "Member task", "due_date": "2028-03-01", "deliverable_id": project["deliverables"][0]["id"]})
    assert response.status_code == (201 if role == "member" else 403)


def test_assignee_removal_preserves_label_but_not_access(client, project_api, brand_api, register):
    base, pp, project, bp, brief, proposal, partner, cb, brand = project_api
    owner_token = brand_api[-1]
    user, token, member = join(client, register, cb, owner_token, "member")
    auth(client, owner_token)
    task = task_create(client, pp, assignee_id=user["id"])
    wid = cb.split("/")[4]
    ok(client.delete(f"/api/v1/workspaces/{wid}/members/{member['id']}"))
    assert ok(client.get(pp + "/tasks"))["items"][0]["assignee_name"] == user["name"]
    assert client.patch(pp + "/tasks/" + task["id"], json={"version": 2, "assignee_id": user["id"]}).status_code == 404
    auth(client, token)
    error(client.get(pp), 404, "workspace_not_found")


@pytest.mark.parametrize("route", ["partners", "briefs", "projects", "assets", "activity"])
@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 101}, {"offset": -1}])
def test_lists_enforce_pagination(client, brand_api, route, params):
    error(client.get(brand_api[0] + "/" + route, params=params), 422, "invalid_input")


def test_project_concurrency_single_revision_winner(client, project_api, brand_api, database):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from fastapi.testclient import TestClient
    from app.main import create_app

    base, pp, *_ = project_api
    task = task_create(client, pp)
    tp = pp + "/tasks/" + task["id"]
    barrier = Barrier(2)
    def update(index):
        with TestClient(create_app(database=database), headers={"Origin": "http://127.0.0.1:3000"}) as other:
            other.cookies.set("bcp_session", brand_api[-1])
            barrier.wait(timeout=10)
            return other.patch(tp, json={"version": 1, "title": f"Revision {index}"}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(update, range(2))) == [200, 409]
    assert ok(client.get(pp))["version"] == 3


def test_scoped_database_constraints_reject_brand_forgery(client, project_api, database):
    from app.models import BrandBrief, BrandProposal, BrandProject, BrandTask, BrandSubmission, BrandSubmissionMedia
    from sqlalchemy.exc import IntegrityError

    base, pp, project, bp, brief, proposal, partner, cb, brand = project_api
    task = task_create(client, pp)
    image = ok(upload(client, cb, brand), 201)
    sub = ok(client.post(pp + "/tasks/" + task["id"] + "/submissions", json={"version": 1, "media_ids": [image["id"]]}), 201)
    other = ok(client.post(cb + "/brands", json={"name": "Other"}), 201)
    for model, identifier in [(BrandBrief, brief["id"]), (BrandProposal, proposal["id"]), (BrandProject, project["id"]), (BrandTask, task["id"]), (BrandSubmission, sub["id"]), (BrandSubmissionMedia, None)]:
        with database.sessions() as db:
            row = db.get(model, UUID(identifier)) if identifier else db.scalar(select(model))
            row.brand_id = UUID(other["id"])
            with pytest.raises(IntegrityError):
                db.flush()
            db.rollback()


def test_module04_migration_roundtrip_preserves_previous_schema(client, brand_api, database):
    from alembic import command
    from alembic.config import Config
    from pathlib import Path
    from sqlalchemy import text

    config = Config(str(Path(__file__).parents[1] / "alembic.ini"))
    config.set_main_option("script_location", str(Path(__file__).parents[1] / "migrations"))
    with database.engine.begin() as conn:
        config.attributes["connection"] = conn
        command.downgrade(config, "0003_module03")
        assert "brand_projects" not in inspect(conn).get_table_names()
        assert conn.scalar(text("SELECT count(*) FROM catalog_brands")) == 1
        command.upgrade(config, "0004_module04")
        assert conn.scalar(text("SELECT version_num FROM alembic_version")) == "0004_module04"
        assert "brand_submission_media" in inspect(conn).get_table_names()
        assert conn.scalar(text("SELECT count(*) FROM catalog_products")) == 1
        command.upgrade(config, "head")


def test_archived_brand_brief_allows_only_standalone_archive(client, brand_api):
    base, cb, brand, *_ = brand_api
    brief = ok(client.post(base + "/briefs", json=brief_data(brand)), 201)
    bp = base + "/briefs/" + brief["id"]
    ok(client.patch(cb + "/brands/" + brand["id"], json={"version": 1, "archived": True}))
    error(client.patch(bp, json={"version": 1, "status": "archived", "title": "Hidden edit"}), 409, "catalog_archived")
    assert ok(client.get(bp))["title"] == "Campaign"
    archived = ok(client.patch(bp, json={"version": 1, "status": "archived"}))
    error(client.patch(bp, json={"version": archived["version"], "status": "draft"}), 409, "catalog_archived")


def test_overview_uncapped_counts_and_six_item_lists(client, project_api):
    base, pp, project, bp, brief, proposal, partner, cb, brand = project_api
    image = ok(upload(client, cb, brand), 201)
    for index in range(7):
        task = task_create(client, pp, title=f"Task {index}")
        ok(client.post(pp + "/tasks/" + task["id"] + "/submissions", json={"version": 1, "media_ids": [image["id"]]}), 201)
    overview = ok(client.get(base + "/overview", params={"as_of": "2028-04-01"}))
    assert overview["pending_review_count"] == overview["overdue_task_count"] == 7
    assert len(overview["review_tasks"]) == 6
    assert ok(client.get(pp))["pending_review_count"] == 7
    assert ok(client.get(pp + "/tasks", params={"limit": 2, "offset": 2}))["total"] == 7


def test_retry_other_proposal_and_stale_conversion(client, brand_api):
    base, cb, brand, *_ = brand_api
    partner = ok(client.post(base + "/partners", json=partner_data()), 201)
    brief = ok(client.post(base + "/briefs", json=brief_data(brand)), 201)
    bp = base + "/briefs/" + brief["id"]
    ok(client.patch(bp, json={"version": 1, "status": "ready"}))
    proposals = [ok(client.post(bp + "/proposals", json={"partner_id": partner["id"], "amount_minor": value, "due_date": "2028-03-31"}), 201) for value in [100, 200]]
    error(client.post(bp + "/start-project", json={"version": 1, "proposal_id": proposals[0]["id"], "proposal_version": proposals[0]["version"]}), 409, "version_conflict")
    project = ok(client.post(bp + "/start-project", json={"version": 2, "proposal_id": proposals[0]["id"], "proposal_version": proposals[0]["version"]}))
    error(client.post(bp + "/start-project", json={"version": 2, "proposal_id": proposals[1]["id"], "proposal_version": proposals[1]["version"]}), 409, "project_already_started")
    assert ok(client.get(base + "/projects"))["items"] == [project]


@pytest.mark.parametrize("field", ["amount_minor", "due_date", "partner_id", "quantity"])
def test_proposal_edit_invalidates_unseen_project_confirmation(client, brand_api, field):
    base, cb, brand, *_ = brand_api
    partner = ok(client.post(base + "/partners", json=partner_data()), 201)
    other = ok(client.post(base + "/partners", json=partner_data(name="Other studio")), 201)
    brief = ok(client.post(base + "/briefs", json=brief_data(brand)), 201)
    bp = base + "/briefs/" + brief["id"]
    ready = ok(client.patch(bp, json={"version": brief["version"], "status": "ready"}))
    proposal = ok(client.post(bp + "/proposals", json={"partner_id": partner["id"], "amount_minor": 8000, "due_date": "2028-03-31"}), 201)
    value = {"amount_minor": 12000, "due_date": "2028-04-10", "partner_id": other["id"], "quantity": 2}[field]
    revised = ok(client.patch(bp + "/proposals/" + proposal["id"], json={"version": proposal["version"], field: value}))
    error(client.post(bp + "/start-project", json={"version": ready["version"], "proposal_id": proposal["id"], "proposal_version": proposal["version"]}), 409, "version_conflict")
    assert ok(client.get(base + "/projects"))["total"] == 0
    fresh = ok(client.get(bp))
    assert fresh["status"] == "ready" and fresh["version"] == ready["version"] + 1
    project = ok(client.post(bp + "/start-project", json={"version": fresh["version"], "proposal_id": proposal["id"], "proposal_version": revised["version"]}))
    assert project["scope_snapshot"]["proposal"][field] == value


def test_concurrent_conversion_is_idempotent(client, brand_api, database):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from fastapi.testclient import TestClient
    from app.main import create_app

    base, cb, brand, *_ = brand_api
    partner = ok(client.post(base + "/partners", json=partner_data()), 201)
    brief = ok(client.post(base + "/briefs", json=brief_data(brand)), 201)
    bp = base + "/briefs/" + brief["id"]
    ok(client.patch(bp, json={"version": 1, "status": "ready"}))
    proposal = ok(client.post(bp + "/proposals", json={"partner_id": partner["id"], "amount_minor": 1, "due_date": "2028-03-31"}), 201)
    barrier = Barrier(2)
    def start(_):
        with TestClient(create_app(database=database), headers={"Origin": "http://127.0.0.1:3000"}) as other:
            other.cookies.set("bcp_session", brand_api[-1])
            barrier.wait(timeout=10)
            return ok(other.post(bp + "/start-project", json={"version": 2, "proposal_id": proposal["id"], "proposal_version": proposal["version"]}))["id"]
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert len(set(pool.map(start, range(2)))) == 1
    assert ok(client.get(base + "/projects"))["total"] == 1


@pytest.mark.parametrize("field", ["title", "objective", "audience", "requirements", "channel", "content_type", "quantity", "due_date", "budget_minor", "status"])
def test_brief_patch_required_nulls_leave_revision_unchanged(client, brand_api, field):
    base, _, brand, *_ = brand_api
    brief = ok(client.post(base + "/briefs", json=brief_data(brand)), 201)
    path = base + "/briefs/" + brief["id"]
    error(client.patch(path, json={"version": 1, field: None}), 422, "invalid_input")
    assert ok(client.get(path)) == brief


@pytest.mark.parametrize("field", ["partner_id", "amount_minor", "due_date", "notes"])
def test_proposal_patch_required_nulls_leave_revision_unchanged(client, brand_api, field):
    base, _, brand, *_ = brand_api
    partner = ok(client.post(base + "/partners", json=partner_data()), 201)
    brief = ok(client.post(base + "/briefs", json=brief_data(brand)), 201)
    path = base + "/briefs/" + brief["id"] + "/proposals"
    proposal = ok(client.post(path, json={"partner_id": partner["id"], "amount_minor": 0, "due_date": "2028-03-31"}), 201)
    error(client.patch(path + "/" + proposal["id"], json={"version": 1, field: None}), 422, "invalid_input")
    assert ok(client.get(path))["items"] == [proposal]


@pytest.mark.parametrize("field", ["title", "specification", "due_date", "status"])
def test_task_patch_required_nulls_leave_project_unchanged(client, project_api, field):
    _, pp, *_ = project_api
    task = task_create(client, pp)
    before = ok(client.get(pp))
    error(client.patch(pp + "/tasks/" + task["id"], json={"version": 1, field: None}), 422, "invalid_input")
    assert ok(client.get(pp + "/tasks"))["items"] == [task]
    assert ok(client.get(pp)) == before


@pytest.mark.parametrize("version", [None, 0, -1, True, "1", 1.5])
def test_actions_require_strict_positive_revisions(client, project_api, version):
    _, pp, *_ = project_api
    before = ok(client.get(pp))
    error(client.post(pp + "/archive", json={"version": version}), 422, "invalid_input")
    assert ok(client.get(pp)) == before


def accept_task(client, pp, image):
    task = task_create(client, pp)
    path = pp + "/tasks/" + task["id"]
    cb = pp.split('/brand/projects/')[0] + '/catalog'
    brand = {'id': ok(client.get(pp))['brand_id']}
    proofs = [image["id"], *[ok(upload(client, cb, brand), 201)["id"] for _ in range(2)]]
    sub = ok(client.post(path + "/submissions", json={"version": 1, "media_ids": proofs}), 201)
    ok(client.post(path + "/submissions/" + sub["id"] + "/review", json={"version": 2, "decision": "accepted"}))
    return path, sub


@pytest.mark.parametrize("gate", ["unfinished_task", "cancelled_only", "pending_change"])
def test_archive_gates_preserve_project_revision(client, project_api, gate):
    _, pp, _, _, _, _, _, cb, brand = project_api
    image = ok(upload(client, cb, brand), 201)
    if gate != "cancelled_only":
        accept_task(client, pp, image)
    if gate in {"unfinished_task", "cancelled_only"}:
        task = task_create(client, pp)
        if gate == "cancelled_only":
            ok(client.patch(pp + "/tasks/" + task["id"], json={"version": 1, "status": "cancelled"}))
    else:
        ok(client.post(pp + "/changes", json={"project_version": 4, "title": "Pending", "reason": "New format", "scope": "Three photographs", "delta_amount_minor": 0}), 201)
    before = ok(client.get(pp))
    error(client.post(pp + "/archive", json={"version": before["version"]}), 409, "project_incomplete")
    assert ok(client.get(pp)) == before


def test_failed_change_approval_is_atomic_and_stale_rejection_remains_possible(client, project_api):
    _, pp, *_ = project_api
    task_create(client, pp)
    change = ok(client.post(pp + "/changes", json={"project_version": 2, "title": "Invalid", "reason": "New format", "scope": "New scope", "delta_amount_minor": -8001}), 201)
    path = pp + "/changes/" + change["id"] + "/review"
    before = ok(client.get(pp))
    error(client.post(path, json={"version": 1, "decision": "approved"}), 409, "change_amount_invalid")
    assert ok(client.get(pp)) == before
    assert ok(client.get(pp + "/changes"))["items"] == [change]
    task_create(client, pp, title="Later mutation")
    current = ok(client.get(pp))
    ok(client.post(pp + "/sources", json={"version": current["version"], "reason": "Terms sources corrected", "reference_media_ids": []}))
    error(client.post(path, json={"version": 1, "decision": "approved"}), 409, "change_outdated")
    rejected = ok(client.post(path, json={"version": 1, "decision": "rejected"}))
    assert rejected["status"] == "rejected" and rejected["version"] == 2
    reviewed = ok(client.get(pp))
    error(client.post(path, json={"version": 2, "decision": "approved"}), 409, "change_reviewed")
    assert ok(client.get(pp)) == reviewed


def test_accepted_delivery_is_immutable_and_archive_is_read_only(client, project_api):
    base, pp, _, _, _, _, _, cb, brand = project_api
    image = ok(upload(client, cb, brand), 201)
    tp, sub = accept_task(client, pp, image)
    before = ok(client.get(pp))
    error(client.patch(tp, json={"version": 3, "status": "todo"}), 409, "task_locked")
    error(client.post(tp + "/submissions", json={"version": 3, "media_ids": [image["id"]]}), 409, "task_locked")
    error(client.post(tp + "/submissions/" + sub["id"] + "/review", json={"version": 3, "decision": "changes_requested", "comment": "Reopen"}), 409, "submission_not_reviewable")
    assert ok(client.get(pp)) == before
    archived = ok(client.post(pp + "/archive", json={"version": before["version"]}))
    for path, data in [(pp + "/tasks", {"title": "No", "due_date": "2028-03-01"}), (pp + "/changes", {"project_version": archived["version"], "title": "No", "reason": "New format", "scope": "Three photographs", "delta_amount_minor": 0}), (tp + "/submissions", {"version": 3, "media_ids": [image["id"]]})]:
        error(client.post(path, json=data), 409, "project_archived")
    error(client.patch(tp, json={"version": 3, "title": "No"}), 409, "project_archived")
    assert ok(client.get(pp)) == archived
    overview = ok(client.get(base + "/overview", params={"as_of": "2028-04-01"}))
    assert overview["active_project_count"] == overview["overdue_task_count"] == overview["pending_review_count"] == 0
    assert overview["brief_count"] == 1
    assert ok(client.get(base + "/projects", params={"status": "archived"}))["items"] == [archived]
    ok(client.patch(cb + "/brands/" + brand["id"], json={"version": 1, "archived": True}))
    error(client.post(pp + "/restore", json={"version": archived["version"]}), 409, "catalog_archived")


def test_foreign_nested_task_submission_and_change_are_hidden(client, project_api):
    base, pp, _, bp, brief, _, partner, cb, brand = project_api
    proposal = ok(client.get(bp + "/proposals"))["items"][0]
    other = ok(client.post(base + "/briefs", json=brief_data(brand, title="Other project")), 201)
    op = base + "/briefs/" + other["id"]
    ok(client.patch(op, json={"version": 1, "status": "ready"}))
    error(client.post(op + "/start-project", json={"version": 2, "proposal_id": proposal["id"], "proposal_version": proposal["version"]}), 404, "proposal_not_found")
    selected = ok(client.post(op + "/proposals", json={"partner_id": partner["id"], "amount_minor": 0, "due_date": "2028-03-31"}), 201)
    second = ok(client.post(op + "/start-project", json={"version": 2, "proposal_id": selected["id"], "proposal_version": selected["version"]}))
    other_pp = base + "/projects/" + second["id"]
    image = ok(upload(client, cb, brand), 201)
    task = task_create(client, pp)
    own_tp = pp + "/tasks/" + task["id"]
    foreign_tp, sub = accept_task(client, other_pp, image)
    foreign_task_id = foreign_tp.rsplit("/", 1)[1]
    error(client.patch(pp + "/tasks/" + foreign_task_id, json={"version": 3, "title": "No"}), 404, "task_not_found")
    error(client.post(own_tp + "/submissions/" + sub["id"] + "/review", json={"version": 1, "decision": "accepted"}), 404, "submission_not_found")
    change = ok(client.post(other_pp + "/changes", json={"project_version": second["version"] + 3, "title": "Other", "reason": "New format", "scope": "Three photographs", "delta_amount_minor": 0}), 201)
    error(client.post(pp + "/changes/" + change["id"] + "/review", json={"version": 1, "decision": "approved"}), 404, "change_not_found")


def test_database_foreign_keys_protect_delivery_and_plan_sources(client, project_api, database):
    from sqlalchemy import delete
    from sqlalchemy.exc import IntegrityError
    from app.models import BrandPartner, BrandProposal, BrandSubmission, BrandTask, ContentPlan, ContentPlanItem, Media
    from test_content_plans import item_data, plan_data

    base, pp, _, _, _, proposal, partner, cb, brand = project_api
    image = ok(upload(client, cb, brand), 201)
    tp, sub = accept_task(client, pp, image)
    plan_path = cb.removesuffix("/catalog") + "/content-plans"
    plan = ok(client.post(plan_path, json=plan_data(brand)), 201)
    item = ok(client.post(plan_path + "/" + plan["id"] + "/items", json=item_data()), 201)
    ok(client.patch(plan_path + "/" + plan["id"], json={"version": 2, "status": "active"}))
    ok(client.post(base + "/briefs/from-plan-item", json={"item_id": item["id"]}))
    for model, identifier in [(Media, image["id"]), (BrandSubmission, sub["id"]), (BrandTask, tp.rsplit("/", 1)[1]), (BrandProposal, proposal["id"]), (BrandPartner, partner["id"]), (ContentPlanItem, item["id"]), (ContentPlan, plan["id"])]:
        with database.sessions() as db:
            with pytest.raises(IntegrityError):
                db.execute(delete(model).where(model.id == UUID(identifier)))
            db.rollback()
    assert client.get(image["content_url"]).status_code == 200
    assert ok(client.get(tp + "/submissions"))["items"][0]["id"] == sub["id"]


def test_admin_can_confirm_review_and_archive(client, project_api, brand_api, register):
    base, pp, _, bp, brief, proposal, _, cb, brand = project_api
    image = ok(upload(client, cb, brand), 201)
    _, _, _ = join(client, register, cb, brand_api[-1], "admin", "admin@example.com")
    assert ok(client.post(bp + "/start-project", json={"version": brief["version"], "proposal_id": proposal["id"], "proposal_version": proposal["version"]}))["id"] == pp.rsplit("/", 1)[1]
    accept_task(client, pp, image)
    project = ok(client.get(pp))
    archived = ok(client.post(pp + "/archive", json={"version": project["version"]}))
    assert ok(client.post(pp + "/restore", json={"version": archived["version"]}))["status"] == "active"
