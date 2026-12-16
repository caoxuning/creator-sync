"""Explicit current media admission; historical IDs and bytes remain immutable."""
from alembic import op
import sqlalchemy as sa

revision = '0028_catalog_effective'
down_revision = '0027_invitation_decline'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('catalog_media', sa.Column('effective', sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column('catalog_media', sa.Column('version', sa.Integer(), nullable=False, server_default='1'))
    op.create_check_constraint('catalog_media_version', 'catalog_media', 'version > 0')


def downgrade():
    connection = op.get_bind()
    connection.execute(sa.text('LOCK TABLE catalog_media IN ACCESS EXCLUSIVE MODE'))
    if connection.scalar(sa.text('SELECT EXISTS (SELECT 1 FROM catalog_media WHERE NOT effective OR version != 1)')):
        raise RuntimeError('Cannot downgrade: media effectivity history would be lost')
    op.drop_constraint('catalog_media_version', 'catalog_media', type_='check')
    op.drop_column('catalog_media', 'version')
    op.drop_column('catalog_media', 'effective')
