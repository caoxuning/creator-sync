"""Private receipt evidence and immutable commercial-source links. No backfill."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0020_finance_evidence'
down_revision = '0019_finance_ledger'
branch_labels = None
depends_on = None


def identity():
    return [sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.Column('created_by', UUID(as_uuid=True), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())]


def upgrade():
    op.create_unique_constraint('uq_finance_entry_project_scope', 'finance_entries', ['workspace_id', 'project_id', 'id'])
    op.create_unique_constraint('uq_finance_settlement_scope', 'finance_settlements', ['workspace_id', 'entry_id', 'id'])
    op.create_table('finance_receipts', *identity(),
        sa.Column('entry_id', UUID(as_uuid=True), nullable=False),
        sa.Column('settlement_id', UUID(as_uuid=True), nullable=False),
        sa.Column('request_id', UUID(as_uuid=True), nullable=False),
        sa.Column('request_payload', JSONB(), nullable=False),
        sa.Column('filename', sa.String(255), nullable=False),
        sa.Column('mime_type', sa.String(32), nullable=False),
        sa.Column('size', sa.Integer(), nullable=False),
        sa.Column('width', sa.Integer(), nullable=False),
        sa.Column('height', sa.Integer(), nullable=False),
        sa.Column('sha256', sa.String(64), nullable=False),
        sa.Column('storage_key', sa.String(64), nullable=False, unique=True),
        sa.Column('notes', sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(['workspace_id', 'entry_id', 'settlement_id'], ['finance_settlements.workspace_id', 'finance_settlements.entry_id', 'finance_settlements.id']),
        sa.UniqueConstraint('workspace_id', 'id', name='uq_finance_receipt_scope'),
        sa.UniqueConstraint('workspace_id', 'request_id', name='uq_finance_receipt_request'),
        sa.CheckConstraint("size BETWEEN 1 AND 5242880 AND width > 0 AND height > 0 AND width::bigint * height <= 12000000 AND mime_type IN ('image/jpeg','image/png','image/webp') AND sha256 ~ '^[0-9a-f]{64}$' AND char_length(notes) <= 1000 AND jsonb_typeof(request_payload) = 'object'", name='finance_receipt_limits'))
    op.create_table('finance_change_links', *identity(),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id'), nullable=False),
        sa.Column('entry_id', UUID(as_uuid=True), nullable=False),
        sa.Column('source_kind', sa.String(16), nullable=False),
        sa.Column('source_id', UUID(as_uuid=True), nullable=False),
        sa.Column('source_version', sa.Integer(), nullable=False),
        sa.Column('source_title', sa.String(120), nullable=False),
        sa.Column('delta_amount_minor', sa.BigInteger(), nullable=False),
        sa.ForeignKeyConstraint(['workspace_id', 'project_id', 'entry_id'], ['finance_entries.workspace_id', 'finance_entries.project_id', 'finance_entries.id']),
        sa.UniqueConstraint('workspace_id', 'source_kind', 'source_id', name='uq_finance_change_source'),
        sa.CheckConstraint("source_kind IN ('internal','bilateral') AND source_version > 0 AND delta_amount_minor != 0 AND delta_amount_minor BETWEEN -100000000 AND 100000000", name='finance_change_limits'))


def downgrade():
    for table in ('finance_receipts', 'finance_change_links'):
        if op.get_bind().scalar(sa.text(f'SELECT EXISTS (SELECT 1 FROM {table})')):
            raise RuntimeError('Finance evidence exists; preserve it before downgrade')
    op.drop_table('finance_change_links')
    op.drop_table('finance_receipts')
    op.drop_constraint('uq_finance_settlement_scope', 'finance_settlements')
    op.drop_constraint('uq_finance_entry_project_scope', 'finance_entries')
