from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.catalog_schemas import Revision
from app.brand_schemas import Text
from app.schemas import Input


class TerminationInput(Input):
    version: Revision | None = None
    base_terms_version: Revision
    reason: Text = Field(min_length=1)

    @field_validator('reason')
    @classmethod
    def nonempty(cls, value):
        if not value.strip():
            raise ValueError('Reason is required')
        return value.strip()


class TerminationOut(BaseModel):
    id: UUID
    cooperation_id: UUID
    project_id: UUID
    version: int
    base_terms_version: int
    reason: str
    status: Literal['pending', 'terminated', 'withdrawn']
    brand_confirmed_at: datetime | None
    creator_confirmed_at: datetime | None
    terminated_at: datetime | None
    released_quantity: int
    retained_quantity: int


class TerminationPage(BaseModel):
    terms_version: int
    record: TerminationOut | None
