"""Independent public snapshots, private consultations and demand applications."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0012_marketplace'
down_revision = '0011_multi_cooperation'
branch_labels = None
depends_on = None


def identity(revised=False):
    columns = [sa.Column('id', UUID(as_uuid=True), primary_key=True),
               sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())]
    if revised:
        columns += [sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
                    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())]
    return columns


def ref(name, table, nullable=False, unique=False):
    return sa.Column(name, UUID(as_uuid=True), sa.ForeignKey(table + '.id'), nullable=nullable, unique=unique)


def upgrade():
    op.create_table('market_listings', *identity(True), ref('workspace_id', 'workspaces'),
        sa.Column('kind', sa.String(16), nullable=False),
        sa.Column('status', sa.String(16), nullable=False, server_default='draft'),
        sa.Column('draft', JSONB(), nullable=False), sa.Column('published', JSONB(none_as_null=True)),
        sa.Column('published_version', sa.Integer()), ref('brief_id', 'brand_briefs', True),
        sa.Column('demand_version', sa.Integer()),
        sa.CheckConstraint("kind IN ('work','service','demand') AND status IN ('draft','published') AND version > 0", name='market_listing_state'),
        sa.CheckConstraint("(kind = 'demand') = (brief_id IS NOT NULL)", name='market_listing_brief'),
        sa.CheckConstraint("jsonb_typeof(draft) = 'object' AND (published IS NULL OR jsonb_typeof(published) = 'object')", name='market_listing_payload'),
        sa.CheckConstraint("(published IS NULL) = (published_version IS NULL) AND (status != 'published' OR published IS NOT NULL)", name='market_listing_publication'))
    op.create_index('ix_market_listings_workspace', 'market_listings', ['workspace_id', 'created_at', 'id'])
    op.create_index('ix_market_listings_public', 'market_listings', ['status', 'kind', 'created_at', 'id'])
    op.create_table('marketplace_media', *identity(), ref('workspace_id', 'workspaces'), ref('uploaded_by', 'users'),
        sa.Column('filename', sa.String(255), nullable=False), sa.Column('storage_key', sa.String(64), nullable=False, unique=True),
        sa.Column('mime_type', sa.String(32), nullable=False), sa.Column('size', sa.Integer(), nullable=False),
        sa.Column('width', sa.Integer(), nullable=False), sa.Column('height', sa.Integer(), nullable=False),
        sa.CheckConstraint("mime_type IN ('image/jpeg','image/png','image/webp') AND size BETWEEN 1 AND 10485760 AND width > 0 AND height > 0 AND width::bigint * height <= 12000000", name='marketplace_media_limits'))
    op.create_index('ix_marketplace_media_workspace', 'marketplace_media', ['workspace_id'])
    op.create_table('market_consultations', *identity(True), ref('workspace_id', 'workspaces'),
        sa.Column('request_id', UUID(as_uuid=True), nullable=False), sa.Column('request_payload', JSONB(), nullable=False),
        ref('service_id', 'market_listings'), sa.Column('service_version', sa.Integer(), nullable=False),
        ref('creator_workspace_id', 'workspaces'), sa.Column('creator_name', sa.String(100), nullable=False),
        sa.Column('service_snapshot', JSONB(), nullable=False), sa.Column('option_keys', JSONB(), nullable=False),
        sa.Column('reference_amount_minor', sa.Integer(), nullable=False), ref('brief_id', 'brand_briefs', unique=True),
        ref('cooperation_id', 'cooperations', True, True),
        sa.UniqueConstraint('workspace_id', 'request_id', name='uq_market_consultation_request'),
        sa.CheckConstraint('version > 0 AND service_version > 0 AND reference_amount_minor BETWEEN 0 AND 100000000', name='market_consultation_limits'))
    op.create_index('ix_market_consultations_workspace', 'market_consultations', ['workspace_id', 'created_at', 'id'])
    op.create_table('market_applications', *identity(True), ref('listing_id', 'market_listings'),
        sa.Column('listing_version', sa.Integer(), nullable=False), sa.Column('demand_version', sa.Integer(), nullable=False),
        sa.Column('listing_snapshot', JSONB(), nullable=False), ref('creator_workspace_id', 'workspaces'),
        sa.Column('creator_name', sa.String(100), nullable=False), sa.Column('status', sa.String(16), nullable=False, server_default='submitted'),
        sa.Column('message', sa.Text(), nullable=False), sa.Column('quantity', sa.Integer(), nullable=False), ref('cooperation_id', 'cooperations', True, True),
        sa.UniqueConstraint('listing_id', 'creator_workspace_id', name='uq_market_application_creator'),
        sa.CheckConstraint("version > 0 AND listing_version > 0 AND demand_version > 0 AND status IN ('submitted','withdrawn','declined','invited') AND quantity BETWEEN 1 AND 999 AND char_length(btrim(message)) BETWEEN 1 AND 4000", name='market_application_limits'))
    op.create_index('ix_market_applications_creator', 'market_applications', ['creator_workspace_id', 'created_at', 'id'])


def downgrade():
    conn = op.get_bind()
    for table in ['market_applications', 'market_consultations', 'market_listings', 'marketplace_media']:
        if conn.scalar(sa.text(f'SELECT EXISTS (SELECT 1 FROM {table})')):
            raise RuntimeError('Marketplace data exists; export and preserve it before downgrade')
    for table in ['market_applications', 'market_consultations', 'marketplace_media', 'market_listings']:
        op.drop_table(table)
