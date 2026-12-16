from uuid import UUID

from fastapi import APIRouter, Query

from app.cooperation_dispute_schemas import DisputeAction, DisputeCreate, DisputeOut, DisputePage, DisputeEntryPage
from app.dependencies import Actor, DB
from app.services import cooperation_disputes as service

router = APIRouter(prefix='/workspaces/{workspace_id}/cooperations/{cooperation_id}/disputes', tags=['cooperation-disputes'])


@router.get('', response_model=DisputePage)
def get(workspace_id: UUID, cooperation_id: UUID, db: DB, actor: Actor, limit: int = Query(20, ge=1, le=50), offset: int = Query(0, ge=0, le=100000)):
    return service.get(db, actor, workspace_id, cooperation_id, limit, offset)


@router.get('/{dispute_id}/entries', response_model=DisputeEntryPage)
def history(workspace_id: UUID, cooperation_id: UUID, dispute_id: UUID, db: DB, actor: Actor, limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0, le=100000), version: int | None = Query(None, ge=1)):
    return service.history(db, actor, workspace_id, cooperation_id, dispute_id, limit, offset, version)


@router.post('', response_model=DisputeOut, status_code=201)
def create(workspace_id: UUID, cooperation_id: UUID, data: DisputeCreate, db: DB, actor: Actor):
    return service.create(db, actor, workspace_id, cooperation_id, data)


@router.post('/{dispute_id}/notes', response_model=DisputeOut)
def note(workspace_id: UUID, cooperation_id: UUID, dispute_id: UUID, data: DisputeAction, db: DB, actor: Actor):
    return service.action(db, actor, workspace_id, cooperation_id, dispute_id, data, 'note')


@router.post('/{dispute_id}/resolve', response_model=DisputeOut)
def resolve(workspace_id: UUID, cooperation_id: UUID, dispute_id: UUID, data: DisputeAction, db: DB, actor: Actor):
    return service.action(db, actor, workspace_id, cooperation_id, dispute_id, data, 'resolved')


@router.post('/{dispute_id}/reopen', response_model=DisputeOut)
def reopen(workspace_id: UUID, cooperation_id: UUID, dispute_id: UUID, data: DisputeAction, db: DB, actor: Actor):
    return service.action(db, actor, workspace_id, cooperation_id, dispute_id, data, 'reopened')
