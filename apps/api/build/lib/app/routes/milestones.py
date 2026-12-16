from uuid import UUID

from fastapi import APIRouter

from app import milestone_schemas as s
from app.dependencies import Actor, DB
from app.services import project_milestones as service


def milestone_router(side):
    router = APIRouter(prefix='/workspaces/{workspace_id}/' + side + '/projects/{project_id}/milestones', tags=[side + '-milestones'])

    @router.get('', response_model=s.MilestonePage)
    def list_milestones(workspace_id: UUID, project_id: UUID, db: DB, actor: Actor):
        return service.list_milestones(db, actor, workspace_id, project_id, side)

    @router.post('', response_model=s.MilestoneOut, status_code=201)
    def create(workspace_id: UUID, project_id: UUID, data: s.MilestoneCreate, db: DB, actor: Actor):
        return service.create(db, actor, workspace_id, project_id, side, data)

    @router.patch('/{milestone_id}', response_model=s.MilestoneOut)
    def update(workspace_id: UUID, project_id: UUID, milestone_id: UUID, data: s.MilestoneUpdate, db: DB, actor: Actor):
        return service.update(db, actor, workspace_id, project_id, side, milestone_id, data)

    @router.post('/{milestone_id}/start', response_model=s.MilestoneOut)
    def start(workspace_id: UUID, project_id: UUID, milestone_id: UUID, data: s.MilestoneCommand, db: DB, actor: Actor):
        return service.command(db, actor, workspace_id, project_id, side, milestone_id, 'start', data)

    @router.post('/{milestone_id}/complete', response_model=s.MilestoneOut)
    def complete(workspace_id: UUID, project_id: UUID, milestone_id: UUID, data: s.MilestoneCommand, db: DB, actor: Actor):
        return service.command(db, actor, workspace_id, project_id, side, milestone_id, 'complete', data)

    @router.post('/{milestone_id}/cancel', response_model=s.MilestoneOut)
    def cancel(workspace_id: UUID, project_id: UUID, milestone_id: UUID, data: s.MilestoneCommand, db: DB, actor: Actor):
        return service.command(db, actor, workspace_id, project_id, side, milestone_id, 'cancel', data)

    @router.post('/{milestone_id}/reopen', response_model=s.MilestoneOut)
    def reopen(workspace_id: UUID, project_id: UUID, milestone_id: UUID, data: s.MilestoneCommand, db: DB, actor: Actor):
        return service.command(db, actor, workspace_id, project_id, side, milestone_id, 'reopen', data)

    return router


router = APIRouter()
router.include_router(milestone_router('brand'))
router.include_router(milestone_router('production'))
