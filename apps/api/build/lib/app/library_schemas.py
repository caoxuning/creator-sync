from datetime import datetime
from typing import Annotated, Generic, Literal, TypeVar
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints, model_validator
from app.schemas import Input, NUL_FREE_PATTERN

Channel = Literal['xiaohongshu', 'wechat_video', 'taobao', 'douyin', 'website', 'other']
Category = Literal['photography', 'detail_page', 'other']
TargetKind = Literal['plan_item', 'project']
Status = Literal['pending', 'approved', 'rejected', 'cancelled']
Version = Annotated[int, Field(strict=True, ge=1)]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120, pattern=NUL_FREE_PATTERN)]
Scope = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000, pattern=NUL_FREE_PATTERN)]
Tag = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40, pattern=NUL_FREE_PATTERN)]
Tags = Annotated[list[Tag], Field(max_length=10)]
Channels = Annotated[list[Channel], Field(min_length=1, max_length=6)]
T = TypeVar('T')


class LibraryPage(BaseModel, Generic[T]):
    items: list[T]
    total: int


class LibraryAssetCreate(Input):
    request_id: UUID
    submission_id: UUID
    title: Title
    category: Category
    tags: Tags
    usage_scope: Scope
    allowed_channels: Channels
    rights_confirmed: Annotated[bool, Field(strict=True)]

    @model_validator(mode='after')
    def confirmed(self):
        if self.rights_confirmed is not True:
            raise ValueError('Rights confirmation required')
        return self


class LibraryAssetPatch(Input):
    version: Version
    title: Title | None = None
    category: Category | None = None
    tags: Tags | None = None
    usage_scope: Scope | None = None
    allowed_channels: Channels | None = None
    archived: Annotated[bool, Field(strict=True)] | None = None
    rights_confirmed: Annotated[bool, Field(strict=True)] | None = None

    @model_validator(mode='after')
    def valid_patch(self):
        changes = self.model_fields_set - {'version', 'rights_confirmed'}
        if not changes or any(getattr(self, k) is None for k in changes):
            raise ValueError('Nonempty patch required')
        if changes & {'usage_scope', 'allowed_channels'} and self.rights_confirmed is not True:
            raise ValueError('Rights confirmation required')
        return self


class LibraryReuseCreate(Input):
    request_id: UUID
    asset_id: UUID
    asset_version: Version
    target_kind: TargetKind
    target_id: UUID
    target_version: Version
    channel: Channel
    purpose: Scope


class LibraryDecision(Input):
    version: Version
    asset_version: Version
    decision: Literal['approved', 'rejected']
    reason: Scope
    scope_confirmed: Annotated[bool, Field(strict=True)] | None = None


class LibraryCancel(Input):
    version: Version
    reason: Scope


class LibrarySourceOut(BaseModel):
    submission_id: UUID
    project_id: UUID
    task_id: UUID
    title: str
    sequence: int
    content_type: Literal['image', 'detail_page']
    accepted_at: datetime
    registered_asset_id: UUID | None


class LibraryAssetOut(BaseModel):
    id: UUID
    version: int
    title: str
    category: Category
    tags: list[str]
    content_type: Literal['image', 'detail_page']
    usage_scope: str
    allowed_channels: list[Channel]
    policy_hash: str
    brand_id: UUID
    product_id: UUID | None
    source_project_id: UUID
    source_task_id: UUID
    submission_id: UUID
    sequence: int
    accepted_at: datetime
    archived: bool
    resource_count: int
    preview_url: str | None
    created_at: datetime
    updated_at: datetime


class LibraryRevisionOut(BaseModel):
    version: int
    title: str
    category: Category
    tags: list[str]
    usage_scope: str
    allowed_channels: list[Channel]
    policy_hash: str
    actor_name: str
    created_at: datetime


class LibraryTargetOut(BaseModel):
    id: UUID
    kind: TargetKind
    title: str
    version: int
    brand_id: UUID
    product_id: UUID | None
    channel: Channel
    href: str


class LibraryReuseOut(BaseModel):
    id: UUID
    version: int
    asset_id: UUID
    asset_title: str
    target_kind: TargetKind
    target_id: UUID
    target_title: str
    target_href: str
    channel: Channel
    purpose: str
    status: Status
    policy_version: int
    policy_hash: str
    usage_scope: str
    allowed_channels: list[Channel]
    scope_current: bool
    can_download: bool
    created_by: UUID
    created_by_name: str
    decision_reason: str
    decided_by_name: str | None
    decided_at: datetime | None
    created_at: datetime
    updated_at: datetime
