"""Private project ledgers. Only new tables; no business data backfill."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0019_finance_ledger'
down_revision = '0018_resource_scheduling'
branch_labels = None
depends_on = None


def identity():
    return [sa.Column('id', UUID(as_uuid=True), primary_key=True),
            sa.Column('workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
            sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())]


def versioned():
    return [sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())]


def record():
    return [sa.Column('request_id', UUID(as_uuid=True), nullable=False),
            sa.Column('request_payload', JSONB(), nullable=False),
            sa.Column('created_by', UUID(as_uuid=True), sa.ForeignKey('users.id'), nullable=False),
            sa.Column('amount_minor', sa.BigInteger(), nullable=False),
            sa.Column('notes', sa.Text(), nullable=False),
            sa.Column('voided', sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column('void_reason', sa.Text(), nullable=False, server_default='')]


def upgrade():
    categories = " AND ".join(
        f"jsonb_typeof(categories->'{key}') = 'number' AND (categories->>'{key}') ~ '^[0-9]+$' AND (categories->>'{key}')::numeric BETWEEN 0 AND 1000000000000"
        for key in ('outsourcing', 'production', 'licensing', 'other'))
    op.create_table('finance_budgets', *identity(), *versioned(),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id'), nullable=False),
        sa.Column('categories', JSONB(), nullable=False), sa.Column('notes', sa.Text(), nullable=False),
        sa.UniqueConstraint('workspace_id', 'project_id', name='uq_finance_budget_project'),
        sa.CheckConstraint('version > 0 AND char_length(notes) <= 2000', name='finance_budget_limits'),
        sa.CheckConstraint("CASE WHEN jsonb_typeof(categories) = 'object' AND categories ?& array['outsourcing','production','licensing','other'] AND (categories - array['outsourcing','production','licensing','other']) = '{}'::jsonb THEN " + categories + ' ELSE false END', name='finance_budget_categories'))
    op.create_table('finance_entries', *identity(), *versioned(), *record(),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id'), nullable=False),
        sa.Column('kind', sa.String(16), nullable=False), sa.Column('category', sa.String(16), nullable=False),
        sa.Column('title', sa.String(120), nullable=False), sa.Column('due_date', sa.Date(), nullable=False),
        sa.Column('counterparty', sa.String(120), nullable=False),
        sa.UniqueConstraint('workspace_id', 'request_id', name='uq_finance_entry_request'),
        sa.UniqueConstraint('workspace_id', 'id', name='uq_finance_entry_scope'),
        sa.CheckConstraint("version > 0 AND amount_minor BETWEEN 1 AND 1000000000000 AND kind IN ('receivable','payable') AND category IN ('outsourcing','production','licensing','other')", name='finance_entry_numbers'),
        sa.CheckConstraint("char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(btrim(counterparty)) BETWEEN 1 AND 120 AND char_length(notes) <= 2000 AND char_length(void_reason) <= 2000 AND (NOT voided OR char_length(btrim(void_reason)) > 0) AND jsonb_typeof(request_payload) = 'object'", name='finance_entry_text'))
    op.create_table('finance_settlements', *identity(), *record(),
        sa.Column('entry_id', UUID(as_uuid=True), nullable=False),
        sa.Column('paid_on', sa.Date(), nullable=False), sa.Column('reference', sa.String(120), nullable=False),
        sa.ForeignKeyConstraint(['workspace_id', 'entry_id'], ['finance_entries.workspace_id', 'finance_entries.id']),
        sa.UniqueConstraint('workspace_id', 'request_id', name='uq_finance_settlement_request'),
        sa.CheckConstraint('amount_minor BETWEEN 1 AND 1000000000000', name='finance_settlement_amount'),
        sa.CheckConstraint("char_length(reference) <= 120 AND char_length(notes) <= 2000 AND char_length(void_reason) <= 2000 AND (NOT voided OR char_length(btrim(void_reason)) > 0) AND jsonb_typeof(request_payload) = 'object'", name='finance_settlement_text'))
    for table in ('finance_budgets', 'finance_entries', 'finance_settlements'):
        op.create_index('ix_' + table + '_workspace_id', table, ['workspace_id'])
    op.create_index('ix_finance_settlements_entry_id', 'finance_settlements', ['entry_id'])


def downgrade():
    tables = ('finance_settlements', 'finance_entries', 'finance_budgets')
    for table in tables:
        if op.get_bind().scalar(sa.text(f'SELECT EXISTS (SELECT 1 FROM {table})')):
            raise RuntimeError('Finance data exists; preserve it before downgrade')
    for table in tables:
        op.drop_table(table)
