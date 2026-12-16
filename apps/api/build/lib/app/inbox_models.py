from datetime import datetime
from uuid import UUID as PyUUID
from sqlalchemy import DateTime, ForeignKey, ForeignKeyConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.models import Base


class InboxReadReceipt(Base):
    __tablename__ = 'inbox_read_receipts'
    __table_args__ = (ForeignKeyConstraint(['workspace_id', 'membership_id'],
        ['memberships.workspace_id', 'memberships.id'], ondelete='CASCADE'),)
    workspace_id: Mapped[PyUUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    membership_id: Mapped[PyUUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    event_id: Mapped[PyUUID] = mapped_column(ForeignKey('audit_events.id', ondelete='CASCADE'), primary_key=True)
    read_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
