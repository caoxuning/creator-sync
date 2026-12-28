"""Creator-to-creator market invitations and their accepted station conversation."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0035_market_creator_invitations'
down_revision = '0034_cooperation_disputes'
branch_labels = None
depends_on = None

OLD_KIND = "source_kind IN ('cooperation','consultation')"
NEW_KIND = "source_kind IN ('cooperation','consultation','creator_invitation')"
REST = " AND status IN ('active','closed') AND brand_workspace_id != creator_workspace_id AND version > 0 AND char_length(title) BETWEEN 1 AND 120 AND last_sequence BETWEEN 0 AND 10000 AND attachment_bytes BETWEEN 0 AND 67108864"


def upgrade():
    op.create_table('market_creator_invitations',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.Column('target_workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.Column('listing_id', UUID(as_uuid=True), sa.ForeignKey('market_listings.id'), nullable=False),
        sa.Column('listing_version', sa.Integer(), nullable=False),
        sa.Column('listing_snapshot', JSONB(), nullable=False),
        sa.Column('target_name', sa.String(100), nullable=False),
        sa.Column('status', sa.String(16), nullable=False, server_default='pending'),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('conversation_id', UUID(as_uuid=True), nullable=True, unique=True),
        sa.UniqueConstraint('workspace_id', 'target_workspace_id', 'listing_id', name='uq_market_creator_invitation'),
        sa.CheckConstraint("version > 0 AND listing_version > 0 AND status IN ('pending','accepted','declined','withdrawn') AND workspace_id != target_workspace_id AND char_length(target_name) BETWEEN 1 AND 100 AND char_length(btrim(message)) BETWEEN 1 AND 4000", name='market_creator_invitation_limits'))
    op.create_index('ix_market_creator_invitations_target', 'market_creator_invitations', ['target_workspace_id', 'created_at', 'id'])
    op.drop_constraint('messaging_conversation_limits', 'messaging_conversations', type_='check')
    op.create_check_constraint('messaging_conversation_limits', 'messaging_conversations', NEW_KIND + REST)


def downgrade():
    conn = op.get_bind()
    conn.execute(sa.text('LOCK TABLE market_creator_invitations, messaging_conversations IN ACCESS EXCLUSIVE MODE'))
    if conn.scalar(sa.text('SELECT EXISTS (SELECT 1 FROM market_creator_invitations)')):
        raise RuntimeError('Preserve creator invitation history before downgrade')
    if conn.scalar(sa.text("SELECT EXISTS (SELECT 1 FROM messaging_conversations WHERE source_kind = 'creator_invitation')")):
        raise RuntimeError('Preserve creator invitation conversations before downgrade')
    op.drop_constraint('messaging_conversation_limits', 'messaging_conversations', type_='check')
    op.create_check_constraint('messaging_conversation_limits', 'messaging_conversations', OLD_KIND + REST)
    op.drop_table('market_creator_invitations')
