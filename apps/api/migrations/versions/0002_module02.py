"""Private workspace catalog and decoded image associations."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0002_module02"
down_revision = "0001_module01"
branch_labels = None
depends_on = None


def identity():
    return [sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)]


def revisions():
    return [sa.Column("version", sa.Integer(), server_default="1", nullable=False), sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)]


def workspace():
    return sa.Column("workspace_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)


def uuid_column(name, nullable=False):
    return sa.Column(name, postgresql.UUID(as_uuid=True), nullable=nullable)


def upgrade():
    op.create_table(
        "catalog_brands", *identity(), *revisions(), workspace(),
        sa.Column("name", sa.String(100), nullable=False), sa.Column("name_key", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), server_default="", nullable=False), sa.Column("guidelines", sa.Text(), server_default="", nullable=False),
        sa.Column("archived", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.UniqueConstraint("workspace_id", "name_key", name="uq_catalog_brand_name"),
        sa.UniqueConstraint("workspace_id", "id", name="uq_catalog_brand_scope"),
        sa.CheckConstraint("char_length(name) BETWEEN 1 AND 100 AND char_length(description) <= 2000 AND char_length(guidelines) <= 4000 AND version > 0", name="catalog_brand_limits"),
    )
    op.create_index("ix_catalog_brands_workspace_id", "catalog_brands", ["workspace_id"])
    op.create_table(
        "catalog_categories", *identity(), workspace(),
        sa.Column("name", sa.String(100), nullable=False), sa.Column("name_key", sa.Text(), nullable=False),
        sa.UniqueConstraint("workspace_id", "name_key", name="uq_catalog_category_name"),
        sa.UniqueConstraint("workspace_id", "id", name="uq_catalog_category_scope"),
        sa.CheckConstraint("char_length(name) BETWEEN 1 AND 100", name="catalog_category_limits"),
    )
    op.create_index("ix_catalog_categories_workspace_id", "catalog_categories", ["workspace_id"])
    op.create_table(
        "catalog_products", *identity(), *revisions(), workspace(), uuid_column("brand_id"), uuid_column("category_id", True),
        sa.Column("name", sa.String(100), nullable=False), sa.Column("description", sa.Text(), server_default="", nullable=False),
        sa.Column("archived", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id"], ["catalog_brands.workspace_id", "catalog_brands.id"]),
        sa.ForeignKeyConstraint(["workspace_id", "category_id"], ["catalog_categories.workspace_id", "catalog_categories.id"]),
        sa.UniqueConstraint("workspace_id", "brand_id", "id", name="uq_catalog_product_scope"),
        sa.CheckConstraint("char_length(name) BETWEEN 1 AND 100 AND char_length(description) <= 2000 AND version > 0", name="catalog_product_limits"),
    )
    op.create_index("ix_catalog_products_listing", "catalog_products", ["workspace_id", "archived", "created_at", "id"])
    op.create_table(
        "catalog_skus", *identity(), *revisions(), workspace(), uuid_column("brand_id"), uuid_column("product_id"),
        sa.Column("code", sa.String(64), nullable=False), sa.Column("name", sa.String(100), nullable=False),
        sa.Column("parameters", postgresql.JSONB(), server_default=sa.text("'[]'::jsonb"), nullable=False),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "product_id"], ["catalog_products.workspace_id", "catalog_products.brand_id", "catalog_products.id"]),
        sa.UniqueConstraint("product_id", "code", name="uq_catalog_sku_code"),
        sa.UniqueConstraint("workspace_id", "brand_id", "product_id", "id", name="uq_catalog_sku_scope"),
        sa.CheckConstraint("char_length(name) BETWEEN 1 AND 100 AND char_length(code) BETWEEN 1 AND 64 AND version > 0 AND jsonb_typeof(parameters) = 'array' AND jsonb_array_length(parameters) <= 30", name="catalog_sku_limits"),
    )
    op.create_index("ix_catalog_skus_workspace_id", "catalog_skus", ["workspace_id"])
    op.create_index("ix_catalog_skus_product_id", "catalog_skus", ["product_id"])
    op.create_table(
        "catalog_media", *identity(), workspace(), uuid_column("brand_id"), uuid_column("product_id", True), uuid_column("sku_id", True),
        sa.Column("uploaded_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("filename", sa.String(255), nullable=False), sa.Column("storage_key", sa.String(64), nullable=False, unique=True),
        sa.Column("mime_type", sa.String(32), nullable=False), sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("width", sa.Integer(), nullable=False), sa.Column("height", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id"], ["catalog_brands.workspace_id", "catalog_brands.id"]),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "product_id"], ["catalog_products.workspace_id", "catalog_products.brand_id", "catalog_products.id"]),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "product_id", "sku_id"], ["catalog_skus.workspace_id", "catalog_skus.brand_id", "catalog_skus.product_id", "catalog_skus.id"]),
        sa.CheckConstraint("sku_id IS NULL OR product_id IS NOT NULL", name="catalog_media_parent"),
        sa.CheckConstraint("mime_type IN ('image/jpeg', 'image/png', 'image/webp') AND size > 0 AND size <= 10485760 AND width > 0 AND height > 0 AND width::bigint * height <= 12000000", name="catalog_media_limits"),
    )
    op.create_index("ix_catalog_media_scope", "catalog_media", ["workspace_id", "brand_id", "product_id", "sku_id"])


def downgrade():
    for table in ["catalog_media", "catalog_skus", "catalog_products", "catalog_categories", "catalog_brands"]:
        op.drop_table(table)
