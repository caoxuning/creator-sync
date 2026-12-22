import pytest

from test_catalog import auth, catalog, error, join, ok
from test_brand import brand_api
from test_cooperations import cooperation
from test_creator_production import production


@pytest.mark.parametrize("role", ["owner", "admin", "member", "viewer"])
def test_creator_team_audit_is_manager_only_and_workspace_scoped(client, production, register, role):
    c = production
    token = c["ct"] if role == "owner" else join(
        client, register, c["cw"] + "/catalog", c["ct"], role, f"creator-audit-{role}@example.com"
    )[1]
    auth(client, token)
    response = client.get(c["cw"] + "/brand/audit")
    if role in {"owner", "admin"}:
        page = ok(response)
        assert page["total"] > 0
        assert all("email" not in item["details"] and "token" not in item["details"] for item in page["items"])
    else:
        error(response, 403, "forbidden")
    error(client.get(c["bw"] + "/brand/audit"), 404, "workspace_not_found")
