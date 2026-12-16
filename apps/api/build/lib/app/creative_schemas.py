import json
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from app.brand_schemas import Name, Text
from app.catalog_schemas import Revision
from app.cooperation_schemas import SharedMedia
from app.schemas import Input, NUL_FREE_PATTERN

ShortText = Annotated[str, StringConstraints(max_length=2000, pattern=NUL_FREE_PATTERN)]
CreativeVersion = Annotated[int, Field(strict=True, ge=0)]


class CreativeSection(Input):
    model_config = ConfigDict(serialize_by_alias=True)

    id: UUID
    title: Name
    copy_text: Text = Field(alias='copy')
    voiceover: ShortText


class CreativeShot(Input):
    id: UUID
    title: Name
    visual: ShortText
    voiceover: ShortText
    duration_seconds: Annotated[int, Field(strict=True, ge=1, le=600)]
    section_id: UUID | None
    media_ids: list[UUID] = Field(max_length=10)

    @field_validator('media_ids')
    @classmethod
    def unique_media(cls, value):
        if len(value) != len(set(value)):
            raise ValueError('Images must be unique')
        return value


class CreativeContent(Input):
    title: Name
    concept: Text
    sections: list[CreativeSection] = Field(max_length=30)
    shots: list[CreativeShot] = Field(max_length=60)

    @model_validator(mode='after')
    def references_and_size(self):
        ids = [item.id for item in [*self.sections, *self.shots]]
        if len(set(ids)) != len(ids):
            raise ValueError('Creative item IDs must be globally unique')
        sections = {item.id for item in self.sections}
        if any(shot.section_id is not None and shot.section_id not in sections for shot in self.shots):
            raise ValueError('Section reference must exist')
        if len(json.dumps(self.model_dump(mode='json', by_alias=True), ensure_ascii=False, separators=(',', ':')).encode('utf-8')) > 128 * 1024:
            raise ValueError('Creative content exceeds 128 KiB')
        return self


class CreativeCommand(Input):
    version: CreativeVersion
    project_version: Revision


class CreativeDraftInput(CreativeCommand):
    source_version: Revision
    content: CreativeContent


class CreativeSubmitInput(CreativeCommand):
    source_version: Revision
    request_id: UUID


class CreativeReviewInput(CreativeCommand):
    decision: Literal['confirmed', 'changes_requested']
    note: ShortText

    @model_validator(mode='after')
    def revision_note(self):
        if self.decision == 'changes_requested' and not self.note.strip():
            raise ValueError('A revision note is required')
        return self


class TaskLink(Input):
    revision_id: UUID
    item_id: UUID
    task_id: UUID


class CreativeLinkInput(CreativeCommand, TaskLink):
    pass


class CreativeTaskOut(BaseModel):
    id: UUID
    title: str
    status: str


class CreativeRevisionOut(BaseModel):
    id: UUID
    sequence: int
    content: CreativeContent
    source_version: int
    status: Literal['pending', 'confirmed', 'changes_requested', 'superseded']
    review_note: str
    reviewed_at: datetime | None
    created_at: datetime


class CreativeWorkspace(BaseModel):
    project_id: UUID
    cooperation_id: UUID
    version: int
    project_version: int
    source_version: int
    draft_source_version: int | None
    draft: CreativeContent | None
    revisions: list[CreativeRevisionOut]
    confirmed_revision_id: UUID | None
    task_links: list[TaskLink]
    tasks: list[CreativeTaskOut]
    references: list[SharedMedia]
    can_edit: bool
    can_submit: bool
    can_review: bool
    can_link: bool
    locked: bool
