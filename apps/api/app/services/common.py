from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.errors import ApiError
from app.models import AuditEvent, Membership, User, Workspace
from app.schemas import MemberOut, WorkspaceOut


def audit(db: Session, actor_id: UUID, action: str, workspace_id: UUID | None = None, **details):
    # Callers pass identifiers and role names only, never request payloads.
    db.add(AuditEvent(actor_id=actor_id, action=action, workspace_id=workspace_id, details=details))


def membership(db: Session, workspace_id: UUID, user_id: UUID):
    return db.scalar(select(Membership).where(Membership.workspace_id == workspace_id, Membership.user_id == user_id).execution_options(populate_existing=True))


def access(db: Session, workspace_id: UUID, actor: User, *, lock: bool = False):
    query = select(Workspace).where(Workspace.id == workspace_id)
    if lock:
        query = query.with_for_update()
    workspace = db.scalar(query.execution_options(populate_existing=True))
    member = membership(db, workspace_id, actor.id) if workspace else None
    if not workspace or not member:
        raise ApiError(404, "workspace_not_found", "Workspace not found")
    return workspace, member


def require_manager(member: Membership):
    if member.role not in {"owner", "admin"}:
        raise ApiError(403, "forbidden", "Manager permission required")


def workspace_out(db: Session, workspace: Workspace, role: str):
    db.flush()
    count = db.scalar(select(func.count()).select_from(Membership).where(Membership.workspace_id == workspace.id))
    return WorkspaceOut(id=workspace.id, name=workspace.name, kind=workspace.kind, description=workspace.description, role=role, member_count=count, created_at=workspace.created_at)


def member_out(db: Session, member: Membership):
    user = db.get(User, member.user_id)
    return MemberOut(id=member.id, user_id=user.id, email=user.email, name=user.name, role=member.role, joined_at=member.created_at)
