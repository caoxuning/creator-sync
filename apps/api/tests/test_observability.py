"""Redacted error observability regressions (upgrade item 3, 2026-12-22).

500 responses must carry a correlation id; server logs must record the failure
location and exception type without URLs, bodies, credentials or exception text.
"""
import logging
import re


def break_commit(database, monkeypatch, message):
    commit = database.sessions.class_.commit

    def lost(session):
        commit(session)
        raise RuntimeError(message)

    monkeypatch.setattr(database.sessions.class_, "commit", lost)


def test_internal_error_returns_correlation_id_and_logs_redacted(client, workspace, database, monkeypatch, caplog):
    ws, user, token = workspace
    secret_message = "lost reply password={{SECRET_k9m2x7qz}} /api/v1/workspaces?token=private-token-value"
    break_commit(database, monkeypatch, secret_message)
    with caplog.at_level(logging.ERROR, logger="bcp.error"):
        response = client.post("/api/v1/workspaces", json={"name": "Broken", "kind": "client"})
    assert response.status_code == 500
    body = response.json()
    assert body["error"]["code"] == "internal_error"
    error_id = body["error"].get("error_id")
    assert error_id and re.fullmatch(r"[0-9a-f]{12}", error_id)
    assert response.headers.get("x-error-id") == error_id
    # Response must not leak exception text, URLs or credentials.
    assert "SECRET_k9m2x7qz" not in response.text and "private-token-value" not in response.text
    # The log must correlate with the response and identify the failure without payloads.
    records = [r for r in caplog.records if r.name == "bcp.error"]
    assert records, "internal error was not logged"
    record = records[-1]
    assert record.error_id == error_id
    assert record.exc_type == "RuntimeError"
    assert record.method == "POST"
    assert record.error_location  # module:function:line of the raise site
    logged = caplog.text
    assert "SECRET_k9m2x7qz" not in logged and "private-token-value" not in logged
    assert "/api/v1/workspaces?token" not in logged
    assert token not in logged


def test_error_id_is_unique_per_failure(client, workspace, database, monkeypatch):
    break_commit(database, monkeypatch, "lost reply")
    first = client.post("/api/v1/workspaces", json={"name": "B1", "kind": "client"})
    second = client.post("/api/v1/workspaces", json={"name": "B2", "kind": "client"})
    assert first.status_code == second.status_code == 500
    a = first.json()["error"]["error_id"]
    b = second.json()["error"]["error_id"]
    assert a and b and a != b


def test_domain_errors_keep_shape_and_gain_no_id(client, workspace):
    # 4xx business errors keep the exact existing contract (no error_id field).
    response = client.post("/api/v1/workspaces", json={"name": "X", "kind": "invalid-kind"})
    assert response.status_code == 422
    assert set(response.json()["error"].keys()) == {"code", "message"}


def test_unhandled_error_location_points_at_raise_site(client, workspace, database, monkeypatch, caplog):
    break_commit(database, monkeypatch, "lost reply")
    with caplog.at_level(logging.ERROR, logger="bcp.error"):
        client.post("/api/v1/workspaces", json={"name": "B", "kind": "client"})
    record = [r for r in caplog.records if r.name == "bcp.error"][-1]
    assert "test_observability" in record.error_location and "lost" in record.error_location
