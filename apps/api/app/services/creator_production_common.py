from uuid import UUID

from sqlalchemy import func, select

from app import production_schemas as s
from app.errors import ApiError
from app.models import BrandProject, BrandSubmission, Cooperation, CooperationQuote, CreatorProductionSubmission, CreatorProductionTask, CreatorProductionUpload, Membership, User, Workspace
from app.services import brand_closure as closure
from app.services.brand_common import bump, fields
from app.services.common import access, audit, require_manager

EDITABLE = {'todo', 'in_progress', 'changes_requested'}
TERMINAL = {'accepted', 'cancelled'}


def missing():
    raise ApiError(404, 'production_not_found', 'Creator production resource not found')


def conflict(code, message):
    raise ApiError(409, code, message)


def authorize(db, actor, wid):
    workspace, member = access(db, wid, actor)
    if workspace.kind != 'creator':
        raise ApiError(403, 'creator_workspace_required', 'Creator workspace required')
    return member


def get(db, actor, wid, pid, *, write=False, manager=False):
    member = authorize(db, actor, wid)
    cooperation = db.scalar(select(Cooperation).where(Cooperation.creator_workspace_id == wid, Cooperation.project_id == pid, Cooperation.status == 'confirmed'))
    if cooperation is None:
        missing()
    if write:
        # Shared lock order with brand review, membership changes and cooperation.
        for identifier in (cooperation.brand_workspace_id, wid):
            db.scalar(select(Workspace).where(Workspace.id == identifier).with_for_update().execution_options(populate_existing=True))
        member = authorize(db, actor, wid)
        if manager:
            require_manager(member)
        elif member.role == 'viewer':
            raise ApiError(403, 'forbidden', 'Write permission required')
        cooperation = db.scalar(select(Cooperation).where(Cooperation.id == cooperation.id).execution_options(populate_existing=True))
        if cooperation.status != 'confirmed':
            missing()
    query = select(BrandProject).where(BrandProject.id == pid)
    project = db.scalar((query.with_for_update() if write else query).execution_options(populate_existing=True))
    if project is None:
        missing()
    if write:
        from app.services.brand_common import active_brand
        from app.services.cooperation_terminations import require_not_terminated
        require_not_terminated(db, project)
        if project.status != 'active' or project.creator_completed_at:
            conflict('project_locked', 'Archived or completed production is read-only')
        active_brand(db, project.workspace_id, project.brand_id)
    return project, cooperation, member


def tasks(db, project):
    return list(db.scalars(select(CreatorProductionTask).where(CreatorProductionTask.project_id == project.id).order_by(CreatorProductionTask.due_date, CreatorProductionTask.created_at, CreatorProductionTask.id)))


def task(db, project, tid, data, actor, member, *, manager=False):
    row = db.scalar(select(CreatorProductionTask).where(CreatorProductionTask.project_id == project.id, CreatorProductionTask.id == tid).with_for_update().execution_options(populate_existing=True))
    if row is None:
        missing()
    if manager:
        require_manager(member)
    elif member.role not in {'owner', 'admin'} and (member.role != 'member' or row.assignee_id != actor.id):
        raise ApiError(403, 'forbidden', 'Only the current assignee or a manager may edit this task')
    version(row, data.version)
    return row


def version(row, expected):
    if row.version != expected:
        conflict('version_conflict', 'Resource changed; refresh and retry')


def editable(row):
    if row.status not in EDITABLE:
        conflict('task_locked', 'Task cannot be edited in its current state')


def assignee(db, wid, user_id, *, required=False):
    if user_id is None:
        if required:
            conflict('assignee_ineligible', 'Assign a current non-viewer member before submission')
        return None
    row = db.execute(select(User.name, Membership.role).join(Membership, Membership.user_id == User.id).where(Membership.workspace_id == wid, Membership.user_id == user_id)).first()
    if row is None or row.role == 'viewer':
        conflict('assignee_ineligible', 'Assignee must be a current non-viewer creator member')
    return row.name


def uploads(db, project, identifiers):
    ids = [UUID(str(identifier)) for identifier in identifiers]
    rows = {row.id: row for row in db.scalars(select(CreatorProductionUpload).where(CreatorProductionUpload.project_id == project.id, CreatorProductionUpload.id.in_(ids)))}
    if len(rows) != len(ids):
        missing()
    return [rows[identifier] for identifier in ids]


def task_output(db, project, row):
    from app.services.page_artifacts import output as artifact_output
    submissions = []
    pairs = db.execute(select(CreatorProductionSubmission, BrandSubmission).join(BrandSubmission, BrandSubmission.id == CreatorProductionSubmission.brand_submission_id).where(CreatorProductionSubmission.task_id == row.id).order_by(BrandSubmission.sequence))
    for link, formal in pairs:
        submissions.append(fields(formal, s.SubmissionOut, artifact=artifact_output(db, formal.artifact_id),
            media=[s.UploadOut.model_validate(image) for image in uploads(db, project, link.media_ids)]))
    return fields(row, s.TaskOut, draft=s.DraftOut(note=row.draft_note, declared_quantity=row.draft_quantity, media=[s.UploadOut.model_validate(image) for image in uploads(db, project, row.draft_media_ids)]), submissions=submissions)


def summary(db, project, cooperation):
    from app.services.cooperation_terminations import record
    termination = record(db, project.id)
    counts = dict(db.execute(select(CreatorProductionTask.status, func.count()).where(CreatorProductionTask.project_id == project.id).group_by(CreatorProductionTask.status)).all())
    return s.ProjectSummary(id=project.id, cooperation_id=cooperation.id, title=project.title,
        termination_status=termination.status if termination else None,
        read_only=bool(termination and termination.status == 'terminated') or project.status != 'active' or project.creator_completed_at is not None,
        brand_name=db.get(Workspace, cooperation.brand_workspace_id).name, creator_name=db.get(Workspace, cooperation.creator_workspace_id).name,
        status=project.status, version=project.version, due_date=project.due_date, amount_minor=project.amount_minor,
        task_count=sum(counts.values()), pending_review_count=counts.get('submitted', 0), changes_requested_count=counts.get('changes_requested', 0), creator_completed_at=project.creator_completed_at)


def detail(db, project, cooperation):
    quote = db.get(CooperationQuote, cooperation.confirmed_quote_id)
    members = db.execute(select(Membership.user_id, User.name, Membership.role).join(User, User.id == Membership.user_id).where(Membership.workspace_id == cooperation.creator_workspace_id).order_by(User.name, User.id))
    return s.ProjectDetail(**summary(db, project, cooperation).model_dump(), scope=project.current_scope, revision_limit=quote.revision_limit,
        source_version=project.source_version, shared_brief=cooperation.shared_brief, shared_media=cooperation.shared_media_snapshot,
        deliverables=closure.deliveries_output(db, project), archive_blockers=closure.archive_blockers(db, project),
        members=[s.MemberOut(user_id=row.user_id, name=row.name, role=row.role) for row in members], tasks=[task_output(db, project, row) for row in tasks(db, project)])


def finish(db, actor, wid, project, cooperation, action, row=None, *, created=False):
    bump(project)
    if row and not created:
        bump(row)
    audit(db, actor.id, 'production.' + action, wid, project_id=str(project.id), **({'task_id': str(row.id)} if row else {}))
    db.flush()
    result = task_output(db, project, row) if row else detail(db, project, cooperation)
    db.commit()
    return result
