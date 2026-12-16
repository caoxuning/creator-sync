"""Workspace-private scheduling, independent of commercial and delivery state."""
import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, Integer, String, Text, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base, Identity, Revision


class SchedulingRecord:
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    request_payload: Mapped[dict] = mapped_column(JSONB)
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id'))


class TeamResource(Identity, Revision, SchedulingRecord, Base):
    __tablename__ = 'team_resources'
    __table_args__ = (
        UniqueConstraint('workspace_id', 'id', name='uq_team_resource_scope'),
        UniqueConstraint('workspace_id', 'user_id', name='uq_team_resource_person'),
        UniqueConstraint('workspace_id', 'request_id', name='uq_team_resource_request'),
        CheckConstraint("kind IN ('person','equipment','venue') AND (kind = 'person') = (user_id IS NOT NULL)", name='team_resource_kind'),
        CheckConstraint("version > 0 AND char_length(btrim(name)) BETWEEN 1 AND 100 AND char_length(notes) <= 1000", name='team_resource_text'),
        CheckConstraint("jsonb_typeof(skills) = 'array' AND jsonb_array_length(skills) <= 20 AND NOT jsonb_path_exists(skills, '$[*] ? (@.type() != \"string\" || @ == \"\" || @ like_regex \"^.{41,}$\")') AND jsonb_typeof(request_payload) = 'object'", name='team_resource_json'),
        Index('ix_team_resource_listing', 'workspace_id', 'archived', 'kind'),
    )
    kind: Mapped[str] = mapped_column(String(16))
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('users.id'))
    name: Mapped[str] = mapped_column(String(100))
    skills: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    notes: Mapped[str] = mapped_column(Text, default='', server_default='')
    archived: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text('false'))


class ResourceUnavailability(Identity, Revision, SchedulingRecord, Base):
    __tablename__ = 'resource_unavailability'
    __table_args__ = (
        ForeignKeyConstraint(['workspace_id', 'resource_id'], ['team_resources.workspace_id', 'team_resources.id']),
        UniqueConstraint('workspace_id', 'request_id', name='uq_resource_unavailability_request'),
        CheckConstraint("version > 0 AND ends_at > starts_at AND ends_at <= starts_at + interval '31 days' AND char_length(btrim(reason)) BETWEEN 1 AND 1000 AND jsonb_typeof(request_payload) = 'object'", name='resource_unavailability_limits'),
        Index('ix_resource_unavailability_interval', 'workspace_id', 'resource_id', 'starts_at', 'ends_at'),
    )
    resource_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    reason: Mapped[str] = mapped_column(Text)
    cancelled: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text('false'))


class ResourceBooking(Identity, Revision, SchedulingRecord, Base):
    __tablename__ = 'resource_bookings'
    __table_args__ = (
        UniqueConstraint('workspace_id', 'id', name='uq_resource_booking_scope'),
        UniqueConstraint('workspace_id', 'request_id', name='uq_resource_booking_request'),
        CheckConstraint("version > 0 AND state IN ('confirmed','cancelled') AND target_side IN ('brand','creator') AND (task_id IS NULL OR project_id IS NOT NULL)", name='resource_booking_state'),
        CheckConstraint("ends_at > starts_at AND ends_at <= starts_at + interval '7 days' AND char_length(btrim(title)) BETWEEN 1 AND 100 AND char_length(notes) <= 1000", name='resource_booking_limits'),
        CheckConstraint("jsonb_typeof(events) = 'array' AND jsonb_array_length(events) <= 100 AND jsonb_typeof(request_payload) = 'object'", name='resource_booking_json'),
        Index('ix_resource_booking_interval', 'workspace_id', 'starts_at', 'ends_at'),
    )
    title: Mapped[str] = mapped_column(String(100))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    state: Mapped[str] = mapped_column(String(16), default='confirmed', server_default='confirmed')
    target_side: Mapped[str] = mapped_column(String(16))
    project_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('brand_projects.id'))
    task_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    notes: Mapped[str] = mapped_column(Text, default='', server_default='')
    events: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))


class ResourceBookingItem(Base):
    __tablename__ = 'resource_booking_items'
    __table_args__ = (
        ForeignKeyConstraint(['workspace_id', 'booking_id'], ['resource_bookings.workspace_id', 'resource_bookings.id']),
        ForeignKeyConstraint(['workspace_id', 'resource_id'], ['team_resources.workspace_id', 'team_resources.id']),
        Index('ix_resource_booking_item_resource', 'workspace_id', 'resource_id'),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    booking_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    resource_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
