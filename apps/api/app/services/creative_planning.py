"""Creator-private drafts with immutable, separately reviewed shared snapshots."""
from copy import deepcopy

from sqlalchemy import select

from app import creative_schemas as s
from app.errors import ApiError
from app.models import Brand, BrandProject, Cooperation, CreativePlan, CreativeRevision, CreatorProductionTask, Workspace, now
from app.services.brand_common import bump, fields
from app.services.common import access, audit, require_manager


def missing():
    raise ApiError(404, 'creative_not_found', 'Creative planning resource not found')


def conflict(code):
    raise ApiError(409, 'creative_' + code, 'Creative planning changed or cannot accept this command; refresh and recheck')


def locked(db, project):
    from app.services.cooperation_terminations import record
    termination = record(db, project.id)
    if termination is not None and termination.status == 'terminated':
        return True
    brand = db.get(Brand, project.brand_id)
    return project.status != 'active' or project.creator_completed_at is not None or brand is None or brand.archived


def context(db, actor, wid, pid, side, *, write=False, manager=False):
    workspace, member = access(db, wid, actor)
    if workspace.kind != ('creator' if side == 'production' else 'client'):
        missing()
    scope = Cooperation.creator_workspace_id if side == 'production' else Cooperation.brand_workspace_id
    query = select(Cooperation).where(scope == wid, Cooperation.project_id == pid, Cooperation.status == 'confirmed')
    cooperation = db.scalar(query.execution_options(populate_existing=True))
    if cooperation is None:
        missing()
    if write:
        # Match membership, bilateral change and production lock order on both sides.
        for identifier in (cooperation.brand_workspace_id, cooperation.creator_workspace_id):
            db.scalar(select(Workspace).where(Workspace.id == identifier).with_for_update().execution_options(populate_existing=True))
        workspace, member = access(db, wid, actor)
        cooperation = db.scalar(query.execution_options(populate_existing=True))
        if cooperation is None:
            missing()
        if manager:
            require_manager(member)
        elif member.role == 'viewer':
            raise ApiError(403, 'forbidden', 'Write permission required')
    query = select(BrandProject).where(BrandProject.id == pid, BrandProject.workspace_id == cooperation.brand_workspace_id)
    project = db.scalar((query.with_for_update() if write else query).execution_options(populate_existing=True))
    if project is None:
        missing()
    if write and locked(db, project):
        raise ApiError(409, 'project_locked', 'Archived or completed projects are read-only')
    plan = db.scalar(select(CreativePlan).where(CreativePlan.project_id == pid,
                     CreativePlan.creator_workspace_id == cooperation.creator_workspace_id).execution_options(populate_existing=True))
    return project, cooperation, member, plan


def output(db, project, cooperation, member, plan, side):
    private = side == 'production'
    is_locked = locked(db, project)
    manager = member.role in {'owner', 'admin'} and not is_locked
    revisions = list(db.scalars(select(CreativeRevision).where(CreativeRevision.plan_id == plan.id)
                     .order_by(CreativeRevision.sequence.desc()))) if plan else []
    tasks = list(db.scalars(select(CreatorProductionTask).where(CreatorProductionTask.project_id == project.id)
                 .order_by(CreatorProductionTask.created_at, CreatorProductionTask.id))) if private else []
    confirmed = plan.confirmed_revision_id if plan else None
    if confirmed is not None and not any(row.id == confirmed and row.status == 'confirmed' for row in revisions):
        confirmed = None
    return s.CreativeWorkspace(project_id=project.id, cooperation_id=cooperation.id,
        version=plan.version if plan else 0, project_version=project.version, source_version=project.source_version,
        draft_source_version=plan.draft_source_version if plan and private else None,
        draft=plan.draft if plan and private else None,
        revisions=[fields(row, s.CreativeRevisionOut) for row in revisions], confirmed_revision_id=confirmed,
        task_links=plan.task_links if plan and private else [],
        tasks=[fields(row, s.CreativeTaskOut) for row in tasks], references=cooperation.shared_media_snapshot,
        can_edit=private and member.role != 'viewer' and not is_locked,
        can_submit=private and manager, can_review=not private and manager, can_link=private and manager, locked=is_locked)


def get(db, actor, wid, pid, side):
    project, cooperation, member, plan = context(db, actor, wid, pid, side)
    return output(db, project, cooperation, member, plan, side)


def versions(project, plan, data):
    if project.version != data.project_version or (plan.version if plan else 0) != data.version:
        conflict('version_conflict')


def source(project, expected):
    if project.source_version != expected:
        conflict('source_conflict')


def references(cooperation, content):
    shared = {str(row['id']) for row in cooperation.shared_media_snapshot}
    if any(str(mid) not in shared for shot in content.shots for mid in shot.media_ids):
        conflict('reference_invalid')


def finish(db, actor, wid, project, cooperation, member, plan, side, action, *, created=False, revision=None):
    bump(project)
    if not created:
        bump(plan)
    db.flush()
    audit(db, actor.id, 'creative.' + action, wid, project_id=str(project.id), plan_id=str(plan.id),
          **({'revision_id': str(revision.id)} if revision else {}))
    result = output(db, project, cooperation, member, plan, side)
    db.commit()
    return result


def save_draft(db, actor, wid, pid, data):
    project, cooperation, member, plan = context(db, actor, wid, pid, 'production', write=True)
    versions(project, plan, data)
    source(project, data.source_version)
    references(cooperation, data.content)
    created = plan is None
    if created:
        plan = CreativePlan(project_id=pid, creator_workspace_id=wid)
        db.add(plan)
    plan.draft = data.content.model_dump(mode='json', by_alias=True)
    plan.draft_source_version = project.source_version
    return finish(db, actor, wid, project, cooperation, member, plan, 'production', 'draft.save', created=created)


def submit(db, actor, wid, pid, data):
    project, cooperation, member, plan = context(db, actor, wid, pid, 'production', write=True, manager=True)
    payload = data.model_dump(mode='json')
    if plan is not None:
        existing = db.scalar(select(CreativeRevision).where(CreativeRevision.plan_id == plan.id, CreativeRevision.request_id == data.request_id))
        if existing is not None:
            if existing.request_payload != payload:
                conflict('request_conflict')
            result = output(db, project, cooperation, member, plan, 'production')
            db.commit()
            return result
    versions(project, plan, data)
    source(project, data.source_version)
    if plan is None:
        conflict('empty')
    source(project, plan.draft_source_version)
    content = s.CreativeContent.model_validate(plan.draft)
    if not content.sections and not content.shots:
        conflict('empty')
    references(cooperation, content)
    history = list(db.scalars(select(CreativeRevision).where(CreativeRevision.plan_id == plan.id)))
    if len(history) >= 50:
        conflict('limit')
    for row in history:
        if row.status == 'pending':
            row.status = 'superseded'
    row = CreativeRevision(plan_id=plan.id, sequence=max((r.sequence for r in history), default=0) + 1,
        request_id=data.request_id, request_payload=payload, content=deepcopy(plan.draft), source_version=project.source_version)
    db.add(row)
    return finish(db, actor, wid, project, cooperation, member, plan, 'production', 'submit', revision=row)


def review(db, actor, wid, pid, rid, data):
    project, cooperation, member, plan = context(db, actor, wid, pid, 'brand', write=True, manager=True)
    row = db.scalar(select(CreativeRevision).where(CreativeRevision.id == rid, CreativeRevision.plan_id == plan.id)) if plan else None
    if row is None:
        missing()
    versions(project, plan, data)
    if row.status != 'pending':
        conflict('state_conflict')
    if data.decision == 'confirmed':
        source(project, row.source_version)
        plan.confirmed_revision_id = row.id
    row.status, row.review_note = data.decision, data.note
    row.reviewed_by, row.reviewed_at = actor.id, now()
    return finish(db, actor, wid, project, cooperation, member, plan, 'brand', 'review', revision=row)


def link(db, actor, wid, pid, data, *, remove=False):
    project, cooperation, member, plan = context(db, actor, wid, pid, 'production', write=True, manager=True)
    revision = db.scalar(select(CreativeRevision).where(CreativeRevision.id == data.revision_id,
                         CreativeRevision.plan_id == plan.id)) if plan else None
    task = db.scalar(select(CreatorProductionTask).where(CreatorProductionTask.id == data.task_id, CreatorProductionTask.project_id == pid))
    if revision is None or task is None:
        missing()
    items = {item['id'] for item in [*revision.content['sections'], *revision.content['shots']]}
    if str(data.item_id) not in items:
        missing()
    relation = data.model_dump(mode='json', include={'revision_id', 'item_id', 'task_id'})
    if remove and relation not in plan.task_links:
        missing()
    versions(project, plan, data)
    if plan.confirmed_revision_id != revision.id or revision.status != 'confirmed':
        conflict('state_conflict')
    source(project, revision.source_version)
    if remove:
        plan.task_links = [item for item in plan.task_links if item != relation]
    elif relation not in plan.task_links:
        if len(plan.task_links) >= 200:
            conflict('limit')
        plan.task_links = [*plan.task_links, relation]
    return finish(db, actor, wid, project, cooperation, member, plan, 'production', 'links.remove' if remove else 'links.add', revision=revision)
