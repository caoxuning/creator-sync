from datetime import timedelta
from pydantic import TypeAdapter, ValidationError

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError

from app import cooperation_schemas as s
from app.errors import ApiError
from app.models import Brand, BrandBrief, BrandBriefMedia, BrandPartner, BrandProject, BrandProposal, Cooperation, CooperationEvent, CooperationMedia, CooperationQuote, CreatorProfile, Media, Workspace, now
from app.services import catalog
from app.services.brand_common import active_brand, bump, fields, find
from app.services.common import access, audit, require_manager

ACTIVE = {'pending', 'accepted', 'confirmed'}


def missing():
    raise ApiError(404, 'cooperation_not_found', 'Cooperation not found')


def conflict(code='cooperation_state_conflict', message='Cooperation state has changed'):
    raise ApiError(409, code, message)


def effective_status(row):
    return 'expired' if row.status == 'pending' and row.expires_at <= now() else row.status


def profile_output(db, workspace):
    row = db.get(CreatorProfile, workspace.id)
    return s.CreatorProfileOut(workspace_id=workspace.id, name=workspace.name, bio=row.bio if row else '', specialty=row.specialty if row else '', contact_email=row.contact_email if row else None, version=row.version if row else 1)


def profile(db, actor, wid, data=None):
    workspace, member = access(db, wid, actor, lock=data is not None)
    if workspace.kind != 'creator':
        raise ApiError(403, 'creator_workspace_required', 'Creator workspace required')
    if data is not None:
        require_manager(member)
        row = db.get(CreatorProfile, wid)
        if data.version != (row.version if row else 1):
            conflict('version_conflict', 'Profile version has changed')
        if row is None:
            row = CreatorProfile(workspace_id=wid, version=1)
            db.add(row)
        for key, value in data.model_dump(exclude={'version'}).items():
            setattr(row, key, str(value) if key == 'contact_email' and value is not None else value)
        bump(row)
        audit(db, actor.id, 'cooperation.profile.update', wid, creator_workspace_id=str(wid))
        db.flush()
        result = profile_output(db, workspace)
        db.commit()
        return result
    return profile_output(db, workspace)


def output(db, row, wid):
    if wid not in {row.brand_workspace_id, row.creator_workspace_id}:
        missing()
    status = effective_status(row)
    brand = db.get(Workspace, row.brand_workspace_id)
    creator = db.get(Workspace, row.creator_workspace_id)
    quote_query = select(CooperationQuote).where(CooperationQuote.cooperation_id == row.id)
    event_query = select(CooperationEvent).where(CooperationEvent.cooperation_id == row.id)
    if wid == row.brand_workspace_id:
        quote_query = quote_query.where(CooperationQuote.status != 'draft')
        event_query = event_query.where(CooperationEvent.action != 'quote.saved')
    quotes = db.scalars(quote_query.order_by(CooperationQuote.sequence))
    events = db.scalars(event_query.order_by(CooperationEvent.created_at, CooperationEvent.id))
    project = db.get(BrandProject, row.project_id) if row.project_id else None
    return fields(row, s.CooperationOut, status=status, brand_name=brand.name, creator_name=creator.name,
        shared_brief=row.shared_brief if status in ACTIVE else None,
        shared_media=row.shared_media_snapshot if status in ACTIVE else [],
        profile=profile_output(db, creator), quotes=[fields(q, s.QuoteOut) for q in quotes],
        events=[fields(e, s.CooperationEventOut) for e in events], project_status=project.status if project else None)


def list_cooperations(db, actor, wid, limit, offset, brief_id=None):
    access(db, wid, actor)
    clause = or_(Cooperation.brand_workspace_id == wid, Cooperation.creator_workspace_id == wid)
    if brief_id is not None:
        find(db, BrandBrief, wid, brief_id)
        clause = clause & (Cooperation.brief_id == brief_id) & (Cooperation.brand_workspace_id == wid)
    total = db.scalar(select(func.count()).select_from(Cooperation).where(clause))
    rows = db.scalars(select(Cooperation).where(clause).order_by(Cooperation.created_at.desc(), Cooperation.id.desc()).limit(limit).offset(offset))
    return {'items': [output(db, row, wid) for row in rows], 'total': total}


def get(db, actor, wid, identifier, *, write=False, side=None, manager=False):
    # Never pre-lock the caller workspace: creator-first would invert the brand order.
    access(db, wid, actor)
    row = db.scalar(select(Cooperation).where(Cooperation.id == identifier, or_(Cooperation.brand_workspace_id == wid, Cooperation.creator_workspace_id == wid)))
    if row is None:
        missing()
    if write:
        for workspace_id in (row.brand_workspace_id, row.creator_workspace_id):
            db.scalar(select(Workspace).where(Workspace.id == workspace_id).with_for_update().execution_options(populate_existing=True))
        row = db.scalar(select(Cooperation).where(Cooperation.id == identifier).with_for_update().execution_options(populate_existing=True))
        _, member = access(db, wid, actor)
        if side == 'brand' and row.brand_workspace_id != wid or side == 'creator' and row.creator_workspace_id != wid:
            raise ApiError(403, 'forbidden', 'Action is not available on this side')
        if manager:
            require_manager(member)
        elif member.role == 'viewer':
            raise ApiError(403, 'forbidden', 'Write permission required')
    return row


def event(db, row, actor, action):
    db.add(CooperationEvent(cooperation_id=row.id, action=action, actor_id=actor.id, actor_name=actor.name))
    audit(db, actor.id, 'cooperation.' + action, row.brand_workspace_id, cooperation_id=str(row.id))


def finish(db, row, actor, action, *, wid, changed=True):
    if changed:
        bump(row)
    event(db, row, actor, action)
    try:
        db.flush()
        result = output(db, row, wid)
        db.commit()
    except IntegrityError:
        db.rollback()
        conflict('cooperation_conflict', 'Cooperation changed concurrently; refresh and retry')
    return result


def create(db, actor, wid, data):
    row = create_in_transaction(db, actor, wid, data)
    try:
        result = output(db, row, wid)
        db.commit()
        return result
    except IntegrityError:
        db.rollback()
        conflict('cooperation_conflict', 'Invitation conflicts with a concurrent change')


def create_in_transaction(db, actor, wid, data, *, service_source=None):
    """Create and audit an invitation; the caller owns the commit."""
    workspace, member = access(db, wid, actor, lock=True)
    require_manager(member)
    if workspace.kind != 'client':
        raise ApiError(403, 'brand_workspace_required', 'Brand workspace required')
    if data.creator_workspace_id == wid:
        raise ApiError(422, 'invalid_input', 'A creator workspace is required')
    creator = db.scalar(select(Workspace).where(Workspace.id == data.creator_workspace_id).with_for_update())
    if creator is None or creator.kind != 'creator':
        raise ApiError(404, 'creator_workspace_not_found', 'Creator workspace not found')
    # Membership may have changed while acquiring both workspace locks.
    _, member = access(db, wid, actor)
    require_manager(member)
    brief = find(db, BrandBrief, wid, data.brief_id)
    if brief.version != data.brief_version:
        conflict('brief_version_conflict', 'Brief changed; inspect its current version')
    from app.services.engagements import allocated
    from app.cooperation_termination_models import CooperationTermination
    released = db.scalar(select(CooperationTermination.id).join(Cooperation, Cooperation.id == CooperationTermination.cooperation_id).where(Cooperation.brief_id == brief.id, CooperationTermination.status == 'terminated', CooperationTermination.released_quantity > 0).limit(1))
    if brief.status != 'ready' and not (brief.status == 'converted' and released and allocated(db, brief.id) < brief.quantity):
        conflict('brief_not_ready', 'Ready brief required')
    active_brand(db, wid, brief.brand_id)
    partner = find(db, BrandPartner, wid, data.partner_id)
    catalog.active(partner)
    if partner.creator_workspace_id not in {None, creator.id}:
        conflict('partner_creator_conflict', 'Partner is already linked to a different creator workspace')
    for old in db.scalars(select(Cooperation).where(Cooperation.brief_id == brief.id, Cooperation.creator_workspace_id == creator.id, Cooperation.status.in_(ACTIVE))):
        if effective_status(old) != 'expired':
            conflict('cooperation_exists', 'An open invitation already exists')
        old.status = 'expired'
        bump(old)
        event(db, old, actor, 'expired')
    allowed = set(db.scalars(select(BrandBriefMedia.media_id).where(BrandBriefMedia.brief_id == brief.id)))
    if not set(data.shared_media_ids) <= allowed:
        raise ApiError(422, 'shared_media_invalid', 'Share only explicitly selected brief reference images')
    snapshot = {key: getattr(brief, key) for key in s.SharedBrief.model_fields if key not in {'product_facts', 'service_source'}}
    snapshot['service_source'] = s.SharedServiceSource.model_validate(service_source).model_dump(mode='json') if service_source else None
    snapshot['due_date'] = brief.due_date.isoformat()
    snapshot['product_facts'] = None
    if data.share_product_facts and brief.source_snapshot.get('product'):
        product, sku = brief.source_snapshot['product'], brief.source_snapshot.get('sku')
        snapshot['product_facts'] = {'name': product['name'], 'description': product['description'], 'sku': {'parameters': [{'key': p['key'], 'value': p['value'], 'unit': p.get('unit', '')} for p in sku.get('parameters', [])]} if sku else None}
    media = []
    for mid in data.shared_media_ids:
        image = catalog.find(db, Media, wid, mid, brand_id=brief.brand_id)
        media.append(s.SharedMedia(**{key: getattr(image, key) for key in s.SharedMedia.model_fields}).model_dump(mode='json'))
    row = Cooperation(brand_workspace_id=wid, creator_workspace_id=creator.id, brand_id=brief.brand_id, brief_id=brief.id, partner_id=partner.id, brief_version=brief.version, brief_demand_version=brief.demand_version, title=brief.title, expires_at=now() + timedelta(days=7), shared_brief=snapshot, shared_media_snapshot=media)
    try:
        db.add(row)
        db.flush()
        for position, mid in enumerate(data.shared_media_ids):
            db.add(CooperationMedia(cooperation_id=row.id, media_id=mid, brand_workspace_id=wid, brand_id=brief.brand_id, position=position))
        event(db, row, actor, 'invited')
        db.flush()
        return row
    except IntegrityError:
        db.rollback()
        conflict('cooperation_conflict', 'Invitation conflicts with a concurrent change')


def check_version(row, data):
    if row.version != data.version:
        conflict('version_conflict', 'Cooperation version has changed')


def available(db, row):
    if effective_status(row) != 'accepted':
        conflict()


def respond(db, actor, wid, identifier, data):
    row = get(db, actor, wid, identifier, write=True, side='creator', manager=True)
    check_version(row, data)
    if effective_status(row) != 'pending':
        conflict()
    if data.decision == 'accepted':
        partner = db.get(BrandPartner, row.partner_id)
        if partner.creator_workspace_id not in {None, row.creator_workspace_id}:
            conflict('partner_creator_conflict', 'Partner is already linked to another creator workspace')
        if partner.creator_workspace_id is None:
            partner.creator_workspace_id = row.creator_workspace_id
            bump(partner)
    row.status = data.decision
    return finish(db, row, actor, data.decision, wid=wid)


def revoke(db, actor, wid, identifier, data):
    row = get(db, actor, wid, identifier, write=True, side='brand', manager=True)
    check_version(row, data)
    if effective_status(row) not in {'pending', 'accepted'}:
        conflict()
    row.status = 'revoked'
    return finish(db, row, actor, 'revoked', wid=wid)


def latest_quote(db, row, identifier=None):
    quote = db.scalar(select(CooperationQuote).where(CooperationQuote.cooperation_id == row.id).order_by(CooperationQuote.sequence.desc()).limit(1))
    if quote is None or identifier is not None and quote.id != identifier:
        conflict('quote_not_current', 'Only the latest quotation can be used')
    return quote


def save_quote(db, actor, wid, identifier, data):
    row = get(db, actor, wid, identifier, write=True, side='creator')
    check_version(row, data)
    available(db, row)
    quote = db.scalar(select(CooperationQuote).where(CooperationQuote.cooperation_id == row.id).order_by(CooperationQuote.sequence.desc()).limit(1))
    expired = quote is not None and quote.valid_until is not None and quote.valid_until <= now()
    if quote and quote.status == 'submitted' and not expired:
        conflict('quote_immutable', 'Submitted terms are immutable; request a revision')
    if quote is None or quote.status == 'changes_requested' or quote.status == 'submitted' and expired:
        quote = CooperationQuote(cooperation_id=row.id, sequence=quote.sequence + 1 if quote else 1, created_by=actor.id, created_by_name=actor.name)
        db.add(quote)
    else:
        bump(quote)
    for key, value in data.model_dump(exclude={'version', 'line_items'}).items():
        setattr(quote, key, value)
    quote.line_items = [item.model_dump(mode='json') for item in data.line_items]
    quote.quantity = data.quantity if data.quantity is not None else row.shared_brief['quantity']
    check_quote_lines(quote, row)
    return finish(db, row, actor, 'quote.saved', wid=wid)


def check_quote_lines(quote, row, *, require_complete=False):
    try:
        lines = TypeAdapter(list[s.QuoteLineItem]).validate_python(quote.line_items)
        s.validate_quote_lines(lines, quote.amount_minor)
        source = row.shared_brief.get('service_source') or {}
        keys = {o['key'] for o in source.get('selected_options', [])}
        references = [line.source_option_key for line in lines if line.source_option_key is not None]
        if not set(references) <= keys or len(references) != len(set(references)):
            raise ValueError('Line references must match distinct shared source options')
    except (ValueError, ValidationError, TypeError):
        conflict('quote_line_items_invalid', 'Quotation line items are invalid; revise and submit again')
    if require_complete and keys and set(references) != keys:
        conflict('quote_source_items_incomplete', 'Every shared selected service option must be explicitly included or excluded in quotation lines')


def submit_quote(db, actor, wid, identifier, quote_id, data):
    row = get(db, actor, wid, identifier, write=True, side='creator', manager=True)
    check_version(row, data)
    available(db, row)
    quote = latest_quote(db, row, quote_id)
    if quote.status != 'draft':
        conflict('quote_immutable', 'Only a draft can be submitted')
    check_quote_lines(quote, row, require_complete=True)
    if quote.valid_until is None:
        quote.valid_until = now() + timedelta(days=7)
    if quote.valid_until <= now():
        conflict('quote_expired', 'Quotation has expired; save a future validity date and submit again')
    quote.status, quote.submitted_at = 'submitted', now()
    bump(quote)
    return finish(db, row, actor, 'quote.submitted', wid=wid)


def request_changes(db, actor, wid, identifier, quote_id, data):
    row = get(db, actor, wid, identifier, write=True, side='brand', manager=True)
    check_version(row, data)
    available(db, row)
    quote = latest_quote(db, row, quote_id)
    if quote.status != 'submitted':
        conflict('quote_not_submitted', 'A submitted quotation is required')
    quote.status, quote.comment = 'changes_requested', data.comment
    bump(quote)
    return finish(db, row, actor, 'quote.changes_requested', wid=wid)


def confirm(db, actor, wid, identifier, quote_id, data):
    from app.services.brand_briefs import build_project
    row = get(db, actor, wid, identifier, write=True, side='brand', manager=True)
    quote = latest_quote(db, row, quote_id)
    if row.status == 'confirmed':
        if row.confirmed_quote_id != quote_id or data.quote_version != quote.version or data.brief_version != row.brief_version:
            conflict('confirmation_conflict', 'A different quotation is already confirmed')
        return output(db, row, wid)
    check_version(row, data)
    available(db, row)
    if quote.status != 'submitted' or quote.version != data.quote_version:
        conflict('quote_version_conflict', 'Quotation has changed or is not submitted')
    check_quote_lines(quote, row, require_complete=True)
    if quote.valid_until is not None and quote.valid_until <= now():
        conflict('quote_expired', 'Quotation has expired; ask the creator to submit a revised quotation')
    brief = find(db, BrandBrief, row.brand_workspace_id, row.brief_id)
    if brief.demand_version != row.brief_demand_version or data.brief_version != row.brief_version:
        conflict('brief_version_conflict', 'Brief changed; revoke this invitation and invite again')
    if brief.status not in {'ready', 'converted'}:
        conflict('brief_not_ready', 'Ready brief required')
    active_brand(db, row.brand_workspace_id, row.brand_id)
    partner = find(db, BrandPartner, row.brand_workspace_id, row.partner_id)
    catalog.active(partner)
    if partner.creator_workspace_id != row.creator_workspace_id:
        conflict('partner_creator_conflict')
    proposal = BrandProposal(workspace_id=row.brand_workspace_id, brand_id=row.brand_id, brief_id=brief.id, partner_id=row.partner_id, quantity=quote.quantity, amount_minor=quote.amount_minor, due_date=quote.due_date, notes=quote.notes, external_quote_id=quote.id)
    try:
        db.add(proposal)
        db.flush()
        project = build_project(db, actor, brief, proposal, partner, scope=quote.scope)
        project.scope_snapshot = {**project.scope_snapshot,
            'brand_workspace_id': str(row.brand_workspace_id),
            'creator_workspace_id': str(row.creator_workspace_id),
            'service_source': row.shared_brief.get('service_source'),
            'external_quote': fields(quote, s.QuoteOut).model_dump(mode='json')}
        row.status = 'confirmed'
        row.confirmed_quote_id, row.proposal_id, row.project_id = quote.id, proposal.id, project.id
        return finish(db, row, actor, 'confirmed', wid=wid)
    except IntegrityError:
        db.rollback()
        conflict('confirmation_conflict', 'A project or quotation was already confirmed')


def media(db, actor, wid, identifier, media_id, root):
    from app.services.catalog_media import read
    row = get(db, actor, wid, identifier)
    if effective_status(row) not in ACTIVE:
        missing()
    link = db.get(CooperationMedia, (row.id, media_id))
    if link is None:
        missing()
    image = db.get(Media, media_id)
    return read(image, root), image.mime_type
