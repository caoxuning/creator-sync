from uuid import UUID as PyUUID

from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base, Identity


class ContentComplaint(Identity, Base):
    __tablename__ = 'content_complaints'
    __table_args__ = (
        UniqueConstraint('reporter_id', 'request_id', name='uq_complaint_request'),
        UniqueConstraint('reporter_id', 'listing_id', 'published_version', name='uq_complaint_publication'),
        CheckConstraint('published_version > 0 AND version > 0', name='complaint_versions'),
        CheckConstraint("category IN ('misleading','rights','inappropriate','other')", name='complaint_category'),
        CheckConstraint("status IN ('submitted','reviewing','resolved','rejected')", name='complaint_status'),
        CheckConstraint('char_length(btrim(description)) > 0 AND char_length(description) <= 2000', name='complaint_description'),
        CheckConstraint("jsonb_typeof(request_payload) = 'object' AND jsonb_typeof(public_snapshot) = 'object'", name='complaint_json'),
        Index('ix_complaints_reporter_created', 'reporter_id', 'created_at', 'id'),
        Index('ix_complaints_status_created', 'status', 'created_at', 'id'),
    )
    reporter_id: Mapped[PyUUID] = mapped_column(ForeignKey('users.id'))
    listing_id: Mapped[PyUUID] = mapped_column(ForeignKey('market_listings.id'))
    published_version: Mapped[int] = mapped_column(Integer)
    public_snapshot: Mapped[dict] = mapped_column(JSONB)
    category: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text)
    version: Mapped[int] = mapped_column(Integer)
    request_id: Mapped[PyUUID] = mapped_column(UUID(as_uuid=True))
    request_payload: Mapped[dict] = mapped_column(JSONB)


class ContentComplaintAction(Identity, Base):
    __tablename__ = 'content_complaint_actions'
    __table_args__ = (
        UniqueConstraint('actor_id', 'request_id', name='uq_complaint_action_request'),
        CheckConstraint("status IN ('reviewing','resolved','rejected')", name='complaint_action_status'),
        CheckConstraint('char_length(btrim(reason)) > 0 AND char_length(reason) <= 1000', name='complaint_action_reason'),
        CheckConstraint("jsonb_typeof(request_payload) = 'object'", name='complaint_action_json'),
        Index('ix_complaint_actions_created', 'complaint_id', 'created_at', 'id'),
    )
    complaint_id: Mapped[PyUUID] = mapped_column(ForeignKey('content_complaints.id'))
    actor_id: Mapped[PyUUID] = mapped_column(ForeignKey('users.id'))
    request_id: Mapped[PyUUID] = mapped_column(UUID(as_uuid=True))
    request_payload: Mapped[dict] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(Text)
    reason: Mapped[str] = mapped_column(Text)
