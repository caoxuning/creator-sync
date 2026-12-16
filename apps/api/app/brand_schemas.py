from datetime import date, datetime
from typing import Annotated, Generic, Literal, TypeVar
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StrictBool, StringConstraints, field_validator, model_validator

from app.catalog_schemas import MediaOut, Revision
from app.content_plan_schemas import BriefOrderOut, BusinessDate, Channel, ContentType, Quantity
from app.page_schemas import PageArtifactOut
from app.schemas import Input, NUL_FREE_PATTERN, reject_persisted_text_nuls

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120, pattern=NUL_FREE_PATTERN)]
Text = Annotated[str, StringConstraints(max_length=4000, pattern=NUL_FREE_PATTERN)]
Contact = Annotated[str, StringConstraints(max_length=500, pattern=NUL_FREE_PATTERN)]
Money = Annotated[int, Field(strict=True, ge=0, le=100000000)]
Delta = Annotated[int, Field(strict=True, ge=-100000000, le=100000000)]
PartnerKind = Literal["person", "team"]
BriefStatus = Literal["draft", "ready", "converted", "archived"]
ProjectStatus = Literal["active", "archived"]
TaskStatus = Literal["todo", "in_progress", "submitted", "changes_requested", "accepted", "cancelled"]
ChangeStatus = Literal["pending", "approved", "rejected"]


class BrandInput(Input):
    @model_validator(mode="before")
    @classmethod
    def no_nuls(cls, data):
        reject_persisted_text_nuls(data)
        return data

    @model_validator(mode="after")
    def no_explicit_nulls(self):
        for field in self.model_fields_set - {"assignee_id", "new_due_date", "email", "product_id", "sku_id", "engagement_id"}:
            if getattr(self, field) is None:
                raise ValueError("Field must not be null")
        return self


class VersionInput(BrandInput):
    version: Revision


class FavoriteInput(BrandInput):
    starred: StrictBool


class PartnerInput(BrandInput):
    """Partner identity is fixed at creation; email is unverified contact only."""

    name: Name
    kind: PartnerKind
    specialty: Text = ""
    contact: Contact = ""
    email: EmailStr | None = Field(default=None, max_length=254, description="Self-reported, unverified contact email; grants no account or workspace access.")
    notes: Text = ""

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value):
        return value.strip().lower() or None if isinstance(value, str) else value


class PartnerUpdate(VersionInput):
    """Only notes and archive state may change, never partner identity."""

    notes: Text | None = None
    archived: StrictBool | None = None


class BriefSourcesInput(BrandInput):
    product_id: UUID | None = None
    sku_id: UUID | None = None
    reference_media_ids: list[UUID] = Field(default_factory=list, max_length=10)

    @field_validator("reference_media_ids")
    @classmethod
    def unique_references(cls, value):
        if value is not None and len(value) != len(set(value)):
            raise ValueError("Reference images must be unique")
        return value


class BriefInput(BriefSourcesInput):
    brand_id: UUID
    engagement_id: UUID | None = None
    title: Name
    objective: Text = ""
    audience: Text = ""
    requirements: Text = ""
    channel: Channel
    content_type: ContentType
    quantity: Quantity
    due_date: BusinessDate
    budget_minor: Money = 0


class BriefUpdate(VersionInput, BriefSourcesInput):
    reference_media_ids: list[UUID] | None = Field(default=None, max_length=10)
    title: Name | None = None
    objective: Text | None = None
    audience: Text | None = None
    requirements: Text | None = None
    channel: Channel | None = None
    content_type: ContentType | None = None
    quantity: Quantity | None = None
    due_date: BusinessDate | None = None
    budget_minor: Money | None = None
    status: Literal["draft", "ready", "archived"] | None = None


class FromPlanItemInput(BrandInput):
    item_id: UUID


class ProposalInput(BrandInput):
    partner_id: UUID
    quantity: Quantity | None = None
    amount_minor: Money
    due_date: BusinessDate
    notes: Text = ""


class ProposalUpdate(VersionInput):
    partner_id: UUID | None = None
    quantity: Quantity | None = None
    amount_minor: Money | None = None
    due_date: BusinessDate | None = None
    notes: Text | None = None


class StartProjectInput(VersionInput):
    proposal_id: UUID
    proposal_version: Revision


class DeliveryInput(BrandInput):
    title: Name
    content_type: ContentType
    required_quantity: Quantity


class DeliveryBaselineInput(VersionInput):
    deliverables: list[DeliveryInput] = Field(min_length=1, max_length=50)


class SourceUpdate(VersionInput, BriefSourcesInput):
    reason: Text = Field(min_length=1)

    @field_validator("reason")
    @classmethod
    def reason_not_blank(cls, value):
        if not value.strip():
            raise ValueError("Reason required")
        return value


class SourceAcknowledgement(VersionInput):
    source_version: Revision


class TaskInput(BrandInput):
    title: Name
    specification: Text = ""
    assignee_id: UUID | None = None
    due_date: BusinessDate
    deliverable_id: UUID | None = None


class TaskUpdate(VersionInput):
    title: Name | None = None
    specification: Text | None = None
    assignee_id: UUID | None = None
    due_date: BusinessDate | None = None
    status: Literal["todo", "in_progress", "cancelled"] | None = None
    deliverable_id: UUID | None = None


class SubmissionInput(VersionInput):
    note: Text = ""
    media_ids: list[UUID] = Field(min_length=1, max_length=10)
    declared_quantity: Quantity | None = None

    @field_validator("media_ids")
    @classmethod
    def unique_media(cls, value):
        if len(value) != len(set(value)):
            raise ValueError("Images must be unique")
        return value


class SubmissionReview(VersionInput):
    decision: Literal["accepted", "changes_requested"]
    comment: Text = ""

    @model_validator(mode="after")
    def comment_required(self):
        if self.decision == "changes_requested" and not self.comment.strip():
            raise ValueError("Changes requested requires a comment")
        return self


class ChangeInput(BrandInput):
    project_version: Revision
    title: Name
    reason: Text = Field(min_length=1)
    scope: Text = Field(min_length=1)
    delta_amount_minor: Delta
    new_due_date: BusinessDate | None = None
    terms_version: Revision | None = None
    deliverables: list[DeliveryInput] = Field(default_factory=list, max_length=50)

    @field_validator("reason", "scope")
    @classmethod
    def nonblank_text(cls, value):
        if not value.strip():
            raise ValueError("Change reason and scope must not be blank")
        return value


class ChangeReview(VersionInput):
    decision: Literal["approved", "rejected"]


class RowOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    workspace_id: UUID
    created_at: datetime


class MutableOut(RowOut):
    version: int
    updated_at: datetime


class BrandAssetOut(MediaOut):
    brand_name: str
    starred: bool


class PartnerOut(MutableOut):
    name: str
    kind: PartnerKind
    specialty: str
    contact: str
    email: str | None = Field(description="Self-reported, unverified contact email; grants no account or workspace access.")
    notes: str
    archived: bool
    creator_workspace_id: UUID | None


class BriefOut(MutableOut):
    brand_id: UUID
    engagement_id: UUID
    demand_version: int
    allocated_quantity: int
    unallocated_quantity: int
    accepted_quantity: int
    orders: list[BriefOrderOut]
    source_item_id: UUID | None
    product_id: UUID | None
    sku_id: UUID | None
    reference_media_ids: list[UUID]
    source_snapshot: dict
    title: str
    objective: str
    audience: str
    requirements: str
    channel: Channel
    content_type: ContentType
    quantity: int
    due_date: date
    budget_minor: int
    status: BriefStatus
    project_id: UUID | None


class ProposalOut(MutableOut):
    brief_id: UUID
    quantity: int
    partner_id: UUID
    partner_name: str
    amount_minor: int
    due_date: date
    notes: str


class ProjectOut(MutableOut):
    read_only: bool = False
    termination_status: Literal['pending', 'terminated', 'withdrawn'] | None = None
    cooperation_id: UUID | None
    engagement_id: UUID
    allocated_quantity: int
    brand_id: UUID
    brief_id: UUID
    partner_id: UUID
    title: str
    due_date: date
    amount_minor: int
    scope_snapshot: dict
    current_scope: str
    status: ProjectStatus
    task_count: int
    accepted_count: int
    pending_review_count: int
    terms_version: int
    delivery_baseline_established: bool
    deliverables: list["DeliveryOut"]
    source_version: int
    current_source_snapshot: dict
    archive_blockers: list[str]


class EngagementInput(BrandInput):
    brand_id: UUID
    title: Name
    description: Text = ""


class EngagementOut(MutableOut):
    brand_id: UUID
    title: str
    description: str
    brief_count: int
    order_count: int


class EngagementDetail(EngagementOut):
    briefs: list[BriefOut]
    orders: list[ProjectOut]


class DeliveryOut(BaseModel):
    id: UUID
    title: str
    content_type: ContentType
    unit: str
    required_quantity: int
    accepted_quantity: int
    remaining_quantity: int


class SourceVersionOut(RowOut):
    project_id: UUID
    version: int
    reason: str
    snapshot: dict
    reference_media_ids: list[UUID]
    created_by: UUID


class TaskOut(MutableOut):
    project_id: UUID
    title: str
    specification: str
    assignee_id: UUID | None
    assignee_name: str | None
    due_date: date
    status: TaskStatus
    submission_count: int
    deliverable_id: UUID | None
    handover_required: bool
    handover_reason: str
    previous_assignee_id: UUID | None
    previous_assignee_name: str | None
    acknowledged_source_version: int
    source_ack_required: bool
    assignment_history: list["AssignmentOut"]


class AssignmentOut(BaseModel):
    assignee_id: UUID | None
    assignee_name: str | None
    reason: str
    recorded_at: datetime


class SubmissionOut(RowOut):
    artifact: PageArtifactOut | None = None
    project_id: UUID
    task_id: UUID
    sequence: int
    note: str
    media_ids: list[UUID]
    created_by: UUID
    created_by_name: str
    decision: Literal["pending", "accepted", "changes_requested"]
    review_comment: str
    reviewed_by: UUID | None
    reviewed_at: datetime | None
    declared_quantity: int
    source_version: int
    deliverable_id: UUID | None


class ChangeOut(RowOut):
    project_id: UUID
    title: str
    reason: str
    scope: str
    delta_amount_minor: int
    new_due_date: date | None
    status: ChangeStatus
    version: int
    created_by: UUID
    reviewed_by: UUID | None
    reviewed_at: datetime | None
    base_terms_version: int
    deliverables: list[DeliveryInput]
    outdated: bool


class ProjectExportOut(BaseModel):
    export_version: Literal[1]
    project: ProjectOut
    tasks: list[TaskOut]
    submissions: list[SubmissionOut]
    changes: list[ChangeOut]
    sources: list[SourceVersionOut]


class BrandOverviewOut(BaseModel):
    brief_count: int
    active_project_count: int
    pending_review_count: int
    overdue_task_count: int
    asset_count: int
    partner_count: int
    recent_projects: list[ProjectOut]
    review_tasks: list[TaskOut]


class BrandActivityOut(BaseModel):
    id: UUID
    action: str
    actor_name: str
    created_at: datetime
    details: dict[str, str]


T = TypeVar("T")


class BrandPage(BaseModel, Generic[T]):
    items: list[T]
    total: int
