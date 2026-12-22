from typing import Annotated
from uuid import UUID
from fastapi import APIRouter, Query, Request, Response
from app import library_schemas as s
from app.dependencies import Actor, DB
from app.services import accepted_library as service

router = APIRouter(prefix='/workspaces/{workspace_id}/library', tags=['accepted-library'])
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


def root(request):
    return request.app.state.settings.finance_storage_dir


@router.get('/sources', response_model=s.LibraryPage[s.LibrarySourceOut])
def sources(workspace_id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    return service.list_sources(db, actor, workspace_id, limit, offset)


@router.get('/assets', response_model=s.LibraryPage[s.LibraryAssetOut])
def assets(workspace_id: UUID, db: DB, actor: Actor, q: str = '', category: s.Category | None = None,
           archived: bool = False, limit: Limit = 24, offset: Offset = 0):
    return service.list_assets(db, actor, workspace_id, q, category, archived, limit, offset)


@router.post('/assets', response_model=s.LibraryAssetOut, status_code=201)
async def create_asset(workspace_id: UUID, data: s.LibraryAssetCreate, request: Request, db: DB, actor: Actor):
    original = await request.json()
    from starlette.concurrency import run_in_threadpool
    return await run_in_threadpool(service.create_asset, db, actor, workspace_id, data, original, root(request))


@router.get('/assets/{asset_id}', response_model=s.LibraryAssetOut)
def asset(workspace_id: UUID, asset_id: UUID, db: DB, actor: Actor):
    service.authorize(db, actor, workspace_id)
    return service.asset_out(service.asset(db, workspace_id, asset_id))


@router.patch('/assets/{asset_id}', response_model=s.LibraryAssetOut)
def patch(workspace_id: UUID, asset_id: UUID, data: s.LibraryAssetPatch, db: DB, actor: Actor):
    return service.patch_asset(db, actor, workspace_id, asset_id, data)


@router.get('/assets/{asset_id}/history', response_model=s.LibraryPage[s.LibraryRevisionOut])
def history(workspace_id: UUID, asset_id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    return service.history(db, actor, workspace_id, asset_id, limit, offset)


@router.get('/assets/{asset_id}/preview/{index}')
def preview(workspace_id: UUID, asset_id: UUID, index: int, request: Request, db: DB, actor: Actor):
    return Response(service.preview(db, actor, workspace_id, asset_id, index, root(request)), media_type='image/jpeg',
        headers={'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'})


@router.get('/targets', response_model=s.LibraryPage[s.LibraryTargetOut])
def targets(workspace_id: UUID, kind: s.TargetKind, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    return service.list_targets(db, actor, workspace_id, kind, limit, offset)


@router.post('/reuses', response_model=s.LibraryReuseOut, status_code=201)
async def create_reuse(workspace_id: UUID, data: s.LibraryReuseCreate, request: Request, db: DB, actor: Actor):
    original = await request.json()
    from starlette.concurrency import run_in_threadpool
    return await run_in_threadpool(service.create_reuse, db, actor, workspace_id, data, original, root(request))


@router.get('/reuses', response_model=s.LibraryPage[s.LibraryReuseOut])
def reuses(workspace_id: UUID, db: DB, actor: Actor, asset_id: UUID | None = None,
           target_kind: s.TargetKind | None = None, target_id: UUID | None = None, status: s.Status | None = None,
           limit: Limit = 24, offset: Offset = 0):
    return service.list_reuses(db, actor, workspace_id, asset_id, target_kind, target_id, status, limit, offset)


@router.get('/reuses/{reuse_id}', response_model=s.LibraryReuseOut)
def reuse(workspace_id: UUID, reuse_id: UUID, db: DB, actor: Actor):
    service.authorize(db, actor, workspace_id)
    a, r = service.reuse(db, workspace_id, reuse_id)
    return service.reuse_out(db, a, r)


@router.post('/reuses/{reuse_id}/decision', response_model=s.LibraryReuseOut)
def decision(workspace_id: UUID, reuse_id: UUID, data: s.LibraryDecision, request: Request, db: DB, actor: Actor):
    return service.decide(db, actor, workspace_id, reuse_id, data, root(request))


@router.post('/reuses/{reuse_id}/cancel', response_model=s.LibraryReuseOut)
def cancel(workspace_id: UUID, reuse_id: UUID, data: s.LibraryCancel, request: Request, db: DB, actor: Actor):
    return service.decide(db, actor, workspace_id, reuse_id, data, root(request), cancel=True)


@router.get('/reuses/{reuse_id}/download')
def download(workspace_id: UUID, reuse_id: UUID, request: Request, db: DB, actor: Actor):
    return Response(service.download(db, actor, workspace_id, reuse_id, root(request)), media_type='application/zip',
        headers={'Content-Disposition': 'attachment; filename="accepted-assets.zip"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'})
