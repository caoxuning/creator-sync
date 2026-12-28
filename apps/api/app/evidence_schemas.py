from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class EvidenceItem(BaseModel):
    id: str
    kind: Literal['text', 'image']
    title: str
    text: str
    source_version: int
    media_id: UUID | None
    media_kind: Literal['shared', 'upload'] | None
    score: float
    lexical_score: float = 0.0
    vector_score: float | None = None
    estimated_tokens: int = 0
    selection_reason: Literal['baseline', 'requirement_coverage', 'relevance'] = 'baseline'
    merged_ids: list[str] = Field(default_factory=list)
    duplicate_count: int = 0


class TaskEvidence(BaseModel):
    project_id: UUID
    task_id: UUID
    source_version: int
    source_fingerprint: str
    mode: Literal['lexical_baseline', 'hybrid'] = 'lexical_baseline'
    requested_mode: Literal['lexical_baseline', 'hybrid'] = 'lexical_baseline'
    fallback_reason: Literal['embedding_unavailable', 'index_unavailable', 'source_updated'] | None = None
    items: list[EvidenceItem]
    total: int
    duplicates_merged: int = 0
    token_budget: int = 64000
    used_tokens: int = 0
