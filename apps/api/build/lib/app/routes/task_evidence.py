from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response

from app.dependencies import Actor, DB
from app.evidence_schemas import TaskEvidence
from app.services import task_evidence as service

router = APIRouter(prefix='/workspaces/{workspace_id}/production/projects/{project_id}/tasks/{task_id}/page', tags=['task-evidence'])


@router.get('/evidence', response_model=TaskEvidence)
def evidence(workspace_id: UUID, project_id: UUID, task_id: UUID, db: DB, actor: Actor, response: Response,
             q: Annotated[str, Query(max_length=200)] = '', limit: Annotated[int, Query(ge=1, le=30)] = 12):
    response.headers['Cache-Control'] = 'private, no-store'
    return service.get(db, actor, workspace_id, project_id, task_id, q, limit)
