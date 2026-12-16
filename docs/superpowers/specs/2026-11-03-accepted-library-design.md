# N：已验收成果目录与本方复用

来源原N及连续实施授权。M补包已闭环后开始，沿现有PG/私有图片/正式成品，不把原资料库替换成资产库。无公开销售、跨团队新授予、支付或法律验真。

## 边界与权限

品牌和创作者各有本方目录，同一正式验收版本可在双方各登记一份；不自动入库、不复制未知文件、不导入私有草稿。来源必须真实BrandSubmission.decision=accepted，且属于本方项目，创作者还须有confirmed合作及真实制作提交映射。以正式submission UUID为来源，不误用私有CreatorProductionSubmission ID。source project/task/sequence/accepted_at固定，图片和HTML均支持，视频本体尚未实现不伪造支持。

owner/admin登记、编辑范围/分类、归档恢复、批准拒绝复用；member可读目录和申请复用/取消本人pending；viewer可读目录/请求及下载有权的approved用途包，不创建或审批。平台无通行权。对方团队即使参与原项目，也不能读取本方目录/内部复用记录；各方源正式交付权限仍走原接口，不因本包扩大。

登记时管理者明确核对来源和使用范围，填写usage_scope及allowed_channels并确认rights_confirmed=true；默认不把验收等同任意使用或公开发布授权。系统按登记政策限制复用，不验证线下合同真实性。每次复用同时要求同一品牌、同一商品（包括null严格相等）、目标渠道在登记范围内，且请求channel等于目标当前channel。超范围不批准/不下载。此限制是软件业务边界，不宣称能阻止已下载文件在线下被使用。

## 源文件与数据

0021_accepted_library仅新增LibraryAsset、LibraryAssetRevision、LibraryReuse及必要复合唯一；0020以前升级体冻结。无文件写入、无迁移回填/自动入库。

Asset：Identity+Revision,workspace_id,submission_id唯一(workspace/source),request_id/payload/actor,source_project_id/source_task_id/sequence/accepted_at,brand_id,product_id nullable,content_type image/detail_page,title<=120,category photography/detail_page/other,tags<=10每项40,usage_scope1..1000,allowed_channels非空业务枚举列表<=6,policy_hash,manifest JSON<=20,artifact_digest nullable,archived,created_at/updated_at。

manifest由服务器从正式提交关联读取，固定源media标识/文件名/类型/尺寸/bytes/SHA256及artifact内容摘要，私有key或原Media UUID不对外给原件URL。只引用既有正式资源，不造副本。登记前逐个验证原文件/完整性，最多64MiB合计；有损/缺失/超限整份拒绝，不部分入库。HTML复用现有page_artifacts.frozen_resources及detail_page_exporter，不写第二个HTML渲染器。实际资源路径读取需校验原始配置根和文件/祖先symlink/junction/reparse，沿M现有raw-root规则，不修改旧catalog行为。

AssetRevision：id/workspace/asset/version唯一、title/category/tags/usage_scope/channels/policy_hash、actor及created_at，每次登记/编辑保存不可变修订。policy_hash只覆盖使用范围和channels；title等修正不撤销政策相同的批准。资产来源/manifest不可编辑。政策改变后旧请求保留历史，但不可借旧批准按新政策下载，须新申请核对。

Ruling（实现核对）：审批匹配政策内容hash而非“此后从未修改过”标记。政策B不同于原批准A时禁止原用途下载；管理员明确恢复完全相同的A且目标范围也完全相同时，原批准再次符合当前登记内容，审批版本/历史不重写，也不新增重复申请。理由是既定唯一键按政策内容防重复，不能一边永久使原批准失效、一边又永久拒绝同范围新申请。代价：本包不提供对既有批准的永久撤销；后续若需要，另做显式撤销流程。改变为不同政策仍须新申请，不扩大原批准范围。

Reuse：Identity+Revision/workspace/asset/request_id/payload/actor,target_kind plan_item/project,target_id,target_snapshot,target_scope_hash,policy_version/policy_hash/policy_snapshot,channel,purpose1..1000,status pending/approved/rejected/cancelled,decision_reason/decided_by/decided_at。target polymorphic用service严格核验，不伪造跨表FK；policy_version对应本资产不可变Revision。部分唯一(workspace,asset,targetkind,targetid,target_scope_hash,policy_hash) where status in pending/approved，同用途不能重复叠加；rejected/cancelled可重新申请。

目标仅本工作区ContentPlanItem（仅品牌端）或本方可读BrandProject（双方）。新申请目标必须未归档，item非cancelled且其plan未归档。project品牌/商品/渠道从实际scope_snapshot.brief及current_source_snapshot读取，不能猜扁平字段；商品更新以有效资料快照为准，缺关键范围信息则拒绝而非放宽。目标快照仅含id/kind/title/brand_id/product_id/channel及plan_id，用途hash只覆盖kind/id/brand/product/channel，不因无关任务进度/金额修改失效。申请输入target_version核对当前目标版本；审批和下载重新比对范围hash，范围变化则需新请求，不静默迁移旧批准。已批准目标归档允许按历史范围下载，只要当前范围未变、仍有授权，不因普通状态归档抹掉历史。

写入仅锁本workspace并重查当前角色，然后asset/reuse；不反向锁其他workspace或调用原制作写服务。来源accepted及关联不可通过本包改写；读/下载仍重查来源与当下授权。创建幂等保存actor+target+完整原JSON，当前授权先于重放，同key/body返回原结果（即使随后归档/拒绝），换body409。登记重复source新key409，不增加资产/验收计数。状态terminal不重开；只pending可审批/取消。审计只ID/状态，与DB同事务。

## 固定接口

根`/api/v1/workspaces/{wid}/library`，全部返回明确Library前缀schema，创建201，其余200。

- GET `/sources?limit=24&offset=0` -> Page<LibrarySourceOut>，仅accepted正式版本，每项`{submission_id,project_id,task_id,title,sequence,content_type,accepted_at,registered_asset_id:null|string}`，跨方无源返回。
- GET `/assets?q=&category=&archived=false&limit=24&offset=0` -> Page<LibraryAssetOut>。
- POST `/assets` `{request_id,submission_id,title,category,tags,usage_scope,allowed_channels,rights_confirmed:true}` -> LibraryAssetOut。
- GET `/assets/{aid}` -> LibraryAssetOut；PATCH同路径 `{version,title?,category?,tags?,usage_scope?,allowed_channels?,archived?,rights_confirmed?}` -> LibraryAssetOut，改政策必须严格true确认；空patch拒绝。来源不可传。
- GET `/assets/{aid}/history?limit=24&offset=0` -> Page<LibraryRevisionOut>。
- GET `/assets/{aid}/preview/{index}` -> 仅真实源图生成不超过320x240的JPEG预览，不返回原字节；无源图则404。每次鉴权及源hash校验，无公开URL或原图fallback。
- GET `/targets?kind=project|plan_item&limit=24&offset=0` -> Page<LibraryTargetOut>，仅当前可申请本方目标。
- POST `/reuses` `{request_id,asset_id,asset_version,target_kind,target_id,target_version,channel,purpose}` -> LibraryReuseOut。
- GET `/reuses?asset_id=&target_kind=&target_id=&status=&limit=24&offset=0` -> Page<LibraryReuseOut>，团队内可读；分页正确且不混目标上下文。
- GET `/reuses/{rid}` -> LibraryReuseOut；POST `/reuses/{rid}/decision` `{version,asset_version,decision:'approved'|'rejected',reason,scope_confirmed?:true}` -> LibraryReuseOut，批准须确认范围且当前policy/target hash仍一致；已归档asset不可新批准。
- POST `/reuses/{rid}/cancel` `{version,reason}` -> LibraryReuseOut，本人pending或manager。
- GET `/reuses/{rid}/download` -> 已批准且仍满足当前policy/target范围与来源授权才生成受保护ZIP，固定安全文件名accepted-assets.zip。原件仅从该批准上下文进入库导出，不提供asset裸原件路由。素材ZIP含manifest.json、usage.json和受控assets路径；HTML包复用原exporter完整内容和图片并附用途记录，路径不使用用户filename，无穿越/脚本执行/外链资源。最大64MiB源内容，原文件变质拒绝不残包。

LibraryAssetOut固定：`{id,version,title,category,tags,content_type,usage_scope,allowed_channels,policy_hash,brand_id,product_id,source_project_id,source_task_id,submission_id,sequence,accepted_at,archived,resource_count,preview_url:null|string,created_at,updated_at}`。
LibraryRevisionOut：`{version,title,category,tags,usage_scope,allowed_channels,policy_hash,actor_name,created_at}`。
LibraryTargetOut：`{id,kind,title,version,brand_id,product_id,channel,href}`。
LibraryReuseOut：`{id,version,asset_id,asset_title,target_kind,target_id,target_title,target_href,channel,purpose,status,policy_version,policy_hash,usage_scope,allowed_channels,scope_current,can_download,created_by,created_by_name,decision_reason,decided_by_name:null|string,decided_at:null|datetime,created_at,updated_at}`。

错误：library_not_found404、forbidden403、invalid_input422、library_version_conflict409、library_request_conflict409、library_source_conflict409、library_scope_conflict409、library_locked409、library_duplicate409、library_resource_invalid409、library_export_limit413、library_storage_unavailable503。无权读取不泄源文件/私有政策或对方目录。没有财务、未公开商品参数或私有制作草稿字段。

## 页面

`/app/{wid}/library`：品牌在原资料分组增加“成果资产”，创作者放原项目分组，主导航仍5/4组。资产/复用记录两个tab，搜索/类别筛选与分页。重复资产条目可用卡片，实际受保护低分辨率预览，aspect-ratio稳定，无全页嵌套卡片。详情用主内容区/Modal而非全右侧抽屉；来源、验收版本、使用范围、修订和归档状态清晰。

manager新建从accepted候选选择、确认使用范围；编辑政策/归档均显式核对，取消0写。member申请复用，选择本方项目或计划内容项/用途；manager批准拒绝；viewer只读。通过批准记录下载用途包，未批准无下载按钮且后台拒绝。档案查看不自动生成申请。

URL可有target_kind/target_id用于来自项目/计划的上下文入口，不把跨工作区旧target留到新空间。该筛选指向真实审批记录，批准即为目标关联；不改计划完成率/新任务/验收数量。未实现专业素材编辑、商用许可校验、公开销售或第三方自动发布。当前批准不自动把素材授权给新项目另一团队；跨团队共享仍需原显式项目资料流程。

unknown创建保原UUID/body，409保草稿停旧确认并重读显式核对；删除/失效来源及角色身份切换清私有数据。late200/401/403、图片blob、导出均先核scope。dirty/busy涵盖本地tab/筛选/分页/目标变化及全局导航，拒绝时释放busy；不重复M的U1。四宽、实际图像解码、键盘和确认守卫必须验证，复用当前组件库无新依赖。

## 验收及分工

真实PG先RED：accepted-only/双方独立目录/八角色/精确source与source唯一、图文manifest/摘要/无草稿授权、原请求重放、policy修订及旧审批失效、同品牌商品渠道限制、同target重复申请/审批竞争、成员取消他人拒绝、归档与旧批准、作用域变化/无关进度变化、目标planitem/project、授权丢失/路径破坏/ZIP安全、审计回滚、空/非空迁移，保持源task/acceptance数量不变。

backend仅apps/api/**+专属报告；UI仅新accepted-library目录/专属测试+报告；parent负责路由/导航/真实types/实际E2E/上下文入口/备份迁移/唯一docs；独立review只读。0020升级体及以前冻结。N验收后再原O会话通知，不提前改其他模块。
