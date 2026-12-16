"""Private bilateral disputes with immutable discussion history."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = '0034_cooperation_disputes'
down_revision = '0033_formal_videos'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('cooperation_disputes',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        *[sa.Column(n, UUID(as_uuid=True), nullable=False) for n in ['cooperation_id', 'project_id', 'brand_workspace_id', 'creator_workspace_id', 'request_id']],
        sa.Column('cooperation_version', sa.Integer(), nullable=False),
        sa.Column('opened_by', UUID(as_uuid=True), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('reason', sa.Text(), nullable=False),
        sa.Column('status', sa.String(16), nullable=False, server_default='open'),
        sa.ForeignKeyConstraint(['cooperation_id', 'project_id', 'brand_workspace_id', 'creator_workspace_id'], ['cooperations.id', 'cooperations.project_id', 'cooperations.brand_workspace_id', 'cooperations.creator_workspace_id'], name='fk_dispute_scope'),
        sa.UniqueConstraint('cooperation_id', 'request_id', name='uq_dispute_request'),
        sa.CheckConstraint("status IN ('open','resolved') AND version > 0 AND cooperation_version > 0 AND char_length(btrim(reason)) BETWEEN 1 AND 4000", name='dispute_limits'))
    op.create_index('uq_dispute_one_open', 'cooperation_disputes', ['cooperation_id'], unique=True, postgresql_where=sa.text("status = 'open'"))
    op.create_table('cooperation_dispute_entries',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('dispute_id', UUID(as_uuid=True), sa.ForeignKey('cooperation_disputes.id'), nullable=False),
        sa.Column('sequence', sa.Integer(), nullable=False),
        sa.Column('kind', sa.String(16), nullable=False),
        sa.Column('body', sa.Text(), nullable=False),
        sa.Column('actor_id', UUID(as_uuid=True), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('actor_name', sa.String(80), nullable=False),
        sa.Column('actor_workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.UniqueConstraint('dispute_id', 'sequence', name='uq_dispute_entry_sequence'),
        sa.CheckConstraint("sequence > 0 AND kind IN ('opened','note','resolved','reopened') AND char_length(btrim(body)) BETWEEN 1 AND 4000", name='dispute_entry_limits'))
    op.execute("""CREATE FUNCTION dispute_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'Dispute history is append-only'; END $$""")
    op.execute('CREATE TRIGGER dispute_entry_immutable BEFORE UPDATE OR DELETE ON cooperation_dispute_entries FOR EACH ROW EXECUTE FUNCTION dispute_history_immutable()')


def downgrade():
    conn = op.get_bind()
    conn.execute(sa.text('LOCK TABLE cooperation_disputes, cooperation_dispute_entries IN ACCESS EXCLUSIVE MODE'))
    if conn.scalar(sa.text('SELECT EXISTS (SELECT 1 FROM cooperation_disputes)')):
        raise RuntimeError('Preserve private dispute history before downgrade')
    op.drop_table('cooperation_dispute_entries')
    op.execute('DROP FUNCTION dispute_history_immutable()')
    op.drop_table('cooperation_disputes')
