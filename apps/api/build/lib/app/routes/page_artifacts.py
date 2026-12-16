from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Request, Response

from app.dependencies import Actor, DB
from app.services import page_artifacts as service

router = APIRouter(tags=['page-artifacts'])


def register(side, area):
    prefix = '/workspaces/{workspace_id}/' + area + '/projects/{project_id}/tasks/{task_id}/submissions/{submission_id}/artifact'

    @router.get(prefix + '/export/{kind}', name=side + '_artifact_export')
    def export(workspace_id: UUID, project_id: UUID, task_id: UUID, submission_id: UUID,
               kind: Literal['html', 'zip'], request: Request, db: DB, actor: Actor):
        content = service.export(db, actor, workspace_id, project_id, task_id, submission_id, side, kind,
            request.app.state.settings.catalog_storage_dir)
        return Response(content, media_type='text/html' if kind == 'html' else 'application/zip', headers={
            'Content-Disposition': f'attachment; filename="artifact-{submission_id}.{kind}"',
            'Cache-Control': 'private, no-store',
            'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox"})

    @router.get(prefix + '/images/{kind}/{source_id}', name=side + '_artifact_image')
    def image(workspace_id: UUID, project_id: UUID, task_id: UUID, submission_id: UUID,
              kind: Literal['shared', 'upload'], source_id: UUID, request: Request, db: DB, actor: Actor):
        content, mime_type = service.image(db, actor, workspace_id, project_id, task_id, submission_id,
            side, kind, source_id, request.app.state.settings.catalog_storage_dir)
        return Response(content, media_type=mime_type, headers={'Cache-Control': 'private, no-store'})


register('brand', 'brand')
register('creator', 'production')
