"""Q6 redacted evidence indexing run metrics; preserves rows on downgrade."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = '0038_evidence_index_runs'
down_revision = '0037_page_block_generations'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('evidence_index_runs',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id', ondelete='CASCADE'), nullable=False),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id', ondelete='CASCADE'), nullable=False),
        sa.Column('task_id', UUID(as_uuid=True), sa.ForeignKey('creator_production_tasks.id', ondelete='CASCADE'), nullable=False),
        sa.Column('status', sa.String(12), nullable=False),
        sa.Column('failure_code', sa.String(64), nullable=True),
        sa.Column('latency_ms', sa.Integer(), nullable=False),
        sa.Column('candidates', sa.Integer(), nullable=False, server_default='0'),
        sa.CheckConstraint(
            "status IN ('succeeded','failed') AND latency_ms >= 0 AND candidates >= 0 "
            "AND ((status = 'failed') = (failure_code IS NOT NULL)) "
            "AND (failure_code IS NULL OR failure_code IN ('evidence_index_not_found','evidence_index_unavailable'))",
            name='evidence_index_run_state'),
    )
    op.create_index('ix_evidence_index_runs_status', 'evidence_index_runs', ['status'])


def downgrade():
    conn = op.get_bind()
    conn.execute(sa.text('LOCK TABLE evidence_index_runs IN ACCESS EXCLUSIVE MODE'))
    if conn.scalar(sa.text('SELECT EXISTS (SELECT 1 FROM evidence_index_runs)')):
        raise RuntimeError('Preserve evidence index run observations before downgrade')
    op.drop_table('evidence_index_runs')
