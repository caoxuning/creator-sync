"""Private video proofs, formal bindings and timestamp feedback."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = '0033_formal_videos'
down_revision = '0032_quote_line_items'
branch_labels = None
depends_on = None

IMAGE_PAGE_TARGET = """CASE WHEN jsonb_typeof(target) != 'object' THEN false
 WHEN target->>'kind' = 'block' THEN target ?& ARRAY['kind','block_id']
 AND target - ARRAY['kind','block_id'] = '{}'::jsonb AND jsonb_typeof(target->'block_id') = 'string'
 WHEN target->>'kind' = 'image' THEN target ?& ARRAY['kind','resource_id','x','y','width','height']
 AND target - ARRAY['kind','resource_id','x','y','width','height'] = '{}'::jsonb
 AND jsonb_typeof(target->'resource_id') = 'string'
 AND CASE WHEN jsonb_typeof(target->'x') = 'number' AND jsonb_typeof(target->'y') = 'number'
 AND jsonb_typeof(target->'width') = 'number' AND jsonb_typeof(target->'height') = 'number'
 THEN (target->>'x')::numeric >= 0 AND (target->>'y')::numeric >= 0
 AND (target->>'width')::numeric > 0 AND (target->>'height')::numeric > 0
 AND (target->>'x')::numeric + (target->>'width')::numeric <= 1
 AND (target->>'y')::numeric + (target->>'height')::numeric <= 1 ELSE false END ELSE false END"""
VIDEO_TARGET = """CASE WHEN jsonb_typeof(target) = 'object' AND target->>'kind' = 'video'
 AND target ?& ARRAY['kind','resource_id','timestamp_ms']
 AND target - ARRAY['kind','resource_id','timestamp_ms'] = '{}'::jsonb
 AND jsonb_typeof(target->'resource_id') = 'string' AND jsonb_typeof(target->'timestamp_ms') = 'number'
 THEN (target->>'timestamp_ms')::numeric BETWEEN 0 AND 60000
 AND (target->>'timestamp_ms')::numeric = trunc((target->>'timestamp_ms')::numeric) ELSE false END"""
OLD_MEDIA = "jsonb_typeof(media_ids) = 'array' AND ((artifact_id IS NULL AND jsonb_array_length(media_ids) BETWEEN 1 AND 10) OR (artifact_id IS NOT NULL AND jsonb_array_length(media_ids) = 0))"


def identity():
    return [sa.Column('id', UUID(), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())]


def upgrade():
    op.create_table('formal_video_uploads', *identity(),
        sa.Column('project_id', UUID(), sa.ForeignKey('brand_projects.id'), nullable=False),
        sa.Column('task_id', UUID(), sa.ForeignKey('creator_production_tasks.id'), nullable=False),
        sa.Column('uploaded_by', UUID(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('filename', sa.String(255), nullable=False),
        sa.Column('storage_key', sa.String(64), nullable=False, unique=True),
        sa.Column('sha256', sa.String(64), nullable=False),
        sa.Column('size', sa.Integer(), nullable=False),
        sa.Column('duration_ms', sa.Integer(), nullable=False),
        sa.UniqueConstraint('task_id', 'id', name='uq_video_task_upload'),
        sa.CheckConstraint('size BETWEEN 1 AND 33554432 AND duration_ms BETWEEN 1 AND 60000', name='video_upload_limits'))
    op.create_table('formal_submission_videos', *identity(),
        sa.Column('submission_id', UUID(), sa.ForeignKey('brand_submissions.id'), nullable=False, unique=True),
        sa.Column('upload_id', UUID(), sa.ForeignKey('formal_video_uploads.id'), nullable=False),
        sa.Column('sha256', sa.String(64), nullable=False),
        sa.Column('duration_ms', sa.Integer(), nullable=False))
    op.drop_constraint('creator_submission_limits', 'creator_production_submissions', type_='check')
    op.create_check_constraint('creator_submission_limits', 'creator_production_submissions',
        "jsonb_typeof(media_ids) = 'array' AND ((artifact_id IS NULL AND jsonb_array_length(media_ids) BETWEEN 0 AND 10) OR (artifact_id IS NOT NULL AND jsonb_array_length(media_ids) = 0))")
    op.drop_constraint('submission_feedback_target', 'submission_feedback', type_='check')
    op.create_check_constraint('submission_feedback_target', 'submission_feedback', f'({IMAGE_PAGE_TARGET}) OR ({VIDEO_TARGET})')


def downgrade():
    op.execute('LOCK TABLE formal_video_uploads, formal_submission_videos, submission_feedback IN ACCESS EXCLUSIVE MODE')
    if op.get_bind().scalar(sa.text("SELECT EXISTS(SELECT 1 FROM formal_video_uploads) OR EXISTS(SELECT 1 FROM submission_feedback WHERE target->>'kind' = 'video')")):
        raise RuntimeError('Video records exist; preserve them before downgrade')
    op.drop_constraint('submission_feedback_target', 'submission_feedback', type_='check')
    op.create_check_constraint('submission_feedback_target', 'submission_feedback', IMAGE_PAGE_TARGET)
    op.drop_constraint('creator_submission_limits', 'creator_production_submissions', type_='check')
    op.create_check_constraint('creator_submission_limits', 'creator_production_submissions', OLD_MEDIA)
    op.drop_table('formal_submission_videos')
    op.drop_table('formal_video_uploads')
