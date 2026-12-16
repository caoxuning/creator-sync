# Backend Verification

## Bounded Partner Identity Lock: 2026-10-28

### Contract and Scope

- Only `apps/api/**` was edited. The parent owns frontend, root documentation,
  E2E, application-schema migration and the already running API on port 9002.
  No service start/stop, actual workspace-data changes, seed command or Git
  command was performed by this backend task.
- `0005_partner_identity`, after `0004_module04`, adds only nullable
  `brand_partners.email VARCHAR(254)`, without a default or backfill. Existing
  partner IDs and data are retained; existing contact text is never interpreted
  as an email. Downgrade removes only the new column.
- Creation accepts optional `EmailStr` email, with the account-email trim/lower
  normalization. Missing, null, empty and whitespace-only input becomes NULL;
  invalid, NUL-containing and overlength email is rejected. Email is self-reported
  unverified contact, nonunique, and grants no account or workspace access.
- Partner PATCH accepts only `version`, `notes` and `archived`. All identity
  fields (`name`, `kind`, `specialty`, `contact`, `email`), `id`, `workspace_id`
  and unknown keys receive atomic 422, including unchanged/null values and mixed
  notes requests. A legacy NULL email cannot be filled by PATCH. Existing UUID
  ID remains authoritative; there is no new serial identifier.
- Owner/admin may archive and restore; members may edit active notes; viewers
  cannot write. Workspace guards, archived-row rules and revision conflicts are
  unchanged. Notes/archive still conservatively invalidate linked editable
  brief/proposal revisions. Existing project snapshots, including legacy JSON
  without email, are not rewritten. Project-start retry idempotence is retained.

### TDD and Verification

All database tests used real PostgreSQL through `tests/conftest.py`: each test
creates, migrates and drops only its random `test_<uuidhex>` schema. The email
restart regression recreates the FastAPI application and an independent DB pool;
it does not restart any running service.

Targeted command, run before and after production changes:

```text
python -m pytest tests/test_partner_identity.py tests/test_owner_hardening.py tests/test_brand.py -k "partner or conversion_snapshot or module04_migration" -q --tb=short
```

- RED: **23 failed, 40 passed, 107 deselected**, 51.98 s. Failures showed missing
  email output / rejected valid email creates, missing 0005 migration, and
  identity/contact PATCH returning 200 rather than required 422. No setup errors.
- GREEN: **63 passed, 107 deselected**, 58.02 s, on the same selection.
- Expanded GREEN: **67 passed, 107 deselected**, 63.63 s, after adding viewer
  identity rejection, valid cross-workspace notes rejection and nonnull-email
  frozen-snapshot coverage. No production change was needed for these additions.
- Full `python -m pytest -q --tb=short`: **519 passed, 0 failed, 0 skipped**,
  351.75 s; one existing Starlette TestClient/httpx deprecation warning. This
  includes the PostgreSQL metadata/migration roundtrip, demo protection and
  idempotence, authorization and concurrency regressions. No further runtime
  code or migration changes were needed after the migration-ready notice.
- `python -m app.export_openapi`: succeeded before the full suite. Parsed export
  confirms forbidden extra PATCH properties, exactly version/notes/archived,
  nullable optional create email, required nullable output email, and UUID ID.
- `python -m alembic upgrade 0004_module04:head --sql`: succeeded offline; business
  DDL is only `ALTER TABLE brand_partners ADD COLUMN email VARCHAR(254)`.
- The existing Starlette TestClient/httpx deprecation warning remains unsuppressed.

Exact changed files for this task:

```text
app/brand_schemas.py
app/models.py
migrations/versions/0005_partner_identity.py
tests/test_partner_identity.py
tests/test_brand.py
tests/test_owner_hardening.py
openapi.json
VERIFICATION.md
```

Exact test coverage:

- `test_partner_email_persists_across_app_and_pool_restart`: omitted, null,
  empty, blank, normalized and 254-character contact email (6 cases).
- `test_partner_email_invalid_create_is_atomic`: invalid syntax, NUL, 255
  characters and invalid types (8 cases), with no row/audit mutation.
- `test_partner_identity_keys_rejected_atomically_for_writers`: owner, admin,
  member and viewer, each with NULL/nonempty email (8 cases); each executes 48
  forbidden patches spanning identity/ID/workspace/unknown keys, changed/same/null
  values, and identity-only/mixed-notes bodies. Notes authorization is tested
  separately with a valid notes-only payload, not hidden behind schema 422.
- `test_partner_notes_and_archive_permissions`: all four workspace roles and
  outsider (5 cases), with valid payloads for meaningful 403/404 assertions.
- `test_partner_email_is_nonunique_unverified_contact_not_membership`;
  `test_partner_valid_notes_cannot_cross_workspace`;
  `test_partner_contact_email_is_frozen_in_project_snapshot`;
  `test_partner_email_additive_migration_preserves_legacy_data_and_snapshot`.
  The migration regression compares every existing table's rows across upgrade,
  allowing only the new NULL column; it also preserves legacy snapshot JSON and
  verifies legacy NULL email cannot be set by PATCH.
- Replaced rename-permitted coverage with
  `test_partner_identity_rejection_preserves_confirmation_and_frozen_identity`,
  `test_partner_notes_invalidates_open_confirmation_and_freezes_notes`, and
  `test_partner_notes_rejects_mixed_brief_and_proposal_snapshots`.
- Updated `test_partner_update_invalidates_only_linked_editable_briefs_once`:
  name/contact/specialty/kind now require 422 without side effects; notes/archive
  retain scoped invalidation, stale-notes 409, frozen-project and retry checks.
- Updated `test_conversion_snapshot_retry_and_frozen_sources` to reject mixed
  contact/notes changes, then verify a valid notes edit cannot rewrite snapshots;
  extended `test_partner_patch_explicit_null` to email/ID/workspace ID; advanced
  `test_module04_migration_roundtrip_preserves_previous_schema` head expectation.

## Sequential Brand Role Foundation: 2026-10-28

### Contract

All paths below have prefix `/api/v1/workspaces/{workspace_id}/brand`.
The three new GETs authenticate the current session and reuse the locked,
current-membership/client-workspace guard. Outsiders/removed members receive
`404 workspace_not_found`, creator workspaces `403 brand_workspace_required`,
and absent sessions `401 unauthenticated`. No public-market or cross-party
authorization was introduced. Team project visibility is unchanged.

- `/work-items` returns `BrandPage[TaskOut]` (`items`, `total`). `mine` is a
  boolean defaulting to `true` and compares assignment with the current actor's
  ID, not a caller-provided assignee. `mine=false` includes all team tasks,
  including unassigned ones, for every workspace role. Only tasks in active
  projects are returned. Optional `status` accepts the existing six task states.
  `q` defaults to empty, is at most 2000 characters, rejects NUL, and searches
  task title/specification case-insensitively with literal SQL wildcard escaping.
  Ordering is `due_date ASC, id ASC`. `limit` defaults to 24 (1..100), `offset`
  defaults to 0 (nonnegative). Totals apply every filter before pagination.
- `/audit` returns `BrandPage[BrandActivityOut]`, restricted to owner/admin.
  Member/viewer requests receive `403 forbidden`. It reuses the shared
  `brand_dashboard.activity_feed` sanitizer but selects all events from this
  workspace, newest `created_at DESC, id DESC` first.
  Details retain only string UUID values with `_id` keys, normalized as UUIDs;
  arbitrary secrets/notes/invalid IDs are omitted. Pagination matches the limits
  above. Its selection includes all workspace audit events, including management
  and preference events, independently of the shared activity selection.
- Existing `/activity` retains its response shape and all-role availability but,
  following the parent's P2 review, now permits only 34 explicitly named known
  business actions: catalog brand/category/product/SKU/media mutations and demo
  seed; content-plan create/update and item create/update; brand partner/brief/
  proposal/project/task/submission/change mutations and demo seed. No wildcard
  prefix matching is used. Workspace/member/invitation administration, personal
  favorites and unknown future actions are excluded from both items and totals.
  This intentionally closes the old shared-feed management-event bypass.
- `/projects/{project_id}/export` returns JSON with exactly these root fields:
  `{export_version: 1, project: ProjectOut, tasks: TaskOut[],
  submissions: SubmissionOut[], changes: ChangeOut[]}`. Arrays are flat and
  unpaginated, and include every submission sequence/review, not just the latest
  submission. Active and archived projects are readable by all four roles.
  Foreign/missing project IDs receive `404 project_not_found` after workspace
  authorization. The response has `Content-Type: application/json` and
  `Content-Disposition: attachment; filename="project-{canonical-uuid}.json"`.
  The filename is never built from a title. OpenAPI requires `export_version`
  and declares its value as the constant 1.

Export reads the project plus four ordered SQL collections, each scoped by
workspace, brand and project. Tasks sort by due date/ID, submissions by task
ID/sequence/ID, changes by creation time/ID, and media references by submission
ID/position/media ID. Counts and media IDs are assembled in batches, without
per-task/submission queries. There is no hidden 24/100-row cap or silent
truncation. The JSON is assembled in memory for one authorized project, not
streamed; no large-project load benchmark is claimed. Existing DTOs expose only
authorized business records and their business actor IDs/names. No account,
session, invitation, audit rows, password/token hashes, or private storage keys
are included. Media are IDs, not a downloaded binary archive; no nonexistent
task revision history is fabricated from current version counters.

### Test-First Evidence

- Added `tests/test_brand_role_foundation.py` before business implementation.
  Initial real-PostgreSQL run: **26 failed, 0 setup errors, 0 skipped in
  26.40 seconds**. Missing endpoints returned 404, and lock tests observed that
  the missing reads did not wait for current workspace membership.
- After implementation: **26 passed in 26.88 seconds**. Coverage includes
  owner/admin/member/viewer reads, manager-only audit, compatible shared activity,
  personal/team tasks, literal search, pagination/order, archived exclusion,
  outsider/creator/session guards, and real PostgreSQL removal/demotion races.
- A separate OpenAPI contract regression then failed because the default-valued
  `export_version` was not required in the generated schema. Making the constant
  explicit and required retained the identical runtime JSON. Pre-review focused run:
  **27 passed, 0 failed, 0 skipped in 27.96 seconds**.
- The initial full API run reported **481 passed, 0 failed, 0 skipped in
  332.73 seconds**, before the required-constant/P2 follow-ups. It is not the
  final post-review full-suite evidence.
- Parent P2 review identified management events still visible through shared
  activity. New member/viewer allowlist regressions plus an updated feed-scope
  assertion observed **3 failed in 4.56 seconds**, then **3 passed in 4.15
  seconds** after separating audit and shared-business selection. Tests retain
  every known business action and both demo actions, deny admin/preferences and
  unknown future actions, check filtered totals/pagination, and verify managers
  still receive the full sanitized audit independently of shared selection.
- The first selection patch shadowed the imported audit writer with its audit
  reader function. The existing favorite regression reproduced HTTP 500 instead
  of 200, including in intermediate **123 passed / 1 failed** brand-focused and
  **483 passed / 1 failed** full runs that loaded that intermediate code.
  Renaming the reader to `audit_activity` restored the original writer.
  The final focused rerun (all 29 foundation cases plus the favorite regression)
  reported **30 passed, 0 failed, 0 skipped in 33.18 seconds**.
- Final full API suite, started after the naming correction and with no further
  production changes: **484 passed, 0 failed, 0 skipped in 342.70 seconds**.
  The only final-run warning was the existing Starlette TestClient/httpx
  deprecation. Earlier concurrent runs also emitted the known upstream Pydantic
  field-alias warning; no warnings were suppressed or dependencies replaced.
- Export regressions exercise a two-version rejected/accepted delivery, review
  comments, approved scope changes, archive readability, unchanged audit counts,
  safe headers, and exclusion of audit secrets/account credentials/storage keys.
  A larger fixture returns **105 tasks, 209 submissions, 105 changes** in full;
  sibling-project and foreign-workspace nested records are excluded. Passing
  pagination parameters to export does not truncate any collection.
- Tests use the existing native PostgreSQL through `Read-LocalEnvironment` and
  `TEST_DATABASE_URL = DATABASE_URL`, with random isolated `test_*` schemas and
  temporary image storage. No SQLite, shared-schema data rewrite or seed ran.
- `python -m app.export_openapi` succeeded after the required-constant correction.
  `python -m compileall -q app tests` exited 0. The known Starlette TestClient/
  httpx deprecation remains unsuppressed; no dependency was changed.

### Scope And Handoff

- Code and OpenAPI readiness were announced before the full-suite completion so
  the parent could restart 9002 and proceed with sequential UI acceptance.
- No runtime service was started/stopped/restarted; no Git commands, migrations,
  seed edits/execution, user-data edits, dependencies, frontend/e2e or root docs
  were changed. Tests migrate only their own disposable schemas. No comment
  feature was expanded. Root contract/user-guide updates remain parent-owned.
- Source was locally reviewed; no independent reviewer/subagent tool was
  available. This backend foundation does not by itself complete a target role.
  Full role counters remain unchanged pending the parent acceptance workflow.

Exact files for this work package, relative to `apps/api`:

```text
app/brand_schemas.py
app/routes/brand.py
app/services/brand_dashboard.py
app/services/brand_projects.py
tests/test_brand_role_foundation.py (new)
openapi.json (generated)
VERIFICATION.md
```

## Final Parent Integration: 2026-10-27

- After the resume results below, independent review reproduced unseen proposal edits being accepted by an old confirmation. Three PostgreSQL regressions (amount, deadline, partner) failed before the fix and passed after proposal updates also bumped the parent brief revision under the existing workspace lock.
- A further privacy assertion reproduced personal favorite events appearing in shared activity. Events remain audited but are filtered from both shared-feed records and totals; the focused real-PG regression passed.
- Final parent rerun after both changes: **406 passed, 0 failed, 0 skipped in 279.17 seconds**, comprising the original311 plus95 Module04 cases. Three upstream warning instances remain, not suppressed. Current business migration is0004_module04; only recorded project services were restarted, original user catalog retained.
- Browser35, frontend unit18 and production build passed separately. Full integration evidence and actual limitations are in the root `docs/verification.md` Module04 section. The403-case result below is the earlier worker run, not the final total.

## Module04 Backend Resume: 2026-10-27

### Actual Results

- Resumed the existing Module04 models, migration, schemas, services and routes;
  did not replace the implementation. All edits remain within `apps/api`.
- First focused real-PostgreSQL run: **56 passed, 1 failed** in 75.67 seconds
  (`-x`). The existing archived-brand regression reproduced a combined brief
  archive/content edit returning 200 instead of `409 catalog_archived`.
  The service now allows only a standalone archive under an archived brand,
  matching the existing content-plan rule. The remaining original focused cases
  and this regression then passed: **4 passed** in 7.00 seconds.
- Expanded Module04 coverage from 60 to **92 cases**. Focused real-PostgreSQL
  verification: **92 passed, 0 failed, 0 skipped in 115.01 seconds**.
  Added explicit-null rejection and unchanged revisions, strict action versions,
  archive gates, failed-change atomicity, stale-change rejection, accepted and
  archived delivery immutability, cross-project child isolation, administrator
  actions, and direct database deletion protection for delivery and plan sources.
- Original test collection, excluding `test_brand.py`: **311 cases retained**.
  Full real-PostgreSQL run: **403 passed, 0 failed, 0 skipped in 368.01 seconds**
  (`python -m pytest -q --tb=short`), comprising all original 311 cases plus the
  92 Module04 cases. No original assertions or cases were removed in this resume.
- Tests load the supplied local environment without printing it, set
  `TEST_DATABASE_URL = DATABASE_URL`, and use only random isolated `test_*`
  PostgreSQL schemas and pytest-private image storage. Business-schema migration
  and runtime restarts remain the parent's responsibility.
- Real PostgreSQL migration roundtrip `0004 -> 0003 -> 0004` passed, retaining
  earlier catalog data. Scoped FK forgery and source-deletion tests use actual
  PostgreSQL constraints, not mocks or SQLite.
- `python -m compileall -q app migrations scripts tests`: exit 0.
- `python -m pip check`: exit 0, **No broken requirements found**.
- `python -m alembic heads`: one head, `0004_module04`.
- `python -m alembic upgrade head --sql`: exit 0; offline SQL only.
- `python -m app.export_openapi`: exit 0. The exported JSON equals the current
  application's schema and includes **22 brand paths / 29 operations**.
- The existing Starlette TestClient/httpx deprecation warning appeared in the
  focused runs. The full run additionally emitted two upstream Pydantic
  field-alias warnings (`workspace_id`, `data`) during concurrent app creation;
  this intermittent warning category was also observed during Module03.
  No dependencies were installed or warnings suppressed.
- No Git commit, service shutdown, runtime restart, system installation,
  frontend edit, root-document edit or credential output was performed.
- `brief_count` means all unarchived briefs, including converted briefs; the
  parent overview label should remain `未归档简报`.

## Module03 Backend Verification: 2026-10-27

### Actual Results

- Before implementation: **224 passed, 0 failed, 0 skipped in 62.66 seconds**,
  including the user's existing catalog demo tests. All previous test cases remain.
- Test-first run of the initial 70 Module03 cases: **15 failed, 55 setup errors**
  in 34.84 seconds. The observed causes were missing planning routes (404 instead
  of the expected API responses), missing OpenAPI schemas, and missing migration
  tables. Setup-dependent cases were subsequently exercised against real routes.
- First implemented focused run: **69 passed, 1 failed in 44.29 seconds**. The
  failing case reproduced catalog media deletion returning 503 from its new FK
  instead of `409 media_in_use`. A locked pre-delete guard fixes that behavior.
- Final full backend run: **311 passed, 0 failed, 0 skipped in 122.39 seconds**.
  This is all 224 baseline cases plus 87 Module03 cases. The only existing test
  change updates the migration roundtrip's exact expected table set for the three
  new tables; no earlier assertions or test cases were removed.
- Tests used the supplied native PostgreSQL via `Read-LocalEnvironment` and
  `TEST_DATABASE_URL = DATABASE_URL`. Every database fixture creates a random
  isolated `test_*` schema, applies migrations there, and drops only that schema.
  Image fixtures use isolated pytest storage, not the live catalog storage.
  Database credentials, session cookies, and invitation tokens were not printed.
- Two non-failing warnings were observed: the existing Starlette TestClient HTTPX
  deprecation, and an intermittent upstream Pydantic field-alias warning during
  concurrent app construction (`to_date` in this run; similar alias warnings were
  already observed in Module02). No warning was suppressed or dependency changed.
- `python -m compileall -q app migrations scripts tests`: exit 0.
- `python -m pip check`: **No broken requirements found**.
- `python -m alembic upgrade head --sql`: exit 0, offline SQL generation only.
- `python -m app.export_openapi`: exit 0. Exported before the full test run so the
  frontend could generate types, then freshly regenerated after verification.
  All eight planning operations and exact `ContentPlanOut`, `ContentPlanItemOut`,
  `ContentPlanCalendarItem` schemas are present in `apps/api/openapi.json`.

### Verified Behavior

- Client-workspace enforcement on every planning route; outsiders receive 404
  before kind disclosure; viewer writes denied; member/admin/owner editing;
  manager-only plan archive/restore. Real PostgreSQL lock observations prove
  writes wait for membership demotion/removal and workspace-kind changes, then
  refresh authorization after the wait.
- Plan/item persistence across application recreation, exact response fields,
  trimmed names/titles, search and filters, deterministic ordering, counts,
  input bounds, strict integer quantity/revision checks, NUL rejection, explicit
  null rules, and forbidden unknown or immutable parent fields.
- Plan and item optimistic revisions with concurrent single-winner updates.
  Every successful item create/update increments the parent plan revision and
  timestamp too. Failed writes leave both item and parent unchanged. A database
  audit trigger failure proves item creation and parent mutation roll back together.
- Local SQL `DATE` storage and exact `YYYY-MM-DD` input; timestamps/numeric dates
  rejected; inclusive 1..366-day periods; leap day and both endpoint dates;
  combined final-state period validation; planned item date guards; cancelled
  historical dates retained; item restoration revalidates dates.
- Workspace/brand/product/SKU/media source forgery rejected on both create and
  update, including wrong item parent plan. Composite database FKs reject direct
  scope forgery. Ordered reference media use a real FK join table, with unique
  media IDs and at most 10 positions per item.
- Archived product references remain readable and maintainable when unchanged;
  changed/new archived sources are rejected. Brand archive blocks planning edits
  except a standalone manager plan archive. Plan archive makes items read-only;
  restore is a standalone manager patch to draft after restoring its brand.
- Existing catalog SKU/media deletion now returns `409 sku_in_use` or
  `409 media_in_use` under the same workspace lock. Planned, cancelled, and
  archived-plan references remain intact; media bytes remain readable after a
  rejected deletion. Explicitly unlinking references permits later catalog
  deletion. Catalog-reference FKs do not cascade source deletion into plans.
- Calendar accepts inclusive 1..93-day ranges, is registered before `/{plan_id}`,
  includes only planned items in non-archived plans, and applies brand/channel
  filters. A 105-event leap-day test verifies no 24/100-row truncation. Ordering is
  due date, creation time, then ID, with real parent plan ID/name per event.
- Empty-to-head and downgrade/upgrade metadata parity pass. A Module03
  downgrade/upgrade preserves previously created brand/product/SKU data. The
  0003 change adds three planning tables plus a scoped media unique constraint;
  there is no catalog data rewrite or seed execution.

### Decisions And Remaining Boundaries

- The clarified activation rule is a **draft-to-active transition gate**. Later
  cancellation of the last planned item leaves the plan active. Editing that
  active plan or reasserting its current status remains allowed; returning to
  draft and activating again requires a planned item. No completion state is
  inferred from cancellation or counts.
- Invalid plan periods return 422; otherwise an out-of-period planned item or
  conflicting period change returns `409 plan_dates_conflict`. Stale revisions
  are checked before edit-specific conflicts. Brand is immutable on a plan;
  item parent/workspace/brand keys are rejected rather than silently ignored.
- Source preservation compares final product/SKU IDs and the reference ID set.
  Reordering the same image set is allowed after product archive; changing that
  set while retaining an archived product is conservatively rejected. Explicit
  detach/switch to valid active or brand-only sources is allowed. Non-source item
  maintenance retains the original references and revalidates planned dates.
- Read and write operations reuse the coarse workspace lock for consistent
  current membership and source guards. This serializes activity within one
  workspace; no high-volume throughput/load benchmark is claimed. Calendar
  responses intentionally return every match within the bounded date range.
- Source names/facts remain live catalog data, not frozen snapshots or history.
  PostgreSQL scope constraints backstop the service checks; cross-row date,
  archive, kind, and reference-product eligibility rules are service-enforced.
- Parent owns the live-schema `0003_module03` migration, owned-server restart,
  frontend type generation and browser/e2e verification, and root documentation.
  Backend code and OpenAPI readiness were announced in chat. No live schema was
  migrated here, and no server was started, stopped, or restarted.
- All source edits are confined to `apps/api/**`. Frontend/root docs/e2e,
  existing catalog demo and seed/startup code, dependencies, branches, commits,
  pushes, and unrelated untracked work were left unchanged. No independent
  reviewer agent was available in this task's tool set; this records executed
  tests and source review, not an independent-review claim.

### Exact Module03 Files

All paths below are relative to `E:/毕业设计/brand-content-platform/apps/api`:

```text
app/content_plan_schemas.py                 (new)
app/routes/content_plans.py                 (new)
app/services/content_plans.py               (new)
app/models.py
app/main.py
app/services/catalog.py
app/services/catalog_media.py
migrations/versions/0003_module03.py         (new)
tests/test_content_plans.py                 (new)
tests/test_integration.py                   (table-set expectation only)
openapi.json                                (generated)
VERIFICATION.md
```

## Module02 Final Verification

- Final full backend run: **220 passed, 0 failed, 0 skipped in 56.28 seconds**.
  This retains all 145 original tests and adds 75 catalog/media cases. The only
  warning is the existing Starlette TestClient HTTPX deprecation; no dependency
  replacement was made to silence it. A prior concurrent run also emitted an
  upstream Pydantic alias warning, absent from the final run.
- Verification used the supplied real native PostgreSQL through the local
  environment loader, not Docker, SQLite, or an in-memory substitute. No Docker
  availability is claimed. Database secrets and session cookies were not printed.
- Each database fixture uses a separate random PostgreSQL schema, upgrades from
  empty to Alembic head, and drops only that schema. Migration roundtrip and
  metadata parity pass; a separate Module02 downgrade/upgrade preserves existing
  Module01 account/workspace data. No live-schema migration or seed was run.
- Image fixtures use `tmp_path/private-images`. Because the shared Windows pytest
  temp root is inaccessible here, the fixture infrastructure selects a unique
  test-run directory under the API's ignored `.pytest_cache`, unless the caller
  explicitly sets `--basetemp`. No tests use the configured live storage directory.
- TDD evidence: baseline **145 passed**. The initial new-test attempt hit the
  inaccessible temp root, which was corrected before implementation. The next
  run observed **4 failed / 48 setup failures** caused by missing catalog routes
  and missing pre-parser size enforcement. After implementation, **50 passed /
  2 failed** exposed encoded filename NUL and missing-file form handling. The
  first full green run was **197 passed**. A further four red regressions exposed
  stale-version error precedence and malformed multipart normalization; then
  **216 passed**. The manager-only brand-image ruling produced **2 failed /
  2 passed** before its authorization change; the final full run is 220 passed.
  Setup-dependent cases were re-exercised after their prerequisite routes existed.
- Verified behaviors: persistence/reload; filters and SKU-code search; exact media
  scopes; Unicode casefold name/key uniqueness; uppercase SKU codes; nullable
  categories; text/parameter limits and NUL rejection; revisions and concurrent
  single-winner updates; archive/restore; category/SKU deletion guards; audit
  rollback; current roles/membership; cross-workspace IDs and parent mismatch.
- Verified image behaviors: real JPEG, PNG, and WebP decode/re-encode; metadata
  removal; MIME spoof resistance; private authenticated content URLs and headers;
  invalid/truncated/unsupported images; pixel/file-size limits; pre-parser request
  rejection with declared and chunked bodies; malformed and duplicate multipart
  fields; archive and uploader/manager rules; brand-only manager permissions;
  missing/unavailable storage; new-file cleanup; deletion rollback and deferred
  PostgreSQL commit-time failures. PNG animation is flattened to the first frame.
- Real lock tests observe PostgreSQL blocking and prove catalog writes wait for
  workspace membership mutations, then recheck removal/demotion after the lock.
- `python -m app.export_openapi` succeeded after the final run; the generated
  `openapi.json` has all five agreed `*Out` schemas and full `/api/v1/...` image
  content paths. `python -m pip check`: **No broken requirements found**.
- Added exact runtime pins `Pillow==13.0.0` and `python-multipart==0.0.32`;
  regenerated `requirements.lock` with the existing resolver script and installed
  only into the project's `.venv`. No new vulnerability audit was run for Module02;
  the historical Module01 audit below is not a claim about these new dependencies.
- No servers were restarted, commits/pushes/reverts performed, or frontend/e2e/root
  source/docs/AGENTS files changed. The parent was notified when OpenAPI was ready
  and again when the backend was ready for its script-managed integration.

### Module02 Decisions And Limits

- Every catalog operation uses the existing workspace lock to keep authorization
  current and serialize reference guards. This is deliberately coarse-grained for
  the local application. PostgreSQL composite foreign keys also enforce scope.
- Archived-resource restoration is a separate manager patch with only `version`
  and `archived: false`. No hard-delete API exists for brands/products. Stale
  revisions are checked before edit-specific conflicts. Product brand is immutable.
- Brand-only media upload/deletion is manager-only, including after uploader
  demotion; member uploader deletion rights apply to product/SKU media only.
- Storage keys are random UUID basenames, never serialized or accepted from a
  request. Content is read while authorization remains locked and is not mounted
  as static/public content. Re-encoded output is additionally capped at 10 MiB.
- Local storage and PostgreSQL are not one crash-atomic resource. A crash or an
  unlink error after a successful deletion commit can leave a private orphan or
  `.deleting` file requiring operator reconciliation. Handled database failures
  restore staged deletions and remove newly created files. Do not change storage
  configuration while serving requests; no storage migration/reconciler is claimed.
- Browser, responsive viewports, frontend types, owned-server restart, root
  verification notes and the single Chinese user guide remain the parent's scope.

### Module02 Changed Files

All paths are relative to `apps/api`; existing untracked work was preserved.

```text
.gitignore
README.md
VERIFICATION.md
pyproject.toml
requirements.lock
openapi.json
app/catalog_schemas.py
app/config.py
app/dependencies.py
app/main.py
app/middleware.py
app/models.py
app/routes/catalog.py
app/services/catalog.py
app/services/catalog_media.py
migrations/versions/0002_module02.py
tests/conftest.py
tests/test_catalog.py
tests/test_catalog_media.py
tests/test_integration.py
```

## Historical Module01 Verification

## Result

- Python 3.12, real PostgreSQL 17.11 at localhost, nonsuperuser database owner.
- Final `python -m pytest -q`: **145 passed, 0 failed, 0 skipped**, 15.02 seconds
  after the persisted-text NUL regression fix (initial module run: 90 passed).
- All database fixtures created random isolated schemas, applied real Alembic
  migrations and cleaned their own schema afterward. No SQLite or fake store.
- The root interpreter was reinstalled against the updated application/test pins
  with the user's explicit authorization. The lock was resolved from the project,
  not from `pip freeze`; pip-audit/tool-only dependencies are not in the lock.
- `python -m pip_audit --disable-pip --no-deps -r requirements.lock`: **No known
  vulnerabilities found**. This checks all fully pinned runtime/test dependency
  entries in the lock, not just top-level packages. It is an advisory snapshot,
  not an assurance against future advisories. The tool notes that artifact hashes
  would further harden package supply-chain reproducibility.
- `python -m pip check`: **No broken requirements found**.
- `python -m compileall -q app migrations scripts tests`: exit 0.
- `python -m app.export_openapi`: exit 0, generated `openapi.json`; the explicit
  unreachable-database test proves generation does not require a live database.
- `python -m alembic upgrade head --sql`: successfully emitted PostgreSQL DDL.
  Real integration tests additionally verified upgrade/downgrade/upgrade and zero
  differences between migrated schema and SQLAlchemy metadata.
- Launched the actual requested Uvicorn module/app-dir entry point on a temporary
  free loopback port, with access logging disabled. `/health/live`, `/health/ready`
  (real PostgreSQL query), and `/openapi.json` each returned 200. The owned smoke
  process was then stopped; no existing listener was terminated or occupied.

## Test-First Evidence

### P2 Persisted Text NUL Follow-Up

The independent review's NUL finding was reproduced before changing production
code. `python -m pytest tests/test_persisted_text.py -q --tb=short` against real
PostgreSQL first reported **30 failed, 25 passed**. All six affected endpoint
cases returned 503 instead of the required 422: register name, profile name,
workspace create name/description, and workspace update name/description. Model
validation also incorrectly accepted NUL at the start, middle and end of text.

The fix adds shared persisted-input validation to the input model base and a
dependency check that runs before any database session/authentication read.
Name/description JSON schemas additionally publish the NUL-excluding pattern.
Email and role/kind fields use the same early guard and retain their existing
strict email/enum validation. Raw password and token hash inputs are not treated
as persisted text and are never stripped or truncated.

After the fix, the focused suite reported **55 passed**; the full suite reported
**145 passed**, with no database skips. Regressions verify redacted error and log
output, unchanged users/workspaces/sessions/audits, leading/middle/trailing NUL,
valid Unicode/newlines, and zero connection attempts against an unreachable
database for all six affected requests. OpenAPI was regenerated, compile checks
passed, and `pip check` reported no broken requirements. The existing upstream
TestClient deprecation warning remains unsuppressed.

Files changed for this follow-up only:

```text
app/schemas.py
app/dependencies.py
tests/test_persisted_text.py (new)
openapi.json (regenerated)
README.md
VERIFICATION.md
```

No migration/dependency update was needed. The main thread's running preview
process was not started, stopped or restarted; main must restart it to load this
fix. No frontend, shared startup/stop scripts, root config or shared docs changed.

### Initial Module Implementation

The tests were created before business implementation. The initial executed test
failed with `AssertionError: Module01 backend is not implemented` before the app
package existed. The first database-free pass subsequently reported 48 passed and
10 explicit PostgreSQL skips while no test URL was available; these were never
reported as successful integration tests.

Additional observed red/green regressions:

- Missing OpenAPI cookie authentication declaration: failed with `None` versus
  `[{"SessionCookie": []}]`, then passed after adding the actual security scheme.
- Misspelled environment `Production` bypassed production checks: failed because
  configuration did not reject it; restricted environment values now reject it.
- Actual PostgreSQL server timezone was `Asia/Shanghai`: the UTC connection test
  failed, then passed after explicitly forcing UTC for every application/test
  connection. API timestamp assertions now check UTC `Z` output as well.

After the main thread provisioned real PostgreSQL, all integration tests ran.
One initial failure exposed a test's assumption about ambient APP_ORIGINS; test
configuration is now explicitly isolated from the main local environment.

## Coverage

- All 20 contract operations, response envelopes, UUID/timestamp serialization,
  normalization, validation bounds, immutable email, duplicates and wrong login.
- Argon2id storage, hashed opaque sessions/invitations, absolute session expiry,
  cookie attributes, revocation and session persistence across app recreation.
- Exact-Origin allowlist, absent/wrong/duplicate origins, multiple configured
  origins, redacted validation responses, safe audit metadata and request logs.
- Exhaustive owner/admin/member/viewer policy matrices; API owner invariants,
  manager self-protection, admin restrictions, member/viewer reads and denials,
  membership removal/leave and cross-workspace/member/invitation ID isolation.
- Invitation preview masking, expiry, revoke, replacement, wrong email, replay,
  duplicate membership, stale demoted/removed/readded inviter membership.
- Independent-connection concurrent accept (one success/one conflict) and
  concurrent issue (one success/one conflict).
- Deterministic concurrent inviter downgrade/removal: tests held a workspace
  transaction, observed the acceptance connection blocked via `pg_blocking_pids`,
  committed the downgrade/removal, then verified acceptance returned 403.
- PostgreSQL-triggered audit failure verifies the workspace update rolls back
  together with its audit insert rather than committing partial business state.
- Real readiness failure against an unreachable database returns 503, while
  liveness remains 200. No healthy readiness fallback.

## Remaining Work and Limits

- No backend implementation/database-verification blocker remains.
- The main thread owns application-schema migration, persistent server startup
  and frontend/Playwright verification. Only disposable test schemas were migrated
  here; run `python -m alembic -c apps/api/alembic.ini upgrade head` from the root
  after loading the local environment before starting business requests.
- One non-failing upstream warning remains: Starlette's TestClient deprecates
  httpx in favor of httpx2. The pinned httpx 0.28.1 test adapter currently works;
  no warning was suppressed. Runtime endpoints do not depend on this test adapter.
- Email ownership is not verified, as explicitly approved in the contract. Do
  not expose this local module as a certified public-production identity system.
- No demo seed was executed. No public/default account password was created.
- Docker remains an environment issue owned by main; verification used the real
  native PostgreSQL instance supplied by main, not a Docker or SQLite substitute.
- No commits, frontend edits, root package/config edits, or messages to other
  chats were made. This file lives here because writes were restricted to apps/api.

## Exact Changed Source Files

All files below are new and contained in `E:/毕业设计/brand-content-platform/apps/api`:

```text
.gitignore
README.md
VERIFICATION.md
alembic.ini
pyproject.toml
requirements.txt
requirements.lock
openapi.json
app/__init__.py
app/config.py
app/db.py
app/dependencies.py
app/errors.py
app/export_openapi.py
app/main.py
app/middleware.py
app/models.py
app/policies.py
app/schemas.py
app/security.py
app/seed.py
app/routes/__init__.py
app/routes/auth.py
app/routes/invitations.py
app/routes/workspaces.py
app/services/__init__.py
app/services/accounts.py
app/services/common.py
app/services/invitations.py
app/services/workspaces.py
migrations/env.py
migrations/script.py.mako
migrations/versions/0001_module01.py
scripts/lock_dependencies.py
tests/conftest.py
tests/test_integration.py
tests/test_policies.py
tests/test_persisted_text.py
tests/test_security.py
```

Ignored generated test/build caches and the two transient smoke log files are not
source changes. No file outside apps/api was edited; the explicitly authorized
root `.venv` package upgrade is the only shared environment change.

## 2026-10-28 Brief Source Binding

This section records the backend-only product -> brief -> project handoff.
All commands used `C:/Program Files/PowerShell/7/pwsh.exe`, `login: false`;
the checked PowerShell version was 7.6.9. The working directory was
`E:/毕业设计/brand-content-platform` unless noted otherwise. No live-schema
migration, service restart, seed run, dependency installation, commit, reset or
revert was performed by this worker. All database tests used real PostgreSQL
with the existing fixture's random `test_<uuid>` schemas and cleanup.

### Contract and Choices

- `BriefInput`: nullable `product_id` / `sku_id`, default null; unique ordered
  `reference_media_ids`, default empty, at most 10. `BriefUpdate` is partial;
  explicit null is permitted only for product/SKU among these new fields.
- `BriefOut` adds those fields plus server-owned `source_snapshot` with exactly
  `brand`, `product`, `sku`, `media` keys for newly captured facts. Catalog output
  models supply revisions, SKU parameters and selected image metadata/private
  authenticated content URLs; no storage keys are exposed.
- Explicit source-field PATCHes recapture even when the effective selection is
  unchanged, and require an active product. Ordinary text/status PATCHes preserve
  stored facts exactly. Effective tuples are validated with the existing content
  planning source rules before replacement. Conflicting retained images/SKU are
  rejected, not silently cleared.
- Plan conversion copies sources once and retries remain idempotent. Project
  confirmation validates a currently active product without refreshing facts;
  the existing project snapshot freezes the complete brief source snapshot.
- `0006_brief_sources` follows `0005_partner_identity`, uses scoped composite
  product/SKU/media FKs and ordered `brand_brief_media` links. Legacy rows retain
  null product/SKU, empty media links and `{}` snapshots without inferred facts.
- Brief references protect media and SKU deletion after plans unlink, including
  archived/converted briefs. Existing authorization and workflow locks remain.
- New development demo batches use the same binding helper. Existing batch
  markers still prevent automatic changes; no real demo batch was executed.

### Exact Commands and Results

Database test commands started with this process-local setup (no secrets printed):

```powershell
. ./scripts/common.ps1
Read-LocalEnvironment
$env:TEST_DATABASE_URL=$env:DATABASE_URL
```

Initial RED, before business implementation: **10 failed, 5 passed**. Missing
input fields returned 422; conversion lacked snapshots; migration columns were
absent.

```powershell
& ./.venv/Scripts/python.exe -m pytest apps/api/tests/test_brief_sources.py -q
```

Expanded source and migration GREEN: **22 passed** (20 source cases plus two
older migration cases). Migration tests now check their own target revision
before upgrading to head, rather than assuming revision 0005 is always latest.

```powershell
& ./.venv/Scripts/python.exe -m pytest apps/api/tests/test_brief_sources.py apps/api/tests/test_brand.py::test_module04_migration_roundtrip_preserves_previous_schema apps/api/tests/test_partner_identity.py::test_partner_email_additive_migration_preserves_legacy_data_and_snapshot -q
```

Broader targeted run: **279 passed, 1 failed**, the old migration-head assertion
above, already loaded before its correction:

```powershell
& ./.venv/Scripts/python.exe -m pytest apps/api/tests/test_brief_sources.py apps/api/tests/test_brand.py apps/api/tests/test_catalog.py apps/api/tests/test_catalog_media.py apps/api/tests/test_content_plans.py -q
```

Full serial runs identified the demo ORM-constructor compatibility issue and an
old explicit table-list assertion missing `brand_brief_media`. The later serial
run completed **538 passed, 1 failed** using that previously collected assertion;
the corrected metadata/migration test independently passed. Focused commands:

```powershell
& ./.venv/Scripts/python.exe -m pytest apps/api/tests -q
& ./.venv/Scripts/python.exe -m pytest apps/api/tests/test_brand_demo.py -x -q
& ./.venv/Scripts/python.exe -m pytest apps/api/tests/test_brand_demo.py -q
& ./.venv/Scripts/python.exe -m pytest apps/api/tests/test_integration.py::test_migration_roundtrip_and_metadata -q
```

Demo RED was **1 failed**, then GREEN **5 passed**. Metadata roundtrip RED was
**1 failed**, then GREEN **1 passed**, including empty Alembic/ORM metadata diff.

Final fresh complete API verification ran each of all 14 test modules in three
independent processes, preserving per-test schema isolation. Result:
**539 tests, 0 failures, 0 errors, 0 skipped; every module exit code 0**.
JUnit evidence is in `apps/api/.pytest_cache/test_*-final.xml` (generated cache).

```powershell
. ./scripts/common.ps1
Read-LocalEnvironment
$env:TEST_DATABASE_URL=$env:DATABASE_URL
$python=(Resolve-Path ./.venv/Scripts/python.exe).Path
$reportRoot=(Resolve-Path apps/api/.pytest_cache).Path
$results=Get-ChildItem apps/api/tests/test_*.py | ForEach-Object -Parallel {
    $report=Join-Path $using:reportRoot ($_.BaseName + '-final.xml')
    $output=& $using:python -m pytest $_.FullName -q -p no:cacheprovider "--junitxml=$report" 2>&1
    $code=$LASTEXITCODE
    [pscustomobject]@{Module=$_.Name;Code=$code;Report=$report;Output=($output -join "`n")}
} -ThrottleLimit 3
$tests=0; $failures=0; $errors=0; $skipped=0
foreach ($result in $results) {
    [xml]$report=Get-Content -LiteralPath $result.Report -Raw
    foreach ($suite in $report.testsuites.testsuite) {
        $tests += [int]$suite.tests; $failures += [int]$suite.failures; $errors += [int]$suite.errors; $skipped += [int]$suite.skipped
        Write-Output "$($result.Module): tests=$($suite.tests) failures=$($suite.failures) errors=$($suite.errors) skipped=$($suite.skipped) exit=$($result.Code)"
    }
    if ($result.Code -ne 0) { Write-Output $result.Output }
}
Write-Output "TOTAL tests=$tests failures=$failures errors=$errors skipped=$skipped"
if (@($results | Where-Object Code -ne 0).Count -gt 0) { exit 1 }
```

Final module counts: brand 98; brand demo 5; brand role foundation 29; brief
sources 20; catalog 43; catalog demo 4; catalog media 32; content plans 87;
integration 23; owner hardening 45; partner identity 31; persisted text 55;
policies 39; security 28.

OpenAPI generation succeeded twice; the final run used working directory
`E:/毕业设计/brand-content-platform/apps/api`:

```powershell
& ../../.venv/Scripts/python.exe -m app.export_openapi
```

Byte compilation also exited 0:

```powershell
& ./.venv/Scripts/python.exe -m compileall -q apps/api/app apps/api/migrations apps/api/tests/test_brief_sources.py
```

Existing upstream test warnings remain: Starlette TestClient/httpx deprecation
and intermittent Pydantic field-alias warnings during concurrency tests. No
warning filter or runtime dependency changes were made. Frontend type generation,
live migration and UI integration remain owned by the parent worker.

### Changed Files for This Handoff

All paths are below `E:/毕业设计/brand-content-platform/apps/api`:

```text
app/brand_demo.py
app/brand_schemas.py
app/models.py
app/services/brand_briefs.py
app/services/brand_common.py
app/services/catalog.py
app/services/catalog_media.py
migrations/versions/0006_brief_sources.py
tests/test_brief_sources.py
tests/test_brand.py
tests/test_brand_demo.py
tests/test_integration.py
tests/test_partner_identity.py
openapi.json
VERIFICATION.md
```
# 2026-10-29 Brand Internal Closure

Backend handoff scope: plan items 1-5 and L08 only. No auth/session changes,
frontend/script edits, live migration, seed execution, service restart, commit,
revert or unrelated-data modifications by this worker. PostgreSQL server 17.11;
PowerShell 7.6.9. Parent owns L07, Web integration/types, live migration and
four-role browser acceptance. This backend work does not increase platform role
completion counts by itself.

## Contract And Migration

- Final detailed interface: `docs/brand-internal-api-contract.md`, written before
  bulk implementation. New endpoints: delivery-baseline, source history/update,
  task acknowledge-sources, all under existing workspace/brand project paths.
- Schema frozen and affirmed ready for parent-managed live upgrade after backup
  and original-field fingerprints. Parent has generated Web types. Worker will
  not change 0007/schema after this handoff; structural changes require 0008.
  Parent subsequently reported the public-schema upgrade applied after pg_dump
  backup, with all eight original-table fingerprints identical after excluding
  new columns. Parent also reported demo initialization and three real task
  assignments. Those live operations/evidence belong to parent; this worker
  applied migrations only inside disposable PostgreSQL test schemas.
- `0007_brand_internal_closure` follows `0006_brief_sources`; additive delivery,
  source/history/media-reference and durable media-cleanup tables. Existing
  original project snapshots are untouched. Current source copies ONLY already
  recorded facts. Old delivery baselines remain false; old submission declared
  quantity is 0 with no delivery link, never silently counted. Old pending change
  proposals have base_terms_version=0 and must be rejected/reproposed.
- Task writes do not invalidate pending terms proposals. Approved terms changes,
  source correction and explicit baseline establishment do. Delivery additions
  are atomic with approval and block archive until explicitly accepted.
- Creation guard follow-up: when supplied, terms_version is authoritative even
  when captured project_version became stale due to task execution. Omitting
  terms_version retains the broad legacy project_version guard. Added real-PG
  regression first failed (409 instead of 201), then passed, including rejection
  after a true source/terms change and rejection for an old client with stale
  project_version. Single-case GREEN: **1 passed**, 2.25s, exit0. Post-follow-up
  closure + existing brand focused GREEN: **133 passed**, 122.17s, exit0, JUnit
  `.pytest_cache/internal-terms-focused.xml`. This follow-up changes no schema
  or OpenAPI fields; 0007
  remains frozen and ready for parent live application. A post-follow-up full
  serial full run GREEN: **574 passed, 0 failed/errors/skipped**, 440.72s,
  exit0, `.pytest_cache/internal-terms-final-full.xml` (539 original +35 new).
- Final authorization review follow-up: submitted handover reassignment also
  returns pending evidence, so it must retain manager-only review authority.
  New real-PG regression RED: **1 failed** (member got200 instead of403).
  Service-only permission guard GREEN: **5 passed**, 6.99s, covering explicit
  manager return followed by allowed member reassignment, original three
  handover-loss scenarios, and authoritative captured terms. New frontend
  fields/DDL are unchanged; contract specifies the submitted-only manager gate.
  Final post-guard COMPLETE per-module GREEN: **575 tests, 0 failures, 0 errors,
  0 skipped**, all **15 modules exit0**, including **36 internal-closure tests**
  (539 original +36 new). Results: `.pytest_cache/test_*-internal-complete.xml`.
  This verified the code before the later P2 cancelled-task restoration review
  recorded below; it is newer than both serial full-run records.
- Image credit requires unique proof IDs within one deliverable, including
  concurrent acceptance. Other content types use declared sets/videos/articles,
  not image count. Proof uploads remain the existing 1..10 image contract.
- Source corrections retain immutable original/current history and protected
  media/SKU references. Acceptance checks BOTH task acknowledgement and the
  submission source version. An old pending submission can be explicitly
  returned for resubmission; acknowledgement alone cannot validate it.
- Removing/leaving/downgrading assignees atomically records handover and assignment
  history; accepted/cancelled history stays intact. Viewer is never a new assignee.
  Existing team write visibility is unchanged. Planning execution is read-derived.
- L08: database deletion and durable cleanup obligation commit together, before
  unlink. Post-commit file/cleanup failures return the original successful
  `200 {ok:true}`. Idempotent retry runs on startup, later deletes and operator
  `python -m app.media_cleanup --limit 100`. Retry failure logs are redacted;
  missing files are success; locked rows use SKIP LOCKED and attempt-based fairness.

## Test-First Evidence

- Initial real-PG new workflow RED: **13 failed**, including missing delivery /
  terms fields and L08 returning storage_unavailable after committed deletion.
  Initial implementation GREEN: **13 passed**.
- Image reuse / plan read model RED: **2 failed, 1 passed**. Source-only historical
  SKU guard / complete assignment history RED: **2 failed, 1 passed**. Unexpected
  cleanup exception RED: **1 failed**, returned 500 after logical delete.
- First broad focused run: **48 passed, 1 failed**, old explicit migration table
  enumeration. Later focused run: **151 passed, 1 failed**, a newly authored
  legacy-fixture ID lookup; corrected in a separate **19 passed** run.
- First full run (earlier collected tests while work continued): **535 passed,
  20 failed**, 435.78s. Failures were outdated one-proof/three-image archive and
  viewer-assignment fixtures, old task-version-invalidates-terms expectations,
  output/table enumerations, and startup cleanup being counted as request DB
  access. Tests now provide real three-image proof, forbid viewer assignment,
  distinguish terms revisions, and measure NUL request DB access after startup.
  No business quantity or permission was relaxed to satisfy old tests.
- Expanded closure/demo/metadata focused GREEN: **37 passed**, 37.07s. Existing
  persisted-text plus planning suite: **142 passed**, 96.52s.
- Pre-follow-up fresh serial full-suite GREEN: **573 passed, 0 failed, 0 errors,
  0 skipped**, **430.99s**, exit 0. This is the original 539 tests plus 34 new
  closure regressions. JUnit: `.pytest_cache/internal-final-full.xml`.
  No skipped integration tests have been counted as success.

Pre-follow-up per-module counts: brand98; brand_demo5; brand_internal34;
brand_role_foundation29; brief_sources20; catalog43; catalog_demo4;
catalog_media32; content_plans87; integration23; owner_hardening45;
partner_identity31; persisted_text55; policies39; security28. All passed.
The final run emitted exactly two upstream warning types: TestClient/httpx
deprecation and a Pydantic UnsupportedFieldAttributeWarning for task_id during
the concurrent stale catalog update case. No warnings were suppressed.

Pre-P2 per-module counts: brand98; brand_demo5; brand_internal36;
brand_role_foundation29; brief_sources20; catalog43; catalog_demo4;
catalog_media32; content_plans87; integration23; owner_hardening45;
partner_identity31; persisted_text55; policies39; security28. Every module
reported zero failures/errors/skips and exit0. All launched verification
processes completed. No additional blanket rerun is pending or planned.

## Reproducible Commands

All commands use `C:/Program Files/PowerShell/7/pwsh.exe`, `login:false`, from
`E:/毕业设计/brand-content-platform` unless noted. `.env` has no separate
TEST_DATABASE_URL; the existing common loader supplies DATABASE_URL and tests
derive their URL from it. The fixture uses a fresh random test_<uuid> schema per
test, Alembic upgrade per test, then drops only that schema. No live/public
schema migration is performed.

```powershell
. ./scripts/common.ps1
Read-LocalEnvironment
$env:TEST_DATABASE_URL=$env:DATABASE_URL
& ./.venv/Scripts/python.exe -m pytest apps/api/tests/test_brand_internal.py -q --tb=short
& ./.venv/Scripts/python.exe -m pytest apps/api/tests/test_brand_internal.py apps/api/tests/test_brand_demo.py apps/api/tests/test_integration.py::test_migration_roundtrip_and_metadata -q --tb=short --junitxml=apps/api/.pytest_cache/internal-closure-focused.xml
& ./.venv/Scripts/python.exe -m pytest apps/api/tests/test_persisted_text.py apps/api/tests/test_content_plans.py -q --tb=short
& ./.venv/Scripts/python.exe -m pytest apps/api/tests -q --tb=short --junitxml=apps/api/.pytest_cache/internal-final-full.xml
& ./.venv/Scripts/python.exe -m pytest apps/api/tests/test_brand_internal.py::test_captured_terms_are_authoritative_when_only_task_execution_advanced -q --tb=short
& ./.venv/Scripts/python.exe -m pytest apps/api/tests/test_brand_internal.py apps/api/tests/test_brand.py -q --tb=short --junitxml=apps/api/.pytest_cache/internal-terms-focused.xml
& ./.venv/Scripts/python.exe -m pytest apps/api/tests -q --tb=short --junitxml=apps/api/.pytest_cache/internal-terms-final-full.xml
& ./.venv/Scripts/python.exe -m compileall -q apps/api/app apps/api/migrations apps/api/tests
& ./.venv/Scripts/python.exe -m app.media_cleanup --help
```

Final post-handover-guard full run executes every test module once, with three
independent pytest processes and the same per-test PostgreSQL schema fixture:

```powershell
$python=(Resolve-Path ./.venv/Scripts/python.exe).Path
$reportRoot=(Resolve-Path apps/api/.pytest_cache).Path
$results=Get-ChildItem apps/api/tests/test_*.py | ForEach-Object -Parallel {
    $report=Join-Path $using:reportRoot ($_.BaseName + '-internal-complete.xml')
    $output=& $using:python -m pytest $_.FullName -q --tb=short -p no:cacheprovider "--junitxml=$report" 2>&1
    [pscustomobject]@{Module=$_.Name;Code=$LASTEXITCODE;Report=$report;Output=($output -join "`n")}
} -ThrottleLimit 3
$tests=0; $failures=0; $errors=0; $skipped=0
foreach ($result in $results) {
    [xml]$report=Get-Content -LiteralPath $result.Report -Raw
    foreach ($suite in $report.testsuites.testsuite) {
        $tests += [int]$suite.tests
        $failures += [int]$suite.failures
        $errors += [int]$suite.errors
        $skipped += [int]$suite.skipped
        Write-Output "$($result.Module): tests=$($suite.tests) failures=$($suite.failures) errors=$($suite.errors) skipped=$($suite.skipped) exit=$($result.Code)"
    }
    if ($result.Code -ne 0) { Write-Output $result.Output }
}
Write-Output "TOTAL tests=$tests failures=$failures errors=$errors skipped=$skipped"
if (@($results | Where-Object Code -ne 0).Count -gt 0) { exit 1 }
```

Compileall and cleanup CLI help: exit 0. OpenAPI generation, from apps/api:
`& ../../.venv/Scripts/python.exe -m app.export_openapi`, exit 0. Parent generates
Web types from the regenerated `apps/api/openapi.json`.

## Limits And Residual Risks

- Legacy accepted work is not automatically credited or rewritten. Establish an
  explicit baseline, then create linked reconciliation tasks using existing
  proofs and explicit current-source review. No new creative work is inherently
  required; there is no bulk historical-credit endpoint.
- Structured scope changes are additive only. Destructive quantity reductions
  and delivery-item removal are deliberately unsupported. Project cap: 200
  delivery items; per baseline/proposal max50, per item quantity1..999.
- Media-ID uniqueness is not perceptual/byte deduplication of reuploaded files.
  Non-image business quantity relies on explicit declaration and manager review;
  this app does not claim to validate a video/article file using its image proofs.
- Persistent cleanup does not scan/delete unknown pre-existing orphan files or
  old `.deleting` files from earlier releases. Keep storage root stable; monitor
  cleanup records and use the retry CLI when file permissions/locks recover.
- Existing upstream TestClient/httpx deprecation and intermittent Pydantic alias
  warnings remain unsuppressed. Frontend and real-role browser validation are
  parent-owned and not claimed by API tests.

## Exact Changed Files

```text
docs/brand-internal-api-contract.md
apps/api/VERIFICATION.md
apps/api/openapi.json
apps/api/app/brand_demo.py
apps/api/app/brand_schemas.py
apps/api/app/content_plan_schemas.py
apps/api/app/main.py
apps/api/app/media_cleanup.py
apps/api/app/models.py
apps/api/app/routes/brand.py
apps/api/app/services/brand_briefs.py
apps/api/app/services/brand_closure.py
apps/api/app/services/brand_common.py
apps/api/app/services/brand_projects.py
apps/api/app/services/catalog.py
apps/api/app/services/catalog_media.py
apps/api/app/services/content_plans.py
apps/api/app/services/workspaces.py
apps/api/migrations/versions/0007_brand_internal_closure.py
apps/api/tests/test_brand.py
apps/api/tests/test_brand_demo.py
apps/api/tests/test_brand_internal.py
apps/api/tests/test_brand_role_foundation.py
apps/api/tests/test_content_plans.py
apps/api/tests/test_integration.py
apps/api/tests/test_persisted_text.py
```

## P2 Cancelled Task Restoration Review

2026-10-29 independent-review follow-up only. No Web, auth/session, schema,
migration, dependency or live-data changes. Frozen 0007, ORM models and OpenAPI
hashes are unchanged before/after this fix; no new migration or Web type
generation is required.

- Restoring a cancelled task now validates its effective CURRENT assignee,
  including a stored assignee omitted from the PATCH payload. Viewer/removed/
  departed assignees are retained, but the restored task is explicitly marked
  handover_required=true, reason=assignee_ineligible, with prior identity retained
  and appended assignment-history event restored_assignee_ineligible. This does
  not grant the old assignee any workspace or task permissions.
- Valid eligible replacement in the same restore payload, currently eligible
  retained assignees and unassigned tasks restore normally. Membership loss alone
  does not mutate cancelled history. Existing manager-only review and ordinary
  team-write rules remain unchanged.
- Source acknowledgement independently checks current assignee eligibility, not
  only the persisted handover flag. Invalid assignees on old/missing-flag rows
  receive409 handover_required without task/project changes. Submission uses
  the same current-eligibility check and remains blocked until resolved.
- Changed files for this follow-up ONLY: app/services/brand_projects.py,
  app/services/brand_closure.py, tests/test_brand_internal.py, this verification
  file, and docs/brand-internal-api-contract.md (existing endpoint addendum).

Real PostgreSQL TDD: new regressions first **6 failed, 5 passed**, 11.55s,
exit1; three missing restore handover identities and three incorrectly accepted
source acknowledgements. Targeted GREEN **11 passed**, 11.57s, exit0. Full
internal-closure focused GREEN **47 passed**, 45.14s, exit0. Eleven new tests
cover downgrade/removal/leave restores, eligible replacement in every variant,
eligible/null controls and legacy/missing-flag acknowledgement checks.

Final complete per-module GREEN: **587 tests, 0 failures, 0 errors, 0 skipped**,
all **16 modules exit0**. The expected 575+11=586 were all included; parent's
concurrently added `test_dev_role_demo.py` contributed one additional passing
test and was not edited by this worker. That parent's initializer regression
uses a disposable PostgreSQL cluster/API and checks its own teardown; it does
not use the live business workspace. Internal-closure module: **47 passed**.

Evidence: `.pytest_cache/test_*-cancelled-handover-final.xml` (16 original
per-module JUnit files). A mechanically merged full JUnit report, preserving
all suites/cases, is `.pytest_cache/cancelled-handover-final-full.xml` with root
counts tests587/failures0/errors0/skipped0. The merge used XmlDocument.ImportNode
for every suite from the 16 source reports, and checked those totals before
saving. Previous 575-test evidence is retained and does NOT cover this P2 fix.
No skipped integration test is counted as a pass. All launched verification
processes completed. Compileall for both changed service files and the test
module exited0. Existing upstream warning types remain unsuppressed.

All test commands use PS7, login:false, existing common.ps1 environment loading,
and the existing fresh-per-test Alembic PostgreSQL schema fixture. Exact focused
commands (from repository root after Read-LocalEnvironment and setting
TEST_DATABASE_URL=$env:DATABASE_URL):

```powershell
& ./.venv/Scripts/python.exe -m pytest apps/api/tests/test_brand_internal.py -k 'cancelled_restore or source_ack_rechecks' -q --tb=short --junitxml=apps/api/.pytest_cache/cancelled-handover-red.xml
& ./.venv/Scripts/python.exe -m pytest apps/api/tests/test_brand_internal.py -k 'cancelled_restore or source_ack_rechecks' -q --tb=short --junitxml=apps/api/.pytest_cache/cancelled-handover-green.xml
& ./.venv/Scripts/python.exe -m pytest apps/api/tests/test_brand_internal.py -q --tb=short --junitxml=apps/api/.pytest_cache/cancelled-handover-focused.xml
```

Final complete command uses the exact earlier ForEach-Object -Parallel procedure,
ThrottleLimit3, every test_*.py module once, no:cacheprovider, and report suffix
`-cancelled-handover-final.xml` instead of `-internal-complete.xml`; it aggregates
JUnit counts and exits nonzero if any module exits nonzero.

