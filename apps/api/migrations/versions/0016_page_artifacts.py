"""Formal immutable page deliveries and independently copied image resources."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0016_page_artifacts'
down_revision = '0015_detail_pages'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('page_artifacts',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id'), nullable=False),
        sa.Column('task_id', UUID(as_uuid=True), sa.ForeignKey('creator_production_tasks.id'), nullable=False),
        sa.Column('creator_workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.Column('version_id', UUID(as_uuid=True), sa.ForeignKey('detail_page_versions.id'), nullable=False),
        sa.Column('version_sequence', sa.Integer(), nullable=False),
        sa.Column('source_version', sa.Integer(), nullable=False),
        sa.Column('content', JSONB(), nullable=False),
        sa.Column('manifest', JSONB(), nullable=False),
        sa.Column('content_sha256', sa.String(64), nullable=False),
        sa.Column('request_id', UUID(as_uuid=True), nullable=False),
        sa.Column('request_payload', JSONB(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['project_id', 'task_id'], ['creator_production_tasks.project_id', 'creator_production_tasks.id']),
        sa.UniqueConstraint('task_id', 'request_id', name='uq_page_artifact_request'),
        sa.CheckConstraint('version_sequence > 0 AND source_version > 0 AND char_length(content_sha256) = 64', name='page_artifact_numbers'),
        sa.CheckConstraint("jsonb_typeof(content) = 'object' AND jsonb_typeof(request_payload) = 'object' AND jsonb_typeof(manifest) = 'array' AND jsonb_array_length(manifest) <= 20", name='page_artifact_content'))
    for table in ('brand_submissions', 'creator_production_submissions'):
        op.add_column(table, sa.Column('artifact_id', UUID(as_uuid=True), nullable=True))
        op.create_foreign_key('fk_' + table + '_artifact', table, 'page_artifacts', ['artifact_id'], ['id'])
        op.create_unique_constraint('uq_' + table + '_artifact', table, ['artifact_id'])
    op.drop_constraint('creator_submission_limits', 'creator_production_submissions', type_='check')
    op.create_check_constraint('creator_submission_limits', 'creator_production_submissions',
        "jsonb_typeof(media_ids) = 'array' AND ((artifact_id IS NULL AND jsonb_array_length(media_ids) BETWEEN 1 AND 10) OR (artifact_id IS NOT NULL AND jsonb_array_length(media_ids) = 0))")
    op.drop_constraint('brand_submission_media_position', 'brand_submission_media', type_='check')
    op.create_check_constraint('brand_submission_media_position', 'brand_submission_media', 'position BETWEEN 0 AND 19')


def downgrade():
    if op.get_bind().scalar(sa.text('SELECT EXISTS (SELECT 1 FROM page_artifacts) OR EXISTS (SELECT 1 FROM brand_submissions WHERE artifact_id IS NOT NULL) OR EXISTS (SELECT 1 FROM creator_production_submissions WHERE artifact_id IS NOT NULL) OR EXISTS (SELECT 1 FROM brand_submission_media WHERE position > 9)')):
        raise RuntimeError('Page artifact data exists; preserve it before downgrade')
    op.drop_constraint('brand_submission_media_position', 'brand_submission_media', type_='check')
    op.create_check_constraint('brand_submission_media_position', 'brand_submission_media', 'position BETWEEN 0 AND 9')
    op.drop_constraint('creator_submission_limits', 'creator_production_submissions', type_='check')
    op.create_check_constraint('creator_submission_limits', 'creator_production_submissions', "jsonb_typeof(media_ids) = 'array' AND jsonb_array_length(media_ids) BETWEEN 1 AND 10")
    for table in ('creator_production_submissions', 'brand_submissions'):
        op.drop_constraint('uq_' + table + '_artifact', table, type_='unique')
        op.drop_constraint('fk_' + table + '_artifact', table, type_='foreignkey')
        op.drop_column(table, 'artifact_id')
    op.drop_table('page_artifacts')
