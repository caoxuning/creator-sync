# X-03 第三次独立复核：命名修订核对与计数放行裁决（2026-12-24）

## 0. 复核结论

- 本文件为第三次独立只读对抗性复核，只新建本文件；未修改任何测试、业务代码、角色计数或既有文档；未提交、未推送、未切换分支；未运行任何写业务库的命令，未重跑测试（以完整日志＋代码/文档核对为准）。复核时仓库 HEAD 为 `de840b3acbde80609bd23318c74f20bdb3dc1995`（feat/module-01），工作树仅有先前已存在的 `apps/web/next-env.d.ts` 改动，与本轮无关。
- **行 1 命名修订核对通过**：修订后矩阵行 1（`docs/角色权限与进度.md:82`）与实现导航/页头/标题及测试断言逐字一致（§2）。「工作台（只读）」括注判定为矩阵对同名只读态的说明而非界面显示要求（解读与依据见 §2.2）；「平台管理 · 用户管理」为「页头＋标题」复合写法，同段裁决文字已明示拆解，非单一界面字符串。两处均不构成新的字面不一致，但各附一条措辞澄清建议（非阻断）。
- **主控裁决记录诚实**：顶部条、行 1 裁决段落、矩阵台账 §二点五 D/§四、verification「命名裁决」条、功能说明当日条五处一致记为**用户裁决**而非实现方自决；原目标名只出现在废弃声明与历史/复核叙述中，矩阵表体与实现零残留（§3）。git 核对确认裁决提交 de840b3 零实现、零测试断言改动。
- **30/30 重验日志完整可信**：`x03-naming-regression-full.log` 自 [1/30] 起完整列出全部 30 用例、末行 `30 passed (2.2m)`，8 spec 构成与台账一致，落实了第二次复核 §5 的日志完整性建议（§5）。环境事故叙事与 fixture 代码机制吻合；失败轮日志未落盘为残留记录瑕疵（非阻断，如实列出）。
- **抽查第二次复核 §7.2 基线的关键引用（14 处，超出要求的 5—8 处）全部真实无漂移**（§4）；另抽查首轮 §3.4 残余边界涉及的后端授权测试，判断「记录不阻断」**站得住，维持**——且发现台账对第一条边界的描述比实际证据更悲观（创作者侧财务/变更授权在后端有直接分角色断言，§6）。
- **裁决：八个团队角色的 §4 五条件对修订后矩阵全部成立，本复核放行全部八角色计入分子**。主控依本复核上调后，新计数应为 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**；平台管理员维持「阻塞」（三项主控暂缓决策，§7.3）。本文件不改任何计数——按基准，上调由主控依本复核执行并同步 §5 表（应改状态见 §7.2）。

## 1. §4 放行口径原文（逐字）与本轮执行边界

`docs/角色权限与进度.md:140-152`，五条件原文：

> 一个角色只有同时满足以下条件，才计入“已完成”：
> - 登录落点和默认首页正确，包括无工作区、多工作区、邀请、权限失效分支。
> - 首页、导航、可见操作符合矩阵；不能只改角色名称或隐藏按钮。
> - 该角色应有的必要业务操作可通过真实接口运行，并覆盖加载、失败、冲突和重复提交。
> - 后端授权、工作区隔离及外部项目授权均与目标一致，禁止操作确实被拒绝。
> - 对应角色的正常路径与越权/异常回归有实际证据，未解决的阻断缺陷不能计完成。
>
> 已有角色字段、共用组件、演示页面或可切换菜单不等于角色完成。共享能力可以复用，但各角色须单独验收……
> 状态统一为“未开始 / 进行中 / 已完成 / 阻塞”。只有“已完成”进入分子……

执行边界自律：本轮**不新增五条件之外的任何门槛**（如“必须全部页面级”“必须每格独立 spec”“必须重跑测试”均非 §4 要求，不作为拒绝理由）；同样，§4 明文要求而证据缺失的不得放行。条件 B 的「符合矩阵」以**修订后**矩阵（主控已裁决的行 1）为准——第二次复核 §3.2 拒绝的正是“未经裁决的偏差”，裁决落定后该阻断的成立前提已消失，本轮核实裁决与修订本身的真实与逐字一致（§2/§3），不是替主控代决。

## 2. 命名修订逐字核对

### 2.1 修订后行 1 × 实现 × 测试断言

矩阵行 1（`docs/角色权限与进度.md:82`）：工作台｜工作台｜我的工作｜品牌概览｜工作台｜工作台｜团队协作｜工作台（只读）｜平台管理 · 用户管理。

| 角色 | 矩阵名 | 实现出处（逐字） | 测试断言（逐字） | 判定 |
|---|---|---|---|---|
| 品牌所有者/管理员 | 工作台 | `workspace-navigation.ts:35`（client 非 member/viewer→'工作台'）；页头 `brand/overview.tsx:168` `<h1>{manager?'工作台':'品牌概览'}</h1>` | `roles-home-navigation.spec.ts:43` homeLabel 其余→'工作台'，`:44` exact 断言；落点 `:36/:38` `/overview`（`workspace-entry.ts:31-33`） | 一致 |
| 品牌成员 | 我的工作 | `workspace-navigation.ts:35` member→'我的工作'；页头 `brand/work.tsx:32` `<h1>我的工作</h1>` | 同上 `:43` member→'我的工作'；落点 `/work` | 一致 |
| 品牌只读 | 品牌概览 | `workspace-navigation.ts:35` viewer→'品牌概览'；页头 `brand/overview.tsx:168` | 同上 `:43` viewer→'品牌概览'；落点 `/overview` | 一致 |
| 创作者所有者/管理员 | 工作台 | `workspace-navigation.ts:18`（creator 非 member→'工作台'）；页头 `creator-production/projects.tsx:35` home 非 member→'工作台'（经 `cooperations/creator-home.tsx` → `overview/page.tsx` 分流） | `roles-home-navigation.spec.ts:53` 其余→'工作台'，`:54` exact 断言；落点 `/overview` | 一致 |
| 创作者成员 | 团队协作 | `workspace-navigation.ts:18` member→'团队协作' | 同上 `:53` member→'团队协作'；落点 `/work` | 一致（附 §2.3 观察） |
| 创作者只读 | 工作台（只读） | `workspace-navigation.ts:18` viewer→'工作台'；页头 `projects.tsx:35` '工作台'；内容只读：后端 `creator_production_common.py:43` viewer 写 403，前端写控件按 role 收敛 | 同上 `:53` viewer→'工作台'（括注不出现于界面，见 §2.2） | 一致（按说明性括注解读） |
| 平台管理员 | 平台管理 · 用户管理 | `platform-accounts/page.tsx:49` 页头 `<strong>平台管理</strong>`＋`:51` `<h1>用户管理</h1>`；登录落 `/platform/users`（`workspace-entry.ts:88`） | `roles-platform-admin.spec.ts:29-31`：goto('/login')→URL `/platform/users`＋heading '用户管理' exact | 一致（复合写法，见 §2.2） |

### 2.2 两处特殊写法的解读

**「工作台（只读）」括注**：判定为**矩阵对同名只读态的说明，不是要求界面显示括注**。依据：

1. 裁决段落自身明示拆解（`角色权限与进度.md:126`）：「创作者所有者/管理员/只读均为『工作台』（创作者只读同名但内容只读，不再设专属『创作概览』名）」——括注语义在同段被定义为“同名但内容只读”。verification.md:1668 同写法（「工作台（只读，不再设专属……名）」），功能说明:175 写「创作者只读均为『工作台』（创作者只读内容只读）」，三处口径一致。
2. 实现与测试确实显示/断言纯「工作台」（`workspace-navigation.ts:18`、`roles-home-navigation.spec.ts:53-54` exact），内容只读由后端 viewer 403（`creator_production_common.py:43`）与既有只读回归（u04:207-217 只读批注面板等）实证。
3. §4 条件 B 的实质是「不能只改角色名称或隐藏按钮」——只读态由真实授权拒绝支撑，非文案伪装。若把括注读作显示要求，则会得出“矩阵要求界面显示『工作台（只读）』而实现没有”的新偏差，但这与裁决段落的自我解释矛盾，取说明性解读。
4. **如实指出的字面歧义**：若孤立读表格单元格，「工作台（只读）」确与界面字符串不逐字相等。裁决段落已消歧，故不构成阻断；**建议**（非阻断）下次编辑该行时在表格下加一句脚注「括注为矩阵说明，界面显示名为『工作台』」，消除孤立读表歧义。

**「平台管理 · 用户管理」**：界面不存在含「 · 」的单一字符串。裁决段落明示这是「页头『平台管理』＋标题『用户管理』」的复合记法（:126），与 `page.tsx:49/:51` 及 `roles-platform-admin.spec.ts:30-31` 实证一致。判定为一致；「 · 」是台账连接符而非界面文案，不构成新偏差。

### 2.3 一处非阻断观察（如实记录，不另立门槛）

创作者成员 `/work` 页的 h1 为「我的工作」（`creator-production/projects.tsx:35` member→'我的工作'），「团队协作」出现在主导航（`workspace-navigation.ts:18`）与 `cooperations/list.tsx:39` 的 home 标题变量（embedded 模式下该 h1 不渲染）。行 1 的操作名是「登录后默认首页」，矩阵名与**导航首页名及测试断言**逐字一致（spec:53-54），落点正确；§4 条件 B 并未要求页内 h1 与导航名逐字相同（品牌管理者页 h1 亦与导航一致的巧合不是口径）。此为页内标题与导航名的措辞差异，属 UX 文案层面观察，**不构成 §4 阻断**；如主控在意可另行统一，不影响本轮放行。

## 3. 主控裁决记录诚实性核对

- **基准顶部条**（`角色权限与进度.md:3`）：明确「主控明确『认可现名修矩阵』」，并明确「本裁决不自动改计数」「上调须按 §4 对修订后矩阵再做独立复核放行」——未借裁决自抬计数。
- **行 1 裁决段落**（:126）：明确「主控在收到第二次独立复核……§3.2 两条路径后明确选择」，即用户裁决而非实现方自决；原目标名五个全部列入废弃声明。git show de840b3 对该文件的改动仅为顶部条＋行 1 表体＋裁决段落改写，与声称一致。
- **矩阵台账**（`2026-12-23-X03-role-target-matrix.md`）：:64 行 1 证据段「命名口径（2026-12-24 已裁决）」、:116 §二点五 D「主控已裁决关闭」、:128-129 §四第 1/2 条「计数上调待第三次独立复核放行」「本台账不自行上调」——三处一致。
- **verification**（`docs/verification.md:1666-1671`）：「命名裁决」条明确「用户在第二次独立复核给出的两条路径中明确选择」，实现与测试断言零改动、计数保持、重验日志名与环境插曲均如实。
- **功能说明**（`docs/功能说明.md:3` 更新日期 2026-12-24；:175 当日条「已按用户裁决落定（文档修订，界面零改动）」；:1195 §44 九批时间线含命名裁决批）：口径一致，明确区分已实现与待放行。
- **原目标名残留扫描**：全仓 grep「品牌管理台/创作管理台/我的制作任务/创作概览/平台管理台」，命中仅限：废弃声明本身（基准:126、功能说明:175、verification:1668）、历史待决记录（verification:1652，2026-12-24 早于裁决的追加条，属历史叙述）、两轮复核报告的历史分析、矩阵台账:116「不再设专属『创作概览』名」的废弃叙述。**矩阵表体、实现代码、测试断言零残留**。
- **零实现改动核实**：git show de840b3 --stat 仅 7 个文件——catalog.ts（项目中心批次记录）、project-center-server.test.mjs（契约测试先行，新增 x03-naming 断言 :112/:123-126）、backlog、矩阵台账、verification、功能说明、基准。apps/web/src 业务组件、apps/api、tests/e2e 均零改动。catalog:171 x03-naming 批次与契约测试断言（认可现名/30\/30/第三次）静态相容。

## 4. 关键引用抽查（第二次复核 §7.2 基线，14 处）

不重跑测试；逐处打开文件核对行号与断言实质。全部真实、无漂移：

| # | 引用 | 核对结果 |
|---|---|---|
| 1 | `x03-review-gaps.spec.ts:37-90`（A/B admin/member 正向） | :37 for 循环 admin/member；:53-65 真实「新建合作方」→POST partners 201→owner 列表含 id；:72-86 真实「录入报价」弹窗→POST proposals 201→amount_minor===200000→owner 侧列表复核。真实 |
| 2 | 同 spec:92-122（viewer 双拒绝＋零写） | :109-114 只读提示＋两按钮 toHaveCount(0)；:117-118 API 双 403 forbidden；:119-120 owner 侧 partners 仍 1 条、proposals 0 条。真实 |
| 3 | 同 spec:128-166（C 创作者退出） | :133 kind:'creator'；:135 三角色循环；:141-145 弹窗取消后 owner 查成员表仍在（零写库证）；:147-155 leave 200→空态→成员消失→重复 404→旧壳回退；:158-163 owner 页面无按钮＋API 403 owner_cannot_leave。真实 |
| 4 | 同 spec:171-240（E 成员导出） | :198 任务分派 creatorMember 本人；:200-210 一个四类区块草稿＋一次冻结；:219-230 真实 download 事件＋文件名/内容/PK 魔数断言；:233-238 API 200 attachment＋outsider 404。真实 |
| 5 | `brand_briefs.py:18/:156`＋`brand_common.py:10-18` | create_partner/create_proposal 均 authorize(write=True)；authorize viewer 403 forbidden、owner/admin/member 放行、kind!='client' 403。与矩阵行 15/16 一致 |
| 6 | `workspaces.py:57-66` leave | access() 与 kind 无关；owner 403 owner_cannot_leave；否则删成员＋审计＋commit。真实 |
| 7 | `detail_pages.py:199-206` export＋`context:29-50` | export 走读路径（无 write 限制）；context→creator_production_common.get 校验 kind:'creator'＋membership（`creator_production_common.py:24-28`）。真实 |
| 8 | `workspace-settings.tsx:62-63` | :62 role!=='owner' 才渲染退出区；:63 ConfirmDialog 含「重新加入需要新的邀请」。真实 |
| 9 | `detail-page/panel.tsx:172/:175/:184` | 详情页编辑 h1/查看版本 select/导出 HTML＋导出 ZIP 按钮（仅受 unavailable 限制，不受 manager 限制）。真实 |
| 10 | `test_reporting.py:55-70` | kind×role 八组合参数化；owner/admin 200、member/viewer 403 forbidden、outsider 404——manager-only 转述更正后的口径正确 |
| 11 | `brand.spec.ts:527/:570` | :527 所有者内部链 test 起点；:570 真实「录入报价」按钮点击。归属更正后行号无漂移 |
| 12 | `roles-home-navigation.spec.ts:43/:53` | 与修订后矩阵逐字一致（§2.1）；:47-48/:57-59 管理导航按角色计数、:60-64 owner/admin 真实进入操作记录 |
| 13 | `roles-platform-admin.spec.ts:29-31` | 登录落 /platform/users＋「用户管理」heading exact；:16-19 团队角色平台 API 403＋平台读客户目录 404 |
| 14 | `roles-prerequisites.spec.ts:87/:342` | :87 起 brand+creator 双 kind×四角色循环（无工作区/邀请续接/记忆/失效分支）；:342 平台门户优先级/续接/撤销。条件 A 全分支引用真实 |

另核对真实性基线未变：`helpers/platform-api.ts:28-33` 浏览器 API 请求 route.fetch 转发真实隔离 API；fixture 启动 `scripts/isolated-platform-api.py` 独立 PG schema。`x03-review-gaps.spec.ts` SHA-256 与第二次复核 §8 指纹**完全相同**（d262e66d…），证明缺口证据文件自第二轮以来零改动。

## 5. 30/30 重验日志与环境事故核对

- `.runtime/redesign-2026-12-22/tmp/x03-naming-regression-full.log`（4510 字节，2026-12-24 11:07）：首行 `Running 30 tests using 1 worker`，**[1/30]—[30/30] 全部 30 条用例名完整落盘**，末行 `30 passed (2.2m)`。构成静态核对：role-chain-permissions 5（:53/:86/:192/:289/:382）＋role-conversion-matrix 3（:131/:180/:251）＋role-workspace-lifecycle 4（:113/:151/:162/:173）＋roles-home-navigation 1＋roles-platform-admin 1＋workspace-leave-stale 1＋x03-account-surface 10（4×2＋1＋1）＋x03-review-gaps 5＝30，与日志逐条对应、与各 spec 实际 test 定义行号一致。verification:1669 声称的 2.2m/8 spec/完整自 [1/30] 起，全部相符。第二次复核 §5 的日志完整性建议已落实。
- **环境事故叙事吻合**：verification:1670 记首轮重验 30/30 失败、全部「Isolated platform API exited before readiness」。核对机制：该错误串确出自 `helpers/platform-api.ts:20`（子进程 readiness 前退出即抛）；`scripts/isolated-platform-api.py:43-45` 启动即连 DATABASE_URL 建 schema，PG 容器停机时在此抛错退出（异常经 :120-126 脱敏后 SystemExit(1)），30 用例全部在 fixture 启动处失败与叙事一致；`/health/ready` 的 `database_unavailable` 码真实存在（`apps/api/app/main.py:109-114`）；「探针口令长度不足 20 位 ValueError」与脚本 :31-32 `len(password)<20 raise ValueError` 吻合。Docker Desktop 当时是否确已退出无法事后独立验证，但失败签名、代码机制与叙事三方自洽，判可信。
- **残留瑕疵（如实，非阻断）**：失败轮日志未保留于 tmp/（目录中无对应失败日志文件），环境事故叙事仅有 verification 文字记录，无法像首轮 APP_ORIGINS 事故那样以失败日志独立复核。不影响成功轮完整日志的效力；建议今后失败轮日志同样落盘。

## 6. 首轮 §3.4 残余边界复判——「记录不阻断」站得住，维持

对照 §4 原文逐条判：

1. **X-01 U05 段降级操作者仅品牌 admin**（`role-chain-permissions.spec.ts:289` 确认操作者为 brand admin）。第二轮判「记录不阻断」。本轮补查后端发现**台账该条比实际证据更悲观**：创作者侧财务授权并非仅有“共享 authorize 推断”——`apps/api/tests/test_finance.py:160 test_creator_roles`（admin/member/viewer 参数化）对创作者工作区 finance 的读/列表/导出/记账直接断言 admin 放行、member/viewer 403 forbidden；变更确认同理有 `test_cooperation_changes.py:125-147`（**side∈{brand,creator}×role 双参数化**，admin confirm/reject 200、member 403、viewer 提议 403）。`finance.py:20-27 authorize` 为 kind 无关的 require_manager，且上述测试在真实 creator kind 下运行。§4 条件 C 明文「真实接口」即可（后端授权测试为台账认可的证据等级），条件 D「禁止操作确实被拒绝」有直接分角色断言。故该边界只是 **X-01 e2e 降级场景未覆盖创作者 admin 这一组合**，属场景覆盖注记，不是 §4 任一条件的证据缺失。维持不阻断，且建议台账把「间接承担」措辞更新为上述后端直接证据（非阻断措辞项）。
2. **行 41 否定性命题以拒绝断言并集验收**：「无绕过路径」在逻辑上不可能穷举证明，§4 的对应要求是「禁止操作确实被拒绝」「越权/异常回归有实际证据」——五链降级/移除写拒绝（role-chain-permissions 五用例）＋单方不能覆盖对方条款（u05-full-chain）＋平台隔离（roles-platform-admin:16-19）＋后端 confirm/accept 角色边界即为其可达的最强证据形式。以并集验收符合 §4 原文，不是自创放宽。维持不阻断。

两条均无恶化、无新反例；第二轮判断成立。

## 7. 裁决

### 7.1 八角色 §4 五条件终表（对修订后矩阵）

基线：第二次复核 §7.2（除六角色条件 B 命名待决外全部 ✅）。本轮：命名阻断经 §2/§3 核实关闭；基线关键引用抽查 14 处全部真实（§4）；重验回归 30/30 完整日志（§5）；残余边界维持不阻断（§6）。

| 角色 | A 落点全分支 | B 符合矩阵（修订后） | C 真实接口＋加载/失败/冲突/重复提交 | D 后端授权/隔离/禁止确实拒绝 | E 正常＋越权回归证据、无阻断缺陷 | 终值 |
|---|---|---|---|---|---|---|
| 品牌所有者 | ✅ prerequisites:87＋home-nav | ✅ 工作台＝矩阵名（导航:35/页头 overview:168/断言:43） | ✅ U01—U06 主链＋P2 边界 | ✅ 各链后端授权＋X-01 | ✅ 30/30 重验＋合并回归系列 | **可计入** |
| 品牌管理员 | ✅ 同上 | ✅ 工作台＝矩阵名 | ✅ admin 确认/验收链＋gaps A/B 创建（spec:37-90） | ✅ X-01/X-02 admin 拒绝＋brand_common:10-18 | ✅ 同上 | **可计入** |
| 品牌成员 | ✅ 同上 | ✅ 我的工作＝矩阵名（work.tsx:32/断言:43） | ✅ 执行链＋gaps A/B（spec:37-90） | ✅ X-01 降级/移除＋test_finance:110/test_cooperation_changes:127 | ✅ 同上 | **可计入** |
| 品牌只读 | ✅ 同上 | ✅ 品牌概览＝矩阵名（overview:168/断言:43） | ✅ 只读＋写拒绝广覆盖 | ✅ gaps viewer 页面＋API 双拒绝零写（spec:92-122） | ✅ 同上 | **可计入** |
| 创作者所有者 | ✅ prerequisites:87 creator 循环 | ✅ 工作台＝矩阵名（导航:18/projects:35/断言:53） | ✅ U02—U06 主体 | ✅ 同 kind 退出双拒绝（spec:158-163）＋creator_production_common:24-46 | ✅ 同上 | **可计入** |
| 创作者管理员 | ✅ 同上 | ✅ 工作台＝矩阵名 | ✅ 正式提交/确认链＋gaps C 退出（spec:135-155） | ✅ X-01/X-02＋test_finance:160/test_cooperation_changes:127（creator side） | ✅ 同上 | **可计入** |
| 创作者成员 | ✅ 同上 | ✅ 团队协作＝矩阵名（导航:18/断言:53；页内 h1 观察见 §2.3，非阻断） | ✅ 草稿/批注链＋gaps C 退出＋gaps E 真实导出（spec:171-240） | ✅ test_creator_production:105（member submit 403/降级后 403）＋detail_pages context | ✅ 同上 | **可计入** |
| 创作者只读 | ✅ 同上 | ✅ 工作台（只读）＝矩阵名＋说明性括注（§2.2；断言:53 viewer→工作台，内容只读由后端 403 实证） | ✅ 只读＋写拒绝＋gaps C 退出 | ✅ creator_production_common:43 viewer 403＋gaps 退出链 | ✅ 同上 | **可计入** |

### 7.2 放行与新计数

- **本复核放行全部八个团队角色**。主控依本复核上调后，新计数应为：**品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**。
- §5 表应改为（由主控执行，本文件不改）：品牌所有者/品牌管理员/品牌成员/品牌只读成员、创作者所有者/创作者管理员/创作者成员/创作者只读成员八行状态均由「进行中」改「**已完成**」，说明改指本复核（第三次，HEAD de840b3）＋修订后矩阵＋30/30 重验；§5 三个小节标题与顶部各历史条的「计数保持」叙述按「最新说明优先于历史阶段限制」惯例新增当日放行条，不回改历史条目。
- 分母不变（4/4/1）；本放行仅针对 §2 修订后目标矩阵的 §4 口径，不宣称未来 RAG（Q）、发布基建（X-04）或平台治理完成。
- 随上调应同步的非阻断措辞项（不影响放行）：①行 1 表格加括注说明脚注（§2.2）；②台账 §四第 7 条残余边界措辞更新为后端直接证据（§6.1）；③今后失败轮回归日志落盘（§5）。

### 7.3 平台管理员——维持阻塞 0/1

三项主控暂缓决策（首次公共授权暂不授权、发布前审核暂不实现、安全日志暂不实现）在矩阵台账:87-89/:130、基准顶部条与 §5 表:180、verification 当日条、catalog paused 项记录一致，本轮抽查无翻转、无折算（roles-platform-admin.spec.ts 全部证据仍限隔离 fixture，:13-19 能力隔离与客户目录 404 真实）。**平台管理端-角色（0/1），状态「阻塞」，决策翻转前不可完成。**

### 7.4 可宣称与不可宣称

**可宣称**：行 1 命名修订与实现及测试断言逐字一致（含两处特殊写法的明示解读）；裁决五处文档记录诚实且为零实现改动；30/30 重验日志完整可信；八团队角色 §4 五条件对修订后矩阵全部成立，本复核放行；残余边界维持记录不阻断且有后端直接证据补强。

**不可宣称**：本文件自身完成计数上调（须主控执行）；平台管理员任何进展折算；Q/RAG、X-04 发布基建完成；「工作台（只读）」为界面显示文案（界面显示「工作台」）；失败轮环境事故日志已独立复核（未落盘，仅叙事与代码机制吻合）。

## 8. 证据指纹（SHA-256，复核时点 HEAD de840b3）

| 文件 | SHA-256 |
|---|---|
| docs/角色权限与进度.md | b72f834066b33217cdf4c4ec65e0cb967433f211f96415cb039f322ee01043e6 |
| docs/acceptance/2026-12-23-X03-role-target-matrix.md | 43654dbf182428c693918afa844ae898166d927824145feb3605e053da21cb1c |
| tests/e2e/x03-review-gaps.spec.ts | d262e66d6b3eb1f627844b149758a56a4f56d38271c4d67b1347d5e5847497cf（与第二次复核 §8 相同，零改动） |
| .runtime/redesign-2026-12-22/tmp/x03-naming-regression-full.log | 8cdae192f45d3fc66057859d73a18edd1bf97d4ea3fd9a08d49cbf43c503144b |
| docs/acceptance/2026-12-24-X03-second-review.md | c852921879876b903d0ad18360e76e5554beba18cd47b42256133c0a0a8e4dc0 |
| apps/web/src/lib/workspace-navigation.ts | 0db86798383f43d12d3188baf20a012d2a7da9df3a5e872fe4a756644cd91495 |