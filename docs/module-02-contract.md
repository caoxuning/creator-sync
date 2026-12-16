# Module02: brand and product catalog

Approved 2026-10-26. Implement real persisted brand, category, product, SKU and image workflows. No inventory, sales, RAG or payment. Both client and creator workspaces can keep their own private catalog.

## Authorization and consistency

All members may read. Owners/admins manage brands/categories and archive/restore products, including brand-only Logo/reference images. Members may create/edit active products and SKUs and upload product/SKU images. Viewers cannot write. Product/SKU image deletion requires manager or original uploader; brand-only media requires manager. Every endpoint checks current membership and workspace ownership of ALL referenced IDs. Archived brands/products are read-only except manager restore. No brand/product hard deletion. SKU deletion is allowed only without associated images. Category deletion fails if any active/archived product references it.

Writes audit identifiers/actions only. Do not record passwords, tokens, image bytes or form content. Optimistic revisions on brand/product/SKU updates: request `version` required, stale version returns 409 `version_conflict`; each successful update increments it. No historical-version UI is claimed.

## API

Base `/api/v1/workspaces/{workspace_id}/catalog`. JSON errors follow Module01.

- GET/POST `/brands`: list `{items: Brand[]}`; create `{name,description:'',guidelines:''}`. PATCH `/brands/{id}` accepts `{version,name?,description?,guidelines?,archived?}`.
- GET/POST `/categories`: list `{items:Category[]}`; create `{name}`. PATCH `/categories/{id}` `{name}`. DELETE guards in-use references.
- GET `/products`: `q=''`, optional `brand_id`, `category_id`, `archived=false`, `limit=24` (max100), `offset=0`; returns `{items:Product[],total:number}`. Name/description/SKU code search, deterministic ordering newest first.
- POST `/products`: `{name,brand_id,category_id:null,description:''}`. GET/PATCH `/products/{id}`; patch `{version,name?,category_id?,description?,archived?}`. Brand immutable after creation.
- GET/POST `/products/{id}/skus`: list `{items:Sku[]}`; create `{code,name,parameters:[{key,value,unit:''}]}`. PATCH `/products/{id}/skus/{sku_id}` `{version,code?,name?,parameters?}`. DELETE guards associated images.
- GET `/media`: required `brand_id`, optional `product_id`, `sku_id`; exact scope (brand-only when no product, product-level AND SKU images when product but no SKU). Returns `{items:Media[]}`.
- POST `/media`: multipart `brand_id`, optional `product_id`, `sku_id`, `file`. Returns Media, 201. Brand-only images serve as logo/reference; product/SKU images not shared across workspaces. Every reference must agree with its parent.
- GET `/media/{id}/content`: authenticated image response; no public file URL, no-store/nosniff. DELETE `/media/{id}` removes the association/file, subject to permissions.

## Response schemas

- Brand: `id,name,description,guidelines,archived,version,created_at,updated_at`.
- Category: `id,name,created_at`.
- Product: `id,brand_id,category_id,name,description,archived,version,created_at,updated_at,sku_count`.
- Sku: `id,product_id,code,name,parameters,version,created_at,updated_at`.
- Media: `id,brand_id,product_id,sku_id,uploaded_by,filename,mime_type,size,width,height,created_at,content_url`.

IDs UUID. Limits: names 100 chars (SKU code64), description2000, guidelines4000; parameters max30, key80/value300/unit30, reject duplicate keys after trim/casefold. Normalize SKU code uppercase; unique within product. Brand/category names unique within workspace after trim/casefold. Reject blank required fields and NUL text.

## Image boundary

JPEG/PNG/WebP only, up to10MiB and12million decoded pixels. Validate actual decoder format, re-encode and strip metadata. Random UUID filenames in configurable private storage outside web/public. Limit multipart request body BEFORE parser (11MiB) and bounded reads. Storage errors must not expose local paths. Cleanup new file on DB failure. Temporary per-test storage, real PostgreSQL schema per test. Local file storage is implemented, not object storage or production media service.

## Error codes

`brand_not_found`, `category_not_found`, `product_not_found`, `sku_not_found`, `media_not_found` (404); `brand_exists`, `category_exists`, `sku_exists`, `category_in_use`, `sku_in_use`, `catalog_archived`, `version_conflict` (409); `image_too_large` (413), `invalid_image` (422), `storage_unavailable` (503); existing `forbidden` (403), `invalid_input` (422).

## Acceptance

Persist brand/category/product/two SKU variants and real image; reload; search/filter; archive/restore; read-only and cross-workspace rejection; stale-version guard; authenticated images; invalid/oversize upload tests; migration from empty schema; old account tests retained. Four responsive viewports and screenshots, reduced motion, keyboard dialogs, generated OpenAPI/frontend types. Record actual results in verification and the single user guide.

## 2026-11-16 Contract Supplement: D Effective Sources

This additive supplement records package D; earlier sections remain historical. Catalog endpoints require a client workspace and current membership. Existing owner/admin, product-member, uploader and viewer boundaries are retained; creator workspaces cannot use brand catalog endpoints. Brand/Product/Sku structured revisions remain unchanged. Migration `0028_catalog_effective` adds Media.effective=true and Media.version=1 to existing images without rewriting source facts. Image bytes/IDs remain immutable; MediaOut deliberately stays unchanged for frozen snapshots. This is not a complete DAM or RAG implementation.

Base `/api/v1/workspaces/{workspace_id}/catalog`:

- GET `/media/{media_id}/effectivity` -> `{media_id,effective,version}`. PATCH same path `{version,effective}` checks the current revision and increments it. Brand-only changes require manager; product/SKU changes require manager or original uploader. Archived parents reject changes; stale revision returns409 `version_conflict`.
- GET `/media` adds optional `effective_only=false`. Default retains historical/all images. `effective_only=true` selects effective candidates and requires active parents; other scope rules remain unchanged.
- GET `/products/{product_id}/current-sources`, optional `sku_id`, returns `{brand,product,sku,media}` using current structured revisions and effective brand/general-product/exact-selected-SKU images. Other SKU images/parameters are excluded; archived parents return409 `catalog_archived`.
- GET `/products/{product_id}/relations` -> `{plans,projects,results}`; each entry has `{id,title,status,href}`. Plan links derive from persisted plan items; project links from original/versioned frozen sources; results from local LibraryAsset records, not unaccepted uploads. Archived-product relations remain readable. Actual routes are `/app/{wid}/plans?plan={id}`, `/app/{wid}/projects/{id}` and `/app/{wid}/library?asset={id}`.

`catalog.require_effective_media(db,wid,media)` is new-admission-only: active parents and effective state are required; retired admission returns409 `media_not_effective`. Do not apply this check to historical source/evidence reads. Disabling never replaces frozen facts, revokes an existing authorized historical image read, or bypasses reference-protected deletion. Changed source bindings require effective images; unchanged plan references and ordinary brief text edits retain prior sources. New brief/plan pickers request `effective_only=true`; retained noncandidate IDs are explicitly labeled historical, never silently replaced.

The asset deep link loads the actual authorized asset and its revisions; close/tab change clears the asset query. Detail and history pagination requests are fenced by workspace/identity scope, asset identity, detail generation and request lease, including stale authorization failures. Downgrade refuses to discard disabled or revised media lifecycle state. Critical mutations require target/effect confirmation; cancellation sends no write. Guide50 explains operations; no all-role or six-chain release is inferred.
