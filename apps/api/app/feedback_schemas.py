from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator, model_serializer

from app.catalog_schemas import Revision
from app.schemas import Input, NUL_FREE_PATTERN

Side = Literal['brand', 'creator']
Status = Literal['open', 'addressed', 'resolved']
Note = Annotated[str, StringConstraints(max_length=2000, pattern=NUL_FREE_PATTERN)]
Coordinate = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]


class ImageTarget(Input):
    kind: Literal['image']
    resource_id: UUID
    x: Coordinate
    y: Coordinate
    width: Coordinate
    height: Coordinate

    @field_validator('x', 'y', 'width', 'height', mode='before')
    @classmethod
    def numeric_only(cls, value):
        if type(value) not in (int, float):
            raise ValueError('Coordinates must be finite numbers')
        return value

    @model_validator(mode='after')
    def bounds(self):
        if self.width <= 0 or self.height <= 0 or self.x + self.width > 1 or self.y + self.height > 1:
            raise ValueError('Rectangle must lie inside the image')
        return self


class BlockTarget(Input):
    kind: Literal['block']
    block_id: UUID


class VideoTarget(Input):
    kind: Literal['video']
    resource_id: UUID
    timestamp_ms: Annotated[int, Field(strict=True, ge=0, le=60000)]


FeedbackTarget = Annotated[ImageTarget | BlockTarget | VideoTarget, Field(discriminator='kind')]


class FeedbackCreate(Input):
    task_version: Revision
    project_version: Revision
    request_id: UUID
    target: FeedbackTarget
    comment: Annotated[str, StringConstraints(min_length=1, max_length=2000, pattern=NUL_FREE_PATTERN)]

    @field_validator('comment')
    @classmethod
    def nonblank(cls, value):
        if not value.strip():
            raise ValueError('Comment is required')
        return value


class FeedbackStatus(Input):
    task_version: Revision
    project_version: Revision
    version: Revision
    status: Status
    note: Note = ''

    @model_validator(mode='after')
    def addressed_note(self):
        if self.status == 'addressed' and not self.note.strip():
            raise ValueError('Addressing feedback requires a note')
        return self


class ReviewImageOut(BaseModel):
    id: UUID
    name: str
    mime_type: str
    width: int
    height: int


class ReviewBlockOut(BaseModel):
    id: UUID
    type: Literal['heading', 'text', 'image', 'parameters']
    summary: Annotated[str, Field(max_length=240)]


class FeedbackEventOut(BaseModel):
    id: UUID
    actor_name: str
    side: Side
    from_status: Status
    to_status: Status
    note: str
    created_at: datetime


class FeedbackOut(BaseModel):
    id: UUID
    submission_id: UUID
    target: FeedbackTarget
    comment: str
    status: Status
    version: int
    author_name: str
    author_side: Side
    created_at: datetime
    updated_at: datetime
    events: list[FeedbackEventOut] = Field(max_length=50)
    can_address: bool
    can_resolve: bool
    can_reopen: bool


class FeedbackWorkspace(BaseModel):
    task_version: int
    project_version: int
    submission_id: UUID
    submission_sequence: int
    decision: Literal['pending', 'accepted', 'changes_requested']
    can_write: bool
    side: Side
    images: list[ReviewImageOut]
    blocks: list[ReviewBlockOut]
    # Optional on the wire for unchanged image/page clients.
    videos: list['ReviewVideoOut'] = Field(default_factory=list)
    items: list[FeedbackOut] = Field(max_length=500)

    @model_serializer(mode='wrap')
    def preserve_image_page_shape(self, handler):
        result = handler(self)
        if not self.videos:
            result.pop('videos', None)
        return result


from app.video_schemas import ReviewVideoOut
FeedbackWorkspace.model_rebuild()
