from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Request
from starlette.concurrency import run_in_threadpool

from app import complaint_schemas as s
from app.dependencies import Actor, DB
from app.platform_dependencies import PlatformActor
from app.services import complaints as service

router = APIRouter(tags=['complaints'])
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@router.post('/complaints', response_model=s.ComplaintOut)
async def submit(data: s.ComplaintInput, request: Request, db: DB, actor: Actor):
    return await run_in_threadpool(service.submit, db, actor, data, await request.json())


@router.get('/complaints', response_model=s.ComplaintPage)
def own_page(db: DB, actor: Actor, status: s.ComplaintStatus | None = None, limit: Limit = 24, offset: Offset = 0):
    return service.complaints(db, actor.id, status, limit, offset)


@router.get('/complaints/{id}', response_model=s.ComplaintOut)
def own_detail(id: UUID, db: DB, actor: Actor):
    return service.get(db, id, actor.id)


@router.get('/complaints/{id}/actions', response_model=s.ComplaintActionPage)
def own_actions(id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    return service.actions(db, id, actor.id, limit, offset)


@router.get('/platform/complaints', response_model=s.ComplaintPage)
def platform_page(db: DB, actor: PlatformActor, status: s.ComplaintStatus | None = None, limit: Limit = 24, offset: Offset = 0):
    return service.complaints(db, None, status, limit, offset)


@router.get('/platform/complaints/{id}', response_model=s.ComplaintOut)
def platform_detail(id: UUID, db: DB, actor: PlatformActor):
    return service.get(db, id)


@router.get('/platform/complaints/{id}/actions', response_model=s.ComplaintActionPage)
def platform_actions(id: UUID, db: DB, actor: PlatformActor, limit: Limit = 24, offset: Offset = 0):
    return service.actions(db, id, None, limit, offset)


@router.post('/platform/complaints/{id}/actions', response_model=s.ComplaintResult)
async def change(id: UUID, data: s.ComplaintActionInput, request: Request, db: DB, actor: PlatformActor):
    return await run_in_threadpool(service.change, db, actor, id, data, await request.json())
