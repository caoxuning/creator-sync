RANK = {"viewer": 0, "member": 1, "admin": 2, "owner": 3}


def can_manage(actor: str | None, target: str) -> bool:
    return (actor == "owner" and target in {"admin", "member", "viewer"}) or (actor == "admin" and target in {"member", "viewer"})


def can_grant(actor: str | None, role: str) -> bool:
    return can_manage(actor, role)


def can_honor_invitation(current: str | None, issued: str, grant: str) -> bool:
    return RANK.get(current, -1) >= RANK.get(issued, 99) and can_grant(current, grant)
