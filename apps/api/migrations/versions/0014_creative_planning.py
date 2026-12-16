"""Private creative drafts and immutable formal revision snapshots."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0014_creative_planning'
down_revision = '0013_project_milestones'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('creative_plans',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id'), nullable=False, unique=True),
        sa.Column('creator_workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('draft', JSONB(), nullable=False),
        sa.Column('draft_source_version', sa.Integer(), nullable=False),
        sa.Column('confirmed_revision_id', UUID(as_uuid=True)),
        sa.Column('task_links', JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint('version > 0 AND draft_source_version > 0', name='creative_plan_versions'),
        sa.CheckConstraint("jsonb_typeof(draft) = 'object' AND jsonb_typeof(task_links) = 'array' AND jsonb_array_length(task_links) <= 200", name='creative_plan_content'))
    op.create_table('creative_revisions',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('plan_id', UUID(as_uuid=True), sa.ForeignKey('creative_plans.id'), nullable=False),
        sa.Column('sequence', sa.Integer(), nullable=False),
        sa.Column('request_id', UUID(as_uuid=True), nullable=False),
        sa.Column('request_payload', JSONB(), nullable=False),
        sa.Column('content', JSONB(), nullable=False),
        sa.Column('source_version', sa.Integer(), nullable=False),
        sa.Column('status', sa.String(24), nullable=False, server_default='pending'),
        sa.Column('review_note', sa.Text(), nullable=False, server_default=''),
        sa.Column('reviewed_by', UUID(as_uuid=True), sa.ForeignKey('users.id')),
        sa.Column('reviewed_at', sa.DateTime(timezone=True)),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint('plan_id', 'sequence', name='uq_creative_revision_sequence'),
        sa.UniqueConstraint('plan_id', 'request_id', name='uq_creative_revision_request'),
        sa.CheckConstraint("sequence BETWEEN 1 AND 50 AND source_version > 0 AND status IN ('pending','confirmed','changes_requested','superseded')", name='creative_revision_state'),
        sa.CheckConstraint("jsonb_typeof(content) = 'object' AND jsonb_typeof(request_payload) = 'object' AND char_length(review_note) <= 2000", name='creative_revision_content'))


def downgrade():
    if op.get_bind().scalar(sa.text('SELECT EXISTS (SELECT 1 FROM creative_plans) OR EXISTS (SELECT 1 FROM creative_revisions)')):
        raise RuntimeError('Creative planning data exists; preserve it before downgrade')
    op.drop_table('creative_revisions')
    op.drop_table('creative_plans')
