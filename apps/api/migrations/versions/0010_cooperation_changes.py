"""Immutable bilateral proposals and workspace-bound explicit confirmations."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0010_cooperation_changes'
down_revision = '0009_creator_production'
branch_labels = None
depends_on = None


def upgrade():
    op.create_unique_constraint('uq_cooperation_change_scope', 'cooperations', ['id', 'project_id', 'brand_workspace_id', 'creator_workspace_id'])
    # Check every JSON element without casting malformed or arbitrarily large integers.
    op.execute("""
        CREATE FUNCTION cooperation_change_deliveries_valid(items jsonb) RETURNS boolean
        LANGUAGE sql IMMUTABLE STRICT AS $$
          SELECT CASE WHEN jsonb_typeof(items) = 'array' THEN
            jsonb_array_length(items) <= 50 AND NOT EXISTS (
              SELECT 1 FROM jsonb_array_elements(items) AS e(item)
              WHERE NOT COALESCE(
                jsonb_typeof(item) = 'object'
                AND item - ARRAY['title','content_type','required_quantity']::text[] = '{}'::jsonb
                AND jsonb_typeof(item->'title') = 'string'
                AND char_length(btrim(item->>'title')) BETWEEN 1 AND 120
                AND jsonb_typeof(item->'content_type') = 'string'
                AND item->>'content_type' IN ('image','detail_page','short_video','article')
                AND jsonb_typeof(item->'required_quantity') = 'number'
                AND CASE WHEN (item->>'required_quantity') ~ '^[0-9]{1,3}$'
                  THEN (item->>'required_quantity')::integer BETWEEN 1 AND 999 ELSE false END,
                false)) ELSE false END
        $$
    """)
    columns = [
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        *[sa.Column(name, UUID(as_uuid=True), nullable=False) for name in ['cooperation_id', 'project_id', 'brand_workspace_id', 'creator_workspace_id']],
        sa.Column('title', sa.String(120), nullable=False),
        sa.Column('reason', sa.Text(), nullable=False),
        sa.Column('scope', sa.Text(), nullable=False),
        sa.Column('delta_amount_minor', sa.Integer(), nullable=False),
        sa.Column('new_due_date', sa.Date()),
        sa.Column('deliverables', JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column('base_terms_version', sa.Integer(), nullable=False),
        sa.Column('base_scope', sa.Text(), nullable=False),
        sa.Column('base_amount_minor', sa.Integer(), nullable=False),
        sa.Column('base_due_date', sa.Date(), nullable=False),
        sa.Column('status', sa.String(16), nullable=False, server_default='pending'),
        sa.Column('proposed_by', UUID(as_uuid=True), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('proposed_by_name', sa.String(80), nullable=False),
        sa.Column('proposed_workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.Column('decision_comment', sa.Text(), nullable=False, server_default=''),
        sa.Column('decided_by', UUID(as_uuid=True), sa.ForeignKey('users.id')),
        sa.Column('decided_workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id')),
        sa.Column('decided_at', sa.DateTime(timezone=True)),
    ]
    for side in ('brand', 'creator'):
        columns.extend([
            sa.Column(side + '_confirmed_by', UUID(as_uuid=True), sa.ForeignKey('users.id')),
            sa.Column(side + '_confirmed_by_name', sa.String(80)),
            sa.Column(side + '_confirmed_at', sa.DateTime(timezone=True)),
            sa.Column(side + '_confirmed_workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id')),
            sa.Column(side + '_confirmation_version', sa.Integer()),
            sa.CheckConstraint(f"({side}_confirmed_by IS NULL AND {side}_confirmed_by_name IS NULL AND {side}_confirmed_at IS NULL AND {side}_confirmed_workspace_id IS NULL AND {side}_confirmation_version IS NULL) OR ({side}_confirmed_by IS NOT NULL AND {side}_confirmed_by_name IS NOT NULL AND {side}_confirmed_at IS NOT NULL AND {side}_confirmed_workspace_id IS NOT NULL AND {side}_confirmed_workspace_id = {side}_workspace_id AND {side}_confirmation_version IS NOT NULL AND {side}_confirmation_version > 0 AND {side}_confirmation_version < version)", name='cooperation_change_' + side + '_confirmation'),
        ])
    op.create_table('cooperation_changes', *columns,
        sa.ForeignKeyConstraint(['cooperation_id', 'project_id', 'brand_workspace_id', 'creator_workspace_id'], ['cooperations.id', 'cooperations.project_id', 'cooperations.brand_workspace_id', 'cooperations.creator_workspace_id'], name='fk_change_cooperation_scope'),
        sa.CheckConstraint("status IN ('pending','applied','rejected','withdrawn') AND version > 0 AND base_terms_version > 0 AND base_amount_minor BETWEEN 0 AND 100000000 AND delta_amount_minor BETWEEN -100000000 AND 100000000 AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(btrim(reason)) BETWEEN 1 AND 4000 AND char_length(btrim(scope)) BETWEEN 1 AND 4000 AND char_length(base_scope) <= 4000 AND char_length(decision_comment) <= 4000", name='cooperation_change_limits'),
        sa.CheckConstraint('proposed_workspace_id IN (brand_workspace_id, creator_workspace_id)', name='cooperation_change_proposer'),
        sa.CheckConstraint('cooperation_change_deliveries_valid(deliverables)', name='cooperation_change_deliveries'),
        sa.CheckConstraint("(status = 'applied' AND brand_confirmed_by IS NOT NULL AND creator_confirmed_by IS NOT NULL) OR (status != 'applied' AND NOT (brand_confirmed_by IS NOT NULL AND creator_confirmed_by IS NOT NULL))", name='cooperation_change_application'),
        sa.CheckConstraint("(status IN ('pending','applied') AND decided_by IS NULL AND decided_workspace_id IS NULL AND decided_at IS NULL AND decision_comment = '') OR (status IN ('rejected','withdrawn') AND decided_by IS NOT NULL AND decided_workspace_id IS NOT NULL AND decided_workspace_id IN (brand_workspace_id, creator_workspace_id) AND decided_at IS NOT NULL AND (status != 'rejected' OR char_length(btrim(decision_comment)) > 0))", name='cooperation_change_decision'),
    )
    op.create_index('ix_cooperation_changes_listing', 'cooperation_changes', ['cooperation_id', 'created_at', 'id'])
    op.create_index('ix_cooperation_changes_pending', 'cooperation_changes', ['project_id'], postgresql_where=sa.text("status = 'pending'"))


def downgrade():
    op.drop_table('cooperation_changes')
    op.execute('DROP FUNCTION cooperation_change_deliveries_valid(jsonb)')
    op.drop_constraint('uq_cooperation_change_scope', 'cooperations', type_='unique')
