"""Internal closure; no historical delivery completion is inferred."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = "0007_brand_internal_closure"
down_revision = "0006_brief_sources"
branch_labels = None
depends_on = None


def identity():
    return [sa.Column("id", UUID(as_uuid=True), primary_key=True), sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())]


def scope():
    return [sa.Column(key, UUID(as_uuid=True), nullable=False) for key in ("workspace_id", "brand_id", "project_id")]


def upgrade():
    for column in (
        sa.Column("terms_version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("delivery_baseline_established", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("source_version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("current_source_snapshot", JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
    ):
        op.add_column("brand_projects", column)
    # Copy only already recorded source facts, never recapture catalog facts or overwrite originals.
    op.execute("UPDATE brand_projects SET current_source_snapshot = COALESCE(scope_snapshot #> '{brief,source_snapshot}', '{}'::jsonb)")
    op.create_table("brand_deliverables", *identity(), *scope(),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("content_type", sa.String(24), nullable=False),
        sa.Column("required_quantity", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "project_id"], ["brand_projects.workspace_id", "brand_projects.brand_id", "brand_projects.id"]),
        sa.UniqueConstraint("workspace_id", "brand_id", "project_id", "id", name="uq_brand_deliverable_scope"),
        sa.CheckConstraint("required_quantity BETWEEN 1 AND 999 AND content_type IN ('image','detail_page','short_video','article') AND char_length(btrim(title)) BETWEEN 1 AND 120", name="brand_deliverable_limits"))
    op.create_index("ix_brand_deliverables_project_id", "brand_deliverables", ["project_id"])
    for column in (
        sa.Column("deliverable_id", UUID(as_uuid=True)),
        sa.Column("handover_required", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("handover_reason", sa.String(64), nullable=False, server_default=""),
        sa.Column("previous_assignee_id", UUID(as_uuid=True), sa.ForeignKey("users.id")),
        sa.Column("previous_assignee_name", sa.String(80)),
        sa.Column("acknowledged_source_version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("assignment_history", JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
    ):
        op.add_column("brand_tasks", column)
    op.create_foreign_key("fk_task_deliverable", "brand_tasks", "brand_deliverables", ["workspace_id", "brand_id", "project_id", "deliverable_id"], ["workspace_id", "brand_id", "project_id", "id"])
    for column in (
        sa.Column("declared_quantity", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("source_version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("deliverable_id", UUID(as_uuid=True)),
    ):
        op.add_column("brand_submissions", column)
    op.create_foreign_key("fk_submission_deliverable", "brand_submissions", "brand_deliverables", ["workspace_id", "brand_id", "project_id", "deliverable_id"], ["workspace_id", "brand_id", "project_id", "id"])
    op.create_check_constraint("brand_submission_quantity", "brand_submissions", "declared_quantity BETWEEN 0 AND 999 AND source_version > 0")
    op.add_column("brand_changes", sa.Column("base_terms_version", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("brand_changes", sa.Column("deliverables", JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")))
    op.create_table("brand_source_versions", *identity(), *scope(),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("snapshot", JSONB(), nullable=False),
        sa.Column("product_id", UUID(as_uuid=True)), sa.Column("sku_id", UUID(as_uuid=True)),
        sa.Column("created_by", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "project_id"], ["brand_projects.workspace_id", "brand_projects.brand_id", "brand_projects.id"]),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "product_id"], ["catalog_products.workspace_id", "catalog_products.brand_id", "catalog_products.id"]),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "product_id", "sku_id"], ["catalog_skus.workspace_id", "catalog_skus.brand_id", "catalog_skus.product_id", "catalog_skus.id"]),
        sa.UniqueConstraint("project_id", "version", name="uq_brand_source_version"),
        sa.UniqueConstraint("workspace_id", "brand_id", "id", name="uq_brand_source_scope"),
        sa.CheckConstraint("version > 0 AND char_length(reason) BETWEEN 1 AND 4000 AND jsonb_typeof(snapshot) = 'object' AND (sku_id IS NULL OR product_id IS NOT NULL)", name="brand_source_limits"))
    op.create_table("brand_source_media",
        sa.Column("source_id", UUID(as_uuid=True), primary_key=True),
        sa.Column("media_id", UUID(as_uuid=True), primary_key=True),
        sa.Column("workspace_id", UUID(as_uuid=True), nullable=False), sa.Column("brand_id", UUID(as_uuid=True), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "source_id"], ["brand_source_versions.workspace_id", "brand_source_versions.brand_id", "brand_source_versions.id"]),
        sa.ForeignKeyConstraint(["workspace_id", "brand_id", "media_id"], ["catalog_media.workspace_id", "catalog_media.brand_id", "catalog_media.id"]),
        sa.UniqueConstraint("source_id", "position", name="uq_brand_source_media_position"),
        sa.CheckConstraint("position BETWEEN 0 AND 9", name="brand_source_media_position"))
    op.create_index("ix_brand_source_media_ref", "brand_source_media", ["media_id"])
    op.create_table("media_cleanup", *identity(),
        sa.Column("storage_key", sa.String(64), nullable=False, unique=True),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_error", sa.String(64), nullable=False, server_default=""))
    # Existing active assignments may already point to removed/read-only members.
    op.execute("""UPDATE brand_tasks t SET handover_required=true, handover_reason='assignee_ineligible',
        previous_assignee_id=t.assignee_id, previous_assignee_name=t.assignee_name
        FROM brand_projects p WHERE p.id=t.project_id AND p.status='active'
        AND t.status NOT IN ('accepted','cancelled') AND t.assignee_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.workspace_id=t.workspace_id
            AND m.user_id=t.assignee_id AND m.role != 'viewer')""")


def downgrade():
    op.drop_table("media_cleanup")
    op.drop_table("brand_source_media")
    op.drop_table("brand_source_versions")
    op.drop_column("brand_changes", "deliverables")
    op.drop_column("brand_changes", "base_terms_version")
    op.drop_constraint("brand_submission_quantity", "brand_submissions", type_="check")
    op.drop_constraint("fk_submission_deliverable", "brand_submissions", type_="foreignkey")
    for key in ("declared_quantity", "source_version", "deliverable_id"):
        op.drop_column("brand_submissions", key)
    op.drop_constraint("fk_task_deliverable", "brand_tasks", type_="foreignkey")
    for key in ("deliverable_id", "handover_required", "handover_reason", "previous_assignee_id", "previous_assignee_name", "acknowledged_source_version", "assignment_history"):
        op.drop_column("brand_tasks", key)
    op.drop_table("brand_deliverables")
    for key in ("terms_version", "delivery_baseline_established", "source_version", "current_source_snapshot"):
        op.drop_column("brand_projects", key)
