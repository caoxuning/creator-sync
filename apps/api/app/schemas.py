from datetime import datetime
from typing import Annotated, Generic, Literal, TypeVar
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints, field_validator, model_validator

Role = Literal["owner", "admin", "member", "viewer"]
GrantRole = Literal["admin", "member", "viewer"]
NUL_FREE_PATTERN = r"^[^\x00]*$"
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80, pattern=NUL_FREE_PATTERN)]
WorkspaceName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100, pattern=NUL_FREE_PATTERN)]
Description = Annotated[str, StringConstraints(max_length=500, pattern=NUL_FREE_PATTERN)]
T = TypeVar("T")
PERSISTED_TEXT_FIELDS = frozenset({"email", "name", "description", "kind", "role"})


def reject_persisted_text_nuls(data):
    if isinstance(data, dict):
        for field in PERSISTED_TEXT_FIELDS:
            value = data.get(field)
            if isinstance(value, str) and "\x00" in value:
                raise ValueError("Persisted text must not contain U+0000")
    return data


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    @model_validator(mode="before")
    @classmethod
    def postgres_text(cls, data):
        return reject_persisted_text_nuls(data)


class EmailInput(Input):
    email: EmailStr

    @field_validator("email", mode="before")
    @classmethod
    def normalize(cls, value):
        return value.strip().lower() if isinstance(value, str) else value


class RegisterInput(EmailInput):
    name: Name
    password: str = Field(min_length=10, max_length=128, repr=False)


class LoginInput(EmailInput):
    password: str = Field(min_length=1, max_length=128, repr=False)


class AccountInput(Input):
    name: Name


class WorkspaceInput(Input):
    name: WorkspaceName
    kind: Literal["client", "creator"]
    description: Description = ""


class WorkspaceUpdate(Input):
    name: WorkspaceName
    description: Description


class MemberInput(Input):
    role: Role


class InvitationInput(EmailInput):
    role: GrantRole


class TokenInput(Input):
    token: str = Field(min_length=32, max_length=256, repr=False)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    email: str
    name: str
    created_at: datetime


class WorkspaceOut(BaseModel):
    id: UUID
    name: str
    kind: Literal["client", "creator"]
    description: str
    role: Role
    member_count: int
    created_at: datetime


class MemberOut(BaseModel):
    id: UUID
    user_id: UUID
    email: str
    name: str
    role: Role
    joined_at: datetime


class InvitationOut(BaseModel):
    id: UUID
    email: str
    role: GrantRole
    status: Literal["pending", "accepted", "revoked", "expired", "declined"]
    expires_at: datetime
    created_at: datetime


class InvitationIssued(BaseModel):
    invitation: InvitationOut
    token: str


class InvitationPreview(BaseModel):
    workspace_name: str
    email_hint: str
    role: GrantRole
    status: Literal["pending", "accepted", "revoked", "expired", "declined"]
    expires_at: datetime


class Items(BaseModel, Generic[T]):
    items: list[T]


class Ok(BaseModel):
    ok: Literal[True] = True


class ErrorDetail(BaseModel):
    code: str
    message: str


class ErrorOut(BaseModel):
    error: ErrorDetail
