from uuid import UUID

from fastapi import APIRouter
from sqlalchemy import select

from app.dependencies import Actor, DB
from app.models import Invitation
from app.schemas import InvitationInput, InvitationIssued, InvitationOut, InvitationPreview, Items, TokenInput, WorkspaceOut
from app.services import invitations
from app.services.common import access, require_manager

router = APIRouter(tags=["invitations"])


@router.get("/workspaces/{workspace_id}/invitations", response_model=Items[InvitationOut])
def list_invitations(workspace_id: UUID, db: DB, actor: Actor):
    _, manager = access(db, workspace_id, actor)
    require_manager(manager)
    rows = db.scalars(select(Invitation).where(Invitation.workspace_id == workspace_id).order_by(Invitation.created_at.desc(), Invitation.id)).all()
    return {"items": [invitations.output(row) for row in rows]}


@router.post("/workspaces/{workspace_id}/invitations", response_model=InvitationIssued)
def issue_invitation(workspace_id: UUID, data: InvitationInput, db: DB, actor: Actor):
    return invitations.issue(db, actor, workspace_id, data)


@router.post("/workspaces/{workspace_id}/invitations/{invitation_id}/revoke", response_model=InvitationOut)
def revoke_invitation(workspace_id: UUID, invitation_id: UUID, db: DB, actor: Actor):
    return invitations.revoke(db, actor, workspace_id, invitation_id)


@router.post("/invitations/preview", response_model=InvitationPreview)
def preview_invitation(data: TokenInput, db: DB):
    return invitations.preview(db, data.token)


@router.post("/invitations/accept", response_model=WorkspaceOut)
def accept_invitation(data: TokenInput, db: DB, actor: Actor):
    return invitations.accept(db, actor, data.token)


@router.post("/invitations/decline", response_model=InvitationOut)
def decline_invitation(data: TokenInput, db: DB, actor: Actor):
    return invitations.decline(db, actor, data.token)
