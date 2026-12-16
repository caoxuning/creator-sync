from datetime import timedelta, timezone
from uuid import uuid4

from sqlalchemy import delete, func, select

from app import resource_schemas as s
from app.errors import ApiError
from app.models import Brand, BrandProject, BrandTask, Cooperation, CreatorProductionTask, Membership, User, Workspace, now
from app.resource_models import ResourceBooking, ResourceBookingItem, ResourceUnavailability, TeamResource
from app.services.brand_common import bump, fields, pattern
from app.services.common import access, audit, membership, require_manager

SHANGHAI = timezone(timedelta(hours=8))
TERMINAL = {'accepted', 'cancelled'}


def fail(code, status=409):
    raise ApiError(status, code, 'Scheduling request cannot be applied; refresh and retry')


def find(db, model, wid, identifier, *, lock=False):
    query = select(model).where(model.workspace_id == wid, model.id == identifier)
    row = db.scalar((query.with_for_update() if lock else query).execution_options(populate_existing=True))
    if row is None:
        fail('resource_not_found', 404)
    return row


def authorize(db, actor, wid, *, lock=False, manager=False):
    try:
        workspace, member = access(db, wid, actor, lock=lock)
    except ApiError:
        fail('resource_not_found', 404)
    if manager:
        require_manager(member)
    return workspace, member


def resource_output(db, row):
    member = membership(db, row.workspace_id, row.user_id) if row.user_id else None
    return fields(row, s.ResourceOut,
        member_name=db.get(User, row.user_id).name if row.user_id else None,
        eligible=not row.archived and (row.kind != 'person' or (member is not None and member.role != 'viewer')))


def version(row, expected):
    if row.version != expected:
        fail('resource_version_conflict')


def payload(actor, data, **extra):
    return {'actor_id': str(actor.id), 'input': data.original_input, **extra}


def replay(db, model, wid, data, body):
    row = db.scalar(select(model).where(model.workspace_id == wid, model.request_id == data.request_id))
    if row is not None and row.request_payload != body:
        fail('resource_request_conflict')
    return row


def finish(db, actor, wid, row, action, output):
    db.flush()
    audit(db, actor.id, 'resource.' + action, wid, resource_id=str(row.id))
    db.flush()
    result = output()
    db.commit()
    return result


def list_resources(db, actor, wid, kind, q, archived, limit, offset):
    authorize(db, actor, wid)
    clauses = [TeamResource.workspace_id == wid, TeamResource.archived == archived]
    if kind:
        clauses.append(TeamResource.kind == kind)
    if q:
        clauses.append(TeamResource.name.ilike(pattern(q)))
    return page(db, TeamResource, clauses, limit, offset, lambda row: resource_output(db, row))


def page(db, model, clauses, limit, offset, output):
    total = db.scalar(select(func.count()).select_from(model).where(*clauses))
    rows = db.scalars(select(model).where(*clauses).order_by(model.created_at, model.id).limit(limit).offset(offset))
    return {'items': [output(r) for r in rows], 'total': total}


def read_resource(db, actor, wid, rid):
    authorize(db, actor, wid)
    return resource_output(db, find(db, TeamResource, wid, rid))


def create_resource(db, actor, wid, data):
    authorize(db, actor, wid, lock=True, manager=True)
    body = payload(actor, data)
    old = replay(db, TeamResource, wid, data, body)
    if old:
        return resource_output(db, old)
    if data.kind == 'person':
        member = membership(db, wid, data.user_id)
        if member is None or member.role == 'viewer':
            fail('resource_ineligible')
        if db.scalar(select(TeamResource.id).where(TeamResource.workspace_id == wid, TeamResource.user_id == data.user_id)):
            fail('resource_request_conflict')
    row = TeamResource(workspace_id=wid, created_by=actor.id, request_payload=body, **data.model_dump())
    db.add(row)
    return finish(db, actor, wid, row, 'create', lambda: resource_output(db, row))


def patch_resource(db, actor, wid, rid, data):
    authorize(db, actor, wid, lock=True, manager=True)
    row = find(db, TeamResource, wid, rid, lock=True)
    version(row, data.version)
    if data.archived:
        if db.scalar(select(ResourceBooking.id).join(ResourceBookingItem,
                ResourceBookingItem.booking_id == ResourceBooking.id).where(
                ResourceBooking.workspace_id == wid, ResourceBookingItem.resource_id == rid,
                ResourceBooking.state == 'confirmed', ResourceBooking.ends_at > now()).limit(1)):
            fail('resource_in_use')
    for key, value in data.model_dump(exclude_unset=True, exclude={'version'}).items():
        setattr(row, key, value)
    bump(row)
    return finish(db, actor, wid, row, 'update', lambda: resource_output(db, row))


def self_manager(member, actor, resource):
    return member.role in {'owner', 'admin'} or (member.role == 'member' and resource.kind == 'person' and resource.user_id == actor.id)


def unavailable_output(row, can_manage):
    return fields(row, s.UnavailabilityOut, can_manage=can_manage)


def interval(start, end, days=62):
    if end <= start or end - start > timedelta(days=days):
        fail('invalid_input', 422)


def list_unavailability(db, actor, wid, rid, start, end, limit, offset):
    _, member = authorize(db, actor, wid)
    interval(start, end)
    row = find(db, TeamResource, wid, rid)
    return page(db, ResourceUnavailability, [ResourceUnavailability.workspace_id == wid,
        ResourceUnavailability.resource_id == rid, ResourceUnavailability.starts_at < end,
        ResourceUnavailability.ends_at > start], limit, offset,
        lambda r: unavailable_output(r, self_manager(member, actor, row)))


def create_unavailability(db, actor, wid, rid, data):
    _, member = authorize(db, actor, wid, lock=True)
    row = find(db, TeamResource, wid, rid, lock=True)
    if not self_manager(member, actor, row):
        fail('forbidden', 403)
    body = payload(actor, data, resource_id=str(rid))
    old = replay(db, ResourceUnavailability, wid, data, body)
    if old:
        return unavailable_output(old, True)
    version(row, data.resource_version)
    if not resource_output(db, row).eligible:
        fail('resource_ineligible')
    if conflicts(db, wid, [rid], data.starts_at, data.ends_at, bookings_only=True):
        fail('schedule_conflict')
    entry = ResourceUnavailability(workspace_id=wid, resource_id=rid, created_by=actor.id,
        request_payload=body, **data.model_dump(exclude={'resource_version'}))
    db.add(entry)
    return finish(db, actor, wid, entry, 'unavailability.create', lambda: unavailable_output(entry, True))


def cancel_unavailability(db, actor, wid, rid, uid, data):
    _, member = authorize(db, actor, wid, lock=True)
    resource = find(db, TeamResource, wid, rid, lock=True)
    if not self_manager(member, actor, resource):
        fail('forbidden', 403)
    row = find(db, ResourceUnavailability, wid, uid, lock=True)
    if row.resource_id != rid:
        fail('resource_not_found', 404)
    version(resource, data.resource_version)
    version(row, data.version)
    if row.cancelled:
        fail('resource_version_conflict')
    row.cancelled = True
    bump(row)
    return finish(db, actor, wid, row, 'unavailability.cancel', lambda: unavailable_output(row, True))


def project_query(wid, side):
    if side == 'brand':
        return select(BrandProject).where(BrandProject.workspace_id == wid)
    return select(BrandProject).join(Cooperation, Cooperation.project_id == BrandProject.id).where(
        Cooperation.creator_workspace_id == wid, Cooperation.status == 'confirmed')


def active_project(db, project):
    from app.services.cooperation_terminations import record
    termination = record(db, project.id)
    if termination is not None and termination.status == 'terminated':
        return False
    brand = db.get(Brand, project.brand_id, populate_existing=True)
    return project.status == 'active' and not project.creator_completed_at and brand is not None and not brand.archived


def target_context(db, actor, wid, pid=None, tid=None, *, write=False, manager=False):
    workspace, member = authorize(db, actor, wid)
    side: s.Side = 'brand' if workspace.kind == 'client' else 'creator'
    project = task = None
    if pid is not None:
        project = db.scalar(project_query(wid, side).where(BrandProject.id == pid).execution_options(populate_existing=True))
        if project is None:
            fail('resource_not_found', 404)
    if write:
        identifiers = [wid]
        if project:
            cooperation = db.scalar(select(Cooperation).where(Cooperation.project_id == pid, Cooperation.status == 'confirmed'))
            identifiers = [project.workspace_id]
            if cooperation:
                identifiers.append(cooperation.creator_workspace_id)
        # Every linked writer follows the existing bilateral order before any resource lock.
        for identifier in dict.fromkeys(identifiers):
            db.scalar(select(Workspace).where(Workspace.id == identifier).with_for_update().execution_options(populate_existing=True))
        _, member = authorize(db, actor, wid, manager=manager)
        if pid:
            project = db.scalar(project_query(wid, side).where(BrandProject.id == pid)
                .with_for_update(of=BrandProject).execution_options(populate_existing=True))
            if project is None:
                fail('resource_not_found', 404)
    elif manager:
        require_manager(member)
    if tid:
        if project is None:
            fail('schedule_target_invalid')
        external = db.scalar(select(Cooperation.id).where(Cooperation.project_id == pid, Cooperation.status == 'confirmed'))
        if side == 'brand' and external:
            fail('schedule_target_invalid')
        model = BrandTask if side == 'brand' else CreatorProductionTask
        query = select(model).where(model.id == tid, model.project_id == pid)
        task = db.scalar((query.with_for_update() if write else query).execution_options(populate_existing=True))
        if task is None:
            fail('resource_not_found', 404)
    return side, member, project, task


def target_output(row, task=False):
    return fields(row, s.TargetTaskOut if task else s.TargetProjectOut) if row else None


def list_targets(db, actor, wid, limit, offset):
    workspace, _ = authorize(db, actor, wid)
    side = 'brand' if workspace.kind == 'client' else 'creator'
    query = project_query(wid, side).join(Brand, Brand.id == BrandProject.brand_id).where(
        BrandProject.status == 'active', BrandProject.creator_completed_at.is_(None), Brand.archived.is_(False))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    return {'items': [target_output(r) for r in db.scalars(query.order_by(BrandProject.created_at, BrandProject.id).limit(limit).offset(offset))], 'total': total}


def list_tasks(db, actor, wid, pid, limit, offset):
    side, _, project, _ = target_context(db, actor, wid, pid)
    if not active_project(db, project):
        fail('schedule_target_invalid')
    if side == 'brand' and db.scalar(select(Cooperation.id).where(Cooperation.project_id == pid, Cooperation.status == 'confirmed')):
        return {'items': [], 'total': 0}
    model = BrandTask if side == 'brand' else CreatorProductionTask
    return page(db, model, [model.project_id == pid, model.status.not_in(TERMINAL)], limit, offset,
        lambda row: target_output(row, True))


def validate_target(db, project, task, data):
    if (project is None) != (data.project_version is None) or (task is None) != (data.task_version is None):
        fail('schedule_target_invalid')
    if project and (not active_project(db, project) or (task and task.status in TERMINAL)):
        fail('schedule_target_invalid')
    if project:
        version(project, data.project_version)
    if task:
        version(task, data.task_version)
    # An interval ending at next midnight occupies no part of the following date.
    last = (data.ends_at - timedelta(microseconds=1)).astimezone(SHANGHAI).date()
    if (project and last > project.due_date) or (task and last > task.due_date):
        fail('schedule_deadline')


def lock_resources(db, wid, refs, old_ids=()):
    ids = sorted(set(old_ids) | {r.id for r in refs})
    rows = list(db.scalars(select(TeamResource).where(TeamResource.workspace_id == wid,
        TeamResource.id.in_(ids)).order_by(TeamResource.id).with_for_update().execution_options(populate_existing=True)))
    if len(rows) != len(ids):
        fail('resource_not_found', 404)
    mapping = {r.id: r for r in rows}
    for ref in refs:
        row = mapping[ref.id]
        version(row, ref.version)
        if not resource_output(db, row).eligible:
            fail('resource_ineligible')
    return mapping


def conflicts(db, wid, ids, start, end, exclude=None, bookings_only=False):
    query = select(ResourceBookingItem.resource_id, ResourceBooking).join(ResourceBooking,
        ResourceBooking.id == ResourceBookingItem.booking_id).where(ResourceBooking.workspace_id == wid,
        ResourceBookingItem.workspace_id == wid, ResourceBookingItem.resource_id.in_(ids),
        ResourceBooking.state == 'confirmed', ResourceBooking.starts_at < end, ResourceBooking.ends_at > start)
    if exclude:
        query = query.where(ResourceBooking.id != exclude)
    result = [s.ConflictOut(resource_id=rid, kind='booking', id=row.id, title=row.title,
        starts_at=row.starts_at, ends_at=row.ends_at) for rid, row in db.execute(query)]
    if not bookings_only:
        rows = db.scalars(select(ResourceUnavailability).where(ResourceUnavailability.workspace_id == wid,
            ResourceUnavailability.resource_id.in_(ids), ResourceUnavailability.cancelled.is_(False),
            ResourceUnavailability.starts_at < end, ResourceUnavailability.ends_at > start))
        result += [s.ConflictOut(resource_id=r.resource_id, kind='unavailability', id=r.id,
            title=r.reason, starts_at=r.starts_at, ends_at=r.ends_at) for r in rows]
    return sorted(result, key=lambda c: (str(c.resource_id), c.starts_at, str(c.id)))


def check(db, actor, wid, data):
    authorize(db, actor, wid)
    if data.exclude_booking_id:
        find(db, ResourceBooking, wid, data.exclude_booking_id)
    for ref in data.resources:
        row = find(db, TeamResource, wid, ref.id)
        version(row, ref.version)
        if not resource_output(db, row).eligible:
            fail('resource_ineligible')
    found = conflicts(db, wid, [r.id for r in data.resources], data.starts_at, data.ends_at, data.exclude_booking_id)
    return s.CheckOut(available=not found, conflicts=found)


def item_ids(db, row):
    return list(db.scalars(select(ResourceBookingItem.resource_id).where(
        ResourceBookingItem.workspace_id == row.workspace_id, ResourceBookingItem.booking_id == row.id).order_by(ResourceBookingItem.resource_id)))


def booking_output(db, row, member):
    resources = [resource_output(db, find(db, TeamResource, row.workspace_id, rid)) for rid in item_ids(db, row)]
    project = db.get(BrandProject, row.project_id, populate_existing=True) if row.project_id else None
    model = BrandTask if row.target_side == 'brand' else CreatorProductionTask
    task = db.get(model, row.task_id, populate_existing=True) if row.task_id else None
    warnings = []
    last = (row.ends_at - timedelta(microseconds=1)).astimezone(SHANGHAI).date()
    if project and last > project.due_date:
        warnings.append('outside_project_deadline')
    if task and last > task.due_date:
        warnings.append('outside_task_deadline')
    if (project and not active_project(db, project)) or (row.task_id and (task is None or task.status in TERMINAL)):
        warnings.append('task_closed')
    if any(not r.eligible for r in resources):
        warnings.append('resource_ineligible')
    return fields(row, s.BookingOut, resources=resources, project=target_output(project), task=target_output(task, True),
        warnings=warnings, can_manage=member.role in {'owner', 'admin'})


def list_bookings(db, actor, wid, start, end, rid, pid, state, limit, offset):
    _, member = authorize(db, actor, wid)
    interval(start, end)
    clauses = [ResourceBooking.workspace_id == wid, ResourceBooking.starts_at < end, ResourceBooking.ends_at > start]
    if rid:
        find(db, TeamResource, wid, rid)
        clauses.append(ResourceBooking.id.in_(select(ResourceBookingItem.booking_id).where(
            ResourceBookingItem.workspace_id == wid, ResourceBookingItem.resource_id == rid)))
    if pid:
        target_context(db, actor, wid, pid)
        clauses.append(ResourceBooking.project_id == pid)
    if state:
        clauses.append(ResourceBooking.state == state)
    return page(db, ResourceBooking, clauses, limit, offset, lambda row: booking_output(db, row, member))


def read_booking(db, actor, wid, bid):
    _, member = authorize(db, actor, wid)
    return booking_output(db, find(db, ResourceBooking, wid, bid), member)


def replace_items(db, row, refs):
    db.execute(delete(ResourceBookingItem).where(ResourceBookingItem.booking_id == row.id, ResourceBookingItem.workspace_id == row.workspace_id))
    for ref in refs:
        db.add(ResourceBookingItem(workspace_id=row.workspace_id, booking_id=row.id, resource_id=ref.id))


def create_booking(db, actor, wid, data):
    side, member, project, task = target_context(db, actor, wid, data.project_id, data.task_id, write=True, manager=True)
    body = payload(actor, data)
    old = replay(db, ResourceBooking, wid, data, body)
    if old:
        return booking_output(db, old, member)
    validate_target(db, project, task, data)
    lock_resources(db, wid, data.resources)
    if conflicts(db, wid, [r.id for r in data.resources], data.starts_at, data.ends_at):
        fail('schedule_conflict')
    row = ResourceBooking(workspace_id=wid, created_by=actor.id, target_side=side, request_payload=body,
        **data.model_dump(exclude={'resources', 'project_version', 'task_version'}))
    db.add(row)
    db.flush()
    replace_items(db, row, data.resources)
    return finish(db, actor, wid, row, 'booking.create', lambda: booking_output(db, row, member))


def snapshot(db, row):
    return {'title': row.title, 'starts_at': row.starts_at.isoformat(), 'ends_at': row.ends_at.isoformat(),
        'resource_ids': [str(rid) for rid in item_ids(db, row)], 'state': row.state, 'notes': row.notes}


def change_booking(db, actor, wid, bid, data, *, cancel=False):
    authorize(db, actor, wid)
    initial = find(db, ResourceBooking, wid, bid)
    _, member, project, task = target_context(db, actor, wid, initial.project_id, initial.task_id, write=True, manager=True)
    row = find(db, ResourceBooking, wid, bid, lock=True)
    version(row, data.version)
    if row.state != 'confirmed':
        fail('booking_locked')
    # Preserve the final history slot so a normal booking can always be cancelled.
    if len(row.events) >= 100 or (not cancel and len(row.events) >= 99):
        fail('booking_history_limit')
    ids = item_ids(db, row)
    if cancel:
        lock_resources(db, wid, [], ids)
    else:
        validate_target(db, project, task, data)
        lock_resources(db, wid, data.resources, ids)
        if conflicts(db, wid, [r.id for r in data.resources], data.starts_at, data.ends_at, row.id):
            fail('schedule_conflict')
    before = snapshot(db, row)
    if cancel:
        row.state = 'cancelled'
    else:
        for key in ('title', 'starts_at', 'ends_at', 'notes'):
            setattr(row, key, getattr(data, key))
        replace_items(db, row, data.resources)
    db.flush()
    action = 'cancelled' if cancel else 'rescheduled'
    row.events = [*row.events, {'id': str(uuid4()), 'action': action, 'actor_name': actor.name,
        'note': data.reason, 'before': before, 'after': snapshot(db, row), 'created_at': now().isoformat()}]
    bump(row)
    return finish(db, actor, wid, row, 'booking.' + action, lambda: booking_output(db, row, member))
