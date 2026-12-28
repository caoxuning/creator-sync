from datetime import datetime
from uuid import UUID as PyUUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.models import Base, Identity, Revision


class MessagingConversation(Identity, Revision, Base):
    __tablename__ = 'messaging_conversations'
    __table_args__ = (
        UniqueConstraint('source_kind', 'source_id', name='uq_messaging_source'),
        CheckConstraint("source_kind IN ('cooperation','consultation','creator_invitation') AND status IN ('active','closed') AND brand_workspace_id != creator_workspace_id AND version > 0 AND char_length(title) BETWEEN 1 AND 120 AND last_sequence BETWEEN 0 AND 10000 AND attachment_bytes BETWEEN 0 AND 67108864", name='messaging_conversation_limits'),
    )
    source_kind: Mapped[str] = mapped_column(String(20))
    source_id: Mapped[PyUUID] = mapped_column(UUID(as_uuid=True))
    brand_workspace_id: Mapped[PyUUID] = mapped_column(ForeignKey('workspaces.id'))
    creator_workspace_id: Mapped[PyUUID] = mapped_column(ForeignKey('workspaces.id'))
    title: Mapped[str] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(16), default='active', server_default='active')
    last_sequence: Mapped[int] = mapped_column(Integer, default=0, server_default='0')
    attachment_bytes: Mapped[int] = mapped_column(Integer, default=0, server_default='0')
    created_by: Mapped[PyUUID] = mapped_column(ForeignKey('users.id'))
    closed_by: Mapped[PyUUID | None] = mapped_column(ForeignKey('users.id'))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class MessagingParticipant(Identity, Base):
    __tablename__ = 'messaging_participants'
    __table_args__ = (UniqueConstraint('conversation_id', 'workspace_id', 'membership_id', name='uq_messaging_participant'),)
    conversation_id: Mapped[PyUUID] = mapped_column(ForeignKey('messaging_conversations.id'))
    workspace_id: Mapped[PyUUID] = mapped_column(ForeignKey('workspaces.id'))
    membership_id: Mapped[PyUUID] = mapped_column(ForeignKey('memberships.id', ondelete='CASCADE'))
    granted_by: Mapped[PyUUID] = mapped_column(ForeignKey('users.id'))


class MessagingMessage(Identity, Base):
    __tablename__ = 'messaging_messages'
    __table_args__ = (
        UniqueConstraint('conversation_id', 'sequence', name='uq_messaging_sequence'),
        UniqueConstraint('conversation_id', 'request_id', name='uq_messaging_request'),
        CheckConstraint('sequence BETWEEN 1 AND 10000 AND char_length(text) <= 4000', name='messaging_message_limits'),
        CheckConstraint("attachment_storage_key IS NULL OR (attachment_mime IS NOT NULL AND attachment_size IS NOT NULL AND (attachment_mime = 'text/plain' OR (attachment_width IS NOT NULL AND attachment_height IS NOT NULL)))", name='messaging_attachment_complete'),
        CheckConstraint("(attachment_storage_key IS NULL AND attachment_filename IS NULL AND attachment_mime IS NULL AND attachment_size IS NULL AND attachment_sha256 IS NULL AND attachment_width IS NULL AND attachment_height IS NULL AND char_length(btrim(text)) > 0) OR (attachment_storage_key IS NOT NULL AND attachment_filename IS NOT NULL AND attachment_mime IN ('text/plain','image/jpeg','image/png','image/webp') AND attachment_size BETWEEN 0 AND 5242880 AND attachment_sha256 IS NOT NULL AND ((attachment_mime = 'text/plain' AND attachment_size <= 1048576 AND attachment_width IS NULL AND attachment_height IS NULL) OR (attachment_mime != 'text/plain' AND attachment_width > 0 AND attachment_height > 0 AND attachment_width * attachment_height <= 12000000)))", name='messaging_attachment_group'),
    )
    conversation_id: Mapped[PyUUID] = mapped_column(ForeignKey('messaging_conversations.id'))
    sequence: Mapped[int] = mapped_column(Integer)
    sender_workspace_id: Mapped[PyUUID] = mapped_column(ForeignKey('workspaces.id'))
    sender_user_id: Mapped[PyUUID] = mapped_column(ForeignKey('users.id'))
    sender_name: Mapped[str] = mapped_column(String(80))
    request_id: Mapped[PyUUID] = mapped_column(UUID(as_uuid=True))
    request_payload: Mapped[dict] = mapped_column(JSONB)
    text: Mapped[str] = mapped_column(Text)
    attachment_filename: Mapped[str | None] = mapped_column(String(255))
    attachment_mime: Mapped[str | None] = mapped_column(String(40))
    attachment_size: Mapped[int | None] = mapped_column(Integer)
    attachment_storage_key: Mapped[str | None] = mapped_column(String(40))
    attachment_sha256: Mapped[str | None] = mapped_column(String(64))
    attachment_width: Mapped[int | None] = mapped_column(Integer)
    attachment_height: Mapped[int | None] = mapped_column(Integer)


class MessagingReadCursor(Base):
    __tablename__ = 'messaging_read_cursors'
    __table_args__ = (CheckConstraint('read_sequence BETWEEN 0 AND 10000', name='messaging_cursor_limits'),)
    conversation_id: Mapped[PyUUID] = mapped_column(ForeignKey('messaging_conversations.id'), primary_key=True)
    workspace_id: Mapped[PyUUID] = mapped_column(ForeignKey('workspaces.id'), primary_key=True)
    membership_id: Mapped[PyUUID] = mapped_column(ForeignKey('memberships.id', ondelete='CASCADE'), primary_key=True)
    read_sequence: Mapped[int] = mapped_column(Integer, default=0, server_default='0')
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
