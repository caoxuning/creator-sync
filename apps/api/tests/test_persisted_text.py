import pytest


INVALID_TEXT = "private-prefix\x00private-suffix"
ERROR = {"error": {"code": "invalid_input", "message": "Request data is invalid"}}
TEXT_CASES = [
    ("RegisterInput", "name", {"email": "new@example.com", "name": "New", "password": "Private-password-234"}),
    ("AccountInput", "name", {"name": "New"}),
    ("WorkspaceInput", "name", {"name": "New", "kind": "client"}),
    ("WorkspaceInput", "description", {"name": "New", "kind": "creator"}),
    ("WorkspaceUpdate", "name", {"name": "New", "description": "Valid"}),
    ("WorkspaceUpdate", "description", {"name": "New", "description": "Valid"}),
    ("RegisterInput", "email", {"email": "new@example.com", "name": "New", "password": "Private-password-234"}),
    ("LoginInput", "email", {"email": "new@example.com", "password": "Private-password-234"}),
    ("InvitationInput", "email", {"email": "new@example.com", "role": "member"}),
    ("InvitationInput", "role", {"email": "new@example.com", "role": "member"}),
    ("MemberInput", "role", {"role": "viewer"}),
    ("WorkspaceInput", "kind", {"name": "New", "kind": "client"}),
]


@pytest.mark.parametrize("model_name,field,payload", TEXT_CASES)
@pytest.mark.parametrize("value", ["\x00prefix", INVALID_TEXT, "suffix\x00"])
def test_persisted_text_validation_rejects_nul_and_redacts(model_name, field, payload, value):
    from pydantic import ValidationError
    from app import schemas

    with pytest.raises(ValidationError) as caught:
        getattr(schemas, model_name).model_validate({**payload, field: value})
    assert value not in str(caught.value)
    assert repr(value) not in str(caught.value)
    assert "Private-password-234" not in str(caught.value)


@pytest.mark.parametrize("model_name,field,payload", TEXT_CASES[:6])
def test_persisted_text_preserves_valid_unicode_and_whitespace(model_name, field, payload):
    from app import schemas

    value = "\u54c1\u724c\u5185\u5bb9\nNext line"
    data = getattr(schemas, model_name).model_validate({**payload, field: value})
    assert getattr(data, field) == value


REQUEST_CASES = [
    ("POST", "/api/v1/auth/register", "name", {"email": "new@example.com", "name": "New", "password": "Private-password-234"}),
    ("PATCH", "/api/v1/auth/me", "name", {"name": "New"}),
    ("POST", "/api/v1/workspaces", "name", {"name": "New", "kind": "client"}),
    ("POST", "/api/v1/workspaces", "description", {"name": "New", "kind": "creator"}),
    ("PATCH", "/api/v1/workspaces/{workspace_id}", "name", {"name": "New", "description": "Valid"}),
    ("PATCH", "/api/v1/workspaces/{workspace_id}", "description", {"name": "New", "description": "Valid"}),
]


@pytest.mark.parametrize("method,path,field,payload", REQUEST_CASES)
def test_nul_request_returns_redacted_422_and_keeps_persisted_state(client, workspace, database, method, path, field, payload, caplog):
    from sqlalchemy import func, select
    from app.models import AuditEvent, SessionToken, User, Workspace

    ws, owner, _ = workspace
    with database.sessions() as db:
        before = tuple(db.scalar(select(func.count()).select_from(model)) for model in [User, Workspace, SessionToken, AuditEvent])
    caplog.clear()
    response = client.request(method, path.format(workspace_id=ws["id"]), json={**payload, field: INVALID_TEXT})
    assert response.status_code == 422
    assert response.json() == ERROR
    assert "private-prefix" not in response.text and "private-prefix" not in caplog.text
    assert "Private-password-234" not in response.text and "Private-password-234" not in caplog.text
    with database.sessions() as db:
        after = tuple(db.scalar(select(func.count()).select_from(model)) for model in [User, Workspace, SessionToken, AuditEvent])
    assert after == before
    assert client.get("/api/v1/auth/me").json()["name"] == owner["name"]
    assert client.get(f"/api/v1/workspaces/{ws['id']}").json() == ws


@pytest.mark.parametrize("method,path,field,payload", REQUEST_CASES)
def test_nul_rejected_before_any_database_access(method, path, field, payload):
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    from app.config import Settings
    from app.main import create_app

    api = create_app(Settings(database_url="postgresql+psycopg://invalid:invalid@127.0.0.1:1/absent"))
    connection_attempts = []

    @event.listens_for(api.state.database.engine, "do_connect")
    def record_connection_attempt(*args):
        connection_attempts.append(True)

    with TestClient(api, headers={"Origin": "http://127.0.0.1:3000"}) as client:
        # Startup now retries the durable media outbox; the invalid request itself must not connect.
        connection_attempts.clear()
        client.cookies.set("bcp_session", "unused-session-credential-" + "a" * 43)
        response = client.request(method, path.format(workspace_id="00000000-0000-0000-0000-000000000001"), json={**payload, field: INVALID_TEXT})
    assert response.status_code == 422
    assert response.json() == ERROR
    assert connection_attempts == []


def test_password_nul_is_hashed_not_persisted_as_text():
    from app.schemas import RegisterInput
    from app.security import hash_password, verify_password

    password = "Private\x00password-234"
    data = RegisterInput(email="new@example.com", name="New", password=password)
    hashed = hash_password(data.password)
    assert "\x00" not in hashed and verify_password(hashed, password)
    assert not verify_password(hashed, password.replace("\x00", ""))
