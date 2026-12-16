from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.brand_schemas import BrandInput, DeliveryOut, Name, Text, VersionInput
from app.catalog_schemas import Revision
from app.content_plan_schemas import BusinessDate, Quantity
from app.cooperation_schemas import SharedBrief, SharedMedia
from app.page_schemas import PageArtifactOut


class TaskInput(BrandInput):
    project_version: Revision
    title: Name
    specification: Text = ''
    assignee_id: UUID | None = None
    due_date: BusinessDate
    deliverable_id: UUID


class TaskUpdate(VersionInput):
    title: Name | None = None
    specification: Text | None = None
    assignee_id: UUID | None = None
    due_date: BusinessDate | None = None
    status: Literal['todo', 'in_progress', 'cancelled'] | None = None


class DraftInput(VersionInput):
    note: Text = ''
    declared_quantity: Quantity = 1
    media_ids: list[UUID] = Field(default_factory=list, max_length=10)

    @field_validator('media_ids')
    @classmethod
    def unique_media(cls, value):
        if len(set(value)) != len(value):
            raise ValueError('Images must be unique')
        return value


class UploadOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    filename: str
    mime_type: str
    width: int
    height: int
    size: int


class DraftOut(BaseModel):
    note: str
    declared_quantity: int
    media: list[UploadOut]


class SubmissionOut(BaseModel):
    artifact: PageArtifactOut | None = None
    id: UUID
    sequence: int
    note: str
    declared_quantity: int
    decision: Literal['pending', 'accepted', 'changes_requested']
    review_comment: str
    reviewed_at: datetime | None
    created_at: datetime
    media: list[UploadOut]


class TaskOut(BaseModel):
    id: UUID
    title: str
    specification: str
    assignee_id: UUID | None
    assignee_name: str | None
    due_date: date
    deliverable_id: UUID
    status: Literal['todo', 'in_progress', 'submitted', 'changes_requested', 'accepted', 'cancelled']
    version: int
    brand_task_id: UUID | None
    draft: DraftOut
    submissions: list[SubmissionOut]


class MemberOut(BaseModel):
    user_id: UUID
    name: str
    role: Literal['owner', 'admin', 'member', 'viewer']


class ProjectSummary(BaseModel):
    termination_status: Literal['pending', 'terminated', 'withdrawn'] | None = None
    read_only: bool = False
    id: UUID
    cooperation_id: UUID
    title: str
    brand_name: str
    creator_name: str
    status: Literal['active', 'archived']
    version: int
    due_date: date
    amount_minor: int
    task_count: int
    pending_review_count: int
    changes_requested_count: int
    creator_completed_at: datetime | None


class ProjectDetail(ProjectSummary):
    scope: str
    revision_limit: int
    source_version: int
    shared_brief: SharedBrief
    shared_media: list[SharedMedia]
    deliverables: list[DeliveryOut]
    archive_blockers: list[str]
    members: list[MemberOut]
    tasks: list[TaskOut]


class ProjectPage(BaseModel):
    items: list[ProjectSummary]
    total: int
