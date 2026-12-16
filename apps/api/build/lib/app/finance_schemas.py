from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints

from app.schemas import Input, NUL_FREE_PATTERN

Category = Literal['outsourcing', 'production', 'licensing', 'other']
Kind = Literal['receivable', 'payable']
Money = Annotated[int, Field(strict=True, ge=1, le=1000000000000)]
BudgetMoney = Annotated[int, Field(strict=True, ge=0, le=1000000000000)]
Version = Annotated[int, Field(strict=True, ge=1)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120, pattern=NUL_FREE_PATTERN)]
Notes = Annotated[str, StringConstraints(max_length=2000, pattern=NUL_FREE_PATTERN)]
Reference = Annotated[str, StringConstraints(max_length=120, pattern=NUL_FREE_PATTERN)]
Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000, pattern=NUL_FREE_PATTERN)]


class Categories(Input):
    outsourcing: BudgetMoney
    production: BudgetMoney
    licensing: BudgetMoney
    other: BudgetMoney


class BudgetInput(Input):
    version: Annotated[int, Field(strict=True, ge=0)]
    categories: Categories
    notes: Notes


class EntryInput(Input):
    request_id: UUID
    kind: Kind
    category: Category
    title: Name
    amount_minor: Money
    due_date: date
    counterparty: Name
    notes: Notes


class SettlementInput(Input):
    request_id: UUID
    entry_version: Version
    amount_minor: Money
    paid_on: date
    reference: Reference
    notes: Notes


class VoidInput(Input):
    entry_version: Version
    reason: Reason


class FinanceProjectOut(BaseModel):
    id: UUID
    title: str
    status: str


class FinanceProjectPage(BaseModel):
    items: list[FinanceProjectOut]
    total: int


class BudgetOut(BaseModel):
    version: int
    categories: Categories
    notes: str


class SettlementOut(BaseModel):
    id: UUID
    amount_minor: int
    paid_on: date
    reference: str
    notes: str
    voided: bool
    void_reason: str
    created_at: datetime


class FinanceEntryOut(BaseModel):
    id: UUID
    version: int
    kind: Kind
    category: Category
    title: str
    amount_minor: int
    due_date: date
    counterparty: str
    notes: str
    voided: bool
    void_reason: str
    created_at: datetime
    settled_minor: int
    remaining_minor: int
    settlements: list[SettlementOut]


class FinanceSummary(BaseModel):
    budget_minor: int
    receivable_minor: int
    payable_minor: int
    received_minor: int
    paid_minor: int
    remaining_receivable_minor: int
    remaining_payable_minor: int


class FinanceWorkspace(BaseModel):
    project: FinanceProjectOut
    budget: BudgetOut
    entries: list[FinanceEntryOut]
    summary: FinanceSummary


class FinanceReceiptOut(BaseModel):
    id: UUID
    filename: str
    mime_type: str
    size: int
    width: int
    height: int
    sha256: str
    notes: str
    created_at: datetime
    content_url: str


class FinanceReceiptPage(BaseModel):
    items: list[FinanceReceiptOut]


class FinanceReceiptCreated(BaseModel):
    receipt: FinanceReceiptOut
    entry_version: int


class FinanceChangeInput(Input):
    request_id: UUID
    source_kind: Literal['internal', 'bilateral']
    source_id: UUID
    source_version: Version
    category: Category
    due_date: date
    counterparty: Name
    notes: Notes


class FinanceChangeCandidateOut(BaseModel):
    source_kind: Literal['internal', 'bilateral']
    source_id: UUID
    source_version: int
    title: str
    delta_amount_minor: int
    amount_minor: int
    kind: Kind
    entry_id: UUID | None
    entry_voided: bool


class FinanceChangeCandidatePage(BaseModel):
    items: list[FinanceChangeCandidateOut]
    total: int
