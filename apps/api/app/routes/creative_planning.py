from uuid import UUID

from fastapi import APIRouter

from app import creative_schemas as s
from app.dependencies import Actor, DB
from app.services import creative_planning as service


def creative_router(side):
    router = APIRouter(prefix='/workspaces/{workspace_id}/' + side + '/projects/{project_id}/creative', tags=[side + '-creative'])

    @router.get('', response_model=s.CreativeWorkspace)
    def get(workspace_id: UUID, project_id: UUID, db: DB, actor: Actor):
        return service.get(db, actor, workspace_id, project_id, side)

    if side == 'production':
        @router.post('/draft', response_model=s.CreativeWorkspace)
        def draft(workspace_id: UUID, project_id: UUID, data: s.CreativeDraftInput, db: DB, actor: Actor):
            return service.save_draft(db, actor, workspace_id, project_id, data)

        @router.post('/submit', response_model=s.CreativeWorkspace)
        def submit(workspace_id: UUID, project_id: UUID, data: s.CreativeSubmitInput, db: DB, actor: Actor):
            return service.submit(db, actor, workspace_id, project_id, data)

        @router.post('/links', response_model=s.CreativeWorkspace)
        def link(workspace_id: UUID, project_id: UUID, data: s.CreativeLinkInput, db: DB, actor: Actor):
            return service.link(db, actor, workspace_id, project_id, data)

        @router.post('/links/remove', response_model=s.CreativeWorkspace)
        def unlink(workspace_id: UUID, project_id: UUID, data: s.CreativeLinkInput, db: DB, actor: Actor):
            return service.link(db, actor, workspace_id, project_id, data, remove=True)
    else:
        @router.post('/revisions/{revision_id}/review', response_model=s.CreativeWorkspace)
        def review(workspace_id: UUID, project_id: UUID, revision_id: UUID, data: s.CreativeReviewInput, db: DB, actor: Actor):
            return service.review(db, actor, workspace_id, project_id, revision_id, data)

    return router


router = APIRouter()
router.include_router(creative_router('production'))
router.include_router(creative_router('brand'))
