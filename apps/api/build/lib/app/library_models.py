from datetime import datetime
from uuid import UUID as PyUUID
from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, Integer, String, Text, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.models import Base, Identity, Revision


class LibraryPolicy:
    title: Mapped[str] = mapped_column(String(120))
    category: Mapped[str] = mapped_column(String(24))
    tags: Mapped[list] = mapped_column(JSONB)
    usage_scope: Mapped[str] = mapped_column(Text)
    allowed_channels: Mapped[list] = mapped_column(JSONB)
    policy_hash: Mapped[str] = mapped_column(String(64))


class LibraryAsset(Identity, Revision, LibraryPolicy, Base):
    __tablename__ = 'library_assets'
    __table_args__ = (
        UniqueConstraint('workspace_id', 'submission_id', name='uq_library_asset_source'),
        UniqueConstraint('workspace_id', 'request_id', name='uq_library_asset_request'),
        UniqueConstraint('workspace_id', 'id', name='uq_library_asset_scope'),
        CheckConstraint("version > 0 AND sequence > 0 AND content_type IN ('image','detail_page') AND jsonb_typeof(manifest) = 'array' AND jsonb_array_length(manifest) <= 20", name='library_asset_source_limits'),
    )
    workspace_id: Mapped[PyUUID] = mapped_column(ForeignKey('workspaces.id'))
    submission_id: Mapped[PyUUID] = mapped_column(ForeignKey('brand_submissions.id'))
    request_id: Mapped[PyUUID] = mapped_column(UUID(as_uuid=True))
    request_payload: Mapped[dict] = mapped_column(JSONB)
    created_by: Mapped[PyUUID] = mapped_column(ForeignKey('users.id'))
    source_project_id: Mapped[PyUUID] = mapped_column(ForeignKey('brand_projects.id'))
    source_task_id: Mapped[PyUUID] = mapped_column(ForeignKey('brand_tasks.id'))
    brand_id: Mapped[PyUUID] = mapped_column(ForeignKey('catalog_brands.id'))
    product_id: Mapped[PyUUID | None] = mapped_column(ForeignKey('catalog_products.id'))
    sequence: Mapped[int] = mapped_column(Integer)
    accepted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    content_type: Mapped[str] = mapped_column(String(24))
    manifest: Mapped[list] = mapped_column(JSONB)
    artifact_digest: Mapped[str | None] = mapped_column(String(64))
    archived: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text('false'))


class LibraryAssetRevision(Identity, LibraryPolicy, Base):
    __tablename__ = 'library_asset_revisions'
    __table_args__ = (
        UniqueConstraint('workspace_id', 'asset_id', 'version', name='uq_library_revision_version'),
        ForeignKeyConstraint(['workspace_id', 'asset_id'], ['library_assets.workspace_id', 'library_assets.id']),
        CheckConstraint('version > 0', name='library_revision_version'),
    )
    workspace_id: Mapped[PyUUID] = mapped_column(ForeignKey('workspaces.id'))
    asset_id: Mapped[PyUUID] = mapped_column(UUID(as_uuid=True))
    version: Mapped[int] = mapped_column(Integer)
    actor_id: Mapped[PyUUID] = mapped_column(ForeignKey('users.id'))


class LibraryReuse(Identity, Revision, Base):
    __tablename__ = 'library_reuses'
    __table_args__ = (
        UniqueConstraint('workspace_id', 'request_id', name='uq_library_reuse_request'),
        ForeignKeyConstraint(['workspace_id', 'asset_id'], ['library_assets.workspace_id', 'library_assets.id']),
        ForeignKeyConstraint(['workspace_id', 'asset_id', 'policy_version'], ['library_asset_revisions.workspace_id', 'library_asset_revisions.asset_id', 'library_asset_revisions.version']),
        Index('uq_library_reuse_active', 'workspace_id', 'asset_id', 'target_kind', 'target_id', 'target_scope_hash', 'policy_hash', unique=True, postgresql_where=text("status IN ('pending','approved')")),
        CheckConstraint("version > 0 AND policy_version > 0 AND target_kind IN ('plan_item','project') AND status IN ('pending','approved','rejected','cancelled') AND char_length(purpose) BETWEEN 1 AND 1000", name='library_reuse_limits'),
    )
    workspace_id: Mapped[PyUUID] = mapped_column(ForeignKey('workspaces.id'))
    asset_id: Mapped[PyUUID] = mapped_column(UUID(as_uuid=True))
    request_id: Mapped[PyUUID] = mapped_column(UUID(as_uuid=True))
    request_payload: Mapped[dict] = mapped_column(JSONB)
    created_by: Mapped[PyUUID] = mapped_column(ForeignKey('users.id'))
    target_kind: Mapped[str] = mapped_column(String(24))
    target_id: Mapped[PyUUID] = mapped_column(UUID(as_uuid=True))
    target_snapshot: Mapped[dict] = mapped_column(JSONB)
    target_scope_hash: Mapped[str] = mapped_column(String(64))
    policy_version: Mapped[int] = mapped_column(Integer)
    policy_hash: Mapped[str] = mapped_column(String(64))
    policy_snapshot: Mapped[dict] = mapped_column(JSONB)
    channel: Mapped[str] = mapped_column(String(24))
    purpose: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default='pending', server_default='pending')
    decision_reason: Mapped[str] = mapped_column(Text, default='', server_default='')
    decided_by: Mapped[PyUUID | None] = mapped_column(ForeignKey('users.id'))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
