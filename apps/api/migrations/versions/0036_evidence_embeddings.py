"""Q3 task evidence vectors, keyed by stable evidence content and model fingerprint."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import ARRAY, UUID

revision = '0036_evidence_embeddings'
down_revision = '0035_market_creator_invitations'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('evidence_embedding',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id', ondelete='CASCADE'), nullable=False),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id', ondelete='CASCADE'), nullable=False),
        sa.Column('evidence_id', sa.String(200), nullable=False),
        sa.Column('kind', sa.String(8), nullable=False),
        sa.Column('source_version', sa.Integer(), nullable=False),
        sa.Column('media_id', UUID(as_uuid=True), nullable=True),
        sa.Column('media_kind', sa.String(8), nullable=True),
        sa.Column('content_sha256', sa.String(64), nullable=False),
        sa.Column('model_fingerprint', sa.String(64), nullable=False),
        sa.Column('vector', ARRAY(sa.REAL()), nullable=False),
        sa.Column('vector_dimension', sa.Integer(), nullable=False, server_default='2048'),
        sa.UniqueConstraint('workspace_id', 'project_id', 'evidence_id', 'source_version', 'content_sha256', 'model_fingerprint', name='uq_evidence_embedding_key'),
        sa.CheckConstraint(
            "source_version > 0 AND vector_dimension = 2048 AND cardinality(vector) = 2048 "
            "AND char_length(content_sha256) = 64 AND char_length(model_fingerprint) = 64 "
            "AND ((kind = 'text' AND media_id IS NULL AND media_kind IS NULL) OR "
            "(kind = 'image' AND media_id IS NOT NULL AND media_kind IN ('shared', 'upload')))",
            name='evidence_embedding_limits'),
    )
    op.create_index('ix_evidence_embedding_lookup', 'evidence_embedding',
                    ['workspace_id', 'project_id', 'source_version', 'model_fingerprint'])


def downgrade():
    conn = op.get_bind()
    conn.execute(sa.text('LOCK TABLE evidence_embedding IN ACCESS EXCLUSIVE MODE'))
    if conn.scalar(sa.text('SELECT EXISTS (SELECT 1 FROM evidence_embedding)')):
        raise RuntimeError('Preserve task evidence vectors before downgrade')
    op.drop_table('evidence_embedding')
