from uuid import UUID

from fastapi import APIRouter, Request, Response

from app import feedback_schemas as s
from app.dependencies import Actor, DB
from app.services import submission_feedback as service

router = APIRouter(tags=['submission-feedback'])


def register(side, area):
    prefix = '/workspaces/{workspace_id}/' + area + '/projects/{project_id}/tasks/{task_id}/submissions/{submission_id}/feedback'

    @router.get(prefix, response_model=s.FeedbackWorkspace, name=side + '_feedback_read')
    def read(workspace_id: UUID, project_id: UUID, task_id: UUID, submission_id: UUID,
             request: Request, db: DB, actor: Actor):
        return service.read(db, actor, workspace_id, project_id, task_id, submission_id,
            side, request.app.state.settings.catalog_storage_dir)

    @router.get(prefix + '/images/{resource_id}', name=side + '_feedback_image')
    def image(workspace_id: UUID, project_id: UUID, task_id: UUID, submission_id: UUID,
              resource_id: UUID, request: Request, db: DB, actor: Actor):
        content, mime_type = service.image(db, actor, workspace_id, project_id, task_id, submission_id,
            side, resource_id, request.app.state.settings.catalog_storage_dir)
        return Response(content, media_type=mime_type, headers={'Cache-Control': 'private, no-store'})

    @router.post(prefix, response_model=s.FeedbackWorkspace, name=side + '_feedback_create')
    def create(workspace_id: UUID, project_id: UUID, task_id: UUID, submission_id: UUID,
               data: s.FeedbackCreate, request: Request, db: DB, actor: Actor):
        return service.create(db, actor, workspace_id, project_id, task_id, submission_id,
            side, data, request.app.state.settings.catalog_storage_dir)

    @router.post(prefix + '/{feedback_id}/status', response_model=s.FeedbackWorkspace, name=side + '_feedback_status')
    def status(workspace_id: UUID, project_id: UUID, task_id: UUID, submission_id: UUID,
               feedback_id: UUID, data: s.FeedbackStatus, request: Request, db: DB, actor: Actor):
        return service.change_status(db, actor, workspace_id, project_id, task_id, submission_id,
            side, feedback_id, data, request.app.state.settings.catalog_storage_dir)


register('brand', 'brand')
register('creator', 'production')
