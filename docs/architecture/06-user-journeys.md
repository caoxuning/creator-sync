# 六条业务链与异常

核对日期：2026-11-11。原故事来自外部只读 `E:/毕业设计/项目规划/完整进度规划-2026-10-25.md` 第9节，未修改原规划。功能定义见 `docs/architecture/features.json` 与 `docs/architecture/01-scope-trace.md`。

U01—U06 六条链均已按主控范围决策正式关闭（范围限定，独立复核）；不伪造无限定 chain pass。下表状态描述是业务含义，不新增数据库枚举。步骤编号 `Uxx-Sxx` 稳定定位链内动作；功能 ID 引用真实目录。每一步列参与者、记录/状态及输出、至少一个失败分支、证据与剩余状态。页面为实际 Next 路径模板；同项目页双方不同工作区和 API 投影，不能据同路径推定数据相同。

## 证据使用边界

- 最新A结论见 `docs/acceptance/2026-11-11-A-completion.md`；业务链与B–F边界同时参照 `docs/开发顺序与联调放行.md`、`docs/acceptance/2026-11-11-A-F.md`，A文档补齐本身不关闭B–F或剩余K。
- 测试路径用于定位对应测试来源；实际执行结论须回到 `docs/verification.md`、`.runtime/af-acceptance-review.md` 与对应日志，模块结果不能自动升级成整链/全角色通过。
- A–F 新用例在 `tests/e2e/acceptance-af.spec.ts`，最终11条浏览器用例的历史52.1s结果见 `.runtime/af-browser-final.log` 及A–F汇总。它是明确子范围，报价等部分路径为真实API写+UI读，不冒称所有表单点击。临时隔离平台身份不等于日常首次授权。
- planned 步骤目前无实际入口/接口/表，输出为拟定目标。Q5局部生成模型失败、超时、非法输出或版本漂移时保留人工编辑并显示结构化的安全错误，当前人工编辑独立可用；不虚构已经发生的模型故障测试。

## U01 品牌计划采购

U01 正式整链关闭（范围限定，2026-12-19 独立复核）：D/E 人工核心、两采购入口与统一用例、品牌侧市场真实页面、多申请人、终止后容量释放已有证据；S01—S03 失败分支、报价比较/有效期/并发、全终止与归档只读/再采购、线下报价、角色生命周期按范围决策边界处理，见 `docs/acceptance/2026-12-19-U01-formal-closure-scope-decision.md` 与 `docs/acceptance/2026-12-19-U01-formal-closure-review.md`。

对应测试源：`tests/e2e/acceptance-af.spec.ts`、`tests/e2e/u01-procurement-unified.spec.ts`、`apps/api/tests/test_content_plans.py`、`apps/api/tests/test_marketplace.py`、`apps/api/tests/test_multi_cooperation.py`。实际执行结果以关联验收记录为准。

| 步骤 / 功能 | 参与者 | 状态 / 记录与输出 | 实际结果入口 | 失败 / 异常 | 来源证据 | 剩余状态 |
| --- | --- | --- | --- | --- | --- | --- |
| U01-S01 / `D01-04` | 品牌成员 | 独立SKU与参数保存，刷新后仍可读取<br>`catalog_skus`、`catalog_products` | `/app/[workspaceId]/catalog` | 跨商品SKU、被引用删除和旧版本提交拒绝 | `apps/api/app/services/catalog.py`<br>`apps/api/tests/test_catalog.py` | 限定操作已有代码；表单证据见A–F，完整有效版本另核 |
| U01-S02 / `D02-02` | 品牌成员 | 主图/详情页/视频的商品渠道清单形成；视频这里只是计划<br>`content_plan_items`、`content_plan_item_media`、`catalog_skus` | `/app/[workspaceId]/plans` | 无权商品及不合法数量拒绝 | `apps/api/app/services/content_plans.py` | 人工计划子范围已有证据 |
| U01-S03 / `D02-04` | 品牌成员 | 来源计划项转换成唯一需求；取消确认不写记录<br>`content_plan_items`、`brand_briefs` | `/app/[workspaceId]/plans`<br>`/app/[workspaceId]/briefs/[briefId]` | 取消确认不写入；重复点击返回既有结果 | `apps/api/app/services/content_plans.py`<br>`apps/api/tests/test_content_plans.py` | 幂等/确认取消已有实证 |
| U01-S04 / `D03-04` | 品牌所有者/管理员 | 入口A：套餐选项→私有咨询→定制需求/邀请；未自动立项<br>`market_consultations`、`brand_briefs`、`cooperations` | `/app/[workspaceId]/marketplace`<br>`/app/[workspaceId]/cooperations/[id]` | 服务撤回、旧选项及重复邀请拒绝或幂等处理 | `apps/api/app/services/marketplace.py`<br>`tests/e2e/acceptance-af.spec.ts` | API写+部分UI读已有证据，非所有表单全部点击 |
| U01-S05 / `D03-05` | 品牌所有者/管理员 | 入口B：发布独立公开需求快照<br>`market_listings`、`brand_briefs` | `/app/[workspaceId]/marketplace`<br>`/discover` | 撤回后旧公开入口不可继续使用 | `apps/api/app/services/marketplace.py` | 公开入口已有子范围证据 |
| U01-S06 / `D03-06` | 独立创作者负责人、品牌负责人 | 入口B：申请筛选→邀请；随后与入口A合流<br>`market_applications`、`cooperations` | `/app/[workspaceId]/marketplace`<br>`/app/[workspaceId]/cooperations/[id]` | 重复申请、条目失效、跨申请人访问拒绝 | `apps/api/app/services/marketplace.py` | 同轮两个独立创作工作区证据存在 |
| U01-S07 / `D04-05` | 创作者负责人、品牌负责人 | 提交/确认报价→单独BrandProject及数量分配<br>`cooperations`、`cooperation_quotes`、`brand_projects`、`brand_deliverables`、`order_allocations` | `/app/[workspaceId]/cooperations/[id]`<br>`/app/[workspaceId]/projects/[projectId]` | 旧报价、超量分配、过期报价及遗漏来源选项均拒绝；确认重放不新建单 | `apps/api/app/services/cooperations.py`<br>`apps/api/tests/test_multi_cooperation.py` | 确认子链有证据；不能推定过期等全部分支全通过 |
| U01-S08 / `D02-06` | 品牌成员 | 查看有效分配与已验收进展；终止释放未履行量，原记录保留<br>`content_plan_items`、`order_allocations`、`cooperation_terminations` | `/app/[workspaceId]/plans` | 双签前不释放；其他单继续；全终止零交付不伪报完成 | `docs/acceptance/2026-11-16-DEF-completion.md` | E专项已验；U01整链仍partial |

关闭边界：U01-S01—S03 失败分支、S07 报价比较/有效期/并发、S08 全终止/归档只读/再采购、线下报价与角色生命周期采用模块/后端等价证据；不宣称这些均在 U01 同链真实页面逐项覆盖；U01 已于 2026-12-19 按范围决策正式关闭（范围限定），独立复核见 `docs/acceptance/2026-12-19-U01-formal-closure-review.md`。

## U02 创作者经营接单

U02 正式整链关闭（范围限定，2026-12-18 独立复核）：作品/服务、公开资料、咨询、报价、品牌确认/退修、真实下架、邀请/登录续作、权限移除与降级、通知已有统一链/模块/角色证据；邀请过期、真实并发确认及少数失败分支按主控批准的后端/模块等价证据边界处理。正式复核见 `docs/acceptance/2026-12-18-U02-formal-closure-review.md`，范围决策见 `docs/acceptance/2026-12-18-U02-formal-closure-scope-decision.md`。

对应测试源：`tests/e2e/marketplace-creator-ui.spec.ts`、`tests/e2e/cooperations.spec.ts`、`tests/e2e/inbox.spec.ts`、`tests/e2e/package-g.spec.ts`、`tests/e2e/u02-creator-operation.spec.ts`、`tests/e2e/role-invitation-continuation.spec.ts`、`tests/e2e/u02-role-permissions.spec.ts`、`tests/e2e/role-workspace-lifecycle.spec.ts`、`apps/api/tests/test_cooperations.py`、`apps/api/tests/test_inbox.py`。实际执行结果以关联验收记录为准。

| 步骤 / 功能 | 参与者 | 状态 / 记录与输出 | 实际结果入口 | 失败 / 异常 | 来源证据 | 剩余状态 |
| --- | --- | --- | --- | --- | --- | --- |
| U02-S01 / `S00-06` | 创作者所有者/管理员 | 本方接单资料可维护；不是公开资料完成<br>`creator_profiles` | `/app/[workspaceId]/profile` | 旧版本和资料冲突拒绝 | `apps/api/app/services/cooperations.py` | 限定内部资料实现 |
| U02-S02 / `D03-01` | 创作者成员起草、负责人发布 | 上传独立展示图并发布作品快照<br>`market_listings`、`marketplace_media` | `/app/[workspaceId]/marketplace`<br>`/discover`<br>`/discover/[id]` | 来源无权、内容受限及非负责人发布拒绝 | `apps/api/app/services/marketplace.py` | 发布权须按后端逐动作验证 |
| U02-S03 / `D03-02` | 创作者所有者/管理员 | 发布服务及可选项；下架不自动保留旧价承诺<br>`market_listings` | `/app/[workspaceId]/marketplace`<br>`/discover/[id]` | 下架旧入口不可继续按旧条件建单 | `apps/api/app/services/marketplace.py` | 套餐子范围有证据 |
| U02-S04 / `D03-04` | 品牌成员/负责人 | 提交私有咨询并转定制邀请<br>`market_consultations`、`brand_briefs`、`cooperations` | `/app/[workspaceId]/marketplace`<br>`/app/[workspaceId]/cooperations/[id]` | 服务撤回、旧选项及重复邀请拒绝或幂等处理 | `apps/api/app/services/marketplace.py`<br>`tests/e2e/acceptance-af.spec.ts` | 继续共同cooperation流程 |
| U02-S05 / `D04-04` | 创作者成员起草、负责人提交；品牌负责人退修 | 报价新版本替代草稿，退修不当作已确认<br>`cooperation_quotes`、`cooperation_events` | `/app/[workspaceId]/cooperations/[id]` | 旧报价、无权正式提交及状态冲突拒绝 | `apps/api/app/services/cooperations.py` | G已补独立有效期、固定明细及来源选项明确包含/排除；整链仍待统一验收 |
| U02-S06 / `D04-05` | 双方负责人 | 有效报价确认形成执行单<br>`cooperations`、`cooperation_quotes`、`brand_projects`、`brand_deliverables`、`order_allocations` | `/app/[workspaceId]/cooperations/[id]`<br>`/app/[workspaceId]/projects/[projectId]` | 旧报价、超量分配及撤销邀请拒绝；独立报价有效期/过期拒绝已由 G 专项实现 | `apps/api/app/services/cooperations.py`<br>`apps/api/tests/test_multi_cooperation.py`<br>`tests/e2e/package-g.spec.ts` | 已确认子链不等于所有身份已验收 |
| U02-S07 / `S00-08` | 双方当前有效成员 | 通知/待办定位真实合作任务<br>`audit_events`、`inbox_read_receipts` | `/app/[workspaceId]/notifications`<br>`/app/[workspaceId]/work` | 过期授权跳转拒绝；重复已读不重复办理业务 | `apps/api/app/services/inbox.py` | 移除后不可继续代表团队，整链分支待复核 |
| U02-S08 / `D03-08` | 创作者负责人、访客 | 显式公开资料草稿→发布快照→撤下<br>`public_profiles` | `/app/[workspaceId]/marketplace`<br>`/discover/profiles/[id]` | 无权/未确认权利/旧版本拒绝；内部档案不复制 | `apps/api/app/services/marketplace.py`<br>`docs/acceptance/2026-11-16-DEF-completion.md` | F专项已验；不代表整条经营链 |

关闭边界：同链邀请过期真实页面、同链真实双页面并发报价确认、U02-S01/S02/S03/S06 若干失败分支同链真实页面未覆盖，按范围决策接受后端/模块等价证据；九角色转换矩阵、混合多工作区、跨链权限失效与平台管理员完整流程仍属九角色关闭缺口。U02 关闭不提升任何角色计数。

## U03 团队策划制作

U03 正式整链关闭（范围限定，2026-12-19 独立复核）：策划/任务/资源/提交已有统一 API 链与模块真实页面专项（creative-planning、resource-scheduling、creator-production、acceptance-l）；来源冻结、S05 不可用时段、页面失败/冲突、角色生命周期按组合证据边界处理，见 `docs/acceptance/2026-12-19-U03-formal-closure-scope-decision.md` 与 `docs/acceptance/2026-12-19-U03-formal-closure-review.md`。

对应测试源：`tests/e2e/creative-planning.spec.ts`、`tests/e2e/resource-scheduling.spec.ts`、`tests/e2e/creator-production.spec.ts`、`tests/e2e/u03-team-production.spec.ts`、`apps/api/tests/test_creative_planning.py`、`apps/api/tests/test_resource_scheduling.py`。实际执行结果以关联验收记录为准。

| 步骤 / 功能 | 参与者 | 状态 / 记录与输出 | 实际结果入口 | 失败 / 异常 | 来源证据 | 剩余状态 |
| --- | --- | --- | --- | --- | --- | --- |
| U03-S01 / `D05-01` | 创作者成员 | 人工草稿含脚本段落与有序分镜<br>`creative_plans`、`creative_revisions` | `/app/[workspaceId]/projects/[projectId]/creative` | 旧版本及项目不允许制作时拒绝保存 | `apps/api/app/services/creative_planning.py` | 手工路径有实现，11月17日人工跨流已验 |
| U03-S02 / `D05-02` | 创作者成员 | 引用允许参考素材并关联制作任务<br>`creative_plans`、`creative_revisions`、`creator_production_tasks` | `/app/[workspaceId]/projects/[projectId]/creative` | 非本项目/无权素材和失效版本拒绝 | `apps/api/app/services/creative_planning.py` | 来源授权与旧版本需整链核对 |
| U03-S03 / `D05-03` | 创作者负责人、品牌负责人 | 固化送审版本→客户确认或退回<br>`creative_revisions`、`creative_plans` | `/app/[workspaceId]/projects/[projectId]/creative` | 旧版审阅及普通成员正式送审拒绝 | `apps/api/app/services/creative_planning.py` | 新草稿/新版待审不覆盖旧确认及任务关联，I专项已验；U03整链仍待验 |
| U03-S04 / `D04-07` | 创作者负责人 | 按交付项分配摄影师等能力成员和截止时间<br>`brand_deliverables`、`brand_tasks`、`creator_production_tasks` | `/app/[workspaceId]/projects/[projectId]` | 成员无效、过期来源及归档后修改拒绝 | `apps/api/app/services/creator_production.py`<br>`apps/api/app/services/brand_projects.py` | 能力标签非新增权限角色 |
| U03-S05 / `D06-02` | 资源本人或本方管理者 | 登记不可用时段作为排期约束<br>`resource_unavailability`、`team_resources` | `/app/[workspaceId]/resources` | 无权代维护、非法区间或旧版本拒绝 | `apps/api/app/services/resource_scheduling.py` | 维护范围按后端授权 |
| U03-S06 / `D06-03` | 本方负责人 | 检查冲突并预约人员、设备、场地关联任务<br>`resource_bookings`、`resource_booking_items`、`team_resources` | `/app/[workspaceId]/resources` | 重叠、不可用窗口和无效任务拒绝 | `apps/api/app/services/resource_scheduling.py` | 有模块并发防双占；不宣称整链复验 |
| U03-S07 / `D06-05` | 本方负责人 | 查看受影响任务，改期或取消后释放占用<br>`resource_bookings`、`resource_booking_items` | `/app/[workspaceId]/resources` | 新时段冲突、状态/版本冲突拒绝 | `apps/api/app/services/resource_scheduling.py` | 冲突与取消释放需在同一链联合核验 |
| U03-S08 / `D04-09` | 创作者负责人 | 制作稿转正式提交版本供品牌审阅<br>`creator_production_submissions`、`brand_submissions`、`brand_submission_media`、`page_artifacts` | `/app/[workspaceId]/projects/[projectId]` | 只读/普通成员不能代表团队正式提交；来源冲突拒绝 | `apps/api/app/services/creator_production.py`<br>`apps/api/app/services/page_artifacts.py` | 提交后仍须品牌验收，不以任务done收尾 |

关闭边界：U03 统一链为隔离 API 主链，真实页面证据由模块专项承载；不宣称统一链同链真实页面闭环；S05 当前为 API + 组件契约；来源冻结、角色生命周期与后续任务转交/看板一致性按范围决策列边界；U03 已于 2026-12-19 按范围决策正式关闭（范围限定），独立复核见 `docs/acceptance/2026-12-19-U03-formal-closure-review.md`。

## U04 详情页创作返修

U04 正式整链关闭（范围限定，2026-12-19 独立复核）：已有一笔人工双端详情页合作、真实编辑/保存/版本比较恢复/正式提交/双向批注/双页面409/退回/验收/资料检索/版本导出与专项证据；来源冻结、视频独立、图片区域模块证据及全局角色生命周期边界见 `docs/acceptance/2026-12-19-U04-formal-closure-scope-decision.md`。

对应测试源：`tests/e2e/detail-page.spec.ts`、`tests/e2e/page-artifacts.spec.ts`、`tests/e2e/submission-feedback.spec.ts`、`tests/e2e/task-evidence.spec.ts`、`tests/e2e/task-evidence-ui.spec.ts`、`tests/e2e/block-generation-ui.spec.ts`、`tests/e2e/page-block-generation.spec.ts`、`tests/e2e/formal-video.spec.ts`、`tests/e2e/u04-detail-page-revision.spec.ts`、`apps/api/tests/test_detail_pages.py`、`apps/api/tests/test_submission_feedback.py`、`apps/api/tests/test_page_block_generation.py`、`apps/api/tests/test_q6_lifecycle.py`。实际执行结果以关联验收记录为准。

| 步骤 / 功能 | 参与者 | 状态 / 记录与输出 | 实际结果入口 | 失败 / 异常 | 来源证据 | 剩余状态 |
| --- | --- | --- | --- | --- | --- | --- |
| U04-S01 / `D01-06` | 品牌成员、创作者当前有权成员 | 显式冻结与共享商品事实/媒体来源<br>`brand_source_versions`、`brand_source_media`、`brand_projects` | `/app/[workspaceId]/projects/[projectId]` | 源资料变更或授权失效时须重新核对 | `apps/api/app/services/brand_briefs.py`<br>`docs/acceptance/2026-11-11-A-F.md` | D专项已验有效媒体新选过滤与历史保留；整链另核 |
| U04-S02 / `D05-08` | 创作者成员 | Q1/Q3/Q4/Q6 任务资料检索返回授权资料与来源、混合模式/降级原因和选择原因；合作终止后拒绝并清空展示<br>`brand_projects`、`brand_source_versions`、`brand_source_media`、`creator_production_uploads`、`evidence_embedding` | `/app/[workspaceId]/projects/[projectId]/pages/[taskId]` | 来源或授权变化返回evidence_source_conflict；品牌/平台身份不能绕过权限；终止返回cooperation_terminated且所有返回分支重新围栏 | `apps/api/app/services/task_evidence.py`<br>`apps/api/app/services/evidence_selection.py`<br>`apps/api/tests/test_task_evidence.py`<br>`apps/api/tests/test_task_evidence_hybrid.py`<br>`apps/api/tests/test_q6_lifecycle.py` | 混合/降级检索与终止关闭已有真实PG和页面证据；不等于完整角色或生产部署验收 |
| U04-S03 / `S00-15` | 创作者所有者、创作者管理员、创作者成员 | 本机回环生成替换区块建议，仅预览与人工采用，取消/失败不改草稿<br>`page_block_generations`、`evidence_embedding`、`evidence_index_runs` | `/app/[workspaceId]/projects/[projectId]/pages/[taskId]` | 未授权/只读/品牌或平台无入口；模型超时/失败/非法输出/版本漂移/合作终止不改人工稿并给出安全错误 | `apps/api/app/services/page_block_generation.py`<br>`apps/api/app/routes/detail_pages.py`<br>`apps/web/src/components/detail-page/block-generation.ts`<br>`apps/api/tests/test_page_block_generation.py`<br>`tests/e2e/page-block-generation.spec.ts` | Q5已实现并于2026-12-28完成本包验收；仅建议模式、本机模型，不接外部API或自动保存 |
| U04-S04 / `D05-05` | 创作者成员 | 人工编辑区块，保存/恢复草稿<br>`detail_page_documents` | `/app/[workspaceId]/projects/[projectId]/pages/[taskId]` | 旧草稿版本、跨项目图片和脚本注入拒绝 | `apps/api/app/services/detail_pages.py` | 真实保存；不是正式提交 |
| U04-S05 / `D05-06` | 创作者成员 | 冻结详情页版本并比较历史<br>`detail_page_documents`、`detail_page_versions` | `/app/[workspaceId]/projects/[projectId]/pages/[taskId]` | 源版本改变或并发草稿冲突拒绝 | `apps/api/app/services/detail_pages.py` | 旧稿不覆盖已冻结版本 |
| U04-S06 / `D05-07` | 创作者当前有权成员 | 预览并导出HTML/资源包<br>`detail_page_versions`、`page_artifacts` | `/app/[workspaceId]/projects/[projectId]/pages/[taskId]` | 非法导出类型、资源失效、无权取回拒绝 | `apps/api/app/services/detail_page_exporter.py`<br>`apps/api/app/services/page_artifacts.py` | 按当前授权取回图片，不以导出等同提交 |
| U04-S07 / `D04-09` | 创作者所有者/管理员 | 向品牌正式提交固定成果版本<br>`creator_production_submissions`、`brand_submissions`、`brand_submission_media`、`page_artifacts` | `/app/[workspaceId]/projects/[projectId]` | 只读/普通成员不能代表团队正式提交；来源冲突拒绝 | `apps/api/app/services/creator_production.py`<br>`apps/api/app/services/page_artifacts.py` | 只有负责人能代表团队正式提交 |
| U04-S08 / `D04-10` | 品牌有权成员、创作者有权成员 | 对所审版本写图片区域/文字意见并处理<br>`submission_feedback`、`brand_submissions` | `/app/[workspaceId]/projects/[projectId]` | 旧版本或无权图片定位拒绝 | `apps/api/app/services/submission_feedback.py` | 批注不得漂移到新版 |
| U04-S09 / `D04-11` | 品牌负责人、创作者负责人 | 退回→改稿→新正式版本→当前版验收<br>`brand_submissions`、`brand_deliverables`、`creator_production_submissions` | `/app/[workspaceId]/projects/[projectId]` | 旧版审阅及重复状态处理拒绝 | `apps/api/app/services/brand_projects.py`<br>`apps/api/app/services/brand_closure.py` | 旧版冲突和新版本不继承通过须保留验证 |
| U04-S10 / `D04-16` | 双方有权审阅人 | 独立上传与正式视频关联，鉴权播放/Range，批注绑定具体提交及毫秒时间点，验收量沿用原审阅<br>`formal_video_uploads`、`formal_submission_videos`、`submission_feedback` | `/app/[workspaceId]/projects/[projectId]` | 32MiB/60秒/有限像素H.264 MP4及AAC，真实解码限时20秒；错版/超界/撤权/终态拒绝写；不提供剪辑转码 | `apps/api/app/services/formal_videos.py`<br>`apps/api/app/services/submission_feedback.py`<br>`apps/web/src/components/formal-video/review.tsx`<br>`tests/e2e/formal-video.spec.ts` | K 专项已实现；S10 不计入 U04 主链关闭范围（见范围决策） |

关闭边界：双边项目自身合法来源修订不新增（接受来源冻结边界）；视频时间点保持独立 K 专项；图片区域反馈以模块/专项证据覆盖；U04 专属角色旧页面权限失效与全局九角色缺口另列。Q1/Q3/Q4/Q6 混合检索与任务资料生命周期已实现，Q5 本机局部生成建议与人工采用已实现；Q7 全链回归与独立复核见 `docs/acceptance/2026-12-28-Q7-full-chain-review.md`；U04 已于 2026-12-19 按范围决策正式关闭（范围限定），独立复核见 `docs/acceptance/2026-12-19-U04-formal-closure-review.md`。

## U05 增项与费用核对

U05 正式整链关闭（范围限定，2026-12-19 独立复核）：双边变更、私有费用、部分收付、凭据、私密争议、双边终止及双边项目成功收尾/归档已有同链/模块证据；等价证据边界（英文版变更、新范围任务、终止阻断、财务表单、争议完整生命周期、角色生命周期、变更差额凭据组合）见 `docs/acceptance/2026-12-19-U05-formal-closure-scope-decision.md`。

对应测试源：`tests/e2e/bilateral-changes.spec.ts`、`tests/e2e/finance.spec.ts`、`tests/e2e/finance-evidence.spec.ts`、`tests/e2e/cooperation-disputes.spec.ts`、`tests/e2e/u05-change-finance.spec.ts`、`apps/api/tests/test_cooperation_changes.py`、`apps/api/tests/test_finance.py`、`apps/api/tests/test_finance_evidence.py`。实际执行结果以关联验收记录为准。

| 步骤 / 功能 | 参与者 | 状态 / 记录与输出 | 实际结果入口 | 失败 / 异常 | 来源证据 | 剩余状态 |
| --- | --- | --- | --- | --- | --- | --- |
| U05-S01 / `D04-12` | 双方负责人 | 原中文详情页上提议英文版增项，双确认后才切换约定<br>`cooperation_changes`、`brand_changes`、`brand_projects` | `/app/[workspaceId]/cooperations/[id]/changes` | 失效基线、旧版本和单方覆盖拒绝 | `apps/api/app/services/cooperation_changes.py` | 待确认时旧范围有效；重复/陈旧确认不得重复应用 |
| U05-S02 / `D04-07` | 创作者负责人 | 按已生效新范围关联执行任务<br>`brand_deliverables`、`brand_tasks`、`creator_production_tasks` | `/app/[workspaceId]/projects/[projectId]` | 成员无效、过期来源及归档后修改拒绝 | `apps/api/app/services/creator_production.py`<br>`apps/api/app/services/brand_projects.py` | 任务状态不替代商业变更确认 |
| U05-S03 / `D08-01` | 本方负责人 | 核对并维护本方预算<br>`finance_budgets` | `/app/[workspaceId]/finance` | 越权成本读取及旧版本写入拒绝 | `apps/api/app/services/finance.py` | 成本不对合作另一方默认公开 |
| U05-S04 / `D08-05` | 本方负责人 | 已生效变更关联差额台账<br>`finance_change_links`、`finance_entries`、`cooperation_changes` | `/app/[workspaceId]/finance` | 未生效或重复变更关联拒绝 | `apps/api/app/services/finance_evidence.py` | 不自动支付，未生效变更不可入此流程 |
| U05-S05 / `D08-03` | 本方负责人 | 登记部分收款/付款并核余额<br>`finance_settlements`、`finance_entries` | `/app/[workspaceId]/finance` | 超额、重复登记和作废账目拒绝 | `apps/api/app/services/finance.py` | 人工登记不证明真实银行已到账 |
| U05-S06 / `D08-04` | 本方负责人 | 将凭据关联特定收付<br>`finance_receipts`、`finance_settlements` | `/app/[workspaceId]/finance` | 非法类型、超限和跨本方账户读取拒绝 | `apps/api/app/services/finance_evidence.py` | 附件仍属本方私有费用范围 |
| U05-S07 / `D08-06` | 本方负责人 | 作废错误项，汇总导出后核对余额<br>`finance_entries`、`finance_settlements`、`finance_budgets` | `/app/[workspaceId]/finance` | 已结算约束、重复作废和跨工作区导出拒绝 | `apps/api/app/services/finance.py` | 重复请求不可重复记账；作废不计余额 |
| U05-S08 / `D04-13` | 双方各自负责人 | 逐单交付核对后本方收尾/归档<br>`brand_projects`、`brand_deliverables`、`brand_submissions` | `/app/[workspaceId]/projects/[projectId]` | 未完成必需项、状态或版本冲突拒绝 | `apps/api/app/services/brand_closure.py`<br>`apps/api/app/services/brand_projects.py` | 另一承接方未完成不应阻塞本单；全链待验 |
| U05-S09 / `D04-14` | 双方当前有权管理者 | 正式终止提议→双签→只读；保留已验收量、释放未履行量<br>`cooperation_terminations`、`order_allocations` | `/app/[workspaceId]/cooperations/[id]` | 待审/变更/活动排期阻塞；签署人失权或旧版本拒绝 | `apps/api/app/services/cooperation_terminations.py`<br>`docs/acceptance/2026-11-16-DEF-completion.md` | E专项已验；不自动退款或改私账；整链仍partial |
| U05-S10 / `D04-15` | 双方当前有权管理者 | 双方管理者记录讨论与人工处理，历史只追加，未解决争议阻止新归档；不提供自动仲裁<br>`cooperation_disputes`、`cooperation_dispute_entries` | `/app/[workspaceId]/cooperations/[id]` | 当前权限及版本冲突拒绝；终止/归档后只读；处理记录不等于双方签署，不修改条款或付款 | `apps/api/app/services/cooperation_disputes.py`<br>`apps/web/src/components/cooperation-disputes/cooperation-disputes.tsx`<br>`tests/e2e/cooperation-disputes.spec.ts` | K 专项已实现；不等同公开内容投诉、自动仲裁或退款 |

关闭边界：U05-S01 英文版变更、U05-S02 变更后任务关联、终止更多阻断/旧确认、财务与争议完整生命周期、变更差额凭据组合按范围决策接受模块/后端等价证据；不宣称 U05 同链全部真实页面覆盖；不提供自动仲裁或退款；角色计数不上调；U05 已于 2026-12-19 按范围决策正式关闭（范围限定），独立复核见 `docs/acceptance/2026-12-19-U05-formal-closure-review.md`。

## U06 成果复用与新计划

U06 正式整链关闭（范围限定，2026-12-19 独立复核）：资产入库、范围、复用、下载、归档、真实页面登记/申请/批准/下载/元数据修订/丢失响应重放、来源失效与重新登记已有同链/模块/后端证据；真实页面拒绝/取消/归档/政策修改、创作者 viewer 下载、来源失效次级分支按范围决策边界处理，见 `docs/acceptance/2026-12-19-U06-formal-closure-scope-decision.md` 与 `docs/acceptance/2026-12-19-U06-formal-closure-review.md`。

对应测试源：`tests/e2e/accepted-library.spec.ts`、`tests/e2e/accepted-library-ui.spec.ts`、`tests/e2e/u06-accepted-library.spec.ts`、`tests/e2e/acceptance-n-20261117.spec.ts`、`apps/api/tests/test_accepted_library.py`。实际执行结果以关联验收记录为准。

| 步骤 / 功能 | 参与者 | 状态 / 记录与输出 | 实际结果入口 | 失败 / 异常 | 来源证据 | 剩余状态 |
| --- | --- | --- | --- | --- | --- | --- |
| U06-S01 / `D04-11` | 品牌负责人 | 先对具体正式版本验收，形成可信入库来源<br>`brand_submissions`、`brand_deliverables`、`creator_production_submissions` | `/app/[workspaceId]/projects/[projectId]` | 旧版审阅及重复状态处理拒绝 | `apps/api/app/services/brand_projects.py`<br>`apps/api/app/services/brand_closure.py` | 任务完成/未知文件不可替代 |
| U06-S02 / `D07-01` | 品牌所有者/管理员 | 将已验收版本入成果目录并关联商品渠道项目<br>`library_assets`、`library_asset_revisions`、`brand_submissions` | `/app/[workspaceId]/library` | 未验收来源、重复入库或资源不完整拒绝 | `apps/api/app/services/accepted_library.py` | 重复入库不重复制造资产 |
| U06-S03 / `D07-02` | 品牌所有者/管理员 | 维护业务使用范围、渠道及分类<br>`library_assets`、`library_asset_revisions` | `/app/[workspaceId]/library` | 旧版本及越权维护拒绝 | `apps/api/app/services/accepted_library.py` | 范围是业务记录，不是平台法律确权 |
| U06-S04 / `D07-03` | 品牌当前有权成员 | 按商品上下文/分类/文本选择资产并安全预览<br>`library_assets` | `/app/[workspaceId]/library` | 源文件失效、非法索引或越权拒绝 | `apps/api/app/services/accepted_library.py` | 预览不代表已获原件下载权 |
| U06-S05 / `D07-04` | 品牌成员 | 申请复用并关联新计划或项目<br>`library_reuses`、`library_assets`、`content_plans`、`brand_projects` | `/app/[workspaceId]/library`<br>`/app/[workspaceId]/plans` | 超范围渠道、目标过期和重复申请拒绝 | `apps/api/app/services/accepted_library.py` | 目标/渠道超出原范围拒绝；整链关联待验 |
| U06-S06 / `D07-05` | 品牌管理者审批、当前有权申请人下载 | 批准后取下载包，取消或范围变化后重新校验<br>`library_reuses`、`library_assets` | `/app/[workspaceId]/library` | 未批准、授权改变或旧引用失效拒绝原件取回 | `apps/api/app/services/accepted_library.py` | 旧引用不能绕过当前授权；相关整链待验 |

关闭边界：U06-S01 上游验收、真实页面拒绝/取消/归档/政策修改采用模块+API/后端证据；创作者 viewer 下载/导出采用共享 viewer/后端等价边界（无直接后端正向断言）；来源失效次级分支按既有后端边界；不上调角色计数；U06 已于 2026-12-19 按范围决策正式关闭（范围限定），独立复核见 `docs/acceptance/2026-12-19-U06-formal-closure-review.md`；不得将业务使用范围记录说成权属法律核验。

## 整链放行记录要求

后续验收须按步骤绑定同一隔离业务上下文、双方身份、来源版本、实际输出和异常拒绝；记录执行命令、环境、退出码及结果，不重复汇总重叠用例。本目录不改变业务权限或业务状态；最新A结论见 `docs/acceptance/2026-11-11-A-completion.md`。当前角色计数为品牌端4/4、创作者端4/4、平台管理端0/1（2026-12-24第三次独立复核放行八团队角色；平台管理员仍为决策阻塞）；不由整链关闭或业务验收推定角色完成。
