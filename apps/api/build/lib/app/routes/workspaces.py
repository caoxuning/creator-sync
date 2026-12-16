from uuid import UUID

from fastapi import APIRouter
from sqlalchemy import select

from app.dependencies import Actor, DB
from app.models import Membership, Workspace
from app.schemas import Items, MemberInput, MemberOut, Ok, WorkspaceInput, WorkspaceOut, WorkspaceUpdate
from app.services import workspaces
from app.services.common import access, member_out, workspace_out

router = APIRouter(prefix="/workspaces", tags=["workspaces"])


@router.get("", response_model=Items[WorkspaceOut])
def list_workspaces(db: DB, actor: Actor):
    rows = db.execute(select(Workspace, Membership.role).join(Membership, Membership.workspace_id == Workspace.id).where(Membership.user_id == actor.id).order_by(Workspace.created_at, Workspace.id)).all()
    return {"items": [workspace_out(db, ws, role) for ws, role in rows]}


@router.post("", response_model=WorkspaceOut)
def create_workspace(data: WorkspaceInput, db: DB, actor: Actor):
    return workspaces.create(db, actor, data)


@router.get("/{workspace_id}", response_model=WorkspaceOut)
def get_workspace(workspace_id: UUID, db: DB, actor: Actor):
    ws, member = access(db, workspace_id, actor)
    return workspace_out(db, ws, member.role)


@router.patch("/{workspace_id}", response_model=WorkspaceOut)
def update_workspace(workspace_id: UUID, data: WorkspaceUpdate, db: DB, actor: Actor):
    return workspaces.update(db, actor, workspace_id, data)


@router.get("/{workspace_id}/members", response_model=Items[MemberOut])
def list_members(workspace_id: UUID, db: DB, actor: Actor):
    access(db, workspace_id, actor)
    members = db.scalars(select(Membership).where(Membership.workspace_id == workspace_id).order_by(Membership.created_at, Membership.id)).all()
    return {"items": [member_out(db, member) for member in members]}


@router.patch("/{workspace_id}/members/{member_id}", response_model=MemberOut)
def change_member(workspace_id: UUID, member_id: UUID, data: MemberInput, db: DB, actor: Actor):
    return workspaces.change_member(db, actor, workspace_id, member_id, data.role)


@router.delete("/{workspace_id}/members/{member_id}", response_model=Ok)
def remove_member(workspace_id: UUID, member_id: UUID, db: DB, actor: Actor):
    return workspaces.change_member(db, actor, workspace_id, member_id, None)


@router.post("/{workspace_id}/leave", response_model=Ok)
def leave_workspace(workspace_id: UUID, db: DB, actor: Actor):
    return workspaces.leave(db, actor, workspace_id)
