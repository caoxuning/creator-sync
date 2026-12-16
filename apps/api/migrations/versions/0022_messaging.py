"""Business-bound private conversations. No backfill."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = '0022_messaging'
down_revision = '0021_accepted_library'
branch_labels = None
depends_on = None


def identity():
    return [sa.Column('id', UUID(), primary_key=True), sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())]


def fk(name, target, nullable=False, **kw):
    return sa.Column(name, UUID(), sa.ForeignKey(target, **kw), nullable=nullable)


def upgrade():
    op.create_table('messaging_conversations', *identity(),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('source_kind', sa.String(20), nullable=False), sa.Column('source_id', UUID(), nullable=False),
        fk('brand_workspace_id', 'workspaces.id'), fk('creator_workspace_id', 'workspaces.id'),
        sa.Column('title', sa.String(120), nullable=False), sa.Column('status', sa.String(16), nullable=False, server_default='active'),
        sa.Column('last_sequence', sa.Integer(), nullable=False, server_default='0'), sa.Column('attachment_bytes', sa.Integer(), nullable=False, server_default='0'),
        fk('created_by', 'users.id'), fk('closed_by', 'users.id', nullable=True), sa.Column('closed_at', sa.DateTime(timezone=True)),
        sa.UniqueConstraint('source_kind', 'source_id', name='uq_messaging_source'),
        sa.CheckConstraint("source_kind IN ('cooperation','consultation') AND status IN ('active','closed') AND brand_workspace_id != creator_workspace_id AND version > 0 AND char_length(title) BETWEEN 1 AND 120 AND last_sequence BETWEEN 0 AND 10000 AND attachment_bytes BETWEEN 0 AND 67108864", name='messaging_conversation_limits'))
    op.create_table('messaging_participants', *identity(), fk('conversation_id', 'messaging_conversations.id'),
        fk('workspace_id', 'workspaces.id'), fk('membership_id', 'memberships.id', ondelete='CASCADE'), fk('granted_by', 'users.id'),
        sa.UniqueConstraint('conversation_id', 'workspace_id', 'membership_id', name='uq_messaging_participant'))
    op.create_table('messaging_messages', *identity(), fk('conversation_id', 'messaging_conversations.id'),
        sa.Column('sequence', sa.Integer(), nullable=False), fk('sender_workspace_id', 'workspaces.id'), fk('sender_user_id', 'users.id'),
        sa.Column('sender_name', sa.String(80), nullable=False), sa.Column('request_id', UUID(), nullable=False),
        sa.Column('request_payload', JSONB(), nullable=False), sa.Column('text', sa.Text(), nullable=False),
        sa.Column('attachment_filename', sa.String(255)), sa.Column('attachment_mime', sa.String(40)),
        sa.Column('attachment_size', sa.Integer()), sa.Column('attachment_storage_key', sa.String(40)),
        sa.Column('attachment_sha256', sa.String(64)), sa.Column('attachment_width', sa.Integer()), sa.Column('attachment_height', sa.Integer()),
        sa.UniqueConstraint('conversation_id', 'sequence', name='uq_messaging_sequence'),
        sa.UniqueConstraint('conversation_id', 'request_id', name='uq_messaging_request'),
        sa.CheckConstraint('sequence BETWEEN 1 AND 10000 AND char_length(text) <= 4000', name='messaging_message_limits'),
        sa.CheckConstraint("attachment_storage_key IS NULL OR (attachment_mime IS NOT NULL AND attachment_size IS NOT NULL AND (attachment_mime = 'text/plain' OR (attachment_width IS NOT NULL AND attachment_height IS NOT NULL)))", name='messaging_attachment_complete'),
        sa.CheckConstraint("(attachment_storage_key IS NULL AND attachment_filename IS NULL AND attachment_mime IS NULL AND attachment_size IS NULL AND attachment_sha256 IS NULL AND attachment_width IS NULL AND attachment_height IS NULL AND char_length(btrim(text)) > 0) OR (attachment_storage_key IS NOT NULL AND attachment_filename IS NOT NULL AND attachment_mime IN ('text/plain','image/jpeg','image/png','image/webp') AND attachment_size BETWEEN 0 AND 5242880 AND attachment_sha256 IS NOT NULL AND ((attachment_mime = 'text/plain' AND attachment_size <= 1048576 AND attachment_width IS NULL AND attachment_height IS NULL) OR (attachment_mime != 'text/plain' AND attachment_width > 0 AND attachment_height > 0 AND attachment_width * attachment_height <= 12000000)))", name='messaging_attachment_group'))
    op.create_table('messaging_read_cursors',
        sa.Column('conversation_id', UUID(), sa.ForeignKey('messaging_conversations.id'), primary_key=True),
        sa.Column('workspace_id', UUID(), sa.ForeignKey('workspaces.id'), primary_key=True),
        sa.Column('membership_id', UUID(), sa.ForeignKey('memberships.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('read_sequence', sa.Integer(), nullable=False, server_default='0'), sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint('read_sequence BETWEEN 0 AND 10000', name='messaging_cursor_limits'))


def downgrade():
    if op.get_bind().scalar(sa.text('SELECT EXISTS (SELECT 1 FROM messaging_conversations)')):
        raise RuntimeError('Cannot discard messaging history')
    for table in ('messaging_read_cursors', 'messaging_messages', 'messaging_participants', 'messaging_conversations'):
        op.drop_table(table)
