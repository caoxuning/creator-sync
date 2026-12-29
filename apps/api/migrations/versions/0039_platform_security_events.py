"""Minimal redacted platform security events; backfills prior audited management actions."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = '0039_platform_security_events'
down_revision = '0038_evidence_index_runs'
branch_labels = None
depends_on = None

_EVENT_KIND = (
    "(action = 'platform.administrator.grant' AND effect = 'granted') "
    "OR (action = 'platform.administrator.revoke' AND effect = 'revoked') "
    "OR (action = 'platform.account.status' AND effect IN ('suspended','restored')) "
    "OR (action = 'platform.content.restriction' AND effect IN ('restricted','restored')) "
    "OR (action = 'platform.complaint.action' AND effect IN ('reviewing','resolved','rejected'))"
)
_UUID = r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'


def _backfill(conn):
    conn.execute(sa.text('DROP TABLE IF EXISTS pg_temp.security_audit_source'))
    conn.execute(sa.text(f"""
        CREATE TEMP TABLE security_audit_source AS
        SELECT a.created_at, a.actor_id, a.action, a.details,
               CASE WHEN a.details->>'target_user_id' ~* '{_UUID}'
                    THEN (a.details->>'target_user_id')::uuid END AS target_user_id,
               CASE WHEN a.details->>'operation_id' ~* '{_UUID}'
                    THEN (a.details->>'operation_id')::uuid END AS operation_id,
               CASE WHEN a.details->>'listing_id' ~* '{_UUID}'
                    THEN (a.details->>'listing_id')::uuid END AS listing_id,
               CASE WHEN a.details->>'complaint_id' ~* '{_UUID}'
                    THEN (a.details->>'complaint_id')::uuid END AS complaint_id
        FROM audit_events a
        WHERE a.action IN ('platform.administrator.grant','platform.administrator.revoke',
                           'platform.account.status','platform.content.restriction',
                           'platform.complaint.action')
    """))
    conn.execute(sa.text("""
        INSERT INTO platform_security_events (id, created_at, actor_id, action, effect, target_id, operation_id)
        SELECT gen_random_uuid(), created_at, NULL::uuid, action,
               CASE action WHEN 'platform.administrator.grant' THEN 'granted' ELSE 'revoked' END,
               target_user_id, NULL
        FROM security_audit_source
        WHERE action IN ('platform.administrator.grant','platform.administrator.revoke')
          AND target_user_id IS NOT NULL
    """))
    conn.execute(sa.text("""
        INSERT INTO platform_security_events (id, created_at, actor_id, action, effect, target_id, operation_id)
        SELECT gen_random_uuid(), s.created_at, s.actor_id, s.action,
               CASE WHEN a.suspended THEN 'suspended' ELSE 'restored' END,
               s.target_user_id, a.id
        FROM security_audit_source s
        JOIN platform_account_actions a ON a.id = s.operation_id
        WHERE s.action = 'platform.account.status' AND s.target_user_id IS NOT NULL
    """))
    conn.execute(sa.text("""
        INSERT INTO platform_security_events (id, created_at, actor_id, action, effect, target_id, operation_id)
        SELECT gen_random_uuid(), s.created_at, s.actor_id, s.action,
               CASE WHEN a.blocked THEN 'restricted' ELSE 'restored' END,
               s.listing_id, a.id
        FROM security_audit_source s
        JOIN public_content_actions a ON a.id = s.operation_id
        WHERE s.action = 'platform.content.restriction' AND s.listing_id IS NOT NULL
    """))
    conn.execute(sa.text("""
        INSERT INTO platform_security_events (id, created_at, actor_id, action, effect, target_id, operation_id)
        SELECT gen_random_uuid(), s.created_at, s.actor_id, s.action,
               a.status, s.complaint_id, a.id
        FROM security_audit_source s
        JOIN content_complaint_actions a ON a.id = s.operation_id
        WHERE s.action = 'platform.complaint.action' AND s.complaint_id IS NOT NULL
          AND a.status IN ('reviewing','resolved','rejected')
    """))
    conn.execute(sa.text('DROP TABLE pg_temp.security_audit_source'))


def upgrade():
    op.create_table('platform_security_events',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('actor_id', UUID(as_uuid=True), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True),
        sa.Column('action', sa.Text(), nullable=False),
        sa.Column('effect', sa.Text(), nullable=False),
        sa.Column('target_id', UUID(as_uuid=True), nullable=False),
        sa.Column('operation_id', UUID(as_uuid=True), nullable=True),
        sa.CheckConstraint(_EVENT_KIND, name='platform_security_event_kind'))
    op.create_index('ix_platform_security_events_created', 'platform_security_events', ['created_at', 'id'])
    _backfill(op.get_bind())


def downgrade():
    conn = op.get_bind()
    conn.execute(sa.text('LOCK TABLE platform_security_events IN ACCESS EXCLUSIVE MODE'))
    if conn.scalar(sa.text('SELECT EXISTS (SELECT 1 FROM platform_security_events)')):
        raise RuntimeError('Preserve platform security events before downgrade')
    op.drop_index('ix_platform_security_events_created', table_name='platform_security_events')
    op.drop_table('platform_security_events')
