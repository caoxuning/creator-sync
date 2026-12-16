from sqlalchemy import select

from app.cooperation_termination_models import CooperationTermination
from app.cooperation_termination_schemas import TerminationOut, TerminationPage
from app.models import BrandChange, BrandSubmission, CooperationChange, Membership, OrderAllocation, now
from app.services import cooperation_changes as changes, cooperations
from app.services.brand_common import bump, fields


def record(db, project_id):
    return db.scalar(select(CooperationTermination).where(CooperationTermination.project_id == project_id).execution_options(populate_existing=True))


def require_not_terminated(db, project):
    row = record(db, project.id)
    if row and row.status == 'terminated':
        cooperations.conflict('cooperation_terminated', 'Bilateral termination makes this order read-only')


def safe(db, project, version):
    changes.require_open(db, project)
    changes.require_current(project, version)
    from app.resource_models import ResourceBooking
    if db.scalar(select(ResourceBooking.id).where(ResourceBooking.project_id == project.id, ResourceBooking.state == 'confirmed', ResourceBooking.ends_at > now()).limit(1)):
        cooperations.conflict('termination_active_bookings', 'Cancel active resource bookings before termination')
    for model, clause in [(BrandSubmission, BrandSubmission.decision == 'pending'), (CooperationChange, CooperationChange.status == 'pending'), (BrandChange, BrandChange.status == 'pending')]:
        if db.scalar(select(model.id).where(model.project_id == project.id, clause).limit(1)):
            cooperations.conflict('termination_pending_work', 'Resolve pending submissions and changes before termination')


def output(row):
    return fields(row, TerminationOut)


def get(db, actor, wid, cid):
    _, project = changes.context(db, actor, wid, cid)
    row = record(db, project.id)
    return TerminationPage(terms_version=project.terms_version, record=output(row) if row else None)


def finish(db, cooperation, project, row, actor, action):
    bump(project)
    bump(cooperation)
    cooperations.event(db, cooperation, actor, 'termination.' + action)
    db.flush()
    result = output(row)
    db.commit()
    return result


def create(db, actor, wid, cid, data):
    cooperation, project = changes.context(db, actor, wid, cid, write=True, manager=True)
    row = record(db, project.id)
    if row:
        if row.status == 'withdrawn':
            if data.version != row.version:
                cooperations.conflict('version_conflict', 'Refresh the withdrawn termination record')
            safe(db, project, data.base_terms_version)
            row.reason, row.base_terms_version, row.proposed_by = data.reason, data.base_terms_version, actor.id
            row.status = 'pending'
            for side in ['brand', 'creator']:
                for field in ['confirmed_by', 'confirmed_at', 'confirmation_version']:
                    setattr(row, side + '_' + field, None)
            bump(row)
            return finish(db, cooperation, project, row, actor, 'proposed')
        if row.reason == data.reason and row.base_terms_version == data.base_terms_version:
            return output(row)
        cooperations.conflict('termination_exists', 'Inspect the existing termination record')
    safe(db, project, data.base_terms_version)
    row = CooperationTermination(cooperation_id=cooperation.id, project_id=project.id,
        brand_workspace_id=cooperation.brand_workspace_id, creator_workspace_id=cooperation.creator_workspace_id,
        proposed_by=actor.id, **data.model_dump(exclude={'version'}))
    db.add(row)
    return finish(db, cooperation, project, row, actor, 'proposed')


def confirm(db, actor, wid, cid, data):
    cooperation, project = changes.context(db, actor, wid, cid, write=True, manager=True)
    row = record(db, project.id)
    if not row:
        cooperations.missing()
    if row.status == 'withdrawn':
        cooperations.conflict('termination_withdrawn', 'The termination proposal was withdrawn')
    side = 'brand' if wid == cooperation.brand_workspace_id else 'creator'
    identity = getattr(row, side + '_confirmed_by')
    if identity is not None:
        if identity == actor.id and data.version in {row.version, getattr(row, side + '_confirmation_version')}:
            return output(row)
        cooperations.conflict('version_conflict', 'This side already confirmed')
    if row.version != data.version:
        cooperations.conflict('version_conflict', 'Refresh the termination record')
    safe(db, project, row.base_terms_version)
    other = 'creator' if side == 'brand' else 'brand'
    if getattr(row, other + '_confirmed_by'):
        eligible = db.scalar(select(Membership.id).where(Membership.workspace_id == getattr(row, other + '_workspace_id'), Membership.user_id == getattr(row, other + '_confirmed_by'), Membership.role.in_(['owner', 'admin'])))
        if eligible is None:
            cooperations.conflict('termination_signer_ineligible', 'Previous signer is no longer a current manager; withdraw and propose again')
        from app.services.brand_closure import accepted_quantity
        allocation = db.scalar(select(OrderAllocation).where(OrderAllocation.project_id == project.id))
        if not allocation or not allocation.reconciled:
            cooperations.conflict('termination_allocation_unreconciled', 'Reconciled allocation required')
        row.retained_quantity = min(allocation.quantity, accepted_quantity(db, allocation.deliverable_id))
        row.released_quantity = allocation.quantity - row.retained_quantity
        row.status, row.terminated_at = 'terminated', now()
    setattr(row, side + '_confirmed_by', actor.id)
    setattr(row, side + '_confirmed_at', now())
    setattr(row, side + '_confirmation_version', data.version)
    bump(row)
    return finish(db, cooperation, project, row, actor, side + '_confirmed')


def withdraw(db, actor, wid, cid, data):
    cooperation, project = changes.context(db, actor, wid, cid, write=True, manager=True)
    row = record(db, project.id)
    if not row:
        cooperations.missing()
    if row.status != 'pending' or data.version != row.version:
        cooperations.conflict('version_conflict', 'Only a current pending proposal can be withdrawn')
    row.attempts = [*row.attempts, {**output(row).model_dump(mode='json'),
        'brand_confirmed_by': str(row.brand_confirmed_by) if row.brand_confirmed_by else None,
        'creator_confirmed_by': str(row.creator_confirmed_by) if row.creator_confirmed_by else None,
        'withdrawn_by': str(actor.id), 'withdrawn_workspace_id': str(wid), 'withdrawn_at': now().isoformat()}]
    row.status = 'withdrawn'
    bump(row)
    return finish(db, cooperation, project, row, actor, 'withdrawn')
