from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator

from app.marketplace_schemas import MarketInput, PublicListing

ComplaintStatus = Literal['submitted', 'reviewing', 'resolved', 'rejected']
ActionStatus = Literal['reviewing', 'resolved', 'rejected']
Category = Literal['misleading', 'rights', 'inappropriate', 'other']
Positive = Annotated[int, Field(strict=True, gt=0)]


class ComplaintInput(MarketInput):
    request_id: UUID
    listing_id: UUID
    published_version: Positive
    category: Category
    description: Annotated[str, Field(strict=True, min_length=1, max_length=2000)]

    @field_validator('description')
    @classmethod
    def nonblank(cls, value):
        if not value.strip():
            raise ValueError('Description required')
        return value


class ComplaintActionInput(MarketInput):
    request_id: UUID
    version: Positive
    status: ActionStatus
    reason: Annotated[str, Field(strict=True, min_length=1, max_length=1000)]

    @field_validator('reason')
    @classmethod
    def nonblank(cls, value):
        if not value.strip():
            raise ValueError('Reason required')
        return value


class ComplaintOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    listing_id: UUID
    published_version: int
    public_snapshot: PublicListing
    category: Category
    description: str
    status: ComplaintStatus
    version: int
    created_at: AwareDatetime


class ComplaintActionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    complaint_id: UUID
    actor_id: UUID
    request_id: UUID
    status: ActionStatus
    reason: str
    created_at: AwareDatetime


class ComplaintPage(BaseModel):
    items: list[ComplaintOut]
    total: int


class ComplaintActionPage(BaseModel):
    items: list[ComplaintActionOut]
    total: int


class ComplaintResult(BaseModel):
    complaint: ComplaintOut
    operation: ComplaintActionOut
