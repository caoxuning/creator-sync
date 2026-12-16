from datetime import date
from uuid import UUID

import pytest
from sqlalchemy import func, select

from app.config import Settings
from app.models import AuditEvent, BrandBrief, BrandChange, BrandPartner, BrandProject, BrandSubmission, BrandTask, ContentPlan, ContentPlanItem
from test_brand import brand_api
from test_catalog import catalog, ok
from test_catalog_media import upload


def settings():
    return Settings(environment="development")


def test_brand_demo_batch_is_consistent_idempotent_and_preserves_edits(client, database, brand_api):
    from app.brand_demo import populate

    base, cb, brand, _, _, owner, _ = brand_api
    image = ok(upload(client, cb, brand), 201)
    wid, uid = UUID(cb.split("/")[4]), UUID(owner["id"])
    with database.sessions() as db:
        result = populate(db, settings(), wid, uid, date(2026, 10, 27))
        assert result["plans"] == 1 and result["items"] == 12
        assert result["briefs"] == 10 and result["partners"] == 5
        assert result["projects"] == 6 and result["tasks"] == 18
        assert result["submissions"] > 5 and result["changes"] == 3
        project = db.scalar(select(BrandProject).where(BrandProject.workspace_id == wid))
        project.title = "保留我后来的修改"
        project.version += 1
        db.commit()
        assert populate(db, settings(), wid, uid, date(2027, 1, 1)) == dict.fromkeys(result, 0)
        db.refresh(project)
        assert project.title == "保留我后来的修改"
        assert db.scalar(select(func.count()).select_from(AuditEvent).where(AuditEvent.workspace_id == wid, AuditEvent.action == "brand.demo.seed")) == 1
        for model, count in [(BrandBrief, 10), (BrandProject, 6), (BrandTask, 18), (BrandPartner, 5), (ContentPlanItem, 12)]:
            assert db.scalar(select(func.count()).select_from(model).where(model.workspace_id == wid)) == count
    overview = ok(client.get(base + "/overview", params={"as_of": "2026-10-27"}))
    assert overview["active_project_count"] == 5
    assert overview["pending_review_count"] == 2
    assert overview["overdue_task_count"] == 2
    projects = ok(client.get(base + "/projects"))["items"]
    for brief in ok(client.get(base + "/briefs"))["items"]:
        assert brief["reference_media_ids"] == [image["id"]]
        assert brief["source_snapshot"]["brand"]["id"] == brand["id"]
        assert brief["source_snapshot"]["media"] == [image]
    for p in projects:
        assert p['delivery_baseline_established']
        assert sum(d['required_quantity'] for d in p['deliverables']) == p['scope_snapshot']['brief']['quantity']
        assert p["scope_snapshot"]["brief"]["source_snapshot"]["media"] == [image]
        tasks = ok(client.get(base + "/projects/" + p["id"] + "/tasks"))["items"]
        for task in tasks:
            assert task['deliverable_id'] in {d['id'] for d in p['deliverables']}
            assert task["due_date"] <= p["due_date"]
            versions = ok(client.get(base + "/projects/" + p["id"] + "/tasks/" + task["id"] + "/submissions"))["items"]
            if task["status"] in {"submitted", "accepted", "changes_requested"}:
                assert versions
                latest = max(versions, key=lambda row: row["sequence"])
                assert latest["decision"] == ("pending" if task["status"] == "submitted" else task["status"])
                assert latest["media_ids"]
                assert latest['declared_quantity'] == len(latest['media_ids'])
    archived = ok(client.get(base + '/projects', params={'status': 'archived'}))['items']
    assert archived and all(not p['archive_blockers'] for p in archived)
    # The ready-to-review scenario remains usable, not a dead demo status.
    review_task = overview["review_tasks"][0]
    path = f'{base}/projects/{review_task["project_id"]}/tasks/{review_task["id"]}'
    latest = ok(client.get(path + "/submissions"))["items"][0]
    ok(client.post(path + "/submissions/" + latest["id"] + "/review", json={"version": review_task["version"], "decision": "changes_requested", "comment": "演示后的实际测试操作"}))


def test_brand_demo_only_targets_requested_workspace_and_does_not_create_accounts(client, database, brand_api):
    from app.brand_demo import populate
    from app.models import User, Workspace, Membership, Invitation, SessionToken

    base, cb, brand, _, _, owner, _ = brand_api
    ok(upload(client, cb, brand), 201)
    other = ok(client.post("/api/v1/workspaces", json={"name": "不要修改此空间", "kind": "client"}))
    with database.sessions() as db:
        counts = {m: db.scalar(select(func.count()).select_from(m)) for m in [User, Workspace, Membership, Invitation, SessionToken]}
        populate(db, settings(), UUID(cb.split("/")[4]), UUID(owner["id"]), date(2026, 10, 27))
        assert all(db.scalar(select(func.count()).select_from(m)) == total for m, total in counts.items())
        for model in [ContentPlan, BrandPartner, BrandBrief, BrandProject, BrandTask, BrandSubmission, BrandChange]:
            assert db.scalar(select(func.count()).select_from(model).where(model.workspace_id == UUID(other["id"]))) == 0


def test_brand_demo_requires_images_and_rolls_back_without_partial_records(database, brand_api):
    from app.brand_demo import populate

    _, cb, brand, _, _, owner, _ = brand_api
    with database.sessions() as db:
        with pytest.raises(ValueError, match="image"):
            populate(db, settings(), UUID(cb.split("/")[4]), UUID(owner["id"]), date(2026, 10, 27))
        assert db.scalar(select(func.count()).select_from(BrandPartner)) == 0
        assert db.scalar(select(func.count()).select_from(ContentPlan)) == 0


def test_brand_demo_refuses_non_development_before_writes(database, brand_api):
    from app.brand_demo import populate

    _, cb, brand, _, _, owner, _ = brand_api
    with database.sessions() as db:
        with pytest.raises(ValueError, match="development"):
            populate(db, Settings(environment="test"), UUID(cb.split("/")[4]), UUID(owner["id"]), date(2026, 10, 27))
        assert db.scalar(select(func.count()).select_from(BrandPartner)) == 0


def test_brand_demo_collision_rolls_back_new_rows_without_overwriting_existing_data(client, database, brand_api):
    from app.brand_demo import identity, populate

    _, cb, brand, _, _, owner, _ = brand_api
    ok(upload(client, cb, brand), 201)
    wid, uid = UUID(cb.split("/")[4]), UUID(owner["id"])
    with database.sessions() as db:
        existing = BrandPartner(id=identity(wid, "partners", 0), workspace_id=wid, name="不要覆盖此记录", kind="person", notes="手动资料")
        db.add(existing)
        db.commit()
        with pytest.raises(ValueError, match="refusing overwrite"):
            populate(db, settings(), wid, uid, date(2026, 10, 27))
        db.refresh(existing)
        assert existing.notes == "手动资料"
        assert db.scalar(select(func.count()).select_from(ContentPlan).where(ContentPlan.workspace_id == wid)) == 0
        assert db.scalar(select(func.count()).select_from(BrandPartner).where(BrandPartner.workspace_id == wid)) == 1
