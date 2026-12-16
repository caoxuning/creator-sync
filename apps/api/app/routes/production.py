from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, File, Query, Request, Response, UploadFile

from app import production_schemas as s
from app.brand_schemas import VersionInput
from app.dependencies import Actor, DB
from app.services import creator_production as service
from app.services import creator_production_media as media

router = APIRouter(prefix='/workspaces/{workspace_id}/production/projects', tags=['creator-production'])
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@router.get('', response_model=s.ProjectPage)
def projects(workspace_id: UUID, db: DB, actor: Actor, status: Literal['active', 'archived'] = 'active', mine: bool = False, limit: Limit = 24, offset: Offset = 0):
    return service.list_projects(db, actor, workspace_id, status, mine, limit, offset)


@router.get('/{project_id}', response_model=s.ProjectDetail)
def project(workspace_id: UUID, project_id: UUID, db: DB, actor: Actor):
    return service.get_project(db, actor, workspace_id, project_id)


@router.post('/{project_id}/tasks', response_model=s.TaskOut, status_code=201)
def create_task(workspace_id: UUID, project_id: UUID, data: s.TaskInput, db: DB, actor: Actor):
    return service.create_task(db, actor, workspace_id, project_id, data)


@router.patch('/{project_id}/tasks/{task_id}', response_model=s.TaskOut)
def update_task(workspace_id: UUID, project_id: UUID, task_id: UUID, data: s.TaskUpdate, db: DB, actor: Actor):
    return service.update_task(db, actor, workspace_id, project_id, task_id, data)


@router.post('/{project_id}/tasks/{task_id}/draft', response_model=s.TaskOut)
def draft(workspace_id: UUID, project_id: UUID, task_id: UUID, data: s.DraftInput, db: DB, actor: Actor):
    return service.save_draft(db, actor, workspace_id, project_id, task_id, data)


@router.post('/{project_id}/tasks/{task_id}/submit', response_model=s.TaskOut)
def submit(workspace_id: UUID, project_id: UUID, task_id: UUID, data: VersionInput, request: Request, db: DB, actor: Actor):
    return service.submit(db, actor, workspace_id, project_id, task_id, data, request.app.state.settings.catalog_storage_dir)


@router.post('/{project_id}/complete', response_model=s.ProjectDetail)
def complete(workspace_id: UUID, project_id: UUID, data: VersionInput, db: DB, actor: Actor):
    return service.complete(db, actor, workspace_id, project_id, data)


@router.post('/{project_id}/uploads', response_model=s.UploadOut, status_code=201)
def upload(workspace_id: UUID, project_id: UUID, request: Request, db: DB, actor: Actor, file: UploadFile = File(...)):
    return media.upload(db, actor, workspace_id, project_id, file, request.app.state.settings.catalog_storage_dir)


@router.get('/{project_id}/uploads/{upload_id}')
def read_upload(workspace_id: UUID, project_id: UUID, upload_id: UUID, request: Request, db: DB, actor: Actor):
    content, mime = media.read(db, actor, workspace_id, project_id, upload_id, request.app.state.settings.catalog_storage_dir)
    return Response(content, media_type=mime, headers={'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'})
