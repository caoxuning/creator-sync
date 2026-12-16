"""Independent platform identity and account state; no grants or backfill."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0024_platform_accounts'
down_revision = '0023_inbox_reads'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('platform_administrators',
        sa.Column('user_id', UUID(), sa.ForeignKey('users.id'), primary_key=True),
        sa.Column('active', sa.Boolean(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()))
    op.create_table('platform_account_statuses',
        sa.Column('user_id', UUID(), sa.ForeignKey('users.id'), primary_key=True),
        sa.Column('suspended', sa.Boolean(), nullable=False),
        sa.Column('version', sa.Integer(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint('version > 0', name='platform_account_status_version'))
    op.create_table('platform_account_actions',
        sa.Column('id', UUID(), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('actor_id', UUID(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('target_user_id', UUID(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('request_id', UUID(), nullable=False),
        sa.Column('request_payload', JSONB(), nullable=False),
        sa.Column('previous_suspended', sa.Boolean(), nullable=False),
        sa.Column('suspended', sa.Boolean(), nullable=False),
        sa.Column('reason', sa.Text(), nullable=False),
        sa.UniqueConstraint('actor_id', 'request_id', name='uq_platform_account_request'),
        sa.CheckConstraint('char_length(reason) BETWEEN 1 AND 1000', name='platform_account_reason'),
        sa.CheckConstraint("jsonb_typeof(request_payload) = 'object'", name='platform_account_payload'))
    op.create_index('ix_platform_account_actions_target_created', 'platform_account_actions', ['target_user_id', 'created_at', 'id'])


def downgrade():
    connection = op.get_bind()
    # Block writers before checking all three tables; never partially discard history.
    connection.execute(sa.text('LOCK TABLE platform_administrators, platform_account_statuses, platform_account_actions IN ACCESS EXCLUSIVE MODE'))
    for table in ('platform_administrators', 'platform_account_statuses', 'platform_account_actions'):
        if connection.scalar(sa.text(f'SELECT EXISTS (SELECT 1 FROM {table})')):
            raise RuntimeError('Platform account data exists; downgrade refused')
    op.drop_index('ix_platform_account_actions_target_created', table_name='platform_account_actions')
    op.drop_table('platform_account_actions')
    op.drop_table('platform_account_statuses')
    op.drop_table('platform_administrators')
