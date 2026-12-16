from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Request

from app import platform_schemas as s
from app.dependencies import Actor, DB
from app.platform_dependencies import PlatformActor
from app.services import platform_accounts as service

router = APIRouter(tags=['platform'])
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@router.get('/auth/capabilities', response_model=s.PlatformCapabilities)
def capabilities(db: DB, actor: Actor):
    return {'platform_admin': service.active_grant(db, actor.id)}


@router.get('/platform/users', response_model=s.PlatformUserPage)
def users(db: DB, actor: PlatformActor, q: Annotated[str, Query(max_length=100)] = '',
          suspended: bool | None = None, limit: Limit = 24, offset: Offset = 0):
    return service.users(db, q, suspended, limit, offset)


@router.get('/platform/users/{uid}', response_model=s.PlatformUserOut)
def user(uid: UUID, db: DB, actor: PlatformActor):
    return service.user_out(db, service.get_user(db, uid))


@router.get('/platform/users/{uid}/actions', response_model=s.PlatformAccountActionPage)
def actions(uid: UUID, db: DB, actor: PlatformActor, limit: Limit = 24, offset: Offset = 0):
    return service.actions(db, uid, limit, offset)


@router.post('/platform/users/{uid}/status', response_model=s.PlatformAccountResult)
async def status(uid: UUID, data: s.PlatformAccountStatusInput, request: Request, db: DB, actor: PlatformActor):
    from starlette.concurrency import run_in_threadpool
    raw = await request.json()
    return await run_in_threadpool(service.change_status, db, actor, uid, data, raw)
