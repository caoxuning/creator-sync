from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Request, Response

from app import cooperation_schemas as s
from app.brand_schemas import VersionInput
from app.dependencies import Actor, DB
from app.services import cooperations as service
from app.services import cooperation_changes as changes

router = APIRouter(prefix='/workspaces/{workspace_id}', tags=['cooperations'])
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@router.get('/creator-profile', response_model=s.CreatorProfileOut)
def creator_profile(workspace_id: UUID, db: DB, actor: Actor):
    return service.profile(db, actor, workspace_id)


@router.put('/creator-profile', response_model=s.CreatorProfileOut)
def update_profile(workspace_id: UUID, data: s.CreatorProfileInput, db: DB, actor: Actor):
    return service.profile(db, actor, workspace_id, data)


@router.get('/cooperations', response_model=s.CooperationPage)
def list_cooperations(workspace_id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0, brief_id: UUID | None = None):
    return service.list_cooperations(db, actor, workspace_id, limit, offset, brief_id)


@router.post('/cooperations', response_model=s.CooperationOut, status_code=201)
def create(workspace_id: UUID, data: s.CooperationInput, db: DB, actor: Actor):
    return service.create(db, actor, workspace_id, data)


@router.get('/cooperations/{cooperation_id}', response_model=s.CooperationOut)
def get(workspace_id: UUID, cooperation_id: UUID, db: DB, actor: Actor):
    return service.output(db, service.get(db, actor, workspace_id, cooperation_id), workspace_id)


@router.post('/cooperations/{cooperation_id}/respond', response_model=s.CooperationOut)
def respond(workspace_id: UUID, cooperation_id: UUID, data: s.RespondInput, db: DB, actor: Actor):
    return service.respond(db, actor, workspace_id, cooperation_id, data)


@router.post('/cooperations/{cooperation_id}/revoke', response_model=s.CooperationOut)
def revoke(workspace_id: UUID, cooperation_id: UUID, data: VersionInput, db: DB, actor: Actor):
    return service.revoke(db, actor, workspace_id, cooperation_id, data)


@router.post('/cooperations/{cooperation_id}/quotes', response_model=s.CooperationOut)
def save_quote(workspace_id: UUID, cooperation_id: UUID, data: s.QuoteInput, db: DB, actor: Actor):
    return service.save_quote(db, actor, workspace_id, cooperation_id, data)


@router.post('/cooperations/{cooperation_id}/quotes/{quote_id}/submit', response_model=s.CooperationOut)
def submit(workspace_id: UUID, cooperation_id: UUID, quote_id: UUID, data: VersionInput, db: DB, actor: Actor):
    return service.submit_quote(db, actor, workspace_id, cooperation_id, quote_id, data)


@router.post('/cooperations/{cooperation_id}/quotes/{quote_id}/request-changes', response_model=s.CooperationOut)
def request_changes(workspace_id: UUID, cooperation_id: UUID, quote_id: UUID, data: s.RequestChangesInput, db: DB, actor: Actor):
    return service.request_changes(db, actor, workspace_id, cooperation_id, quote_id, data)


@router.post('/cooperations/{cooperation_id}/quotes/{quote_id}/confirm', response_model=s.CooperationOut)
def confirm(workspace_id: UUID, cooperation_id: UUID, quote_id: UUID, data: s.ConfirmInput, db: DB, actor: Actor):
    return service.confirm(db, actor, workspace_id, cooperation_id, quote_id, data)


@router.get('/cooperations/{cooperation_id}/changes', response_model=s.BilateralChangePage)
def list_changes(workspace_id: UUID, cooperation_id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    return changes.list_changes(db, actor, workspace_id, cooperation_id, limit, offset)


@router.post('/cooperations/{cooperation_id}/changes', response_model=s.BilateralChangeOut, status_code=201)
def propose_change(workspace_id: UUID, cooperation_id: UUID, data: s.BilateralChangeInput, db: DB, actor: Actor):
    return changes.create(db, actor, workspace_id, cooperation_id, data)


@router.post('/cooperations/{cooperation_id}/changes/{change_id}/confirm', response_model=s.BilateralChangeOut)
def confirm_change(workspace_id: UUID, cooperation_id: UUID, change_id: UUID, data: VersionInput, db: DB, actor: Actor):
    return changes.confirm(db, actor, workspace_id, cooperation_id, change_id, data)


@router.post('/cooperations/{cooperation_id}/changes/{change_id}/reject', response_model=s.BilateralChangeOut)
def reject_change(workspace_id: UUID, cooperation_id: UUID, change_id: UUID, data: s.RequestChangesInput, db: DB, actor: Actor):
    return changes.resolve(db, actor, workspace_id, cooperation_id, change_id, data, reject=True)


@router.post('/cooperations/{cooperation_id}/changes/{change_id}/withdraw', response_model=s.BilateralChangeOut)
def withdraw_change(workspace_id: UUID, cooperation_id: UUID, change_id: UUID, data: VersionInput, db: DB, actor: Actor):
    return changes.resolve(db, actor, workspace_id, cooperation_id, change_id, data)


@router.get('/cooperations/{cooperation_id}/media/{media_id}')
def media(workspace_id: UUID, cooperation_id: UUID, media_id: UUID, request: Request, db: DB, actor: Actor):
    content, mime_type = service.media(db, actor, workspace_id, cooperation_id, media_id, request.app.state.settings.catalog_storage_dir)
    return Response(content, media_type=mime_type, headers={'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'})
