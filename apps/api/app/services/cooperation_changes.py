"""Bilateral terms revisions; all writes serialize with both production sides."""
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError

from app import cooperation_schemas as s
from app.errors import ApiError
from app.models import Brand, BrandProject, BrandTask, CooperationChange, CooperationEvent, CreatorProductionTask, now
from app.services import brand_closure as closure, cooperations
from app.services.brand_common import active_brand, bump, fields
from app.services.common import access, audit


def context(db, actor, wid, cid, *, write=False, manager=False):
    cooperation = cooperations.get(db, actor, wid, cid, write=write, manager=manager)
    if cooperation.status != 'confirmed' or cooperation.project_id is None:
        cooperations.conflict('cooperation_not_confirmed', 'Confirmed cooperation required')
    query = select(BrandProject).where(BrandProject.id == cooperation.project_id)
    project = db.scalar((query.with_for_update() if write else query).execution_options(populate_existing=True))
    if project is None:
        cooperations.missing()
    return cooperation, project


def locked(db, project):
    from app.services.cooperation_terminations import record
    termination = record(db, project.id)
    brand = db.get(Brand, project.brand_id)
    return bool(termination and termination.status == 'terminated') or project.status != 'active' or project.creator_completed_at is not None or brand.archived


def require_open(db, project):
    from app.services.cooperation_terminations import require_not_terminated
    require_not_terminated(db, project)
    if project.status != 'active' or project.creator_completed_at is not None:
        cooperations.conflict('project_locked', 'Archived or completed projects cannot change terms')
    active_brand(db, project.workspace_id, project.brand_id)


def require_current(project, version):
    if project.terms_version != version:
        cooperations.conflict('change_outdated', 'Terms changed; reject or withdraw and propose again')


def output(row, project):
    # Deliberate whitelist: never serialize project snapshots or private production.
    return fields(row, s.BilateralChangeOut, outdated=row.status == 'pending' and row.base_terms_version != project.terms_version)


def list_changes(db, actor, wid, cid, limit, offset):
    cooperation, project = context(db, actor, wid, cid)
    clause = CooperationChange.cooperation_id == cooperation.id
    total = db.scalar(select(func.count()).select_from(CooperationChange).where(clause))
    rows = db.scalars(select(CooperationChange).where(clause).order_by(CooperationChange.created_at.desc(), CooperationChange.id.desc()).limit(limit).offset(offset))
    return s.BilateralChangePage(items=[output(row, project) for row in rows], total=total,
        project_id=project.id, terms_version=project.terms_version, current_scope=project.current_scope,
        current_amount_minor=project.amount_minor, current_due_date=project.due_date, locked=locked(db, project))


def event(db, cooperation, row, actor, wid, action):
    db.add(CooperationEvent(cooperation_id=cooperation.id, action='change.' + action, actor_id=actor.id, actor_name=actor.name))
    audit(db, actor.id, 'cooperation.change.' + action, cooperation.brand_workspace_id,
        cooperation_id=str(cooperation.id), change_id=str(row.id), project_id=str(row.project_id))


def finish(db, cooperation, project, row, actor, wid, action, *, created=False):
    if not created:
        bump(row)
    bump(project)
    bump(cooperation)
    try:
        db.flush()
        event(db, cooperation, row, actor, wid, action)
        db.flush()
        result = output(row, project)
        db.commit()
        return result
    except SQLAlchemyError:
        db.rollback()
        raise


def create(db, actor, wid, cid, data):
    cooperation, project = context(db, actor, wid, cid, write=True)
    require_open(db, project)
    require_current(project, data.base_terms_version)
    if (data.scope == project.current_scope and data.delta_amount_minor == 0
            and (data.new_due_date is None or data.new_due_date == project.due_date) and not data.deliverables):
        raise ApiError(422, 'change_noop', 'Proposal must change scope, amount, deadline or deliverables')
    row = CooperationChange(cooperation_id=cooperation.id, project_id=project.id,
        brand_workspace_id=cooperation.brand_workspace_id, creator_workspace_id=cooperation.creator_workspace_id,
        base_scope=project.current_scope, base_amount_minor=project.amount_minor, base_due_date=project.due_date,
        proposed_by=actor.id, proposed_by_name=actor.name, proposed_workspace_id=wid,
        **data.model_dump(mode='python', exclude={'deliverables'}),
        deliverables=[item.model_dump(mode='json') for item in data.deliverables])
    db.add(row)
    return finish(db, cooperation, project, row, actor, wid, 'proposed', created=True)


def get_change(db, cooperation, project, identifier):
    row = db.scalar(select(CooperationChange).where(CooperationChange.id == identifier,
        CooperationChange.cooperation_id == cooperation.id, CooperationChange.project_id == project.id
    ).with_for_update().execution_options(populate_existing=True))
    if row is None:
        raise ApiError(404, 'change_not_found', 'Cooperation change not found')
    return row


def pending(row, version):
    if row.status != 'pending':
        cooperations.conflict('change_resolved', 'Change is already resolved')
    if row.version != version:
        cooperations.conflict('version_conflict', 'Change version has changed')


def validate_application(db, project, row):
    total = project.amount_minor + row.delta_amount_minor
    if not 0 <= total <= 100000000:
        cooperations.conflict('change_amount_invalid', 'Resulting amount is outside the permitted range')
    due = row.new_due_date or project.due_date
    # Creator drafts may have no brand mirror yet. Check both task populations.
    for model in (BrandTask, CreatorProductionTask):
        if db.scalar(select(model.id).where(model.project_id == project.id, model.status.not_in({'accepted', 'cancelled'}), model.due_date > due).limit(1)):
            cooperations.conflict('project_dates_conflict', 'Deadline excludes an existing task')
    if len(closure.delivery_rows(db, project)) + len(row.deliverables) > 200:
        cooperations.conflict('delivery_limit', 'Project may contain at most 200 delivery items')
    return total, due


def confirm(db, actor, wid, cid, identifier, data):
    cooperation, project = context(db, actor, wid, cid, write=True, manager=True)
    row = get_change(db, cooperation, project, identifier)
    side = 'brand' if wid == cooperation.brand_workspace_id else 'creator'
    confirmed_by = getattr(row, side + '_confirmed_by')
    if row.status not in {'pending', 'applied'}:
        cooperations.conflict('change_resolved', 'Change is already resolved')
    if row.status == 'pending':
        require_open(db, project)
        require_current(project, row.base_terms_version)
    if confirmed_by is not None:
        # Only a successful confirming identity can replay its original request.
        if confirmed_by == actor.id and data.version in {getattr(row, side + '_confirmation_version'), row.version}:
            return output(row, project)
        cooperations.conflict('version_conflict', 'This side already confirmed; refresh the change')
    pending(row, data.version)
    other_side = 'creator' if side == 'brand' else 'brand'
    applying = getattr(row, other_side + '_confirmed_by') is not None
    if applying:
        total, due = validate_application(db, project, row)
    setattr(row, side + '_confirmed_by', actor.id)
    setattr(row, side + '_confirmed_by_name', actor.name)
    setattr(row, side + '_confirmed_at', now())
    setattr(row, side + '_confirmed_workspace_id', wid)
    setattr(row, side + '_confirmation_version', data.version)
    if applying:
        row.status = 'applied'
        project.current_scope, project.amount_minor, project.due_date = row.scope, total, due
        project.terms_version += 1
        # Version must advance before add_deliveries can autoflush the confirmation.
        bump(row)
        try:
            closure.add_deliveries(db, project, row.deliverables)
            event(db, cooperation, row, actor, wid, side + '_confirmed')
            return finish(db, cooperation, project, row, actor, wid, 'applied', created=True)
        except SQLAlchemyError:
            db.rollback()
            raise
    return finish(db, cooperation, project, row, actor, wid, side + '_confirmed')


def resolve(db, actor, wid, cid, identifier, data, *, reject=False):
    cooperation, project = context(db, actor, wid, cid, write=True, manager=reject)
    row = get_change(db, cooperation, project, identifier)
    if not reject:
        _, member = access(db, wid, actor)
        if wid != row.proposed_workspace_id or (actor.id != row.proposed_by and member.role not in {'owner', 'admin'}):
            raise ApiError(403, 'forbidden', 'Only the proposer or a proposing-workspace manager may withdraw')
    pending(row, data.version)
    row.status = 'rejected' if reject else 'withdrawn'
    row.decision_comment = data.comment if reject else ''
    row.decided_by, row.decided_workspace_id, row.decided_at = actor.id, wid, now()
    return finish(db, cooperation, project, row, actor, wid, row.status)
