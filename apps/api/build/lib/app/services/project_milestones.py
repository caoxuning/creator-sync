"""One state machine for each party's private execution stages."""
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, select

from app import milestone_schemas as s
from app.errors import ApiError
from app.models import BrandProject, BrandSubmission, BrandTask, Cooperation, CreatorProductionTask, ProjectMilestone, now
from app.services import brand_closure as closure
from app.services import creator_production_common as production
from app.services.brand_common import active_brand, bump, fields, find
from app.services.common import access, audit, require_manager


def missing():
    raise ApiError(404, 'milestone_not_found', 'Milestone or reference not found')


def conflict(code, message):
    raise ApiError(409, code, message)


def project_access(db, actor, wid, pid, side, *, write=False):
    if side == 'production':
        return production.get(db, actor, wid, pid, write=write, manager=write)[0]
    workspace, member = access(db, wid, actor, lock=write)
    if workspace.kind != 'client':
        raise ApiError(403, 'brand_workspace_required', 'Brand workspace required')
    if write:
        require_manager(member)
    project = find(db, BrandProject, wid, pid)
    if db.scalar(select(Cooperation.id).where(Cooperation.project_id == pid, Cooperation.status == 'confirmed').limit(1)):
        conflict('external_project_read_only', 'External projects do not expose private milestones to the brand')
    if write:
        project = db.scalar(select(BrandProject).where(BrandProject.workspace_id == wid, BrandProject.id == pid)
                            .with_for_update().execution_options(populate_existing=True))
        if project.status != 'active':
            conflict('project_locked', 'Archived projects are read-only')
        active_brand(db, wid, project.brand_id)
    return project


def milestone(db, wid, pid, mid):
    row = db.scalar(select(ProjectMilestone).where(ProjectMilestone.workspace_id == wid,
                    ProjectMilestone.project_id == pid, ProjectMilestone.id == mid)
                    .with_for_update().execution_options(populate_existing=True))
    if row is None:
        missing()
    return row


def versions(project, data, row=None):
    if project.version != data.project_version or (row is not None and row.version != data.version):
        conflict('milestone_version_conflict', 'Project or milestone changed; refresh and retry')


def references(db, project, wid, side, task_ids, deliverable_ids):
    model = CreatorProductionTask if side == 'production' else BrandTask
    ids = [UUID(str(identifier)) for identifier in task_ids]
    query = select(model.id).where(model.project_id == project.id, model.id.in_(ids))
    if side == 'brand':
        query = query.where(model.workspace_id == wid)
    if len(list(db.scalars(query))) != len(ids):
        missing()
    deliveries = {row.id for row in closure.delivery_rows(db, project)}
    if any(UUID(str(identifier)) not in deliveries for identifier in deliverable_ids):
        missing()


def dates(project, due_date):
    if due_date > project.due_date:
        conflict('milestone_dates_conflict', 'Milestone target date exceeds the current project deadline')


def projection_context(db, project):
    deliveries = {str(item.id): item for item in closure.deliveries_output(db, project)}
    tasks = list(db.scalars(select(BrandTask).where(BrandTask.workspace_id == project.workspace_id, BrandTask.project_id == project.id)))
    pending_sources = {str(identifier) for identifier in db.scalars(select(BrandSubmission.deliverable_id)
        .join(BrandTask, BrandTask.id == BrandSubmission.task_id).where(
            BrandSubmission.project_id == project.id, BrandSubmission.decision == 'pending',
            BrandSubmission.source_version != project.source_version, BrandTask.status.not_in(closure.TERMINAL)))}
    return deliveries, tasks, pending_sources


def blockers(project, row, context):
    if row.kind == 'checkpoint':
        return []
    deliveries, tasks, pending_sources = context
    ids = {str(identifier) for identifier in row.deliverable_ids}
    result = []
    if not ids or any(identifier not in deliveries or deliveries[identifier].accepted_quantity < deliveries[identifier].required_quantity for identifier in ids):
        result.append('milestone_acceptance_incomplete')
    # Delivery links are authoritative, including tasks absent from the stage's optional progress references.
    if ids & pending_sources or any(str(task.deliverable_id) in ids and closure.ack_required(task, project) for task in tasks):
        result.append('milestone_source_unverified')
    return result


def output(db, project, row, context=None):
    blocked = blockers(project, row, context if context is not None else projection_context(db, project))
    return fields(row, s.MilestoneOut, can_complete=row.status == 'active' and not blocked,
                  blockers=blocked, needs_recheck=row.status == 'completed' and bool(blocked),
                  overdue=row.status in {'planned', 'active'} and row.due_date < now().astimezone(ZoneInfo('Asia/Shanghai')).date(),
                  outside_project_deadline=row.due_date > project.due_date)


def list_milestones(db, actor, wid, pid, side):
    project = project_access(db, actor, wid, pid, side)
    rows = list(db.scalars(select(ProjectMilestone).where(ProjectMilestone.workspace_id == wid, ProjectMilestone.project_id == pid)
                          .order_by(ProjectMilestone.due_date, ProjectMilestone.created_at, ProjectMilestone.id)))
    context = projection_context(db, project)
    return s.MilestonePage(items=[output(db, project, row, context) for row in rows], total=len(rows))


def finish(db, actor, wid, project, row, action, *, created=False):
    bump(project)
    if not created:
        bump(row)
    db.flush()
    audit(db, actor.id, 'milestone.' + action, wid, project_id=str(project.id), milestone_id=str(row.id))
    result = output(db, project, row)
    db.commit()
    return result


def values(data):
    return data.model_dump(mode='json', exclude={'project_version', 'version', 'request_id'})


def create(db, actor, wid, pid, side, data):
    project = project_access(db, actor, wid, pid, side, write=True)
    business_payload = values(data)
    existing = db.scalar(select(ProjectMilestone).where(ProjectMilestone.workspace_id == wid,
                         ProjectMilestone.project_id == pid, ProjectMilestone.request_id == data.request_id)
                         .execution_options(populate_existing=True))
    if existing is not None:
        if existing.request_payload != business_payload:
            conflict('milestone_request_conflict', 'The creation request key was already used with a different payload')
        result = output(db, project, existing)
        db.commit()
        return result
    versions(project, data)
    references(db, project, wid, side, data.task_ids, data.deliverable_ids)
    dates(project, data.due_date)
    count = db.scalar(select(func.count()).select_from(ProjectMilestone).where(ProjectMilestone.workspace_id == wid, ProjectMilestone.project_id == pid))
    if count >= 100:
        conflict('milestone_limit', 'A project may have at most 100 private milestones per party, including history')
    row = ProjectMilestone(workspace_id=wid, project_id=pid, request_id=data.request_id,
                           request_payload=business_payload, **{**business_payload, 'due_date': data.due_date})
    db.add(row)
    return finish(db, actor, wid, project, row, 'create', created=True)


def update(db, actor, wid, pid, side, mid, data):
    project = project_access(db, actor, wid, pid, side, write=True)
    row = milestone(db, wid, pid, mid)
    versions(project, data, row)
    if row.status not in {'planned', 'active'} or data.kind != row.kind:
        conflict('milestone_state_conflict', 'Only planned or active milestones can be edited; kind is immutable')
    references(db, project, wid, side, data.task_ids, data.deliverable_ids)
    dates(project, data.due_date)
    for key, value in values(data).items():
        setattr(row, key, data.due_date if key == 'due_date' else value)
    return finish(db, actor, wid, project, row, 'update')


def command(db, actor, wid, pid, side, mid, action, data):
    project = project_access(db, actor, wid, pid, side, write=True)
    row = milestone(db, wid, pid, mid)
    versions(project, data, row)
    transitions = {'start': ({'planned'}, 'active'), 'complete': ({'active'}, 'completed'),
                   'cancel': ({'planned', 'active'}, 'cancelled'), 'reopen': ({'completed', 'cancelled'}, 'planned')}
    allowed, target = transitions[action]
    if row.status not in allowed:
        conflict('milestone_state_conflict', 'Milestone command is not valid in its current state')
    if action != 'start' and not data.note.strip():
        raise ApiError(422, 'invalid_input', 'A non-empty confirmation note is required')
    references(db, project, wid, side, row.task_ids, row.deliverable_ids)
    if action in {'start', 'complete'}:
        dates(project, row.due_date)
    if action == 'complete':
        if blockers(project, row, projection_context(db, project)):
            conflict('milestone_incomplete', 'Delivery acceptance or source verification is incomplete')
        row.completion_note, row.completed_at = data.note.strip(), now()
    row.status = target
    return finish(db, actor, wid, project, row, action)
