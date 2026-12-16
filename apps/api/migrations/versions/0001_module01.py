"""Initial PostgreSQL accounts, sessions, workspaces, invitations and audit."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001_module01"
down_revision = None
branch_labels = None
depends_on = None


def identity():
    return [sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)]


def upgrade():
    op.create_table("users", *identity(), sa.Column("email", sa.String(254), unique=True, nullable=False), sa.Column("name", sa.String(80), nullable=False), sa.Column("password_hash", sa.String(512), nullable=False), sa.CheckConstraint("char_length(name) BETWEEN 1 AND 80", name="user_name_length"))
    op.create_table("sessions", *identity(), sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False), sa.Column("token_hash", sa.String(64), nullable=False, unique=True), sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False), sa.Column("revoked_at", sa.DateTime(timezone=True)))
    op.create_index("ix_sessions_user_id", "sessions", ["user_id"])
    op.create_index("ix_sessions_expires_at", "sessions", ["expires_at"])
    op.create_table("workspaces", *identity(), sa.Column("name", sa.String(100), nullable=False), sa.Column("kind", sa.String(16), nullable=False), sa.Column("description", sa.Text(), nullable=False, server_default=""), sa.CheckConstraint("kind IN ('client', 'creator')", name="workspace_kind"), sa.CheckConstraint("char_length(name) BETWEEN 1 AND 100", name="workspace_name_length"), sa.CheckConstraint("char_length(description) <= 500", name="workspace_description_length"))
    op.create_table("memberships", *identity(), sa.Column("workspace_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False), sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False), sa.Column("role", sa.String(16), nullable=False), sa.UniqueConstraint("workspace_id", "user_id", name="uq_membership_user"), sa.CheckConstraint("role IN ('owner', 'admin', 'member', 'viewer')", name="membership_role"))
    op.create_index("ix_memberships_workspace_id", "memberships", ["workspace_id"])
    op.create_index("ix_memberships_user_id", "memberships", ["user_id"])
    op.create_index("uq_workspace_owner", "memberships", ["workspace_id"], unique=True, postgresql_where=sa.text("role = 'owner'"))
    op.create_table("invitations", *identity(), sa.Column("workspace_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False), sa.Column("inviter_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False), sa.Column("inviter_membership_id", postgresql.UUID(as_uuid=True), nullable=False), sa.Column("inviter_role", sa.String(16), nullable=False), sa.Column("email", sa.String(254), nullable=False), sa.Column("role", sa.String(16), nullable=False), sa.Column("status", sa.String(16), nullable=False, server_default="pending"), sa.Column("token_hash", sa.String(64), nullable=False, unique=True), sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False), sa.CheckConstraint("role IN ('admin', 'member', 'viewer')", name="invitation_role"), sa.CheckConstraint("status IN ('pending', 'accepted', 'revoked', 'expired')", name="invitation_status"), sa.CheckConstraint("inviter_role IN ('owner', 'admin')", name="invitation_inviter_role"))
    op.create_index("ix_invitations_workspace_id", "invitations", ["workspace_id"])
    op.create_index("ix_invitations_expires_at", "invitations", ["expires_at"])
    op.create_index("uq_pending_invitation", "invitations", ["workspace_id", "email"], unique=True, postgresql_where=sa.text("status = 'pending'"))
    op.create_table("audit_events", *identity(), sa.Column("actor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL")), sa.Column("workspace_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("workspaces.id", ondelete="SET NULL")), sa.Column("action", sa.String(64), nullable=False), sa.Column("details", postgresql.JSONB(), nullable=False))
    op.create_index("ix_audit_events_workspace_id", "audit_events", ["workspace_id"])


def downgrade():
    for table in ["audit_events", "invitations", "memberships", "workspaces", "sessions", "users"]:
        op.drop_table(table)
