from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Request, Response
from starlette.concurrency import run_in_threadpool

from app import governance_schemas as s
from app.dependencies import DB
from app.marketplace_schemas import MarketKind
from app.platform_dependencies import PlatformActor
from app.services import public_governance as service

router = APIRouter(prefix='/platform/content', tags=['platform'])
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@router.get('', response_model=s.GovernanceContentPage)
def contents(db: DB, actor: PlatformActor, q: Annotated[str, Query(max_length=120, pattern=r'^[^\x00]*$')] = '',
             kind: MarketKind | None = None, blocked: bool | None = None, limit: Limit = 24, offset: Offset = 0):
    return service.contents(db, q, kind, blocked, limit, offset)


@router.get('/{listing_id}', response_model=s.GovernanceContentOut)
def content(listing_id: UUID, db: DB, actor: PlatformActor):
    return service.content_out(db, service.get_listing(db, listing_id))


@router.get('/{listing_id}/actions', response_model=s.GovernanceActionPage)
def actions(listing_id: UUID, db: DB, actor: PlatformActor, limit: Limit = 24, offset: Offset = 0):
    return service.actions(db, listing_id, limit, offset)


@router.get('/{listing_id}/media/{media_id}')
def media(listing_id: UUID, media_id: UUID, request: Request, db: DB, actor: PlatformActor):
    content, mime = service.preview(db, listing_id, media_id, request.app.state.settings.catalog_storage_dir / 'marketplace')
    return Response(content, media_type=mime)


@router.post('/{listing_id}/restriction', response_model=s.GovernanceResult)
async def restriction(listing_id: UUID, data: s.GovernanceRestrictionInput, request: Request, db: DB, actor: PlatformActor):
    raw = await request.json()
    return await run_in_threadpool(service.change_restriction, db, actor, listing_id, data, raw)
