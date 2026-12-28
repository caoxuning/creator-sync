from datetime import datetime
from uuid import uuid4
from zoneinfo import ZoneInfo

from sqlalchemy import and_, case, exists, func, or_, select

from app import marketplace_schemas as s
from app.brand_schemas import BriefInput
from app.cooperation_schemas import CooperationInput
from app.errors import ApiError
from app.models import Brand, BrandBrief, BrandPartner, MarketApplication, MarketConsultation, MarketCreatorInvitation, MarketListing, MarketplaceMedia, OrderAllocation, PublicContentRestriction, Workspace, now
from app.messaging_models import MessagingConversation
from app.services import brand_briefs, catalog_media, cooperations, engagements
from app.services.brand_common import bump, fields, find, pattern
from app.services.common import access, audit, require_manager
from app.public_profile_models import PublicProfile, ServiceCategory, ListingServiceCategory
from app.cooperation_termination_models import CooperationTermination


def missing():
    raise ApiError(404, 'marketplace_not_found', 'Marketplace resource not found')


def conflict(code='marketplace_version_conflict'):
    raise ApiError(409, code, 'Marketplace source or request has changed; refresh and retry')


def bad():
    raise ApiError(422, 'invalid_input', 'Request data is invalid')


def authorize(db, actor, wid, *, write=False, kind=None, manager=False, lock=False):
    ws, member = access(db, wid, actor, lock=lock)
    if kind and ws.kind != kind:
        raise ApiError(403, 'forbidden', 'Workspace kind cannot perform this action')
    if manager:
        require_manager(member)
    elif write and member.role == 'viewer':
        raise ApiError(403, 'forbidden', 'Write permission required')
    return ws


def lock_parties(db, brand_id, creator_id):
    # All two-party commands use the same order as existing cooperation writes.
    for wid in (brand_id, creator_id):
        db.scalar(select(Workspace).where(Workspace.id == wid).with_for_update().execution_options(populate_existing=True))


def own(db, model, wid, identifier):
    row = db.scalar(select(model).where(model.id == identifier, model.workspace_id == wid).execution_options(populate_existing=True))
    if row is None:
        missing()
    return row


def version(row, value):
    if row.version != value:
        conflict()


def remaining(db, brief):
    return max(0, brief.quantity - engagements.allocated(db, brief.id))


def demand_ready(db, row, *, published=True):
    brief = db.scalar(select(BrandBrief).where(BrandBrief.id == row.brief_id, BrandBrief.workspace_id == row.workspace_id).execution_options(populate_existing=True))
    brand = db.get(Brand, brief.brand_id) if brief else None
    today = datetime.now(ZoneInfo('Asia/Shanghai')).date()
    if not brief or not brand or brand.archived or brief.due_date < today or remaining(db, brief) <= 0:
        return None
    if brief.status != 'ready' and not (brief.status == 'converted' and db.scalar(
        select(CooperationTermination.id).join(OrderAllocation, OrderAllocation.project_id == CooperationTermination.project_id).where(
            OrderAllocation.brief_id == brief.id, CooperationTermination.status == 'terminated',
            CooperationTermination.released_quantity > 0).limit(1))):
        return None
    if published and (brief.demand_version != row.demand_version or row.published['payload']['due_date'] and row.published['payload']['due_date'] < today.isoformat()):
        return None
    return brief


def heat_counts(db, rows):
    counts = {}
    for kind, model, column, extra in (
        ('work', MarketCreatorInvitation, MarketCreatorInvitation.listing_id, MarketCreatorInvitation.status != 'withdrawn'),
        ('service', MarketConsultation, MarketConsultation.service_id, None),
        ('demand', MarketApplication, MarketApplication.listing_id, MarketApplication.status != 'withdrawn'),
    ):
        ids = [row.id for row in rows if row.kind == kind]
        if not ids:
            continue
        query = select(column, func.count()).where(column.in_(ids))
        if extra is not None:
            query = query.where(extra)
        counts.update(dict(db.execute(query.group_by(column)).all()))
    return counts


def public_output(db, row, heat=None):
    if row is None or row.status != 'published' or row.published is None:
        return None
    if db.scalar(select(PublicContentRestriction.blocked).where(PublicContentRestriction.listing_id == row.id)):
        return None
    available = None
    if row.kind == 'demand':
        brief = demand_ready(db, row)
        if brief is None:
            return None
        available = remaining(db, brief)
    if heat is None:
        heat = heat_counts(db, [row]).get(row.id, 0)
    return s.PublicListing(**{**row.published, 'available_quantity': available, 'heat': heat})


def public_get(db, identifier, expected_kind=None):
    row = db.scalar(select(MarketListing).where(MarketListing.id == identifier).execution_options(populate_existing=True))
    output = public_output(db, row)
    if output is None or expected_kind and row.kind != expected_kind:
        missing()
    return row, output


def listing_output(db, row):
    category = db.get(ListingServiceCategory, row.id)
    return fields(row, s.MarketListingOut, category_id=category.draft_category_id if category else None)


def finish(db, actor, wid, row, action, output):
    db.flush()
    audit(db, actor.id, 'marketplace.' + action, wid, resource_id=str(row.id))
    result = output(db, row)
    db.commit()
    return result


def page(db, model, clauses, limit, offset, output):
    total = db.scalar(select(func.count()).select_from(model).where(*clauses))
    rows = db.scalars(select(model).where(*clauses).order_by(model.created_at.desc(), model.id.desc()).limit(limit).offset(offset))
    return {'items': [output(db, row) for row in rows], 'total': total}


def list_private(db, actor, wid, kind, limit, offset):
    authorize(db, actor, wid)
    clauses = [MarketListing.workspace_id == wid]
    if kind:
        clauses.append(MarketListing.kind == kind)
    return page(db, MarketListing, clauses, limit, offset, listing_output)


def list_public(db, kind, q, content_type, limit, offset, category_id=None, workspace_id=None, sort='latest'):
    clauses = [MarketListing.status == 'published',
        func.jsonb_typeof(MarketListing.published) == 'object',
        ~exists(select(PublicContentRestriction.listing_id).where(
            PublicContentRestriction.listing_id == MarketListing.id, PublicContentRestriction.blocked.is_(True)))]
    allocated = select(func.coalesce(func.sum(case(
        (CooperationTermination.status == 'terminated', CooperationTermination.retained_quantity),
        else_=OrderAllocation.quantity)), 0)).select_from(OrderAllocation).outerjoin(
            CooperationTermination, CooperationTermination.project_id == OrderAllocation.project_id).where(
        OrderAllocation.brief_id == BrandBrief.id).correlate(BrandBrief).scalar_subquery()
    released = exists(select(OrderAllocation.id).join(
        CooperationTermination, CooperationTermination.project_id == OrderAllocation.project_id).where(
            OrderAllocation.brief_id == BrandBrief.id, CooperationTermination.status == 'terminated',
            CooperationTermination.released_quantity > 0).correlate(BrandBrief))
    live_demand = exists(select(BrandBrief.id).join(Brand, Brand.id == BrandBrief.brand_id).where(
        BrandBrief.id == MarketListing.brief_id, BrandBrief.workspace_id == MarketListing.workspace_id,
        or_(BrandBrief.status == 'ready', and_(BrandBrief.status == 'converted', released)),
        BrandBrief.demand_version == MarketListing.demand_version,
        BrandBrief.due_date >= datetime.now(ZoneInfo('Asia/Shanghai')).date(),
        Brand.archived.is_(False), BrandBrief.quantity > allocated))
    clauses.append(or_(MarketListing.kind != 'demand', live_demand))
    if kind:
        clauses.append(MarketListing.kind == kind)
    if workspace_id:
        clauses.append(MarketListing.workspace_id == workspace_id)
    if category_id:
        clauses.append(exists(select(ListingServiceCategory.listing_id).where(
            ListingServiceCategory.listing_id == MarketListing.id,
            ListingServiceCategory.published_category_id == category_id)))
    if content_type:
        clauses.append(MarketListing.published['payload']['content_type'].astext == content_type)
    if q:
        clauses.append(or_(MarketListing.published['payload']['title'].astext.ilike(pattern(q), escape='\\'),
                           MarketListing.published['payload']['description'].astext.ilike(pattern(q), escape='\\')))
    total = db.scalar(select(func.count()).select_from(MarketListing).where(*clauses))
    heat_expr = case(
        (MarketListing.kind == 'work', select(func.count()).select_from(MarketCreatorInvitation).where(
            MarketCreatorInvitation.listing_id == MarketListing.id,
            MarketCreatorInvitation.status != 'withdrawn').correlate(MarketListing).scalar_subquery()),
        (MarketListing.kind == 'service', select(func.count()).select_from(MarketConsultation).where(
            MarketConsultation.service_id == MarketListing.id).correlate(MarketListing).scalar_subquery()),
        else_=select(func.count()).select_from(MarketApplication).where(
            MarketApplication.listing_id == MarketListing.id,
            MarketApplication.status != 'withdrawn').correlate(MarketListing).scalar_subquery())
    order = [MarketListing.created_at.desc(), MarketListing.id.desc()]
    if sort == 'featured':
        order = [heat_expr.desc(), MarketListing.created_at.desc(), MarketListing.id.desc()]
    rows = db.execute(select(MarketListing, heat_expr).where(*clauses).order_by(*order).limit(limit).offset(offset)).all()
    outputs = [out for row, heat in rows if (out := public_output(db, row, heat)) is not None]
    return {'items': outputs, 'total': total}


def validate_payload(db, wid, kind, payload):
    if kind == 'demand' and (payload.media_ids or payload.options):
        bad()
    for mid in payload.media_ids:
        own(db, MarketplaceMedia, wid, mid)


def listing_auth(db, actor, wid, kind, *, publish=False):
    return authorize(db, actor, wid, write=True, lock=True,
        kind='client' if kind == 'demand' else 'creator', manager=publish or kind == 'service')


def create_listing(db, actor, wid, data):
    listing_auth(db, actor, wid, data.kind)
    if (data.kind == 'demand') != (data.brief_id is not None):
        bad()
    if data.brief_id:
        find(db, BrandBrief, wid, data.brief_id)
    validate_payload(db, wid, data.kind, data.payload)
    row = MarketListing(workspace_id=wid, kind=data.kind, draft=data.payload.model_dump(mode='json'), brief_id=data.brief_id)
    db.add(row)
    db.flush()
    set_category(db, row, data.category_id)
    return finish(db, actor, wid, row, 'listing.create', listing_output)


def get_listing(db, actor, wid, identifier):
    authorize(db, actor, wid)
    return listing_output(db, own(db, MarketListing, wid, identifier))


def change_listing(db, actor, wid, identifier, data, action):
    authorize(db, actor, wid)
    row = own(db, MarketListing, wid, identifier)
    ws = listing_auth(db, actor, wid, row.kind, publish=action != 'update')
    row = own(db, MarketListing, wid, identifier)
    version(row, data.version)
    if action == 'update':
        validate_payload(db, wid, row.kind, data.payload)
        row.draft = data.payload.model_dump(mode='json')
        if 'category_id' in data.model_fields_set:
            set_category(db, row, data.category_id)
    elif action == 'publish':
        payload = s.MarketPayload.model_validate(row.draft)
        validate_payload(db, wid, row.kind, payload)
        if row.kind == 'work' and not payload.media_ids:
            bad()
        if row.kind == 'demand':
            brief = demand_ready(db, row, published=False)
            if brief is None:
                conflict('marketplace_unavailable')
            payload = payload.model_copy(update={
                'content_type': brief.content_type, 'quantity': brief.quantity,
                'due_date': brief.due_date, 'amount_minor': brief.budget_minor})
            row.demand_version = brief.demand_version
        available = remaining(db, brief) if row.kind == 'demand' else None
        row.status = 'published'
        row.published_version = row.version + 1
        row.published = s.PublicListing(id=row.id, workspace_id=wid, kind=row.kind, publisher_name=ws.name,
            version=row.published_version, payload=payload, available_quantity=available,
            published_at=now()).model_dump(mode='json')
    else:
        row.status = 'draft'
        row.published = None
        row.published_version = None
    bump(row)
    category = db.get(ListingServiceCategory, row.id)
    if category and action != 'update':
        category.published_category_id = category.draft_category_id if action == 'publish' else None
    return finish(db, actor, wid, row, 'listing.' + action, listing_output)


def set_category(db, row, identifier):
    if identifier is not None and (row.kind != 'service' or db.get(ServiceCategory, identifier) is None):
        bad()
    category = db.get(ListingServiceCategory, row.id)
    if category is None and identifier is not None:
        category = ListingServiceCategory(listing_id=row.id)
        db.add(category)
    if category:
        category.draft_category_id = identifier


def profile_output(db, row):
    return {'version': row.version, 'draft': row.draft, 'published': row.published}


def get_profile(db, actor, wid):
    authorize(db, actor, wid)
    row = db.scalar(select(PublicProfile).where(PublicProfile.workspace_id == wid))
    return profile_output(db, row) if row else {'version': 0, 'draft': None, 'published': None}


def change_profile(db, actor, wid, data, action):
    ws = authorize(db, actor, wid, manager=True, lock=True)
    row = db.scalar(select(PublicProfile).where(PublicProfile.workspace_id == wid).execution_options(populate_existing=True))
    if row is None:
        if action != 'update' or data.version != 0:
            conflict()
        row = PublicProfile(workspace_id=wid, draft=data.payload.model_dump(mode='json'))
        db.add(row)
    else:
        version(row, data.version)
        if action == 'update':
            row.draft = data.payload.model_dump(mode='json')
        elif action == 'publish':
            row.published = s.PublicProfileSnapshot(workspace_id=wid, kind=ws.kind,
                version=row.version + 1, payload=s.PublicProfilePayload.model_validate(row.draft),
                published_at=now()).model_dump(mode='json')
        else:
            row.published = None
        bump(row)
    return finish(db, actor, wid, row, 'profile.' + action, profile_output)


def public_profile(db, wid):
    row = db.scalar(select(PublicProfile).where(PublicProfile.workspace_id == wid))
    if row is None or row.published is None:
        missing()
    return row.published


def public_profiles(db, kind, q, limit, offset):
    clauses = [func.jsonb_typeof(PublicProfile.published) == 'object']
    if kind:
        clauses.append(PublicProfile.published['kind'].astext == kind)
    if q:
        clauses.append(or_(PublicProfile.published['payload']['display_name'].astext.ilike(pattern(q), escape='\\'),
            PublicProfile.published['payload']['description'].astext.ilike(pattern(q), escape='\\')))
    return page(db, PublicProfile, clauses, limit, offset, lambda db, row: row.published)


def media_output(db, row):
    return fields(row, s.MarketplaceMediaOut)


def upload(db, actor, wid, file, root):
    authorize(db, actor, wid, write=True, kind='creator', lock=True)
    filename = catalog_media.safe_filename(file.filename)
    try:
        content, mime, extension, width, height = catalog_media.decode(file.file)
    except OSError:
        raise catalog_media.storage_error() from None
    key = uuid4().hex + '.' + extension
    path = catalog_media.path_for(root, key)
    created = False
    try:
        root.mkdir(parents=True, exist_ok=True)
        with path.open('xb') as target:
            created = True
            target.write(content)
        row = MarketplaceMedia(workspace_id=wid, uploaded_by=actor.id, filename=filename, storage_key=key,
                               mime_type=mime, size=len(content), width=width, height=height)
        db.add(row)
        return finish(db, actor, wid, row, 'media.create', media_output)
    except BaseException as exc:
        db.rollback()
        try:
            if created:
                path.unlink(missing_ok=True)
        except OSError:
            raise catalog_media.storage_error() from None
        if isinstance(exc, OSError):
            raise catalog_media.storage_error() from None
        raise


def private_media(db, actor, wid, mid, root):
    authorize(db, actor, wid)
    row = own(db, MarketplaceMedia, wid, mid)
    return catalog_media.read(row, root), row.mime_type


def public_media(db, identifier, mid, root):
    listing, out = public_get(db, identifier)
    if mid not in out.payload.media_ids:
        missing()
    row = own(db, MarketplaceMedia, listing.workspace_id, mid)
    return catalog_media.read(row, root), row.mime_type


def consultation_output(db, row):
    return fields(row, s.ConsultationOut)


def create_consultation(db, actor, wid, data):
    authorize(db, actor, wid, write=True, kind='client')
    source = db.get(MarketListing, data.service_id)
    if not source or source.kind != 'service':
        missing()
    lock_parties(db, wid, source.workspace_id)
    authorize(db, actor, wid, write=True, kind='client')
    old = db.scalar(select(MarketConsultation).where(MarketConsultation.workspace_id == wid, MarketConsultation.request_id == data.request_id))
    if old:
        if old.request_payload != data.model_dump(mode='json'):
            conflict('marketplace_request_conflict')
        return consultation_output(db, old)
    source, snapshot = public_get(db, data.service_id, 'service')
    if snapshot.version != data.service_version:
        conflict()
    options = {o.key: o for o in snapshot.payload.options}
    if not set(data.option_keys) <= options.keys():
        bad()
    amount = snapshot.payload.amount_minor + sum(options[k].amount_minor for k in data.option_keys)
    if amount > 100000000:
        bad()
    brief = brand_briefs.create_brief_in_transaction(db, actor, wid, BriefInput(
        brand_id=data.brand_id, title=data.title, objective=data.title, requirements=data.requirements,
        channel='other', content_type=snapshot.payload.content_type, quantity=snapshot.payload.quantity,
        due_date=data.due_date, budget_minor=amount))
    audit(db, actor.id, 'brand.brief.create', wid, brief_id=str(brief.id))
    row = MarketConsultation(workspace_id=wid, request_id=data.request_id, request_payload=data.model_dump(mode='json'),
        service_id=source.id, service_version=snapshot.version, creator_workspace_id=source.workspace_id,
        creator_name=snapshot.publisher_name, service_snapshot=snapshot.model_dump(mode='json'), option_keys=data.option_keys,
        reference_amount_minor=amount, brief_id=brief.id)
    db.add(row)
    return finish(db, actor, wid, row, 'consultation.create', consultation_output)


def list_consultations(db, actor, wid, limit, offset):
    authorize(db, actor, wid, kind='client')
    return page(db, MarketConsultation, [MarketConsultation.workspace_id == wid], limit, offset, consultation_output)


def get_consultation(db, actor, wid, identifier):
    authorize(db, actor, wid, kind='client')
    return consultation_output(db, own(db, MarketConsultation, wid, identifier))


def invite_cooperation(db, actor, wid, creator_id, creator_name, brief_id, brief_version, *, service_source=None):
    partner = db.scalar(select(BrandPartner).where(BrandPartner.workspace_id == wid,
        BrandPartner.creator_workspace_id == creator_id, BrandPartner.archived.is_(False)).order_by(BrandPartner.created_at, BrandPartner.id).limit(1))
    if partner is None:
        partner = BrandPartner(workspace_id=wid, creator_workspace_id=creator_id, name=creator_name, kind='team', email=None, contact='')
        db.add(partner)
        db.flush()
        audit(db, actor.id, 'brand.partner.create', wid, partner_id=str(partner.id))
    try:
        return cooperations.create_in_transaction(db, actor, wid, CooperationInput(brief_id=brief_id,
            brief_version=brief_version, partner_id=partner.id, creator_workspace_id=creator_id,
            share_product_facts=False, shared_media_ids=[]), service_source=service_source)
    except ApiError as exc:
        if exc.status == 409:
            conflict('marketplace_unavailable')
        raise


def invite_consultation(db, actor, wid, identifier, data):
    authorize(db, actor, wid, kind='client', manager=True)
    row = own(db, MarketConsultation, wid, identifier)
    lock_parties(db, wid, row.creator_workspace_id)
    authorize(db, actor, wid, kind='client', manager=True)
    row = own(db, MarketConsultation, wid, identifier)
    if row.cooperation_id:
        return consultation_output(db, row)
    version(row, data.version)
    _, snapshot = public_get(db, row.service_id, 'service')
    if snapshot.version != row.service_version:
        conflict()
    brief = find(db, BrandBrief, wid, row.brief_id)
    if brief.version != data.brief_version:
        conflict()
    if brief.status != 'ready' or remaining(db, brief) <= 0:
        conflict('marketplace_unavailable')
    published = row.service_snapshot
    payload = published['payload']
    selected = {option['key']: option for option in payload['options']}
    shared_source = {'listing_id': str(row.service_id), 'version': row.service_version,
        'title': payload['title'], 'base_amount_minor': payload['amount_minor'],
        'selected_options': [{'key': key, 'title': selected[key]['label'], 'amount_minor': selected[key]['amount_minor']} for key in row.option_keys]}
    row.cooperation_id = invite_cooperation(db, actor, wid, row.creator_workspace_id, row.creator_name, row.brief_id, data.brief_version, service_source=shared_source).id
    bump(row)
    return finish(db, actor, wid, row, 'consultation.invite', consultation_output)


def application_current(db, row):
    source = db.get(MarketListing, row.listing_id)
    out = public_output(db, source)
    return bool(out and out.version == row.listing_version and source.demand_version == row.demand_version and row.quantity <= out.available_quantity)


def application_output(db, row):
    return fields(row, s.ApplicationOut, source_current=application_current(db, row))


def create_application(db, actor, wid, data):
    authorize(db, actor, wid, kind='creator', manager=True)
    source = db.get(MarketListing, data.listing_id)
    if not source or source.kind != 'demand':
        missing()
    lock_parties(db, source.workspace_id, wid)
    ws = authorize(db, actor, wid, kind='creator', manager=True)
    old = db.scalar(select(MarketApplication).where(MarketApplication.listing_id == data.listing_id, MarketApplication.creator_workspace_id == wid))
    if old:
        if (old.listing_version, old.message, old.quantity) != (data.listing_version, data.message, data.quantity):
            conflict('marketplace_application_exists')
        return application_output(db, old)
    source, snapshot = public_get(db, data.listing_id, 'demand')
    if snapshot.version != data.listing_version:
        conflict()
    if data.quantity > snapshot.available_quantity:
        conflict('marketplace_unavailable')
    row = MarketApplication(listing_id=source.id, listing_version=snapshot.version, demand_version=source.demand_version,
        listing_snapshot=snapshot.model_dump(mode='json'), creator_workspace_id=wid, creator_name=ws.name,
        message=data.message, quantity=data.quantity)
    db.add(row)
    return finish(db, actor, wid, row, 'application.create', application_output)


def list_applications(db, actor, wid, limit, offset, listing_id=None):
    authorize(db, actor, wid, kind='client' if listing_id else 'creator')
    if listing_id:
        listing = own(db, MarketListing, wid, listing_id)
        if listing.kind != 'demand':
            missing()
        clauses = [MarketApplication.listing_id == listing_id]
    else:
        clauses = [MarketApplication.creator_workspace_id == wid]
    return page(db, MarketApplication, clauses, limit, offset, application_output)


def change_application(db, actor, wid, identifier, data, action):
    authorize(db, actor, wid)
    row = db.get(MarketApplication, identifier)
    source = db.get(MarketListing, row.listing_id) if row else None
    if row is None or wid not in {row.creator_workspace_id, source.workspace_id}:
        missing()
    expected = row.creator_workspace_id if action == 'withdraw' else source.workspace_id
    if wid != expected:
        raise ApiError(403, 'forbidden', 'Action is not available on this side')
    lock_parties(db, source.workspace_id, row.creator_workspace_id)
    authorize(db, actor, wid, manager=True)
    row = db.scalar(select(MarketApplication).where(MarketApplication.id == identifier).execution_options(populate_existing=True))
    source = db.scalar(select(MarketListing).where(MarketListing.id == row.listing_id).execution_options(populate_existing=True))
    if action == 'invite' and row.cooperation_id:
        return application_output(db, row)
    version(row, data.version)
    if row.status != 'submitted':
        conflict('marketplace_unavailable')
    if action == 'invite':
        if not application_current(db, row):
            conflict('marketplace_unavailable')
        brief = find(db, BrandBrief, wid, source.brief_id)
        if brief.version != data.brief_version:
            conflict()
        row.cooperation_id = invite_cooperation(db, actor, wid, row.creator_workspace_id, row.creator_name, brief.id, data.brief_version).id
        row.status = 'invited'
    else:
        row.status = 'withdrawn' if action == 'withdraw' else 'declined'
    bump(row)
    return finish(db, actor, wid, row, 'application.' + action, application_output)


def lock_creator_pair(db, sender, target):
    # Same sender-then-target order as messaging conversation creation for accepted invitations.
    lock_parties(db, sender, target)


def invitation_output(db, row):
    sender = db.get(Workspace, row.workspace_id)
    return fields(row, s.CreatorInvitationOut,
        sender_name=sender.name if sender else '',
        listing_title=(row.listing_snapshot.get('payload') or {}).get('title', ''))


def create_creator_invitation(db, actor, wid, data):
    authorize(db, actor, wid, write=True, kind='creator', manager=True)
    source = db.get(MarketListing, data.listing_id)
    if not source or source.kind != 'work':
        missing()
    target_id = source.workspace_id
    if target_id == wid:
        bad()
    lock_creator_pair(db, wid, target_id)
    authorize(db, actor, wid, write=True, kind='creator', manager=True)
    source, snapshot = public_get(db, data.listing_id, 'work')
    if snapshot.version != data.listing_version:
        conflict()
    target = db.get(Workspace, target_id)
    if target is None or target.kind != 'creator':
        missing()
    old = db.scalar(select(MarketCreatorInvitation).where(
        MarketCreatorInvitation.workspace_id == wid,
        MarketCreatorInvitation.target_workspace_id == target_id,
        MarketCreatorInvitation.listing_id == source.id))
    if old:
        if (old.listing_version, old.message) == (snapshot.version, data.message):
            return invitation_output(db, old)
        conflict('marketplace_invitation_exists')
    row = MarketCreatorInvitation(workspace_id=wid, target_workspace_id=target_id, listing_id=source.id,
        listing_version=snapshot.version, listing_snapshot=snapshot.model_dump(mode='json'),
        target_name=target.name, message=data.message)
    db.add(row)
    return finish(db, actor, wid, row, 'invitation.create', invitation_output)


def list_creator_invitations(db, actor, wid, direction, limit, offset):
    authorize(db, actor, wid, kind='creator')
    clauses = [MarketCreatorInvitation.target_workspace_id == wid] if direction == 'received' else [
        MarketCreatorInvitation.workspace_id == wid]
    return page(db, MarketCreatorInvitation, clauses, limit, offset, invitation_output)


def change_creator_invitation(db, actor, wid, identifier, data, action):
    authorize(db, actor, wid, kind='creator')
    row = db.get(MarketCreatorInvitation, identifier)
    if row is None or wid not in {row.workspace_id, row.target_workspace_id}:
        missing()
    expected = row.workspace_id if action == 'withdraw' else row.target_workspace_id
    if wid != expected:
        raise ApiError(403, 'forbidden', 'Action is not available on this side')
    lock_creator_pair(db, row.workspace_id, row.target_workspace_id)
    authorize(db, actor, wid, kind='creator', manager=True)
    # row is re-read after locking to verify the version and pending state.
    row = db.scalar(select(MarketCreatorInvitation).where(
        MarketCreatorInvitation.id == identifier).execution_options(populate_existing=True))
    version(row, data.version)
    if row.status != 'pending':
        conflict('marketplace_invitation_state')
    if action == 'withdraw':
        row.status = 'withdrawn'
    elif action == 'decline':
        row.status = 'declined'
    else:
        row.status = 'accepted'
        conversation = db.scalar(select(MessagingConversation).where(
            MessagingConversation.source_kind == 'creator_invitation',
            MessagingConversation.source_id == row.id).execution_options(populate_existing=True))
        if conversation is None:
            title = '协作邀请：' + str((row.listing_snapshot.get('payload') or {}).get('title') or '作品')
            conversation = MessagingConversation(source_kind='creator_invitation', source_id=row.id,
                brand_workspace_id=row.workspace_id, creator_workspace_id=row.target_workspace_id,
                title=title[:120], created_by=actor.id)
            db.add(conversation)
            db.flush()
            audit(db, actor.id, 'messaging.create', wid, conversation_id=str(conversation.id))
        row.conversation_id = conversation.id
    bump(row)
    return finish(db, actor, wid, row, 'invitation.' + action, invitation_output)
