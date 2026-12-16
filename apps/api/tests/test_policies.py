import importlib.util
import itertools

import pytest


def test_backend_policy_module_exists():
    assert importlib.util.find_spec("app") is not None, "Module01 backend is not implemented"


@pytest.mark.parametrize("actor,target,allowed", [
    (actor, target, actor == "owner" and target != "owner" or
     actor == "admin" and target in {"member", "viewer"})
    for actor, target in itertools.product(["owner", "admin", "member", "viewer"], repeat=2)
])
def test_management_matrix(actor, target, allowed):
    from app.policies import can_manage
    assert can_manage(actor, target) is allowed


@pytest.mark.parametrize("actor,role,allowed", [
    (actor, role, actor == "owner" and role != "owner" or
     actor == "admin" and role in {"member", "viewer"})
    for actor, role in itertools.product(["owner", "admin", "member", "viewer"], repeat=2)
])
def test_grant_matrix(actor, role, allowed):
    from app.policies import can_grant
    assert can_grant(actor, role) is allowed


@pytest.mark.parametrize("current,issued,grant,allowed", [
    ("owner", "owner", "admin", True), ("admin", "owner", "member", False),
    ("member", "admin", "viewer", False), (None, "admin", "member", False),
    ("admin", "admin", "viewer", True), ("owner", "admin", "member", True),
])
def test_stale_inviter(current, issued, grant, allowed):
    from app.policies import can_honor_invitation
    assert can_honor_invitation(current, issued, grant) is allowed
