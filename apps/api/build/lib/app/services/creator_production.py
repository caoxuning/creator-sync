from sqlalchemy import func, select

from app.models import BrandProject, BrandSubmission, BrandSubmissionMedia, BrandTask, Cooperation, CreatorProductionSubmission, CreatorProductionTask, now
from app.services import brand_closure as closure
from app.services.brand_common import bump
from app.services.brand_projects import task_date
from app.services.common import require_manager
from app.services import creator_production_common as common


def list_projects(db, actor, wid, status, mine, limit, offset):
    common.authorize(db, actor, wid)
    clauses = [Cooperation.creator_workspace_id == wid, Cooperation.status == 'confirmed', BrandProject.status == status]
    if mine:
        clauses.append(select(CreatorProductionTask.id).where(CreatorProductionTask.project_id == BrandProject.id, CreatorProductionTask.assignee_id == actor.id).exists())
    query = select(BrandProject, Cooperation).join(Cooperation, Cooperation.project_id == BrandProject.id).where(*clauses)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    pairs = db.execute(query.order_by(BrandProject.created_at.desc(), BrandProject.id.desc()).limit(limit).offset(offset))
    return {'items': [common.summary(db, p, c) for p, c in pairs], 'total': total}


def get_project(db, actor, wid, pid):
    project, cooperation, _ = common.get(db, actor, wid, pid)
    return common.detail(db, project, cooperation)


def create_task(db, actor, wid, pid, data):
    project, cooperation, _ = common.get(db, actor, wid, pid, write=True, manager=True)
    common.version(project, data.project_version)
    task_date(project, data.due_date)
    closure.resolve_delivery(db, project, data.deliverable_id)
    row = CreatorProductionTask(project_id=pid, **data.model_dump(exclude={'project_version'}), assignee_name=common.assignee(db, wid, data.assignee_id))
    db.add(row)
    db.flush()
    return common.finish(db, actor, wid, project, cooperation, 'task.create', row, created=True)


def update_task(db, actor, wid, pid, tid, data):
    project, cooperation, member = common.get(db, actor, wid, pid, write=True)
    row = common.task(db, project, tid, data, actor, member)
    updates = data.model_dump(exclude_unset=True, exclude={'version'})
    if member.role == 'member' and (set(updates) != {'status'} or updates['status'] != 'in_progress'):
        from app.errors import ApiError
        raise ApiError(403, 'forbidden', 'Members may only start their own assigned task')
    if row.status == 'cancelled':
        require_manager(member)
        if updates.get('status') != 'todo':
            common.editable(row)
    else:
        common.editable(row)
    task_date(project, updates.get('due_date', row.due_date))
    if 'assignee_id' in updates:
        row.assignee_name = common.assignee(db, wid, data.assignee_id)
    for key, value in updates.items():
        setattr(row, key, value)
    # Cancelling a previously returned mirror must not leave an orphan brand blocker.
    if row.brand_task_id and 'status' in updates:
        mirror = db.get(BrandTask, row.brand_task_id)
        mirror.status = updates['status']
        bump(mirror)
    return common.finish(db, actor, wid, project, cooperation, 'task.update', row)


def save_draft(db, actor, wid, pid, tid, data):
    project, cooperation, member = common.get(db, actor, wid, pid, write=True)
    row = common.task(db, project, tid, data, actor, member)
    common.editable(row)
    common.uploads(db, project, data.media_ids)
    row.draft_note, row.draft_quantity = data.note, data.declared_quantity
    row.draft_media_ids = [str(identifier) for identifier in data.media_ids]
    return common.finish(db, actor, wid, project, cooperation, 'draft.save', row)


def submit(db, actor, wid, pid, tid, data, root):
    from app.services.creator_production_media import publish, cleanup
    project, cooperation, member = common.get(db, actor, wid, pid, write=True, manager=True)
    row = common.task(db, project, tid, data, actor, member, manager=True)
    common.editable(row)
    common.assignee(db, wid, row.assignee_id, required=True)
    images = common.uploads(db, project, row.draft_media_ids)
    if not images:
        common.conflict('delivery_media_required', 'Save at least one image before formal submission')
    delivery = closure.resolve_delivery(db, project, row.deliverable_id)
    if delivery.content_type == 'image' and row.draft_quantity != len(images):
        common.conflict('delivery_quantity_invalid', 'Image quantity must match distinct proof images')
    closure.check_quantity(db, delivery, row.draft_quantity)
    closure.check_image_proofs(db, delivery, [image.published_media_id for image in images if image.published_media_id])
    created = []
    try:
        media_ids = [publish(db, actor, project, image, root, created) for image in images]
        if row.brand_task_id is None:
            mirror = BrandTask(workspace_id=project.workspace_id, brand_id=project.brand_id, project_id=pid,
                title=row.title, specification=row.specification, due_date=row.due_date, deliverable_id=row.deliverable_id,
                acknowledged_source_version=project.source_version)
            db.add(mirror)
            db.flush()
            row.brand_task_id = mirror.id
        else:
            mirror = db.get(BrandTask, row.brand_task_id)
            if mirror.status not in common.EDITABLE:
                common.conflict('task_locked', 'Formal task cannot be submitted in its current state')
            mirror.title, mirror.specification, mirror.due_date = row.title, row.specification, row.due_date
        sequence = (db.scalar(select(func.max(BrandSubmission.sequence)).where(BrandSubmission.task_id == mirror.id)) or 0) + 1
        formal = BrandSubmission(workspace_id=project.workspace_id, brand_id=project.brand_id, project_id=pid,
            task_id=mirror.id, sequence=sequence, note=row.draft_note, created_by=actor.id, created_by_name=actor.name,
            deliverable_id=delivery.id, declared_quantity=row.draft_quantity, source_version=project.source_version)
        db.add(formal)
        db.flush()
        for position, mid in enumerate(media_ids):
            db.add(BrandSubmissionMedia(workspace_id=project.workspace_id, brand_id=project.brand_id, project_id=pid,
                task_id=mirror.id, submission_id=formal.id, media_id=mid, position=position))
        db.add(CreatorProductionSubmission(project_id=pid, task_id=row.id, brand_submission_id=formal.id, media_ids=list(row.draft_media_ids)))
        mirror.status = row.status = 'submitted'
        bump(mirror)
        return common.finish(db, actor, wid, project, cooperation, 'task.submit', row)
    except BaseException:
        db.rollback()
        cleanup(db, created)
        raise


def complete(db, actor, wid, pid, data):
    project, cooperation, _ = common.get(db, actor, wid, pid, write=True, manager=True)
    common.version(project, data.version)
    blockers = [value for value in closure.archive_blockers(db, project) if value != 'creator_completion_required']
    if blockers:
        common.conflict('project_incomplete', 'Production is incomplete: ' + ', '.join(blockers))
    project.creator_completed_at = now()
    return common.finish(db, actor, wid, project, cooperation, 'project.complete')
