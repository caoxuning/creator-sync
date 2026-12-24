# X-03 角色目标矩阵证据绑定独立复核（2026-12-24）

## 0. 复核结论

- 本文件为独立只读对抗性复核，只新建本文件；未修改任何测试、业务代码、角色计数或既有文档；未提交、未推送、未切换分支。复核时仓库 HEAD 为 `ab512d84d8e3062af6289eb20e7ea612e5b15efa`（feat/module-01），工作树仅有先前已存在的 `apps/web/next-env.d.ts` 改动，与本轮无关。
- **接受「X-03 矩阵逐行证据绑定」这一交付本身**：台账把 41 行 × 9 角色绑定到真实证据、四级证据如实区分、平台三项决策如实标 ⛔、计数保持不变的口径成立（附 §3.2 两处表述瑕疵，须更正但不构成造假）。
- **拒绝将任何团队角色上调为「已完成」**。按《角色权限与进度》§4 逐角色对抗核对后，找到以下确实的反例（详见 §3.1）：
  1. **行 16「录入线下沟通所得报价」**：品牌管理员、品牌成员两个 ✅ 格在全仓库（e2e＋后端）找不到任何该角色正向创建提案的断言；且台账把「proposals 录入」错误归属到 `u01-procurement-unified.spec.ts:6`——该文件通篇没有任何 proposals 写入。
  2. **行 15「创建内部合作方档案」**：品牌管理员、品牌成员的「创建」半边同样没有任何该角色正向 POST 断言（「编辑本方备注」半边证据充分）。
  3. **行 7「主动退出工作区」**：创作者管理员/成员/只读三个 ✅ 格没有直接退出证据——`x03-account-surface.spec.ts:138` 的逐角色退出链只在品牌（kind:'client'）工作区执行；创作者侧仅有所有者拒绝退出（`roles-prerequisites.spec.ts:255`，双 kind 循环内）。§4 明文「共享能力可以复用，但各角色须单独验收」，不能以「后端 leave 与 kind 无关」折算。
- 另有两项**须主控决策或补证后才能关闭的口径缺口**（§3.1 D/E）：行 1 首页命名与目标矩阵不一致且无记录的命名偏差决策；行 35 创作者成员没有任何正向导出/下载断言（其「有权访问的成果」若解释为仅项目 JSON 则被 `test_brand_role_foundation.py:36` 覆盖，但台账未记录这一解释）。
- **固定计数维持：品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）**。八团队角色维持「进行中」，平台管理员维持「阻塞」（三项主控暂缓决策，非工程缺陷，本复核确认该标注诚实）。
- 值得强调：本轮新增测试与执行记录的**真实性全部通过了对抗检查**——六份日志存在且末行计数与台账逐一相符、x03 spec 的 422/退出/所有者双拒绝断言货真价实、抽查的全部行号无漂移、合成 HTTP 契约未被冒充真实联调（§1、§3.3）。拒绝上调的原因是**个别 ✅ 格的角色级证据缺口与一处归属错误**，不是证据造假。

## 1. 抽查明细（30 格，覆盖全部 8 团队角色＋平台管理员，每角色 ≥2 格）

判定记号：成立＝台账所指文件/行号存在且断言确实覆盖该角色该操作；不成立＝找不到对应断言；级别/范围不符＝断言存在但等级或覆盖范围低于台账表述。

| # | 矩阵行 × 角色 | 台账绑定 | 实际核对 | 判定 |
|---|---|---|---|---|
| 1 | 行 1 × 品牌成员 | roles-home-navigation.spec.ts:4；roles-prerequisites.spec.ts:87 | 真实登录落 `/work`、导航「我的工作」、无工作区/邀请续接/多工作区记忆/失效回退全分支（:87 起 brand+creator 双 kind 循环） | 成立（落点/分支；命名见 D） |
| 2 | 行 1 × 创作者管理员 | 同上 | 落 `/overview`、导航 4 链、管理入口计数、真实点击进入操作记录（:60-64）；但导航名为「工作台」而非矩阵目标「创作管理台」，且无标题断言 | 成立（落点）；命名口径不符（D） |
| 3 | 行 2 × 创作者只读 | x03-account-surface.spec.ts:40 | 真实登录→真实表单改名→PATCH /auth/me 200→刷新持久→DOM evaluate 写入 81 字绕过 maxLength=80→真实 422＋`.feedback.error` 留形＋API 复核库中姓名未变→合法重试恢复（后端 schemas.py Name max_length=80 确认拒绝来自服务端） | 成立 |
| 4 | 行 2 × 平台管理员 | x03-account-surface.spec.ts:103 | 真实平台门户会话改个人资料 200；客户工作区 PATCH/GET 均 404 workspace_not_found | 成立 |
| 5 | 行 4 × 品牌管理员 | x03-account-surface.spec.ts:40 | 设置页真实改名保存＋刷新持久；member/viewer 字段禁用、无保存按钮、API PATCH 403 forbidden | 成立 |
| 6 | 行 7 × 品牌成员 | x03-account-surface.spec.ts:138 | 确认弹窗取消→成员表仍在（API）→真实退出 200→/workspaces 空态→成员表消失→重复退出 404→旧壳回退文案 | 成立 |
| 7 | 行 7 × 创作者管理员/成员/只读 | 同上（台账写「逐角色」） | 该测试 :143 只建 kind:'client' 工作区；全 e2e 仅 5 处 leave 调用（x03、workspace-leave-stale、lifecycle:195、prerequisites:255、后端），无一在创作者工作区做正向退出；创作者侧仅所有者拒绝路径 | **不成立（范围不符）** |
| 8 | 行 7 × 所有者「—」 | 同上＋lifecycle:173 | 页面无退出按钮＋API 403 owner_cannot_leave，双 kind（prerequisites:251-255 循环内） | 成立 |
| 9 | 行 3/5 × 品牌管理员 | roles.spec.ts:32；role-conversion-matrix.spec.ts:180 | 邀请下拉仅 member/viewer；PATCH owner/自身/同级 admin 403；member→viewer 200；页面＋API 双拒绝 | 成立 |
| 10 | 行 6 × 品牌所有者 | role-conversion-matrix.spec.ts:131 | viewer→admin 真实任命＋新角色真实登录落点；admin 不能授 admin（PATCH 403＋邀请 role=admin 403） | 成立 |
| 11 | 行 9 × 品牌成员 | u01:268＋test_catalog.py:133 | 成员真实读取商品/SKU；prerequisites 成员商品编辑 409 冲突页 | 成立 |
| 12 | 行 10 × 品牌成员 | u01:268＋test_catalog.py:133 | 成员商品/SKU 写 201/200；viewer 403 | 成立（正向段为 fixture 内 API 级，见 §3.2） |
| 13 | 行 11 × 品牌管理员「上传品牌公共资料」 | roles.spec.ts:96＋test_catalog_media.py:275 | 成员品牌公共上传 403；后端 admin 201、member/viewer 403 | 成立（admin 正向为后端授权级） |
| 14 | 行 12 × 品牌成员 | u01:268/:1010＋test_content_plans.py:194 | 成员计划/条目写 201/200；viewer 403（:1071-1072）；归档 admin-only | 成立 |
| 15 | 行 14 × 品牌管理员 | u01:268（:332-342） | admin 简报 PATCH ready＋marketplace 发布真实 API 200；member publish 403 | 成立 |
| 16 | 行 15 × 品牌成员「创建」 | U01 绑定（未单列） | 全 e2e partners POST 均 owner 上下文（acceptance-j/k/l/m/n/o、package-d/e/g/h/i、role-chain-permissions 等）；后端 partners POST 亦均 owner（test_partner_identity 四角色测试只 PATCH notes/archive）；roles.spec.ts:117 仅有 viewer POST partners 403（禁止半边成立） | **不成立（创建半边，admin/member 同缺）** |
| 17 | 行 15 × 品牌成员「备注」 | test_partner_identity.py:56/:96 | 四角色 notes PATCH：owner/admin/member 200、viewer 403、outsider 404；archive manager-only | 成立（备注半边） |
| 18 | 行 16 × 品牌所有者 | u01:6「主链 proposals 录入」＋P0 决策 | u01-procurement-unified.spec.ts **通篇无 proposals 写入**（唯一命中为 :872 注释）；真实证据在 brand.spec.ts:527/:570（所有者真实页面「录入报价」弹窗）＋P0 决策文档 §3 正确指向该文件 | 所有者证据成立，但**台账归属错误** |
| 19 | 行 16 × 品牌管理员、品牌成员 | 同上 | 全部 e2e proposals POST 均 owner（brand.spec、project-mainline:50、multi-cooperation、acceptance 系列、package-d、u03/u04/u05/u06 内部提案）；全部后端 proposals POST 均 owner 会话（test_brand、test_brand_internal:92/:262、test_owner_hardening、test_partner_identity:61、test_brand_role_foundation）；test_brand.py:271 member/viewer 仅 GET 200；无任何 viewer proposals POST 403 断言。服务层 `brand_briefs.py:157 authorize(write=True)` 确实允许 admin/member，但允许≠已验收 | **不成立（两格无正向断言；viewer 拒绝亦无直接断言）** |
| 20 | 行 17 × 品牌管理员 | u01:268（:386） | admin 报价 confirm 真实 API 200＋非授权方 denied | 成立 |
| 21 | 行 18/20 × 创作者管理员 | u02-creator-operation.spec.ts:6 | 档案/作品/服务发布真实页面；member publish 403、member/viewer profile PUT 403 | 成立 |
| 22 | 行 19/22 × 创作者成员 | u02:6＋u01:268（:367-377） | 作品草稿真实页面；报价草稿可存、submit 403（u01:376）、viewer quotes 403 | 成立 |
| 23 | 行 23 × 创作者管理员「—」成员 | u01:268＋u02:537 | member submit 403；admin respond/confirm 真实页面＋并发确认幂等/异 payload 冲突 | 成立 |
| 24 | 行 27/28 × 创作者成员 | u03-real-chain.spec.ts:32＋test_creator_production.py:104 | memberCreative 真实任务页；四角色任务创建 owner/admin 201 else 403、status patch viewer 403 | 成立 |
| 25 | 行 29 × 创作者成员／行 30 × 创作者管理员 | u03-team-production.spec.ts:6（:253） | 成员制作稿真实页面＋submit 403；admin 正式提交真实页面 | 成立 |
| 26 | 行 31 × 创作者只读「—」 | u04-detail-page-revision.spec.ts:207-217 | 只读真实批注面板＋API 状态写拒绝；:339-432 图片区域批注双方真实页面＋viewer 只读 | 成立 |
| 27 | 行 32 × 品牌管理员 | u04:6＋test_brand.py:597 | brandAdmin 真实退回/验收页面；后端 admin confirm/review/archive/restore | 成立 |
| 28 | 行 33 × 创作者成员／行 34 × 创作者管理员 | u05-roles-pages.spec.ts:6＋u05-change-finance.spec.ts:6 | 成员提议真实页面、无确认按钮；admin 确认/争议/终止真实页面；creatorAdmin 真实「确认本方收尾」（change-finance:363-371）、终止后 complete 409（full-chain:685） | 成立 |
| 29 | 行 35 × 品牌成员/只读 | roles.spec.ts:7/:117＋test_brand_role_foundation.py:36 | viewer 真实导出 200→移除后 404；后端四角色（含 member）export 200＋audit 分级 | 成立 |
| 30 | 行 35 × 创作者管理员 | reporting.spec.ts:18/36/48 | 页面级 CSV 下载仅 owner（:52-55）；admin 正向仅后端 test_reporting.py:55（八角色 export 200）；台账该格括号内所列文件不含此后端测试，等级混称（§3.2） | 成立（后端级）；台账引用级别不符 |
| 31 | 行 35 × 创作者成员 | u04:6／u06 系列（台账未落到该角色） | u04 HTML/ZIP 真实下载为 member **brand** 侧（:455-482）与 creatorViewer（:146）；u06 真实下载为 creatorOwner＋creatorViewer（u06-creator-download:271-295）；后端 test_accepted_library.py:96 member 路径终于 cancel、无 member download 200；test_reporting member 403。创作者成员无任何正向导出/下载断言 | **不成立（或需口径决策，见 E）** |
| 32 | 行 36 × 品牌/创作者管理员 | u05-roles-pages:303-306＋u06-library-actions:217 | brandOwner/brandAdmin 真实归档页＋归档只读；admin 成果归档/恢复真实页面＋member 归档写 403＋viewer 无控件 | 成立 |
| 33 | 行 37 × 创作者管理员/成员 | roles-home-navigation:60-64＋test_creator_audit.py:10 | owner/admin 真实进入操作记录、member/viewer 导航计数 0；后端四角色 manager-only＋跨工作区 404＋无 email/token 泄露 | 成立 |
| 34 | 行 38 × 平台管理员 | roles-platform-admin.spec.ts:4＋platform-accounts.spec.ts:15/29/42/50＋complaints.spec.ts:6/37 | 真实隔离 API：能力隔离/门户分流/客户目录 404/暂停→401＋登录 403→恢复；撤销会话/零写取消/精确重放/畸形能力不猜权限；举报受理与送达 | 成立 |
| 35 | 行 39/40 × 平台管理员 ⛔ | public-governance.spec.ts:6/21＋platform-operations.spec.ts:8＋P0 决策 | 违规下架真实限制/解除不自动重上架；运行用量真实对账；发布前审核与安全日志「暂不实现」、首次公共授权「暂不授权」在台账、基准顶部、verification.md 三处一致标 ⛔/阻塞 | 成立（⛔ 非通过，如实） |
| 36 | 行 41 × 全员「—」 | role-chain-permissions.spec.ts:53/86/192/289/382＋u05-full-chain:12 | 五链降级/移除后旧页＋API 写拒绝；单方不能覆盖对方条款；终止后归档/完成 409 | 成立（注：X-01 U05 段降级操作者仅品牌 admin，创作者 admin 降级由 u02-role-permissions:253 承担，跨链创作者 finance 写失效未直接测，属共享 authorize 推断，作为残余边界记录） |

**执行记录核对（全部相符）**：`.runtime/redesign-2026-12-22/tmp/` 下六份日志均存在，末行分别为 x03-surface-third.log `10 passed (35.5s)`、x03-regression.log `25 passed (1.8m)`（7 spec 构成与台账一致）、p2-batch-regression.log `16 passed (2.0m)`（exit 0）、p0-batch1-regression.log `22 passed (1.4m)`、p1-batch2-regression2.log `28 passed (3.8m)`、p1-tail-regression.log `35 passed (4.5m)`。docs/verification.md 当日「X-03」条目（:1638-1646）与台账、日志三方一致。抽查的全部 spec 行号与台账引用一致，未发现漂移。

## 2. §4 五条件 × 8 角色核对

A 登录落点全分支；B 首页/导航/可见操作符合矩阵；C 必要业务操作真实接口＋加载/失败/冲突/重复提交；D 后端授权/隔离/外部授权一致且禁止确实拒绝；E 正常＋越权/异常回归证据、无未解决阻断缺陷。

| 角色 | A | B | C | D | E | 本复核结论 |
|---|---|---|---|---|---|---|
| 品牌所有者 | ✅ | ⚠️ 命名偏差待决策（D） | ✅ | ✅ | ✅ | 进行中（差命名决策＋复核放行） |
| 品牌管理员 | ✅ | ⚠️ 同上 | ❌ 行 15/16 创建无正向断言 | ✅（授权规则一致，但行 16 viewer 拒绝无直接断言） | ✅ | 进行中（补证后可复核） |
| 品牌成员 | ✅ | ✅ | ❌ 行 15/16 创建无正向断言 | ✅ | ✅ | 进行中（补证后可复核） |
| 品牌只读 | ✅ | ✅ | ✅ 只读＋写拒绝广覆盖 | ⚠️ 行 16 拒绝无直接断言（同链共享 authorize 推断） | ✅ | 进行中 |
| 创作者所有者 | ✅ | ⚠️ 命名偏差待决策（D） | ✅ | ✅（含拒绝退出双 kind） | ✅ | 进行中 |
| 创作者管理员 | ✅ | ⚠️ 同上 | ❌ 行 7 正向退出无证据 | ✅ | ✅ | 进行中（补退出链后可复核） |
| 创作者成员 | ✅ | ⚠️ 同上（我的制作任务 vs 团队协作/我的工作） | ❌ 行 7 退出＋行 35 导出正向缺 | ✅ | ✅ | 进行中 |
| 创作者只读 | ✅ | ⚠️ 同上（创作概览 vs 工作台） | ❌ 行 7 正向退出无证据 | ✅ | ✅ | 进行中 |

平台管理员不在本表评审范围：阻塞标注（首次公共授权暂不授权、发布前审核/安全日志暂不实现）经核对为真实主控决策且三处文档一致，维持 0/1，不折算。

## 3. 发现的问题

### 3.1 拒绝上调的逐项理由

- **A（硬缺口）行 16 品牌管理员/品牌成员 ✅ 无证据＋归属错误**：全仓库无任何 admin/member 上下文 proposals POST 断言（e2e 与后端逐一核对，见 §1 #19）；服务层允许（write=True）不能替代 §4 第 3/5 条要求的角色级实证。台账「`:6` 主链 proposals 录入」为事实错误——u01-procurement-unified.spec.ts 没有 proposals 写入；P0 决策文档指向的 brand.spec.ts:527 只证明所有者。顺带：viewer 对该操作的拒绝也无直接断言（矩阵「—」行以拒绝确有证据为验收）。
- **B（硬缺口）行 15 品牌管理员/品牌成员「创建」半边 ✅ 无证据**：所有 partners POST 均为 owner 会话；四角色测试只覆盖备注编辑与归档权限。「编辑本方备注」半边成立，不能连带证明「创建」。
- **C（硬缺口）行 7 创作者三非所有者角色 ✅ 无正向退出证据**：x03 退出链仅品牌工作区；创作者侧仅有所有者拒绝。把品牌退出结果折算到创作者三角色，正是 §4「共享能力可以复用，但各角色须单独验收」禁止的推断。
- **D（须决策）行 1 首页命名与矩阵不符且无批准记录**：矩阵目标为 品牌管理台/创作管理台/我的制作任务/创作概览；实现与测试断言为 工作台/团队协作/品牌概览（roles-home-navigation:43/:53，功能说明 §21 记实）。功能语义（管理者台/本人任务聚焦/只读概览）大体对应，但 §4 第 2 条要求「符合矩阵」；偏差既未回写矩阵也未见主控命名决策。需要主控要么批准命名偏差并更新矩阵，要么改名后重验。
- **E（须补证或口径决策）行 35 创作者成员 ✅ 无正向导出断言**：u04 成员真实下载在品牌侧、创作者侧下载证据只有 owner/viewer；后端成果库 member 路径终于取消、报表 member 403。若主控明确「创作者成员有权访问的成果=本人参与项目 JSON」（test_brand_role_foundation.py:36 四角色 export 200 可覆盖），须在台账记录该口径；否则补一条创作者成员正向导出断言。

### 3.2 表述瑕疵（不构成造假，须更正）

- 台账「业务链行绑定明细」开头写「以下文件均为 platformFixture 同链真实页面级（另注明者除外）」，但 u01:268 角色边界段的正向操作多为 fixture 内 API 断言（f.json/denied），u02 的品牌三角色公开读取（:120-123）亦为 f.json；同文件其他段确有真实页面。应逐段注明级别，而非整文件冠以页面级。
- 行 35 创作者管理员的页面级下载不存在（reporting.spec.ts:48 页面操作者为 owner），admin 正向证据实际在后端 test_reporting.py:55，该行括号引用未含该文件。

### 3.3 诚实边界核对（确认如实，不计为反例）

- 台账 §四所列五项边界（独立复核未做、平台三项决策、记录导出既定边界、DB 真并发由后端 Barrier 承担、合成 HTTP 契约不折算）与文件实况一致：platform-accounts-ui/reporting-ui 等确为 page.route 合成 harness 且被如实标注；test_cooperations_concurrency.py:18/66/105/123/139 存在；u06-creator-download 批次注记与「记录导出」边界一致。
- x03-account-surface.spec.ts 断言质量经对抗检查为真：422 确以 DOM evaluate 绕过 maxLength=80 抵达服务端（81 字 vs schemas Name max_length=80）、错误留形＋库值不变＋合法恢复；退出链成员表消失＋重复 404＋旧壳回退；所有者页面与 API 双拒绝；平台管理员客户工作区读写 404。platformFixture 确为真实隔离 API＋PostgreSQL schema＋真实浏览器（helpers/platform-api.ts:28-33 路由至真实隔离 API）。

### 3.4 残余边界（记录，不单独构成拒绝）

- X-01 U05 段降级操作者仅品牌 admin；跨链创作者 admin 财务写失效由共享 authorize 与 u02 降级测试间接承担，未直接测。
- 行 41 的「无绕过路径」为否定性命题，现有证据为各链拒绝断言的并集，属合理验收方式。

## 4. 可宣称与不可宣称

**可宣称**：X-03 已把 §2 矩阵 41 行 × 9 角色绑定到四级如实区分的真实证据；新增 x03-account-surface 10/10（35.5s）与合并回归 25/25（1.8m）真实通过；行 2 九角色、行 4 写边界、行 7 品牌三非所有者角色＋双 kind 所有者拒绝的页面级证据成立；平台阻塞标注诚实；本复核抽查 30+ 格中除本报告列出者外全部成立。

**不可宣称**：任何角色达到 §4「已完成」；品牌端/创作者端计数上调（固定仍 0/4、0/4、0/1）；行 15/16 管理员与成员的创建能力「已验收」；创作者非所有者角色退出工作区「已验收」；创作者成员成果导出「已验收」；首页命名「符合矩阵」；平台管理员任何进展折算。

**关闭缺口所需最小工作**（供主控排期，不属本复核执行）：① 补 admin/member 提案创建与合作方创建的角色级断言（页面或后端授权级均可，按台账等级如实标注）＋viewer proposals 拒绝断言；② x03 退出链扩为双 kind 或新增创作者退出用例；③ 首页命名偏差提交主控决策（改矩阵或改实现）；④ 行 35 创作者成员补正向导出或记录口径决策；⑤ 更正台账 u01:6 归属错误与两处级别表述；⑥ 完成后重跑合并回归并再次独立复核。

## 5. 证据指纹（SHA-256，复核时点）

| 文件 | SHA-256 |
|---|---|
| docs/acceptance/2026-12-23-X03-role-target-matrix.md | 90187264883e055b0b6873c981669deaf8df9c42fb80ab16b216242a145d943c |
| tests/e2e/x03-account-surface.spec.ts | c2a49005e8b6336ce18d450d580a48806e403ed45c2f19acac05c33b5fcb76eb |
| docs/角色权限与进度.md | 5c3524e4d360617829162987125c4f6392d28529486036200b060894cf69b9f3 |
| .runtime/redesign-2026-12-22/tmp/x03-surface-third.log | 6f062c7ed62633568426aba9dcc7c06d00e5d8508eb23152f276691f929077e0 |
| .runtime/redesign-2026-12-22/tmp/x03-regression.log | 060e23acc440c254ed4c056962d6b8a03bb71fb614350b11f6b58be6176f898a |
| .runtime/redesign-2026-12-22/tmp/p2-batch-regression.log | 12569f7ea25d69377f7e52617bc915719278225477ba7777027be8b148f30b8d |
| .runtime/redesign-2026-12-22/tmp/p0-batch1-regression.log | 9c1f344abbb2f096c80bca59842196d36a2ab2416750a6078beb2c93b0e2ef54 |
| .runtime/redesign-2026-12-22/tmp/p1-batch2-regression2.log | c05fbaa46bf76d5db7c3e4f8b047267e6ad315051f3525d2beec3b6499caea43 |
| .runtime/redesign-2026-12-22/tmp/p1-tail-regression.log | b206e952aa19eee0a256ca7c29576f1df00b8805adf78e08a36075661295d428 |