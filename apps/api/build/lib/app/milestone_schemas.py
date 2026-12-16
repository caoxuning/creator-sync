from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.brand_schemas import BrandInput, Name, Text
from app.catalog_schemas import Revision
from app.content_plan_schemas import BusinessDate

MilestoneKind = Literal['checkpoint', 'acceptance']
MilestoneStatus = Literal['planned', 'active', 'completed', 'cancelled']


class MilestoneInput(BrandInput):
    project_version: Revision
    title: Name
    description: Text
    kind: MilestoneKind
    due_date: BusinessDate
    task_ids: list[UUID] = Field(max_length=200)
    deliverable_ids: list[UUID] = Field(max_length=50)

    @field_validator('task_ids', 'deliverable_ids')
    @classmethod
    def unique_references(cls, value):
        if len(value) != len(set(value)):
            raise ValueError('References must be unique')
        return value

    @model_validator(mode='after')
    def acceptance_references(self):
        if self.kind == 'acceptance' and not self.deliverable_ids:
            raise ValueError('Acceptance requires at least one delivery item')
        return self


class MilestoneCreate(MilestoneInput):
    request_id: UUID


class MilestoneUpdate(MilestoneInput):
    version: Revision


class MilestoneCommand(BrandInput):
    project_version: Revision
    version: Revision
    note: Text


class MilestoneOut(BaseModel):
    id: UUID
    workspace_id: UUID
    project_id: UUID
    title: str
    description: str
    kind: MilestoneKind
    due_date: date
    status: MilestoneStatus
    task_ids: list[UUID]
    deliverable_ids: list[UUID]
    version: int
    completion_note: str
    completed_at: datetime | None
    created_at: datetime
    updated_at: datetime
    can_complete: bool
    blockers: list[str]
    needs_recheck: bool
    overdue: bool
    outside_project_deadline: bool


class MilestonePage(BaseModel):
    items: list[MilestoneOut]
    total: int
