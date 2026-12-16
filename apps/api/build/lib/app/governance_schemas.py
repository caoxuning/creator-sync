from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StrictBool, field_validator

from app.marketplace_schemas import MarketInput, MarketKind, PublicListing


class GovernanceRestrictionInput(MarketInput):
    request_id: UUID
    version: Annotated[int, Field(strict=True, ge=0)]
    published_version: Annotated[int, Field(strict=True, gt=0)] | None
    blocked: StrictBool
    reason: Annotated[str, Field(strict=True, min_length=1, max_length=1000)]

    @field_validator('reason')
    @classmethod
    def valid_reason(cls, value):
        if not value.strip():
            raise ValueError('Invalid reason')
        return value


class GovernanceContentOut(BaseModel):
    id: UUID
    workspace_id: UUID
    kind: MarketKind
    title: str
    publisher_name: str
    published_version: int | None
    publication_status: Literal['draft', 'published']
    blocked: bool
    restriction_version: int
    public_snapshot: PublicListing | None
    public_available: bool


class GovernanceContentPage(BaseModel):
    items: list[GovernanceContentOut]
    total: int


class GovernanceActionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    actor_id: UUID
    listing_id: UUID
    request_id: UUID
    blocked: bool
    reason: str
    published_version: int | None
    created_at: AwareDatetime


class GovernanceActionPage(BaseModel):
    items: list[GovernanceActionOut]
    total: int


class GovernanceResult(BaseModel):
    content: GovernanceContentOut
    operation: GovernanceActionOut
