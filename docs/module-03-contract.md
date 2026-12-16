# Module03: brand-side content planning

Approved 2026-10-27 after account/catalog modules. Implement brand-side internal planning, not external publishing, production execution, creator marketplace, requirements conversion or RAG. No fake buttons for future operations. Keep prior data and account/catalog behavior intact. Existing creator catalogs remain private and unchanged; new planning routes require a client-kind workspace on the SERVER, not only a hidden menu.

Later Module04 amendment (2026-10-28): the original scope above describes Module03 alone. The implemented manual plan-item-to-brief conversion now copies selected product/SKU/media and captures their facts in the brief's source snapshot, per `docs/module-04-contract.md`. Plan items still reference current catalog data, and conversion does not change plan status or add a plan history/rollback model. No RAG or external publishing is implied.

## Business and permissions

A plan belongs to one active brand in the same workspace. Its items describe intended outputs, not completed tasks. Members/owners/admins may create/edit plans/items and set plan draft/active; viewers read only. Only managers archive/restore plans. Enabling a draft needs at least one planned item; later cancellation does not automatically change planstatus or claim completion. Archived plans are read-only except manager restore to draft. Items have planned/cancelled states; cancelling is not production completion. No hard delete endpoint. User-facing labels: 规划中 / 使用中 / 已归档 for plans; 待发起 / 已取消 for items.

Every call rechecks current membership and kind; outsider404 workspace_not_found, non-client403 brand_workspace_required, read-only403 forbidden. Write operations use existing workspace lock, preserve audit and revision behavior. Brand choice immutable after plan creation. Archived brand blocks new plans and plan/item edits except plan archive; manager must restore brand first before restoring/activating/editing its plan. Historical reads allowed.

Dates are local business DATE values `YYYY-MM-DD`, no timezone-shifted timestamps. Required plan start/end, start<=end, max366days inclusive. Item due_date must be inside plan period when planned. Changing period must not exclude an existing planned item; return409 plan_dates_conflict (don't silently move dates). Cancelled items retain historical dates; restoring revalidates. Date math must not depend on host timezone.

Items may be brand-only or link one product and optional SKU. All referenced IDs in same workspace AND same plan brand; SKU must belong to product. product absent=>SKU absent. reference_media_ids up to10 unique IDs: brand-only images or images of selected product, and SKU-specific images only of selected SKU (no SKU selected=>only product-general/brand-only). Reject mismatched/new archived sources. For edit with unchanged existing references, allow notes/dates/state maintenance even if product was subsequently archived; no auto changing/replacing references. Reads never grant cross-workspace or future external-creator access. No frozen product-facts snapshot/version-history claims.

## API and schema

Root `/api/v1/workspaces/{workspace_id}/content-plans`.

- GET root `q=''`, optional `brand_id`, `status=draft|active|archived` (omit=>exclude archived), `limit=24` max100, `offset=0`; `{items:ContentPlanOut[],total}` deterministic newest first.
- POST root `{name,brand_id,description:'',start_date,end_date}` ->201 ContentPlanOut, initiallydraft.
- GET `/{plan_id}` ->ContentPlanOut.
- PATCH `/{plan_id}` `{version,name?,description?,start_date?,end_date?,status?}` ->ContentPlanOut; versionrequired. Restoring archived accepts onlyversion/statusdraft.
- GET `/{plan_id}/items` ->`{items:ContentPlanItemOut[]}` including cancelled, stable due_date/created_at/id ordering.
- POST `/{plan_id}/items` `{title,product_id:null,sku_id:null,channel,content_type,quantity,specification:'',purpose:'',due_date,reference_media_ids:[]}` ->201 ContentPlanItemOut.
- PATCH `/{plan_id}/items/{item_id}` `{version,title?,product_id?,sku_id?,channel?,content_type?,quantity?,specification?,purpose?,due_date?,reference_media_ids?,status?}` ->ContentPlanItemOut. Both IDs validated; source changes require combined final-state validation. Any parentId mutation inconsistent is422/404, never silently dropped.
- GET `/calendar` MUST register before`/{plan_id}`; required `from_date,to_date` inclusive, range1..93days, optionalbrand_id,channel; returns`{items:ContentPlanCalendarItem[]}`. Exclude archived plans, include planned items only. Return ALL within boundedrange, no silent limit; date ordering stable. Queryboundrange makes month42-day grid deterministic. Cross-plan summary is planned count, not execution completion.

Exact OpenAPI schema names: ContentPlanOut, ContentPlanItemOut, ContentPlanCalendarItem.

ContentPlanOut: `id,workspace_id,brand_id,name,description,start_date,end_date,status,version,created_at,updated_at,item_count,planned_count,cancelled_count`.

ContentPlanItemOut: `id,plan_id,title,product_id,sku_id,channel,content_type,quantity,specification,purpose,due_date,reference_media_ids,status,version,created_at,updated_at`. All fields explicit; nullable product/sku.

ContentPlanCalendarItem: `id,plan_id,plan_name,brand_id,title,due_date,channel,content_type,quantity,product_id,sku_id`. Each event opens its real parent plan and item.

Enums: channel=`xiaohongshu,wechat_video,taobao,douyin,website,other`; content_type=`image,detail_page,short_video,article`; quantitypositiveint1..999 (strict; rejectboolean). Labels: 小红书/视频号/淘宝/抖音/官网/其他; 图片/详情页/短视频/图文文章. Display units 张/套/条/篇, no mixing as totaloutputcount.

Limits: name/title120chars trimmed nonblank; description2000; specification1000; purpose1000. Reject NUL and unknowninputkeys as existing APIs. Reference media join table with FKs, no arbitrary JSON strings. Models use scoped FK constraints where reasonable. Persist auditidentifier actions, no payload/tokens. Optimistic version on every patch; stale409version_conflict. Item writes increment parent plan version/updated_at too (so dates/status cannot be edited against stale item composition).

Errors: `plan_not_found`,`plan_item_not_found`404; `plan_archived`,`plan_dates_conflict`,`plan_empty`409; `brand_workspace_required`403; `invalid_input`422; existingcatalogsource404/archived409; version_conflict409.

## UI/verification

Confirmation amendment (2026-10-28): plan enable/return-to-draft/restore, item restore and plan-item-to-brief commands first open the existing CatalogDialog with target name and effects. Cancel/Escape sends no write or result navigation. Explicit confirmation alone calls the existing endpoint; busy disables repeat submission/dismissal, failure stays in the dialog, and plan status writes use the revision captured when confirmation was opened. Existing archive/item-cancel confirmations remain. This is a frontend guard, not a new permission or backend API; normal read navigation is unchanged.

Execution-read-model amendment (2026-10-29): plan items and calendar entries expose linked brief/project IDs and derived execution_status, specified in `brand-internal-api-contract.md`. The UI labels `planned` as 已排期 (previously 待发起), independently of whether its linked project is in production/archived. Existing linked brief opens directly without creating another record. No plan state is overwritten by project execution.

Workspace route `/app/{workspaceId}/plans`, clientnavonly. Shared neutral visual tokens/AnimateUI/Motion/Lucide, no new paid library. Planlist/search/filter; plan create/details/edit/archive/restore; itemediting and cancellation/restoration; real product+SKU and referencepicture pickers; calendar month navigation/channel/brand filters with keyboardaccessibleeventbuttons and mobile agenda. NO future create-demand controls. Do not alter catalog behavior or delete creator data. Sameaccount may have both kinds; workspace switching mustnot landcreatoronunsupportedplans route (fallbackmembers). Directcreatorplans UI givesclearboundary withbacklink; APIrejects regardlessUI.

Regression: blankmigration +previousdata; two-workspace/brand/product/SKU/mediaforgery; readonly/currentmemberrevocation/kind; dateandstate guards; versionconcurrentwrites; calendar boundaryincludingmonth/leapday; persistenceandsearch; imagepicker realdata; allprior tests retained. Fourviewportsscreenshots/zerooverflow; modelesscalendarbusinessdatesnoUTCshift; dialogfocus/keyboard/reducedmotion. Singlefunctionalguide updated. No Linear/reports/slides/old projects modifications.

## 2026-11-16 Contract Supplement: E Progress and Formal Termination

This supplement updates the historical planning-only boundary above, without rewriting it. Plan-item-to-brief remains persisted/idempotent: repeated conversion returns the same source brief, while its quantity may be split into independent confirmed creator orders. Item/calendar execution projections expose linked brief/project/engagement identity, demand definition, order count, allocated/unallocated/accepted quantities and orders; execution_status is derived, not a rewrite of planned/cancelled item status. Accepted quantity comes from formal acceptance, never task completion or submission count.

D source admission is integrated through `validate_sources(...,changed=True)`: new/changed media selection rejects retired images with409 `media_not_effective`; unchanged historical sources are not globally rejected. Item pickers use `effective_only=true`, preserve and label unavailable historical IDs, and allow text-only edits with unchanged references even after product archival. Changing a binding cannot silently substitute images or retain inadmissible candidates as new selections.

Formal termination base `/api/v1/workspaces/{workspace_id}/cooperations/{cooperation_id}/termination`:

- GET -> `{terms_version,record}`; record is null or TerminationOut.
- POST `{base_terms_version,reason,version?}` ->201 TerminationOut. A withdrawn proposal requires its current `version` to repropose; previous attempts/signatures remain recorded. Reusing an existing matching proposal does not create another terminal row.
- POST `/confirm` `{version}` records the current side's manager signature; both sides are required before application. POST `/withdraw` `{version}` withdraws only a current pending proposal. Terminal records cannot withdraw/reopen.
- TerminationOut includes `id,cooperation_id,project_id,version,base_terms_version,reason,status,brand_confirmed_at,creator_confirmed_at,terminated_at,released_quantity,retained_quantity`; status is pending/terminated/withdrawn.

Only currently eligible owner/admin signers on the actual two parties may write. Supported orders are active, uncompleted, confirmed and allocation-reconciled. Each signature rechecks current terms, pending formal submissions, pending bilateral/internal changes, and either team's confirmed booking ending after now. Explicit existing booking cancellation resolves occupancy; termination does not cancel bookings automatically. Before the second signature applies, the first signer must still be a current manager; otherwise409 `termination_signer_ineligible` requires withdrawal/reproposal, not signature substitution. Pending proposals do not freeze production or release capacity. Normal version/scope authorization remains authoritative; successful confirmation retry is limited to the successful signer and accepted/current confirmation revision.

On terminal application, retained_quantity=min(original allocation,accepted formal quantity); released_quantity is the remainder. Original OrderAllocation, accepted BrandSubmission, confirmed invitation and quote/project terms remain historical. Effective plan/demand allocation uses the retained quantity only for terminated orders. Zero-accepted terminated orders do not become fulfilled; partial acceptance remains partial, and sibling orders continue. Brand/production projections expose `read_only` and nullable `termination_status`; terminal execution/change/creative/booking writes are blocked while authorized history remains readable.

Released capacity can support another creator invitation, not automatic work or acceptance. Same-creator confirmed-history uniqueness on the same brief remains; later rehire needs a new brief. Archived/completed/unreconciled legacy orders are not automatically reopened. This closes the bounded E active-order termination/progress behavior, not full K: video review/time-point feedback, disputes/arbitration, automatic fees/refunds/settlements and full role/six-chain acceptance are outside scope. Guide51 supplies user operations.
