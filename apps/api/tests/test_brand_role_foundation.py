from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
import time
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text

from app.main import create_app
from app.models import AuditEvent, BrandChange, BrandSubmission, BrandTask, Membership, Workspace
from test_brand import brand_api, brief_data, partner_data, project_api, task_create
from test_catalog import auth, catalog, error, join, ok
from test_catalog_media import upload


def test_export_openapi_requires_version_and_flat_record_arrays():
    schema = create_app().openapi()
    export = schema["components"]["schemas"]["ProjectExportOut"]
    assert set(export["required"]) == {"export_version", "project", "tasks", "submissions", "changes", "sources"}
    assert export["properties"]["export_version"]["const"] == 1
    for field, model in [("tasks", "app__brand_schemas__TaskOut"), ("submissions", "app__brand_schemas__SubmissionOut"), ("changes", "ChangeOut")]:
        assert export["properties"][field]["items"] == {"$ref": "#/components/schemas/" + model}


def new_project(client, base, brand, title="Another project"):
    partner = ok(client.post(base + "/partners", json=partner_data()), 201)
    brief = ok(client.post(base + "/briefs", json=brief_data(brand, title=title)), 201)
    bp = base + "/briefs/" + brief["id"]
    ready = ok(client.patch(bp, json={"version": 1, "status": "ready"}))
    proposal = ok(client.post(bp + "/proposals", json={"partner_id": partner["id"], "amount_minor": 100, "due_date": "2028-03-31"}), 201)
    return ok(client.post(bp + "/start-project", json={"version": ready["version"], "proposal_id": proposal["id"], "proposal_version": 1}))


@pytest.mark.parametrize("role", ["owner", "admin", "member", "viewer"])
def test_role_reads_personal_and_team_work_but_only_managers_read_audit(client, project_api, brand_api, register, role):
    base, pp, project, *_ = project_api
    _, cb, _, _, _, owner, owner_token = brand_api
    actor, token = owner, owner_token
    if role != "owner":
        actor, token, _ = join(client, register, cb, owner_token, role, role + "@example.com")
    auth(client, owner_token)
    personal = task_create(client, pp, assignee_id=(owner if role == "viewer" else actor)["id"], title="Personal")
    unassigned = task_create(client, pp, title="Team")
    auth(client, token)
    assert ok(client.get(base + "/work-items")) == {"items": [] if role == "viewer" else [personal], "total": 0 if role == "viewer" else 1}
    team = ok(client.get(base + "/work-items", params={"mine": False}))
    assert team["total"] == 2
    assert {t["id"] for t in team["items"]} == {personal["id"], unassigned["id"]}
    assert ok(client.get(pp))["id"] == project["id"]
    exported = ok(client.get(pp + "/export"))
    assert exported["export_version"] == 1
    assert {t["id"] for t in exported["tasks"]} == {personal["id"], unassigned["id"]}
    if role in {"owner", "admin"}:
        assert ok(client.get(base + "/audit"))["total"] > 0
    else:
        error(client.get(base + "/audit"), 403, "forbidden")
    assert ok(client.get(base + "/activity"))["total"] > 0


def test_personal_work_uses_current_actor_not_another_assignee(client, project_api, brand_api, register):
    base, pp, *_ = project_api
    _, cb, _, _, _, owner, owner_token = brand_api
    member, member_token, _ = join(client, register, cb, owner_token, "member")
    auth(client, owner_token)
    own = task_create(client, pp, assignee_id=owner["id"])
    other = task_create(client, pp, assignee_id=member["id"])
    task_create(client, pp)
    assert ok(client.get(base + "/work-items"))["items"] == [own]
    auth(client, member_token)
    assert ok(client.get(base + "/work-items", params={"assignee_id": owner["id"]}))["items"] == [other]
    assert ok(client.get(base + "/work-items", params={"mine": False}))["total"] == 3


def test_work_items_filter_search_order_pagination_and_archive_exclusion(client, project_api, brand_api, database):
    base, pp, project, *_ = project_api
    _, _, brand, _, _, owner, _ = brand_api
    # Creation order deliberately differs from the UUID tie-break order.
    with database.sessions() as db:
        for number, title, specification, due, status in [
            (3, "Launch", "", "2028-03-03", "todo"),
            (2, "Launch two", "", "2028-03-01", "in_progress"),
            (1, "Launch one", "", "2028-03-01", "todo"),
            (4, "Other", "launch notes", "2028-03-04", "todo"),
            (5, "Literal %_\\ match", "", "2028-03-05", "todo"),
        ]:
            db.add(BrandTask(id=UUID(int=number), workspace_id=UUID(project["workspace_id"]), brand_id=UUID(brand["id"]), project_id=UUID(project["id"]), title=title, specification=specification, due_date=date.fromisoformat(due), status=status, assignee_id=UUID(owner["id"]), assignee_name="Owner"))
        db.commit()
    archived_project = new_project(client, base, brand, "Archived")
    ap = base + "/projects/" + archived_project["id"]
    archived_task = task_create(client, ap, assignee_id=owner["id"], title="Launch archived")
    cb = base.removesuffix('/brand') + '/catalog'
    proofs = [ok(upload(client, cb, brand), 201)['id'] for _ in range(3)]
    tp = ap + '/tasks/' + archived_task['id']
    sub = ok(client.post(tp + '/submissions', json={'version': 1, 'media_ids': proofs}), 201)
    ok(client.post(tp + '/submissions/' + sub['id'] + '/review', json={'version': 2, 'decision': 'accepted'}))
    archived = ok(client.post(ap + "/archive", json={"version": ok(client.get(ap))["version"]}))
    assert archived["status"] == "archived"
    assert ok(client.get(base + "/work-items"))["total"] == 5
    first = ok(client.get(base + "/work-items", params={"q": "LAUNCH", "limit": 2}))
    second = ok(client.get(base + "/work-items", params={"q": "launch", "limit": 2, "offset": 2}))
    assert first["total"] == second["total"] == 4
    assert [t["id"] for t in first["items"] + second["items"]] == [str(UUID(int=n)) for n in [1, 2, 3, 4]]
    assert ok(client.get(base + "/work-items", params={"status": "in_progress"}))["items"][0]["id"] == str(UUID(int=2))
    assert ok(client.get(base + "/work-items", params={"q": "%_\\"}))["total"] == 1
    assert ok(client.get(base + "/work-items", params={"q": "missing"})) == {"items": [], "total": 0}
    assert ok(client.get(base + "/work-items", params={"offset": 5})) == {"items": [], "total": 5}
    assert ok(client.get(base + "/work-items", params={"q": "a" * 2000}))["total"] == 0


@pytest.mark.parametrize("route,params", [
    ("work-items", {"q": "a" * 2001}), ("work-items", {"q": "secret\x00"}),
    ("work-items", {"mine": "not-bool"}), ("work-items", {"status": "unknown"}),
    ("work-items", {"limit": 0}), ("work-items", {"limit": 101}),
    ("work-items", {"offset": -1}), ("audit", {"limit": 0}),
    ("audit", {"limit": 101}), ("audit", {"offset": -1}),
])
def test_new_list_query_validation(client, brand_api, route, params):
    base, *_ = brand_api
    error(client.get(base + "/" + route, params=params), 422, "invalid_input")


@pytest.mark.parametrize("route", ["work-items", "audit", "projects/{id}/export"])
def test_new_reads_reject_outsider_creator_workspace_and_missing_session(client, project_api, register, route):
    base, _, project, *_ = project_api
    suffix = "/" + route.replace("{id}", project["id"])
    register("outsider@example.com")
    error(client.get(base + suffix), 404, "workspace_not_found")
    creator = ok(client.post("/api/v1/workspaces", json={"name": "Creator", "kind": "creator"}))
    if route == "audit":
        page = ok(client.get(f"/api/v1/workspaces/{creator['id']}/brand" + suffix))
        assert page["total"] >= 1
    else:
        error(client.get(f"/api/v1/workspaces/{creator['id']}/brand" + suffix), 403, "brand_workspace_required")
    client.cookies.clear()
    error(client.get(base + suffix), 401, "unauthenticated")


@pytest.mark.parametrize("role", ["member", "viewer"])
def test_shared_activity_allowlists_business_events_but_manager_audit_retains_admin(client, brand_api, database, register, role):
    base, cb, _, _, _, owner, owner_token = brand_api
    _, token, _ = join(client, register, cb, owner_token, role)
    allowed = [
        "catalog.brand.create", "catalog.brand.update", "catalog.category.create",
        "catalog.category.update", "catalog.category.delete", "catalog.product.create",
        "catalog.product.update", "catalog.sku.create", "catalog.sku.update",
        "catalog.sku.delete", "catalog.media.create", "catalog.media.delete", "catalog.demo.seed",
        "content_plan.create", "content_plan.update", "content_plan.item.create", "content_plan.item.update",
        "brand.partner.create", "brand.partner.update", "brand.brief.create",
        "brand.brief.update", "brand.brief.from_plan_item", "brand.proposal.create",
        "brand.proposal.update", "brand.project.start", "brand.project.archive",
        "brand.project.restore", "brand.task.create", "brand.task.update",
        "brand.submission.create", "brand.submission.review", "brand.change.create",
        "brand.change.review", "brand.demo.seed",
    ]
    excluded = [
        "workspace.create", "workspace.update", "member.role", "member.remove", "member.leave",
        "invitation.issue", "invitation.accept", "invitation.revoke", "brand.asset.favorite",
        "catalog.unknown", "content_plan.unknown", "brand.task.unknown", "brand.demo.unknown",
    ]
    wid = UUID(base.split("/")[4])
    safe_id = str(uuid4())
    with database.sessions() as db:
        for n, action in enumerate(allowed + excluded):
            db.add(AuditEvent(id=UUID(int=1000 + n), workspace_id=wid, actor_id=UUID(owner["id"]), action=action, created_at=datetime(2031, 1, 1, tzinfo=UTC), details={"task_id": safe_id, "secret": "ADMIN_PRIVATE", "token_id": "NOT_A_UUID"}))
        db.commit()
    shared = ok(client.get(base + "/activity", params={"limit": 100}))
    assert {event["action"] for event in shared["items"]} == set(allowed)
    assert shared["total"] == len(shared["items"]) == len(allowed) + 4
    first = ok(client.get(base + "/activity", params={"limit": 2}))
    second = ok(client.get(base + "/activity", params={"limit": 2, "offset": 2}))
    assert first["total"] == second["total"] == shared["total"]
    assert [e["id"] for e in first["items"] + second["items"]] == [str(UUID(int=1000 + n)) for n in range(len(allowed) - 1, len(allowed) - 5, -1)]
    assert all(e["details"] == {"task_id": safe_id} for e in first["items"] + second["items"])
    error(client.get(base + "/audit"), 403, "forbidden")
    auth(client, owner_token)
    manager = ok(client.get(base + "/audit", params={"limit": 100}))
    assert set(excluded) <= {event["action"] for event in manager["items"]}
    assert manager["total"] > shared["total"]
    assert all(value not in str(manager) for value in ["ADMIN_PRIVATE", "NOT_A_UUID", "password_hash", "token_hash"])


def test_audit_sanitizes_paginates_and_scopes_without_exposing_secrets(client, brand_api, database):
    base, _, _, _, _, owner, _ = brand_api
    wid = UUID(base.split("/")[4])
    stamp = datetime(2030, 1, 1, tzinfo=UTC)
    safe_id = str(uuid4())
    with database.sessions() as db:
        for n in range(3):
            db.add(AuditEvent(id=UUID(int=100 + n), workspace_id=wid, actor_id=UUID(owner["id"]), action="brand.task.update", created_at=stamp, details={"task_id": safe_id.upper(), "password": "NEVER_EXPORT_PASSWORD", "token": "NEVER_EXPORT_TOKEN", "email": "private@example.com", "bad_id": "not-a-uuid", "nested_id": {"id": safe_id}, "number_id": 12}))
        db.add(AuditEvent(workspace_id=None, actor_id=UUID(owner["id"]), action="foreign.secret", created_at=stamp + timedelta(days=1), details={"task_id": safe_id}))
        db.commit()
        total = db.scalar(select(func.count()).select_from(AuditEvent).where(AuditEvent.workspace_id == wid))
    first = ok(client.get(base + "/audit", params={"limit": 2}))
    second = ok(client.get(base + "/audit", params={"limit": 1, "offset": 2}))
    assert first["total"] == second["total"] == total
    assert [e["id"] for e in first["items"] + second["items"]] == [str(UUID(int=n)) for n in [102, 101, 100]]
    for event in first["items"] + second["items"]:
        assert set(event) == {"id", "action", "actor_name", "created_at", "details"}
        assert event["actor_name"] == "Owner"
        assert event["details"] == {"task_id": safe_id}
    assert ok(client.get(base + "/audit", params={"offset": total})) == {"items": [], "total": total}
    assert ok(client.get(base + "/activity"))["total"] < total
    body = client.get(base + "/audit").text
    assert all(value not in body for value in ["NEVER_EXPORT", "private@example.com", "password_hash", "token_hash", "foreign.secret", "brand.asset.favorite"])


def test_export_preserves_all_delivery_versions_reviews_changes_and_archived_records(client, project_api, brand_api, database):
    base, pp, project, *_ = project_api
    _, cb, brand, _, _, owner, token = brand_api
    task = task_create(client, pp, assignee_id=owner["id"])
    tp = pp + "/tasks/" + task["id"]
    media = ok(upload(client, cb, brand), 201)
    first = ok(client.post(tp + "/submissions", json={"version": 1, "note": "Version one", "media_ids": [media["id"]]}), 201)
    first = ok(client.post(tp + "/submissions/" + first["id"] + "/review", json={"version": 2, "decision": "changes_requested", "comment": "Adjust lighting"}))
    proofs = [media["id"], *[ok(upload(client, cb, brand), 201)["id"] for _ in range(2)]]
    second = ok(client.post(tp + "/submissions", json={"version": 3, "note": "Version two", "media_ids": proofs}), 201)
    second = ok(client.post(tp + "/submissions/" + second["id"] + "/review", json={"version": 4, "decision": "accepted", "comment": "Approved"}))
    change = ok(client.post(pp + "/changes", json={"project_version": ok(client.get(pp))["version"], "title": "New crop", "reason": "New format", "scope": "Square crop", "delta_amount_minor": 100}), 201)
    change = ok(client.post(pp + "/changes/" + change["id"] + "/review", json={"version": 1, "decision": "approved"}))
    archived = ok(client.post(pp + "/archive", json={"version": ok(client.get(pp))["version"]}))
    with database.sessions() as db:
        db.add(AuditEvent(workspace_id=UUID(project["workspace_id"]), actor_id=UUID(owner["id"]), action="export.private", details={"secret": "AUDIT_SECRET"}))
        db.commit()
        before = db.scalar(select(func.count()).select_from(AuditEvent))
    response = client.get(pp + "/export")
    body = ok(response)
    assert set(body) == {"export_version", "project", "tasks", "submissions", "changes", "sources"}
    assert body["export_version"] == 1
    assert body["project"] == archived
    assert body["tasks"] == [ok(client.get(pp + "/tasks"))["items"][0]]
    assert body["submissions"] == [first, second]
    assert body["changes"] == [change]
    assert body["submissions"][0]["review_comment"] == "Adjust lighting"
    assert response.headers["content-type"] == "application/json"
    assert response.headers["content-disposition"] == f'attachment; filename="project-{project["id"]}.json"'
    assert all(value not in response.text for value in ["AUDIT_SECRET", "export.private", "owner@example.com", "password_hash", "token_hash", "storage_key", token])
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(AuditEvent)) == before


def add_record_batch(database, project, owner, count):
    stamp = datetime(2028, 1, 1, tzinfo=UTC)
    scope = {key: UUID(project[key]) for key in ["workspace_id", "brand_id"]}
    with database.sessions() as db:
        tasks = []
        for n in range(count):
            task = BrandTask(**scope, project_id=UUID(project["id"]), title=f"Task {n}", due_date=date(2028, 3, 1), created_at=stamp)
            db.add(task)
            tasks.append(task)
        db.flush()
        for n, task in enumerate(tasks):
            db.add(BrandSubmission(**scope, project_id=UUID(project["id"]), task_id=task.id, sequence=1, note=f"Submission {n}", created_by=UUID(owner["id"]), created_by_name="Owner", created_at=stamp))
            db.add(BrandChange(**scope, project_id=UUID(project["id"]), title=f"Change {n}", reason="Reason", scope="Scope", delta_amount_minor=0, base_project_version=1, created_by=UUID(owner["id"]), created_at=stamp))
        # More than a page of versions belonging to just one task as well.
        for n in range(2, count + 1):
            db.add(BrandSubmission(**scope, project_id=UUID(project["id"]), task_id=tasks[0].id, sequence=n, note=f"Version {n}", created_by=UUID(owner["id"]), created_by_name="Owner", created_at=stamp))
        db.commit()


def test_export_is_complete_ordered_and_excludes_nested_foreign_project_records(client, project_api, brand_api, database):
    base, pp, project, *_ = project_api
    _, _, brand, _, _, owner, _ = brand_api
    add_record_batch(database, project, owner, 105)
    sibling = new_project(client, base, brand)
    add_record_batch(database, sibling, owner, 1)
    other_ws = ok(client.post("/api/v1/workspaces", json={"name": "Other", "kind": "client"}))
    other_base = f"/api/v1/workspaces/{other_ws['id']}"
    other_brand = ok(client.post(other_base + "/catalog/brands", json={"name": "Other brand"}), 201)
    foreign = new_project(client, other_base + "/brand", other_brand)
    add_record_batch(database, foreign, owner, 1)
    foreign_task = task_create(client, other_base + "/brand/projects/" + foreign["id"], assignee_id=owner["id"])
    sibling_task = task_create(client, base + "/projects/" + sibling["id"], assignee_id=owner["id"])
    error(client.get(base + "/projects/" + foreign["id"] + "/export"), 404, "project_not_found")
    error(client.get(pp.rsplit("/", 1)[0] + "/" + str(uuid4()) + "/export"), 404, "project_not_found")
    exported = ok(client.get(pp + "/export", params={"limit": 1, "offset": 100}))
    assert len(exported["tasks"]) == exported["project"]["task_count"] == 105
    assert len(exported["submissions"]) == 209
    assert len(exported["changes"]) == 105
    assert sum(t["submission_count"] for t in exported["tasks"]) == 209
    assert [t["id"] for t in exported["tasks"]] == sorted(t["id"] for t in exported["tasks"])
    assert [(s["task_id"], s["sequence"], s["id"]) for s in exported["submissions"]] == sorted((s["task_id"], s["sequence"], s["id"]) for s in exported["submissions"])
    assert [c["id"] for c in exported["changes"]] == sorted(c["id"] for c in exported["changes"])
    for group in ["tasks", "submissions", "changes"]:
        assert all(row["project_id"] == project["id"] and row["workspace_id"] == project["workspace_id"] for row in exported[group])
    team = ok(client.get(base + "/work-items", params={"mine": False, "limit": 100}))
    assert team["total"] == 107
    assert foreign_task["id"] not in {t["id"] for t in team["items"]}
    assert ok(client.get(base + "/work-items"))["items"] == [sibling_task]


@pytest.mark.parametrize("route,mutation", [
    ("work-items", "remove"), ("audit", "remove"),
    ("projects/{id}/export", "remove"), ("audit", "demote"),
])
def test_new_reads_wait_and_recheck_membership(client, project_api, brand_api, database, register, route, mutation):
    base, _, project, *_ = project_api
    _, cb, _, _, _, _, owner_token = brand_api
    user, token, _ = join(client, register, cb, owner_token, "admin")
    path = base + "/" + route.replace("{id}", project["id"])

    def read():
        with TestClient(create_app(database=database)) as other:
            other.cookies.set("bcp_session", token)
            return other.get(path)

    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == UUID(project["workspace_id"])).with_for_update())
        blocker = controller.scalar(text("SELECT pg_backend_pid()"))
        member = controller.scalar(select(Membership).where(Membership.user_id == UUID(user["id"]), Membership.workspace_id == UUID(project["workspace_id"])))
        if mutation == "demote":
            member.role = "viewer"
        else:
            controller.delete(member)
        controller.flush()
        future = pool.submit(read)
        blocked = False
        try:
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                with database.engine.connect() as observer:
                    blocked = observer.scalar(text("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE :pid = ANY(pg_blocking_pids(pid)))"), {"pid": blocker})
                if blocked or future.done():
                    break
                time.sleep(0.02)
        finally:
            controller.commit()
        assert blocked, "Read did not wait for current workspace membership"
        error(future.result(timeout=10), 403 if mutation == "demote" else 404, "forbidden" if mutation == "demote" else "workspace_not_found")
