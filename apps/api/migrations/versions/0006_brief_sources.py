"""Bind brief sources without inventing historical source facts."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0006_brief_sources"
down_revision = "0005_partner_identity"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("brand_briefs", sa.Column("product_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("brand_briefs", sa.Column("sku_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("brand_briefs", sa.Column("source_snapshot", postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")))
    op.create_foreign_key("fk_brand_brief_product", "brand_briefs", "catalog_products", ["workspace_id", "brand_id", "product_id"], ["workspace_id", "brand_id", "id"])
    op.create_foreign_key("fk_brand_brief_sku", "brand_briefs", "catalog_skus", ["workspace_id", "brand_id", "product_id", "sku_id"], ["workspace_id", "brand_id", "product_id", "id"])
    op.create_check_constraint("brand_brief_source_parent", "brand_briefs", "sku_id IS NULL OR product_id IS NOT NULL")
    op.create_check_constraint("brand_brief_source_snapshot", "brand_briefs", "jsonb_typeof(source_snapshot) = 'object'")
    op.create_table(
        "brand_brief_media",
        sa.Column("brief_id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("media_id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("workspace_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("brand_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "brief_id"], ["brand_briefs.workspace_id", "brand_briefs.brand_id", "brand_briefs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "media_id"], ["catalog_media.workspace_id", "catalog_media.brand_id", "catalog_media.id"]),
        sa.UniqueConstraint("brief_id", "position", name="uq_brand_brief_media_position"),
        sa.CheckConstraint("position BETWEEN 0 AND 9", name="brand_brief_media_position"),
    )
    op.create_index("ix_brand_brief_media_source", "brand_brief_media", ["media_id"])


def downgrade():
    op.drop_table("brand_brief_media")
    op.drop_constraint("brand_brief_source_snapshot", "brand_briefs", type_="check")
    op.drop_constraint("brand_brief_source_parent", "brand_briefs", type_="check")
    op.drop_constraint("fk_brand_brief_sku", "brand_briefs", type_="foreignkey")
    op.drop_constraint("fk_brand_brief_product", "brand_briefs", type_="foreignkey")
    op.drop_column("brand_briefs", "source_snapshot")
    op.drop_column("brand_briefs", "sku_id")
    op.drop_column("brand_briefs", "product_id")
