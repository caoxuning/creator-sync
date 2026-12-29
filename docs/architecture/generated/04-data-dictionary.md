# Current Model Data Dictionary

Generated from current source, not business acceptance. No database was connected; metadata is model design, not verified deployed DDL. Migration heads are read from files, not alembic_version. No credential values or business rows are read.

Content SHA256: `4b16a3706fc7946f54270bf2d9226e6b696d38b4a7d949450bc098f7ae3e8b76`

Migration script heads: ["0039_platform_security_events"]

Defaults describe definitions only; callables are named, never executed. Sensitive fields describe storage design, not credential values. Composite constraints retain ordered column/target pairs; partial indexes retain PostgreSQL predicates.

## audit_events

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| actor_id | UUID | true | false | null | null | [{"ondelete":"SET NULL","onupdate":null,"target":"users.id"}] | false | false | false |
| workspace_id | UUID | true | false | null | null | [{"ondelete":"SET NULL","onupdate":null,"target":"workspaces.id"}] | false | true | false |
| action | VARCHAR(64) | false | false | null | null | [] | false | false | false |
| details | JSONB | false | false | {"kind":"callable","value":"builtins.dict"} | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["actor_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"SET NULL","onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"SET NULL","onupdate":null,"targets":["workspaces.id"]}`

### Indexes

- `{"columns":["workspace_id"],"dialect_options":{},"expressions":["audit_events.workspace_id"],"name":"ix_audit_events_workspace_id","unique":false}`

## brand_asset_favorites

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"catalog_media.workspace_id"},{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"catalog_media.brand_id"}] | false | false | false |
| media_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"catalog_media.id"}] | false | false | false |
| user_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"users.id"}] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["user_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["users.id"]}`
- `{"columns":["workspace_id","brand_id","media_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["catalog_media.workspace_id","catalog_media.brand_id","catalog_media.id"]}`
- `{"columns":["workspace_id","user_id","media_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_asset_favorite"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`

### Indexes

None.

## brand_brief_media

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| brief_id | UUID | false | true | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"brand_briefs.id"}] | false | false | false |
| media_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_media.id"}] | false | false | false |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"brand_briefs.workspace_id"},{"ondelete":null,"onupdate":null,"target":"catalog_media.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"brand_briefs.brand_id"},{"ondelete":null,"onupdate":null,"target":"catalog_media.brand_id"}] | false | false | false |
| position | INTEGER | false | false | null | null | [] | false | false | false |

### Constraints

- `{"columns":["brief_id","media_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["brief_id","position"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_brief_media_position"}`
- `{"columns":["workspace_id","brand_id","brief_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["brand_briefs.workspace_id","brand_briefs.brand_id","brand_briefs.id"]}`
- `{"columns":["workspace_id","brand_id","media_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_media.workspace_id","catalog_media.brand_id","catalog_media.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"position BETWEEN 0 AND 9","initially":null,"kind":"CheckConstraint","name":"brand_brief_media_position"}`

### Indexes

- `{"columns":["media_id"],"dialect_options":{},"expressions":["brand_brief_media.media_id"],"name":"ix_brand_brief_media_source","unique":false}`

## brand_briefs

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"},{"ondelete":null,"onupdate":null,"target":"catalog_brands.workspace_id"},{"ondelete":null,"onupdate":null,"target":"catalog_products.workspace_id"},{"ondelete":null,"onupdate":null,"target":"catalog_skus.workspace_id"},{"ondelete":null,"onupdate":null,"target":"content_plan_items.workspace_id"},{"ondelete":null,"onupdate":null,"target":"engagements.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_brands.id"},{"ondelete":null,"onupdate":null,"target":"catalog_products.brand_id"},{"ondelete":null,"onupdate":null,"target":"catalog_skus.brand_id"},{"ondelete":null,"onupdate":null,"target":"content_plan_items.brand_id"},{"ondelete":null,"onupdate":null,"target":"engagements.brand_id"}] | false | false | false |
| source_item_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"content_plan_items.id"}] | false | false | false |
| engagement_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"engagements.id"}] | false | true | false |
| demand_version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| product_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_products.id"},{"ondelete":null,"onupdate":null,"target":"catalog_skus.product_id"}] | false | false | false |
| sku_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_skus.id"}] | false | false | false |
| source_snapshot | JSONB | false | false | {"kind":"callable","value":"builtins.dict"} | {"kind":"sql","value":"'{}'::jsonb"} | [] | false | false | false |
| title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| objective | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| audience | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| requirements | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| channel | VARCHAR(24) | false | false | null | null | [] | false | false | false |
| content_type | VARCHAR(24) | false | false | null | null | [] | false | false | false |
| quantity | INTEGER | false | false | null | null | [] | false | false | false |
| due_date | DATE | false | false | null | null | [] | false | false | false |
| budget_minor | INTEGER | false | false | {"kind":"scalar","value":0} | {"kind":"scalar","value":"0"} | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"draft"} | {"kind":"scalar","value":"draft"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["source_item_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_brief_source"}`
- `{"columns":["workspace_id","brand_id","engagement_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":"fk_brief_engagement","ondelete":null,"onupdate":null,"targets":["engagements.workspace_id","engagements.brand_id","engagements.id"]}`
- `{"columns":["workspace_id","brand_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_brief_scope"}`
- `{"columns":["workspace_id","brand_id","product_id","sku_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":"fk_brand_brief_sku","ondelete":null,"onupdate":null,"targets":["catalog_skus.workspace_id","catalog_skus.brand_id","catalog_skus.product_id","catalog_skus.id"]}`
- `{"columns":["workspace_id","brand_id","product_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":"fk_brand_brief_product","ondelete":null,"onupdate":null,"targets":["catalog_products.workspace_id","catalog_products.brand_id","catalog_products.id"]}`
- `{"columns":["workspace_id","brand_id","source_item_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["content_plan_items.workspace_id","content_plan_items.brand_id","content_plan_items.id"]}`
- `{"columns":["workspace_id","brand_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_brands.workspace_id","catalog_brands.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"channel IN ('xiaohongshu', 'wechat_video', 'taobao', 'douyin', 'website', 'other') AND content_type IN ('image', 'detail_page', 'short_video', 'article')","initially":null,"kind":"CheckConstraint","name":"brand_brief_type"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(objective) <= 4000 AND char_length(audience) <= 4000 AND char_length(requirements) <= 4000","initially":null,"kind":"CheckConstraint","name":"brand_brief_text"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"demand_version > 0","initially":null,"kind":"CheckConstraint","name":"brand_brief_demand_version"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(source_snapshot) = 'object'","initially":null,"kind":"CheckConstraint","name":"brand_brief_source_snapshot"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"sku_id IS NULL OR product_id IS NOT NULL","initially":null,"kind":"CheckConstraint","name":"brand_brief_source_parent"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"status IN ('draft', 'ready', 'converted', 'archived') AND version > 0 AND budget_minor BETWEEN 0 AND 100000000 AND quantity BETWEEN 1 AND 999","initially":null,"kind":"CheckConstraint","name":"brand_brief_state"}`

### Indexes

- `{"columns":["engagement_id"],"dialect_options":{},"expressions":["brand_briefs.engagement_id"],"name":"ix_brand_briefs_engagement_id","unique":false}`
- `{"columns":["workspace_id","status","created_at","id"],"dialect_options":{},"expressions":["brand_briefs.workspace_id","brand_briefs.status","brand_briefs.created_at","brand_briefs.id"],"name":"ix_brand_briefs_listing","unique":false}`

## brand_changes

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"},{"ondelete":null,"onupdate":null,"target":"brand_projects.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.brand_id"}] | false | false | false |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | false | false | false |
| title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| reason | TEXT | false | false | null | null | [] | false | false | false |
| scope | TEXT | false | false | null | null | [] | false | false | false |
| delta_amount_minor | INTEGER | false | false | null | null | [] | false | false | false |
| new_due_date | DATE | true | false | null | null | [] | false | false | false |
| base_project_version | INTEGER | false | false | null | null | [] | false | false | false |
| base_terms_version | INTEGER | false | false | {"kind":"scalar","value":0} | {"kind":"scalar","value":"0"} | [] | false | false | false |
| deliverables | JSONB | false | false | {"kind":"callable","value":"builtins.list"} | {"kind":"sql","value":"'[]'::jsonb"} | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"pending"} | {"kind":"scalar","value":"pending"} | [] | false | false | false |
| created_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| reviewed_by | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| reviewed_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["created_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["reviewed_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["workspace_id","brand_id","project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.workspace_id","brand_projects.brand_id","brand_projects.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"(status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR (status != 'pending' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)","initially":null,"kind":"CheckConstraint","name":"brand_change_review"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"status IN ('pending', 'approved', 'rejected') AND version > 0 AND base_project_version > 0 AND delta_amount_minor BETWEEN -100000000 AND 100000000 AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(reason) <= 4000 AND char_length(scope) <= 4000","initially":null,"kind":"CheckConstraint","name":"brand_change_limits"}`

### Indexes

- `{"columns":["project_id","status","created_at","id"],"dialect_options":{},"expressions":["brand_changes.project_id","brand_changes.status","brand_changes.created_at","brand_changes.id"],"name":"ix_brand_changes_project","unique":false}`

## brand_deliverables

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.brand_id"}] | false | false | false |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | false | true | false |
| title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| content_type | VARCHAR(24) | false | false | null | null | [] | false | false | false |
| required_quantity | INTEGER | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id","brand_id","project_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_deliverable_scope"}`
- `{"columns":["workspace_id","brand_id","project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.workspace_id","brand_projects.brand_id","brand_projects.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"required_quantity BETWEEN 1 AND 999 AND content_type IN ('image','detail_page','short_video','article') AND char_length(btrim(title)) BETWEEN 1 AND 120","initially":null,"kind":"CheckConstraint","name":"brand_deliverable_limits"}`

### Indexes

- `{"columns":["project_id"],"dialect_options":{},"expressions":["brand_deliverables.project_id"],"name":"ix_brand_deliverables_project_id","unique":false}`

## brand_partners

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"}] | false | false | false |
| name | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| kind | VARCHAR(16) | false | false | null | null | [] | false | false | false |
| specialty | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| contact | VARCHAR(500) | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| email | VARCHAR(254) | true | false | null | null | [] | false | false | false |
| creator_workspace_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| notes | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| archived | BOOLEAN | false | false | {"kind":"scalar","value":false} | {"kind":"sql","value":"false"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["creator_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_partner_scope"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"kind IN ('person', 'team') AND version > 0 AND char_length(btrim(name)) BETWEEN 1 AND 120 AND char_length(specialty) <= 4000 AND char_length(contact) <= 500 AND char_length(notes) <= 4000","initially":null,"kind":"CheckConstraint","name":"brand_partner_limits"}`

### Indexes

- `{"columns":["workspace_id","archived","created_at","id"],"dialect_options":{},"expressions":["brand_partners.workspace_id","brand_partners.archived","brand_partners.created_at","brand_partners.id"],"name":"ix_brand_partners_listing","unique":false}`

## brand_projects

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| creator_completed_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"},{"ondelete":null,"onupdate":null,"target":"brand_briefs.workspace_id"},{"ondelete":null,"onupdate":null,"target":"brand_proposals.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_briefs.brand_id"},{"ondelete":null,"onupdate":null,"target":"brand_proposals.brand_id"}] | false | false | false |
| brief_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_briefs.id"},{"ondelete":null,"onupdate":null,"target":"brand_proposals.brief_id"}] | false | false | false |
| partner_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_proposals.partner_id"}] | false | false | false |
| proposal_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_proposals.id"}] | false | false | false |
| title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| due_date | DATE | false | false | null | null | [] | false | false | false |
| amount_minor | INTEGER | false | false | null | null | [] | false | false | false |
| scope_snapshot | JSONB | false | false | null | null | [] | false | false | false |
| current_scope | TEXT | false | false | null | null | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"active"} | {"kind":"scalar","value":"active"} | [] | false | false | false |
| terms_version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| delivery_baseline_established | BOOLEAN | false | false | {"kind":"scalar","value":false} | {"kind":"sql","value":"false"} | [] | false | false | false |
| source_version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| current_source_snapshot | JSONB | false | false | {"kind":"callable","value":"builtins.dict"} | {"kind":"sql","value":"'{}'::jsonb"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["brief_id","partner_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_project_brief_partner"}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["proposal_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_project_proposal"}`
- `{"columns":["workspace_id","brand_id","brief_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_project_brief_scope"}`
- `{"columns":["workspace_id","brand_id","brief_id","partner_id","proposal_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_proposals.workspace_id","brand_proposals.brand_id","brand_proposals.brief_id","brand_proposals.partner_id","brand_proposals.id"]}`
- `{"columns":["workspace_id","brand_id","brief_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_briefs.workspace_id","brand_briefs.brand_id","brand_briefs.id"]}`
- `{"columns":["workspace_id","brand_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_project_scope"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"status IN ('active', 'archived') AND version > 0 AND amount_minor BETWEEN 0 AND 100000000 AND jsonb_typeof(scope_snapshot) = 'object' AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(current_scope) <= 4000","initially":null,"kind":"CheckConstraint","name":"brand_project_limits"}`

### Indexes

- `{"columns":["workspace_id","status","created_at","id"],"dialect_options":{},"expressions":["brand_projects.workspace_id","brand_projects.status","brand_projects.created_at","brand_projects.id"],"name":"ix_brand_projects_listing","unique":false}`

## brand_proposals

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"},{"ondelete":null,"onupdate":null,"target":"brand_briefs.workspace_id"},{"ondelete":null,"onupdate":null,"target":"brand_partners.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_briefs.brand_id"}] | false | false | false |
| brief_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_briefs.id"}] | false | false | false |
| partner_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_partners.id"}] | false | false | false |
| external_quote_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperation_quotes.id"}] | true | false | false |
| amount_minor | INTEGER | false | false | null | null | [] | false | false | false |
| quantity | INTEGER | false | false | null | null | [] | false | false | false |
| due_date | DATE | false | false | null | null | [] | false | false | false |
| notes | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["external_quote_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":"fk_proposal_external_quote","ondelete":null,"onupdate":null,"targets":["cooperation_quotes.id"]}`
- `{"columns":["external_quote_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id","brand_id","brief_id","partner_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_proposal_scope"}`
- `{"columns":["workspace_id","brand_id","brief_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_briefs.workspace_id","brand_briefs.brand_id","brand_briefs.id"]}`
- `{"columns":["workspace_id","partner_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_partners.workspace_id","brand_partners.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"quantity BETWEEN 1 AND 999","initially":null,"kind":"CheckConstraint","name":"brand_proposal_quantity"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND amount_minor BETWEEN 0 AND 100000000 AND char_length(notes) <= 4000","initially":null,"kind":"CheckConstraint","name":"brand_proposal_limits"}`

### Indexes

- `{"columns":["brief_id","created_at","id"],"dialect_options":{},"expressions":["brand_proposals.brief_id","brand_proposals.created_at","brand_proposals.id"],"name":"ix_brand_proposals_brief","unique":false}`

## brand_source_media

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| source_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_source_versions.id"}] | false | false | false |
| media_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_media.id"}] | false | false | false |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_source_versions.workspace_id"},{"ondelete":null,"onupdate":null,"target":"catalog_media.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_source_versions.brand_id"},{"ondelete":null,"onupdate":null,"target":"catalog_media.brand_id"}] | false | false | false |
| position | INTEGER | false | false | null | null | [] | false | false | false |

### Constraints

- `{"columns":["source_id","media_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["source_id","position"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_source_media_position"}`
- `{"columns":["workspace_id","brand_id","media_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_media.workspace_id","catalog_media.brand_id","catalog_media.id"]}`
- `{"columns":["workspace_id","brand_id","source_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_source_versions.workspace_id","brand_source_versions.brand_id","brand_source_versions.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"position BETWEEN 0 AND 9","initially":null,"kind":"CheckConstraint","name":"brand_source_media_position"}`

### Indexes

- `{"columns":["media_id"],"dialect_options":{},"expressions":["brand_source_media.media_id"],"name":"ix_brand_source_media_ref","unique":false}`

## brand_source_versions

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.workspace_id"},{"ondelete":null,"onupdate":null,"target":"catalog_products.workspace_id"},{"ondelete":null,"onupdate":null,"target":"catalog_skus.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.brand_id"},{"ondelete":null,"onupdate":null,"target":"catalog_products.brand_id"},{"ondelete":null,"onupdate":null,"target":"catalog_skus.brand_id"}] | false | false | false |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | false | false | false |
| version | INTEGER | false | false | null | null | [] | false | false | false |
| reason | TEXT | false | false | null | null | [] | false | false | false |
| snapshot | JSONB | false | false | null | null | [] | false | false | false |
| product_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_products.id"},{"ondelete":null,"onupdate":null,"target":"catalog_skus.product_id"}] | false | false | false |
| sku_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_skus.id"}] | false | false | false |
| created_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["created_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id","version"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_source_version"}`
- `{"columns":["workspace_id","brand_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_source_scope"}`
- `{"columns":["workspace_id","brand_id","product_id","sku_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_skus.workspace_id","catalog_skus.brand_id","catalog_skus.product_id","catalog_skus.id"]}`
- `{"columns":["workspace_id","brand_id","product_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_products.workspace_id","catalog_products.brand_id","catalog_products.id"]}`
- `{"columns":["workspace_id","brand_id","project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.workspace_id","brand_projects.brand_id","brand_projects.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND char_length(reason) BETWEEN 1 AND 4000 AND jsonb_typeof(snapshot) = 'object' AND (sku_id IS NULL OR product_id IS NOT NULL)","initially":null,"kind":"CheckConstraint","name":"brand_source_limits"}`

### Indexes

None.

## brand_submission_media

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| submission_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_submissions.id"}] | false | false | false |
| media_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_media.id"}] | false | false | false |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_submissions.workspace_id"},{"ondelete":null,"onupdate":null,"target":"catalog_media.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_submissions.brand_id"},{"ondelete":null,"onupdate":null,"target":"catalog_media.brand_id"}] | false | false | false |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_submissions.project_id"}] | false | false | false |
| task_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_submissions.task_id"}] | false | false | false |
| position | INTEGER | false | false | null | null | [] | false | false | false |

### Constraints

- `{"columns":["submission_id","media_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["submission_id","position"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_submission_media_position"}`
- `{"columns":["workspace_id","brand_id","media_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_media.workspace_id","catalog_media.brand_id","catalog_media.id"]}`
- `{"columns":["workspace_id","brand_id","project_id","task_id","submission_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_submissions.workspace_id","brand_submissions.brand_id","brand_submissions.project_id","brand_submissions.task_id","brand_submissions.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"position BETWEEN 0 AND 19","initially":null,"kind":"CheckConstraint","name":"brand_submission_media_position"}`

### Indexes

- `{"columns":["media_id"],"dialect_options":{},"expressions":["brand_submission_media.media_id"],"name":"ix_brand_submission_media_source","unique":false}`

## brand_submissions

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"},{"ondelete":null,"onupdate":null,"target":"brand_deliverables.workspace_id"},{"ondelete":null,"onupdate":null,"target":"brand_tasks.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_deliverables.brand_id"},{"ondelete":null,"onupdate":null,"target":"brand_tasks.brand_id"}] | false | false | false |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_deliverables.project_id"},{"ondelete":null,"onupdate":null,"target":"brand_tasks.project_id"}] | false | false | false |
| task_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_tasks.id"}] | false | false | false |
| sequence | INTEGER | false | false | null | null | [] | false | false | false |
| note | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| created_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| created_by_name | VARCHAR(80) | false | false | null | null | [] | false | false | false |
| decision | VARCHAR(24) | false | false | {"kind":"scalar","value":"pending"} | {"kind":"scalar","value":"pending"} | [] | false | false | false |
| review_comment | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| reviewed_by | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| reviewed_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| declared_quantity | INTEGER | false | false | {"kind":"scalar","value":0} | {"kind":"scalar","value":"0"} | [] | false | false | false |
| source_version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| deliverable_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_deliverables.id"}] | false | false | false |
| artifact_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"page_artifacts.id"}] | true | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["artifact_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["page_artifacts.id"]}`
- `{"columns":["artifact_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["created_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["reviewed_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["task_id","sequence"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_submission_sequence"}`
- `{"columns":["workspace_id","brand_id","project_id","deliverable_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":"fk_submission_deliverable","ondelete":null,"onupdate":null,"targets":["brand_deliverables.workspace_id","brand_deliverables.brand_id","brand_deliverables.project_id","brand_deliverables.id"]}`
- `{"columns":["workspace_id","brand_id","project_id","task_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_submission_scope"}`
- `{"columns":["workspace_id","brand_id","project_id","task_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_tasks.workspace_id","brand_tasks.brand_id","brand_tasks.project_id","brand_tasks.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"(decision = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR (decision != 'pending' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)","initially":null,"kind":"CheckConstraint","name":"brand_submission_review"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"declared_quantity BETWEEN 0 AND 999 AND source_version > 0","initially":null,"kind":"CheckConstraint","name":"brand_submission_quantity"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"sequence > 0 AND char_length(note) <= 4000 AND char_length(review_comment) <= 4000 AND decision IN ('pending', 'accepted', 'changes_requested')","initially":null,"kind":"CheckConstraint","name":"brand_submission_limits"}`

### Indexes

None.

## brand_tasks

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"},{"ondelete":null,"onupdate":null,"target":"brand_deliverables.workspace_id"},{"ondelete":null,"onupdate":null,"target":"brand_projects.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_deliverables.brand_id"},{"ondelete":null,"onupdate":null,"target":"brand_projects.brand_id"}] | false | false | false |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_deliverables.project_id"},{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | false | false | false |
| title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| specification | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| assignee_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| assignee_name | VARCHAR(80) | true | false | null | null | [] | false | false | false |
| due_date | DATE | false | false | null | null | [] | false | false | false |
| status | VARCHAR(24) | false | false | {"kind":"scalar","value":"todo"} | {"kind":"scalar","value":"todo"} | [] | false | false | false |
| deliverable_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_deliverables.id"}] | false | false | false |
| handover_required | BOOLEAN | false | false | {"kind":"scalar","value":false} | {"kind":"sql","value":"false"} | [] | false | false | false |
| handover_reason | VARCHAR(64) | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| previous_assignee_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| previous_assignee_name | VARCHAR(80) | true | false | null | null | [] | false | false | false |
| acknowledged_source_version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| assignment_history | JSONB | false | false | {"kind":"callable","value":"builtins.list"} | {"kind":"sql","value":"'[]'::jsonb"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["assignee_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["previous_assignee_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["workspace_id","brand_id","project_id","deliverable_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":"fk_task_deliverable","ondelete":null,"onupdate":null,"targets":["brand_deliverables.workspace_id","brand_deliverables.brand_id","brand_deliverables.project_id","brand_deliverables.id"]}`
- `{"columns":["workspace_id","brand_id","project_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_brand_task_scope"}`
- `{"columns":["workspace_id","brand_id","project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.workspace_id","brand_projects.brand_id","brand_projects.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"status IN ('todo', 'in_progress', 'submitted', 'changes_requested', 'accepted', 'cancelled') AND version > 0 AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(specification) <= 4000","initially":null,"kind":"CheckConstraint","name":"brand_task_limits"}`

### Indexes

- `{"columns":["project_id","due_date","created_at","id"],"dialect_options":{},"expressions":["brand_tasks.project_id","brand_tasks.due_date","brand_tasks.created_at","brand_tasks.id"],"name":"ix_brand_tasks_project","unique":false}`

## catalog_brands

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"}] | false | true | false |
| name | VARCHAR(100) | false | false | null | null | [] | false | false | false |
| name_key | TEXT | false | false | null | null | [] | false | false | false |
| description | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| guidelines | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| archived | BOOLEAN | false | false | {"kind":"scalar","value":false} | {"kind":"sql","value":"false"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_catalog_brand_scope"}`
- `{"columns":["workspace_id","name_key"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_catalog_brand_name"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(name) BETWEEN 1 AND 100 AND char_length(description) <= 2000 AND char_length(guidelines) <= 4000 AND version > 0","initially":null,"kind":"CheckConstraint","name":"catalog_brand_limits"}`

### Indexes

- `{"columns":["workspace_id"],"dialect_options":{},"expressions":["catalog_brands.workspace_id"],"name":"ix_catalog_brands_workspace_id","unique":false}`

## catalog_categories

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"}] | false | true | false |
| name | VARCHAR(100) | false | false | null | null | [] | false | false | false |
| name_key | TEXT | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_catalog_category_scope"}`
- `{"columns":["workspace_id","name_key"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_catalog_category_name"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(name) BETWEEN 1 AND 100","initially":null,"kind":"CheckConstraint","name":"catalog_category_limits"}`

### Indexes

- `{"columns":["workspace_id"],"dialect_options":{},"expressions":["catalog_categories.workspace_id"],"name":"ix_catalog_categories_workspace_id","unique":false}`

## catalog_media

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"},{"ondelete":null,"onupdate":null,"target":"catalog_brands.workspace_id"},{"ondelete":null,"onupdate":null,"target":"catalog_products.workspace_id"},{"ondelete":null,"onupdate":null,"target":"catalog_skus.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_brands.id"},{"ondelete":null,"onupdate":null,"target":"catalog_products.brand_id"},{"ondelete":null,"onupdate":null,"target":"catalog_skus.brand_id"}] | false | false | false |
| product_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_products.id"},{"ondelete":null,"onupdate":null,"target":"catalog_skus.product_id"}] | false | false | false |
| sku_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_skus.id"}] | false | false | false |
| uploaded_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| effective | BOOLEAN | false | false | {"kind":"scalar","value":true} | {"kind":"sql","value":"true"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| filename | VARCHAR(255) | false | false | null | null | [] | false | false | false |
| storage_key | VARCHAR(64) | false | false | null | null | [] | true | false | false |
| mime_type | VARCHAR(32) | false | false | null | null | [] | false | false | false |
| size | INTEGER | false | false | null | null | [] | false | false | false |
| width | INTEGER | false | false | null | null | [] | false | false | false |
| height | INTEGER | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["storage_key"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["uploaded_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["workspace_id","brand_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_catalog_media_plan_scope"}`
- `{"columns":["workspace_id","brand_id","product_id","sku_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_skus.workspace_id","catalog_skus.brand_id","catalog_skus.product_id","catalog_skus.id"]}`
- `{"columns":["workspace_id","brand_id","product_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_products.workspace_id","catalog_products.brand_id","catalog_products.id"]}`
- `{"columns":["workspace_id","brand_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_brands.workspace_id","catalog_brands.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"mime_type IN ('image/jpeg', 'image/png', 'image/webp') AND size > 0 AND size <= 10485760 AND width > 0 AND height > 0 AND width::bigint * height <= 12000000","initially":null,"kind":"CheckConstraint","name":"catalog_media_limits"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"sku_id IS NULL OR product_id IS NOT NULL","initially":null,"kind":"CheckConstraint","name":"catalog_media_parent"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0","initially":null,"kind":"CheckConstraint","name":"catalog_media_version"}`

### Indexes

- `{"columns":["workspace_id","brand_id","product_id","sku_id"],"dialect_options":{},"expressions":["catalog_media.workspace_id","catalog_media.brand_id","catalog_media.product_id","catalog_media.sku_id"],"name":"ix_catalog_media_scope","unique":false}`

## catalog_products

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"},{"ondelete":null,"onupdate":null,"target":"catalog_brands.workspace_id"},{"ondelete":null,"onupdate":null,"target":"catalog_categories.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_brands.id"}] | false | false | false |
| category_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_categories.id"}] | false | false | false |
| name | VARCHAR(100) | false | false | null | null | [] | false | false | false |
| description | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| archived | BOOLEAN | false | false | {"kind":"scalar","value":false} | {"kind":"sql","value":"false"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id","brand_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_catalog_product_scope"}`
- `{"columns":["workspace_id","brand_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_brands.workspace_id","catalog_brands.id"]}`
- `{"columns":["workspace_id","category_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_categories.workspace_id","catalog_categories.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(name) BETWEEN 1 AND 100 AND char_length(description) <= 2000 AND version > 0","initially":null,"kind":"CheckConstraint","name":"catalog_product_limits"}`

### Indexes

- `{"columns":["workspace_id","archived","created_at","id"],"dialect_options":{},"expressions":["catalog_products.workspace_id","catalog_products.archived","catalog_products.created_at","catalog_products.id"],"name":"ix_catalog_products_listing","unique":false}`

## catalog_skus

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"},{"ondelete":null,"onupdate":null,"target":"catalog_products.workspace_id"}] | false | true | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_products.brand_id"}] | false | false | false |
| product_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_products.id"}] | false | true | false |
| code | VARCHAR(64) | false | false | null | null | [] | false | false | false |
| name | VARCHAR(100) | false | false | null | null | [] | false | false | false |
| parameters | JSONB | false | false | {"kind":"callable","value":"builtins.list"} | {"kind":"sql","value":"'[]'::jsonb"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["product_id","code"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_catalog_sku_code"}`
- `{"columns":["workspace_id","brand_id","product_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_catalog_sku_scope"}`
- `{"columns":["workspace_id","brand_id","product_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_products.workspace_id","catalog_products.brand_id","catalog_products.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(name) BETWEEN 1 AND 100 AND char_length(code) BETWEEN 1 AND 64 AND version > 0 AND jsonb_typeof(parameters) = 'array' AND jsonb_array_length(parameters) <= 30","initially":null,"kind":"CheckConstraint","name":"catalog_sku_limits"}`

### Indexes

- `{"columns":["product_id"],"dialect_options":{},"expressions":["catalog_skus.product_id"],"name":"ix_catalog_skus_product_id","unique":false}`
- `{"columns":["workspace_id"],"dialect_options":{},"expressions":["catalog_skus.workspace_id"],"name":"ix_catalog_skus_workspace_id","unique":false}`

## content_complaint_actions

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| complaint_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"content_complaints.id"}] | false | false | false |
| actor_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| status | TEXT | false | false | null | null | [] | false | false | false |
| reason | TEXT | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["actor_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_complaint_action_request"}`
- `{"columns":["actor_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["complaint_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["content_complaints.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(btrim(reason)) > 0 AND char_length(reason) <= 1000","initially":null,"kind":"CheckConstraint","name":"complaint_action_reason"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(request_payload) = 'object'","initially":null,"kind":"CheckConstraint","name":"complaint_action_json"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"status IN ('reviewing','resolved','rejected')","initially":null,"kind":"CheckConstraint","name":"complaint_action_status"}`

### Indexes

- `{"columns":["complaint_id","created_at","id"],"dialect_options":{},"expressions":["content_complaint_actions.complaint_id","content_complaint_actions.created_at","content_complaint_actions.id"],"name":"ix_complaint_actions_created","unique":false}`

## content_complaints

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| reporter_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| listing_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"market_listings.id"}] | false | false | false |
| published_version | INTEGER | false | false | null | null | [] | false | false | false |
| public_snapshot | JSONB | false | false | null | null | [] | false | false | false |
| category | TEXT | false | false | null | null | [] | false | false | false |
| description | TEXT | false | false | null | null | [] | false | false | false |
| status | TEXT | false | false | null | null | [] | false | false | false |
| version | INTEGER | false | false | null | null | [] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["listing_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["market_listings.id"]}`
- `{"columns":["reporter_id","listing_id","published_version"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_complaint_publication"}`
- `{"columns":["reporter_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_complaint_request"}`
- `{"columns":["reporter_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"category IN ('misleading','rights','inappropriate','other')","initially":null,"kind":"CheckConstraint","name":"complaint_category"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(btrim(description)) > 0 AND char_length(description) <= 2000","initially":null,"kind":"CheckConstraint","name":"complaint_description"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(request_payload) = 'object' AND jsonb_typeof(public_snapshot) = 'object'","initially":null,"kind":"CheckConstraint","name":"complaint_json"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"published_version > 0 AND version > 0","initially":null,"kind":"CheckConstraint","name":"complaint_versions"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"status IN ('submitted','reviewing','resolved','rejected')","initially":null,"kind":"CheckConstraint","name":"complaint_status"}`

### Indexes

- `{"columns":["reporter_id","created_at","id"],"dialect_options":{},"expressions":["content_complaints.reporter_id","content_complaints.created_at","content_complaints.id"],"name":"ix_complaints_reporter_created","unique":false}`
- `{"columns":["status","created_at","id"],"dialect_options":{},"expressions":["content_complaints.status","content_complaints.created_at","content_complaints.id"],"name":"ix_complaints_status_created","unique":false}`

## content_plan_item_media

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| item_id | UUID | false | true | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"content_plan_items.id"}] | false | false | false |
| media_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_media.id"}] | false | false | false |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"content_plan_items.workspace_id"},{"ondelete":null,"onupdate":null,"target":"catalog_media.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"content_plan_items.brand_id"},{"ondelete":null,"onupdate":null,"target":"catalog_media.brand_id"}] | false | false | false |
| plan_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"content_plan_items.plan_id"}] | false | false | false |
| position | INTEGER | false | false | null | null | [] | false | false | false |

### Constraints

- `{"columns":["item_id","media_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["item_id","position"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_content_plan_media_position"}`
- `{"columns":["workspace_id","brand_id","media_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_media.workspace_id","catalog_media.brand_id","catalog_media.id"]}`
- `{"columns":["workspace_id","brand_id","plan_id","item_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["content_plan_items.workspace_id","content_plan_items.brand_id","content_plan_items.plan_id","content_plan_items.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"position BETWEEN 0 AND 9","initially":null,"kind":"CheckConstraint","name":"content_plan_media_position"}`

### Indexes

- `{"columns":["media_id"],"dialect_options":{},"expressions":["content_plan_item_media.media_id"],"name":"ix_content_plan_media_source","unique":false}`

## content_plan_items

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"content_plans.workspace_id"},{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"},{"ondelete":null,"onupdate":null,"target":"catalog_products.workspace_id"},{"ondelete":null,"onupdate":null,"target":"catalog_skus.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"content_plans.brand_id"},{"ondelete":null,"onupdate":null,"target":"catalog_products.brand_id"},{"ondelete":null,"onupdate":null,"target":"catalog_skus.brand_id"}] | false | false | false |
| plan_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"content_plans.id"}] | false | false | false |
| title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| product_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_products.id"},{"ondelete":null,"onupdate":null,"target":"catalog_skus.product_id"}] | false | false | false |
| sku_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_skus.id"}] | false | false | false |
| channel | VARCHAR(24) | false | false | null | null | [] | false | false | false |
| content_type | VARCHAR(24) | false | false | null | null | [] | false | false | false |
| quantity | INTEGER | false | false | null | null | [] | false | false | false |
| specification | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| purpose | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| due_date | DATE | false | false | null | null | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"planned"} | {"kind":"scalar","value":"planned"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id","brand_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_content_plan_item_brief_scope"}`
- `{"columns":["workspace_id","brand_id","plan_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_content_plan_item_scope"}`
- `{"columns":["workspace_id","brand_id","plan_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["content_plans.workspace_id","content_plans.brand_id","content_plans.id"]}`
- `{"columns":["workspace_id","brand_id","product_id","sku_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_skus.workspace_id","catalog_skus.brand_id","catalog_skus.product_id","catalog_skus.id"]}`
- `{"columns":["workspace_id","brand_id","product_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_products.workspace_id","catalog_products.brand_id","catalog_products.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"channel IN ('xiaohongshu', 'wechat_video', 'taobao', 'douyin', 'website', 'other')","initially":null,"kind":"CheckConstraint","name":"content_plan_item_channel"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(btrim(title)) BETWEEN 1 AND 120 AND quantity BETWEEN 1 AND 999 AND char_length(specification) <= 1000 AND char_length(purpose) <= 1000 AND version > 0","initially":null,"kind":"CheckConstraint","name":"content_plan_item_limits"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"content_type IN ('image', 'detail_page', 'short_video', 'article')","initially":null,"kind":"CheckConstraint","name":"content_plan_item_type"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"sku_id IS NULL OR product_id IS NOT NULL","initially":null,"kind":"CheckConstraint","name":"content_plan_item_parent"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"status IN ('planned', 'cancelled')","initially":null,"kind":"CheckConstraint","name":"content_plan_item_status"}`

### Indexes

- `{"columns":["plan_id","due_date","created_at","id"],"dialect_options":{},"expressions":["content_plan_items.plan_id","content_plan_items.due_date","content_plan_items.created_at","content_plan_items.id"],"name":"ix_content_plan_items_plan","unique":false}`
- `{"columns":["workspace_id","due_date","created_at","id"],"dialect_options":{},"expressions":["content_plan_items.workspace_id","content_plan_items.due_date","content_plan_items.created_at","content_plan_items.id"],"name":"ix_content_plan_items_calendar","unique":false}`

## content_plans

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"},{"ondelete":null,"onupdate":null,"target":"catalog_brands.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_brands.id"}] | false | false | false |
| name | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| description | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| start_date | DATE | false | false | null | null | [] | false | false | false |
| end_date | DATE | false | false | null | null | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"draft"} | {"kind":"scalar","value":"draft"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id","brand_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_content_plan_scope"}`
- `{"columns":["workspace_id","brand_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_brands.workspace_id","catalog_brands.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(btrim(name)) BETWEEN 1 AND 120 AND char_length(description) <= 2000 AND version > 0","initially":null,"kind":"CheckConstraint","name":"content_plan_limits"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"end_date >= start_date AND end_date - start_date <= 365","initially":null,"kind":"CheckConstraint","name":"content_plan_period"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"status IN ('draft', 'active', 'archived')","initially":null,"kind":"CheckConstraint","name":"content_plan_status"}`

### Indexes

- `{"columns":["workspace_id","status","created_at","id"],"dialect_options":{},"expressions":["content_plans.workspace_id","content_plans.status","content_plans.created_at","content_plans.id"],"name":"ix_content_plans_listing","unique":false}`

## cooperation_changes

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cooperation_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.id"}] | false | false | false |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.project_id"}] | false | false | false |
| brand_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.brand_workspace_id"}] | false | false | false |
| creator_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.creator_workspace_id"}] | false | false | false |
| title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| reason | TEXT | false | false | null | null | [] | false | false | false |
| scope | TEXT | false | false | null | null | [] | false | false | false |
| delta_amount_minor | INTEGER | false | false | null | null | [] | false | false | false |
| new_due_date | DATE | true | false | null | null | [] | false | false | false |
| deliverables | JSONB | false | false | {"kind":"callable","value":"builtins.list"} | {"kind":"sql","value":"'[]'::jsonb"} | [] | false | false | false |
| base_terms_version | INTEGER | false | false | null | null | [] | false | false | false |
| base_scope | TEXT | false | false | null | null | [] | false | false | false |
| base_amount_minor | INTEGER | false | false | null | null | [] | false | false | false |
| base_due_date | DATE | false | false | null | null | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"pending"} | {"kind":"scalar","value":"pending"} | [] | false | false | false |
| proposed_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| proposed_by_name | VARCHAR(80) | false | false | null | null | [] | false | false | false |
| proposed_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| brand_confirmed_by | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| brand_confirmed_by_name | VARCHAR(80) | true | false | null | null | [] | false | false | false |
| brand_confirmed_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| brand_confirmed_workspace_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| brand_confirmation_version | INTEGER | true | false | null | null | [] | false | false | false |
| creator_confirmed_by | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| creator_confirmed_by_name | VARCHAR(80) | true | false | null | null | [] | false | false | false |
| creator_confirmed_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| creator_confirmed_workspace_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| creator_confirmation_version | INTEGER | true | false | null | null | [] | false | false | false |
| decision_comment | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| decided_by | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| decided_workspace_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| decided_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["brand_confirmed_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["brand_confirmed_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["cooperation_id","project_id","brand_workspace_id","creator_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":"fk_change_cooperation_scope","ondelete":null,"onupdate":null,"targets":["cooperations.id","cooperations.project_id","cooperations.brand_workspace_id","cooperations.creator_workspace_id"]}`
- `{"columns":["creator_confirmed_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["creator_confirmed_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["decided_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["decided_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["proposed_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["proposed_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"(brand_confirmed_by IS NULL AND brand_confirmed_by_name IS NULL AND brand_confirmed_at IS NULL AND brand_confirmed_workspace_id IS NULL AND brand_confirmation_version IS NULL) OR (brand_confirmed_by IS NOT NULL AND brand_confirmed_by_name IS NOT NULL AND brand_confirmed_at IS NOT NULL AND brand_confirmed_workspace_id IS NOT NULL AND brand_confirmed_workspace_id = brand_workspace_id AND brand_confirmation_version IS NOT NULL AND brand_confirmation_version > 0 AND brand_confirmation_version < version)","initially":null,"kind":"CheckConstraint","name":"cooperation_change_brand_confirmation"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"(creator_confirmed_by IS NULL AND creator_confirmed_by_name IS NULL AND creator_confirmed_at IS NULL AND creator_confirmed_workspace_id IS NULL AND creator_confirmation_version IS NULL) OR (creator_confirmed_by IS NOT NULL AND creator_confirmed_by_name IS NOT NULL AND creator_confirmed_at IS NOT NULL AND creator_confirmed_workspace_id IS NOT NULL AND creator_confirmed_workspace_id = creator_workspace_id AND creator_confirmation_version IS NOT NULL AND creator_confirmation_version > 0 AND creator_confirmation_version < version)","initially":null,"kind":"CheckConstraint","name":"cooperation_change_creator_confirmation"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"(status = 'applied' AND brand_confirmed_by IS NOT NULL AND creator_confirmed_by IS NOT NULL) OR (status != 'applied' AND NOT (brand_confirmed_by IS NOT NULL AND creator_confirmed_by IS NOT NULL))","initially":null,"kind":"CheckConstraint","name":"cooperation_change_application"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"(status IN ('pending','applied') AND decided_by IS NULL AND decided_workspace_id IS NULL AND decided_at IS NULL AND decision_comment = '') OR (status IN ('rejected','withdrawn') AND decided_by IS NOT NULL AND decided_workspace_id IS NOT NULL AND decided_workspace_id IN (brand_workspace_id, creator_workspace_id) AND decided_at IS NOT NULL AND (status != 'rejected' OR char_length(btrim(decision_comment)) > 0))","initially":null,"kind":"CheckConstraint","name":"cooperation_change_decision"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"cooperation_change_deliveries_valid(deliverables)","initially":null,"kind":"CheckConstraint","name":"cooperation_change_deliveries"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"proposed_workspace_id IN (brand_workspace_id, creator_workspace_id)","initially":null,"kind":"CheckConstraint","name":"cooperation_change_proposer"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"status IN ('pending','applied','rejected','withdrawn') AND version > 0 AND base_terms_version > 0 AND base_amount_minor BETWEEN 0 AND 100000000 AND delta_amount_minor BETWEEN -100000000 AND 100000000 AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(btrim(reason)) BETWEEN 1 AND 4000 AND char_length(btrim(scope)) BETWEEN 1 AND 4000 AND char_length(base_scope) <= 4000 AND char_length(decision_comment) <= 4000","initially":null,"kind":"CheckConstraint","name":"cooperation_change_limits"}`

### Indexes

- `{"columns":["cooperation_id","created_at","id"],"dialect_options":{},"expressions":["cooperation_changes.cooperation_id","cooperation_changes.created_at","cooperation_changes.id"],"name":"ix_cooperation_changes_listing","unique":false}`
- `{"columns":["project_id"],"dialect_options":{"postgresql_where":"status = 'pending'"},"expressions":["cooperation_changes.project_id"],"name":"ix_cooperation_changes_pending","unique":false}`

## cooperation_dispute_entries

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dispute_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperation_disputes.id"}] | false | false | false |
| sequence | INTEGER | false | false | null | null | [] | false | false | false |
| kind | VARCHAR(16) | false | false | null | null | [] | false | false | false |
| body | TEXT | false | false | null | null | [] | false | false | false |
| actor_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| actor_name | VARCHAR(80) | false | false | null | null | [] | false | false | false |
| actor_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["actor_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["actor_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["dispute_id","sequence"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_dispute_entry_sequence"}`
- `{"columns":["dispute_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["cooperation_disputes.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"sequence > 0 AND kind IN ('opened','note','resolved','reopened') AND char_length(btrim(body)) BETWEEN 1 AND 4000","initially":null,"kind":"CheckConstraint","name":"dispute_entry_limits"}`

### Indexes

None.

## cooperation_disputes

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cooperation_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.id"}] | false | false | false |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.project_id"}] | false | false | false |
| brand_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.brand_workspace_id"}] | false | false | false |
| creator_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.creator_workspace_id"}] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| cooperation_version | INTEGER | false | false | null | null | [] | false | false | false |
| opened_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| reason | TEXT | false | false | null | null | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"open"} | {"kind":"scalar","value":"open"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["cooperation_id","project_id","brand_workspace_id","creator_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":"fk_dispute_scope","ondelete":null,"onupdate":null,"targets":["cooperations.id","cooperations.project_id","cooperations.brand_workspace_id","cooperations.creator_workspace_id"]}`
- `{"columns":["cooperation_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_dispute_request"}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["opened_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"status IN ('open','resolved') AND version > 0 AND cooperation_version > 0 AND char_length(btrim(reason)) BETWEEN 1 AND 4000","initially":null,"kind":"CheckConstraint","name":"dispute_limits"}`

### Indexes

- `{"columns":["cooperation_id"],"dialect_options":{"postgresql_where":"status = 'open'"},"expressions":["cooperation_disputes.cooperation_id"],"name":"uq_dispute_one_open","unique":true}`

## cooperation_events

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cooperation_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.id"}] | false | false | false |
| action | VARCHAR(48) | false | false | null | null | [] | false | false | false |
| actor_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| actor_name | VARCHAR(80) | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["actor_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["cooperation_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["cooperations.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`

### Indexes

None.

## cooperation_media

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cooperation_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.id"}] | false | false | false |
| media_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_media.id"}] | false | false | false |
| brand_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_media.workspace_id"},{"ondelete":null,"onupdate":null,"target":"cooperations.brand_workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_media.brand_id"},{"ondelete":null,"onupdate":null,"target":"cooperations.brand_id"}] | false | false | false |
| position | INTEGER | false | false | null | null | [] | false | false | false |

### Constraints

- `{"columns":["brand_workspace_id","brand_id","cooperation_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["cooperations.brand_workspace_id","cooperations.brand_id","cooperations.id"]}`
- `{"columns":["brand_workspace_id","brand_id","media_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_media.workspace_id","catalog_media.brand_id","catalog_media.id"]}`
- `{"columns":["cooperation_id","media_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["cooperation_id","position"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_cooperation_media_position"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"position BETWEEN 0 AND 9","initially":null,"kind":"CheckConstraint","name":"cooperation_media_position"}`

### Indexes

- `{"columns":["media_id"],"dialect_options":{},"expressions":["cooperation_media.media_id"],"name":"ix_cooperation_media_ref","unique":false}`

## cooperation_quotes

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cooperation_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.id"}] | false | false | false |
| sequence | INTEGER | false | false | null | null | [] | false | false | false |
| status | VARCHAR(24) | false | false | {"kind":"scalar","value":"draft"} | {"kind":"scalar","value":"draft"} | [] | false | false | false |
| amount_minor | INTEGER | false | false | null | null | [] | false | false | false |
| quantity | INTEGER | false | false | null | null | [] | false | false | false |
| due_date | DATE | false | false | null | null | [] | false | false | false |
| scope | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| revision_limit | INTEGER | false | false | null | null | [] | false | false | false |
| notes | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| comment | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| created_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| created_by_name | VARCHAR(80) | false | false | null | null | [] | false | false | false |
| submitted_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| valid_until | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| line_items | JSONB | false | false | {"kind":"callable","value":"builtins.list"} | {"kind":"scalar","value":"[]"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["cooperation_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_cooperation_quote_scope"}`
- `{"columns":["cooperation_id","sequence"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_cooperation_quote_sequence"}`
- `{"columns":["cooperation_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["cooperations.id"]}`
- `{"columns":["created_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"quantity BETWEEN 1 AND 999","initially":null,"kind":"CheckConstraint","name":"cooperation_quote_quantity"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"status IN ('draft','submitted','changes_requested') AND version > 0 AND sequence > 0 AND amount_minor BETWEEN 0 AND 100000000 AND revision_limit BETWEEN 0 AND 99 AND char_length(scope) <= 4000 AND char_length(notes) <= 4000 AND char_length(comment) <= 4000","initially":null,"kind":"CheckConstraint","name":"cooperation_quote_limits"}`

### Indexes

None.

## cooperation_terminations

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cooperation_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.id"}] | true | false | false |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.project_id"}] | true | false | false |
| brand_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.brand_workspace_id"}] | false | false | false |
| creator_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.creator_workspace_id"}] | false | false | false |
| proposed_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| reason | TEXT | false | false | null | null | [] | false | false | false |
| base_terms_version | INTEGER | false | false | null | null | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"pending"} | {"kind":"scalar","value":"pending"} | [] | false | false | false |
| brand_confirmed_by | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| creator_confirmed_by | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| brand_confirmed_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| creator_confirmed_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| brand_confirmation_version | INTEGER | true | false | null | null | [] | false | false | false |
| creator_confirmation_version | INTEGER | true | false | null | null | [] | false | false | false |
| terminated_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| attempts | JSONB | false | false | {"kind":"callable","value":"builtins.list"} | {"kind":"sql","value":"'[]'::jsonb"} | [] | false | false | false |
| released_quantity | INTEGER | false | false | {"kind":"scalar","value":0} | {"kind":"scalar","value":"0"} | [] | false | false | false |
| retained_quantity | INTEGER | false | false | {"kind":"scalar","value":0} | {"kind":"scalar","value":"0"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["brand_confirmed_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["cooperation_id","project_id","brand_workspace_id","creator_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":"fk_termination_scope","ondelete":null,"onupdate":null,"targets":["cooperations.id","cooperations.project_id","cooperations.brand_workspace_id","cooperations.creator_workspace_id"]}`
- `{"columns":["cooperation_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["creator_confirmed_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["proposed_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"(status = 'terminated') = (brand_confirmed_by IS NOT NULL AND creator_confirmed_by IS NOT NULL)","initially":null,"kind":"CheckConstraint","name":"termination_signatures"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"released_quantity >= 0 AND retained_quantity >= 0","initially":null,"kind":"CheckConstraint","name":"termination_quantities"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"status IN ('pending','terminated','withdrawn') AND version > 0 AND base_terms_version > 0 AND char_length(btrim(reason)) BETWEEN 1 AND 4000","initially":null,"kind":"CheckConstraint","name":"termination_limits"}`

### Indexes

None.

## cooperations

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| brand_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_briefs.workspace_id"},{"ondelete":null,"onupdate":null,"target":"brand_partners.workspace_id"},{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| creator_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_briefs.brand_id"}] | false | false | false |
| brief_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_briefs.id"}] | false | false | false |
| partner_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_partners.id"}] | false | false | false |
| brief_version | INTEGER | false | false | null | null | [] | false | false | false |
| brief_demand_version | INTEGER | false | false | null | null | [] | false | false | false |
| title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"pending"} | {"kind":"scalar","value":"pending"} | [] | false | false | false |
| expires_at | TIMESTAMP WITH TIME ZONE | false | false | null | null | [] | false | false | false |
| shared_brief | JSONB | false | false | null | null | [] | false | false | false |
| shared_media_snapshot | JSONB | false | false | {"kind":"callable","value":"builtins.list"} | {"kind":"sql","value":"'[]'::jsonb"} | [] | false | false | false |
| proposal_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_proposals.id"}] | true | false | false |
| project_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | true | false | false |
| confirmed_quote_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperation_quotes.id"}] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [{"ondelete":null,"onupdate":null,"target":"cooperation_quotes.cooperation_id"}] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["brand_workspace_id","brand_id","brief_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_briefs.workspace_id","brand_briefs.brand_id","brand_briefs.id"]}`
- `{"columns":["brand_workspace_id","brand_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_cooperation_scope"}`
- `{"columns":["brand_workspace_id","partner_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_partners.workspace_id","brand_partners.id"]}`
- `{"columns":["brand_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["creator_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["id","confirmed_quote_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":"fk_cooperation_confirmed_quote","ondelete":null,"onupdate":null,"targets":["cooperation_quotes.cooperation_id","cooperation_quotes.id"]}`
- `{"columns":["id","project_id","brand_workspace_id","creator_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_cooperation_change_scope"}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["proposal_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_proposals.id"]}`
- `{"columns":["proposal_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"(status = 'confirmed' AND proposal_id IS NOT NULL AND project_id IS NOT NULL AND confirmed_quote_id IS NOT NULL) OR (status != 'confirmed' AND proposal_id IS NULL AND project_id IS NULL AND confirmed_quote_id IS NULL)","initially":null,"kind":"CheckConstraint","name":"cooperation_confirmation"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"brief_demand_version > 0","initially":null,"kind":"CheckConstraint","name":"cooperation_demand_version"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"status IN ('pending','accepted','declined','revoked','expired','confirmed') AND version > 0 AND brief_version > 0 AND brand_workspace_id != creator_workspace_id","initially":null,"kind":"CheckConstraint","name":"cooperation_state"}`

### Indexes

- `{"columns":["brand_workspace_id","created_at","id"],"dialect_options":{},"expressions":["cooperations.brand_workspace_id","cooperations.created_at","cooperations.id"],"name":"ix_cooperations_brand","unique":false}`
- `{"columns":["brief_id","creator_workspace_id"],"dialect_options":{"postgresql_where":"status IN ('pending','accepted','confirmed')"},"expressions":["cooperations.brief_id","cooperations.creator_workspace_id"],"name":"uq_cooperation_open","unique":true}`
- `{"columns":["creator_workspace_id","created_at","id"],"dialect_options":{},"expressions":["cooperations.creator_workspace_id","cooperations.created_at","cooperations.id"],"name":"ix_cooperations_creator","unique":false}`

## creative_plans

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | true | false | false |
| creator_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| draft | JSONB | false | false | null | null | [] | false | false | false |
| draft_source_version | INTEGER | false | false | null | null | [] | false | false | false |
| confirmed_revision_id | UUID | true | false | null | null | [] | false | false | false |
| task_links | JSONB | false | false | {"kind":"callable","value":"builtins.list"} | {"kind":"sql","value":"'[]'::jsonb"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["creator_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(draft) = 'object' AND jsonb_typeof(task_links) = 'array' AND jsonb_array_length(task_links) <= 200","initially":null,"kind":"CheckConstraint","name":"creative_plan_content"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND draft_source_version > 0","initially":null,"kind":"CheckConstraint","name":"creative_plan_versions"}`

### Indexes

None.

## creative_revisions

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| plan_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"creative_plans.id"}] | false | false | false |
| sequence | INTEGER | false | false | null | null | [] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| content | JSONB | false | false | null | null | [] | false | false | false |
| source_version | INTEGER | false | false | null | null | [] | false | false | false |
| status | VARCHAR(24) | false | false | {"kind":"scalar","value":"pending"} | {"kind":"scalar","value":"pending"} | [] | false | false | false |
| review_note | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| reviewed_by | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| reviewed_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["plan_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_creative_revision_request"}`
- `{"columns":["plan_id","sequence"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_creative_revision_sequence"}`
- `{"columns":["plan_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["creative_plans.id"]}`
- `{"columns":["reviewed_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(content) = 'object' AND jsonb_typeof(request_payload) = 'object' AND char_length(review_note) <= 2000","initially":null,"kind":"CheckConstraint","name":"creative_revision_content"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"sequence BETWEEN 1 AND 50 AND source_version > 0 AND status IN ('pending','confirmed','changes_requested','superseded')","initially":null,"kind":"CheckConstraint","name":"creative_revision_state"}`

### Indexes

None.

## creator_production_submissions

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"},{"ondelete":null,"onupdate":null,"target":"creator_production_tasks.project_id"}] | false | false | false |
| task_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"creator_production_tasks.id"}] | false | false | false |
| brand_submission_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_submissions.id"}] | true | false | false |
| media_ids | JSONB | false | false | null | null | [] | false | false | false |
| artifact_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"page_artifacts.id"}] | true | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["artifact_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["page_artifacts.id"]}`
- `{"columns":["artifact_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["brand_submission_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_submissions.id"]}`
- `{"columns":["brand_submission_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id","task_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["creator_production_tasks.project_id","creator_production_tasks.id"]}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(media_ids) = 'array' AND ((artifact_id IS NULL AND jsonb_array_length(media_ids) BETWEEN 0 AND 10) OR (artifact_id IS NOT NULL AND jsonb_array_length(media_ids) = 0))","initially":null,"kind":"CheckConstraint","name":"creator_submission_limits"}`

### Indexes

None.

## creator_production_tasks

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | false | false | false |
| title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| specification | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| assignee_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| assignee_name | VARCHAR(80) | true | false | null | null | [] | false | false | false |
| due_date | DATE | false | false | null | null | [] | false | false | false |
| deliverable_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_deliverables.id"}] | false | false | false |
| status | VARCHAR(24) | false | false | {"kind":"scalar","value":"todo"} | {"kind":"scalar","value":"todo"} | [] | false | false | false |
| brand_task_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_tasks.id"}] | true | false | false |
| draft_note | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| draft_quantity | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| draft_media_ids | JSONB | false | false | {"kind":"callable","value":"builtins.list"} | {"kind":"sql","value":"'[]'::jsonb"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["assignee_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["brand_task_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_tasks.id"]}`
- `{"columns":["brand_task_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["deliverable_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_deliverables.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_creator_task_scope"}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND status IN ('todo','in_progress','submitted','changes_requested','accepted','cancelled') AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(specification) <= 4000 AND char_length(draft_note) <= 4000 AND draft_quantity BETWEEN 1 AND 999 AND jsonb_typeof(draft_media_ids) = 'array' AND jsonb_array_length(draft_media_ids) <= 10","initially":null,"kind":"CheckConstraint","name":"creator_task_limits"}`

### Indexes

- `{"columns":["project_id","assignee_id"],"dialect_options":{},"expressions":["creator_production_tasks.project_id","creator_production_tasks.assignee_id"],"name":"ix_creator_tasks_project","unique":false}`

## creator_production_uploads

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | false | false | false |
| uploaded_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| filename | VARCHAR(255) | false | false | null | null | [] | false | false | false |
| storage_key | VARCHAR(64) | false | false | null | null | [] | true | false | false |
| mime_type | VARCHAR(32) | false | false | null | null | [] | false | false | false |
| size | INTEGER | false | false | null | null | [] | false | false | false |
| width | INTEGER | false | false | null | null | [] | false | false | false |
| height | INTEGER | false | false | null | null | [] | false | false | false |
| published_media_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_media.id"}] | true | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["published_media_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_media.id"]}`
- `{"columns":["published_media_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["storage_key"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["uploaded_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"mime_type IN ('image/jpeg','image/png','image/webp') AND size BETWEEN 1 AND 10485760 AND width > 0 AND height > 0 AND width::bigint * height <= 12000000","initially":null,"kind":"CheckConstraint","name":"creator_upload_limits"}`

### Indexes

- `{"columns":["project_id"],"dialect_options":{},"expressions":["creator_production_uploads.project_id"],"name":"ix_creator_uploads_project","unique":false}`

## creator_profiles

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | true | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"}] | false | false | false |
| bio | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| specialty | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| contact_email | VARCHAR(254) | true | false | null | null | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND char_length(bio) <= 4000 AND char_length(specialty) <= 4000","initially":null,"kind":"CheckConstraint","name":"creator_profile_limits"}`

### Indexes

None.

## detail_page_documents

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| task_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"creator_production_tasks.id"},{"ondelete":null,"onupdate":null,"target":"creator_production_tasks.id"}] | true | false | false |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"},{"ondelete":null,"onupdate":null,"target":"creator_production_tasks.project_id"}] | false | false | false |
| creator_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| draft | JSONB | false | false | null | null | [] | false | false | false |
| draft_source_version | INTEGER | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["creator_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id","task_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["creator_production_tasks.project_id","creator_production_tasks.id"]}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["task_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["creator_production_tasks.id"]}`
- `{"columns":["task_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(draft) = 'object'","initially":null,"kind":"CheckConstraint","name":"page_document_content"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND draft_source_version > 0","initially":null,"kind":"CheckConstraint","name":"page_document_versions"}`

### Indexes

None.

## detail_page_versions

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| document_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"detail_page_documents.id"}] | false | false | false |
| sequence | INTEGER | false | false | null | null | [] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| content | JSONB | false | false | null | null | [] | false | false | false |
| source_version | INTEGER | false | false | null | null | [] | false | false | false |
| manifest | JSONB | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["document_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_page_version_request"}`
- `{"columns":["document_id","sequence"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_page_version_sequence"}`
- `{"columns":["document_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["detail_page_documents.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(content) = 'object' AND jsonb_typeof(request_payload) = 'object' AND jsonb_typeof(manifest) = 'array' AND jsonb_array_length(manifest) <= 20","initially":null,"kind":"CheckConstraint","name":"page_version_content"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"sequence BETWEEN 1 AND 50 AND source_version > 0","initially":null,"kind":"CheckConstraint","name":"page_version_numbers"}`

### Indexes

None.

## engagements

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"},{"ondelete":null,"onupdate":null,"target":"catalog_brands.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_brands.id"}] | false | false | false |
| title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| description | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id","brand_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_engagement_scope"}`
- `{"columns":["workspace_id","brand_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_brands.workspace_id","catalog_brands.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(description) <= 4000","initially":null,"kind":"CheckConstraint","name":"engagement_limits"}`

### Indexes

- `{"columns":["workspace_id","created_at","id"],"dialect_options":{},"expressions":["engagements.workspace_id","engagements.created_at","engagements.id"],"name":"ix_engagements_listing","unique":false}`

## evidence_embedding

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"}] | false | false | false |
| project_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"brand_projects.id"}] | false | false | false |
| evidence_id | VARCHAR(200) | false | false | null | null | [] | false | false | false |
| kind | VARCHAR(8) | false | false | null | null | [] | false | false | false |
| source_version | INTEGER | false | false | null | null | [] | false | false | false |
| media_id | UUID | true | false | null | null | [] | false | false | false |
| media_kind | VARCHAR(8) | true | false | null | null | [] | false | false | false |
| content_sha256 | VARCHAR(64) | false | false | null | null | [] | false | false | false |
| model_fingerprint | VARCHAR(64) | false | false | null | null | [] | false | false | false |
| vector | REAL[] | false | false | null | null | [] | false | false | false |
| vector_dimension | INTEGER | false | false | {"kind":"scalar","value":2048} | {"kind":"scalar","value":"2048"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["workspace_id","project_id","evidence_id","source_version","content_sha256","model_fingerprint"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_evidence_embedding_key"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"source_version > 0 AND vector_dimension = 2048 AND cardinality(vector) = 2048 AND char_length(content_sha256) = 64 AND char_length(model_fingerprint) = 64 AND ((kind = 'text' AND media_id IS NULL AND media_kind IS NULL) OR (kind = 'image' AND media_id IS NOT NULL AND media_kind IN ('shared', 'upload')))","initially":null,"kind":"CheckConstraint","name":"evidence_embedding_limits"}`

### Indexes

- `{"columns":["workspace_id","project_id","source_version","model_fingerprint"],"dialect_options":{},"expressions":["evidence_embedding.workspace_id","evidence_embedding.project_id","evidence_embedding.source_version","evidence_embedding.model_fingerprint"],"name":"ix_evidence_embedding_lookup","unique":false}`

## evidence_index_runs

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"}] | false | false | false |
| project_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"brand_projects.id"}] | false | false | false |
| task_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"creator_production_tasks.id"}] | false | false | false |
| status | VARCHAR(12) | false | false | null | null | [] | false | false | false |
| failure_code | VARCHAR(64) | true | false | null | null | [] | false | false | false |
| latency_ms | INTEGER | false | false | null | null | [] | false | false | false |
| candidates | INTEGER | false | false | {"kind":"scalar","value":0} | {"kind":"scalar","value":"0"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["task_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["creator_production_tasks.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"status IN ('succeeded','failed') AND latency_ms >= 0 AND candidates >= 0 AND ((status = 'failed') = (failure_code IS NOT NULL)) AND (failure_code IS NULL OR failure_code IN ('evidence_index_not_found','evidence_index_unavailable'))","initially":null,"kind":"CheckConstraint","name":"evidence_index_run_state"}`

### Indexes

- `{"columns":["status"],"dialect_options":{},"expressions":["evidence_index_runs.status"],"name":"ix_evidence_index_runs_status","unique":false}`

## finance_budgets

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| categories | JSONB | false | false | null | null | [] | false | false | false |
| notes | TEXT | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | true | false |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["workspace_id","project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_finance_budget_project"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"CASE WHEN jsonb_typeof(categories) = 'object' AND categories ?& array['outsourcing','production','licensing','other'] AND (categories - array['outsourcing','production','licensing','other']) = '{}'::jsonb THEN jsonb_typeof(categories->'outsourcing') = 'number' AND (categories->>'outsourcing') ~ '^[0-9]+$' AND (categories->>'outsourcing')::numeric BETWEEN 0 AND 1000000000000 AND jsonb_typeof(categories->'production') = 'number' AND (categories->>'production') ~ '^[0-9]+$' AND (categories->>'production')::numeric BETWEEN 0 AND 1000000000000 AND jsonb_typeof(categories->'licensing') = 'number' AND (categories->>'licensing') ~ '^[0-9]+$' AND (categories->>'licensing')::numeric BETWEEN 0 AND 1000000000000 AND jsonb_typeof(categories->'other') = 'number' AND (categories->>'other') ~ '^[0-9]+$' AND (categories->>'other')::numeric BETWEEN 0 AND 1000000000000 ELSE false END","initially":null,"kind":"CheckConstraint","name":"finance_budget_categories"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND char_length(notes) <= 2000","initially":null,"kind":"CheckConstraint","name":"finance_budget_limits"}`

### Indexes

- `{"columns":["workspace_id"],"dialect_options":{},"expressions":["finance_budgets.workspace_id"],"name":"ix_finance_budgets_workspace_id","unique":false}`

## finance_change_links

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"finance_entries.workspace_id"},{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"},{"ondelete":null,"onupdate":null,"target":"finance_entries.project_id"}] | false | false | false |
| entry_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"finance_entries.id"}] | false | false | false |
| source_kind | VARCHAR(16) | false | false | null | null | [] | false | false | false |
| source_id | UUID | false | false | null | null | [] | false | false | false |
| source_version | INTEGER | false | false | null | null | [] | false | false | false |
| source_title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| delta_amount_minor | BIGINT | false | false | null | null | [] | false | false | false |
| created_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["created_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["workspace_id","project_id","entry_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["finance_entries.workspace_id","finance_entries.project_id","finance_entries.id"]}`
- `{"columns":["workspace_id","source_kind","source_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_finance_change_source"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"source_kind IN ('internal','bilateral') AND source_version > 0 AND delta_amount_minor != 0 AND delta_amount_minor BETWEEN -100000000 AND 100000000","initially":null,"kind":"CheckConstraint","name":"finance_change_limits"}`

### Indexes

None.

## finance_entries

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| kind | VARCHAR(16) | false | false | null | null | [] | false | false | false |
| category | VARCHAR(16) | false | false | null | null | [] | false | false | false |
| title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| due_date | DATE | false | false | null | null | [] | false | false | false |
| counterparty | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | true | false |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| created_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| amount_minor | BIGINT | false | false | null | null | [] | false | false | false |
| notes | TEXT | false | false | null | null | [] | false | false | false |
| voided | BOOLEAN | false | false | {"kind":"scalar","value":false} | {"kind":"sql","value":"false"} | [] | false | false | false |
| void_reason | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |

### Constraints

- `{"columns":["created_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["workspace_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_finance_entry_scope"}`
- `{"columns":["workspace_id","project_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_finance_entry_project_scope"}`
- `{"columns":["workspace_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_finance_entry_request"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(btrim(counterparty)) BETWEEN 1 AND 120 AND char_length(notes) <= 2000 AND char_length(void_reason) <= 2000 AND (NOT voided OR char_length(btrim(void_reason)) > 0) AND jsonb_typeof(request_payload) = 'object'","initially":null,"kind":"CheckConstraint","name":"finance_entry_text"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND amount_minor BETWEEN 1 AND 1000000000000 AND kind IN ('receivable','payable') AND category IN ('outsourcing','production','licensing','other')","initially":null,"kind":"CheckConstraint","name":"finance_entry_numbers"}`

### Indexes

- `{"columns":["workspace_id"],"dialect_options":{},"expressions":["finance_entries.workspace_id"],"name":"ix_finance_entries_workspace_id","unique":false}`

## finance_receipts

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"finance_settlements.workspace_id"},{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| entry_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"finance_settlements.entry_id"}] | false | false | false |
| settlement_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"finance_settlements.id"}] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| filename | VARCHAR(255) | false | false | null | null | [] | false | false | false |
| mime_type | VARCHAR(32) | false | false | null | null | [] | false | false | false |
| size | INTEGER | false | false | null | null | [] | false | false | false |
| width | INTEGER | false | false | null | null | [] | false | false | false |
| height | INTEGER | false | false | null | null | [] | false | false | false |
| sha256 | VARCHAR(64) | false | false | null | null | [] | false | false | false |
| storage_key | VARCHAR(64) | false | false | null | null | [] | true | false | false |
| notes | TEXT | false | false | null | null | [] | false | false | false |
| created_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["created_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["storage_key"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["workspace_id","entry_id","settlement_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["finance_settlements.workspace_id","finance_settlements.entry_id","finance_settlements.id"]}`
- `{"columns":["workspace_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_finance_receipt_scope"}`
- `{"columns":["workspace_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_finance_receipt_request"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"size BETWEEN 1 AND 5242880 AND width > 0 AND height > 0 AND width::bigint * height <= 12000000 AND mime_type IN ('image/jpeg','image/png','image/webp') AND sha256 ~ '^[0-9a-f]{64}$' AND char_length(notes) <= 1000 AND jsonb_typeof(request_payload) = 'object'","initially":null,"kind":"CheckConstraint","name":"finance_receipt_limits"}`

### Indexes

None.

## finance_settlements

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"finance_entries.workspace_id"},{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | true | false |
| entry_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"finance_entries.id"}] | false | true | false |
| paid_on | DATE | false | false | null | null | [] | false | false | false |
| reference | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| created_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| amount_minor | BIGINT | false | false | null | null | [] | false | false | false |
| notes | TEXT | false | false | null | null | [] | false | false | false |
| voided | BOOLEAN | false | false | {"kind":"scalar","value":false} | {"kind":"sql","value":"false"} | [] | false | false | false |
| void_reason | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |

### Constraints

- `{"columns":["created_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id","entry_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_finance_settlement_scope"}`
- `{"columns":["workspace_id","entry_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["finance_entries.workspace_id","finance_entries.id"]}`
- `{"columns":["workspace_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_finance_settlement_request"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"amount_minor BETWEEN 1 AND 1000000000000","initially":null,"kind":"CheckConstraint","name":"finance_settlement_amount"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(reference) <= 120 AND char_length(notes) <= 2000 AND char_length(void_reason) <= 2000 AND (NOT voided OR char_length(btrim(void_reason)) > 0) AND jsonb_typeof(request_payload) = 'object'","initially":null,"kind":"CheckConstraint","name":"finance_settlement_text"}`

### Indexes

- `{"columns":["entry_id"],"dialect_options":{},"expressions":["finance_settlements.entry_id"],"name":"ix_finance_settlements_entry_id","unique":false}`
- `{"columns":["workspace_id"],"dialect_options":{},"expressions":["finance_settlements.workspace_id"],"name":"ix_finance_settlements_workspace_id","unique":false}`

## formal_submission_videos

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| submission_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_submissions.id"}] | true | false | false |
| upload_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"formal_video_uploads.id"}] | false | false | false |
| sha256 | VARCHAR(64) | false | false | null | null | [] | false | false | false |
| duration_ms | INTEGER | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["submission_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_submissions.id"]}`
- `{"columns":["submission_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["upload_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["formal_video_uploads.id"]}`

### Indexes

None.

## formal_video_uploads

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | false | false | false |
| task_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"creator_production_tasks.id"}] | false | false | false |
| uploaded_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| filename | VARCHAR(255) | false | false | null | null | [] | false | false | false |
| storage_key | VARCHAR(64) | false | false | null | null | [] | true | false | false |
| sha256 | VARCHAR(64) | false | false | null | null | [] | false | false | false |
| size | INTEGER | false | false | null | null | [] | false | false | false |
| duration_ms | INTEGER | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["storage_key"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["task_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_video_task_upload"}`
- `{"columns":["task_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["creator_production_tasks.id"]}`
- `{"columns":["uploaded_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"size BETWEEN 1 AND 33554432 AND duration_ms BETWEEN 1 AND 60000","initially":null,"kind":"CheckConstraint","name":"video_upload_limits"}`

### Indexes

None.

## inbox_read_receipts

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | true | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"memberships.workspace_id"}] | false | false | false |
| membership_id | UUID | false | true | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"memberships.id"}] | false | false | false |
| event_id | UUID | false | true | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"audit_events.id"}] | false | false | false |
| read_at | TIMESTAMP WITH TIME ZONE | false | false | null | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["event_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["audit_events.id"]}`
- `{"columns":["workspace_id","membership_id","event_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id","membership_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["memberships.workspace_id","memberships.id"]}`

### Indexes

None.

## invitations

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"}] | false | true | false |
| inviter_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| inviter_membership_id | UUID | false | false | null | null | [] | false | false | false |
| inviter_role | VARCHAR(16) | false | false | null | null | [] | false | false | false |
| email | VARCHAR(254) | false | false | null | null | [] | false | false | false |
| role | VARCHAR(16) | false | false | null | null | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"pending"} | {"kind":"scalar","value":"pending"} | [] | false | false | false |
| token_hash | VARCHAR(64) | false | false | null | null | [] | true | false | true |
| expires_at | TIMESTAMP WITH TIME ZONE | false | false | null | null | [] | false | true | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["inviter_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["token_hash"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"inviter_role IN ('owner', 'admin')","initially":null,"kind":"CheckConstraint","name":"invitation_inviter_role"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"role IN ('admin', 'member', 'viewer')","initially":null,"kind":"CheckConstraint","name":"invitation_role"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"status IN ('pending', 'accepted', 'revoked', 'expired', 'declined')","initially":null,"kind":"CheckConstraint","name":"invitation_status"}`

### Indexes

- `{"columns":["expires_at"],"dialect_options":{},"expressions":["invitations.expires_at"],"name":"ix_invitations_expires_at","unique":false}`
- `{"columns":["workspace_id","email"],"dialect_options":{"postgresql_where":"status = 'pending'"},"expressions":["invitations.workspace_id","invitations.email"],"name":"uq_pending_invitation","unique":true}`
- `{"columns":["workspace_id"],"dialect_options":{},"expressions":["invitations.workspace_id"],"name":"ix_invitations_workspace_id","unique":false}`

## library_asset_revisions

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"library_assets.workspace_id"},{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| asset_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"library_assets.id"}] | false | false | false |
| version | INTEGER | false | false | null | null | [] | false | false | false |
| actor_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| category | VARCHAR(24) | false | false | null | null | [] | false | false | false |
| tags | JSONB | false | false | null | null | [] | false | false | false |
| usage_scope | TEXT | false | false | null | null | [] | false | false | false |
| allowed_channels | JSONB | false | false | null | null | [] | false | false | false |
| policy_hash | VARCHAR(64) | false | false | null | null | [] | false | false | false |

### Constraints

- `{"columns":["actor_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id","asset_id","version"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_library_revision_version"}`
- `{"columns":["workspace_id","asset_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["library_assets.workspace_id","library_assets.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0","initially":null,"kind":"CheckConstraint","name":"library_revision_version"}`

### Indexes

None.

## library_assets

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| submission_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_submissions.id"}] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| created_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| source_project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | false | false | false |
| source_task_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_tasks.id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_brands.id"}] | false | false | false |
| product_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"catalog_products.id"}] | false | false | false |
| sequence | INTEGER | false | false | null | null | [] | false | false | false |
| accepted_at | TIMESTAMP WITH TIME ZONE | false | false | null | null | [] | false | false | false |
| content_type | VARCHAR(24) | false | false | null | null | [] | false | false | false |
| manifest | JSONB | false | false | null | null | [] | false | false | false |
| artifact_digest | VARCHAR(64) | true | false | null | null | [] | false | false | false |
| archived | BOOLEAN | false | false | {"kind":"scalar","value":false} | {"kind":"sql","value":"false"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| category | VARCHAR(24) | false | false | null | null | [] | false | false | false |
| tags | JSONB | false | false | null | null | [] | false | false | false |
| usage_scope | TEXT | false | false | null | null | [] | false | false | false |
| allowed_channels | JSONB | false | false | null | null | [] | false | false | false |
| policy_hash | VARCHAR(64) | false | false | null | null | [] | false | false | false |

### Constraints

- `{"columns":["brand_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_brands.id"]}`
- `{"columns":["created_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["product_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["catalog_products.id"]}`
- `{"columns":["source_project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["source_task_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_tasks.id"]}`
- `{"columns":["submission_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_submissions.id"]}`
- `{"columns":["workspace_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_library_asset_scope"}`
- `{"columns":["workspace_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_library_asset_request"}`
- `{"columns":["workspace_id","submission_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_library_asset_source"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND sequence > 0 AND content_type IN ('image','detail_page') AND jsonb_typeof(manifest) = 'array' AND jsonb_array_length(manifest) <= 20","initially":null,"kind":"CheckConstraint","name":"library_asset_source_limits"}`

### Indexes

None.

## library_reuses

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"library_asset_revisions.workspace_id"},{"ondelete":null,"onupdate":null,"target":"library_assets.workspace_id"},{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| asset_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"library_asset_revisions.asset_id"},{"ondelete":null,"onupdate":null,"target":"library_assets.id"}] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| created_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| target_kind | VARCHAR(24) | false | false | null | null | [] | false | false | false |
| target_id | UUID | false | false | null | null | [] | false | false | false |
| target_snapshot | JSONB | false | false | null | null | [] | false | false | false |
| target_scope_hash | VARCHAR(64) | false | false | null | null | [] | false | false | false |
| policy_version | INTEGER | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"library_asset_revisions.version"}] | false | false | false |
| policy_hash | VARCHAR(64) | false | false | null | null | [] | false | false | false |
| policy_snapshot | JSONB | false | false | null | null | [] | false | false | false |
| channel | VARCHAR(24) | false | false | null | null | [] | false | false | false |
| purpose | TEXT | false | false | null | null | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"pending"} | {"kind":"scalar","value":"pending"} | [] | false | false | false |
| decision_reason | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| decided_by | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| decided_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["created_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["decided_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id","asset_id","policy_version"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["library_asset_revisions.workspace_id","library_asset_revisions.asset_id","library_asset_revisions.version"]}`
- `{"columns":["workspace_id","asset_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["library_assets.workspace_id","library_assets.id"]}`
- `{"columns":["workspace_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_library_reuse_request"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND policy_version > 0 AND target_kind IN ('plan_item','project') AND status IN ('pending','approved','rejected','cancelled') AND char_length(purpose) BETWEEN 1 AND 1000","initially":null,"kind":"CheckConstraint","name":"library_reuse_limits"}`

### Indexes

- `{"columns":["workspace_id","asset_id","target_kind","target_id","target_scope_hash","policy_hash"],"dialect_options":{"postgresql_where":"status IN ('pending','approved')"},"expressions":["library_reuses.workspace_id","library_reuses.asset_id","library_reuses.target_kind","library_reuses.target_id","library_reuses.target_scope_hash","library_reuses.policy_hash"],"name":"uq_library_reuse_active","unique":true}`

## listing_service_categories

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| listing_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"market_listings.id"}] | false | false | false |
| draft_category_id | VARCHAR(40) | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"service_categories.id"}] | false | false | false |
| published_category_id | VARCHAR(40) | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"service_categories.id"}] | false | true | false |

### Constraints

- `{"columns":["draft_category_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["service_categories.id"]}`
- `{"columns":["listing_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["market_listings.id"]}`
- `{"columns":["listing_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["published_category_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["service_categories.id"]}`

### Indexes

- `{"columns":["published_category_id"],"dialect_options":{},"expressions":["listing_service_categories.published_category_id"],"name":"ix_listing_service_categories_published_category_id","unique":false}`

## market_applications

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| listing_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"market_listings.id"}] | false | false | false |
| listing_version | INTEGER | false | false | null | null | [] | false | false | false |
| demand_version | INTEGER | false | false | null | null | [] | false | false | false |
| listing_snapshot | JSONB | false | false | null | null | [] | false | false | false |
| creator_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| creator_name | VARCHAR(100) | false | false | null | null | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"submitted"} | {"kind":"scalar","value":"submitted"} | [] | false | false | false |
| message | TEXT | false | false | null | null | [] | false | false | false |
| quantity | INTEGER | false | false | null | null | [] | false | false | false |
| cooperation_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.id"}] | true | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["cooperation_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["cooperations.id"]}`
- `{"columns":["cooperation_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["creator_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["listing_id","creator_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_market_application_creator"}`
- `{"columns":["listing_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["market_listings.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND listing_version > 0 AND demand_version > 0 AND status IN ('submitted','withdrawn','declined','invited') AND quantity BETWEEN 1 AND 999 AND char_length(btrim(message)) BETWEEN 1 AND 4000","initially":null,"kind":"CheckConstraint","name":"market_application_limits"}`

### Indexes

- `{"columns":["creator_workspace_id","created_at","id"],"dialect_options":{},"expressions":["market_applications.creator_workspace_id","market_applications.created_at","market_applications.id"],"name":"ix_market_applications_creator","unique":false}`

## market_consultations

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| service_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"market_listings.id"}] | false | false | false |
| service_version | INTEGER | false | false | null | null | [] | false | false | false |
| creator_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| creator_name | VARCHAR(100) | false | false | null | null | [] | false | false | false |
| service_snapshot | JSONB | false | false | null | null | [] | false | false | false |
| option_keys | JSONB | false | false | null | null | [] | false | false | false |
| reference_amount_minor | INTEGER | false | false | null | null | [] | false | false | false |
| brief_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_briefs.id"}] | true | false | false |
| cooperation_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"cooperations.id"}] | true | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["brief_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_briefs.id"]}`
- `{"columns":["brief_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["cooperation_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["cooperations.id"]}`
- `{"columns":["cooperation_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["creator_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["service_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["market_listings.id"]}`
- `{"columns":["workspace_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_market_consultation_request"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND service_version > 0 AND reference_amount_minor BETWEEN 0 AND 100000000","initially":null,"kind":"CheckConstraint","name":"market_consultation_limits"}`

### Indexes

- `{"columns":["workspace_id","created_at","id"],"dialect_options":{},"expressions":["market_consultations.workspace_id","market_consultations.created_at","market_consultations.id"],"name":"ix_market_consultations_workspace","unique":false}`

## market_creator_invitations

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| target_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| listing_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"market_listings.id"}] | false | false | false |
| listing_version | INTEGER | false | false | null | null | [] | false | false | false |
| listing_snapshot | JSONB | false | false | null | null | [] | false | false | false |
| target_name | VARCHAR(100) | false | false | null | null | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"pending"} | {"kind":"scalar","value":"pending"} | [] | false | false | false |
| message | TEXT | false | false | null | null | [] | false | false | false |
| conversation_id | UUID | true | false | null | null | [] | true | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["conversation_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["listing_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["market_listings.id"]}`
- `{"columns":["target_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["workspace_id","target_workspace_id","listing_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_market_creator_invitation"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND listing_version > 0 AND status IN ('pending','accepted','declined','withdrawn') AND workspace_id != target_workspace_id AND char_length(target_name) BETWEEN 1 AND 100 AND char_length(btrim(message)) BETWEEN 1 AND 4000","initially":null,"kind":"CheckConstraint","name":"market_creator_invitation_limits"}`

### Indexes

- `{"columns":["target_workspace_id","created_at","id"],"dialect_options":{},"expressions":["market_creator_invitations.target_workspace_id","market_creator_invitations.created_at","market_creator_invitations.id"],"name":"ix_market_creator_invitations_target","unique":false}`

## market_listings

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| kind | VARCHAR(16) | false | false | null | null | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"draft"} | {"kind":"scalar","value":"draft"} | [] | false | false | false |
| draft | JSONB | false | false | null | null | [] | false | false | false |
| published | JSONB | true | false | null | null | [] | false | false | false |
| published_version | INTEGER | true | false | null | null | [] | false | false | false |
| brief_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_briefs.id"}] | false | false | false |
| demand_version | INTEGER | true | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["brief_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_briefs.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"(kind = 'demand') = (brief_id IS NOT NULL)","initially":null,"kind":"CheckConstraint","name":"market_listing_brief"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"(published IS NULL) = (published_version IS NULL) AND (status != 'published' OR published IS NOT NULL)","initially":null,"kind":"CheckConstraint","name":"market_listing_publication"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(draft) = 'object' AND (published IS NULL OR jsonb_typeof(published) = 'object')","initially":null,"kind":"CheckConstraint","name":"market_listing_payload"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"kind IN ('work','service','demand') AND status IN ('draft','published') AND version > 0","initially":null,"kind":"CheckConstraint","name":"market_listing_state"}`

### Indexes

- `{"columns":["status","kind","created_at","id"],"dialect_options":{},"expressions":["market_listings.status","market_listings.kind","market_listings.created_at","market_listings.id"],"name":"ix_market_listings_public","unique":false}`
- `{"columns":["workspace_id","created_at","id"],"dialect_options":{},"expressions":["market_listings.workspace_id","market_listings.created_at","market_listings.id"],"name":"ix_market_listings_workspace","unique":false}`

## marketplace_media

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| uploaded_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| filename | VARCHAR(255) | false | false | null | null | [] | false | false | false |
| storage_key | VARCHAR(64) | false | false | null | null | [] | true | false | false |
| mime_type | VARCHAR(32) | false | false | null | null | [] | false | false | false |
| size | INTEGER | false | false | null | null | [] | false | false | false |
| width | INTEGER | false | false | null | null | [] | false | false | false |
| height | INTEGER | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["storage_key"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["uploaded_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"mime_type IN ('image/jpeg','image/png','image/webp') AND size BETWEEN 1 AND 10485760 AND width > 0 AND height > 0 AND width::bigint * height <= 12000000","initially":null,"kind":"CheckConstraint","name":"marketplace_media_limits"}`

### Indexes

- `{"columns":["workspace_id"],"dialect_options":{},"expressions":["marketplace_media.workspace_id"],"name":"ix_marketplace_media_workspace","unique":false}`

## media_cleanup

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| storage_key | VARCHAR(64) | false | false | null | null | [] | true | false | false |
| attempts | INTEGER | false | false | {"kind":"scalar","value":0} | {"kind":"scalar","value":"0"} | [] | false | false | false |
| last_error | VARCHAR(64) | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["storage_key"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`

### Indexes

None.

## memberships

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"workspaces.id"}] | false | true | false |
| user_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"users.id"}] | false | true | false |
| role | VARCHAR(16) | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["user_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["users.id"]}`
- `{"columns":["workspace_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_inbox_membership_scope"}`
- `{"columns":["workspace_id","user_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_membership_user"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"role IN ('owner', 'admin', 'member', 'viewer')","initially":null,"kind":"CheckConstraint","name":"membership_role"}`

### Indexes

- `{"columns":["user_id"],"dialect_options":{},"expressions":["memberships.user_id"],"name":"ix_memberships_user_id","unique":false}`
- `{"columns":["workspace_id"],"dialect_options":{"postgresql_where":"role = 'owner'"},"expressions":["memberships.workspace_id"],"name":"uq_workspace_owner","unique":true}`
- `{"columns":["workspace_id"],"dialect_options":{},"expressions":["memberships.workspace_id"],"name":"ix_memberships_workspace_id","unique":false}`

## messaging_conversations

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| source_kind | VARCHAR(20) | false | false | null | null | [] | false | false | false |
| source_id | UUID | false | false | null | null | [] | false | false | false |
| brand_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| creator_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"active"} | {"kind":"scalar","value":"active"} | [] | false | false | false |
| last_sequence | INTEGER | false | false | {"kind":"scalar","value":0} | {"kind":"scalar","value":"0"} | [] | false | false | false |
| attachment_bytes | INTEGER | false | false | {"kind":"scalar","value":0} | {"kind":"scalar","value":"0"} | [] | false | false | false |
| created_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| closed_by | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| closed_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["brand_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["closed_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["created_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["creator_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["source_kind","source_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_messaging_source"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"source_kind IN ('cooperation','consultation','creator_invitation') AND status IN ('active','closed') AND brand_workspace_id != creator_workspace_id AND version > 0 AND char_length(title) BETWEEN 1 AND 120 AND last_sequence BETWEEN 0 AND 10000 AND attachment_bytes BETWEEN 0 AND 67108864","initially":null,"kind":"CheckConstraint","name":"messaging_conversation_limits"}`

### Indexes

None.

## messaging_messages

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| conversation_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"messaging_conversations.id"}] | false | false | false |
| sequence | INTEGER | false | false | null | null | [] | false | false | false |
| sender_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| sender_user_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| sender_name | VARCHAR(80) | false | false | null | null | [] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| text | TEXT | false | false | null | null | [] | false | false | false |
| attachment_filename | VARCHAR(255) | true | false | null | null | [] | false | false | false |
| attachment_mime | VARCHAR(40) | true | false | null | null | [] | false | false | false |
| attachment_size | INTEGER | true | false | null | null | [] | false | false | false |
| attachment_storage_key | VARCHAR(40) | true | false | null | null | [] | false | false | false |
| attachment_sha256 | VARCHAR(64) | true | false | null | null | [] | false | false | false |
| attachment_width | INTEGER | true | false | null | null | [] | false | false | false |
| attachment_height | INTEGER | true | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["conversation_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_messaging_request"}`
- `{"columns":["conversation_id","sequence"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_messaging_sequence"}`
- `{"columns":["conversation_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["messaging_conversations.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["sender_user_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["sender_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"(attachment_storage_key IS NULL AND attachment_filename IS NULL AND attachment_mime IS NULL AND attachment_size IS NULL AND attachment_sha256 IS NULL AND attachment_width IS NULL AND attachment_height IS NULL AND char_length(btrim(text)) > 0) OR (attachment_storage_key IS NOT NULL AND attachment_filename IS NOT NULL AND attachment_mime IN ('text/plain','image/jpeg','image/png','image/webp') AND attachment_size BETWEEN 0 AND 5242880 AND attachment_sha256 IS NOT NULL AND ((attachment_mime = 'text/plain' AND attachment_size <= 1048576 AND attachment_width IS NULL AND attachment_height IS NULL) OR (attachment_mime != 'text/plain' AND attachment_width > 0 AND attachment_height > 0 AND attachment_width * attachment_height <= 12000000)))","initially":null,"kind":"CheckConstraint","name":"messaging_attachment_group"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"attachment_storage_key IS NULL OR (attachment_mime IS NOT NULL AND attachment_size IS NOT NULL AND (attachment_mime = 'text/plain' OR (attachment_width IS NOT NULL AND attachment_height IS NOT NULL)))","initially":null,"kind":"CheckConstraint","name":"messaging_attachment_complete"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"sequence BETWEEN 1 AND 10000 AND char_length(text) <= 4000","initially":null,"kind":"CheckConstraint","name":"messaging_message_limits"}`

### Indexes

None.

## messaging_participants

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| conversation_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"messaging_conversations.id"}] | false | false | false |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| membership_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"memberships.id"}] | false | false | false |
| granted_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["conversation_id","workspace_id","membership_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_messaging_participant"}`
- `{"columns":["conversation_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["messaging_conversations.id"]}`
- `{"columns":["granted_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["membership_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["memberships.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`

### Indexes

None.

## messaging_read_cursors

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| conversation_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"messaging_conversations.id"}] | false | false | false |
| workspace_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| membership_id | UUID | false | true | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"memberships.id"}] | false | false | false |
| read_sequence | INTEGER | false | false | {"kind":"scalar","value":0} | {"kind":"scalar","value":"0"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | null | null | [] | false | false | false |

### Constraints

- `{"columns":["conversation_id","workspace_id","membership_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["conversation_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["messaging_conversations.id"]}`
- `{"columns":["membership_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["memberships.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"read_sequence BETWEEN 0 AND 10000","initially":null,"kind":"CheckConstraint","name":"messaging_cursor_limits"}`

### Indexes

None.

## order_allocations

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_deliverables.workspace_id"},{"ondelete":null,"onupdate":null,"target":"brand_projects.workspace_id"}] | false | false | false |
| brand_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_deliverables.brand_id"},{"ondelete":null,"onupdate":null,"target":"brand_projects.brand_id"}] | false | false | false |
| brief_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.brief_id"}] | false | false | false |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_deliverables.project_id"},{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | false | false | false |
| deliverable_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_deliverables.id"}] | false | false | false |
| quantity | INTEGER | false | false | null | null | [] | false | false | false |
| reconciled | BOOLEAN | false | false | {"kind":"scalar","value":true} | {"kind":"sql","value":"true"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["deliverable_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_order_allocation_delivery"}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_order_allocation_project"}`
- `{"columns":["workspace_id","brand_id","brief_id","project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":"fk_allocation_project","ondelete":null,"onupdate":null,"targets":["brand_projects.workspace_id","brand_projects.brand_id","brand_projects.brief_id","brand_projects.id"]}`
- `{"columns":["workspace_id","brand_id","project_id","deliverable_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":"fk_allocation_delivery","ondelete":null,"onupdate":null,"targets":["brand_deliverables.workspace_id","brand_deliverables.brand_id","brand_deliverables.project_id","brand_deliverables.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"quantity BETWEEN 1 AND 999 AND (NOT reconciled OR deliverable_id IS NOT NULL)","initially":null,"kind":"CheckConstraint","name":"order_allocation_limits"}`

### Indexes

- `{"columns":["brief_id"],"dialect_options":{},"expressions":["order_allocations.brief_id"],"name":"ix_order_allocations_brief","unique":false}`

## page_artifacts

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"},{"ondelete":null,"onupdate":null,"target":"creator_production_tasks.project_id"}] | false | false | false |
| task_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"creator_production_tasks.id"},{"ondelete":null,"onupdate":null,"target":"creator_production_tasks.id"}] | false | false | false |
| creator_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| version_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"detail_page_versions.id"}] | false | false | false |
| version_sequence | INTEGER | false | false | null | null | [] | false | false | false |
| source_version | INTEGER | false | false | null | null | [] | false | false | false |
| content | JSONB | false | false | null | null | [] | false | false | false |
| manifest | JSONB | false | false | null | null | [] | false | false | false |
| content_sha256 | VARCHAR(64) | false | false | null | null | [] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["creator_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id","task_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["creator_production_tasks.project_id","creator_production_tasks.id"]}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["task_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_page_artifact_request"}`
- `{"columns":["task_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["creator_production_tasks.id"]}`
- `{"columns":["version_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["detail_page_versions.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(content) = 'object' AND jsonb_typeof(request_payload) = 'object' AND jsonb_typeof(manifest) = 'array' AND jsonb_array_length(manifest) <= 20","initially":null,"kind":"CheckConstraint","name":"page_artifact_content"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version_sequence > 0 AND source_version > 0 AND char_length(content_sha256) = 64","initially":null,"kind":"CheckConstraint","name":"page_artifact_numbers"}`

### Indexes

None.

## page_block_generations

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"},{"ondelete":null,"onupdate":null,"target":"creator_production_tasks.project_id"}] | false | false | false |
| task_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"creator_production_tasks.id"},{"ondelete":null,"onupdate":null,"target":"creator_production_tasks.id"}] | false | false | false |
| creator_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| actor_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| payload_sha256 | VARCHAR(64) | false | false | null | null | [] | false | false | false |
| block_id | UUID | false | false | null | null | [] | false | false | false |
| block_type | VARCHAR(16) | false | false | null | null | [] | false | false | false |
| model_fingerprint | VARCHAR(64) | false | false | null | null | [] | false | false | false |
| status | VARCHAR(12) | false | false | {"kind":"scalar","value":"pending"} | {"kind":"scalar","value":"pending"} | [] | false | false | false |
| proposal | JSONB | true | false | null | null | [] | false | false | false |
| evidence_meta | JSONB | false | false | {"kind":"callable","value":"builtins.dict"} | {"kind":"sql","value":"'{}'::jsonb"} | [] | false | false | false |
| failure_code | VARCHAR(64) | true | false | null | null | [] | false | false | false |
| latency_ms | INTEGER | true | false | null | null | [] | false | false | false |
| prompt_tokens | INTEGER | true | false | null | null | [] | false | false | true |
| completion_tokens | INTEGER | true | false | null | null | [] | false | false | true |
| completed_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["actor_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["creator_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id","task_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["creator_production_tasks.project_id","creator_production_tasks.id"]}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["task_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_page_generation_request"}`
- `{"columns":["task_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["creator_production_tasks.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"block_type IN ('heading','text','image','parameters') AND status IN ('pending','succeeded','failed') AND char_length(payload_sha256) = 64 AND char_length(model_fingerprint) = 64 AND ((status = 'succeeded' AND proposal IS NOT NULL AND jsonb_typeof(proposal) = 'object') OR (status <> 'succeeded' AND proposal IS NULL)) AND ((status = 'failed') = (failure_code IS NOT NULL)) AND (failure_code IS NULL OR char_length(failure_code) <= 64)","initially":null,"kind":"CheckConstraint","name":"page_generation_state"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(evidence_meta) = 'object' AND (latency_ms IS NULL OR latency_ms >= 0) AND (prompt_tokens IS NULL OR prompt_tokens >= 0) AND (completion_tokens IS NULL OR completion_tokens >= 0)","initially":null,"kind":"CheckConstraint","name":"page_generation_meta"}`

### Indexes

- `{"columns":["task_id","status"],"dialect_options":{},"expressions":["page_block_generations.task_id","page_block_generations.status"],"name":"ix_page_generation_task_status","unique":false}`

## platform_account_actions

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| actor_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| target_user_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| previous_suspended | BOOLEAN | false | false | null | null | [] | false | false | false |
| suspended | BOOLEAN | false | false | null | null | [] | false | false | false |
| reason | TEXT | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["actor_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_platform_account_request"}`
- `{"columns":["actor_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["target_user_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(reason) BETWEEN 1 AND 1000","initially":null,"kind":"CheckConstraint","name":"platform_account_reason"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(request_payload) = 'object'","initially":null,"kind":"CheckConstraint","name":"platform_account_payload"}`

### Indexes

- `{"columns":["target_user_id","created_at","id"],"dialect_options":{},"expressions":["platform_account_actions.target_user_id","platform_account_actions.created_at","platform_account_actions.id"],"name":"ix_platform_account_actions_target_created","unique":false}`

## platform_account_statuses

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| user_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| suspended | BOOLEAN | false | false | null | null | [] | false | false | false |
| version | INTEGER | false | false | null | null | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | null | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["user_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["user_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0","initially":null,"kind":"CheckConstraint","name":"platform_account_status_version"}`

### Indexes

None.

## platform_administrators

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| user_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| active | BOOLEAN | false | false | null | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | null | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["user_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["user_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`

### Indexes

None.

## platform_security_events

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| actor_id | UUID | true | false | null | null | [{"ondelete":"SET NULL","onupdate":null,"target":"users.id"}] | false | false | false |
| action | TEXT | false | false | null | null | [] | false | false | false |
| effect | TEXT | false | false | null | null | [] | false | false | false |
| target_id | UUID | false | false | null | null | [] | false | false | false |
| operation_id | UUID | true | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["actor_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"SET NULL","onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"(action = 'platform.administrator.grant' AND effect = 'granted') OR (action = 'platform.administrator.revoke' AND effect = 'revoked') OR (action = 'platform.account.status' AND effect IN ('suspended','restored')) OR (action = 'platform.content.restriction' AND effect IN ('restricted','restored')) OR (action = 'platform.complaint.action' AND effect IN ('reviewing','resolved','rejected'))","initially":null,"kind":"CheckConstraint","name":"platform_security_event_kind"}`

### Indexes

- `{"columns":["created_at","id"],"dialect_options":{},"expressions":["platform_security_events.created_at","platform_security_events.id"],"name":"ix_platform_security_events_created","unique":false}`

## project_milestones

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | false | false | false |
| request_id | UUID | false | false | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| request_payload | JSONB | false | false | {"kind":"callable","value":"builtins.dict"} | {"kind":"sql","value":"'{}'::jsonb"} | [] | false | false | false |
| title | VARCHAR(120) | false | false | null | null | [] | false | false | false |
| description | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| kind | VARCHAR(16) | false | false | null | null | [] | false | false | false |
| due_date | DATE | false | false | null | null | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"planned"} | {"kind":"scalar","value":"planned"} | [] | false | false | false |
| task_ids | JSONB | false | false | {"kind":"callable","value":"builtins.list"} | {"kind":"sql","value":"'[]'::jsonb"} | [] | false | false | false |
| deliverable_ids | JSONB | false | false | {"kind":"callable","value":"builtins.list"} | {"kind":"sql","value":"'[]'::jsonb"} | [] | false | false | false |
| completion_note | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| completed_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["workspace_id","project_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_project_milestone_request"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(btrim(title)) BETWEEN 1 AND 120 AND char_length(description) <= 4000 AND char_length(completion_note) <= 4000","initially":null,"kind":"CheckConstraint","name":"milestone_text"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(request_payload) = 'object'","initially":null,"kind":"CheckConstraint","name":"milestone_request_payload"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(task_ids) = 'array' AND jsonb_array_length(task_ids) <= 200 AND jsonb_typeof(deliverable_ids) = 'array' AND jsonb_array_length(deliverable_ids) <= 50","initially":null,"kind":"CheckConstraint","name":"milestone_references"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"kind IN ('checkpoint','acceptance') AND status IN ('planned','active','completed','cancelled') AND version > 0","initially":null,"kind":"CheckConstraint","name":"milestone_state"}`

### Indexes

- `{"columns":["workspace_id","project_id","due_date","created_at","id"],"dialect_options":{},"expressions":["project_milestones.workspace_id","project_milestones.project_id","project_milestones.due_date","project_milestones.created_at","project_milestones.id"],"name":"ix_project_milestones_scope","unique":false}`

## public_content_actions

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| actor_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| listing_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"market_listings.id"}] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| blocked | BOOLEAN | false | false | null | null | [] | false | false | false |
| reason | TEXT | false | false | null | null | [] | false | false | false |
| published_version | INTEGER | true | false | null | null | [] | false | false | false |
| public_snapshot | JSONB | true | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["actor_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_public_content_request"}`
- `{"columns":["actor_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["listing_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["market_listings.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(reason) BETWEEN 1 AND 1000","initially":null,"kind":"CheckConstraint","name":"public_content_reason"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(request_payload) = 'object'","initially":null,"kind":"CheckConstraint","name":"public_content_payload"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"public_snapshot IS NULL OR jsonb_typeof(public_snapshot) = 'object'","initially":null,"kind":"CheckConstraint","name":"public_content_snapshot"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"published_version IS NULL OR published_version > 0","initially":null,"kind":"CheckConstraint","name":"public_content_published_version"}`

### Indexes

- `{"columns":["listing_id","created_at","id"],"dialect_options":{},"expressions":["public_content_actions.listing_id","public_content_actions.created_at","public_content_actions.id"],"name":"ix_public_content_actions_listing_created","unique":false}`

## public_content_restrictions

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| listing_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"market_listings.id"}] | false | false | false |
| blocked | BOOLEAN | false | false | null | null | [] | false | false | false |
| version | INTEGER | false | false | null | null | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | null | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["listing_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["market_listings.id"]}`
- `{"columns":["listing_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0","initially":null,"kind":"CheckConstraint","name":"public_content_restriction_version"}`

### Indexes

None.

## public_profiles

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | true | false | false |
| draft | JSONB | false | false | null | null | [] | false | false | false |
| published | JSONB | true | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(draft) = 'object' AND (published IS NULL OR jsonb_typeof(published) = 'object')","initially":null,"kind":"CheckConstraint","name":"public_profile_payload"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0","initially":null,"kind":"CheckConstraint","name":"public_profile_version"}`

### Indexes

None.

## resource_booking_items

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"resource_bookings.workspace_id"},{"ondelete":null,"onupdate":null,"target":"team_resources.workspace_id"},{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| booking_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"resource_bookings.id"}] | false | false | false |
| resource_id | UUID | false | true | null | null | [{"ondelete":null,"onupdate":null,"target":"team_resources.id"}] | false | false | false |

### Constraints

- `{"columns":["booking_id","resource_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id","booking_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["resource_bookings.workspace_id","resource_bookings.id"]}`
- `{"columns":["workspace_id","resource_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["team_resources.workspace_id","team_resources.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`

### Indexes

- `{"columns":["workspace_id","resource_id"],"dialect_options":{},"expressions":["resource_booking_items.workspace_id","resource_booking_items.resource_id"],"name":"ix_resource_booking_item_resource","unique":false}`

## resource_bookings

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| title | VARCHAR(100) | false | false | null | null | [] | false | false | false |
| starts_at | TIMESTAMP WITH TIME ZONE | false | false | null | null | [] | false | false | false |
| ends_at | TIMESTAMP WITH TIME ZONE | false | false | null | null | [] | false | false | false |
| state | VARCHAR(16) | false | false | {"kind":"scalar","value":"confirmed"} | {"kind":"scalar","value":"confirmed"} | [] | false | false | false |
| target_side | VARCHAR(16) | false | false | null | null | [] | false | false | false |
| project_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | false | false | false |
| task_id | UUID | true | false | null | null | [] | false | false | false |
| notes | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| events | JSONB | false | false | {"kind":"callable","value":"builtins.list"} | {"kind":"sql","value":"'[]'::jsonb"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| created_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |

### Constraints

- `{"columns":["created_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["workspace_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_resource_booking_scope"}`
- `{"columns":["workspace_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_resource_booking_request"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"ends_at > starts_at AND ends_at <= starts_at + interval '7 days' AND char_length(btrim(title)) BETWEEN 1 AND 100 AND char_length(notes) <= 1000","initially":null,"kind":"CheckConstraint","name":"resource_booking_limits"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(events) = 'array' AND jsonb_array_length(events) <= 100 AND jsonb_typeof(request_payload) = 'object'","initially":null,"kind":"CheckConstraint","name":"resource_booking_json"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND state IN ('confirmed','cancelled') AND target_side IN ('brand','creator') AND (task_id IS NULL OR project_id IS NOT NULL)","initially":null,"kind":"CheckConstraint","name":"resource_booking_state"}`

### Indexes

- `{"columns":["workspace_id","starts_at","ends_at"],"dialect_options":{},"expressions":["resource_bookings.workspace_id","resource_bookings.starts_at","resource_bookings.ends_at"],"name":"ix_resource_booking_interval","unique":false}`

## resource_unavailability

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| resource_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"team_resources.id"}] | false | false | false |
| starts_at | TIMESTAMP WITH TIME ZONE | false | false | null | null | [] | false | false | false |
| ends_at | TIMESTAMP WITH TIME ZONE | false | false | null | null | [] | false | false | false |
| reason | TEXT | false | false | null | null | [] | false | false | false |
| cancelled | BOOLEAN | false | false | {"kind":"scalar","value":false} | {"kind":"sql","value":"false"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"team_resources.workspace_id"},{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| created_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |

### Constraints

- `{"columns":["created_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["workspace_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_resource_unavailability_request"}`
- `{"columns":["workspace_id","resource_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["team_resources.workspace_id","team_resources.id"]}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND ends_at > starts_at AND ends_at <= starts_at + interval '31 days' AND char_length(btrim(reason)) BETWEEN 1 AND 1000 AND jsonb_typeof(request_payload) = 'object'","initially":null,"kind":"CheckConstraint","name":"resource_unavailability_limits"}`

### Indexes

- `{"columns":["workspace_id","resource_id","starts_at","ends_at"],"dialect_options":{},"expressions":["resource_unavailability.workspace_id","resource_unavailability.resource_id","resource_unavailability.starts_at","resource_unavailability.ends_at"],"name":"ix_resource_unavailability_interval","unique":false}`

## service_categories

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| id | VARCHAR(40) | false | true | null | null | [] | false | false | false |
| name | VARCHAR(120) | false | false | null | null | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`

### Indexes

None.

## sessions

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| user_id | UUID | false | false | null | null | [{"ondelete":"CASCADE","onupdate":null,"target":"users.id"}] | false | true | false |
| token_hash | VARCHAR(64) | false | false | null | null | [] | true | false | true |
| expires_at | TIMESTAMP WITH TIME ZONE | false | false | null | null | [] | false | true | false |
| revoked_at | TIMESTAMP WITH TIME ZONE | true | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["token_hash"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["user_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":"CASCADE","onupdate":null,"targets":["users.id"]}`

### Indexes

- `{"columns":["expires_at"],"dialect_options":{},"expressions":["sessions.expires_at"],"name":"ix_sessions_expires_at","unique":false}`
- `{"columns":["user_id"],"dialect_options":{},"expressions":["sessions.user_id"],"name":"ix_sessions_user_id","unique":false}`

## submission_feedback

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_projects.id"}] | false | false | false |
| task_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_tasks.id"}] | false | false | false |
| submission_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"brand_submissions.id"}] | false | false | false |
| author_workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| author_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| author_name | VARCHAR(80) | false | false | null | null | [] | false | false | false |
| author_side | VARCHAR(16) | false | false | null | null | [] | false | false | false |
| target | JSONB | false | false | null | null | [] | false | false | false |
| comment | TEXT | false | false | null | null | [] | false | false | false |
| status | VARCHAR(16) | false | false | {"kind":"scalar","value":"open"} | {"kind":"scalar","value":"open"} | [] | false | false | false |
| events | JSONB | false | false | {"kind":"callable","value":"builtins.list"} | {"kind":"sql","value":"'[]'::jsonb"} | [] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["author_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["author_workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["project_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_projects.id"]}`
- `{"columns":["submission_id","author_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_submission_feedback_request"}`
- `{"columns":["submission_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_submissions.id"]}`
- `{"columns":["task_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["brand_tasks.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"CASE WHEN jsonb_typeof(target) != 'object' THEN false\n            WHEN target->>'kind' = 'video' THEN\n                target ?& ARRAY['kind','resource_id','timestamp_ms']\n                AND target - ARRAY['kind','resource_id','timestamp_ms'] = '{}'::jsonb\n                AND jsonb_typeof(target->'resource_id') = 'string'\n                AND CASE WHEN jsonb_typeof(target->'timestamp_ms') = 'number'\n                    THEN (target->>'timestamp_ms')::numeric BETWEEN 0 AND 60000\n                        AND (target->>'timestamp_ms')::numeric = trunc((target->>'timestamp_ms')::numeric)\n                    ELSE false END\n            WHEN target->>'kind' = 'block' THEN\n                target ?& ARRAY['kind','block_id'] AND target - ARRAY['kind','block_id'] = '{}'::jsonb\n                AND jsonb_typeof(target->'block_id') = 'string'\n            WHEN target->>'kind' = 'image' THEN\n                target ?& ARRAY['kind','resource_id','x','y','width','height']\n                AND target - ARRAY['kind','resource_id','x','y','width','height'] = '{}'::jsonb\n                AND jsonb_typeof(target->'resource_id') = 'string'\n                AND CASE WHEN jsonb_typeof(target->'x') = 'number' AND jsonb_typeof(target->'y') = 'number'\n                    AND jsonb_typeof(target->'width') = 'number' AND jsonb_typeof(target->'height') = 'number'\n                    THEN (target->>'x')::numeric >= 0 AND (target->>'y')::numeric >= 0\n                        AND (target->>'width')::numeric > 0 AND (target->>'height')::numeric > 0\n                        AND (target->>'x')::numeric + (target->>'width')::numeric <= 1\n                        AND (target->>'y')::numeric + (target->>'height')::numeric <= 1\n                    ELSE false END\n            ELSE false END","initially":null,"kind":"CheckConstraint","name":"submission_feedback_target"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"author_side IN ('brand', 'creator') AND status IN ('open', 'addressed', 'resolved') AND version > 0","initially":null,"kind":"CheckConstraint","name":"submission_feedback_state"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(btrim(comment)) BETWEEN 1 AND 2000 AND char_length(author_name) BETWEEN 1 AND 80","initially":null,"kind":"CheckConstraint","name":"submission_feedback_text"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(request_payload) = 'object' AND jsonb_typeof(events) = 'array' AND jsonb_array_length(events) <= 50","initially":null,"kind":"CheckConstraint","name":"submission_feedback_history"}`

### Indexes

- `{"columns":["submission_id","created_at","id"],"dialect_options":{},"expressions":["submission_feedback.submission_id","submission_feedback.created_at","submission_feedback.id"],"name":"ix_submission_feedback_submission","unique":false}`

## team_resources

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| kind | VARCHAR(16) | false | false | null | null | [] | false | false | false |
| user_id | UUID | true | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |
| name | VARCHAR(100) | false | false | null | null | [] | false | false | false |
| skills | JSONB | false | false | {"kind":"callable","value":"builtins.list"} | {"kind":"sql","value":"'[]'::jsonb"} | [] | false | false | false |
| notes | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| archived | BOOLEAN | false | false | {"kind":"scalar","value":false} | {"kind":"sql","value":"false"} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| version | INTEGER | false | false | {"kind":"scalar","value":1} | {"kind":"scalar","value":"1"} | [] | false | false | false |
| updated_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |
| workspace_id | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"workspaces.id"}] | false | false | false |
| request_id | UUID | false | false | null | null | [] | false | false | false |
| request_payload | JSONB | false | false | null | null | [] | false | false | false |
| created_by | UUID | false | false | null | null | [{"ondelete":null,"onupdate":null,"target":"users.id"}] | false | false | false |

### Constraints

- `{"columns":["created_by"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":["user_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["users.id"]}`
- `{"columns":["workspace_id","id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_team_resource_scope"}`
- `{"columns":["workspace_id","request_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_team_resource_request"}`
- `{"columns":["workspace_id","user_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":"uq_team_resource_person"}`
- `{"columns":["workspace_id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"ForeignKeyConstraint","match":null,"name":null,"ondelete":null,"onupdate":null,"targets":["workspaces.id"]}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"jsonb_typeof(skills) = 'array' AND jsonb_array_length(skills) <= 20 AND NOT jsonb_path_exists(skills, '$[*] ? (@.type() != \"string\" || @ == \"\" || @ like_regex \"^.{41,}$\")') AND jsonb_typeof(request_payload) = 'object'","initially":null,"kind":"CheckConstraint","name":"team_resource_json"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"kind IN ('person','equipment','venue') AND (kind = 'person') = (user_id IS NOT NULL)","initially":null,"kind":"CheckConstraint","name":"team_resource_kind"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"version > 0 AND char_length(btrim(name)) BETWEEN 1 AND 100 AND char_length(notes) <= 1000","initially":null,"kind":"CheckConstraint","name":"team_resource_text"}`

### Indexes

- `{"columns":["workspace_id","archived","kind"],"dialect_options":{},"expressions":["team_resources.workspace_id","team_resources.archived","team_resources.kind"],"name":"ix_team_resource_listing","unique":false}`

## users

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| email | VARCHAR(254) | false | false | null | null | [] | true | false | false |
| name | VARCHAR(80) | false | false | null | null | [] | false | false | false |
| password_hash | VARCHAR(512) | false | false | null | null | [] | false | false | true |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["email"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"UniqueConstraint","name":null}`
- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(name) BETWEEN 1 AND 80","initially":null,"kind":"CheckConstraint","name":"user_name_length"}`

### Indexes

None.

## workspaces

| Field | Type | Nullable | PK | Default | Server Default | FK | Unique | Index | Sensitive Design |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| name | VARCHAR(100) | false | false | null | null | [] | false | false | false |
| kind | VARCHAR(16) | false | false | null | null | [] | false | false | false |
| description | TEXT | false | false | {"kind":"scalar","value":""} | {"kind":"scalar","value":""} | [] | false | false | false |
| id | UUID | false | true | {"kind":"callable","value":"uuid.uuid4"} | null | [] | false | false | false |
| created_at | TIMESTAMP WITH TIME ZONE | false | false | {"kind":"callable","value":"app.models.now"} | {"kind":"sql","value":"now()"} | [] | false | false | false |

### Constraints

- `{"columns":["id"],"deferrable":null,"dialect_options":{},"initially":null,"kind":"PrimaryKeyConstraint","name":null}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(description) <= 500","initially":null,"kind":"CheckConstraint","name":"workspace_description_length"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"char_length(name) BETWEEN 1 AND 100","initially":null,"kind":"CheckConstraint","name":"workspace_name_length"}`
- `{"columns":[],"deferrable":null,"dialect_options":{},"expression":"kind IN ('client', 'creator')","initially":null,"kind":"CheckConstraint","name":"workspace_kind"}`

### Indexes

None.

