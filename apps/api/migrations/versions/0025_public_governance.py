"""Persistent listing restrictions and public-only receipts; no backfill."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0025_public_governance'
down_revision = '0024_platform_accounts'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('public_content_restrictions',
        sa.Column('listing_id', UUID(), sa.ForeignKey('market_listings.id'), primary_key=True),
        sa.Column('blocked', sa.Boolean(), nullable=False),
        sa.Column('version', sa.Integer(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint('version > 0', name='public_content_restriction_version'))
    op.create_table('public_content_actions',
        sa.Column('id', UUID(), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('actor_id', UUID(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('listing_id', UUID(), sa.ForeignKey('market_listings.id'), nullable=False),
        sa.Column('request_id', UUID(), nullable=False),
        sa.Column('request_payload', JSONB(), nullable=False),
        sa.Column('blocked', sa.Boolean(), nullable=False),
        sa.Column('reason', sa.Text(), nullable=False),
        sa.Column('published_version', sa.Integer(), nullable=True),
        sa.Column('public_snapshot', JSONB(), nullable=True),
        sa.UniqueConstraint('actor_id', 'request_id', name='uq_public_content_request'),
        sa.CheckConstraint('char_length(reason) BETWEEN 1 AND 1000', name='public_content_reason'),
        sa.CheckConstraint("jsonb_typeof(request_payload) = 'object'", name='public_content_payload'),
        sa.CheckConstraint("public_snapshot IS NULL OR jsonb_typeof(public_snapshot) = 'object'", name='public_content_snapshot'),
        sa.CheckConstraint('published_version IS NULL OR published_version > 0', name='public_content_published_version'))
    op.create_index('ix_public_content_actions_listing_created', 'public_content_actions', ['listing_id', 'created_at', 'id'])


def downgrade():
    conn = op.get_bind()
    conn.execute(sa.text('LOCK TABLE public_content_restrictions, public_content_actions IN ACCESS EXCLUSIVE MODE'))
    for table in ('public_content_restrictions', 'public_content_actions'):
        if conn.scalar(sa.text(f'SELECT EXISTS (SELECT 1 FROM {table})')):
            raise RuntimeError('Public governance data exists; downgrade refused')
    op.drop_index('ix_public_content_actions_listing_created', table_name='public_content_actions')
    op.drop_table('public_content_actions')
    op.drop_table('public_content_restrictions')
