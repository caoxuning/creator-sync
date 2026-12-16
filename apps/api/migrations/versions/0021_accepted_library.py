"""Private accepted references and scoped reuse history. No backfill or files."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0021_accepted_library'
down_revision = '0020_finance_evidence'
branch_labels = None
depends_on = None


def identity():
    return [sa.Column('id', UUID(), primary_key=True),
        sa.Column('workspace_id', UUID(), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())]


def version():
    return [sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())]


def policy():
    return [sa.Column('title', sa.String(120), nullable=False), sa.Column('category', sa.String(24), nullable=False),
        sa.Column('tags', JSONB(), nullable=False), sa.Column('usage_scope', sa.Text(), nullable=False),
        sa.Column('allowed_channels', JSONB(), nullable=False), sa.Column('policy_hash', sa.String(64), nullable=False),
        sa.CheckConstraint("char_length(btrim(title)) BETWEEN 1 AND 120 AND category IN ('photography','detail_page','other') AND char_length(btrim(usage_scope)) BETWEEN 1 AND 1000 AND jsonb_typeof(tags) = 'array' AND jsonb_array_length(tags) <= 10 AND jsonb_typeof(allowed_channels) = 'array' AND jsonb_array_length(allowed_channels) BETWEEN 1 AND 6 AND allowed_channels <@ '[\"xiaohongshu\",\"wechat_video\",\"taobao\",\"douyin\",\"website\",\"other\"]'::jsonb AND policy_hash ~ '^[0-9a-f]{64}$'", name='library_policy_limits')]


def upgrade():
    op.create_table('library_assets', *identity(), *version(), *policy(),
        sa.Column('submission_id', UUID(), sa.ForeignKey('brand_submissions.id'), nullable=False),
        sa.Column('request_id', UUID(), nullable=False), sa.Column('request_payload', JSONB(), nullable=False),
        sa.Column('created_by', UUID(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('source_project_id', UUID(), sa.ForeignKey('brand_projects.id'), nullable=False),
        sa.Column('source_task_id', UUID(), sa.ForeignKey('brand_tasks.id'), nullable=False),
        sa.Column('brand_id', UUID(), sa.ForeignKey('catalog_brands.id'), nullable=False),
        sa.Column('product_id', UUID(), sa.ForeignKey('catalog_products.id')),
        sa.Column('sequence', sa.Integer(), nullable=False), sa.Column('accepted_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('content_type', sa.String(24), nullable=False), sa.Column('manifest', JSONB(), nullable=False),
        sa.Column('artifact_digest', sa.String(64)), sa.Column('archived', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.UniqueConstraint('workspace_id', 'submission_id', name='uq_library_asset_source'),
        sa.UniqueConstraint('workspace_id', 'request_id', name='uq_library_asset_request'),
        sa.UniqueConstraint('workspace_id', 'id', name='uq_library_asset_scope'),
        sa.CheckConstraint("version > 0 AND sequence > 0 AND content_type IN ('image','detail_page') AND jsonb_typeof(manifest) = 'array' AND jsonb_array_length(manifest) <= 20", name='library_asset_source_limits'))
    op.create_table('library_asset_revisions', *identity(), *policy(),
        sa.Column('asset_id', UUID(), nullable=False), sa.Column('version', sa.Integer(), nullable=False),
        sa.Column('actor_id', UUID(), sa.ForeignKey('users.id'), nullable=False),
        sa.UniqueConstraint('workspace_id', 'asset_id', 'version', name='uq_library_revision_version'),
        sa.ForeignKeyConstraint(['workspace_id', 'asset_id'], ['library_assets.workspace_id', 'library_assets.id']),
        sa.CheckConstraint('version > 0', name='library_revision_version'))
    op.create_table('library_reuses', *identity(), *version(),
        sa.Column('asset_id', UUID(), nullable=False), sa.Column('request_id', UUID(), nullable=False),
        sa.Column('request_payload', JSONB(), nullable=False), sa.Column('created_by', UUID(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('target_kind', sa.String(24), nullable=False), sa.Column('target_id', UUID(), nullable=False),
        sa.Column('target_snapshot', JSONB(), nullable=False), sa.Column('target_scope_hash', sa.String(64), nullable=False),
        sa.Column('policy_version', sa.Integer(), nullable=False), sa.Column('policy_hash', sa.String(64), nullable=False),
        sa.Column('policy_snapshot', JSONB(), nullable=False), sa.Column('channel', sa.String(24), nullable=False),
        sa.Column('purpose', sa.Text(), nullable=False), sa.Column('status', sa.String(16), nullable=False, server_default='pending'),
        sa.Column('decision_reason', sa.Text(), nullable=False, server_default=''),
        sa.Column('decided_by', UUID(), sa.ForeignKey('users.id')), sa.Column('decided_at', sa.DateTime(timezone=True)),
        sa.UniqueConstraint('workspace_id', 'request_id', name='uq_library_reuse_request'),
        sa.ForeignKeyConstraint(['workspace_id', 'asset_id'], ['library_assets.workspace_id', 'library_assets.id']),
        sa.ForeignKeyConstraint(['workspace_id', 'asset_id', 'policy_version'], ['library_asset_revisions.workspace_id', 'library_asset_revisions.asset_id', 'library_asset_revisions.version']),
        sa.CheckConstraint("version > 0 AND policy_version > 0 AND target_kind IN ('plan_item','project') AND status IN ('pending','approved','rejected','cancelled') AND char_length(purpose) BETWEEN 1 AND 1000", name='library_reuse_limits'))
    op.create_index('uq_library_reuse_active', 'library_reuses', ['workspace_id', 'asset_id', 'target_kind', 'target_id', 'target_scope_hash', 'policy_hash'], unique=True, postgresql_where=sa.text("status IN ('pending','approved')"))


def downgrade():
    connection = op.get_bind()
    if any(connection.execute(sa.text('SELECT EXISTS (SELECT 1 FROM ' + table + ')')).scalar() for table in ('library_reuses', 'library_asset_revisions', 'library_assets')):
        raise RuntimeError('Cannot discard populated accepted library history')
    op.drop_table('library_reuses')
    op.drop_table('library_asset_revisions')
    op.drop_table('library_assets')
