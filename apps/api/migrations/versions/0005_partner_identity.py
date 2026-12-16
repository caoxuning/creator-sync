"""Add optional partner contact email without backfilling legacy identities."""
from alembic import op
import sqlalchemy as sa

revision = "0005_partner_identity"
down_revision = "0004_module04"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("brand_partners", sa.Column("email", sa.String(254), nullable=True))


def downgrade():
    op.drop_column("brand_partners", "email")
