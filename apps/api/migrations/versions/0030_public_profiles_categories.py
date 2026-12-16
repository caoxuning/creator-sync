"""Explicit public profile snapshots and independent service taxonomy."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0030_public_profiles_categories'
down_revision = '0029_cooperation_termination'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('public_profiles',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False, unique=True),
        sa.Column('draft', JSONB(), nullable=False),
        sa.Column('published', JSONB(none_as_null=True)),
        sa.CheckConstraint('version > 0', name='public_profile_version'),
        sa.CheckConstraint("jsonb_typeof(draft) = 'object' AND (published IS NULL OR jsonb_typeof(published) = 'object')", name='public_profile_payload'))
    categories = op.create_table('service_categories',
        sa.Column('id', sa.String(40), primary_key=True), sa.Column('name', sa.String(120), nullable=False))
    op.bulk_insert(categories, [
        {'id': 'photography', 'name': '摄影'}, {'id': 'visual-design', 'name': '视觉设计'},
        {'id': 'video-production', 'name': '视频制作'}, {'id': 'copywriting', 'name': '文案策划'}])
    op.create_table('listing_service_categories',
        sa.Column('listing_id', UUID(as_uuid=True), sa.ForeignKey('market_listings.id'), primary_key=True),
        sa.Column('draft_category_id', sa.String(40), sa.ForeignKey('service_categories.id')),
        sa.Column('published_category_id', sa.String(40), sa.ForeignKey('service_categories.id')))
    op.create_index('ix_listing_service_categories_published_category_id', 'listing_service_categories', ['published_category_id'])


def downgrade():
    conn = op.get_bind()
    conn.execute(sa.text('LOCK TABLE public_profiles, listing_service_categories IN ACCESS EXCLUSIVE MODE'))
    if conn.scalar(sa.text('SELECT EXISTS (SELECT 1 FROM public_profiles) OR EXISTS (SELECT 1 FROM listing_service_categories)')):
        raise RuntimeError('Cannot downgrade: preserve public profile and category history first')
    op.drop_table('listing_service_categories')
    op.drop_table('service_categories')
    op.drop_table('public_profiles')
