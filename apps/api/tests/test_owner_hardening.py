from uuid import UUID

import pytest
from sqlalchemy import func, select

from app.models import AuditEvent, BrandProposal
from test_brand import brand_api, brief_data, partner_data, project_api, task_create
from test_catalog import catalog, error, ok


@pytest.fixture
def ready_proposal(client, brand_api):
    base, _, brand, *_ = brand_api
    partner = ok(client.post(base + "/partners", json=partner_data()), 201)
    brief = ok(client.post(base + "/briefs", json=brief_data(brand)), 201)
    bp = base + "/briefs/" + brief["id"]
    ready = ok(client.patch(bp, json={"version": brief["version"], "status": "ready"}))
    proposal = ok(client.post(bp + "/proposals", json={"partner_id": partner["id"], "amount_minor": 8000, "due_date": "2028-03-31"}), 201)
    return base, bp, ready, proposal


def audit_count(database):
    with database.sessions() as db:
        return db.scalar(select(func.count()).select_from(AuditEvent))


def proposal_rows(database, workspace_id):
    with database.sessions() as db:
        rows = db.execute(select(BrandProposal.__table__).where(BrandProposal.workspace_id == UUID(workspace_id))).mappings()
        return {str(row["id"]): dict(row) for row in rows}


def change_data(project, **changes):
    return {"project_version": project["version"], "title": "Extra crop", "reason": "New format", "scope": "Three photographs and square crop", "delta_amount_minor": 2000, **changes}


@pytest.mark.parametrize("revision", ["missing", None, 0, -1, True, "1", 1.5])
def test_start_requires_displayed_proposal_revision(client, ready_proposal, database, revision):
    base, bp, brief, proposal = ready_proposal
    payload = {"version": brief["version"], "proposal_id": proposal["id"]}
    if revision != "missing":
        payload["proposal_version"] = revision
    before = audit_count(database)
    error(client.post(bp + "/start-project", json=payload), 422, "invalid_input")
    assert ok(client.get(bp)) == brief
    assert ok(client.get(base + "/projects"))["items"] == []
    assert audit_count(database) == before


@pytest.mark.parametrize("field,value", [("amount_minor", 12000), ("due_date", "2028-04-10"), ("notes", "Revised terms"), ("partner_id", None)])
def test_start_rejects_old_quote_even_with_refreshed_brief(client, ready_proposal, database, field, value):
    base, bp, ready, proposal = ready_proposal
    if field == "partner_id":
        value = ok(client.post(base + "/partners", json=partner_data(name="Other studio")), 201)["id"]
    revised = ok(client.patch(bp + "/proposals/" + proposal["id"], json={"version": proposal["version"], field: value}))
    fresh_brief = ok(client.get(bp))
    assert fresh_brief["version"] == ready["version"] + 1
    stale = {"version": fresh_brief["version"], "proposal_id": proposal["id"], "proposal_version": proposal["version"]}
    before = audit_count(database)
    error(client.post(bp + "/start-project", json=stale), 409, "version_conflict")
    assert ok(client.get(bp)) == fresh_brief
    assert ok(client.get(base + "/projects"))["items"] == []
    assert audit_count(database) == before
    project = ok(client.post(bp + "/start-project", json={**stale, "proposal_version": revised["version"]}))
    assert project["scope_snapshot"]["proposal"][field] == value
    assert project["scope_snapshot"]["proposal"]["version"] == revised["version"]
    assert project["amount_minor"] == revised["amount_minor"]
    assert project["due_date"] == revised["due_date"]
    before = audit_count(database)
    # Once frozen, retries of the same proposal return the existing project,
    # even when both supplied revisions are older than the frozen sources.
    assert ok(client.post(bp + "/start-project", json={**stale, "version": ready["version"]})) == project
    assert ok(client.get(base + "/projects"))["items"] == [project]
    assert audit_count(database) == before


@pytest.mark.parametrize("revision", ["missing", None, 0, -1, True, "1", 1.5])
def test_change_requires_form_project_revision(client, project_api, database, revision):
    _, pp, project, *_ = project_api
    payload = change_data(project)
    if revision == "missing":
        del payload["project_version"]
    else:
        payload["project_version"] = revision
    before = audit_count(database)
    error(client.post(pp + "/changes", json=payload), 422, "invalid_input")
    assert ok(client.get(pp)) == project
    assert ok(client.get(pp + "/changes"))["items"] == []
    assert audit_count(database) == before


@pytest.mark.parametrize("mutation", ["approved_change", "task_write"])
def test_change_rejects_stale_pre_submit_form_without_mutation(client, project_api, database, mutation):
    _, pp, opened_project, *_ = project_api
    stale_form = change_data(opened_project, scope=opened_project["current_scope"])
    if mutation == "approved_change":
        change = ok(client.post(pp + "/changes", json=change_data(opened_project)), 201)
        ok(client.post(pp + "/changes/" + change["id"] + "/review", json={"version": change["version"], "decision": "approved"}))
    else:
        task_create(client, pp)
    current = ok(client.get(pp))
    changes = ok(client.get(pp + "/changes"))
    assert current["version"] > opened_project["version"]
    before = audit_count(database)
    error(client.post(pp + "/changes", json=stale_form), 409, "version_conflict")
    assert ok(client.get(pp)) == current
    assert ok(client.get(pp + "/changes")) == changes
    assert audit_count(database) == before
    fresh = ok(client.post(pp + "/changes", json=change_data(current, scope=current["current_scope"])), 201)
    ok(client.post(pp + "/changes/" + fresh["id"] + "/review", json={"version": fresh["version"], "decision": "approved"}))
    assert ok(client.get(pp))["current_scope"] == current["current_scope"]


@pytest.mark.parametrize("field", ["reason", "scope"])
@pytest.mark.parametrize("value", ["", "   ", "\t\r\n", "\u3000\u00a0", "x" * 4001, " " + "x" * 3999 + " ", "invalid\x00text"], ids=["empty", "spaces", "linebreaks", "unicode-spaces", "overlong", "padded-overlong", "nul"])
def test_change_rejects_blank_or_invalid_text_atomically(client, project_api, database, field, value):
    _, pp, project, *_ = project_api
    before = audit_count(database)
    error(client.post(pp + "/changes", json=change_data(project, **{field: value})), 422, "invalid_input")
    assert ok(client.get(pp)) == project
    assert ok(client.get(pp + "/changes"))["items"] == []
    assert audit_count(database) == before


@pytest.mark.parametrize("text", [" \tX\r\n ", "x" * 4000], ids=["preserve-whitespace", "max-length"])
def test_change_preserves_nonblank_content_and_post_create_baseline(client, project_api, database, text):
    from app.models import BrandChange
    from uuid import UUID

    _, pp, project, *_ = project_api
    change = ok(client.post(pp + "/changes", json=change_data(project, reason=text, scope=text)), 201)
    assert change["reason"] == change["scope"] == text
    assert "project_version" not in change and "base_project_version" not in change
    with database.sessions() as db:
        assert db.get(BrandChange, UUID(change["id"])).base_project_version == project["version"] + 1
    assert ok(client.get(pp))["version"] == project["version"] + 1
    approved = ok(client.post(pp + "/changes/" + change["id"] + "/review", json={"version": change["version"], "decision": "approved"}))
    assert approved["reason"] == approved["scope"] == text
    current = ok(client.get(pp))
    assert current["current_scope"] == text
    assert current["scope_snapshot"] == project["scope_snapshot"]
    assert current["version"] == project["version"] + 2


def test_partner_identity_rejection_preserves_confirmation_and_frozen_identity(client, ready_proposal, database):
    base, bp, brief, proposal = ready_proposal
    partner = ok(client.get(base + "/partners"))["items"][0]
    opened = {"version": brief["version"], "proposal_id": proposal["id"], "proposal_version": proposal["version"]}
    before = audit_count(database)
    error(client.patch(base + "/partners/" + partner["id"], json={"version": partner["version"], "name": "Studio B", "notes": "No"}), 422, "invalid_input")
    assert ok(client.get(base + "/partners"))["items"] == [partner]
    assert ok(client.get(bp)) == brief
    assert ok(client.get(bp + "/proposals"))["items"] == [proposal]
    assert audit_count(database) == before
    project = ok(client.post(bp + "/start-project", json=opened))
    assert project["scope_snapshot"]["partner"] == partner
    assert project["scope_snapshot"]["proposal"]["partner_name"] == "Studio"
    before = audit_count(database)
    error(client.patch(base + "/partners/" + partner["id"], json={"version": partner["version"], "name": "Studio C"}), 422, "invalid_input")
    assert audit_count(database) == before
    assert ok(client.get(base + "/projects/" + project["id"])) == project
    assert ok(client.post(bp + "/start-project", json=opened)) == project


def test_partner_notes_invalidates_open_confirmation_and_freezes_notes(client, ready_proposal, database):
    base, bp, brief, proposal = ready_proposal
    partner = ok(client.get(base + "/partners"))["items"][0]
    assert partner["name"] == proposal["partner_name"] == "Studio"
    opened = {"version": brief["version"], "proposal_id": proposal["id"], "proposal_version": proposal["version"]}
    revised = ok(client.patch(base + "/partners/" + partner["id"], json={"version": partner["version"], "notes": "Revised notes"}))
    before = audit_count(database)
    error(client.post(bp + "/start-project", json=opened), 409, "version_conflict")
    assert ok(client.get(base + "/projects"))["items"] == []
    assert audit_count(database) == before
    fresh_brief = ok(client.get(bp))
    fresh_proposal = ok(client.get(bp + "/proposals"))["items"][0]
    assert fresh_brief["version"] == brief["version"] + 1
    assert fresh_proposal["version"] == proposal["version"] + 1
    assert fresh_proposal["partner_name"] == "Studio"
    project = ok(client.post(bp + "/start-project", json={"version": fresh_brief["version"], "proposal_id": fresh_proposal["id"], "proposal_version": fresh_proposal["version"]}))
    assert project["scope_snapshot"]["partner"]["name"] == "Studio"
    assert project["scope_snapshot"]["partner"]["notes"] == "Revised notes"
    assert project["scope_snapshot"]["proposal"]["partner_name"] == "Studio"
    converted = ok(client.get(bp))
    ok(client.patch(base + "/partners/" + partner["id"], json={"version": revised["version"], "notes": "Later notes"}))
    assert ok(client.get(bp)) == converted
    assert ok(client.get(base + "/projects/" + project["id"])) == project
    assert ok(client.post(bp + "/start-project", json=opened)) == project


def test_partner_notes_rejects_mixed_brief_and_proposal_snapshots(client, ready_proposal, database):
    base, bp, brief, proposal = ready_proposal
    assert proposal["partner_name"] == "Studio"
    partner = ok(client.get(base + "/partners"))["items"][0]
    ok(client.patch(base + "/partners/" + partner["id"], json={"version": partner["version"], "notes": "Revised notes"}))
    refreshed_brief = ok(client.get(bp))
    assert refreshed_brief["version"] == brief["version"] + 1
    mixed = {"version": refreshed_brief["version"], "proposal_id": proposal["id"], "proposal_version": proposal["version"]}
    before = audit_count(database)
    error(client.post(bp + "/start-project", json=mixed), 409, "version_conflict")
    assert ok(client.get(bp)) == refreshed_brief
    assert ok(client.get(base + "/projects"))["items"] == []
    assert audit_count(database) == before
    refreshed_proposal = ok(client.get(bp + "/proposals"))["items"][0]
    assert refreshed_proposal["version"] == proposal["version"] + 1
    assert refreshed_proposal["partner_name"] == "Studio"
    project = ok(client.post(bp + "/start-project", json={**mixed, "proposal_version": refreshed_proposal["version"]}))
    assert project["scope_snapshot"]["partner"]["name"] == "Studio"
    assert project["scope_snapshot"]["partner"]["notes"] == "Revised notes"
    assert project["scope_snapshot"]["proposal"]["partner_name"] == "Studio"
    assert project["scope_snapshot"]["proposal"]["version"] == refreshed_proposal["version"]
    assert ok(client.post(bp + "/start-project", json=mixed)) == project


@pytest.mark.parametrize("field,value", [("name", "Studio B"), ("contact", "New contact"), ("specialty", "Video"), ("notes", "New terms"), ("kind", "person"), ("archived", True)])
def test_partner_update_invalidates_only_linked_editable_briefs_once(client, ready_proposal, brand_api, database, field, value):
    base, bp, ready, proposal = ready_proposal
    brand = brand_api[2]
    partner = ok(client.get(base + "/partners"))["items"][0]
    other_partner = ok(client.post(base + "/partners", json=partner_data(name="Unrelated studio")), 201)

    def make_brief(title, status, partner_ids):
        brief = ok(client.post(base + "/briefs", json=brief_data(brand, title=title)), 201)
        path = base + "/briefs/" + brief["id"]
        for partner_id in partner_ids:
            ok(client.post(path + "/proposals", json={"partner_id": partner_id, "amount_minor": 8000, "due_date": "2028-03-31"}), 201)
        if status != "draft":
            brief = ok(client.patch(path, json={"version": brief["version"], "status": status}))
        return path, brief

    draft_path, draft = make_brief("Two linked proposals", "draft", [partner["id"], partner["id"]])
    archived_path, archived = make_brief("Archived linked brief", "archived", [partner["id"]])
    unrelated_path, unrelated = make_brief("Other partner only", "ready", [other_partner["id"]])
    empty_path, empty = make_brief("No proposals", "draft", [])
    ok(client.post(bp + "/proposals", json={"partner_id": other_partner["id"], "amount_minor": 9000, "due_date": "2028-03-31"}), 201)
    converted_path, converted_ready = make_brief("Frozen partner", "ready", [partner["id"]])
    converted_proposal = ok(client.get(converted_path + "/proposals"))["items"][0]
    confirmed = {"version": converted_ready["version"], "proposal_id": converted_proposal["id"], "proposal_version": converted_proposal["version"]}
    project = ok(client.post(converted_path + "/start-project", json=confirmed))
    converted = ok(client.get(converted_path))
    workspace_id = base.split("/")[4]
    before_proposals = proposal_rows(database, workspace_id)
    before_audit = audit_count(database)

    response = client.patch(base + "/partners/" + partner["id"], json={"version": partner["version"], field: value})
    if field in {"name", "contact", "specialty", "kind"}:
        error(response, 422, "invalid_input")
        assert ok(client.get(base + "/partners"))["items"] == [other_partner, partner]
        for path, before in [(bp, ready), (draft_path, draft), (archived_path, archived), (unrelated_path, unrelated), (empty_path, empty), (converted_path, converted)]:
            assert ok(client.get(path)) == before
        assert proposal_rows(database, workspace_id) == before_proposals
        assert audit_count(database) == before_audit
        assert ok(client.get(base + "/projects/" + project["id"])) == project
        assert ok(client.post(converted_path + "/start-project", json=confirmed)) == project
        return
    revised = ok(response)
    assert revised[field] == value and revised["version"] == partner["version"] + 1
    for path, before in [(bp, ready), (draft_path, draft)]:
        after = ok(client.get(path))
        assert after["version"] == before["version"] + 1
        assert after["updated_at"] != before["updated_at"]
        assert {**after, "version": before["version"], "updated_at": before["updated_at"]} == before
    for path, before in [(archived_path, archived), (unrelated_path, unrelated), (empty_path, empty), (converted_path, converted)]:
        assert ok(client.get(path)) == before
    assert next(row for row in ok(client.get(bp + "/proposals"))["items"] if row["id"] == proposal["id"])["version"] == proposal["version"] + 1
    after_proposals = proposal_rows(database, workspace_id)
    assert after_proposals.keys() == before_proposals.keys()
    for identifier, before in before_proposals.items():
        after = after_proposals[identifier]
        if str(before["partner_id"]) == partner["id"] and str(before["brief_id"]) in {ready["id"], draft["id"]}:
            assert after["version"] == before["version"] + 1
            assert after["updated_at"] != before["updated_at"]
            assert {**after, "version": before["version"], "updated_at": before["updated_at"]} == before
        else:
            assert after == before
    assert ok(client.get(base + "/projects/" + project["id"])) == project
    assert ok(client.post(converted_path + "/start-project", json=confirmed)) == project

    current_briefs = {path: ok(client.get(path)) for path in [bp, draft_path, archived_path, unrelated_path, empty_path, converted_path]}
    before_audit = audit_count(database)
    error(client.patch(base + "/partners/" + partner["id"], json={"version": partner["version"], "notes": "Stale edit"}), 409, "version_conflict")
    assert {path: ok(client.get(path)) for path in current_briefs} == current_briefs
    assert proposal_rows(database, workspace_id) == after_proposals
    assert audit_count(database) == before_audit
