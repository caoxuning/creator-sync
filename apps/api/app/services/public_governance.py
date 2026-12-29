from sqlalchemy import exists, func, or_, select

from app.errors import ApiError
from app.governance_schemas import GovernanceActionOut, GovernanceContentOut, GovernanceResult
from app.marketplace_schemas import PublicListing
from app.models import MarketListing, MarketplaceMedia, PublicContentAction, PublicContentRestriction, Workspace, now
from app.services import catalog_media, marketplace
from app.services.brand_common import pattern
from app.services.common import audit
from app.services import security_log
from app.services.platform_accounts import payload_key, require_admin


def fail(code='governance_not_found', status=404):
    raise ApiError(status, code, 'Public governance request could not be processed')


def history_snapshot():
    # JSONB null is not SQL NULL. Only actual public objects qualify for fallback.
    return select(PublicContentAction.public_snapshot).where(
        PublicContentAction.listing_id == MarketListing.id,
        func.jsonb_typeof(PublicContentAction.public_snapshot) == 'object').order_by(
        PublicContentAction.created_at.desc(), PublicContentAction.id.desc()).limit(1).correlate(MarketListing).scalar_subquery()


def visible():
    return or_(func.jsonb_typeof(MarketListing.published) == 'object',
        exists(select(PublicContentRestriction.listing_id).where(PublicContentRestriction.listing_id == MarketListing.id).correlate(MarketListing)),
        exists(select(PublicContentAction.id).where(PublicContentAction.listing_id == MarketListing.id).correlate(MarketListing)))


def get_listing(db, lid, lock=False):
    query = select(MarketListing).where(MarketListing.id == lid, visible())
    if lock:
        query = query.with_for_update()
    row = db.scalar(query.execution_options(populate_existing=True))
    if row is None:
        fail()
    return row


def content_out(db, row):
    state = db.scalar(select(PublicContentRestriction).where(PublicContentRestriction.listing_id == row.id).execution_options(populate_existing=True))
    snapshot = row.published
    if not snapshot:
        snapshot = db.scalar(select(PublicContentAction.public_snapshot).where(
            PublicContentAction.listing_id == row.id,
            func.jsonb_typeof(PublicContentAction.public_snapshot) == 'object').order_by(
            PublicContentAction.created_at.desc(), PublicContentAction.id.desc()).limit(1))
    public = PublicListing.model_validate(snapshot) if snapshot else None
    blocked = state.blocked if state else False
    return GovernanceContentOut(id=row.id, workspace_id=row.workspace_id, kind=row.kind,
        title=public.payload.title if public else '', publisher_name=public.publisher_name if public else '',
        published_version=row.published_version, publication_status=row.status,
        blocked=blocked, restriction_version=state.version if state else 0, public_snapshot=public,
        public_available=not blocked and marketplace.public_output(db, row) is not None)


def contents(db, q='', kind=None, blocked=None, limit=24, offset=0):
    query = select(MarketListing).outerjoin(PublicContentRestriction,
        PublicContentRestriction.listing_id == MarketListing.id).where(visible())
    if kind:
        query = query.where(MarketListing.kind == kind)
    if blocked is not None:
        query = query.where(func.coalesce(PublicContentRestriction.blocked, False) == blocked)
    if q:
        # Coalesce text properties, never whole JSONB values, to skip JSONB null.
        old = history_snapshot()
        title = func.coalesce(MarketListing.published['payload']['title'].astext, old['payload']['title'].astext)
        publisher = func.coalesce(MarketListing.published['publisher_name'].astext, old['publisher_name'].astext)
        query = query.where(or_(title.ilike(pattern(q), escape='\\'), publisher.ilike(pattern(q), escape='\\')))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    items = db.scalars(query.order_by(MarketListing.created_at.desc(), MarketListing.id.desc()).limit(limit).offset(offset))
    return {'items': [content_out(db, row) for row in items], 'total': total}


def actions(db, lid, limit=24, offset=0):
    get_listing(db, lid)
    query = select(PublicContentAction).where(PublicContentAction.listing_id == lid)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    items = db.scalars(query.order_by(PublicContentAction.created_at.desc(), PublicContentAction.id.desc()).limit(limit).offset(offset)).all()
    return {'items': items, 'total': total}


def preview(db, lid, mid, root):
    row = get_listing(db, lid)
    # Historical receipts can identify content, but cannot authorize old media.
    if row.status != 'published' or not row.published:
        fail()
    snapshot = PublicListing.model_validate(row.published)
    if mid not in snapshot.payload.media_ids:
        fail()
    media = db.scalar(select(MarketplaceMedia).where(MarketplaceMedia.id == mid, MarketplaceMedia.workspace_id == row.workspace_id))
    if not media:
        fail()
    return catalog_media.read(media, root), media.mime_type


def change_restriction(db, actor, lid, data, raw):
    require_admin(db, actor, lock=True)
    operation = db.scalar(select(PublicContentAction).where(
        PublicContentAction.actor_id == actor.id, PublicContentAction.request_id == data.request_id))
    if operation and (operation.listing_id != lid or payload_key(operation.request_payload) != payload_key(raw)):
        fail('governance_request_conflict', 409)
    target = get_listing(db, lid)
    db.scalar(select(Workspace).where(Workspace.id == target.workspace_id).with_for_update().execution_options(populate_existing=True))
    target = get_listing(db, lid, lock=True)
    require_admin(db, actor)
    state = db.scalar(select(PublicContentRestriction).where(PublicContentRestriction.listing_id == lid).with_for_update().execution_options(populate_existing=True))
    if not operation:
        version, blocked = (state.version, state.blocked) if state else (0, False)
        if version != data.version or target.published_version != data.published_version:
            fail('governance_version_conflict', 409)
        if blocked == data.blocked:
            fail('governance_unchanged', 409)
        if state is None:
            state = PublicContentRestriction(listing_id=lid, version=1, blocked=data.blocked)
            db.add(state)
        else:
            state.version, state.blocked, state.updated_at = version + 1, data.blocked, now()
        operation = PublicContentAction(actor_id=actor.id, listing_id=lid, request_id=data.request_id,
            request_payload=raw, blocked=data.blocked, reason=data.reason,
            published_version=target.published_version,
            public_snapshot=PublicListing.model_validate(target.published).model_dump(mode='json') if target.published else None)
        db.add(operation)
        db.flush()
        audit(db, actor.id, 'platform.content.restriction', operation_id=str(operation.id), listing_id=str(lid))
        security_log.record(db, actor.id, 'platform.content.restriction', target_id=lid,
                            effect='restricted' if data.blocked else 'restored', operation_id=operation.id)
    db.flush()
    result = GovernanceResult(content=content_out(db, target), operation=GovernanceActionOut.model_validate(operation))
    db.commit()
    return result
