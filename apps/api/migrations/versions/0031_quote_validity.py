"""Independent quotation validity; historical nulls remain unchanged."""
from alembic import op
import sqlalchemy as sa

revision = '0031_quote_validity'
down_revision = '0030_public_profiles_categories'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('cooperation_quotes', sa.Column('valid_until', sa.DateTime(timezone=True), nullable=True))


def downgrade():
    if op.get_bind().scalar(sa.text('SELECT EXISTS (SELECT 1 FROM cooperation_quotes WHERE valid_until IS NOT NULL)')):
        raise RuntimeError('Cannot discard quotation validity / expiry data')
    op.drop_column('cooperation_quotes', 'valid_until')
