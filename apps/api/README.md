# Module01 API

Python 3.12, FastAPI, SQLAlchemy 2.0, psycopg 3 and PostgreSQL only. No SQLite,
in-memory business store, automatic schema creation or implicit demo account.

## Install and Run

The main project owns the root `.venv`. From `apps/api`, using its interpreter:

```powershell
& ../../.venv/Scripts/python.exe -m pip install -r requirements.txt
$env:DATABASE_URL = 'postgresql+psycopg://USER:PRIVATE_PASSWORD@127.0.0.1:5432/brand_content'
$env:APP_ORIGINS = 'http://127.0.0.1:3000'
$env:COOKIE_SECURE = 'false'
$env:ENVIRONMENT = 'development'
& ../../.venv/Scripts/python.exe -m alembic upgrade head
```

From the repository root, the expected server command is:

```powershell
& ./.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir apps/api --host 127.0.0.1 --port 8000 --no-access-log
```

Provision PostgreSQL separately. The default DATABASE_URL points to localhost and
is not a fallback database. Configure your own database credentials; URL-encode
special characters in them. No environment file is loaded implicitly. Choose an
unused API/frontend port without stopping any listener; APP_ORIGINS must contain
the actual frontend origins, comma-separated, without trailing slashes or paths.
The browser accesses the API through the frontend's same-origin proxy. Direct
cross-origin browser access is not enabled. Unsafe requests, including public
register/login/preview, require exactly one allowed Origin header.

`GET /health/live` checks the process. `GET /health/ready` executes a real query
and returns 503 when PostgreSQL is unavailable. Startup and OpenAPI generation do
not connect to PostgreSQL; readiness is the prerequisite for business operations.
Deploy migrations explicitly before serving traffic. Never use auto-reload in
production; enable HTTPS, COOKIE_SECURE and exact HTTPS origins. The production
settings validator rejects insecure cookies or HTTP frontend origins.

## Verification

```powershell
& ../../.venv/Scripts/python.exe -m pytest -q
$env:TEST_DATABASE_URL = 'postgresql+psycopg://TEST_USER:PRIVATE_PASSWORD@127.0.0.1:5432/brand_content_test'
& ../../.venv/Scripts/python.exe -m pytest -q
& ../../.venv/Scripts/python.exe -m app.export_openapi
& ../../.venv/Scripts/python.exe -m pytest tests/test_integration.py::test_migration_roundtrip_and_metadata -q
```

Use a dedicated test database/user with CREATE SCHEMA privileges. Every database
test creates a random `test_<uuidhex>` schema, runs actual Alembic migrations,
uses independent transactions/connections, and drops only that schema at cleanup.
No production tables are truncated. An absent TEST_DATABASE_URL explicitly skips
database tests; a configured but unreachable/invalid database fails them. No
database-free test claims to establish persistence or transaction correctness.

The full migration history includes data-dependent backfills. Offline
`alembic upgrade head --sql` is not supported for that history and is not an
acceptance command. Use the isolated PostgreSQL roundtrip above to verify empty
schema migration and exact metadata; that is not proof of clean-machine startup
or a working background Worker.

The initial test was executed before implementation and failed because Module01
did not exist. See `VERIFICATION.md` for the actual local run and blockers.
`openapi.json` is generated from the app without a database and includes response
models, shared error envelopes and session-cookie security for frontend typegen.

`pyproject.toml` pins direct versions. `requirements.lock` pins transitive
dependencies resolved for Windows/Python 3.12; `requirements.txt` installs against
that constraints file. To refresh without installing packages:

```powershell
& ../../.venv/Scripts/python.exe scripts/lock_dependencies.py
```

Run the project's dependency advisory audit again whenever updating the lock.
Pinned versions alone are not an assertion that no advisories exist.

## Security and Concurrency

- Argon2id password hashes; password bounds 10..128 at registration; no plaintext
  password storage. Sessions and invitations use 256-bit random opaque tokens,
  with SHA-256 digests only in PostgreSQL. Session cookies are HttpOnly,
  SameSite=Lax, host-only, 7-day absolute expiry, configurable Secure. Logout
  revokes the persisted session; authentication checks expiry/revocation on every
  protected request. Names are trimmed/length-checked and emails normalized.
- Persisted input text (names, descriptions, emails and role/kind values) rejects
  U+0000 with a redacted 422 response before opening a database session, including
  authentication reads. Ordinary Unicode and supported whitespace are preserved.
  Raw passwords/tokens are hash inputs, not persisted PostgreSQL text; they are
  not silently stripped or truncated.
- Membership changes, workspace edits, leaves, invitation creation, revocation
  and acceptance lock the workspace row first in one transaction, then recheck
  authorization. Acceptance locks/refetches the invitation after that lock,
  enforces single use, current inviter role and original membership identity.
  Removing and readding an inviter does not revive old invitations. Unique
  constraints additionally protect membership, owner and pending invitations.
- Owner membership is immutable. Admins manage member/viewer only; manager
  endpoints reject self changes/removal. Outsiders see workspace 404 responses.
  Every mutation commits its audit record atomically with the business write.
  Audit details contain only IDs/roles; no credentials, tokens or invitation email.
- No application request-body/URL/credential logging; uvicorn access logging is
  disabled. Keep `--no-access-log` and configure reverse-proxy logs to omit query
  strings/bodies/cookies. SQL echo is off and parameters are hidden. Unexpected
  exceptions never echo raw exception data. API responses are no-store. Invitation
  links must use `/invite#token`; send tokens only in JSON bodies, never URLs.
- Preview is public but masks the email local part. Invalid input/error responses
  do not include submitted values. No cookie/session credential is returned in a
  JSON body. Raw invitation tokens are returned once on creation, not reconstructed.
- Database sessions force UTC independently of the PostgreSQL server timezone.

This is a local-development module, not a public-production identity system:
email ownership is not externally verified, and password reset, email verification,
OAuth and abuse/rate limiting are out of scope. A public deployment needs verified
email ownership and a reviewed abuse-control/perimeter policy before exposure.

## Explicit Optional Demo Seed

Only run when a demo is explicitly requested. No seed runs on startup/migration,
no public password exists, existing accounts are never overwritten, and passwords
are prompted privately twice rather than supplied on a logged command line:

```powershell
& ../../.venv/Scripts/python.exe -m app.seed --confirm-development --email 'YOUR_EMAIL' --name 'YOUR_NAME' --workspace 'YOUR_WORKSPACE'
```

The seed refuses non-development environments. Nothing has been seeded implicitly.

## Module02 Catalog

The binding API is `docs/module-02-contract.md` in the project root. The catalog
is mounted at `/api/v1/workspaces/{workspace_id}/catalog`. Generated OpenAPI
exports `BrandOut`, `CategoryOut`, `ProductOut`, `SkuOut`, and `MediaOut`.
Creates return 201; updates/deletes return 200. Product brands are immutable.
Brand/product/SKU patches require a positive integer `version`; stale requests
return `version_conflict`. An archived resource can only be restored with a
manager patch containing `version` and `archived: false`, without other edits.
An archived brand also makes its products, SKUs and media read-only.

All members may read, including private image content. Owners/admins maintain
brands/categories and archive/restore products. Members can maintain active
products/SKUs and upload product/SKU images, deleting their own such images.
Brand-only images/logos require manager permission for both upload and deletion,
including when the original uploader has since been demoted. Viewers cannot
write. Every catalog request takes the same workspace lock as membership changes
and then rechecks current membership. Composite PostgreSQL foreign keys enforce
workspace and parent agreement in addition to service checks.

`CATALOG_STORAGE_DIR` configures private local storage. Its default is
`apps/api/.private/catalog-media`, resolved relative to this backend's source,
independent of the process working directory. Web/public storage paths are
rejected. Do not expose this directory with a static file server. Back it up
together with PostgreSQL. Only the authenticated `content_url` is returned;
neither absolute paths nor storage keys are serialized. The original filename
is reduced to a display basename; actual files use independent random UUID keys.

Uploads are limited to an 11 MiB complete request before multipart parsing,
including chunked requests without Content-Length, with a 10 MiB file limit
and 12 million pixel limit. Actual JPEG/PNG/WebP images are verified, decoded,
and re-encoded with Pillow, removing EXIF/ICC/text metadata. MIME declarations
are not trusted. Animated inputs are flattened to their first frame. Encoded
output is also bounded to 10 MiB. Malformed forms/images return redacted errors.
Files are read in bounded chunks and image content has no-store/nosniff headers.

Migration `0002_module02` adds five catalog tables without changing Module01
data. Run the existing project-managed migration before restarting the owned
API process. No seed, migration of the live schema, or server restart is performed
by exporting OpenAPI or running these schema-isolated tests.

Storage is local development storage, not an object-storage service. New files
are cleaned up on transaction failure. Deletions stage a private rename before
commit and restore it on database failure, then unlink after a successful commit.
A process crash or final unlink failure can leave a private orphan/staged file
requiring operator reconciliation; filesystem and PostgreSQL are not one atomic
crash-safe resource. Changing the storage directory does not relocate existing
images. Keep storage configuration stable while this API is serving requests.
