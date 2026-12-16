"""Task-bound private page drafts and immutable page snapshots."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0015_detail_pages'
down_revision = '0014_creative_planning'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('detail_page_documents',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('task_id', UUID(as_uuid=True), sa.ForeignKey('creator_production_tasks.id'), nullable=False, unique=True),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id'), nullable=False),
        sa.Column('creator_workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('draft', JSONB(), nullable=False),
        sa.Column('draft_source_version', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['project_id', 'task_id'], ['creator_production_tasks.project_id', 'creator_production_tasks.id']),
        sa.CheckConstraint('version > 0 AND draft_source_version > 0', name='page_document_versions'),
        sa.CheckConstraint("jsonb_typeof(draft) = 'object'", name='page_document_content'))
    op.create_table('detail_page_versions',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('document_id', UUID(as_uuid=True), sa.ForeignKey('detail_page_documents.id'), nullable=False),
        sa.Column('sequence', sa.Integer(), nullable=False),
        sa.Column('request_id', UUID(as_uuid=True), nullable=False),
        sa.Column('request_payload', JSONB(), nullable=False),
        sa.Column('content', JSONB(), nullable=False),
        sa.Column('source_version', sa.Integer(), nullable=False),
        sa.Column('manifest', JSONB(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint('document_id', 'sequence', name='uq_page_version_sequence'),
        sa.UniqueConstraint('document_id', 'request_id', name='uq_page_version_request'),
        sa.CheckConstraint('sequence BETWEEN 1 AND 50 AND source_version > 0', name='page_version_numbers'),
        sa.CheckConstraint("jsonb_typeof(content) = 'object' AND jsonb_typeof(request_payload) = 'object' AND jsonb_typeof(manifest) = 'array' AND jsonb_array_length(manifest) <= 20", name='page_version_content'))


def downgrade():
    if op.get_bind().scalar(sa.text('SELECT EXISTS (SELECT 1 FROM detail_page_documents) OR EXISTS (SELECT 1 FROM detail_page_versions)')):
        raise RuntimeError('Detail page data exists; preserve it before downgrade')
    op.drop_table('detail_page_versions')
    op.drop_table('detail_page_documents')
