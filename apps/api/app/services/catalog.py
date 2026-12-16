from uuid import UUID

from sqlalchemy import exists, func, or_, select
from sqlalchemy.exc import IntegrityError

from app.catalog_schemas import BrandOut, CategoryOut, MediaOut, ProductOut, SkuOut
from app.errors import ApiError
from app.models import Brand, BrandBrief, Category, ContentPlanItem, Media, Product, Sku, now
from app.services.common import access, audit, require_manager


def authorize(db, wid, actor, *, write=False, manager=False):
    # Membership mutations take this same lock. Always refresh membership after waiting.
    workspace, member = access(db, wid, actor, lock=True)
    if workspace.kind != "client":
        raise ApiError(403, "brand_workspace_required", "Brand workspace required")
    if manager:
        require_manager(member)
    elif write and member.role == "viewer":
        raise ApiError(403, "forbidden", "Write permission required")
    return member


def find(db, model, wid, identifier, **parents):
    row = db.scalar(select(model).where(model.workspace_id == wid, model.id == identifier, *(getattr(model, k) == v for k, v in parents.items())).execution_options(populate_existing=True))
    if row is None:
        code = {Brand: "brand", Category: "category", Product: "product", Sku: "sku", Media: "media"}[model]
        raise ApiError(404, code + "_not_found", "Catalog resource not found")
    return row


def active(*rows):
    if any(row.archived for row in rows):
        raise ApiError(409, "catalog_archived", "Archived catalog resources are read-only")


def product_parents(db, wid, pid, *, writable=False):
    product = find(db, Product, wid, pid)
    brand = find(db, Brand, wid, product.brand_id)
    if writable:
        active(brand, product)
    return brand, product


def media_parents(db, wid, data, *, writable=False):
    brand = find(db, Brand, wid, data.brand_id)
    product = find(db, Product, wid, data.product_id, brand_id=brand.id) if data.product_id else None
    if data.sku_id:
        find(db, Sku, wid, data.sku_id, product_id=product.id, brand_id=brand.id)
    if writable:
        active(brand, *([product] if product else []))
    return brand, product


def output(db, row):
    if isinstance(row, Product):
        count = db.scalar(select(func.count()).select_from(Sku).where(Sku.product_id == row.id))
        return ProductOut(id=row.id, created_at=row.created_at, updated_at=row.updated_at, brand_id=row.brand_id, category_id=row.category_id, name=row.name, description=row.description, archived=row.archived, version=row.version, sku_count=count)
    if isinstance(row, Media):
        data = {key: getattr(row, key) for key in MediaOut.model_fields if key != "content_url"}
        return MediaOut(**data, content_url=f"/api/v1/workspaces/{row.workspace_id}/catalog/media/{row.id}/content")
    return {Brand: BrandOut, Category: CategoryOut, Sku: SkuOut}[type(row)].model_validate(row)


def finish(db, actor, wid, row, action, *, deleted=False):
    key = {Brand: "brand_id", Category: "category_id", Product: "product_id", Sku: "sku_id", Media: "media_id"}[type(row)]
    audit(db, actor.id, f"catalog.{action}", wid, **{key: str(row.id)})
    try:
        db.flush()
        result = {"ok": True} if deleted else output(db, row)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        constraint = getattr(getattr(exc.orig, "diag", None), "constraint_name", None)
        code = {"uq_catalog_brand_name": "brand_exists", "uq_catalog_category_name": "category_exists", "uq_catalog_sku_code": "sku_exists"}.get(constraint)
        if code:
            raise ApiError(409, code, "Catalog resource already exists") from None
        raise
    return result


def duplicate(db, model, conditions, code, identifier=None):
    query = select(model.id).where(*conditions)
    if identifier:
        query = query.where(model.id != identifier)
    if db.scalar(query):
        raise ApiError(409, code, "Catalog resource already exists")


def create_brand(db, actor, wid, data):
    authorize(db, wid, actor, manager=True)
    duplicate(db, Brand, [Brand.workspace_id == wid, Brand.name_key == data.name.casefold()], "brand_exists")
    row = Brand(workspace_id=wid, name_key=data.name.casefold(), **data.model_dump())
    db.add(row)
    db.flush()
    return finish(db, actor, wid, row, "brand.create")


def check_version(row, data):
    if row.version != data.version:
        raise ApiError(409, "version_conflict", "Catalog version has changed")


def revise(row, data):
    check_version(row, data)
    updates = data.model_dump(exclude_unset=True, exclude={"version"})
    for key, value in updates.items():
        setattr(row, key, value)
    row.version += 1
    row.updated_at = now()


def restore_or_active(row, data):
    if row.archived and (data.model_fields_set != {"version", "archived"} or data.archived is not False):
        active(row)


def update_brand(db, actor, wid, bid, data):
    authorize(db, wid, actor, manager=True)
    row = find(db, Brand, wid, bid)
    check_version(row, data)
    restore_or_active(row, data)
    if data.name is not None:
        duplicate(db, Brand, [Brand.workspace_id == wid, Brand.name_key == data.name.casefold()], "brand_exists", bid)
    revise(row, data)
    row.name_key = row.name.casefold()
    return finish(db, actor, wid, row, "brand.update")


def create_category(db, actor, wid, data):
    authorize(db, wid, actor, manager=True)
    duplicate(db, Category, [Category.workspace_id == wid, Category.name_key == data.name.casefold()], "category_exists")
    row = Category(workspace_id=wid, name=data.name, name_key=data.name.casefold())
    db.add(row)
    db.flush()
    return finish(db, actor, wid, row, "category.create")


def update_category(db, actor, wid, cid, data):
    authorize(db, wid, actor, manager=True)
    row = find(db, Category, wid, cid)
    duplicate(db, Category, [Category.workspace_id == wid, Category.name_key == data.name.casefold()], "category_exists", cid)
    row.name, row.name_key = data.name, data.name.casefold()
    return finish(db, actor, wid, row, "category.update")


def delete_category(db, actor, wid, cid):
    authorize(db, wid, actor, manager=True)
    row = find(db, Category, wid, cid)
    if db.scalar(select(exists().where(Product.category_id == cid))):
        raise ApiError(409, "category_in_use", "Category is referenced by a product")
    db.delete(row)
    return finish(db, actor, wid, row, "category.delete", deleted=True)


def create_product(db, actor, wid, data):
    authorize(db, wid, actor, write=True)
    active(find(db, Brand, wid, data.brand_id))
    if data.category_id:
        find(db, Category, wid, data.category_id)
    row = Product(workspace_id=wid, **data.model_dump())
    db.add(row)
    db.flush()
    return finish(db, actor, wid, row, "product.create")


def update_product(db, actor, wid, pid, data):
    authorize(db, wid, actor, write=True, manager="archived" in data.model_fields_set)
    brand, row = product_parents(db, wid, pid)
    check_version(row, data)
    active(brand)
    restore_or_active(row, data)
    if data.category_id:
        find(db, Category, wid, data.category_id)
    revise(row, data)
    return finish(db, actor, wid, row, "product.update")


def list_products(db, wid, q, brand_id, category_id, archived, limit, offset):
    if brand_id:
        find(db, Brand, wid, brand_id)
    if category_id:
        find(db, Category, wid, category_id)
    clauses = [Product.workspace_id == wid, Product.archived == archived]
    if brand_id:
        clauses.append(Product.brand_id == brand_id)
    if category_id:
        clauses.append(Product.category_id == category_id)
    if q:
        pattern = "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        sku_match = exists().where(Sku.product_id == Product.id, Sku.code.ilike(pattern, escape="\\"))
        clauses.append(or_(Product.name.ilike(pattern, escape="\\"), Product.description.ilike(pattern, escape="\\"), sku_match))
    total = db.scalar(select(func.count()).select_from(Product).where(*clauses))
    rows = db.scalars(select(Product).where(*clauses).order_by(Product.created_at.desc(), Product.id.desc()).limit(limit).offset(offset)).all()
    return {"items": [output(db, row) for row in rows], "total": total}


def create_sku(db, actor, wid, pid, data):
    authorize(db, wid, actor, write=True)
    brand, product = product_parents(db, wid, pid, writable=True)
    duplicate(db, Sku, [Sku.product_id == pid, Sku.code == data.code], "sku_exists")
    row = Sku(workspace_id=wid, brand_id=brand.id, product_id=product.id, **data.model_dump())
    db.add(row)
    db.flush()
    return finish(db, actor, wid, row, "sku.create")


def update_sku(db, actor, wid, pid, sid, data):
    authorize(db, wid, actor, write=True)
    brand, product = product_parents(db, wid, pid)
    row = find(db, Sku, wid, sid, product_id=pid)
    check_version(row, data)
    active(brand, product)
    if data.code is not None:
        duplicate(db, Sku, [Sku.product_id == pid, Sku.code == data.code], "sku_exists", sid)
    revise(row, data)
    return finish(db, actor, wid, row, "sku.update")


def delete_sku(db, actor, wid, pid, sid):
    from app.models import BrandSourceVersion
    authorize(db, wid, actor, write=True)
    product_parents(db, wid, pid, writable=True)
    row = find(db, Sku, wid, sid, product_id=pid)
    if db.scalar(select(exists().where(Media.sku_id == sid))) or db.scalar(select(exists().where(ContentPlanItem.sku_id == sid))) or db.scalar(select(exists().where(BrandBrief.sku_id == sid))) or db.scalar(select(exists().where(BrandSourceVersion.sku_id == sid))):
        raise ApiError(409, "sku_in_use", "SKU has associated images, plan items or briefs")
    db.delete(row)
    return finish(db, actor, wid, row, "sku.delete", deleted=True)


def require_effective_media(db, wid, media):
    """Admission only. Never apply to frozen source or evidence reads."""
    media_parents(db, wid, media, writable=True)
    if not media.effective:
        raise ApiError(409, "media_not_effective", "Image is no longer effective for new sources")


def current_sources(db, actor, wid, pid, sid=None):
    authorize(db, wid, actor)
    brand, product = product_parents(db, wid, pid, writable=True)
    sku = find(db, Sku, wid, sid, product_id=pid, brand_id=brand.id) if sid else None
    rows = db.scalars(select(Media).where(
        Media.workspace_id == wid, Media.brand_id == brand.id, Media.effective.is_(True),
        or_(Media.product_id.is_(None), (Media.product_id == pid) & (or_(Media.sku_id.is_(None), Media.sku_id == sid) if sid else Media.sku_id.is_(None))),
    ).order_by(Media.created_at.desc(), Media.id.desc()))
    return {'brand': output(db, brand), 'product': output(db, product), 'sku': output(db, sku) if sku else None, 'media': [output(db, row) for row in rows]}


def product_relations(db, actor, wid, pid):
    from app.models import ContentPlan, BrandProject, BrandSourceVersion, LibraryAsset
    authorize(db, wid, actor)
    find(db, Product, wid, pid)
    plans = db.scalars(select(ContentPlan).where(ContentPlan.workspace_id == wid,
        exists().where(ContentPlanItem.plan_id == ContentPlan.id, ContentPlanItem.workspace_id == wid, ContentPlanItem.product_id == pid))
        .order_by(ContentPlan.created_at.desc(), ContentPlan.id.desc()))
    projects = db.scalars(select(BrandProject).where(BrandProject.workspace_id == wid,
        or_(exists().where(BrandSourceVersion.project_id == BrandProject.id, BrandSourceVersion.workspace_id == wid, BrandSourceVersion.product_id == pid),
            BrandProject.scope_snapshot['brief']['product_id'].astext == str(pid)))
        .order_by(BrandProject.created_at.desc(), BrandProject.id.desc()))
    results = db.scalars(select(LibraryAsset).where(LibraryAsset.workspace_id == wid, LibraryAsset.product_id == pid)
        .order_by(LibraryAsset.created_at.desc(), LibraryAsset.id.desc()))
    root = f'/app/{wid}'
    def link(row, kind, status):
        return {'id': row.id, 'title': row.name if kind == 'plans' else row.title, 'status': status, 'href': f'{root}/{kind}/{row.id}'}
    return {'plans': [dict(link(row, 'plans', row.status), href=f'{root}/plans?plan={row.id}') for row in plans],
            'projects': [link(row, 'projects', row.status) for row in projects],
            'results': [dict(link(row, 'library', 'archived' if row.archived else 'accepted'), href=f'{root}/library?asset={row.id}') for row in results]}
