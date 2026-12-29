from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier
import time
from uuid import UUID

import pytest


def auth(client, token):
    client.cookies.clear()
    client.cookies.set("bcp_session", token, domain="testserver.local", path="/")


def invite(client, wid, email="member@example.com", role="member"):
    result = client.post(f"/api/v1/workspaces/{wid}/invitations", json={"email": email, "role": role})
    assert result.status_code == 200, result.text
    return result.json()


def test_session_persistence_revocation_and_secret_storage(client, register, database):
    from fastapi.testclient import TestClient
    from sqlalchemy import select
    from app.main import create_app
    from app.models import User, SessionToken, AuditEvent
    user, token = register()
    with TestClient(create_app(database=database)) as restarted:
        restarted.cookies.set("bcp_session", token)
        assert restarted.get("/api/v1/auth/me").json()["id"] == user["id"]
    with database.sessions() as db:
        assert db.scalar(select(User)).password_hash.startswith("$argon2id$")
        assert db.scalar(select(SessionToken)).token_hash != token
        assert token not in str([a.details for a in db.scalars(select(AuditEvent))])
    assert client.post("/api/v1/auth/logout").status_code == 200
    auth(client, token)
    assert client.get("/api/v1/auth/me").status_code == 401


def test_account_normalization_updates_and_duplicate(client, register):
    user, token = register(" OWNER@EXAMPLE.COM ")
    assert user["email"] == "owner@example.com"
    assert client.patch("/api/v1/auth/me", json={"name": " Revised "}).json()["name"] == "Revised"
    assert client.patch("/api/v1/auth/me", json={"email": "other@example.com", "name": "X"}).status_code == 422
    assert client.post("/api/v1/auth/register", json={"email": "owner@example.com", "name": "X", "password": "Private-password-234"}).status_code == 409
    assert client.post("/api/v1/auth/login", json={"email": "owner@example.com", "password": "wrong"}).status_code == 401
    assert client.post("/api/v1/auth/login", json={"email": "OWNER@example.com", "password": "Private-password-234"}).status_code == 200


def test_workspace_isolation_and_owner_invariants(client, workspace, register):
    ws, owner, token = workspace
    wid = ws["id"]
    assert ws["role"] == "owner" and ws["member_count"] == 1
    assert ws["created_at"].endswith("Z")
    members = client.get(f"/api/v1/workspaces/{wid}/members").json()["items"]
    mid = members[0]["id"]
    assert client.patch(f"/api/v1/workspaces/{wid}/members/{mid}", json={"role": "member"}).status_code == 403
    assert client.delete(f"/api/v1/workspaces/{wid}/members/{mid}").status_code == 403
    assert client.post(f"/api/v1/workspaces/{wid}/leave").status_code == 403
    assert client.patch(f"/api/v1/workspaces/{wid}", json={"name": "New", "description": "D"}).json()["name"] == "New"
    register("outsider@example.com")
    assert client.get("/api/v1/workspaces").json() == {"items": []}
    for path in ["", "/members", "/invitations"]:
        assert client.get(f"/api/v1/workspaces/{wid}{path}").status_code == 404
    assert client.patch(f"/api/v1/workspaces/{wid}", json={"name": "Bad", "description": ""}).status_code == 404


def test_invite_preview_wrong_email_accept_replay_and_leave(client, workspace, register, database):
    from sqlalchemy import select
    from app.models import Invitation
    ws, owner, owner_token = workspace
    wid = ws["id"]
    issued = invite(client, wid)
    token = issued["token"]
    assert issued["invitation"]["created_at"].endswith("Z")
    assert issued["invitation"]["expires_at"].endswith("Z")
    assert client.get(f"/api/v1/workspaces/{wid}/invitations").json()["items"][0].get("token") is None
    preview = client.post("/api/v1/invitations/preview", json={"token": token})
    assert preview.status_code == 200
    assert "member@example.com" not in preview.text
    assert client.post("/api/v1/invitations/accept", json={"token": token}).status_code == 403
    assert client.post(f"/api/v1/workspaces/{wid}/invitations", json={"email": "member@example.com", "role": "viewer"}).status_code == 409
    member, member_token = register("member@example.com")
    assert client.post("/api/v1/invitations/accept", json={"token": token}).json()["role"] == "member"
    assert client.post("/api/v1/invitations/accept", json={"token": token}).status_code == 409
    assert len(client.get(f"/api/v1/workspaces/{wid}/members").json()["items"]) == 2
    assert client.patch(f"/api/v1/workspaces/{wid}", json={"name": "Bad", "description": ""}).status_code == 403
    assert client.get(f"/api/v1/workspaces/{wid}/invitations").status_code == 403
    with database.sessions() as db:
        assert db.scalar(select(Invitation)).token_hash != token
    assert client.post(f"/api/v1/workspaces/{wid}/leave").status_code == 200
    assert client.get(f"/api/v1/workspaces/{wid}").status_code == 404


@pytest.mark.parametrize("mode", ["expired", "revoked"])
def test_invitation_inactive_and_replacement(client, workspace, register, database, mode):
    from sqlalchemy import select
    from app.models import Invitation
    ws, owner, owner_token = workspace
    issued = invite(client, ws["id"])
    if mode == "revoked":
        assert client.post(f"/api/v1/workspaces/{ws['id']}/invitations/{issued['invitation']['id']}/revoke").json()["status"] == "revoked"
    else:
        with database.sessions.begin() as db:
            db.scalar(select(Invitation)).expires_at = datetime.now(UTC) - timedelta(seconds=1)
    assert client.post("/api/v1/invitations/preview", json={"token": issued["token"]}).json()["status"] == mode
    invite(client, ws["id"])
    register("member@example.com")
    result = client.post("/api/v1/invitations/accept", json={"token": issued["token"]})
    assert result.status_code == 410 and result.json()["error"]["code"] == f"invitation_{mode}"


@pytest.mark.parametrize("mode", ["demote", "remove", "remove_readd"])
def test_stale_inviter_is_rechecked(client, workspace, register, mode):
    ws, owner, owner_token = workspace
    wid = ws["id"]
    admin_inv = invite(client, wid, "admin@example.com", "admin")
    admin, admin_token = register("admin@example.com")
    assert client.post("/api/v1/invitations/accept", json={"token": admin_inv["token"]}).status_code == 200
    stale = invite(client, wid)
    auth(client, owner_token)
    admin_mid = next(m["id"] for m in client.get(f"/api/v1/workspaces/{wid}/members").json()["items"] if m["user_id"] == admin["id"])
    if mode == "demote":
        assert client.patch(f"/api/v1/workspaces/{wid}/members/{admin_mid}", json={"role": "member"}).status_code == 200
    else:
        assert client.delete(f"/api/v1/workspaces/{wid}/members/{admin_mid}").status_code == 200
        if mode == "remove_readd":
            replacement = invite(client, wid, "admin@example.com", "admin")
            auth(client, admin_token)
            assert client.post("/api/v1/invitations/accept", json={"token": replacement["token"]}).status_code == 200
    register("member@example.com")
    assert client.post("/api/v1/invitations/accept", json={"token": stale["token"]}).status_code == 403


def test_admin_cannot_manage_peers_owner_or_promote(client, workspace, register):
    ws, owner, owner_token = workspace
    wid = ws["id"]
    issued = invite(client, wid, "admin@example.com", "admin")
    admin, admin_token = register("admin@example.com")
    client.post("/api/v1/invitations/accept", json={"token": issued["token"]})
    members = client.get(f"/api/v1/workspaces/{wid}/members").json()["items"]
    for member in members:
        assert client.patch(f"/api/v1/workspaces/{wid}/members/{member['id']}", json={"role": "viewer"}).status_code == 403
        assert client.delete(f"/api/v1/workspaces/{wid}/members/{member['id']}").status_code == 403
    assert client.post(f"/api/v1/workspaces/{wid}/invitations", json={"email": "peer@example.com", "role": "admin"}).status_code == 403
    assert client.patch(f"/api/v1/workspaces/{wid}", json={"name": "Admin edit", "description": ""}).status_code == 200


def test_concurrent_accept_one_membership(client, workspace, register, database):
    from fastapi.testclient import TestClient
    from app.main import create_app
    ws, owner, owner_token = workspace
    issued = invite(client, ws["id"])
    user, token = register("member@example.com")
    barrier = Barrier(2)
    def accept(_):
        with TestClient(create_app(database=database), headers={"Origin": "http://127.0.0.1:3000"}) as other:
            other.cookies.set("bcp_session", token)
            barrier.wait(timeout=10)
            return other.post("/api/v1/invitations/accept", json={"token": issued["token"]}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(accept, range(2))) == [200, 409]
    assert client.get(f"/api/v1/workspaces/{ws['id']}").json()["member_count"] == 2


def test_session_absolute_expiry(client, register, database):
    from sqlalchemy import select
    from app.models import SessionToken
    register()
    with database.sessions.begin() as db:
        session = db.scalar(select(SessionToken))
        assert timedelta(days=6, hours=23) < session.expires_at - datetime.now(UTC) <= timedelta(days=7)
        session.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    assert client.get("/api/v1/auth/me").status_code == 401


@pytest.mark.parametrize("role", ["member", "viewer"])
def test_readonly_roles_and_manager_removal(client, workspace, register, role):
    ws, _, owner_token = workspace
    wid = ws["id"]
    issued = invite(client, wid, "readonly@example.com", role)
    user, token = register("readonly@example.com")
    assert client.post("/api/v1/invitations/accept", json={"token": issued["token"]}).status_code == 200
    member = next(m for m in client.get(f"/api/v1/workspaces/{wid}/members").json()["items"] if m["user_id"] == user["id"])
    assert client.patch(f"/api/v1/workspaces/{wid}/members/{member['id']}", json={"role": "member"}).status_code == 403
    assert client.delete(f"/api/v1/workspaces/{wid}/members/{member['id']}").status_code == 403
    assert client.post(f"/api/v1/workspaces/{wid}/invitations", json={"email": "x@example.com", "role": "viewer"}).status_code == 403
    auth(client, owner_token)
    assert client.patch(f"/api/v1/workspaces/{wid}/members/{member['id']}", json={"role": "viewer"}).status_code == 200
    assert client.delete(f"/api/v1/workspaces/{wid}/members/{member['id']}").status_code == 200
    auth(client, token)
    assert client.get(f"/api/v1/workspaces/{wid}/members").status_code == 404


def test_concurrent_invites_and_cross_workspace_ids(client, workspace, register, database):
    from fastapi.testclient import TestClient
    from app.main import create_app
    ws, _, owner_token = workspace
    barrier = Barrier(2)
    def issue(_):
        with TestClient(create_app(database=database), headers={"Origin": "http://127.0.0.1:3000"}) as other:
            other.cookies.set("bcp_session", owner_token)
            barrier.wait(timeout=10)
            return other.post(f"/api/v1/workspaces/{ws['id']}/invitations", json={"email": "same@example.com", "role": "member"}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(issue, range(2))) == [200, 409]
    first_invitation = client.get(f"/api/v1/workspaces/{ws['id']}/invitations").json()["items"][0]
    first_member = client.get(f"/api/v1/workspaces/{ws['id']}/members").json()["items"][0]
    second = client.post("/api/v1/workspaces", json={"name": "Other", "kind": "creator"}).json()
    assert client.post(f"/api/v1/workspaces/{second['id']}/invitations/{first_invitation['id']}/revoke").status_code == 404
    assert client.delete(f"/api/v1/workspaces/{second['id']}/members/{first_member['id']}").status_code == 404


def test_duplicate_membership_and_nonexistent_invitation(client, workspace):
    ws, owner, token = workspace
    assert client.post(f"/api/v1/workspaces/{ws['id']}/invitations", json={"email": owner["email"], "role": "member"}).status_code == 409
    for endpoint in ["preview", "accept"]:
        assert client.post(f"/api/v1/invitations/{endpoint}", json={"token": "x" * 43}).status_code == 404


def test_audit_contains_only_safe_metadata(client, workspace, database):
    from sqlalchemy import select
    from app.models import AuditEvent
    ws, user, token = workspace
    issued = invite(client, ws["id"])
    client.post(f"/api/v1/workspaces/{ws['id']}/invitations/{issued['invitation']['id']}/revoke")
    with database.sessions() as db:
        rows = db.scalars(select(AuditEvent)).all()
        assert {"account.register", "workspace.create", "invitation.create", "invitation.revoke"}.issubset({r.action for r in rows})
        content = str([r.details for r in rows])
        for secret in [token, issued["token"], "Private-password-234", "member@example.com"]:
            assert secret not in content


def test_migration_roundtrip_and_metadata(database):
    from pathlib import Path
    from alembic import command
    from alembic.config import Config
    from alembic.autogenerate import compare_metadata
    from alembic.migration import MigrationContext
    from sqlalchemy import inspect
    from app.models import Base
    # Match normal application registration without depending on test order.
    from app import (  # noqa: F401
        complaint_models, finance_models, governance_models, inbox_models,
        library_models, messaging_models, platform_models, resource_models,
    )
    config = Config(str(Path(__file__).parents[1] / "alembic.ini"))
    config.set_main_option("script_location", str(Path(__file__).parents[1] / "migrations"))
    with database.engine.begin() as connection:
        assert compare_metadata(MigrationContext.configure(connection), Base.metadata) == []
        config.attributes["connection"] = connection
        command.downgrade(config, "base")
        assert inspect(connection).get_table_names() == ["alembic_version"]
        command.upgrade(config, "head")
        assert set(inspect(connection).get_table_names()) == {"users", "sessions", "workspaces", "memberships", "invitations", "audit_events", "alembic_version", "catalog_brands", "catalog_categories", "catalog_products", "catalog_skus", "catalog_media", "content_plans", "content_plan_items", "content_plan_item_media", "brand_partners", "brand_briefs", "brand_brief_media", "brand_proposals", "brand_projects", "brand_tasks", "brand_submissions", "brand_submission_media", "brand_changes", "brand_asset_favorites", "brand_deliverables", "brand_source_versions", "brand_source_media", "media_cleanup", "creator_profiles", "cooperations", "cooperation_quotes", "cooperation_media", "cooperation_events", "creator_production_tasks", "creator_production_uploads", "creator_production_submissions", "cooperation_changes", "engagements", "order_allocations", "market_listings", "marketplace_media", "market_consultations", "market_applications", "project_milestones", "creative_plans", "creative_revisions", "detail_page_documents", "detail_page_versions", "page_artifacts", "submission_feedback", "finance_budgets", "finance_entries", "finance_settlements", "finance_receipts", "finance_change_links", "library_assets", "library_asset_revisions", "library_reuses", "messaging_conversations", "messaging_messages", "messaging_participants", "messaging_read_cursors", "team_resources", "resource_unavailability", "resource_bookings", "resource_booking_items", "inbox_read_receipts", "platform_administrators", "platform_account_statuses", "platform_account_actions"} | {"public_content_restrictions", "public_content_actions", "content_complaints", "content_complaint_actions"} | {"cooperation_terminations", "public_profiles", "service_categories", "listing_service_categories"} | {"formal_submission_videos", "formal_video_uploads", "cooperation_disputes", "cooperation_dispute_entries"} | {"evidence_embedding", "evidence_index_runs", "market_creator_invitations", "page_block_generations", "platform_security_events"}


@pytest.mark.parametrize("mutation", ["demote", "remove"])
def test_accept_blocks_and_rechecks_concurrent_inviter_mutation(client, workspace, register, database, mutation):
    from fastapi.testclient import TestClient
    from sqlalchemy import select, text
    from app.main import create_app
    from app.models import Membership, Workspace
    ws, _, owner_token = workspace
    admin_inv = invite(client, ws["id"], "admin@example.com", "admin")
    admin, _ = register("admin@example.com")
    assert client.post("/api/v1/invitations/accept", json={"token": admin_inv["token"]}).status_code == 200
    pending = invite(client, ws["id"])
    _, member_token = register("member@example.com")

    def accept():
        with TestClient(create_app(database=database), headers={"Origin": "http://127.0.0.1:3000"}) as other:
            other.cookies.set("bcp_session", member_token)
            return other.post("/api/v1/invitations/accept", json={"token": pending["token"]}).status_code

    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == UUID(ws["id"])).with_for_update())
        blocker_pid = controller.scalar(text("SELECT pg_backend_pid()"))
        target = controller.scalar(select(Membership).where(Membership.user_id == UUID(admin["id"])))
        if mutation == "demote":
            target.role = "member"
        else:
            controller.delete(target)
        controller.flush()
        future = pool.submit(accept)
        observed_lock = False
        try:
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                with database.engine.connect() as observer:
                    observed_lock = observer.scalar(text("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE :pid = ANY(pg_blocking_pids(pid)))"), {"pid": blocker_pid})
                if observed_lock:
                    break
                time.sleep(0.02)
        finally:
            controller.commit()
        assert observed_lock, "Acceptance never waited for the workspace transaction"
        assert future.result(timeout=10) == 403
    assert client.get(f"/api/v1/workspaces/{ws['id']}").status_code == 404


def test_audit_failure_rolls_back_workspace_update(client, workspace, database):
    from sqlalchemy import text
    ws, _, _ = workspace
    with database.engine.begin() as connection:
        connection.execute(text("CREATE FUNCTION reject_workspace_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit unavailable'; END $$"))
        connection.execute(text("CREATE TRIGGER reject_workspace_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'workspace.update') EXECUTE FUNCTION reject_workspace_audit()"))
    result = client.patch(f"/api/v1/workspaces/{ws['id']}", json={"name": "Must roll back", "description": ""})
    assert result.status_code == 503
    assert client.get(f"/api/v1/workspaces/{ws['id']}").json()["name"] == "Brand"


def test_admin_manages_lower_roles_but_cannot_promote_admin(client, workspace, register):
    ws, _, owner_token = workspace
    wid = ws["id"]
    issued = invite(client, wid, "admin@example.com", "admin")
    _, admin_token = register("admin@example.com")
    assert client.post("/api/v1/invitations/accept", json={"token": issued["token"]}).status_code == 200
    issued = invite(client, wid)
    member, _ = register("member@example.com")
    assert client.post("/api/v1/invitations/accept", json={"token": issued["token"]}).status_code == 200
    auth(client, admin_token)
    mid = next(m["id"] for m in client.get(f"/api/v1/workspaces/{wid}/members").json()["items"] if m["user_id"] == member["id"])
    assert client.patch(f"/api/v1/workspaces/{wid}/members/{mid}", json={"role": "admin"}).status_code == 403
    assert client.patch(f"/api/v1/workspaces/{wid}/members/{mid}", json={"role": "viewer"}).status_code == 200
    pending = invite(client, wid, "pending@example.com", "viewer")
    assert client.post(f"/api/v1/workspaces/{wid}/invitations/{pending['invitation']['id']}/revoke").json()["status"] == "revoked"
    assert client.delete(f"/api/v1/workspaces/{wid}/members/{mid}").status_code == 200


def test_database_connection_uses_utc_even_if_server_default_changes(database):
    from sqlalchemy import text
    with database.engine.connect() as connection:
        assert connection.scalar(text("SHOW timezone")) == "UTC"
