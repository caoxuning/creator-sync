from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import ApiError
from app.models import Membership, User, Workspace
from app.policies import can_grant, can_manage
from app.schemas import WorkspaceInput, WorkspaceUpdate
from app.services.common import access, audit, member_out, require_manager, workspace_out


def create(db: Session, actor: User, data: WorkspaceInput):
    workspace = Workspace(**data.model_dump())
    db.add(workspace)
    db.flush()
    db.add(Membership(workspace_id=workspace.id, user_id=actor.id, role="owner"))
    audit(db, actor.id, "workspace.create", workspace.id)
    result = workspace_out(db, workspace, "owner")
    db.commit()
    return result


def update(db: Session, actor: User, wid: UUID, data: WorkspaceUpdate):
    workspace, manager = access(db, wid, actor, lock=True)
    require_manager(manager)
    workspace.name, workspace.description = data.name, data.description
    audit(db, actor.id, "workspace.update", wid)
    result = workspace_out(db, workspace, manager.role)
    db.commit()
    return result


def change_member(db: Session, actor: User, wid: UUID, mid: UUID, role: str | None):
    from app.services.brand_closure import mark_handover
    _, manager = access(db, wid, actor, lock=True)
    require_manager(manager)
    target = db.scalar(select(Membership).where(Membership.id == mid, Membership.workspace_id == wid))
    if not target:
        raise ApiError(404, "member_not_found", "Member not found")
    if target.user_id == actor.id or not can_manage(manager.role, target.role) or role is not None and not can_grant(manager.role, role):
        raise ApiError(403, "forbidden", "This membership change is not permitted")
    if role is None or role == "viewer":
        mark_handover(db, wid, target.user_id, "member_removed" if role is None else "member_read_only")
    if role is None:
        db.delete(target)
        result = {"ok": True}
        audit(db, actor.id, "member.remove", wid, member_id=str(mid))
    else:
        target.role = role
        result = member_out(db, target)
        audit(db, actor.id, "member.role", wid, member_id=str(mid), role=role)
    db.commit()
    return result


def leave(db: Session, actor: User, wid: UUID):
    from app.services.brand_closure import mark_handover
    _, member = access(db, wid, actor, lock=True)
    if member.role == "owner":
        raise ApiError(403, "owner_cannot_leave", "Owner cannot leave the workspace")
    mark_handover(db, wid, actor.id, "member_left")
    db.delete(member)
    audit(db, actor.id, "member.leave", wid)
    db.commit()
    return {"ok": True}
