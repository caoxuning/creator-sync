from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response

from app import reporting_schemas as s
from app.dependencies import Actor, DB
from app.services import reporting as service

router = APIRouter(prefix='/workspaces/{workspace_id}/reports', tags=['reporting'])


@router.get('/overview', response_model=s.ReportingOverview)
def overview(workspace_id: UUID, start_date: str, end_date: str, db: DB, actor: Actor):
    return service.overview(db, actor, workspace_id, start_date, end_date)


@router.get('/records', response_model=s.ReportingRecordPage)
def records(workspace_id: UUID, start_date: str, end_date: str, category: s.ReportingCategory, db: DB, actor: Actor,
            limit: Annotated[int, Query(ge=1, le=100)] = 24, offset: Annotated[int, Query(ge=0)] = 0):
    return service.records(db, actor, workspace_id, start_date, end_date, category, limit, offset)


@router.get('/export')
def export(workspace_id: UUID, start_date: str, end_date: str, category: s.ReportingCategory, db: DB, actor: Actor):
    content = service.export(db, actor, workspace_id, start_date, end_date, category)
    return Response(content, media_type='text/csv; charset=utf-8', headers={
        'Content-Disposition': f'attachment; filename="report-{category}-{start_date}-{end_date}.csv"'})
