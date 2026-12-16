from datetime import date, datetime
import re
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, Field, StringConstraints, field_validator, model_validator

from app.catalog_schemas import CatalogDescription, CatalogInput, Revision
from app.schemas import NUL_FREE_PATTERN

PlanStatus = Literal["draft", "active", "archived"]
ItemStatus = Literal["planned", "cancelled"]
Channel = Literal["xiaohongshu", "wechat_video", "taobao", "douyin", "website", "other"]
ContentType = Literal["image", "detail_page", "short_video", "article"]
PlanName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120, pattern=NUL_FREE_PATTERN)]
Notes = Annotated[str, StringConstraints(max_length=1000, pattern=NUL_FREE_PATTERN)]
Quantity = Annotated[int, Field(strict=True, ge=1, le=999)]


def business_date(value):
    if type(value) is date:
        return value
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        raise ValueError("Expected a local YYYY-MM-DD date")
    return date.fromisoformat(value)


BusinessDate = Annotated[date, BeforeValidator(business_date)]


class ContentPlanInput(CatalogInput):
    name: PlanName
    brand_id: UUID
    description: CatalogDescription = ""
    start_date: BusinessDate
    end_date: BusinessDate

    @model_validator(mode="after")
    def valid_period(self):
        if not 0 <= (self.end_date - self.start_date).days <= 365:
            raise ValueError("Plan period must contain 1..366 days")
        return self


class ContentPlanUpdate(CatalogInput):
    version: Revision
    name: PlanName | None = None
    description: CatalogDescription | None = None
    start_date: BusinessDate | None = None
    end_date: BusinessDate | None = None
    status: PlanStatus | None = None


class ReferenceInput(CatalogInput):
    @field_validator("reference_media_ids", check_fields=False)
    @classmethod
    def unique_media(cls, value):
        if value is not None and len(value) != len(set(value)):
            raise ValueError("Reference images must be unique")
        return value


class ContentPlanItemInput(ReferenceInput):
    title: PlanName
    product_id: UUID | None = None
    sku_id: UUID | None = None
    channel: Channel
    content_type: ContentType
    quantity: Quantity
    specification: Notes = ""
    purpose: Notes = ""
    due_date: BusinessDate
    reference_media_ids: list[UUID] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def sku_parent(self):
        if self.sku_id is not None and self.product_id is None:
            raise ValueError("SKU requires a product")
        return self


class ContentPlanItemUpdate(ReferenceInput):
    version: Revision
    title: PlanName | None = None
    product_id: UUID | None = None
    sku_id: UUID | None = None
    channel: Channel | None = None
    content_type: ContentType | None = None
    quantity: Quantity | None = None
    specification: Notes | None = None
    purpose: Notes | None = None
    due_date: BusinessDate | None = None
    reference_media_ids: list[UUID] | None = Field(default=None, max_length=10)
    status: ItemStatus | None = None


class ContentPlanOut(BaseModel):
    id: UUID
    workspace_id: UUID
    brand_id: UUID
    name: str
    description: str
    start_date: date
    end_date: date
    status: PlanStatus
    version: int
    created_at: datetime
    updated_at: datetime
    item_count: int
    planned_count: int
    cancelled_count: int


class ContentPlanPage(BaseModel):
    items: list[ContentPlanOut]
    total: int


class BriefOrderOut(BaseModel):
    project_id: UUID
    proposal_id: UUID
    title: str
    partner_name: str
    status: Literal["active", "archived"]
    quantity: int
    accepted_quantity: int
    reconciled: bool


class ExecutionOut(BaseModel):
    brief_id: UUID | None
    demand_quantity: int | None
    demand_content_type: ContentType | None
    project_id: UUID | None
    engagement_id: UUID | None
    order_count: int
    allocated_quantity: int
    unallocated_quantity: int
    accepted_quantity: int
    orders: list[BriefOrderOut]
    execution_status: Literal["not_started", "brief_draft", "awaiting_project", "in_production", "archived", "brief_archived", "partially_fulfilled", "fulfilled"]


class ContentPlanItemOut(ExecutionOut):
    id: UUID
    plan_id: UUID
    title: str
    product_id: UUID | None
    sku_id: UUID | None
    channel: Channel
    content_type: ContentType
    quantity: int
    specification: str
    purpose: str
    due_date: date
    reference_media_ids: list[UUID]
    status: ItemStatus
    version: int
    created_at: datetime
    updated_at: datetime


class ContentPlanCalendarItem(ExecutionOut):
    id: UUID
    plan_id: UUID
    plan_name: str
    brand_id: UUID
    title: str
    due_date: date
    channel: Channel
    content_type: ContentType
    quantity: int
    product_id: UUID | None
    sku_id: UUID | None
