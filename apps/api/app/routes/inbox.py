from datetime import datetime
from typing import Annotated
from uuid import UUID
from fastapi import APIRouter, Query
from app import inbox_schemas as s
from app.dependencies import Actor, DB
from app.services import inbox as service

router = APIRouter(prefix='/workspaces/{workspace_id}/inbox', tags=['inbox'])
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@router.get('/notifications', response_model=s.InboxNotificationPage)
def notifications(workspace_id: UUID, db: DB, actor: Actor, category: s.InboxCategory | None = None,
                  unread_only: bool = False, as_of: datetime | None = None, limit: Limit = 24, offset: Offset = 0):
    return service.notifications(db, actor, workspace_id, category, unread_only, as_of, limit, offset)


@router.get('/unread', response_model=s.InboxUnreadOut)
def unread(workspace_id: UUID, db: DB, actor: Actor):
    return service.notifications(db, actor, workspace_id, limit=0)


@router.post('/notifications/read', response_model=s.InboxReadOut)
def batch_read(workspace_id: UUID, data: s.InboxReadInput, db: DB, actor: Actor):
    return service.mark_read(db, actor, workspace_id, data.event_ids)


@router.post('/notifications/{event_id}/read', response_model=s.InboxReadOut)
def read(workspace_id: UUID, event_id: UUID, db: DB, actor: Actor):
    return service.mark_read(db, actor, workspace_id, [event_id])


@router.get('/todos', response_model=s.InboxTodoPage)
def todos(workspace_id: UUID, db: DB, actor: Actor, category: s.InboxTodoCategory | None = None, limit: Limit = 24, offset: Offset = 0):
    return service.todos(db, actor, workspace_id, category, limit, offset)
