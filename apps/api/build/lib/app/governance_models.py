from datetime import datetime
from uuid import UUID as PyUUID

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base, Identity


class PublicContentRestriction(Base):
    __tablename__ = 'public_content_restrictions'
    __table_args__ = (CheckConstraint('version > 0', name='public_content_restriction_version'),)
    listing_id: Mapped[PyUUID] = mapped_column(ForeignKey('market_listings.id'), primary_key=True)
    blocked: Mapped[bool] = mapped_column(Boolean)
    version: Mapped[int] = mapped_column(Integer)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PublicContentAction(Identity, Base):
    __tablename__ = 'public_content_actions'
    __table_args__ = (
        UniqueConstraint('actor_id', 'request_id', name='uq_public_content_request'),
        CheckConstraint('char_length(reason) BETWEEN 1 AND 1000', name='public_content_reason'),
        CheckConstraint("jsonb_typeof(request_payload) = 'object'", name='public_content_payload'),
        CheckConstraint("public_snapshot IS NULL OR jsonb_typeof(public_snapshot) = 'object'", name='public_content_snapshot'),
        CheckConstraint('published_version IS NULL OR published_version > 0', name='public_content_published_version'),
        Index('ix_public_content_actions_listing_created', 'listing_id', 'created_at', 'id'),
    )
    actor_id: Mapped[PyUUID] = mapped_column(ForeignKey('users.id'))
    listing_id: Mapped[PyUUID] = mapped_column(ForeignKey('market_listings.id'))
    request_id: Mapped[PyUUID] = mapped_column(UUID(as_uuid=True))
    request_payload: Mapped[dict] = mapped_column(JSONB)
    blocked: Mapped[bool] = mapped_column(Boolean)
    reason: Mapped[str] = mapped_column(Text)
    published_version: Mapped[int | None] = mapped_column(Integer)
    public_snapshot: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
