from uuid import UUID
from fastapi import APIRouter

from app.brand_schemas import VersionInput
from app.cooperation_termination_schemas import TerminationInput, TerminationOut, TerminationPage
from app.dependencies import Actor, DB
from app.services import cooperation_terminations as service

router = APIRouter(prefix='/workspaces/{workspace_id}/cooperations/{cooperation_id}/termination', tags=['cooperation-terminations'])


@router.get('', response_model=TerminationPage)
def get(workspace_id: UUID, cooperation_id: UUID, db: DB, actor: Actor):
    return service.get(db, actor, workspace_id, cooperation_id)


@router.post('', response_model=TerminationOut, status_code=201)
def create(workspace_id: UUID, cooperation_id: UUID, data: TerminationInput, db: DB, actor: Actor):
    return service.create(db, actor, workspace_id, cooperation_id, data)


@router.post('/confirm', response_model=TerminationOut)
def confirm(workspace_id: UUID, cooperation_id: UUID, data: VersionInput, db: DB, actor: Actor):
    return service.confirm(db, actor, workspace_id, cooperation_id, data)


@router.post('/withdraw', response_model=TerminationOut)
def withdraw(workspace_id: UUID, cooperation_id: UUID, data: VersionInput, db: DB, actor: Actor):
    return service.withdraw(db, actor, workspace_id, cooperation_id, data)
