"""Personal read metadata only; no event or business backfill."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = '0023_inbox_reads'
down_revision = '0022_messaging'
branch_labels = None
depends_on = None


def upgrade():
    op.create_unique_constraint('uq_inbox_membership_scope', 'memberships', ['workspace_id', 'id'])
    op.create_table('inbox_read_receipts',
        sa.Column('workspace_id', UUID(), primary_key=True),
        sa.Column('membership_id', UUID(), primary_key=True),
        sa.Column('event_id', UUID(), sa.ForeignKey('audit_events.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('read_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['workspace_id', 'membership_id'], ['memberships.workspace_id', 'memberships.id'], ondelete='CASCADE'))


def downgrade():
    op.drop_table('inbox_read_receipts')
    op.drop_constraint('uq_inbox_membership_scope', 'memberships', type_='unique')
