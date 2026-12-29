import json
from uuid import UUID

from sqlalchemy import func, or_, select, update

from app.errors import ApiError
from app.models import PlatformAccountAction, PlatformAccountStatus, PlatformAdministrator, SessionToken, User, now
from app.platform_schemas import PlatformAccountActionOut, PlatformAccountResult, PlatformUserOut
from app.services.common import audit
from app.services import security_log


def fail(code, status=409):
    raise ApiError(status, code, 'Platform account request could not be processed')


def suspended(db, uid):
    return bool(db.scalar(select(PlatformAccountStatus.suspended).where(PlatformAccountStatus.user_id == uid)))


def active_grant(db, uid):
    return bool(db.scalar(select(PlatformAdministrator.active).where(PlatformAdministrator.user_id == uid)))


def require_admin(db, actor, lock=False):
    query = select(PlatformAdministrator).where(PlatformAdministrator.user_id == actor.id)
    if lock:
        query = query.with_for_update()
    grant = db.scalar(query.execution_options(populate_existing=True))
    if not grant or not grant.active or suspended(db, actor.id):
        fail('platform_forbidden', 403)
    return actor


def user_out(db, user):
    state = db.scalar(select(PlatformAccountStatus).where(PlatformAccountStatus.user_id == user.id).execution_options(populate_existing=True))
    return PlatformUserOut(id=user.id, name=user.name, email=user.email, created_at=user.created_at,
        suspended=state.suspended if state else False, status_version=state.version if state else 0,
        is_platform_admin=active_grant(db, user.id))


def get_user(db, uid):
    user = db.get(User, uid)
    if not user:
        fail('platform_user_not_found', 404)
    return user


def users(db, q='', suspended_filter=None, limit=24, offset=0):
    query = select(User).outerjoin(PlatformAccountStatus, PlatformAccountStatus.user_id == User.id)
    if q:
        escaped = q.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')
        clauses = [User.name.ilike('%' + escaped + '%', escape='\\'), User.email.ilike('%' + escaped + '%', escape='\\')]
        try:
            clauses.append(User.id == UUID(q))
        except ValueError:
            pass
        query = query.where(or_(*clauses))
    if suspended_filter is not None:
        query = query.where(func.coalesce(PlatformAccountStatus.suspended, False) == suspended_filter)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    items = db.scalars(query.order_by(User.created_at.desc(), User.id.desc()).limit(limit).offset(offset)).all()
    return {'items': [user_out(db, user) for user in items], 'total': total}


def actions(db, uid, limit=24, offset=0):
    get_user(db, uid)
    query = select(PlatformAccountAction).where(PlatformAccountAction.target_user_id == uid)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    items = db.scalars(query.order_by(PlatformAccountAction.created_at.desc(), PlatformAccountAction.id.desc()).limit(limit).offset(offset)).all()
    return {'items': items, 'total': total}


def payload_key(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=True, separators=(',', ':'))


def change_status(db, actor, uid, data, raw):
    # Re-check grant after acquiring its lock; reject self before any target User lock.
    require_admin(db, actor, lock=True)
    operation = db.scalar(select(PlatformAccountAction).where(
        PlatformAccountAction.actor_id == actor.id, PlatformAccountAction.request_id == data.request_id))
    if operation and (operation.target_user_id != uid or payload_key(operation.request_payload) != payload_key(raw)):
        fail('platform_request_conflict')
    if not operation and (uid == actor.id or active_grant(db, uid)):
        fail('platform_account_protected')
    # Serialize session/grant/status writers without blocking the actor FK
    # KEY SHARE of a target logout already holding a SessionToken lock.
    user = db.scalar(select(User).where(User.id == uid).with_for_update(key_share=True).execution_options(populate_existing=True))
    if not user:
        fail('platform_user_not_found', 404)
    if not operation and active_grant(db, uid):
        fail('platform_account_protected')
    if not operation:
        state = db.scalar(select(PlatformAccountStatus).where(PlatformAccountStatus.user_id == uid).execution_options(populate_existing=True))
        version, previous = (state.version, state.suspended) if state else (0, False)
        if data.version != version:
            fail('platform_account_version_conflict')
        if data.suspended == previous:
            fail('platform_account_unchanged')
        if state is None:
            state = PlatformAccountStatus(user_id=uid, suspended=data.suspended, version=1)
            db.add(state)
        else:
            state.suspended, state.version, state.updated_at = data.suspended, version + 1, now()
        operation = PlatformAccountAction(actor_id=actor.id, target_user_id=uid, request_id=data.request_id,
            request_payload=raw, previous_suspended=previous, suspended=data.suspended, reason=data.reason)
        db.add(operation)
        if data.suspended:
            db.execute(update(SessionToken).where(SessionToken.user_id == uid, SessionToken.revoked_at.is_(None)).values(revoked_at=now()))
        db.flush()
        audit(db, actor.id, 'platform.account.status', target_user_id=str(uid), operation_id=str(operation.id))
        security_log.record(db, actor.id, 'platform.account.status', target_id=uid,
                            effect='suspended' if data.suspended else 'restored', operation_id=operation.id)
    db.flush()
    result = PlatformAccountResult(user=user_out(db, user), operation=PlatformAccountActionOut.model_validate(operation))
    db.commit()
    return result
