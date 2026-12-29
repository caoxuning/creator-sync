import json
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator

from app.catalog_schemas import Revision
from app.schemas import Input, NUL_FREE_PATTERN

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120, pattern=NUL_FREE_PATTERN)]
Text = Annotated[str, StringConstraints(max_length=4000, pattern=NUL_FREE_PATTERN)]


class HeadingBlock(Input):
    id: UUID
    type: Literal['heading']
    text: Title
    level: Literal[2, 3]

    @field_validator('level', mode='before')
    @classmethod
    def strict_level(cls, value):
        if type(value) is not int:
            raise ValueError('Heading level must be an integer')
        return value


class TextBlock(Input):
    id: UUID
    type: Literal['text']
    text: Text


class ImageBlock(Input):
    id: UUID
    type: Literal['image']
    kind: Literal['shared', 'upload']
    media_id: UUID
    alt: Annotated[str, StringConstraints(max_length=200, pattern=NUL_FREE_PATTERN)]
    caption: Annotated[str, StringConstraints(max_length=500, pattern=NUL_FREE_PATTERN)]


class ParameterRow(Input):
    key: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80, pattern=NUL_FREE_PATTERN)]
    value: Annotated[str, StringConstraints(max_length=300, pattern=NUL_FREE_PATTERN)]
    unit: Annotated[str, StringConstraints(max_length=30, pattern=NUL_FREE_PATTERN)]


class ParametersBlock(Input):
    id: UUID
    type: Literal['parameters']
    rows: list[ParameterRow] = Field(max_length=30)


PageBlock = Annotated[HeadingBlock | TextBlock | ImageBlock | ParametersBlock, Field(discriminator='type')]


class PageContent(Input):
    title: Title
    blocks: list[PageBlock] = Field(max_length=80)

    @model_validator(mode='after')
    def unique_ids_and_limits(self):
        if len({block.id for block in self.blocks}) != len(self.blocks):
            raise ValueError('Block IDs must be globally unique')
        if sum(block.type == 'image' for block in self.blocks) > 20:
            raise ValueError('At most 20 image blocks')
        if len(json.dumps(self.model_dump(mode='json'), ensure_ascii=False, separators=(',', ':')).encode('utf-8')) > 128 * 1024:
            raise ValueError('Page content exceeds 128 KiB')
        return self


class PageCommand(Input):
    version: Annotated[int, Field(strict=True, ge=0)]
    task_version: Revision
    project_version: Revision
    source_version: Revision


class PageDraftInput(PageCommand):
    content: PageContent


class PageSnapshotInput(PageCommand):
    request_id: UUID


class PageArtifactSubmitInput(PageCommand):
    request_id: UUID
    note: Text = ''

class BlockGenerationInput(PageCommand):
    request_id: UUID
    instruction: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000, pattern=NUL_FREE_PATTERN)]
    block: PageBlock


class BlockGenerationOut(BaseModel):
    request_id: UUID
    block: PageBlock


class PageManifestItem(BaseModel):
    kind: Literal['shared', 'upload']
    id: UUID
    name: str
    mime_type: str
    size: int
    sha256: str


class ArtifactImageOut(PageManifestItem):
    pass


class PageArtifactOut(BaseModel):
    id: UUID
    kind: Literal['detail_page'] = 'detail_page'
    title: str
    version_id: UUID
    version_sequence: int
    source_version: int
    content: PageContent
    manifest: list[ArtifactImageOut]
    content_sha256: str
    created_at: datetime


class PageVersionOut(BaseModel):
    id: UUID
    sequence: int
    content: PageContent
    source_version: int
    manifest: list[PageManifestItem]
    created_at: datetime


class PageWorkspace(BaseModel):
    project_id: UUID
    task_id: UUID
    cooperation_id: UUID
    version: int
    task_version: int
    project_version: int
    source_version: int
    draft_source_version: int | None
    draft: PageContent | None
    versions: list[PageVersionOut]
    can_edit: bool
    can_snapshot: bool
    can_submit: bool
    locked: bool
    evidence_closed: bool


class PageImageOut(BaseModel):
    id: UUID
    kind: Literal['shared', 'upload']
    filename: str
    width: int
    height: int
    mime_type: str


class PageImagePage(BaseModel):
    items: list[PageImageOut]
    total: int
