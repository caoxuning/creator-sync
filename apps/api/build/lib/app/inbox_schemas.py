from datetime import date, datetime
from typing import Literal
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, field_validator

InboxCategory = Literal['cooperation', 'delivery', 'change', 'schedule', 'library']
InboxTodoCategory = Literal['task', 'review', 'quotation', 'change', 'reuse', 'booking']


class InboxNotificationOut(BaseModel):
    id: UUID
    category: InboxCategory
    title: str
    resource_title: str
    source_href: str
    actor_name: str | None
    occurred_at: datetime
    read: bool


class InboxUnreadOut(BaseModel):
    unread_count: int
    as_of: datetime
    window_start: datetime


class InboxNotificationPage(InboxUnreadOut):
    items: list[InboxNotificationOut]
    total: int


class InboxReadInput(BaseModel):
    model_config = ConfigDict(extra='forbid')
    event_ids: list[UUID] = Field(min_length=1, max_length=100)

    @field_validator('event_ids')
    @classmethod
    def unique(cls, value):
        if len(value) != len(set(value)):
            raise ValueError('Duplicate event IDs')
        return value


class InboxReadOut(BaseModel):
    event_ids: list[UUID]
    read: Literal[True] = True


class InboxTodoOut(BaseModel):
    id: str
    category: InboxTodoCategory
    title: str
    resource_title: str
    source_href: str
    status_label: str
    priority: Literal['overdue', 'today', 'upcoming', 'normal']
    due_date: date | None
    starts_at: datetime | None
    due_label: str | None


class InboxTodoCounts(BaseModel):
    total: int
    overdue: int
    today: int
    upcoming: int


class InboxTodoPage(BaseModel):
    items: list[InboxTodoOut]
    total: int
    counts: InboxTodoCounts
    evaluated_at: datetime
