from sqlalchemy import func, select, text

from app.complaint_schemas import ComplaintActionOut, ComplaintOut, ComplaintResult
from app.errors import ApiError
from app.models import ContentComplaint, ContentComplaintAction, MarketListing, Workspace
from app.services import marketplace
from app.services.common import audit
from app.services import security_log
from app.services.platform_accounts import payload_key, require_admin, suspended


def fail(code='complaint_not_found', status=404):
    raise ApiError(status, code, 'Complaint request could not be processed')


def require_actor(db, actor):
    if suspended(db, actor.id):
        raise ApiError(403, 'account_suspended', 'Account is suspended')


def get(db, cid, reporter_id=None, lock=False):
    query = select(ContentComplaint).where(ContentComplaint.id == cid)
    if reporter_id is not None:
        query = query.where(ContentComplaint.reporter_id == reporter_id)
    if lock:
        query = query.with_for_update()
    row = db.scalar(query.execution_options(populate_existing=True))
    if row is None:
        fail()
    return row


def page(db, query, model, limit, offset):
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    items = db.scalars(query.order_by(model.created_at.desc(), model.id.desc()).limit(limit).offset(offset)).all()
    return {'items': items, 'total': total}


def complaints(db, reporter_id=None, status=None, limit=24, offset=0):
    query = select(ContentComplaint)
    if reporter_id is not None:
        query = query.where(ContentComplaint.reporter_id == reporter_id)
    if status:
        query = query.where(ContentComplaint.status == status)
    return page(db, query, ContentComplaint, limit, offset)


def actions(db, cid, reporter_id=None, limit=24, offset=0):
    get(db, cid, reporter_id)
    return page(db, select(ContentComplaintAction).where(ContentComplaintAction.complaint_id == cid),
                ContentComplaintAction, limit, offset)


def replay(db, actor, data, raw):
    require_actor(db, actor)
    row = db.scalar(select(ContentComplaint).where(ContentComplaint.reporter_id == actor.id,
        ContentComplaint.request_id == data.request_id).execution_options(populate_existing=True))
    if row and payload_key(row.request_payload) != payload_key(raw):
        fail('complaint_request_conflict', 409)
    return row


def submit(db, actor, data, raw):
    row = replay(db, actor, data, raw)
    if row:
        return ComplaintOut.model_validate(row)
    # A request can race against a different target workspace. Serialize its key
    # without locking User or changing the Workspace -> listing lock order.
    db.execute(text('SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))'),
               {'key': 'complaint:'+str(actor.id)+':'+str(data.request_id)})
    row = replay(db, actor, data, raw)
    if row:
        return ComplaintOut.model_validate(row)
    target = db.get(MarketListing, data.listing_id)
    if target is None:
        marketplace.missing()
    db.scalar(select(Workspace).where(Workspace.id == target.workspace_id).with_for_update().execution_options(populate_existing=True))
    target = db.scalar(select(MarketListing).where(MarketListing.id == data.listing_id).with_for_update().execution_options(populate_existing=True))
    row = replay(db, actor, data, raw)
    if row:
        return ComplaintOut.model_validate(row)
    public = marketplace.public_output(db, target)
    if public is None:
        marketplace.missing()
    if target.published_version != data.published_version:
        fail('complaint_version_conflict', 409)
    duplicate = db.scalar(select(ContentComplaint.id).where(ContentComplaint.reporter_id == actor.id,
        ContentComplaint.listing_id == data.listing_id, ContentComplaint.published_version == data.published_version))
    if duplicate:
        fail('complaint_duplicate', 409)
    row = ContentComplaint(reporter_id=actor.id, listing_id=target.id, published_version=data.published_version,
        public_snapshot=public.model_dump(mode='json'), category=data.category, description=data.description,
        status='submitted', version=1, request_id=data.request_id, request_payload=raw)
    db.add(row)
    db.flush()
    audit(db, actor.id, 'complaint.submit', complaint_id=str(row.id), listing_id=str(target.id))
    result = ComplaintOut.model_validate(row)
    db.commit()
    return result


def change(db, actor, cid, data, raw):
    require_admin(db, actor, lock=True)
    operation = db.scalar(select(ContentComplaintAction).where(ContentComplaintAction.actor_id == actor.id,
        ContentComplaintAction.request_id == data.request_id))
    if operation and (operation.complaint_id != cid or payload_key(operation.request_payload) != payload_key(raw)):
        fail('complaint_request_conflict', 409)
    row = get(db, cid, lock=True)
    require_admin(db, actor)
    if not operation:
        if row.version != data.version:
            fail('complaint_version_conflict', 409)
        allowed = {'submitted': {'reviewing'}, 'reviewing': {'resolved', 'rejected'}}
        if data.status not in allowed.get(row.status, set()):
            fail('complaint_transition_invalid', 409)
        row.status, row.version = data.status, row.version + 1
        operation = ContentComplaintAction(complaint_id=cid, actor_id=actor.id, request_id=data.request_id,
            request_payload=raw, status=data.status, reason=data.reason)
        db.add(operation)
        db.flush()
        audit(db, actor.id, 'platform.complaint.action', complaint_id=str(cid), operation_id=str(operation.id))
        security_log.record(db, actor.id, 'platform.complaint.action', target_id=cid,
                            effect=data.status, operation_id=operation.id)
    result = ComplaintResult(complaint=ComplaintOut.model_validate(row), operation=ComplaintActionOut.model_validate(operation))
    db.commit()
    return result
