import uuid
from datetime import date, datetime

from sqlalchemy import BigInteger, Boolean, CheckConstraint, Date, DateTime, ForeignKey, ForeignKeyConstraint, Integer, String, Text, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base, Identity, Revision

BUDGET_CATEGORIES = "CASE WHEN jsonb_typeof(categories) = 'object' AND categories ?& array['outsourcing','production','licensing','other'] AND (categories - array['outsourcing','production','licensing','other']) = '{}'::jsonb THEN " + ' AND '.join(
    f"jsonb_typeof(categories->'{key}') = 'number' AND (categories->>'{key}') ~ '^[0-9]+$' AND (categories->>'{key}')::numeric BETWEEN 0 AND 1000000000000"
    for key in ('outsourcing', 'production', 'licensing', 'other')) + ' ELSE false END'


class FinanceScope:
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'), index=True)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('brand_projects.id'))


class FinanceBudget(Identity, Revision, FinanceScope, Base):
    __tablename__ = 'finance_budgets'
    __table_args__ = (
        UniqueConstraint('workspace_id', 'project_id', name='uq_finance_budget_project'),
        CheckConstraint('version > 0 AND char_length(notes) <= 2000', name='finance_budget_limits'),
        CheckConstraint(BUDGET_CATEGORIES, name='finance_budget_categories'),
    )
    categories: Mapped[dict] = mapped_column(JSONB)
    notes: Mapped[str] = mapped_column(Text)


class FinanceRecord:
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    request_payload: Mapped[dict] = mapped_column(JSONB)
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id'))
    amount_minor: Mapped[int] = mapped_column(BigInteger)
    notes: Mapped[str] = mapped_column(Text)
    voided: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text('false'))
    void_reason: Mapped[str] = mapped_column(Text, default='', server_default='')


class FinanceEntry(Identity, Revision, FinanceScope, FinanceRecord, Base):
    __tablename__ = 'finance_entries'
    __table_args__ = (
        UniqueConstraint('workspace_id', 'request_id', name='uq_finance_entry_request'),
        UniqueConstraint('workspace_id', 'id', name='uq_finance_entry_scope'),
        UniqueConstraint('workspace_id', 'project_id', 'id', name='uq_finance_entry_project_scope'),
        CheckConstraint("version > 0 AND amount_minor BETWEEN 1 AND 1000000000000 AND kind IN ('receivable','payable') AND category IN ('outsourcing','production','licensing','other')", name='finance_entry_numbers'),
        CheckConstraint("char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(btrim(counterparty)) BETWEEN 1 AND 120 AND char_length(notes) <= 2000 AND char_length(void_reason) <= 2000 AND (NOT voided OR char_length(btrim(void_reason)) > 0) AND jsonb_typeof(request_payload) = 'object'", name='finance_entry_text'),
    )
    kind: Mapped[str] = mapped_column(String(16))
    category: Mapped[str] = mapped_column(String(16))
    title: Mapped[str] = mapped_column(String(120))
    due_date: Mapped[date] = mapped_column(Date)
    counterparty: Mapped[str] = mapped_column(String(120))


class FinanceSettlement(Identity, FinanceRecord, Base):
    __tablename__ = 'finance_settlements'
    __table_args__ = (
        ForeignKeyConstraint(['workspace_id', 'entry_id'], ['finance_entries.workspace_id', 'finance_entries.id']),
        UniqueConstraint('workspace_id', 'request_id', name='uq_finance_settlement_request'),
        UniqueConstraint('workspace_id', 'entry_id', 'id', name='uq_finance_settlement_scope'),
        CheckConstraint('amount_minor BETWEEN 1 AND 1000000000000', name='finance_settlement_amount'),
        CheckConstraint("char_length(reference) <= 120 AND char_length(notes) <= 2000 AND char_length(void_reason) <= 2000 AND (NOT voided OR char_length(btrim(void_reason)) > 0) AND jsonb_typeof(request_payload) = 'object'", name='finance_settlement_text'),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'), index=True)
    entry_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    paid_on: Mapped[date] = mapped_column(Date)
    reference: Mapped[str] = mapped_column(String(120))


class FinanceReceipt(Identity, Base):
    __tablename__ = 'finance_receipts'
    __table_args__ = (
        ForeignKeyConstraint(['workspace_id', 'entry_id', 'settlement_id'], ['finance_settlements.workspace_id', 'finance_settlements.entry_id', 'finance_settlements.id']),
        UniqueConstraint('workspace_id', 'id', name='uq_finance_receipt_scope'),
        UniqueConstraint('workspace_id', 'request_id', name='uq_finance_receipt_request'),
        CheckConstraint("size BETWEEN 1 AND 5242880 AND width > 0 AND height > 0 AND width::bigint * height <= 12000000 AND mime_type IN ('image/jpeg','image/png','image/webp') AND sha256 ~ '^[0-9a-f]{64}$' AND char_length(notes) <= 1000 AND jsonb_typeof(request_payload) = 'object'", name='finance_receipt_limits'),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    entry_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    settlement_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    request_payload: Mapped[dict] = mapped_column(JSONB)
    filename: Mapped[str] = mapped_column(String(255))
    mime_type: Mapped[str] = mapped_column(String(32))
    size: Mapped[int] = mapped_column(Integer)
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(String(64))
    storage_key: Mapped[str] = mapped_column(String(64), unique=True)
    notes: Mapped[str] = mapped_column(Text)
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id'))


class FinanceChangeLink(Identity, Base):
    __tablename__ = 'finance_change_links'
    __table_args__ = (
        ForeignKeyConstraint(['workspace_id', 'project_id', 'entry_id'], ['finance_entries.workspace_id', 'finance_entries.project_id', 'finance_entries.id']),
        UniqueConstraint('workspace_id', 'source_kind', 'source_id', name='uq_finance_change_source'),
        CheckConstraint("source_kind IN ('internal','bilateral') AND source_version > 0 AND delta_amount_minor != 0 AND delta_amount_minor BETWEEN -100000000 AND 100000000", name='finance_change_limits'),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('brand_projects.id'))
    entry_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    source_kind: Mapped[str] = mapped_column(String(16))
    source_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    source_version: Mapped[int] = mapped_column(Integer)
    source_title: Mapped[str] = mapped_column(String(120))
    delta_amount_minor: Mapped[int] = mapped_column(BigInteger)
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id'))
