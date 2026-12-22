# U04 来源变更与视频/图片边界调查（2026-12-18，round-110；u04-chain 证据见 round-111）

## 0. 结论先行

- 本报告为只读调查，仅新建本文件；未修改测试、业务代码、state 或其他文档；未 commit、未 reset、未切换分支。
- **固定计数不变**：品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）；U04 仍为 `partial`。本报告不构成 U04 正式关闭结论，也不把独立专项通过当作整链通过。
- **双边项目自身来源更新：没有合法路径。** 直接 `POST /brand/projects/{pid}/sources` 被 `require_internal_terms` 明确以 `409 bilateral_change_required` 拒绝；双边变更 API 只接受范围、金额、交期和追加交付项，不接收也不修改商品/SKU/参考图来源。该限制同时被后端测试固定，不是漏写一条测试。是否接受“确认合作后来源冻结”的边界，或扩展双边变更支持来源修订，须由主控/用户决定。
- **图片区域反馈：可以在同一 detail_page 提交/项目内完成。** 详情页 artifact 正式提交会生成冻结区块和正式图片关联；feedback 同时返回 `blocks` 与 `images`；UI 支持选择图片并框选/填写区域。当前工作树中的 U04 链已补创作者区块批注、对侧处理/只读与两页真实 409 并发（`u04:245-338`），但仍只做区块，没有图片区域反馈；补一条同提交图片区域批注即可，建议纳入本轮 U04（S08）关闭范围。
- **视频时间点反馈：不能挂到 detail_page 提交。** 视频上传/正式提交强制要求 `short_video` 交付项，视频资源也只绑定到该提交的 `FormalSubmissionVideo`。保持 `formal-video.spec.ts` 独立项目是当前唯一现成证据；若必须并入同一项目链，需先通过双边变更追加 `short_video` 交付项并新建任务，会引入 U05/视频专项耦合，属于需要主控/用户批准的范围扩展。
- **任务资料检索、HTML/ZIP 导出**：在 u04-chain 已完成的当前快照（436 行，`49f422cf...`）中，U04 统一链已补入真实页面任务资料检索（`u04:365-371`）与真实版本 HTML/ZIP 下载（`u04:377-393`），旧复核的该项缺口在静态层面已不再是缺测。仍缺：任务证据的共享图 provenance/只读状态断言（可选增强）；正式 artifact 的“下载 HTML/ZIP”真实页面交互（全仓仅有 API 与组件 mock）；只读成员真实页面导出（可选）。

## 1. 本链双边合作项目自身来源版本变更

### 1.1 直接来源更新被有意禁止

- 路由：`POST /brand/projects/{project_id}/sources`（`apps/api/app/routes/brand.py:139-152`）。
- 服务：`brand_closure.update_sources` 在写锁/归档/终止检查之后调用 `require_internal_terms`（`apps/api/app/services/brand_closure.py:180-186`）。
- 规则：只要存在该项目的已确认合作，就抛出 `409 bilateral_change_required`（`apps/api/app/services/brand_common.py:59-61`，信息为 `Confirmed cooperation terms require the bilateral cooperation change API`）。
- 已被测试固定的拒绝路径：
  - `apps/api/tests/test_cooperations.py:128-129`：确认合作后，内部项目 `/changes` 与 `/sources` 均返回 409。
  - `apps/api/tests/test_creator_production.py:250-251`：确认合作后，`/brand/projects/{pid}/changes` 与 `/sources` 均返回 409 `bilateral_change_required`。
  - `apps/api/tests/test_cooperations.py:242-256`：项目级旧变更评审对已确认合作返回 409 `bilateral_change_required`。
  - U04 统一链：`tests/e2e/u04-detail-page-revision.spec.ts:95-99` 以真实品牌所有者调用并断言 409。

**结论：是，已有意禁止；`require_internal_terms` 是该禁止的直接实现，不是外围校验。**

### 1.2 双边变更 API 与其他合法路径核查

| 路径 | 结论 | 证据 |
|---|---|---|
| 双边变更 `POST /cooperations/{cid}/changes` + 双签 `confirm` | 只写 `current_scope`、`amount_minor`、`due_date`、追加 `deliverables` 与 `terms_version`；不改 `source_version` / `current_source_snapshot` | 输入字段 `apps/api/app/cooperation_schemas.py:230-237`；创建 `apps/api/app/services/cooperation_changes.py:82-96`；应用 `:129-167`（`154-163` 仅范围/金额/交期/交付项与 `terms_version`）；输出白名单不含来源快照 `:44-46` |
| 双边变更是否可能附带改来源 | 否；测试明确断言已生效变更后 `project.scope_snapshot` 与 `project.current_source_snapshot` 原值不变 | `apps/api/tests/test_cooperation_changes.py:64-100`（`68` 取原值，`100` 断言不变） |
| 旧项目级变更 `POST /brand/projects/{pid}/changes` / `review` | 同样被 `require_internal_terms` 拒绝；只服务于内部项目 | `apps/api/app/services/brand_projects.py:237-252,255-282`；测试见 1.1 |
| 修改简报商品/参考图来间接触发 | 已分配/已转化简报不可再改；且项目在立项时复制 `brief.source_snapshot`，之后简报变化不会回写已有项目 | `apps/api/app/services/brand_briefs.py:113-117`（分配/转化后 409）、`:224`（复制快照）；简报来源更新只在 `:129-134` 作用于简报自身 |
| 更新合作共享媒体/共享简报 | 共享快照只在创建合作时写入一次，无更新接口；重新合作会生成新项目，不是同一项目 | `apps/api/app/services/cooperations.py:168-191`（`186` 写 `shared_brief`/`shared_media_snapshot`；`190-191` 写 `CooperationMedia`），全仓无其他写入点 |
| 通过商品/媒体目录修改 | 项目证据读 `project.current_source_snapshot` 快照，不读实时目录；目录变化不会 bump `source_version` | `apps/api/app/services/task_evidence.py:48-64`；`apps/api/app/services/detail_pages.py:59-73` |
| 任务资料确认 `acknowledge-sources` | 外部/双边任务只读，`require_internal_task` 直接 409；来源确认流程也只服务内部项目 | `apps/api/app/services/brand_projects.py:227-229`；`apps/api/app/services/brand_closure.py:208-214`；`apps/api/tests/test_creator_production.py:153` |
| 其他写入点 | `project.source_version += 1` 与 `project.current_source_snapshot =` 对已有项目的写入只在 `update_sources`；创建时赋值在 `brand_briefs.py:224`（`brand_demo.py:153` 为 demo 夹具） | `apps/api/app/services/brand_closure.py:190-196`；全仓检索无第二条运行期写入路径 |

**结论：不存在通过双边变更 API 或其他合法业务路径更新双边项目来源的路径。** 双边变更能改变项目 `project_version`/`terms_version`、范围和交付项，但 `source_version` 与来源快照不变。

### 1.3 设计原因与缺口性质

- 现行设计把“商业条款/追加交付”和“商品及参考图来源”分开：确认合作后，项目视为外部双边项目，来源是创作者报价与制作依据，品牌方不能单方改来源；代码用 `require_internal_terms` 强制其走双边变更。
- 但双边变更规格只覆盖“追加交付、范围、费用和交期协商”（`docs/superpowers/specs/2026-10-31-bilateral-changes-design.md:3,8,12,21`），没有定义来源修订字段、双签规则或对旧草稿/旧提交的重新核对规则。因此“确认后的双边项目需要修正来源”目前**没有业务出口**。
- 这属于**产品/设计边界缺口**，不能靠补一条测试解决：在不改业务代码的前提下，无法让 U04 本链双边项目真实发生 `source_version` 变化。现有 `u04:128-131` 的 `source_version + 1` 只是冲突保护断言，不能当作来源变更证据。

### 1.4 可替代证据边界（若接受“来源冻结”）

在不改业务代码的前提下，同一链可以证明、也应该补录的边界如下：

1. **已存在**：直接来源更新 409（`u04:95-99`）；来源不匹配保存草稿 409 `page_source_conflict`（`u04:128-131`）；任务资料读取的来源版本一致性与品牌越权拒绝（`u04:90-94`）；内部项目来源 1→2 且立项快照不变（`u04:100-127`）。
2. **已存在但可写进 U04 同链**：双边项目来源历史只读且仅有一条初始记录；执行一次合法双边变更后 `source_version` 与 `current_source_snapshot` 不变（后端已有断言 `test_cooperation_changes.py:64-100`，U04 链目前没有）。最小断言示例：
   ```ts
   const initialSources = await f.json(brandOwner.context, `${brandProjectPath}/sources`);
   expect(initialSources.total).toBe(1);
   expect(initialSources.items[0].version).toBe(1);
   // 若同链执行双边变更（仅范围/金额/交期/交付项），随后再读：
   expect((await f.json(brandOwner.context, `${brandProjectPath}/sources`)).total).toBe(1);
   expect((await f.json(brandOwner.context, brandProjectPath)).source_version).toBe(1);
   ```
   注意：不要在 U04 主流程中途随意执行双边变更，否则 `project_version`/`terms_version` 与范围会变化，可能影响后续页面版本与验收；如确需，放在主流程后作为独立边界断言。
3. **内部项目/后端机制证据**：`apps/api/tests/test_brand_internal.py:118-157` 证明内部项目来源版本递增、旧提交不能直接验收、需核对后重提；`test_creator_production.py:251` 固定外部来源禁止。这些证明机制存在，但不能替代“双边项目自身变更”。
4. **不能声称**：不能写“U04 本链双边项目来源已变更，旧草稿/任务资料/已有版本已重新核对”。目前没有这种业务事件。

### 1.5 需要主控/用户决定的问题

- **选项 A（建议本轮采用）**：确认“已确认双边项目来源冻结”为产品边界。不新增业务路径；U04 关闭条件中把“本链双边项目自身来源版本变更”改为“直接更新被拒 + 来源历史冻结 + 内部项目来源机制 + 双边变更不改来源”的组合证据，并在关闭记录与相关文档中明确该边界。需要主控/用户确认是否接受；文档口径（`docs/architecture/06-user-journeys.md:73,90`、`docs/开发顺序与联调放行.md:43`）由主控决定同步。
- **选项 B**：授权扩展双边变更，支持双方确认的来源修订（例如在 `CooperationChange` 增加来源提案，双签后 bump `source_version`、写 `BrandSourceVersion`、按规则影响未完成任务/旧草稿/旧提交）。需要新规格、API/模型/迁移/UI/契约和回归测试，不属于本轮只读调查或单纯补测。
- **选项 C**：不把来源变更纳入 U04，由其他链（如 U03 来源变更）单独承担，但这不满足旧复核对 U04 的具体指控，仍须在关闭记录中明示取舍。
- 无论 A/B/C，**本轮不提升任何 U04 或角色计数**；未获决定前，U04 仍不能以“来源变更已覆盖”为由关闭。

## 2. U04-S10 视频与图片区域/时间点反馈

### 2.1 图片区域反馈：同一 detail_page 提交内可行，建议纳入 U04

**可行性链条（均为现有实现）**

- 详情页正式提交时，artifact 冻结内容并为每张引用图生成正式副本及 `BrandSubmissionMedia`（`apps/api/app/services/page_artifacts.py:140-149`）；`frozen_resources` 校验 manifest/媒体对应关系（`:190-226`）。
- feedback 的 `resources()` 对 artifact 提交同时生成 `blocks`（来自冻结内容）和 `images`（来自本提交的 `BrandSubmissionMedia`，包含详情页图片）；图片资源 ID 是 `uuid5(formal.id, media_id)`，不是原共享图 ID（`apps/api/app/services/submission_feedback.py:110-111,125-142`）。
- 创建反馈时支持 `target.kind='image'` 并校验资源属于本提交、范围百分比合法（`submission_feedback.py:164-184,219-234`）；图片读取按本提交冻结资源返回（`:145-161`）。
- 面板在无视频时提供 `批注目标`（图片区域/详情页区块）、`批注图片`、区域百分比输入、图片帧和添加批注确认（`apps/web/src/components/submission-feedback/panel.tsx:126-137`）；图片区域组件支持拖拽与“整图”（`image-region.tsx:41-59`）。
- **已有模块级证据**：
  - `tests/e2e/submission-feedback.spec.ts:79-105`：在 detail_page 正式提交上同时创建区块反馈与图片区域反馈，断言 `images` 有 1 张、两条反馈在品牌真实页面显示；说明 detail_page 提交可承载图片区域反馈。
  - `tests/e2e/submission-feedback.spec.ts:107-144`：真实浏览器指针框选、键盘百分比、确认弹窗、对侧处理和重载后解决，证明图片区域真实页面交互存在（该项目是图片交付项目）。
  - 后端 `apps/api/tests/test_submission_feedback.py:316-374`：artifact 提交下 `images` 有 1 张、图片读取 200、以 `kind='image'` 创建并回显 `target`（`:322-323,336-339,364-366`）；`:762-773` 还验证页面图片名不泄露私有上传 ID。
- **U04 当前快照**：品牌区块批注（`u04:177-185`）、创作者区块批注与对侧处理/只读/两页真实 409 并发（`u04:245-338`）已由 u04-chain 补入；仍未覆盖图片区域反馈。`brandFeedback` 已返回 `images`，无需新项目、无需业务改动。

**最小测试改动建议（U04 统一链）**

建议放在现有全部区块批注/并发断言之后、`returnPage` 退回之前（当前 `u04:338` 之后、`:339` 之前）。不要插在 `u04:245-338` 的创作者/并发流程中间：该段按精确按钮名（`标记已处理`/`解决批注`）定位，提前新增未处理反馈会造成同名按钮 strict mode 冲突。需要处理图片反馈时，用 `li.sf-item` 按评论文字限定列表项。真实页面方式（约 25 行）：

```ts
const imageState = await f.json(brandMember.context, brandFeedbackPath);
expect(imageState.images).toHaveLength(1);
const imageRegionPage = await brandMember.context.newPage();
await imageRegionPage.goto(`/app/${bw.id}/projects/${projectId}?task=${brandTaskId}`);
await imageRegionPage.getByRole('button', {name: '批注与处理', exact: true}).click();
const imagePanel = imageRegionPage.getByRole('region', {name: '交付版本批注', exact: true});
await imagePanel.getByLabel('批注目标', {exact: true}).selectOption('image');
// artifact 图片名为 "Page image 1"（submission_feedback.py:141），也可直接用 API 返回的 ID。
await imagePanel.getByLabel('批注图片', {exact: true}).selectOption(imageState.images[0].id);
await expect(imagePanel.getByRole('button', {name: '整图', exact: true})).toBeEnabled();
for (const [label, value] of [['区域 X (%)', '10'], ['区域 Y (%)', '20'], ['区域宽度 (%)', '30'], ['区域高度 (%)', '40']] as const) {
  await imagePanel.getByLabel(label, {exact: true}).fill(value);
}
await imagePanel.getByLabel('批注意见', {exact: true}).fill('U04 image region feedback');
const regionPosted = imageRegionPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/feedback'));
await imagePanel.getByRole('button', {name: '添加批注', exact: true}).click();
await imageRegionPage.getByRole('alertdialog').getByRole('button', {name: '确认添加批注', exact: true}).click();
expect((await regionPosted).ok()).toBeTruthy();
const regionState = await f.json(brandMember.context, brandFeedbackPath);
const regionItem = regionState.items.find((item: any) => item.comment === 'U04 image region feedback');
expect(regionItem.target).toMatchObject({kind: 'image', resource_id: imageState.images[0].id, x: 0.1, y: 0.2, width: 0.3, height: 0.4});
const imageResponse = await brandMember.context.request.get(f.apiBase + `/api/v1${brandFeedbackPath}/images/${regionItem.target.resource_id}`, {headers});
expect(imageResponse.status()).toBe(200);
```

- 若已由 u04-chain 在真实页面补了另一条批注，可把上述创建改为 API（`POST .../feedback`，`target` 用 `imageState.images[0].id` 与上述百分比），仍能证明同链同提交可关联图片区域；但“真实页面图片区域”证据只来自模块专项，关闭记录须写清。
- 如关闭标准要求“并处理”，再让创作者成员对该 item 执行 `标记已处理`、品牌成员 `解决批注`（API 或按列表项限定的真实页面操作），并断言 `events`；不必改动既有区块批注的 `items[0]` 与事件序列断言。注意当前 `u04:338` 后已有两条 resolved 的区块反馈，新页面中会出现“重新打开”按钮，操作请按 `li.sf-item` 评论文字限定。
- **归口**：属于本轮 U04（S08“图片区域/文字意见并处理”）关闭范围，建议纳入统一链；不改变任何角色/链计数。真实页面失败/409 与迟到响应仍由 u04-chain 的页面并发证据承担，本项不重复。

### 2.2 视频时间点反馈：不能挂到 detail_page 提交，需单独决策

**硬约束**

- 视频上传与正式提交都要求任务交付项 `content_type == 'short_video'`，否则 `409 video_task_required`（`apps/api/app/services/formal_videos.py:49-62,107-115`）。
- 时间点反馈的 `videos` 只来自该正式提交绑定的 `FormalSubmissionVideo`（`formal_videos.py:149-160`；`submission_feedback.py:164-184,223-230`）；详情页 artifact 提交没有视频绑定，`videos` 为空。
- UI 在存在 `videos` 时切换为视频播放器与时间点批注，并隐藏图片/区块目标（`panel.tsx:125-138`）；因此即使同一项目，detail_page 提交与视频提交也是不同提交/任务。
- 现有独立专项：`tests/e2e/formal-video.spec.ts:17` 使用 `short_video` 简报，`:25-32` 建立独立项目任务并真实上传 MP4，`:34-41` 真实正式提交（含取消确认），`:43-62` 真实播放/解码/记录 500ms/时间点批注/取消确认/`target.timestamp_ms=500`/Range 206；后端 `apps/api/tests/test_formal_videos.py:48-89,184-209,212-233` 覆盖播放、非法时间点、角色/撤权/终止只读。

**同一项目的两条可行路线**

1. **独立项目（现状，推荐本轮保留）**：视频时间点反馈作为 U04-S10 独立专项证据（`formal-video.spec.ts`），不并入 detail_page 主链。局限：该专项只验证品牌创建时间点批注和真实播放/上传，未验证创作者处理/解决、页面级只读写入拒绝等完整生命周期；若正式关闭要求 S10 全生命周期，还需另补。
2. **同一项目、不同提交（技术可行但属范围扩展）**：U04 项目初始交付项只有 `detail_page`（`brand_briefs.py:229` 由简报 `content_type` 生成）。可先用双边变更追加一个 `short_video` 交付项（`cooperation_schemas.py:230-237` 的 `deliverables` 接受任意 `ContentType`，`content_plan_schemas.py:14` 含 `short_video`；双边双签后 `cooperation_changes.py:154-163` 调用 `add_deliveries`），再：
   - `POST /production/projects/{pid}/tasks` 用新交付项建第二个任务（`creator_production.py:27-35`）；
   - 创作者在任务页上传真实 MP4 并正式提交（`formal-video.spec.ts:28-41` 的夹具与步骤；视频页由 `task-workspace.tsx:64` 按交付项类型渲染）；
   - 品牌在第二个任务的 feedback 中记录时间点批注并断言 `target.timestamp_ms`。
   - 代价：需要生成/探测 MP4（当前用 Python/PyAV 夹具）、约 30–40 行新步骤、引入 U05 双边变更与双方确认；项目从此混合 detail_page + short_video，且视频提交下图片/区块目标被隐藏，图片区域反馈仍须在前一个 detail_page 提交完成；U04 关闭将依赖 U05 变更路径。
   - 注意：该路线仍是同一项目、不同提交，不是“同一提交同时有详情页和视频”；如关闭口径要求“同一个 detail_page 提交支持视频”，当前数据模型不支持，需产品改造。

**归口建议**：本轮 U04 同链关闭若按 S08 详情页人工链计算，建议只纳入图片区域，视频时间点保持独立 S10 专项并在关闭记录中明确边界；若主控/用户要求 S10 同项目/同链证据，再批准路线 2 并单列任务。**当前不能把 `formal-video.spec.ts` 的独立通过写成 U04 整链视频分支已通过。**

### 2.3 归口速查

| 内容 | 同一 detail_page 提交 | 独立项目 | 本轮 U04 建议 |
|---|---|---|---|
| 图片区域批注 | 可以（artifact `images` + UI 区域） | 不需要 | 建议补入 U04 统一链；属 S08 |
| 视频时间点批注 | 不可以（要求 `short_video` 交付项） | 现状为独立 `short_video` 项目；也可同项目追加交付项 + 第二提交 | 默认保持独立 S10 专项；同链/同项目需主控/用户决定 |

## 3. 任务资料检索与 HTML/ZIP 导出真实页面：当前状态与剩余最小补法

### 3.1 当前快照（含 u04-chain 最新改动）

- 本报告首次读取时 U04 只有 API 证据（旧版 `u04:90-94,146-152`）；写入报告前 u04-chain 已把真实页面证据补入当前工作树（436 行，`49f422cf...`），并保留原 API 断言。据 u04-chain 报告（`.runtime/long-task/round-111/u04-summary.md:8-17`），其单文件 `1 passed`（23.8s）、U01—U06 合并 `8 passed`（1.7m）；本报告未复跑这些用例，以下仅为静态核查，正式结论以实际日志和独立复核为准。
- 已补入：
  - **任务资料检索**：展开“任务资料检索”，输入 `shared`，断言状态 `来源 v1 · 共 [1-9]\d* 条` 与结果文字 `Use shared U04 sources`、`Use the shared source only`（`u04:365-371`）；面板实现 `apps/web/src/components/detail-page/panel.tsx:177`、`apps/web/src/components/task-evidence/panel.tsx:8-43`。
  - **版本导出**：选择 v1 后真实点击“导出 HTML”“导出 ZIP”，断言下载文件名 `detail-page-${versionId}.html/.zip`、HTML 含 `U04 detail page v1`、ZIP 以 `PK` 开头且 >100 字节（`u04:377-393`）；按钮/下载逻辑 `apps/web/src/components/detail-page/panel.tsx:160-169,184`。
- 因此，旧复核“任务资料检索与 HTML/ZIP 仅 API”的缺口在当前快照已不再是缺测；主控需要做的是核验其运行日志并进入全量/独立复核，而不是再写同样断言。原 API 断言（`u04:146-152`）仍保留，用于校验 attachment 响应头与 API 契约。
- 仍存在的剩余边界：
  1. **任务证据真实页面只断言文字命中**：未断言共享图 provenance（`共享参考图`/`u04-reference.jpg`）与检索前后页面状态不变；如需更强“同链真实读取”证据，可做 3.2 A。
  2. **检索失败/来源不匹配/迟到响应**：真实链在没有合法来源变更时无法触发；当前由组件测试 `tests/e2e/task-evidence-ui.spec.ts:10-38` 与模块真实链 `tests/e2e/task-evidence.spec.ts:34-47`（含状态不变断言）承担，不应伪称 U04 真实链已覆盖该错误分支。
  3. **正式 artifact 下载缺失**：`下载 HTML`/`下载 ZIP`（`apps/web/src/components/page-artifacts/index.tsx:28-49`）在真实浏览器全仓无链：`tests/e2e/page-artifacts.spec.ts:117,119` 是 API，`tests/e2e/page-artifact-ui.spec.ts:83` 是 mock；U04 审核页已渲染 artifact 预览（`apps/web/src/components/brand-workflow/tasks.tsx:502`），可做 3.2 B。
  4. **只读成员真实页面导出**：版本下载目前由 creatorMember 在 `historyPage` 执行（`u04:377-393`），API 头断言用 creatorViewer（`u04:146-152`）；若需“只读成员真实页面导出”，可做 3.2 C。

### 3.2 剩余最小补法（按优先级，均只改 U04 spec）

**A. 任务证据增强（可选，约 5–8 行；happy-path 真实读取已覆盖）**：在 `u04:371` 之后、`u04:372` 版本比较前补，复用已展开的面板：

```ts
await historyPage.getByRole('textbox', {name: '检索任务资料', exact: true}).fill('U04');
await historyPage.getByRole('button', {name: '搜索资料', exact: true}).click();
await expect(historyPage.getByText('u04-reference.jpg', {exact: true})).toBeVisible();
await expect(historyPage.getByText('共享参考图', {exact: true})).toBeVisible();
expect(await f.json(creatorMember.context, pagePath)).toEqual(historyBaseline);
```

说明：查询 `U04` 同时命中项目来源品牌/范围/任务说明与共享图 `u04-reference.jpg`（`task_evidence.py:48-80`），可同时断言文字与“共享参考图” provenance；复用 `u04:361` 在检索前采集的 `historyBaseline` 可证明两次检索都没有写入。证据请求为只读 GET，页面状态应不变。注意当前快照已经先搜过 `shared`（`u04:367`），再搜 `U04` 会替换结果；不会影响后续版本/导出步骤。

**B. 正式 artifact 下载真实页面（若关闭口径含正式成品导出，推荐，约 12–15 行）**：在品牌 `returnPage` 打开后、点击“退回修改”前（当前 `u04:339-349`，放在 `:341` 之后、`:342` 之前）补：

```ts
const brandSubs = await f.json(brandOwner.context, `${brandProjectPath}/tasks/${brandTaskId}/submissions`);
const artifactId = brandSubs.items.find((row: {id: string}) => row.id === submissionId).artifact.id;
const artHtmlDownload = returnPage.waitForEvent('download');
await returnPage.getByRole('button', {name: '下载 HTML', exact: true}).click();
const artHtmlFile = await artHtmlDownload;
expect(artHtmlFile.suggestedFilename()).toBe(`detail-page-${artifactId}.html`);
expect(await readFile((await artHtmlFile.path())!, 'utf8')).toContain('U04 detail page v1');
const artZipDownload = returnPage.waitForEvent('download');
await returnPage.getByRole('button', {name: '下载 ZIP', exact: true}).click();
const artZipFile = await artZipDownload;
expect(artZipFile.suggestedFilename()).toBe(`detail-page-${artifactId}.zip`);
```

文件名与按钮见 `page-artifacts/index.tsx:40,47`；提交的 `artifact.id` 来自 `SubmissionOut.artifact`（`apps/api/app/services/brand_common.py:93-96`，`apps/api/app/services/page_artifacts.py:30-35`），品牌提交列表路由见 `apps/api/app/routes/brand.py:187-190`。如担心页面尚未渲染，可先断言 `returnPage.getByRole('region', {name: '正式详情页交付'})` 可见；该断言目前全仓真实浏览器缺失，建议若 U04 关闭要求“正式导出”则一并补；否则在关闭记录中明确版本导出已证、正式 artifact 导出仅 API/模块 mock。

**C. 只读成员真实导出（可选，约 8 行）**：在结尾 `detailPage`（`u04:430-432`，creatorViewer）补：

```ts
await detailPage.getByLabel('查看版本', {exact: true}).selectOption(versionId);
const viewerHtmlDownload = detailPage.waitForEvent('download');
await detailPage.getByRole('button', {name: '导出 HTML', exact: true}).click();
const viewerHtmlFile = await viewerHtmlDownload;
expect(viewerHtmlFile.suggestedFilename()).toBe(`detail-page-${versionId}.html`);
```

当前页在验收后为只读，导出按钮仍可用（`detail-page/panel.tsx:95,160-169,184` 的 `unavailable` 不含 locked/role）；`readFile` 已在 `u04:2` 导入。

### 3.3 建议验证命令（当前本机环境）

当前探测 `http://127.0.0.1:3000/login` 为 200，`9001` 拒绝连接；以下以 3000/8000 为例，执行前按实际端口调整，日志写入 `.runtime/long-task/round-110/`（或主控指定轮次）：

```powershell
$env:WEB_BASE_URL='http://127.0.0.1:3000'
$env:API_BASE_URL='http://127.0.0.1:8000'
npx playwright test tests/e2e/u04-detail-page-revision.spec.ts --reporter=list

npx playwright test tests/e2e/u01-procurement-unified.spec.ts tests/e2e/u02-creator-operation.spec.ts tests/e2e/u03-team-production.spec.ts tests/e2e/u04-detail-page-revision.spec.ts tests/e2e/u05-change-finance.spec.ts tests/e2e/u06-accepted-library.spec.ts --reporter=list

# 若改动涉及图片区域/视频/资料检索/导出，再跑模块专项：
npx playwright test tests/e2e/submission-feedback.spec.ts tests/e2e/formal-video.spec.ts tests/e2e/task-evidence.spec.ts tests/e2e/detail-page.spec.ts --reporter=list

# 后端来源/反馈/视频边界回归（TEST_DATABASE_URL 取本机测试库；未配置时 database fixture 会 skip）
$env:TEST_DATABASE_URL=$env:DATABASE_URL
$env:PYTHONPATH='apps/api'
./.venv/Scripts/python.exe -m pytest apps/api/tests/test_cooperation_changes.py apps/api/tests/test_creator_production.py apps/api/tests/test_submission_feedback.py apps/api/tests/test_formal_videos.py -q
```

正式关闭前仍须完成当前测试树的全量浏览器回归并重新做独立复核；定向通过、模块专项通过或本报告均不能替代整链/全量结论。

## 4. 需要主控/用户决定的问题

1. **双边项目来源修订**：接受“确认后来源冻结”边界（选项 A），还是授权产品/接口扩展以支持双签来源修订（选项 B）？若选 A，请确认 U04 关闭条件采用 1.4 的证据组合，并同步文档口径；若选 B，请另立规格与实现任务，并明确迁移/契约/页面/回归范围。
2. **U04-S10 视频时间点**：是否必须在本轮 U04 **同一项目/同一链**中验证？若必须，是否批准通过双边变更追加 `short_video` 交付项并在第二任务中走真实上传/提交/时间点反馈（路线 2）？若否，请在关闭记录中明确 S10 为独立专项边界及其未覆盖的创作者处理/只读页面范围。
3. **U04 图片区域反馈**：建议按 2.1 补入统一链并归入 S08；请确认是否由后续任务补（u04-chain 报告未计划新增），以及是否要求包含对侧处理/解决。
4. **正式 artifact 导出**：U04 关闭是否要求真实页面点击“下载 HTML/ZIP”（3.2 B），还是版本导出真实下载（已补，`u04:377-393`）+ API/模块证据即可？
5. **任务资料检索错误分支**：无合法来源变更时，`evidence_source_conflict`/迟到响应只能由组件测试或业务改造提供；是否接受该边界在 U04 关闭记录中明示？

## 5. 调查快照与限制

- 分支 `feat/module-01`，HEAD `5c55bc7`；工作树不干净；`tests/e2e/u04-detail-page-revision.spec.ts` 为未跟踪文件。
- 本报告写入时 u04-chain 已确认该 spec 稳定在 436 行、SHA-256 `49f422cf28841f9fb7a72a7ba99b93a340eac5f25092b5addfd6cc8a9e917b10`（mtime 2026-12-18 20:38:58；见 `.runtime/long-task/round-111/u04-summary.md`）。若之后再有改动，请按测试片段/评论文字重新定位。

| 文件 | 本次读取时 SHA-256 |
|---|---|
| `tests/e2e/u04-detail-page-revision.spec.ts`（436 行） | `49f422cf28841f9fb7a72a7ba99b93a340eac5f25092b5addfd6cc8a9e917b10` |
| `tests/e2e/formal-video.spec.ts` | `40473d582130e0a4cb0d00d778a38b3eda5de10afba666f73fe0f8e1ea83efbc` |
| `tests/e2e/submission-feedback.spec.ts` | `39c95cbba3de217318ec049eecb183577bac0e3aa906dcc93e52a9f1b34cd066` |
| `apps/api/app/services/brand_closure.py` | `b6a2e558c03eec649ffb7272c2debcad84f6a8f6ad958a21218428120e6b8e6e` |
| `apps/api/app/services/brand_common.py` | `2c6d43cbfe241b207646ef344d573de1e2ff4d564c27cf473a0133f43f294ea3` |
| `apps/api/app/services/cooperation_changes.py` | `e41bbe73816cadca49684baa34b857f628e1b13f7f3b642915e7a39ac66180ae` |
| `apps/api/app/services/submission_feedback.py` | `8640c98af54db29c808396cd248f36b14aab025efd6229ca6e801e39dda4099c` |
| `apps/api/app/services/formal_videos.py` | `91a37c97a3a4db44952a1ada10ddf3cd5169d111c60be512425eb19148f39a23` |

- 本次未运行测试（只读调查；U04 单文件与合并 8 项结果来自 u04-chain 报告，未在本报告复跑或独立核验）；未修改 `docs/acceptance/A-design-gate.json`、架构清单、`state.json`、测试或业务代码；未改变任何角色/链计数。
