# 作品服务与公开需求实施计划

**Goal:** 打通公开作品/服务→定制需求，以及公开需求→申请→合作邀请，复用既有报价确认与履约。
**Spec:** docs/superpowers/specs/2026-11-01-marketplace-design.md。
**Architecture:** FastAPI模块化单体；独立公开快照与图片、私有申请及咨询；PostgreSQL0012增量迁移；原合作入口共用事务辅助。Next/React沿现有中性工作台，不添新依赖。
**Constraints:** PowerShell7，apply_patch，真实PG。不得提交Git、操作报告/PPT/Linear、自动公开/改写原记录或启用真实支付/外部推送。品牌/创作者/平台角色总数4/4/1。

- [x] 1. 后端TDD：marketplace_schemas、models、0012、私有管理/公开快照/图片、搜索分页，角色和草稿隐私。
- [x] 2. 后端TDD：套餐咨询→私有brief及显式邀请、公开需求申请→显式邀请，幂等、修订与同事务；旧合作/多单回归。
- [x] 3. 前端TDD：创作者作品/服务管理、真实图片与可选项、发布/下架确认；公开列表/详情、品牌需求/咨询、申请与邀请操作和导航。
- [x] 4. 备份与集成：public/媒体备份、0012实际升级、OpenAPI及TS生成、9001/9002真实两入口业务和四角色异常验证。
- [x] 5. 独立源码/像素评审、真实PG/Node/浏览器回归、四尺寸/构建，维护唯一功能说明、角色、实施台账与验证。

最终证据：主线程PG103项、真实API Node169项无跳过；最近整套浏览器137通过/1条件跳过，最终修补另经7项当前版本业务回归。TypeScript/生产构建通过，38份traces私有引入0，四尺寸横向溢出0。独立审查确认4项P2及多咨询来源核对变体已关闭。没有将重叠测试相加或把整套收集后的最后补测称作新一次冻结全量运行；精确范围、中间失败和本地存储限制见`docs/verification.md`及`docs/功能说明.md`第25节。

## 固定接口契约

所有路径以下省略`/api/v1`。新schema名唯一，最终导出生成TS，不用any/断言掩盖接口不一致。

`MarketPayload`必出字段：title(1..120),description(0..4000),content_type(image/detail_page/short_video/article),quantity(1..999),amount_minor(整数分0..100000000),delivery_days(1..365),revision_limit(0..99),due_date(YYYY-MM-DD|null),options(最多12个`{key:[a-zA-Z0-9_]{1,32},label:1..120,amount_minor:整数分}`唯一key),media_ids(最多10个唯一UUID)。work至少一图才能发布；demand不允许引用私有图片，本包公开摘要纯文本。service可无图但不得假装有实拍图。

`MarketListingOut`: id,workspace_id,kind(work/service/demand),version, status(draft/published),published_version(int|null),draft:MarketPayload,published:PublicListing|null,brief_id(UUID|null),demand_version(int|null),created_at,updated_at。

`PublicListing`: id,workspace_id,kind,publisher_name(发布时名称),version(发布版本),payload:MarketPayload,available_quantity(int|null),published_at。

`MarketplaceMediaOut`: id,filename,width,height,mime_type。`MarketPage[T]`={items:T[],total:int}。

### 管理与公开

- GET `/workspaces/{wid}/marketplace/listings?kind=&limit=24&offset=0`：本团队管理条目，kind省略返回本团队全部。
- POST同路径 `{kind,payload,brief_id?:UUID}`：creator只work/service；client只demand并要求本方brief_id。创建草稿status=draft。
- GET/PATCH `/workspaces/{wid}/marketplace/listings/{id}`，PATCH `{version,payload}`。不改kind/brief_id。
- POST `.../{id}/publish` `{version,rights_confirmed:true}`；负责人明确确认公开内容/图片使用权声明，未核验法律权属。demand检查ready/剩余量且保存当前demand_version。
- POST `.../{id}/unpublish` `{version}`。负责人操作。
- POST `/workspaces/{wid}/marketplace/uploads` multipart file；GET `/workspaces/{wid}/marketplace/media/{id}`：同团队读，非只读creator上传。参考现有decode/path_for/补偿；记录不可伪造其他工作区引用。
- GET `/marketplace/listings?kind=&q=&content_type=&limit=24&offset=0`，GET `/marketplace/listings/{id}`；无需登录，只返回有效已发布快照。
- GET `/marketplace/listings/{id}/media/{media_id}`；必须仍有效发布、且media_id在该公开快照内；无cookie也可读，不穿透私有资料。

### 套餐定制

- POST `/workspaces/{wid}/marketplace/consultations` `{service_id,service_version,brand_id,title,requirements,due_date,option_keys:[],request_id:UUID}`：client非只读，返回`ConsultationOut`；读写幂等固定request_id。
- GET同路径列表；GET `.../consultations/{id}`。
- `ConsultationOut`: id,workspace_id,version,service_id,service_version,creator_workspace_id,creator_name,service_snapshot:PublicListing,option_keys:string[],reference_amount_minor:int,brief_id,cooperation_id(UUID|null),created_at,updated_at。
- POST `.../consultations/{id}/invite` `{version,brief_version}`：brand manager核对当前ready需求与当前公开服务版本，复用pending邀请（share_product_facts=false,shared_media_ids=[]），原子关联。返回ConsultationOut，调用后链接原cooperation。

### 公开需求申请

- POST `/workspaces/{creatorwid}/marketplace/applications` `{listing_id,listing_version,message(1..4000),quantity:1..999}`：creator manager，检查当前可用需求/数量，保存所见快照但不预占。
- GET `/workspaces/{creatorwid}/marketplace/applications`列表：本创作团队读。
- GET `/workspaces/{brandwid}/marketplace/listings/{id}/applications`列表：仅该公开需求本方团队读。
- `ApplicationOut`: id,listing_id,listing_version,version,status(submitted/withdrawn/declined/invited),creator_workspace_id,creator_name,message,quantity,source_current:bool,cooperation_id(UUID|null),created_at,updated_at。
- POST `/workspaces/{wid}/marketplace/applications/{id}/withdraw` `{version}`：creator manager；`decline`：brand manager；`invite`：brand manager `{version,brief_version}`。前两者返回ApplicationOut。invite原子创建pendingCooperation并返回ApplicationOut；重复邀请返回原cooperation_id，不多发。

### 错误、锁序、兼容

现有统一ApiError结构。域错误使用marketplace_not_found、marketplace_unavailable、marketplace_version_conflict、marketplace_application_exists、marketplace_request_conflict；角色403、foreign404、badinput422。所有POST/PATCH校验Origin。获取品牌→创作者工作区锁顺序与原cooperations一致，锁后重验成员；不得先锁creator再请求brand造成倒锁。复用现有服务需要增加可控内部无提交辅助，但不改变原HTTP接口语义。旧API精确集合测试只增新表/新head，不删权限/原字段断言。

## 文件归属与执行

API实施者仅apps/api；创作者管理UI实施者仅components/marketplace/creator-listings.tsx、listing-editor.tsx、creator-listings.css及专用测试；父端负责公开发现、品牌需求/申请/咨询UI、共同类型/导航/路由、实际备份迁移和集成文档。公共CSS/类型由父端持有，避免冲突。API先固定契约，UI再生成类型；无写入原工作区的自动发布或预设合作。
