"""Invitation-scoped creator cooperation; no membership or payment is inferred."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0008_creator_cooperations'
down_revision = '0007_brand_internal_closure'
branch_labels = None
depends_on = None


def identity():
    return [sa.Column('id', UUID(as_uuid=True), primary_key=True), sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())]


def revision_columns():
    return [sa.Column('version', sa.Integer(), nullable=False, server_default='1'), sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())]


def upgrade():
    op.add_column('brand_partners', sa.Column('creator_workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id')))
    op.create_table('creator_profiles',
        sa.Column('workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id', ondelete='CASCADE'), primary_key=True),
        *revision_columns(),
        sa.Column('bio', sa.Text(), nullable=False, server_default=''),
        sa.Column('specialty', sa.Text(), nullable=False, server_default=''),
        sa.Column('contact_email', sa.String(254)),
        sa.CheckConstraint('version > 0 AND char_length(bio) <= 4000 AND char_length(specialty) <= 4000', name='creator_profile_limits'))
    op.create_table('cooperations', *identity(), *revision_columns(),
        sa.Column('brand_workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.Column('creator_workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.Column('brand_id', UUID(as_uuid=True), nullable=False),
        sa.Column('brief_id', UUID(as_uuid=True), nullable=False),
        sa.Column('partner_id', UUID(as_uuid=True), nullable=False),
        sa.Column('brief_version', sa.Integer(), nullable=False),
        sa.Column('title', sa.String(120), nullable=False),
        sa.Column('status', sa.String(16), nullable=False, server_default='pending'),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('shared_brief', JSONB(), nullable=False),
        sa.Column('shared_media_snapshot', JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column('proposal_id', UUID(as_uuid=True), sa.ForeignKey('brand_proposals.id'), unique=True),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id'), unique=True),
        sa.Column('confirmed_quote_id', UUID(as_uuid=True)),
        sa.ForeignKeyConstraint(['brand_workspace_id', 'brand_id', 'brief_id'], ['brand_briefs.workspace_id', 'brand_briefs.brand_id', 'brand_briefs.id']),
        sa.ForeignKeyConstraint(['brand_workspace_id', 'partner_id'], ['brand_partners.workspace_id', 'brand_partners.id']),
        sa.UniqueConstraint('brand_workspace_id', 'brand_id', 'id', name='uq_cooperation_scope'),
        sa.CheckConstraint("status IN ('pending','accepted','declined','revoked','expired','confirmed') AND version > 0 AND brief_version > 0 AND brand_workspace_id != creator_workspace_id", name='cooperation_state'),
        sa.CheckConstraint("(status = 'confirmed' AND proposal_id IS NOT NULL AND project_id IS NOT NULL AND confirmed_quote_id IS NOT NULL) OR (status != 'confirmed' AND proposal_id IS NULL AND project_id IS NULL AND confirmed_quote_id IS NULL)", name='cooperation_confirmation'))
    op.create_index('ix_cooperations_brand', 'cooperations', ['brand_workspace_id', 'created_at', 'id'])
    op.create_index('ix_cooperations_creator', 'cooperations', ['creator_workspace_id', 'created_at', 'id'])
    op.create_index('uq_cooperation_open', 'cooperations', ['brief_id', 'creator_workspace_id'], unique=True, postgresql_where=sa.text("status IN ('pending','accepted','confirmed')"))
    op.create_table('cooperation_media',
        sa.Column('cooperation_id', UUID(as_uuid=True), primary_key=True),
        sa.Column('media_id', UUID(as_uuid=True), primary_key=True),
        sa.Column('brand_workspace_id', UUID(as_uuid=True), nullable=False),
        sa.Column('brand_id', UUID(as_uuid=True), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(['brand_workspace_id', 'brand_id', 'cooperation_id'], ['cooperations.brand_workspace_id', 'cooperations.brand_id', 'cooperations.id']),
        sa.ForeignKeyConstraint(['brand_workspace_id', 'brand_id', 'media_id'], ['catalog_media.workspace_id', 'catalog_media.brand_id', 'catalog_media.id']),
        sa.CheckConstraint('position BETWEEN 0 AND 9', name='cooperation_media_position'),
        sa.UniqueConstraint('cooperation_id', 'position', name='uq_cooperation_media_position'))
    op.create_index('ix_cooperation_media_ref', 'cooperation_media', ['media_id'])
    op.create_table('cooperation_quotes', *identity(), *revision_columns(),
        sa.Column('cooperation_id', UUID(as_uuid=True), sa.ForeignKey('cooperations.id'), nullable=False),
        sa.Column('sequence', sa.Integer(), nullable=False),
        sa.Column('status', sa.String(24), nullable=False, server_default='draft'),
        sa.Column('amount_minor', sa.Integer(), nullable=False),
        sa.Column('due_date', sa.Date(), nullable=False),
        sa.Column('scope', sa.Text(), nullable=False, server_default=''),
        sa.Column('revision_limit', sa.Integer(), nullable=False),
        sa.Column('notes', sa.Text(), nullable=False, server_default=''),
        sa.Column('comment', sa.Text(), nullable=False, server_default=''),
        sa.Column('created_by', UUID(as_uuid=True), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('created_by_name', sa.String(80), nullable=False),
        sa.Column('submitted_at', sa.DateTime(timezone=True)),
        sa.UniqueConstraint('cooperation_id', 'sequence', name='uq_cooperation_quote_sequence'),
        sa.UniqueConstraint('cooperation_id', 'id', name='uq_cooperation_quote_scope'),
        sa.CheckConstraint("status IN ('draft','submitted','changes_requested') AND version > 0 AND sequence > 0 AND amount_minor BETWEEN 0 AND 100000000 AND revision_limit BETWEEN 0 AND 99 AND char_length(scope) <= 4000 AND char_length(notes) <= 4000 AND char_length(comment) <= 4000", name='cooperation_quote_limits'))
    op.create_foreign_key('fk_cooperation_confirmed_quote', 'cooperations', 'cooperation_quotes', ['id', 'confirmed_quote_id'], ['cooperation_id', 'id'])
    op.add_column('brand_proposals', sa.Column('external_quote_id', UUID(as_uuid=True)))
    op.create_foreign_key('fk_proposal_external_quote', 'brand_proposals', 'cooperation_quotes', ['external_quote_id'], ['id'])
    op.create_unique_constraint('uq_proposal_external_quote', 'brand_proposals', ['external_quote_id'])
    op.create_table('cooperation_events', *identity(),
        sa.Column('cooperation_id', UUID(as_uuid=True), sa.ForeignKey('cooperations.id'), nullable=False),
        sa.Column('action', sa.String(48), nullable=False),
        sa.Column('actor_id', UUID(as_uuid=True), sa.ForeignKey('users.id')),
        sa.Column('actor_name', sa.String(80), nullable=False))
    op.execute("""CREATE FUNCTION protect_partner_creator_link() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF OLD.creator_workspace_id IS NOT NULL AND NEW.creator_workspace_id IS DISTINCT FROM OLD.creator_workspace_id THEN
                RAISE EXCEPTION 'creator workspace link is immutable' USING ERRCODE = '23514';
            END IF;
            RETURN NEW;
        END $$""")
    op.execute('CREATE TRIGGER partner_creator_link_immutable BEFORE UPDATE ON brand_partners FOR EACH ROW EXECUTE FUNCTION protect_partner_creator_link()')


def downgrade():
    op.execute('DROP TRIGGER partner_creator_link_immutable ON brand_partners')
    op.execute('DROP FUNCTION protect_partner_creator_link()')
    op.drop_table('cooperation_events')
    op.drop_constraint('uq_proposal_external_quote', 'brand_proposals', type_='unique')
    op.drop_constraint('fk_proposal_external_quote', 'brand_proposals', type_='foreignkey')
    op.drop_column('brand_proposals', 'external_quote_id')
    op.drop_constraint('fk_cooperation_confirmed_quote', 'cooperations', type_='foreignkey')
    op.drop_table('cooperation_quotes')
    op.drop_table('cooperation_media')
    op.drop_table('cooperations')
    op.drop_table('creator_profiles')
    op.drop_column('brand_partners', 'creator_workspace_id')
