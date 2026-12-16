"""Quotation pricing rows; preserve historic lump-sum quotations."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = '0032_quote_line_items'
down_revision = '0031_quote_validity'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('cooperation_quotes', sa.Column('line_items', postgresql.JSONB(), nullable=False, server_default='[]'))


def downgrade():
    op.execute('LOCK TABLE cooperation_quotes IN ACCESS EXCLUSIVE MODE')
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM cooperation_quotes WHERE line_items != '[]'::jsonb)")):
        raise RuntimeError('Cannot discard quotation line items')
    op.drop_column('cooperation_quotes', 'line_items')
