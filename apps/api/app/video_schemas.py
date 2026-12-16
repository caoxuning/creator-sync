from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field
from app.brand_schemas import VersionInput
from app.schemas import NUL_FREE_PATTERN


class VideoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    filename: str
    duration_ms: int
    size: int


class VideoSubmit(VersionInput):
    video_id: UUID
    note: str = Field(default='', max_length=4000, pattern=NUL_FREE_PATTERN)


class VideoPage(BaseModel):
    items: list[VideoOut]
    total: int


class ReviewVideoOut(BaseModel):
    id: UUID
    name: str
    duration_ms: int
