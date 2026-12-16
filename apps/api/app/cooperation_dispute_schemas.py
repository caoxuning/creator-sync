from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.catalog_schemas import Revision
from app.schemas import Input, NUL_FREE_PATTERN


class DisputeCreate(Input):
    reason: str = Field(min_length=1, max_length=4000, pattern=NUL_FREE_PATTERN)
    cooperation_version: Revision
    request_id: UUID

    @field_validator('reason')
    @classmethod
    def nonempty(cls, value):
        if not value.strip():
            raise ValueError('Reason is required')
        return value.strip()


class DisputeAction(Input):
    version: Revision
    body: str = Field(min_length=1, max_length=4000, pattern=NUL_FREE_PATTERN)

    @field_validator('body')
    @classmethod
    def nonempty(cls, value):
        if not value.strip():
            raise ValueError('Discussion or decision is required')
        return value.strip()


class DisputeEntryOut(BaseModel):
    id: UUID
    sequence: int
    kind: Literal['opened', 'note', 'resolved', 'reopened']
    body: str
    actor_name: str
    actor_workspace_id: UUID
    created_at: datetime


class DisputeOut(BaseModel):
    id: UUID
    cooperation_id: UUID
    version: int
    reason: str
    status: Literal['open', 'resolved']
    created_at: datetime
    entries: list[DisputeEntryOut]
    entry_total: int


class DisputeEntryPage(BaseModel):
    items: list[DisputeEntryOut]
    total: int


class DisputePage(BaseModel):
    cooperation_version: int
    can_write: bool
    items: list[DisputeOut]
    total: int
