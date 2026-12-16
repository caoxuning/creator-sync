from collections import Counter, defaultdict

from sqlalchemy import exists, func, or_, select

from app import brand_schemas as schema
from app.errors import ApiError
from app.models import Brand, BrandChange, BrandProject, BrandSubmission, BrandSubmissionMedia, BrandTask, Cooperation, CreatorProductionTask, Media, Membership, User, now
from app.services import catalog
from app.services.brand_common import active_brand, authorize, bump, fields, find, finish, locked_project, output, page, pattern, require_internal_terms, writable_project
from app.services import brand_closure as closure
from app.services.common import require_manager


def list_projects(db, wid, q, brand_id, status, limit, offset):
    clauses = [BrandProject.workspace_id == wid, BrandProject.status == (status or "active")]
    if brand_id:
        catalog.find(db, Brand, wid, brand_id)
        clauses.append(BrandProject.brand_id == brand_id)
    if q:
        clauses.append(BrandProject.title.ilike(pattern(q), escape="\\"))
    return page(db, BrandProject, clauses, limit, offset)


def work_items(db, actor, wid, mine, status, q, limit, offset):
    active = exists().where(BrandProject.workspace_id == wid, BrandProject.id == BrandTask.project_id, BrandProject.brand_id == BrandTask.brand_id, BrandProject.status == "active")
    clauses = [BrandTask.workspace_id == wid, active]
    if mine:
        clauses.append(BrandTask.assignee_id == actor.id)
    if status:
        clauses.append(BrandTask.status == status)
    if q:
        clauses.append(or_(BrandTask.title.ilike(pattern(q), escape="\\"), BrandTask.specification.ilike(pattern(q), escape="\\")))
    return page(db, BrandTask, clauses, limit, offset, order=[BrandTask.due_date, BrandTask.id])


def export_project(db, wid, identifier):
    from app.services.page_artifacts import output as artifact_output
    project = find(db, BrandProject, wid, identifier)

    def scoped(model):
        return select(model).where(model.workspace_id == wid, model.brand_id == project.brand_id, model.project_id == identifier)

    # Full ordered records, independent of list pagination; batch child data to avoid per-row reads.
    tasks = list(db.scalars(scoped(BrandTask).order_by(BrandTask.due_date, BrandTask.id)))
    submissions = list(db.scalars(scoped(BrandSubmission).order_by(BrandSubmission.task_id, BrandSubmission.sequence, BrandSubmission.id)))
    changes = list(db.scalars(scoped(BrandChange).order_by(BrandChange.created_at, BrandChange.id)))
    media = defaultdict(list)
    for row in db.scalars(scoped(BrandSubmissionMedia).order_by(BrandSubmissionMedia.submission_id, BrandSubmissionMedia.position, BrandSubmissionMedia.media_id)):
        media[row.submission_id].append(row.media_id)
    submission_counts = Counter(row.task_id for row in submissions)
    return schema.ProjectExportOut(
        export_version=1,
        project=output(db, project),
        tasks=[fields(row, schema.TaskOut, submission_count=submission_counts[row.id], source_ack_required=closure.ack_required(row, project)) for row in tasks],
        submissions=[fields(row, schema.SubmissionOut, media_ids=media[row.id], artifact=artifact_output(db, row.artifact_id)) for row in submissions],
        changes=[output(db, row) for row in changes],
        sources=closure.list_sources(db, wid, identifier, limit=None)["items"],
    )


def archive_project(db, actor, wid, identifier, data, *, restore=False):
    authorize(db, wid, actor, manager=True)
    row = locked_project(db, wid, identifier)
    catalog.check_version(row, data)
    if row.status != ("archived" if restore else "active"):
        raise ApiError(409, "project_status_conflict", "Project status has changed")
    if restore:
        active_brand(db, wid, row.brand_id)
    else:
        blockers = closure.archive_blockers(db, row)
        if blockers:
            raise ApiError(409, "project_incomplete", "Project cannot be archived: " + ", ".join(blockers))
    row.status = "active" if restore else "archived"
    bump(row)
    return finish(db, actor, wid, row, "project.restore" if restore else "project.archive")


def list_tasks(db, wid, identifier, limit, offset):
    find(db, BrandProject, wid, identifier)
    return page(db, BrandTask, [BrandTask.workspace_id == wid, BrandTask.project_id == identifier], limit, offset, order=[BrandTask.due_date, BrandTask.created_at, BrandTask.id])


def assignee_name(db, wid, identifier):
    if identifier is None:
        return None
    name = db.scalar(select(User.name).join(Membership, Membership.user_id == User.id).where(Membership.workspace_id == wid, Membership.user_id == identifier))
    if name is None:
        raise ApiError(404, "assignee_not_found", "Assignee must be a current workspace member")
    if db.scalar(select(Membership.role).where(Membership.workspace_id == wid, Membership.user_id == identifier)) == "viewer":
        raise ApiError(409, "assignee_ineligible", "Read-only members cannot be production assignees")
    return name


def task_date(project, due_date):
    if due_date > project.due_date:
        raise ApiError(409, "project_dates_conflict", "Task date exceeds project deadline")


def create_task(db, actor, wid, identifier, data):
    authorize(db, wid, actor, write=True)
    project = writable_project(db, wid, identifier)
    if db.scalar(select(Cooperation.id).where(Cooperation.project_id == project.id, Cooperation.status == "confirmed")):
        raise ApiError(409, "external_project_read_only", "Confirmed creator projects must be arranged through creator production")
    task_date(project, data.due_date)
    name = assignee_name(db, wid, data.assignee_id)
    closure.resolve_delivery(db, project, data.deliverable_id)
    row = BrandTask(workspace_id=wid, brand_id=project.brand_id, project_id=project.id, assignee_name=name, acknowledged_source_version=project.source_version, **data.model_dump())
    closure.record_assignment(row, data.assignee_id, name, "created")
    db.add(row)
    bump(project)
    db.flush()
    return finish(db, actor, wid, row, "task.create", project=project)


def update_task(db, actor, wid, identifier, task_id, data):
    member = authorize(db, wid, actor, write=True)
    project = writable_project(db, wid, identifier)
    row = find(db, BrandTask, wid, task_id, project_id=identifier)
    require_internal_task(db, row)
    catalog.check_version(row, data)
    updates = data.model_dump(exclude_unset=True, exclude={"version"})
    restoring = row.status == "cancelled" and updates.get("status") == "todo"
    handing_over = row.handover_required and "assignee_id" in updates and data.assignee_id is not None
    if handing_over and row.status == "submitted":
        require_manager(member)
    if row.status == "accepted" or (row.status == "submitted" and not handing_over) or (row.status == "cancelled" and updates.get("status") != "todo"):
        raise ApiError(409, "task_locked", "Task cannot be edited in its current state")
    task_date(project, updates.get("due_date", row.due_date))
    if "assignee_id" in updates:
        name = assignee_name(db, wid, data.assignee_id)
        if row.assignee_id != data.assignee_id:
            closure.record_assignment(row, data.assignee_id, name, "reassigned")
            row.previous_assignee_id, row.previous_assignee_name = row.assignee_id, row.assignee_name
        row.assignee_name = name
        if handing_over:
            row.handover_required, row.handover_reason = False, ""
            if row.status == "submitted":
                latest = db.scalar(select(BrandSubmission).where(BrandSubmission.task_id == row.id, BrandSubmission.decision == "pending").order_by(BrandSubmission.sequence.desc()).limit(1))
                if latest:
                    latest.decision, latest.review_comment = "changes_requested", "Task handed over; new delivery required"
                    latest.reviewed_by, latest.reviewed_at = actor.id, now()
                row.status = "changes_requested"
    if "deliverable_id" in updates or (row.status == "cancelled" and updates.get("status") == "todo"):
        closure.resolve_delivery(db, project, updates.get("deliverable_id", row.deliverable_id))
    for key, value in updates.items():
        setattr(row, key, value)
    if restoring:
        if closure.assignee_eligible(db, wid, row.assignee_id):
            row.handover_required, row.handover_reason = False, ""
        else:
            row.handover_required, row.handover_reason = True, "assignee_ineligible"
            row.previous_assignee_id, row.previous_assignee_name = row.assignee_id, row.assignee_name
            closure.record_assignment(row, row.assignee_id, row.assignee_name, "restored_assignee_ineligible")
    bump(row)
    bump(project)
    return finish(db, actor, wid, row, "task.update", project=project)


def list_submissions(db, wid, identifier, task_id, limit, offset):
    find(db, BrandProject, wid, identifier)
    find(db, BrandTask, wid, task_id, project_id=identifier)
    return page(db, BrandSubmission, [BrandSubmission.workspace_id == wid, BrandSubmission.project_id == identifier, BrandSubmission.task_id == task_id], limit, offset, order=[BrandSubmission.sequence.desc(), BrandSubmission.id.desc()])


def create_submission(db, actor, wid, identifier, task_id, data):
    authorize(db, wid, actor, write=True)
    project = writable_project(db, wid, identifier)
    task = find(db, BrandTask, wid, task_id, project_id=identifier)
    require_internal_task(db, task)
    catalog.check_version(task, data)
    if task.status not in {"todo", "in_progress", "changes_requested"}:
        raise ApiError(409, "task_locked", "Task is not eligible for submission")
    closure.check_execution(db, project, task)
    delivery = closure.resolve_delivery(db, project, task.deliverable_id)
    quantity = data.declared_quantity if data.declared_quantity is not None else len(data.media_ids) if delivery.content_type == "image" else 1
    if delivery.content_type == "image" and quantity != len(data.media_ids):
        raise ApiError(409, "delivery_quantity_invalid", "Image quantity must equal the number of distinct proof images")
    closure.check_image_proofs(db, delivery, data.media_ids)
    closure.check_quantity(db, delivery, quantity)
    for mid in data.media_ids:
        catalog.find(db, Media, wid, mid, brand_id=project.brand_id)
    sequence = (db.scalar(select(func.max(BrandSubmission.sequence)).where(BrandSubmission.task_id == task_id)) or 0) + 1
    row = BrandSubmission(workspace_id=wid, brand_id=project.brand_id, project_id=identifier, task_id=task_id, sequence=sequence, note=data.note, created_by=actor.id, created_by_name=actor.name, deliverable_id=delivery.id, declared_quantity=quantity, source_version=project.source_version)
    db.add(row)
    db.flush()
    for position, mid in enumerate(data.media_ids):
        db.add(BrandSubmissionMedia(workspace_id=wid, brand_id=project.brand_id, project_id=identifier, task_id=task_id, submission_id=row.id, media_id=mid, position=position))
    task.status = "submitted"
    bump(task)
    bump(project)
    return finish(db, actor, wid, row, "submission.create", project=project)


def review_submission(db, actor, wid, identifier, task_id, submission_id, data):
    authorize(db, wid, actor, manager=True)
    project = writable_project(db, wid, identifier)
    task = find(db, BrandTask, wid, task_id, project_id=identifier)
    catalog.check_version(task, data)
    row = find(db, BrandSubmission, wid, submission_id, project_id=identifier, task_id=task_id)
    latest = db.scalar(select(func.max(BrandSubmission.sequence)).where(BrandSubmission.task_id == task_id))
    if row.sequence != latest or row.decision != "pending" or task.status != "submitted":
        raise ApiError(409, "submission_not_reviewable", "Only the latest pending submission can be reviewed")
    if data.decision == "accepted":
        closure.check_execution(db, project, task)
        if row.source_version != project.source_version:
            raise ApiError(409, "source_ack_required", "Delivery used older sources; request a new version")
        delivery = closure.resolve_delivery(db, project, task.deliverable_id)
        if row.deliverable_id != delivery.id:
            raise ApiError(409, "delivery_quantity_invalid", "Submission delivery item no longer matches the task")
        media_ids = list(db.scalars(select(BrandSubmissionMedia.media_id).where(BrandSubmissionMedia.submission_id == row.id)))
        closure.check_image_proofs(db, delivery, media_ids)
        closure.check_quantity(db, delivery, row.declared_quantity)
    row.decision = data.decision
    row.review_comment = data.comment
    row.reviewed_by = actor.id
    row.reviewed_at = now()
    task.status = data.decision
    creator_task = db.scalar(select(CreatorProductionTask).where(CreatorProductionTask.brand_task_id == task.id).with_for_update())
    if creator_task:
        creator_task.status = data.decision
        bump(creator_task)
    bump(task)
    bump(project)
    return finish(db, actor, wid, row, "submission.review", project=project)


def require_internal_task(db, task):
    if db.scalar(select(CreatorProductionTask.id).where(CreatorProductionTask.brand_task_id == task.id)):
        raise ApiError(409, "external_task_read_only", "Creator delivery mirrors may only be changed through creator production and brand review")


def list_changes(db, wid, identifier, limit, offset):
    find(db, BrandProject, wid, identifier)
    return page(db, BrandChange, [BrandChange.workspace_id == wid, BrandChange.project_id == identifier], limit, offset)


def create_change(db, actor, wid, identifier, data):
    authorize(db, wid, actor, write=True)
    project = writable_project(db, wid, identifier)
    require_internal_terms(db, project)
    if data.terms_version is not None:
        if data.terms_version != project.terms_version:
            raise ApiError(409, "version_conflict", "Project terms have changed")
    elif project.version != data.project_version:
        raise ApiError(409, "version_conflict", "Project version has changed")
    if data.deliverables and not project.delivery_baseline_established:
        raise ApiError(409, "delivery_baseline_required", "Establish a delivery baseline before proposing additions")
    bump(project)
    row = BrandChange(workspace_id=wid, brand_id=project.brand_id, project_id=identifier, base_project_version=project.version, base_terms_version=project.terms_version, created_by=actor.id, **data.model_dump(exclude={"project_version", "terms_version"}))
    db.add(row)
    db.flush()
    return finish(db, actor, wid, row, "change.create", project=project)


def review_change(db, actor, wid, identifier, change_id, data):
    authorize(db, wid, actor, manager=True)
    project = writable_project(db, wid, identifier)
    row = find(db, BrandChange, wid, change_id, project_id=identifier)
    catalog.check_version(row, data)
    if row.status != "pending":
        raise ApiError(409, "change_reviewed", "Change is already reviewed")
    if data.decision == "approved":
        require_internal_terms(db, project)
        if row.base_terms_version != project.terms_version:
            raise ApiError(409, "change_outdated", "Project changed; reject and propose a new change")
        total = project.amount_minor + row.delta_amount_minor
        if not 0 <= total <= 100000000:
            raise ApiError(409, "change_amount_invalid", "Resulting amount is outside the permitted range")
        due = row.new_due_date or project.due_date
        if db.scalar(select(BrandTask.id).where(BrandTask.project_id == identifier, BrandTask.status != "cancelled", BrandTask.due_date > due).limit(1)):
            raise ApiError(409, "project_dates_conflict", "Deadline excludes an existing task")
        project.amount_minor = total
        project.due_date = due
        project.current_scope = row.scope
        closure.add_deliveries(db, project, row.deliverables)
        project.terms_version += 1
    row.status = data.decision
    row.reviewed_by = actor.id
    row.reviewed_at = now()
    bump(row)
    bump(project)
    return finish(db, actor, wid, row, "change.review", project=project)
