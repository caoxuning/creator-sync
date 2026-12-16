"""Brand-side content plans with scoped catalog references and business dates."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0003_module03"
down_revision = "0002_module02"
branch_labels = None
depends_on = None


def uid(name, nullable=False, primary_key=False):
    return sa.Column(name, postgresql.UUID(as_uuid=True), nullable=nullable, primary_key=primary_key)


def identity():
    return [uid("id", primary_key=True), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)]


def revisions():
    return [sa.Column("version", sa.Integer(), server_default="1", nullable=False), sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)]


def workspace():
    return sa.Column("workspace_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)


def upgrade():
    op.create_unique_constraint("uq_catalog_media_plan_scope", "catalog_media", ["workspace_id", "brand_id", "id"])
    op.create_table(
        "content_plans", *identity(), *revisions(), workspace(), uid("brand_id"),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("description", sa.Text(), server_default="", nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False), sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(16), server_default="draft", nullable=False),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id"], ["catalog_brands.workspace_id", "catalog_brands.id"]),
        sa.UniqueConstraint("workspace_id", "brand_id", "id", name="uq_content_plan_scope"),
        sa.CheckConstraint("char_length(btrim(name)) BETWEEN 1 AND 120 AND char_length(description) <= 2000 AND version > 0", name="content_plan_limits"),
        sa.CheckConstraint("status IN ('draft', 'active', 'archived')", name="content_plan_status"),
        sa.CheckConstraint("end_date >= start_date AND end_date - start_date <= 365", name="content_plan_period"),
    )
    op.create_index("ix_content_plans_listing", "content_plans", ["workspace_id", "status", "created_at", "id"])
    op.create_table(
        "content_plan_items", *identity(), *revisions(), workspace(), uid("brand_id"), uid("plan_id"),
        sa.Column("title", sa.String(120), nullable=False), uid("product_id", True), uid("sku_id", True),
        sa.Column("channel", sa.String(24), nullable=False), sa.Column("content_type", sa.String(24), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("specification", sa.Text(), server_default="", nullable=False), sa.Column("purpose", sa.Text(), server_default="", nullable=False),
        sa.Column("due_date", sa.Date(), nullable=False), sa.Column("status", sa.String(16), server_default="planned", nullable=False),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "plan_id"], ["content_plans.workspace_id", "content_plans.brand_id", "content_plans.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "product_id"], ["catalog_products.workspace_id", "catalog_products.brand_id", "catalog_products.id"]),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "product_id", "sku_id"], ["catalog_skus.workspace_id", "catalog_skus.brand_id", "catalog_skus.product_id", "catalog_skus.id"]),
        sa.UniqueConstraint("workspace_id", "brand_id", "plan_id", "id", name="uq_content_plan_item_scope"),
        sa.CheckConstraint("sku_id IS NULL OR product_id IS NOT NULL", name="content_plan_item_parent"),
        sa.CheckConstraint("char_length(btrim(title)) BETWEEN 1 AND 120 AND quantity BETWEEN 1 AND 999 AND char_length(specification) <= 1000 AND char_length(purpose) <= 1000 AND version > 0", name="content_plan_item_limits"),
        sa.CheckConstraint("status IN ('planned', 'cancelled')", name="content_plan_item_status"),
        sa.CheckConstraint("channel IN ('xiaohongshu', 'wechat_video', 'taobao', 'douyin', 'website', 'other')", name="content_plan_item_channel"),
        sa.CheckConstraint("content_type IN ('image', 'detail_page', 'short_video', 'article')", name="content_plan_item_type"),
    )
    op.create_index("ix_content_plan_items_calendar", "content_plan_items", ["workspace_id", "due_date", "created_at", "id"])
    op.create_index("ix_content_plan_items_plan", "content_plan_items", ["plan_id", "due_date", "created_at", "id"])
    op.create_table(
        "content_plan_item_media", uid("item_id", primary_key=True), uid("media_id", primary_key=True),
        uid("workspace_id"), uid("brand_id"), uid("plan_id"), sa.Column("position", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "plan_id", "item_id"], ["content_plan_items.workspace_id", "content_plan_items.brand_id", "content_plan_items.plan_id", "content_plan_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "media_id"], ["catalog_media.workspace_id", "catalog_media.brand_id", "catalog_media.id"]),
        sa.UniqueConstraint("item_id", "position", name="uq_content_plan_media_position"),
        sa.CheckConstraint("position BETWEEN 0 AND 9", name="content_plan_media_position"),
    )
    op.create_index("ix_content_plan_media_source", "content_plan_item_media", ["media_id"])


def downgrade():
    op.drop_table("content_plan_item_media")
    op.drop_table("content_plan_items")
    op.drop_table("content_plans")
    op.drop_constraint("uq_catalog_media_plan_scope", "catalog_media", type_="unique")
