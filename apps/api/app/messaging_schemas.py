from datetime import datetime
from typing import Generic, Literal, TypeVar
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator

MessagingSourceKind = Literal['cooperation', 'consultation', 'creator_invitation']
MessagingStatus = Literal['active', 'closed']
T = TypeVar('T')


class MessagingInput(BaseModel):
    model_config = ConfigDict(extra='forbid')


class MessagingCreate(MessagingInput):
    source_kind: MessagingSourceKind
    source_id: UUID


class MessagingStatusInput(MessagingInput):
    version: StrictInt = Field(ge=1)
    status: MessagingStatus


class MessagingParticipantsInput(MessagingInput):
    version: StrictInt = Field(ge=1)
    membership_ids: list[UUID] = Field(max_length=100)


class MessagingSend(MessagingInput):
    request_id: UUID
    text: str = Field(strict=True, max_length=4000)

    @field_validator('text')
    @classmethod
    def no_nul(cls, value):
        if '\0' in value:
            raise ValueError('NUL is not valid message text')
        return value


class MessagingRead(MessagingInput):
    up_to_sequence: StrictInt = Field(ge=0, le=10000)


class MessagingPage(BaseModel, Generic[T]):
    items: list[T]
    total: int


class MessagingSourceOut(BaseModel):
    id: UUID
    kind: MessagingSourceKind
    title: str
    other_workspace_name: str
    existing_conversation_id: UUID | None


class MessagingConversationOut(BaseModel):
    id: UUID
    version: int
    title: str
    source_kind: MessagingSourceKind
    source_id: UUID
    source_href: str | None
    other_workspace_name: str
    status: MessagingStatus
    last_sequence: int
    unread_count: int
    can_send: bool
    can_manage: bool
    created_at: datetime
    updated_at: datetime


class MessagingParticipantOut(BaseModel):
    membership_id: UUID
    workspace_id: UUID
    user_id: UUID
    name: str
    role: str
    automatic: bool


class MessagingParticipantPage(BaseModel):
    items: list[MessagingParticipantOut]
    eligible: list[MessagingParticipantOut]
    version: int


class MessagingAttachmentOut(BaseModel):
    filename: str
    mime_type: str
    size: int
    width: int | None
    height: int | None
    content_url: str
    preview_url: str | None


class MessagingMessageOut(BaseModel):
    id: UUID
    conversation_id: UUID
    sequence: int
    sender_workspace_id: UUID
    sender_user_id: UUID
    sender_name: str
    text: str
    attachment: MessagingAttachmentOut | None
    created_at: datetime


class MessagingMessagesPage(BaseModel):
    items: list[MessagingMessageOut]
    has_more: bool
    last_sequence: int


class MessagingCursorOut(BaseModel):
    conversation_id: UUID
    read_sequence: int
    unread_count: int


class MessagingUnreadOut(BaseModel):
    unread_count: int
    conversation_count: int
