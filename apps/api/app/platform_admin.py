"""Explicit local-only grants for existing users. No HTTP privilege management."""
import argparse
import json

from sqlalchemy import func, select, text

from app.config import Settings
from app.db import Database
from app.errors import ApiError
from app.models import PlatformAdministrator, User
from app.services.common import audit
from app.services.platform_accounts import fail, suspended
from app.services import security_log


def change_grant(db, email, grant):
    # All CLI writers serialize before taking target User -> grant locks.
    db.execute(text("SELECT pg_advisory_xact_lock(7312498301470024)"))
    # NO KEY UPDATE still serializes status/session writers, but permits the
    # actor FK KEY SHARE needed by an in-flight status action holding its grant.
    user = db.scalar(select(User).where(User.email == email).with_for_update(key_share=True).execution_options(populate_existing=True))
    if not user:
        fail('platform_user_not_found', 404)
    row = db.scalar(select(PlatformAdministrator).where(PlatformAdministrator.user_id == user.id)
        .with_for_update().execution_options(populate_existing=True))
    if grant and suspended(db, user.id):
        fail('account_suspended', 403)
    if not grant and row and row.active:
        count = db.scalar(select(func.count()).select_from(PlatformAdministrator).where(PlatformAdministrator.active.is_(True)))
        if count <= 1:
            fail('platform_last_administrator')
    changed = (grant and (row is None or not row.active)) or (not grant and row is not None and row.active)
    if row is None and grant:
        row = PlatformAdministrator(user_id=user.id, active=True)
        db.add(row)
    elif row is not None and changed:
        row.active = grant
    if changed:
        action = 'platform.administrator.grant' if grant else 'platform.administrator.revoke'
        audit(db, None, action, target_user_id=str(user.id))
        # Local CLI has no authenticated operator; never attribute the action to the target account.
        security_log.record(db, None, action, target_id=user.id, effect='granted' if grant else 'revoked')
        db.commit()
    return {'user_id': str(user.id), 'active': bool(row.active) if row is not None else False}


def main(argv=None):
    parser = argparse.ArgumentParser(description='Explicitly grant or revoke an existing local platform administrator')
    parser.add_argument('--email', required=True)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument('--grant', action='store_true')
    action.add_argument('--revoke', action='store_true')
    args = parser.parse_args(argv)
    database = Database(Settings().database_url)
    try:
        with database.sessions() as db:
            try:
                print(json.dumps(change_grant(db, args.email, args.grant)))
            except ApiError as exc:
                db.rollback()
                parser.exit(1, exc.code + '\n')
    finally:
        database.engine.dispose()


if __name__ == '__main__':
    main()
