"""Q5 local block generation ledger; preserves data on downgrade."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0037_page_block_generations'
down_revision = '0036_evidence_embeddings'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('page_block_generations',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id'), nullable=False),
        sa.Column('task_id', UUID(as_uuid=True), sa.ForeignKey('creator_production_tasks.id'), nullable=False),
        sa.Column('creator_workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.Column('actor_id', UUID(as_uuid=True), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('request_id', UUID(as_uuid=True), nullable=False),
        sa.Column('payload_sha256', sa.String(64), nullable=False),
        sa.Column('block_id', UUID(as_uuid=True), nullable=False),
        sa.Column('block_type', sa.String(16), nullable=False),
        sa.Column('model_fingerprint', sa.String(64), nullable=False),
        sa.Column('status', sa.String(12), nullable=False, server_default='pending'),
        sa.Column('proposal', JSONB(), nullable=True),
        sa.Column('evidence_meta', JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column('failure_code', sa.String(64), nullable=True),
        sa.Column('latency_ms', sa.Integer(), nullable=True),
        sa.Column('prompt_tokens', sa.Integer(), nullable=True),
        sa.Column('completion_tokens', sa.Integer(), nullable=True),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(['project_id', 'task_id'], ['creator_production_tasks.project_id', 'creator_production_tasks.id']),
        sa.UniqueConstraint('task_id', 'request_id', name='uq_page_generation_request'),
        sa.CheckConstraint(
            "block_type IN ('heading','text','image','parameters') AND status IN ('pending','succeeded','failed') "
            "AND char_length(payload_sha256) = 64 AND char_length(model_fingerprint) = 64 "
            "AND ((status = 'succeeded' AND proposal IS NOT NULL AND jsonb_typeof(proposal) = 'object') "
            "OR (status <> 'succeeded' AND proposal IS NULL)) "
            "AND ((status = 'failed') = (failure_code IS NOT NULL)) "
            "AND (failure_code IS NULL OR char_length(failure_code) <= 64)",
            name='page_generation_state'),
        sa.CheckConstraint(
            "jsonb_typeof(evidence_meta) = 'object' "
            "AND (latency_ms IS NULL OR latency_ms >= 0) "
            "AND (prompt_tokens IS NULL OR prompt_tokens >= 0) "
            "AND (completion_tokens IS NULL OR completion_tokens >= 0)",
            name='page_generation_meta'),
    )
    op.create_index('ix_page_generation_task_status', 'page_block_generations', ['task_id', 'status'])


def downgrade():
    conn = op.get_bind()
    conn.execute(sa.text('LOCK TABLE page_block_generations IN ACCESS EXCLUSIVE MODE'))
    if conn.scalar(sa.text('SELECT EXISTS (SELECT 1 FROM page_block_generations)')):
        raise RuntimeError('Preserve page block generations before downgrade')
    op.drop_table('page_block_generations')
