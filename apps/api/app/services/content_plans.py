from sqlalchemy import delete, func, or_, select

from app.content_plan_schemas import ContentPlanCalendarItem, ContentPlanItemOut, ContentPlanOut, ExecutionOut
from app.errors import ApiError
from app.models import Brand, BrandBrief, BrandProject, ContentPlan, ContentPlanItem, ContentPlanItemMedia, Media, Product, Sku, now
from app.services import catalog
from app.services.common import access, audit, require_manager


def authorize(db, wid, actor, *, write=False):
    workspace, member = access(db, wid, actor, lock=True)
    if workspace.kind != "client":
        raise ApiError(403, "brand_workspace_required", "Brand workspace required")
    if write and member.role == "viewer":
        raise ApiError(403, "forbidden", "Write permission required")
    return member


def find_plan(db, wid, pid):
    row = db.scalar(select(ContentPlan).where(ContentPlan.workspace_id == wid, ContentPlan.id == pid).execution_options(populate_existing=True))
    if row is None:
        raise ApiError(404, "plan_not_found", "Plan not found")
    return row


def find_item(db, wid, pid, iid):
    row = db.scalar(select(ContentPlanItem).where(ContentPlanItem.workspace_id == wid, ContentPlanItem.plan_id == pid, ContentPlanItem.id == iid).execution_options(populate_existing=True))
    if row is None:
        raise ApiError(404, "plan_item_not_found", "Plan item not found")
    return row


def writable(plan):
    if plan.status == "archived":
        raise ApiError(409, "plan_archived", "Archived plans are read-only")


def plan_output(db, row):
    counts = dict(db.execute(select(ContentPlanItem.status, func.count()).where(ContentPlanItem.plan_id == row.id).group_by(ContentPlanItem.status)).all())
    return ContentPlanOut(**{key: getattr(row, key) for key in ContentPlanOut.model_fields if key not in {"item_count", "planned_count", "cancelled_count"}}, item_count=sum(counts.values()), planned_count=counts.get("planned", 0), cancelled_count=counts.get("cancelled", 0))


def media_ids(db, row):
    return list(db.scalars(select(ContentPlanItemMedia.media_id).where(ContentPlanItemMedia.item_id == row.id).order_by(ContentPlanItemMedia.position)))


def item_output(db, row):
    return ContentPlanItemOut(**{key: getattr(row, key) for key in ContentPlanItemOut.model_fields if key not in {*ExecutionOut.model_fields, "reference_media_ids"}}, reference_media_ids=media_ids(db, row), **execution_output(db, row))


def execution_output(db, row):
    from app.services.engagements import quantities
    from app.cooperation_termination_models import CooperationTermination
    brief = db.scalar(select(BrandBrief).where(BrandBrief.workspace_id == row.workspace_id, BrandBrief.source_item_id == row.id))
    progress = quantities(db, brief) if brief else {'project_id': None, 'allocated_quantity': 0, 'unallocated_quantity': row.quantity, 'accepted_quantity': 0, 'orders': []}
    orders = progress['orders']
    terminated = set(db.scalars(select(CooperationTermination.project_id).where(CooperationTermination.status == 'terminated', CooperationTermination.project_id.in_([o.project_id for o in orders])))) if orders else set()
    if orders:
        if progress['accepted_quantity'] >= brief.quantity:
            status = 'archived' if all(o.status == 'archived' for o in orders) else 'fulfilled'
        elif progress['accepted_quantity']:
            status = 'partially_fulfilled'
        elif any(o.project_id not in terminated for o in orders):
            status = 'in_production'
        else:
            status = 'awaiting_project'
    elif brief:
        status = {"draft": "brief_draft", "ready": "awaiting_project", "archived": "brief_archived"}.get(brief.status, "awaiting_project")
    else:
        status = "not_started"
    return {"brief_id": brief.id if brief else None, 'demand_quantity': brief.quantity if brief else None,
            'demand_content_type': brief.content_type if brief else None,
            'engagement_id': brief.engagement_id if brief else None, 'order_count': len(orders), **progress, "execution_status": status}


def bump(row):
    row.version += 1
    row.updated_at = now()


def finish(db, actor, wid, plan, action, item=None):
    identifiers = {"plan_id": str(plan.id)}
    if item is not None:
        identifiers["item_id"] = str(item.id)
    audit(db, actor.id, "content_plan." + action, wid, **identifiers)
    db.flush()
    result = item_output(db, item) if item is not None else plan_output(db, plan)
    db.commit()
    return result


def period(start, end):
    if not 0 <= (end - start).days <= 365:
        raise ApiError(422, "invalid_input", "Plan period must contain 1..366 days")


def due_in_plan(plan, due, status):
    if status == "planned" and not plan.start_date <= due <= plan.end_date:
        raise ApiError(409, "plan_dates_conflict", "Planned item date is outside the plan period")


def create_plan(db, actor, wid, data):
    authorize(db, wid, actor, write=True)
    catalog.active(catalog.find(db, Brand, wid, data.brand_id))
    row = ContentPlan(workspace_id=wid, **data.model_dump())
    db.add(row)
    db.flush()
    return finish(db, actor, wid, row, "create")


def update_plan(db, actor, wid, pid, data):
    member = authorize(db, wid, actor, write=True)
    row = find_plan(db, wid, pid)
    catalog.check_version(row, data)
    updates = data.model_dump(exclude_unset=True, exclude={"version"})
    if row.status == "archived":
        require_manager(member)
        if updates != {"status": "draft"}:
            writable(row)
    if updates.get("status") == "archived":
        require_manager(member)
    brand = catalog.find(db, Brand, wid, row.brand_id)
    # An archived brand permits only a standalone plan archive, never edits.
    if brand.archived and updates != {"status": "archived"}:
        catalog.active(brand)
    start, end = updates.get("start_date", row.start_date), updates.get("end_date", row.end_date)
    period(start, end)
    if db.scalar(select(ContentPlanItem.id).where(ContentPlanItem.plan_id == pid, ContentPlanItem.status == "planned", or_(ContentPlanItem.due_date < start, ContentPlanItem.due_date > end)).limit(1)):
        raise ApiError(409, "plan_dates_conflict", "Plan period excludes an existing planned item")
    # Activation is a transition gate, not an execution/completion invariant.
    if row.status == "draft" and updates.get("status") == "active" and not db.scalar(select(ContentPlanItem.id).where(ContentPlanItem.plan_id == pid, ContentPlanItem.status == "planned").limit(1)):
        raise ApiError(409, "plan_empty", "Plan needs at least one planned item before activation")
    for key, value in updates.items():
        setattr(row, key, value)
    bump(row)
    return finish(db, actor, wid, row, "update")


def list_plans(db, wid, q, brand_id, status, limit, offset):
    if brand_id:
        catalog.find(db, Brand, wid, brand_id)
    clauses = [ContentPlan.workspace_id == wid, ContentPlan.status == status if status else ContentPlan.status != "archived"]
    if brand_id:
        clauses.append(ContentPlan.brand_id == brand_id)
    if q:
        pattern = "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        clauses.append(or_(ContentPlan.name.ilike(pattern, escape="\\"), ContentPlan.description.ilike(pattern, escape="\\")))
    total = db.scalar(select(func.count()).select_from(ContentPlan).where(*clauses))
    rows = db.scalars(select(ContentPlan).where(*clauses).order_by(ContentPlan.created_at.desc(), ContentPlan.id.desc()).limit(limit).offset(offset))
    return {"items": [plan_output(db, row) for row in rows], "total": total}


def validate_sources(db, wid, plan, product_id, sku_id, references, *, changed):
    if sku_id is not None and product_id is None:
        raise ApiError(422, "invalid_input", "SKU requires a product")
    product = catalog.find(db, Product, wid, product_id, brand_id=plan.brand_id) if product_id else None
    if sku_id:
        catalog.find(db, Sku, wid, sku_id, brand_id=plan.brand_id, product_id=product_id)
    if changed and product is not None:
        catalog.active(product)
    for mid in references:
        media = catalog.find(db, Media, wid, mid, brand_id=plan.brand_id)
        if (media.product_id is not None and media.product_id != product_id) or (media.sku_id is not None and media.sku_id != sku_id):
            raise ApiError(404, "media_not_found", "Reference image not found for these sources")
        if changed:
            catalog.require_effective_media(db, wid, media)


def replace_media(db, row, references):
    db.execute(delete(ContentPlanItemMedia).where(ContentPlanItemMedia.item_id == row.id))
    for position, mid in enumerate(references):
        db.add(ContentPlanItemMedia(workspace_id=row.workspace_id, brand_id=row.brand_id, plan_id=row.plan_id, item_id=row.id, media_id=mid, position=position))


def create_item(db, actor, wid, pid, data):
    authorize(db, wid, actor, write=True)
    plan = find_plan(db, wid, pid)
    writable(plan)
    catalog.active(catalog.find(db, Brand, wid, plan.brand_id))
    due_in_plan(plan, data.due_date, "planned")
    validate_sources(db, wid, plan, data.product_id, data.sku_id, data.reference_media_ids, changed=True)
    row = ContentPlanItem(workspace_id=wid, brand_id=plan.brand_id, plan_id=pid, **data.model_dump(exclude={"reference_media_ids"}))
    db.add(row)
    db.flush()
    replace_media(db, row, data.reference_media_ids)
    bump(plan)
    return finish(db, actor, wid, plan, "item.create", row)


def update_item(db, actor, wid, pid, iid, data):
    authorize(db, wid, actor, write=True)
    plan = find_plan(db, wid, pid)
    row = find_item(db, wid, pid, iid)
    catalog.check_version(row, data)
    writable(plan)
    catalog.active(catalog.find(db, Brand, wid, plan.brand_id))
    updates = data.model_dump(exclude_unset=True, exclude={"version"})
    previous = media_ids(db, row)
    references = updates.pop("reference_media_ids", previous)
    if db.scalar(select(BrandBrief.id).where(BrandBrief.source_item_id == row.id)):
        if references != previous or any(value != getattr(row, key) for key, value in updates.items() if key != 'status'):
            raise ApiError(409, 'plan_item_brief_linked', 'Demand definition is frozen after brief creation')
    product_id, sku_id = updates.get("product_id", row.product_id), updates.get("sku_id", row.sku_id)
    changed = (product_id, sku_id, set(references)) != (row.product_id, row.sku_id, set(previous))
    validate_sources(db, wid, plan, product_id, sku_id, references, changed=changed)
    due_in_plan(plan, updates.get("due_date", row.due_date), updates.get("status", row.status))
    for key, value in updates.items():
        setattr(row, key, value)
    bump(row)
    bump(plan)
    if references != previous:
        replace_media(db, row, references)
    return finish(db, actor, wid, plan, "item.update", row)


def list_items(db, wid, pid):
    find_plan(db, wid, pid)
    rows = db.scalars(select(ContentPlanItem).where(ContentPlanItem.workspace_id == wid, ContentPlanItem.plan_id == pid).order_by(ContentPlanItem.due_date, ContentPlanItem.created_at, ContentPlanItem.id))
    return {"items": [item_output(db, row) for row in rows]}


def calendar(db, wid, from_date, to_date, brand_id, channel):
    if not 0 <= (to_date - from_date).days <= 92:
        raise ApiError(422, "invalid_input", "Calendar range must contain 1..93 days")
    if brand_id:
        catalog.find(db, Brand, wid, brand_id)
    clauses = [ContentPlan.workspace_id == wid, ContentPlanItem.workspace_id == wid, ContentPlan.status != "archived", ContentPlanItem.status == "planned", ContentPlanItem.due_date >= from_date, ContentPlanItem.due_date <= to_date]
    if brand_id:
        clauses.append(ContentPlan.brand_id == brand_id)
    if channel:
        clauses.append(ContentPlanItem.channel == channel)
    rows = db.execute(select(ContentPlanItem, ContentPlan.name).join(ContentPlan, ContentPlan.id == ContentPlanItem.plan_id).where(*clauses).order_by(ContentPlanItem.due_date, ContentPlanItem.created_at, ContentPlanItem.id))
    return {"items": [ContentPlanCalendarItem(**{key: getattr(item, key) for key in ContentPlanCalendarItem.model_fields if key not in {*ExecutionOut.model_fields, "plan_name"}}, plan_name=name, **execution_output(db, item)) for item, name in rows]}
