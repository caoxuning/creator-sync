from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field, StrictBool, field_validator

from app.brand_schemas import BrandInput, DeliveryInput, Delta, Money, Name, Text, VersionInput
from app.catalog_schemas import Revision
from app.content_plan_schemas import BusinessDate, Channel, ContentType, Quantity
from app.schemas import Input

CooperationStatus = Literal['pending', 'accepted', 'declined', 'revoked', 'expired', 'confirmed']
QuoteStatus = Literal['draft', 'submitted', 'changes_requested']


class CreatorProfileInput(Input):
    version: Revision
    bio: Text = ''
    specialty: Text = ''
    contact_email: EmailStr | None = Field(default=None, max_length=254, description='Self-reported, unverified contact email; grants no workspace access.')

    @field_validator('contact_email', mode='before')
    @classmethod
    def normalize_email(cls, value):
        return value.strip().lower() or None if isinstance(value, str) else value


class CreatorProfileOut(BaseModel):
    workspace_id: UUID
    name: str
    bio: str
    specialty: str
    contact_email: str | None = Field(description='Self-reported, unverified contact email; grants no workspace access.')
    version: int


class CooperationInput(BrandInput):
    brief_id: UUID
    partner_id: UUID
    creator_workspace_id: UUID
    brief_version: Revision
    share_product_facts: StrictBool
    shared_media_ids: list[UUID] = Field(max_length=10)

    @field_validator('shared_media_ids')
    @classmethod
    def unique_media(cls, value):
        if len(set(value)) != len(value):
            raise ValueError('Shared images must be distinct')
        return value


class RespondInput(VersionInput):
    decision: Literal['accepted', 'declined']


class QuoteInput(VersionInput):
    quantity: Quantity | None = None
    amount_minor: Money
    due_date: BusinessDate
    scope: Text
    revision_limit: Annotated[int, Field(strict=True, ge=0, le=99)]
    notes: Text

    @field_validator('scope')
    @classmethod
    def nonempty_scope(cls, value):
        value = value.strip()
        if not value:
            raise ValueError('Quotation scope must contain text')
        return value


class RequestChangesInput(VersionInput):
    comment: Text = Field(min_length=1)

    @field_validator('comment')
    @classmethod
    def nonempty_comment(cls, value):
        value = value.strip()
        if not value:
            raise ValueError('Revision comment must contain text')
        return value


class ConfirmInput(VersionInput):
    brief_version: Revision
    quote_version: Revision


class SharedParameter(BaseModel):
    key: str
    value: str
    unit: str


class SharedSku(BaseModel):
    parameters: list[SharedParameter]


class ProductFacts(BaseModel):
    name: str
    description: str
    sku: SharedSku | None


class SharedBrief(BaseModel):
    title: str
    objective: str
    audience: str
    requirements: str
    channel: Channel
    content_type: ContentType
    quantity: int
    due_date: date
    budget_minor: int
    product_facts: ProductFacts | None


class SharedMedia(BaseModel):
    id: UUID
    filename: str
    width: int
    height: int
    mime_type: str


class QuoteOut(BaseModel):
    id: UUID
    quantity: int
    sequence: int
    version: int
    status: QuoteStatus
    amount_minor: int
    due_date: date
    scope: str
    revision_limit: int
    notes: str
    comment: str
    created_by_name: str
    submitted_at: datetime | None


class CooperationEventOut(BaseModel):
    id: UUID
    action: str
    actor_name: str
    created_at: datetime


class CooperationOut(BaseModel):
    id: UUID
    brand_workspace_id: UUID
    creator_workspace_id: UUID
    partner_id: UUID
    brief_id: UUID
    brand_name: str
    creator_name: str
    title: str
    status: CooperationStatus
    version: int
    brief_version: int
    expires_at: datetime
    created_at: datetime
    updated_at: datetime
    shared_brief: SharedBrief | None
    shared_media: list[SharedMedia]
    profile: CreatorProfileOut
    quotes: list[QuoteOut]
    events: list[CooperationEventOut]
    project_id: UUID | None
    project_status: Literal['active', 'archived'] | None


class CooperationPage(BaseModel):
    items: list[CooperationOut]
    total: int


class BilateralChangeInput(BrandInput):
    base_terms_version: Revision
    title: Name
    reason: Text = Field(min_length=1)
    scope: Text = Field(min_length=1)
    delta_amount_minor: Delta
    new_due_date: BusinessDate | None = None
    deliverables: list[DeliveryInput] = Field(max_length=50)

    @field_validator('reason', 'scope')
    @classmethod
    def nonblank(cls, value):
        value = value.strip()
        if not value:
            raise ValueError('Change reason and scope must contain text')
        return value


class BilateralChangeOut(BaseModel):
    id: UUID
    cooperation_id: UUID
    project_id: UUID
    version: int
    title: str
    reason: str
    scope: str
    delta_amount_minor: int
    new_due_date: date | None
    deliverables: list[DeliveryInput]
    base_terms_version: int
    base_scope: str
    base_amount_minor: int
    base_due_date: date
    status: Literal['pending', 'applied', 'rejected', 'withdrawn']
    proposed_by: UUID
    proposed_by_name: str
    proposed_workspace_id: UUID
    created_at: datetime
    updated_at: datetime
    brand_confirmed_by_name: str | None
    brand_confirmed_at: datetime | None
    creator_confirmed_by_name: str | None
    creator_confirmed_at: datetime | None
    decision_comment: str
    outdated: bool


class BilateralChangePage(BaseModel):
    items: list[BilateralChangeOut]
    total: int
    project_id: UUID
    terms_version: int
    current_scope: str
    current_amount_minor: int
    current_due_date: date
    locked: bool
