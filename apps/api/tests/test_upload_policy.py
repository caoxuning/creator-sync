"""Single declarative upload policy regressions (upgrade item 4, 2026-12-22).

The pre-parser body limit (CatalogUploadLimit) and the multipart 400->422
mapping (http_error handler) must both derive from one policy table so a new
upload endpoint cannot be added to one and forgotten in the other.
"""
from uuid import uuid4

import pytest

from app.middleware import UPLOAD_POLICIES, match_upload


def paths():
    w, p, t, e, s, c = (str(uuid4()) for _ in range(6))
    return {
        f"/api/v1/workspaces/{w}/catalog/media": "image_too_large",
        f"/api/v1/workspaces/{w}/marketplace/uploads": "image_too_large",
        f"/api/v1/workspaces/{w}/production/projects/{p}/uploads": "image_too_large",
        f"/api/v1/workspaces/{w}/production/projects/{p}/tasks/{t}/videos": "video_too_large",
        f"/api/v1/workspaces/{w}/finance/entries/{e}/settlements/{s}/receipts": "finance_receipt_too_large",
        f"/api/v1/workspaces/{w}/messaging/conversations/{c}/files": "messaging_file_too_large",
    }


def test_policy_table_covers_every_upload_endpoint_with_expected_code():
    for path, code in paths().items():
        policy = match_upload(path)
        assert policy is not None, path
        assert policy.size_code == code, path
        assert policy.limit > 0


def test_policy_limits_match_documented_budgets():
    limits = {p.size_code: p.limit for p in UPLOAD_POLICIES}
    assert limits["image_too_large"] == 11 * 1024 * 1024
    assert limits["video_too_large"] == 33 * 1024 * 1024
    assert limits["finance_receipt_too_large"] == 11 * 1024 * 1024
    assert limits["messaging_file_too_large"] == 6 * 1024 * 1024


def test_non_upload_and_traversal_paths_do_not_match():
    w = uuid4()
    for path in [
        f"/api/v1/workspaces/{w}/catalog/brands",
        f"/api/v1/workspaces/{w}/production/projects/{w}/uploads/{w}",  # read, not POST create
        f"/api/v1/workspaces/{w}/messaging/conversations/{w}/files/{w}/content",
        f"/api/v1/workspaces/{w}/catalog/media/extra",
        "/api/v1/auth/login",
        f"/api/v1/workspaces/{w}/finance/entries/{w}/settlements/{w}/receipts/{w}/content",
    ]:
        assert match_upload(path) is None, path


def test_trailing_slash_matches_same_policy():
    for path, code in paths().items():
        policy = match_upload(path + "/")
        assert policy is not None and policy.size_code == code, path


def test_every_upload_route_is_in_policy_table():
    """A POST route taking UploadFile must have a policy entry (drift guard)."""
    import inspect
    import re
    from app.main import app as runtime_app
    from starlette.routing import Route

    def takes_upload(endpoint):
        source = inspect.getsource(inspect.unwrap(endpoint))
        return "UploadFile" in source or "request.form" in source

    for route in runtime_app.routes:
        if not isinstance(route, Route) or "POST" not in (route.methods or set()):
            continue
        if not takes_upload(route.endpoint):
            continue
        concrete = re.sub(r"\{[^}]+\}", str(uuid4()), route.path)
        assert match_upload(concrete) is not None, f"upload route missing from policy: {route.path}"


@pytest.mark.parametrize("kind", ["image", "video", "receipt", "messaging"])
def test_malformed_multipart_maps_to_422_for_all_policy_kinds(client, workspace, kind):
    w = workspace[0]["id"]
    p, t, e, s, c = (str(uuid4()) for _ in range(5))
    url = {
        "image": f"/api/v1/workspaces/{w}/catalog/media",
        "video": f"/api/v1/workspaces/{w}/production/projects/{p}/tasks/{t}/videos",
        "receipt": f"/api/v1/workspaces/{w}/finance/entries/{e}/settlements/{s}/receipts",
        "messaging": f"/api/v1/workspaces/{w}/messaging/conversations/{c}/files",
    }[kind]
    response = client.post(url, content=b"--x\r\ninvalid-header\r\n\r\ncontent\r\n--x--\r\n",
                           headers={"Content-Type": "multipart/form-data; boundary=x"})
    assert response.status_code == 422, (kind, response.status_code, response.text)
    assert response.json()["error"]["code"] in {"invalid_input", "finance_invalid_receipt"}
