"""Engagements and immutable procurement allocations, without rewriting old snapshots."""
import uuid

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = '0011_multi_cooperation'
down_revision = '0010_cooperation_changes'
branch_labels = None
depends_on = None


def identity():
    return [sa.Column('id', UUID(as_uuid=True), primary_key=True),
            sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())]


def upgrade():
    op.create_table('engagements', *identity(),
        sa.Column('workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id', ondelete='CASCADE'), nullable=False),
        sa.Column('brand_id', UUID(as_uuid=True), nullable=False),
        sa.Column('title', sa.String(120), nullable=False),
        sa.Column('description', sa.Text(), nullable=False, server_default=''),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['workspace_id', 'brand_id'], ['catalog_brands.workspace_id', 'catalog_brands.id']),
        sa.UniqueConstraint('workspace_id', 'brand_id', 'id', name='uq_engagement_scope'),
        sa.CheckConstraint('version > 0 AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(description) <= 4000', name='engagement_limits'))
    op.create_index('ix_engagements_listing', 'engagements', ['workspace_id', 'created_at', 'id'])
    op.add_column('brand_briefs', sa.Column('engagement_id', UUID(as_uuid=True)))
    op.add_column('brand_briefs', sa.Column('demand_version', sa.Integer(), nullable=False, server_default='1'))
    op.add_column('cooperations', sa.Column('brief_demand_version', sa.Integer()))
    op.add_column('brand_proposals', sa.Column('quantity', sa.Integer()))
    op.add_column('cooperation_quotes', sa.Column('quantity', sa.Integer()))
    conn = op.get_bind()
    # Each legacy brief gets its own group; no historical grouping is inferred.
    for brief in conn.execute(sa.text('SELECT id, workspace_id, brand_id, title, created_at, updated_at FROM brand_briefs')).mappings():
        eid = uuid.uuid4()
        conn.execute(sa.text('INSERT INTO engagements (id, workspace_id, brand_id, title, created_at, updated_at) VALUES (:eid, :workspace_id, :brand_id, :title, :created_at, :updated_at)'), {**brief, 'eid': eid})
        conn.execute(sa.text('UPDATE brand_briefs SET engagement_id=:eid, demand_version=version WHERE id=:id'), {'eid': eid, 'id': brief['id']})
    op.execute('UPDATE cooperations SET brief_demand_version=brief_version')
    op.execute('UPDATE brand_proposals p SET quantity=b.quantity FROM brand_briefs b WHERE p.brief_id=b.id')
    op.execute("""UPDATE cooperation_quotes q SET quantity=CASE
        WHEN (c.shared_brief->>'quantity') ~ '^[1-9][0-9]{0,2}$'
        THEN (c.shared_brief->>'quantity')::integer ELSE b.quantity END
        FROM cooperations c JOIN brand_briefs b ON b.id=c.brief_id WHERE q.cooperation_id=c.id""")
    for table, column in [('brand_briefs', 'engagement_id'), ('cooperations', 'brief_demand_version'), ('brand_proposals', 'quantity'), ('cooperation_quotes', 'quantity')]:
        op.alter_column(table, column, nullable=False)
    op.create_foreign_key('fk_brief_engagement', 'brand_briefs', 'engagements', ['workspace_id', 'brand_id', 'engagement_id'], ['workspace_id', 'brand_id', 'id'])
    op.create_index('ix_brand_briefs_engagement_id', 'brand_briefs', ['engagement_id'])
    op.create_check_constraint('brand_brief_demand_version', 'brand_briefs', 'demand_version > 0')
    op.create_check_constraint('cooperation_demand_version', 'cooperations', 'brief_demand_version > 0')
    op.create_check_constraint('brand_proposal_quantity', 'brand_proposals', 'quantity BETWEEN 1 AND 999')
    op.create_check_constraint('cooperation_quote_quantity', 'cooperation_quotes', 'quantity BETWEEN 1 AND 999')
    op.drop_constraint('uq_brand_project_brief', 'brand_projects', type_='unique')
    op.create_unique_constraint('uq_brand_project_proposal', 'brand_projects', ['proposal_id'])
    op.create_unique_constraint('uq_brand_project_brief_partner', 'brand_projects', ['brief_id', 'partner_id'])
    op.create_unique_constraint('uq_brand_project_brief_scope', 'brand_projects', ['workspace_id', 'brand_id', 'brief_id', 'id'])
    op.create_table('order_allocations', *identity(),
        *[sa.Column(name, UUID(as_uuid=True), nullable=False) for name in ['workspace_id', 'brand_id', 'brief_id', 'project_id']],
        sa.Column('deliverable_id', UUID(as_uuid=True)),
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.Column('reconciled', sa.Boolean(), nullable=False, server_default=sa.text('true')),
        sa.ForeignKeyConstraint(['workspace_id', 'brand_id', 'brief_id', 'project_id'], ['brand_projects.workspace_id', 'brand_projects.brand_id', 'brand_projects.brief_id', 'brand_projects.id'], name='fk_allocation_project'),
        sa.ForeignKeyConstraint(['workspace_id', 'brand_id', 'project_id', 'deliverable_id'], ['brand_deliverables.workspace_id', 'brand_deliverables.brand_id', 'brand_deliverables.project_id', 'brand_deliverables.id'], name='fk_allocation_delivery'),
        sa.UniqueConstraint('project_id', name='uq_order_allocation_project'),
        sa.UniqueConstraint('deliverable_id', name='uq_order_allocation_delivery'),
        sa.CheckConstraint('quantity BETWEEN 1 AND 999 AND (NOT reconciled OR deliverable_id IS NOT NULL)', name='order_allocation_limits'))
    op.create_index('ix_order_allocations_brief', 'order_allocations', ['brief_id'])
    projects = conn.execute(sa.text('SELECT p.*, b.quantity AS demand_quantity FROM brand_projects p JOIN brand_briefs b ON b.id=p.brief_id')).mappings().all()
    for project in projects:
        snapshot = project['scope_snapshot'].get('brief', {})
        if not isinstance(snapshot, dict):
            snapshot = {}
        quantity = snapshot.get('quantity')
        known = type(quantity) is int and 1 <= quantity <= 999
        if not known:
            quantity = project['demand_quantity']
        # A later manual baseline or K addition must never become the initial purchase.
        # Both original-source capture and the delivery must precede a real start event.
        initial = conn.execute(sa.text("""
            WITH anchor AS (
                SELECT created_at FROM audit_events WHERE action='brand.project.start'
                    AND workspace_id=:workspace_id AND details->>'project_id'=:pid_text
                UNION ALL
                SELECT e.created_at FROM cooperation_events e JOIN cooperations c ON c.id=e.cooperation_id
                    WHERE c.project_id=:id AND e.action='confirmed'
            )
            SELECT d.id, d.title, d.content_type, d.required_quantity
            FROM brand_deliverables d WHERE d.project_id=:id
                AND d.created_at >= :created_at AND d.created_at <= (SELECT min(created_at) FROM anchor)
                AND EXISTS (SELECT 1 FROM brand_source_versions s WHERE s.project_id=:id AND s.version=1
                    AND s.reason='Original confirmed sources' AND s.created_at >= d.created_at
                    AND s.created_at <= (SELECT min(created_at) FROM anchor))
        """), {**project, 'pid_text': str(project['id'])}).mappings().all()
        reconciled = known and len(initial) == 1 and initial[0]['title'] == snapshot.get('title') and initial[0]['content_type'] == snapshot.get('content_type') and initial[0]['required_quantity'] == quantity
        conn.execute(sa.text('INSERT INTO order_allocations (id, workspace_id, brand_id, brief_id, project_id, deliverable_id, quantity, reconciled, created_at) VALUES (:aid, :workspace_id, :brand_id, :brief_id, :id, :delivery, :quantity, :reconciled, :created_at)'),
                     {**project, 'aid': uuid.uuid4(), 'delivery': initial[0]['id'] if reconciled else None, 'quantity': quantity, 'reconciled': reconciled})
    op.execute("""CREATE FUNCTION immutable_order_allocation() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'Procurement allocations are immutable' USING ERRCODE='23514'; END $$""")
    op.execute('CREATE TRIGGER immutable_order_allocation BEFORE UPDATE OR DELETE ON order_allocations FOR EACH ROW EXECUTE FUNCTION immutable_order_allocation()')


def downgrade():
    conn = op.get_bind()
    if conn.scalar(sa.text("""SELECT
        EXISTS (SELECT 1 FROM brand_projects GROUP BY brief_id HAVING count(*) > 1)
        OR EXISTS (SELECT 1 FROM order_allocations a JOIN brand_briefs b ON b.id=a.brief_id WHERE a.quantity != b.quantity)
        OR EXISTS (SELECT 1 FROM brand_proposals p JOIN brand_briefs b ON b.id=p.brief_id WHERE p.quantity != b.quantity)
        OR EXISTS (SELECT 1 FROM cooperation_quotes q JOIN cooperations c ON c.id=q.cooperation_id
            WHERE q.quantity::text != c.shared_brief->>'quantity')
        OR EXISTS (SELECT 1 FROM engagements e LEFT JOIN brand_briefs b ON b.engagement_id=e.id GROUP BY e.id HAVING count(b.id) != 1)
        OR EXISTS (SELECT 1 FROM engagements e JOIN brand_briefs b ON b.engagement_id=e.id
            WHERE e.title != b.title OR e.description != '')
    """)):
        raise RuntimeError('Cannot downgrade multi-order, partial allocation, grouped engagement or non-reconstructable engagement metadata without loss')
    op.drop_table('order_allocations')
    op.execute('DROP FUNCTION immutable_order_allocation()')
    for name in ['uq_brand_project_brief_scope', 'uq_brand_project_brief_partner', 'uq_brand_project_proposal']:
        op.drop_constraint(name, 'brand_projects', type_='unique')
    op.create_unique_constraint('uq_brand_project_brief', 'brand_projects', ['brief_id'])
    for table, constraint, column in [('cooperation_quotes', 'cooperation_quote_quantity', 'quantity'), ('brand_proposals', 'brand_proposal_quantity', 'quantity'), ('cooperations', 'cooperation_demand_version', 'brief_demand_version'), ('brand_briefs', 'brand_brief_demand_version', 'demand_version')]:
        op.drop_constraint(constraint, table, type_='check')
        op.drop_column(table, column)
    op.drop_constraint('fk_brief_engagement', 'brand_briefs', type_='foreignkey')
    op.drop_index('ix_brand_briefs_engagement_id', table_name='brand_briefs')
    op.drop_column('brand_briefs', 'engagement_id')
    op.drop_table('engagements')
