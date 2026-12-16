from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class EvidenceItem(BaseModel):
    id: str
    kind: Literal['text', 'image']
    title: str
    text: str
    source_version: int
    media_id: UUID | None
    media_kind: Literal['shared', 'upload'] | None
    score: float


class TaskEvidence(BaseModel):
    project_id: UUID
    task_id: UUID
    source_version: int
    source_fingerprint: str
    mode: Literal['lexical_baseline'] = 'lexical_baseline'
    items: list[EvidenceItem]
    total: int
