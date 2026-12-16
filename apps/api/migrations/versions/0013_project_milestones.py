"""Private execution milestones; existing task contracts remain unchanged."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0013_project_milestones'
down_revision = '0012_marketplace'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('project_milestones',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id'), nullable=False),
        sa.Column('request_id', UUID(as_uuid=True), nullable=False),
        sa.Column('request_payload', JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column('title', sa.String(120), nullable=False),
        sa.Column('description', sa.Text(), nullable=False, server_default=''),
        sa.Column('kind', sa.String(16), nullable=False),
        sa.Column('due_date', sa.Date(), nullable=False),
        sa.Column('status', sa.String(16), nullable=False, server_default='planned'),
        sa.Column('task_ids', JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column('deliverable_ids', JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('completion_note', sa.Text(), nullable=False, server_default=''),
        sa.Column('completed_at', sa.DateTime(timezone=True)),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint('workspace_id', 'project_id', 'request_id', name='uq_project_milestone_request'),
        sa.CheckConstraint("kind IN ('checkpoint','acceptance') AND status IN ('planned','active','completed','cancelled') AND version > 0", name='milestone_state'),
        sa.CheckConstraint("jsonb_typeof(request_payload) = 'object'", name='milestone_request_payload'),
        sa.CheckConstraint("char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(description) <= 4000 AND char_length(completion_note) <= 4000", name='milestone_text'),
        sa.CheckConstraint("jsonb_typeof(task_ids) = 'array' AND jsonb_array_length(task_ids) <= 200 AND jsonb_typeof(deliverable_ids) = 'array' AND jsonb_array_length(deliverable_ids) <= 50", name='milestone_references'))
    op.create_index('ix_project_milestones_scope', 'project_milestones', ['workspace_id', 'project_id', 'due_date', 'created_at', 'id'])


def downgrade():
    if op.get_bind().scalar(sa.text('SELECT EXISTS (SELECT 1 FROM project_milestones)')):
        raise RuntimeError('Milestone data exists; export and preserve it before downgrade')
    op.drop_table('project_milestones')
