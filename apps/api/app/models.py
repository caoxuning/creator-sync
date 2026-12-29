import uuid
from datetime import UTC, date, datetime

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, ForeignKeyConstraint, Index, Integer, REAL, String, Text, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def now() -> datetime:
    return datetime.now(UTC)


class Base(DeclarativeBase):
    pass


class Identity:
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, server_default=func.now())


class User(Identity, Base):
    __tablename__ = "users"
    __table_args__ = (CheckConstraint("char_length(name) BETWEEN 1 AND 80", name="user_name_length"),)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(String(80))
    password_hash: Mapped[str] = mapped_column(String(512))


class SessionToken(Identity, Base):
    __tablename__ = "sessions"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Workspace(Identity, Base):
    __tablename__ = "workspaces"
    __table_args__ = (
        CheckConstraint("kind IN ('client', 'creator')", name="workspace_kind"),
        CheckConstraint("char_length(name) BETWEEN 1 AND 100", name="workspace_name_length"),
        CheckConstraint("char_length(description) <= 500", name="workspace_description_length"),
    )
    name: Mapped[str] = mapped_column(String(100))
    kind: Mapped[str] = mapped_column(String(16))
    description: Mapped[str] = mapped_column(Text, default="", server_default="")


class Membership(Identity, Base):
    __tablename__ = "memberships"
    __table_args__ = (
        UniqueConstraint("workspace_id", "user_id", name="uq_membership_user"),
        UniqueConstraint("workspace_id", "id", name="uq_inbox_membership_scope"),
        CheckConstraint("role IN ('owner', 'admin', 'member', 'viewer')", name="membership_role"),
        Index("uq_workspace_owner", "workspace_id", unique=True, postgresql_where=text("role = 'owner'")),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(16))


class Invitation(Identity, Base):
    __tablename__ = "invitations"
    __table_args__ = (
        CheckConstraint("role IN ('admin', 'member', 'viewer')", name="invitation_role"),
        CheckConstraint("status IN ('pending', 'accepted', 'revoked', 'expired', 'declined')", name="invitation_status"),
        CheckConstraint("inviter_role IN ('owner', 'admin')", name="invitation_inviter_role"),
        Index("uq_pending_invitation", "workspace_id", "email", unique=True, postgresql_where=text("status = 'pending'")),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), index=True)
    inviter_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    inviter_membership_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    inviter_role: Mapped[str] = mapped_column(String(16))
    email: Mapped[str] = mapped_column(String(254))
    role: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16), default="pending", server_default="pending")
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class AuditEvent(Identity, Base):
    __tablename__ = "audit_events"
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    workspace_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("workspaces.id", ondelete="SET NULL"), index=True)
    action: Mapped[str] = mapped_column(String(64))
    details: Mapped[dict] = mapped_column(JSONB, default=dict)


class Revision:
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, server_default=func.now())


class Brand(Identity, Revision, Base):
    __tablename__ = "catalog_brands"
    __table_args__ = (
        UniqueConstraint("workspace_id", "name_key", name="uq_catalog_brand_name"),
        UniqueConstraint("workspace_id", "id", name="uq_catalog_brand_scope"),
        CheckConstraint("char_length(name) BETWEEN 1 AND 100 AND char_length(description) <= 2000 AND char_length(guidelines) <= 4000 AND version > 0", name="catalog_brand_limits"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    name_key: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    guidelines: Mapped[str] = mapped_column(Text, default="", server_default="")
    archived: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))


class Category(Identity, Base):
    __tablename__ = "catalog_categories"
    __table_args__ = (
        UniqueConstraint("workspace_id", "name_key", name="uq_catalog_category_name"),
        UniqueConstraint("workspace_id", "id", name="uq_catalog_category_scope"),
        CheckConstraint("char_length(name) BETWEEN 1 AND 100", name="catalog_category_limits"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    name_key: Mapped[str] = mapped_column(Text)


class Product(Identity, Revision, Base):
    __tablename__ = "catalog_products"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id"], ["catalog_brands.workspace_id", "catalog_brands.id"]),
        ForeignKeyConstraint(["workspace_id", "category_id"], ["catalog_categories.workspace_id", "catalog_categories.id"]),
        UniqueConstraint("workspace_id", "brand_id", "id", name="uq_catalog_product_scope"),
        CheckConstraint("char_length(name) BETWEEN 1 AND 100 AND char_length(description) <= 2000 AND version > 0", name="catalog_product_limits"),
        Index("ix_catalog_products_listing", "workspace_id", "archived", "created_at", "id"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    category_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    archived: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))


class Sku(Identity, Revision, Base):
    __tablename__ = "catalog_skus"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id", "product_id"], ["catalog_products.workspace_id", "catalog_products.brand_id", "catalog_products.id"]),
        UniqueConstraint("product_id", "code", name="uq_catalog_sku_code"),
        UniqueConstraint("workspace_id", "brand_id", "product_id", "id", name="uq_catalog_sku_scope"),
        CheckConstraint("char_length(name) BETWEEN 1 AND 100 AND char_length(code) BETWEEN 1 AND 64 AND version > 0 AND jsonb_typeof(parameters) = 'array' AND jsonb_array_length(parameters) <= 30", name="catalog_sku_limits"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), index=True)
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    product_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    code: Mapped[str] = mapped_column(String(64))
    name: Mapped[str] = mapped_column(String(100))
    parameters: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))


class Media(Identity, Base):
    __tablename__ = "catalog_media"
    __table_args__ = (
        CheckConstraint("version > 0", name="catalog_media_version"),
        UniqueConstraint("workspace_id", "brand_id", "id", name="uq_catalog_media_plan_scope"),
        ForeignKeyConstraint(["workspace_id", "brand_id"], ["catalog_brands.workspace_id", "catalog_brands.id"]),
        ForeignKeyConstraint(["workspace_id", "brand_id", "product_id"], ["catalog_products.workspace_id", "catalog_products.brand_id", "catalog_products.id"]),
        ForeignKeyConstraint(["workspace_id", "brand_id", "product_id", "sku_id"], ["catalog_skus.workspace_id", "catalog_skus.brand_id", "catalog_skus.product_id", "catalog_skus.id"]),
        CheckConstraint("sku_id IS NULL OR product_id IS NOT NULL", name="catalog_media_parent"),
        CheckConstraint("mime_type IN ('image/jpeg', 'image/png', 'image/webp') AND size > 0 AND size <= 10485760 AND width > 0 AND height > 0 AND width::bigint * height <= 12000000", name="catalog_media_limits"),
        Index("ix_catalog_media_scope", "workspace_id", "brand_id", "product_id", "sku_id"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    product_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    sku_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    uploaded_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    effective: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    filename: Mapped[str] = mapped_column(String(255))
    storage_key: Mapped[str] = mapped_column(String(64), unique=True)
    mime_type: Mapped[str] = mapped_column(String(32))
    size: Mapped[int] = mapped_column(Integer)
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)


class ContentPlan(Identity, Revision, Base):
    __tablename__ = "content_plans"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id"], ["catalog_brands.workspace_id", "catalog_brands.id"]),
        UniqueConstraint("workspace_id", "brand_id", "id", name="uq_content_plan_scope"),
        CheckConstraint("char_length(btrim(name)) BETWEEN 1 AND 120 AND char_length(description) <= 2000 AND version > 0", name="content_plan_limits"),
        CheckConstraint("status IN ('draft', 'active', 'archived')", name="content_plan_status"),
        CheckConstraint("end_date >= start_date AND end_date - start_date <= 365", name="content_plan_period"),
        Index("ix_content_plans_listing", "workspace_id", "status", "created_at", "id"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(16), default="draft", server_default="draft")


class ContentPlanItem(Identity, Revision, Base):
    __tablename__ = "content_plan_items"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id", "plan_id"], ["content_plans.workspace_id", "content_plans.brand_id", "content_plans.id"], ondelete="CASCADE"),
        ForeignKeyConstraint(["workspace_id", "brand_id", "product_id"], ["catalog_products.workspace_id", "catalog_products.brand_id", "catalog_products.id"]),
        ForeignKeyConstraint(["workspace_id", "brand_id", "product_id", "sku_id"], ["catalog_skus.workspace_id", "catalog_skus.brand_id", "catalog_skus.product_id", "catalog_skus.id"]),
        UniqueConstraint("workspace_id", "brand_id", "plan_id", "id", name="uq_content_plan_item_scope"),
        UniqueConstraint("workspace_id", "brand_id", "id", name="uq_content_plan_item_brief_scope"),
        CheckConstraint("sku_id IS NULL OR product_id IS NOT NULL", name="content_plan_item_parent"),
        CheckConstraint("char_length(btrim(title)) BETWEEN 1 AND 120 AND quantity BETWEEN 1 AND 999 AND char_length(specification) <= 1000 AND char_length(purpose) <= 1000 AND version > 0", name="content_plan_item_limits"),
        CheckConstraint("status IN ('planned', 'cancelled')", name="content_plan_item_status"),
        CheckConstraint("channel IN ('xiaohongshu', 'wechat_video', 'taobao', 'douyin', 'website', 'other')", name="content_plan_item_channel"),
        CheckConstraint("content_type IN ('image', 'detail_page', 'short_video', 'article')", name="content_plan_item_type"),
        Index("ix_content_plan_items_calendar", "workspace_id", "due_date", "created_at", "id"),
        Index("ix_content_plan_items_plan", "plan_id", "due_date", "created_at", "id"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    plan_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    title: Mapped[str] = mapped_column(String(120))
    product_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    sku_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    channel: Mapped[str] = mapped_column(String(24))
    content_type: Mapped[str] = mapped_column(String(24))
    quantity: Mapped[int] = mapped_column(Integer)
    specification: Mapped[str] = mapped_column(Text, default="", server_default="")
    purpose: Mapped[str] = mapped_column(Text, default="", server_default="")
    due_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(16), default="planned", server_default="planned")


class ContentPlanItemMedia(Base):
    __tablename__ = "content_plan_item_media"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id", "plan_id", "item_id"], ["content_plan_items.workspace_id", "content_plan_items.brand_id", "content_plan_items.plan_id", "content_plan_items.id"], ondelete="CASCADE"),
        ForeignKeyConstraint(["workspace_id", "brand_id", "media_id"], ["catalog_media.workspace_id", "catalog_media.brand_id", "catalog_media.id"]),
        UniqueConstraint("item_id", "position", name="uq_content_plan_media_position"),
        CheckConstraint("position BETWEEN 0 AND 9", name="content_plan_media_position"),
        Index("ix_content_plan_media_source", "media_id"),
    )
    item_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    media_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    workspace_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    plan_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    position: Mapped[int] = mapped_column(Integer)


class BrandPartner(Identity, Revision, Base):
    __tablename__ = "brand_partners"
    __table_args__ = (
        UniqueConstraint("workspace_id", "id", name="uq_brand_partner_scope"),
        CheckConstraint("kind IN ('person', 'team') AND version > 0 AND char_length(btrim(name)) BETWEEN 1 AND 120 AND char_length(specialty) <= 4000 AND char_length(contact) <= 500 AND char_length(notes) <= 4000", name="brand_partner_limits"),
        Index("ix_brand_partners_listing", "workspace_id", "archived", "created_at", "id"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(120))
    kind: Mapped[str] = mapped_column(String(16))
    specialty: Mapped[str] = mapped_column(Text, default="", server_default="")
    contact: Mapped[str] = mapped_column(String(500), default="", server_default="")
    email: Mapped[str | None] = mapped_column(String(254))
    creator_workspace_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("workspaces.id"))
    notes: Mapped[str] = mapped_column(Text, default="", server_default="")
    archived: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))


class Engagement(Identity, Revision, Base):
    __tablename__ = "engagements"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id"], ["catalog_brands.workspace_id", "catalog_brands.id"]),
        UniqueConstraint("workspace_id", "brand_id", "id", name="uq_engagement_scope"),
        CheckConstraint("version > 0 AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(description) <= 4000", name="engagement_limits"),
        Index("ix_engagements_listing", "workspace_id", "created_at", "id"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="", server_default="")


class BrandBrief(Identity, Revision, Base):
    __tablename__ = "brand_briefs"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id"], ["catalog_brands.workspace_id", "catalog_brands.id"]),
        ForeignKeyConstraint(["workspace_id", "brand_id", "engagement_id"], ["engagements.workspace_id", "engagements.brand_id", "engagements.id"], name="fk_brief_engagement"),
        CheckConstraint("demand_version > 0", name="brand_brief_demand_version"),
        ForeignKeyConstraint(["workspace_id", "brand_id", "source_item_id"], ["content_plan_items.workspace_id", "content_plan_items.brand_id", "content_plan_items.id"]),
        ForeignKeyConstraint(["workspace_id", "brand_id", "product_id"], ["catalog_products.workspace_id", "catalog_products.brand_id", "catalog_products.id"], name="fk_brand_brief_product"),
        ForeignKeyConstraint(["workspace_id", "brand_id", "product_id", "sku_id"], ["catalog_skus.workspace_id", "catalog_skus.brand_id", "catalog_skus.product_id", "catalog_skus.id"], name="fk_brand_brief_sku"),
        CheckConstraint("sku_id IS NULL OR product_id IS NOT NULL", name="brand_brief_source_parent"),
        CheckConstraint("jsonb_typeof(source_snapshot) = 'object'", name="brand_brief_source_snapshot"),
        UniqueConstraint("source_item_id", name="uq_brand_brief_source"),
        UniqueConstraint("workspace_id", "brand_id", "id", name="uq_brand_brief_scope"),
        CheckConstraint("status IN ('draft', 'ready', 'converted', 'archived') AND version > 0 AND budget_minor BETWEEN 0 AND 100000000 AND quantity BETWEEN 1 AND 999", name="brand_brief_state"),
        CheckConstraint("char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(objective) <= 4000 AND char_length(audience) <= 4000 AND char_length(requirements) <= 4000", name="brand_brief_text"),
        CheckConstraint("channel IN ('xiaohongshu', 'wechat_video', 'taobao', 'douyin', 'website', 'other') AND content_type IN ('image', 'detail_page', 'short_video', 'article')", name="brand_brief_type"),
        Index("ix_brand_briefs_listing", "workspace_id", "status", "created_at", "id"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    source_item_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    engagement_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    demand_version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    product_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    sku_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    source_snapshot: Mapped[dict] = mapped_column(JSONB, default=dict, server_default=text("'{}'::jsonb"))
    title: Mapped[str] = mapped_column(String(120))
    objective: Mapped[str] = mapped_column(Text, default="", server_default="")
    audience: Mapped[str] = mapped_column(Text, default="", server_default="")
    requirements: Mapped[str] = mapped_column(Text, default="", server_default="")
    channel: Mapped[str] = mapped_column(String(24))
    content_type: Mapped[str] = mapped_column(String(24))
    quantity: Mapped[int] = mapped_column(Integer)
    due_date: Mapped[date] = mapped_column(Date)
    budget_minor: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    status: Mapped[str] = mapped_column(String(16), default="draft", server_default="draft")


class BrandBriefMedia(Base):
    __tablename__ = "brand_brief_media"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id", "brief_id"], ["brand_briefs.workspace_id", "brand_briefs.brand_id", "brand_briefs.id"], ondelete="CASCADE"),
        ForeignKeyConstraint(["workspace_id", "brand_id", "media_id"], ["catalog_media.workspace_id", "catalog_media.brand_id", "catalog_media.id"]),
        UniqueConstraint("brief_id", "position", name="uq_brand_brief_media_position"),
        CheckConstraint("position BETWEEN 0 AND 9", name="brand_brief_media_position"),
        Index("ix_brand_brief_media_source", "media_id"),
    )
    brief_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    media_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    workspace_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    position: Mapped[int] = mapped_column(Integer)


class BrandProposal(Identity, Revision, Base):
    __tablename__ = "brand_proposals"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id", "brief_id"], ["brand_briefs.workspace_id", "brand_briefs.brand_id", "brand_briefs.id"]),
        ForeignKeyConstraint(["workspace_id", "partner_id"], ["brand_partners.workspace_id", "brand_partners.id"]),
        UniqueConstraint("workspace_id", "brand_id", "brief_id", "partner_id", "id", name="uq_brand_proposal_scope"),
        CheckConstraint("version > 0 AND amount_minor BETWEEN 0 AND 100000000 AND char_length(notes) <= 4000", name="brand_proposal_limits"),
        CheckConstraint("quantity BETWEEN 1 AND 999", name="brand_proposal_quantity"),
        Index("ix_brand_proposals_brief", "brief_id", "created_at", "id"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    brief_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    partner_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    external_quote_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("cooperation_quotes.id", name="fk_proposal_external_quote", use_alter=True), unique=True)
    amount_minor: Mapped[int] = mapped_column(Integer)
    quantity: Mapped[int] = mapped_column(Integer)
    due_date: Mapped[date] = mapped_column(Date)
    notes: Mapped[str] = mapped_column(Text, default="", server_default="")


class BrandProject(Identity, Revision, Base):
    __tablename__ = "brand_projects"
    creator_completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id", "brief_id"], ["brand_briefs.workspace_id", "brand_briefs.brand_id", "brand_briefs.id"]),
        ForeignKeyConstraint(["workspace_id", "brand_id", "brief_id", "partner_id", "proposal_id"], ["brand_proposals.workspace_id", "brand_proposals.brand_id", "brand_proposals.brief_id", "brand_proposals.partner_id", "brand_proposals.id"]),
        UniqueConstraint("proposal_id", name="uq_brand_project_proposal"),
        UniqueConstraint("brief_id", "partner_id", name="uq_brand_project_brief_partner"),
        UniqueConstraint("workspace_id", "brand_id", "brief_id", "id", name="uq_brand_project_brief_scope"),
        UniqueConstraint("workspace_id", "brand_id", "id", name="uq_brand_project_scope"),
        CheckConstraint("status IN ('active', 'archived') AND version > 0 AND amount_minor BETWEEN 0 AND 100000000 AND jsonb_typeof(scope_snapshot) = 'object' AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(current_scope) <= 4000", name="brand_project_limits"),
        Index("ix_brand_projects_listing", "workspace_id", "status", "created_at", "id"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    brief_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    partner_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    proposal_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    title: Mapped[str] = mapped_column(String(120))
    due_date: Mapped[date] = mapped_column(Date)
    amount_minor: Mapped[int] = mapped_column(Integer)
    scope_snapshot: Mapped[dict] = mapped_column(JSONB)
    current_scope: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default="active", server_default="active")
    terms_version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    delivery_baseline_established: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    source_version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    current_source_snapshot: Mapped[dict] = mapped_column(JSONB, default=dict, server_default=text("'{}'::jsonb"))


class BrandTask(Identity, Revision, Base):
    __tablename__ = "brand_tasks"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id", "project_id"], ["brand_projects.workspace_id", "brand_projects.brand_id", "brand_projects.id"]),
        ForeignKeyConstraint(["workspace_id", "brand_id", "project_id", "deliverable_id"], ["brand_deliverables.workspace_id", "brand_deliverables.brand_id", "brand_deliverables.project_id", "brand_deliverables.id"], name="fk_task_deliverable"),
        UniqueConstraint("workspace_id", "brand_id", "project_id", "id", name="uq_brand_task_scope"),
        CheckConstraint("status IN ('todo', 'in_progress', 'submitted', 'changes_requested', 'accepted', 'cancelled') AND version > 0 AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(specification) <= 4000", name="brand_task_limits"),
        Index("ix_brand_tasks_project", "project_id", "due_date", "created_at", "id"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    title: Mapped[str] = mapped_column(String(120))
    specification: Mapped[str] = mapped_column(Text, default="", server_default="")
    assignee_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    assignee_name: Mapped[str | None] = mapped_column(String(80))
    due_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(24), default="todo", server_default="todo")
    deliverable_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    handover_required: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    handover_reason: Mapped[str] = mapped_column(String(64), default="", server_default="")
    previous_assignee_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    previous_assignee_name: Mapped[str | None] = mapped_column(String(80))
    acknowledged_source_version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    assignment_history: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))


class BrandSubmission(Identity, Base):
    __tablename__ = "brand_submissions"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id", "project_id", "task_id"], ["brand_tasks.workspace_id", "brand_tasks.brand_id", "brand_tasks.project_id", "brand_tasks.id"]),
        ForeignKeyConstraint(["workspace_id", "brand_id", "project_id", "deliverable_id"], ["brand_deliverables.workspace_id", "brand_deliverables.brand_id", "brand_deliverables.project_id", "brand_deliverables.id"], name="fk_submission_deliverable"),
        CheckConstraint("declared_quantity BETWEEN 0 AND 999 AND source_version > 0", name="brand_submission_quantity"),
        UniqueConstraint("task_id", "sequence", name="uq_brand_submission_sequence"),
        UniqueConstraint("workspace_id", "brand_id", "project_id", "task_id", "id", name="uq_brand_submission_scope"),
        CheckConstraint("sequence > 0 AND char_length(note) <= 4000 AND char_length(review_comment) <= 4000 AND decision IN ('pending', 'accepted', 'changes_requested')", name="brand_submission_limits"),
        CheckConstraint("(decision = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR (decision != 'pending' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)", name="brand_submission_review"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    task_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    sequence: Mapped[int] = mapped_column(Integer)
    note: Mapped[str] = mapped_column(Text, default="", server_default="")
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    created_by_name: Mapped[str] = mapped_column(String(80))
    decision: Mapped[str] = mapped_column(String(24), default="pending", server_default="pending")
    review_comment: Mapped[str] = mapped_column(Text, default="", server_default="")
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    declared_quantity: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    source_version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    deliverable_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    artifact_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('page_artifacts.id'), unique=True)


class BrandSubmissionMedia(Base):
    __tablename__ = "brand_submission_media"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id", "project_id", "task_id", "submission_id"], ["brand_submissions.workspace_id", "brand_submissions.brand_id", "brand_submissions.project_id", "brand_submissions.task_id", "brand_submissions.id"]),
        ForeignKeyConstraint(["workspace_id", "brand_id", "media_id"], ["catalog_media.workspace_id", "catalog_media.brand_id", "catalog_media.id"]),
        UniqueConstraint("submission_id", "position", name="uq_brand_submission_media_position"),
        CheckConstraint("position BETWEEN 0 AND 19", name="brand_submission_media_position"),
        Index("ix_brand_submission_media_source", "media_id"),
    )
    submission_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    media_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    workspace_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    task_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    position: Mapped[int] = mapped_column(Integer)


class BrandChange(Identity, Revision, Base):
    __tablename__ = "brand_changes"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id", "project_id"], ["brand_projects.workspace_id", "brand_projects.brand_id", "brand_projects.id"]),
        CheckConstraint("status IN ('pending', 'approved', 'rejected') AND version > 0 AND base_project_version > 0 AND delta_amount_minor BETWEEN -100000000 AND 100000000 AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(reason) <= 4000 AND char_length(scope) <= 4000", name="brand_change_limits"),
        CheckConstraint("(status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR (status != 'pending' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)", name="brand_change_review"),
        Index("ix_brand_changes_project", "project_id", "status", "created_at", "id"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    title: Mapped[str] = mapped_column(String(120))
    reason: Mapped[str] = mapped_column(Text)
    scope: Mapped[str] = mapped_column(Text)
    delta_amount_minor: Mapped[int] = mapped_column(Integer)
    new_due_date: Mapped[date | None] = mapped_column(Date)
    base_project_version: Mapped[int] = mapped_column(Integer)
    base_terms_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    deliverables: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    status: Mapped[str] = mapped_column(String(16), default="pending", server_default="pending")
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class BrandAssetFavorite(Identity, Base):
    __tablename__ = "brand_asset_favorites"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id", "media_id"], ["catalog_media.workspace_id", "catalog_media.brand_id", "catalog_media.id"], ondelete="CASCADE"),
        UniqueConstraint("workspace_id", "user_id", "media_id", name="uq_brand_asset_favorite"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    media_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))


class BrandDeliverable(Identity, Base):
    __tablename__ = "brand_deliverables"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id", "project_id"], ["brand_projects.workspace_id", "brand_projects.brand_id", "brand_projects.id"]),
        UniqueConstraint("workspace_id", "brand_id", "project_id", "id", name="uq_brand_deliverable_scope"),
        CheckConstraint("required_quantity BETWEEN 1 AND 999 AND content_type IN ('image','detail_page','short_video','article') AND char_length(btrim(title)) BETWEEN 1 AND 120", name="brand_deliverable_limits"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    title: Mapped[str] = mapped_column(String(120))
    content_type: Mapped[str] = mapped_column(String(24))
    required_quantity: Mapped[int] = mapped_column(Integer)


class OrderAllocation(Identity, Base):
    __tablename__ = "order_allocations"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id", "brief_id", "project_id"], ["brand_projects.workspace_id", "brand_projects.brand_id", "brand_projects.brief_id", "brand_projects.id"], name="fk_allocation_project"),
        ForeignKeyConstraint(["workspace_id", "brand_id", "project_id", "deliverable_id"], ["brand_deliverables.workspace_id", "brand_deliverables.brand_id", "brand_deliverables.project_id", "brand_deliverables.id"], name="fk_allocation_delivery"),
        UniqueConstraint("project_id", name="uq_order_allocation_project"),
        UniqueConstraint("deliverable_id", name="uq_order_allocation_delivery"),
        CheckConstraint("quantity BETWEEN 1 AND 999 AND (NOT reconciled OR deliverable_id IS NOT NULL)", name="order_allocation_limits"),
        Index("ix_order_allocations_brief", "brief_id"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    brief_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    deliverable_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    quantity: Mapped[int] = mapped_column(Integer)
    reconciled: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))


class BrandSourceVersion(Identity, Base):
    __tablename__ = "brand_source_versions"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id", "project_id"], ["brand_projects.workspace_id", "brand_projects.brand_id", "brand_projects.id"]),
        UniqueConstraint("project_id", "version", name="uq_brand_source_version"),
        UniqueConstraint("workspace_id", "brand_id", "id", name="uq_brand_source_scope"),
        ForeignKeyConstraint(["workspace_id", "brand_id", "product_id"], ["catalog_products.workspace_id", "catalog_products.brand_id", "catalog_products.id"]),
        ForeignKeyConstraint(["workspace_id", "brand_id", "product_id", "sku_id"], ["catalog_skus.workspace_id", "catalog_skus.brand_id", "catalog_skus.product_id", "catalog_skus.id"]),
        CheckConstraint("version > 0 AND char_length(reason) BETWEEN 1 AND 4000 AND jsonb_typeof(snapshot) = 'object' AND (sku_id IS NULL OR product_id IS NOT NULL)", name="brand_source_limits"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    version: Mapped[int] = mapped_column(Integer)
    reason: Mapped[str] = mapped_column(Text)
    snapshot: Mapped[dict] = mapped_column(JSONB)
    product_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    sku_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))


class BrandSourceMedia(Base):
    __tablename__ = "brand_source_media"
    __table_args__ = (
        ForeignKeyConstraint(["workspace_id", "brand_id", "source_id"], ["brand_source_versions.workspace_id", "brand_source_versions.brand_id", "brand_source_versions.id"]),
        ForeignKeyConstraint(["workspace_id", "brand_id", "media_id"], ["catalog_media.workspace_id", "catalog_media.brand_id", "catalog_media.id"]),
        UniqueConstraint("source_id", "position", name="uq_brand_source_media_position"),
        CheckConstraint("position BETWEEN 0 AND 9", name="brand_source_media_position"),
        Index("ix_brand_source_media_ref", "media_id"),
    )
    source_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    media_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    workspace_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    position: Mapped[int] = mapped_column(Integer)


class MediaCleanup(Identity, Base):
    __tablename__ = "media_cleanup"
    storage_key: Mapped[str] = mapped_column(String(64), unique=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    last_error: Mapped[str] = mapped_column(String(64), default="", server_default="")


class CreatorProfile(Revision, Base):
    __tablename__ = "creator_profiles"
    __table_args__ = (CheckConstraint("version > 0 AND char_length(bio) <= 4000 AND char_length(specialty) <= 4000", name="creator_profile_limits"),)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True)
    bio: Mapped[str] = mapped_column(Text, default="", server_default="")
    specialty: Mapped[str] = mapped_column(Text, default="", server_default="")
    contact_email: Mapped[str | None] = mapped_column(String(254))


class Cooperation(Identity, Revision, Base):
    __tablename__ = "cooperations"
    __table_args__ = (
        ForeignKeyConstraint(["brand_workspace_id", "brand_id", "brief_id"], ["brand_briefs.workspace_id", "brand_briefs.brand_id", "brand_briefs.id"]),
        ForeignKeyConstraint(["brand_workspace_id", "partner_id"], ["brand_partners.workspace_id", "brand_partners.id"]),
        ForeignKeyConstraint(["id", "confirmed_quote_id"], ["cooperation_quotes.cooperation_id", "cooperation_quotes.id"], name="fk_cooperation_confirmed_quote", use_alter=True),
        UniqueConstraint("brand_workspace_id", "brand_id", "id", name="uq_cooperation_scope"),
        UniqueConstraint("id", "project_id", "brand_workspace_id", "creator_workspace_id", name="uq_cooperation_change_scope"),
        CheckConstraint("status IN ('pending','accepted','declined','revoked','expired','confirmed') AND version > 0 AND brief_version > 0 AND brand_workspace_id != creator_workspace_id", name="cooperation_state"),
        CheckConstraint("brief_demand_version > 0", name="cooperation_demand_version"),
        CheckConstraint("(status = 'confirmed' AND proposal_id IS NOT NULL AND project_id IS NOT NULL AND confirmed_quote_id IS NOT NULL) OR (status != 'confirmed' AND proposal_id IS NULL AND project_id IS NULL AND confirmed_quote_id IS NULL)", name="cooperation_confirmation"),
        Index("uq_cooperation_open", "brief_id", "creator_workspace_id", unique=True, postgresql_where=text("status IN ('pending','accepted','confirmed')")),
        Index("ix_cooperations_brand", "brand_workspace_id", "created_at", "id"),
        Index("ix_cooperations_creator", "creator_workspace_id", "created_at", "id"),
    )
    brand_workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id"))
    creator_workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id"))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    brief_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    partner_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    brief_version: Mapped[int] = mapped_column(Integer)
    brief_demand_version: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(16), default="pending", server_default="pending")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    shared_brief: Mapped[dict] = mapped_column(JSONB)
    shared_media_snapshot: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    proposal_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("brand_proposals.id"), unique=True)
    project_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("brand_projects.id"), unique=True)
    confirmed_quote_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))


class CooperationMedia(Base):
    __tablename__ = "cooperation_media"
    __table_args__ = (
        ForeignKeyConstraint(["brand_workspace_id", "brand_id", "cooperation_id"], ["cooperations.brand_workspace_id", "cooperations.brand_id", "cooperations.id"]),
        ForeignKeyConstraint(["brand_workspace_id", "brand_id", "media_id"], ["catalog_media.workspace_id", "catalog_media.brand_id", "catalog_media.id"]),
        UniqueConstraint("cooperation_id", "position", name="uq_cooperation_media_position"),
        CheckConstraint("position BETWEEN 0 AND 9", name="cooperation_media_position"),
        Index("ix_cooperation_media_ref", "media_id"),
    )
    cooperation_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    media_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    brand_workspace_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    brand_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    position: Mapped[int] = mapped_column(Integer)


class CooperationQuote(Identity, Revision, Base):
    __tablename__ = "cooperation_quotes"
    __table_args__ = (
        UniqueConstraint("cooperation_id", "sequence", name="uq_cooperation_quote_sequence"),
        UniqueConstraint("cooperation_id", "id", name="uq_cooperation_quote_scope"),
        CheckConstraint("quantity BETWEEN 1 AND 999", name="cooperation_quote_quantity"),
        CheckConstraint("status IN ('draft','submitted','changes_requested') AND version > 0 AND sequence > 0 AND amount_minor BETWEEN 0 AND 100000000 AND revision_limit BETWEEN 0 AND 99 AND char_length(scope) <= 4000 AND char_length(notes) <= 4000 AND char_length(comment) <= 4000", name="cooperation_quote_limits"),
    )
    cooperation_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cooperations.id"))
    sequence: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(24), default="draft", server_default="draft")
    amount_minor: Mapped[int] = mapped_column(Integer)
    quantity: Mapped[int] = mapped_column(Integer)
    due_date: Mapped[date] = mapped_column(Date)
    scope: Mapped[str] = mapped_column(Text, default="", server_default="")
    revision_limit: Mapped[int] = mapped_column(Integer)
    notes: Mapped[str] = mapped_column(Text, default="", server_default="")
    comment: Mapped[str] = mapped_column(Text, default="", server_default="")
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    created_by_name: Mapped[str] = mapped_column(String(80))
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    valid_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    line_items: Mapped[list] = mapped_column(JSONB, default=list, server_default="[]")


class CooperationEvent(Identity, Base):
    __tablename__ = "cooperation_events"
    cooperation_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cooperations.id"))
    action: Mapped[str] = mapped_column(String(48))
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    actor_name: Mapped[str] = mapped_column(String(80))


class CooperationChange(Identity, Revision, Base):
    __tablename__ = 'cooperation_changes'
    __table_args__ = (
        ForeignKeyConstraint(['cooperation_id', 'project_id', 'brand_workspace_id', 'creator_workspace_id'], ['cooperations.id', 'cooperations.project_id', 'cooperations.brand_workspace_id', 'cooperations.creator_workspace_id'], name='fk_change_cooperation_scope'),
        CheckConstraint("status IN ('pending','applied','rejected','withdrawn') AND version > 0 AND base_terms_version > 0 AND base_amount_minor BETWEEN 0 AND 100000000 AND delta_amount_minor BETWEEN -100000000 AND 100000000 AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(btrim(reason)) BETWEEN 1 AND 4000 AND char_length(btrim(scope)) BETWEEN 1 AND 4000 AND char_length(base_scope) <= 4000 AND char_length(decision_comment) <= 4000", name='cooperation_change_limits'),
        CheckConstraint('proposed_workspace_id IN (brand_workspace_id, creator_workspace_id)', name='cooperation_change_proposer'),
        CheckConstraint('cooperation_change_deliveries_valid(deliverables)', name='cooperation_change_deliveries'),
        CheckConstraint("(brand_confirmed_by IS NULL AND brand_confirmed_by_name IS NULL AND brand_confirmed_at IS NULL AND brand_confirmed_workspace_id IS NULL AND brand_confirmation_version IS NULL) OR (brand_confirmed_by IS NOT NULL AND brand_confirmed_by_name IS NOT NULL AND brand_confirmed_at IS NOT NULL AND brand_confirmed_workspace_id IS NOT NULL AND brand_confirmed_workspace_id = brand_workspace_id AND brand_confirmation_version IS NOT NULL AND brand_confirmation_version > 0 AND brand_confirmation_version < version)", name='cooperation_change_brand_confirmation'),
        CheckConstraint("(creator_confirmed_by IS NULL AND creator_confirmed_by_name IS NULL AND creator_confirmed_at IS NULL AND creator_confirmed_workspace_id IS NULL AND creator_confirmation_version IS NULL) OR (creator_confirmed_by IS NOT NULL AND creator_confirmed_by_name IS NOT NULL AND creator_confirmed_at IS NOT NULL AND creator_confirmed_workspace_id IS NOT NULL AND creator_confirmed_workspace_id = creator_workspace_id AND creator_confirmation_version IS NOT NULL AND creator_confirmation_version > 0 AND creator_confirmation_version < version)", name='cooperation_change_creator_confirmation'),
        CheckConstraint("(status = 'applied' AND brand_confirmed_by IS NOT NULL AND creator_confirmed_by IS NOT NULL) OR (status != 'applied' AND NOT (brand_confirmed_by IS NOT NULL AND creator_confirmed_by IS NOT NULL))", name='cooperation_change_application'),
        CheckConstraint("(status IN ('pending','applied') AND decided_by IS NULL AND decided_workspace_id IS NULL AND decided_at IS NULL AND decision_comment = '') OR (status IN ('rejected','withdrawn') AND decided_by IS NOT NULL AND decided_workspace_id IS NOT NULL AND decided_workspace_id IN (brand_workspace_id, creator_workspace_id) AND decided_at IS NOT NULL AND (status != 'rejected' OR char_length(btrim(decision_comment)) > 0))", name='cooperation_change_decision'),
        Index('ix_cooperation_changes_listing', 'cooperation_id', 'created_at', 'id'),
        Index('ix_cooperation_changes_pending', 'project_id', postgresql_where=text("status = 'pending'")),
    )
    cooperation_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    brand_workspace_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    creator_workspace_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    title: Mapped[str] = mapped_column(String(120))
    reason: Mapped[str] = mapped_column(Text)
    scope: Mapped[str] = mapped_column(Text)
    delta_amount_minor: Mapped[int] = mapped_column(Integer)
    new_due_date: Mapped[date | None] = mapped_column(Date)
    deliverables: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    base_terms_version: Mapped[int] = mapped_column(Integer)
    base_scope: Mapped[str] = mapped_column(Text)
    base_amount_minor: Mapped[int] = mapped_column(Integer)
    base_due_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(16), default='pending', server_default='pending')
    proposed_by: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id'))
    proposed_by_name: Mapped[str] = mapped_column(String(80))
    proposed_workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    brand_confirmed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('users.id'))
    brand_confirmed_by_name: Mapped[str | None] = mapped_column(String(80))
    brand_confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    brand_confirmed_workspace_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('workspaces.id'))
    brand_confirmation_version: Mapped[int | None] = mapped_column(Integer)
    creator_confirmed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('users.id'))
    creator_confirmed_by_name: Mapped[str | None] = mapped_column(String(80))
    creator_confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    creator_confirmed_workspace_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('workspaces.id'))
    creator_confirmation_version: Mapped[int | None] = mapped_column(Integer)
    decision_comment: Mapped[str] = mapped_column(Text, default='', server_default='')
    decided_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('users.id'))
    decided_workspace_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('workspaces.id'))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CreatorProductionTask(Identity, Revision, Base):
    __tablename__ = "creator_production_tasks"
    __table_args__ = (
        UniqueConstraint("project_id", "id", name="uq_creator_task_scope"),
        CheckConstraint("version > 0 AND status IN ('todo','in_progress','submitted','changes_requested','accepted','cancelled') AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(specification) <= 4000 AND char_length(draft_note) <= 4000 AND draft_quantity BETWEEN 1 AND 999 AND jsonb_typeof(draft_media_ids) = 'array' AND jsonb_array_length(draft_media_ids) <= 10", name="creator_task_limits"),
        Index("ix_creator_tasks_project", "project_id", "assignee_id"),
    )
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("brand_projects.id"))
    title: Mapped[str] = mapped_column(String(120))
    specification: Mapped[str] = mapped_column(Text, default="", server_default="")
    assignee_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    assignee_name: Mapped[str | None] = mapped_column(String(80))
    due_date: Mapped[date] = mapped_column(Date)
    deliverable_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("brand_deliverables.id"))
    status: Mapped[str] = mapped_column(String(24), default="todo", server_default="todo")
    brand_task_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("brand_tasks.id"), unique=True)
    draft_note: Mapped[str] = mapped_column(Text, default="", server_default="")
    draft_quantity: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    draft_media_ids: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))


class CreatorProductionUpload(Identity, Base):
    __tablename__ = "creator_production_uploads"
    __table_args__ = (
        CheckConstraint("mime_type IN ('image/jpeg','image/png','image/webp') AND size BETWEEN 1 AND 10485760 AND width > 0 AND height > 0 AND width::bigint * height <= 12000000", name="creator_upload_limits"),
        Index("ix_creator_uploads_project", "project_id"),
    )
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("brand_projects.id"))
    uploaded_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    filename: Mapped[str] = mapped_column(String(255))
    storage_key: Mapped[str] = mapped_column(String(64), unique=True)
    mime_type: Mapped[str] = mapped_column(String(32))
    size: Mapped[int] = mapped_column(Integer)
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    published_media_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("catalog_media.id"), unique=True)


class EvidenceEmbedding(Identity, Base):
    __tablename__ = "evidence_embedding"
    __table_args__ = (
        UniqueConstraint("workspace_id", "project_id", "evidence_id", "source_version", "content_sha256", "model_fingerprint", name="uq_evidence_embedding_key"),
        CheckConstraint(
            "source_version > 0 AND vector_dimension = 2048 AND cardinality(vector) = 2048 "
            "AND char_length(content_sha256) = 64 AND char_length(model_fingerprint) = 64 "
            "AND ((kind = 'text' AND media_id IS NULL AND media_kind IS NULL) OR "
            "(kind = 'image' AND media_id IS NOT NULL AND media_kind IN ('shared', 'upload')))",
            name="evidence_embedding_limits",
        ),
        Index("ix_evidence_embedding_lookup", "workspace_id", "project_id", "source_version", "model_fingerprint"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("brand_projects.id", ondelete="CASCADE"))
    evidence_id: Mapped[str] = mapped_column(String(200))
    kind: Mapped[str] = mapped_column(String(8))
    source_version: Mapped[int] = mapped_column(Integer)
    media_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    media_kind: Mapped[str | None] = mapped_column(String(8))
    content_sha256: Mapped[str] = mapped_column(String(64))
    model_fingerprint: Mapped[str] = mapped_column(String(64))
    vector: Mapped[list[float]] = mapped_column(ARRAY(REAL))
    vector_dimension: Mapped[int] = mapped_column(Integer, default=2048, server_default="2048")


class EvidenceIndexRun(Identity, Base):
    __tablename__ = 'evidence_index_runs'
    __table_args__ = (
        CheckConstraint(
            "status IN ('succeeded','failed') AND latency_ms >= 0 AND candidates >= 0 "
            "AND ((status = 'failed') = (failure_code IS NOT NULL)) "
            "AND (failure_code IS NULL OR failure_code IN ('evidence_index_not_found','evidence_index_unavailable'))",
            name='evidence_index_run_state'),
        Index('ix_evidence_index_runs_status', 'status'),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id', ondelete='CASCADE'))
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('brand_projects.id', ondelete='CASCADE'))
    task_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('creator_production_tasks.id', ondelete='CASCADE'))
    status: Mapped[str] = mapped_column(String(12))
    failure_code: Mapped[str | None] = mapped_column(String(64))
    latency_ms: Mapped[int] = mapped_column(Integer)
    candidates: Mapped[int] = mapped_column(Integer, default=0, server_default='0')


class CreatorProductionSubmission(Identity, Base):
    __tablename__ = "creator_production_submissions"
    __table_args__ = (
        ForeignKeyConstraint(["project_id", "task_id"], ["creator_production_tasks.project_id", "creator_production_tasks.id"]),
        CheckConstraint("jsonb_typeof(media_ids) = 'array' AND ((artifact_id IS NULL AND jsonb_array_length(media_ids) BETWEEN 0 AND 10) OR (artifact_id IS NOT NULL AND jsonb_array_length(media_ids) = 0))", name="creator_submission_limits"),
    )
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("brand_projects.id"))
    task_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    brand_submission_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("brand_submissions.id"), unique=True)
    media_ids: Mapped[list] = mapped_column(JSONB)
    artifact_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('page_artifacts.id'), unique=True)


class MarketListing(Identity, Revision, Base):
    __tablename__ = 'market_listings'
    __table_args__ = (
        CheckConstraint("kind IN ('work','service','demand') AND status IN ('draft','published') AND version > 0", name='market_listing_state'),
        CheckConstraint("(kind = 'demand') = (brief_id IS NOT NULL)", name='market_listing_brief'),
        CheckConstraint("jsonb_typeof(draft) = 'object' AND (published IS NULL OR jsonb_typeof(published) = 'object')", name='market_listing_payload'),
        CheckConstraint("(published IS NULL) = (published_version IS NULL) AND (status != 'published' OR published IS NOT NULL)", name='market_listing_publication'),
        Index('ix_market_listings_workspace', 'workspace_id', 'created_at', 'id'),
        Index('ix_market_listings_public', 'status', 'kind', 'created_at', 'id'),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    kind: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16), default='draft', server_default='draft')
    draft: Mapped[dict] = mapped_column(JSONB)
    published: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    published_version: Mapped[int | None] = mapped_column(Integer)
    brief_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('brand_briefs.id'))
    demand_version: Mapped[int | None] = mapped_column(Integer)


class MarketplaceMedia(Identity, Base):
    __tablename__ = 'marketplace_media'
    __table_args__ = (
        CheckConstraint("mime_type IN ('image/jpeg','image/png','image/webp') AND size BETWEEN 1 AND 10485760 AND width > 0 AND height > 0 AND width::bigint * height <= 12000000", name='marketplace_media_limits'),
        Index('ix_marketplace_media_workspace', 'workspace_id'),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    uploaded_by: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id'))
    filename: Mapped[str] = mapped_column(String(255))
    storage_key: Mapped[str] = mapped_column(String(64), unique=True)
    mime_type: Mapped[str] = mapped_column(String(32))
    size: Mapped[int] = mapped_column(Integer)
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)


class MarketConsultation(Identity, Revision, Base):
    __tablename__ = 'market_consultations'
    __table_args__ = (
        UniqueConstraint('workspace_id', 'request_id', name='uq_market_consultation_request'),
        CheckConstraint('version > 0 AND service_version > 0 AND reference_amount_minor BETWEEN 0 AND 100000000', name='market_consultation_limits'),
        Index('ix_market_consultations_workspace', 'workspace_id', 'created_at', 'id'),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    request_payload: Mapped[dict] = mapped_column(JSONB)
    service_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('market_listings.id'))
    service_version: Mapped[int] = mapped_column(Integer)
    creator_workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    creator_name: Mapped[str] = mapped_column(String(100))
    service_snapshot: Mapped[dict] = mapped_column(JSONB)
    option_keys: Mapped[list] = mapped_column(JSONB)
    reference_amount_minor: Mapped[int] = mapped_column(Integer)
    brief_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('brand_briefs.id'), unique=True)
    cooperation_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('cooperations.id'), unique=True)


class SubmissionFeedback(Identity, Revision, Base):
    __tablename__ = 'submission_feedback'
    __table_args__ = (
        UniqueConstraint('submission_id', 'author_id', 'request_id', name='uq_submission_feedback_request'),
        CheckConstraint("author_side IN ('brand', 'creator') AND status IN ('open', 'addressed', 'resolved') AND version > 0", name='submission_feedback_state'),
        CheckConstraint("char_length(btrim(comment)) BETWEEN 1 AND 2000 AND char_length(author_name) BETWEEN 1 AND 80", name='submission_feedback_text'),
        CheckConstraint("jsonb_typeof(request_payload) = 'object' AND jsonb_typeof(events) = 'array' AND jsonb_array_length(events) <= 50", name='submission_feedback_history'),
        CheckConstraint("""CASE WHEN jsonb_typeof(target) != 'object' THEN false
            WHEN target->>'kind' = 'video' THEN
                target ?& ARRAY['kind','resource_id','timestamp_ms']
                AND target - ARRAY['kind','resource_id','timestamp_ms'] = '{}'::jsonb
                AND jsonb_typeof(target->'resource_id') = 'string'
                AND CASE WHEN jsonb_typeof(target->'timestamp_ms') = 'number'
                    THEN (target->>'timestamp_ms')::numeric BETWEEN 0 AND 60000
                        AND (target->>'timestamp_ms')::numeric = trunc((target->>'timestamp_ms')::numeric)
                    ELSE false END
            WHEN target->>'kind' = 'block' THEN
                target ?& ARRAY['kind','block_id'] AND target - ARRAY['kind','block_id'] = '{}'::jsonb
                AND jsonb_typeof(target->'block_id') = 'string'
            WHEN target->>'kind' = 'image' THEN
                target ?& ARRAY['kind','resource_id','x','y','width','height']
                AND target - ARRAY['kind','resource_id','x','y','width','height'] = '{}'::jsonb
                AND jsonb_typeof(target->'resource_id') = 'string'
                AND CASE WHEN jsonb_typeof(target->'x') = 'number' AND jsonb_typeof(target->'y') = 'number'
                    AND jsonb_typeof(target->'width') = 'number' AND jsonb_typeof(target->'height') = 'number'
                    THEN (target->>'x')::numeric >= 0 AND (target->>'y')::numeric >= 0
                        AND (target->>'width')::numeric > 0 AND (target->>'height')::numeric > 0
                        AND (target->>'x')::numeric + (target->>'width')::numeric <= 1
                        AND (target->>'y')::numeric + (target->>'height')::numeric <= 1
                    ELSE false END
            ELSE false END""", name='submission_feedback_target'),
        Index('ix_submission_feedback_submission', 'submission_id', 'created_at', 'id'),
    )
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('brand_projects.id'))
    task_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('brand_tasks.id'))
    submission_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('brand_submissions.id'))
    author_workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id'))
    author_name: Mapped[str] = mapped_column(String(80))
    author_side: Mapped[str] = mapped_column(String(16))
    target: Mapped[dict] = mapped_column(JSONB)
    comment: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default='open', server_default='open')
    events: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    request_payload: Mapped[dict] = mapped_column(JSONB)


class MarketApplication(Identity, Revision, Base):
    __tablename__ = 'market_applications'
    __table_args__ = (
        UniqueConstraint('listing_id', 'creator_workspace_id', name='uq_market_application_creator'),
        CheckConstraint("version > 0 AND listing_version > 0 AND demand_version > 0 AND status IN ('submitted','withdrawn','declined','invited') AND quantity BETWEEN 1 AND 999 AND char_length(btrim(message)) BETWEEN 1 AND 4000", name='market_application_limits'),
        Index('ix_market_applications_creator', 'creator_workspace_id', 'created_at', 'id'),
    )
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('market_listings.id'))
    listing_version: Mapped[int] = mapped_column(Integer)
    demand_version: Mapped[int] = mapped_column(Integer)
    listing_snapshot: Mapped[dict] = mapped_column(JSONB)
    creator_workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    creator_name: Mapped[str] = mapped_column(String(100))
    status: Mapped[str] = mapped_column(String(16), default='submitted', server_default='submitted')
    message: Mapped[str] = mapped_column(Text)
    quantity: Mapped[int] = mapped_column(Integer)
    cooperation_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('cooperations.id'), unique=True)


class MarketCreatorInvitation(Identity, Revision, Base):
    __tablename__ = 'market_creator_invitations'
    __table_args__ = (
        UniqueConstraint('workspace_id', 'target_workspace_id', 'listing_id', name='uq_market_creator_invitation'),
        CheckConstraint("version > 0 AND listing_version > 0 AND status IN ('pending','accepted','declined','withdrawn') AND workspace_id != target_workspace_id AND char_length(target_name) BETWEEN 1 AND 100 AND char_length(btrim(message)) BETWEEN 1 AND 4000", name='market_creator_invitation_limits'),
        Index('ix_market_creator_invitations_target', 'target_workspace_id', 'created_at', 'id'),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    target_workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('market_listings.id'))
    listing_version: Mapped[int] = mapped_column(Integer)
    listing_snapshot: Mapped[dict] = mapped_column(JSONB)
    target_name: Mapped[str] = mapped_column(String(100))
    status: Mapped[str] = mapped_column(String(16), default='pending', server_default='pending')
    message: Mapped[str] = mapped_column(Text)
    conversation_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), unique=True)


class ProjectMilestone(Identity, Revision, Base):
    __tablename__ = 'project_milestones'
    __table_args__ = (
        UniqueConstraint('workspace_id', 'project_id', 'request_id', name='uq_project_milestone_request'),
        CheckConstraint("kind IN ('checkpoint','acceptance') AND status IN ('planned','active','completed','cancelled') AND version > 0", name='milestone_state'),
        CheckConstraint("jsonb_typeof(request_payload) = 'object'", name='milestone_request_payload'),
        CheckConstraint("char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(description) <= 4000 AND char_length(completion_note) <= 4000", name='milestone_text'),
        CheckConstraint("jsonb_typeof(task_ids) = 'array' AND jsonb_array_length(task_ids) <= 200 AND jsonb_typeof(deliverable_ids) = 'array' AND jsonb_array_length(deliverable_ids) <= 50", name='milestone_references'),
        Index('ix_project_milestones_scope', 'workspace_id', 'project_id', 'due_date', 'created_at', 'id'),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('brand_projects.id'))
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), default=uuid.uuid4)
    request_payload: Mapped[dict] = mapped_column(JSONB, default=dict, server_default=text("'{}'::jsonb"))
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default='', server_default='')
    kind: Mapped[str] = mapped_column(String(16))
    due_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(16), default='planned', server_default='planned')
    task_ids: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    deliverable_ids: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    completion_note: Mapped[str] = mapped_column(Text, default='', server_default='')
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CreativePlan(Identity, Revision, Base):
    __tablename__ = 'creative_plans'
    __table_args__ = (
        CheckConstraint('version > 0 AND draft_source_version > 0', name='creative_plan_versions'),
        CheckConstraint("jsonb_typeof(draft) = 'object' AND jsonb_typeof(task_links) = 'array' AND jsonb_array_length(task_links) <= 200", name='creative_plan_content'),
    )
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('brand_projects.id'), unique=True)
    creator_workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    draft: Mapped[dict] = mapped_column(JSONB)
    draft_source_version: Mapped[int] = mapped_column(Integer)
    confirmed_revision_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    task_links: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))


class CreativeRevision(Identity, Base):
    __tablename__ = 'creative_revisions'
    __table_args__ = (
        UniqueConstraint('plan_id', 'sequence', name='uq_creative_revision_sequence'),
        UniqueConstraint('plan_id', 'request_id', name='uq_creative_revision_request'),
        CheckConstraint("sequence BETWEEN 1 AND 50 AND source_version > 0 AND status IN ('pending','confirmed','changes_requested','superseded')", name='creative_revision_state'),
        CheckConstraint("jsonb_typeof(content) = 'object' AND jsonb_typeof(request_payload) = 'object' AND char_length(review_note) <= 2000", name='creative_revision_content'),
    )
    plan_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('creative_plans.id'))
    sequence: Mapped[int] = mapped_column(Integer)
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    request_payload: Mapped[dict] = mapped_column(JSONB)
    content: Mapped[dict] = mapped_column(JSONB)
    source_version: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(24), default='pending', server_default='pending')
    review_note: Mapped[str] = mapped_column(Text, default='', server_default='')
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('users.id'))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class DetailPageDocument(Identity, Revision, Base):
    __tablename__ = 'detail_page_documents'
    __table_args__ = (
        ForeignKeyConstraint(['project_id', 'task_id'], ['creator_production_tasks.project_id', 'creator_production_tasks.id']),
        CheckConstraint('version > 0 AND draft_source_version > 0', name='page_document_versions'),
        CheckConstraint("jsonb_typeof(draft) = 'object'", name='page_document_content'),
    )
    task_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('creator_production_tasks.id'), unique=True)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('brand_projects.id'))
    creator_workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    draft: Mapped[dict] = mapped_column(JSONB)
    draft_source_version: Mapped[int] = mapped_column(Integer)


class DetailPageVersion(Identity, Base):
    __tablename__ = 'detail_page_versions'
    __table_args__ = (
        UniqueConstraint('document_id', 'sequence', name='uq_page_version_sequence'),
        UniqueConstraint('document_id', 'request_id', name='uq_page_version_request'),
        CheckConstraint('sequence BETWEEN 1 AND 50 AND source_version > 0', name='page_version_numbers'),
        CheckConstraint("jsonb_typeof(content) = 'object' AND jsonb_typeof(request_payload) = 'object' AND jsonb_typeof(manifest) = 'array' AND jsonb_array_length(manifest) <= 20", name='page_version_content'),
    )
    document_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('detail_page_documents.id'))
    sequence: Mapped[int] = mapped_column(Integer)
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    request_payload: Mapped[dict] = mapped_column(JSONB)
    content: Mapped[dict] = mapped_column(JSONB)
    source_version: Mapped[int] = mapped_column(Integer)
    manifest: Mapped[list] = mapped_column(JSONB)


class PageArtifact(Identity, Base):
    __tablename__ = 'page_artifacts'
    __table_args__ = (
        ForeignKeyConstraint(['project_id', 'task_id'], ['creator_production_tasks.project_id', 'creator_production_tasks.id']),
        UniqueConstraint('task_id', 'request_id', name='uq_page_artifact_request'),
        CheckConstraint('version_sequence > 0 AND source_version > 0 AND char_length(content_sha256) = 64', name='page_artifact_numbers'),
        CheckConstraint("jsonb_typeof(content) = 'object' AND jsonb_typeof(request_payload) = 'object' AND jsonb_typeof(manifest) = 'array' AND jsonb_array_length(manifest) <= 20", name='page_artifact_content'),
    )
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('brand_projects.id'))
    task_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('creator_production_tasks.id'))
    creator_workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    version_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('detail_page_versions.id'))
    version_sequence: Mapped[int] = mapped_column(Integer)
    source_version: Mapped[int] = mapped_column(Integer)
    content: Mapped[dict] = mapped_column(JSONB)
    manifest: Mapped[list] = mapped_column(JSONB)
    content_sha256: Mapped[str] = mapped_column(String(64))
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    request_payload: Mapped[dict] = mapped_column(JSONB)


class PageBlockGeneration(Identity, Base):
    __tablename__ = 'page_block_generations'
    __table_args__ = (
        ForeignKeyConstraint(['project_id', 'task_id'], ['creator_production_tasks.project_id', 'creator_production_tasks.id']),
        UniqueConstraint('task_id', 'request_id', name='uq_page_generation_request'),
        CheckConstraint(
            "block_type IN ('heading','text','image','parameters') AND status IN ('pending','succeeded','failed') "
            "AND char_length(payload_sha256) = 64 AND char_length(model_fingerprint) = 64 "
            "AND ((status = 'succeeded' AND proposal IS NOT NULL AND jsonb_typeof(proposal) = 'object') "
            "OR (status <> 'succeeded' AND proposal IS NULL)) "
            "AND ((status = 'failed') = (failure_code IS NOT NULL)) "
            "AND (failure_code IS NULL OR char_length(failure_code) <= 64)",
            name='page_generation_state'),
        CheckConstraint(
            "jsonb_typeof(evidence_meta) = 'object' "
            "AND (latency_ms IS NULL OR latency_ms >= 0) "
            "AND (prompt_tokens IS NULL OR prompt_tokens >= 0) "
            "AND (completion_tokens IS NULL OR completion_tokens >= 0)",
            name='page_generation_meta'),
        Index('ix_page_generation_task_status', 'task_id', 'status'),
    )
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('brand_projects.id'))
    task_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('creator_production_tasks.id'))
    creator_workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('workspaces.id'))
    actor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id'))
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    payload_sha256: Mapped[str] = mapped_column(String(64))
    block_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    block_type: Mapped[str] = mapped_column(String(16))
    model_fingerprint: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(12), default='pending', server_default='pending')
    proposal: Mapped[dict | None] = mapped_column(JSONB)
    evidence_meta: Mapped[dict] = mapped_column(JSONB, default=dict, server_default=text("'{}'::jsonb"))
    failure_code: Mapped[str | None] = mapped_column(String(64))
    latency_ms: Mapped[int | None] = mapped_column(Integer)
    prompt_tokens: Mapped[int | None] = mapped_column(Integer)
    completion_tokens: Mapped[int | None] = mapped_column(Integer)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


# Register private finance tables with the shared metadata and migration environment.
from app.finance_models import FinanceBudget, FinanceEntry, FinanceSettlement, FinanceReceipt, FinanceChangeLink  # noqa: E402,F401
from app.library_models import LibraryAsset, LibraryAssetRevision, LibraryReuse  # noqa: E402,F401
from app.messaging_models import MessagingConversation, MessagingParticipant, MessagingMessage, MessagingReadCursor  # noqa: E402,F401
from app.inbox_models import InboxReadReceipt  # noqa: E402,F401
from app.platform_models import PlatformAdministrator, PlatformAccountStatus, PlatformAccountAction, PlatformSecurityEvent  # noqa: E402,F401
from app.governance_models import PublicContentRestriction, PublicContentAction  # noqa: E402,F401
from app.complaint_models import ContentComplaint, ContentComplaintAction  # noqa: E402,F401
from app.cooperation_termination_models import CooperationTermination  # noqa: E402,F401
from app.public_profile_models import PublicProfile, ServiceCategory, ListingServiceCategory  # noqa: E402,F401
from app.cooperation_dispute_models import CooperationDispute, CooperationDisputeEntry  # noqa: E402,F401
from app.video_models import FormalVideoUpload, FormalSubmissionVideo  # noqa: E402,F401
