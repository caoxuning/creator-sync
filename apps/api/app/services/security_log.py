"""Minimal redacted platform administration trail with bounded retention cleanup."""
from datetime import timedelta

from sqlalchemy import delete, func, select, true

from app.models import PlatformSecurityEvent, now

ACTIONS = (
    'platform.administrator.grant',
    'platform.administrator.revoke',
    'platform.account.status',
    'platform.content.restriction',
    'platform.complaint.action',
)
EFFECTS = {
    'platform.administrator.grant': frozenset({'granted'}),
    'platform.administrator.revoke': frozenset({'revoked'}),
    'platform.account.status': frozenset({'suspended', 'restored'}),
    'platform.content.restriction': frozenset({'restricted', 'restored'}),
    'platform.complaint.action': frozenset({'reviewing', 'resolved', 'rejected'}),
}


def validate_policy(retention_days, limit=100):
    if type(retention_days) is not int or not 1 <= retention_days <= 3650:
        raise ValueError('invalid_security_retention_days')
    if type(limit) is not int or not 1 <= limit <= 100:
        raise ValueError('invalid_security_cleanup_limit')
    return retention_days, limit


def record(db, actor_id, action, target_id, effect, operation_id=None):
    if action not in EFFECTS or effect not in EFFECTS[action]:
        raise ValueError('invalid_security_event')
    db.add(PlatformSecurityEvent(actor_id=actor_id, action=action, effect=effect,
                                 target_id=target_id, operation_id=operation_id))


def events(db, action=None, limit=24, offset=0, retention_days=90):
    validate_policy(retention_days)
    if action is not None and action not in EFFECTS:
        raise ValueError('invalid_security_action')
    cutoff = now() - timedelta(days=retention_days)
    base = select(
        PlatformSecurityEvent.id, PlatformSecurityEvent.created_at, PlatformSecurityEvent.action,
        PlatformSecurityEvent.effect, PlatformSecurityEvent.actor_id, PlatformSecurityEvent.target_id,
        PlatformSecurityEvent.operation_id,
    ).where(PlatformSecurityEvent.created_at >= cutoff)
    if action is not None:
        base = base.where(PlatformSecurityEvent.action == action)
    matching = base.cte('security_matching')
    total = select(func.count().label('total')).select_from(matching).cte('security_total')
    page = (select(matching).order_by(matching.c.created_at.desc(), matching.c.id.desc())
            .limit(limit).offset(offset).cte('security_page'))
    query = (select(total, page.c.id, page.c.created_at, page.c.action, page.c.effect, page.c.actor_id,
                    page.c.target_id, page.c.operation_id)
             .select_from(total.outerjoin(page, true()))
             .order_by(page.c.created_at.desc(), page.c.id.desc()))
    rows = db.execute(query).mappings().all()
    return {
        'total': rows[0]['total'],
        'retention_days': retention_days,
        'items': [{key: row[key] for key in (
            'id', 'created_at', 'action', 'effect', 'actor_id', 'target_id', 'operation_id')}
            for row in rows if row['id'] is not None],
    }


def run_cleanup(database, retention_days, limit=100):
    validate_policy(retention_days, limit)
    try:
        with database.sessions() as db:
            try:
                cutoff = now() - timedelta(days=retention_days)
                ids = list(db.scalars(select(PlatformSecurityEvent.id)
                    .where(PlatformSecurityEvent.created_at < cutoff)
                    .order_by(PlatformSecurityEvent.created_at, PlatformSecurityEvent.id)
                    .limit(limit).with_for_update(skip_locked=True)))
                deleted = 0
                if ids:
                    deleted = db.execute(delete(PlatformSecurityEvent)
                        .where(PlatformSecurityEvent.id.in_(ids))).rowcount
                db.commit()
            except Exception:
                db.rollback()
                raise
    except Exception:
        raise RuntimeError('security_cleanup_unavailable') from None
    return {'deleted': deleted}
