from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, AwareDatetime

ReportingCategory = Literal['cooperation', 'delivery', 'finance', 'workload']


class ReportingStatusCount(BaseModel):
    status: str
    count: int


class ReportingCooperation(BaseModel):
    created_total: int
    by_status: list[ReportingStatusCount]


class ReportingDelivery(BaseModel):
    submitted_versions: int
    accepted_versions: int
    returned_versions: int


class ReportingFinance(BaseModel):
    currency: Literal['CNY'] = 'CNY'
    receivable_created_minor: int
    payable_created_minor: int
    received_minor: int
    paid_minor: int


class ReportingWorkload(BaseModel):
    created_tasks: int
    by_status: list[ReportingStatusCount]
    overdue_current: int


class ReportingOverview(BaseModel):
    workspace_id: UUID
    workspace_kind: Literal['client', 'creator']
    start_date: date
    end_date: date
    timezone: Literal['Asia/Shanghai'] = 'Asia/Shanghai'
    generated_at: AwareDatetime
    cooperation: ReportingCooperation
    delivery: ReportingDelivery
    finance: ReportingFinance
    workload: ReportingWorkload


class ReportingRecordOut(BaseModel):
    id: str
    record_id: UUID
    kind: Literal['cooperation', 'submission', 'review', 'entry', 'settlement', 'task']
    title: str
    source_href: str
    occurred_on: date
    status: str
    status_label: str
    assignee_name: str | None
    amount_minor: int | None
    direction: Literal['receivable', 'payable'] | None


class ReportingRecordPage(BaseModel):
    items: list[ReportingRecordOut]
    total: int
    start_date: date
    end_date: date
    generated_at: AwareDatetime
