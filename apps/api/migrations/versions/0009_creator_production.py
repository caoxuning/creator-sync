"""Creator-private production and explicit formal delivery mirrors."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0009_creator_production'
down_revision = '0008_creator_cooperations'
branch_labels = None
depends_on = None


def identity():
    return [sa.Column('id', UUID(as_uuid=True), primary_key=True), sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())]


def upgrade():
    op.add_column('brand_projects', sa.Column('creator_completed_at', sa.DateTime(timezone=True)))
    op.create_table('creator_production_tasks', *identity(),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id'), nullable=False),
        sa.Column('title', sa.String(120), nullable=False),
        sa.Column('specification', sa.Text(), nullable=False, server_default=''),
        sa.Column('assignee_id', UUID(as_uuid=True), sa.ForeignKey('users.id')),
        sa.Column('assignee_name', sa.String(80)),
        sa.Column('due_date', sa.Date(), nullable=False),
        sa.Column('deliverable_id', UUID(as_uuid=True), sa.ForeignKey('brand_deliverables.id'), nullable=False),
        sa.Column('status', sa.String(24), nullable=False, server_default='todo'),
        sa.Column('brand_task_id', UUID(as_uuid=True), sa.ForeignKey('brand_tasks.id'), unique=True),
        sa.Column('draft_note', sa.Text(), nullable=False, server_default=''),
        sa.Column('draft_quantity', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('draft_media_ids', JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.UniqueConstraint('project_id', 'id', name='uq_creator_task_scope'),
        sa.CheckConstraint("version > 0 AND status IN ('todo','in_progress','submitted','changes_requested','accepted','cancelled') AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(specification) <= 4000 AND char_length(draft_note) <= 4000 AND draft_quantity BETWEEN 1 AND 999 AND jsonb_typeof(draft_media_ids) = 'array' AND jsonb_array_length(draft_media_ids) <= 10", name='creator_task_limits'))
    op.create_index('ix_creator_tasks_project', 'creator_production_tasks', ['project_id', 'assignee_id'])
    op.create_table('creator_production_uploads', *identity(),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id'), nullable=False),
        sa.Column('uploaded_by', UUID(as_uuid=True), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('filename', sa.String(255), nullable=False),
        sa.Column('storage_key', sa.String(64), nullable=False, unique=True),
        sa.Column('mime_type', sa.String(32), nullable=False),
        sa.Column('size', sa.Integer(), nullable=False),
        sa.Column('width', sa.Integer(), nullable=False),
        sa.Column('height', sa.Integer(), nullable=False),
        sa.Column('published_media_id', UUID(as_uuid=True), sa.ForeignKey('catalog_media.id'), unique=True),
        sa.CheckConstraint("mime_type IN ('image/jpeg','image/png','image/webp') AND size BETWEEN 1 AND 10485760 AND width > 0 AND height > 0 AND width::bigint * height <= 12000000", name='creator_upload_limits'))
    op.create_index('ix_creator_uploads_project', 'creator_production_uploads', ['project_id'])
    op.create_table('creator_production_submissions', *identity(),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id'), nullable=False),
        sa.Column('task_id', UUID(as_uuid=True), nullable=False),
        sa.Column('brand_submission_id', UUID(as_uuid=True), sa.ForeignKey('brand_submissions.id'), nullable=False, unique=True),
        sa.Column('media_ids', JSONB(), nullable=False),
        sa.ForeignKeyConstraint(['project_id', 'task_id'], ['creator_production_tasks.project_id', 'creator_production_tasks.id']),
        sa.CheckConstraint("jsonb_typeof(media_ids) = 'array' AND jsonb_array_length(media_ids) BETWEEN 1 AND 10", name='creator_submission_limits'))


def downgrade():
    op.drop_table('creator_production_submissions')
    op.drop_table('creator_production_uploads')
    op.drop_table('creator_production_tasks')
    op.drop_column('brand_projects', 'creator_completed_at')
