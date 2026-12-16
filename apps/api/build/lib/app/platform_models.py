from datetime import datetime
from uuid import UUID as PyUUID

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base, Identity


class PlatformAdministrator(Base):
    __tablename__ = 'platform_administrators'
    user_id: Mapped[PyUUID] = mapped_column(ForeignKey('users.id'), primary_key=True)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class PlatformAccountStatus(Base):
    __tablename__ = 'platform_account_statuses'
    __table_args__ = (CheckConstraint('version > 0', name='platform_account_status_version'),)
    user_id: Mapped[PyUUID] = mapped_column(ForeignKey('users.id'), primary_key=True)
    suspended: Mapped[bool] = mapped_column(Boolean, nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class PlatformAccountAction(Identity, Base):
    __tablename__ = 'platform_account_actions'
    __table_args__ = (
        UniqueConstraint('actor_id', 'request_id', name='uq_platform_account_request'),
        CheckConstraint('char_length(reason) BETWEEN 1 AND 1000', name='platform_account_reason'),
        CheckConstraint("jsonb_typeof(request_payload) = 'object'", name='platform_account_payload'),
        Index('ix_platform_account_actions_target_created', 'target_user_id', 'created_at', 'id'),
    )
    actor_id: Mapped[PyUUID] = mapped_column(ForeignKey('users.id'))
    target_user_id: Mapped[PyUUID] = mapped_column(ForeignKey('users.id'))
    request_id: Mapped[PyUUID] = mapped_column(UUID(as_uuid=True))
    request_payload: Mapped[dict] = mapped_column(JSONB)
    previous_suspended: Mapped[bool] = mapped_column(Boolean)
    suspended: Mapped[bool] = mapped_column(Boolean)
    reason: Mapped[str] = mapped_column(Text)
