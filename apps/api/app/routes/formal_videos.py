from uuid import UUID
from fastapi import APIRouter, File, Query, Request, UploadFile
from fastapi.responses import FileResponse
from app.dependencies import Actor, DB
from app.production_schemas import TaskOut
from app.video_schemas import VideoOut, VideoSubmit, VideoPage
from app.services import formal_videos as service, submission_feedback

router = APIRouter(tags=['formal-videos'])
prefix = '/workspaces/{workspace_id}/production/projects/{project_id}/tasks/{task_id}/videos'


@router.post(prefix, response_model=VideoOut, status_code=201)
def upload(workspace_id: UUID, project_id: UUID, task_id: UUID, request: Request,
           db: DB, actor: Actor, file: UploadFile = File(...)):
    return service.upload(db, actor, workspace_id, project_id, task_id, file, request.app.state.settings.catalog_storage_dir)


@router.get(prefix, response_model=VideoPage)
def uploads(workspace_id: UUID, project_id: UUID, task_id: UUID, db: DB, actor: Actor, offset: int = Query(0, ge=0)):
    return service.list_uploads(db, actor, workspace_id, project_id, task_id, offset)


@router.post(prefix + '/submit', response_model=TaskOut)
def submit(workspace_id: UUID, project_id: UUID, task_id: UUID, data: VideoSubmit, request: Request, db: DB, actor: Actor):
    return service.submit(db, actor, workspace_id, project_id, task_id, data, request.app.state.settings.catalog_storage_dir)


def register(side, area):
    path = '/workspaces/{workspace_id}/' + area + '/projects/{project_id}/tasks/{task_id}/submissions/{submission_id}/videos/{resource_id}'

    @router.get(path, name=side + '_formal_video')
    def playback(workspace_id: UUID, project_id: UUID, task_id: UUID, submission_id: UUID,
                 resource_id: UUID, request: Request, db: DB, actor: Actor):
        _, _, formal, _ = submission_feedback.context(db, actor, workspace_id, project_id, task_id, submission_id, side)
        file = service.formal_path(db, formal, resource_id, request.app.state.settings.catalog_storage_dir)
        return FileResponse(file, media_type='video/mp4', headers={'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline'})


register('brand', 'brand')
register('creator', 'production')
