# U01—U06 联调验收剩余项 Backlog（2026-12-22）

## 0. 范围与基线

- 本报告为只读审计，未修改测试、业务代码、门禁、`state` 或角色计数。RAG 按用户要求暂停，本 backlog 不包含 Q/真实多模态 RAG、图像编码或向量索引。
- 六条 U 链当前均已按主控范围决策完成“范围限定正式整链关闭”；**本报告不重新打开任何 U 链**，只把各关闭报告“若未来取消范围决策/边界”及仍可由联调验收加强的项目转为可执行场景、文件、优先级和测试/代码需求，供主控决定下一批联调验收。当前状态和计数保持不变：品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）。
- 当前基线：round-129 完整 **891 项：887 通过、0 失败、4 跳过（39.3 分钟，退出 0）**，日志 `.runtime/long-task/round-129/full-e2e-current.log`（SHA-256 `10876a6215250efe73a320480ced90d26c6cb7bf65ca7a47b40dbac917196d09`）。当前 U01—U06 统一用例及阶段一/二角色用例均在该全量中通过。A 门禁当前绑定 `source_hash=0defe2f7e913ba4c27b3193c4ed4637bd61151974bec9f08270d41e0af90f227`；B—M 已按 2026-12-21 的复核结果接受，详见 `docs/acceptance/2026-12-21-B-M-full-review.md` 与 `docs/acceptance/2026-12-21-U01-U06-closure-consolidation.md`。
- 当前证据文件：`u01-procurement-unified.spec.ts` 476 行、`u02-creator-operation.spec.ts` 535 行、`u03-team-production.spec.ts` 278 行、`u04-detail-page-revision.spec.ts` 436 行、`u05-change-finance.spec.ts` 409 行、`u06-accepted-library.spec.ts` 415 行，均已在 round-129 通过。
- 本报告的“已覆盖”只表示已有真实页面、真实隔离 API/数据库或模块/后端证据；“缺口”只表示该场景尚未由指定测试层级或同一业务上下文统一覆盖，不表示六链当前未关闭或当前存在已证实缺陷。PR 级别中“需代码”表示取消对应范围边界可能涉及新增/调整功能或页面，而不是已经发现代码缺陷。

## 1. 优先级定义与 P0 建议

- **P0**：下一批联调验收应优先处理；涉及核心用户可见流程的真实页面↔真实 API 联调、权限失效/旧页安全边界，或会阻止无限定 U04 关闭的产品边界决定。P0 通常只需测试；明确标“需代码/决策”的除外。
- **P1**：范围边界重要、但已有模块/后端/组件证据支撑；适合在 P0 之后按链路补同链真实页面或边界。
- **P2**：已有后端/模块等价证据、主要是低频失败分支、测试基础设施成本或产品决策记录；可在主要联调完成后再补。

**建议最先执行的 P0（详见各链行）：**

1. **X-01 跨链权限失效页面联调**（U01/U03/U04/U05/U06；按链子项 U01-06、U03-06、U04-04、U05-07、U06-05）：当前只有 U02 有真实页面移除/降级后的旧页 403/404 与输入保留；U01/U03/U04/U05/U06 仍只有后端授权/部分 API 边界。扩展 `u02-role-permissions.spec.ts` 的同一模式到其余五链，是权限安全最直接的联调缺口。只需新增测试/可能修前端旧页，不改产品范围。
2. **U06-01 成果库真实页面拒绝/取消/归档/政策修改**：真实用户操作目前由 `accepted-library-ui.spec.ts` 的路由 mock + U06 API/后端承担；真实 `accepted-library.spec.ts` 已覆盖登记/申请/批准/下载/元数据修订，但没有在同一真实页面链覆盖拒绝、取消、归档、实际政策范围/渠道修改。优先用真实页面+真实 API 重跑这些表单，避免只凭 mock 宣称 UI 集成；预计测试，若发现真实 UI 偏差再修代码。
3. **U03-01 S05 真实页面不可用时段登记/取消**：`resource-editor.tsx` 已有不可用表单，`resource-scheduling.spec.ts` 仅有 API 登记/取消；U03 统一链与组件 mock 均不能替代真实页面+真实 API 链路。补真实页面场景可验证成员仅本人/管理者权限、时间冲突、取消和预约阻塞。预计测试。
4. **U04-02 S10 视频时间点同项目/链与完整生命周期**：当前 `formal-video.spec.ts` 使用独立 `short_video` 项目；若主控取消独立专项边界，需要用 U05 双边变更在既有 detail_page 项目追加 `short_video` 交付项，再走正式上传/播放/时间点反馈、创作者处理与只读页面；同时核对 `formal-video` 未覆盖的创作者处理/只读生命周期。预计测试为主，若 UI 缺失再补代码。
5. **U04-01 双边项目来源修订的产品决策**：当前确认后的双边项目没有合法来源修订入口；如取消来源冻结边界，需新规格/API/模型/迁移/UI/契约（`docs/acceptance/2026-12-18-U04-source-video-scope.md:68-69` 的选项 B），不是单纯补一条测试。建议主控先决策“保持冻结边界”还是立项实现；在决策前不要把它混入普通回归测试。

> P0-4/P0-5 属于范围/产品决策项；P0-1/P0-2/P0-3 是无需新业务功能的真实联调测试项。若目标仅是验证“当前已实现能力”，建议先做 P0-1/P0-2/P0-3；P0-4/P0-5 应先由主控确认是否要取消原范围边界。

## 2. U01 品牌计划采购

**当前已覆盖（不重复补）**：计划/商品前置、计划项转需求去重、需求/服务两入口、公开申请/邀请/报价/确认/同 payload 重放、需求/服务撤回后的旧入口/旧邀请失效、品牌侧公开需求真实页面创建/保存/发布/下架、申请处理真实页面确认邀请/不采纳、双签终止释放和计划容量回算；模块/后端有 `acceptance-af.spec.ts`、`package-g.spec.ts`、`test_catalog.py`、`test_content_plans.py`、`test_cooperations_concurrency.py`、`test_package_e_termination.py`、`test_package_f_termination_capacity.py`、`brand.spec.ts:527` 等。

| ID | 可执行验收场景 | 现有覆盖 / 缺口 | 建议文件与夹具 | 优先级 | 新增测试/代码 |
|---|---|---|---|---|---|
| U01-01 | 同一公开需求有两位候选人：品牌真实页面筛选/比较候选报价，选择并确认；再验证过期/旧版本/超量/遗漏选项/并发确认冲突和同 payload 重放 | 现有 `package-g.spec.ts`、`u02-creator-operation.spec.ts`、`test_cooperations_concurrency.py` 有模块/后端证据；U01 同链只覆盖基础确认和同 payload 重放 | `tests/e2e/u01-procurement-unified.spec.ts`（`platformFixture`，同 U01 隔离 schema）；复用 package-g 的候选/确认数据构造 | P1 | **2026-12-23 执行完成**：`u01-procurement-unified.spec.ts:478`（第4用例）。真实覆盖：申请页超量原生拦截+后端409、双候选真实申请/邀请/接受/报价、明细合计不符422（申请链无共享选项，409 明细分支须服务咨询链，由 package-g 覆盖）、比较区筛选与浏览器时钟过期标记（服务端不动）、全部陈旧版本确认拒绝（version/brief_version/quote_version/quote_not_current）、过期页确认禁用+真实退改循环、真实选择立项＋同 payload 重放、B 旧邀请 brief_version_conflict→真实撤销→重邀→第二立项满额关需求、confirmation_conflict 重放拒绝。**并发双确认不在此用例**（由 `test_cooperations_concurrency.py` 后端真实并发承担；部分转化会顶掉旧邀请版本，同链顺序双确认与并发语义不同）。见 verification 当日「P1 尾批」 |
| U01-02 | 双边订单全终止零交付后：确认终止最终态、项目/任务归档只读、终止后重新采购/再次分配边界；验证其他订单不受影响 | U01 同链覆盖未履行量释放和计划容量回算；全终止/归档/再采购由 `test_package_e_termination.py`、`test_package_f_termination_capacity.py`、`package-e.spec.ts` 承担 | U01 spec 终止段后新增（现有 `u01:327-411` 附近）；或 `package-e`/`package-f` 同链 | P1/P2 | **2026-12-23 执行完成**：`u01-procurement-unified.spec.ts:752`（第5用例）。真实覆盖：同需求双订单（2+1）满额关公开需求→A 零交付双签真实终止（保留0/释放2）→签名重放幂等（按页面实发 version）→再终止409→制作/任务/收尾/归档/策划全只读（制作类 cooperation_terminated，策划草稿走自身 project_locked）→品牌终止横幅+归档禁用→简报保持 converted、公开需求按**原公开版本**重开（released 条款）→原双方直接重邀 cooperation_exists（confirmed 行仍在开放唯一索引内）→新替补真实申请2→邀请→确认新立项→需求再关→兄弟订单 B 全程可写未终止。见 verification 当日「P1 尾批」 |
| U01-03 | S01—S03 失败分支进入 U01 同链：跨商品 SKU、被引用删除、旧版本提交、无权商品/数量、取消创建简报确认不写入 | 真实表单/取消写入有 `acceptance-af.spec.ts`；失败分支有 `test_catalog.py`/`test_content_plans.py`；未在 U01 同链 | U01 spec 计划/简报前置段；`platformFixture`；无需新业务数据 | P2 | **2026-12-23 执行完成**：`u01-procurement-unified.spec.ts:1010`（第6用例，与 U01-05 同链）。跨商品 SKU 404 `sku_not_found`、无商品 SKU 422 `invalid_input`（schema 层）、真实商品详情页删除被引用 SKU → DELETE 409 且弹窗内映射错误「此规格仍有关联图片或被内容计划引用」→取消后 SKU 仍在→API 复核 `sku_in_use`；内容项旧版本 PATCH 409 `version_conflict`；viewer 写计划项 POST/PATCH 403 `forbidden`；真实计划页创建简报弹窗取消零写入（briefs 0）→确认后跳独立简报详情页且 briefs 1；已关联简报的内容项改数量 409 `plan_item_brief_linked`。见 verification 当日「P2 边界批」 |
| U01-04 | 明确“录入线下沟通报价”归属：若要求进入 U01 公开需求/咨询链，补公开需求下品牌录入/后续报价确认路径；否则记录为品牌内部提案能力（`brand.spec.ts:527`） | 现有为内部提案真实页面 `brand.spec.ts:527` 及 `/briefs/{id}/proposals`；不是 U01 公开需求/咨询链 | `tests/e2e/brand.spec.ts:527` 或 U01 spec；先做产品/范围决策 | P2 | **2026-12-23 决策完成**：记为品牌内部提案能力，不进公开链，零代码；见 `2026-12-23-P0-decisions-U04-U01.md` §3 |
| U01-05 | S04/S06 补充分支进入 U01 同链：服务可选项/旧选项、重复或失效申请/邀请、跨申请人访问/撤回 | `package-g.spec.ts`、`u02-creator-operation.spec.ts`、`acceptance-af.spec.ts` 及后端有模块/后端证据；不在 U01 同链 | U01 spec 服务咨询/申请邀请段（`u01:116-160,280-291` 附近） | P2 | **2026-12-23 执行完成**：`u01-procurement-unified.spec.ts:1010`（第6用例，与 U01-03 同链）。带可选服务（追加细节图 +30元）咨询：同 request_id 重放幂等（总数不变）、改需求重放 409 `marketplace_request_conflict`、幽灵 option key 422 `invalid_input`；重新发布顶版本后旧 published_version 创建咨询/旧咨询邀请均 409 `marketplace_version_conflict` 且不建合作；新版本咨询→邀请→shared_brief.service_source.selected_options 携带选项→重复邀请幂等。公开需求申请：同 payload 重放幂等、改说明重放 409 `marketplace_application_exists`、B 旧 listing 版本申请 409 `marketplace_version_conflict`、超量申请 409 `marketplace_unavailable`；B 撤回 A 的申请 404 `marketplace_not_found`、品牌代撤 403 `forbidden`、真实创作者页撤回（确认弹窗）成功（列表读取，无单条 GET 路由）、旧版本撤回 409 `marketplace_version_conflict`、二次撤回与撤回后邀请均 409 `marketplace_unavailable`；全程零意外立项。见 verification 当日「P2 边界批」 |
| U01-06 | 角色移除/降级后的 U01 旧页：公开需求/计划/合作页刷新或重试时，已移除/降级的品牌/创作者角色得到真实 403/404、旧写不落库、重新登录回退 | 目前仅 U02 有真实页面移除/降级证据；U01 仅有响应式/角色 API 拒绝 | 新 `tests/e2e/role-chain-permissions.spec.ts` 或 U01 spec；`platformFixture`；参见 X-01 | P0（X-01子项） | 测试；若旧页残留则修代码 |

## 3. U02 创作者经营接单

**当前已覆盖**：公开资料/作品/服务真实页面保存/发布/下架、服务咨询真实页面发起、品牌真实邀请、合作邀请真实接受/拒绝、报价修订/提交/退修/真实确认、公开需求申请真实页面、通知页面与移除失效、顺序版本/旧报价/旧需求冲突/重放、品牌三角色移除、创作者 viewer 移除、creator admin 降级、邀请/登录/深链续作、阶段一/二角色生命周期。当前 `u02` 535 行与权限/邀请角色 spec 已在 round-129 通过。

| ID | 可执行验收场景 | 现有覆盖 / 缺口 | 建议文件与夹具 | 优先级 | 新增测试/代码 |
|---|---|---|---|---|---|
| U02-01 | 邀请过期：在可控测试时钟或测试准备中把 invitation 设为过期，真实打开 `/invite#token`，页面显示过期且无接受入口；API 返回过期拒绝且不建成员 | 后端 `test_invitation_decline.py:82-96` 有 expired；当前无合法时间入口，无 U02/邀请 UI 同链过期证据 | `tests/e2e/role-invitation-continuation.spec.ts` 或新 fixture；需沿用真实隔离 schema；可能需要测试时间控制/准备 hook | P2 | **2026-12-23 执行完成**：`role-invitation-continuation.spec.ts:260`（第3用例）。测试准备命令 `expire-invitation <uuid>`（`scripts/isolated-platform-api.py` stdin，仅在一次性隔离 schema 内把 expires_at 置过去；产品无时间 API，服务器时钟不动）+ `f.expireInvitation` 夹具。preview 返回 expired；accept/decline/管理员 revoke 全 410 `invitation_expired`；登出与登录两种真实 `/invite#token` 页均显示过期文案、无接受/拒绝/登录续作入口；邀请列表 status expired；同邮箱重邀退役旧行发新 token，旧 token 仍 410、新 token 真实页面接受建成员。见 verification 当日「P2 边界批」 |
| U02-02 | 两位真实页面同时确认同一有效报价：一个成功、另一个真实 409/冲突，只有一个项目、只生成一个确认；旧版本/撤回后重试不重复立项 | 后端 `test_cooperations_concurrency.py:17-61` 有真实并发；U02 同链覆盖顺序冲突与同 payload 重放，但没有双页面并发 | U02 spec 报价确认段（当前 535 行文件）；或 `package-g.spec.ts` 同类；`platformFixture` | P2 | **2026-12-23 执行完成**：`u02-creator-operation.spec.ts:537`（第2用例）。品牌所有者+管理员两张真实页面各开确认弹窗后 Promise.all 同时点击：**同 payload 双 200 幂等**（产品语义：confirmed 分支先行，见 confirm() 守卫顺序），双方返回同一 project_id、项目总数恰 +1、events 中 confirmed 恰 1 条；确认后改 quote_version 重放 409 `confirmation_conflict` 不重复立项。DB 级真并发（Barrier 同 payload [200,200]、异 payload [200,409]）仍由后端 `test_cooperations_concurrency.py` 承担，页面计时不冒充 DB 并发证据。见 verification 当日「P2 边界批」 |
| U02-03 | U02-S01/S02/S03/S06 同链失败分支：旧资料版本、来源无权/内容受限、服务可选项、超量分配、撤销邀请拒绝 | 后端/模块有 `test_cooperations.py`、`package-g.spec.ts`、`marketplace-creator-ui.spec.ts` 等；不在 U02 同链 | U02 spec 对应 S01/S02/S03/S06 段；真实 API + 必要真实页面 | P2 | **2026-12-23 执行完成**：`u02-creator-operation.spec.ts:537`（第2用例五段）。①旧资料：改需求后旧 brief_version 邀请 409 `brief_version_conflict` 零合作；同简报同创作者重复开放邀请 409 `cooperation_exists` 恰 1 条；draft 简报邀请 409 `brief_not_ready`。②来源受限：共享未附于简报的图片 422 `shared_media_invalid`；创作者读品牌私有简报 404 `workspace_not_found`。③服务可选项：咨询选中 rush 后 shared_brief.service_source.selected_options 携带；引用幽灵 option 保存 409 `quote_line_items_invalid`；仅基础行可保存但真实页面提交 409 弹窗内「请逐项列明咨询选项」，同版本重试仍 `quote_source_items_incomplete`；真实页面删预填行→「引用套餐明细」按服务套餐播种基础 10000+rush 500 两行（合计 10500）→提交→品牌真实页面确认，立项快照 service_source 与 external_quote 均含选中 rush 行。④超量：需求 2 报价 3 确认 409 `allocation_capacity_exceeded` 零项目→真实退改→修订数量 2 报价（按提交后报价版本）确认成功恰 +1 项目。⑤撤销：品牌真实页面撤销→已撤销、shared_brief null；respond/quotes/confirm/revoke 重试全 409 `cooperation_state_conflict`；创作者陈旧页刷新显示已撤销+共享已停止、无接受/保存钮。见 verification 当日「P2 边界批」 |
| U02-04 | U02 专属权限失效旧页：移除/降级后旧合作、公开资料/服务/作品、通知、报价页面真实 403/404 与输入保留 | 当前只覆盖 U02 公开内容/通知/资料/服务的部分移除与降级（`u02-role-permissions.spec.ts`）；其他链未覆盖 | `u02-role-permissions.spec.ts` 可作模式，扩展 U02 剩余页面/角色转换；参见 X-01/X-02 | P1 | **2026-12-23 执行完成**：`u02-role-permissions.spec.ts` 第3用例。降级前打开报价编辑器/作品编辑弹窗/旧版公开档案/合作列表与详情五类旧页并填入内容→API 降级 viewer→陈旧保存全部真实403且输入保留（报价 POST/作品 PATCH 弹窗内报错/档案 PUT）→整页重载后写钮消失只读→移除成员后刷新与 API 全部真实404、作品标题清空；管理员降 viewer 后合作列表/详情刷新仍200只读；所有者数据全程未动。见 verification 当日「P1 尾批」 |
| U02-05 | 邀请过期/撤销/错误邮箱/短畸形 token 的完整 UI 错误路径 | 当前覆盖撤销/错误邮箱/未知合法 UUID；短畸形 token 的页面 422 错误文本仍是已记录的覆盖边界（见 `2026-12-18-role-lifecycle-phase2-review.md:37`） | `role-invitation-continuation.spec.ts` 无效 token 段；真实页面+真实 API | P2 | **2026-12-23 执行完成**：`role-invitation-continuation.spec.ts:260`（第3用例后半）。过短 `short-token` 与超长 300 字符 token：API preview 422 `invalid_input`；登出真实页面显示 `.feedback.error`「填写的内容不符合要求，请检查后重试。」（避开 Next.js 路由播报器的同名 role=alert）、无接受/登录续作入口；页面「重试」按钮真实重发 preview 仍 422 同文案；全程零成员。撤销/错误邮箱/未知 UUID 由既有第2用例（`:209`）承担；过期见 U02-01。原「短畸形 token 422 文本」覆盖边界就此关闭。见 verification 当日「P2 边界批」 |

## 4. U03 团队策划制作

**当前已覆盖**：U03 统一链 API 主链（策划、确认/退回、任务/资源/冲突/改期/交付/验收/移除）、`creative-planning.spec.ts`、`resource-scheduling.spec.ts`、`creator-production.spec.ts` 的模块真实页面、`acceptance-l` 资源补充、来源非法引用 409、角色拒绝、阶段一/二角色。组合证据边界见 U03 范围决策。

| ID | 可执行验收场景 | 现有覆盖 / 缺口 | 建议文件与夹具 | 优先级 | 新增测试/代码 |
|---|---|---|---|---|---|
| U03-01 | S05 真实页面不可用时段：资源本人成员在资源详情真实页面登记不可用、刷新后显示、管理者可查看，取消后页面状态与预约阻塞解除；验证 member/viewer 控件权限 | `resource-editor.tsx` 已有不可用登记/取消表单；`resource-scheduling.spec.ts:56,67` 只有真实 API 登记/取消；`resource-scheduling-ui.spec.ts` 是 mock 契约；U03 同链只有 API | `tests/e2e/resource-scheduling.spec.ts` 或 U03 spec；真实 `creativeFixture`/`platformFixture`，生产页面+真实隔离 API | P0 | 测试；若真实表单与 API 不齐则修代码 |
| U03-02 | U03 同一 projectId 的真实页面主链：策划/分镜编辑确认 → 任务创建/指派 → 资源预约/冲突/改期 → 交付提交/品牌审核；不要跨 fixture 拼接 | U03 统一链主链为 API，模块真实页面分散在 creative-planning/resource-scheduling/creator-production；范围决策明确接受组合证据 | 新 `tests/e2e/u03-real-chain.spec.ts` 或将三个 module fixture 合并；建议复用 `platformFixture` + 相同隔离 schema/project | P1 | 测试（较大；可分阶段） |
| U03-03 | 页面级真实失败/冲突/迟到：真实服务端 409/旧版本/刷新失败、迟到响应不覆盖新状态、旧确认禁用、输入保留；不能只靠 `page.route` 注入 503 | `resource-scheduling.spec.ts:142-153` 有真实 409；`creator-production.spec.ts:136-177` 刷新失败为路由注入 503；`resource/creative-ui` 为 mock；U03 统一链无页面级失败/迟到 | `resource-scheduling.spec.ts`/U03 spec；真实服务端并发/竞态夹具；不要将 mock 契约计为真实 API | P1 | 测试；若迟到保护缺失则修代码 |
| U03-04 | U03 双边项目自身直接来源更新 409、确认后来源冻结、同一链旧草稿/旧任务来源重读 | 来源冻结由 U04 同链与后端 `test_cooperation_changes.py`、U03 后端 stale source 测试承担；U03 同链没有直接 409 | U03 spec 或复用 U04 模式；`platformFixture`；不得新增双边来源修订功能 | P2 | **2026-12-23 执行完成**：`u03-real-chain.spec.ts:524`（第2用例）。双边项目 POST sources 409 `bilateral_change_required`（品牌项目真实页「当前有效资料」区无「纠正项目资料」按钮，前端同源守卫）；策划提交快照冻结：同 request_id 换 body 重放 409 `creative_request_conflict`、新 request_id 旧版本提交 409 `creative_version_conflict`；正式交付建镜像后品牌 acknowledge-sources 409 `external_task_read_only`。内部项目（提案+start-project）链：先挂待审内部变更与 v1 交付→真实页面「纠正项目资料」（取消零写入→确认更新 source_version/term_version 各 +1、历史 2 条）→旧 source_version 核对 409 `source_version_conflict`、旧稿直接验收 409 `source_ack_required`、旧变更批准 409 `change_outdated`（拒绝可过）→真实「核对当前资料」弹窗（必填勾选拦截首次提交、勾选后 200）→旧稿仍拒验收→退回修改→v2 新图交付验收成功、archive_blockers 不含 source_ack_required；双边项目 source_version 全程未动。**边界如实记录**：双边项目合法改源只能走双边变更（bump terms_version 不 bump source_version），故 creative_source_conflict 的「源版本漂移」分支在双边链不可自然触达，由 U04/后端 stale source 测试承担。见 verification 当日「P2 边界批」 |
| U03-05 | 预约后成员移除/降级、任务转交/重分配、排期变更后的通知/看板/项目状态一致性 | `resource-scheduling.spec.ts:108-124` 有成员降级替换；其余按范围决策留全局后续，当前无同一链证据 | `resource-scheduling.spec.ts`/`creator-production.spec.ts`/U03 spec；可能新增同一链场景 | P1 | 测试；若通知/看板未联动需修代码 |
| U03-06 | U03 专属角色权限失效：成员/管理员被移除或降级后旧策划/任务/资源/交付页面真实拒绝，旧页不继续提交 | 当前只有全局阶段一/二与 U02 专属页面；U03 专属权限失效未覆盖 | 参见 X-01；`platformFixture`；U03 真实页面 | P0（X-01子项） | 测试；若旧页残留则修代码 |

## 5. U04 详情页创作返修

**当前已覆盖**：真实编辑/保存、版本比较/载入、HTML/ZIP 导出、任务资料检索、真实正式提交、双向区块批注、处理/解决/重开、双页面真实 409、品牌退回、品牌所有者验收；图片区域/视频/来源冻结按范围限定边界。当前 U04 436 行在 round-129 通过。

| ID | 可执行验收场景 | 现有覆盖 / 缺口 | 建议文件与夹具 | 优先级 | 新增测试/代码 |
|---|---|---|---|---|---|
| U04-01 | 双边项目来源修订产品路径：若主控取消来源冻结，需定义来源修订双边提案/双签、`source_version` 递增、旧草稿/旧提交/旧任务重检与只读规则；验收“来源错误可合法修正且旧引用失效” | 当前 `u04:95-99` 只证明直接更新 409；`test_cooperation_changes.py:64-100` 证明双边变更不改来源；`2026-12-18-U04-source-video-scope.md:68-69` 指出无合法出口，选项 B 需新规格/API/模型/迁移/UI/契约 | 新规格 + U04/U05/API/模型/前端测试；不是现有单一 spec 可完成；先由主控决定是否立项 | P0（决策/代码） | **2026-12-23 决策完成：选 A**，来源冻结确认为产品边界，不立项选项 B，零代码；关闭口径用组合证据（直接更新 409＋来源历史冻结＋内部项目机制＋双边变更不改来源）；见 `2026-12-23-P0-decisions-U04-U01.md` §1 |
| U04-02 | S10 视频时间点同项目/链：在既有 detail_page 项目用 U05 双边变更追加 `short_video` 交付项，新建任务/第二提交，真实上传/播放/Range/时间点反馈，并验证创作者处理/解决与只读页面 | `formal-video.spec.ts:7-61` 使用独立 short_video 项目且未覆盖创作者处理/只读全生命周期；U04 主链无视频；`2026-12-18-U04-source-video-scope.md:133-149` 说明需 U05 变更且视频/图片目标切换限制 | U04/U05 合并场景或 `formal-video.spec.ts` 扩展；需要 MP4 夹具（现有 Python/PyAV）；跨 U05 变更 | P0 | **2026-12-23 决策完成：不并入同项目链**，视频保持独立 S10 专项；补全生命周期转 U04-05 执行；见 `2026-12-23-P0-decisions-U04-U01.md` §2 |
| U04-03 | 图片区域反馈进入 U04 链：同一 detail_page 正式提交创建区块+图片区域批注，真实选区/百分比/确认/对侧处理/只读/刷新后不漂移 | `submission-feedback.spec.ts:79-105,107-144` 有真实页面模块证据；U04 同链只做区块；`2026-12-18-U04-source-video-scope.md:75-119` 确认可同提交承载，建议约 25 行 | U04 spec 当前批注段后（`:245-338` 附近按评论限定 `li.sf-item`，避免按钮 strict mode 冲突） | P1 | 测试 |
| U04-04 | U04 专属旧页权限失效：移除/降级创作者成员/只读或品牌成员后，旧编辑器/导出/提交/批注页面真实拒绝，未提交草稿/输入保留策略明确 | U02 模式可复用；U04 同链只有成员/只读提交 403，没有移除/降级后旧页；阶段一/二为全局证据 | 参见 X-01；`platformFixture`；U04 页面+真实 API | P0（X-01子项） | 测试；若旧页残留则修代码 |
| U04-05 | 若主控保留视频独立专项而非并入同链：在 `formal-video.spec.ts` 补创作者处理/解决/只读页面与完整生命周期，明确它仍不是 U04 主链 | 当前独立专项只验证品牌创建、播放/时间点、取消；未覆盖创作者处理/只读全生命周期 | `formal-video.spec.ts`；真实 `platformFixture` 和既有 MP4 夹具 | P1 | **2026-12-23 执行完成**（主控选独立专项＋补全生命周期）：`formal-video.spec.ts` 扩展为完整生命周期——品牌批注（取消零写入）→创作者真实处理（说明必填/取消零写入）→创作者可自著时间点意见→创作者不能解决品牌批注（403）→品牌真实解决→双侧 viewer 只读+API 403→验收后 feedback_locked 双侧锁定+迟到上传/提交拒绝→数量2边界：验收1条收尾禁用（交付数量尚未验收齐全+API project_incomplete）、复用已验收视频 video_proof_reused、真实第二条视频验收齐全→收尾开放→双侧收尾→只读。仍非 U04 主链。见 verification 当日「P1 尾批」 |
| U04-06 | U04-S03（生成/人工采用）模型分支 | 当前 `S00-15` 为 planned，RAG/Q 暂停；不属于本轮人工路径联调 | 不应列入当前联调测试；未来需模型/证据/失败继续人工规格 | 暂停/不排期 | 不在本轮（RAG暂停） |

## 6. U05 合作变更与费用

**当前已覆盖**：双边变更/双确认/拒绝、项目条款更新、预算/收支/部分收付/凭据/作废/CSV、私密争议、双边终止、双方项目自身成功收尾/归档及归档后写入拒绝、角色拒绝；U05 409 行、模块 `finance`/`finance-evidence`/`bilateral-changes`/`cooperation-disputes`/`package-e`/`acceptance-k` 在 round-129 通过。

| ID | 可执行验收场景 | 现有覆盖 / 缺口 | 建议文件与夹具 | 优先级 | 新增测试/代码 |
|---|---|---|---|---|---|
| U05-01 | U05-S01 英文版变更进入 U05 同链：按 `acceptance-k-20261117` 的英文版详情页新增场景，在 U05 中走 request/双确认/条款更新/进入财务/项目验收 | 英文版由 `acceptance-k-20261117.spec.ts:52-57` 承载；U05 同链是 additional image 变更；范围决策接受模块等价 | U05 spec 变更段（`:105-134` 附近）；`platformFixture`；复用 K 的英文版交付项数据 | P1 | 测试 |
| U05-02 | U05-S02 新范围任务关联进入 U05 同链：变更生效后在真实项目按新增交付项建任务、提交、品牌验收，并验证任务不反向改变条款 | `bilateral-changes.spec.ts:73-84` 有真实页面模块证据；`test_cooperation_changes.py` 有任务/进度/期限边界；U05 同链只验证条款更新 | U05 spec 变更段后（或 U05+creator-production 组合）；真实页面+API | P1 | 测试 |
| U05-03 | 终止完整阻断/旧确认/终止后写入进入 U05 同链：待审提交、待确认变更、活动预约分别阻断；重复提议幂等、撤回、旧版本/条款变化后签名失效；终止后变更/任务/提交/验收/归档写入只读 | `test_package_e_termination.py:94-226`、`package-e.spec.ts` 覆盖后端/模块真实页面；U05 同链只覆盖待确认变更阻断和终止后争议只读 | U05 spec 终止段（`:112-116,231-257` 附近）新增；`platformFixture`；可复用 package-e 夹具 | P1 | 测试；若后端/UI 联动缺口则修代码 |
| U05-04 | U05 两端全部财务真实表单：品牌端/创作者端在真实台账页创建预算/事项、部分付款、修改冲突、凭据上传、作废、CSV，并断言行级版本/权限/输入保留 | `finance.spec.ts:50-75`（创作者端 UI）与 `finance-evidence.spec.ts:25-49,68-89`（品牌端商业变更记账/凭据 UI）已覆盖模块真实页面；U05 同链只有台账页标题/成员拒绝与 API | U05 spec 财务段或 `finance`/`finance-evidence`；真实 API，不把 `finance-ui` mock 当真实联调 | P1 | 测试 |
| U05-05 | 争议完整生命周期真实页面进入 U05 同链：发起→追加→解决→重新打开→再解决、分页、跨方只读、终止后只读 | `cooperation-disputes.spec.ts:5-118` 有真实页面完整模块证据；U05 同链覆盖发起/追加/解决/终止后争议只读；未覆盖重新打开/全页面 | U05 spec 或 `cooperation-disputes.spec.ts` 扩展；真实 `platformFixture` | P1 | 测试 |
| U05-06 | 变更差额事项的凭据组合：在已生效双边变更形成的应付/应收条目上登记收付、凭据、作废并验证私账隔离/下载 | 当前 U05 同链凭据挂在手工事项（`:88-103`）；范围决策接受通用凭据路径为等价边界，未单独断言 | U05 spec 财务段；或 `finance-evidence.spec.ts` 新增同一变更条目场景 | P2 | **2026-12-23 执行完成**：`u05-full-chain.spec.ts` 财务段后新增 U05-06 段（终止前插入，双方管理员仍有效）。同一已生效 English detail page 变更在品牌台账真实「商业变更」页记账（取消零写入→确认变更记账 201，payable 3000）；同 payload 重放幂等（事项数不变）、换 request_id 重复挂钩 409 `finance_source_conflict`；创作者台账不含品牌事项（私账隔离，与既有反向断言成对）；真实「登记付款」20元分次收付（settled 2000/remaining 1000）→真实凭据上传（图片解码可见、列表 1 份、content 下载 200）→对方管理员读凭据列表 404 `finance_not_found`→真实「作废收付」（余额恢复 0/3000）→作废后新凭据上传 409 `finance_locked`、重复作废 409 `finance_locked`、既有凭据仍可下载 200；页面作废后凭据表单消失、历史行含已作废。创作者侧应收组合由既有段承担（记账+收款+CSV）。无需修产品代码。见 verification 当日「P2 边界批」 |
| U05-07 | U05 专属权限失效：移除/降级后旧变更/财务/争议/终止页真实拒绝、私账清空、写请求不落库 | 当前只有 U02 页面级；U05 角色拒绝是 API；阶段一/二为全局证据 | 参见 X-01；`platformFixture`；U05 真实页面 | P0（X-01子项） | 测试；若旧页残留则修代码 |

## 7. U06 成果复用与新计划

**当前已覆盖**：U06 同链登记/来源失效/复用/批准/下载/范围/版本冲突/归档/成员移除/重新登记；`accepted-library.spec.ts` 真实页面登记/成员申请/品牌批准/只读下载/元数据-only 修订；`acceptance-n-20261117.spec.ts` 真实浏览器登记/筛选/申请/批准/下载/政策变化/目标；`test_accepted_library.py` 59 项后端；`accepted-library-ui.spec.ts` 48 项组件 mock。当前 415 行 U06 在 round-129 通过。

| ID | 可执行验收场景 | 现有覆盖 / 缺口 | 建议文件与夹具 | 优先级 | 新增测试/代码 |
|---|---|---|---|---|---|
| U06-01 | 真实页面拒绝/取消/归档/政策修改：品牌管理员在真实成果库页拒绝复用、成员取消本人申请、管理员归档、修订使用范围/渠道；验证真实 API 状态、拒绝/取消/归档后下载 409、旧页错误与输入保留 | 真实页面 `accepted-library.spec.ts` 已覆盖登记/申请/批准/下载/丢失响应/元数据-only；拒绝/取消/归档/完整政策修改由 `accepted-library-ui.spec.ts:59,83` route mock + 后端承担；U06 同链未全页面覆盖 | `tests/e2e/accepted-library.spec.ts` 真实 `sourceFixture`/`platformFixture` 扩展；不使用 route mock；也可把相关步骤并入 U06 同链 | P0 | 测试；若真实 UI/后端不一致则修代码 |
| U06-02 | 创作者 viewer/owner 下载/导出：创作者所有者/只读成员在真实成果库页对已批准复用下载受控 ZIP、导出有权记录，验证 viewer 无写/无未批准下载 | 范围决策明确“创作者 viewer 下载/导出无直接后端正向断言”；`accepted-library-ui.spec.ts:60` N25 是 viewer 下载 mock；真实页面仅品牌端 | U06 spec 或 `accepted-library.spec.ts`；真实 viewer 用户与真实 API；不把 N25 mock 当真实联调 | P1 | 测试；若后端正向能力缺口需修代码 |
| U06-03 | U06-S01 上游验收进入同链：源提交的退回/重提/旧版/重复审阅失败在真实页面链中验证后再登记成果，确认 U06 不冒充上游品牌验收 UI | U06 同链 `:76-96` 已验证已验收提交登记；上游审阅失败/重提由 H/U04/后端承担；范围决策接受等价 | U06/U04/H 组合或 `u06` 扩展；`platformFixture`；需要完整上游项目数据 | P1/P2 | 测试 |
| U06-04 | 来源失效后拒绝/重放/损坏源 409 的次级分支：新复用/待审批批准拒绝重放、损坏源 409、来源撤权后旧复用下载、归档旧批准下载 | U06 同链覆盖真实删源后的预览/旧批准 503、新复用/待审批 503、重新登记 503；后端 `test_accepted_library.py` 59 项；范围决策仍保留拒绝/重放/损坏源 409 的代码复核边界 | U06 spec/后端测试；`test_accepted_library.py` 扩展或真实 API 场景 | P2 | **2026-12-23 执行完成**：`u06-accepted-library.spec.ts` 删源段前插入损坏源段（同尺寸零字节覆写正式媒体文件，非 mock）。预览 409 `library_resource_invalid`；新复用 409 同码零记录；待审批批准 409 同码且记录保持 pending；旧批准下载 409 同码。还原真实字节后**同一批准请求成功**（证明 409 来自字节而非状态）且下载 200；批准重放：旧 version 409 `library_version_conflict`、当前 version 409 `library_locked`；再归档后新待审批批准 409 `library_locked`（字节完好），恢复后保持 pending 交既有删源段验证 503 批准拒绝/新复用 503/取消。来源撤权后旧复用 404 与归档旧批准下载 200 由既有用例段承担（`:286-297`、`:277-278`）。损坏源保护已存在（resources() 尺寸/PIL/manifest 校验），无需修产品代码。见 verification 当日「P2 边界批」 |
| U06-05 | U06 专属权限失效：移除/降级后旧成果目录/复用详情/申请/批准/下载页面真实 403/404，旧批准下载/旧输入不泄露 | U06 同链覆盖品牌/创作者成员移除 404、只读仍可读；未覆盖管理员降级/只读成员移除、旧页行为 | 参见 X-01；`platformFixture`；U06 真实页面 | P0（X-01子项） | 测试；若旧页残留则修代码 |

## 8. 跨链与全局联调项（不改变角色计数）

| ID | 可执行验收场景 | 现有覆盖 / 缺口 | 建议文件与夹具 | 优先级 | 新增测试/代码 |
|---|---|---|---|---|---|
| X-01 | 跨链权限失效页面：对 U01（市场/计划/合作）、U03（策划/任务/资源/交付）、U04（编辑器/批注/导出）、U05（财务/变更/争议/终止）、U06（成果库/复用/申请）分别移除/降级已打开旧页账号，刷新/重试/写请求必须真实 403/404，旧数据清空或只读、输入保留符合确认规则；重新登录落点与多工作区回退 | 目前只有 `u02-role-permissions.spec.ts`（品牌 admin/member/viewer 移除、creator viewer 移除/admin 降级）有页面级证据；U01/U03/U04/U05/U06 主要只有后端授权或 API 拒绝 | 新 `tests/e2e/role-chain-permissions.spec.ts`（`platformFixture`；每链新隔离 schema）或分别扩展各 U spec；复用 `u02-role-permissions.spec.ts` 的真实页面→移除/降级→陈旧 403/404→reload→re-login 结构 | P0 | 测试；若发现旧页残留/越权则修代码 |
| X-02 | 完整角色转换矩阵：品牌 admin→member/viewer、member→viewer、creator member→viewer、viewer→member、owner 任命/移除管理员、混合品牌/创作者工作区、工作区记忆后角色变化 | `role-workspace-lifecycle.spec.ts`、`role-invitation-continuation.spec.ts`、`u02-role-permissions.spec.ts` 只覆盖部分；独立阶段二复核已列全局缺口 | `tests/e2e/role-workspace-lifecycle.spec.ts` 扩展或新 `role-conversion-matrix.spec.ts`；`platformFixture`；不得把 owner 结构性不可移除写成移除通过 | P1 | 测试；若 UI/后端不一致则修代码 |
| X-03 | 角色级加载/失败/冲突/重放与完整目标操作：每角色逐项绑定目标矩阵，覆盖各 U 链的真实页面/真实 API、失败/并发/重放、平台管理员独立流程 | **2026-12-23 执行完成（证据绑定部分）**：41 行 × 9 角色逐行绑定见 `2026-12-23-X03-role-target-matrix.md`；新增 `tests/e2e/x03-account-surface.spec.ts`（:40 八角色个人资料真实保存+422 留形+工作区设置写边界；:103 平台管理员个人资料/客户工作区 404；:138 逐角色真实退出弹窗/所有者双拒绝），10/10 通过（x03-surface-third.log）。零产品代码改动。角色计数仍 0/4、0/4、0/1：八角色五条件证据齐备但**计数上调须独立复核**；平台管理员改记**阻塞**（首次公共授权/发布前审核/安全日志三项主控决策暂缓） | **2026-12-24 首轮独立复核拒绝上调**（`2026-12-23-X03-independent-review.md`，30+ 格抽查）：行 15/16 admin/member 创建半边＋viewer 拒绝、行 7 创作者正向退出、行 35 创作者成员导出四处硬缺口＋行 1 命名偏差待决策＋台账两处表述瑕疵。同日补 `tests/e2e/x03-review-gaps.spec.ts`（5/5，x03-gaps-third.log）关闭 A/B/C/E，更正台账，行 1 命名登记为待主控确认口径项（角色权限与进度 §2）。**2026-12-24 第二次独立复核完成**（`2026-12-24-X03-second-review.md`）：A/B/C/E 关闭逐条 CONFIRMED、无新增硬缺口，仍拒绝上调——剩余实质阻断只有行 1 命名待主控裁决（阻断六角色条件 B）；品牌成员/品牌只读五条件全部成立，可由主控依复核放行。**2026-12-24 主控裁决「认可现名修矩阵」**：矩阵行 1 已按实现名修订（实现零改动），命名阻断解除。**2026-12-24 第三次独立复核放行全部八团队角色**（`2026-12-24-X03-third-review.md`）：计数上调为品牌端 4/4、创作者端 4/4、平台管理端 0/1（阻塞），基准 §5 已同步。X-03 团队角色部分完成；剩余：平台管理员三项决策翻转 | P1/P2 | 测试已补；未发现产品功能缺陷（四处为证据缺口非实现缺口） |
| X-04 | 生产部署/备份/性能/安全审计 | 不在 U 链功能 backlog；当前完整栈 c597 为离线 `-SkipPull` 路径，`releaseReady` 仍 false；生产公网部署、备份恢复、性能容量和完整安全审计未验收 | 独立 R/发布基础设施任务；不由 U 链测试替代 | P2（非本轮U链） | 需独立工程/测试/部署工作 |

## 9. 建议执行批次

1. **P0 第一批（真实联调，测试为主）**：X-01 跨链权限失效页面；U06-01 真实页面拒绝/取消/归档/政策修改；U03-01 S05 真实页面不可用登记/取消。任务均使用现有 `platformFixture`/真实页面，不引入 route mock；若失败，按真实页面行为修前端/接口，不改角色计数或关闭状态。
   **2026-12-23 执行完成**：X-01 → 新 `tests/e2e/role-chain-permissions.spec.ts`（5 用例，U01/U03/U04/U05/U06 各一，5/5 通过，`x01-final.log`）；U06-01 → 新 `tests/e2e/u06-library-actions.spec.ts`（2 用例：拒绝/取消+陈旧冲突；归档/恢复/政策修改+重新申请，2/2 通过，`u06-final.log`）；U03-01 → 新 `tests/e2e/u03-unavailability-pages.spec.ts`（1 用例九段，1/1 通过，`u03a-third.log`）。合并回归 22/22（`p0-batch1-regression.log`，含 accepted-library、resource-scheduling、u02-role-permissions、u06-accepted-library）。唯一产品改动为成果库四个表单下拉补 `aria-label`（可访问性，行为不变）；其余为测试自身修正，未发现产品行为缺陷。未覆盖边界与详细记录见 docs/verification.md 当日「P0 第一批真实联调」；角色计数不变。U01-06/U03-06/U04-04/U05-07/U06-05 子项由 X-01 一并覆盖；X-02 完整转换矩阵仍留 P1。
2. **P0 决策（主控先定，不混入普通回归）**：U04-01 双边来源修订（选项 B 是否立项）；U04-02 S10 视频是否并入同项目/链（如需，走 U05 双边变更追加 `short_video`）。决策结果写入范围决策/后续关闭记录；不决策前保持 U04 现有范围限定边界。
   **2026-12-23 决策完成**（`2026-12-23-P0-decisions-U04-U01.md`）：U04-01 选 A——来源冻结确认为产品边界，不立项选项 B，零代码；U04-02 视频保持独立 S10 专项不并入主链，补全生命周期转为 U04-05 明确执行项（P1 测试，尚未执行）；顺带 U01-04 记为品牌内部提案能力，不进公开链。三项均不改变链/角色计数。
3. **P1 第二批（真实页面补强）**：U04-03 图片区域同链、U05-01/02/03/04/05 同链页面/后端边界、U06-02/03 创作者下载/上游验收、U03-02/03/05 真实页面主链与失败/冲突、X-02 角色转换矩阵、各链专属权限失效（若 X-01 未一次覆盖）。
   **2026-12-23 执行完成**：U04-03 → 扩展 `tests/e2e/u04-detail-page-revision.spec.ts:339-432`（图片区域批注同链段，1/1 通过，`u0403-second.log`）；U05-01..05 → 新 `tests/e2e/u05-full-chain.spec.ts`（单用例七段：变更双确认/新范围验收/终止阻塞与签名失效全流程/双侧财务表单含真实并发冲突/争议重开分页，1/1 通过，`u05f-seventh.log`）；U06-02/03 → 新 `tests/e2e/u06-creator-download.spec.ts`（上游退回重提与陈旧审核拒绝→仅验收版可登记→所有者与 viewer 真实页面下载+viewer 后端正向，1/1 通过，`u06c-first.log`；无记录导出功能为既定边界）；U03-02/03/05 → 新 `tests/e2e/u03-real-chain.spec.ts`（同一 projectId 十段主链：策划/任务/预约/真实 409 与迟到守卫/降级交接/交付验收/归档品牌写失败与草稿保留/双边收尾，1/1 通过，`u03r-eleventh.log`）；X-02 → 新 `tests/e2e/role-conversion-matrix.spec.ts`（3 用例：所有者矩阵含 viewer→admin 任命、管理员操作者与越权拒绝、工作区记忆跨角色变化含混合工作区，3/3 通过，`x02-third.log`；owner 结构性不可移除仍由 role-workspace-lifecycle 覆盖，未计为移除通过）。合并回归 28/28（`p1-batch2-regression2.log`，14 个 spec 文件；首轮唯一失败为 U05 财务确认竞态，测试侧修复后全绿）。唯一产品改动为 `api.ts` 补 `termination_active_bookings` 中文提示（1 行，规则不变）；其余为测试自身修正，未发现产品行为缺陷。各链专属权限失效已由 P0 批 X-01 覆盖，本批未重复。未覆盖边界与详细记录见 docs/verification.md 当日「P1 第二批真实页面补强」；角色计数不变。U04-01/U04-02 仍留主控决策。
4. **P2 第三批（边界/低频失败分支）**：U02-01/02/03/05 邀请过期/并发/失败分支、U01-01/02/03/04/05 报价/终止/计划/线下/补充分支、U03-04/06、U04-04/05 条件项、U05-06、U06-04、X-03 完整角色目标矩阵、X-04 独立发布基础设施。
   **2026-12-23 P1 尾批先行完成四项**：U04-05（formal-video 完整生命周期）、U02-04（U02 剩余页面权限失效）、U01-01（双候选比较/选择/陈旧冲突）、U01-02（零交付全终止/再采购边界）——各行已标注执行结果与真实边界；U01-04 已于同日决策关闭。本批无产品代码改动（调试修正均为测试自身）；并发双确认仍由后端 `test_cooperations_concurrency.py` 承担，未折算为同链页面证据。其余 P2 项未动。见 verification 当日「P1 尾批」。
   **2026-12-23 P2 边界批执行完成九项**：U02-01/05（邀请过期真实页+全部畸形 token 路径，新增测试准备命令 `expire-invitation`，仅隔离 schema）、U02-02（双真实页面并发确认：同 payload 双 200 幂等+单项目单事件+异 payload confirmation_conflict；DB 真并发仍由后端套件承担）、U02-03（五段失败分支）、U01-03/05（计划/目录/简报取消/服务咨询/申请撤回边界，同链第 6 用例）、U03-04（双边直接改源 409+策划快照冻结+内部项目陈旧核对/过期变更/真实核对弹窗）、U05-06（变更差额条目收付+凭据+作废+私账隔离组合，插入 U05 全链）、U06-04（同尺寸损坏源 409 全家桶+决定重放/归档锁定，插入 U06 链删源段前并还原字节）。U03-06/U04-04 已由 P0 批 X-01 覆盖（§9 第 1 条批次注记）；U01-04/U04-01/U04-02 已决策关闭；U04-05 已由 P1 尾批完成。合并回归 16/16（`p2-batch-regression.log`，6 个 spec 文件）。**本批零产品代码改动**（`scripts/isolated-platform-api.py` 的 expire-invitation 为测试夹具命令，非产品功能）；X-03 见下条与 `2026-12-23-X03-role-target-matrix.md`；X-04 独立发布基础设施不在本轮。见 verification 当日「P2 边界批」。
5. **验收记录要求**：每个场景绑定真实隔离上下文、测试文件/行号、执行命令与日志、实际结果和未覆盖边界；不得把 mock 组件、后端单测、模块真实页面和同链真实页面混称为同一级证据；不得把新增测试自动折算成角色或无限定链 `verified`。

## 10. 当前已覆盖、无需重复补测的部分

- 六链的 `u01…u06` 统一用例、模块真实页面专项、阶段一/二角色证据均在 round-129 当前 891 全量中通过；`2026-12-21-U01-U06-closure-consolidation.md` 已确认六链范围限定关闭。
- 六链的关闭范围决策与复核报告均已登记在 `docs/acceptance/2026-12-18-U02-formal-closure-*`、`docs/acceptance/2026-12-19-U01/U03/U04/U05/U06-formal-closure-*`；本次只把“若未来取消边界”的项目展开为 backlog，不要求重跑已通过的 891，除非新增/修改测试。
- 当前 A 门禁已绑定 `0defe2f7...`；B—M 门禁已按 2026-12-21 复核接受；GHI 的 Next 16.5.2/生产构建/c597 事实已在 GHI 复核记录中，不因本 backlog 重新改门禁。
- RAG/Q 仍暂停；U04-S03 生成/人工采用不在本 backlog 的当前验收批次，不能以 U 链联调替代模型/RAG 规格与验证。

## 11. 基线证据索引

- 当前全量：`.runtime/long-task/round-129/full-e2e-current.log`（891 项，887 通过/0 失败/4 跳过，39.3 分钟）；U01—U06 通过记录：日志第 907—909、910、913、914、915、916 行；G/H/I 模块用例第 568、575、578、579 行。
- 关闭/范围决策：`docs/acceptance/2026-12-18-U02-formal-closure-review.md`、`docs/acceptance/2026-12-19-U01-formal-closure-review.md`、`docs/acceptance/2026-12-19-U03-formal-closure-review.md`、`docs/acceptance/2026-12-19-U04-formal-closure-review.md`、`docs/acceptance/2026-12-19-U05-formal-closure-review.md`、`docs/acceptance/2026-12-19-U06-formal-closure-review.md` 及对应 `*-scope-decision.md`。
- 收尾审计：`docs/acceptance/2026-12-21-U01-U06-closure-consolidation.md`（113 行）；当前 A 门禁 `docs/acceptance/A-design-gate.json`（source hash `0defe2f7...`）。
- 关键源/测试文件：`tests/e2e/u01-procurement-unified.spec.ts`（476 行，SHA-256 `e561e50aac7a6e39cc8732f00db30ce62a22b49b3166f8af84e6e5bebb85ec24`）、`u02-creator-operation.spec.ts`（535 行，`3cd7f0fe...`）、`u03-team-production.spec.ts`（278 行，`3bc31d7f...`）、`u04-detail-page-revision.spec.ts`（436 行，`49f422cf...`）、`u05-change-finance.spec.ts`（409 行，`e041361a...`）、`u06-accepted-library.spec.ts`（415 行，`ed0dd2d6...`）。
- 当前角色计数：品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）。

**审计结论：U01—U06 仍按现有范围决策保持“范围限定正式整链关闭”；本 backlog 不重新打开 U 链，也不上调计数。下一批优先建议为 X-01 跨链权限失效、U06-01 真实页面拒绝/取消/归档/政策修改、U03-01 真实页面不可用登记/取消；U04 来源修订与 S10 视频同链先由主控作产品/范围决策，再决定是否进入代码/测试批次。**
