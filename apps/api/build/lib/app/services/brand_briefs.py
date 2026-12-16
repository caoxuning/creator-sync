from sqlalchemy import delete, select

from app.brand_schemas import BriefInput
from app.errors import ApiError
from app.models import Brand, BrandBrief, BrandBriefMedia, BrandDeliverable, BrandPartner, BrandProject, BrandProposal, ContentPlan, ContentPlanItem, Cooperation, Media, OrderAllocation, Product, Sku, now
from app.services import catalog, content_plans, engagements
from app.services.brand_common import active_brand, authorize, bump, find, finish, output, page, pattern
from app.services.common import require_manager


def list_partners(db, wid, q, archived, limit, offset):
    clauses = [BrandPartner.workspace_id == wid, BrandPartner.archived == archived]
    if q:
        clauses.append(BrandPartner.name.ilike(pattern(q), escape="\\"))
    return page(db, BrandPartner, clauses, limit, offset)


def create_partner(db, actor, wid, data):
    authorize(db, wid, actor, write=True)
    row = BrandPartner(workspace_id=wid, **data.model_dump())
    db.add(row)
    db.flush()
    return finish(db, actor, wid, row, "partner.create")


def update_partner(db, actor, wid, identifier, data):
    authorize(db, wid, actor, write=True, manager="archived" in data.model_fields_set)
    row = find(db, BrandPartner, wid, identifier)
    catalog.check_version(row, data)
    catalog.restore_or_active(row, data)
    catalog.revise(row, data)
    # Confirmation snapshots include partner details as well as proposal terms.
    linked_brief_ids = select(BrandProposal.brief_id).where(BrandProposal.workspace_id == wid, BrandProposal.partner_id == identifier)
    linked_briefs = list(db.scalars(select(BrandBrief).where(BrandBrief.workspace_id == wid, BrandBrief.status.in_({"draft", "ready"}), BrandBrief.id.in_(linked_brief_ids))))
    for brief in linked_briefs:
        bump(brief)
    for proposal in db.scalars(select(BrandProposal).where(BrandProposal.workspace_id == wid, BrandProposal.partner_id == identifier, BrandProposal.brief_id.in_([brief.id for brief in linked_briefs]), BrandProposal.id.not_in(select(BrandProject.proposal_id)))):
        bump(proposal)
    return finish(db, actor, wid, row, "partner.update")


def list_briefs(db, wid, q, brand_id, status, limit, offset):
    clauses = [BrandBrief.workspace_id == wid, BrandBrief.status == status if status else BrandBrief.status != "archived"]
    if brand_id:
        catalog.find(db, Brand, wid, brand_id)
        clauses.append(BrandBrief.brand_id == brand_id)
    if q:
        clauses.append(BrandBrief.title.ilike(pattern(q), escape="\\"))
    return page(db, BrandBrief, clauses, limit, offset)


def bind_sources(db, row, product_id, sku_id, references):
    content_plans.validate_sources(db, row.workspace_id, row, product_id, sku_id, references, changed=True)

    def capture(model, identifier):
        return catalog.output(db, catalog.find(db, model, row.workspace_id, identifier)).model_dump(mode="json") if identifier else None

    snapshot = {"brand": capture(Brand, row.brand_id), "product": capture(Product, product_id), "sku": capture(Sku, sku_id), "media": [capture(Media, mid) for mid in references]}
    row.product_id, row.sku_id, row.source_snapshot = product_id, sku_id, snapshot
    db.execute(delete(BrandBriefMedia).where(BrandBriefMedia.brief_id == row.id))
    for position, mid in enumerate(references):
        db.add(BrandBriefMedia(workspace_id=row.workspace_id, brand_id=row.brand_id, brief_id=row.id, media_id=mid, position=position))


def create_brief(db, actor, wid, data):
    row = create_brief_in_transaction(db, actor, wid, data)
    return finish(db, actor, wid, row, "brief.create")


def create_brief_in_transaction(db, actor, wid, data):
    """Build the existing private brief without committing its caller's transaction."""
    authorize(db, wid, actor, write=True)
    active_brand(db, wid, data.brand_id)
    content_plans.validate_sources(db, wid, data, data.product_id, data.sku_id, data.reference_media_ids, changed=True)
    eid = engagements.bind(db, wid, data.brand_id, data.title, data.engagement_id)
    row = BrandBrief(workspace_id=wid, **{**data.model_dump(exclude={"reference_media_ids"}), 'engagement_id': eid})
    db.add(row)
    db.flush()
    bind_sources(db, row, data.product_id, data.sku_id, data.reference_media_ids)
    return row


def from_plan_item(db, actor, wid, data):
    authorize(db, wid, actor, write=True)
    existing = db.scalar(select(BrandBrief).where(BrandBrief.workspace_id == wid, BrandBrief.source_item_id == data.item_id))
    if existing:
        return output(db, existing)
    item = db.scalar(select(ContentPlanItem).where(ContentPlanItem.workspace_id == wid, ContentPlanItem.id == data.item_id))
    if item is None:
        raise ApiError(404, "plan_item_not_found", "Plan item not found")
    plan = db.get(ContentPlan, item.plan_id)
    if plan.status != "active" or item.status != "planned":
        raise ApiError(409, "plan_item_inactive", "An active plan and planned item are required")
    active_brand(db, wid, item.brand_id)
    values = BriefInput(brand_id=item.brand_id, title=item.title, objective=item.purpose, requirements=item.specification, channel=item.channel, content_type=item.content_type, quantity=item.quantity, due_date=item.due_date)
    references = content_plans.media_ids(db, item)
    content_plans.validate_sources(db, wid, item, item.product_id, item.sku_id, references, changed=True)
    eid = engagements.bind(db, wid, item.brand_id, item.title)
    row = BrandBrief(workspace_id=wid, source_item_id=item.id, engagement_id=eid, **values.model_dump(exclude={"engagement_id", "product_id", "sku_id", "reference_media_ids"}))
    db.add(row)
    db.flush()
    bind_sources(db, row, item.product_id, item.sku_id, references)
    return finish(db, actor, wid, row, "brief.from_plan_item")


def update_brief(db, actor, wid, identifier, data):
    member = authorize(db, wid, actor, write=True)
    row = find(db, BrandBrief, wid, identifier)
    catalog.check_version(row, data)
    updates = data.model_dump(exclude_unset=True, exclude={"version"})
    previous = list(db.scalars(select(BrandBriefMedia.media_id).where(BrandBriefMedia.brief_id == row.id).order_by(BrandBriefMedia.position)))
    changed = {k for k, v in updates.items() if v != (previous if k == 'reference_media_ids' else getattr(row, k))}
    allocated = engagements.allocated(db, row.id)
    if (allocated or row.status == "converted") and changed:
        raise ApiError(409, "brief_converted" if row.status == "converted" else "brief_allocated", "Allocated demand is immutable; change individual orders instead")
    if allocated or row.status == "converted":
        return output(db, row)
    if row.status == "archived":
        require_manager(member)
        if updates != {"status": "draft"}:
            raise ApiError(409, "brief_archived", "Archived briefs are read-only")
    if updates.get("status") == "archived":
        require_manager(member)
    if updates != {"status": "archived"}:
        active_brand(db, wid, row.brand_id)
    target = updates.get("status", row.status)
    if target == "ready" and (not updates.get("objective", row.objective).strip() or not updates.get("requirements", row.requirements).strip()):
        raise ApiError(409, "brief_incomplete", "Ready briefs require objective and requirements")
    if {"product_id", "sku_id", "reference_media_ids"} & updates.keys():
        old_snapshot = row.source_snapshot
        references = updates.pop("reference_media_ids", previous)
        bind_sources(db, row, updates.get("product_id", row.product_id), updates.get("sku_id", row.sku_id), references)
        if row.source_snapshot != old_snapshot:
            changed.add('source_snapshot')
    for key, value in updates.items():
        setattr(row, key, value)
    bump(row)
    if changed:
        row.demand_version += 1
    return finish(db, actor, wid, row, "brief.update")


def writable_brief(db, wid, identifier):
    brief = find(db, BrandBrief, wid, identifier)
    if brief.status not in {"draft", "ready"}:
        raise ApiError(409, "brief_locked", "Brief cannot be edited")
    active_brand(db, wid, brief.brand_id)
    return brief


def list_proposals(db, wid, identifier, limit, offset):
    find(db, BrandBrief, wid, identifier)
    return page(db, BrandProposal, [BrandProposal.workspace_id == wid, BrandProposal.brief_id == identifier], limit, offset)


def create_proposal(db, actor, wid, identifier, data):
    authorize(db, wid, actor, write=True)
    brief = writable_brief(db, wid, identifier)
    catalog.active(find(db, BrandPartner, wid, data.partner_id))
    values = data.model_dump()
    values['quantity'] = data.quantity if data.quantity is not None else brief.quantity
    row = BrandProposal(workspace_id=wid, brand_id=brief.brand_id, brief_id=brief.id, **values)
    db.add(row)
    db.flush()
    return finish(db, actor, wid, row, "proposal.create")


def update_proposal(db, actor, wid, identifier, proposal_id, data):
    authorize(db, wid, actor, write=True)
    brief = writable_brief(db, wid, identifier)
    row = find(db, BrandProposal, wid, proposal_id, brief_id=identifier)
    if row.external_quote_id is not None:
        raise ApiError(409, "external_quote_immutable", "Creator quotation terms cannot be edited by the brand")
    if db.scalar(select(BrandProject.id).where(BrandProject.proposal_id == row.id)):
        raise ApiError(409, "proposal_confirmed", "Confirmed quotation terms are immutable")
    catalog.check_version(row, data)
    catalog.active(find(db, BrandPartner, wid, data.partner_id or row.partner_id))
    catalog.revise(row, data)
    # A confirmation opened against old terms must not accept an unseen quote edit.
    bump(brief)
    return finish(db, actor, wid, row, "proposal.update")


def start_project(db, actor, wid, identifier, data):
    authorize(db, wid, actor, manager=True)
    brief = find(db, BrandBrief, wid, identifier)
    proposal = find(db, BrandProposal, wid, data.proposal_id, brief_id=identifier)
    live_cooperation = Cooperation.status.in_({"accepted", "confirmed"}) | ((Cooperation.status == "pending") & (Cooperation.expires_at > now()))
    if proposal.external_quote_id is not None or db.scalar(select(Cooperation.id).where(Cooperation.brief_id == identifier, Cooperation.partner_id == proposal.partner_id, live_cooperation).limit(1)):
        raise ApiError(409, "external_cooperation_required", "Use the bilateral cooperation confirmation flow")
    existing = db.scalar(select(BrandProject).where(BrandProject.workspace_id == wid, BrandProject.proposal_id == proposal.id))
    if existing:
        return output(db, existing)
    if engagements.allocated(db, brief.id) >= brief.quantity:
        raise ApiError(409, "project_already_started", "Demand is fully allocated")
    catalog.check_version(brief, data)
    if brief.status != "ready":
        raise ApiError(409, "brief_not_ready", "Ready brief required")
    active_brand(db, wid, brief.brand_id)
    if brief.product_id is not None:
        catalog.active(catalog.find(db, Product, wid, brief.product_id, brand_id=brief.brand_id))
    if proposal.version != data.proposal_version:
        raise ApiError(409, "version_conflict", "Proposal version has changed")
    partner = find(db, BrandPartner, wid, proposal.partner_id)
    catalog.active(partner)
    row = build_project(db, actor, brief, proposal, partner)
    return finish(db, actor, wid, row, "project.start")


def build_project(db, actor, brief, proposal, partner, *, scope=None):
    from app.services.brand_closure import add_deliveries, initialize_sources
    wid = brief.workspace_id
    # Both entry points hold the brand workspace lock. Re-read the capacity while
    # holding the demand lock as well; archive and K additions never release it.
    brief = db.scalar(select(BrandBrief).where(BrandBrief.id == brief.id).with_for_update().execution_options(populate_existing=True))
    allocated = engagements.allocated(db, brief.id)
    if proposal.quantity > brief.quantity - allocated:
        raise ApiError(409, "allocation_capacity_exceeded", "Quotation quantity exceeds unallocated demand")
    if db.scalar(select(BrandProject.id).where(BrandProject.brief_id == brief.id, BrandProject.partner_id == partner.id)):
        raise ApiError(409, "project_already_started", "This partner already has an order for this demand")
    if partner.creator_workspace_id is not None and db.scalar(select(BrandProject.id).join(BrandPartner, BrandPartner.id == BrandProject.partner_id).where(BrandProject.brief_id == brief.id, BrandPartner.creator_workspace_id == partner.creator_workspace_id)):
        raise ApiError(409, "project_already_started", "This creator already has an order for this demand")
    snapshot = {"brief": output(db, brief).model_dump(mode="json"), "proposal": output(db, proposal).model_dump(mode="json"), "partner": output(db, partner).model_dump(mode="json")}
    row = BrandProject(workspace_id=wid, brand_id=brief.brand_id, brief_id=brief.id, proposal_id=proposal.id, partner_id=partner.id, title=brief.title, due_date=proposal.due_date, amount_minor=proposal.amount_minor, scope_snapshot=snapshot, current_scope=scope if scope is not None else brief.requirements, delivery_baseline_established=True, current_source_snapshot=brief.source_snapshot)
    db.add(row)
    brief.status = "converted" if allocated + proposal.quantity == brief.quantity else "ready"
    bump(brief)
    db.flush()
    add_deliveries(db, row, [{"title": brief.title, "content_type": brief.content_type, "required_quantity": proposal.quantity}])
    delivery = db.scalar(select(BrandDeliverable).where(BrandDeliverable.project_id == row.id))
    db.add(OrderAllocation(workspace_id=wid, brand_id=brief.brand_id, brief_id=brief.id, project_id=row.id, deliverable_id=delivery.id, quantity=proposal.quantity, reconciled=True))
    initialize_sources(db, row, actor)
    return row
