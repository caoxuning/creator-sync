"""Explicit bilateral termination, separate from the confirmed invitation history."""
from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Integer, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base, Identity, Revision


class CooperationTermination(Identity, Revision, Base):
    __tablename__ = 'cooperation_terminations'
    __table_args__ = (
        ForeignKeyConstraint(['cooperation_id', 'project_id', 'brand_workspace_id', 'creator_workspace_id'], ['cooperations.id', 'cooperations.project_id', 'cooperations.brand_workspace_id', 'cooperations.creator_workspace_id'], name='fk_termination_scope'),
        CheckConstraint("status IN ('pending','terminated','withdrawn') AND version > 0 AND base_terms_version > 0 AND char_length(btrim(reason)) BETWEEN 1 AND 4000", name='termination_limits'),
        CheckConstraint("(status = 'terminated') = (brand_confirmed_by IS NOT NULL AND creator_confirmed_by IS NOT NULL)", name='termination_signatures'),
        CheckConstraint('released_quantity >= 0 AND retained_quantity >= 0', name='termination_quantities'),
    )
    cooperation_id: Mapped[UUID] = mapped_column(unique=True)
    project_id: Mapped[UUID] = mapped_column(unique=True)
    brand_workspace_id: Mapped[UUID]
    creator_workspace_id: Mapped[UUID]
    proposed_by: Mapped[UUID] = mapped_column(ForeignKey('users.id'))
    reason: Mapped[str] = mapped_column(Text)
    base_terms_version: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16), default='pending', server_default='pending')
    brand_confirmed_by: Mapped[UUID | None] = mapped_column(ForeignKey('users.id'))
    creator_confirmed_by: Mapped[UUID | None] = mapped_column(ForeignKey('users.id'))
    brand_confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    creator_confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    brand_confirmation_version: Mapped[int | None]
    creator_confirmation_version: Mapped[int | None]
    terminated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    attempts: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    released_quantity: Mapped[int] = mapped_column(default=0, server_default='0')
    retained_quantity: Mapped[int] = mapped_column(default=0, server_default='0')
