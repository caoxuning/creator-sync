from typing import Annotated
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StrictBool, field_validator

from app.schemas import Input


class PlatformCapabilities(BaseModel):
    platform_admin: bool


class PlatformUserOut(BaseModel):
    id: UUID
    name: str
    email: str
    created_at: AwareDatetime
    suspended: bool
    status_version: int
    is_platform_admin: bool


class PlatformUserPage(BaseModel):
    items: list[PlatformUserOut]
    total: int


class PlatformAccountStatusInput(Input):
    request_id: UUID
    version: Annotated[int, Field(strict=True, ge=0)]
    suspended: StrictBool
    reason: Annotated[str, Field(strict=True, min_length=1, max_length=1000)]

    @field_validator('reason')
    @classmethod
    def valid_reason(cls, value):
        if not value.strip() or '\x00' in value:
            raise ValueError('Invalid reason')
        return value


class PlatformAccountActionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    actor_id: UUID
    target_user_id: UUID
    request_id: UUID
    previous_suspended: bool
    suspended: bool
    reason: str
    created_at: AwareDatetime


class PlatformAccountActionPage(BaseModel):
    items: list[PlatformAccountActionOut]
    total: int


class PlatformAccountResult(BaseModel):
    user: PlatformUserOut
    operation: PlatformAccountActionOut
