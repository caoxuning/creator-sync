from sqlalchemy import func, select

from app import brand_schemas as s
from app.models import Brand, BrandBrief, BrandPartner, BrandProject, Engagement, OrderAllocation
from app.services import catalog
from app.services.brand_common import active_brand, authorize, fields, find, finish, output, page, pattern


def bind(db, wid, brand_id, title, engagement_id=None):
    if engagement_id is not None:
        return find(db, Engagement, wid, engagement_id, brand_id=brand_id).id
    row = Engagement(workspace_id=wid, brand_id=brand_id, title=title)
    db.add(row)
    db.flush()
    return row.id


def create(db, actor, wid, data):
    authorize(db, wid, actor, write=True)
    active_brand(db, wid, data.brand_id)
    row = Engagement(workspace_id=wid, **data.model_dump())
    db.add(row)
    db.flush()
    return finish(db, actor, wid, row, 'engagement.create')


def listing(db, wid, q, brand_id, limit, offset):
    clauses = [Engagement.workspace_id == wid]
    if brand_id:
        catalog.find(db, Brand, wid, brand_id)
        clauses.append(Engagement.brand_id == brand_id)
    if q:
        clauses.append(Engagement.title.ilike(pattern(q), escape='\\'))
    return page(db, Engagement, clauses, limit, offset)


def projection(db, row, *, detail=False):
    briefs = list(db.scalars(select(BrandBrief).where(BrandBrief.workspace_id == row.workspace_id, BrandBrief.engagement_id == row.id).order_by(BrandBrief.created_at, BrandBrief.id)))
    projects = list(db.scalars(select(BrandProject).where(BrandProject.workspace_id == row.workspace_id, BrandProject.brief_id.in_([b.id for b in briefs])).order_by(BrandProject.created_at, BrandProject.id)))
    extra = {'brief_count': len(briefs), 'order_count': len(projects)}
    if detail:
        extra.update(briefs=[output(db, b) for b in briefs], orders=[output(db, p) for p in projects])
    return fields(row, s.EngagementDetail if detail else s.EngagementOut, **extra)


def allocated(db, brief_id):
    from app.cooperation_termination_models import CooperationTermination
    from sqlalchemy import case
    return db.scalar(select(func.coalesce(func.sum(case((CooperationTermination.status == 'terminated', CooperationTermination.retained_quantity), else_=OrderAllocation.quantity)), 0))
        .select_from(OrderAllocation).outerjoin(CooperationTermination, CooperationTermination.project_id == OrderAllocation.project_id)
        .where(OrderAllocation.brief_id == brief_id))


def orders(db, brief):
    from app.services.brand_closure import accepted_quantity
    rows = db.execute(select(OrderAllocation, BrandProject, BrandPartner.name)
        .join(BrandProject, BrandProject.id == OrderAllocation.project_id)
        .join(BrandPartner, BrandPartner.id == BrandProject.partner_id)
        .where(OrderAllocation.workspace_id == brief.workspace_id, OrderAllocation.brief_id == brief.id)
        .order_by(BrandProject.created_at, BrandProject.id))
    return [s.BriefOrderOut(project_id=p.id, proposal_id=p.proposal_id, title=p.title, partner_name=name, status=p.status,
        quantity=a.quantity, accepted_quantity=min(a.quantity, accepted_quantity(db, a.deliverable_id)) if a.reconciled else 0,
        reconciled=a.reconciled) for a, p, name in rows]


def quantities(db, brief):
    items = orders(db, brief)
    total = allocated(db, brief.id)
    return {'allocated_quantity': total, 'unallocated_quantity': max(0, brief.quantity - total),
            'accepted_quantity': sum(o.accepted_quantity for o in items), 'orders': items,
            'project_id': items[0].project_id if len(items) == 1 else None}
