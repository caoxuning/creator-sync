from datetime import UTC, datetime, timedelta

import pytest


def test_passwords_use_argon2_and_tokens_are_one_way():
    from app.security import hash_password, verify_password, new_token, token_digest
    hashed = hash_password("Long-private-password-12")
    assert hashed.startswith("$argon2id$")
    assert verify_password(hashed, "Long-private-password-12")
    assert not verify_password(hashed, "wrong")
    a, b = new_token(), new_token()
    assert a != b and len(a) >= 43
    assert len(token_digest(a)) == 64 and a not in token_digest(a)


@pytest.mark.parametrize("origin", [None, "http://localhost:3000", "http://127.0.0.1:3000.evil", "null", "http://127.0.0.1:3000/"])
def test_exact_origin_rejects_before_database(origin):
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.config import Settings
    with TestClient(create_app(Settings())) as client:
        response = client.post("/api/v1/auth/login", json={"email": "a@example.com", "password": "secret"}, headers={"Origin": origin} if origin else {})
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "origin_forbidden"


def test_openapi_does_not_require_database():
    from app.main import create_app
    from app.config import Settings
    schema = create_app(Settings(database_url="postgresql+psycopg://invalid:invalid@127.0.0.1:1/absent")).openapi()
    assert "/api/v1/invitations/accept" in schema["paths"]
    assert "/health/ready" in schema["paths"]


def test_openapi_declares_cookie_authentication():
    from app.main import create_app
    schema = create_app().openapi()
    assert schema["paths"]["/api/v1/auth/me"]["get"].get("security") == [{"SessionCookie": []}]
    assert "security" not in schema["paths"]["/api/v1/invitations/preview"]["post"]


def test_validation_is_redacted_and_names_trimmed():
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.schemas import RegisterInput, WorkspaceInput
    data = RegisterInput(email=" A@EXAMPLE.COM ", name=" Alice ", password="abcdefghij")
    assert data.email == "a@example.com" and data.name == "Alice"
    with pytest.raises(ValueError):
        WorkspaceInput(name="   ", kind="client")
    with TestClient(create_app()) as client:
        result = client.post("/api/v1/auth/register", headers={"Origin": "http://127.0.0.1:3000"}, json={"email": "bad", "name": "", "password": "secret-123"})
    assert result.status_code == 422
    assert "secret-123" not in result.text


def test_health_reports_real_database_failure():
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.config import Settings
    with TestClient(create_app(Settings(database_url="postgresql+psycopg://invalid:invalid@127.0.0.1:1/absent"))) as client:
        assert client.get("/health/live").status_code == 200
        assert client.get("/health/ready").status_code == 503


@pytest.mark.parametrize("values", [
    {"database_url": "sqlite:///fake.db"},
    {"environment": "Production"},
    {"app_origins": "*"}, {"app_origins": "http://127.0.0.1:3000/"},
    {"environment": "production", "cookie_secure": False},
    {"environment": "production", "cookie_secure": True, "app_origins": "http://example.com"},
])
def test_settings_reject_unsafe_configuration(values):
    from app.config import Settings
    with pytest.raises(ValueError):
        Settings(**values)


@pytest.mark.parametrize("field,value", [
    ("name", ""), ("name", " " * 3), ("name", "a" * 81),
    ("password", "a" * 9), ("password", "a" * 129), ("email", "not-an-email"),
    ("email", "a" * 64 + "@" + "b" * 63 + "." + "c" * 63 + "." + "d" * 62 + ".com"),
])
def test_register_boundaries(field, value):
    from app.schemas import RegisterInput
    payload = {"email": "owner@example.com", "name": "Owner", "password": "a" * 10}
    payload[field] = value
    with pytest.raises(ValueError):
        RegisterInput(**payload)


@pytest.mark.parametrize("field,value", [("name", "a" * 101), ("description", "a" * 501), ("kind", "fake")])
def test_workspace_boundaries(field, value):
    from app.schemas import WorkspaceInput
    payload = {"name": "Brand", "kind": "creator"}
    payload[field] = value
    with pytest.raises(ValueError):
        WorkspaceInput(**payload)


def test_origin_multiple_allowed_and_duplicate_header_rejected():
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.config import Settings
    with TestClient(create_app(Settings(app_origins="http://127.0.0.1:3000,http://127.0.0.1:3001"))) as client:
        response = client.post("/api/v1/auth/login", json={}, headers={"Origin": "http://127.0.0.1:3001"})
        assert response.status_code == 422
        response = client.post("/api/v1/auth/logout", headers=[("Origin", "http://127.0.0.1:3000"), ("Origin", "https://evil.example")])
        assert response.status_code == 403


def test_cookie_flags_and_redacted_request_logs(client, register, caplog):
    caplog.clear()
    response = client.post("/api/v1/auth/register", json={"email": "cookie@example.com", "name": "Cookie", "password": "NeverLogPassword-124"})
    assert response.status_code == 200
    cookie = response.headers["set-cookie"]
    assert "HttpOnly" in cookie and "Max-Age=604800" in cookie and "SameSite=lax" in cookie
    token = client.cookies.get("bcp_session")
    assert "NeverLogPassword-124" not in caplog.text and token not in caplog.text


@pytest.mark.parametrize('source', ['default', 'environment', 'explicit'])
def test_finance_storage_preserves_private_absolute_configuration(monkeypatch, tmp_path, source):
    from pathlib import Path
    from app.config import Settings
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv('CATALOG_STORAGE_DIR', raising=False)
    kwargs = {}
    raw = Settings.model_fields['catalog_storage_dir'].default
    if source != 'default':
        raw = Path('private-finance')
        monkeypatch.setenv('CATALOG_STORAGE_DIR', str(raw))
        if source == 'explicit':
            raw = Path('explicit-finance')
            kwargs['catalog_storage_dir'] = raw
    settings = Settings(database_url='postgresql://private:NeverExposeThis@localhost/test', **kwargs)
    assert settings.finance_storage_dir == raw.expanduser().absolute()
    assert settings.catalog_storage_dir == raw.expanduser().resolve()
    assert 'finance_storage_dir' not in settings.model_dump()
    assert '_finance_storage_dir' not in settings.model_dump()
    assert str(settings.finance_storage_dir) not in repr(settings)
    assert 'NeverExposeThis' not in repr(settings)


@pytest.mark.parametrize('path', ['public/receipts', 'PUBLIC/receipts'])
def test_finance_raw_storage_does_not_relax_public_rejection(tmp_path, path):
    from app.config import Settings
    from pydantic import ValidationError
    root = tmp_path / path
    with pytest.raises(ValidationError) as caught:
        Settings(catalog_storage_dir=root, database_url='postgresql://private:NeverExposeThis@localhost/test')
    assert 'NeverExposeThis' not in str(caught.value)
    assert str(root) not in str(caught.value)
