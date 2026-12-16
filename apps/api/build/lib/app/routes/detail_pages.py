from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query, Request, Response

from app import page_schemas as s
from app.production_schemas import TaskOut
from app.dependencies import Actor, DB
from app.services import detail_pages as service
from app.services import page_artifacts

router = APIRouter(prefix='/workspaces/{workspace_id}/production/projects/{project_id}/tasks/{task_id}/page', tags=['detail-pages'])


@router.get('', response_model=s.PageWorkspace)
def workspace(workspace_id: UUID, project_id: UUID, task_id: UUID, db: DB, actor: Actor):
    return service.get(db, actor, workspace_id, project_id, task_id)


@router.get('/images', response_model=s.PageImagePage)
def images(workspace_id: UUID, project_id: UUID, task_id: UUID, db: DB, actor: Actor,
           kind: Literal['all', 'shared', 'upload'] = 'all', limit: Annotated[int, Query(ge=1, le=100)] = 24,
           offset: Annotated[int, Query(ge=0)] = 0):
    return service.images(db, actor, workspace_id, project_id, task_id, kind, limit, offset)


@router.post('/draft', response_model=s.PageWorkspace)
def draft(workspace_id: UUID, project_id: UUID, task_id: UUID, data: s.PageDraftInput, db: DB, actor: Actor):
    return service.save_draft(db, actor, workspace_id, project_id, task_id, data)


@router.post('/versions', response_model=s.PageWorkspace)
def snapshot(workspace_id: UUID, project_id: UUID, task_id: UUID, data: s.PageSnapshotInput, request: Request, db: DB, actor: Actor):
    return service.snapshot(db, actor, workspace_id, project_id, task_id, data, request.app.state.settings.catalog_storage_dir)


@router.get('/versions/{version_id}/export/{kind}')
def export(workspace_id: UUID, project_id: UUID, task_id: UUID, version_id: UUID, kind: Literal['html', 'zip'], request: Request, db: DB, actor: Actor):
    content = service.export(db, actor, workspace_id, project_id, task_id, version_id, kind, request.app.state.settings.catalog_storage_dir)
    return Response(content, media_type='text/html' if kind == 'html' else 'application/zip', headers={
        'Content-Disposition': f'attachment; filename="page-{version_id}.{kind}"',
        'Cache-Control': 'private, no-store',
        'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox"})


@router.post('/versions/{version_id}/submit', response_model=TaskOut)
def submit(workspace_id: UUID, project_id: UUID, task_id: UUID, version_id: UUID, data: s.PageArtifactSubmitInput,
           request: Request, db: DB, actor: Actor):
    return page_artifacts.submit(db, actor, workspace_id, project_id, task_id, version_id, data,
        request.app.state.settings.catalog_storage_dir)
