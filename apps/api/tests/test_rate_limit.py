"""Credential-endpoint throttling regressions (upgrade item 2, 2026-12-22).

Real isolated PostgreSQL via the shared `client` fixture; limiter behavior is
observed through actual HTTP responses, not internal counters.
"""
import pytest


REGISTERED_PASSWORD = "Private-password-234"  # matches the shared conftest register fixture


def login_body(email="throttle@example.com", password=REGISTERED_PASSWORD):
    return {"email": email, "password": password}


def test_limiter_fixed_window_semantics():
    from app.services.rate_limit import FixedWindowLimiter
    now = [1000.0]
    limiter = FixedWindowLimiter(limit=3, window_seconds=60, clock=lambda: now[0])
    assert limiter.check("a") is None
    assert limiter.check("a") is None
    assert limiter.check("a") is None
    retry = limiter.check("a")
    assert retry is not None and 1 <= retry <= 61
    # Other clients are unaffected.
    assert limiter.check("b") is None
    # Window expiry releases the client.
    now[0] += 61
    assert limiter.check("a") is None


def test_limiter_state_is_bounded():
    from app.services.rate_limit import FixedWindowLimiter, MAX_TRACKED_CLIENTS
    now = [0.0]
    limiter = FixedWindowLimiter(limit=5, window_seconds=60, clock=lambda: now[0])
    for i in range(MAX_TRACKED_CLIENTS + 500):
        limiter.check(f"client-{i}")
        now[0] += 0.001
    assert len(limiter._hits) <= MAX_TRACKED_CLIENTS


def test_repeated_failed_logins_are_throttled_with_retry_after(client, register):
    register("throttle@example.com")
    limit = client.app.state.settings.auth_login_limit
    statuses = []
    for _ in range(limit + 1):
        response = client.post("/api/v1/auth/login", json=login_body(password="{{SECRET_d5b4h8vz}}"))
        statuses.append(response.status_code)
        if response.status_code == 429:
            assert response.json()["error"]["code"] == "rate_limited"
            assert int(response.headers["retry-after"]) >= 1
            assert "throttle@example.com" not in response.text
            break
    assert statuses == [401] * limit + [429], f"unexpected throttle boundary: {statuses}"
    # Throttling persists for further attempts inside the window, even with the right password.
    assert client.post("/api/v1/auth/login", json=login_body()).status_code == 429


def test_registration_burst_is_throttled(client):
    limit = client.app.state.settings.auth_register_limit
    statuses = []
    for i in range(limit + 1):
        response = client.post("/api/v1/auth/register", json={
            "email": f"burst-{i}@example.com", "name": "Burst", "password": "{{SECRET_d5b4h8vz}}"})
        statuses.append(response.status_code)
        if response.status_code == 429:
            assert response.json()["error"]["code"] == "rate_limited"
            break
    assert statuses == [200] * limit + [429], f"unexpected registration boundary: {statuses}"


def test_throttle_is_per_app_not_global(client, register):
    # A second isolated app (same database) must not inherit the first app's counters.
    from fastapi.testclient import TestClient
    from app.main import create_app
    register("throttle@example.com")
    limit = client.app.state.settings.auth_login_limit
    for _ in range(limit + 1):
        if client.post("/api/v1/auth/login", json=login_body(password="{{SECRET_d5b4h8vz}}")).status_code == 429:
            break
    with TestClient(create_app(database=client.app.state.database), base_url="http://testserver",
                    headers={"Origin": "http://127.0.0.1:3000"}) as other:
        assert other.post("/api/v1/auth/login", json=login_body()).status_code == 200


def test_normal_login_flow_stays_below_threshold(client, register):
    register("normal@example.com")
    # A realistic user sequence: wrong password once, then success, then session use.
    assert client.post("/api/v1/auth/login", json=login_body("normal@example.com", "wrong-password-1")).status_code == 401
    assert client.post("/api/v1/auth/login", json=login_body("normal@example.com")).status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 200


def test_login_verifies_password_once_per_attempt(client, register, monkeypatch):
    """Row-locked re-read must not repeat the expensive argon2 verification."""
    import app.services.accounts as accounts
    register("once@example.com")
    calls = []
    original = accounts.verify_password

    def counting(hashed, password):
        calls.append(password)
        return original(hashed, password)

    monkeypatch.setattr(accounts, "verify_password", counting)
    assert client.post("/api/v1/auth/login", json=login_body("once@example.com")).status_code == 200
    assert len(calls) == 1, f"password verified {len(calls)} times for one login"


def test_login_password_change_race_still_rejects(client, register, database, monkeypatch):
    """The locked re-read must still enforce a password change committed mid-login."""
    import app.services.accounts as accounts
    from app.models import User
    from app.security import hash_password
    from sqlalchemy import select
    register("race@example.com")
    original = accounts.verify_password
    changed = []

    def racing(hashed, password):
        valid = original(hashed, password)
        if valid and not changed:
            changed.append(True)
            with database.sessions() as db:
                user = db.scalar(select(User).where(User.email == "race@example.com"))
                user.password_hash = hash_password("Rotated-private-password-2")
                db.commit()
        return valid

    monkeypatch.setattr(accounts, "verify_password", racing)
    response = client.post("/api/v1/auth/login", json=login_body("race@example.com"))
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"
