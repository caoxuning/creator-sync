# 创意策划、脚本与分镜设计

## 授权、范围与取舍

用户要求沿原进度规划持续执行，不再逐包等待普通确认。原规划I/D05是本包范围：方案、脚本分段、分镜卡片顺序、画面/口播、参考图片、客户确认、确认内容关联制作任务。仅已有正式平台合作单；内部代录单不冒充双边确认。既有任务提交、数量验收、商业变更和收尾门槛不变。

推荐结构为创作者私有可编辑草稿 + 不可变对外提交快照 + 品牌独立审核。比直接共享可变表单更容易确认真实版本，比专业视频编辑器更符合原边界。选用现有纯文本表单和结构化卡片，不建设富文本引擎、实时协同、视频剪辑、模型生成、付款或新的主菜单。本包不修改报告/PPT/任务书/Linear，不提交Git，不改原工作区业务记录。

## 业务与角色

- 创作者所有者/管理员/成员可保存本方草稿，创作者只读成员可读本方草稿但不能保存。所有者/管理员正式提交方案、关联/解除本方任务。
- 品牌所有者/管理员可确认或要求修改收到的待审核版本；品牌成员/只读成员只读已提交版本。品牌端任何角色不能读创作者未提交草稿和内部任务关联。
- 两端仅当前工作区成员和正式confirmed合作可读，所有写重验当前权限，锁序brand workspace→creator workspace→project。已归档、本方已收尾、品牌已归档均禁写，历史保留。
- 新草稿不覆盖旧提交；新提交将旧pending标为superseded；已confirmed/changes_requested历史不变。最新确认指针保留到下一版本真正确认，不因仅编辑/提交就声称新版本已确认。方案确认不是成果验收，不自动建任务/改变范围数量费用交期。
- 所有新增命令先核对确认；取消0写。409暂停旧确认，刷新后保留本地输入并让人再次核对；不能自动带新版本重试。

## 数据及迁移

0014_creative_planning增量迁移，父0013_project_milestones。

CreativePlan：id UUID, project_id FK BrandProject唯一, creator_workspace_id FK, version正整数, draft JSONB, draft_source_version正整数, confirmed_revision_id UUID nullable（指向本计划revision，服务端验证）, task_links JSONB, created_at, updated_at。

CreativeRevision：id UUID, plan_id FK, sequence正整数且plan内唯一, request_id UUID且plan内唯一, request_payload JSONB, content JSONB（业务不可变）, source_version, status(pending/confirmed/changes_requested/superseded), review_note text, reviewed_by UUID nullable, reviewed_at nullable, created_at。最多50次提交含历史；不物理删除。降级有任一策划数据时明确拒绝，空库升级/降级/升级可复现。旧表精确schema测试同步新增表/head，不删除断言。

CreativeContent：title非空≤120字, concept≤4000字, sections≤30条, shots≤60条。Section={id UUID,title非空≤120,copy≤4000,voiceover≤2000}。Shot={id UUID,title非空≤120,visual≤2000,voiceover≤2000,duration_seconds:int1..600,section_id:UUID|null,media_ids:UUID[]≤10}。所有section/shot id在content内全局唯一，section引用必须存在，图片ID唯一且只能引用当前合作显式共享图片；不能把普通商品私图或其他项目图片塞入。总JSON UTF8≤128KiB。草稿可空sections/shots，正式提交至少一个section或shot。顺序由数组保存，都是纯文本，不执行HTML/脚本。

TaskLink={revision_id UUID,item_id UUID,task_id UUID}，最多200条、不重复。只关联本计划当前已确认且source_version仍有效版本中的section/shot，以及本方同项目CreatorProductionTask；品牌视图永远不输出task_links及私有tasks。不新建另一套任务、不把关联当作完成。已确认历史保留原内容，旧关联按revision归属保存；新关联需当前确认版本。

## 固定API契约

前缀在`/api/v1/workspaces/{wid}`，base二选一：`/production/projects/{pid}`（创作者）, `/brand/projects/{pid}`（品牌）；追加`/creative`。内部代录项目无本模块，返回404 creative_not_found。所有写使用原Origin验证。

GET返回CreativeWorkspace（即使尚无计划也200）：

```
project_id UUID, cooperation_id UUID, version int(尚无计划0),
project_version int, source_version int,
draft_source_version int|null, draft CreativeContent|null,
revisions CreativeRevisionOut[]（sequence降序，最多50）, confirmed_revision_id UUID|null,
task_links TaskLink[], tasks CreativeTaskOut[], references SharedMedia[],
can_edit bool, can_submit bool, can_review bool, can_link bool, locked bool
```

品牌端draft/draft_source_version始终null，task_links/tasks始终[]。creator viewer仍可读本方draft。CreativeTaskOut={id UUID,title str,status str}，只取本方同项目任务。SharedMedia沿用现有cooperation_schemas.SharedMedia，图片仍用已授权`/workspaces/{wid}/cooperations/{cid}/media/{mid}`，不增加公开读链接或复制文件。

CreativeRevisionOut={id UUID,sequence int,content CreativeContent,source_version int,status literal,review_note str,reviewed_at datetime|null,created_at datetime}。不输出request_payload/request_id/actor账户和内部成本。

- POST `/draft`，仅creator，body={version:int≥0,project_version:int≥1,source_version:int≥1,content:CreativeContent}；首次version0创建唯一plan，其后更新，200返回完整CreativeWorkspace。当前project/source及plan版本检查，编辑不改提交历史。
- POST `/submit`，仅creator manager，body={version,project_version,source_version,request_id UUID}；提交已保存draft，200返回完整CreativeWorkspace。授权/项目锁后先检查同key：原请求body完全相同返回当前workspace且不增revision；异body409 creative_request_conflict。首次要求plan/source/project最新、draft_source_version当前、至少一段/镜头、图片仍在共享范围，最多50revision。事务内生成不可变content及source快照、sequence，旧pending supersede，bump plan/project及审计。
- POST `/revisions/{rid}/review`，仅brand manager，body={version,project_version,decision:confirmed|changes_requested,note:str≤2000}；当前本单待审revision且plan/project版本一致。confirmed要求revision.source_version等于当前source，changes_requested必须非空note、可退回旧source版本以恢复。200返回workspace，确认更新confirmed_revision_id；不能确认旧已取代/已审版本。
- POST `/links` 和 `/links/remove`，仅creator manager，body={version,project_version,revision_id,item_id,task_id}；校验本方同project和当前confirmed/source，200返回workspace，保存/移除JSONB关系、bump plan/project、审计，不改Task。新建重复关系不增加第二条；未知移除404，旧版本409，不自动猜更新。

错误：creative_not_found404，creative_version_conflict409，creative_source_conflict409，creative_state_conflict409，creative_request_conflict409，creative_limit409，creative_empty409，creative_reference_invalid409；沿用401/403/project_locked/invalid_input422。外部/其他项目ID不泄露资源，404优先。严禁日志打印会话/邀请token/草稿正文。

## 前端与交付

新增独立页`/app/{wid}/projects/{pid}/creative`，从creator项目页和brand外部合作项目页“策划与分镜”进入，返回仍是原项目。复用当前shell、字体、中性背景、Lucide及确认弹窗；不加首屏营销、不加侧拉主流程。导航解析/本地角色跳转只扩展这个精确路由。

CreativePanel({base:string})使用生成schema别名；base已有production/brand项目API路径。拥有GET读模型和本地编辑状态，草稿/提交版本切换，section/shot增删排序、可视化参考图选择、版本预览、审核说明、已确认条目任务关联。本地修改离页保护（原bcp事件、链接、beforeunload），不输出无法实现的入口；不需要新运行依赖。

写错误保留内容；409锁旧确认并刷新，用户重新核对才再次发起；已保存草稿刷新仍在。提交在同确认会话保留原request_id/body，结果不明重试不重复提交。等待期间禁退出/重复；路径、账号、权限变更清理请求，忽略迟到成功/失败。图片无权限/失败展示占位而非伪造缩略图。视图/工具栏能键盘操作，390/1024无整页横溢，1920/1440/1024/390真实截图及独立审查。

## 实施归属和验收

backend worker仅apps/api及.runtime/creative-backend-report.md；UI worker仅components/creative-planning/*和专属Node/浏览器契约测试；父级持有路由、项目页入口、导航、OpenAPI、真实迁移、真实E2E和唯一文档。API契约变更必须先通知父级裁决，不能各写一套。只读reviewer最终审源码/真实截图，不改源。

真实PG先RED再实现：角色/跨方隔离、非空发布/图片/section/限额/版本、来源变更、审核状态、同键幂等及并发、移除成员后重验、关闭只读、任务关联scope、迁移往返/有损拒绝。真实两账户E2E：creator成员保存草稿brand不可读，manager提交brand读到该快照，要求修改→新草稿→重新提交→品牌确认→creator关联现有任务；编辑后旧确认完整保留；错误/取消/409、只读及四尺寸。先public备份/媒体hash/原六表指纹，再0014和verified9002热载；不清用户数据。
