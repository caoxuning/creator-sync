"""Brand internal workflow, immutable delivery evidence and scoped references."""
from alembic import op

revision = "0004_module04"
down_revision = "0003_module03"
branch_labels = None
depends_on = None


def upgrade():
    op.create_unique_constraint("uq_content_plan_item_brief_scope", "content_plan_items", ["workspace_id", "brand_id", "id"])
    op.execute("""
        CREATE TABLE brand_partners (
            id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 1,
            name varchar(120) NOT NULL, kind varchar(16) NOT NULL, specialty text NOT NULL DEFAULT '',
            contact varchar(500) NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '', archived boolean NOT NULL DEFAULT false,
            CONSTRAINT uq_brand_partner_scope UNIQUE(workspace_id,id),
            CONSTRAINT brand_partner_limits CHECK(kind IN ('person','team') AND version > 0 AND char_length(btrim(name)) BETWEEN 1 AND 120 AND char_length(specialty) <= 4000 AND char_length(contact) <= 500 AND char_length(notes) <= 4000)
        );
        CREATE INDEX ix_brand_partners_listing ON brand_partners(workspace_id,archived,created_at,id);
        CREATE TABLE brand_briefs (
            id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 1,
            brand_id uuid NOT NULL, source_item_id uuid, title varchar(120) NOT NULL,
            objective text NOT NULL DEFAULT '', audience text NOT NULL DEFAULT '', requirements text NOT NULL DEFAULT '',
            channel varchar(24) NOT NULL, content_type varchar(24) NOT NULL, quantity integer NOT NULL,
            due_date date NOT NULL, budget_minor integer NOT NULL DEFAULT 0, status varchar(16) NOT NULL DEFAULT 'draft',
            FOREIGN KEY(workspace_id,brand_id) REFERENCES catalog_brands(workspace_id,id),
            FOREIGN KEY(workspace_id,brand_id,source_item_id) REFERENCES content_plan_items(workspace_id,brand_id,id),
            CONSTRAINT uq_brand_brief_source UNIQUE(source_item_id),
            CONSTRAINT uq_brand_brief_scope UNIQUE(workspace_id,brand_id,id),
            CONSTRAINT brand_brief_state CHECK(status IN ('draft','ready','converted','archived') AND version > 0 AND budget_minor BETWEEN 0 AND 100000000 AND quantity BETWEEN 1 AND 999),
            CONSTRAINT brand_brief_text CHECK(char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(objective) <= 4000 AND char_length(audience) <= 4000 AND char_length(requirements) <= 4000),
            CONSTRAINT brand_brief_type CHECK(channel IN ('xiaohongshu','wechat_video','taobao','douyin','website','other') AND content_type IN ('image','detail_page','short_video','article'))
        );
        CREATE INDEX ix_brand_briefs_listing ON brand_briefs(workspace_id,status,created_at,id);
        CREATE TABLE brand_proposals (
            id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 1,
            brand_id uuid NOT NULL, brief_id uuid NOT NULL, partner_id uuid NOT NULL,
            amount_minor integer NOT NULL, due_date date NOT NULL, notes text NOT NULL DEFAULT '',
            FOREIGN KEY(workspace_id,brand_id,brief_id) REFERENCES brand_briefs(workspace_id,brand_id,id),
            FOREIGN KEY(workspace_id,partner_id) REFERENCES brand_partners(workspace_id,id),
            CONSTRAINT uq_brand_proposal_scope UNIQUE(workspace_id,brand_id,brief_id,partner_id,id),
            CONSTRAINT brand_proposal_limits CHECK(version > 0 AND amount_minor BETWEEN 0 AND 100000000 AND char_length(notes) <= 4000)
        );
        CREATE INDEX ix_brand_proposals_brief ON brand_proposals(brief_id,created_at,id);
        CREATE TABLE brand_projects (
            id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 1,
            brand_id uuid NOT NULL, brief_id uuid NOT NULL, partner_id uuid NOT NULL, proposal_id uuid NOT NULL,
            title varchar(120) NOT NULL, due_date date NOT NULL, amount_minor integer NOT NULL,
            scope_snapshot jsonb NOT NULL, current_scope text NOT NULL, status varchar(16) NOT NULL DEFAULT 'active',
            FOREIGN KEY(workspace_id,brand_id,brief_id) REFERENCES brand_briefs(workspace_id,brand_id,id),
            FOREIGN KEY(workspace_id,brand_id,brief_id,partner_id,proposal_id) REFERENCES brand_proposals(workspace_id,brand_id,brief_id,partner_id,id),
            CONSTRAINT uq_brand_project_brief UNIQUE(brief_id),
            CONSTRAINT uq_brand_project_scope UNIQUE(workspace_id,brand_id,id),
            CONSTRAINT brand_project_limits CHECK(status IN ('active','archived') AND version > 0 AND amount_minor BETWEEN 0 AND 100000000 AND jsonb_typeof(scope_snapshot) = 'object' AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(current_scope) <= 4000)
        );
        CREATE INDEX ix_brand_projects_listing ON brand_projects(workspace_id,status,created_at,id);
        CREATE TABLE brand_tasks (
            id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 1,
            brand_id uuid NOT NULL, project_id uuid NOT NULL, title varchar(120) NOT NULL, specification text NOT NULL DEFAULT '',
            assignee_id uuid REFERENCES users(id), assignee_name varchar(80), due_date date NOT NULL, status varchar(24) NOT NULL DEFAULT 'todo',
            FOREIGN KEY(workspace_id,brand_id,project_id) REFERENCES brand_projects(workspace_id,brand_id,id),
            CONSTRAINT uq_brand_task_scope UNIQUE(workspace_id,brand_id,project_id,id),
            CONSTRAINT brand_task_limits CHECK(status IN ('todo','in_progress','submitted','changes_requested','accepted','cancelled') AND version > 0 AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(specification) <= 4000)
        );
        CREATE INDEX ix_brand_tasks_project ON brand_tasks(project_id,due_date,created_at,id);
        CREATE TABLE brand_submissions (
            id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(),
            brand_id uuid NOT NULL, project_id uuid NOT NULL, task_id uuid NOT NULL, sequence integer NOT NULL,
            note text NOT NULL DEFAULT '', created_by uuid NOT NULL REFERENCES users(id), created_by_name varchar(80) NOT NULL,
            decision varchar(24) NOT NULL DEFAULT 'pending', review_comment text NOT NULL DEFAULT '', reviewed_by uuid REFERENCES users(id), reviewed_at timestamptz,
            FOREIGN KEY(workspace_id,brand_id,project_id,task_id) REFERENCES brand_tasks(workspace_id,brand_id,project_id,id),
            CONSTRAINT uq_brand_submission_sequence UNIQUE(task_id,sequence),
            CONSTRAINT uq_brand_submission_scope UNIQUE(workspace_id,brand_id,project_id,task_id,id),
            CONSTRAINT brand_submission_limits CHECK(sequence > 0 AND char_length(note) <= 4000 AND char_length(review_comment) <= 4000 AND decision IN ('pending','accepted','changes_requested')),
            CONSTRAINT brand_submission_review CHECK((decision = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR (decision != 'pending' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
        );
        CREATE TABLE brand_submission_media (
            submission_id uuid NOT NULL, media_id uuid NOT NULL, workspace_id uuid NOT NULL, brand_id uuid NOT NULL,
            project_id uuid NOT NULL, task_id uuid NOT NULL, position integer NOT NULL,
            PRIMARY KEY(submission_id,media_id),
            FOREIGN KEY(workspace_id,brand_id,project_id,task_id,submission_id) REFERENCES brand_submissions(workspace_id,brand_id,project_id,task_id,id),
            FOREIGN KEY(workspace_id,brand_id,media_id) REFERENCES catalog_media(workspace_id,brand_id,id),
            CONSTRAINT uq_brand_submission_media_position UNIQUE(submission_id,position),
            CONSTRAINT brand_submission_media_position CHECK(position BETWEEN 0 AND 9)
        );
        CREATE INDEX ix_brand_submission_media_source ON brand_submission_media(media_id);
        CREATE TABLE brand_changes (
            id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 1,
            brand_id uuid NOT NULL, project_id uuid NOT NULL, title varchar(120) NOT NULL, reason text NOT NULL, scope text NOT NULL,
            delta_amount_minor integer NOT NULL, new_due_date date, base_project_version integer NOT NULL,
            status varchar(16) NOT NULL DEFAULT 'pending', created_by uuid NOT NULL REFERENCES users(id), reviewed_by uuid REFERENCES users(id), reviewed_at timestamptz,
            FOREIGN KEY(workspace_id,brand_id,project_id) REFERENCES brand_projects(workspace_id,brand_id,id),
            CONSTRAINT brand_change_limits CHECK(status IN ('pending','approved','rejected') AND version > 0 AND base_project_version > 0 AND delta_amount_minor BETWEEN -100000000 AND 100000000 AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(reason) <= 4000 AND char_length(scope) <= 4000),
            CONSTRAINT brand_change_review CHECK((status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR (status != 'pending' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
        );
        CREATE INDEX ix_brand_changes_project ON brand_changes(project_id,status,created_at,id);
        CREATE TABLE brand_asset_favorites (
            id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(),
            brand_id uuid NOT NULL, media_id uuid NOT NULL, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY(workspace_id,brand_id,media_id) REFERENCES catalog_media(workspace_id,brand_id,id) ON DELETE CASCADE,
            CONSTRAINT uq_brand_asset_favorite UNIQUE(workspace_id,user_id,media_id)
        );
    """)


def downgrade():
    for name in ["brand_asset_favorites", "brand_changes", "brand_submission_media", "brand_submissions", "brand_tasks", "brand_projects", "brand_proposals", "brand_briefs", "brand_partners"]:
        op.drop_table(name)
    op.drop_constraint("uq_content_plan_item_brief_scope", "content_plan_items", type_="unique")
