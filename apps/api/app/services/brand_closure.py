"""Quantity, source and handover rules shared by project reads and writes."""
from uuid import UUID

from sqlalchemy import func, select

from app import brand_schemas as schema
from app.errors import ApiError
from app.models import Brand, BrandChange, BrandDeliverable, BrandProject, BrandSourceMedia, BrandSourceVersion, BrandSubmission, BrandSubmissionMedia, BrandTask, Cooperation, CooperationChange, CreatorProductionTask, Media, Membership, OrderAllocation, Product, Sku, now
from app.services import catalog, content_plans
from app.services.brand_common import authorize, bump, fields, find, finish, writable_project

UNITS = {"image": "\u5f20", "detail_page": "\u5957", "short_video": "\u6761", "article": "\u7bc7"}
TERMINAL = {"accepted", "cancelled"}


def delivery_rows(db, project):
    return list(db.scalars(select(BrandDeliverable).where(BrandDeliverable.project_id == project.id).order_by(BrandDeliverable.created_at, BrandDeliverable.id)))


def accepted_quantity(db, delivery_id):
    return db.scalar(select(func.coalesce(func.sum(BrandSubmission.declared_quantity), 0)).join(BrandTask, BrandTask.id == BrandSubmission.task_id).where(
        BrandSubmission.deliverable_id == delivery_id, BrandSubmission.decision == "accepted", BrandTask.status == "accepted",
    ))


def deliveries_output(db, project):
    quantities = dict(db.execute(select(BrandSubmission.deliverable_id, func.sum(BrandSubmission.declared_quantity)).join(BrandTask, BrandTask.id == BrandSubmission.task_id).where(
        BrandSubmission.project_id == project.id, BrandSubmission.decision == "accepted", BrandTask.status == "accepted",
    ).group_by(BrandSubmission.deliverable_id)).all())
    result = []
    for row in delivery_rows(db, project):
        accepted = quantities.get(row.id, 0)
        result.append(schema.DeliveryOut(id=row.id, title=row.title, content_type=row.content_type, unit=UNITS[row.content_type], required_quantity=row.required_quantity, accepted_quantity=accepted, remaining_quantity=max(0, row.required_quantity - accepted)))
    return result


def ack_required(task, project):
    return task.status not in TERMINAL and task.acknowledged_source_version != project.source_version


def archive_blockers(db, project, deliveries=None):
    from app.services.cooperation_disputes import pending as pending_dispute
    deliveries = deliveries if deliveries is not None else deliveries_output(db, project)
    tasks = list(db.scalars(select(BrandTask).where(BrandTask.project_id == project.id)))
    result = []
    if pending_dispute(db, project.id):
        result.append("pending_disputes")
    if not project.delivery_baseline_established:
        result.append("delivery_baseline_required")
    elif not deliveries or any(item.remaining_quantity for item in deliveries):
        result.append("deliveries_incomplete")
    if not any(t.status == "accepted" for t in tasks) or any(t.status not in TERMINAL for t in tasks):
        result.append("tasks_incomplete")
    if (db.scalar(select(BrandChange.id).where(BrandChange.project_id == project.id, BrandChange.status == "pending").limit(1))
            or db.scalar(select(CooperationChange.id).where(CooperationChange.project_id == project.id, CooperationChange.status == 'pending').limit(1))):
        result.append("pending_changes")
    if any(t.handover_required for t in tasks if t.status not in TERMINAL):
        result.append("handover_required")
    if any(ack_required(t, project) for t in tasks):
        result.append("source_ack_required")
    if db.scalar(select(Cooperation.id).where(Cooperation.project_id == project.id, Cooperation.status == "confirmed")):
        if not project.creator_completed_at:
            result.append("creator_completion_required")
        if db.scalar(select(CreatorProductionTask.id).where(CreatorProductionTask.project_id == project.id, CreatorProductionTask.status.not_in(TERMINAL)).limit(1)):
            result.append("creator_tasks_incomplete")
    return result


def add_deliveries(db, project, definitions):
    existing = len(delivery_rows(db, project))
    if existing + len(definitions) > 200:
        raise ApiError(409, "delivery_limit", "Project may contain at most 200 delivery items")
    for data in definitions:
        values = data.model_dump() if hasattr(data, "model_dump") else data
        db.add(BrandDeliverable(workspace_id=project.workspace_id, brand_id=project.brand_id, project_id=project.id, **values))
    db.flush()


def establish_baseline(db, actor, wid, pid, data):
    authorize(db, wid, actor, manager=True)
    project = writable_project(db, wid, pid)
    catalog.check_version(project, data)
    if project.delivery_baseline_established:
        raise ApiError(409, "delivery_baseline_exists", "Delivery baseline already exists")
    add_deliveries(db, project, data.deliverables)
    project.delivery_baseline_established = True
    project.terms_version += 1
    bump(project)
    return finish(db, actor, wid, project, "project.delivery_baseline")


def resolve_delivery(db, project, identifier):
    if identifier is None:
        raise ApiError(409, "deliverable_required", "Link a current delivery item; historical work is not automatically credited")
    row = db.scalar(select(BrandDeliverable).where(BrandDeliverable.workspace_id == project.workspace_id, BrandDeliverable.project_id == project.id, BrandDeliverable.id == identifier))
    if row is None:
        raise ApiError(404, "deliverable_not_found", "Delivery item not found")
    return row


def check_quantity(db, delivery, quantity):
    if quantity < 1 or quantity > delivery.required_quantity - accepted_quantity(db, delivery.id):
        raise ApiError(409, "delivery_quantity_exceeded", "Declared quantity exceeds the remaining business quantity")


def check_image_proofs(db, delivery, media_ids):
    if delivery.content_type != "image":
        return
    allocation = db.scalar(select(OrderAllocation).where(OrderAllocation.deliverable_id == delivery.id))
    delivery_ids = select(OrderAllocation.deliverable_id).where(OrderAllocation.brief_id == allocation.brief_id, OrderAllocation.reconciled.is_(True)) if allocation else [delivery.id]
    reused = db.scalar(select(BrandSubmissionMedia.media_id).join(BrandSubmission, BrandSubmission.id == BrandSubmissionMedia.submission_id).join(BrandTask, BrandTask.id == BrandSubmission.task_id).where(
        BrandSubmission.deliverable_id.in_(delivery_ids), BrandSubmission.decision == "accepted",
        BrandTask.status == "accepted", BrandSubmissionMedia.media_id.in_(media_ids),
    ).limit(1))
    if reused:
        raise ApiError(409, "delivery_media_reused", "An image proof is already accepted for this delivery item")


def assignee_eligible(db, wid, user_id):
    return user_id is None or db.scalar(select(Membership.id).where(Membership.workspace_id == wid, Membership.user_id == user_id, Membership.role != "viewer")) is not None


def check_execution(db, project, task):
    if task.handover_required:
        raise ApiError(409, "handover_required", "Assign an eligible member before continuing")
    if not assignee_eligible(db, project.workspace_id, task.assignee_id):
        raise ApiError(409, "handover_required", "Current assignee is no longer eligible")
    if ack_required(task, project):
        raise ApiError(409, "source_ack_required", "Acknowledge the current project sources before continuing")


def mark_handover(db, wid, user_id, reason):
    projects = list(db.scalars(select(BrandProject).where(BrandProject.workspace_id == wid, BrandProject.status == "active")))
    affected = set()
    for row in db.scalars(select(BrandTask).where(BrandTask.workspace_id == wid, BrandTask.project_id.in_([p.id for p in projects]), BrandTask.assignee_id == user_id, BrandTask.status.not_in(TERMINAL))):
        row.handover_required = True
        row.handover_reason = reason
        row.previous_assignee_id, row.previous_assignee_name = row.assignee_id, row.assignee_name
        record_assignment(row, row.assignee_id, row.assignee_name, reason)
        bump(row)
        affected.add(row.project_id)
    for project in projects:
        if project.id in affected:
            bump(project)


def record_assignment(task, user_id, name, reason):
    history = list(task.assignment_history or [])
    if not history and task.assignee_id is not None and reason != "created":
        history.append({"assignee_id": str(task.assignee_id), "assignee_name": task.assignee_name, "reason": "previous_recorded_assignment", "recorded_at": task.created_at.isoformat()})
    history.append({"assignee_id": str(user_id) if user_id else None, "assignee_name": name, "reason": reason, "recorded_at": now().isoformat()})
    task.assignment_history = history


def source_output(db, row):
    refs = list(db.scalars(select(BrandSourceMedia.media_id).where(BrandSourceMedia.source_id == row.id).order_by(BrandSourceMedia.position)))
    return fields(row, schema.SourceVersionOut, reference_media_ids=refs)


def record_sources(db, project, actor, reason, snapshot, product_id=None, sku_id=None, references=()):
    row = BrandSourceVersion(workspace_id=project.workspace_id, brand_id=project.brand_id, project_id=project.id, version=project.source_version, reason=reason, snapshot=snapshot, product_id=product_id, sku_id=sku_id, created_by=actor.id)
    db.add(row)
    db.flush()
    for position, mid in enumerate(references):
        db.add(BrandSourceMedia(source_id=row.id, media_id=mid, workspace_id=project.workspace_id, brand_id=project.brand_id, position=position))
    db.flush()
    return row


def initialize_sources(db, project, actor):
    snapshot = project.current_source_snapshot
    brief = project.scope_snapshot.get("brief", {})
    # The immutable brief links already protect old references. Capture only known IDs.
    record_sources(db, project, actor, "Original confirmed sources", snapshot,
        product_id=UUID(brief["product_id"]) if brief.get("product_id") else None,
        sku_id=UUID(brief["sku_id"]) if brief.get("sku_id") else None,
        references=[UUID(mid) for mid in brief.get("reference_media_ids", [])])


def update_sources(db, actor, wid, pid, data):
    from app.services.brand_common import require_internal_terms
    authorize(db, wid, actor, write=True)
    project = writable_project(db, wid, pid)
    require_internal_terms(db, project)
    catalog.check_version(project, data)
    content_plans.validate_sources(db, wid, project, data.product_id, data.sku_id, data.reference_media_ids, changed=True)
    def capture(model, identifier):
        return catalog.output(db, catalog.find(db, model, wid, identifier)).model_dump(mode="json") if identifier else None
    snapshot = {"brand": capture(Brand, project.brand_id), "product": capture(Product, data.product_id), "sku": capture(Sku, data.sku_id), "media": [capture(Media, mid) for mid in data.reference_media_ids]}
    if not db.scalar(select(BrandSourceVersion.id).where(BrandSourceVersion.project_id == pid).limit(1)):
        initialize_sources(db, project, actor)
    project.source_version += 1
    project.terms_version += 1
    project.current_source_snapshot = snapshot
    record_sources(db, project, actor, data.reason, snapshot, data.product_id, data.sku_id, data.reference_media_ids)
    bump(project)
    return finish(db, actor, wid, project, "project.sources")


def list_sources(db, wid, pid, limit=100, offset=0):
    find(db, BrandProject, wid, pid)
    clause = [BrandSourceVersion.workspace_id == wid, BrandSourceVersion.project_id == pid]
    total = db.scalar(select(func.count()).select_from(BrandSourceVersion).where(*clause))
    rows = db.scalars(select(BrandSourceVersion).where(*clause).order_by(BrandSourceVersion.version.desc()).limit(limit).offset(offset))
    return {"items": [source_output(db, row) for row in rows], "total": total}


def acknowledge_sources(db, actor, wid, pid, tid, data):
    authorize(db, wid, actor, write=True)
    project = writable_project(db, wid, pid)
    task = find(db, BrandTask, wid, tid, project_id=pid)
    from app.services.brand_projects import require_internal_task
    require_internal_task(db, task)
    catalog.check_version(task, data)
    if task.status in TERMINAL:
        raise ApiError(409, "task_locked", "Terminal tasks retain their historical source acknowledgement")
    if task.handover_required or not assignee_eligible(db, wid, task.assignee_id):
        raise ApiError(409, "handover_required", "Reassign task before acknowledging sources")
    if data.source_version != project.source_version:
        raise ApiError(409, "source_version_conflict", "Sources changed; inspect the current version")
    task.acknowledged_source_version = project.source_version
    bump(task)
    bump(project)
    return finish(db, actor, wid, task, "task.acknowledge_sources", project=project)
