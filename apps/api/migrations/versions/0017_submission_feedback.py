"""Version-scoped bilateral feedback on formal submissions only."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0017_submission_feedback'
down_revision = '0016_page_artifacts'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('submission_feedback',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id'), nullable=False),
        sa.Column('task_id', UUID(as_uuid=True), sa.ForeignKey('brand_tasks.id'), nullable=False),
        sa.Column('submission_id', UUID(as_uuid=True), sa.ForeignKey('brand_submissions.id'), nullable=False),
        sa.Column('author_workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.Column('author_id', UUID(as_uuid=True), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('author_name', sa.String(80), nullable=False),
        sa.Column('author_side', sa.String(16), nullable=False),
        sa.Column('target', JSONB(), nullable=False),
        sa.Column('comment', sa.Text(), nullable=False),
        sa.Column('status', sa.String(16), nullable=False, server_default='open'),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('events', JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column('request_id', UUID(as_uuid=True), nullable=False),
        sa.Column('request_payload', JSONB(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint('submission_id', 'author_id', 'request_id', name='uq_submission_feedback_request'),
        sa.CheckConstraint("author_side IN ('brand', 'creator') AND status IN ('open', 'addressed', 'resolved') AND version > 0", name='submission_feedback_state'),
        sa.CheckConstraint("char_length(btrim(comment)) BETWEEN 1 AND 2000 AND char_length(author_name) BETWEEN 1 AND 80", name='submission_feedback_text'),
        sa.CheckConstraint("jsonb_typeof(request_payload) = 'object' AND jsonb_typeof(events) = 'array' AND jsonb_array_length(events) <= 50", name='submission_feedback_history'),
        sa.CheckConstraint("""CASE WHEN jsonb_typeof(target) != 'object' THEN false
            WHEN target->>'kind' = 'block' THEN
                target ?& ARRAY['kind','block_id'] AND target - ARRAY['kind','block_id'] = '{}'::jsonb
                AND jsonb_typeof(target->'block_id') = 'string'
            WHEN target->>'kind' = 'image' THEN
                target ?& ARRAY['kind','resource_id','x','y','width','height']
                AND target - ARRAY['kind','resource_id','x','y','width','height'] = '{}'::jsonb
                AND jsonb_typeof(target->'resource_id') = 'string'
                AND CASE WHEN jsonb_typeof(target->'x') = 'number' AND jsonb_typeof(target->'y') = 'number'
                    AND jsonb_typeof(target->'width') = 'number' AND jsonb_typeof(target->'height') = 'number'
                    THEN (target->>'x')::numeric >= 0 AND (target->>'y')::numeric >= 0
                        AND (target->>'width')::numeric > 0 AND (target->>'height')::numeric > 0
                        AND (target->>'x')::numeric + (target->>'width')::numeric <= 1
                        AND (target->>'y')::numeric + (target->>'height')::numeric <= 1
                    ELSE false END
            ELSE false END""", name='submission_feedback_target'))
    op.create_index('ix_submission_feedback_submission', 'submission_feedback', ['submission_id', 'created_at', 'id'])


def downgrade():
    if op.get_bind().scalar(sa.text('SELECT EXISTS (SELECT 1 FROM submission_feedback)')):
        raise RuntimeError('Submission feedback data exists; preserve it before downgrade')
    op.drop_table('submission_feedback')
