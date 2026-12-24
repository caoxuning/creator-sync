# X-03 第二次独立复核：缺口关闭核对与计数裁决（2026-12-24）

## 0. 复核结论

- 本文件为第二次独立只读对抗性复核，只新建本文件；未修改任何测试、业务代码、角色计数或既有文档；未提交、未推送、未切换分支；未运行任何写业务库的命令，未重跑测试（以日志＋代码核对为准）。复核时仓库 HEAD 为 `700faa75ec6b360f7428942d27410d7c7014917e`（feat/module-01），工作树仅有先前已存在的 `apps/web/next-env.d.ts` 改动，与本轮无关。
- **A/B/C/E 四项缺口关闭全部 CONFIRMED**：`tests/e2e/x03-review-gaps.spec.ts` 的 5 个用例经逐行对抗核对为真实页面级证据（真实隔离 API＋PostgreSQL schema＋真实浏览器），断言与产品代码授权逻辑逐一相符，零写取消、viewer 页面＋API 双拒绝、创作者 kind:'creator' 退出、成员真实下载断言全部货真价实（§2）。
- **D（行 1 首页命名）登记诚实，但未关闭**：不擅改矩阵、不改实现、明确「待主控确认」、创作者只读缺专属「创作概览」命名如实列出，四处文档口径一致（§3）。**本复核的明确立场：命名待决阻断 §4 第 2 条「首页、导航、可见操作符合矩阵」的成立**——该条要求符合矩阵本身，而矩阵目标名（品牌管理台/创作管理台/我的制作任务/创作概览）与实现名（工作台/我的工作/团队协作/品牌概览）不一致且偏差未经主控批准；「已批准 UX 文案」是历史事实陈述，不是对本矩阵行 1 的偏差裁决。凡受命名偏差影响的角色（八角色中除品牌成员、品牌只读外的六个）在条件 B 上不能记 ✅。
- **裁决：拒绝本轮上调任何角色计数。固定计数维持 品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）**。八团队角色维持「进行中」，平台管理员维持「阻塞」（三项主控暂缓决策记录正确，§6）。
- 台账本轮更正（u01 归属、按段标级、行 35 后端断言转述）经抽查与真实测试文件一致（§4）；两份日志存在且结果与声称一致（§5）；verification.md、功能说明、catalog 与契约测试四方一致（§5）。
- 与首轮不同：本轮**没有发现新的角色级证据硬缺口**。剩余阻断项只有两类：行 1 命名待主控裁决（影响六角色）＋§4 要求的独立复核放行程序本身（本文件即第二轮复核，放行须以命名裁决为前置）。另有一处新发现的台账措辞不准（verification.md「四版本草稿」，实为一个含四类区块的草稿＋一次冻结版本，§4.3），须更正但不构成造假、不单独构成拒绝。

## 1. 复核范围与方法

按主控指令逐项核对：①首轮复核全文（`2026-12-23-X03-independent-review.md`，拒绝理由 A—E＋最小工作清单①—⑥）；②缺口 spec 全文对照产品代码（后端 `brand_briefs.py`/`workspaces.py`/`detail_pages.py` 服务与路由、前端 partners/briefs/workspace-settings/detail-page 组件）；③D 登记诚实性；④台账更正抽查（u01/brand.spec/test_reporting）；⑤日志与文档四方一致性；⑥裁决。

真实性基线：`tests/e2e/helpers/platform-api.ts:28-33` 将浏览器 `**/api/v1/**` 请求路由到真实隔离 API（`route.fetch` 转发，非合成响应），fixture 启动 `scripts/isolated-platform-api.py` 独立 PG schema（:10-25）；`f.json` 为 fixture 内真实 API 调用。缺口 spec 的「真实页面」断言均经 `loginViaUi`（spec:15-26，真实登出→真实登录表单）进入真实页面，写操作以 `page.waitForResponse` 捕获真实网络响应并断言状态码，非仅 API。

## 2. A/B/C/E 逐项核对（对照产品代码）

### 2.1 缺口 A（行 16 提案）——CONFIRMED

- **正向（admin/member）**：`x03-review-gaps.spec.ts:37-90` 对 admin、member 各生成一用例（:38 同一 test 体内 for 循环，日志 [1/5][2/5] 两条）。操作者经真实邀请加入（:9-14 invite 走真实 invitations POST＋accept）、真实登录落点断言（:49，member→/work、admin→/overview）；简报由 owner 以 fixture API 建为内部 ready（:69-70，属测试准备，不算角色证据）；随后**操作者本人**在真实简报详情页点「录入报价」（:72）、真实弹窗选合作方/填金额/数量/交期（:74-77）、`waitForResponse` 捕获 `POST .../proposals` 断言 **201**（:78-81）、金额分单位核对 `amount_minor===200000`（:84）、owner 侧列表复核记录存在（:85-86）。
- **产品代码核实**：路由 `apps/api/app/routes/brand.py:99-101` → 服务 `apps/api/app/services/brand_briefs.py:156-157 create_proposal → authorize(write=True)`；`brand_common.py:10-18 authorize`：viewer 403 forbidden，owner/admin/member 放行——与矩阵行 16（owner/admin/member ✅、viewer —）一致。前端按钮真实存在：`apps/web/src/components/brand-workflow/briefs.tsx:833-840`（`procurement` 为真时渲染「录入报价」），`procurement = briefCapabilities(brief, writable).procure`（briefs.tsx:606-609），`writable = canWrite && ...`（:606），`canWrite: workspace.role !== "viewer"`（shared.tsx:53），`domain.ts:48 procure: writable && status==='ready' && unallocated_quantity>0`——admin/member 在 ready 简报上确有该按钮，viewer 无。弹窗字段标签（合作方/报价金额（元）/承接数量（张）/报价交付日期/保存报价）与 briefs.tsx:1154-1185 逐字一致。
- **viewer 拒绝（页面＋API 双证）**：spec:92-122——真实登录落 /overview（:106）；简报页标题可见但「录入报价」按钮 `toHaveCount(0)`（:113-114）；API `POST proposals` 断言 **403 forbidden**（:118）；**零写核对**：owner 侧 proposals 列表 `items.length===0`（:120），非仅看响应码。
- 首轮 A 的三个子项（admin/member 正向、viewer 拒绝、归属错误）全部闭合；归属更正见 §4.1。

### 2.2 缺口 B（行 15 合作方创建半边）——CONFIRMED

- **正向**：同一 admin/member 用例（spec:52-65）：真实合作方页点「新建合作方」→真实表单（名称/类型/擅长领域）→`waitForResponse` 捕获 `POST .../brand/partners` **201**（:58-61）→页面可见新纪录（:63）→owner 侧列表含该 id（:65，记录确归本工作区）。
- **产品代码核实**：`routes/brand.py:56-58` → `services/brand_briefs.py:18-19 create_partner → authorize(write=True)`（admin/member 放行、viewer 403）。前端 `components/brand-workflow/partners.tsx:95-96`：`addLabel="新建合作方"`、`onAdd={canWrite ? ... : undefined}`（viewer 无创建钮）；「保存合作方」标签 :227。
- **viewer 双证**：spec:108-110 合作方页「只读访问」提示可见（对应 partners.tsx:112）＋「新建合作方」`toHaveCount(0)`；:117 API POST partners **403 forbidden**；:119 owner 侧 partners 列表仍为 1 条（零意外记录）。
- 首轮 B 所指「编辑备注半边已成立、创建半边缺」的创建半边已补，且等级为真实页面级，高于最低要求。

### 2.3 缺口 C（行 7 创作者三非所有者角色正向退出）——CONFIRMED

- spec:128-166：工作区以 **kind:'creator'** 创建（:133，非品牌折算）；admin/member/viewer 三角色逐一（:135 循环）真实登录（落点 :138 与 workspace-entry.ts:31-33 的 member→/work、其余→/overview 一致）→真实设置页点「退出工作区」→真实 alertdialog 含「重新加入需要新的邀请」（:141-142，文案对应 `components/workspace-settings.tsx:63` ConfirmDialog description）→**取消零写**：弹窗关闭后以 owner 上下文查成员表，该 user_id 仍在（:143-145，真实库核对而非仅 UI）→再次确认退出，`waitForResponse` 捕获 `POST .../leave` **200**（:147-149）→跳 /workspaces「暂无工作区」空态（:150-151）→owner 侧成员表该人消失（:152）→重复退出 API **404 workspace_not_found**（:153）→旧工作区壳回退「工作区不存在，或你已没有访问权限。」（:154-155，文案对应 `lib/api.ts:131`）。
- **创作者所有者双拒绝**（同 kind 内实证，非跨 kind 推断）：真实登录（:158-159）→设置页工作区名称字段可见但「退出工作区」按钮 `toHaveCount(0)`（:161-162，对应 workspace-settings.tsx:62 `role !== 'owner'` 才渲染）→API leave **403 owner_cannot_leave**（:163）。
- **产品代码核实**：`routes/workspaces.py:54-56` → `services/workspaces.py:57-66 leave`：`access()`（common.py:20-28）与 kind 无关，owner 403 owner_cannot_leave、否则删成员＋审计＋commit——测试在 creator kind 下实证了该路径，满足 §4「各角色须单独验收」，不再是首轮批评的「品牌结果折算」。
- 取消零写链中「取消」按钮为 Radix `AlertDialog.Cancel`（ui.tsx:63），只关弹窗不发请求；随后成员表 API 复核补足了「真的没写库」的证据。成立。

### 2.4 缺口 E（行 35 创作者成员正向导出）——CONFIRMED

- spec:171-240：完整真实双边链准备（品牌 owner 建目录/传图/内部 detail_page 简报 ready→合作邀请→创作者 owner respond/quotes/submit→品牌 owner confirm 得 project，:177-195）；任务由创作者 owner 分派给 **creatorMember 本人**（:198 assignee_id）；成员本人以 API 存草稿并冻结私有版本（:206-210，内容为含 heading/text/image/parameters 四类区块的**一个**草稿，冻结一次得 versions[0]）。
- **真实页面下载断言（非仅 API）**：成员真实登录落 /work（:214-215）→真实进入 `/app/{cw}/projects/{pid}/pages/{task.id}`「详情页编辑」标题可见（:216-217，对应 `components/detail-page/panel.tsx:172`）→「查看版本」select 选冻结版本（:218，panel.tsx:175）→点「导出 HTML」触发 **`page.waitForEvent('download')` 真实浏览器下载**（:219-221）→文件名 `detail-page-{versionId}.html`（:222）→读下载文件内容含冻结标题（:223）→「导出 ZIP」同样真实下载（:224-227）→**PK 魔数＋字节长度>100**（:228-230）。按钮真实存在且对成员可用：panel.tsx:184「导出 HTML/导出 ZIP」仅受 `unavailable`（busy/loading/loadError/blocked，:95）限制，不受 manager 限制；下载实现 :160-169 真实 fetch export 端点→blob→anchor.download。
- **API 佐证＋隔离**：同一成员 API export **200＋content-disposition attachment**（:233-235）；外部人 **404**（:236-238）。
- **产品代码核实**：`routes/detail_pages.py:37-39` → `services/detail_pages.py:199-206 export` → `context()`（:27-50，读路径不加 write 限制）→ `creator_production_common.get`（authorize 校验 kind:'creator'＋membership）。成员可读本项目本人任务的冻结版本并导出，与矩阵行 35「导出有权访问的成果」一致；outsider 404 证明隔离。首轮 E 给出的两条关闭路径（补正向断言 / 记录口径决策）中选择了更强的前者，且为真实页面级。成立。

### 2.5 附带对抗检查（未发现造假迹象）

- spec 内所有 fixture 准备（owner 建工作区/目录/简报/合作链）均如实以 owner 上下文执行，角色断言部分均以被验收角色本人的页面/会话执行，无「owner 代做记到 admin/member 头上」的偷换。
- viewer 用例的零写核对走 owner 列表长度断言（真实库侧），不是只看 UI 或响应码。
- 退出用例三角色串行复用同一创作者工作区，各自邀请→退出，互不污染；owner 拒绝在该工作区清空成员后验证，仍有效。
- `apps/web/public/design-lab/mountain.jpg` 存在（507280 字节），E 用例上传素材真实。
- 缺口 spec 引用的全部中文标签（新建合作方/保存合作方/合作方类型/擅长领域/录入报价/保存报价/退出工作区/确认退出/重新加入需要新的邀请/暂无工作区/详情页编辑/查看版本/导出 HTML/导出 ZIP/只读访问）逐一在前端组件中找到出处，无凭空断言。

## 3. 缺口 D：登记诚实性核对与明确立场

### 3.1 登记诚实性——成立

- `docs/角色权限与进度.md:122`（§2 行 1 后段落，2026-12-24）：明确「**待主控确认**」；列出矩阵目标名与实现名全对照；引 workspace-entry.ts:31、roles-home-navigation.spec.ts:43/53、功能说明 §14/§21 为据；明言「确认前……不宣称行 1 命名『符合矩阵』，也不擅自改矩阵或改实现」；**创作者只读首页显示「工作台」（与管理者同名）、矩阵目标「创作概览」专属命名未实现，如实一并列入**。
- 矩阵行 1 目标名未被改动：`docs/角色权限与进度.md:78` 仍为 品牌管理台/品牌管理台/我的工作/品牌概览/创作管理台/创作管理台/我的制作任务/创作概览/平台管理台。git show 700faa7 对该文件只增顶部条目与行 1 后段落，未触碰矩阵表体。
- 实现名与测试断言核实：`roles-home-navigation.spec.ts:43`（品牌 member→我的工作、viewer→品牌概览、其余→工作台）、`:53`（创作者 member→团队协作、其余含 viewer→工作台）——与登记段落所述完全一致；「已批准 UX 文案」的历史出处成立（功能说明 :195 2026-10-31 创作者工作台、:406 2026-10-27 品牌首页改版）。
- 四处口径一致：基准 :3 顶部条＋:122 段落、矩阵文档 :64/:116/:129、verification.md :1653、功能说明 :175、catalog.ts :169/:172——均记「待主控确认」「不擅改」「计数不变」。登记诚实，无擅自关闭。

### 3.2 明确立场：命名待决**阻断** §4 条件 B「符合矩阵」

§4 第 2 条原文是「首页、导航、可见操作**符合矩阵**；不能只改角色名称或隐藏按钮」。判断依据：

1. 矩阵行 1 的目标是**具名首页**（品牌管理台/创作管理台/我的制作任务/创作概览），不是抽象语义。实现名与之不同，且创作者只读连专属名都没有（与管理者同用「工作台」）。落点路由一致只能证明条件 A 与分流，不能替代条件 B 的字面要求。
2. 「实现名属已批准 UX 文案」论证的是**实现名有历史批准**，不是**矩阵偏差已获裁决**。两份批准（2026-10-27/10-31 的 UX 改版 vs 2026-10-28 的目标矩阵）并存冲突，恰是需主控裁决的原因；登记段落自己也承认「确认前不宣称符合矩阵」。若复核员此时把 B 记 ✅，等于替主控做了「认可现名」的裁决，越权。
3. 因此：**品牌所有者、品牌管理员、创作者所有者、创作者管理员、创作者成员、创作者只读六角色的条件 B 维持 ⚠️（待决）**；品牌成员（我的工作）与品牌只读（品牌概览）实现名与矩阵目标名逐字一致，B 可记 ✅。
4. 主控裁决后二选一：认可现名→修订矩阵行 1 并重跑首页导航断言引用；按矩阵改名→改实现＋更新 roles-home-navigation 断言＋功能说明，再复核。任一路径完成前，六角色不可计完成。

## 4. 台账本轮更正抽查

### 4.1 u01 归属更正——与事实一致

- `tests/e2e/u01-procurement-unified.spec.ts` 全文 grep "proposals" **零命中**；grep "proposal" 仅 1 处（:872 注释 "a NEW termination proposal is refused"，指终止提议非报价提案）——首轮「通篇无 proposals 写入」属实，矩阵文档 :71 的更正（撤销 u01:6 归属、改指 brand.spec.ts:527/:570）正确。
- `tests/e2e/brand.spec.ts:527` 为所有者内部链 test 起点、`:570` 为真实「录入报价」按钮点击（弹窗填金额 2000/数量 1 后保存）——所有者证据行号无漂移。P0 决策文档 `2026-12-23-P0-decisions-U04-U01.md:22` 确实指向 brand.spec.ts:527＋/briefs/{id}/proposals，与更正后的归属一致。

### 4.2 按段标级——与事实一致

- 矩阵文档 :69 改为「级别按段区分……u01:268 的正向操作、u02 的品牌三角色公开读取 :120-123 多为 fixture 内 API 断言」。核对：u01:268 段（role boundaries test）内正向操作确为 `f.json`（如 :330 brandMember from-plan-item POST、:332 brandAdmin PATCH ready、:337/:342 marketplace 创建/发布、:371 member quotes、:386 admin confirm），拒绝为 `denied()` API 断言；u02:120-123 品牌三角色公开读取确为 `f.json`。同文件主链段确有真实页面。更正如实。

### 4.3 行 35 创作者管理员后端断言转述——更正正确，且纠正了首轮报告的转述错误

- `apps/api/tests/test_reporting.py:55` `test_reporting_eight_roles_and_nonmember`（kind×role 双参数化共 8 组）：对 overview/records/export 三端点，**role∈{owner,admin} 断言 200，否则 403 forbidden**（:64-68），另断言 outsider 404。即实际断言是 **manager-only 200、member/viewer 403**，不是「八角色 export 200」。
- 矩阵文档 :79 括注「八角色 export 200」仍在行内，但 :117（§二点五⑤）已明确更正：「复核报告转述『八角色 export 200』不准确，以该测试实际断言为准（owner/admin 200，member/viewer 403）」。核对结论：**本轮更正正确，首轮报告 §1 #30 的转述确系不准确**；:79 行内残留旧括注与 :117 更正并存，建议下次编辑时把 :79 括注同步改掉（措辞残留，非阻断）。
- **本轮新发现的一处措辞不准**：`docs/verification.md:1651` 写 E 用例「分派→**四版本草稿**」。实际 spec:200-210 是**一个含四类区块（heading/text/image/parameters）的草稿＋一次版本冻结**（versions[0]），并非四个版本。功能说明 :175 与矩阵文档 :115 无此误（分别写「内容与文件头核对」「冻结私有版本」）。属 verification.md 单处转述失真，须更正；不影响 E 关闭结论（下载断言本身真实）。

## 5. 日志与文档四方一致性

- `.runtime/redesign-2026-12-22/tmp/x03-gaps-third.log`：存在（700 字节，12-24 10:32），完整列出 5 用例（:38 admin、:38 member、:92 viewer、:128 creator leave、:171 member export），末行 **`5 passed (21.7s)`**——与声称一致。
- `.runtime/redesign-2026-12-22/tmp/x03-gaps-regression-clean.log`：存在（1607 字节，10:42），末行 **`30 passed (2.3m)`**。注意该文件仅 12 行、从 [20/30] 起（前 19 条未落盘，疑为输出截断/追加方式所致）——**如实记录此瑕疵**：末行计数与可见的 11 条用例名可信，但完整 30 条清单不可从该文件独立复核。缓解证据：①8 个 spec 的用例数静态核对为 5＋10＋1＋3＋5＋1＋4＋1＝30（x03-review-gaps 5；x03-account-surface 4×2＋1＋1＝10；roles-home-navigation 1；role-conversion-matrix :131/:180/:251＝3；role-chain-permissions :53/:86/:192/:289/:382＝5；roles-platform-admin 1；role-workspace-lifecycle :113/:151/:162/:173＝4；workspace-leave-stale 1），与 30 相符；②可见的 [20/30]—[30/30] 顺序与 spec 构成一致；③前一轮失败日志 x03-gaps-regression.log（10:35）完整显示 29 passed＋1 failed（workspace-leave-stale 注册 403），与 verification.md :1654 记载的 APP_ORIGINS 环境事故及复跑叙事吻合；④x03-gaps-second.log（10:30）记录 5 failed 全部卡在 loginViaUi 邮箱字段不可见，与「Next 16.5 跨源 dev 资源拦截」调试叙事吻合。综合判断日志可信，但**建议今后回归日志保留完整输出**（含 [1/30] 起始与 spec 清单），便于独立复核。
- `docs/verification.md:1648-1656`（2026-12-24 追加条）：5/5＋30/30＋两日志名＋8 spec 构成＋环境调试记录＋「计数不变、上调须第二次独立复核＋命名确认」——与日志、矩阵文档 §二点五一致（除 §4.3 所指「四版本草稿」一处）。
- `docs/功能说明.md:175`（2026-12-24 当日条）＋`:3`（更新日期 2026-12-24）＋§44 :1193（七批时间线含 x03-review、主线注明「剩第二次独立复核＋首页命名口径主控确认」）——口径一致，中文_plain、区分已实现与待决，符合基准要求。
- `apps/web/src/app/dev/project/_server/catalog.ts:169`（x03-review 批次，status:'done'，date:'2026-12-24'，evidence 含 5/5、30/30、拒绝上调如实记录、计数 0/4、0/4、0/1）＋`:172`（x03 主线 status:'next'，剩余第二次独立复核＋命名确认）——与契约测试 `apps/web/tests/project-center-server.test.mjs:112/:116-118`（x03-review 必须 done、date 2026-12-24、evidence 匹配 /5\/5/ 与 /拒绝上调|第二次/）逐条相容；:124 主线断言 /0\/4|角色/ 与 /独立复核|阻塞/ 亦满足。该契约测试共 6 个 test，与「宏观契约 6/6」声称的规模一致（本轮未重跑，以静态核对为准）。
- backlog `2026-12-22-U01-U06-integration-backlog.md:110` X-03 行：首轮拒绝＋当日关闭 A/B/C/E＋剩余「第二次独立复核＋行 1 命名口径确认＋平台决策翻转」——与上述全部一致。

## 6. 平台管理员阻塞记录核对——正确

三项主控决策在四处一致记录为 ⛔/阻塞（非通过、非工程缺陷）：矩阵文档 :87-89（安全日志暂不实现、发布前审核暂不实现、首次公共授权暂不授权，主库不建平台管理员、平台证据仅隔离 fixture）＋:105/:130；基准 :5 顶部条＋§5 表；verification.md 当日条「平台管理员仍为决策阻塞」；catalog.ts :172。首轮复核 §2 已确认该标注诚实，本轮抽查未见翻转或折算。**维持 平台管理端-角色（0/1），状态「阻塞」，正确。**

## 7. 裁决

### 7.1 缺口关闭逐条结论

| 缺口 | 结论 | 关键证据 |
|---|---|---|
| A 行 16 提案（admin/member 正向＋viewer 拒绝＋归属更正） | **CONFIRMED** | spec:37-90/:92-122；brand_briefs.py:156-157＋brand_common.py:10-18；briefs.tsx:833-840/:1154-1185；u01 零 proposals 命中＋brand.spec.ts:527/:570 |
| B 行 15 合作方创建半边（admin/member＋viewer 双拒绝） | **CONFIRMED** | spec:52-65/:108-120；brand_briefs.py:18-19；partners.tsx:95-96/:112/:227 |
| C 行 7 创作者三角色正向退出＋所有者双拒绝 | **CONFIRMED** | spec:128-166（kind:'creator' :133）；workspaces.py:57-66；workspace-settings.tsx:62-63；取消零写成员表核对 :145 |
| E 行 35 创作者成员正向导出 | **CONFIRMED** | spec:171-240（真实 download 事件＋文件名/内容/PK 断言 :219-230）；detail_pages.py:199-206＋context :27-50；panel.tsx:160-169/:184 |
| D 行 1 命名偏差 | **未关闭（登记诚实）** | 基准 :78/:122；roles-home-navigation.spec.ts:43/:53；待主控裁决，本复核不代决 |

### 7.2 八角色能否按 §4 上调——**不能**

| 角色 | A | B | C | D | E | 结论 |
|---|---|---|---|---|---|---|
| 品牌所有者 | ✅ | ⚠️ 命名待决（工作台≠品牌管理台） | ✅ | ✅ | ✅ | 进行中（仅差命名裁决） |
| 品牌管理员 | ✅ | ⚠️ 同上 | ✅（A/B 已补） | ✅（viewer 拒绝已补） | ✅ | 进行中（仅差命名裁决） |
| 品牌成员 | ✅ | ✅（我的工作＝矩阵名） | ✅（A/B 已补） | ✅ | ✅ | 进行中（证据齐备，待复核放行程序） |
| 品牌只读 | ✅ | ✅（品牌概览＝矩阵名） | ✅ | ✅（viewer 提案拒绝已补） | ✅ | 进行中（证据齐备，待复核放行程序） |
| 创作者所有者 | ✅ | ⚠️ 命名待决（工作台≠创作管理台） | ✅ | ✅（同 kind 双拒绝已补） | ✅ | 进行中（仅差命名裁决） |
| 创作者管理员 | ✅ | ⚠️ 同上 | ✅（C 已补） | ✅ | ✅ | 进行中（仅差命名裁决） |
| 创作者成员 | ✅ | ⚠️ 命名待决（团队协作≠我的制作任务） | ✅（C/E 已补） | ✅ | ✅ | 进行中（仅差命名裁决） |
| 创作者只读 | ✅ | ⚠️ 命名待决（无专属「创作概览」） | ✅（C 已补） | ✅ | ✅ | 进行中（仅差命名裁决） |

**剩余阻断项清单**：

1. **行 1 命名口径待主控裁决**（阻断六角色条件 B；裁决路径见 §3.2 第 4 点）。这是唯一的实质性未决项。
2. **§4 独立复核放行程序**：品牌成员/品牌只读两角色五条件证据本轮已全部成立，但按基准「只有满足全部五条口径**并经复核**后才进入分子」，其上调须主控在收到本复核后明确放行（本文件为放行提供依据，不自行改计数）；其余六角色须待第 1 项裁决后（如改实现则重验首页断言）再放行。
3. 两处台账措辞更正（非角色阻断，随下次编辑处理）：verification.md :1651「四版本草稿」应为「一个四类区块草稿＋一次冻结版本」；矩阵文档 :79 行内残留「八角色 export 200」旧括注应与 :117 更正同步。
4. 回归日志完整性改进建议（非阻断）：x03-gaps-regression-clean.log 仅存尾部 12 行，今后保留完整输出。
5. 首轮 §3.4 残余边界维持原记录（X-01 U05 段降级操作者仅品牌 admin、行 41 否定性命题以拒绝断言并集验收），本轮无新增证据也无恶化，不单独构成拒绝。

### 7.3 平台管理员

维持阻塞、0/1，三项主控决策（首次公共授权暂不授权、发布前审核暂不实现、安全日志暂不实现）记录正确且四处一致（§6）。决策翻转前该角色不可完成。

### 7.4 可宣称与不可宣称

**可宣称**：首轮 A/B/C/E 四项证据缺口已以真实页面级测试关闭（5/5，合并回归 30/30，日志与文档四方一致）；台账三处更正属实且其一纠正了首轮报告自身的转述错误；D 登记诚实、未擅改矩阵或实现；品牌成员与品牌只读两角色的 §4 五条件证据已全部成立。

**不可宣称**：任何角色计数上调（固定仍 0/4、0/4、0/1）；行 1 命名「符合矩阵」；六个命名偏差角色条件 B 成立；平台管理员任何进展折算；「四版本草稿」（实为一草稿一版本）。

## 8. 证据指纹（SHA-256，复核时点）

| 文件 | SHA-256 |
|---|---|
| tests/e2e/x03-review-gaps.spec.ts | d262e66d6b3eb1f627844b149758a56a4f56d38271c4d67b1347d5e5847497cf |
| docs/acceptance/2026-12-23-X03-role-target-matrix.md | a2f508fa645f79ba3c2e817dec273ca78e5ebfe4dde73006dee4e33c757ec336 |
| docs/角色权限与进度.md | 8a388db21c7acebfe0ef803c8fe7314f66f131d7a6fb571d8047b4bab78c031c |
| .runtime/redesign-2026-12-22/tmp/x03-gaps-third.log | 6c5c5689b39e800d04d9e2c8502b60d02bc2a7964405b12e6af342368a8e7d5d |
| .runtime/redesign-2026-12-22/tmp/x03-gaps-regression-clean.log | 002379c21ec69868bdee6f86812c171be4cc365b437dbb2b9971b04b82f0d3ed |
