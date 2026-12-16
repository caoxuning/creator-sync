from datetime import date, datetime, timedelta, UTC
from typing import Annotated, Generic, Literal, TypeVar
from uuid import UUID

from copy import deepcopy
from pydantic import AwareDatetime, BaseModel, BeforeValidator, Field, PrivateAttr, StringConstraints, field_validator, model_validator

from app.catalog_schemas import Revision
from app.schemas import Input, NUL_FREE_PATTERN

Kind = Literal['person', 'equipment', 'venue']
Side = Literal['brand', 'creator']
State = Literal['confirmed', 'cancelled']
Name = Annotated[str, StringConstraints(min_length=1, max_length=100, pattern=NUL_FREE_PATTERN)]
Note = Annotated[str, StringConstraints(max_length=1000, pattern=NUL_FREE_PATTERN)]
Reason = Annotated[str, StringConstraints(min_length=1, max_length=1000, pattern=NUL_FREE_PATTERN)]
Tag = Annotated[str, StringConstraints(min_length=1, max_length=40, pattern=NUL_FREE_PATTERN)]
T = TypeVar('T')


def aware_datetime(value):
    parsed = datetime.fromisoformat(value) if isinstance(value, str) else value
    if not isinstance(parsed, datetime) or parsed.tzinfo is None or parsed.utcoffset() is None:
        raise ValueError('An aware ISO datetime is required')
    return value


Instant = Annotated[AwareDatetime, BeforeValidator(aware_datetime)]


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int


class SchedulingInput(Input):
    _original_input: dict = PrivateAttr(default_factory=dict)

    @model_validator(mode='wrap')
    @classmethod
    def remember_input(cls, value, handler):
        original = deepcopy(value) if isinstance(value, dict) else {}
        result = handler(value)
        result._original_input = original
        return result

    @property
    def original_input(self):
        return self._original_input


class ResourceCreate(SchedulingInput):
    request_id: UUID
    name: Name
    kind: Kind
    user_id: UUID | None = None
    skills: list[Tag] = Field(default_factory=list, max_length=20)
    notes: Note = ''

    @model_validator(mode='after')
    def valid(self):
        if not self.name.strip() or any(not t.strip() for t in self.skills) or len(set(self.skills)) != len(self.skills):
            raise ValueError('Nonblank name and distinct skills required')
        if (self.kind == 'person') != (self.user_id is not None):
            raise ValueError('Only person resources require a user')
        return self


class ResourcePatch(Input):
    version: Revision
    name: Name | None = None
    skills: list[Tag] | None = Field(default=None, max_length=20)
    notes: Note | None = None
    archived: bool | None = None

    @model_validator(mode='after')
    def valid(self):
        for key in self.model_fields_set - {'version'}:
            if getattr(self, key) is None:
                raise ValueError('Explicit null is not supported')
        if self.name is not None and not self.name.strip():
            raise ValueError('Name required')
        if self.skills is not None and (len(set(self.skills)) != len(self.skills) or any(not t.strip() for t in self.skills)):
            raise ValueError('Distinct nonblank skills required')
        return self


class ResourceRefInput(Input):
    id: UUID
    version: Revision


class Interval(SchedulingInput):
    starts_at: Instant
    ends_at: Instant

    @model_validator(mode='after')
    def interval(self):
        self.starts_at = self.starts_at.astimezone(UTC)
        self.ends_at = self.ends_at.astimezone(UTC)
        if self.ends_at <= self.starts_at:
            raise ValueError('Positive interval required')
        return self


class UnavailabilityCreate(Interval):
    request_id: UUID
    resource_version: Revision
    reason: Reason

    @model_validator(mode='after')
    def bounds(self):
        if self.ends_at - self.starts_at > timedelta(days=31) or not self.reason.strip():
            raise ValueError('Invalid unavailability')
        return self


class UnavailabilityCancel(Input):
    version: Revision
    resource_version: Revision


class BookingInterval(Interval):
    resources: list[ResourceRefInput] = Field(min_length=1, max_length=10)

    @model_validator(mode='after')
    def bounds(self):
        if self.ends_at - self.starts_at > timedelta(days=7) or len({r.id for r in self.resources}) != len(self.resources):
            raise ValueError('Invalid booking interval or resources')
        return self


class BookingCheck(BookingInterval):
    exclude_booking_id: UUID | None = None


class BookingFields(BookingInterval):
    title: Name
    notes: Note = ''
    project_version: Revision | None = None
    task_version: Revision | None = None

    @field_validator('title')
    @classmethod
    def title_required(cls, value):
        if not value.strip():
            raise ValueError('Title required')
        return value


class BookingCreate(BookingFields):
    request_id: UUID
    project_id: UUID | None = None
    task_id: UUID | None = None

    @model_validator(mode='after')
    def target(self):
        if self.task_id is not None and self.project_id is None:
            raise ValueError('Task requires project')
        if (self.project_id is None) != (self.project_version is None) or (self.task_id is None) != (self.task_version is None):
            raise ValueError('Target versions required only with target')
        return self


class BookingReschedule(BookingFields):
    version: Revision
    reason: Reason

    @field_validator('reason')
    @classmethod
    def reason_required(cls, value):
        if not value.strip():
            raise ValueError('Reason required')
        return value


class BookingCancel(Input):
    version: Revision
    reason: Reason
    _reason = field_validator('reason')(BookingReschedule.reason_required.__func__)


class ResourceOut(BaseModel):
    id: UUID
    kind: Kind
    user_id: UUID | None
    member_name: str | None
    name: str
    skills: list[str]
    notes: str
    archived: bool
    eligible: bool
    version: int
    created_at: datetime
    updated_at: datetime


class UnavailabilityOut(BaseModel):
    id: UUID
    resource_id: UUID
    starts_at: datetime
    ends_at: datetime
    reason: str
    cancelled: bool
    version: int
    can_manage: bool
    created_at: datetime
    updated_at: datetime


class TargetProjectOut(BaseModel):
    id: UUID
    title: str
    version: int
    due_date: date


class TargetTaskOut(TargetProjectOut):
    status: str


class BookingEventOut(BaseModel):
    id: UUID
    action: Literal['rescheduled', 'cancelled']
    actor_name: str
    note: str
    before: dict
    after: dict
    created_at: datetime


class BookingOut(BaseModel):
    id: UUID
    title: str
    starts_at: datetime
    ends_at: datetime
    state: State
    resources: list[ResourceOut]
    project: TargetProjectOut | None
    task: TargetTaskOut | None
    notes: str
    version: int
    events: list[BookingEventOut]
    warnings: list[str]
    can_manage: bool
    created_at: datetime
    updated_at: datetime


class ConflictOut(BaseModel):
    resource_id: UUID
    kind: Literal['booking', 'unavailability']
    id: UUID
    title: str
    starts_at: datetime
    ends_at: datetime


class CheckOut(BaseModel):
    available: bool
    conflicts: list[ConflictOut]
