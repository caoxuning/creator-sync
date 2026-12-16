"""Public content complaints and handling receipts only; no backfill."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0026_complaints'
down_revision = '0025_public_governance'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('content_complaints',
        sa.Column('id', UUID(), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('reporter_id', UUID(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('listing_id', UUID(), sa.ForeignKey('market_listings.id'), nullable=False),
        sa.Column('published_version', sa.Integer(), nullable=False),
        sa.Column('public_snapshot', JSONB(), nullable=False),
        sa.Column('category', sa.Text(), nullable=False),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('status', sa.Text(), nullable=False),
        sa.Column('version', sa.Integer(), nullable=False),
        sa.Column('request_id', UUID(), nullable=False),
        sa.Column('request_payload', JSONB(), nullable=False),
        sa.UniqueConstraint('reporter_id', 'request_id', name='uq_complaint_request'),
        sa.UniqueConstraint('reporter_id', 'listing_id', 'published_version', name='uq_complaint_publication'),
        sa.CheckConstraint('published_version > 0 AND version > 0', name='complaint_versions'),
        sa.CheckConstraint("category IN ('misleading','rights','inappropriate','other')", name='complaint_category'),
        sa.CheckConstraint("status IN ('submitted','reviewing','resolved','rejected')", name='complaint_status'),
        sa.CheckConstraint('char_length(btrim(description)) > 0 AND char_length(description) <= 2000', name='complaint_description'),
        sa.CheckConstraint("jsonb_typeof(request_payload) = 'object' AND jsonb_typeof(public_snapshot) = 'object'", name='complaint_json'))
    op.create_index('ix_complaints_reporter_created', 'content_complaints', ['reporter_id', 'created_at', 'id'])
    op.create_index('ix_complaints_status_created', 'content_complaints', ['status', 'created_at', 'id'])
    op.create_table('content_complaint_actions',
        sa.Column('id', UUID(), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('complaint_id', UUID(), sa.ForeignKey('content_complaints.id'), nullable=False),
        sa.Column('actor_id', UUID(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('request_id', UUID(), nullable=False),
        sa.Column('request_payload', JSONB(), nullable=False),
        sa.Column('status', sa.Text(), nullable=False),
        sa.Column('reason', sa.Text(), nullable=False),
        sa.UniqueConstraint('actor_id', 'request_id', name='uq_complaint_action_request'),
        sa.CheckConstraint("status IN ('reviewing','resolved','rejected')", name='complaint_action_status'),
        sa.CheckConstraint('char_length(btrim(reason)) > 0 AND char_length(reason) <= 1000', name='complaint_action_reason'),
        sa.CheckConstraint("jsonb_typeof(request_payload) = 'object'", name='complaint_action_json'))
    op.create_index('ix_complaint_actions_created', 'content_complaint_actions', ['complaint_id', 'created_at', 'id'])


def downgrade():
    conn = op.get_bind()
    conn.execute(sa.text('LOCK TABLE content_complaints, content_complaint_actions IN ACCESS EXCLUSIVE MODE'))
    for table in ('content_complaints', 'content_complaint_actions'):
        if conn.scalar(sa.text(f'SELECT EXISTS (SELECT 1 FROM {table})')):
            raise RuntimeError('Complaint data exists; downgrade refused')
    op.drop_index('ix_complaint_actions_created', table_name='content_complaint_actions')
    op.drop_table('content_complaint_actions')
    op.drop_index('ix_complaints_status_created', table_name='content_complaints')
    op.drop_index('ix_complaints_reporter_created', table_name='content_complaints')
    op.drop_table('content_complaints')
