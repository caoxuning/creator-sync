from sqlalchemy import func, select

from app.cooperation_dispute_models import CooperationDispute, CooperationDisputeEntry
from app.cooperation_dispute_schemas import DisputeOut, DisputeEntryOut, DisputePage, DisputeEntryPage
from app.models import Brand, BrandProject
from app.services import cooperations
from app.services.brand_common import bump, fields
from app.services.common import access


def pending(db, project_id):
    return db.scalar(select(CooperationDispute.id).where(CooperationDispute.project_id == project_id, CooperationDispute.status == 'open').limit(1)) is not None


def writable(db, cooperation, project):
    from app.services.cooperation_terminations import record
    termination = record(db, project.id) if project else None
    brand = db.get(Brand, project.brand_id) if project else None
    return bool(cooperation.status == 'confirmed' and project and project.status == 'active' and brand and not brand.archived and not (termination and termination.status == 'terminated'))


def context(db, actor, wid, cid, *, write=False):
    cooperation = cooperations.get(db, actor, wid, cid, write=write, manager=write)
    query = select(BrandProject).where(BrandProject.id == cooperation.project_id)
    project = db.scalar((query.with_for_update() if write else query).execution_options(populate_existing=True))
    if write and not writable(db, cooperation, project):
        cooperations.conflict('dispute_read_only', 'Cancelled, terminated or archived cooperation is read-only')
    return cooperation, project


def entry_page(db, row, limit=20, offset=0):
    entries = list(db.scalars(select(CooperationDisputeEntry).where(CooperationDisputeEntry.dispute_id == row.id, CooperationDisputeEntry.sequence <= row.version).order_by(CooperationDisputeEntry.sequence.desc()).limit(limit).offset(offset)))
    return DisputeEntryPage(items=[fields(e, DisputeEntryOut) for e in reversed(entries)], total=row.version)


def output(db, row):
    page = entry_page(db, row)
    return fields(row, DisputeOut, entries=page.items, entry_total=page.total)


def history(db, actor, wid, cid, identifier, limit, offset, version=None):
    context(db, actor, wid, cid)
    row = db.scalar(select(CooperationDispute).where(CooperationDispute.id == identifier, CooperationDispute.cooperation_id == cid))
    if row is None:
        cooperations.missing()
    if version is not None and version != row.version:
        cooperations.conflict('version_conflict', 'History changed; refresh the dispute')
    return entry_page(db, row, limit, offset)


def get(db, actor, wid, cid, limit=20, offset=0):
    cooperation, project = context(db, actor, wid, cid)
    _, member = access(db, wid, actor)
    clause = CooperationDispute.cooperation_id == cid
    total = db.scalar(select(func.count()).select_from(CooperationDispute).where(clause))
    rows = db.scalars(select(CooperationDispute).where(clause).order_by(CooperationDispute.created_at.desc(), CooperationDispute.id).limit(limit).offset(offset))
    return DisputePage(cooperation_version=cooperation.version, can_write=member.role in {'owner', 'admin'} and writable(db, cooperation, project), items=[output(db, row) for row in rows], total=total)


def finish(db, cooperation, row, actor, wid, kind, body):
    db.flush()
    db.add(CooperationDisputeEntry(dispute_id=row.id, sequence=row.version, kind=kind, body=body, actor_id=actor.id, actor_name=actor.name, actor_workspace_id=wid))
    cooperations.event(db, cooperation, actor, 'dispute.' + kind)
    db.flush()
    result = output(db, row)
    db.commit()
    return result


def create(db, actor, wid, cid, data):
    cooperation, project = context(db, actor, wid, cid, write=True)
    existing = db.scalar(select(CooperationDispute).where(CooperationDispute.cooperation_id == cid, CooperationDispute.request_id == data.request_id))
    if existing:
        if existing.opened_by == actor.id and existing.reason == data.reason and existing.cooperation_version == data.cooperation_version:
            return output(db, existing)
        cooperations.conflict('dispute_request_conflict', 'Request identity was already used')
    if data.cooperation_version != cooperation.version:
        cooperations.conflict('version_conflict', 'Refresh the cooperation before opening a dispute')
    if pending(db, project.id):
        cooperations.conflict('dispute_open_exists', 'Resolve the existing open dispute first')
    row = CooperationDispute(cooperation_id=cid, project_id=project.id, brand_workspace_id=cooperation.brand_workspace_id, creator_workspace_id=cooperation.creator_workspace_id, opened_by=actor.id, **data.model_dump())
    db.add(row)
    return finish(db, cooperation, row, actor, wid, 'opened', data.reason)


def action(db, actor, wid, cid, identifier, data, kind):
    cooperation, project = context(db, actor, wid, cid, write=True)
    row = db.scalar(select(CooperationDispute).where(CooperationDispute.id == identifier, CooperationDispute.cooperation_id == cid).with_for_update().execution_options(populate_existing=True))
    if row is None:
        cooperations.missing()
    if row.version != data.version:
        cooperations.conflict('version_conflict', 'Refresh the dispute before recording a decision')
    if row.status != ('resolved' if kind == 'reopened' else 'open'):
        cooperations.conflict('dispute_state_conflict', 'Dispute state has changed')
    if kind == 'reopened' and pending(db, project.id):
        cooperations.conflict('dispute_open_exists', 'Another dispute is already open')
    if kind in {'resolved', 'reopened'}:
        row.status = 'resolved' if kind == 'resolved' else 'open'
    bump(row)
    return finish(db, cooperation, row, actor, wid, kind, data.body)
