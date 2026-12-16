"""Allow recipient refusal without rewriting existing invitation history.

Downgrade is deliberately refused while declined rows exist. Keep this revision
until an operator-approved archival/data migration can preserve those refusals;
never silently delete rows, reset pending tokens, or relabel refusals as revokes.
"""
from alembic import op
import sqlalchemy as sa

revision = "0027_invitation_decline"
down_revision = "0026_complaints"
branch_labels = None
depends_on = None


def upgrade():
    op.drop_constraint("invitation_status", "invitations", type_="check")
    op.create_check_constraint("invitation_status", "invitations", "status IN ('pending', 'accepted', 'revoked', 'expired', 'declined')")


def downgrade():
    connection = op.get_bind()
    # Fence concurrent writes before checking whether the older schema is safe.
    connection.execute(sa.text("LOCK TABLE invitations IN ACCESS EXCLUSIVE MODE"))
    if connection.scalar(sa.text("SELECT EXISTS (SELECT 1 FROM invitations WHERE status = 'declined')")):
        raise RuntimeError("Cannot downgrade: declined invitations exist; preserve refusal history with an explicitly approved data migration first")
    op.drop_constraint("invitation_status", "invitations", type_="check")
    op.create_check_constraint("invitation_status", "invitations", "status IN ('pending', 'accepted', 'revoked', 'expired')")
