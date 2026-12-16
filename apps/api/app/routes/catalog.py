from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, File, Form, Query, Request, UploadFile
from sqlalchemy import select
from starlette.responses import Response
from starlette.concurrency import run_in_threadpool

from app.catalog_schemas import BrandInput, BrandOut, BrandUpdate, CategoryInput, CategoryOut, MediaInput, MediaOut, ProductInput, ProductOut, ProductPage, ProductUpdate, SkuInput, SkuOut, SkuUpdate
from app.catalog_schemas import CurrentSourcesOut, CatalogRelationsOut, MediaEffectivityOut, MediaEffectivityUpdate
from app.dependencies import Actor, DB
from app.errors import ApiError
from app.models import Brand, Category, Media, Product, Sku
from app.schemas import Items, NUL_FREE_PATTERN, Ok
from app.services import catalog, catalog_media

router = APIRouter(prefix="/workspaces/{workspace_id}/catalog", tags=["catalog"])


@router.get('/products/{product_id}/current-sources', response_model=CurrentSourcesOut)
def current_sources(workspace_id: UUID, product_id: UUID, db: DB, actor: Actor, sku_id: UUID | None = None):
    return catalog.current_sources(db, actor, workspace_id, product_id, sku_id)


@router.get('/products/{product_id}/relations', response_model=CatalogRelationsOut)
def product_relations(workspace_id: UUID, product_id: UUID, db: DB, actor: Actor):
    return catalog.product_relations(db, actor, workspace_id, product_id)


@router.get('/media/{media_id}/effectivity', response_model=MediaEffectivityOut)
def media_effectivity(workspace_id: UUID, media_id: UUID, db: DB, actor: Actor):
    catalog.authorize(db, workspace_id, actor)
    return catalog_media.effectivity(catalog.find(db, Media, workspace_id, media_id))


@router.patch('/media/{media_id}/effectivity', response_model=MediaEffectivityOut)
def update_media_effectivity(workspace_id: UUID, media_id: UUID, data: MediaEffectivityUpdate, db: DB, actor: Actor):
    return catalog_media.update_effectivity(db, actor, workspace_id, media_id, data)


@router.get("/brands", response_model=Items[BrandOut])
def brands(workspace_id: UUID, db: DB, actor: Actor):
    catalog.authorize(db, workspace_id, actor)
    rows = db.scalars(select(Brand).where(Brand.workspace_id == workspace_id).order_by(Brand.created_at.desc(), Brand.id.desc()))
    return {"items": [catalog.output(db, row) for row in rows]}


@router.post("/brands", response_model=BrandOut, status_code=201)
def create_brand(workspace_id: UUID, data: BrandInput, db: DB, actor: Actor):
    return catalog.create_brand(db, actor, workspace_id, data)


@router.patch("/brands/{brand_id}", response_model=BrandOut)
def update_brand(workspace_id: UUID, brand_id: UUID, data: BrandUpdate, db: DB, actor: Actor):
    return catalog.update_brand(db, actor, workspace_id, brand_id, data)


@router.get("/categories", response_model=Items[CategoryOut])
def categories(workspace_id: UUID, db: DB, actor: Actor):
    catalog.authorize(db, workspace_id, actor)
    rows = db.scalars(select(Category).where(Category.workspace_id == workspace_id).order_by(Category.name_key, Category.id))
    return {"items": [catalog.output(db, row) for row in rows]}


@router.post("/categories", response_model=CategoryOut, status_code=201)
def create_category(workspace_id: UUID, data: CategoryInput, db: DB, actor: Actor):
    return catalog.create_category(db, actor, workspace_id, data)


@router.patch("/categories/{category_id}", response_model=CategoryOut)
def update_category(workspace_id: UUID, category_id: UUID, data: CategoryInput, db: DB, actor: Actor):
    return catalog.update_category(db, actor, workspace_id, category_id, data)


@router.delete("/categories/{category_id}", response_model=Ok)
def delete_category(workspace_id: UUID, category_id: UUID, db: DB, actor: Actor):
    return catalog.delete_category(db, actor, workspace_id, category_id)


@router.get("/products", response_model=ProductPage)
def products(workspace_id: UUID, db: DB, actor: Actor, q: Annotated[str, Query(max_length=2000, pattern=NUL_FREE_PATTERN)] = "", brand_id: UUID | None = None, category_id: UUID | None = None, archived: bool = False, limit: Annotated[int, Query(ge=1, le=100)] = 24, offset: Annotated[int, Query(ge=0)] = 0):
    catalog.authorize(db, workspace_id, actor)
    return catalog.list_products(db, workspace_id, q, brand_id, category_id, archived, limit, offset)


@router.post("/products", response_model=ProductOut, status_code=201)
def create_product(workspace_id: UUID, data: ProductInput, db: DB, actor: Actor):
    return catalog.create_product(db, actor, workspace_id, data)


@router.get("/products/{product_id}", response_model=ProductOut)
def product(workspace_id: UUID, product_id: UUID, db: DB, actor: Actor):
    catalog.authorize(db, workspace_id, actor)
    return catalog.output(db, catalog.find(db, Product, workspace_id, product_id))


@router.patch("/products/{product_id}", response_model=ProductOut)
def update_product(workspace_id: UUID, product_id: UUID, data: ProductUpdate, db: DB, actor: Actor):
    return catalog.update_product(db, actor, workspace_id, product_id, data)


@router.get("/products/{product_id}/skus", response_model=Items[SkuOut])
def skus(workspace_id: UUID, product_id: UUID, db: DB, actor: Actor):
    catalog.authorize(db, workspace_id, actor)
    catalog.find(db, Product, workspace_id, product_id)
    rows = db.scalars(select(Sku).where(Sku.workspace_id == workspace_id, Sku.product_id == product_id).order_by(Sku.created_at, Sku.id))
    return {"items": [catalog.output(db, row) for row in rows]}


@router.post("/products/{product_id}/skus", response_model=SkuOut, status_code=201)
def create_sku(workspace_id: UUID, product_id: UUID, data: SkuInput, db: DB, actor: Actor):
    return catalog.create_sku(db, actor, workspace_id, product_id, data)


@router.patch("/products/{product_id}/skus/{sku_id}", response_model=SkuOut)
def update_sku(workspace_id: UUID, product_id: UUID, sku_id: UUID, data: SkuUpdate, db: DB, actor: Actor):
    return catalog.update_sku(db, actor, workspace_id, product_id, sku_id, data)


@router.delete("/products/{product_id}/skus/{sku_id}", response_model=Ok)
def delete_sku(workspace_id: UUID, product_id: UUID, sku_id: UUID, db: DB, actor: Actor):
    return catalog.delete_sku(db, actor, workspace_id, product_id, sku_id)


@router.get("/media", response_model=Items[MediaOut])
def media(workspace_id: UUID, db: DB, actor: Actor, brand_id: UUID, product_id: UUID | None = None, sku_id: UUID | None = None, effective_only: bool = False):
    catalog.authorize(db, workspace_id, actor)
    if sku_id and not product_id:
        raise ApiError(422, "invalid_input", "Request data is invalid")
    data = MediaInput(brand_id=brand_id, product_id=product_id, sku_id=sku_id)
    catalog.media_parents(db, workspace_id, data, writable=effective_only)
    query = select(Media).where(Media.workspace_id == workspace_id, Media.brand_id == brand_id)
    query = query.where(Media.product_id == product_id) if product_id else query.where(Media.product_id.is_(None))
    if sku_id:
        query = query.where(Media.sku_id == sku_id)
    if effective_only:
        query = query.where(Media.effective.is_(True))
    rows = db.scalars(query.order_by(Media.created_at.desc(), Media.id.desc()))
    return {"items": [catalog.output(db, row) for row in rows]}


@router.post("/media", response_model=MediaOut, status_code=201, responses={413: {"description": "Image or request exceeds size limits"}})
async def create_media(workspace_id: UUID, request: Request, db: DB, actor: Actor, brand_id: Annotated[UUID, Form()], file: Annotated[UploadFile, File()], product_id: Annotated[UUID | None, Form()] = None, sku_id: Annotated[UUID | None, Form()] = None):
    # FastAPI has already parsed and cached this bounded form; reject ambiguous fields.
    form = await request.form()
    allowed = {"brand_id", "product_id", "sku_id", "file"}
    if any(key not in allowed or len(form.getlist(key)) != 1 for key in form):
        raise ApiError(422, "invalid_input", "Request data is invalid")
    if sku_id and not product_id:
        raise ApiError(422, "invalid_input", "Request data is invalid")
    return await run_in_threadpool(catalog_media.create, db, actor, workspace_id, MediaInput(brand_id=brand_id, product_id=product_id, sku_id=sku_id), file, request.app.state.settings.catalog_storage_dir)


@router.get("/media/{media_id}/content", response_class=Response, responses={200: {"content": {"image/jpeg": {}, "image/png": {}, "image/webp": {}}}})
def media_content(workspace_id: UUID, media_id: UUID, request: Request, db: DB, actor: Actor):
    catalog.authorize(db, workspace_id, actor)
    row = catalog.find(db, Media, workspace_id, media_id)
    content = catalog_media.read(row, request.app.state.settings.catalog_storage_dir)
    return Response(content, media_type=row.mime_type)


@router.delete("/media/{media_id}", response_model=Ok)
def delete_media(workspace_id: UUID, media_id: UUID, request: Request, db: DB, actor: Actor):
    settings = request.app.state.settings
    result = catalog_media.delete(db, actor, workspace_id, media_id, settings.catalog_storage_dir, defer_cleanup=settings.worker_enabled)
    if settings.worker_enabled:
        from app.services.worker_cleanup import enqueue_best_effort
        enqueue_best_effort(settings)
    return result
