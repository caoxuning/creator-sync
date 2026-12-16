from datetime import timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import ApiError
from app.models import Invitation, Membership, User, Workspace, now
from app.policies import can_grant, can_honor_invitation, can_manage
from app.schemas import InvitationInput, InvitationOut, InvitationPreview
from app.security import new_token, token_digest
from app.services.common import access, audit, membership, require_manager, workspace_out


def status(invitation: Invitation) -> str:
    if invitation.status == "pending" and invitation.expires_at <= now():
        return "expired"
    return invitation.status


def output(invitation: Invitation):
    return InvitationOut(id=invitation.id, email=invitation.email, role=invitation.role, status=status(invitation), expires_at=invitation.expires_at, created_at=invitation.created_at)


def find_token(db: Session, token: str):
    invitation = db.scalar(select(Invitation).where(Invitation.token_hash == token_digest(token)))
    if not invitation:
        raise ApiError(404, "invitation_not_found", "Invitation not found")
    return invitation


def issue(db: Session, actor: User, wid: UUID, data: InvitationInput):
    _, manager = access(db, wid, actor, lock=True)
    if not can_grant(manager.role, data.role):
        raise ApiError(403, "forbidden", "You cannot invite this role")
    existing = db.scalar(select(Membership).join(User, User.id == Membership.user_id).where(Membership.workspace_id == wid, User.email == str(data.email)))
    if existing:
        raise ApiError(409, "already_member", "This account is already a member")
    pending = db.scalar(select(Invitation).where(Invitation.workspace_id == wid, Invitation.email == str(data.email), Invitation.status == "pending"))
    if pending:
        if status(pending) == "pending":
            raise ApiError(409, "invitation_exists", "A pending invitation already exists")
        pending.status = "expired"
        db.flush()
    token = new_token()
    invitation = Invitation(workspace_id=wid, inviter_id=actor.id, inviter_membership_id=manager.id, inviter_role=manager.role, email=str(data.email), role=data.role, token_hash=token_digest(token), expires_at=now() + timedelta(days=7))
    db.add(invitation)
    db.flush()
    audit(db, actor.id, "invitation.create", wid, invitation_id=str(invitation.id), role=data.role)
    result = {"invitation": output(invitation), "token": token}
    db.commit()
    return result


def revoke(db: Session, actor: User, wid: UUID, iid: UUID):
    _, manager = access(db, wid, actor, lock=True)
    require_manager(manager)
    invitation = db.scalar(select(Invitation).where(Invitation.id == iid, Invitation.workspace_id == wid).with_for_update().execution_options(populate_existing=True))
    if not invitation:
        raise ApiError(404, "invitation_not_found", "Invitation not found")
    if not can_manage(manager.role, invitation.role):
        raise ApiError(403, "forbidden", "You cannot revoke this invitation")
    current = status(invitation)
    if current == "declined":
        raise ApiError(409, "invitation_declined", "Invitation already declined")
    if current == "accepted":
        raise ApiError(409, "invitation_accepted", "Invitation already accepted")
    if current == "expired":
        raise ApiError(410, "invitation_expired", "Invitation has expired")
    invitation.status = "revoked"
    audit(db, actor.id, "invitation.revoke", wid, invitation_id=str(iid))
    result = output(invitation)
    db.commit()
    return result


def preview(db: Session, token: str):
    invitation = find_token(db, token)
    workspace = db.get(Workspace, invitation.workspace_id)
    return InvitationPreview(workspace_name=workspace.name, email_hint="***@" + invitation.email.rsplit("@", 1)[1], role=invitation.role, status=status(invitation), expires_at=invitation.expires_at)


def accept(db: Session, actor: User, token: str):
    invitation = find_token(db, token)
    # Every membership/invitation write locks workspace first; never invert this order.
    workspace = db.scalar(select(Workspace).where(Workspace.id == invitation.workspace_id).with_for_update())
    invitation = db.scalar(select(Invitation).where(Invitation.id == invitation.id).with_for_update().execution_options(populate_existing=True))
    current = status(invitation)
    if current in {"revoked", "expired"}:
        raise ApiError(410, f"invitation_{current}", f"Invitation is {current}")
    if current in {"accepted", "declined"}:
        raise ApiError(409, f"invitation_{current}", f"Invitation already {current}")
    if actor.email != invitation.email:
        raise ApiError(403, "invitation_email_mismatch", "Sign in with the invited email")
    inviter = membership(db, invitation.workspace_id, invitation.inviter_id)
    if not inviter or inviter.id != invitation.inviter_membership_id or not can_honor_invitation(inviter.role, invitation.inviter_role, invitation.role):
        raise ApiError(403, "inviter_permission_changed", "Inviter no longer has the required permission")
    if membership(db, invitation.workspace_id, actor.id):
        raise ApiError(409, "already_member", "Already a workspace member")
    db.add(Membership(workspace_id=workspace.id, user_id=actor.id, role=invitation.role))
    invitation.status = "accepted"
    audit(db, actor.id, "invitation.accept", workspace.id, invitation_id=str(invitation.id), role=invitation.role)
    result = workspace_out(db, workspace, invitation.role)
    db.commit()
    return result


def decline(db: Session, actor: User, token: str):
    invitation = find_token(db, token)
    # Match accept/revoke: workspace first, then refresh the locked invitation.
    db.scalar(select(Workspace).where(Workspace.id == invitation.workspace_id).with_for_update())
    invitation = db.scalar(select(Invitation).where(Invitation.id == invitation.id).with_for_update().execution_options(populate_existing=True))
    if actor.email != invitation.email:
        raise ApiError(403, "invitation_email_mismatch", "Sign in with the invited email")
    current = status(invitation)
    if current in {"revoked", "expired"}:
        raise ApiError(410, f"invitation_{current}", f"Invitation is {current}")
    if current in {"accepted", "declined"}:
        raise ApiError(409, f"invitation_{current}", f"Invitation already {current}")
    # Refusal grants no access and does not depend on the inviter's current role.
    invitation.status = "declined"
    audit(db, actor.id, "invitation.decline", invitation.workspace_id, invitation_id=str(invitation.id))
    result = output(invitation)
    db.commit()
    return result
