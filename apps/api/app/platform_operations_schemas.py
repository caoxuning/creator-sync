from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel


SecurityAction = Literal[
    'platform.administrator.grant', 'platform.administrator.revoke', 'platform.account.status',
    'platform.content.restriction', 'platform.complaint.action',
]
SecurityEffect = Literal[
    'granted', 'revoked', 'suspended', 'restored', 'restricted', 'reviewing', 'resolved', 'rejected',
]


class PlatformSecurityEventItem(BaseModel):
    id: UUID
    created_at: AwareDatetime
    action: SecurityAction
    effect: SecurityEffect
    actor_id: UUID | None
    target_id: UUID
    operation_id: UUID | None


class PlatformSecurityEventPage(BaseModel):
    items: list[PlatformSecurityEventItem]
    total: int
    retention_days: int


class PlatformCleanupItem(BaseModel):
    id: UUID
    created_at: AwareDatetime
    attempts: int
    error_code: Literal['storage_unavailable', 'unclassified'] | None


class PlatformCleanupPage(BaseModel):
    items: list[PlatformCleanupItem]
    total: int
    pending: int
    failed: int


class PlatformUsageUsers(BaseModel):
    total: int
    suspended: int


class PlatformUsageWorkspaces(BaseModel):
    total: int
    client: int
    creator: int


class PlatformUsageListings(BaseModel):
    total: int
    draft: int
    published: int
    work: int
    service: int
    demand: int


class PlatformUsageSource(BaseModel):
    source: Literal['catalog', 'production', 'marketplace', 'finance_receipts', 'message_attachments']
    records: int
    bytes: int


class PlatformUsageFiles(BaseModel):
    records: int
    bytes: int
    sources: list[PlatformUsageSource]


class PlatformUsageAiEmbedding(BaseModel):
    runs: int
    succeeded: int
    failed: int
    total_latency_ms: int


class PlatformUsageAiGeneration(BaseModel):
    requests: int
    succeeded: int
    failed: int
    pending: int
    total_latency_ms: int
    prompt_tokens: int
    completion_tokens: int


class PlatformUsageAi(BaseModel):
    embedding: PlatformUsageAiEmbedding
    generation: PlatformUsageAiGeneration


class PlatformUsage(BaseModel):
    captured_at: AwareDatetime
    users: PlatformUsageUsers
    workspaces: PlatformUsageWorkspaces
    listings: PlatformUsageListings
    files: PlatformUsageFiles
    ai: PlatformUsageAi
