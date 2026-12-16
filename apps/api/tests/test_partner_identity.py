from pathlib import Path
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import inspect, select, text

from app.db import Database
from app.main import create_app
from app.models import BrandPartner, Membership
from test_brand import brand_api, brief_data, partner_data, project_api
from test_catalog import auth, catalog, error, join, ok
from test_owner_hardening import audit_count, proposal_rows


MAX_EMAIL = "a" * 64 + "@" + "b" * 63 + "." + "c" * 63 + "." + "d" * 61


@pytest.mark.parametrize("fields,expected", [
    ({}, None), ({"email": None}, None), ({"email": ""}, None),
    ({"email": " \t "}, None),
    ({"email": "  Studio.Contact@EXAMPLE.COM  "}, "studio.contact@example.com"),
    ({"email": MAX_EMAIL}, MAX_EMAIL),
], ids=["omitted", "null", "empty", "blank", "normalized", "max-254"])
def test_partner_email_persists_across_app_and_pool_restart(client, brand_api, database, fields, expected):
    base, *_, token = brand_api
    partner = ok(client.post(base + "/partners", json=partner_data(**fields)), 201)
    assert partner["email"] == expected
    assert str(UUID(partner["id"])) == partner["id"]
    with database.sessions() as db:
        assert db.get(BrandPartner, UUID(partner["id"])).email == expected
        schema = db.scalar(text("SELECT current_schema()"))
    database.engine.dispose()
    restarted_db = Database(database.engine.url.render_as_string(hide_password=False), schema=schema)
    try:
        with TestClient(create_app(database=restarted_db)) as restarted:
            restarted.cookies.set("bcp_session", token)
            assert ok(restarted.get(base + "/partners"))["items"] == [partner]
    finally:
        restarted_db.engine.dispose()


@pytest.mark.parametrize("email", ["not-an-email", "a@", "@example.com", "a b@example.com", "a\x00@example.com", MAX_EMAIL + "d", 123, []])
def test_partner_email_invalid_create_is_atomic(client, brand_api, database, email):
    base = brand_api[0]
    before = audit_count(database)
    error(client.post(base + "/partners", json=partner_data(email=email)), 422, "invalid_input")
    assert ok(client.get(base + "/partners"))["total"] == 0
    assert audit_count(database) == before


@pytest.mark.parametrize("role", ["owner", "admin", "member", "viewer"])
@pytest.mark.parametrize("email", [None, "studio@example.com"], ids=["legacy-null", "contact-email"])
def test_partner_identity_keys_rejected_atomically_for_writers(client, brand_api, register, database, role, email):
    base, cb, brand, *_, owner_token = brand_api
    partner = ok(client.post(base + "/partners", json=partner_data(email=email)), 201)
    brief = ok(client.post(base + "/briefs", json=brief_data(brand)), 201)
    bp = base + "/briefs/" + brief["id"]
    ok(client.post(bp + "/proposals", json={"partner_id": partner["id"], "amount_minor": 1, "due_date": "2028-03-31"}), 201)
    if role != "owner":
        join(client, register, cb, owner_token, role)
    partners_before = ok(client.get(base + "/partners"))
    proposals_before = proposal_rows(database, partner["workspace_id"])
    before = audit_count(database)
    attempts = {
        "name": "Other studio", "kind": "person", "specialty": "Video", "contact": "New contact",
        "email": "other@example.com", "id": str(uuid4()), "workspace_id": str(uuid4()), "unknown": "no",
    }
    for mixed in [False, True]:
        for key, value in attempts.items():
            # Even unchanged and null identity keys are forbidden, not silently ignored.
            for candidate in [value, partner.get(key), None]:
                payload = {"version": partner["version"], key: candidate}
                if mixed:
                    payload["notes"] = "Must not be saved"
                error(client.patch(base + "/partners/" + partner["id"], json=payload), 422, "invalid_input")
                assert ok(client.get(base + "/partners")) == partners_before
                assert ok(client.get(bp)) == brief
                assert proposal_rows(database, partner["workspace_id"]) == proposals_before
                assert audit_count(database) == before
    response = client.patch(base + "/partners/" + partner["id"], json={"version": partner["version"], "notes": "Allowed note"})
    if role == "viewer":
        error(response, 403, "forbidden")
        assert ok(client.get(base + "/partners")) == partners_before
        assert audit_count(database) == before
        return
    revised = ok(response)
    assert revised["notes"] == "Allowed note"
    assert revised["version"] == partner["version"] + 1
    assert revised["email"] == email


@pytest.mark.parametrize("role", ["owner", "admin", "member", "viewer", "outsider"])
def test_partner_notes_and_archive_permissions(client, brand_api, register, database, role):
    base, cb, *_, owner_token = brand_api
    partner = ok(client.post(base + "/partners", json=partner_data()), 201)
    path = base + "/partners/" + partner["id"]
    if role == "outsider":
        register("outsider@example.com")
    elif role != "owner":
        join(client, register, cb, owner_token, role)
    before = audit_count(database)
    response = client.patch(path, json={"version": 1, "notes": "Allowed note"})
    if role in {"viewer", "outsider"}:
        error(response, 403 if role == "viewer" else 404, "forbidden" if role == "viewer" else "workspace_not_found")
        assert audit_count(database) == before
    else:
        partner = ok(response)
        assert partner["notes"] == "Allowed note"
    before = audit_count(database)
    response = client.patch(path, json={"version": partner["version"], "archived": True})
    if role in {"owner", "admin"}:
        archived = ok(response)
        assert archived["archived"] is True
        error(client.patch(path, json={"version": archived["version"], "notes": "Locked"}), 409, "catalog_archived")
        restored = ok(client.patch(path, json={"version": archived["version"], "archived": False}))
        assert restored["id"] == partner["id"] and restored["email"] is None
    else:
        error(response, 404 if role == "outsider" else 403, "workspace_not_found" if role == "outsider" else "forbidden")
        assert audit_count(database) == before
    auth(client, owner_token)
    current = ok(client.get(base + "/partners"))["items"][0]
    assert current["notes"] == partner["notes"]


def test_partner_email_is_nonunique_unverified_contact_not_membership(client, brand_api, register, database):
    base, *_, owner_token = brand_api
    with database.sessions() as db:
        before = list(db.scalars(select(Membership.id)))
    partners = [ok(client.post(base + "/partners", json=partner_data(email="contact@example.com")), 201) for _ in range(2)]
    assert partners[0]["id"] != partners[1]["id"]
    register("contact@example.com")
    error(client.get(base + "/partners"), 404, "workspace_not_found")
    with database.sessions() as db:
        assert list(db.scalars(select(Membership.id))) == before
    auth(client, owner_token)
    assert ok(client.get(base + "/partners"))["total"] == 2


def test_partner_valid_notes_cannot_cross_workspace(client, brand_api, database):
    base = brand_api[0]
    partner = ok(client.post(base + "/partners", json=partner_data()), 201)
    other = ok(client.post("/api/v1/workspaces", json={"name": "Other", "kind": "client"}))
    path = f"/api/v1/workspaces/{other['id']}/brand/partners/{partner['id']}"
    before = audit_count(database)
    error(client.patch(path, json={"version": 1, "notes": "Foreign note"}), 404, "partner_not_found")
    assert ok(client.get(base + "/partners"))["items"] == [partner]
    assert audit_count(database) == before


def test_partner_contact_email_is_frozen_in_project_snapshot(client, brand_api, database):
    base, _, brand, *_ = brand_api
    partner = ok(client.post(base + "/partners", json=partner_data(email=" Studio@EXAMPLE.COM ")), 201)
    brief = ok(client.post(base + "/briefs", json=brief_data(brand)), 201)
    bp = base + "/briefs/" + brief["id"]
    ready = ok(client.patch(bp, json={"version": brief["version"], "status": "ready"}))
    proposal = ok(client.post(bp + "/proposals", json={"partner_id": partner["id"], "amount_minor": 1, "due_date": "2028-03-31"}), 201)
    confirmed = {"version": ready["version"], "proposal_id": proposal["id"], "proposal_version": proposal["version"]}
    project = ok(client.post(bp + "/start-project", json=confirmed))
    assert project["scope_snapshot"]["partner"] == partner
    assert project["scope_snapshot"]["partner"]["email"] == "studio@example.com"
    path = base + "/partners/" + partner["id"]
    before = audit_count(database)
    error(client.patch(path, json={"version": 1, "email": None, "notes": "No"}), 422, "invalid_input")
    assert audit_count(database) == before
    revised = ok(client.patch(path, json={"version": 1, "notes": "Later notes"}))
    archived = ok(client.patch(path, json={"version": revised["version"], "archived": True}))
    assert archived["id"] == partner["id"] and archived["email"] == "studio@example.com"
    assert ok(client.get(base + "/projects/" + project["id"])) == project
    before = audit_count(database)
    assert ok(client.post(bp + "/start-project", json=confirmed)) == project
    assert audit_count(database) == before


def test_partner_email_additive_migration_preserves_legacy_data_and_snapshot(client, project_api, database):
    base, pp, project, bp, _, _, partner, *_ = project_api
    config = Config(str(Path(__file__).parents[1] / "alembic.ini"))
    config.set_main_option("script_location", str(Path(__file__).parents[1] / "migrations"))
    with database.engine.begin() as conn:
        config.attributes["connection"] = conn
        command.downgrade(config, "0004_module04")
        assert "email" not in {column["name"] for column in inspect(conn).get_columns("brand_partners")}
        # Simulate a pre-0005 snapshot without adding any inferred contact email.
        conn.execute(text("UPDATE brand_projects SET scope_snapshot = jsonb_set(scope_snapshot, '{partner}', (scope_snapshot->'partner') - 'email')"))
        tables = {
            name: ", ".join(f'"{column}"' for column in inspect(conn).get_pk_constraint(name)["constrained_columns"])
            for name in inspect(conn).get_table_names() if name != "alembic_version"
        }
        before = {name: conn.execute(text(f'SELECT * FROM "{name}" ORDER BY {order}')).mappings().all() for name, order in tables.items()}
        command.upgrade(config, "0005_partner_identity")
        assert conn.scalar(text("SELECT version_num FROM alembic_version")) == "0005_partner_identity"
        email_column = next(column for column in inspect(conn).get_columns("brand_partners") if column["name"] == "email")
        assert email_column["nullable"] is True and email_column["type"].length == 254
        assert email_column["default"] is None
        for name, order in tables.items():
            after = conn.execute(text(f'SELECT * FROM "{name}" ORDER BY {order}')).mappings().all()
            if name == "brand_partners":
                assert all(row["email"] is None for row in after)
                after = [{key: value for key, value in row.items() if key != "email"} for row in after]
            assert after == before[name]
        command.upgrade(config, "head")
    legacy_project = ok(client.get(pp))
    assert "email" not in legacy_project["scope_snapshot"]["partner"]
    legacy_partner = ok(client.get(base + "/partners"))["items"][0]
    assert legacy_partner["email"] is None
    error(client.patch(base + "/partners/" + partner["id"], json={"version": 1, "email": "guess@example.com", "notes": "No"}), 422, "invalid_input")
    ok(client.patch(base + "/partners/" + partner["id"], json={"version": 1, "notes": "Updated legacy notes"}))
    assert ok(client.get(pp)) == legacy_project
    assert ok(client.post(bp + "/start-project", json={"version": 1, "proposal_id": project["scope_snapshot"]["proposal"]["id"], "proposal_version": 1})) == legacy_project
