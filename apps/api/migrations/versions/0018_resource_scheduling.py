"""Private team scheduling; only new tables, no extensions or historic rewrites."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0018_resource_scheduling'
down_revision = '0017_submission_feedback'
branch_labels = None
depends_on = None


def base_columns():
    return [
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.Column('request_id', UUID(as_uuid=True), nullable=False),
        sa.Column('request_payload', JSONB(), nullable=False),
        sa.Column('created_by', UUID(as_uuid=True), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    ]


def upgrade():
    op.create_table('team_resources', *base_columns(),
        sa.Column('kind', sa.String(16), nullable=False),
        sa.Column('user_id', UUID(as_uuid=True), sa.ForeignKey('users.id')),
        sa.Column('name', sa.String(100), nullable=False),
        sa.Column('skills', JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column('notes', sa.Text(), nullable=False, server_default=''),
        sa.Column('archived', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.UniqueConstraint('workspace_id', 'id', name='uq_team_resource_scope'),
        sa.UniqueConstraint('workspace_id', 'user_id', name='uq_team_resource_person'),
        sa.UniqueConstraint('workspace_id', 'request_id', name='uq_team_resource_request'),
        sa.CheckConstraint("kind IN ('person','equipment','venue') AND (kind = 'person') = (user_id IS NOT NULL)", name='team_resource_kind'),
        sa.CheckConstraint("version > 0 AND char_length(btrim(name)) BETWEEN 1 AND 100 AND char_length(notes) <= 1000", name='team_resource_text'),
        sa.CheckConstraint("jsonb_typeof(skills) = 'array' AND jsonb_array_length(skills) <= 20 AND NOT jsonb_path_exists(skills, '$[*] ? (@.type() != \"string\" || @ == \"\" || @ like_regex \"^.{41,}$\")') AND jsonb_typeof(request_payload) = 'object'", name='team_resource_json'))
    op.create_index('ix_team_resource_listing', 'team_resources', ['workspace_id', 'archived', 'kind'])
    op.create_table('resource_unavailability', *base_columns(),
        sa.Column('resource_id', UUID(as_uuid=True), nullable=False),
        sa.Column('starts_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('ends_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('reason', sa.Text(), nullable=False),
        sa.Column('cancelled', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.ForeignKeyConstraint(['workspace_id', 'resource_id'], ['team_resources.workspace_id', 'team_resources.id']),
        sa.UniqueConstraint('workspace_id', 'request_id', name='uq_resource_unavailability_request'),
        sa.CheckConstraint("version > 0 AND ends_at > starts_at AND ends_at <= starts_at + interval '31 days' AND char_length(btrim(reason)) BETWEEN 1 AND 1000 AND jsonb_typeof(request_payload) = 'object'", name='resource_unavailability_limits'))
    op.create_index('ix_resource_unavailability_interval', 'resource_unavailability', ['workspace_id', 'resource_id', 'starts_at', 'ends_at'])
    op.create_table('resource_bookings', *base_columns(),
        sa.Column('title', sa.String(100), nullable=False),
        sa.Column('starts_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('ends_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('state', sa.String(16), nullable=False, server_default='confirmed'),
        sa.Column('target_side', sa.String(16), nullable=False),
        sa.Column('project_id', UUID(as_uuid=True), sa.ForeignKey('brand_projects.id')),
        sa.Column('task_id', UUID(as_uuid=True)),
        sa.Column('notes', sa.Text(), nullable=False, server_default=''),
        sa.Column('events', JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.UniqueConstraint('workspace_id', 'id', name='uq_resource_booking_scope'),
        sa.UniqueConstraint('workspace_id', 'request_id', name='uq_resource_booking_request'),
        sa.CheckConstraint("version > 0 AND state IN ('confirmed','cancelled') AND target_side IN ('brand','creator') AND (task_id IS NULL OR project_id IS NOT NULL)", name='resource_booking_state'),
        sa.CheckConstraint("ends_at > starts_at AND ends_at <= starts_at + interval '7 days' AND char_length(btrim(title)) BETWEEN 1 AND 100 AND char_length(notes) <= 1000", name='resource_booking_limits'),
        sa.CheckConstraint("jsonb_typeof(events) = 'array' AND jsonb_array_length(events) <= 100 AND jsonb_typeof(request_payload) = 'object'", name='resource_booking_json'))
    op.create_index('ix_resource_booking_interval', 'resource_bookings', ['workspace_id', 'starts_at', 'ends_at'])
    op.create_table('resource_booking_items',
        sa.Column('workspace_id', UUID(as_uuid=True), sa.ForeignKey('workspaces.id'), nullable=False),
        sa.Column('booking_id', UUID(as_uuid=True), primary_key=True),
        sa.Column('resource_id', UUID(as_uuid=True), primary_key=True),
        sa.ForeignKeyConstraint(['workspace_id', 'booking_id'], ['resource_bookings.workspace_id', 'resource_bookings.id']),
        sa.ForeignKeyConstraint(['workspace_id', 'resource_id'], ['team_resources.workspace_id', 'team_resources.id']))
    op.create_index('ix_resource_booking_item_resource', 'resource_booking_items', ['workspace_id', 'resource_id'])


def downgrade():
    for table in ('resource_booking_items', 'resource_bookings', 'resource_unavailability', 'team_resources'):
        if op.get_bind().scalar(sa.text(f'SELECT EXISTS (SELECT 1 FROM {table})')):
            raise RuntimeError('Resource scheduling data exists; preserve it before downgrade')
    for table in ('resource_booking_items', 'resource_bookings', 'resource_unavailability', 'team_resources'):
        op.drop_table(table)
