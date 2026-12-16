"""Bilateral termination preserves confirmed terms and original allocations."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0029_cooperation_termination'
down_revision = '0028_catalog_effective'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('cooperation_terminations',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        *[sa.Column(name, UUID(as_uuid=True), nullable=False) for name in ['cooperation_id', 'project_id', 'brand_workspace_id', 'creator_workspace_id']],
        sa.Column('proposed_by', UUID(as_uuid=True), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('reason', sa.Text(), nullable=False),
        sa.Column('base_terms_version', sa.Integer(), nullable=False),
        sa.Column('status', sa.String(16), nullable=False, server_default='pending'),
        *[sa.Column(side + '_confirmed_by', UUID(as_uuid=True), sa.ForeignKey('users.id')) for side in ['brand', 'creator']],
        *[sa.Column(side + '_confirmed_at', sa.DateTime(timezone=True)) for side in ['brand', 'creator']],
        *[sa.Column(side + '_confirmation_version', sa.Integer()) for side in ['brand', 'creator']],
        sa.Column('terminated_at', sa.DateTime(timezone=True)),
        sa.Column('attempts', JSONB, nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column('released_quantity', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('retained_quantity', sa.Integer(), nullable=False, server_default='0'),
        sa.UniqueConstraint('cooperation_id'), sa.UniqueConstraint('project_id'),
        sa.ForeignKeyConstraint(['cooperation_id', 'project_id', 'brand_workspace_id', 'creator_workspace_id'], ['cooperations.id', 'cooperations.project_id', 'cooperations.brand_workspace_id', 'cooperations.creator_workspace_id'], name='fk_termination_scope'),
        sa.CheckConstraint("status IN ('pending','terminated','withdrawn') AND version > 0 AND base_terms_version > 0 AND char_length(btrim(reason)) BETWEEN 1 AND 4000", name='termination_limits'),
        sa.CheckConstraint("(status = 'terminated') = (brand_confirmed_by IS NOT NULL AND creator_confirmed_by IS NOT NULL)", name='termination_signatures'),
        sa.CheckConstraint('released_quantity >= 0 AND retained_quantity >= 0', name='termination_quantities'))


def downgrade():
    connection = op.get_bind()
    connection.execute(sa.text('LOCK TABLE cooperation_terminations IN ACCESS EXCLUSIVE MODE'))
    if connection.scalar(sa.text('SELECT EXISTS (SELECT 1 FROM cooperation_terminations)')):
        raise RuntimeError('Preserve bilateral termination history before downgrade')
    op.drop_table('cooperation_terminations')
