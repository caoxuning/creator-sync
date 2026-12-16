# 公开内容治理：P2b第一包

用户2026-11-04明确先做公开内容治理。仅当前平台内公开作品/服务/需求；投诉、异常、用量、Q/R另做。独立PlatformAdministrator沿P2a，每次当前鉴权；8团队角色无平台管理权。公共首位管理员仍待确认，不自动grant，真实浏览器采用已有isolated-platform-api及test_uuid schema。

## 数据与效果

0025新增PublicContentRestriction(listing_id PK FK MarketListing,blocked bool,version>0,updated_at)和PublicContentAction(Identity,actor_id FKUser,listing_id FK,request_id,request_payloadJSONB,blocked,reason1..1000,published_version nullable,public_snapshot JSONB nullable,created_at)，unique(actor_id,request_id)。无restriction行=未限制/version0；无回填/默认动作；旧0024以前冻结，非空新表不允许降级。

限制绑定listing ID而非仅某次公开版本。发布者可继续编辑自己的草稿和自行下架，但重新发布仍受该restriction约束。治理不改draft、published、MarketListing.version或任何合作/提交/费用记录。Action只保存当时已经公开的快照和受控ID/原因，不存私有draft、咨询、申请、成本、文件路径。相同actor/key/target/原JSON幂等重放；不同body409，当前版本冲突409，未知结果保原请求。返回原operation与当前content状态，历史限制回执不冒充现在仍受限。

平台列表仅纳入有当前published快照或真实restriction/history的listing；从未公开的私人draft不枚举。已下架且清空published的治理历史可用最近Action公开快照展示，不改原记录、不开放旧私有素材。姓名/标题来自公开快照而非新私稿。详情返回当前公开快照（无则历史公开快照）+限制状态+办理历史。平台预览图片仅当前公开快照中明确media ID，经现有文件安全校验；公开已受限时可经PlatformActor专用预览路由读取，普通匿名原路由仍404，不开放私有上传目录。

匿名发现列表/搜索/count/分页、详情、图片、新服务咨询、新需求申请都核限制；列表在SQL过滤后count和分页，不截前N假全量。恢复只移除restriction，仍必须通过原发布、需求有效期/剩余量、来源资格等检查，不自动发布/修改状态；已签合作、历史咨询/申请及授权文件不追溯删除。GET纯读，无audit回填。

治理POST锁顺序：当前actor grant→目标Workspace→MarketListing→restriction；等待后重核grant/当前listing公开版本/限制版本，发布者已有Workspace锁流程与治理串行。无target User FOR UPDATE，保留P2a NO KEY UPDATE/FK规则。读取列表不锁所有workspace；写要求version和published_version，以免对过期预览作确认。发布者在被限制时再次发布不会解除限制。

## 固定API（Governance前缀）

GET `/api/v1/platform/content?q=&kind=work|service|demand&blocked=optionalBool&limit=24&offset=0` -> GovernanceContentPage。
GET `/platform/content/{listing_id}` -> GovernanceContentOut。
GET `/platform/content/{listing_id}/actions?limit=24&offset=0` -> GovernanceActionPage。
GET `/platform/content/{listing_id}/media/{media_id}` -> 安全图片，当前public_snapshot媒体白名单，PlatformActor必须。
POST `/platform/content/{listing_id}/restriction` GovernanceRestrictionInput `{request_id:UUID,version:int>=0,published_version:int|null,blocked:strictBool,reason:string}` -> GovernanceResult `{content:GovernanceContentOut,operation:GovernanceActionOut}`。

GovernanceContentOut=`{id:UUID,workspace_id:UUID,kind:'work'|'service'|'demand',title:string,publisher_name:string,published_version:int|null,publication_status:'draft'|'published',blocked:bool,restriction_version:int,public_snapshot:PublicListing|null,public_available:bool}`。public_snapshot复用真实PublicListing schema，若只有历史快照其version不冒充当前published_version。无当前published且无治理历史404，限制全新私人draft404。
GovernanceContentPage=`{items:GovernanceContentOut[],total:int}`。
GovernanceActionOut=`{id:UUID,actor_id:UUID,listing_id:UUID,request_id:UUID,blocked:bool,reason:string,published_version:int|null,created_at:awareDatetime}`。
GovernanceActionPage=`{items:GovernanceActionOut[],total:int}`。
GovernanceResult如上。查询q<=120转义LIKE；limit1..100 offset>=0；无权403/401，未知content404 governance_not_found，版本409 governance_version_conflict，同key改body409 governance_request_conflict，重复目标状态新key409 governance_unchanged，输入422，db503。所有DTO不输出request_payload或内部路径。

## 界面

`/platform/content` named `PublicGovernancePage()`无props，用useSession+真实capabilities再读取；平台导航“用户管理/公开内容/账户/退出”，保留用户管理，不加未实现投诉菜单。列表按真实公开标题/发布者/类型/发布状态/治理状态，搜索筛选分页；页内详情、真实公开内容/图片预览、只读编号/版本、原因、明确限制/恢复确认、分页历史。不能点击即写；取消0写；恢复确认解释不自动重新发布。

当前401/403/404清私人管理数据/选择/命令/busy；旧scope/filter/selected/history响应不能污染新状态。busy/dirty/unknown离开保护，未知请求同ID/rawJSON可重试，409要求重读后重新确认，历史翻页不替换未决命令。仅真实图片，错误不伪装空列表；四宽390/1024/1440/1920与键盘、长文可用。非平台账号不能靠URL访问、平台grant不扩大客户私稿权。

## 实施分工与验证

Backend apps/api/**+独立报告，先schema+迁移守恒真实PG GREEN，parent备份应用空0025后再接原marketplace必需查询，避免现有公开入口因缺表503；禁止fail-open无表放行。UI仅components/public-governance/**及专属Node/HTTPtests+报告。Parent路由/两页平台导航/生成types/真实隔离API浏览器/备份公共迁移/docs；review仅报告。
PG覆盖work/service/demand全公开路径、匿名与8角色/当前grant、SQL总数、不可枚举私人draft、发布绕过/恢复不复活下架、并发发布/治理、重放/rollback/原业务行守恒、媒体白名单/路径/哈希、迁移/非空降级。真实API与浏览器覆盖发布→限制→五类入口拒绝→重新发布仍限制→恢复及已下架不复活、确认取消、未知原请求、权限撤销。旧咨询/合作记录不修改。唯一功能说明/角色/验证台账同步，不将wholeP/platformrole计完成。
