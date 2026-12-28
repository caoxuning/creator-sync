"""Business-bound conversations; workspace locks precede all write authorization."""
import hashlib
import io
import re
import stat
from uuid import uuid4

from PIL import Image
from sqlalchemy import func, or_, select
from app.errors import ApiError
from app.models import (BrandProject, Cooperation, MarketConsultation, MarketCreatorInvitation, Membership, User, Workspace,
    MessagingConversation as Conversation, MessagingMessage as Message,
    MessagingParticipant as Participant, MessagingReadCursor as Cursor, now)
from app.services.common import audit, membership, require_manager
from app.services import catalog_media

MANAGERS = {'owner', 'admin'}


def fail(code='not_found', status=404):
    raise ApiError(status, 'messaging_' + code, 'Messaging request could not be processed')


def invalid():
    raise ApiError(422, 'invalid_input', 'Request data is invalid')


def local_member(db, wid, actor):
    m = membership(db, wid, actor.id)
    if m is None:
        fail()
    return m


def source(db, kind, sid):
    if kind == 'creator_invitation':
        row = db.get(MarketCreatorInvitation, sid, populate_existing=True)
        if row is None:
            fail()
        bw, cw = row.workspace_id, row.target_workspace_id
        title = ('协作邀请：' + str((row.listing_snapshot.get('payload') or {}).get('title') or '作品'))[:120]
        active = row.status == 'accepted'
        if bw == cw or not title.strip():
            fail('resource_invalid', 409)
        return bw, cw, title, active
    row = db.get(Cooperation if kind == 'cooperation' else MarketConsultation, sid, populate_existing=True)
    if row is None:
        fail()
    if kind == 'cooperation':
        bw, cw = row.brand_workspace_id, row.creator_workspace_id
        title = row.shared_brief.get('title')
        active = row.status in {'pending', 'accepted', 'confirmed'}
        if row.status == 'pending' and row.expires_at <= now():
            active = False
        if row.project_id:
            p = db.get(BrandProject, row.project_id, populate_existing=True)
            active = active and p is not None and p.status != 'archived'
    else:
        bw, cw = row.workspace_id, row.creator_workspace_id
        title = row.service_snapshot.get('payload', {}).get('title')
        active = True
        if row.cooperation_id:
            linked_bw, linked_cw, _, active = source(db, 'cooperation', row.cooperation_id)
            if (linked_bw, linked_cw) != (bw, cw):
                fail('resource_invalid', 409)
    if bw == cw or not isinstance(title, str) or not title.strip() or len(title) > 120:
        fail('resource_invalid', 409)
    return bw, cw, title, active


def lock_sides(db, bw, cw):
    for wid in (bw, cw):
        if db.scalar(select(Workspace).where(Workspace.id == wid).with_for_update()
                     .execution_options(populate_existing=True)) is None:
            fail()


def allowed(db, c, wid, m):
    return wid in (c.brand_workspace_id, c.creator_workspace_id) and (m.role in MANAGERS or
        db.scalar(select(Participant.id).where(Participant.conversation_id == c.id,
            Participant.workspace_id == wid, Participant.membership_id == m.id)) is not None)


def authorize(db, actor, wid, cid, *, write=False, manager=False, send=False):
    c = db.get(Conversation, cid, populate_existing=True)
    if c is None or wid not in (c.brand_workspace_id, c.creator_workspace_id):
        fail()
    if write:
        lock_sides(db, c.brand_workspace_id, c.creator_workspace_id)
        c = db.scalar(select(Conversation).where(Conversation.id == cid).with_for_update()
            .execution_options(populate_existing=True))
    m = local_member(db, wid, actor)
    if not allowed(db, c, wid, m):
        fail()
    bw, cw, _, active = source(db, c.source_kind, c.source_id)
    if (bw, cw) != (c.brand_workspace_id, c.creator_workspace_id):
        fail('resource_invalid', 409)
    if manager:
        require_manager(m)
    if send:
        if m.role == 'viewer':
            raise ApiError(403, 'forbidden', 'Write permission required')
        if not active or c.status != 'active':
            fail('locked', 409)
    return c, m, active


def cursor(db, c, wid, m):
    return db.get(Cursor, (c.id, wid, m.id))


def unread(db, c, wid, m, upper=None):
    cur = cursor(db, c, wid, m)
    lower = cur.read_sequence if cur else 0
    return db.scalar(select(func.count()).select_from(Message).where(Message.conversation_id == c.id,
        Message.sequence > lower, Message.sequence <= (c.last_sequence if upper is None else upper),
        Message.sender_user_id != m.user_id))


def conversation_out(db, c, wid, m):
    _, _, _, active = source(db, c.source_kind, c.source_id)
    other = c.creator_workspace_id if wid == c.brand_workspace_id else c.brand_workspace_id
    href = f'/app/{wid}/cooperations/{c.source_id}' if c.source_kind == 'cooperation' else (
        f'/app/{wid}/marketplace?tab=consultations' if c.source_kind == 'consultation' and wid == c.brand_workspace_id else (
            f'/app/{wid}/marketplace?tab=invitations' if c.source_kind == 'creator_invitation' else None))
    return dict(id=c.id, version=c.version, title=c.title, source_kind=c.source_kind, source_id=c.source_id,
        source_href=href, other_workspace_name=db.get(Workspace, other).name, status=c.status,
        last_sequence=c.last_sequence, unread_count=unread(db, c, wid, m), can_send=active and c.status == 'active' and m.role != 'viewer',
        can_manage=m.role in MANAGERS, created_at=c.created_at, updated_at=c.updated_at)


def bump(c):
    c.version += 1
    c.updated_at = now()


def finish(db, actor, wid, c, action, **ids):
    audit(db, actor.id, 'messaging.' + action, wid, conversation_id=str(c.id), **ids)
    db.flush()
    db.commit()


def create(db, actor, wid, data):
    bw, cw, _, _ = source(db, data.source_kind, data.source_id)
    # A creator may never probe an unopened brand-private consultation.
    if wid not in (bw, cw) or (data.source_kind == 'consultation' and wid != bw):
        fail()
    lock_sides(db, bw, cw)
    m = local_member(db, wid, actor)
    require_manager(m)
    fresh_bw, fresh_cw, title, active = source(db, data.source_kind, data.source_id)
    if (bw, cw) != (fresh_bw, fresh_cw):
        fail('resource_invalid', 409)
    if not active:
        fail('locked', 409)
    c = db.scalar(select(Conversation).where(Conversation.source_kind == data.source_kind, Conversation.source_id == data.source_id))
    if c is None:
        c = Conversation(source_kind=data.source_kind, source_id=data.source_id,
            brand_workspace_id=bw, creator_workspace_id=cw, title=title, created_by=actor.id)
        db.add(c)
        db.flush()
        finish(db, actor, wid, c, 'create')
    return conversation_out(db, c, wid, m)


def list_conversations(db, actor, wid, status=None, source_kind=None, source_id=None, limit=24, offset=0):
    if (source_kind is None) != (source_id is None):
        invalid()
    m = local_member(db, wid, actor)
    q = select(Conversation).where(or_(Conversation.brand_workspace_id == wid, Conversation.creator_workspace_id == wid))
    if status:
        q = q.where(Conversation.status == status)
    if source_kind:
        q = q.where(Conversation.source_kind == source_kind, Conversation.source_id == source_id)
    q = q.order_by(Conversation.updated_at.desc(), Conversation.id.desc())
    if m.role not in MANAGERS:
        q = q.where(select(Participant.id).where(Participant.conversation_id == Conversation.id,
            Participant.workspace_id == wid, Participant.membership_id == m.id).exists())
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    return dict(items=[conversation_out(db, c, wid, m) for c in db.scalars(q.limit(limit).offset(offset))], total=total)


def sources(db, actor, wid, kind, limit, offset):
    m = local_member(db, wid, actor)
    require_manager(m)
    model = Cooperation if kind == 'cooperation' else (MarketCreatorInvitation if kind == 'creator_invitation' else MarketConsultation)
    if kind == 'cooperation':
        query = select(model).where(or_(model.brand_workspace_id == wid, model.creator_workspace_id == wid))
    elif kind == 'creator_invitation':
        query = select(model).where(or_(model.workspace_id == wid, model.target_workspace_id == wid))
    else:
        query = select(model).where(model.workspace_id == wid)
    items = []
    for row in db.scalars(query.order_by(model.created_at.desc(), model.id.desc())):
        bw, cw, title, active = source(db, kind, row.id)
        if not active:
            continue
        existing = db.scalar(select(Conversation.id).where(Conversation.source_kind == kind, Conversation.source_id == row.id))
        items.append(dict(id=row.id, kind=kind, title=title, other_workspace_name=db.get(Workspace, cw if wid == bw else bw).name,
                          existing_conversation_id=existing))
    return dict(items=items[offset:offset + limit], total=len(items))


def participants_out(db, c, wid, m):
    grants = set(db.scalars(select(Participant.membership_id).where(Participant.conversation_id == c.id)))
    items, eligible = [], []
    for member, user in db.execute(select(Membership, User).join(User, User.id == Membership.user_id)
            .where(Membership.workspace_id.in_([c.brand_workspace_id, c.creator_workspace_id])).order_by(Membership.created_at, Membership.id)):
        out = dict(membership_id=member.id, workspace_id=member.workspace_id, user_id=user.id,
            name=user.name, role=member.role, automatic=member.role in MANAGERS)
        if member.role in MANAGERS or member.id in grants:
            items.append(out)
        if m.role in MANAGERS and member.workspace_id == wid and member.role not in MANAGERS:
            eligible.append(out)
    return dict(items=items, eligible=eligible, version=c.version)


def set_participants(db, actor, wid, cid, data):
    c, m, _ = authorize(db, actor, wid, cid, write=True, manager=True)
    if c.version != data.version:
        fail('version_conflict', 409)
    ids = set(data.membership_ids)
    if len(ids) != len(data.membership_ids):
        invalid()
    members = list(db.scalars(select(Membership).where(Membership.id.in_(ids), Membership.workspace_id == wid,
        Membership.role.in_(['member', 'viewer'])).execution_options(populate_existing=True)))
    if {v.id for v in members} != ids:
        raise ApiError(403, 'forbidden', 'Only local non-manager memberships may be granted')
    old = {p.membership_id: p for p in db.scalars(select(Participant).where(Participant.conversation_id == cid, Participant.workspace_id == wid))}
    for mid in old.keys() - ids:
        db.delete(old[mid])
        cur = db.get(Cursor, (cid, wid, mid))
        if cur:
            db.delete(cur)
    for mid in ids - old.keys():
        db.add(Participant(conversation_id=cid, workspace_id=wid, membership_id=mid, granted_by=actor.id))
        cur = db.get(Cursor, (cid, wid, mid))
        if cur is None:
            db.add(Cursor(conversation_id=cid, workspace_id=wid, membership_id=mid, read_sequence=c.last_sequence, updated_at=now()))
        else:
            cur.read_sequence, cur.updated_at = c.last_sequence, now()
    if ids != old.keys():
        bump(c)
        finish(db, actor, wid, c, 'participants')
    return participants_out(db, c, wid, m)


def set_status(db, actor, wid, cid, data):
    c, m, active = authorize(db, actor, wid, cid, write=True, manager=True)
    if c.version != data.version:
        fail('version_conflict', 409)
    if data.status == 'active' and not active:
        fail('locked', 409)
    if data.status != c.status:
        c.status = data.status
        c.closed_by = actor.id if data.status == 'closed' else None
        c.closed_at = now() if data.status == 'closed' else None
        bump(c)
        finish(db, actor, wid, c, 'status', status=c.status)
    return conversation_out(db, c, wid, m)


def message_out(row, wid):
    attachment = None
    if row.attachment_storage_key:
        base = f'/api/v1/workspaces/{wid}/messaging/conversations/{row.conversation_id}/messages/{row.id}'
        attachment = dict(filename=row.attachment_filename, mime_type=row.attachment_mime, size=row.attachment_size,
            width=row.attachment_width, height=row.attachment_height, content_url=base + '/attachment',
            preview_url=base + '/preview' if row.attachment_mime.startswith('image/') else None)
    return dict(id=row.id, conversation_id=row.conversation_id, sequence=row.sequence,
        sender_workspace_id=row.sender_workspace_id, sender_user_id=row.sender_user_id,
        sender_name=row.sender_name, text=row.text, attachment=attachment, created_at=row.created_at)


def messages(db, actor, wid, cid, limit, before, after):
    if before is not None and after is not None:
        invalid()
    c, _, _ = authorize(db, actor, wid, cid)
    upper = c.last_sequence
    q = select(Message).where(Message.conversation_id == cid, Message.sequence <= upper)
    if before is not None:
        q = q.where(Message.sequence < before)
    if after is not None:
        q = q.where(Message.sequence > after).order_by(Message.sequence)
    else:
        q = q.order_by(Message.sequence.desc())
    rows = list(db.scalars(q.limit(limit + 1)))
    more = len(rows) > limit
    rows = sorted(rows[:limit], key=lambda r: r.sequence)
    return dict(items=[message_out(r, wid) for r in rows], has_more=more, last_sequence=upper)


def mark_read(db, actor, wid, cid, data):
    c, m, _ = authorize(db, actor, wid, cid, write=True)
    if data.up_to_sequence > c.last_sequence:
        invalid()
    cur = cursor(db, c, wid, m)
    if cur is None:
        cur = Cursor(conversation_id=cid, workspace_id=wid, membership_id=m.id, read_sequence=0, updated_at=now())
        db.add(cur)
    cur.read_sequence = max(cur.read_sequence, data.up_to_sequence)
    cur.updated_at = now()
    db.flush()
    result = dict(conversation_id=cid, read_sequence=cur.read_sequence, unread_count=unread(db, c, wid, m))
    db.commit()
    return result


def total_unread(db, actor, wid):
    m = local_member(db, wid, actor)
    counts = [unread(db, c, wid, m) for c in db.scalars(select(Conversation).where(or_(
        Conversation.brand_workspace_id == wid, Conversation.creator_workspace_id == wid))) if allowed(db, c, wid, m)]
    return dict(unread_count=sum(counts), conversation_count=sum(n > 0 for n in counts))


def safe_path(root, key):
    if not re.fullmatch(r'[0-9a-f]{32}\.(txt|jpg|png|webp)', key):
        fail('storage_unavailable', 503)
    candidate = root / 'messaging' / key
    try:
        for part in (candidate, *candidate.parents):
            if not part.exists() and not part.is_symlink() and not part.is_junction():
                continue
            info = part.lstat()
            if part.is_symlink() or part.is_junction() or getattr(info, 'st_file_attributes', 0) & getattr(stat, 'FILE_ATTRIBUTE_REPARSE_POINT', 0x400):
                fail('storage_unavailable', 503)
    except (OSError, RuntimeError):
        fail('storage_unavailable', 503)
    return candidate


def raw_file(file):
    raw = file.file.read(5 * 1024 * 1024 + 1)
    if len(raw) > 5 * 1024 * 1024:
        fail('file_too_large', 413)
    original = dict(sha256=hashlib.sha256(raw).hexdigest(), filename=file.filename, mime=file.content_type)
    return original, raw


def prepare_file(file, raw):
    filename = catalog_media.safe_filename(file.filename)
    if any(ord(ch) == 127 for ch in filename):
        invalid()
    if filename.lower().endswith('.txt'):
        if len(raw) > 1024 * 1024:
            fail('file_too_large', 413)
        if file.content_type != 'text/plain':
            invalid()
        try:
            raw.decode('utf-8', errors='strict')
        except UnicodeError:
            invalid()
        if b'\0' in raw:
            invalid()
        content, mime, ext, width, height = raw, 'text/plain', 'txt', None, None
    else:
        try:
            content, mime, ext, width, height = catalog_media.decode(io.BytesIO(raw), max_bytes=5 * 1024 * 1024)
        except ApiError as exc:
            if exc.status == 413:
                fail('file_too_large', 413)
            invalid()
        if file.content_type != mime:
            invalid()
    return content, dict(attachment_filename=filename, attachment_mime=mime, attachment_size=len(content),
        attachment_storage_key=uuid4().hex + '.' + ext, attachment_sha256=hashlib.sha256(content).hexdigest(),
        attachment_width=width, attachment_height=height)


def send(db, actor, wid, cid, data, original, root, file=None):
    c, m, active = authorize(db, actor, wid, cid, write=True)
    if m.role == 'viewer':
        raise ApiError(403, 'forbidden', 'Write permission required')
    if not data.text.strip() and file is None:
        invalid()
    content, attrs = None, {}
    payload = {'json': original}
    if file is not None:
        identity, raw = raw_file(file)
        payload['file'] = identity
    prior = db.scalar(select(Message).where(Message.conversation_id == cid, Message.request_id == data.request_id))
    if prior:
        if prior.sender_workspace_id != wid or prior.sender_user_id != actor.id or prior.request_payload != payload:
            fail('request_conflict', 409)
        return message_out(prior, wid)
    if not active or c.status != 'active':
        fail('locked', 409)
    if file is not None:
        content, attrs = prepare_file(file, raw)
    if c.last_sequence >= 10000 or c.attachment_bytes + len(content or b'') > 64 * 1024 * 1024:
        fail('limit', 409)
    path, created, committing = None, False, False
    try:
        if content is not None:
            path = safe_path(root, attrs['attachment_storage_key'])
            path.parent.mkdir(parents=True, exist_ok=True)
            path = safe_path(root, attrs['attachment_storage_key'])
            with path.open('xb') as target:
                created = True
                target.write(content)
        c.last_sequence += 1
        c.attachment_bytes += len(content or b'')
        bump(c)
        row = Message(conversation_id=cid, sequence=c.last_sequence, sender_workspace_id=wid, sender_user_id=actor.id,
            sender_name=actor.name, request_id=data.request_id, request_payload=payload, text=data.text, **attrs)
        db.add(row)
        db.flush()
        audit(db, actor.id, 'messaging.send', wid, conversation_id=str(cid), message_id=str(row.id))
        db.flush()
        result = message_out(row, wid)
        committing = True
        db.commit()
        return result
    except BaseException as exc:
        db.rollback()
        # A failed COMMIT may already have persisted. Never delete its private bytes.
        if created and not committing:
            try:
                safe_path(root, attrs['attachment_storage_key']).unlink(missing_ok=True)
            except (OSError, ApiError):
                pass
        if isinstance(exc, OSError):
            fail('storage_unavailable', 503)
        raise


def attachment(db, actor, wid, cid, mid, root, preview=False):
    authorize(db, actor, wid, cid)
    row = db.scalar(select(Message).where(Message.id == mid, Message.conversation_id == cid))
    if row is None or not row.attachment_storage_key or (preview and not row.attachment_mime.startswith('image/')):
        fail()
    try:
        with safe_path(root, row.attachment_storage_key).open('rb') as stream:
            data = stream.read(5 * 1024 * 1024 + 1)
        if len(data) != row.attachment_size or hashlib.sha256(data).hexdigest() != row.attachment_sha256:
            fail('storage_unavailable', 503)
        if preview:
            with Image.open(io.BytesIO(data)) as im, io.BytesIO() as out:
                im.thumbnail((320, 240))
                im.convert('RGB').save(out, format='JPEG')
                data = out.getvalue()
        return data, 'image/jpeg' if preview else row.attachment_mime, row.attachment_filename
    except (OSError, ValueError):
        fail('storage_unavailable', 503)
