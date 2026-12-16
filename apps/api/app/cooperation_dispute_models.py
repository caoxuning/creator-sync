"""Private disputes do not mutate execution or commercial terms."""
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKey, ForeignKeyConstraint, Index, String, Text, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base, Identity, Revision


class CooperationDispute(Identity, Revision, Base):
    __tablename__ = 'cooperation_disputes'
    __table_args__ = (
        ForeignKeyConstraint(['cooperation_id', 'project_id', 'brand_workspace_id', 'creator_workspace_id'], ['cooperations.id', 'cooperations.project_id', 'cooperations.brand_workspace_id', 'cooperations.creator_workspace_id'], name='fk_dispute_scope'),
        UniqueConstraint('cooperation_id', 'request_id', name='uq_dispute_request'),
        Index('uq_dispute_one_open', 'cooperation_id', unique=True, postgresql_where=text("status = 'open'")),
        CheckConstraint("status IN ('open','resolved') AND version > 0 AND cooperation_version > 0 AND char_length(btrim(reason)) BETWEEN 1 AND 4000", name='dispute_limits'),
    )
    cooperation_id: Mapped[UUID]
    project_id: Mapped[UUID]
    brand_workspace_id: Mapped[UUID]
    creator_workspace_id: Mapped[UUID]
    request_id: Mapped[UUID]
    cooperation_version: Mapped[int]
    opened_by: Mapped[UUID] = mapped_column(ForeignKey('users.id'))
    reason: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default='open', server_default='open')


class CooperationDisputeEntry(Identity, Base):
    __tablename__ = 'cooperation_dispute_entries'
    __table_args__ = (
        UniqueConstraint('dispute_id', 'sequence', name='uq_dispute_entry_sequence'),
        CheckConstraint("sequence > 0 AND kind IN ('opened','note','resolved','reopened') AND char_length(btrim(body)) BETWEEN 1 AND 4000", name='dispute_entry_limits'),
    )
    dispute_id: Mapped[UUID] = mapped_column(ForeignKey('cooperation_disputes.id'))
    sequence: Mapped[int]
    kind: Mapped[str] = mapped_column(String(16))
    body: Mapped[str] = mapped_column(Text)
    actor_id: Mapped[UUID] = mapped_column(ForeignKey('users.id'))
    actor_name: Mapped[str] = mapped_column(String(80))
    actor_workspace_id: Mapped[UUID] = mapped_column(ForeignKey('workspaces.id'))
