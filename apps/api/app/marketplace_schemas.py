from datetime import datetime
from typing import Annotated, Generic, Literal, TypeVar
from uuid import UUID

from pydantic import BaseModel, Field, StrictBool, StringConstraints, model_validator

from app.brand_schemas import Money, Name, Text
from app.catalog_schemas import Revision
from app.content_plan_schemas import BusinessDate, ContentType, Quantity
from app.schemas import Input

MarketKind = Literal['work', 'service', 'demand']
OptionKey = Annotated[str, StringConstraints(pattern=r'^[a-zA-Z0-9_]{1,32}$')]
T = TypeVar('T')


class MarketInput(Input):
    @model_validator(mode='before')
    @classmethod
    def no_nuls(cls, value):
        def check(item):
            if isinstance(item, str) and '\x00' in item:
                raise ValueError('NUL is not supported')
            if isinstance(item, dict):
                for k, v in item.items():
                    check(k)
                    check(v)
            elif isinstance(item, list):
                for v in item:
                    check(v)
        check(value)
        return value


class MarketOption(MarketInput):
    key: OptionKey
    label: Name
    amount_minor: Money


class MarketPayload(MarketInput):
    title: Name
    description: Text
    content_type: ContentType
    quantity: Quantity
    amount_minor: Money
    delivery_days: Annotated[int, Field(strict=True, ge=1, le=365)]
    revision_limit: Annotated[int, Field(strict=True, ge=0, le=99)]
    due_date: BusinessDate | None
    options: list[MarketOption] = Field(max_length=12)
    media_ids: list[UUID] = Field(max_length=10)

    @model_validator(mode='after')
    def unique_entries(self):
        if len(set(self.media_ids)) != len(self.media_ids) or len({o.key for o in self.options}) != len(self.options):
            raise ValueError('Entries must be unique')
        return self


class MarketListingInput(MarketInput):
    category_id: Annotated[str, StringConstraints(max_length=40)] | None = None
    kind: MarketKind
    payload: MarketPayload
    brief_id: UUID | None = None


class MarketVersionInput(MarketInput):
    version: Revision


class MarketListingUpdate(MarketVersionInput):
    category_id: Annotated[str, StringConstraints(max_length=40)] | None = None
    payload: MarketPayload


class MarketPublishInput(MarketVersionInput):
    rights_confirmed: StrictBool

    @model_validator(mode='after')
    def confirmed(self):
        if not self.rights_confirmed:
            raise ValueError('Explicit confirmation required')
        return self


class PublicListing(BaseModel):
    id: UUID
    workspace_id: UUID
    kind: MarketKind
    publisher_name: str
    version: int
    payload: MarketPayload
    available_quantity: int | None
    published_at: datetime
    heat: int = 0


class MarketListingOut(BaseModel):
    category_id: str | None = None
    id: UUID
    workspace_id: UUID
    kind: MarketKind
    version: int
    status: Literal['draft', 'published']
    published_version: int | None
    draft: MarketPayload
    published: PublicListing | None
    brief_id: UUID | None
    demand_version: int | None
    created_at: datetime
    updated_at: datetime


class MarketplaceMediaOut(BaseModel):
    id: UUID
    filename: str
    width: int
    height: int
    mime_type: str


class MarketPage(BaseModel, Generic[T]):
    items: list[T]
    total: int


class ConsultationInput(MarketInput):
    service_id: UUID
    service_version: Revision
    brand_id: UUID
    title: Name
    requirements: Text
    due_date: BusinessDate
    option_keys: list[OptionKey] = Field(max_length=12)
    request_id: UUID

    @model_validator(mode='after')
    def unique_options(self):
        if len(set(self.option_keys)) != len(self.option_keys):
            raise ValueError('Options must be unique')
        return self


class ConsultationOut(BaseModel):
    id: UUID
    workspace_id: UUID
    version: int
    service_id: UUID
    service_version: int
    creator_workspace_id: UUID
    creator_name: str
    service_snapshot: PublicListing
    option_keys: list[str]
    reference_amount_minor: int
    brief_id: UUID
    cooperation_id: UUID | None
    created_at: datetime
    updated_at: datetime


class MarketInviteInput(MarketVersionInput):
    brief_version: Revision


class ApplicationInput(MarketInput):
    listing_id: UUID
    listing_version: Revision
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
    quantity: Quantity


class ApplicationOut(BaseModel):
    id: UUID
    listing_id: UUID
    listing_version: int
    version: int
    status: Literal['submitted', 'withdrawn', 'declined', 'invited']
    creator_workspace_id: UUID
    creator_name: str
    message: str
    quantity: int
    source_current: bool
    cooperation_id: UUID | None
    created_at: datetime
    updated_at: datetime


class CreatorInvitationInput(MarketInput):
    listing_id: UUID
    listing_version: Revision
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]


class CreatorInvitationOut(BaseModel):
    id: UUID
    workspace_id: UUID
    sender_name: str
    version: int
    status: Literal['pending', 'accepted', 'declined', 'withdrawn']
    listing_id: UUID
    listing_version: int
    listing_title: str
    target_workspace_id: UUID
    target_name: str
    message: str
    conversation_id: UUID | None
    created_at: datetime
    updated_at: datetime


class PublicProfilePayload(MarketInput):
    display_name: Name
    description: Text
    specialties: list[Name] = Field(max_length=12)


class PublicProfileInput(MarketInput):
    version: Annotated[int, Field(strict=True, ge=0)]
    payload: PublicProfilePayload


class PublicProfileSnapshot(BaseModel):
    workspace_id: UUID
    kind: Literal['client', 'creator']
    version: int
    payload: PublicProfilePayload
    published_at: datetime


class PublicProfileOut(BaseModel):
    version: int
    draft: PublicProfilePayload | None
    published: PublicProfileSnapshot | None


class ServiceCategoryOut(BaseModel):
    id: str
    name: str
