"""Authorized current-source projections. Reads never mutate business state."""
from datetime import timedelta
from uuid import UUID
from zoneinfo import ZoneInfo
from sqlalchemy import or_, select
from sqlalchemy.dialects.postgresql import insert
from app.errors import ApiError
from app.models import AuditEvent, Cooperation, CooperationQuote, Membership, User, Workspace, now
from app.inbox_models import InboxReadReceipt
from app.resource_models import ResourceBooking, ResourceBookingItem, TeamResource
from app.services.common import membership
from app.models import (Brand, BrandBrief, BrandProposal, BrandProject, BrandTask, BrandSubmission,
    BrandChange, CooperationChange, CreatorProductionTask, CreatorProductionSubmission)
from app.library_models import LibraryAsset, LibraryReuse

MANAGERS = {'owner', 'admin'}
SHANGHAI = ZoneInfo('Asia/Shanghai')
COOP_ACTIONS = {'cooperation.' + a for a in ('invited', 'accepted', 'declined', 'revoked', 'expired', 'quote.submitted', 'quote.changes_requested', 'confirmed')}
BOOKING_ACTIONS = {'resource.booking.' + a for a in ('create', 'reschedule', 'cancel', 'rescheduled', 'cancelled')}
DELIVERY_ACTIONS = {'brand.submission.create', 'brand.submission.review', 'production.task.submit', 'production.page.submit'}
CHANGE_ACTIONS = {'cooperation.change.' + a for a in ('proposed', 'applied', 'rejected', 'withdrawn')}
INTERNAL_ACTIONS = {'brand.proposal.create', 'brand.proposal.update', 'brand.change.create', 'brand.change.review'}
LIBRARY_ACTIONS = {'library.' + a for a in ('reuse_create', 'reuse_approved', 'reuse_rejected', 'reuse_cancelled')}
ACTIONS = COOP_ACTIONS | BOOKING_ACTIONS | DELIVERY_ACTIONS | CHANGE_ACTIONS | INTERNAL_ACTIONS | LIBRARY_ACTIONS
TITLES = dict(zip(sorted(COOP_ACTIONS), ['合作已接受', '合作已确认', '合作已拒绝', '合作已过期', '合作邀请已发出', '报价有修改要求', '报价已提交', '合作已撤销']))
TITLES.update({'resource.booking.create': '预约已创建', 'resource.booking.reschedule': '预约已改期', 'resource.booking.cancel': '预约已取消'})
TITLES.update({'resource.booking.rescheduled': '预约已改期', 'resource.booking.cancelled': '预约已取消'})
TITLES.update({'brand.submission.create': '成果已提交', 'brand.submission.review': '成果有审阅更新',
    'production.task.submit': '成果已提交', 'production.page.submit': '详情页已提交',
    'cooperation.change.proposed': '双边变更已提出', 'cooperation.change.applied': '双边变更已生效',
    'cooperation.change.rejected': '双边变更已拒绝', 'cooperation.change.withdrawn': '双边变更已撤回',
    'brand.proposal.create': '方案已记录', 'brand.proposal.update': '方案已更新',
    'brand.change.create': '内部变更已提出', 'brand.change.review': '内部变更有审阅更新',
    'library.reuse_create': '复用申请已提出', 'library.reuse_approved': '复用申请已批准',
    'library.reuse_rejected': '复用申请已拒绝', 'library.reuse_cancelled': '复用申请已取消'})


def fail():
    raise ApiError(404, 'inbox_not_found', 'Inbox source not found')


def member(db, wid, actor, lock=False):
    if lock:
        db.scalar(select(Workspace).where(Workspace.id == wid).with_for_update().execution_options(populate_existing=True))
    m = membership(db, wid, actor.id)
    if m is None:
        fail()
    return m


def identifier(details, key):
    value = details.get(key)
    if not isinstance(value, str) or str(UUID(value)) != value.lower():
        raise ValueError('Invalid source ID')
    return UUID(value)


def booking_allowed(db, b, wid, m):
    if b.workspace_id != wid or m.role == 'viewer':
        return False
    if b.project_id:
        from app.services.resource_scheduling import target_context
        try:
            side, _, _, _ = target_context(db, db.get(User, m.user_id), wid, b.project_id, b.task_id)
            if side != b.target_side:
                return False
        except ApiError:
            return False
    return m.role in MANAGERS or db.scalar(select(TeamResource.id).join(ResourceBookingItem,
        (ResourceBookingItem.resource_id == TeamResource.id) & (ResourceBookingItem.workspace_id == wid))
        .where(ResourceBookingItem.booking_id == b.id, TeamResource.workspace_id == wid,
               TeamResource.kind == 'person', TeamResource.user_id == m.user_id)) is not None


def booking_href(wid, b):
    day = b.starts_at.astimezone(SHANGHAI).date()
    monday = day - timedelta(days=day.weekday())
    return f'/app/{wid}/resources?booking_id={b.id}&week={monday}'


def project_event(db, e, wid, m):
    d = e.details
    if not isinstance(d, dict):
        return None
    if e.action in COOP_ACTIONS:
        c = db.get(Cooperation, identifier(d, 'cooperation_id'))
        if c is None or e.workspace_id != c.brand_workspace_id or wid not in (c.brand_workspace_id, c.creator_workspace_id) or m.role not in MANAGERS:
            return None
        return 'cooperation', c.title, f'/app/{wid}/cooperations/{c.id}'
    if e.action in BOOKING_ACTIONS:
        b = db.get(ResourceBooking, identifier(d, 'resource_id'))
        if b is not None and e.workspace_id == wid and booking_allowed(db, b, wid, m):
            return 'schedule', b.title, booking_href(wid, b)
    if e.action in DELIVERY_ACTIONS:
        return delivery_event(db, e, wid, m)
    if e.action in CHANGE_ACTIONS:
        row = db.get(CooperationChange, identifier(d, 'change_id'))
        c = db.get(Cooperation, row.cooperation_id) if row else None
        p = db.get(BrandProject, row.project_id) if row else None
        if (row and c and p and c.status == 'confirmed' and c.project_id == p.id
                and (row.brand_workspace_id, row.creator_workspace_id) == (c.brand_workspace_id, c.creator_workspace_id)
                and p.workspace_id == c.brand_workspace_id and e.workspace_id == c.brand_workspace_id
                and identifier(d, 'cooperation_id') == c.id and identifier(d, 'project_id') == p.id
                and wid in (c.brand_workspace_id, c.creator_workspace_id) and m.role in MANAGERS):
            return 'change', row.title, f'/app/{wid}/cooperations/{c.id}/changes'
    if e.action in INTERNAL_ACTIONS and e.workspace_id == wid and m.role in MANAGERS:
        proposal = e.action.startswith('brand.proposal.')
        row = db.get(BrandProposal if proposal else BrandChange, identifier(d, 'proposal_id' if proposal else 'change_id'))
        parent = db.get(BrandBrief if proposal else BrandProject, row.brief_id if proposal else row.project_id) if row else None
        if row and parent and row.workspace_id == parent.workspace_id == wid and row.brand_id == parent.brand_id:
            if not proposal and identifier(d, 'project_id') != parent.id:
                return None
            return ('cooperation' if proposal else 'change', parent.title,
                f'/app/{wid}/briefs/{parent.id}' if proposal else f'/app/{wid}/projects/{parent.id}')
    if e.action in LIBRARY_ACTIONS and e.workspace_id == wid:
        row = db.get(LibraryReuse, identifier(d, 'record_id'))
        if row and reuse_allowed(db, row, wid, m):
            return 'library', db.get(LibraryAsset, row.asset_id).title, f'/app/{wid}/library?reuse_id={row.id}'
    return None


def project_cooperation(db, p):
    return db.scalar(select(Cooperation).where(Cooperation.project_id == p.id,
        Cooperation.brand_workspace_id == p.workspace_id, Cooperation.status == 'confirmed'))


def delivery_event(db, e, wid, m):
    d = e.details
    p = db.get(BrandProject, identifier(d, 'project_id'))
    if p is None or m.role == 'viewer':
        return None
    c = project_cooperation(db, p)
    if e.action.startswith('production.'):
        private = db.get(CreatorProductionTask, identifier(d, 'task_id'))
        if not c or e.workspace_id != c.creator_workspace_id or not private or private.project_id != p.id or not private.brand_task_id:
            return None
        link = db.scalar(select(CreatorProductionSubmission).where(CreatorProductionSubmission.task_id == private.id,
            CreatorProductionSubmission.project_id == p.id).join(BrandSubmission, BrandSubmission.id == CreatorProductionSubmission.brand_submission_id)
            .order_by(BrandSubmission.sequence.desc()).limit(1))
        formal = db.get(BrandSubmission, link.brand_submission_id) if link else None
    else:
        formal = db.get(BrandSubmission, identifier(d, 'submission_id'))
        if e.workspace_id != p.workspace_id or formal is None:
            return None
        link = db.scalar(select(CreatorProductionSubmission).where(CreatorProductionSubmission.brand_submission_id == formal.id))
        private = db.get(CreatorProductionTask, link.task_id) if link else None
    task = db.get(BrandTask, formal.task_id) if formal else None
    if (c and (private is None or link is None)) or not task or (formal.workspace_id, formal.brand_id, formal.project_id) != (p.workspace_id, p.brand_id, p.id) or (task.workspace_id, task.brand_id, task.project_id) != (p.workspace_id, p.brand_id, p.id):
        return None
    if private and (not link or link.project_id != p.id or private.project_id != p.id or private.brand_task_id != task.id):
        return None
    if wid == p.workspace_id:
        if m.role not in MANAGERS and (c is not None or task.assignee_id != m.user_id):
            return None
        tid = task.id
    elif c and wid == c.creator_workspace_id and private:
        if m.role not in MANAGERS and private.assignee_id != m.user_id:
            return None
        tid = private.id
    else:
        return None
    return 'delivery', task.title, f'/app/{wid}/projects/{p.id}?task={tid}'


def reuse_allowed(db, row, wid, m):
    if row.workspace_id != wid or m.role == 'viewer' or (m.role not in MANAGERS and row.created_by != m.user_id):
        return False
    from app.services import accepted_library as library
    a = db.get(LibraryAsset, row.asset_id)
    if a is None or a.workspace_id != wid:
        return False
    try:
        p, formal, _, kind = library.source(db, wid, a.submission_id)
        brand, product = library.source_scope(db, p, formal)
        library.target(db, wid, row.target_kind, row.target_id)
        return (a.brand_id == brand and a.product_id == product and a.source_project_id == p.id
            and a.source_task_id == formal.task_id and a.sequence == formal.sequence
            and a.accepted_at == formal.reviewed_at and a.content_type == kind)
    except (ApiError, ValueError, TypeError, KeyError):
        return False


def notifications(db, actor, wid, category=None, unread_only=False, as_of=None, limit=24, offset=0):
    m = member(db, wid, actor)
    current = now()
    rolling_start = current - timedelta(days=30)
    if as_of is not None and (as_of.tzinfo is None or as_of > current or as_of < rolling_start):
        raise ApiError(422, 'invalid_input', 'Invalid event upper bound')
    upper = as_of or current
    lower = max(rolling_start, m.created_at)
    sides = select(Cooperation.brand_workspace_id).where(Cooperation.creator_workspace_id == wid).union(
        select(Cooperation.creator_workspace_id).where(Cooperation.brand_workspace_id == wid))
    q = select(AuditEvent).where(AuditEvent.action.in_(ACTIONS),
        or_(AuditEvent.workspace_id == wid, AuditEvent.workspace_id.in_(sides)),
        AuditEvent.created_at >= lower, AuditEvent.created_at <= upper,
        or_(AuditEvent.actor_id.is_(None), AuditEvent.actor_id != actor.id)).order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
    reads = set(db.scalars(select(InboxReadReceipt.event_id).where(InboxReadReceipt.workspace_id == wid, InboxReadReceipt.membership_id == m.id)))
    items = []
    unread = 0
    for e in db.scalars(q):
        try:
            source = project_event(db, e, wid, m)
        except (ValueError, TypeError, KeyError):
            source = None
        if source is None:
            continue
        kind, title, href = source
        read = e.id in reads
        unread += not read
        if (category is not None and kind != category) or (unread_only and read):
            continue
        sides = {wid, e.workspace_id}
        if e.action in COOP_ACTIONS | CHANGE_ACTIONS:
            c = db.get(Cooperation, identifier(e.details, 'cooperation_id'))
            sides.update((c.brand_workspace_id, c.creator_workspace_id))
        elif e.action in DELIVERY_ACTIONS:
            p = db.get(BrandProject, identifier(e.details, 'project_id'))
            c = project_cooperation(db, p)
            if c:
                sides.update((c.brand_workspace_id, c.creator_workspace_id))
        user = db.scalar(select(User).join(Membership, Membership.user_id == User.id).where(
            User.id == e.actor_id, Membership.workspace_id.in_(sides)).limit(1)) if e.actor_id else None
        items.append(dict(id=e.id, category=kind, title=TITLES[e.action], resource_title=title,
            source_href=href, actor_name=user.name if user else None, occurred_at=e.created_at, read=read))
    return dict(items=items[offset:None if limit is None else offset + limit], total=len(items), unread_count=unread, as_of=upper, window_start=lower)


def mark_read(db, actor, wid, ids):
    m = member(db, wid, actor, lock=True)
    page = notifications(db, actor, wid, limit=None)
    allowed = {i['id'] for i in page['items']}
    if not set(ids) <= allowed:
        fail()
    for eid in ids:
        db.execute(insert(InboxReadReceipt).values(workspace_id=wid, membership_id=m.id, event_id=eid).on_conflict_do_nothing())
    db.commit()
    return dict(event_ids=ids, read=True)


def todo(kind, row, title, resource_title, href, label, current, due=None, starts=None, due_label=None):
    day = starts.astimezone(SHANGHAI).date() if starts else due
    today = current.astimezone(SHANGHAI).date()
    priority = 'normal' if day is None else ('overdue' if day < today else 'today' if day == today else 'upcoming' if day <= today + timedelta(days=7) else 'normal')
    return dict(id=f'{kind}:{row.id}', category=kind, title=title, resource_title=resource_title,
        source_href=href, status_label=label, priority=priority, due_date=day, starts_at=starts, due_label=due_label)


def todos(db, actor, wid, category=None, limit=24, offset=0):
    m = member(db, wid, actor)
    current = now()
    items = []
    if m.role != 'viewer':
        for p in db.scalars(select(BrandProject).where(BrandProject.status == 'active')):
            c = project_cooperation(db, p)
            if wid != p.workspace_id and (c is None or wid != c.creator_workspace_id):
                continue
            brand = db.get(Brand, p.brand_id)
            if not brand or brand.archived:
                continue
            creator_side = wid != p.workspace_id
            model = CreatorProductionTask if creator_side else BrandTask
            if not creator_side or not p.creator_completed_at:
                for t in db.scalars(select(model).where(model.project_id == p.id)):
                    if t.status in {'todo', 'in_progress', 'changes_requested'} and t.assignee_id == actor.id and (creator_side or c is None):
                        label = '待交接确认' if not creator_side and (t.handover_required or t.acknowledged_source_version != p.source_version) else {'todo': '待制作', 'in_progress': '制作中', 'changes_requested': '待修改'}[t.status]
                        items.append(todo('task', t, '制作任务', t.title, f'/app/{wid}/projects/{p.id}?task={t.id}', label, current, due=t.due_date, due_label='任务截止日'))
                    if not creator_side and m.role in MANAGERS and t.status == 'submitted':
                        latest = db.scalar(select(BrandSubmission).where(BrandSubmission.task_id == t.id).order_by(BrandSubmission.sequence.desc()).limit(1))
                        if latest and latest.decision == 'pending':
                            items.append(todo('review', t, '审阅正式交付', t.title, f'/app/{wid}/projects/{p.id}?task={t.id}', '待审阅', current, due=p.due_date, due_label='交付日期'))
            if m.role in MANAGERS and not p.creator_completed_at:
                if c:
                    for ch in db.scalars(select(CooperationChange).where(CooperationChange.cooperation_id == c.id, CooperationChange.project_id == p.id, CooperationChange.status == 'pending', CooperationChange.base_terms_version == p.terms_version)):
                        confirmed = ch.creator_confirmed_at if creator_side else ch.brand_confirmed_at
                        if confirmed is None:
                            items.append(todo('change', ch, '确认双边变更', ch.title, f'/app/{wid}/cooperations/{c.id}/changes', '待确认', current))
                elif not creator_side:
                    for ch in db.scalars(select(BrandChange).where(BrandChange.workspace_id == wid, BrandChange.project_id == p.id, BrandChange.status == 'pending', BrandChange.base_terms_version == p.terms_version)):
                        items.append(todo('change', ch, '审阅内部变更', ch.title, f'/app/{wid}/projects/{p.id}', '待审阅', current))
    if m.role in MANAGERS:
        for row in db.scalars(select(LibraryReuse).where(LibraryReuse.workspace_id == wid, LibraryReuse.status == 'pending')):
            if reuse_allowed(db, row, wid, m):
                items.append(todo('reuse', row, '审阅复用申请', db.get(LibraryAsset, row.asset_id).title, f'/app/{wid}/library?reuse_id={row.id}', '待审阅', current))
    if m.role in MANAGERS:
        for c in db.scalars(select(Cooperation).where(or_(Cooperation.brand_workspace_id == wid, Cooperation.creator_workspace_id == wid))):
            q = db.scalar(select(CooperationQuote).where(CooperationQuote.cooperation_id == c.id).order_by(CooperationQuote.sequence.desc()).limit(1))
            invitation = c.status == 'pending' and c.expires_at > current and wid == c.creator_workspace_id
            quote_expired = q is not None and q.valid_until is not None and q.valid_until <= current
            quotation = c.status == 'accepted' and ((wid == c.creator_workspace_id and (q is None or q.status in {'draft', 'changes_requested'} or quote_expired)) or (wid == c.brand_workspace_id and q is not None and q.status == 'submitted' and not quote_expired))
            if invitation or quotation:
                items.append(todo('quotation', c, '回应合作邀请' if invitation else '修订过期报价' if quote_expired else '核对报价' if wid == c.brand_workspace_id else '准备报价', c.title,
                    f'/app/{wid}/cooperations/{c.id}', '待回应' if invitation else '报价已过期，待修订' if quote_expired else '待核对' if wid == c.brand_workspace_id else '待报价', current,
                    due=c.expires_at.astimezone(SHANGHAI).date() if invitation else None, due_label='邀请有效至' if invitation else None))
    for b in db.scalars(select(ResourceBooking).where(ResourceBooking.workspace_id == wid, ResourceBooking.state == 'confirmed', ResourceBooking.ends_at > current, ResourceBooking.starts_at <= current + timedelta(days=7))):
        if booking_allowed(db, b, wid, m):
            items.append(todo('booking', b, '预约日程', b.title, booking_href(wid, b), '进行中' if b.starts_at <= current else '待开始', current, starts=b.starts_at, due_label='预约开始'))
    counts = dict(total=len(items), **{p: sum(i['priority'] == p for i in items) for p in ('overdue', 'today', 'upcoming')})
    filtered = [i for i in items if category is None or i['category'] == category]
    filtered.sort(key=lambda i: (['overdue', 'today', 'upcoming', 'normal'].index(i['priority']), str(i['due_date'] or '9999'), i['id']))
    return dict(items=filtered[offset:offset + limit], total=len(filtered), counts=counts, evaluated_at=current)
