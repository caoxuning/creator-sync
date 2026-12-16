from datetime import date
from uuid import UUID

from sqlalchemy import delete, exists, func, select

from app.brand_schemas import BrandActivityOut, BrandAssetOut, BrandOverviewOut
from app.models import AuditEvent, Brand, BrandAssetFavorite, BrandBrief, BrandPartner, BrandProject, BrandTask, Media, User
from app.services import catalog
from app.services.brand_common import authorize, output, pattern
from app.services.common import audit


def starred(db, wid, actor_id, mid):
    return db.scalar(select(exists().where(BrandAssetFavorite.workspace_id == wid, BrandAssetFavorite.user_id == actor_id, BrandAssetFavorite.media_id == mid)))


def asset_output(db, wid, actor_id, row):
    return BrandAssetOut(**catalog.output(db, row).model_dump(), brand_name=db.get(Brand, row.brand_id).name, starred=starred(db, wid, actor_id, row.id))


def assets(db, actor, wid, q, brand_id, favorites, limit, offset):
    clauses = [Media.workspace_id == wid]
    if brand_id:
        catalog.find(db, Brand, wid, brand_id)
        clauses.append(Media.brand_id == brand_id)
    if q:
        clauses.append(Media.filename.ilike(pattern(q), escape="\\"))
    if favorites:
        clauses.append(exists().where(BrandAssetFavorite.workspace_id == wid, BrandAssetFavorite.user_id == actor.id, BrandAssetFavorite.media_id == Media.id))
    total = db.scalar(select(func.count()).select_from(Media).where(*clauses))
    rows = db.scalars(select(Media).where(*clauses).order_by(Media.created_at.desc(), Media.id.desc()).limit(limit).offset(offset))
    return {"items": [asset_output(db, wid, actor.id, row) for row in rows], "total": total}


def favorite(db, actor, wid, mid, data):
    authorize(db, wid, actor)
    row = catalog.find(db, Media, wid, mid)
    current = starred(db, wid, actor.id, mid)
    if current != data.starred:
        if data.starred:
            db.add(BrandAssetFavorite(workspace_id=wid, brand_id=row.brand_id, media_id=mid, user_id=actor.id))
        else:
            db.execute(delete(BrandAssetFavorite).where(BrandAssetFavorite.workspace_id == wid, BrandAssetFavorite.user_id == actor.id, BrandAssetFavorite.media_id == mid))
        audit(db, actor.id, "brand.asset.favorite", wid, media_id=str(mid))
    db.flush()
    result = asset_output(db, wid, actor.id, row)
    db.commit()
    return result


def count(db, model, *clauses):
    return db.scalar(select(func.count()).select_from(model).where(*clauses))


def overview(db, wid, as_of):
    as_of = as_of or date.today()
    active = exists().where(BrandProject.id == BrandTask.project_id, BrandProject.workspace_id == wid, BrandProject.status == "active")
    review_clause = [BrandTask.workspace_id == wid, BrandTask.status == "submitted", active]
    projects = db.scalars(select(BrandProject).where(BrandProject.workspace_id == wid, BrandProject.status == "active").order_by(BrandProject.created_at.desc(), BrandProject.id.desc()).limit(6))
    tasks = db.scalars(select(BrandTask).where(*review_clause).order_by(BrandTask.due_date, BrandTask.created_at, BrandTask.id).limit(6))
    return BrandOverviewOut(
        brief_count=count(db, BrandBrief, BrandBrief.workspace_id == wid, BrandBrief.status != "archived"),
        active_project_count=count(db, BrandProject, BrandProject.workspace_id == wid, BrandProject.status == "active"),
        pending_review_count=count(db, BrandTask, *review_clause),
        overdue_task_count=count(db, BrandTask, BrandTask.workspace_id == wid, BrandTask.status.not_in(["accepted", "cancelled"]), BrandTask.due_date < as_of, active),
        asset_count=count(db, Media, Media.workspace_id == wid),
        partner_count=count(db, BrandPartner, BrandPartner.workspace_id == wid, BrandPartner.archived.is_(False)),
        recent_projects=[output(db, row) for row in projects], review_tasks=[output(db, row) for row in tasks],
    )


SHARED_ACTIVITY_ACTIONS = (
    "catalog.brand.create", "catalog.brand.update", "catalog.category.create",
    "catalog.category.update", "catalog.category.delete", "catalog.product.create",
    "catalog.product.update", "catalog.sku.create", "catalog.sku.update",
    "catalog.sku.delete", "catalog.media.create", "catalog.media.delete", "catalog.demo.seed",
    "content_plan.create", "content_plan.update", "content_plan.item.create", "content_plan.item.update",
    "brand.partner.create", "brand.partner.update", "brand.brief.create",
    "brand.brief.update", "brand.brief.from_plan_item", "brand.proposal.create",
    "brand.proposal.update", "brand.project.start", "brand.project.archive",
    "brand.project.restore", "brand.task.create", "brand.task.update",
    "brand.submission.create", "brand.submission.review", "brand.change.create",
    "brand.change.review", "brand.demo.seed",
)


def activity(db, wid, limit, offset):
    return activity_feed(db, wid, [AuditEvent.action.in_(SHARED_ACTIVITY_ACTIONS)], limit, offset)


def audit_activity(db, wid, limit, offset):
    return activity_feed(db, wid, [], limit, offset)


def activity_feed(db, wid, clauses, limit, offset):
    visible = [AuditEvent.workspace_id == wid, *clauses]
    total = count(db, AuditEvent, *visible)
    rows = db.execute(select(AuditEvent, User.name).outerjoin(User, User.id == AuditEvent.actor_id).where(*visible).order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc()).limit(limit).offset(offset))
    items = []
    for event, name in rows:
        details = {}
        for key, value in event.details.items():
            if key.endswith("_id") and isinstance(value, str):
                try:
                    details[key] = str(UUID(value))
                except ValueError:
                    pass
        items.append(BrandActivityOut(id=event.id, action=event.action, actor_name=name or "Deleted user", created_at=event.created_at, details=details))
    return {"items": items, "total": total}
