# 验证记录

## 2026-12-30 工作区顶栏断点复查

- 修改前计划页：920px 顶栏高 61px，768px 高 105px；390px 工作区容器仅宽 74px。调整快捷跳转、账户名和选择器间距；按已有操作组 208px 估算，单行无法稳定容纳可读工作区名称，故 420px 以下主动分行。
- 修复后复用本机主体验 Web 的预置登录，仅只读访问内容计划页：768px 顶栏高 61px、无横向溢出，快捷跳转/选择器/账户操作均为 44px 高，选择器净宽 125px；390px 顶栏高 113px、无横向溢出，账户操作独立第二行，选择器净宽 238px。两档点击“快速跳转”后对话框打开，Escape 后关闭，页面错误数为 0。
- `tests/e2e/navigation.spec.ts` 增加单行、窄屏分组、44px 触控目标、文字净宽和页面溢出检查。Preview MCP Browser pane 仍未启用；隔离导航夹具会注册账号并创建业务数据，且当前注册接口返回 HTTP 500，因此未把它当作本次只读实测证据。前端类型检查与壳层测试（8/8）通过，不代表三端验收。

## 2026-12-30 继续真实页面走查：中等宽度壳层与移动首屏收口

- **走查范围**：复用本机主体验 Web `http://127.0.0.1:3000` 的本地预置演示账号，只读访问品牌工作区的工作台、内容计划、需求简报、合作项目、合作邀请、合作方、资源排期、品牌与商品、资料库、成果资产、工作区设置、成员、财务、经营统计、操作记录与账户设置；同时以 1440、1280、1200、1100、1024、920、768、390 宽度测量壳层和主要内容。未执行创建、修改、状态转换、上传、确认或退出等业务操作。
- **本轮发现与修复**：真实页面确认 1200px 与 920px 顶栏会因面包屑、快速跳转、工作区切换和账户操作同时占位而断成两行，页面标题整体下移；新增 1280px/1100px/900px 级别的紧凑规则，收起快速跳转文字并限制工作区选择器宽度，1440/1280/1200/1100px 顶栏均恢复为 61px 单行。移动端主导航入口改为明确的等宽网格项并允许长标签安全换行；移动页面隐藏重复的页级眉题，保留主标题和分区导航。路由切换在无 `h1` 的页面落到 `main` 时补充可见 `:focus-visible` 轮廓。
- **实际结果**：1440/1280/1200/1100px 主工作区页面 `scrollWidth` 均等于视口宽度，顶栏高度均为 61px；390px 的计划、目录、资料库、成果资产、设置页均 `scrollWidth=390`，移动主导航默认收起，打开后 6 个入口高度一致，Escape 关闭恢复 `aria-expanded=false`。修复后计划与目录的重复 `.cat-eyebrow` 在移动端均隐藏，成果资产和设置页保持 0 个可见重复眉题。
- **验证**：`npm run typecheck --workspace apps/web` 通过；`git diff --check` 通过。Preview MCP Browser pane 仍未启用，真实页面证据来自本机 Playwright 只读访问现有 3000 服务；该用户进程未停止或重启。本轮改动尚未提交、未推送。

## 2026-12-30 真实页面导航层级收口复核

- **范围**：在本机主体验 Web `http://127.0.0.1:3000` 以本地预置演示账号只读复核资料库 `/assets`、品牌与商品 `/catalog`、成果资产 `/library`、工作区设置 `/settings` 与协作邀请 `/cooperations/list`；未执行创建、修改、状态转换、上传或确认类业务操作。
- **结果**：Playwright 在 1440、768、390 三档视口逐页核对，所有页面 `document.documentElement.scrollWidth === innerWidth`（分别为 1440、768、390），页面标题和分区路由均存在。移动端 `.section-navigation` 保留全部兄弟路由并在协作邀请页以 `clientWidth=350 / scrollWidth=451 / overflow-x=auto` 单行滚动；资料库、目录、成果资产、设置页的分区链接未被隐藏。重复眉题在成果资产和设置移动首屏按预期收起，主标题仍保留；成果资产页内部首个 Tab 已显示为“已登记成果”。
- **交互**：390px 下主导航默认 `display:none` 且 `aria-expanded=false`；点击“打开导航”后显示 6 个入口，按 Escape 关闭并恢复 `aria-expanded=false`。这确认全局导航没有被误删，兄弟页面仍可从紧凑分区导航进入。
- **静态检查**：`npm run typecheck --workspace apps/web` 已通过；`git diff --check` 已通过。Preview MCP Browser pane 在本机仍未启用，因此本次证据来自本机 Playwright 只读访问现有 3000 服务，未宣称 Preview 面板截图；用户进程占用的 3000 服务未停止或重启。

## 2026-12-30 真实页面视觉走查

- **环境**：复用本机已运行的主体验 Web `http://127.0.0.1:3000`，使用本地预置演示账号登录后只读检查；未执行创建、修改、状态转换、上传或确认类业务操作。实际访问品牌工作区的资料库 `/assets`、品牌与商品 `/catalog`、基本设置 `/settings`，并由独立走查覆盖资料库、成果资产、资源排期、协作邀请、内容计划等页面的桌面 1440、平板 768、移动 390，以及 light/dark 主题。
- **结果**：目标页面均真实渲染当前预置数据；桌面 `scrollWidth=1440`，移动 `scrollWidth=390`，未发现本轮样式导致的横向溢出。资料库媒体画布、目录索引、设置主编辑面板与资源排期层级在真实页面中可见；明暗主题对比正常；首个 Tab 的“跳至主要内容”有可见 2px 焦点轮廓。资料库移动端上传、搜索、筛选布局最顺畅；设置页移动端两张信息卡纵向堆叠清晰。
- **观察**：资料与管理页面在移动端顶部仍会显示全局导航、模块页签和页面标题，首屏垂直占用偏高；资料库/目录/成果资产存在重复的导航文字，属于信息架构与文案收敛项，不是本轮视觉样式回归。协作邀请筛选与内容计划页签在窄屏依赖横向滚动，但未发现内容被截断。
- **限制**：Preview MCP Browser pane 未启用；本次真实页面证据由本机 Playwright 只读浏览器访问现有 3000 服务获得，未宣称 Preview 面板截图。现有 3000 服务由用户进程占用，未停止或重启。

## 2026-12-30 协作焦点与资料/管理页面层级收口

- **范围**：不改变业务接口、权限、确认语义或昼夜令牌；收敛协作列表行的 hover/focus-within，移除鼠标切换协作与路由标题落点的装饰性苔绿色大框；为协作与目录筛选槽补充纸面 hover；设置/账户页改为主编辑面板 + 轻量身份侧栏，资料库/目录媒体画布和资源排期减少整块灰面，保留键盘焦点与 reduced-motion 规则。
- **验证结果**：`npm run typecheck --workspace apps/web` 退出 0；`npm run test --workspace apps/web -- --test-name-pattern='messaging|shell|modern'` → **472 项：458 通过、0 失败、14 环境跳过**；`git diff --check` 退出 0。
- **限制**：本机 Preview MCP 仍未启用，未获得浏览器面板截图或 DOM/CSS 实时检查；因此本条不宣称真实 Preview 视觉截图已通过。未提交、未推送；工作树中还包含此前自主 UX 审计与控件统一改动，本轮未擅自拆分或覆盖用户已有修改。

## 2026-12-30 全站下拉与成员选择视觉统一

- **范围**：新增根布局级 `SelectEnhancer`，直接增强真实原生 `<select>` 的苔原/潮池视觉、选中勾选、字符检索、键盘操作、Escape/外部点击关闭、禁用态和减少动态效果；复杂选项菜单挂在当前 dialog 或 body，避免 top-layer 遮挡。真实 select 继续承担表单、读屏、程序化聚焦、`selectOption` 与原有 onChange 语义。消息“成员可见范围”改为整行可点击的原生 checkbox 选择项，保留 `fieldset disabled`、选中集合与确认写入逻辑。独立复核确认并修复了旧代理层的 dialog 遮挡、透明焦点、重复无障碍控件和缺少字符检索问题。
- **验证结果**：`npm run typecheck` 退出 0；`npm run test --workspace apps/web -- --test-name-pattern='messaging|shell|modern'` 退出 0；`git diff --check` 退出 0。`tests/e2e/messaging-ui.spec.ts` 修正真实 checkbox 可见性后最终 **49 passed / 0 failed（24.0s）**；此前一次 P3 超时单独重跑也通过，属于测试时序抖动，不是控件回归。`tests/e2e/package-g.spec.ts` 未进入筛选断言，因隔离平台 API 在 readiness 前退出；不是产品断言失败，未将其计入通过。独立控件审查工作流已启动，结果待返回。
- **限制**：本机 Preview MCP 未启用，未宣称获得 Preview 面板截图；未提交、未推送；未修改既有截图基线文件。全站下拉的普通选择行为由原生控件保留，复杂多选/搜索控件没有被强行替换。

## 2026-12-29 三端自主 UX 审计与高影响修复

- **审计范围**：品牌工作台/项目/内容计划、创作者工作台/制作项目、平台用户/公开内容/投诉与共享壳层；以 `frontend-design` 指导和现有「苔原与潮池」系统为约束，先做代码审计，再补页面行为回归，不改变业务接口、权限或确认规则。
- **已修复**：移动端主导航 Escape/外部点击关闭与焦点回收；路由标题焦点可见；吸顶顶栏下的分区锚点统一留出滚动空间；内容计划月历补齐 grid 语义、星期列、日期单元格和当前日期；夜间计划事件改用语义化潮池前景/背景；平台用户移动端显示平台权限、账户详情补权限事实、暂停使用危险层级；公开内容与投诉详情自动聚焦标题；创作者成员工作台标题与侧栏统一为“团队协作”。
- **验证结果**：`npm run typecheck` 退出 0；平台账户与公开治理定向 React HTTP 回归在 390/1024/1440/1920 四档通过；计划列表/日历四档回归通过；平台账户与公开治理截图测试会写入既有基准文件，未将截图更新视为产品变更。一次合并定向命令中的投诉 harness 在 Node 24 解析目录时以 `EISDIR` 失败，计划业务链另有既有“新建计划”重复按钮严格定位失败；两者均非本次 UI 实现失败，已分别保留为测试基础设施/旧定位问题。
- **当前状态**：产品代码与测试改动未提交、未推送；浏览器 Preview MCP 在本机未启用，未宣称已获得 Preview 面板截图；现有本地 9001 隔离角色预览与 3000 主开发服务未停止。

## 2026-12-29 首次公共平台管理员授权、最小脱敏安全日志与 X-04 本地生产级收口

- **范围与用户决策**：用户要求「完成收口」，并明确：首次公共平台管理员为 `xuannanche@outlook.com`；公开内容审核采用“发布后限制/下架即算审核”，不做发布前审批；新增最小脱敏安全日志（平台授权/撤销、账户状态、公开内容处置、投诉办理，不存私有正文/原因/令牌/原始错误，带保留期与清理）；X-04 做本地生产级收口（生产构建、全栈容器、备份恢复演练、容量/性能与安全检查；不做公网部署）。台账见 `docs/acceptance/2026-12-29-X04-local-release-closure.md`。
- **实现**：新增迁移 `0039_platform_security_events` 与 `platform_security_events` 表（只含时间、操作人/对象/操作记录 UUID、受控动作/结果；迁移回填历史并守卫降级）；`security_log.record` 与平台账户/公开治理/投诉/管理员授权写操作同事务写入且幂等重放不重复；读取接口 `GET /api/v1/platform/operations/security-events` 仅当前有效平台管理员可读，支持动作筛选、1—100 分页、保留期（默认 90 天、范围 1—3650）；Worker 新增 `bcp.security.cleanup` 分批物理清理并以 `security_cleanup_unavailable` 脱敏；前端在“平台管理 → 运行与用量”新增只读“安全日志”页签、筛选/分页/空状态/迟到响应保护。公开内容页补充发布后审核语义说明。同步 `docs/module-01-contract.md`、`docs/功能说明.md` 第 38/39/41/42/71 节、OpenAPI 与生成类型。
- **首次公共授权**：本地主库 `platform_administrators` 仅 `xuannanche@outlook.com` 有效，旧临时演示管理员已撤销；凭据仅在 0600 本机私有文件，不打印、不入库文档。迁移与普通注册不创建管理员。安全事件 3 条（2 grant、1 revoke）。
- **后端定向回归（真实 PostgreSQL）**：`bash -c 'source scripts/common.sh && read_local_environment && cd apps/api && TEST_DATABASE_URL="$DATABASE_URL" ../../.venv/bin/python -m pytest tests/test_platform_operations.py tests/test_platform_accounts.py tests/test_platform_accounts_schema.py tests/test_public_governance.py tests/test_public_governance_schema.py tests/test_complaints.py tests/test_worker.py tests/test_worker_cli.py tests/test_architecture_inventory.py -q'` → **215 passed, 0 failed, 3 warnings in 282.49s（0:04:42，无跳过）**，日志 `.runtime/logs/backend-targeted.log`。独立复核后针对整改复跑 `tests/test_platform_accounts.py tests/test_platform_operations.py tests/test_worker.py tests/test_integration.py::test_migration_roundtrip_and_metadata` → **92 passed, 2 warnings in 77.10s**（`.runtime/logs/backend-review-fixes.log`）。未重跑全仓后端套件（规模大且耗时约一小时）。
- **前端与契约**：`npm run typecheck` 退出 0；`node --test apps/web/tests/*.test.mjs` → **472 项：458 通过、0 失败、14 环境跳过**（`.runtime/logs/web-tests.log`）；`npm audit --omit=dev --audit-level=high` 退出 0、漏洞总数 0（`.runtime/logs/npm-audit.json`）；`.venv/bin/python -m pip check` 无破损（本机未装 `pip-audit`）；生产构建 `BCP_ISOLATED_PREVIEW=1 NODE_ENV=production npm run build` 通过，59 条路由，私有文件/开发文档违规 0（`.runtime/logs/web-prod-build.log`）。
- **真实页面/契约 E2E**：`tests/e2e/platform-operations.spec.ts` → **1 passed (8.8s)**（安全日志状态切换、secret reason 不泄露、筛选、三视口截图 `.runtime/roles/operations-security-{1440,1024,390}.png`）；`tests/e2e/platform-accounts-ui.spec.ts` → **25 passed (19.1s)**（`.runtime/logs/e2e-platform-accounts.log`）；`tests/e2e/public-governance-ui.spec.ts` → **28 passed (21.1s)**（`.runtime/logs/e2e-public-governance.log`）；`tests/e2e/roles-platform-admin.spec.ts` → **1 passed (6.1s)**（`.runtime/logs/e2e-roles-platform-admin.log`，按约定设 `WEB_BASE_URL=http://127.0.0.1:9001`）。修复两个合成 harness 在 Node 24 的解析缺陷（只接受真实文件、`@swc/helpers` 走 CJS、平台导航 session mock）及治理确认未知状态重试按钮的严格定位歧义。另在运行中的主开发栈（Web 3000 / API 8000）用目标管理员真实浏览器登录并打开安全日志，显示 4 个 DOM 行（1 表头 + 3 条记录），无页面错误。
- **X-04 全栈容器与可移植性修复**：独立项目 `bcp-x04-local`（`infra/full-stack.compose.yaml`，环境 `.runtime/x04-local.env` 0600）使用当前源码构建生产镜像并从空卷启动；PostgreSQL 17、Redis 7、迁移 `0039_platform_security_events`（退出 0）、API、Next 生产前端、Worker、beat 均健康，Worker ping 返回 pong；仅 127.0.0.1:9051/9052 发布，db/redis 无主机端口。`infra/api.Dockerfile` 增加 `chmod -R a+rX /app/apps/api` 修复非 root 容器读取 0600 仓库源码/配置；`infra/init-full-stack-db.sh` 补 100755 执行位修复容器 init 的 bad interpreter 失败。
- **恢复演练**：迁移前备份 `.runtime/backups/pre-0039-20261229-135644.dump`；迁移后 `bcp.dump`（3,261,691 字节，4,149 restore entries）恢复至临时库，对 88 张 public 表共 7,640 行逐表核对与源库一致（mismatches {}），双方 Alembic 版本 `0039_platform_security_events`、安全事件 3 条，临时恢复库已删除；媒体 312 文件 145,276,299 字节，tar 恢复逐文件 SHA-256 清单 `cmp` 一致（SHA-256 `7b1b26242a5b304b5fffb7f75eaebea3ecd4bff421d23559acca780c25b85110`）。
- **本地合成性能**：`.runtime/x04_load.py` 16 并发、每目标 240 请求：`/health/ready` 0 错误、786.74 rps、p95 33.52 ms；经 Web 代理已登录品牌列表 0 错误、476.53 rps、p95 44.07 ms；`/login` 0 错误、600.74 rps、p95 31.93 ms（`.runtime/logs/x04-perf.json`）；`bcp` 约 12 MB / 88 表，容器稳态内存约 0.7 GiB（`.runtime/logs/x04-security.json`）。只作本地短时合成探测，不代表生产容量。
- **安全探测**：未认证平台接口 401、错误 Origin 写请求 403、生产 Web `/dev/project` 404、注册 Cookie `HttpOnly; SameSite=lax`、`nosniff`/`no-referrer` 响应头、74 行容器日志中随机口令/合成邮箱/合成密码与 Bearer 令牌命中均 0（`.runtime/logs/x04-security.json`）。已知差距：本地栈 HTTP/`ENVIRONMENT=development`/`COOKIE_SECURE=false`，无 CSP/HSTS/X-Frame-Options/Permissions-Policy，`server: uvicorn`，db/redis 未启 no-new-privileges、根文件系统非只读、未 cap_drop；不宣称公网生产安全。
- **浏览器冒烟与后端重启**：完整栈 9051 生产 Web 真实浏览器注册、建工作区、进入概览 0 页面错误（`.runtime/logs/x04-smoke.json`）；主开发栈 8000 后端已重启加载当前代码，目标管理员登录 200、`/platform/operations/security-events` 200（total 3、retention_days 90）、`/platform/users` 与 `/platform/content` 200（凭据未打印）。
- **架构与门禁**：`export_architecture.py`、`--check` 退出 0（api_operations=291、business_operations=289、fields=977、foreign_key_constraints=243、pages=50、tables=87）；`check-architecture.mjs --record` 退出 0，A 设计门禁按当前工作树重签（sourceHash `4e482c0e49ed0dc5f98f3e42194b36d0875b0a6d25fc3209e3b373d99c11b5f3`）。B 运行门禁 `B-runtime-gate.json` 仍为 2026-12-18 历史快照，`config.py`/`worker.py`/`api.Dockerfile`/`init-full-stack-db.sh` 变化使其哈希失效；项目中心如实判为待核查，本轮不伪造重签。
- **清理**：停止全仓后端 pytest 时遗留的 5 个 `test_<32hex>` 随机 schema 已在确认无活动连接后全部 DROP（主库剩余 0）。MCP 锁定工具未变更。
- **独立复核与整改**：首轮独立复核报告 `docs/acceptance/2026-12-29-X04-independent-review.md` 确认 3 个 medium 缺陷（M1 Worker SAFE_ERRORS 缺安全清理码、M2 迁移往返测试表集合缺 `platform_security_events`、M3 CLI 授权/撤销事件把目标记为操作人且无变化重复写）与 2 个 low（功能说明第7节旧容器措辞、Worker/浏览器覆盖缺口），已全部整改并补测试：Worker 安全码进入 `SAFE_ERRORS` 并由新测试覆盖；`test_integration.py` head 表集合加入新表且实际通过；`platform_admin.change_grant` 仅状态变化时写审计/安全事件且 `actor_id=NULL`，迁移回填同步为空操作人，主库 3 条既有事件已更正；功能说明第7节措辞区分本地 X-04 验证与未完成的公网/TLS/B 重签；E2E 增加发布后审核文案断言。复审报告追加“复审记录”并返回 **COUNT_UPGRADE: APPROVE / BLOCKERS: 0**（2026-12-29）；据此角色计数同步为品牌端-角色（4/4）、创作者端-角色（4/4）、**平台管理端-角色（1/1）**，固定分母不改，仅限本地 X-04 范围，不代表公网/TLS 部署或 B 门禁重签。
- **项目中心与本地手册同步（最终回归）**：`apps/web/src/app/dev/project/_server/catalog.ts` 当前状态更新为 2026-12-29 收口（首次公共授权、发布后审核语义、最小脱敏安全日志、X-04 本地生产级收口、独立复核复审 `APPROVE/0`、平台管理端 1/1），新增 `x04-local-closure` 批次与收口/复核证据文档链接，X-04 主线改“done（本地生产级收口）”，暂停项改为公网/TLS 与 B 历史门禁未重签；历史批次中的 0/1 保留为当时记录。`dashboard.tsx` 总览 gate 与宏观规划文案同步，角色计数改按数据展示 9/9。`docs/本地体验操作手册.md` 第5/7/8节改为当前公共管理员与凭据私有文件，删除“体验完撤销公共管理员”的旧指令。最终回归：`npm run typecheck` 退出 0（`.runtime/logs/web-typecheck-final.log`）；全量前端 Node 472 项（458 通过/0 失败/14 环境跳过，`.runtime/logs/web-tests-final.log`）；项目中心 Node 6/6（`.runtime/logs/project-center-node-20261229.log`）；项目中心两个 E2E 在 9001 隔离预览 **8 passed、1 skipped（J/K/N/O/P 源绑定历史门禁跳过）、0 failed**（`.runtime/logs/e2e-project-center-final.log`；主开发 3000 因启动目录未加载独立角色配置文件，`/dev/creator-roles` 返回 404，按手册约定改在 9001 运行）。
## 2026-12-28 Q7 全链回归、独立对抗复核整改与独立确认复核（首轮对抗 23 条/18 个唯一问题、首轮确认 9 条、第二轮确认 13 条原始发现/9 个唯一问题、第三轮确认 11 条原始发现/3 个唯一问题、第四轮确认 16 条原始发现/11 个唯一问题、第五轮确认 5 条原始发现/4 条确认问题已整改且 1 条驳回、第六轮确认 3 条确认发现/2 个唯一缺陷、第七轮确认 7 条确认发现/4 个唯一缺陷、第八轮确认 7 条确认发现/6 个唯一缺陷均已整改，第九轮独立确认复核返回 4 条原始发现（对抗核验另新增 2 条同源重复确认，共 6 条确认发现、4 个唯一缺陷：说明书第六轮客户端计数误写、项目中心两个 E2E spec 角色计数与旧文案陈旧、项目中心仪表盘旧角色计数与“非角色完成”文案）已整改，第十轮独立确认复核返回 2 条确认发现（2 个唯一缺陷：说明书顶部现状摘要遗漏第九轮整改、项目中心仪表盘 gate 标题仍写“联调验收（RAG暂停）”）已整改，第十一轮独立确认复核返回 2 条原始发现（对抗核验另新增 1 条同源重复确认，共 3 条确认发现、2 个唯一缺陷：说明书宏观规划行旧轮次状态（仍把第十轮列为待确认、主线仅写到第八轮）、Q7 台账第十轮整改行引述项目中心仪表盘 gate 标题插入编辑性短语与代码不一致）已整改，第十二轮独立确认复核 5 个确认维度均 clean、对抗核验新增 1 条确认发现（1 个唯一 low 缺陷：Q7 台账第 12、13 节记录了仓库源码与日志中不存在的更早 gate 标题阶段，与第十轮记录的“第十一轮待执行”及时间线不一致）已整改，第十三轮独立确认复核 3 个确认维度返回 3 条同源确认发现（1 个唯一 low 缺陷：验证记录第 12 行架构重导出轮次仍写第十一轮，应为第十二轮；三个确认维度均指向同一处，对抗核验无新增发现）已整改，第十四轮独立确认复核 clean（5 个确认维度均 0 条原始发现，对抗核验 0 条新增发现，0 条确认发现），Q7 全链回归与独立确认复核闭合完成（2026-12-29））

- **范围与授权理解**：用户「继续往后推进吧，一直推进就行先不用我人工的意见」作为继续 Q 路线图的授权；本轮执行 Q1—Q6 全链回归、真实页面合并回归、文档/契约/角色说明同步与独立对抗复核整改，不新增角色、不接外部生成/嵌入 API、不安装系统级依赖、不改生产部署。详见 `docs/acceptance/2026-12-28-Q7-full-chain-review.md`。固定计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**。**Q7 与 Q 整体完成已于 2026-12-29 按第十四轮独立确认复核 clean 闭合；不宣称完整部署验收或平台管理员完成。**
- **首轮独立复核与整改**：独立对抗复核工作流 `wf_f56ba953-6a6`（任务 `wfi0rogpv`，5 个维度、10 个审查/核验代理）确认 **23 条发现（18 个唯一问题，含 3 组共 8 条跨维度重复、折叠 5 条重复记录）**，已全部修复并补回归：任务资料检索所有返回路径增加最终终止/来源指纹围栏（移除会与既有来源并发测试死锁的共享行锁）；迁移 head 表集合补 `evidence_index_runs`；Worker 安全错误码保留 Q6 码并脱敏未知异常；Celery `visibility_timeout` 统一 600 秒；功能说明清理周期更正为默认每 60 秒；功能说明第 45 节与 Q5 存储声明更正；嵌入客户端新增墙钟截止时间/分块读取与溢出/维度严格校验；过期生成回收写入真实延迟并计入平均耗时；`PageWorkspace.evidence_closed` 驱动终止后清空旧检索结果；前端证据/清理解析器严格类型与模式校验；界面渲染本地化“入选原因”；架构导出与 A 门禁重签；Q5 设计/计划头部状态更正。
- **独立确认复核与整改**：首轮确认复核 `wf_1b51de63-133`（任务 `wf8218ebo`）确认 **9 条问题**（嵌入不可用降级分支补选择后 `final_fence()` 并扩为 4 路径参数化＋8 条文档/目录/静态架构/手册/证据口径），均已整改；第二轮确认复核 `wf_cbeb30a7-509` 返回 13 条原始发现（4 组重复折叠为 9 个唯一问题：A 门禁/前端日志口径、round-129 与容器栈“当前源码”、功能说明第 17 节旧 RAG 文案、状态摘要遗漏首轮 9 条时态、Q6 台账围栏描述、Q7 台账旧哈希/目录声明、前向引用），均已整改；第三轮确认复核 `wf_575c76c4-953`（任务 `wv89khd6l`）返回 11 条原始发现（均 CONFIRMED，折叠 3 个唯一问题：轮次状态滞后、Q6 围栏描述过宽、E2E 日志早于降级分支围栏修复），均已整改并精确 Q6 围栏描述、重启隔离 API 9002 重跑 8-spec 107 项；第四轮确认复核 `wf_66f3d7a1-0d2`（任务 `w3twz546z`）返回 16 条原始发现（均 CONFIRMED，折叠 11 个唯一问题：嵌入与页面生成客户端慢速滴流响应头墙钟超时绕过、功能说明两处旧轮次状态、Q7 台账旧 `sourceHash`（3 条重复）、Q5 计划提案落库表述、verification 第三轮整顿时序表述、Q 规格设计基线时态、项目中心容器栈限定语遗漏、项目中心焦点下一步陈旧、E2E 107 项范围口径过宽、未提交/未推送范围与 Git 事实不符），均已整改并新增两客户端慢速滴流响应头超时回归（第三轮整改时曾先将全局状态更新为“第二轮 13 条原始发现/9 个唯一问题已整改、第三轮确认待执行”，第三轮发现整改后再更新为“第三轮 11 条原始发现（3 个唯一问题）已整改、第四轮独立确认复核待执行”，第四轮整改后更新为“第四轮 16 条原始发现（11 个唯一问题）已整改、第五轮独立确认复核待执行”；第五轮整改后更新为“第五轮独立确认复核 5 条原始发现（4 条确认问题已整改、1 条驳回）已整改、第六轮独立确认复核待执行”；第六轮整改后更新为“第六轮独立确认复核 3 条确认发现（2 个唯一缺陷：两客户端截断 Content-Length 未校验）已整改、第七轮独立确认复核待执行”；第七轮整改后更新为“第七轮独立确认复核返回 5 条原始发现（对抗核验另新增 2 条同源重复确认，共 7 条确认发现、4 个唯一缺陷）已整改、第八轮独立确认复核待执行”；第八轮整改后更新为“第八轮独立确认复核返回 4 条原始发现（对抗核验另新增 3 条确认发现，共 7 条确认发现、6 个唯一缺陷：页面生成慢速响应体到期超时误分类、区块生成 block_id 不一致检查先于授权与生命周期、类型检查日志为空、嵌入离线测试日志过期、生成离线测试日志过期、无关 accepted-library 截图被误改）已整改、第九轮独立确认复核返回 4 条原始发现（对抗核验另新增 2 条同源重复确认，共 6 条确认发现、4 个唯一缺陷：说明书第六轮客户端计数误写、项目中心两个 E2E spec 角色计数与旧文案陈旧、项目中心仪表盘旧角色计数与“非角色完成”文案）已整改，第十轮独立确认复核返回 2 条确认发现（2 个唯一缺陷：说明书顶部现状摘要遗漏第九轮整改、项目中心仪表盘 gate 标题仍写“联调验收（RAG暂停）”）已整改，第十一轮独立确认复核返回 2 条原始发现（对抗核验另新增 1 条同源重复确认，共 3 条确认发现、2 个唯一缺陷）已整改，第十二轮独立确认复核 5 个确认维度均 clean、对抗核验新增 1 条确认发现（1 个唯一 low 缺陷）已整改，第十三轮独立确认复核 3 个确认维度返回 3 条同源确认发现（1 个唯一 low 缺陷）已整改，第十四轮独立确认复核 clean（5 个确认维度均 0 条原始发现，对抗核验 0 条新增发现，0 条确认发现），Q7 全链回归与独立确认复核闭合完成（2026-12-29）”）。第五轮确认复核 `wf_9a57918d-997`（任务 `w029s5ymy`）返回 5 条原始发现，经对抗核验 4 条确认问题已整改（`q7-backend-connect-watchdog-gap` 两客户端看门狗提前到连接前并覆盖套接字创建/TCP 连接/TLS 握手并各补挂起连接回归，`DOC-CONFIRM5-02` verification A 门禁措辞，`DOC-CONFIRM5-01` verification 第三轮整顿时序说明，`project-center-test-commented-assertions` 项目中心 Node 测试被行内注释吞掉的 6 条断言恢复）、1 条关于历史变更日志“未提交”表述的发现被驳回；第六轮确认复核 `wf_926b5f3a-e1b`（任务 `w66et4rhk`）5 个确认代理返回 2 条原始发现、对抗核验另新增 1 条同源重复确认，共 3 条确认发现（2 个唯一缺陷：嵌入与页面生成客户端 `_read_body` 未校验未满足的 `Content-Length`，声明长度不足的截断 200 即使前缀是完整合法 JSON 也被接受），均已整改（`read1` 返回空后检查 `response.length`，未满足分别按 `EmbeddingUnavailable` / `GenerationInvalidResponse` 拒绝，并在 `embed/generate` 与 `health` 各补回归共 4 项，定向客户端 **54 passed**）；第七轮确认复核 `wf_8c2979d7-4ca`（任务 `wq3econt9`）5 个确认代理返回 5 条原始发现，对抗核验另新增 2 条同源重复确认，共 7 条确认发现、4 个唯一缺陷，均已整改（嵌入测试假服务 2 参 `good_response` 直接作 3 参 responder 导致 `embed` 截断与慢速响应头/响应体回归真空，改用 3 参 `good_route` 并以 `server.served` 断言响应实际发送；契约生成超时范围更正为 `0 < t <= 180s`；项目中心 Q7 活跃摘要补齐第五轮并同步断言；架构图争议表述更正为 K 专项已实现并重签 A 门禁；定向客户端 **54 passed in 24.26s**）；第八轮确认复核 `wf_96874c72-b2b`（任务 `w0r09v9dd`）5 个确认代理返回 4 条原始发现，对抗核验确认 4 条并另新增 3 条确认发现（1 条类型检查日志为空同源重复、2 条新增离线生成日志过期与无关截图被修改），共 7 条确认发现、6 个唯一缺陷，均已整改（页面生成 `_read_body` 到期检查先于 Content-Length 检查并新增确定性回归；区块生成 `block_id` 不一致检查后移到授权与版本校验之后并补品牌/查看者/非负责人/锁定/归档/终止回归；以 `npm run typecheck` 脚本重跑非空类型检查日志；重跑并刷新 Q2/Q5 离线测试日志；恢复被误触全量 E2E 改写的四张 accepted-library 截图；定向客户端 **55 passed in 24.57s**、合并后端 **292 passed**）；第九轮独立确认复核 `wf_9008fc46-195`（任务 `w0e3dqlvt`）5 个确认代理返回 4 条原始发现，对抗核验另新增 2 条同源重复确认，共 6 条确认发现、4 个唯一缺陷，均已整改（说明书第六轮客户端计数更正为 54 项；项目中心仪表盘角色计数改为按数据计算并移除“九角色未完成”“非角色完成”旧文案；两个项目中心 E2E spec 更新为当前角色/文案并断言旧文案消失；重跑前端 468 项/非空类型检查/项目中心 Node 6 项/10 个 spec 合并 115 passed、1 skipped；重导出 A 门禁 sourceHash `7ada00d1589a4075589ffb4eb700c410ac9a9bce73d75c8eb418f066202610ab`）；第十轮独立确认复核 `wf_d7b98c94-cc1`（任务 `w0amjdysh`）5 个确认代理仅 docs-claims 返回 2 条原始发现，对抗核验确认全部 2 条且未新增发现（`newFindings: []`），共 2 条确认发现、2 个唯一缺陷（均 low），均已整改（说明书第 9 行顶部现状摘要补入第九轮已整改并更新为“首轮至第十轮…已整改、第十一轮…待进行”；项目中心仪表盘 gate 标题改为当前 Q7 全链回归与独立确认复核并去除旧“联调验收（RAG暂停）”标题，E2E 增加标题断言与 `.pc-gate` 旧标题消失断言；首次 E2E 重跑因整页旧文案断言误命中说明书历史引用失败，收紧作用域后复跑通过；重跑前端 468 项/非空类型检查/项目中心 Node 6 项/10 个 spec 合并 115 passed、1 skipped；重导出 A 门禁 sourceHash `2800477e6d44b556269c96be9923a3bc7d7f4e3531f6240e95ae7f5242815df5`）；第十一轮独立确认复核 `wf_4a3dbd42-5dd`（任务 `waz9mftpk`）5 个确认代理仅 docs-claims 返回 2 条原始发现，对抗核验确认全部 2 条并另新增 1 条同源重复确认，共 3 条确认发现、2 个唯一缺陷（均 low），均已整改（说明书宏观规划行改为待第十二轮确认完成、主线写明首轮至第十一轮整改完成；Q7 台账第十轮整改行改引实际 gate 标题并另注历史改名；活动状态同步第十二轮待执行（第十二轮整改后当前已同步为第十三轮待执行）；重跑前端 468 项/非空类型检查/项目中心 Node 6 项/10 个 spec 合并 115 passed、1 skipped；重导出 A 门禁 sourceHash `732ac40d80f6c2394e88cc229479dc1310d786ca23c01090ed30cadfccb49050`）；第十二轮独立确认复核 `wf_02f42699-16e`（任务 `wh71c1272`）5 个确认维度均 clean，对抗核验 verifier1 新增 1 条确认发现（1 个唯一 low 缺陷：Q7 台账第 12、13 节记录了仓库源码与日志中不存在的更早 gate 标题阶段，与第十轮记录的“第十一轮待执行”及时间线不一致）、verifier2 未新增发现，共 1 条确认发现已整改（Q7 台账第 12、13 节移除无证据历史表述并改引实际标题与后续更新；项目中心仪表盘 gate 标题更新为当前 Q7 全链回归与独立确认复核（第十三轮待执行），E2E 同步；重跑前端 468 项 454 通过/14 跳过、非空类型检查、项目中心 Node 6 项、10 个 spec 合并 115 passed/1 skipped，日志 e2e-combined-twelfthround.log；重导出 A 门禁 sourceHash `56cdbdcd8c8f741672e2e97b37fd70bbf0f1ba3ff5303f8bf828ab00be22041e`）；第十三轮独立确认复核 `wf_e4fd9533-857`（任务 `w2d6ynai3`）3 个确认维度返回 3 条同源确认发现（1 个唯一 low 缺陷：验证记录第 12 行架构重导出轮次仍写第十一轮，应为第十二轮；code-tests、catalog-tests clean，对抗核验无新增发现），共 3 条确认发现已整改（docs/verification.md 第 12 行改为“第十二轮整改后”并同步活动轮次状态、目录、仪表盘与 E2E；重跑前端 468 项 454 通过/14 跳过 2.32s、非空类型检查 54 字节、项目中心 Node 6 项 183.71ms、10 个 spec 合并 115 passed/1 skipped，日志 e2e-combined-thirteenthround.log；重导出 A 门禁 sourceHash `59512467f03d5713d28522c7dfa9fe0806bdf950119d264605d5e32d8ac4d5e4`）；第十四轮独立确认复核工作流 `wf_53bd5e16-395`（任务 `wj0g635sp`，7 个代理）返回 clean=true，5 个确认维度（code-tests、docs-claims、catalog-tests、evidence-arch、scope-security）均 0 条原始发现，对抗核验 0 条新增发现、0 条确认发现，Q7 全链回归与独立确认复核闭合完成（2026-12-29；逐条见 Q7 台账第三至十六节）。
- **全链回归补充发现**：真实页面合并回归发现 `tests/e2e/u04-detail-page-revision.spec.ts` 仍用旧 `textbox` 角色定位已改为 `type="search"` 的任务资料检索输入；更新为 `searchbox` 后单跑 **1 passed（17.2s）**，8-spec 合并回归通过。此为旧定位器问题，非业务功能回归。
- **后端与离线实跑**：真实 PostgreSQL 合并后端套件（含 Q1 原始 22 项）第八轮整改后重跑 **292 passed / 2 warnings / 287.08s（4:47）**（日志 `.runtime/long-task/round-q7/backend-combined-eighthround.log`；2 条警告为既有 Starlette httpx 弃用 1 条与既有 Pydantic `UnsupportedFieldAttributeWarning` 1 条（`test_detail_pages`），均非本轮新增测试失败；其中 `test_q6_lifecycle.py` 共 **10 passed**；第八轮新增页面生成慢速响应体到期分类回归 1 项与区块生成 `block_id` 授权/生命周期顺序回归 1 项，合并后端用例由 290 增至 292、定向客户端由 54 增至 55；第七轮修复嵌入测试假服务 2 参 `good_response` 直接作 3 参 responder 导致的真空回归并补 `server.served` 断言；第六轮新增嵌入与页面生成 `embed/generate` 与 `health` 的截断 Content-Length 回归 4 项；第五轮新增挂起连接墙钟看门狗回归 2 项；第四轮新增慢速滴流响应头墙钟超时回归 2 项；首轮共享锁导致的并发测试死锁已改写至无死锁并完整重跑通过；第七轮当时结果 **290 passed / 2 warnings / 283.72s（4:43）**（`backend-combined-seventhround.log`）、第六轮当时结果 **290 passed / 4 warnings / 289.62s（4:49）**（`backend-combined-sixthround.log`）、第五轮当时结果 **286 passed / 1 warning / 295.30s（4:55）**（`backend-combined-fifthround.log`）与第四轮当时结果 **284 passed / 1 warning / 284.27s（4:44）**（`backend-combined-fourthround.log`）仅保留为历史记录）；定向客户端测试 **55 passed in 24.57s**（日志 `.runtime/long-task/round-q7/client-tests-eighthround.log`）；Q2—Q5 离线 `scripts/embedding-pilot/tests` **43 passed, 3 skipped, 25 subtests passed**、`scripts/generation-pilot/tests` **15 passed, 3 skipped, 15 subtests passed**（第八轮已按最终源码重跑并刷新 `.runtime/long-task/round-q7/offline-*-pilot-tests.log`）；Q2/Q5 专用 venv 真实模型契约各 **3 passed（11.72s / 9.91s）**。第九轮至第十四轮均未修改 `apps/api` 源码与离线脚本，未重跑该套件与离线测试，沿用第八轮最终后端源码日志（日志修改时间晚于后端源码最终修改）。
- **前端与类型检查**：最终闭合工作树重跑 `npm run test --workspace apps/web` → **468 项 454 通过 / 0 失败 / 14 环境跳过（2.35s）**；`npm run typecheck --workspace apps/web` 退出 0（日志 54 字节，含 npm 脚本头与 `tsc --noEmit`，非空）；项目中心定向 Node 单测 **6 passed（180.61ms）**（日志 `.runtime/long-task/round-q7/frontend-tests-final-closure.log`、`frontend-typecheck-final-closure.log`、`project-center-node-final-closure.log`；第十三轮日志 `*-thirteenthround-pending.log` 与更早各轮日志保留为历史记录）。
- **真实页面合并回归**：在隔离验收 Web 9001 上按最终闭合工作树合并重跑 **10 个 spec 共 115 passed / 1 skipped / 0 failed（1.7m，退出 0）**（日志 `.runtime/long-task/round-q7/e2e-combined-final-closure.log`，`test-results/.last-run.json` 为 `status: passed`、`failedTests: []`；第十三轮、第十二轮、第十一轮与第十轮日志 `e2e-combined-thirteenthround.log`、`e2e-combined-twelfthround.log`、`e2e-combined-eleventhround.log`、`e2e-combined-tenthround.log` 及第十轮首次重跑作用域修正记录保留为历史）。**口径拆分（如实）**：8 个既有 spec 共 **107 项通过**（其中 5 个真实 API/栈 spec 共 **11 项**：`detail-page` 3 项经隔离 API 9002；平台 fixture 4 个 spec 共 8 项：`page-block-generation` 4、`platform-operations` 1、`task-evidence` 2、`u04-detail-page-revision` 1；覆盖真实 PostgreSQL/隔离 API、本机嵌入回环的混合检索真实页面用例与 u04 完整提交/退回/修订/验收链；其余 3 个为合成 HTTP 组件契约 spec 共 **96 项**：`detail-page-ui` 58、`block-generation-ui` 33、`task-evidence-ui` 5，不是真实后端/模型运行证据）；新增合并的 2 个项目中心 spec 共 **8 项通过、1 项跳过**（`project-center-server` 2 通过/1 跳过，跳过项为 J/K/N/O/P 源绑定历史门禁失配的显式 skip；`project-center` 6 通过，在真实隔离 Web 9001 渲染当前角色计数/文案并验证 `.pc-gate` 最终 Q7 标题“当前阶段：Q7 全链回归与独立确认复核已完成（第十四轮 clean）”与旧“联调验收（RAG暂停）”标题消失）。第十三轮及更早日志保留为历史记录；第九轮至第十四轮均未改后端应用代码，隔离 API 9002 保持 PID 62168 加载第八轮最新应用代码；此前 `e2e-combined-eighthround.log`（1.5m，107 项）、`e2e-combined-seventhround.log`（1.5m）、`e2e-combined-sixthround.log`（1.5m）、`e2e-combined-fifthround.log`（1.5m）、`e2e-combined-fourthround.log`（1.5m）、`e2e-combined-final.log`（1.6m）、`e2e-combined-thirdround.log`（1.5m）仅保留为历史记录。
- **架构导出与 A 门禁**：按最终闭合工作树重导出 API 操作 **290** / 业务操作 **288** / 字段 **970** / 外键 **242** / 页面 **50** / 表 **86**（features 78 / domains 9 / journeys 6，77 implemented / 1 partial / 0 planned），`export_architecture.py --check` 退出 0、`check-architecture.mjs --record` 重签 A 设计门禁并复检 errors []，sourceHash `521616c3245dc147b5a616e288b89be63bf8b51aa730a9841a6b88ae8704ecff`（日志 `.runtime/long-task/round-q7/arch-export-final-closure.log`、`arch-check-final-closure.log`、`arch-gate-record-final-closure.log`、`arch-gate-recheck-final-closure.log`）；此前 pending 重导出依次为 `59512467f03d5713d28522c7dfa9fe0806bdf950119d264605d5e32d8ac4d5e4`（第十三轮）、`56cdbdcd8c8f741672e2e97b37fd70bbf0f1ba3ff5303f8bf828ab00be22041e`（第十二轮）、`732ac40d80f6c2394e88cc229479dc1310d786ca23c01090ed30cadfccb49050`（第十一轮）、`2800477e6d44b556269c96be9923a3bc7d7f4e3531f6240e95ae7f5242815df5`（第十轮）、`7ada00d1589a4075589ffb4eb700c410ac9a9bce73d75c8eb418f066202610ab`（第九轮）、`75541f0021e166467e144f1b8715f0e59dd8e50dcf1badcef3f649e63407c54e`（第八轮）、`71184401ad0e98e59b5bdaee8e009e5bcba91355b430dc62ae6d13ec99be0205`（第七轮）、`1ae4c33f818810a1d2acad0e91cda43c7c61830c09963017ba2b73d96d99a919`（第六轮）、`dd12b5870cb6f5e51eaa9aa53c448653c7f58557f9dfcc5c07670127ee833363`（第五轮）、`a3aa5e22124e0c7856d052a2dfc3e41a9562c979681e1a435daa55c5922334a9`（第四轮）、`e7186bf83da38c6ee63e6175a8588fbf6b6a86172cff92950be93c69c01d9593`（第三轮）、`c152e4ec1e86140645c658efd318f761eb7085b885e4f75d7bd4470ed6901bf2`（第二轮）。
- **限制**：未重跑此前约 1902 项全仓库长套件；第九轮至第十四轮均未改后端代码，沿用第八轮最终后端源码的 292 项相关合并后端、离线脚本/模型契约；第十四轮重跑前端/非空类型检查、项目中心定向 Node 6 项与 10 个 spec 合并 115 项通过/1 项跳过（8 个既有 spec 107 项：5 个真实 API/栈 spec 11 项 + 3 个合成 HTTP 组件契约 spec 96 项；另有项目中心 2 个 spec 8 项通过/1 项源绑定历史门禁跳过）；其他非 Q 业务回归沿用既有记录。主开发栈 3000/8000 进程未重启加载新代码，隔离验收 Web 9001 保持运行并渲染最终闭合后的最新仪表盘（gate 标题为“当前阶段：Q7 全链回归与独立确认复核已完成（第十四轮 clean）”），隔离验收 API 9002 保持 PID 62168 加载第八轮最新后端应用代码（第十四轮仅改前端/测试/文档/目录，未重启后端）；Q2 本机嵌入服务（9311）已停止且端口无监听，Q5 本机生成服务（9312，PID 99477）保持运行未重启；Q5/Q6/Q7 工作树改动未提交、未推送（Q2 与 Q3/Q4 已在 ee94aca 提交并存在于 origin/feat/module-01，截至 HEAD 0c88944）。

## 2026-12-28 Q6 生命周期收口、过期向量清理与脱敏运行观测（后续见顶部 Q7 段）

- **范围与授权理解**：用户「继续往后推进吧，一直推进就行先不用我人工的意见」作为继续 Q 路线图的授权；本轮按 Q 设计实现 Q6，不接外部生成/嵌入 API、不安装系统级依赖、不改生产部署配置。详情见 `docs/acceptance/2026-12-28-Q6-lifecycle-cleanup-observability-ledger.md`；角色计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**；Q7 全链回归、独立对抗复核整改与确认复核见本文件顶部 Q7 段与 `docs/acceptance/2026-12-28-Q7-full-chain-review.md`（Q7 与 Q 整体完成已于 2026-12-29 按第十四轮 clean 闭合）。
- **实现**：合作终止后 `GET .../page/evidence` 在首次授权/来源指纹预检之后，所有返回路径（空查询、显式词项、嵌入不可用降级、索引/来源降级与混合成功）在选择后返回前调用 `final_fence()` 重新鉴权、重建候选指纹并检查终止记录，嵌入不可用降级与索引/来源降级分支另在选择前调用 `final_fence()`，返回 `403 cooperation_terminated` 并清空旧结果；归档项目保留现有权限下只读检索（200），局部生成继续 409 锁定；共享图撤销继续按 Q3/Q5 规则不泄露。新增 `services/evidence_cleanup.py` 与 Worker 任务 `bcp.evidence.cleanup`（`bcp.maintenance` 队列，每 `cleanup_interval` 调度，单批 1—100，默认 100，`FOR UPDATE SKIP LOCKED`），只物理删除 `source_version < 项目当前版本` 的过期向量，不删除当前版本；失败以安全错误码 `evidence_cleanup_unavailable` 重试且不记录原始异常。新增迁移 `0038_evidence_index_runs`（下接 0037）与脱敏表 `evidence_index_runs`，仅存标识/状态/失败码/耗时/候选数，非空降级拒绝、空表往返；`GET /api/v1/platform/operations/usage` 新增 `ai.embedding` 与 `ai.generation` 聚合计数，不选正文、提案、请求摘要、指令、证据元数据或请求编号列。前端平台用量展示「AI 运行观测」，严格解析 `ai` 结构与关系；详情页对 `cooperation_terminated` 显示明确中文关闭提示。契约、OpenAPI 类型与架构导出同步。
- **实跑（真实 PostgreSQL）**：新增 `test_q6_lifecycle.py` 经 Q7 复核补强后共 **10 passed**（Q6 初验 5 项 + 并发终止围栏参数化 `empty/lexical/embedding_fallback/hybrid` 4 项 + Worker 安全错误码/脱敏 1 项；最新完整证据见顶部 Q7 段 292 项合并回归）；Q6 包合并回归 `test_q6_lifecycle.py + test_platform_operations.py + test_task_evidence.py + test_task_evidence_hybrid.py + test_detail_pages.py + test_page_block_generation.py + test_worker.py` **150 passed / 174.30s**（2 条既有警告：Starlette httpx 弃用、`test_detail_pages` 的 Pydantic alias 提示）。前端 `npm run test --workspace apps/web` **467 项 453 通过/0 失败/14 环境跳过**，`npm run typecheck --workspace apps/web` 通过；项目中心定向 Node 单测 **6 passed**。隔离栈真实页面 E2E：`tests/e2e/platform-operations.spec.ts` **1 passed**（AI 运行观测、用量新结构、撤销管理员清空与无横向溢出），`tests/e2e/page-block-generation.spec.ts` **4 passed**（Q6 后 Q5 生成链回归）。架构导出 API 操作 **290** / 业务操作 **288** / 字段 **970** / 外键 **242** / 页面 **50** / 表 **86**，`export_architecture.py --check` 退出 0、`check-architecture.mjs` errors []（Q7 复核阶段重导出 sourceHash `65910a9cc4d1c7d5fb6ab0307d315e7c7f43192797f7b75942ff4b83434beb66`；最终闭合工作树重导出并重签 sourceHash `521616c3245dc147b5a616e288b89be63bf8b51aa730a9841a6b88ae8704ecff`（见顶部 Q7 段）。
- **数据迁移**：本地开发库 Alembic 从 `0035_market_creator_invitations` 升级到 `0038_evidence_index_runs (head)`；0038 非空降级拒绝与空表升级/降级往返由真实 PostgreSQL 测试覆盖。
- **限制与进程状态**：Q7 合并独立复核与确认复核见顶部 Q7 段；清理只按来源版本判定过期，不清理撤销共享但来源版本未变的向量（仍靠读时校验失效），无历史完成台账/趋势或手工清理入口；AI 观测只覆盖本地索引运行与 Q5 生成，不含外部 API、费用推算或通用异步队列监控。主开发栈 8000 端口 API 进程在 Q6 期间未重启，仍加载旧代码；新路由/结构与迁移后行为由真实 PostgreSQL 测试和隔离栈新进程验证。所有 Q5/Q6 改动均**未提交、未推送**。

## 2026-12-28 Q5 局部生成适配层实施、独立复核整改与本机模型验证（后续 Q6/Q7 见顶部 Q7 段）

- **范围与授权理解**：用户「继续往后推进吧，一直推进就行先不用我人工的意见」作为继续 Q 路线图的授权；本轮按 Q5 设计在仓库 `.runtime/` 内下载冻结本机模型并创建专用 venv（未接入外部 API、未安装系统级依赖、未改业务 `.venv`/锁文件）。实施详情、模型冻结信息、固定集与限制见 `docs/acceptance/2026-12-28-Q5-page-block-generation-ledger.md`。角色计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**；本条记录时 Q6 生命周期/清理/观测与 Q7 全量独立复核尚未开始，后续见顶部 Q7 段，不宣称 Q 整体完成。
- **实现**：新增后端 `POST /api/v1/workspaces/{workspace_id}/production/projects/{project_id}/tasks/{task_id}/page/blocks/{block_id}/generate`、`page_block_generations` 表与迁移 `0037_page_block_generations`；证据仅由 `task_evidence.get()` 服务端组装，生成前/后重验授权、四版本、来源快照、候选证据指纹与区块引用，幂等重放校验请求摘要/模型指纹/图片引用与存储提案，失败返回结构化错误且不改草稿/版本/状态。前端新增 `generation-provider.ts`，详情页仅在创作者可编辑时显示局部修改区域，结果只作提案预览，采用只改本地区块，保存/提交仍需确认。本机生成服务 `scripts/generation-pilot/generation_server.py` 仅监听 `127.0.0.1:9312`，启动前逐文件校验冻结快照，串行 greedy 推理且不记录内容。
- **模型与评估**：冻结 Qwen2.5-1.5B-Instruct（ModelScope，Apache-2.0，修订 `a3c2dc17…`，权重 SHA-256 `dd924a11…c6d3ee`，11 文件快照摘要 `1a862095…`），专用环境位于 `.runtime/q5-generation-pilot/venv`。固定数据集 `scripts/generation-pilot/evaluation/dataset.json`（SHA-256 `c1bcfffa…fede`，10 开发/20 测试任务，两种检索证据模式）。复核整改后开发集以最终提示重跑：`q5-eval-dev.json` 20/20 schema、严格自动通过 18/20（90%）、changed 20/20、禁忌词 0、占位符 1 条。冻结测试集按规则仅在复核前运行一次：`q5-eval-test.json`（SHA-256 `b2115ec0…f6b`）40 次调用、schema 39/40、1 次 lexical 文本输出因 `finish_reason=length` 截断为非法输出，旧评分自动通过 39/40；复核后用 `rescore_q5.py` 对同一批输出做 0 次模型调用离线严格重评 `q5-eval-test-rescore.json`（SHA-256 `a5453c4d…73e`）：严格自动通过 23/40（57.5%）、changed 33/39、占位符 2 条、禁忌词 0。复核后未重跑冻结测试集，测试集严格指标属于离线重评而非最终提示重新实测；小样本合成集不构成效果结论。
- **独立复核整改**：确认问题均修复或记录：评分增加目标内容变更、正文/图片特征词覆盖、标题按指令仅校验商品名、占位符启发式检查；固定数据/快照/权重摘要并强制测试集规范路径、一次性与源摘要校验，`--final-acceptance` 仅允许测试集，构建器拒绝覆盖；客户端将坏 JSON/非法 UTF-8/截断 200 归为 `invalid_response`、按墙钟截止时间处理慢速滴流、校验 role 类型；后端规范化 `evidence_source_conflict`、重放校验模型指纹/图片引用/存储提案、失效 pending 回收独立审计、证据改 JSON 转义；本机服务拒绝畸形输入/非允许 Host/Origin/Content-Type，增加请求读取超时与 4 名额有界队列；前端保留 `TimeoutError` 不再当作取消；E2E fixture 失败关闭资源并补超时、版本漂移、锁定后与非负责人成员入口检查。
- **实跑**：本地服务按整改代码重启后，`GenerationClient` 实测 `/health` 与短生成成功；`test_generation_server.py` 8 项 + `test_evaluation_dataset.py` 7 项通过；模型契约 `test_model_contract.py` 3 项在专用 venv 真实模型下通过；后端合并 `test_page_generation_client.py + test_page_block_generation.py + test_detail_pages.py + test_page_artifacts.py` **148 passed**（真实 PostgreSQL）；前端 `npm run test --workspace apps/web` **466 项 452 通过/0 失败/14 环境跳过**、typecheck 通过；隔离栈 `tests/e2e/page-block-generation.spec.ts` **4 passed**（全链、失败、超时、版本漂移、锁定/成员/访客/品牌无入口），既有 `block-generation-ui.spec.ts` 回归通过。架构导出 290 API 操作/288 业务操作/961 字段/239 外键/50 页面/85 表，`export_architecture.py --check` 退出 0、`check-architecture.mjs` errors []（sourceHash `36a5520f755d3839d6d3cf9e2da342ed96948d39fa6e298d4f7ac8d16d66c0a9`）。
- **限制**：本条记录时 Q6 物理索引清理/观测与 Q7 合并复核尚未开始（后续见顶部 Q7 段）；模型权重/专用 venv 在 gitignored `.runtime/`，服务需手动启动，不支持推理中途取消/断线立即中止；未测多并发/CPU/CUDA/量化/生产 SLA；证据提示注入以 JSON 转义和系统约束缓解但仍需人工预览；所有改动未提交、未推送；本地开发栈 3000/8000、隔离栈 9001/9002 与本地生成服务 9312 保持运行，未改既有业务数据。

## 2026-12-22 macOS Docker POSIX 启动链路复验与 init-db 权限修复

- 环境：macOS 26.7.3 arm64、Python 3.12.16、Node 24.24.0/npm 11.21.3、Docker Desktop 4.103.0（Engine 29.10.2 Linux/arm64）、PostgreSQL 17.12；证据目录 `.runtime/macos-verify-2026-12-22/`。
- 首次 `setup.sh` 在 PostgreSQL 容器等待健康阶段失败：`init-db.sh` 的 `0600` 工作副本在 Docker Desktop bind mount 中为 root 所有 `0600`，`postgres` 用户无法读取/执行，日志报 `bad interpreter: Permission denied` 与 `role "bcp" does not exist`。先新增失败回归测试，再将 `infra/init-db.sh` 模式修为 `0755`（Git `100644 → 100755`）；`apps/api/tests/test_container_layout.py` 由 1 failed / 1 passed 变为 2 passed，并在全新一次性 PG17 容器中验证 `bcp` 角色、数据库与登录均成功。
- 未删除本次新建失败卷；对其执行修正后的初始化脚本补齐角色/数据库后复跑：`setup.sh` 退出 0，lock 无回退且零 diff、`npm ci` 358 包、PostgreSQL healthy、Alembic `0034_cooperation_disputes (head)`；`start.sh` 退出 0，`/health/ready=200`、`/login=200` 且浏览器实际显示登录页；`stop.sh` 退出 0，API/Web PID 与 HTTP 均停止，数据库容器与数据卷保留。
- 本次只运行定向回归与完整启动链路，未重跑后端全量/前端全量/Playwright 全量；`requirements.lock`、角色计数（品牌端 0/4、创作者端 0/4、平台管理端 0/1）、既有 .ps1 和验收门禁 JSON 均未改。

## 2026-12-22 RAG暂停，进入联调验收；首批 P0 通过（X-01 10 项 + B1 4 项）

- **阶段切换**：用户要求 RAG（Q）暂时不做，先进入联调验收。当前基线 round-129 完整 891 项 887 通过/0 失败/4 跳过；U01—U06 范围限定关闭、B—M 全部复核通过、完整栈 c597 通过；角色计数保持 0/4、0/4、0/1。阶段入口 `docs/acceptance/2026-12-22-integration-acceptance-kickoff.md`，缺口清单 `docs/acceptance/2026-12-22-U01-U06-integration-backlog.md`、`docs/acceptance/2026-12-22-nine-role-integration-backlog.md`。
- **首批 P0 结果**：新增独立真实页面验收 spec `tests/e2e/integration-cross-chain-permissions.spec.ts`（X-01，10 项）与 `tests/e2e/integration-role-transitions.spec.ts`（B1，4 项），合并复跑 **14 passed / 0 failed（2.8 分钟，退出 0）**，日志 `.runtime/long-task/round-131/first-batch-combined-rerun.log`。真实页面 + 隔离真实 PG/API，无 route mock、无伪造成功；仅修正新用例 1 处严格模式定位器，并处理 1 次 Edge worker 偶发退出（单独/完整复跑均通过）。未发现真实授权或页面越权缺陷，未改业务代码、既有门禁/测试；角色计数不变。详见 `docs/acceptance/2026-12-22-integration-acceptance-first-batch.md`。
- **覆盖**：X-01 覆盖 U01/U03/U04/U05/U06 的移除/降级后真实 403/404、旧页刷新/重试、私数据清空或只读、旧写被拒与重新登录落点；B1 覆盖品牌/创作者 owner 任命/移除管理员、角色转换、混合类型/角色多工作区与 owner/member/viewer 项目深链。U02 已有 `u02-role-permissions.spec.ts` 不在本批重复。
- **限制**：本轮仅跑新增首批 14 项，未重跑完整 890/891；round-129 的 891 项为当前已跑完整基线，新增 spec 后全量套件将为 905 项，后续需完整回归。X-01 每链取代表性页面，未覆盖全部页面/角色组合；九角色完整矩阵与平台管理员首次公共授权等仍需用户政策决定或后续批次；RAG 保持暂停，不宣称角色完成、无限定全链 verified 或生产发布。
- **记录同步**：项目中心焦点已切换为联调验收（RAG暂停）+ 首批 P0 通过；A 门禁按当前页面重新校验并重签为 `05fe1c0f2122a434aa76a02c68a210399355d41868fde1ff2f3a1b0660a88468`；项目中心单测 5、e2e 9、typecheck 通过（`.runtime/long-task/round-131/project-center-e2e-phase.log`）。

## 2026-12-21 U01—U06 收尾与 B—M 全部复核（当前源码 891 全量通过）

- **U 收尾**：U01—U06 六链均已有主控范围决策与独立正式关闭复核，结论为“范围限定正式整链关闭”，没有未关闭 U 链；独立收尾审计见 `docs/acceptance/2026-12-21-U01-U06-closure-consolidation.md`。A 门禁已按当前源码重新生成并重签：`sourceHash=05fe1c0f2122a434aa76a02c68a210399355d41868fde1ff2f3a1b0660a88468`，`export_architecture.py --check` 退出 0、`check-architecture.mjs` errors 为空。角色计数保持品牌端 0/4、创作者端 0/4、平台管理端 0/1，不宣称无限定全链或九角色完成。
- **B—M 全部复核**：B、C、D、E、F、G、H、I、J、K、L、M 十二包全部完成独立复核，当前门禁均为 `accepted`，required artifacts 与当前工作树失配均为 0（B 19、C 35、D 19、E 27、F 15、G 26、H 19、I 10、J 28、K 46、L 23、M 25）。B/C/D/E/F/G/H/I/L/M 按当前源码与现有包级测试兼容重签；J/K 原有门禁保持 accepted 并做定向复验。详见总表 `docs/acceptance/2026-12-21-B-M-full-review.md` 与各包 `2026-12-21-*-review.md`。
- **本轮实跑**（未新增/修改测试或业务代码，未跑完整 890 之外的任何删减替代）：C 157 PostgreSQL API / 96 Node / 6 浏览器；D/E/F 42 后端 / 25 浏览器；G/H/I 28 后端；J/K 浏览器 104 项、`test_page_artifacts` 57 项、J Node 13 项；L acceptance 19 + resource 31；M acceptance 36 + finance 52 + finance_evidence 68；B 沿用 c597 完整栈并核对 19 项 artifacts，单位读门禁通过。日志在 `.runtime/long-task/round-128/`。
- **当前源码终验**：round-129 完整 891 项 = **887 通过、0 失败、4 跳过（39.3 分钟，退出 0）**，日志 `.runtime/long-task/round-129/full-e2e-current.log`。之前 round-123 的 891 失败为本地旧 PostgreSQL 实例共享内存权限故障；本轮重启验证库/服务后重跑通过，不再以环境失败作为当前源码结论。最新完整通过全量口径更新为 round-129 891（887/0/4）。
- **保留限制**：B 仍为 Docker Hub 不可达下的离线基础镜像 `-SkipPull` 冷构建，非默认在线冷构建；GHI `releaseReady` 仍为 false；C 固定四方演示/生产守卫未重跑；J/K required 清单仍有未列文件；生产发布、备份恢复、性能容量、完整角色矩阵、平台管理员完整授权和受限多模态 RAG 仍未完成。

## 2026-12-22 项目中心前端页面刷新（A 重新绑定页面源码，定向验证通过）

- 更新 `/dev/project` 总览焦点、双端主线、U 链证据链接与阶段摘要：显示 **U01—U06 收尾、B—M 十二包全部复核、round-129 完整 891 项 887 通过/0 失败/4 跳过、完整栈 c597、范围限定与角色计数 0/4、0/4、0/1**；修正 GHI H 历史失配已关闭但 `releaseReady` 仍 false 的表述。
- 页面不再硬编码 A 门禁哈希，避免“改文案导致 A 哈希变化”的自指过期；随后 A 按页面源码重新生成并重签为 `sourceHash=05fe1c0f2122a434aa76a02c68a210399355d41868fde1ff2f3a1b0660a88468`，`export_architecture.py --check` 退出 0、`check-architecture.mjs` errors 为空。
- 定向验证：项目中心 Node 单元 5 项通过；`project-center.spec.ts` + `project-center-server.spec.ts` e2e 9 项通过（33.3 秒）；`npm --workspace apps/web run typecheck` 通过；实际页面文本与截图核对通过（截图 `.runtime/long-task/round-130/project-center-final.png`，e2e 日志 `.runtime/long-task/round-130/project-center-e2e-final.log`）。
- 本次仅改项目中心只读数据/展示（`catalog.ts`、`dashboard.tsx`），业务代码与测试未变；未重跑完整 891，完整 891 基线仍为 2026-12-21 的 round-129（887/0/4）。B—M 门禁 required artifacts 不含项目中心页面文件，未因此改变接受结论。

## 2026-12-19 当前源码完整容器栈 B 复验通过（离线导入官方基础镜像，-SkipPull 冷构建）

- 阻塞与处置：Docker Hub 仍不可达（`registry-1.docker.io` 连接被重置/超时，`auth.docker.io` 超时）；宿主机 Python 可访问 `public.ecr.aws` 的 Docker 官方镜像命名空间。通过 `.runtime/solve-docker/import_python_base.py` 获取 `docker/library/python:3.12-slim-bookworm` linux/amd64，校验 OCI index `sha256:44cf1793...`、amd64 manifest `sha256:1475c4f5...`、config `sha256:f4a31709...` 及逐层 digest/diff_id 后生成 load tar，`docker load` 得到本地标签 `python:3.12-slim-bookworm`（Python 3.12.16）。未改 Dockerfile，未用旧 verify 镜像替代当前源码。
- 实测命令：`pwsh -NoProfile -File ./scripts/verify-full-stack.ps1 -SkipPull`，退出码 **0**；`passed=true`、`stage=passed`、`coldBuild=true`、`skipPull=true`、`apiWorkerVerified=true`、`browserVerified=true`，项目 `bcp-full-stack-verify-c597654c6d54`；空库/空卷/空媒体检查、Worker 重试恢复、重启持久化和真实浏览器均通过，验收容器与一次性卷已自动移除。日志 `.runtime/long-task/round-126/full-stack-cold-verify.log`、结果 `.runtime/bcp-full-stack-verify-c597654c6d54.result.json`。
- 另一次非冷构建复验（`-SkipColdBuild -SkipPull`）同样退出 0：项目 `bcp-full-stack-verify-b618e567270e`，日志 `.runtime/long-task/round-119/verify-skip-pull.log`。导入日志 `.runtime/solve-docker/import_python_base.log`、校验与镜像 tar 记录 `.runtime/solve-docker/README.md`。
- 边界：Docker Hub 网络本身未修复，默认 `--pull` 路径仍会失败；本次通过可达镜像源导入官方 digest 对应的基础镜像后完成当前源码冷构建复验。B 通过不等于生产公网部署、备份恢复、性能容量或正式发布验收。

## 2026-12-19 项目中心同步、A 重签与当前源码 891 全量环境失败

- 项目中心同步完成：六条 U 链在 `/dev/project` 改为 `scoped` 状态（“范围限定正式关闭”），更新六链覆盖/边界/证据与九角色非完成焦点，保持角色计数 0/4、0/4、0/1；单元测试 394 pass、项目中心 e2e 9 pass、typecheck 通过；日志 `.runtime/long-task/round-120/`。
- 因 `catalog.ts` 变更，主控重新生成架构产物并重签 A：`export --check=0`、sourceHash `08da411b542d4c08a436ac453dba2a1fb209f4a1d522a4f1d2863082a41cf93d`、`check-architecture` errors 为空。
- 当前源码 891 项全量尝试（round-123）：**843 通过、39 失败、4 跳过、5 未运行（36.1 分钟）**。前几项失败为页面显示“数据库暂时不可用”，随后隔离平台 API 启动即退出；单独复跑同样失败。本地 PostgreSQL 日志持续报 `could not open shared memory segment "Global/PostgreSQL.1198807396": Permission denied`，且该实例由旧会话启动、`pg_ctl status` 不识别（进程 3180，数据目录 `.runtime/verification-pg-data`），导致新连接/新隔离 API 不可用；不是项目中心断言回归。当前源码 891 全量证据待重启本地 DB 后复跑；最新完整通过全量仍是旧源码 round-117 890 项。

## 2026-12-19 当前源码生产构建与生产模式冒烟（部署环节通过，完整容器栈仍阻塞）

- 临时停止 3000 开发服务后执行 `npm run build`：Next.js 16.5.2 Turbopack 编译成功（2.9s）、TypeScript 通过（14.5s）、17 个静态页面生成完成；生产私有追踪检查 59 份、私有文件违规 0、开发文档违规 0；退出码 0。日志 `.runtime/long-task/round-119/current-web-build.log`。
- 生产模式 `next start` 临时监听 3100，`/login` 返回 **200**（6973 字节）；日志 `.runtime/long-task/round-119/prod-web-start.log`。随后停止生产服务并恢复 3000 开发服务，`/login` 返回 200；U04 真实流程复测 **1 passed（25.9 秒）**，日志 `.runtime/long-task/round-119/u04-post-build-smoke.log`。
- 边界：本项只证明当前源码的本地生产构建与生产模式登录页冒烟通过；完整容器栈仍因缺 `python:3.12-slim-bookworm`、Docker Hub TLS 不可达而未通过（round-118 `verify-skip-pull.log` 退出 1），不宣称 B 或部署恢复完成。

## 2026-12-19 九角色关键流程范围限定交付独立复核通过（非角色完成）

- 独立复核 `docs/acceptance/2026-12-19-nine-role-key-flow-delivery-review.md` 接受“九角色关键流程范围限定交付（非角色完成）”；角色计数保持品牌端 0/4、创作者端 0/4、平台管理端 0/1，九角色仍“进行中”。
- 依据：round-117 完整 890 项 886 通过/0 失败/4 跳过（23.6 分钟），含 roles-home-navigation、roles-platform-admin、roles.spec、role-layout、role-workspace-lifecycle（4 项）、role-invitation-continuation（3 项）、u02-role-permissions（2 项）与平台账户/运营/公开治理/投诉模块用例；六条 U 链已范围限定关闭。
- 可宣称：八团队角色单工作区首页/导航、无/多工作区与移除回落、邀请/登录/合作深链续作、U02 部分移除/降级、U 链关闭中的角色授权边界；平台管理员隔离 fixture 与平台模块关键流程。
- 不宣称：任何角色完成或计数上调、完整目标矩阵/角色级全量失败并发重放、完整转换矩阵/混合工作区、跨 U01/U03/U04/U05/U06 权限失效旧页、owner/member/viewer 项目深链全角色覆盖、邀请过期/短畸形 token 页面、平台管理员首次公共授权/完整平台矩阵/安全日志。
- 范围决策见 `docs/acceptance/2026-12-19-nine-role-key-flow-scope-decision.md`；预审见 `docs/acceptance/2026-12-19-nine-role-key-flow-preaudit.md`。

## 2026-12-19 离线完整容器栈复验尝试（失败，未计 B 通过）

- 环境：Docker 29.9.2 可用；本地有 `node:24-bookworm-slim`、`postgres:17-bookworm`、`redis:7-bookworm` 与旧 `bcp-full-stack-verify-*` 镜像；Docker Hub `registry-1.docker.io` HEAD 失败、`auth.docker.io` 超时；本地无 `python:3.12-slim-bookworm`（BuildKit 缓存记录无对应 tag/digest 可解析）。
- 最小改造：`scripts/start-full-stack.ps1` 新增可选 `-SkipPull`（默认仍 `build --pull`，行为不变）；`scripts/verify-full-stack.ps1` 透传 `-SkipPull`，结果增加 `skipPull=true`；PowerShell 解析 0 错误。未改业务/测试/门禁，未删镜像或改系统设置。
- 实测命令：`pwsh -NoProfile -File ./scripts/verify-full-stack.ps1 -SkipColdBuild -SkipPull`；退出码 **1**，`stage=start`，项目 `bcp-full-stack-verify-854dc8074ef7` 未创建任何容器/卷/网络；`apiWorkerVerified=false`、`browserVerified=false`。日志：`.runtime/long-task/round-118/verify-skip-pull.log`、`preconditions.log`、`environment-probes.log`、`task-31-summary.md`。
- 最小阻塞：`python:3.12-slim-bookworm` 缺失，BuildKit 即使不 pull 仍需解析该 tag 元数据，访问 Docker Hub 失败。未用旧 verify 镜像替代当前源码，不宣称 B 通过；恢复需恢复该基础镜像（镜像源/代理/离线导入）或经评审改 Dockerfile 基线。

## 2026-12-19 U01/U03/U06 正式整链关闭（范围限定）独立复核通过

- 独立复核报告：`docs/acceptance/2026-12-19-U01-formal-closure-review.md`、`docs/acceptance/2026-12-19-U03-formal-closure-review.md`、`docs/acceptance/2026-12-19-U06-formal-closure-review.md`。三条链均判定可按主控范围决策正式关闭（**范围限定**）；不是无限定全链 `verified`，不表示九角色完成；角色计数保持品牌端 0/4、创作者端 0/4、平台管理端 0/1。
- 证据：round-117 完整 890 项 **886 通过、0 失败、4 跳过（23.6 分钟，退出 0）**；U01 在日志第 906—908 行、U03 第 912 行、U06 第 915 行通过；A 门禁重签后 source hash `9867a958...`、`export --check=0`。
- U01 范围：品牌计划采购主链、品牌侧市场真实页面与角色边界；S01—S03 失败分支、S07 报价比较/有效期/并发、S08 全终止/归档只读/再采购、线下报价、角色生命周期采用模块/后端等价证据（`docs/acceptance/2026-12-19-U01-formal-closure-scope-decision.md`）。
- U03 范围：组合证据（统一隔离 API 主链 + creative-planning/resource-scheduling/creator-production 模块真实页面 + 全局角色生命周期）；S05 为 API+组件契约，来源冻结按边界；不宣称统一链同链真实页面闭环（`docs/acceptance/2026-12-19-U03-formal-closure-scope-decision.md`）。
- U06 范围：真实页面登记/申请/批准/下载/元数据修订/丢失响应重放/目标跳转由 `accepted-library.spec.ts` 与 `acceptance-n-20261117.spec.ts` 承载；拒绝/取消/归档/政策修改与来源失效次级分支按组件+API/后端等价证据；创作者 viewer 下载/导出采用共享 viewer/后端等价边界（`docs/acceptance/2026-12-19-U06-formal-closure-scope-decision.md`）。
- 记录同步：`docs/architecture/06-user-journeys.md` 已更新六条链的范围限定关闭与 U06 测试源；`docs/开发顺序与联调放行.md` 顶部与 U01/U03/U06 行、`docs/中期前持续推进规划.md` 顶部同步；A 门禁因架构旅程变更重签（errors 为空、source hash `9867a958...`、`export --check=0`）。六条 U 链现均为范围限定正式关闭；九角色、GHI H 历史失配、Docker Hub 完整栈仍待完成。

## 2026-12-19 U05 正式整链关闭（范围限定）独立复核通过

- 独立复核 `docs/acceptance/2026-12-19-U05-formal-closure-review.md`：**U05 可按主控范围决策正式关闭，状态为“U05 正式整链关闭（范围限定）”**；不是无限定全链 `verified`，不表示 U01—U06 或九角色完成；角色计数保持品牌端 0/4、创作者端 0/4、平台管理端 0/1。
- 证据：round-117 完整 890 项 **886 通过、0 失败、4 跳过（23.6 分钟，退出 0）**；U05 当前 409 行（SHA-256 `e041361a...`）在日志第 914 行通过；A 门禁已按当前源码/架构文档重签（source hash `9867a958...`、`export --check=0`）。
- 范围决策 `docs/acceptance/2026-12-19-U05-formal-closure-scope-decision.md` 接受七类等价边界：英文版变更、U05-S02 新范围任务关联、终止更多阻断/旧确认/终止后写入、财务失败/并发/凭据 UI、争议完整生命周期、变更差额凭据组合、角色生命周期阶段一/二。不得宣称这些均已在 U05 同链真实页面逐项覆盖。
- U05 同链已覆盖：双边变更与双方确认、费用台账/部分收付/凭据/作废/CSV、私密争议、双边终止、双边项目自身成功收尾/归档及归档后写入拒绝；两端真实财务页面由既有模块专项承载。
- 记录同步：`docs/architecture/06-user-journeys.md`、`docs/开发顺序与联调放行.md`、`docs/中期前持续推进规划.md` 已更新 U02/U04/U05 范围限定关闭；A 门禁再次重签。

## 2026-12-19 U04 正式整链关闭（范围限定）独立复核通过

- 独立复核 `docs/acceptance/2026-12-19-U04-formal-closure-review.md`：**U04 可按主控范围决策正式关闭，状态为“U04 正式整链关闭（范围限定）”**；不是无限定全链 `verified`，不表示 U01—U06 或九角色完成；角色计数保持品牌端 0/4、创作者端 0/4、平台管理端 0/1。
- 证据基线：round-117 完整 890 项 **886 通过、0 失败、4 跳过（23.6 分钟，退出 0）**；当前 U04 436 行（SHA-256 `49f422cf...`）在日志第 913 行通过。日志 `.runtime/long-task/round-117/full-e2e-current.log`。
- 范围决策 `docs/acceptance/2026-12-19-U04-formal-closure-scope-decision.md` 接受：合作确认后来源冻结、U04-S10 视频时间点独立 formal-video 专项、图片区域反馈模块/专项证据、全局角色生命周期阶段一/二。不得宣称双边合法来源修订、U04 主链视频/图片区域完整生命周期、U04 专属旧页面权限失效或角色计数上调。
- 记录同步：`docs/architecture/06-user-journeys.md` 的 U04 状态/关闭边界、`docs/开发顺序与联调放行.md` 顶部与 U04 行、`docs/中期前持续推进规划.md` 顶部已更新；A 门禁因架构旅程变更再次重签（errors 为空、source hash `9867a958...`、`export --check=0`）。
- 依据 U05 预审 `docs/acceptance/2026-12-19-U05-formal-closure-preaudit.md`，U05 也具备进入正式关闭复核的基线，待主控范围决策后继续。

## 2026-12-19 U02 正式整链关闭（范围限定）独立复核通过

- 独立复核 `docs/acceptance/2026-12-18-U02-formal-closure-review.md` 明确：**U02 可按主控批准的范围决策正式关闭，状态为“U02 正式整链关闭（范围限定）”**；不是无限定全链 `verified`，不表示 U01—U06 或九角色完成；品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）保持不变。
- 全量证据：round-117 完整 890 项 **886 通过、0 失败、4 跳过（23.6 分钟，退出 0）**，包含当前 535 行 U02、邀请/登录续作 3 项、U02 角色权限 2 项与阶段一 4 项；日志 `.runtime/long-task/round-117/full-e2e-current.log`。
- 可宣称边界：U02 公开内容/咨询邀请/报价/品牌确认退修/真实下架/下架后业务影响/申请通知/角色工作区生命周期；邀请过期、真实双页面并发确认、U02-S01/S02/S03/S06 若干失败分支按 `docs/acceptance/2026-12-18-U02-formal-closure-scope-decision.md` 接受后端/模块等价证据，**不得**写成同链真实页面覆盖。
- 记录同步：`docs/architecture/06-user-journeys.md` 的 U02 状态与关闭边界、`docs/开发顺序与联调放行.md` 顶部与 U02 行、`docs/中期前持续推进规划.md` 顶部更新为 round-117/890 与 U02 关闭结论；因架构旅程变更，A 门禁再次重签：errors 为空、source hash `9867a958...`、`export_architecture.py --check` 退出 0。
- 关闭后的下一步：其余 U 链继续从范围限定模块交付/partial 升级；九角色、GHI H 历史失配、Docker Hub 完整栈仍未完成。

## 2026-12-18 890 项全量首跑 worker 崩溃与重跑

- round-115 完整 890 项：**885 通过、1 失败、4 跳过（23.3 分钟）**。唯一失败 `acceptance-af.spec.ts:84` 在 0ms 报 `worker process exited unexpectedly (code=3221226505)`，属于 worker 进程异常退出，非断言失败；该项在上一轮 885 全量中通过。新增的 `role-invitation-continuation` 3 项、`u02-role-permissions` 2 项与 U01—U06 用例均通过。日志：`.runtime/long-task/round-115/full-e2e-current.log`。
- 失败项单独复跑：`acceptance-af.spec.ts:84` **1 passed（10.9 秒）**，日志 `.runtime/long-task/round-116/acceptance-af-single.log`。
- 第 2 次完整 890 项（round-117）**干净通过：886 通过、0 失败、4 跳过（23.6 分钟，退出 0）**；包含新增 5 项、U01—U06 统一用例与当前 535 行 U02。日志：`.runtime/long-task/round-117/full-e2e-current.log`。U02 正式关闭复核已据此发起。

## 2026-12-18 U02 正式关闭范围决策、架构旅程同步与 A 重签

- 主控接受独立预审给出的等价证据边界并写入 `docs/acceptance/2026-12-18-U02-formal-closure-scope-decision.md`：邀请过期、真实并发报价确认、U02-S01/S02/S03/S06 若干失败分支采用后端/模块等价证据并保留边界；阶段一/二角色证据接受，但不提升九角色计数。U02 尚未正式关闭，需 890 全量通过、文档同步与独立正式关闭复核。
- 已同步 `docs/architecture/06-user-journeys.md` 的 U02 摘要与测试源，以及 `docs/开发顺序与联调放行.md` 的 U02 行；因架构旅程为 A 门禁产物，已重新执行 `node scripts/check-architecture.mjs --record`：errors 为空，sourceHash 仍为 `9867a958...`；`export_architecture.py --check` 退出 0。
- 已启动含新增 5 项的 **890 项完整全量**，日志 `.runtime/long-task/round-115/full-e2e-current.log`；写入本记录时仍在运行，不作通过宣称。正式关闭复核待全量结果后发起。

## 2026-12-18 U02 正式关闭前预审与角色生命周期阶段二独立复核

- **U02 正式整链关闭前预审**（`docs/acceptance/2026-12-18-U02-formal-closure-preaudit.md`）：当前不具备立即进入正式关闭复核的条件，U02 仍 `partial`，计数不变。已关闭项：品牌确认/退修、作品/服务/资料下架真实页面；邀请续作/撤销/错误邮箱/无效；角色权限移除/降级；阶段一生命周期；顺序确认冲突/重放与下架后业务影响。硬阻断：① 含新 5 项的 **890 项完整全量尚未运行**；② 邀请过期无 U02 同链 E2E（仅后端与无合法时间入口）；③ 真实并发报价确认仅后端；④ U02-S01/S02/S03/S06 若干失败分支仍只在模块/后端（旧资料版本冲突、来源无权/内容受限、服务可选项、超量分配/撤销邀请拒绝等）；⑤ `docs/开发顺序与联调放行.md`、`docs/architecture/06-user-journeys.md` U02 摘要待同步。若主控接受后端/模块等价证据并写明边界，可在 890 全量通过并同步文档后提交正式关闭复核；否则需补最小同链测试并再次全量。
- **角色生命周期阶段二独立复核**（`docs/acceptance/2026-12-18-role-lifecycle-phase2-review.md`）：三份新增/回归证据成立，隔离真实、无 route mock，可作为角色生命周期增量接受；**角色计数仍为品牌端 0/4、创作者端 0/4、平台管理端 0/1**。剩余九角色缺口：角色转换矩阵只覆盖 creator admin→viewer；权限失效只在 U02 同链；多工作区仅同类型；项目深链只覆盖 admin；邀请过期/短畸形 token、邀请人失权后的页面路径；平台管理员首次授权与完整流程；全局加载/失败/冲突/重放未逐角色统一。
- 当前完整全量仍是 round-113 的 885 项；新增 5 项与 U02 535 行改动尚未进入完整全量，下一轮需运行 890 项。A 门禁已于同轮按当前源码重签；GHI H 与 Docker Hub 完整栈仍未处理。

## 2026-12-18 U02 品牌侧真实页面/下架升级与角色生命周期阶段二定向补证（890 全量待跑）

- U02 spec 由 458 行增至 535 行（SHA-256 `3cd7f0fe...`）：品牌侧退修与确认由真实页面执行并断言弹窗/状态/项目形成；作品、服务、公开资料下架改走真实页面确认，保留下架后匿名 404 与既有业务影响断言。U02 单文件 1 passed（23.7 秒），U01—U06 合并 8 passed（1.8 分钟）。日志：`.runtime/long-task/round-114/u02-single.log`、`u01-u06-unified-8.log`。
- 新增 `tests/e2e/role-invitation-continuation.spec.ts`（364 行）：品牌/创作者 admin/member/viewer 已注册账号登出后打开邀请→登录→回到邀请接受/拒绝；错误邮箱/撤销/无效邀请拒绝；八团队角色 U02 合作深链登录续作、管理员项目深链续作、跨工作区/移除后回退。3 passed（49.2 秒）；与 invitation-decline、role-workspace-lifecycle、roles-home-navigation 合并回归 10 passed（1.5 分钟）。日志：`.runtime/long-task/round-114/role-invitation-continuation.log`、`role-invitation-continuation-regressions.log`。
- 新增 `tests/e2e/u02-role-permissions.spec.ts`（439 行）：品牌 admin/member/viewer 移除后旧合作/通知/写入口真实 404/403、陈旧确认失败、重新登录落点；创作者 viewer 移除、creator admin 降级后只读/写拒绝/输入保留/通知清空；真实 404 加载失败重试与陈旧 403。2 passed（31.8 秒，run2/run3）；U02+roles-home 回归 2 passed（40.2 秒）。日志：`.runtime/long-task/round-114/u02-role-permissions-run2.log`、`u02-role-permissions-run3.log`、`u02-role-permissions-regression.log`。
- **当前完整全量仍为 round-113 的 885 项（881/0/4，22.1 分钟）**，尚未包含上述新增 5 项；下一次完整全量预计为 **890 项**。新增证据只算定向通过，不宣称 890 全量已通过；U02 正式关闭与角色计数仍待独立复核。

## 2026-12-18 U04 详情页人工主链模块交付（范围限定）与当前 885 项全量通过

- 独立交付复核：`docs/acceptance/2026-12-18-U04-delivery-review.md` 判定，按主控收口范围，**U04 可作为“详情页人工主链模块交付”验收**；这不是正式整链/九角色 `verified`，U04 仍为 `partial`，品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）不变。
- 交付范围：合作确认后来源冻结/直接来源更新 409 边界；详情页真实编辑/保存、版本比较/载入、HTML/ZIP 版本导出、任务资料检索、真实正式提交、品牌+创作者双向区块批注、处理/解决/重新打开/再解决、真实双页面 409 并发、品牌管理员退回、品牌所有者验收；角色工作区生命周期阶段一八角色无工作区/多工作区记忆/移除后登录落点。图片区域反馈按模块/专项证据、视频时间点按独立 formal-video 专项，均不计入 U04 主链；不得宣称 U04-S01—S10 全部通过。
- 定向证据：round-111 U04 单文件 1 passed（23.8 秒）、U01—U06 合并 8 passed（1.7 分钟）；round-110 U02 补证单文件与合并 8 项通过；round-112 新角色生命周期 spec 4 passed（49.9 秒）且 roles-home-navigation 回归 1 passed。证据：`.runtime/long-task/round-110/u02-single.log`、`u01-u06-unified-8.log`、`round-111/u04-single-run1.log`、`u01-u06-combined.log`、`round-112/role-workspace-lifecycle.log`、`roles-home-navigation.log`。
- 当前完整 E2E（round-113）：**885 项中 881 通过、0 失败、4 跳过**（22.1 分钟）。4 项跳过为环境条件跳过；本次完整运行包含新角色生命周期 4 项与最新 U02/U04 断言。日志：`.runtime/long-task/round-113/full-e2e-current.log`。
- 全局未闭环：U01—U06 仍无正式整链关闭；A 门禁已于 2026-12-18 完成重生成与重签（`export_architecture.py --check` 为 0，source hash `9867a958...`；N 门禁仍成立），GHI H 历史清单失配仍在；Docker Hub 仍阻塞当前源码完整栈复验。

## 2026-12-18 U01/U02/U03/U05/U06 范围限定模块交付独立复核

- 在 U04 模块交付口径之后，五个模块分别完成独立交付复核；均判定**可作为范围限定模块交付**，均**不是**正式整链/九角色 `verified`，角色计数保持品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）。
- 交付范围：
  - **U01 品牌计划采购主链模块**：公开需求/服务采购入口、申请/邀请/报价确认、确认重放、计划回写、双签终止释放、品牌市场真实页面与角色边界、阶段一角色生命周期。报告：`docs/acceptance/2026-12-18-U01-delivery-review.md`。
  - **U02 创作者经营接单模块**：公开资料/作品/服务真实页面、咨询/邀请/接受/拒绝、报价修订与正式提交、确认冲突/重放、下架后既有业务影响与旧邀请失败、申请/通知/成员移除、阶段一角色生命周期。报告：`docs/acceptance/2026-12-18-U02-delivery-review.md`。
  - **U03 团队策划制作模块（组合证据，主控接受）**：策划/分镜、制作任务、资源排期/改期/取消、交付/退回/验收由模块真实页面专项承载，U03 统一链承载 API 主链；不宣称单一统一链内全部真实页面。报告：`docs/acceptance/2026-12-18-U03-delivery-review.md`。
  - **U05 双边合作变更、费用、争议与终止模块**：双边变更、私密财务、争议、终止、双边项目自身成功收尾/归档与归档后写入拒绝、阶段一角色生命周期。报告：`docs/acceptance/2026-12-18-U05-delivery-review.md`。
  - **U06 已验收成果库与复用模块**：成果登记/申请/批准/下载、元数据修订、真实来源失效与重新登记拒绝、复用/重新登记来源校验及后端 59 项证据；部分拒绝/取消/归档表单仍为组件模拟 + API 证据。报告：`docs/acceptance/2026-12-18-U06-delivery-review.md`。
- 统一基线：round-113 当前工作树完整 E2E 为 **885 项中 881 通过、0 失败、4 跳过（22.1 分钟）**，包含 U01—U06 统一用例、U03/U05/U06 相关模块用例与阶段一角色生命周期；本轮复核未新增测试。
- 仍不得宣称：任一 U 链正式整链 `verified`、U01—U06 全部步骤关闭、九角色完成或角色计数上调；A 门禁已按当前源码重签（`9867a958...`），GHI H 历史失配仍在；Docker Hub 完整栈仍阻塞。正式升级项见各模块报告与 `docs/acceptance/2026-12-18-U01-U06-nine-role-closure-review.md`。

## 2026-12-18 A 门禁源码漂移处理与重签

- 独立审计 `docs/acceptance/2026-12-18-A-gate-source-drift-audit.md` 判定：漂移仅来自 N 包 `apps/api/app/services/accepted_library.py`、`apps/api/app/routes/accepted_library.py` 的既有两个源码文件，A 可重新生成并重签；N 门禁仍成立，无需重跑/重签 N；H 清单历史失配不由 A 重签恢复。
- 执行：`.venv\Scripts\python.exe scripts\export_architecture.py`（退出 0）→ `--check`（退出 0）→ `node scripts/check-architecture.mjs`（errors 为空，sourceHash `9867a95806d9f3adc13da86901a50f0dd30e68e49a912fae6aa3140360467b2f`）→ `--record`（退出 0）→ 复核（退出 0）。A 门禁 `decision=accepted`，source hash 已绑定当前源码。
- 生成物仍为 50 页面、284 API（282 业务/2 健康）、82 表、916 字段、229 外键、78 功能，无 API/页面/模型语义变化；仅生成物 Content SHA256/source hash 与 A 绑定更新。完整容器栈仍受 Docker Hub 阻塞。

## 2026-12-18 U02 服务咨询真实邀请页面后的 881 项全量全通过

- 当前测试树包含 U02 服务咨询真实页面确认邀请，以及 U02 申请/咨询/报价修订/作品/服务套餐/公开资料真实页面、U01 多申请人筛选/不采纳、U01 品牌公开需求与申请处理页面、U04 批注重开/只读写入拒绝、U04 所有者验收、U06 重新登记来源校验、N 门禁与全部既有最新断言；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（25.5 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U01/U02/U04/U06 与 U01—U06 合并及既有角色、模块用例均通过。证据：`.runtime/long-task/round-107/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞；N 门禁仍 verified。

## 2026-12-18 U02 公开需求申请真实页面后的 881 项全量全通过

- 当前测试树包含 U02 公开需求申请真实页面提交，以及 U02 服务咨询/报价修订/作品/服务套餐/公开资料真实页面、U01 多申请人筛选/不采纳、U01 品牌公开需求与申请处理页面、U04 批注重开/只读写入拒绝、U04 所有者验收、U06 重新登记来源校验、N 门禁与全部既有最新断言；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（25.1 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U01/U02/U04/U06 与 U01—U06 合并及既有角色、模块用例均通过。证据：`.runtime/long-task/round-105/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞；N 门禁仍 verified。

## 2026-12-18 U02 服务咨询真实页面后的 881 项全量全通过

- 当前测试树包含 U02 服务咨询真实页面发起，以及 U02 报价修订/作品/服务套餐/公开资料真实页面、U01 多申请人筛选/不采纳、U01 品牌公开需求与申请处理页面、U04 批注重开/只读写入拒绝、U04 所有者验收、U06 重新登记来源校验、N 门禁与全部既有最新断言；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（25.0 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U01/U02/U04/U06 与 U01—U06 合并及既有角色、模块用例均通过。证据：`.runtime/long-task/round-103/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞；N 门禁仍 verified。

## 2026-12-18 U02 报价修订真实页面后的 881 项全量全通过

- 当前测试树包含 U02 报价修订真实页面保存与正式提交，以及 U02 作品、服务套餐和公开资料真实页面、U01 多申请人筛选/不采纳、U01 品牌公开需求与申请处理页面、U04 批注重开/只读写入拒绝、U04 所有者验收、U06 重新登记来源校验、N 门禁与全部既有最新断言；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（24.6 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U01/U02/U04/U06 与 U01—U06 合并及既有角色、模块用例均通过。证据：`.runtime/long-task/round-101/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞；N 门禁仍 verified。

## 2026-12-18 U02 作品真实页面后的 881 项全量全通过

- 当前测试树包含 U02 作品真实页面新建/上传/保存与发布，以及 U02 服务套餐和公开资料真实页面、U01 多申请人筛选/不采纳、U01 品牌公开需求与申请处理页面、U04 批注重开/只读写入拒绝、U04 所有者验收、U06 重新登记来源校验、N 门禁与全部既有最新断言；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（24.3 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U01/U02/U04/U06 与 U01—U06 合并及既有角色、模块用例均通过。证据：`.runtime/long-task/round-099/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞；N 门禁仍 verified。

## 2026-12-18 U02 服务套餐真实表单后的 881 项全量全通过

- 当前测试树包含 U02 服务套餐真实页面新建/保存/发布，以及 U02 公开资料真实页面、U01 多申请人筛选/不采纳、U01 申请处理与品牌公开需求页面、U04 批注重开/只读写入拒绝、U04 所有者验收、U06 重新登记来源校验、N 门禁与全部既有最新断言；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（24.4 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U01/U02/U04/U06 与 U01—U06 合并及既有角色、模块用例均通过。证据：`.runtime/long-task/round-097/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞；N 门禁仍 verified。

## 2026-12-18 U02 公开资料真实表单后的 881 项全量全通过

- 当前测试树包含 U02 公开资料真实页面保存/发布，以及 U01 多申请人筛选/不采纳、U01 品牌公开需求与申请处理页面、U04 批注重开/只读写入拒绝、U04 所有者验收、U06 重新登记来源校验、N 门禁与全部既有最新断言；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（24.2 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U01/U02/U04/U06 与 U01—U06 合并及既有角色、模块用例均通过。证据：`.runtime/long-task/round-095/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞；N 门禁仍 verified。

## 2026-12-18 U02 公开资料真实页面保存与发布

- 创作者所有者在真实市场页“公开资料”填写公开名称、公开介绍和专业领域，确认“保存草稿”；创作者管理员打开同一页面点击“发布已保存草稿”并确认“确认公开”；API 读到资料已发布，匿名公开资料返回相同名称，成员/只读成员原有 API 写拒绝继续通过。U02 文件通过（11.4 秒，总耗时 12.7 秒）；U01—U06 合并 8 项通过（1.6 分钟）。证据：`.runtime/long-task/round-094/u02-public-profile-ui.log`、`u01-u06-with-u02-profile-ui.log`。该断言已纳入 round-095 的 881 项全量复跑。
- U02 服务套餐真实页面：创作者管理员在“服务套餐”页新建套餐，填写标题、公开说明、内容类型、数量、价格、周期、修改次数和截止日期，保存草稿后勾选权利确认并发布；API 读到已发布版本，后续咨询、报价和权限拒绝继续通过。U02 文件通过（13.6 秒，总耗时 14.9 秒）；U01—U06 合并 8 项通过（1.6 分钟）。证据：`.runtime/long-task/round-096/u02-service-ui.log`、`u01-u06-with-u02-service-ui.log`。该断言已纳入 round-097 的 881 项全量复跑。
- U02 作品真实页面：创作者成员在作品表单填写标题、说明、内容类型、数量、价格、周期、修改次数和截止日期，通过真实文件输入上传 JPEG 图片并保存草稿；成员发布接口返回 403，由创作者管理员在真实作品列表确认权利并发布。U02 文件通过（14.1 秒，总耗时 15.3 秒）；U01—U06 合并 8 项通过（1.6 分钟）。证据：`.runtime/long-task/round-098/u02-work-ui.log`、`u01-u06-with-u02-work-ui.log`。该断言已纳入 round-099 的 881 项全量复跑。
- U02 报价修订真实页面：品牌要求修改后，创作者成员在合作详情“新一版方案”中填写报价金额与方案说明并保存草稿；成员提交接口返回 403，创作者管理员在真实页面点击“正式提交报价”并确认提交。U02 文件通过（16.3 秒，总耗时 17.8 秒）；U01—U06 合并 8 项通过（1.7 分钟）。证据：`.runtime/long-task/round-100/u02-quote-revision-ui.log`、`u01-u06-with-u02-quote-revision.log`。该断言已纳入 round-101 的 881 项全量复跑。
- U02 服务咨询真实页面：品牌所有者打开公开服务页，点击“发起定制需求”，选择所属品牌、填写需求标题、定制要求和截止日期，确认创建；API 读到咨询已创建且未自动成立合作，后续邀请、报价与权限拒绝继续通过。U02 文件通过（16.7 秒，总耗时 18.1 秒）；U01—U06 合并 8 项通过（1.7 分钟）。证据：`.runtime/long-task/round-102/u02-consultation-ui.log`、`u01-u06-with-u02-consultation-ui.log`。该断言已纳入 round-103 的 881 项全量复跑。
- U02 公开需求申请真实页面：创作者管理员打开公开需求详情，点击“申请承接”，填写数量与说明，核对并确认提交；API 重放同一请求仍返回原申请，修改说明返回 409，成员/只读申请与另一创作者隔离继续通过。U02 文件通过（18.6 秒，总耗时 20.0 秒）；U01—U06 合并 8 项通过（1.7 分钟）。证据：`.runtime/long-task/round-104/u02-application-ui.log`、`u01-u06-with-u02-application-ui.log`。该断言已纳入 round-105 的 881 项全量复跑。
- U02 服务咨询邀请真实页面：品牌所有者在真实“服务咨询”列表点击“邀请报价”、确认“确认邀请报价”；API 读到咨询已建立合作邀请，后续创作者接受、通知跳转与报价流程继续通过。U02 文件通过（20.1 秒，总耗时 21.4 秒）；U01—U06 合并 8 项通过（1.8 分钟）。证据：`.runtime/long-task/round-106/u02-consultation-invite-ui.log`、`u01-u06-with-u02-invite-ui.log`。该断言已纳入 round-107 的 881 项全量复跑。
- U02 合作邀请接受真实页面：创作者管理员打开真实合作详情，点击“接受邀请”、在弹窗确认“确认接受”；API 成功返回合作，后续通知、报价修订与确认流程继续通过。U02 文件通过（22.2 秒，总耗时 23.5 秒）；U01—U06 合并首次出现 U01/U04 worker 进程异常退出（0ms，非断言失败），重跑 8 项全部通过（1.8 分钟）。证据：`.runtime/long-task/round-108/u02-invitation-accept-ui.log`、`u01-u06-with-u02-accept-ui.log`。该断言在 round-107 全量之后加入，最新 881 项全量待重跑。

## 2026-12-18 U01 多申请人筛选与不采纳后的 881 项全量全通过

- 当前测试树包含 U01 多申请人筛选/不采纳真实页面，以及 U01 品牌公开需求与申请处理页面、U04 批注重开/只读写入拒绝、U04 所有者验收、U06 重新登记来源校验、N 门禁与全部既有最新断言；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（24.1 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U01/U04/U06 与 U01—U06 合并及既有角色、模块用例均通过。证据：`.runtime/long-task/round-093/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞；N 门禁仍 verified。

## 2026-12-18 U01 品牌申请处理真实页面后的 881 项全量全通过

- 当前测试树包含 U01 品牌申请处理真实页面确认邀请报价，以及 U01 公开需求真实页面、U04 批注重开/只读写入拒绝、U04 所有者验收、U06 重新登记来源校验、N 门禁与全部既有最新断言；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（23.8 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U01/U04/U06 与 U01—U06 合并及既有角色、模块用例均通过。证据：`.runtime/long-task/round-091/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞；N 门禁仍 verified。

## 2026-12-18 U01 品牌公开需求真实页面后的 881 项全量全通过

- 当前测试树包含 U01 品牌公开需求真实页面创建/发布/下架，以及 U04 批注重开/只读写入拒绝、U04 所有者验收、U06 重新登记来源校验、N 门禁与全部既有最新断言；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（23.5 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U01/U04/U06 与 U01—U06 合并及既有角色、模块用例均通过。证据：`.runtime/long-task/round-089/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞；N 门禁仍 verified。

## 2026-12-18 U01 品牌公开需求真实页面创建/发布/下架

- 品牌所有者在真实市场页创建关联新需求简报的公开需求草稿，确认保存、点击发布并确认，再从页面下架；API 分别读到 published 与 draft。U01 文件通过（首条 13.1 秒，全文件 3 项通过 27.8 秒）；U01—U06 合并 8 项通过（1.5 分钟）。证据：`.runtime/long-task/round-088/u01-brand-marketplace-page.log`、`u01-u06-with-u01-brand-marketplace-page.log`。该断言已纳入 round-089 的 881 项全量复跑。
- U01 申请处理真实页面：创作者对页面发布的公开需求提交申请后，品牌打开申请处理页，看到申请人并点击“邀请报价”、确认“确认邀请报价”；API 读到该申请已关联合作邀请。U01 文件通过（首条 13.8 秒，全文件 3 项通过 28.6 秒）；U01—U06 合并 8 项通过（1.5 分钟）。证据：`.runtime/long-task/round-090/u01-brand-application-invite.log`、`u01-u06-with-u01-application-invite.log`。该断言已纳入 round-091 的 881 项全量复跑。
- U01 多申请人筛选与不采纳：同一公开需求产生两位候选人，品牌申请处理页同时显示两行申请；按候选名称筛选后另一行消失，清空筛选后对第二位申请人确认“不采纳申请”，API 状态变为 declined。U01 文件通过（首条 14.1 秒，全文件 3 项通过 28.4 秒）；U01—U06 合并 8 项通过（1.6 分钟）。证据：`.runtime/long-task/round-092/u01-applications-filter-decline.log`、`u01-u06-with-u01-filter-decline.log`。该断言已纳入 round-093 的 881 项全量复跑。

## 2026-12-18 U04 批注重新打开与只读写入拒绝后的 881 项全量全通过

- 当前测试树包含 U04 批注“解决→重新打开→再解决”和创作者只读成员页面/API 写入拒绝，以及 U04 所有者验收、U06 重新登记来源校验、N 门禁和全部既有最新断言；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（23.3 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U04/U06 与 U01—U06 合并及既有角色、模块用例均通过。证据：`.runtime/long-task/round-087/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞；N 门禁仍 verified。

## 2026-12-18 U04 品牌管理员真实退回与品牌所有者验收后的 881 项全量全通过

- 当前测试树包含 U04 品牌管理员真实页面退回、品牌所有者真实页面验收，以及 U06 重新登记来源校验、N 门禁重签和全部既有最新断言；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（23.2 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U04/U06 与 U01—U06 合并及既有角色、模块用例均通过。证据：`.runtime/long-task/round-085/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞；N 门禁仍 verified。

## 2026-12-18 U04 真实详情页正式提交后的 881 项全量全通过

- 当前测试树包含 U04 v1/v2 真实详情页正式提交，以及 U06 重新登记来源校验、N 门禁重签和全部既有最新断言；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（23.3 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U06/U04 与 U01—U06 合并及既有角色、模块用例均通过。证据：`.runtime/long-task/round-083/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞；N 门禁仍 verified。

## 2026-12-18 U06 重新登记来源校验后的 881 项全量全通过

- 当前测试树包含 U06 来源失效后的重新登记拒绝断言，以及此前的来源失效预览/旧批准下载/新复用/待审批拒绝、U05 双边成功收尾/归档、N 门禁重签与全部既有最新断言；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（23.0 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U06/U01—U06 合并与既有角色、模块用例均通过。证据：`.runtime/long-task/round-081/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞；A/J/K/N/O/P 门禁当前均为 verified。

## 2026-12-18 U06 来源失效后新复用/审批校验与 N 门禁重签后的 881 项全量全通过

- 当前测试树包含 U06 来源失效后的新复用/待审批拒绝与取消清理、来源失效的真实浏览器断言、N 后端与浏览器重验证及 N 门禁重签；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（23.2 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U06/U01—U06 合并与既有角色、模块用例均通过。证据：`.runtime/long-task/round-079/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞；N 门禁已为 verified，O/P 未变，GHI 未重签。

## 2026-12-18 N 门禁来源校验改动后的重验证与重签

- N 门禁因 `accepted_library` 服务、路由与测试散列变化转为 `partial`。独立只读复核 `docs/acceptance/2026-12-18-N-source-revalidation-review.md` 结论为：后端校验可保留，修正功能说明中的前端提示表述并声明 U06 浏览器证据来源后，N 可按原限定范围重签；未新增永久撤销、角色、跨团队授权或迁移。
- 已修正 `docs/功能说明.md` 第 34.3 节：新建复用 503 保留输入并提示结果未知/仅重试原请求，待审批批准 503 提示当前版本或范围已变化，只有预览/旧批准下载显示对应来源不可用错误。
- 本轮 N 重验证证据：`n-gate-backend.log` 61 passed（3 警告）为 `test_accepted_library.py` 59 项加 `test_acceptance_n_20261117.py` 2 项；`n-gate-browser.log` N 浏览器 1 passed；`u06-reuse-source-loss.log` U06 来源失效浏览器 1 passed；`u01-u06-with-u06-reuse-source-loss.log` U01—U06 合并 8 passed。N 自身浏览器用例未新增来源失效断言，该行为浏览器证据明确来自 U06 用例。
- 已按独立复核重签 `docs/acceptance/NOP-closure-gate.json` 的 N 三项产物散列并记录 `source_revalidation`；N 恢复 verified，O/P 产物未变且仍 verified，GHI 未重签。最近 881 项全量结束于本次后端改动之前，不能充当新断言证据。`apps/api/build/lib` 仍是旧副本，不在 N 门禁产物中，发布打包前需另行核对。

## 2026-12-18 U05 双边成功收尾与 U06 真实源文件失效后的 881 项全量全通过

- 当前测试树包含 U05 双边合作项目自身成功收尾/归档与归档后双方写入拒绝，以及 U06 同一隔离上下文中真实删除发布源文件后的预览/旧批准下载失败与真实页面反馈；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（22.7 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U05/U06 与 U01—U06 合并用例均通过。证据：`.runtime/long-task/round-077/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞。

## 2026-12-18 独立关闭复核：没有可正式关闭的链或角色

- 新独立只读复核报告：`docs/acceptance/2026-12-18-U01-U06-nine-role-closure-review.md`（SHA-256 `240ff7fd757bb0274fe587c6e428d59b92889725080978d485bd1b964f8b13a8`）。结论确认 U01—U06 全部仍为 `partial`，品牌端 0/4、创作者端 0/4、平台管理端 0/1 不变，不存在可上调的链或角色。
- 关闭复核特别指出：U05“成功收尾/归档”是另建独立内部图片项目，不是本链双边合作项目自身的收尾/归档；U04 内部来源更新同样是独立内部项目，未落到本链双边合作项目自身；U06 来源文件失效目前是后端 `test_accepted_library.py` 集成证据，未进入统一浏览器链。三者均不能替代整链闭环。
- 本轮最新全量仍为 881 项中 **877 通过、0 失败、4 跳过**（22.8 分钟）；源码绑定与 A 门禁 source hash 记录见新报告第 7 节，当前 A 门禁仍为 verified，但不代表链或角色关闭。

## 2026-12-18 U04 反馈处理与 U06 真实成果库页面后的 881 项全量全通过

- 当前测试树包含 U04 真实反馈处理（创作者标记已处理、品牌解决批注）与 U06 真实成果库页面（创作者复用详情/下载入口、品牌归档视图与既有项目复用），以及全部既有最新断言，全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（22.8 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U04/U06 与 U01—U06 合并用例均通过。证据：`.runtime/long-task/round-073/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞。

## 2026-12-18 U04 真实验收/批注创建后的 881 项全量全通过

- 当前测试树包含 U04 真实页面最终验收、真实 UI 区块批注创建以及全部既有最新断言，全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（22.5 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U04 与 U01—U06 合并使用例均通过。证据：`.runtime/long-task/round-070/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞。

## 2026-12-18 U04 UI 保存与 U05 创作者变更/真实页面后的 881 项全量全通过

- 当前测试树包含 U04 真实 UI 保存草稿、U05 创作者侧变更提议/拒绝、U05 真实变更/争议/终止页面以及全部既有最新断言，全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（22.1 分钟）。
- 4 项跳过为环境条件跳过，未计为通过；U04、U05 与 U01—U06 合并均为 8 项通过。证据：`.runtime/long-task/round-067/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 阻塞。

## 2026-12-18 P3 加固与 U04/U05 最新断言后的 881 项全量全通过

- 当前测试树包含消息 P3 时序加固、U04 真实版本比较/载入本地、U05 成功收尾/归档等全部最新断言，全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（22.3 分钟）。
- 本次运行中：messaging-ui P3 读游标用例通过；U04 真实版本比较/载入通过；U05 成功收尾/归档通过。4 项跳过为环境条件跳过，未计为通过。证据：`.runtime/long-task/round-063/full-e2e-current.log`。
- 上一轮 round-061 的 P3 时序失败、定位与中间验证记录保留在下方历史中；当前源码完整栈复验仍因 Docker Hub 阻塞。

## 2026-12-18 消息 P3 读游标时序加固（含上一轮全量失败记录）

- U04 版本比较/载入与 U05 成功收尾/归档断言并入后的完整 881 项运行（round-061）结果：**876 通过、1 失败、4 跳过**（25.1 分钟）；失败为 `messaging-ui.spec.ts` P3“同范围旧读响应不得把显示游标从 3 退回 1”等待会话列表刷新超时。证据：`.runtime/long-task/round-061/full-e2e-current.log`。
- 根因：15 秒轮询更新消息后，已读标记通过 `requestAnimationFrame` 调度；页面使用虚拟时钟时，只推进一次 15 秒不保证轮询后的 rAF 已执行。另确认 `MessagingTransport.read` 有 20 秒超时，不能靠反复推进多个 15 秒来等待（会造成旧读请求超时，出现“读取失败”）。
- 最终加固：在 15 秒轮询后先让真实事件循环推进 50ms，使响应和 React 更新完成，再推进 50ms 虚拟时钟触发 rAF（总虚拟时间 15.1 秒，仍小于 20 秒超时）；保留原始旧读响应与列表刷新断言。
- 最终验证：P3 重复 8 次全部通过（`.runtime/long-task/round-062/messaging-p3-nudge-repeat.log`）；整个 `messaging-ui.spec.ts` 49 项全部通过（`.runtime/long-task/round-062/messaging-ui-full.log`）。
- 本轮只修改测试的时钟/等待方式，不改业务代码；加固后的完整 881 项全量尚待重跑，当前最近一次全绿仍是 24.2 分钟的上一测试树。

## 2026-12-18 UI 时序加固后的 881 项全量全通过

- 当前测试树包含品牌列表返回等待、消息分页回执渲染+底部滚动加固，以及 U04 内部来源、U05 阻断/只读等全部最新断言，全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（24.2 分钟）。
- 两处曾偶发失败的测试在完整运行中均通过；4 项跳过仍为环境条件跳过，未计为通过。证据：`.runtime/long-task/round-058/full-e2e-current.log`。
- 该完整运行验证了测试加固与全部最新业务断言，但当前源码完整栈复验仍受 Docker Hub 阻塞。

## 2026-12-18 长全量 UI 时序失败的加固

- 针对上一轮长全量偶发的两处 UI 时序失败：`brand.spec.ts` 在点击项目后先等待详情标题，再执行浏览器后退；`messaging-ui.spec.ts` 分页回执在断言已读 103 前先确认目标回执已渲染，并模拟滚至底部（产品要求底部才自动标记已读）。
- 加固前品牌用例 3 次重复通过；消息 pages 案例在仅补“推进假时钟轮询”、尚未补“确认目标回执渲染并滚到底部”时的一次 3 次重复中仍有 1 次停在 101（保留失败记录 `.runtime/long-task/round-057/affected-hardened-repeat.log`），随后补上该等待并重复 5 次全部通过。
- 最终加固后的定向重复结果：品牌筛选 5/5 通过（`.runtime/long-task/round-057/brand-filter-hardened-repeat.log`）；消息 pages 5/5 通过（`.runtime/long-task/round-057/messaging-pages-hardened-repeat.log`）。
- 本轮只修改测试等待/滚动条件，未修改业务代码；架构校验仍通过且 source hash 未变。加固后的测试树尚未重跑完整 881 项。

## 2026-12-18 U04 内部来源与 U05 阻断/只读断言后的 881 项全量复跑

- 首次完整运行：881 项中 **875 通过、2 失败、4 跳过**（24.3 分钟）。两失败为既有 `brand.spec.ts:449` 项目列表筛选返回与 `messaging-ui.spec.ts:75` 分页发送确认的时序等待；失败上下文显示元素/序号尚未完成，不涉及本轮新增业务代码。证据：`.runtime/long-task/round-056/full-e2e-current.log`。
- 定向复跑：上述两个 spec 的受影响 6 项 **全部通过**（9.0 秒）。证据：`.runtime/long-task/round-056/affected-rerun-1.log`。
- 随后同一测试树完整复跑：881 项中 **877 通过、0 失败、4 跳过**（23.9 分钟），包含 U04 内部来源更新、U05 阻断/终止后只读、U06 创作者复用/归档下载与 A 引用/项目中心同步。证据：`.runtime/long-task/round-056/full-e2e-current-rerun.log`。
- 该结果保留两处间歇性 UI 时序失败的记录；不能把第一次失败隐去，也不能把定向通过等同于全量通过。当前源码完整栈复验仍被 Docker Hub 阻塞。

## 2026-12-18 U06 最新断言后的 881 项全量全通过

- 当前测试树包含 U06 创作者侧复用与归档后旧批准复用下载、A 引用同步、项目中心更新、U04/U05 最新断言，全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（23.5 分钟）。4 项跳过为环境条件跳过，未计为通过。
- U06 创作者复用/归档下载、U01—U06 合并与生产构建均已通过；该全量仍不能替代当前源码容器完整栈验收。证据：`.runtime/long-task/round-052/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 网络超时受阻。

## 2026-12-18 当前源码类型检查、生产构建与前端单元测试

- 当前工作树运行 `npm run typecheck` 通过；`npm run build`（Next.js 16.5.2 生产构建 + 生产私有痕迹扫描）通过，输出 59 条生产痕迹检查、私有文件违规 0、开发文档违规 0。
- `npm run test --workspace apps/web`：**394 通过、14 跳过、0 失败**（408 项）。此前项目中心测试仍断言旧 U04 缺口文案，已改为当前“内部来源变更/版本比较”表述后通过。
- 架构校验再次通过，source hash 仍为 `d993e12e...`，A 门禁保持 `verified`。证据：`.runtime/long-task/round-051/typecheck.log`、`production-build.log`、`web-unit.log`、`arch-check-after-unit.log`。
- 该结果验证当前源码的非容器生产构建，不等同于容器完整栈验收；Docker Hub 仍阻塞。

## 2026-12-18 A 引用同步后的 881 项全量全通过

- 当前测试树包含 A 架构引用同步、项目中心六链摘要更新、U04/U05 最新断言等全部改动，全量 E2E 运行结果：**881 项中 877 通过、0 失败、4 跳过**（23.2 分钟）。4 项跳过为环境条件跳过，未计为通过。
- A 门禁重签后的 source hash 为 `d993e12e2ecc1a07e29eb9400ebab5700e894ef251a3a78df432ef1a906aac32`；A 门禁与本轮全量均通过，但仍不代表六链/九角色正式闭环。证据：`.runtime/long-task/round-049/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 网络超时受阻。

## 2026-12-18 独立只读复核（角色与 U 链计数不变）

- 独立只读复核报告：`docs/acceptance/2026-12-18-U01-U06-nine-role-reaudit.md`。结论：品牌端-角色 **0/4**、创作者端-角色 **0/4**、平台管理端-角色 **0/1** 均不能上调；U01—U06 六条链仍为 partial，未达正式闭环。
- 复核依据：当前 881 项全量 E2E 为 877 通过、0 失败、4 跳过（23.0 分钟，`.runtime/long-task/round-047/full-e2e-current.log`）；统一用例通过不等于整链/整角色闭环，U02—U06 真实页面表单流程、异常/失效/重放和平台管理员完整流程仍有缺口。
- 复核同时发现并已修正角色矩阵误归属：品牌所有者/创作者所有者的 U03 策划确认改由品牌/创作者管理员证据承载；创作者成员的 U03 批注处理移除（U04 批注处理保留）；创作者只读成员的 U04 批注拒绝移除。固定分母与九角色计数未变。A 门禁已重签且仍为 `verified`。

## 2026-12-18 U04 来源边界与 U05 争议/终止后的 881 项全量全通过

- 当前测试树包含 U04 来源更新拒绝/source_version 防护、U05 私密争议与双边终止等最新断言，全量 E2E 运行结果：**881 项中 877 通过、0 失败、4 跳过**（23.0 分钟）。4 项跳过仍为环境条件跳过，未计为通过。
- U04/U05 及 U01—U06 合并用例均通过；全量包含此前的 A 门禁文档修复、U06 跨范围/过期目标、真实页面检查与 keep-alive 修复后的 O 验收。证据：`.runtime/long-task/round-047/full-e2e-current.log`。
- 当前源码完整栈复验仍因 Docker Hub 网络超时受阻，不能以浏览器全量通过替代容器栈验收。

## 2026-12-18 U04 任务证据/版本历史与 U06 跨范围/过期目标后的 881 项全量全通过

- 当前测试树新增 U04 任务资料检索与版本历史保留断言，此前 U06 跨范围/过期目标断言也并入；全量 E2E 结果：**881 项中 877 通过、0 失败、4 跳过**（22.9 分钟）。4 项跳过仍为环境条件跳过，未计为通过。
- U04 文件通过（7.7 秒，总耗时 8.7 秒）；U01—U06 合并 8 项通过（1.1 分钟）；全量 881 项通过（22.9 分钟）。证据：`.runtime/long-task/round-043/u04-evidence-history.log`、`u01-u06-with-u04-evidence.log`、`full-e2e-current.log`。
- 此后 U04 又补外部合作来源更新拒绝与 `page_source_conflict` 保护：来源更新返回 `409 bilateral_change_required`，不匹配 source_version 保存草稿返回 `409 page_source_conflict`；U04 文件通过（8.5 秒，总耗时 9.7 秒），U01—U06 合并 8 项通过（1.2 分钟），随后已在最新 881 项全量复跑中通过（877/0/4，23.0 分钟）。证据：`.runtime/long-task/round-044/u04-source-change.log`、`u01-u06-with-u04-source-guard.log`、`.runtime/long-task/round-047/full-e2e-current.log`。
- U04 内部来源更新：内部项目来源版本 1→2，当前来源商品切换到新商品，立项 `scope_snapshot` 保持不变；外部合作来源拒绝路径仍在同一用例中验证。该内部项目不是本链详情页合作项目本身，二者不能互相替代。U04 文件通过（8.1 秒，总耗时 10.0 秒）；U01—U06 合并 8 项通过（1.2 分钟）。证据：`.runtime/long-task/round-055/u04-internal-source.log`、`u01-u06-with-u04-internal-source.log`。
- U04 真实页面版本比较/载入：创作者成员打开真实详情页编辑器，选择 v1/v2 在“版本比较”区域显示两版标题，选择 v1 并“载入此版”确认后标题回到 v1，服务器文档版本未变。U04 文件通过（9.8 秒，总耗时 11.1 秒）；U01—U06 合并 8 项通过（1.2 分钟）。证据：`.runtime/long-task/round-059/u04-history-compare-restore.log`、`u01-u06-with-u04-history.log`。
- U04 真实 UI 保存草稿：真实编辑器载入旧版后修改标题，经确认保存，API 读到页面版本递增且草稿标题为 `U04 detail page v2 via UI`；后续 v2 正式提交与验收继续通过。U04 文件通过（9.6 秒，总耗时 10.7 秒）；U01—U06 合并 8 项通过（1.2 分钟）。证据：`.runtime/long-task/round-066/u04-ui-draft-edit.log`、`u01-u06-with-u04-ui-draft.log`。
- U04 真实页面最终验收：品牌管理员打开带任务深链的项目页，看到正式交付标题 `U04 detail page v2`，点击“验收通过”并确认“确认验收”；随后 API 读到任务 accepted、交付验收数量 1。U04 文件通过（10.9 秒，总耗时 11.9 秒）；U01—U06 合并 8 项通过（1.2 分钟）。证据：`.runtime/long-task/round-068/u04-acceptance-ui.log`、`u01-u06-with-u04-acceptance-ui.log`。
- U04 真实详情页正式提交：创作者管理员打开详情页编辑器，选择已保存版本 v1/v2，点击“正式提交详情页”并确认“确认正式提交”；等待提交响应后从任务读取品牌任务和提交编号，后续反馈处理、品牌退回、第二版修订和页面验收都继续通过。U04 文件通过（16.7 秒，总耗时 18.0 秒）；U01—U06 合并 8 项通过（1.5 分钟）。证据：`.runtime/long-task/round-082/u04-ui-formal-submit.log`、`u01-u06-with-u04-ui-formal-submit.log`。该断言已纳入 round-083 的 881 项全量复跑。
- U04 真实 UI 批注创建：品牌成员在真实项目任务页打开“批注与处理”，选择目标区块、填写 `U04 brand member feedback`，点击“添加批注”并确认，等待反馈 POST 完成后可见反馈；随后创作者与品牌处理状态继续通过。U04 文件通过（12.4 秒，总耗时 13.5 秒）；U01—U06 合并 8 项通过（1.2 分钟）。证据：`.runtime/long-task/round-069/u04-feedback-ui.log`、`u01-u06-with-u04-feedback.log`。
- U04 真实页面品牌退回与所有者验收：品牌管理员在真实任务页打开 v1 细节交付，点击“退回修改”、填写审核意见并确认；后续创作者提交 v2 后，品牌所有者在真实项目页点击“验收通过”并确认“确认验收”，API 读到验收数量 1。U04 文件通过（18.7 秒，总耗时 19.9 秒）；U01—U06 合并 8 项通过（1.5 分钟）。证据：`.runtime/long-task/round-084/u04-owner-acceptance-admin-return.log`、`u01-u06-with-u04-owner-acceptance.log`。该断言已纳入 round-085 的 881 项全量复跑。
- U04 真实 UI 反馈处理：创作者在真实任务页填写处理说明并确认“标记已处理”，展开处理记录后可见说明；品牌成员在真实任务页确认“解决批注”；API 分别读到 `addressed` 与 `resolved`。U04 文件通过（14.5 秒，总耗时 15.7 秒）；U01—U06 合并 8 项通过（1.3 分钟）。证据：`.runtime/long-task/round-071/u04-feedback-status-ui.log`、`u01-u06-with-u04-feedback-status.log`。
- U04 批注重新打开与只读写入拒绝：品牌成员在真实任务页完成“解决→重新打开→再解决”，事件序列为 addressed/resolved/open/resolved；创作者只读成员在真实页面不显示“添加批注”或“标记已处理”，API 状态写入返回 403。U04 文件通过（20.1 秒，总耗时 21.4 秒）；U01—U06 合并 8 项通过（1.5 分钟）。证据：`.runtime/long-task/round-086/u04-feedback-reopen-viewer.log`、`u01-u06-with-u04-feedback-reopen.log`。该断言已纳入 round-087 的 881 项全量复跑。
- U05 私密争议：品牌管理员发起、创作者管理员追加记录、品牌管理员解决；双方成员/只读写入返回 403，成员可读且 `can_write=false`，争议版本与条目一致。U05 文件通过（8.4 秒，总耗时 9.6 秒）；U01—U06 合并 8 项通过（1.2 分钟）。证据：`.runtime/long-task/round-045/u05-private-dispute.log`、`u01-u06-with-u05-dispute.log`。
- U05 双边终止：品牌管理员发起终止，品牌管理员确认本方，创作者成员/只读确认返回 403，创作者管理员确认后状态为 `terminated`。U05 文件通过（8.7 秒，总耗时 9.8 秒）；U01—U06 合并 8 项通过（1.1 分钟）。证据：`.runtime/long-task/round-046/u05-termination.log`、`u01-u06-with-u05-termination.log`。
- U05 阻断与终止后只读：待确认变更时终止返回 `409 termination_pending_work`，项目归档阻断项含 `pending_changes`；未解决争议时含 `pending_disputes`，解决后移除；终止后新争议返回 `409 dispute_read_only`，争议页 `can_write=false`。U05 文件通过（9.9 秒，总耗时 11.3 秒）；U01—U06 合并 8 项通过（1.2 分钟）。证据：`.runtime/long-task/round-054/u05-blockers-log.log`、`u01-u06-with-u05-blockers.log`。
- U05 成功收尾/归档：同工作区内部图片项目上传证明并验收 1 张，项目归档阻断项为空，品牌所有者归档成功。该内部项目不是本条 U05 双边合作项目本身；后续已另补双边合作项目自身的成功收尾/归档（见下条）。U05 文件通过（9.5 秒，总耗时 10.8 秒）；U01—U06 合并 8 项通过（1.3 分钟）。证据：`.runtime/long-task/round-060/u05-closeout-archive.log`、`u01-u06-with-u05-closeout.log`。
- U05 双边合作项目成功收尾/归档：另建一条真实双边合作，完成创作者制作提交与品牌验收后，品牌归档先因缺少创作者收尾被拒（`project_incomplete`）；创作者管理员在真实项目页确认本方收尾，品牌项目归档阻断项清空；品牌所有者在真实项目页归档，创作者页显示“合作已归档”且无新建制作任务按钮；归档后品牌新建任务返回 `409 project_archived`，创作者侧项目只读且新建任务返回 `409 project_locked`。U05 文件通过（13.9 秒，总耗时 14.9 秒）；U01—U06 合并 8 项通过（1.3 分钟）。证据：`.runtime/long-task/round-075/u05-bilateral-closeout.log`、`u01-u06-with-u05-bilateral-closeout.log`。该断言已纳入 round-079 的 881 项全量复跑。
- U05 创作者侧变更提议：创作者成员发起变更，品牌成员拒绝返回 403，品牌管理员说明理由拒绝后状态为 `rejected`，项目金额保持 20000 不变。U05 文件通过（9.0 秒，总耗时 10.1 秒）；U01—U06 合并 8 项通过（1.1 分钟）。证据：`.runtime/long-task/round-064/u05-creator-change.log`、`u01-u06-with-u05-creator-change.log`。
- U05 真实变更/争议/终止页面：变更记录显示合作变更已生效、创作者提议已拒绝及拒绝原因；合作详情争议区显示“已记录解决”和双方历史；终止区显示“已双边确认终止”及原因。U05 文件通过（11.0 秒，总耗时 12.2 秒）；U01—U06 合并 8 项通过（1.2 分钟）。证据：`.runtime/long-task/round-065/u05-real-pages.log`、`u01-u06-with-u05-real-pages.log`。
- 同轮再次探测 Docker Hub：`docker pull python:3.12-slim-bookworm` 仍在 `registry-1.docker.io:443` 连接超时失败（`.runtime/long-task/round-043/docker-python-pull.log`）；当前源码完整栈复验继续受阻。

## 2026-12-18 A 架构文档修复与 A 门禁重签

- 修复 A 门禁架构文档中的陈旧实现状态：`00-current-architecture.md`、`01-scope-trace.md`、`06-user-journeys.md`、`07-decisions-and-differences.md` 更新 D04-15/16、功能计数（75 implemented、1 partial、2 planned）、U02 报价有效期/服务分类、U04 视频、U05 争议等描述，不改变功能 ID/范围与角色分母。
- 重新生成架构清单（页面/接口/数据字典/ER），`node scripts/check-architecture.mjs` 校验无错误，随后 `--record` 重签 A 设计门禁；source hash 更新为 `fc2f3d97596d9002340300152f7a448725f537c3a3e22541feae4bcb321c38bf`，已验证时间为 2026-12-17T16:45:52.763Z。
- 复验：`architecture-center.spec.ts`、`project-center-server.spec.ts`、`project-center.spec.ts` 共 11 项通过（40.7 秒）；A 门禁 Node 单元测试 1 项通过；项目中心读取 A 门禁状态为 `verified`。证据：`.runtime/long-task/round-041/a-architecture-check.log`、`architecture-export.log`、`a-record-inventory.log`、`a-gate-browser.log`、`a-gate-unit.log`。
- 该修复只处理架构设计与门禁产物，不替代 U01—U06/九角色正式复核，不改角色计数。
- 后续同步：将六条统一测试源加入架构旅程、更新 U01—U06 partial 摘要和 CHG-13 当前指针，并更新项目中心六链覆盖/缺口与焦点步骤；重新生成架构清单并再次重签 A 门禁，source hash 为 `d993e12e2ecc1a07e29eb9400ebab5700e894ef251a3a78df432ef1a906aac32`。架构校验无错误；11 项浏览器与 1 项 Node 单元测试通过（`.runtime/long-task/round-048/`）。角色/整链计数不变。

## 2026-12-18 U02 申请/权限与 U03 来源断言后的 881 项全量全通过

- 当前测试树包含 U02 公开需求申请重复/跨申请人、权限失效页面通知，以及 U03 非法来源引用拒绝等最新断言，全量 E2E 运行结果：**881 项中 877 通过、0 失败、4 跳过**（23.7 分钟）。4 项跳过仍为固定 C 演示账号 2 项、`dev-roles` 无就绪私有夹具 1 项、完整栈专用 B 用例 1 项，未计为通过。
- U01—U06、U02/U03 最新分支、角色边界、真实页面检查、keep-alive 修复后的 O 验收及其他全部用例均通过。证据：`.runtime/long-task/round-039/full-e2e-current.log`。此后又加入 U06 跨范围/过期目标断言，U06 单跑与 U01—U06 合并 8 项通过，随后已在最新 881 项全量复跑中通过（877/0/4，23.0 分钟）。
- 当前源码完整栈复验仍因 Docker Hub 基础镜像拉取超时受阻，不能用当前全量浏览器通过替代容器栈验收。

## 2026-12-18 U03 最新断言后的 881 项全量全通过

- 当前测试树包含 U03 策划退回修订、正式交付验收，以及 U02/U06 此前新增断言，全量 E2E 运行结果：**881 项中 877 通过、0 失败、4 跳过**（22.2 分钟）。4 项跳过仍为固定 C 演示账号 2 项、`dev-roles` 无就绪私有夹具 1 项、完整栈专用 B 用例 1 项，未计为通过。
- U01—U06、U03 新分支、角色边界、真实页面检查、keep-alive 修复后的 O 验收及其他全部用例均通过。证据：`.runtime/long-task/round-035/full-e2e-current.log`。此后又加入 U03 非法来源引用拒绝、U02 公开需求申请边界与权限失效页面通知断言，U03/U02 单跑与 U01—U06 合并 8 项通过，随后已在 2026-12-18 最新全量复跑中通过（877/0/4，23.7 分钟）。
- 当前源码完整栈复验仍因 Docker Hub 基础镜像拉取超时受阻，不能用当前全量浏览器通过替代容器栈验收。

## 2026-12-17 最新断言后的 881 项全量全通过

- 当前测试树在加入 U02 报价退回修订/公开内容下架、U06 复用拒绝/取消、成员移除失效、项目目标复用与归档断言后，全量 E2E 再次运行：**881 项中 877 通过、0 失败、4 跳过**（22.4 分钟）。4 项跳过仍为固定 C 演示账号 2 项、`dev-roles` 无就绪私有夹具 1 项、完整栈专用 B 用例 1 项，未计为通过。
- U01—U06 统一用例、U02/U06 新分支、之前的角色边界与真实页面检查、keep-alive 修复后的 O 验收及其他全部用例均通过。证据：`.runtime/long-task/round-032/full-e2e-current.log`。此后又加入 U03 策划退回修订与正式交付验收断言，U03 单跑和 U01—U06 合并 8 项通过，随后已在 2026-12-18 全量复跑中通过（877/0/4，22.2 分钟）。
- 当前源码完整栈复验仍因 Docker Hub 基础镜像拉取超时受阻，不能用当前全量浏览器通过替代容器栈验收。

## 2026-12-17 隔离 API keep-alive 修复与当时 881 项全量全通过

- 复现与修复：全量中 O 验收用例偶发 `route.fetch: read ECONNRESET`。隔离测试 API 使用 Uvicorn 默认 5 秒 keep-alive，长流程空闲后 Node 端可能复用服务端已关闭的连接；将 `scripts/isolated-platform-api.py` 的 `timeout_keep_alive` 设为 60 秒。该脚本仅用于测试隔离 API，不改变生产服务配置。
- 复验：O 验收连续运行 5 次全部通过（1.6 分钟）；J/K/N/O/P 与平台相关 51 项门禁浏览器批次全部通过（3.0 分钟）。J/K 证书已更新脚本散列并记录 `isolated_api_recheck`；NOP 证书产物清单未列入该脚本，已记录该门禁定义局限，O/N/P 用例实际复跑通过；LM 仍为 partial。
- 该次运行时点的测试树全量 E2E：**881 项中 877 通过、0 失败、4 跳过**（22.3 分钟）。4 项跳过为固定 C 演示账号 2 项、`dev-roles` 无就绪私有夹具 1 项、完整栈专用 B 用例 1 项；未计为通过。U01—U06、角色、真实页面检查、keep-alive 修复后的 O 验收及全部其他用例均通过。此后补入的 U02 报价退回修订/公开内容下架、U06 复用拒绝/取消、成员移除失效、项目目标复用与归档断言已并入最新全量复跑并通过（877/0/4，22.4 分钟）。
- 证据：`.runtime/long-task/round-026/o-keepalive-repeat5.log`、`.runtime/long-task/round-026/gate-browser-after-keepalive.log`、`.runtime/long-task/round-026/full-e2e-final.log`。当前源码完整栈复验仍因 Docker Hub 基础镜像拉取超时失败；不能以当前全量 E2E 全通过替代容器栈验收。

## 2026-12-17 独立证据审计与 U01 需求下架补测

- 独立只读子代理审阅了 U01—U06、角色用例、放行规则、角色矩阵、验证记录与架构映射。结论：固定计数（0/4、0/4、0/1）与项目“全文验收”规则一致，六条链和九角色仍未闭环。审计摘要（含证据边界、各链/各角色缺口、文档不一致项）见 `docs/acceptance/2026-12-17-U01-U06-nine-role-independent-audit.md`。本轮只记录审计结论，不将角色或链改为完成。
- 审计后补充 U01 明确缺口：新增“公开需求下架后，旧公开详情不可访问，待处理申请邀请被拒且不建立合作”的回归，位于 `tests/e2e/u01-procurement-unified.spec.ts`。新用例通过（6.3 秒，命令总耗时 37.4 秒）；U01 文件 3 项全部通过（25.1 秒）。日志：`.runtime/long-task/round-021/u01-demand-withdrawal.log`、`u01-full.log`。
- 修正文档：`docs/角色权限与进度.md` 不再把创作者成员的作品/报价草稿证据归给品牌成员；新增审计摘要并在 `docs/开发顺序与联调放行.md` 顶部记录当前仍未正式闭环。角色计数保持 0/4、0/4、0/1。
- U02 跨角色补充：品牌管理员、品牌成员和品牌只读成员均可读取公开作品与创作者资料；管理员和成员可发起套餐咨询并生成私有需求草稿；只读成员发起咨询返回 403 `forbidden`。U02 文件通过（7.6 秒）。证据：`.runtime/long-task/round-021/u02-full.log`。
- U03 跨角色补充：品牌管理员、品牌成员、品牌只读成员可读取策划；品牌成员/只读成员确认策划返回 403，品牌管理员完成确认；创作者管理员完成正式送审，创作者成员/只读成员送审返回 403。U03 文件通过（8.1 秒）。证据：`.runtime/long-task/round-021/u03-full.log`。
- U03 策划退回修订：品牌成员/只读成员要求修改返回 403；品牌管理员要求修改后未确认；创作者成员修改草稿、创作者管理员再次送审；品牌成员/只读成员再次确认返回 403；品牌管理员确认最终版本后用该版本完成任务关联。U03 文件通过（8.8 秒，总耗时 10.0 秒）；U01—U06 合并 8 项通过（1.1 分钟）。证据：`.runtime/long-task/round-033/u03-creative-return.log`、`u01-u06-with-creative-return.log`。
- U03 正式交付验收：创作者成员上传图片并保存草稿，成员直接提交返回 403；创作者管理员正式提交；品牌成员/只读成员验收返回 403；品牌管理员验收后任务状态变为已验收、项目交付数量增加。U03 文件通过（8.9 秒，总耗时 10.0 秒）；U01—U06 合并 8 项通过（1.1 分钟）。证据：`.runtime/long-task/round-034/u03-formal-delivery.log`、`u01-u06-with-production-delivery.log`。
- U03 来源引用拒绝：草稿引用不在项目共享来源内的图片返回 `409 creative_reference_invalid`，随后合法草稿、退回修订和正式交付流程继续通过。U03 文件通过（8.9 秒，总耗时 10.0 秒）；U01—U06 合并 8 项通过（1.1 分钟）。证据：`.runtime/long-task/round-036/u03-source-reference.log`、`u01-u06-with-source-reference.log`。
- U04 跨角色补充：创作者管理员执行详情页正式提交，成员/只读提交返回 403；品牌管理员完成最终验收；品牌成员反馈、品牌管理员/成员/只读读取与最终流程保持通过。U04 文件通过（7.6 秒）。证据：`.runtime/long-task/round-024/u04-full.log`。
- U05 跨角色补充：品牌管理员更新预算并确认本方变更，创作者管理员确认本方变更；双方成员/只读确认变更返回 403；成员/只读读取私有账本返回 403，管理员可读账本。U05 文件通过（7.7 秒）。证据：`.runtime/long-task/round-024/u05-full.log`。
- U06 跨角色补充：品牌管理员登记成果并批准复用，品牌成员发起复用，品牌只读成员登记/复用拒绝；创作者管理员登记本方成果，创作者成员/只读可读但登记被拒。U06 文件通过（7.6 秒）。证据：`.runtime/long-task/round-024/u06-full.log`。
- U06 复用异常：同一资产/目标/政策的重复申请返回 `409 library_duplicate`；品牌管理员拒绝复用，拒绝后状态为 `rejected`、不可下载；品牌成员取消本人待处理申请成功，品牌只读成员取消被 403 拒绝；拒绝/取消后的下载均返回 `409 library_locked`。U06 文件通过（7.8 秒，总耗时 8.8 秒）。证据：`.runtime/long-task/round-029/u06-reuse-branches.log`。
- U06 成员移除失效：移除品牌成员和创作者成员后，他们访问对应成果库、成果和复用详情均返回 404；仍在团队的只读成员保持可读。U06 文件通过（8.6 秒，总耗时 9.7 秒）；U01—U06 合并 8 项通过（1.1 分钟）。证据：`.runtime/long-task/round-029/u06-member-revocation.log`、`u01-u06-with-member-revocation.log`。
- U06 项目目标复用与归档：品牌成员对项目目标发起复用、品牌管理员批准，目标链接为真实项目；品牌只读成员归档成果返回 403，品牌管理员归档后默认资产列表隐藏、归档列表可见，归档成果再次发起复用返回 409。U06 文件通过（8.0 秒，总耗时 9.0 秒）；U01—U06 合并 8 项通过（1.1 分钟）。证据：`.runtime/long-task/round-031/u06-project-archive.log`、`u01-u06-with-project-archive.log`。
- U06 跨范围与过期目标：跨渠道复用返回 `409 library_scope_conflict`；目标更新后使用旧目标版本复用返回 `409 library_version_conflict`。U06 文件通过（8.6 秒，总耗时 9.7 秒）；U01—U06 合并 8 项通过（1.1 分钟）。证据：`.runtime/long-task/round-040/u06-scope-stale.log`、`u01-u06-with-scope-stale.log`。
- U06 创作者侧复用与归档下载：创作者成员申请项目目标复用，创作者只读申请被拒，创作者管理员批准并取得受控 ZIP；品牌成果归档后既有已批准项目复用仍可下载，新复用仍被 409 锁定。U06 文件通过（9.4 秒，总耗时 10.6 秒）；U01—U06 合并 8 项通过（1.2 分钟）。证据：`.runtime/long-task/round-050/u06-creator-archive-reuse.log`、`u01-u06-with-creator-archive-reuse.log`。
- U06 后端存储边界：`test_accepted_library.py` **58 通过**（3 分 24 秒），覆盖原始存储链接拒绝、存储助手错误映射 `library_storage_unavailable`、损坏/不匹配来源拒绝、空/并发/授权与归档保留已批准包等。仅旧 Starlette/httpx 与 Pydantic 字段告警，0 失败/跳过。证据：`.runtime/long-task/round-053/accepted-library-pytest.log`。
- U06 真实成果库页面：创作者管理员打开成果库，切到“复用记录”，看到用途并打开“查看用途”，详情显示已批准且可下载用途包；品牌管理员归档后默认列表隐藏成果，勾选“已归档”后可见，复用记录显示既有项目复用。U06 文件通过（10.0 秒，总耗时 11.2 秒）；U01—U06 合并 8 项通过（1.3 分钟）。证据：`.runtime/long-task/round-072/u06-library-pages.log`、`u01-u06-with-u06-library-pages.log`。
- U06 真实源文件失效：在隔离 platform schema 的媒体根目录中，提交前后快照定位本次正式发布源文件并删除；随后品牌/创作者资产真实预览返回 `503 library_storage_unavailable`，品牌归档资产与创作者资产的既有已批准复用下载均返回同一错误；创作者真实成果库页显示“预览不可用”，打开已批准复用并下载时显示 `操作未完成：library_storage_unavailable`。U06 文件通过（10.7 秒，总耗时 11.9 秒）；U01—U06 合并 8 项通过（1.4 分钟）。证据：`.runtime/long-task/round-076/u06-source-loss.log`、`u01-u06-with-u06-source-loss.log`。来源失效后的新复用申请与重新登记来源校验仍待补。
- U06 来源失效后的新复用与待审批批准：后端新增回归 `test_source_loss_blocks_new_and_pending_reuse_but_allows_cancel`，`test_accepted_library.py` 现 **59 项通过**（200.59 秒）；统一 U06 用例在来源有效时建立待审批复用与专用目标，删除发布源文件后，新复用申请与待审批批准均返回 `503 library_storage_unavailable`，待审批取消成功，真实页面仍显示预览不可用和下载错误。U06 文件通过（11.4 秒，总耗时 12.7 秒）；U01—U06 合并 8 项通过（1.4 分钟）。证据：`.runtime/long-task/round-078/accepted-library-pytest.log`、`u06-reuse-source-loss.log`、`u01-u06-with-u06-reuse-source-loss.log`。该断言与后端改动已纳入 round-079 的 881 项全量复跑；重新登记来源校验见下条。
- U06 来源失效后的重新登记校验：在同一隔离上下文中另建品牌内部已验收但未登记的来源，删除其目录源文件后，品牌管理员尝试登记成果返回 `503 library_storage_unavailable`，且未生成对应资产；U06 文件通过（11.9 秒，总耗时 13.1 秒）；U01—U06 合并 8 项通过（1.4 分钟）。证据：`.runtime/long-task/round-080/u06-rereg-source-loss.log`、`u01-u06-with-u06-rereg-source-loss.log`。该断言已纳入 round-081 的 881 项全量复跑。
- U01—U06 合并复跑：8 项全部通过（58.7 秒）；当前全量套件共 881 项，尚未重跑全部文件。证据：`.runtime/long-task/round-024/u01-u06-full.log`。
- U03—U06 真实页面检查：U03 品牌管理员看到“策划与分镜”页；U04 创作者只读成员打开详情页编辑器；U05 品牌管理员看到“财务台账”页、品牌成员看到权限提示；U06 品牌管理员在“成果资产”页看到登记成果和“查看 U06 accepted image”入口。U01—U06 合并含真实页面检查后 8 项全部通过（1.0 分钟）。证据：`.runtime/long-task/round-024/u01-u06-ui-full.log`。
- U02 报价退回修订：品牌所有者退回报价；品牌成员/只读退回返回 403；创作者成员修订草稿、提交被 403；创作者管理员重新提交；品牌管理员确认。U02 文件通过（7.7 秒，总耗时 8.7 秒）。证据：`.runtime/long-task/round-027/u02-quote-revision.log`。
- U02 公开内容下架：创作者成员/只读下架作品返回 403；创作者只读下架公开资料返回 403；创作者管理员下架作品、服务和公开资料后匿名公开入口均返回 404。U02 文件通过（7.7 秒，总耗时 8.8 秒）。U01—U06 合并 8 项通过（1.1 分钟）。证据：`.runtime/long-task/round-027/u02-withdrawal.log`、`u01-u06-latest.log`。
- U02 公开需求申请边界：品牌准备并发布需求；创作者管理员申请成功；完全相同重试返回原申请，修改内容返回 `409 marketplace_application_exists`；创作者成员/只读申请返回 403；另一创作工作区看不到该申请，尝试撤回返回 `404 marketplace_not_found`。U02 文件通过（8.7 秒，总耗时 9.9 秒）；U01—U06 合并 8 项通过（1.2 分钟）。证据：`.runtime/long-task/round-037/u02-application-branches.log`、`u01-u06-with-application-branches.log`。
- U02 权限失效页面：成员移除前通知页可见通知，移除后刷新通知页无通知行、旧合作详情不再显示。U02 文件通过（9.8 秒，总耗时 11.0 秒）；U01—U06 合并 8 项通过（1.3 分钟）。证据：`.runtime/long-task/round-038/u02-permission-page.log`、`u01-u06-with-permission-page.log`。
- 当前 881 项全量复跑：**876 通过、1 失败、4 跳过**（21.5 分钟）。U01—U06 与角色用例全部通过；唯一失败为 `acceptance-o-20261117` 的隔离 API `route.fetch: read ECONNRESET`（GET milestones），属传输层抖动；该用例单独重跑通过（18.1 秒）。证据：`.runtime/long-task/round-024/full-e2e-current.log`、`acceptance-o-rerun.log`。仍未取得当前 881 项全量全通过。
- 完整栈网络重试：再次执行 `docker pull python:3.12-slim-bookworm` 仍因连接 `registry-1.docker.io:443` 超时失败；当前源码容器栈仍不能复验。日志 `.runtime/long-task/round-021-python-base-pull.log`。
- 当前全量套件新增本 U01 用例后为 881 项；上一次全量全绿结果 876 通过/0 失败/4 跳过对应新增前的 880 项，尚未重跑全量。新增 U01 用例和 U01 整套已单独通过，不能把旧全量计数直接当作新树结果。

## 2026-12-17 全量 E2E 全通过；当前完整栈重跑受网络阻塞

- 平台隔离夹具清理修复：`tests/e2e/helpers/platform-api.ts` 关闭上下文前执行 `unrouteAll({behavior:'ignoreErrors'})`。此前的 AF、D 两项 `route.fetch: Request context disposed` 在单独复跑和门禁浏览器批次 51 项中不再出现；该测试夹具文件属于 J/K/LM/NOP 证书产物，已按复验结果追加更新 J/K/N/O/P 散列，LM 仍为 partial。项目中心与门禁浏览器 8 项复验通过，J/K/N/O/P 状态均为 verified。
- 修复后全量 E2E：880 项中 **876 通过、0 失败、4 跳过**，20.9 分钟。4 项跳过为明确的环境条件跳过：固定 C 演示账号 2 项、`dev-roles` 无就绪私有夹具 1 项、完整栈专用 B 用例 1 项；未计入通过。压力重复中曾出现一次 Edge worker 进程退出（3221226505，无业务断言失败），最终全量运行未再出现。
- 前端复验：Node 408 项中 394 通过、14 跳过、0 失败；类型检查、生产构建通过。证据（`.runtime/long-task/round-020/`）：`platform-close-fix-repeat5.log`（10 次压力中 9 通过、1 次 Edge worker 崩溃）、`platform-close-fix-rerun.log`（AF/D 2 项通过）、`gate-browser-after-fixture-fix.log`（51 项通过）、`project-center-after-fixture.log`（8 项通过）、`full-e2e-final.log`（876 通过/0 失败/4 跳过）、`web-unit-after-fixture.log`。
- 当前源码完整栈重跑尝试：启动 Docker Desktop 后执行 `scripts/verify-full-stack.ps1 -KeepRunning` 在 `stage=start` 失败，Docker BuildKit 拉取基础镜像元数据时连接 `registry-1.docker.io:443` 超时；记录为 `passed=false`、`apiWorkerVerified=false`、`browserVerified=false`，诊断见 `.runtime/b-infra-cbd40235323a464ba477c4f2bba47ecc.diagnostic.json`，记录 `.runtime/bcp-full-stack-verify-ccb396dd6ba0.json`，日志 `.runtime/long-task/round-020/full-stack-current.log`。本轮前期 round-015 的完整栈通过基于修复退出竞态前的源码，不能冒充当前最终源码的容器复验；当前开发服务、生产构建与浏览器回归通过不等于容器栈已复验。

## 2026-12-17 退出登录竞态修复与全量复跑

- 复现与根因：在 `/members` 刷新后点击退出，`/auth/logout` 返回 200 的同时，两个后台请求的迟到 401 触发 `bcp:unauthenticated`；会话过期处理把显式退出标记清掉，受保护路由随后重定向到 `/login?next=/app/.../members`。重复运行原账户用例 20 次失败 1 次；调试记录见 `.runtime/long-task/round-019/logout-debug-repeat30-reload.log`。
- 修复：`apps/web/src/components/session.tsx` 增加显式退出标记和 `/auth/me` 检查代次；显式退出后忽略迟到的 `bcp:unauthenticated`，旧 `/auth/me` 响应不得改写新状态；`setUser` 同时结束加载状态。新增 `accounts.spec.ts` 的迟到过期回归用例。
- 回归：修复前带刷新的迟到用例重复 10 次失败 1 次；修复后两个退出用例各重复 20 次，共 40/40 通过（`.runtime/long-task/round-019/logout-race-green.log`）。前端 Node 408 项中 394 通过、14 跳过、0 失败；类型检查与生产构建通过。
- 修复后全量 E2E：880 项中 **874 通过、2 失败、4 跳过**（20.4 分钟）。失败项为 `acceptance-af.spec.ts` 的 AF 目录/计划用例和 `package-d.spec.ts` 的 D 媒体用例，均为 `platformFixture` 关闭上下文时后台请求尚未完成导致的 `route.fetch: Request context disposed`，不是业务断言；两项单独复跑通过（22.6 秒）。因此退出登录竞态已解决，但尚未取得全量全通过。
- 证据：`.runtime/long-task/round-019/logout-race-red3.log`、`logout-race-green.log`、`logout-debug-repeat30-reload.log`、`full-e2e-final.log`、`fixture-close-rerun.log`、`web-unit.log`、`web-typecheck.log`、`web-build.log`。

## 2026-12-17 J/K/N/O/P 证书兼容复验与显式重签

- 核对证书差异：J 为 `conftest.py`、`test_detail_pages.py`、`block-generation-ui.spec.ts`、`acceptance-j-20261117.spec.ts`；K 为 `conftest.py` 和 `requirements.lock`；N/O/P 仅为 `conftest.py`。生产源码未变。K 的当前 `requirements.lock` 与原始验收文件内容逐行一致，仅 CRLF→LF 导致散列不同。
- 复验：J/K 父级 109 通过、音轨修复后视频 21 通过、J 详情页 40 通过、N 60 通过、O 79 通过/1 跳过（宿主符号链接 WinError 1314）、P 统计 44 通过、P 平台扩展 169 通过；J 包 Node 13 通过；完整前端 Node 408 项中 394 通过、14 跳过、0 失败；类型检查通过。真实浏览器最终同一批次 51 通过、0 失败（3.2 分钟）。依赖锁 56 项全部与安装环境一致，`pip check` 无破损，`pip-audit -r requirements.lock` 无已知漏洞；当前锁已用于独立完整栈构建。
- 按兼容复验结果显式更新 `docs/acceptance/JK-closure-gate.json` 和 `docs/acceptance/NOP-closure-gate.json` 的受影响测试基础设施/锁文件散列，并保留 `previous_verified_at` 与 `compatibility_recheck` 引用；`decision/apiVerified/browserVerified/reviewed` 与原业务范围未改写。完整记录见 `docs/acceptance/2026-12-17-JK-NOP-compatibility-recheck.md`。
- 门禁及项目中心复验：J/K/N/O/P 产物失配数均为 0，项目中心状态均为 verified；门禁与项目中心浏览器 8 项通过（25.3 秒）；前端全套 394 通过、14 跳过。证据在 `.runtime/long-task/round-018/`：`gate-reverify-*.log`、`gate-browser-reverify-final.log`、`lock-version-check.log`、`pip-check.log`、`pip-audit-lock.log`、`web-unit-after-gate.log`、`project-center-after-gate.log`。

## 2026-12-17 修复后全量 E2E 复跑

- 修复首轮 14 项失败后重跑全部 93 个 Playwright 文件：879 项中 **874 通过、1 失败、4 跳过**，耗时 23.5 分钟。首轮 14 项失败现已全部有定向通过证据；本次全量中仅 `accounts.spec.ts` 的退出登录断言失败。
- 唯一失败：点击“退出登录”后实际落在 `/login?next=%2Fapp%2F...%2Fmembers`，测试期望 `/login`。单用例复跑通过（2.1 秒），说明是显式退出与受保护路由替换之间的时序/状态竞态而非稳定复现；目前不能据此宣称全量全通过，后续需稳定处理该竞态。
- 证据：`.runtime/long-task/round-018/full-e2e-after-gate.log`、`accounts-logout-rerun.log`、`failed-subset-after-cert-recheck.log`（28 项全通过）。

## 2026-12-17 全量 E2E 首轮失败收口

- 首轮全量 14 项失败经过测试侧修复与定向复验，13 项已有通过证据；仅项目中心的 J/K/N/O/P 证书状态断言仍失败。新增修复包括：为 `marketplace-creator-ui` 夹具补 `/marketplace/service-categories` 空列表响应；消息 R1 五个模式在点击确认后等待补漏请求真正触发，再检查已读顺序；生成提议的 pending 用例在释放旧响应前等待组件中止控制器；正式导出的 `ignoreAbort` 探针提前创建 trace 并监听 abort，且同样先确认中止再释放响应；项目执行里程碑完成改为轮询服务端状态。
- 失败子集复跑结果：最终 28 项中 **26 通过**；项目中心证书状态断言失败（期望 `verified`，实际 `partial`）；另 1 次为 Edge worker 意外退出（`project-execution` 单独重新运行 6.6 秒通过）。首轮 14 项中的 J、生成提议、市场、消息、导航、正式导出与项目执行均已定向通过；不能据此宣称全量 E2E 已通过，因为修复后尚未重跑全部 879 项。
- 项目中心 J/K/N/O/P 仍为 `partial`：`conftest.py`、`test_detail_pages.py` 等测试基础设施快照变化使证书按规则失效；K 还存在此前已有的 `requirements.lock` 差异。兼容复验和显式重签只能在实际重跑对应专项并核对证据后进行，不能直接改证书哈希。
- 证据：`.runtime/long-task/round-016/marketplace-creator-fix-rerun.log`、`.runtime/long-task/round-016/messaging-r1-fix-rerun.log`、`.runtime/long-task/round-016/block-generation-fix-rerun.log`、`.runtime/long-task/round-016/late-response-ordering-rerun.log`、`.runtime/long-task/round-017/page-artifact-rerun.log`、`.runtime/long-task/round-017/project-execution-rerun.log`、`.runtime/long-task/round-017/failed-subset-after-fixes.log`、`.runtime/long-task/round-017/failed-subset-final.log`。

## 2026-12-17 全量浏览器 E2E 回归与失败分类

- 在克隆工作区运行全部 93 个 Playwright 文件（`WEB_BASE_URL=http://127.0.0.1:3000`、`API_BASE_URL=http://127.0.0.1:8000`，单 worker）：879 项中 **861 通过、14 失败、4 跳过**，耗时 25.5 分钟。完整栈专用用例未提供 `BCP_FOUNDATION_WEB_URL` 时按代码自行跳过；本次没有把跳过项计为通过。
- 对首轮 14 项失败做定向复跑（grep 命中 28 项，含同类变体）：17 通过、11 失败。分类如下：
  - **测试准备或旧断言，已修复并定向通过 3 项**：`acceptance-j-20261117` 先创建 `.runtime/jp-J-logs`；`navigation.spec.ts` 的 brand 所有者管理链接预期更新为含预算与收支/经营统计/操作记录；`marketplace.spec.ts` 改为检查实际申请卡片状态而不是隐藏 select option。定向复跑分别通过（J 11.3 秒、marketplace 4.2 秒、navigation 2.8 秒）。
  - **仅单个复跑通过、仍保留在首轮失败清单 3 项**：`page-artifact-ui` 2 项、`project-execution.spec.ts` 1 项。属于时序/环境不稳定的真实信号，未计为已修复，也不能据此宣称全量通过。
  - **仍稳定复现 8 项**：`block-generation-ui` 的 pending-abort 2 项（全量失败 account/logout，定向复跑失败 task/logout，其他 transition 通过，呈时序抖动）、`marketplace-creator-ui` 服务选项用例 1 项、`messaging-ui` R1 ack/unknown/pages/away 4 项、`project-center-server` 的 J/K/N/O/P 验证状态断言 1 项。
- 项目中心 J/K/N/O/P 现为 partial 的真实原因已核对：本轮对 `apps/api/tests/conftest.py`、`test_detail_pages.py` 和既有依赖/测试基础设施的修复改变了源码快照，证书按规则失效；其中 K 还受既有 `requirements.lock` 差异影响。正确处置是兼容复验后显式重签，不能用修改测试断言或自动改哈希掩盖。
- 本次 E2E 使用本机验证数据库并生成/覆盖部分已跟踪证据截图，未改表结构、未提交或推送。证据：`.runtime/long-task/round-016/full-e2e.log`、`failed-rerun.log`、`tested-fixes-rerun.log`、`marketplace-fix-rerun.log`。861 项通过只作为当前基线，不写成“全量浏览器验收通过”。

## 2026-12-17 独立完整栈验收

- 启动本机 Docker Desktop 后连接 Docker 29.9.2；运行 `scripts/verify-full-stack.ps1 -KeepRunning` 退出码 0。独立验收项目为 `bcp-full-stack-verify-ccfb24fd3586`，Web `http://127.0.0.1:9043`、API `http://127.0.0.1:9044`，不属于原 3000/8000 开发环境，也不导入原业务数据。
- 结果记录：`passed=true`、`coldBuild=true`、`apiWorkerVerified=true`、`browserVerified=true`、`stage=passed`；空卷证明为 `databaseTables=0`、`redisKeys=0`、`mediaFiles=0`（迁移前）。完整栈包含 PostgreSQL17、Redis7、一次性 Alembic 迁移、API、Next 生产 Web、Celery Worker/Beat 共六个健康服务。真实浏览器 `full-stack-foundation.spec.ts` 1 项通过（6.1 秒）。Web 登录页与 API `/health/ready` 均返回 200。
- 该验收涵盖全新空卷冷构建、真实迁移、Worker 重试/恢复、服务重启后的持久化及真实浏览器账户/工作区/商品/图片操作；证据：`.runtime/long-task/round-015/full-stack-verify.log`、`.runtime/bcp-full-stack-verify-ccfb24fd3586.result.json`、`.runtime/bcp-full-stack-verify-ccfb24fd3586.empty.json`、`.runtime/bcp-full-stack-verify-ccfb24fd3586-browser.log`。验收栈按 `-KeepRunning` 保留，不删除数据卷。
- Docker/Linux 部署恢复这一限定项已补齐；仍不等于生产公网部署、备份恢复、性能容量、完整九角色/六链放行或最终发布验收。Docker 引擎曾在本轮前期不可用，后经启动 Docker Desktop 解决。

## 2026-12-17 创作者团队操作记录缺口修复

- 任务矩阵要求创作者所有者/管理员可查看本团队操作日志，但实施实际只允许品牌工作区，前端也只对品牌管理者展示入口。新增先写失败的回归：`apps/api/tests/test_creator_audit.py` 要求 creator owner/admin 可读、member/viewer 返回 403 `forbidden`、跨工作区读取返回 404 `workspace_not_found`；修复前 4 项均实际失败（owner/admin 得到 `brand_workspace_required`，member/viewer 错误码也不符）。
- 实现只调整授权和入口，不新增端点、表或迁移：`/brand/audit` 改为当前工作区类型的所有者/管理员可读；前端 `BrandAuditPage` 不再限制品牌类型；创作者工作区管理导航、登录目标校验、工作区切换与本地调试角色路径对所有者/管理员允许 `audit`，成员/只读仍回退或拒绝。旧角色回归测试中“创作者工作区访问 audit 必须 403”的过期断言已按目标矩阵更新。
- 定向结果：创作者审计新增测试 4 项通过（9.88 秒）；`test_creator_audit.py` + `test_brand_role_foundation.py` 合并 33 项通过（70.20 秒）。前端导航/登录/调试角色 43 项通过；完整前端 Node 408 项中 394 通过、14 项环境条件跳过、0 失败；类型检查和生产构建通过。浏览器 `roles-home-navigation.spec.ts` 在真实隔离 fixture 中点击创作者所有者/管理员“操作记录”页面成功，成员/只读无入口，1 项通过（16.8 秒）。
- 证据：`.runtime/long-task/round-014-creator-audit-red.log`、`round-014-creator-audit-green.log`、`round-014-backend-role-regression.log`、`.runtime/long-task/round-014/web-typecheck.log`、`.runtime/long-task/round-014/web-unit.log`、`.runtime/long-task/round-014/web-build.log`、`.runtime/long-task/round-014/roles-home-navigation-after-audit.log`。未提交/推送，九角色与六链计数不变。

## 2026-12-17 基础设施静态契约与 Docker 部署阻塞

- `docker info` 连接 `npipe:////./pipe/dockerDesktopLinuxEngine` 失败，当前 Docker Desktop Linux 引擎不可用；未执行容器冷启动、Worker/Beat、独立数据库/Redis迁移、容器浏览器或备份恢复验证。证据：`.runtime/long-task/round-012-docker-info.log`。
- 在无 Docker 守护进程条件下运行 `tests/infra-contract.tests.ps1`，输出 `Compose config and isolated-service contracts passed (no daemon needed).` 和 `B infra static contracts passed`，退出码 0。静态检查覆盖隔离 Compose 服务、私有网络、非 root 镜像、迁移门禁、不暴露 DB/Redis 主机端口和依赖安全锁定形式；日志在 `.runtime/long-task/round-012-infra-contract.log`。
- 该结果只证明静态基础设施契约，不替代 R 或容器部署验收。当前项目前后端本机服务仍使用复制来的验证 PostgreSQL；不能被表述为 Docker 完整栈已通过。中期演示与证据索引已整理为 `docs/中期演示与证据索引.md`。

## 2026-12-17 依赖安全补丁升级与回归

- 升级前实际审计：`next@16.4.3`（moderate，范围 16.0.0—16.4.4，修复版 16.5.2）、`dompurify@3.4.17`（high）、`semver@7.8.5`（moderate），共 3 个受影响依赖。
- 受控补丁升级：`apps/web/package.json` 将 Next 精确版本从 `16.4.3` 升级到 `16.5.2`；根 `package.json` 增加 `dompurify=3.5.1`、`semver=7.8.6` 的 overrides；通过 npm 安装后实际版本为 Next 16.5.2、dompurify 3.5.1、semver 7.8.6，`sharp` 为 0.35.6。官方 npm 审计从 3 项降为 **0 漏洞**（`.runtime/long-task/round-011-final-audit.json`）。
- 构建与前端验证：`npm run typecheck` 通过；Node 测试 408 项中 **394 通过、14 项环境条件跳过、0 失败**；Next 16.5.2 生产构建通过，59 份生产追踪检查中私有文件和开发文档违规均为 0。证据：`.runtime/long-task/round-011/web-typecheck.log`、`web-unit.log`、`web-build.log`。
- 浏览器回归：Next 16.5.2 下 U01—U06、平台管理员独立用例和八类团队角色首页/导航用例共 **9 项通过、0 失败、0 跳过（1.2 分钟）**。证据：`.runtime/long-task/round-011/post-upgrade-browser-regression.log`。依赖升级未在本轮改变业务代码、角色计数或六链计数。
- 仍未完成的发布条件：Docker/Linux 冷启动、Worker/Beat、备份恢复、性能容量和真实部署验收不在本轮；当前本机使用验证 PostgreSQL，不能以本机补丁构建和定向浏览器回归宣称整机可发布。

## 2026-12-17 八类团队角色登录首页与导航证据

- 新增 `tests/e2e/roles-home-navigation.spec.ts`，在同一隔离 fixture 中邀请品牌管理员/成员/只读成员与创作者管理员/成员/只读成员，结合两端所有者实际执行浏览器登录首页和导航检查：
  - 品牌所有者/管理员/只读成员登录落在 `/app/{workspaceId}/overview`，品牌成员落在 `/work`；主/管理导航显示五组品牌导航，成员/只读成员不显示操作记录、预算与收支；所有者/管理员显示。
  - 创作者所有者/管理员/只读成员登录落在 `/app/{workspaceId}/overview`，创作者成员落在 `/work`；主/管理导航显示四组创作者导航且不出现品牌专属的“品牌与商品”；所有者/管理员显示预算与收支/经营统计，成员/只读成员不显示。
- 最终 **1 项通过、0 失败、0 跳过（14.2 秒）**。证据：`.runtime/long-task/round-010/roles-home-navigation.log`。本项只补角色首页与导航证据，不把九角色计数改为完成。

## 2026-12-17 九角色平台管理员独立证据

- 新增 `tests/e2e/roles-platform-admin.spec.ts`，在真实隔离 PostgreSQL API 和真实浏览器上下文中验证平台管理员的独立性：平台管理员能力为真，品牌所有者和创作者所有者能力为假且访问 `/platform/users` 返回 403；平台管理员访问客户工作区目录返回 404，不能读取客户工作区数据；平台管理员可以查询平台用户与运行用量，浏览器登录落在 `/platform/users`，品牌所有者登录仍落在自身 `/app/{workspaceId}/overview` 且访问平台页时不显示账户列表并显示拒绝提示。
- 同一用例验证账户状态操作：平台管理员暂停品牌所有者后用户 `status_version=1`、原会话 `/auth/me` 返回 401、正确密码登录返回 403 `account_suspended`；恢复后品牌所有者可正常登录，平台管理员仍不能读取客户工作区目录。最终 **1 项通过、0 失败、0 跳过（8.9 秒）**。证据：`.runtime/long-task/round-009/platform-admin-browser.log`。
- 该测试管理员只存在于隔离 fixture；不授予 public 管理员，不改变九角色计数：品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）均进行中。平台管理员首次公共授权、完整平台运营矩阵和工程发布门禁仍待核对。

## 2026-12-17 U06 成果复用与新计划统一证据

- 新增 `tests/e2e/u06-accepted-library.spec.ts`，在同一已验收图片项目上通过真实隔离 PostgreSQL API 验证：
  - 创作者任务上传图片、负责人提交并经品牌验收后，品牌方可登记成果；普通成员登记成果返回 403，只读成员可读取成果与受控预览图；相同请求重放返回同一成果，且源项目验收数量仍为 1、任务仍为 1。
  - 创作者不能读取品牌成果（返回 404 `workspace_not_found`），并可在创作者目录登记自己的独立成果 ID。
  - 创建计划项目标后，成果目录返回的链接精确指向 `/app/{brandWorkspaceId}/plans?plan={planId}&item={itemId}`。
  - 只读成员发起复用申请返回 403；成员可提交复用申请，审批前下载返回 409 `library_locked`；成员不能审批（403），所有者批准后 `can_download=true`；下载返回 200、`accepted-assets.zip` 附件头及 `PK` ZIP、含 `usage.json` 与 `manifest.json`。
  - 仅修改成果标题后原批准下载仍可下载；把使用政策收窄后旧复用下载返回 409 `library_scope_conflict` 且 `scope_current=false`。
- 最终 U06 单独 **1 项通过、0 失败、0 跳过**（6.7 秒）；U01—U06 合并运行 **7 项通过、0 失败、0 跳过**（45.1 秒）。证据：`.runtime/long-task/round-008/u06-browser.log`、`.runtime/long-task/round-008/u01-u06-browser.log`。不自动改写旧快照或更改九角色/六链完成计数。

## 2026-12-17 U05 合作变更与费用核对统一证据

- 新增 `tests/e2e/u05-change-finance.spec.ts`，在同一已确认合作项目上通过真实隔离 PostgreSQL API 验证：
  - 品牌方提出包含新增交付项、范围、差额和交期的双边变更；品牌单方确认后项目金额仍为 15000、交付项仍为 1，状态为待双方确认；创作者确认后变更生效，项目金额 20000、交付项 2、范围与交期同步更新。
  - 品牌方建立 100000 预算，登记 30000 应付事项，部分支付 10000 后余额 20000；同一结算请求重放不重复记账，修改请求体返回 409 `finance_request_conflict`。
  - 为结算上传凭据返回 201，读取凭据内容字节成功；作废结算后该事项余额恢复 30000。
  - 已生效双边变更分别进入品牌方应付 5000 和创作者方应收 5000；重复提交同一变更来源只保留一条账目，不同请求 ID 重复导入返回 409 `finance_source_conflict`。
  - 品牌和创作者各自账目互不可见；品牌成员和创作者成员读取本方财务返回 403；品牌财务 CSV 导出返回 200 且带附件头。
- 本项补齐 U05 中双边变更、预算变化、重复办理、部分收付、凭据、变更来源、私账隔离和 CSV 证据。关闭收尾、正式终止与私有争议仍由各自专项证据单独覆盖，不因本项通过自动合并计数。
- 最终 U05 单独 **1 项通过、0 失败、0 跳过**（6.3 秒）；U01—U05 合并运行 **6 项通过、0 失败、0 跳过**（39.6 秒）。证据：`.runtime/long-task/round-007/u05-browser.log`、`.runtime/long-task/round-007/u01-u05-browser.log`。不自动改写旧快照，不增加九角色或六链完成计数。

## 2026-12-17 U04 详情页创作返修统一证据

- 新增 `tests/e2e/u04-detail-page-revision.spec.ts`，在同一详情页项目上通过真实隔离 PostgreSQL API 验证：
  - 创作者成员保存详情页草稿，只读成员保存被拒绝；草稿再次修改后使用旧版本提交快照返回 409 `page_version_conflict`；新草稿保存版本与结构化区块（标题/正文/共享图片/参数）成功。
  - 只读成员可导出不可变版本 HTML 与资源 ZIP，响应带附件头且 HTML 含固定标题；正式提交由成员执行被拒绝，负责人提交成功。
  - 品牌成员可以对当前正式版本创建区块批注，品牌只读成员创建批注被拒绝；创作者成员将批注标记为 addressed，品牌方 resolved。
  - 品牌将当前版本退回修改；创作者成员修改草稿并保存新版本、负责人重新提交；品牌确认新版本后项目交付验收数量为 1、任务为 accepted；旧提交的批注状态变为只读 `can_write=false`，新提交无批注。
- 本项覆盖了 U04 手工路径中的版本冲突、版本化导出、角色差异、批注、退回重提与验收。确认合作的外部项目来源修改需要走双边变更，本轮未在 U04 用例中绕过该边界；来源版本冲突已有真实 PostgreSQL 专项覆盖。模型生成分支和视频时间点反馈不纳入本项人工详情页结论。
- 最终 U04 单独 **1 项通过、0 失败、0 跳过**（6.7 秒）；U01—U04 合并运行 **5 项通过、0 失败、0 跳过**（34.3 秒）。证据：`.runtime/long-task/round-006/u04-browser.log`、`.runtime/long-task/round-006/u01-u04-browser.log`。不自动改写旧快照，不增加九角色或六链完成计数。

## 2026-12-17 U03 团队策划制作统一证据

- 新增 `tests/e2e/u03-team-production.spec.ts`，在同一隔离品牌、创作者团队和已确认项目上通过真实隔离 PostgreSQL API 验证：
  - 创作者成员保存包含脚本段和分镜的策划草稿（引用真实共享参考图），成员提交被拒绝，负责人提交成功；品牌确认固定版本后，成员的新编辑不改写已确认版本。
  - 负责人创建制作任务并分配给成员，将已确认版本的具体镜头与任务建立关联；计划/任务的业务状态不替代品牌验收。
  - 创建人员、设备、场地资源；只读成员创建资源被拒绝；成员登记本人不可用时段；负责人创建三资源预约并同时关联项目与任务。
  - 重叠时段检查返回不可用，重复创建返回 409 `schedule_conflict`；把预约改期到成员不可用时段返回 409 `schedule_conflict` 且版本不变；成员取消不可用后改期成功并保留改期事件和任务关联；取消预约释放资源，但制作任务仍为 `todo`、未产生验收数量。
  - 所有者移除成员后，该成员访问项目和策划均返回 404 `workspace_not_found`；只读成员仍可读取任务，历史资源记录保留。
- 最终 U03 单独 **1 项通过、0 失败、0 跳过**（6.7 秒）；U01—U03 合并运行 **4 项通过、0 失败、0 跳过**（28.6 秒）。证据：`.runtime/long-task/round-005/u03-browser.log`、`.runtime/long-task/round-005/u01-u03-browser.log`。不自动改写旧快照，不增加九角色或六链完成计数。

## 2026-12-17 U02 创作者经营接单统一证据

- 新增 `tests/e2e/u02-creator-operation.spec.ts`，通过真实隔离 PostgreSQL API 和真实浏览器上下文在同一创作者团队与品牌上验证 U02：
  - 公开资料草稿/发布仅管理者可写，创作者成员和只读成员被拒绝并返回 403；管理员发布后匿名公开读取可见。
  - 创作者成员可上传作品图片并保存作品草稿，但不能发布作品；管理员发布作品成功；只读成员创建作品被拒绝。管理员发布服务后，品牌创建私有套餐咨询与简报，创作者成员/只读成员不能接受邀请，管理员可以接受。
  - 创作者管理员收件箱出现合作通知，`source_href` 精确指向 `/app/{workspaceId}/cooperations/{cooperationId}`；管理员真实浏览器跳转可打开合作页标题。
  - 报价草稿带过去有效期可保存，但正式提交被拒绝为 409 `quote_expired` 且不创建项目；成员重新保存未来有效期草稿后，管理员提交报价、品牌确认并建立项目；只读成员仍可读取创建出的项目。
  - 所有者移除创作者管理员和成员后，两者读取合作返回 404 `workspace_not_found`，管理员读取通知返回 404 `inbox_not_found`、标记已读也返回 404；只读成员仍可读取已确认合作项目。
- 本项补齐项目中心列出的 U02 重点缺口（过期报价、成员移除、通知跳转），并覆盖作品/服务、私有咨询和报价修订。最终单独用例 1 项通过（7.4 秒）；U01+U02 合并运行 3 项通过、0 失败、0 跳过（22.8 秒）。
- 证据：`.runtime/long-task/round-004/u02-browser.log`、`.runtime/long-task/round-004/u01-u02-browser.log`。不自动改写旧快照，不增加九角色或六链完成计数。

## 2026-12-17 U01 角色边界与双签终止回算

- 同一隔离品牌和创作者上下文内新增第二个 U01 用例（`tests/e2e/u01-procurement-unified.spec.ts` 的 `U01 role boundaries and bilateral termination release plan capacity`），通过真实隔离 PostgreSQL API 核对品牌管理员/成员/只读成员与创作者管理员/成员/只读成员：
  - 品牌只读成员创建分类、计划、内容项、简报和需求均被拒绝；品牌成员可创建计划、内容项、简报和商品/SKU，并可起草需求但发布公开需求被拒绝；品牌管理员发布公开需求、邀请申请、确认报价和提出/确认终止；分类维护保持管理级权限。
  - 创作者成员/只读成员申请承接、接受合作、正式提交报价和确认终止被拒绝；创作者成员可保存报价草稿；创作者管理员接受合作、提交报价并确认终止；创作者只读成员仍可读取本合作项目。
  - 报价确认后计划项进度为订单 1、已分配 1、未分配 1、已验收 0；品牌管理员发起、双方管理员确认终止后释放 1、保留 0，计划项进度回读为订单 1、已分配 0、未分配 2、已验收 0，执行状态为 `awaiting_project`。
- 本用例使用真实隔离 PostgreSQL API 和浏览器上下文请求，新增的是角色与终止回算证据；页面点击链路仍由前述 U01 统一子链用例及既有页面用例承担。最终 `tests/e2e/u01-procurement-unified.spec.ts` 共 **2 项通过、0 失败、0 跳过**（总 16.9 秒；两条分别 10.2 秒、5.8 秒）。
- 证据：`.runtime/long-task/round-003/u01-browser.log`。至此项目中心列出的 U01 待统一项（重复转需求、服务撤回、两个采购入口）以及角色边界、终止后计划回算已有同一隔离上下文的补充证据；不自动改写既有快照或声称九角色/六链完成。

## 2026-12-17 U01 品牌计划采购统一子链证据

- 新增浏览器验收 `tests/e2e/u01-procurement-unified.spec.ts`，使用 `platformFixture` 启动真实隔离 PostgreSQL API 与真实 Edge 浏览器，在同一个品牌、两个独立创作者工作区上验证两个采购入口：
  - 入口 B：计划内容项转需求简报两次返回同一简报（去重）；发布公开需求，创作者在真实浏览器提交申请；品牌邀请后双方接受合作、提交报价均由品牌确认；确认前无项目，确认后项目建立且重复确认返回同一项目；计划项订单数 1、已分配 1、已验收 0。
  - 入口 A：创作者发布服务；品牌在真实浏览器创建私有定制咨询（尚未形成合作）；邀请只是未确认合作；服务下架后旧咨询邀请返回 404 `marketplace_not_found`，公开页面显示下架提示且无创建入口；另一条有效咨询继续走同一报价/确认规则并形成创作者可读取的项目。
  - 浏览器回读计划页和确认后的合作页（显示“已确认合作”）。
- 迭代过程保留在日志中：首次运行因测试进程未加载 `.env` 导致隔离 API 未就绪；随后修复测试对父计划版本、邀请/提交后的简报版本和报价版本的回读；服务咨询身份改为使用 UI POST 响应，而非列表查找；计划项标题改为打开计划详情后检查。上述均为测试适配，未修改业务实现或后端保护。最终运行 **1 项通过、0 失败、0 跳过，10.8 秒**（总 11.7 秒），命令从项目根目录设置 `WEB_BASE_URL=http://127.0.0.1:3000`、`API_BASE_URL=http://127.0.0.1:8000` 后执行 `npx playwright test tests/e2e/u01-procurement-unified.spec.ts --reporter=list`。
- 证据：`.runtime/long-task/round-002/u01-unified-browser.log`；截图 `.runtime/u01-evidence/plan-progress.png`、`.runtime/u01-evidence/demand-confirmed.png`。本项只增 U01 子链证据，不代表 U01 八步骤全部角色/异常分支整体放行，不增加九角色或六链完成计数。

## 2026-12-17 本地基线复核

- 范围：在 `E:/brand-creator-sync` 克隆仓库使用本机 `.env`、验证 PostgreSQL 和既有依赖复核基线；原项目、正式报告、PPT、Linear 未修改。当前未 commit/push，前后端开发进程已停止，验证 PostgreSQL 保留在 127.0.0.1:5432，迁移为 `0034_cooperation_disputes (head)`。
- 后端首次整套：1832 项均在 setup 阶段因测试随机 `basetemp` 未创建而报错，不是业务断言失败；先修复 `apps/api/tests/conftest.py` 的基础目录创建，再用 OpenAPI 定向测试 1 项验证通过。初始错误日志保留在 `.runtime/long-task/round-001/api-pytest.log`。
- 后端第一次完整结果：**1826 通过、5 失败、1 跳过，4178.41 秒（1:09:38）**。5 个失败均在历史迁移测试，不是业务 API 回归：0015/0016 测试从 head 直接降级会先遇到后来新增的 0031 报价有效期保护；0019 测试在旧结构上调用当前模型；统一迁移测试缺少 0033/0034 新增的 4 张表；0030 测试降级后快照包含了后来新增的表。原始失败与完整输出保留在 `.runtime/long-task/round-002/api-pytest-full.log` 和 `api-pytest.xml`。
- 迁移测试适配只改测试，不改迁移、业务服务或数据保护：使用既有 `run_revision` 单 revision body 方式验证 0015/0016/0019/0030 的升级、降级与数据拒绝；空库全链往返保留为独立测试；统一迁移期望表集合补入 `formal_submission_videos`、`formal_video_uploads`、`cooperation_disputes`、`cooperation_dispute_entries`。相关定向测试 **7 项通过**（`.runtime/long-task/round-002/migration-tests-targeted.log`）。
- 后端第二次完整结果：**1832 通过、1 跳过、0 失败，3837.47 秒（1:03:57）**；JUnit 为 1833 项、0 failure、0 error、1 skipped。唯一跳过是 `tests/test_messaging.py:601` 的真实宿主符号链接不可用（WinError 1314，无权限提升尝试），不计作安全或业务通过。最终证据为 `.runtime/long-task/round-002/api-pytest-final.log` 和 `api-pytest-final.xml`。
- 同轮前置工程检查：前端 `npm run typecheck` 通过；Node 测试 **394 通过、14 项环境条件跳过、0 失败**；Next 16.4.3 生产构建通过，59 份生产追踪检查中私有文件和开发文档违规均为 0；架构导出 `--check` 与引用校验通过，快照为 50 页面、284 API 操作、82 表、916 字段、229 个外键约束。证据在 `.runtime/long-task/round-001/`。
- 官方 npm 审计当前仍报告 3 个受影响依赖：Next（moderate，范围为 16.0.0—16.4.4，可用修复版本 16.5.2）、dompurify（high，传递依赖）、semver（moderate，传递依赖）。本次没有升级依赖；构建通过不等于依赖安全、部署或发布放行。审计原文在 `.runtime/long-task/round-001/npm-audit-official.json`。
- 状态口径不变：品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）；U01—U06 仍未统一整链验收。本轮验证不代表旧包快照已重签，也不能据此宣称可部署发布。

## 2026-11-21 N/O/P专项收尾

N真实PG60通过0跳过、浏览器1通过；O真实PG79通过1宿主1314跳过、浏览器1通过；P统计44和平台142项PG分别通过0跳过，浏览器分别2和10通过。终止待确认/撤回仍计逾期，正式双方终止后排除，历史任务与创建数保留；先真实RED再修。N/O历史迁移用限定测试schema的revision-body验证守恒，不放松0031。原六表指纹及public0034不变，管理员0。详见[专项闭合记录](acceptance/2026-11-21-NOP-completion.md)。O跳过不是安全通过；六链/九角色、旧包快照兼容性、依赖发布风险仍独立，Q暂停。

最终项目中心8项浏览器通过；前端394通过/14环境跳过/0失败，类型检查通过；架构50页/284 API/82表/916字段校验无错误，只重记A设计快照。独立只读复核未发现可行动P1/P2，未代替上述测试。详见同一闭合记录及其日志索引。

## 2026-11-19 J/K三缺口补齐

父级整合109项PG通过0跳过；独立复核AAC时间线P2后先RED再修，全轨时间线与视频最终21项通过（与109重叠）。修复后真实隔离浏览器3项通过0失败/跳过，另J的91项React/合成HTTP契约通过，不能称真实模型或PG。0017旧反馈迁移测试按已有限定test_schema的revision-body助手适配，未放松0031保护；原失败保留。public实际迁移0034，四新表空、原六表数量/散列不变，未授管理员。具体命令/证据/重试、依赖/媒体限制与放行边界见[闭合记录](acceptance/2026-11-19-JK-completion.md)。不据此增加整角色或整链分子，不重签旧失效快照。

## 2026-11-19 J/K缺口复验

真实PG同批22项：20通过、2失败、0跳过（70.16秒）；失败为视频时间点反馈/私有履约争议缺入口，结合schema、模型与范围记录确认缺实现。J/K真实隔离浏览器2项通过（21.6秒），只证明现有人工编辑/图片反馈/双边变更路径，不能证明缺失功能已完成。J正式生成预留接线经全文代码核查尚无输出回写协议，不能仅凭PageContent标记完成。所有会话结束；未改业务或原数据。详见[定点复验记录](acceptance/2026-11-19-JK-recheck.md)。


## 2026-11-16 D/E/F集成收尾

新增范围及验收结论见[三包验收](acceptance/2026-11-16-DEF-completion.md)。真实数据库均为PostgreSQL隔离schema；实际迁移0028/0029/0030。父级最终定点API44通过、0跳过，最新浏览器25通过（7真实业务+18组件竞争），不把组件响应夹具算真实业务联调。E最终20项含品牌只读、创意锁定、409与数据不变；D的两个P2、F换行P3均独立复核关闭。

B新冷栈01e4e05cac57的空库、Worker重试恢复、重启持久化及浏览器通过；C新29ec543232b8的157PG/96Node/6browser通过、0跳过。C演示停启保留fixture，2浏览器用例再次通过。生产构建及59份trace私有文件/开发文档检查通过，实际生产4个开发入口404、无Cookie。详细失败保留在集成报告，不能把初次315通过1失败称全绿，也不叠加重叠测试计数。

先完整备份并验证3916媒体文件后升级，原6表计数/哈希不变、public管理员0。D有效图片不替代历史字节，E不自动改账/退款/重聘，F不自动复制内部资料。角色和六链未整体验收，G下一包，Q仍暂停；远程部署、性能容量和备份恢复仍待R，不因本次本机保护备份推定已完成灾备验收。
## C账户权限整包（2026-11-16）

- 原C成员拒绝邀请已补齐，0027仅扩展状态约束；受邀人精确邮箱、终态/重放、工作区先锁和安全审计保持一致，回退遇拒绝历史明确拒绝。157真实PG、0跳过、182.91秒；96Node、0跳过；6实际浏览器、40.5秒，同一脚本run c-package-verify-de6e86056224通过。
- 独立邀请复核发现接受失败错误禁用拒绝的P2，先实际复现失败，再分离acceptBlocked/终态；最终回归包含邀请人失效后拒绝、匿名注册后拒绝、终态重开和故障恢复，9张实际截图复核无未解决实质问题。
- 新四方演示为localhost:9051/独立API9052及持久test schema：15Node、6Python、12项浏览器与进程/ACL检查由分工执行通过；父任务另2实际浏览器通过8.8秒，四身份/三工作区、跨团队404、平台403、原Cookie隔离和1440/1024/390溢出0。启停保留夹具与身份，原public平台管理员0；限定代码和实际三截图复核无未解决实质问题。
- OpenAPI类型与TypeScript、生产构建通过，57trace/private0/devdoc0；实际临时生产服务器刻意设置C调试变量并伪造预期Host/Origin，4入口检查均404、无Set-Cookie，服务器已退出。原数据备份及六表全行哈希保持，public升级0027。独立夹具与公共授权不混称；C通过不增加九角色或六链完成数。
- 详见[当日C验收](acceptance/2026-11-16-C-completion.md)。下一包D，本轮不继续D/RAG。B的运行快照仍有效；A按新增拒绝操作及C演示入口维护。
- 收尾项目中心/架构浏览器8通过32.2秒，快照/中心/追踪10Node通过。35项C关键源码冻结，A/B/C记录有效；实际中心A/B/C=verified、D=partial，三端角色仍0/4、0/4、0/1。原9002与新9052 ready、9051入口均200，9045的B栈保留。

## B最终同轮冷验收（2026-11-16）

- `bcp-full-stack-verify-271d79888785`从锁文件无缓存构建，迁移前PG表/Redis键/媒体均0；实际API、图片回读、持久回收、独立Worker RETRY→SUCCESS、服务重启与会话/文件持久化全部通过。脚本退出0，四项passed/coldBuild/apiWorkerVerified/browserVerified均true。
- 新栈真实Edge浏览器1通过、0跳过、6.7秒；118项Worker/CLI/catalog/media/容器目录专项通过、0跳过、306.63秒。脚本/Compose与官方锁地址契约通过；原六表条数与哈希不变，public仍0026_complaints。
- 本轮保留连接重置、结果后端URL丢失与PNG字节阈值失败，不合并跨轮子结果。对应修复及全部证据见[当日B报告](acceptance/2026-11-16-B-resume.md)。B关闭不等于C—S、六条链或九角色放行；远程CI未执行。
- 收尾中心浏览器5通过/32秒（1440/1024/390页面溢出0）；Node验收快照/目标/中心7通过，非HTTP入口追踪3通过。TypeScript与生产构建通过，55traces、private0、devdoc0。架构追踪更新后交叉引用/清单新鲜度通过，A/B快照均有效；B已放行，C仍partial、角色计数不变。

## B重启后实跑（2026-11-16）

- 新鲜检查确认已重启，WSL默认2且hypervisor存在。Docker启动器初始缺安装注册信息，官方签名原包同模式就地修复后Linux Engine29.9.2响应成功；原PG及9001/9002恢复并均200。没有卸载、重置数据、自动重启或手写注册表。
- 三次独立冷验证均保留失败：第一次官方镜像认证网络超时；第二次沿用既有本机代理后构建成功且PG/Redis健康，暴露helper混合stderr/stdout导致媒体0计数误报；第三次修复helper后重新冷构建，npm ci网络ECONNRESET退出1。没有将多轮不同子结果合成为全栈通过。
- 新双流原生子进程检查先失败后通过，脚本安全/Compose契约通过，中心4项Node通过，设计交叉引用与目录新鲜度检查通过。B仍partial，真实Worker/恢复/容器浏览器未通过；没有重跑并冒称11月11日115项为本轮结果。
- 当前不再是待重启。最新事实见docs/acceptance/2026-11-16-B-resume.md；资料中心已改为冷构建网络及运行验收剩余项。A设计维护冻结，C—S与角色计数不变。

## 原规划B实施与系统重启停点（2026-11-11）

- 按原B补限定Celery5.7/Redis任务、生产端/安全状态CLI、持久回收与beat、锁依赖；增加独立七服务完整栈、冷验收、9xxx端口与所有权保护、CI基础配置及真实浏览器验收用例。现有9001/9002默认保留同步兼容。B仍partial，详见`docs/acceptance/2026-11-11-B-completion.md`及`docs/engineering/full-stack.md`，不以代码或静态检查代替运行。
- 父级新鲜真实PG组合115通过，134.23秒，0跳过；另1项容器布局配置回归通过。Worker的进程内retry控制测试用eager请求抑制broker投递，明确不是Linux Worker证明。最初CLI测试因子进程包路径而1失败，固定API相对工作目录后完整重跑通过。既有Starlette/httpx告警保留。
- 脚本安全与Compose七服务静态契约通过；Node新目标守卫和中心/图表/设计检查11通过；浏览器冷环境用例仅发现、未执行。已补父级发现的缺显式项目变量、PG应用超级用户问题；独立有限复核发现镜像扁平目录使Settings越界，已改为单仓库层级并通过针对性复核，P1关闭。实际容器构建仍未知。
- 前端构建和类型检查通过，55trace/private0/devdoc0。A资料按B代码状态维护，S00-13由planned转partial；A设计记录重新冻结，B运行状态保持partial。原工作区六表完整行哈希/条数与先前基准一致，public迁移仍0026，原费用/成果/会话与公共平台七表均未新增。
- 用户明确授权系统安装且重启自行操作。Docker官方包签名Valid、4.96.3安装退出0；Microsoft WSL3.0.5 MSI发布SHA/签名均核验且退出0，wsl版本查询成功。两个Windows组件均restartNeeded=true；最新Docker Linux Engine info500。没有自动重启或以其他机制绕过这一系统状态。
- 待用户手动重启，之后执行冷构建、空卷迁移、真实任务/重试/重启持久化及真实浏览器，才能判断B整包通过。没有启动新栈、修改原库迁移、真实支付、日常提权、RAG或旧报告/PPT/Linear/Git变更；九角色仍0/4、0/4、0/1。
- 最终本地进度/图册浏览器10通过29.8秒（`.runtime/b-center-final`），不计为容器B浏览器通过。原API ready200，中心Averified/Bpartial与手动重启剩余步骤正确；独立复核对镜像目录P1的单次修复复核关闭。当前所有本轮命令和三个子任务已结束，停点完整保存在B计划和验收记录，未设置自动重启或自动续跑。

## 原规划A设计包完成（2026-11-11）

- 按原A验收补齐设计，不新增B—Q业务：78项功能追踪、47页面、257 API操作及306schema组件、74表840字段/211外键约束、7张主图和3张分域外键图、U01—U06共50步骤、CHG-01—13。完整条款见`docs/acceptance/2026-11-11-A-completion.md`；首轮A—F的A缺口由本结论更新，B—F及九角色仍保留原门槛。
- 生成专项15通过（4.19s），禁止数据库连接；前端/引用/安全/设计快照四文件10项Node通过。生成器最终`--check`、功能方法/路径/表/页面/来源/六链及核心图FK核查0错误；`--record`只写A固定设计产物哈希。哈希变化或记录缺失，项目中心回到A待核查，不以文件存在或刷新请求自动验收。
- 浏览器图表3项加原进度中心7项共10通过；7张主图及3张分域图实际绘制，含主图非空像素、放大复位/Escape焦点、PNG导出、文档跳转、失败重试及三个宽度溢出0。实际截图与失败/最终测试产物分别保留在`.runtime/a-completion/`，来源与边界见A报告，不把各轮测试相加。
- 首次图表失败由Mermaid新根级htmlLabels优先覆盖旧flowchart级选项导致，保留严格安全模式并关闭HTML标签后修复；未注入SVG到DOM。测试标题和图标/图像定位错误按实际内容修正。一次限定复核修正“导出为提交前置”的图示，导出仍可选。PNG与390/1024/1440截图已实际查看，复杂图手机需放大。
- 最终前端构建及类型检查通过，55trace/private0/devdoc0，无新增动态全项目追踪告警。独立生产启动烟测未重新执行，不把守卫单测/产物检查写成已验证生产运行。
- 无业务迁移、填数、真实支付、公共管理员提权、RAG调用或旧报告/PPT/原图/原规划/Linear/Git历史改动。A设计包通过；品牌0/4、创作者0/4、平台0/1，六链仍partial。下一包B，本轮止于A。

## 原规划A—F首轮整包验收（2026-11-11）

- 完整逐项结论见docs/acceptance/2026-11-11-A-F.md及A-B/C/D-F三份来源报告，项目中心A—F已同步实际通过范围、证据链接和未放行原因。A/B/C/F有明确产物/实现/环境证据缺口，D/E人工主链通过但整包边界待复核；六包均不直接标完整通过。
- C135+7=142个真实隔离PG测试和67Node逻辑通过；D/E/F初始七文件273通过5失败，失败均为旧head断言。修改test_marketplace及test_multi_cooperation的测试head前后核对、保留拒绝降级与数据回滚断言；marketplace整文件44通过，父级四个multi参数4通过10.39s。catalog44、计划89、media47、source20、creator-boundary3、下游6与Node28分别有本轮日志，互有重叠不相加伪称一次全绿套件。警告保留Starlette/httpx弃用及两条Pydantic alias提示，未以skip替代通过。
- 新增tests/e2e/acceptance-af.spec.ts四条真实隔离PG/API/浏览器用例，最终与项目中心七条回归合并11GREEN52.1s（.runtime/af-browser-final.log）；具体API创建/真实GUI点击范围见汇总。SKU/上传/计划/三内容项表单、刷新/退出重登、4身份入口、确认取消、三宽日历、两入口及双创作者独立确认有实测证据，不扩成九角色全业务GUI通过。
- 初始测试错误期望下架409，按公开入口统一404/marketplace_not_found精确更正；一个结束时auth读取未完成导致context disposed，增加实际响应/错误可见屏障；手机日历隐藏桌面DOM导致.first取错，改用实际可访问事件按钮。未改产品来让断言通过；失败日志保留并对临时会话凭据脱敏。
- README完整离线SQL验证命令实际不支持数据回填，已改成真实PG roundtrip并明确限制；生产迁移未变。项目中心此前把B干净环境都归R、漏Worker，现已恢复原门槛。旧开题图在外部材料目录确有存档，只读确认包含拟定S3/pgvector/Worker等；A缺的是当前范围/实现对齐索引，不声称整机无图，未改报告图片。
- 前端数据新增A—F结论回归先RED→4服务专项GREEN，typecheck通过；build55traces/private0/devdoc0（.runtime/af-build-accepted.log）。一次有限独立证据复核无新增实质问题（.runtime/af-acceptance-review.md），不代表复核者重跑测试。项目中心新增“整包验收”分类，功能说明45和范围基准已更新。
- 原工作区六表完整哈希/条数不变，publichead0026，公共平台/治理/投诉七表仍0；无系统安装/重启、真实付费、日常提权、报告/PPT/Linear或新RAG功能。完整角色计数0/4、0/4、0/1及九角色进行中不变。A—F审计执行结束，未关闭的产品缺口按优先级另行补齐重验。

## 本地项目进度中心与推进顺序澄清（2026-11-11）

- 用户质疑双端是否全量联调以及过早推进RAG。已明确：当前有模块专项、部分双端用例及一笔详情页走通记录，不代表U01—U06、九角色统一放行。新增《开发顺序与联调放行》，暂停新增RAG，不修改原始估时范围、业务数据、学校报告/PPT或Linear。
- `/dev/project`四视图展示真实项目文档、原始A—S工作包/估时/前置关系、六链现有基础与待核对范围、九角色计数。63份Markdown目录动态读取（含总规划），当前状态按文档人工核对，不编造完成百分比；读取时间不等于状态批准日期。
- 服务专项3RED缺实现→3GREEN：生产/nonloopback/cross-site/foreign-origin拒绝、已知opaqueID、路径穿越拒绝、Windows junction不越出目录、真实19工作包/6链/0-4-4-1角色口径。实际接口和导航浏览器测试通过；只读，无任何角色切换POST。
- 首次类型检查发现父级相对type-import路径多一级，修正；dashboard未写入阶段的缺模块错误随实现消除。最终typecheck通过。首次build因外部规划排除glob越过Turbopack根而失败；去掉该不支持glob，保留开发模式保护和产物追踪检查，最终build55traces、private0、development-document0（`.runtime/project-center-build-final.log`）。
- 浏览器最初存在HMR hash mismatch重复reload，导致当前视图被重置；源文件/配置/构建变更冻结后，在未禁止HMR/WebSocket、未放宽断言/超时、未重启服务情况下，完整7GREEN15.8s（`.runtime/project-center-browser-quiet.log`）。覆盖真实目录/原文/19阶段/依赖跳转/6链、失败清空与重试、晚文档响应、刷新失败、键盘、角色条入口与390/1024/1440溢出0。HTTP故障用路由注入，正常数据和Markdown来自实际本地文档，不假造业务记录。
- `.runtime/project-center-{1440,1024,390}.png`为实际截图；独立有限源代码/像素复核结果见`.runtime/project-center-review.md`。读取无运行时秘密、原文Markdown不执行HTML、不加载远程图。生产入口守卫与生产包文档排除已测试；启动独立生产服务器的烟测命令被工具策略拒绝、未执行，未换机制绕过，不把该项记为通过。
- 所有九角色仍进行中、完整计数0/4、0/4、0/1。该工具不是双端业务验收已完成，也不是自动验收引擎。未增加或改动数据库迁移、公共管理员授权、RAG能力。
- 独立复核发现P2：U04列表仍把未来模型失败回退写成当前放行条件，与新规范冲突。父级新增回归RED后，将其明确为“模型分支接入后另验，不阻塞当前人工路径放行”；3服务专项GREEN，有限复核确认关闭。最后完整7浏览器GREEN17.0s（`.runtime/project-center-browser-accepted.log`），所有本轮测试已结束。生产包检查与生产运行烟测的边界维持上述说明，不因本轮结束混淆。

## 原规划Q1：详情页任务资料与词项基线（2026-11-10）

- 依据task-evidence-design/plan，当前创作者详情页任务→当前授权文本/共享图/制作上传元信息→只读关键词检索→版本/来源编号核对。无迁移、持久向量索引、图像语义或生成调用，不改人工编辑和正式提交。项目源快照与明确共享字段白名单，不读品牌实时私有商品/成本/聊天/草稿；来源指纹和读取结束复核拒绝已检测到的混合来源。
- API worker初始14RED后实现；构造撤权用例曾因不符合原状态约束失败，修复测试为现有revoked状态并清除确认字段，不弱化生产约束。来源第二次读取竞态RED后加入末尾来源复核；补已确认简报白名单及中英混合分词2RED后实现。最终worker18PG58.13s、父级独立18PG57.36s，`.runtime/task-evidence-pg-parent.log`。GET零写、当前授权、共享边界、旧/实时资料排除、版本和指纹、长度/数量限制均有断言。
- 邻域批次最初53通过2失败，其中一项为上述测试构造，另一项是旧详情页迁移测试仍断言0025而当前head已为0026。父级只将该测试两处期望更新为0026_complaints，未改迁移或删除非空降级保护；该用例1GREEN5.14s，`.runtime/task-evidence-neighbor-head.log`。不宣称重新运行了全部邻域或全系统测试。
- UI初始Node0/6RED→实现后7GREEN（`.runtime/task-evidence-node-final.log`）。来源不符、当前拒绝、身份/版本切换、收起/卸载和晚401隔离；输入搜索不会写草稿。独立类型已替换为实际生成OpenAPI类型，build52条trace/private0及typecheck通过（`.runtime/task-evidence-build.log`）。
- 最终浏览器3GREEN10.6s（`.runtime/task-evidence-browser-final.log`）：2HTTP/交互边界测试及1真实隔离PG/API/界面流程。实际创建双方账号→需求共享→邀请/报价确认→任务→详情页检索，未共享商品文本不入结果，品牌账号不能读取创作者路径，查询前后详情页workspace完全一致。实图上传使用现有测试素材，仅作构造而非正式检索标注数据。
- 实际1440/1024/390截图`.runtime/roles/task-evidence-real-*.png`与390/1024交互图均检查overflow0。一次独立源代码/像素复核发现P2长要求尾部被截后不可检索。修复为2000/100重叠分块并保留稳定编号，新增长尾与边界用例；父级针对性3GREEN10.14s，`.runtime/task-evidence-tail-parent.log`。修复后真实API/页面1GREEN8.4s，`.runtime/task-evidence-real-final.log`；有限修复复核结果录于`.runtime/task-evidence-review.md`，不扩展全编辑器审计。
- 原工作区六张业务表全行哈希与条数保持一致，public迁移0026不变，既有新增平台/治理/投诉七表仍0。未给予公共平台授权，未改旧合作案例。资源检测与后续视觉嵌入先导协议已记录；未安装模型依赖/下载模型/执行真实图片编码，不将词项基线计作多模态RAG完成。
- 修复后worker完整专项21PG58.76s通过（原18+长文本3），既有Starlette/httpx弃用警告保留；未通过安装或替换依赖消除警告。当前UI构建和schema未因分块修复改变。
- P2后续复核发现100重叠尚不能覆盖合法200字符查询的边界词；父级在真实PG新增offset1899的准确复现，1RED4.39s后将重叠改为200。最终完整专项22GREEN57.06s（`.runtime/task-evidence-pg-final.log`）；独立修复复核验证offset1850/1899均恢复并关闭P2。最终设计与功能说明均为200重叠，前述100仅是修复过程记录。所有本轮命令结束，三个agent均已关闭，无未决复核项；未进行整库/全系统重跑。

## 原规划P：任务异常与用量查询（2026-11-09）

- 范围：现有平台后台新增“运行与用量”，只读接入MediaCleanup当前队列及账号、工作区、条目、五类文件登记量。无新任务引擎、迁移、私有内容钻取、文件扫描、重试命令或模型计费。品牌/创作者八团队角色不继承平台权；首次公共管理员未授权。
- 后端TDD23RED（接口404/契约缺失）→23GREEN；独立单次快照、零写、记录不变、安全错误码、当前grant、8角色403、分页和大整数求和均有真实PG测试。相邻3项旧账号/清理回归通过。父级审查发现total口径歧义：筛选列表不能用全队列total分页；专项RED后改为匹配数，pending/failed保持全局。worker修正后23GREEN44.24s，父级独立运行最终23GREEN52.80s，日志`.runtime/platform-operations-pg-parent.log`。既有Starlette/httpx弃用警告保留。
- 前端7RED→7GREEN，新增登录入口1RED→21GREEN，另补聚合协议/页签隔离2项；最终前端30项通过。生成真实OpenAPI及前端类型，生产构建52条trace/private0、类型检查通过，日志`.runtime/platform-operations-build-final.log`。只读状态机检查晚响应、身份关闭、权限失效、错误/坏响应清空旧结果。
- 真实隔离PG/API/浏览器：构造26条清理记录（24待尝试、2失败），真实图片上传，经SQL核对登记大小、注册数/工作区/私稿计数，验证过滤/分页、安全码、503清空与恢复、撤权清空、查询不改变队列和业务版本。初次测试错误假设上传DTO含size字段，实际DTO无该字段且服务清洗图片；改为核对数据库登记字节，不修改生产协议。修正后1GREEN10.3s；见`.runtime/platform-operations-browser.log`。未对原业务数据注入示例异常或管理员。
- 实际异常/用量页各1440/1024/390截图与overflow0，文件`.runtime/roles/operations-{cleanup,usage}-{1440,1024,390}.png`。独立一次源代码及六图评审无确认缺陷，`.runtime/platform-operations-review.md`；该审查不代替测试结果。旧平台用户/内容/投诉三页新增导航的1024/390检查也通过，末次真实浏览器1GREEN8.8s，`.runtime/platform-operations-browser-final.log`；最终Node30GREEN，`.runtime/platform-operations-node-final.log`。
- 原工作区六表完整行哈希/条数不变；原私账/成果/通知/聊天记录及公共平台/治理/投诉七表仍0；public迁移仍0026_complaints。9001/login与9002/health/ready为200，新运维接口匿名401。没有重复全系统审计、服务重启或公共提权。模块完成不等于九角色完整完成；Q/R及剩余K保留。

## 原规划P：公开内容投诉受理（2026-11-08）

- 用户批准范围后按complaints-design/plan实施：当前公开作品/服务/需求举报、本人记录及结果、独立平台管理员受理/结案。提交时保存公开快照与版本，submitted→reviewing→resolved/rejected，投诉不自动下架。每用户/内容/发布版本一单；原请求精确重放，改body冲突。未增加私有资料、举报附件、仲裁或公共管理员授权。
- 后端实施者先2RED（缺表/404），最终47项投诉专项及2项公开/治理邻域通过；首次构造work缺少已有必需公开图片导致失败，仅修测试素材。父级独立45passed206.92s（`.runtime/complaints-pg-parent.log`），再核两项新增及两项邻域4passed18.22s（`.runtime/complaints-pg-final-neighbors.log`）。含两表迁移/全旧行守恒/非空降级拒绝、三类公开资格、本人隔离/八角色拒绝、撤权后等待锁、状态终态、原JSON幂等/并发重复、审计回滚、只读分页/版本历史等，不称全API套件通过。
- 备份`.runtime/backups/pre-0026-20261108-150822/public.dump`已验证目录；3916文件676850497字节逐一SHA校验（`.runtime/complaints-backup.log`）。父级通过专项后应用0026，仅新增content_complaints及content_complaint_actions，无回填。0026SHA BA8CB67E8A1661B5DDACCF6E6F0F33866F4BCE2F320468503FBC994F3DAA60FF，原0025SHA保持4DF42E7CA0A1005E950A8A68B6E9A38651797054816A439AC05B7A60F1022ECD。
- 父级新实际链由404RED到2条真实PG/API/浏览器GREEN26.9s；最终投诉组件8项与实际2项合并10/10通过31.5s（`.runtime/complaints-browser-final.log`）。覆盖公开详情举报确认取消0写、真实建单、平台受理/结案、本人查看结果、其他人404、普通团队管理员无平台权、投诉记录/办理幂等及原公开版本/可读性不变。使用isolated-platform-api临时test_uuid schema及测试grant，退出清理，不授权public账号。
- UI12项Node及父级入口20项合并32/32通过（`.runtime/complaints-node-final.log`）；未知请求保持原JSON、取消/重试/身份切换、409重读、拒绝清理、状态筛选/分页、举报时公开版本变化不丢未知命令。HTTP harness是受控响应，不冒充PG。构建51traces/private违规0、tsc通过（`.runtime/complaints-build.log`），实际生成DTO别名已接入。
- 原独立head元数据用例单跑先RED：未显式加载既有资源模型，随后总表清单也需纳入投诉两表。仅修测试显式注册和预期集合，保留完整compare_metadata及base→head往返；父级复跑1passed5.27s（`.runtime/complaints-head-green.log`），无生产或旧迁移修订。
- 真实1440/390截图`.runtime/roles/complaints-actual-{width}.png`展示已处理投诉、公开文字快照及两条办理历史，逐宽文档横溢0；组件390/1024长文本/确认框另验证溢出0。主线程查看真实390；独立有限审查结果另记，不将截图当所有交互证明。
- 独立限定源码/实际1440及390像素审查已完成，未确认可操作缺陷或裁切重叠，报告`.runtime/complaints-review.md`。最终浏览器10/10日志已纳入，无新增修复轮次；9001登录、9002ready均200。所有本轮测试进程已退出。
- 迁移后原工作区六表完整行指纹/数量未变，原新增费用/目录/会话/已读0，public平台三表/治理两表/投诉两表均0。首次公共管理员仍待确认。功能说明41、角色权限、模块契约同步；平台投诉模块不等于平台全角色完成，角色仍品牌0/4、创作者0/4、平台0/1，所有角色继续进行中。任务异常、用量、K剩余、Q/R未计完成。

## 外部交付责任提示修正（2026-11-08）

- 承接11月4日一笔人工合作验收发现的展示问题：品牌侧外部正式任务的assignee为空，是本方镜像没有内部分工，不表示创作者任务无人负责。仅改前端显示，依据既有external_quote标记统一列表、详情、当前工作、看板为“外部创作者负责”；外部品牌看板去掉不适用的本方人员筛选。内部品牌/创作者看板仍保留真实负责人及未分配状态，无新增人员数据、API、授权、迁移或业务写入。
- 新增2项标签测试先RED（helper不存在），实现后与原业务及看板领域测试共13/13通过。构建49traces/private违规0及tsc通过，日志`.runtime/responsibility-build.log`。
- 扩展真实PG/API双端图片交付回归，确认品牌待办、列表、详情、看板责任文字和外部筛选不可用，同时继续执行制作、正式提交、退改、再提交、数量验收、创作者收尾和品牌归档。初次超时是切换看板/列表后详情关闭，测试未重新打开；补正常打开操作后1passed11.3s（`.runtime/responsibility-browser-accepted.log`），原失败保留，不修改业务权限或放松断言。相邻项目主线/执行6passed22.4s（`.runtime/responsibility-neighbors.log`）。
- 三宽1440/1024/390均检查页面横向溢出0，截图`.runtime/roles/external-responsibility-{board,detail}-{width}.png`。独立限定源码/像素检查未发现分类或信息越权缺陷，详情未见重叠；指出手机看板目标卡片在局部横滚区外的证据缺口，已补截图前滚动目标卡片，再重新执行完整该主链，最终结果见`.runtime/responsibility-browser-final.log`。不把首轮没拍到卡片当已完成手机像素检查。
- 最终完整主链1passed10.8s；独立限定复核实际打开更新的390/1024看板截图，确认目标文字可见且无裁切/重叠，关闭唯一证据缺口，无剩余确认发现。此后没有生产代码改动。
- 原工作区六类业务完整行指纹/数量未变，新增费用/目录/会话/已读0，public平台三表和治理两表0，head0025不变；测试仅新建随机验收账号和工作区，不改既有人工验收项目。仍品牌0/4（所有者、管理员、成员、只读均进行中）、创作者0/4（四角色均进行中）、平台0/1（管理员进行中）。本次是交付责任展示修正，不代表新业务模块或全角色验收完成。

## 一笔实际合作的浏览器人工验收（2026-11-04）

- 用户要求实际走一笔合作。使用9001正常前端及9002真实后端，全部业务写入通过页面表单、按钮和确认弹窗完成，没有直接改数据库状态或用API替代关键业务步骤。双方均为既有独立验收账号/工作区；没有新增真实客户或公共管理员。
- 构造需求“露营灯详情页全链路验收 · 1104”：品牌e45c2e03-643a-4ed8-89df-fc7b7fa944a5，创作者9531e47c-a274-415d-8cec-8d835c8252bb。简报afbc4fe9-1da4-4757-ac09-d0d71efe0494；合作586206d6-0775-4552-9021-5941eb4cd5b9；双方项目cf19594a-9f37-4077-a64c-b31a9bf9690f；创作者任务0fd4b131-8204-41a3-b664-a4fc884a51d8，对应品牌正式任务24960fd0-0774-4ed4-97e8-c1ff036064ce。
- 实际链条：新建1套详情页需求、2026-11-20截止、1200元构造预算 → 待立项 → 定向邀请并仅共享需求快照 → 创作者接受、保存方案、正式提交1200元报价 → 品牌核对后确认立项 → 创作者建任务、分配给本方所有者并开始制作 → 区块编辑、保存草稿、冻结保存版本1、正式提交 → 品牌填写明确标题修改意见退回 → 创作者只修改页面标题/主标题，保留两段正文，保存版本2并正式提交 → 品牌下载第二版HTML、验收1套 → 创作者确认本方收尾 → 品牌归档。
- 数量与历史：第一版待审/退回期间已验收0/1；第二版提交时仍待审，不继承审核结论。品牌验收后应交1套、已验收1套、尚需0套。两份正式版本、第一版原标题与退回意见、第二版新标题与验收意见分别保留。未完成交付时收尾/归档禁用；数量齐备后仍要求创作者先收尾；最终页面显示“合作已归档”、待审核0，创作者制作区只读。最终页由浏览器截图留存于本次对话并作为交付页保持打开。
- 真实下载：`C:/Users/楚筱诺1/Downloads/detail-page-e5fbd353-2647-4dd3-8657-da1a6b37ad68.html`。只读检查确认包含“山野露营灯，点亮周末营地”及原两段正文，不含初版标题。该成品为三个文字区块的流程构造稿，不是专业商品设计成果；本次未覆盖图片上传、正式成品图片复制、视频、公开获客、变更、排期、财务、会话、复用或全部角色组合，不将一次人工主线验收说成全平台回归。
- 交互记录：本浏览器自动fill日期只改变了控件显示，初次提交仍为默认日；编辑后通过真实键盘日期事件更正，并在需求、邀请、报价、项目最终确认2026-11-20。没有将自动填充适配问题直接认定为产品缺陷，也没有绕过表单写库。原角色入口在AX中显示为checkbox，DOM实际为button，后续使用真实button语义操作。
- 待优化的展示：品牌侧外部正式任务负责人显示“未分配”，创作者侧实际负责人为本方所有者，正式交付也标明提交人。当前品牌镜像没有品牌内部负责人，未发现分工丢失；但文案容易混淆品牌内部分工与外部制作负责人，建议后续明确“外部创作者负责/本方未分配”。本次未改权限模型或暴露对方成员目录。
- 收尾只读核对原工作区845ea1f2-cf93-4a3b-88f1-bb7c49c58dd6：六表完整行指纹与数量均与原基线相同；原费用/目录/已读/会话新增量仍0，public平台三表及治理两表仍0，head仍0025。无服务重启、迁移、权限授权、自动种子、代码重写或完整测试集重跑；完整角色计数仍品牌0/4、创作者0/4、平台0/1。

## 总规划P2b首包：公开内容治理（2026-11-04，隔离验收完成，首次公共授权待确认）

- 用户明确选择先做公开内容治理。按public-governance-design/plan实现当前公开作品/服务/需求的检索、快照预览、独立限制/恢复、办理历史及公开入口约束；投诉、异常、用量未在本包实现。有效平台grant独立于八个团队角色，没有给public账号授予默认管理权。
- 父级先独立验证0025四项真实PG迁移/完整行守恒/元数据/拒绝有损降级，4passed8.92s；再备份`.runtime/backups/pre-0025-20261104-194443/public.dump`及3892文件670657879字节，验证dump目录和每文件SHA。应用空0025后才启用原公共查询强制限制检查。迁移SHA为4DF42E7CA0A1005E950A8A68B6E9A38651797054816A439AC05B7A60F1022ECD；0024SHA6E8A2D3D8ADA8928AB9E43FEE57E5EF547E2A9A38F71D296D2B68CCFDED28441保持不变。
- 实施者限定PG回归145passed318.68s及迁移邻域17passed38.10s；父级独立新治理/迁移42passed111.93s（`.runtime/governance-pg-parent.log`），随后marketplace/platform/head邻域102passed212.86s（`.runtime/governance-neighbor-parent.log`）。覆盖八团队角色拒绝、撤grant/锁等待、发布与新咨询/申请并发、原JSON幂等及原UUID拼写冲突、过期需求、先SQL过滤再total/page、审核历史与私稿分离、媒体白名单、审计回滚、缺表拒绝放行。保留既有Starlette/httpx及并发Pydantic别名告警，不称全部API套件已跑。
- 登录目的地新增content allowlist先RED后19GREEN。真实隔离PG/API链由新接口404的RED至2条GREEN：重新发布不能解除限制；恢复不代发撤回内容；真实图片通过上传、发布、受控管理预览并解码，公开图片404；新咨询拒绝而历史咨询保留；取消0写；实际请求提交200后注入503，原JSON重试仅一条记录。测试使用真实临时schema/API与本机上传的构造素材，不访问或修改原用户工作区。
- UI最终33项Node、28项React/HTTP组件用例覆盖会话替换、迟到响应、当前拒绝清空、409重读、未知结果/原请求、导航退出保护、四宽键盘与图片；组件HTTP响应为受控fixture，不冒充实际PG证据。父级实际PG/API Node全量329/329、外层pytest1passed28.47s（`.runtime/governance-node-final.log`），无条件skip。最终构建49traces/private违规0及tsc通过（`.runtime/governance-build-final.log`）。
- 初次影响浏览器集81passed/1failed，`.runtime/governance-browser-final.log`保留：390懒加载图片位于折叠下，测试未先滚动即等待naturalWidth。仅补测试的scrollIntoViewIfNeeded，保留解码/溢出/键盘全部断言，定点1passed2.4s（`.runtime/governance-lazy-scroll-green.log`）；未将初次集记为全绿，未修改生产图片权限或关闭懒加载。
- 修复测试前置操作后，父级完整受影响浏览器集重新运行，**82/82通过1.6min**，退出0（`.runtime/governance-browser-accepted.log`），包括28新治理HTTP、2真实治理API/浏览器、用户管理及既有marketplace正常/冲突流程。无跳过项；正式结果不以单条重试替代全组验收。
- 四张实际PG完整页面截图`.runtime/roles/governance-actual-{1920,1440,1024,390}.png`含最终导航与真实上传图片，每宽文档横向溢出0。父级查看1440及390，独立一次source/pixel review读取冻结源码并实际打开四张图及两张组件图，未确认范围内可操作实现/像素缺陷；其报告保留测试失败限制，由父级完成因果复验，不把像素检查当并发/安全证明。
- 独立限定复核已检查上述测试前置操作修复与最终82通过日志，关闭原验证限制，无剩余确认发现或修复请求；没有扩大为第二轮全域审计。原始失败、修复及最终结果均保留，报告`.runtime/public-governance-review.md`。
- 原工作区六类业务完整行指纹和数量重核一致，原费用/目录/已读/会话新增量仍0，public平台三表与治理两表均0；公共首次授权未确认，不使用隔离grant冒充已启用账号。9001登录及9002/live、ready均200，无服务重启或其他旧服务操作。功能说明39、角色30及契约同步；角色仍品牌0/4、创作者0/4、平台0/1。

## 总规划P2a：独立平台身份与用户状态（2026-11-04，隔离验收完成，首次授权待确认）

- 实施platform-accounts-design/plan，独立grant/status/action，不建“平台工作区”，不改UserOut或八个工作区角色；公开注册/邀请不能授平台权。首次公共管理员目标已异步询问，尚未收到确认，public未授予任何账号、未暂停任何现有用户。
- 分阶段保持现有认证可用：父级先独立17项真实PG迁移/守恒/元数据测试通过26.66s，再备份`.runtime/backups/pre-0024-20261104-022622/public.dump`及3880文件666761575字节逐一SHA验证。应用空0024后才允许共享认证查询新表，没有查表失败放行或默认关闭安全开关。0024SHA6E8A2D3D8ADA8928AB9E43FEE57E5EF547E2A9A38F71D296D2B68CCFDED28441，0023及以前升级体未改。
- login helper功能RED后19GREEN；真实管理员登录原来错误去/workspaces的RED见`.runtime/platform-login-red.log`，接真实capability后正确去独立平台页，普通团队所有者仍去自己的首页；邀请与合法业务深链保持优先。额外2项实际故障注入检查权限503或布尔字段格式错误时停留登录并提供重试，不猜测授权（`.runtime/platform-entry-errors.log`）。
- `scripts/isolated-platform-api.py`仅创建随机test_<uuid> schema及其中独立测试grant，验证current_schema后才写、退出后关临时9开头API并删除自己的schema；没有public默认管理员seed。浏览器网络转发到该真实PG/API，不替换正常业务响应。临时fixture密码仅子进程内存环境，未写页面、日志或文件。
- 父级真实API/浏览器3条主链通过16.3s（`.runtime/platform-real-accepted.log`）：普通工作区owner无平台权、平台无客户私有目录权；管理员受保护；暂停/恢复撤销旧会话且不复活；新登录正常、原工作区不变；相同原JSON请求回执只一条；恢复后重放旧暂停回执仍显示当前有效；取消0写；实际提交200后注入503，原请求重试1条记录；当前真实grant撤销清列表/详情。
- 一次独立source/pixel review发现P2：暂停target User FOR UPDATE→Session更新与原logout Session FOR UPDATE→actor audit FK KEY SHARE形成死锁。真实PG新用例先RED SQLSTATE40P01、HTTP200/503，再NO KEY UPDATE根修复GREEN、16项定点并发回归通过。未改原logout、0001、0024或绕过审计/会话撤销。独立有限复核已关闭唯一finding。
- 父级修复后重新合并跑**149passed221.11s**，`.runtime/platform-pg-final.log`及JUnit；不是把修复前148通过当新结果。包含平台/共享认证/安全/来源/所有当前head断言并覆盖锁、幂等、原JSON、rollback、CLI最后管理员、迁移及角色隔离。保留Starlette/httpx及并发Pydantic别名告警，未称全部后端测试均已跑。
- 修复后最终浏览器**38/38通过1.1min**，`.runtime/platform-browser-accepted.log`：25项React/HTTP组件、5项实际API/浏览器、四角色6项、角色布局及迟到退出2项。初次旧roles测试因主导航/子导航同名与未等待导航而失败并串行跳过后项；补实际管理页等待、限定主导航及目标标题后roles6通过，保留原权限断言，没有改生产业务兜底。真实平台初次还修正成功后自动刷新等待和Next全局announcer造成的测试alert歧义，失败日志保留。
- 修复后实际PG/API Node**296/296通过**，外层pytest1passed25.09s，`.runtime/platform-node-accepted.log`；生产构建48 traces/private违规0及tsc通过，`.runtime/platform-build-final.log`（前端源码此后未变）。四张真实平台详情完整页面图及四宽overflow0，独立审查逐一打开；另核对HTTP确认框两宽图，但不把fixture图片当真实PG确认截图。
- 迁移后、共享认证完成及全部隔离流程后，原六类业务完整行指纹和数量未变，原费用/目录/已读0、会话0；public新platform_administrators/statuses/actions均0。9001登录、9002就绪200。保持无关服务，未重启电脑/改Git/Linear/学校材料；临时测试进程均结束。
- 功能说明38、角色29、合同与台账同步。P2a代码/隔离验收完成，不等于公共管理员已启用，也不等于P2b公开内容治理/投诉/异常/用量或整个平台角色完成。完整角色仍品牌0/4、创作者0/4、平台0/1；平台角色状态进行中。剩余P2b读取及边界见governance-handoff，K/Q/R仍保留。

## 总规划P1：本方经营统计与来源导出（2026-11-04，验收记录）

- 绑定reporting-design/plan，承接原P的本方合作/交付/费用/工作量统计及导出；平台治理留P2。无迁移、新表、GET审计或其他业务写入。父级管理端导航/登录/调试3项RED后40项GREEN；仍品牌5、创作者4主组，只管理者可见经营统计。
- 真实PG实施者42项focused及17项邻域通过，父级独立复跑42passed60.86s（`.runtime/reporting-pg-parent.log`及JUnit）。覆盖8角色/第三方、上海午夜/严格日期/跨期审阅、正式映射损坏、镜像排除、paid_on与作废、CSV全量/上限/公式防护、GET全表守恒和锁后重新读角色。保留既有Starlette/httpx弃用告警，不称全部API测试已跑。
- 父级实际API初始2条因新接口404失败，然后真实JSON/CSV2项GREEN4.9s；接完整页面后3条GREEN9.5s（`.runtime/reporting-real-ui.log`）。检查双方独立账本12345/70001分、分次收付2345及作废、分页总数/来源、私有字段不导出；草稿0正式版本，正式提交/审阅各1且任务镜像不重复；编辑日期未应用不改导出范围、应用后同范围下载，普通/只读UI0统计请求。
- 最终影响浏览器32/32通过37.0s，涵盖20项新HTTP组件、3项真实报告链及O2/费用实际邻域，`.runtime/reporting-browser-final.log`。实际PG/API Node283/283、外层pytest1passed24.51s（`.runtime/reporting-node-final.log`），不把普通npm的14个条件skip当通过。生产构建46 traces/private违规0及tsc通过，`.runtime/reporting-build-final.log`。
- 8张当前完整shell实际截图`.runtime/roles/reporting-actual-{creator-finance,brand-cooperation}-{1920,1440,1024,390}.png`，每宽文档横向溢出差0；390表格采用可聚焦的局部横滚，非整页溢出。独立review实际查看全部8图及冻结源码，未确认范围内P1/P2/P3问题；未用静态图声称所有交互已验证。
- 原六类业务数量及完整行指纹、原新增费用/目录/已读记录0、原会话0重核一致，仍0023；其SHA72690415901E11E6CE9B4EEF9B475779665A75F479A5BA96797E2C2175CB6C17不变。本包无公共迁移/自动seed/服务重启；保留9001/9002。所有临时测试harness结束，不改Git/Linear/学校文档。
- 限制：当前来源状态统计不还原历史时点；分HTTP请求不共享同一快照。工作量为本期新建任务当前状态，不是工时；费用是人工记录，不是银行营收。大负载、平台治理、Q/R及剩余K能力未因本包完成。完整角色仍品牌0/4、创作者0/4、平台0/1；功能说明37、角色28、契约与台账同步。

## 总规划O2：业务通知与当前待办（2026-11-04，验收记录）

- 绑定inbox-design/plan；五类已提交业务结果的授权投影、六类当前待办、一表Membership个人已读，GET不写、不另造业务事实。近30天下界按当前服务器时间，as_of只冻结事件上界；过期/未来/无时区快照422，明确刷新。当前作用域、来源和指派每次重查；私账、私稿、原始audit JSON不输出。
- 父级先37项导航/登录/调试测试GREEN，实际booking_id/reuse_id两个精确落点由缺失RED到2GREEN7.7s；关闭详情清URL身份。普通读导航不产生审批/取消或标读动作。
- 独立真实PG先35passed75.51s，再全目录选择inbox或migration最终60passed、1283deselected、119.09s，日志`.runtime/inbox-pg-final.log`和对应JUnit。保留Starlette/httpx弃用及并发场景Pydantic别名告警。实施者邻域首次277passed/2failed/1skip；两个历史migration测试误用moving head，改为固定0022目标，单独2passed及最终60均覆盖修复；未把旧全组称全绿。真实symlink的WinError1314为宿主限制，不计通过。
- 父级实际Node全量在隔离真实PG/API harness运行：271/271，外层pytest1passed20.72s，`.runtime/inbox-node-final.log`。初步139项影响浏览器均通过1.6min，含新HTTP组件与5条真实API链；它们仍是下述R1修复前证据。
- 真实链包含两方排期隔离、固定as_of、含无权event批标读全回滚、重复标读、精确预约/复用落点；原请求真实提交200后注入503并原ID重试，UI保留未知语义；正式审阅给当前创作者真实taskID、私稿不通知、撤员拒绝。8张实际四宽通知/待办图在`.runtime/roles/inbox-actual-{notifications,todos}-{1920,1440,1024,390}.png`，各宽document overflow差0，独立评审实际查看8图未确认像素缺陷。长名/错误/键盘另外由HTTP组件覆盖，不假称这8图包含所有状态。
- 生产构建及tsc初步通过，45项trace/private违规0（`.runtime/inbox-build.log`）；保持`.next-preview`开发输出，不停止其他服务。实际生成OpenAPI及六个Inbox DTO aliases，保留运行时响应校验。
- 备份`.runtime/backups/pre-0023-20261104-013052/public.dump`目录验证通过；3792个私有文件、645068636字节逐一SHA验证。只在父级独立PG GREEN后应用0023；迁移SHA72690415901E11E6CE9B4EEF9B475779665A75F479A5BA96797E2C2175CB6C17，0022SHA529B2D3B5193305A1E1CD75A48796ABC7B0D30A281D6BD65E09A3D9FC5810C55未变。原六表完整行指纹/数量未变，原工作区新增receipt0、会话0及此前费用/目录数据0；不回填或自动seed。
- 一次独立source/pixel review确认R1P2：真实撤员后的当前顶层unread/list404未走拒绝清理，残留旧通知和badge；父级实际回归RED确认1条私有通知残留，`.runtime/inbox-r1-red.log`。正在有限修复，需同时保证旧generation404不误清新上下文、单条来源POST404不等同整个工作区失权。尚未登记O2完成。
- 完整角色仍品牌0/4、创作者0/4、平台0/1。平台P、RAG Q、余下视频/争议/发布验证保留；报告/PPT/Linear/旧工程未修改。
- 最终R1关闭：仅当前generation的顶层notifications/todos/unread GET404清理整个scope；来源POST404仍保留失败与原选择，不当成功或工作区失权。实际同一撤员回归由RED变GREEN2.1s，`.runtime/inbox-r1-green.log`；独立复核限于该finding及对应测试，已关闭。新增HTTP覆盖当前3类404、旧scope/filter404及单条来源404，不扩大为新功能。
- 修复后最终影响浏览器146/146通过1.9min，含6条真实链；`.runtime/inbox-browser-accepted.log`。实际PG/API Node273/273，外层pytest1passed24.38s，`.runtime/inbox-node-accepted.log`。生产构建45 traces/private0及tsc通过，`.runtime/inbox-build-accepted.log`。后端未在60项最终PG后变更；原数据及0023SHA重核未变，原receipt0，9001登录/9002就绪200。O2验收关闭，后续P单独实现。

## 总规划O1：业务会话、文件与本人未读（2026-11-04，验收记录）

- 绑定原O和messaging spec/plan；新增持久源会话、显式成员范围、文本/文件、分页及本人未读。业务通知/待办另属O2，不用聊天未读或原活动流冒称全部O。parent导航/登录/debug新增三用例先RED再34GREEN，主导航仍品牌5/创作者4组。实际两源fixture在public迁移前到新域503，不称功能RED。
- 实施者初1RED→1GREEN真实PG，扩展22GREEN。parent早期收集扩展中的用例17passed/2failed/4errors52.75秒：二进制大参数自动ID导致Windows `PYTEST_CURRENT_TEST` 超32767，已改短ID；故障注入会被安全中间件转HTTP500，测试不能误用pytest.raises预期直抛。保留最初XML，不隐去失败。协议补JSON/multipart NUL422、发送bump会话版本、成功原回执在后来关闭/终止仍只读重放，有真实先RED后GREEN；新发送仍409、失权不重放。
- 原始数据库/媒体备份`.runtime/backups/pre-0022-20261103-235542/public.dump`目录及3,718文件/626,175,154字节逐SHA256核对；原六表全行指纹Asia/Shanghai匹配后应用public0022，仅新增4表，不回填会话。冻结SHA256 `529B2D3B5193305A1E1CD75A48796ABC7B0D30A281D6BD65E09A3D9FC5810C55`；0021仍 `11EF4E82C390D99DE84CEA224609A51C621B5E34815EDACA5A5904C9BC1BC461`，原工作区新会话0、六表行数10/11/6/18/14/3和完整指纹保持。原热重载9002接入，不另停无关端口。
- parent先独立37PG通过94.69秒；最终42通过、1跳过102.49秒（`.runtime/messaging-pg-closure.log` / `apps/api/.pytest_cache/messaging-parent-closure.xml`），跳过是宿主WinError1314禁止真实symlink创建，不称通过；实际junction/原始路径检查及其他用例通过。旧Starlette和并发Pydantic schema metadata警告保留。实施者迁移26/相邻114通过，范围见专属报告，不称全API。
- parent真实API Node harness258项全部通过、外层pytest1通过22.43秒（`.runtime/messaging-node-closure.log`），0skip，区别于无后端常规npm跳过项。UI实施者Node7/HTTP38/typecheck通过，其HTTP mock严格核JSON/multipart/policy/sources，不能代替真实授权或文件证据。
- parent实际3流程全通过13.3秒（`.runtime/messaging-real-live.log`，`tests/e2e/messaging.spec.ts`）：真实双端/源唯一、显式grant/member与viewer、持久单调游标与分页、咨询不复制内部brief/预算、UI创建/发送取消零写、真实Next草稿离开取消保URL/原输入、图片已提交后拦截503再以原UUID/文本/文件名/MIME/raw SHA256重放仅1附件消息、只读图片decode<=320/下载、移除grant旧附件404。无源交付任务或验收数量增加。
- 实际8张四宽消息/只读页面图在`.runtime/roles/messaging-actual-{member,viewer}-{1920,1440,1024,390}.png`，横溢出0；模拟消息/确认图在worker evidence目录，明确区分。本人阅读位置不是对方已读回执；文案改为“本人已读至第N条/会话共M条”，保持数值验证。会话源候选必须真实选择，不凭query造占位对象；全局捕获阶段guard先于React路由。
- 初影响浏览器52全部通过1分钟（`.runtime/messaging-browser-closure.log`），含38HTTP、3实际及相邻来源/市场/制作流程；build44trace/private0及types通过（`.runtime/messaging-build.log`），不覆盖`.next-preview`。独立source/pixel审查进行中，后续有限修复和收口另记，不提前宣称O1无缺陷或全角色完成。
- 独立审查确认3项P2：R1自己的ack3跳过未拉取的对方2并误标读，R2成员命令覆盖unknown原消息UUID/File，R3选B仍带A身份URL。实施者一次有限修复补连续拉取水位/共享after补齐流、未决写命令隔离、守卫成功后同步/清除身份URL。parent实际R1/R3先RED（R2运行时已改不声称见RED），相同3用例GREEN5.7秒。原3项定点复核关闭，无其他确认后端问题。
- 另有原P3显示风险：同thread旧read1响应晚于read3可回退界面标签而DB仍正确。单列一行max合并补丁和严格HTTP乱序回归，parent也实际先执行read1获得body=1后hold其交付，真实写2/3/读3，再放旧1，UI仍3且server unread0。实施者HTTP先RED后49GREEN，Node8及types；独立仅该一行/相应因果核对关闭，不广域重审。
- 修复后首65浏览器63passed/2failed保留：hidden-poll用例把初始标读触发的迟到列表refresh算成定时poll，改为等待初始read及第二次列表refresh完成的语义屏障，45秒hidden零新增断言保留，重复12次通过；parent咨询入口测试不应强制立即改为canonicalcid，允许精确同sourcepair或同cid并加真实thread heading断言。不是改变业务权限或删除负面测试。
- 最终7个实际流程同批全部通过13.3秒（`.runtime/messaging-real-final.log`），最终67影响浏览器全部通过1.1分钟（`.runtime/messaging-browser-accepted.log`），最终真实API Node259全部通过/外层1通过21.37秒（`.runtime/messaging-node-accepted.log`）；生产build44traces/private0及types再次通过（`.runtime/messaging-build-accepted.log`）。无失败/浏览器或Node跳过；PG原生symlink的1个宿主限制跳过仍保留，不计通过。
- 最终0022冻结哈希及原6完整行指纹/数量保持，原workspace会话0，9001/login和9002/health/ready200；父级全部专项session退出，预览保持。独立source看新O1及接线、8实际图和4模拟确认图，复核只精确3P2/P3及对应结果，均闭环；不把静态看图代替实际授权。唯一guide35/role26/contract/ledger/plan同步，继续原O2，不声明全部O/九角色/云端发布已完成。

## 总规划N：已验收成果与本方复用（2026-11-03，验收记录）

- 原N落实为双方独立目录、验收版本登记、不可变修订、用途范围、项目/计划目标、申请审批及受保护用途包。图片/结构化详情页引用真实正式资源，不接私稿或未知文件；无素材交易、法律验真、视频本体及跨团队自动授权。
- parent先写31项导航/登录/内部角色切换测试，3个新增用例先RED后31GREEN，保持品牌5组/创作者4组。真实图片/详情页fixture在迁移前到达新库503，不称业务功能RED。实施者新API先2个404RED、12个404RED，再12GREEN；父级独立初43真实PG通过117.37秒，保留中间Pydantic并发警告，不报全API通过。
- 迁移前原六表全行指纹（Asia/Shanghai）及0019/0020哈希保持。备份`.runtime/backups/pre-0021-20261103-225943/public.dump`目录核对，3,614文件/607,255,502字节逐SHA256一致。已应用public0021，仅新增3表；SHA256 `11EF4E82C390D99DE84CEA224609A51C621B5E34815EDACA5A5904C9BC1BC461`冻结。原六表行数10/11/6/18/14/3及完整指纹保持，原工作区新三表为0，无回填。
- 集成纠正：实际GET空类别会422，前端仅非空时传category，HTTP mock同步收紧；计划目标href改为真实`/plans?plan=...&item=...`；历史accepted来源品牌/商品从formal.source_version精确历史读取，不随当前项目换商品重标。后二者有真实PG先RED后GREEN。原图格式需与实际解码一致，损坏/截断/原始路径链接整份拒绝；HTML沿用既有resolver/exporter，可选预算保留旧默认限额。
- 政策恢复ruling：审批按登记内容hash匹配，不同政策禁旧下载，明确恢复完全相同政策和目标则原批准再次匹配，不修改审批历史或创造重复用途。没有永久撤销能力，不称法律许可。实现者以A→B拒下载→A原批准可下载且新重复409验证。
- parent最终后端58PG全部通过134.60秒（`.runtime/accepted-library-pg-closure.log`、`apps/api/.pytest_cache/accepted-library-parent-closure.xml`），仅旧Starlette/httpx弃用警告。实施者相邻205PG通过，范围见专属报告，不称全历史API。parent真实API Node harness248项全部通过、外层pytest1通过20.28秒，无skip（`.runtime/accepted-library-node-closure.log`），区别于无真实API环境的常规npm测试跳过项。
- 首批实际API2passed+UI1failed，UI因Playwright wrapped-label选择器不匹配而停留，不称整批通过；改用实际accessible combobox定位后完整UI1passed12.2秒。随后4个实际流程同批passed19.1秒：图片与HTML登记/审批/真实ZIP安全、来源数量不变、取消零写、成员申请/经理批准/只读下载、真实预览像素<=320、项目及计划上下文、已提交POST503后相同原JSON重试仅1资产。四宽实际图及viewport图在`.runtime/roles/library-*`，全部横向溢出0。fullPage对unfocused skiplink的截图合成残留只在截图样式抑制，实际globalCSS及键盘焦点不改。
- 独立source+12图审查确认U-1：metadata-only UI仍传未变政策字段而缺确认，真实schema422。父级新增实际metadata测试复现RED422（`.runtime/accepted-library-metadata-real.log`），实施者仅改请求为真正变化的政策字段才附确认；同一实际用例GREEN1passed2.9秒，无政策/rights字段、hash不变、原批准ZIP仍200（`.runtime/accepted-library-metadata-real-fixed.log`）。最终复核及影响回归另记，不把发现后的旧批次当修复后验证。
- 初影响浏览器64全部通过1.5分钟（`.runtime/accepted-library-browser-closure.log`）；U-1后最终69全部通过1.5分钟（`.runtime/accepted-library-browser-final.log`），含48HTTP、5实际及相邻正式交付/计划/制作流程，0失败0跳过。最终build/typecheck通过，生产43条trace/private0（`.runtime/accepted-library-build-final.log`），隔离`.next-build`不覆盖现有预览。
- 独立限定复核关闭U-1，无其他开放确认缺陷，结论实际追加在`.runtime/accepted-library-review.md`；逐张看初12实际四宽图，复核看3张390viewport补证，未把模拟HTTP或截图合成当真实来源/产品样式。parent最终原六完整指纹保持、新库三表原工作区0，0021哈希不变、9001/login和9002/health/ready均200。所有专项会话退出。N本包收口，完整角色计数仍0/4、0/4、0/1；继续原O，K视频/取消争议及R恢复发布仍保留。

## 总规划M补包：凭据图片与生效变更关联（2026-11-03，已交付本包）

- 原M剩余链路落实为精确收付绑定的私有凭据图片及生效商变到本方新事项的不可变关联；延续owner/admin-only和双方私账分离。JPEG/PNG/WebP原/清洗后各5MiB、12Mpx、每笔10份，作废保留历史。内部approved及双边applied非零差额，金额/方向服务器推导，每方/source只关联一次，原请求重放不重复。没有真实支付、退款、发票验证或PDF支持。
- 父级真实三流程先达receipt/candidate端点404和商业tab缺失RED；旧0019真实项目/双方确认都能建立，不是schema setup失败。后端实施者初4PG通过后扩56；父级首次45测试42通过/3个junction拒绝失败，保留`finance-evidence-parent-first.xml`。finance-only路径防护后补普通reparse检查，不以is_symlink替代Windows链接检测；0019及以往升级体未改。
- 前置备份`.runtime/backups/pre-0020-20261103-213123/public.dump`目录可读，3,555媒体文件/590,178,661字节逐SHA256一致。原六表全行指纹在Asia/Shanghai会话匹配后，已实际升级public0020，仅重载verified9002。0020冻结SHA256为290AA968844493419EBE298DBC189A182099D91E3AA8ECD66B8EE77070A3CC2E；只新增两表与既有finance表必要复合作用域唯一约束，不回填账目。
- 父级首次冻结完整56PG通过128.35秒。独立审查B-1发现Settings先resolve丢失启动前原根链接，实际路径检查不再经过该链接。轮1用PrivateAttr保存原始绝对路径供finance-only路由，旧catalog字段解析、公开目录拒绝、环境及生产校验不变；12个Settings初始化前根/祖先链接到真实route的PG用例先RED后GREEN，另5配置契约及完整security33通过。实施者最终联合finance-evidence/旧finance/catalog-image/security共200通过345.11秒；这是选择领域，不称全API。
- 修复B-1后父级完整新专项68通过137.02秒、1项既有Starlette/httpx告警、0失败/跳过，XML`apps/api/.pytest_cache/finance-evidence-parent-closure.xml`。覆盖原始文件/表单身份、原请求在作废后重放、图片清洗/摘要/损坏/路径、分块和声明长度、重复/额外字段、并发第10槽、锁后降权、来源正负/终态/版本/同source并发、审计回滚与commit成功后丢回包、空及有旧数据迁移保护。链接方法/属性测试是内存模拟覆盖真实HTTP/PG链，不谎称已建立实盘junction。
- UI初Node3缺函数RED、HTTP缺面板RED、集成缺接线RED。新子表单通过optional onDirtyChange/onBusyChange加入原财务页面的项目选择/tab/折叠/全局离开守卫，pending禁离开且单一确认；旧38原财务断言保留。先有67项mockHTTP通过，再由独立U-1发现403/404后expired使finally跳过busy清理，父级持续禁导航；轮1新增清理busy/latch/dirty，并以onDenied通知父级清除整个旧成本。两组件x403/404及父级成本清理先RED，修后79项mockHTTP全通过46.7秒，包含原67及12新增；Node5包含原2+新3，不重复计为额外总量。
- 父级实际5业务通过13.6秒：原图私有/跨方拒绝/作废仍读、真实生效商变在品牌UI确认形成应付而创作者独立形成应收、同请求重放/新请求重复source拒绝、取消不自动记账、实际上传commit后故意回503且原File/UUID重试只有1份、实际管理员选文件后降viewer再POST403，父级成本/文件/确认清空、无上传记录、全局工作台导航可用。截图只用独立构造资料，不是真实银行凭据。
- 真业务图`.runtime/roles/finance-{receipt-real,change-real,change-empty}-*.png`四宽横溢0；另`finance-receipt-confirm-real-*.png`为viewport截图，animations disabled，专用于避免全页拼接把屏外skip-link拍入而隐藏未focus链接，不改产品CSS/动画/业务断言。新组件另16张实际React模拟资料图，经独立逐张审阅；不是实际银行或PG证明。
- 父级修复后影响范围91浏览器全部通过1.1分钟，日志`.runtime/finance-evidence-closure-browser.log`，包含79项组件/旧财务HTTP、真实5及原财务/双边链。前一阶段78通过发生在U-1修复前，不作为修后证据。最终Node真实API初始化harness238通过/0失败跳过，外层pytest1通过19.78秒；日志`.runtime/finance-evidence-node-closure.log`。最终build/types通过42traces、私有文件违规0，`.next-build`不覆盖`.next-preview`，日志`.runtime/finance-evidence-build-closure.log`。未重跑整个历史浏览器或全API，不拼接冒充一次全绿。
- 最后只读核查public0020、原六表全行指纹/条数10/11/6/18/14/3保持，原工作区5张finance表全0，9001/login与9002/health/ready均200。原字段和0019升级体未改。guide33、roles24、contract同步；完整角色0/4、0/4、0/1保留。B-1独立关闭、U-1最终精确复核待补记，未据当前待审状态启动N源码。
- 异常文件策略：提交结果未知时保留私有文件，不按本地rollback删潜在已提交图片，按裸key无读取入口。可能存在待核对孤儿，自动清理/对账归R，当前不宣称完整GC或公网容量验收。
- 独立最终限定复核已关闭B-1/U-1，逐一核新冻结hash/回归/68PG XML与91browser、238Node/outer1、42traces/private0日志及4张稳定viewport确认图，无新增确认P2。所有本包命令/worker结束；guide33、roles24、contract/ledger/plan同步，保持预览运行。继续原N前先读真实已验收模型/源授权和原规划，不以普通资料库冒充成果资产库。

## 总规划M：本方预算与收支基础台账（2026-11-03，已交付本包）

- 原M要求分类预算、内部费用、分次收付和核对；本包先落实CNY整数分预算、应收/应付事项、分次收付、作废历史及认证CSV。仅本方owner/admin可读写，成员/只读拒绝；相同合作项目不共享私账。凭据当前为编号/文字，附件及商业变更金额关联保留为M剩余项，没有真实支付、税务或银行验证。
- 启动前原有本地PG和9001/9002均未运行。读取现有目录/配置，恢复项目自己的PG数据目录及现有预览脚本，无安装、初始化或重启系统。后端初次setup连接失败不算缺端点RED；恢复后取得实际404 RED。父级2条实际业务亦达到缺finance端点404而非schema错误。导航/登录落点/debug角色回归先3+2RED后28GREEN。
- 独立设计审查提出“作废后的最新版本也须拒新增收付”应明确，已补spec并实测；成功原请求仍先按授权和原UUID/body重放，不复活记录。父级提出原始JSON不得被strip后的输入合并，后端用原JSON+actor+target保存幂等依据；GET/export多SELECT需一致快照，采用同workspace锁序列化读取，真实pg_blocking_pids证明读取期间结算写入等待，返回一致版本/金额。没有高吞吐声明。
- 新0019只新增finance_budgets/finance_entries/finance_settlements及约束索引。前置备份`.runtime/backups/pre-0019-20261103-204526/public.dump`目录校验成功；3,534媒体文件/583,680,127字节逐SHA256核验。原六表完整行指纹在Asia/Shanghai会话下匹配已核实基线，随后实际升级public0019，只重载verified9002，保留9001和其他服务。0019升级体冻结SHA256：59CDE6B0558B77733FD621BBDAB91DD9503FF2ABCAE59FDBFCE145521B518E60。
- 后端首次父级25项运行发生在施工中：23通过、2失败（原输入空格冲突、审计异常断言不符合API中间件），保留XML，不算最终通过。修复后父级独立51通过108.22秒、1项既有Starlette/httpx告警、0失败/跳过，XML`apps/api/.pytest_cache/finance-parent-final.xml`。实施者另报L专项31通过、历史迁移18通过，重叠/选集不合称全API。审计失败测试使用真实PG触发器拒插入审计并检查503和账项回滚；提交回包丢失重放、并发超付/作废、锁后降级、500/100上限、各币值非法类型、双方八角色和CSV前缀均覆盖。
- 实际双端API及真实UI3项通过12.8秒：分次收款6000+4000分，作废4000后已收6000/未结9000；双方私账为空互不读取；并发7000对10001事项仅一笔201另一笔409；安全CSV；UI预算1500.50、应付900.25、付款300.10、未结600.15，确认取消0写、实际下载、成员无成本。真实四宽图`.runtime/roles/finance-real-{1920,1440,1024,390}.png`，逐宽横溢0。
- 专属UI38项React/模拟HTTP、Node2项通过，另20张实际渲染图及四宽核对，不能代替PG。覆盖原请求重放/残缺200/超时、409保留和显式核对、身份与base及workspace迟到200/401、403/404清成本、预算草稿保留、日期金额和导出。父级真实API初始化harness Node235通过0失败/跳过，外层pytest1通过25.22秒，日志`.runtime/finance-node.log`。
- 新finance DTO最初名ProjectOut/ProjectPage与旧schema冲突，生成后旧类型键被重命名，父级build明确失败。只将新类加Finance前缀，JSON形状不变；新增OpenAPI回归先RED后3项选择测试通过。重新生成实际OpenAPI及alias后最终production build和types通过42份traces、私有文件违规0，输出.next-build，不覆盖.next-preview。日志`.runtime/finance-build-final.log`；没有用any规避旧consumer错误，没有改0019升级体。
- 父级影响范围62浏览器全部通过、1.5分钟，包含38财务UI、3财务真业务以及原账户、品牌四角色、创作者制作、资源排期。日志`.runtime/finance-affected-browser.log`。该批在DTO类名修正前执行；类名修正不改变HTTP JSON，修后另有OpenAPI/PG选择测试及生产构建。未声称本轮重跑全部历史浏览器或整个API。
- public0019及原六表条数10/11/6/18/14/3和全行指纹再次一致；原工作区三张finance表均0。9001/login、9002/health/ready均200，测试只用独立构造身份和项目。功能说明32、角色23、基础合同已同步；总体角色0/4、0/4、0/1不变，未改学校材料/Linear。最新52专项和独立最终审查待末尾补记。
- 最后父级完整专项52通过、0失败/跳过、107.17秒，1项既有Starlette/httpx依赖告警，XML`apps/api/.pytest_cache/finance-parent-closure.xml`，已包含新OpenAPI稳定键回归。这是DTO修正后完整专项，不将此前51和新增用例重复累计。
- 独立限定审查已实际读取冻结后端/UI/路由导航、20张worker图和4张parent真业务图及执行日志，D-1与schema集成缺陷关闭，范围内无未解决确认P1/P2。审查报告`.runtime/finance-review.md`明确其测试归属，不冒充再次执行PG/E2E。所有会话有最终退出结果；只保留本机开发预览。M基础包关闭，凭据文件/商业变更关联及全项目R仍未因此完成。

## 总规划L：本团队资源与排期（2026-11-01，已交付并停止）

- 绑定原L/D06/U03及resource-scheduling设计/计划。人员、设备、场地档案与能力标签、本人不可用、原子多资源预约、周历/清单、任务关联、改期/取消/历史已接真实API与PostgreSQL。资源只属于本团队；owner/admin管理，非只读成员仅管理本人不可用，viewer只读。半开区间允许首尾相接，不把预约或取消计入任务完成/验收。
- 实施前API缺端点、UI缺入口的RED证据见独立报告。父级初17PG通过62.68秒；最终修复后完整专项31通过119.38秒、1项既有Starlette/httpx依赖告警、0失败/跳过，XML为`apps/api/.pytest_cache/resource-scheduling-parent-closure.xml`。覆盖角色/跨方、并发和整单回滚、时区/交期、资格变化、锁后降权、原请求重放、审计回滚及迁移边界。实施者相关旧链147通过有重叠，不相加成全API。
- public0018已实际升级，升级前备份`.runtime/backups/pre-0018-20261101-214416/public.dump`目录可读，3,246媒体文件/525,991,985字节逐文件摘要已核验。仅重启verified9002，保留9001、原3000/8000和数据库。0018升级体冻结摘要`EACA17804B47DBF3531614473162F6B9051E7CB2567DAB6616EFCCBC24D0F462`，0015至0017未修改。
- 独立初审发现3项P2：已选失效人员无法移除、结束在次日零点的合法预约被误判逾期、资源409后基线版本不变导致永久冲突。先用实际组件/模拟HTTP复现，再修复；新增真实业务用例验证真实降级后同预约替换、项目/任务两种零点边界、两管理员并发v1至v2显式核对后v3保留输入保存。P3混合事件排序也已修正。100次历史上限预留最后一次给取消：最多99次改期后仍可取消释放占用，既有DDL不变。独立最终源码/内存/实际截图复核关闭全部上述问题，范围内无未解决确认P1/P2，不等于整个平台审计通过。
- 最新真实浏览器6项通过21.1秒，包含三资源冲突/相接/改期释放/取消释放/本人不可用/跨团队404/只读入口/任务计量不变，以及界面创建确认和3项真实修复回归。第一批5通过、1项测试准备失败，原因是测试把User.id用于要求Membership.id的旧成员接口；已读取真实schema/route后正确查询成员关系，并保留角色确实降级的断言，产品接口未改。第一次改期确认回包挂起的测试也保留显式确认和实际DB未写/已写断言，不用被模态aria-hidden影响的背景角色locator替代。
- 前端实施者专属44项React/模拟HTTP测试通过35.8秒，Node5通过；这些不作为真实PG证据。1920/1440/1024/390宽度实际日历、确认和历史截图横溢0，新增资源并发核对面板四宽也验证文档/对话框横溢0并经独立图像审阅。真实图位于`.runtime/roles/resource-scheduling-{real,confirm-real,history-real}-*.png`，组件核对图位于`.runtime/resource-scheduling-ui-round1-final/`。
- 父级最终真实API初始化harness：Node230通过、0失败/跳过；外层pytest1通过37.18秒，见`.runtime/resource-scheduling-node-closure.log`及对应XML。独立production build和types通过41份traces、私有文件违规0，输出`.next-build`，运行中`.next-preview`未覆盖；没有新增依赖。
- 第一批完整423浏览器：421通过、1失败、1既有fixture条件跳过、13.2分钟。失败为旧制作测试的“我的项目”同名链接由一个变为侧栏及子导航两个，strict locator在点击前中止；限定侧栏aria-label后原有未保存草稿、返回/工作区/退出拦截及服务失败保留断言均保留，定向1通过8.5秒。修复后最终439浏览器正在执行，不能提前称整批通过。
- 原六表全行JSONB指纹在统一Asia/Shanghai会话时区后全部与历史基线一致，条数10/11/6/18/14/3；原工作区team_resources/resource_bookings/resource_unavailability均0。一次只读核对用新Database默认UTC，JSON中的timestamptz文本编码改变导致hash不同；分别在UTC及Asia/Shanghai复算，后者全部匹配，未修改任何数据。以后复核必须固定与基线相同的时区；不能只比较聚合公式却忽略会话编码。
- 唯一功能说明31、角色22、基础合同及台账已同步。按用户最新要求本包结束后停止，不启动M；角色总体0/4、0/4、0/1保留，未改报告/PPT/任务书/Linear。最终整批回归、健康和只读原数据收口结果待末尾补记。
- 最终439项整批浏览器已结束：437通过、1项旧素材库图片就绪测试失败、1项既有配置条件跳过、11.9分钟，原日志`.runtime/resource-scheduling-closure-browser.log`保留。该旧用例在按钮出现后立即读取complete/naturalWidth，未等待受保护图片解码；本轮未改素材库实现。通过挂起实际图片内容响应，在图片按钮可见时原断言确定失败，证据目录`.runtime/resource-scheduling-image-wait-red`。仅修测试：挂起时明确断言尚未解码，释放真实响应后轮询原complete且naturalWidth>0条件，然后执行原收藏/刷新持久化/原图下载/取消收藏断言；不加固定sleep、不移除图片有效性检查。连续3次通过、1.6分钟，目录`.runtime/resource-scheduling-image-wait-green`。此后未再跑整批439，不将437加定向重复次数冒充一次全绿批次；产品源码从整批前已冻结，R完整发布验收仍未完成。
- 最后只读核对成功：public0018、迁移冻结摘要一致，统一Asia/Shanghai后原六表全行指纹及条数全部保持；原工作区资源/预约/不可用均0，按实际creator_workspace_id和project_id模型关联核对原项目详情页文档/成品均0。核对中曾将无workspace_id的私有文档表当作通用表查询而报错，读取实际模型后改为通过brand_projects关联，未写数据；最终核对命令完整exit0。9001/login、9002/health/ready均200。
- 独立范围复核已结束、三位实施/审查工作者已关闭，父级所有测试进程有最终退出结果；本机预览保持运行。L按本方登记排期的设计范围交付，工作停止于此，不启动M、不宣称全部角色或公网部署完成。

## 总规划K：正式版本区域与区块反馈（2026-11-01，已交付本包）

- 原K/U04及角色矩阵的“批注、提出意见”落实到具体正式submission；图片资源使用由本版关联复合键派生的UUIDv5，详情页目标使用冻结block ID。双方非只读可提出意见，对方标记处理，提出方解决/重开；任务/项目/批注版本和锁后成员重新校验，反馈不更改审核结论或验收数量。新正式版本不继承旧版批注。没有添加假视频时间点或私有草稿授权。
- 设计初稿假定BrandSubmissionMedia有独立id，读取实际模型后发现只有复合主键；已裁决和同步spec：`uuid5(NAMESPACE_URL, 'urn:bcp:submission-resource:{formal.id}:{link.media_id}')`，仅在本版已授权关联中解析。0017只新增反馈表，不给旧表补假字段。此修正及验证开销保留在台账，不把无依据设计算成既有模型。
- 实施者真实PG缺端点/表RED后实现。父级首次专项46通过、118.64秒；最终独立完整专项50通过、1项既有Starlette/httpx警告、163.04秒，XML为`apps/api/.pytest_cache/submission-feedback-parent-final.xml`。实施者另报相邻交付链175通过及旧迁移14通过，部分与专项重叠不相加为全API。覆盖八角色、同版目标/跨单/旧版、有限坐标/界限、500/50上限、幂等并发、锁后移除/降级、审核与反馈竞争、图片字节及artifact摘要、审计回滚与空/有损降级。
- 备份`.runtime/backups/pre-0017-20261101-202903/public.dump`目录校验成功；2,955媒体文件/470,209,749字节逐文件SHA256一致。升级前public0016及原六表全行指纹匹配已核实基线。已实际升级0017_submission_feedback，仅重启verified9002，保留9001/3000/8000/数据库；0017冻结SHA256为381710791B187CA19C5B5EF1F84F62C6E65EF58BE32F8CA767B63F8DCA166D76，0015/0016升级体未改。
- 父级真浏览器先失败于缺“批注与处理”入口，5秒明确RED，不是schema503。实现后4条真业务通过21.5秒：品牌成员可提意见但不可验收；图像区域跨方处理/解决/重开、真实图片/只读403、退回与v2旧版锁定/新版为空/旧目标404；详情页冻结区块与图片目标、品牌私有页404；实际图片解码、鼠标按真实contain矩形框选、百分比键盘、取消0写、UI确认/跨方处理、自动摘要刷新后立即正式退回，数量仍0。
- 真图`.runtime/roles/submission-feedback-{brand-real,creator-real,page-real,region-real}-{1920,1440,1024,390}.png`整页横溢0；region-detail-390/1440为清晰局部。元素截图可能捕获不聚焦的屏外skip-link，补拍仅对截图隐藏该本应不可见元素，不改产品CSS/焦点功能或业务断言。专属77项React/模拟HTTP和3项几何Node通过，不能当作PG或真图片证据。类型已换真实生成schema别名。
- 独立审查1项P2：成功写反馈触发后台任务摘要GET；GET失败会卸载当前任务/批注面板，丢下一条输入或结果未知的请求UUID。父级补真实故障：第二条POST实际提交、挂起其回包，再让前一摘要GET503。原角色locator因Radix模态隐藏背景产生额外定位假失败；改为检查实际DOM和值后，用旧模式明确RED、opt-in保留模式GREEN，最后恢复修复。仅本项目任务列表启用useAll的同path网络/5xx临时数据保留；401/403/404清数据，旧审阅禁用，本版反馈保留独立状态。其他调用默认行为不变，opt-in请求在401广播前检查生命周期。
- 修后影响浏览器36项通过37.3秒（31旧成品契约、5真业务，含已提交回包未知的同UUID/body取回不重复新增）；完整389项回归正在运行。上一次完整388项为386通过、1既有条件跳过、1旧测试定位失败：成功状态和刷新状态同时存在，使宽泛getByRole(status)严格匹配两项；只收窄到真实成功文案，保留全部请求内容/取消/数量断言，没有改业务逻辑或跳过失败。
- 真实API初始化Node首次220项219通过1失败，旧本地原子保存临时文件归属保护遇到未预期删除。侧车仅修改`scripts/dev-role-demo.mjs`及对应测试：确定性构造64位dev/ino转换Number碰撞，原实现误删外来临时文件RED；改BigInt stat/lstat与mtimeNs，保留所有链接/路径/文件保护。不能从旧失败日志未记录的身份值证明那一次碰撞的精确文件对。专属24通过；最终真实API/PG harness Node223通过0失败/跳过，外层pytest1通过32.58秒。未读取/修改原私有角色配置，未知身份不靠时间猜测。
- 最后隔离production build/types通过40traces/private0，未覆盖live.next-preview。完整回归、独立精确复核与最终原数据/健康核对尚待收口；不据本包声称完整K、视频、资源经营、生产容量或全角色完成。功能说明30、角色基准21、合同已同步实际边界。
- 最终收口：完整389项浏览器388通过、1项既有fixture条件跳过、0失败、9.1分钟，日志`.runtime/submission-feedback-final-rerun.log`。截图清理后单独实际鼠标/键盘/UI处理链再通过1项8.9秒，仅截图隐藏不聚焦屏外skip-link，无产品样式变化。独立精确复核关闭P2，并对原子保存侧车源码/24项沙箱测试复核，无范围内未解决确认P1/P2。实际原工作区六表完整行指纹和条数均与0016已核实基线一致，原反馈0，public0017及9001/login、9002/health/ready均确认正常。继续原L资源排期；原K视频时间点/取消争议仍明确保留，未充作完成。

## 总规划K：详情页成品正式交付（2026-11-01，已交付本包）

- 独立typed artifact接入原正式submission/镜像任务/审阅/计量/双方收尾；每份固定1套，角色、当前来源与四计数锁后校验。正式图片副本和交付资源关联，导出不读取后来私有源；旧图片提交仍非空，不能借artifact任意字段绕过。没有把本包称为完整K、视频或RAG。
- 实施者缺submit端点及capability真实PG RED后实现0016；首15项通过后扩展。主线程独立跑artifact专项50通过、1项既有Starlette/httpx警告、128.23秒。实施者最新专项50通过；五文件兼容批次251通过1失败，失败是旧J迁移测试仍断言head0015，保留原断言结构并更新期望0016/完整降级回滚后，定向迁移1通过38未选。五文件批次未完整重跑，不标成252全通过或全API通过。
- 实际升级前`.runtime/backups/pre-0016-20261101-193546/public.dump`目录校验成功，2,821媒体文件/443,652,604字节逐文件SHA256一致；原六表升级前全行指纹匹配。随后实际public0016，仅重启verified9002。迁移SHA256为47790EBD8CE01C50EB7D9225DEA8ADDB0872779C127632D5FEAE8DADC5393865，应用后冻结，0015未改。
- 第一次parent真业务尝试在增量模型已被热重载但public尚为0015时创建任务503，不作为缺功能RED或成功证据。实际升级后两条真业务用例通过11.9秒；补清晰区域截图及真实图片解码断言后再跑2通过13.3秒。覆盖选保存版本、成员不可正式提交、取消0写、经理确认、品牌安全预览/实际ZIP资源哈希、退回、新保存版及原版不变、同键重放不增加正式记录、两任务各1套验收、创作者收尾/品牌归档、归档后双方历史下载及品牌私有页404。
- 实际图`.runtime/roles/page-artifact-{submit-real,brand-real,creator-real}-{1920,1440,1024,390}.png`整页横溢0；另提供brand-detail-390/1440实际成品区域图，真图片complete/naturalWidth>0，避免长整页缩略造成看不清。实际下载包`.runtime/page-artifact-exports/*.zip`用Python独立检查无重复/穿越、必需index和每张真实图长度/SHA256，未执行恶意script文本。独立实图/文件审查见专属review，不把HTTP一像素fixture当真图。
- 前端专属31项真实React/模拟HTTP契约和J旧58项通过，Node新旧7项通过；不冒充PG。确认原URL/body、未知重试、dirty、角色、source/四计数、409刷新保留阻断、卸载/换账号迟到200/401及下载bytes覆盖。实际OpenAPI重新生成，类型别名已移除并行开发fallback。主线程真实API/PG初始化harness运行Node217通过0失败/跳过，外层pytest1通过24.00秒。隔离production build/types通过40traces/private0，未覆盖live.next-preview。
- 完整浏览器307项：306通过、1项既有fixture条件跳过、0失败、8.0分钟；终端及`.runtime/page-artifact-final-browser.log`保留。之后独立审查确认一个P2：异常发生在COMMIT回包内部时，SQLAlchemy本地in_transaction不能证明服务端未提交，原清理可能误删已提交副本。已有“finish正常返回后丢响应”测试不能覆盖它；已交回后端补真实PG故障注入及权威归属核对，未因完整浏览器通过就关闭该问题。
- 升级后原有列全值/条数10/11/6/18/14/3仍匹配。brand_submissions因新增artifact_id:null导致全行JSON形状改变：只去掉新列对照升级前原列指纹，并独立检查14条原记录新列全NULL；无原列排除。新0016完整行指纹3169749b8c5ae9480f0ec18864cc6245，原工作区artifact为0，其余五表直接完整行匹配。9001/login、9002/health/ready均200。收口仍需P2修复/独立复核及影响测试；完整角色计数不变。
- P2修复后主线程独立完整专项57通过、2项既有依赖告警、139.17秒。新增真实PG故障在DBAPI do_commit内部先执行实际COMMIT再抛OperationalError，保留SQLAlchemy本地事务存在，分别测权威读取可用/不可用；两端图片/ZIP及相同请求重放仍可用。另覆盖实际项目锁等待完成后的归属读取、锁超时、提交前故障且归属未知。修复先回滚本地，再用独立READ COMMITTED事务、2秒锁/3秒语句超时及同项目行锁屏障，核实每个新文件的Media/artifact归属；无法核实时保留文件且不投放破坏性清理队列。未知结果可能留下需后续核对的私有文件，不宣称完整自动对账已实现。
- 修复后真实双端+旧图片4项通过33.2秒，最后类型检查通过；原六表按已核实0016完整行基线再次全部匹配、原artifact0、健康均200。完整307浏览器批次发生于该窄后端清理修复之前，未伪称修后又全跑；修后证据为57专项PG和4真实影响路径，独立精确复核见review。最终服务SHA256为1B6630484C5812D1BF498122D3823D595D9B54328FEC58B37F6DBC10FC3EF5F2，迁移冻结摘要未变。
- 独立最终复核关闭该P2：实际检查7张截图、2个ZIP、精确补偿协议及冻结摘要，并只读核对父级57项XML。范围内无未解决确认P1/P2；不代表全API、全部K或完整角色验收。功能说明29、角色基准20、合同和台账同步，继续原K的版本区域/区块反馈。

## 总规划J：任务内详情页制作与离线导出（2026-11-01）

- 范围固定为原J的私有task-bound四类区块、草稿、不可变保存版本、预览/历史比较/载入、HTML和ZIP导出。现有detail_page类型的图片证明不冒充HTML成品，保存/导出不改任务状态或验收套数；实际K artifact正式提交另行接入。角色沿生产任务：owner/admin管理，member仅当前本人可编辑任务，viewer/其他成员保留团队只读，不给品牌读私稿授权。
- 升级前原六表全行指纹与I收口一致，public0014。备份`.runtime/backups/pre-0015-20261101-183907/public.dump`目录校验成功，2,598图片文件/404,029,461字节逐文件SHA256一致。实施者专项绿色且0015冻结后，已实际升级0015_detail_pages并仅重启verified9002，其他服务保留；迁移摘要F4723ACCB3C108E76B99E915EA81C62A42E0CFABE6F20603874BDE22D63A5503。最终原数据核验待收口。
- 后端真实缺端点RED1失败后实现；重复nosniff头、已归档错误码和重复图片data URL放大分别有测试暴露并修正。实施者最终专项39通过（38项真实PG、1项exporter预渲染单测），旧creative/production/milestones/security/integration五文件完整179通过，额外精确迁移10通过，集合重叠不累加为全API。主线程独立复跑39通过、94.81秒。覆盖doc/task/project/source版本、锁后移除/降级/转交、四brand角色拒读、同键并发/结果丢失、审计回滚、图片授权/实际SHA256/缺图/等长篡改、manifest篡改/上限/空及有损迁移。24MiB边界用真实隔离上传后填充字节校验存储/打包边界，不伪称大包浏览器解码。
- 前端Node6通过、真实React/模拟HTTP契约58通过、全Web TS通过，非PG集成。先缺module/entry RED再实现；首轮19/21暴露字段/region标签重名及下载测试混淆API版本UUID与blob文件名，稳定aria标签并分别核对请求UUID和文件名，保留断言。另有数组伪装discriminator的Node RED及过期账号401触发当前退出的浏览器RED，修严格kind检查和本模块request生命周期后通过；未声称全平台共享请求器已全部整改。三版本单调、读写迟到、未知snapshot固定请求重试、source变化/失效图片、只读、上传后引用待保存、409禁盲重试及离页/键盘覆盖见`.runtime/detail-page-ui-report.md`。使用生成schema别名，新增无运行依赖。
- parent导航先17通过2失败，精确放行creator projects/{pid}/pages/{tid}后19通过；brand和任意额外尾路径不放行。原任务入口浏览器先缺link RED。真实业务3项在实际0015后全部通过（16.7秒）：四区块编辑/保存取消0写/刷新/图选择/预览/历史比较/载入仅本地/再次保存/只读download；同请求取回同快照；旧历史不被新稿覆盖；原task仍todo、验收0；品牌私有访问404。
- 实际导出：选当前合作共享reference.jpg和本项目production.jpg两张真实图片，下载老snapshot的HTML/ZIP到`.runtime/detail-page-exports/verified-*`。独立Python zipfile检查条目无路径穿越/重复、必需文件/JSON，逐图片核对长度与SHA256，再解压。新无登录BrowserContext由临时loopback静态HTTP打开index.html及standalone.html：两图complete且naturalWidth>0，所有网络只在离线包/data URL内，无app/API，恶意img/onerror文字保持普通文本，script节点0且测试变量未执行。1440/390实图横溢0。临时HTTP进程已在finally关闭，生成离线包留作证据。
- 实际工作台四尺寸图`.runtime/roles/detail-page-{editor-real,compare-real}-{1920,1440,1024,390}.png`测整页横溢0。独立源码检查无已确认P1/P2；另检查10张实际工作台/比较/离线图及一份离线包，未发现范围内P1/P2。审查只读报告`.runtime/detail-page-review.md`明确区分内存边界检查、真实图和父级运行证据，没有把占位图算实际图片。
- 最终真实API初始化harness Node216通过0失败/跳过，外层pytest1通过28.97秒；隔离生产build通过40traces/private0、类型通过。输出.next-build，运行中.next-preview未覆盖。
- 首次完整274浏览器：272通过、1失败、1既有私有fixture条件跳过，7.8分钟。失败为旧套餐咨询用例用中间“核对需求创建结果”标题当完成信号，过早读取空items。保留业务源码和所有原金额/版本/权限/邀请断言；新增人为挂起POST使相同undefined确定重现RED，再断言中间列表仍0、释放后等待实际成功响应与服务咨询URL再核对结果。定向repeat-each3均通过，11.5秒，无任意sleep、不以重试隐藏竞态。最终完整重跑已结束，`.runtime/detail-page-final-rerun/.last-run.json`记录status=passed、failedTests=[]；终端末尾汇总在上下文截断后未保留，因此不另编造该次精确耗时和通过/跳过数量。
- 收口再次实际核对public head0015、原六表完整行指纹及10/11/6/18/14/3条数全部匹配，原工作区详情页文档0；9001/login、9002/health/ready均200。J交付范围至私有编辑与导出，后续正式成品提交由K接入。
- 功能说明28、角色基准19、模块合同已同步；未修改报告/PPT/任务书/Linear、Git或原业务记录。后续K成品交付、全API及生产容量不因本包完成而宣称已验收，完整角色计数保持0/4、0/4、0/1。

## 总规划I：创意策划、脚本与分镜（2026-11-01）

- 按用户持续执行指令读取原规划I/D05和角色矩阵，固定设计/实施计划为`docs/superpowers/{specs,plans}/2026-11-01-creative-planning*`。新增正式合作项目独立策划页、创作者私有草稿、脚本/分镜排序及当前共享图、不可变正式快照、品牌审核、确认条目关联本方现有任务；不新增视频剪辑、AI、任务状态机、商业条款或图片验收规则。
- 实际备份`.runtime/backups/pre-0014-20261101-180539/public.dump`并校验目录，媒体2,491文件/385,439,005字节逐文件SHA256一致。升级前public为0013，原工作区六表全行指纹与H收口相同。已实际升级0014_creative_planning，只重载核实属于本项目的9002，保留9001及3000/8000和数据库。最终指纹核验在本节末记录，不据测试夹具声称原数据未变。
- 后端先真实PG GET404 RED，再初期24通过、扩展35通过；两条扩展失败为任务fixture缺deliverable_id及另一个单未共享所选图片，修fixture而不松权限。原`copy`字段产生Pydantic继承重名告警，内部改copy_text别名并显式按alias保存，JSON仍是copy，不留下新告警。主线程独立复跑专项35通过、97.57秒；实施者最终相关回归235通过、0错误/跳过（包含该35），505.19秒，不是API全量。覆盖八种端内角色、锁后移除/降级、源/版本、限额、不可变历史、提交并发幂等、审计事务回滚、结果已提交但响应丢失、任务关联同单同方及迁移有损拒绝。已有Starlette/httpx及Pydantic alias依赖提示保留。
- UI先Node5缺模块失败、缺入口失败，再实现。初次全UI15/20因标签精确定位失败，增加稳定aria-label后完整40通过；当前41项包含后述单一P2回归。HTTP契约是实际React/模拟HTTP，不冒充PG集成。真实schema已从实际OpenAPI导出并生成TS，UI仅用schema别名。
- 父级入口导航17项先15通过/2失败，精确放行两端projects/{id}/creative后17通过；不放行任意嵌套路径。第一入口浏览器用例45秒超时并在teardown掩盖缺入口定位，第二次为入口增加5秒可见断言后明确缺“策划与分镜”链接RED。入口与真实两端完整链实现后3项通过（24.6秒）：草稿品牌不可读、成员不可提交、相同请求不重发版本、退改/重提/确认、历史内容和确认指针不被新草稿覆盖、正式关联原任务且验收量仍0；UI完整起草/保存取消0写/刷新恢复/负责人提交/品牌退改和确认/关联任务；两端原项目可达新页。
- 独立源码发现1项P2：较早POST响应晚于更新GET，可能把已确认UI退回待审。真实React定向先RED0/1，再共同accept同时拒绝任何较低project_version或plan.version；不覆盖权限、数据或草稿基线，仍保留原请求重放规则。定向1/1及最终全UI41/41通过。一次旧fixture在新版本后错误返回3/7旧计数，修为合法递增5/9并保留历史/全部断言，不降低生产单调门槛。独立关闭复核待本节末记录。
- 最后真实API/PG初始化harness：Node208通过、0失败/跳过，外层pytest1通过（22.65秒）；与单独Node集合重叠不累计成额外用例。最终独立生产构建通过，39份production traces私有文件违规0，输出.next-build未覆盖运行中.next-preview，类型检查通过，无新运行依赖。
- 实际业务截图：`.runtime/roles/creative-{draft-real,brand-review-real,editor-real,confirmed-real,task-link-real,review-pending-real,review-confirm-real}-{1920,1440,1024,390}.png`，四视口capture测document横向溢出0。独立先看9张实际图，无新增像素P1/P2，真实reference.jpg可见；首次task-link截图残留焦点skip-link浮层，改为本模块capture拍前blur/scrollTo(0,0)，并补真正pending审核与确认弹窗图，不把已确认图算待审表单。最终图复核待收口记录。
- 最终完整浏览器`WEB_BASE_URL=http://127.0.0.1:9001 npx playwright test --workers=1 --output .runtime/creative-final-browser`：213项中212通过、1既有私有fixture条件跳过、0失败，7.0分钟，含新单调回归及全部真实链。独立评审按原根因关闭P2，另复核待审1024/确认弹窗390/任务关联390三图，焦点遮挡消除，无新增范围内P1/P2。原六表全行指纹及10/11/6/18/14/3数量逐一匹配，原工作区creative_plans为0，public head0014确认；9001/login与9002/health/ready均200。
- I五阶段按证据完成；功能说明27、角色基准18、模块合同和台账同步。完整目标仍品牌0/4、创作者0/4、平台0/1。仅正式平台合作单提供此工具；内部代录单没有虚假第二方确认。未改学校报告/PPT/任务书/Linear、原业务或Git提交。后续按原规划进入J结构化详情页制作，不把报价文本、保存版本或导出冒充正式HTML成品验收。

## 总规划H：本方里程碑与任务看板（2026-11-01）

- 范围：保留原任务、交付、正式提交、审阅和收尾状态机，增加本方准备/验收阶段、五列看板、搜索筛选及受控普通进度移动。外部品牌只读正式共享任务，不读取创作者私有阶段。任务依赖、自动调度、跨方阶段共享和完整H验收不在本包完成。
- 实际备份：`.runtime/backups/pre-0013-20261101-171041/public.dump`经pg_restore目录校验；媒体2,285文件、351,175,627字节逐文件SHA256一致。随后public实际升级`0013_project_milestones`并仅重启已核实项目9002。原9001/3000/8000/数据库保留。原工作区简报10、报价11、项目6、任务18、提交14、内部变更3，全行指纹相同，原工作区阶段0。指纹算法为`md5(coalesce(string_agg(to_jsonb(t)::text,'' ORDER BY id),''))`；一次后核验误用jsonb_agg得到不同编码的哈希，改回原算法六项逐一匹配，未据不同算法宣称数据变化。
- 后端TDD先观察两路径404、扩展缺实现失败，再实现。来源核对、上海日界、创建幂等和缩短交期后的取消/重开分别先RED再GREEN。实施者最终真实PG150通过（里程碑60、安全28、持久化文本55、精确迁移7），最终旧核心129通过；主线程独立执行里程碑专项60通过、161.55秒。测试使用随机schema并清理，不用SQLite；这些集合重叠，不相加称为全量API。实施者早期374旧链回归在最后幂等加固之前完成，最终覆盖界限在`.runtime/project-execution-backend-report.md`。上游Starlette/httpx弃用及既有Pydantic别名警告保留。
- 数据契约：重新导出实际OpenAPI并生成TS，前端Milestone使用生成schema别名。创建携带作用域请求UUID，锁后同键同内容取回原记录，异内容409；PATCH不接受request_id。准备确认不改任务或验收量，验收型检查实际选中交付量、来源、当前权限及版本；关闭只读、有新数据时拒绝有损降级。
- 新真实浏览器业务4项通过（17.4秒）：双方阶段隔离；创作者成员本人进度/草稿离开保护、正式提交后品牌真实验收使阶段可完成；品牌准备确认不改数量、重开历史；拖动及选择需确认、取消0写、409不覆盖他人文本、只读和伪造写被拒绝。独立构造账号/数据，非原工作区操作。新建/编辑/状态等27项UI契约用例使用模拟HTTP，并非PG验收的替代。
- 初次完整浏览器169项为168通过、1条件跳过、0失败（6.7分钟）。条件跳过是本机已有私有角色fixture时的“无配置”负例，不移动私有文件来制造环境。随后共享资源时序修复后完整重跑结果在本节末登记，不能用初次结果冒充最后版本。
- 独立源码审查4项P2：执行GET乱序/与原GET交叉覆盖及过时失败、摘要不随项目修订刷新、创作者打开任务丢query/hash、搜索漏负责人/阶段。修复包含本项目资源opt-in版本单调、replace取消旧读取生命周期、旧scope/卸载拒绝迟到replace、当前请求错误守卫；摘要按项目版本失效、统一深链接函数和联合文本匹配。主线程实际观察actual-hook17项中10通过/7失败，修复后17通过；领域8项通过，其中isCurrent先RED后GREEN。未靠修改断言关闭问题。
- 最后真实PG/API初始化harness：Node201通过、0失败、0跳过，外层pytest1通过（26.02秒）。命令：`python -m pytest apps/api/tests/test_dev_role_demo.py -q -s -o pythonpath=apps/api --tb=short`，由项目venv与本地环境运行。该harness与独立Node测试有重叠，不作为另一套独立测试数累计。
- 四场景各1920×1080、1440×900、1024×768、390×844视口，capture在截图前测document横向溢出0；全页截图高于视口属正常。证据`.runtime/roles/{project-task-board,project-milestones-real,creator-task-board-real,creator-milestones-real}-{1920,1440,1024,390}.png`。独立逐张检查16张，无新增视觉P1/P2；主线程另查看品牌1440和创作者390实际图。看板窄屏局部横向滚动，不把局部裁切当整页溢出；未宣称触屏原生拖拽穷尽测试。
- 最终类型检查和隔离生产构建通过：`BCP_ISOLATED_PREVIEW=1 API_BASE_URL=http://127.0.0.1:9002 npm run build --workspace apps/web`，输出`.next-build`而不覆盖运行中`.next-preview`；38份production traces、私有文件违规0。没有新增运行依赖、提交Git或改报告/PPT/任务书/Linear。
- 最终共享hook修复后完整浏览器重跑：`WEB_BASE_URL=http://127.0.0.1:9001 npx playwright test --workers=1 --output .runtime/project-execution-final-browser`，169项中168通过、1同上条件跳过、0失败，6.1分钟。未用子集重跑代替最后全套。独立复核确认首轮R1-R4均关闭，实际重跑25项hook/domain及两端原函数内存探针、严格TS检查；限定范围无未关闭P1/P2，报告`.runtime/project-execution-review.md`。本机9002`/health/ready`及9001`/login`均200。
- 五项实施任务已按实际证据验收，功能说明第26节、角色进度第17节、模块合同、实施台账已同步。整体角色仍品牌0/4、创作者0/4、平台0/1；阶段完成不等于项目收尾或整个H完成。完整API、生产容量、部署/恢复全链、任务依赖及长时间并发并未在本包全部验收。原报告/PPT/任务书/Linear和原业务数据未修改。

## 总规划续做：公开作品、套餐与需求申请（2026-11-01）

- 范围：原F/G的获客入口切片。创作者作品/套餐/可选项及单独上传的展示图片、匿名发现与详情、套餐转私有需求和咨询、公开需求及私有申请、双方负责人显式邀请；后续报价/确认/多单分配/制作沿用旧链。不是全部F/G完成，不包含真实收费、外部推送、RAG、审核运营或专业音视频上传。绑定设计和计划为`docs/superpowers/{specs,plans}/2026-11-01-marketplace*`。
- 数据保护：实际备份`.runtime/backups/pre-0012-20261101-053019/public.dump`并检查pg_restore目录；媒体SHA256逐文件核对1,881文件、284,780,168字节。public实际迁移到`0012_marketplace`，只重启核实属于项目的9002，不停止9001、3000、8000或数据库。原工作区六表完整JSONB行聚合指纹及数量前后相同：简报10、报价11、项目6、任务18、提交14、内部变更3；不排除任何列。原工作区公开条目0，不自动发布旧素材。
- 后端：实施者最终44项marketplace专项通过，关联287项通过；主线程独立执行marketplace、原合作并发、双方变更及元数据往返等103项通过（184.85秒）。覆盖空库迁移/有损降级保护、匿名/跨团队/角色授权、公开快照与旧图片失效、结构化需求版本、下架/重发、金额、申请/咨询幂等及并发、邀请同事务与原数量未预占。子集重叠，不相加宣称全API套件；本轮未重跑约20分钟的全部API测试。Starlette/httpx弃用及Pydantic别名警告保留。
- 契约：OpenAPI实际重新导出、前端类型重新生成，使用生成schema别名，不用any补字段。最终真实PG/API初始化harness通过：Node169项通过、0失败、0跳过，外层pytest1通过（17.90秒）。3项新增待核对请求/错误分类/公开快照单测先缺模块RED再GREEN；现有角色/导航/私有调试凭据防护保留。
- 独立评审及修复：发现4项P2，分别为结果不明后改变幂等请求体、需求列表混用公开和草稿字段、邀请409后盲重试、批量上传在卸载后继续。浏览器与单元回归先复现再修：持久原请求编号/内容、公开快照单独展示、冲突后刷新并重新确认、请求作用域abort及active双守卫。abort不代表后台回滚已发送请求。
- 咨询恢复：真实API先提交成功再由浏览器路由模拟503；确认原要求不可编辑，刷新后服务下架，仍以完全相同body/request_id取回原记录，总咨询数1。401/403/404、408/429、网络/5xx及同键异体冲突不当作明确失败。sessionStorage按账号/工作区/服务隔离，不存认证凭据，不保证跨标签页/清除站点数据后的恢复；存储不可用时阻止新建。
- 版本恢复：真实邀请409后确认按钮停用，取消重读记录与需求，申请还重读公开条目，核对后显式再确认；不自动POST。服务换版后的旧咨询始终保留旧快照。额外复现两个旧咨询交替处理时单条recheck覆盖失效判断的RED，改为按咨询ID保留已确认版本不匹配；最终7项真实业务用例通过（14.1秒），包括两条旧咨询均禁邀、无合作生成，以及不改需求版本的冲突恢复可再次确认。
- 浏览器：上次137项整套为136通过/1条件跳过；扩大到138项的最后整套执行为137通过/1条件跳过、0失败（4.9分钟）。条件跳过是已有私有fixture时的无配置负向用例，不移动凭据制造覆盖。整套收集发生在最后双咨询变体补测前，因此不将它声称为冻结最终源码后的全量验收；最后UI修补另经上述7项当前版本复测。12项创作者组件浏览器合同夹具也在整套中通过，含4项fetch故意忽略abort的卸载测试；这些不是PG业务验证。
- 中间失败保留：最初整套出现咨询ready状态误显示草稿，修为读取完整简报状态并保留断言；后一次整套暴露旧图片测试只等visible未等解码，以及旧页面route.fetch未排空即关context。分别改为轮询naturalWidth和unrouteAll(wait)再关闭，原权限/交付断言未减，18项旧owner/cooperation回归连续3轮通过。独立品牌卡片/409测试先2失败，修后3通过；一次定位碰到Next route announcer，缩到业务错误而不是放宽断言。
- 运行异常：单独并行启动的两用例source复测中，第1项通过，第2项尚未执行即worker原生退出code3221226505（0毫秒），原因未确认，不算业务通过。随后完整138项执行无同类错误，最终7项单独复测全部通过；不隐去该次失败，也不猜测权限或业务原因。
- 视觉：真实上传、作品发布、品牌公开需求、咨询及申请均拍1920/1440/1024/390尺寸，文档横向溢出0。发现页截图先前抓到加载态/视口外懒加载，改为等列表和全部图片naturalWidth>0并归顶后重拍，不用空白截图冒充完成。独立评审实际打开桌面/手机及创作者编辑、选项、确认截图。验收公开条目来源为新建测试账号/工作区；构造素材不作真实客户案例，不批量重置既有数据。
- 工程：最后源码生产构建和TypeScript通过，38份production traces检查、私有文件引入0。Web9001公开发现和API9002 readiness实际200。唯一功能说明第25节、角色矩阵第16节、实现台账与计划同步维护；品牌0/4、创作者0/4、平台0/1仍按完整目标计数，不把本轮入口交付冒充全角色结束。
- 最终独立复核：再次读取ConsultationRequest、逐条来源失效Set、冲突刷新与批量请求存活守卫，未发现剩余业务级P1/P2，源码审查关闭。更新后内容态桌面/手机截图已实看；最后全部图片解码后的重拍及7项执行结果由主线程核对，独立审查不冒充执行了这些测试。

## 总规划续做：总体项目、多合作单与计划汇总（2026-10-31）

- 范围：依据原G/H/E和已批准multi-cooperation设计，新增本方总体项目、报价承接数量、不可变初始分配、独立合作单执行及计划汇总。保留全部旧执行URL、编号和快照，不新增公开市场、支付、重分配、专业编辑或RAG假入口。本节优先于下面较早阶段的“一简报一项目”限制，但不抹去历史验证。
- 数据保护：`scripts/backup-before-0011.ps1`按public schema备份，并用pg_restore目录检查；媒体副本核对1,598文件、237,627,900字节。备份位于`.runtime/backups/pre-0011-20261031-224343`。public实际升级到`0011_multi_cooperation`；只重启核实属于本项目的9002，未停止9001、3000、8000或数据库。原工作区六表前后记录数一致：简报10、报价11、项目6、任务18、提交14、内部变更3；去除engagement_id/demand_version/quantity三个键的JSONB聚合指纹均相同。此比较不覆盖被排除的quantity键，也不是全库逐字段证明。
- 迁移与旧数据：逐旧简报建立独立总体项目，不猜历史归组。初始交付来源不明确时保留数量占用、标记未核对、已验收0，不据此声称历史没有交付。数据库触发器禁止改写/删除分配记录；多单、部分量、独立分组及不可重构元数据会阻止有损降级。独立评审发现“一组一需求但标题/说明自填”可在降级丢失，先在真实PG复现4失败再补守卫，并保留可重构正例。实际升级后仅补0011的downgrade保护，upgrade及既有0010的哈希不变，无新schema迁移。
- 后端证据：实施者首批461项为453通过/8条旧约束断言失败，随后保留原权限/并发/历史断言并调整精确字段集合、已变更的候选不撤销语义及Alembic head。相关192项复跑通过；主线程独立运行多单、原确认并发、双方变更、创作者制作共123项通过，之后新增降级保护的多单及迁移共33项通过。最后读模型补丁由实施者39项通过，包括34项多单、计划/105条日历精确契约和迁移；主线程再独立执行最终34项多单全部通过（70.44秒）。没有重跑约20分钟的完整API套件，不把这些重叠子集相加宣称全量。Starlette/httpx弃用及并发Pydantic别名警告仍保留。
- 前端契约：重新导出OpenAPI并生成TS类型。最终订单读模型含proposal_id直接外键；计划/日历含可空demand_quantity与demand_content_type，验收使用当前需求口径而非旧排期。类型检查通过；不使用类型断言掩盖缺字段。最后真实PG+API初始化harness运行Node158项全部通过、0跳过；先前直接npm测试14项因缺可选真实API环境跳过，已由harness覆盖。
- TDD与故障保留：先观察新domain模块不存在、新页面无创建按钮、路由分组缺失及错误翻译不明确，再实现修复。新建总体项目的品牌select曾用包裹label导致getByLabel精确定位包含选项文本，拆成稳定useId和显式htmlFor后，原测试不降级地通过。首轮完整浏览器113项为111通过/1失败/1条件跳过；失败为旧内部报价用例未填写新强制数量，补明确承接1张并保留整个旧闭环断言，单项通过后完整重跑为112通过/1条件跳过、0失败（3分48秒）。跳过为私有fixture已存在时的无配置负向用例，不移动私有凭据来制造覆盖。
- 末次独立评审另发现两处P2并先红后绿关闭：一是需求可在成交前从5张图片改成3篇图文，但计划错误用旧分母/单位；增加当前需求读字段，保留原计划，明确标注差异，并以真实提交/审核验证3/3篇。二是部分成交报价仍可编辑/再立项；按proposal_id定位已确认合作单，改为只读链接和回调守卫，不能按同名合作方推断；同名候选隔离的UI契约用例和真实2/5成交回归通过。独立复核重读API/类型/前端/回归并打开更新后移动端截图，无剩余可行动问题。
- 最终业务浏览器：新增4项真实API用例通过，覆盖2/3拆单与全部验收、总体项目创建取消/只读/同父新增需求、需求修改后的3篇单位、已成交报价控件收口。最终受影响27项全部通过（1分钟），含上述4项、6项隔离业务响应的UI契约测试以及计划与旧交付闭环；另18项双方变更/制作/旧闭环回归在前一轮通过。独立UI契约测试不冒充PG分配验证。最后两项修复后没有再跑扩大后的116项完整浏览器套件，不把之前112通过加局部27等同全量最终全绿。
- 视觉与构建：实际查看总体项目390/1440、报价、两单及内部2/5成交截图；1920×1080、1440×900、1024×768、390×844的截图横向溢出检查均0。未改营销风格、页面主导航数量或用右侧抽屉替代核心详情。最终production build与TypeScript通过，35份追踪文件，私有文件引用0；构建使用.next-build，不覆盖运行中的.next-preview。
- 文档与限制：唯一功能说明第24节、角色第15节、module04契约、实施台账及本包计划同步。原业务和固定演示合作未被测试推进，浏览器fixture都是新建的构造账号/资料，不是真实成交。全部目标角色仍品牌0/4、创作者0/4、平台0/1。未提交Git，未改报告、PPT或Linear；余项继续按原规划，不把本工作包称全G/H/E完成。

## 总规划续做：双方合作变更（2026-10-31）

- 授权与范围：用户要求以原完整进度规划为主线继续实施。已逐项对照A-S实际差距，记录在implementation-ledger；本轮交付K/U05中的双边变更，不把K剩余批注/取消/争议、G/H多合作单或整个平台计完成。下一工作包仅形成multi-cooperation设计，尚未改其关系或唯一约束。
- 实现：独立CooperationChange、两端共用完整变更页、提议前后差异、成员拟定/双方经理分别确认、拒绝及撤回、同事务生效、版本冲突及幂等确认。原内部变更和外部单方修改禁令保留。当前范围读生效约定，新增数量必须继续制作/验收，pending阻止收尾与归档。未增加付款、自动派单、缩减/删除义务或静默重开收尾。
- 数据保护：首次全库备份碰到测试临时schema并发删除而失败，未据此迁移；改为只备份正式public schema成功。可用备份`.runtime/backups/pre-0010-public-2026-10-31-c96d5530.dump`，3,374,620字节，pg_restore --list通过。public实际升级`0010_cooperation_changes`，旧0009未改。末次只读核对原工作区仍6项目、新双边变更0条；这是数量及无新变更核对，不宣称逐字段哈希证明。浏览器fixture均新建独立演示账号/工作区，不推进原用户或固定演示合作的业务状态。
- TDD与后端：新增端点/表的初始PG失败、ProjectOut.cooperation_id缺键失败均先被观察。首轮双边37项和关联125项由实施者通过。父线程全量API实际719通过、1失败（19分03秒），唯一失败是既有迁移往返精确表集合未登记cooperation_changes，已保留原表断言并新增该表。独立评审发现已验收任务旧计划日期错误阻止提前交期，先加12个状态/双任务表用例复现再改；只排除accepted/cancelled，不改内部项目旧规则。最终父线程运行迁移往返+双边49项+真实初始化harness共51项通过（2分14秒）；最后未再运行完整API套件，不把局部通过累加为一次全量全绿。保留Starlette/httpx弃用及既有并发生成Pydantic警告，不改依赖掩盖。
- 前端：生成OpenAPI和TypeScript契约；新页面直接使用BilateralChangeOut/Page生成类型。权限/金额/数量/导航/深链接和临时恢复用例先失败后通过。最终真实PG+API的Node harness为144项全部通过、0跳过。直接npm test曾126通过/14因缺真实API跳过，其后由真实harness覆盖，不将跳过当验证。
- 业务浏览器：新增4项最终全部通过（13.6秒）：双方独立确认前不改金额/数量，生效后原两图及新增一图真实上传/正式提交/验收，再验证pending变更阻止收尾、撤回后可收尾归档；成员只能提议、伪造确认403、只读无写入口；取消提议不发写；浏览器返回恢复、刷新、拒绝原因换行记录保留及跨页恢复。图片为构造占位，不代表真实交付。
- 全量浏览器与故障记录：第一次未显式设置WEB_BASE_URL，旧用例默认3000、新用例9001混跑，88通过/16失败/1跳过；该批不作为9001全量验收。切换正确9001后105项中103通过/1失败/1条件跳过，旧邀请测试误将允许的last-workspace偏好视为凭据存储，改为明确只准工作区偏好且不含密码/令牌，单项通过。再一批105项发现旧计划测试点击保存后未等待PATCH即GET，补等待真实持久响应，3次重复通过。最后106项整套为104通过/1失败/1条件跳过，失败为旧首页提醒测试先加载首页、再种数据、再刷新，首轮异步请求可能已消费当日一次提醒；改为先构造数据再首次进入，连续3次通过。以上最后测试修正后未再跑整套，不宣称106全绿；没有删除原功能/权限断言或用固定sleep掩盖竞态。条件跳过仍为已有私有fixture时不移动私有凭据的无配置负向用例。
- 独立评审：后端确认权限/锁序/事务/隐私/DDL，日期P2已复核关闭。前端原Back丢输入、拒绝原因换记录清空、屏幕阅读器缺前后标签均修；复核发现非法数量10000导致缓存整体丢失、跨页意见阻塞分页，再先红后绿修复，最终定向复核无残留P1/P2。缓存只保存标签页临时输入，按账号/工作区/合作隔离；128KiB总限，保留未完成或不合法的数值以便纠正，提交仍严格校验。
- 视觉与工程：1920/1440/1024/390尺寸截图和文档横向溢出0；独立评审实际打开品牌1440、创作者390及只读1024图，无确认遮挡/裁切问题。图片在`.runtime/roles/bilateral-*`。最终类型及生产构建通过，33份production traces、私有文件引入0；9001/9002本项目服务监听保留，没有停止3000/8000或数据库。
- 文档：更新唯一功能说明第1、21-23节、角色当前基线与第14节、总实施台账、Module01补充契约、README及本包计划。较早带日期的阶段记录保留，不以历史限制否认当前实现。完整角色计数仍品牌0/4、创作者0/4、平台0/1，全部未完成业务见A-S差距表。不提交Git，不改报告、PPT或Linear。

## 创作者制作与图片交付（2026-10-31）

- 授权范围：用户批准确认报价后的项目执行与图片交付闭环。新增创作者项目列表/详情、内部任务安排、私有上传与草稿、经理正式提交、品牌退改/验收、创作者收尾及品牌归档。不加入公开市场、支付、RAG或双方商业变更。
- 数据与迁移：public升级`0009_creator_production`；新增三张creator production表及可空收尾时间列，旧0008未改。迁移前pg_dump私有备份`.runtime/backups/pre-0009-2026-10-31-10e85903.dump`，3,072,324字节，pg_restore --list验证通过。最终查询原工作区仍6项目，品牌验收区7项目（仅新增固定演示合作），未改原工作区业务。
- 后端：先红后绿，初始production与关联权限/品牌回归249通过。随后真实PG整套运行为661通过、3失败，失败均已定位并修正：OpenAPI同名schema变为带模块前缀；旧内容计划fixture仍尝试在创作者目录创建品牌；迁移往返预期表集合未包含新三表。修正后这3项定向真实PG复测通过。最终文件补偿增强后production/catalog media相关回归80通过。最终没有再次跑完整API套件，不把局部通过数累加冒充一次全量通过。
- 前端：角色/导航/数量/临时草稿/演示保护测试先红后绿。最终真实PG/API初始化harness通过，内部Node136项全部通过、0跳过。一次旧atomic saver临时文件测试出现Windows临时文件访问失败；单独复查无失败，后续真实harness重试及最终136项均通过，未放宽私有文件安全校验。
- 浏览器：全量101项中100通过、1条件跳过（已有品牌fixture时不移动私有配置来强行测无配置路径）。最终离开保护/临时恢复增强后，制作闭环、四角色、账户、注销相关17项全部通过；固定演示项目展示额外1项通过。最终定向用例覆盖后退返回恢复、取消离开不丢内容、退出前不发注销、明确GET503错误态中的离开确认及恢复、显式放弃后不写服务端。没有把额外回归累加为新的全量用例数。
- 闭环证据：创作者成员上传两图并保存，品牌任务总数仍0；经理确认后才生成正式任务/图片。品牌退回→创作者追加第二版→品牌验收两张→创作者管理员收尾→品牌归档。只读角色无写入口、伪造提交403。原品牌内部流程、数量/来源/交接和成员失效浏览器回归保留。
- 版面：`.runtime/roles/creator-production-draft-{1440,1024,390}.png`、`creator-production-complete-{1440,1024,390}.png`及`creator-production-preview-{1440,1024,390}.png`。本轮1024和390文档横向溢出均0，真实图片可读，独立视觉评审无未关闭阻断项。重拍完成态前归顶，避免截图滚动位置造成侧栏错位误判。
- 工程：OpenAPI与前端类型实际重新生成，类型别名跟随带模块前缀的schema，制作类型直接使用生成契约。最终TypeScript与生产构建通过，32份production traces私有文件引入0。本机9001/9002可用，未停止其他项目服务。
- 独立评审与修复：私有草稿离页保护提升到父层并覆盖加载失败，链接/工作区选择/注销统一确认；浏览器历史使用账号隔离sessionStorage恢复而非无法普遍取消的traverse事件。缓存保留未完成数量输入，保存时仍严格校验。演示脚本校验唯一任务、指派、交付绑定、草稿及状态，残缺不误报ready，已推进状态不重置。相关P2均经独立定向复核关闭。
- 文件失败补偿：复制或上传失败回滚后，删除失败文件的key写MediaCleanup；若补偿DB事务也不可用，写固定私有64KiB/1000key journal，恢复时先独立提交清理义务再drain。组合故障回归通过，独立后端评审关闭。数据库和journal同时不可写不能保证持久；返回脱敏503，不声称灾难条件绝不丢失。
- 使用边界：本轮只处理图片凭证，修改次数展示不等于自动计费/范围判定。没有重新打开已确认创作者收尾的专门流程；不要提前收尾。临时缓存不是服务端保存，浏览器清理/标签页关闭/存储不可用不能保证恢复；不可用时界面提示先保存。邮箱未外部验证，未做公网、云端、Docker或高并发验收。完整目标仍品牌0/4、创作者0/4、平台0/1。

## 创作者可见入口补交（2026-10-31）

- 原问题：业务页面已有，但用户仍停留在品牌验收区；此前缺少可直接进入创作者页面的本地验收入口。本轮新增 `/dev/creator-roles`、侧栏入口与四角色常驻切换，不扩制作交付业务。
- 独立fixture：四个新真实账号，仅加入创作者验收区 `9531e47c-a274-415d-8cec-8d835c8252bb`。旧品牌fixture仍绑定 `e45c2e03-643a-4ed8-89df-fc7b7fa944a5`。新seed只向这两个验收区增加三条明确标注的演示邀请/草稿/已提交报价，不重置原用户工作区或既有演示状态。
- 测试先行：导航新增测试先失败后通过；seed保护及残缺场景检测测试先失败后通过。服务端定向53项通过；本轮最终真实PostgreSQL/API初始化harness通过，内部Node125项全通过、无跳过。新增creator kind不可被POST覆盖；跨kind、多工作区、角色不符均拒绝，不回传Cookie。
- 浏览器：新增创作者2项及原品牌入口回归共5通过、1条件跳过（已有品牌私有fixture，不挪走私有文件强行测试无配置）。验证四真实角色、档案只读/可写、保留创作者路由、原品牌切换、当前账号再次从入口进入、键盘Enter进入及伪造/跨源拒绝。
- 截图：`.runtime/roles/creator-entry-home-{1440,1024,390}.png`、`creator-entry-draft-1440.png`。本轮390与1024文档横向溢出均为0；仅本轮入口覆盖，不冒充全业务浏览器回归。
- 工程：TypeScript通过，生产构建通过；32项production traces检查，私有文件引入0。没有修改业务API和迁移，未重跑635项完整API套件。
- 独立评审：桌面/390截图无阻断视觉问题；指出seed中断后可能误报ready的P2，已补打印前的创作者侧邀请/草稿/正式报价完整性检查，残缺数据明确not ready及非零退出，保留人工变更且不自动重置。独立只读复核关闭。实际重跑seed新增0条且完整性通过，不改既有演示状态。
- 故障与处理：开发热更新曾让RSC页仍使用旧品牌配置，接口已正确读取创作者配置；保留失败测试定位后，核实进程归属，仅重启9001前端解决。9002、数据库及3000/8000未动。未通过放宽工作区匹配或安全检查处理。
- 本地交付：应用内实际打开并登录创作者工作台，三条邀请可见；普通浏览器标签页仍共享Cookie。正式跨方制作、交付、双方范围变更及RAG尚未完成，完整角色计数不变。

## 创作者邀请与报价往返（2026-10-31，入口补交前记录）

- 范围：邀请制承接、创作者档案、团队内部草稿、正式报价与历史、退改、品牌确认立项及邀请范围内的共享图文。原品牌内部流程保留；未开发公开市场、创作者制作交付、双方变更、真实支付或RAG。用户原工作区未执行业务写入；浏览器夹具均新建带“验收”的独立工作区/账号。
- 数据：迁移前真实pg_dump备份`.runtime/backups/pre-0008-2026-10-31-459ec208.dump`（2,581,863字节），本机public升级到`0008_creator_cooperations`。新增五张表及可空关联列；不改已应用0007，不重建业务。OpenAPI及前端类型实际重新导出。9001/9002继续使用既有本项目服务，未操作其他服务、学校材料或Linear。
- 安全与一致性：双方不互加团队成员；每次操作检查本方身份，引用范围和认证图片白名单另行检查。品牌不读取创作者草稿/保存草稿事件。正式报价及固定合作方关联不可由品牌改写。确认在同一事务冻结结构化条款并创建报价/项目映射，其他候选关闭；版本漂移、并发撤权、同/异报价重复确认和审计失败回滚均有PG用例。已确认外部项目拒绝单方条款变更，前端也隐藏原单方入口。
- TDD与API：初始用例实际因无功能失败；后端代理先发现旧迁移测试遗漏新表，父线程保留原检查并补齐五张表名。随后完整API测试632通过，0失败/错误/跳过，耗时569.21秒，保留3项上游告警。最终补创作者不能调用品牌目录的端边界（三项先红），跨工作区目录隔离测试改用两个品牌工作区、原越权断言不删；相关123项PG回归全部通过，120.97秒。最后端边界收口后未重跑整套635项，不将前一阶段632项冒充最终635项。
- 前端：独立真实PG初始化验证运行106项Node测试，106通过、0跳过，外层PG用例1通过。最终隔离`.next-build`生产构建通过，30份追踪清单、私有文件违规0；类型检查通过。本轮未新增运行依赖。
- 浏览器：完整往返、草稿不向品牌公开、只读成员、档案、商品级参考图选择与读取、撤销后图片404、双边项目隐藏单方变更均有真实接口E2E。初轮4项完整回归失败包含旧创作者登录/工作区切换落点预期和一次项目筛选恢复超时；针对旧落点更新为实际创作者首页，项目筛选单独重跑通过，没有删除原隔离/筛选断言。最终`WEB_BASE_URL=http://127.0.0.1:9001 npx playwright test --output .runtime/creator-final-e2e`完整97项：96通过、1条件跳过、0失败，约4分钟。跳过项因实际私有验收配置已存在，不删除私有文件制造无配置场景。
- 独立评审实际读取源码及1440/390截图：指出邀请漏商品/SKU图片与刷新丢失未保存方案两项P2，均补实现及真实浏览器回归。图片读取合并品牌级和简报商品下资源后再按简报ID白名单筛选；新增5项覆盖409后刷新保留、状态锁定可复制、刷新失败重试及无编辑刷新，不能把页面内保护称为浏览器F5持久化。最终独立只读复核关闭原两项P2，修复范围内未发现新增P1/P2；这是有限范围审查，不是没有其他缺陷的保证。
- 图像证据：`.runtime/roles/creator-cooperation-quote-*`、`brand-cooperation-confirmed-*`、`creator-profile-*`、`creator-cooperation-revoked-*`。1440/1024/390实测横向溢出0；图片naturalWidth校验32像素（构造测试PNG，不是真实作品）。早期fullPage截图保留滚动位置及弹窗后焦点，造成sticky侧栏/skip-link伪影；针对本模块截图在每个宽度恢复顶部与清除测试残留焦点后重拍。极端长文本未单独做像素验收。
- 保留边界：一个简报仍只可立一个项目；联系人邮箱自填未认证；非邮件推送、无公开创作者检索；被授权者已下载的文件无法追回；未保存方案仅存当前页内存，关闭页面/切账号不保留。四品牌快捷验收账号的单工作区约束不变，未扩展创作者快捷登录。完整目标仍品牌0/4、创作者0/4、平台0/1，不以模块验收冒充全角色完成。
- 收尾只读核对：public实际版本`0008_creator_cooperations`，原品牌工作区与独立四角色工作区各仍6个项目（不将计数核对称为逐字段哈希证明）；9002 readiness 200。原有creator工作区商品记录不删除，但按新端边界不再提供品牌目录管理入口。

## 合作方固定身份与本方备注（2026-10-28）

- 用户要求：备注可编辑，合作方邮箱、编号等身份信息不可随意覆盖。落实为创建时登记身份，之后PATCH仅允许version、notes、archived；UUID编号、工作区、名称、类型、邮箱、专长、联系资料全部拒绝修改。含身份字段与备注的混合请求整笔422，不保存部分内容。管理层也不例外；原成员备注写、只读拒绝、管理员归档及工作区隔离保留。
- 新增0005可空email列；邮箱缺省/null/空串归一为null，有值时校验格式、长度并规范化，标注未验证，不创建账户、邀请、成员或访问授权。未引入全局邮箱唯一约束，编号仍以UUID为准。现有自由文本联系资料不自动解析邮箱。
- 用户当前工作区`845ea1f2-cf93-4a3b-88f1-bb7c49c58dd6`迁移前后均5条档案，排除新增email列的原字段聚合摘要完全一致（e6ab4389603e4d6864c6b876e4f88e8e），登记邮箱数0。无业务重建、种子重跑或快照改写；已有编号、名称、联系资料、备注、版本与时间保持不变。
- TDD：新增前端测试先观察到编号未显示而失败；后端实施者观察23项失败/40项通过的初轮红测，后续定向67项通过。原“可改合作方名”测试按新需求改为拒绝改身份/备注可改，同时保留旧修订、混合快照、冻结历史和归档覆盖，不通过删除相关断言规避冲突。
- 主线程独立新增身份API测试：**31 passed**，34.64秒，真实PostgreSQL随机schema，1项既有第三方警告。后端实施者全量：**519 passed，0 failed，0 skipped**，来源记录apps/api/VERIFICATION.md，主线程未重复全量执行。
- 主线程全量浏览器：**57 passed，0 failed**，2.6分钟；包含两项新身份/备注测试、原有目录搜索与归档、完整内部交付链和四角色回归。新建邮箱显示、固定资料无输入框、仅备注可写、伪造邮箱与备注混合提交不落库、刷新后保持、旧邮箱null均实测。前端29项单测、生成API类型、类型检查和生产构建通过。
- 目录和备注编辑器在1920/1440/1024/390四宽度检查横向溢出0。独立只读审查实际打开目录1440/390及编辑器1024/390四张截图，无确认的遮挡、裁切或不可读编号；非空邮箱标注未验证。源码复核无P1/P2。截图`.runtime/roles/partner-{identity,note-editor}-{width}.png`，目录既有回归截图artifacts/partner-directory-{width}.png。
- 9002热重载检测到变更但实时OpenAPI仍旧，主线程直接重启已验证的9002成功；实时更新字段确认为version/notes/archived，email输出已加载。9001、3000、8000和数据库服务未停止。没有把未知重载原因解释成用户权限不足，也未要求用户手动执行。
- 限制：仅品牌内部登记档案，不是已认证创作者账号。尚无身份更正审核、邮箱验证、旧档案邮箱补录或外部账号关联；错误档案可归档另建保留历史。未对完整平台/角色目标增加完成数。

## 四角色内部阶段（2026-10-28，本轮当前状态）

- 源码：所有者/管理员管理入口与操作记录、项目完整业务记录JSON导出；成员默认我的工作与本人/团队任务、搜索/状态/分页、带商品归属的资料上传；只读品牌概览、业务写入口控制；L05迟到响应导航修复。没有实现公开市场、跨方授权或双边确认。
- 独立主线程：真实PostgreSQL全量 **484 passed、0 failed、0 skipped**，329.21秒，3项第三方依赖警告。后端新增文件定向 **29 passed**、29.73秒；实施者此前报告的定向30项不作本轮主线程计数依据。
- 前端：**29项单测通过**，新增成员登录落点、分页纠正及管理事件识别先失败后通过。OpenAPI前端类型重新生成；最终类型检查和生产构建通过。隔离预览的生产构建使用`.next-build`，开发预览使用`.next-preview`，不覆盖运行中的开发缓存。
- 新版9001/9002全量浏览器 **55 passed、0 failed、0 skipped**，2.6分钟；包含48项既有与L05回归、1项三角色首页布局、6项四角色串行专项。覆盖账户/邀请/权限、商品与计划、内部交付/退回/验收/变更/归档、旧报价与变更表单、迟到响应、新日志/导出/成员工作/商品上传/只读撤权及末页恢复。
- `roles.spec.ts`六项单独运行也全部通过（15.0秒），随后纳入55项全量。成员商品图片上传使用真实图片并校验product_id，成员品牌公共上传仍403。所有者/管理员/只读首页、所有者日志、成员工作均在1920/1440/1024/390检查横向溢出为0；相关截图在`.runtime/roles/`。
- 独立源代码审查：修复共享/activity绕过管理日志权限问题（业务白名单与管理/audit分离），以及日志名称缺失、任务末页缩减后卡空页。新增单测先失败后通过；末页实际改派任务的浏览器回归也通过，未通过放宽后端权限让入口可用。
- **运行阻塞已解除：** 用户要求自行排查重试后，直接执行现有`restart-role-api.ps1`成功，exit0。9002已开启项目源码热重载，健康检查200且实时OpenAPI包含/work-items等新接口；9001、3000、8000和数据库未停止。此前拒绝原因未知，未将其解释为永久限制。用户的PowerShell主动排查/重试偏好已写入全局AGENTS.md，仍遵守明确的工具安全限制。
- 所有者、管理员、成员、只读本轮内部阶段为4/4验收通过；完整矩阵中的公开市场、外部项目授权和双方确认未实现，完整目标品牌计数仍0/4，不换口径抬高完成数。
- 无用户业务资料重置、seed重跑、提交、推送、Linear/报告/PPT修改；测试仅新增隔离验收账户/工作区，API集成测试使用随机PostgreSQL schema并清理。
- 最终独立复核：日志名与末页修复源码通过；重载后重新打开管理日志1440/390、成员工作1440/390、只读首页1440/390六张实际截图，无确认的文字遮挡、裁切或失效图片。只读动态仅见六项业务事件，不再显示邀请或成员管理事件，取代重载前旧截图的观察；像素判断不替代后端授权测试。

## 内部逻辑审计（2026-10-28）

- 详见[内部逻辑自检](内部逻辑自检.md)。本轮只审查、诊断和记录，不改应用代码/权限/业务规则；发现的问题尚未修复。
- 全量真实PostgreSQL后端411项通过（303.99秒、0跳过），前端21项单测通过，正常合作链与只读/外部隔离2项浏览器回归通过（9.5秒）。数据库测试使用随机独立schema并清理。保留3条既有依赖/类型元数据警告，未升级依赖。
- 额外隔离API诊断确认两问题：提交前的旧变更范围可覆盖后批准范围；空白范围可创建并批准。额外实际浏览器诊断确认慢速真实报价刷新期间，重开弹窗显示100元却按200元成功立项。诊断通过只代表复现成功，不代表缺陷修复。
- 普通成员资料库上传入口与后端品牌级授权不一致、迟到的计划转简报导航，列为代码确认风险，未动态复现。独立只读前端审查参与，主线程实际排除“原弹窗直接重试”的错误路径，确认必须关闭重开且列表仍缓存时才复现报价问题。
- API诊断脚本和单独Playwright配置在被忽略的`.runtime/audit/`；浏览器诊断仅在新验收账户/工作区进行，没有修改当前用户业务资料。未把诊断数量混入常规411项或声称全量浏览器回归通过。

## 合作方名录改版（2026-10-28）

- 本次仅改合作方页面：用无卡片嵌套的名录替代通用五列表格，突出真实名称、个人/团队身份、专长、联系资料和操作。取消每行重复的黄色“使用中”，当前筛选与数量统一展示；已归档仍逐条标明。类型图标不代表认证头像，未添加评级、作品、合作次数或账号联通。
- 新真实数据库浏览器用例先因缺少名录失败，再实现通过。覆盖长专长三行预览及全文展开、备注展开、编辑后刷新、名称搜索、归档和恢复。1920/1440/1024/390截图和横向溢出检查均通过，溢出为0。截图：`artifacts/partner-directory-{1920,1440,1024,390}.png`。
- 4项相关浏览器回归通过（25.6秒）：新增名录、既有内部合作链、只读/外部边界、四尺寸业务页面。随后增加只读名录隐藏新建/管理按钮断言，2项名录/只读回归通过（6.5秒）。前端21项单测、生产构建及TypeScript检查通过；本轮不声称全量42项或后端已重跑。
- 实际用户页面已刷新并截图确认原有4条记录显示在新布局中；未填联系资料仍如实显示缺失，未执行用户工作区数据写入。API、数据库、权限、版本检查、报价引用、分页规则未改，没有新依赖；功能说明和模块契约同步更新。
- 独立评审复核1440/1024/390截图无布局遮挡，发现“按60字提供全文入口”会漏掉短而多行的文本。新增四行短专长回归先复现失败，再改为ResizeObserver测量实际截断，随宽度/文字变化更新并卸载清理。最终名录/只读2项通过（6.3秒），四尺寸截图已更新；三行仅用于预览，所有被截断的专长都有完整阅读入口。
- 修复后独立复核确认该P2关闭，未发现新的阻断问题；最终生产构建与类型检查再次通过。

## 项目任务字体与长文本修复（2026-10-27）

- 根因：`.bw-table small`的选择器优先级高于`.bw-task-specification`，把多行截断所需的display覆盖为block；通用30%任务列又被图标和五列表格进一步挤窄。上轮测试使用短说明，未覆盖该问题。
- 新增长中文标题与长说明的真实浏览器回归，首次在两行上限41.8px时得到346.64px，先复现再修复。仅修改任务清单作用域：标题15px、摘要13px且最多两行、独立列宽、700px容器断点重排、操作并排；完整说明保留并验证打开任务后仍可读。
- 最终5项相关浏览器回归通过（25.9秒），涵盖完整内部业务链、长文、简报/项目工作页、四尺寸页面与图片审阅、任务URL与历史导航。生产构建和TypeScript检查通过。没有把上轮全量40项计为本轮全量结果，也没有重跑后端。
- 长文回归实际检查1920/1440/1366/1280/1101/1024/390px，均无横向溢出；检查摘要高度、实际字号、日期布局、任务列宽、按钮同排及详情完整文本。截图为 `artifacts/project-task-typography-{width}.png` 和1440/1280/1024/390的 `project-task-context-{width}.png`。
- 不改API、任务内容、权限、交付版本和已有用户数据，不引入外部字体或依赖。清单两行仅是预览，不将其作为完整要求阅读界面。
- 前端21项单测通过；独立截图评审打开7张1440/1280/1024/390任务行与上下文图，未发现文字竖排、遮挡、截断异常或按钮错位。该评审不替代浏览器溢出与交互断言。

## 简报与合作项目工作页（2026-10-27）

- 范围：两个清单和独立详情的前端布局、信息组织、状态提示。未改API、数据库、权限、用户已有记录或依赖；参考图来自当前工作区已有品牌私有资料，明确不是本次交付物。
- 新增真实浏览器用例在实现前因缺少“需求内容”分区失败；实现后全量40项通过、0失败、2.3分钟。保留完整业务链、只读/外部用户、历史导航和旧版本冲突断言。最终独立复核提出只读简报空操作栏问题，移除后补充表头/单元格缺席断言，重跑4项相关回归全部通过（22.1秒）。
- 最终生产构建及TypeScript检查通过，前端21项单测通过。本轮没有重跑后端406项，不把既往结果登记为本轮证据。
- 新用例在1920×1080、1440×900、1024×768、390×844检查两个详情、实际私有图片加载与自然尺寸，页面横向溢出均为0；截图前回到顶部，避免全页截图与固定侧栏滚动位置错配。文件为 `artifacts/workflow-{brief,project}-detail-{1920,1440,1024,390}.png`。
- 主线程打开项目1440和简报390截图；独立只读评审打开两个详情1440/390截图，未确认重叠、裁切、图片失效或P1/P2。任务六状态数量已正确排版，取消不计入验收；品牌参考与真实交付明确区分。其余尺寸有浏览器断言和截图，不声称全部经过独立像素复核。
- 功能说明第11—12节与模块契约已更新。当前仍为品牌内部协作，不新增创作者账户接入、自动派单、支付、RAG或专业编辑器；不宣称完成公网/Docker/高并发验收。

## 首页状态与交期提醒（2026-10-27）

- 新增黄色进行中/红色待审阅边框，零数量保持中性。实际浏览器断言了黄色和红色边框的计算颜色，不只检查类名。未修改业务状态、权限、API或当前用户数据。
- 计划交期弹窗读取现有授权日程的完整返回，再筛选今天至第3天（含边界）；不取首页6项截断列表。浏览器按账户/工作区记录最近自动提醒日期，日内刷新不重复；手动重开、Esc关闭并回到触发按钮、弹窗事项精确跳转、关闭后刷新和前进后退均保留实测断言。
- 新增日期/存储协议单测先因缺实现失败，新增弹窗浏览器断言先因缺弹窗失败。实现后最终21项单元测试通过，生产构建与类型检查通过；全量39项真实浏览器回归通过、0失败、2.2分钟，较此前38新增1项跨日时钟测试。后端未改，未将既往后端通过数计入本轮。
- 独立审查发现旧的挂载时日期不能支持过夜提醒。时钟控制测试先复现新一天未提醒，再验证修复：可见页面按分钟检查日期，focus/visibility/manual刷新立即同步。新窗口拉取新日程，昨天排除、新第3天纳入，不要求整页刷新。日期不变不重新请求数据；监听和计时器在卸载时清理。
- 首页四尺寸1920/1440/1024/390与弹窗1440/1024/390溢出断言均为0，弹窗宽度不超视口。新增图片自然尺寸/动态加载完成等待后重拍；独立像素复核打开1440/390首页与两张弹窗，无确认的裁切、遮挡或文字对比问题。文件：`artifacts/brand-deadline-reminder-{1440,1024,390}.png` 及原首页四尺寸截图。
- 限制：站内页面提示，不是后台推送或系统通知；浏览器存储禁用/清理、换设备或同时打开多个标签页不保证全局恰好一次。无临近事项、日程加载失败时不自动弹空窗。提醒描述计划交付，不代表完成、验收或替代过期任务统计。没有安装依赖或执行用户业务数据填充。

## 品牌首页与整页业务改版（2026-10-27）

范围：前端信息组织和导航，不改后端接口、数据库迁移、当前用户演示资料、权限或状态规则。账户、商品、内容计划、完整品牌内部流程的原有浏览器断言保留，只更新了刻意改变的页面导航、链接和分区语义。

- 最终全量 `npx playwright test`：38通过、0失败，1.9分钟，真实本机API与PostgreSQL，非网络假数据。原35项保留，新增首页图片/待办、日程精确定位、筛选后返回3项。完整链仍覆盖报价立项、两轮图片提交与退回、验收、范围变更、归档；只读/外部用户和创作者边界继续通过。
- `npm run test --workspace apps/web`：19通过（原18+嵌套详情切换工作区回归）；最终生产构建通过，包含两个独立详情路由和计划页Suspense。独立表单浏览器检查1通过，逐个标签仍对应当前文档中唯一控件；不同页面的新React根允许复用useId，因此移除跨文档ID必须不同这一无效断言，未移除同文档唯一性检查。
- 四尺寸1920×1080、1440×900、1024×768、390×844：首页、资料库、简报、合作方、项目列表、整页项目和图片审阅均生成截图，实际执行scrollWidth-clientWidth断言均为0；审阅截图前确认图片加载且naturalWidth>0。主线程打开390首页/图片审阅、1440整页项目；独立评审打开1920/1024/390首页和1440/390项目，无确认的遮挡、溢出或图片失效。
- 新首页读取真实项目、待办、两周计划和动态；图片只标注品牌参考图。自然文档滚动、一次性小幅显现和减少动态效果模式均保留。已在用户当前IAB工作区确认5个项目、2个待审阅、9份未归档需求和9张图片未因改版改变。
- 独立评审发现两项P2：清单筛选在整页返回后丢失、日程未传递目标。均新增真实回归先复现再修复。前者通过白名单q/brand_id/status/offset随详情路径保存；后者传plan/item UUID并复用现有授权和定位。原始快照改为可展开完整记录，没有删减内容。
- 完整回归额外暴露“关闭计划后立即刷新”可能取消异步路由更新并重开旧选择；改为Next已支持的原生history同步提交同页URL。未给测试加等待来掩盖；新日程测试明确关闭后立刻刷新，旧计划流程与只读边界全部重过。

截图沿用 `artifacts/brand-{overview,assets,briefs,partners,projects,project-detail,review}-{1920,1440,1024,390}.png`。本轮未重跑后端406项或演示脚本5项，不将既往通过数当作本轮验证；未做公网/Docker/高并发验收。品牌参考图只从最近24张同工作区图片中匹配，数量多时可能没有可用参考；日程仍是计划而非发布记录。业务和智能服务范围没有扩大。

## 第一模块验证记录

日期：2026-10-26。范围：账户、工作区、成员、邀请及必要工程基础。该记录不代表整个品牌内容合作平台已完成。

## 独立动态设计试样增量验证

2026-10-26：用户批准后新增 `/design-lab`，仅构造项目与局部交互，不接入项目、作品、审阅或RAG业务写接口。正式账户页面和后端未改，数据库及Docker限制不变。

- 实际使用 Animate UI 2.3.0 的侧栏、Tabs和Dialog原语，Motion 14.6.0、radix-ui 1.8.1；试样样式按类名隔离。图片、组件来源和许可详见《前端组件与设计资源记录》第12节。
- 最终 `npx playwright test`：14/14通过，原账户7项与试样7项均包括在内；前端单元测试10/10通过；最终生产构建和其中的TypeScript检查通过。本次未重跑后端145项，原后端结果按下方原验收记录阅读。
- 新断言覆盖示例标识、无业务写请求、过滤/收藏/浏览记录、标签键盘、对话框Esc及焦点返回、减少动效、侧栏中间动画帧、媒体裁切和不透明说明层。检查先复现缺页、侧栏跳变和媒体穿过文字的失败，再修复通过。
- 1920×1080、1440×900、1024×768、390×844页面与弹窗截图完成，页面横向溢出为0，图片加载正常；独立图像评审复核修复后的预览与桌面/手机页面，未发现阻断级重叠裁切。静态评审不代替行为测试。
- 截图：`artifacts/design-lab-*.png`、`design-brief-*.png`、`design-preview-*.png`。示例收藏及最近浏览刷新会重置，不计入正式平台工作量完成度；未提交或推送。

## 当前结论

业务功能已实现，并在真实PostgreSQL和浏览器中通过下列验证。当前本机预览使用项目目录内的原生PostgreSQL验证实例，**Docker安装及容器运行验收尚未完成**。两项结果不能混为一谈。

预览： http://127.0.0.1:3000/login 。接口文档： http://127.0.0.1:8000/docs 。只绑定本机。请自行注册账户，没有提供固定密码的演示账户。

## 实现与产物

- 独立Git仓库与`feat/module-01`分支；未提交、未推送远端。
- Next.js/React/TypeScript前端，FastAPI/SQLAlchemy/Alembic后端；OpenAPI导出及生成式前端类型。
- PostgreSQL中的用户、会话、工作区、成员关系、邀请和审计；没有SQLite、内存业务替代库或假API。
- 注册/登录/退出、姓名修改、工作区创建/切换/修改、成员角色/移除/退出、邀请创建/复制/预览/接受/撤销。
- 所有者不允许被降级或移除；管理员不能操作管理员/所有者；每次请求重新检查成员资格。
- 会话与邀请只保存令牌哈希；Cookie为HttpOnly/SameSite=Lax、7天绝对有效期，生产配置要求Secure与HTTPS。
- 邀请通过URL片段传递，服务端请求URL不含令牌；认证凭据不存localStorage。
- Docker Compose、随机环境凭据、迁移、启动与停止脚本；进程按PID和启动时间核验，包含派生进程。

## 实际验证结果

| 项目 | 结果 | 依据与边界 |
|---|---|---|
| 后端完整测试 | 145通过，0失败，0跳过 | 主执行器重新运行；真实PostgreSQL17.11，独立随机测试schema，每次跑Alembic |
| 前端单元测试 | 10通过 | 权限展示、邀请状态与保存清理、中文错误、401会话处理及网络失败 |
| 浏览器端到端 | 7通过 | 真实API/数据库；注册创建、邀请接受、跨标签页、受邀注册返回、设置持久化、成员移除与响应式 |
| 生产构建 | 通过 | `npm run build`，包含最终前端配置与生成式接口类型 |
| TypeScript | 通过 | `npm run typecheck`及生产构建类型检查 |
| 响应式 | 4种尺寸通过 | 1920×1080、1440×900、1024×768、390×844；页面和邀请框document横向溢出均为0 |
| 对话框交互 | 通过 | Escape关闭、焦点回到触发按钮；断言白色背景/不透明后截图，避免截到淡入过渡 |
| 进程生命周期 | 通过 | 先观察失败再修复：派生进程、JSON日期往返、旧PID及快照PID复用保护；真实服务停止后端口释放 |
| 真实服务重启 | 通过 | 测试创建账户与工作区，实际停止/重启前后端后旧会话仍有效、数据保留；退出后旧会话重放401 |
| Python依赖审计 | 无已知漏洞 | 更新依赖及项目虚拟环境pip后执行pip-audit；属于当时的公开通告快照 |
| 前端生产依赖审计 | 无已知漏洞 | npm官方registry audit；本机默认镜像不支持audit，改为本次命令指定官方源，未修改全局配置 |
| 独立代码审查 | 已处理发现问题 | 启动迁移、停止进程树、输入NUL及PID身份复核；最终针对性复查无剩余阻塞发现 |
| 独立截图审查 | 无阻塞视觉问题 | 实际检查桌面/窄屏及对话框；辅助文字较小但可读；不是仅看源码评价 |
| Docker及清洁容器安装 | 未验收 | 前置Windows功能未启用，管理员授权未通过；没有用原生PG结果冒充Docker测试 |

后端存在一条非阻塞TestClient对httpx的弃用警告，未屏蔽成“零警告”；后续升级测试工具时处理。

## 测试先行与审查修复

1. 后端在实现前写测试，确认功能缺失导致失败；详细过程见`apps/api/VERIFICATION.md`。
2. 独立审查发现U+0000可进入名称/描述，先复现30项失败，再补输入校验，最终145项全部通过，返回脱敏422而非数据库故障503。
3. 停止脚本原先只记录父进程，补进程树回归；进一步发现JSON自动转换时间导致身份比较失效，增加JSON往返断言并按UTC ticks比较。
4. 对进程快照和实时创建时间再校验，拒绝PID复用；仅操作当前项目已核实的进程，不关闭其他应用。
5. 验证启动现在先运行Alembic，迁移失败不启动API。正常迁移、隔离schema迁移及迁移回退/重建均有真实PG测试。
6. 初始对话框截图恰逢120ms淡入，已用不透明断言和禁用截图动画重取，不把截图过渡当成永久布局问题。

## 环境阻塞与处理记录

- Docker官方安装器下载后Authenticode签名有效，签发主体Docker Inc。
- 每用户安装返回失败；安装日志明确缺少VirtualMachinePlatform，不能在无管理员权限时启用。
- 在用户明确授权安装后尝试管理员功能启用，系统授权返回“操作已被用户取消”。未启用系统功能、未自动重启，也未反复发起授权。
- 测试用PostgreSQL17.11来自EDB官方Windows二进制入口，仅解压到项目`.runtime`，原始文件、数据和配置均留在项目内；不是Windows系统服务。
- 应用以非超级用户bcp访问数据库；验证数据持久保留。Docker卷与验证数据不自动混合。
- 真实重启测试发现环境HTTP代理会拦截Python直连localhost（502）；该本地测试使用`trust_env=False`后直接loopback成功，未修改系统代理或用户网络设置。

## 复现与后续操作

参见项目README。现有验证环境可运行`scripts/start.ps1 -VerificationDatabase`；正常交付方式仍是Docker的setup/start。

需要完成Docker时：本人以管理员身份运行`scripts/enable-container-features.ps1`，确认结果后手动重启，再完成Docker Desktop安装启动。先停止本项目API/Web及验证数据库以释放端口，再运行正常setup/start。当前没有执行重启、容器数据迁移或云端部署。

截图位于忽略目录`artifacts/`，包含四尺寸成员页及邀请框。原始构建/测试缓存与本地秘密不提交Git。端到端测试创建的随机账户和工作区是合成验收数据，不能解释为实际客户。

本轮未修改旧工业工程、正式报告、PPT、学校流程状态、Linear或远端仓库。

## Module02 增量验收：品牌与商品（2026-10-26）

本段是后续增量，不改变上方 Module01 的历史记录。实现入口 `/app/{workspaceId}/catalog`；独立设计试样仍是示例，不作为业务数据来源。

| 验证 | 本轮实际结果 | 边界与证据 |
| --- | --- | --- |
| 后端完整测试 | 220通过、0失败、0跳过，55.74秒 | 主线程重新执行；真实 PostgreSQL17.11，保留原145项，新增75项；隔离随机schema与图片目录 |
| 前端单元测试 | 11通过 | 原10项保留；新增FormData传输回归，先观察到JSON字符串化失败再修复 |
| 浏览器完整测试 | 20通过，50.6秒 | 原账户7项、独立试样7项、真实资料模块6项；非mock；随机验收账户/工作区，不是真实客户 |
| 生产构建与类型 | 通过 | OpenAPI重新导出、前端类型重新生成；格式整理后再次完整构建成功 |
| Python依赖审计 | 无已知漏洞 | 对本轮完整requirements.lock重新执行pip-audit；是当时公开通告的快照，不代表永远无漏洞 |
| 实际业务数据迁移 | 通过 | 使用项目启动脚本迁移到0002_module02；仅重启已记录的本项目前后端，保留原数据库与账户 |
| 响应式与真实图片 | 通过 | 1920×1080、1440×900、1024×768、390×844；商品、详情、SKU编辑、图片、预览和商品表单截图；图片成功解码显示 |
| 横向溢出与弹层边界 | 通过 | 上述四宽页面/表单/图片预览测量差值0；表单、预览均有视口边界断言；不是靠overflow裁掉内容 |
| 独立代码检查 | 无剩余阻断发现 | 后端权限/存储/版本审查无P1/P2；前端发现项修复，包含分页、过期编辑恢复与焦点、无效品牌默认值 |
| 独立像素检查 | 无P1/P2阻断 | 实际打开390/1440的预览、图片、SKU及商品表单8张图，确认文字、按钮和图像不重叠/裁切；沿用当前模型，平台未提供独立费用，未编造价格 |

新增浏览器链覆盖：品牌创建、分类维护、商品与两种SKU、SKU图片关联和预览、刷新持久化、归档恢复、搜索、分类占用、工作区切换、旧页面版本冲突与重新核对保存、只读拒绝、移除成员即时失权、25条数据末页缩减，以及品牌归档限制商品恢复。

具体回归过程：

- 初始浏览器用例因资料页面不存在失败，随后实现真实页面。第一次分类断言误选隐藏option，限定到对话框中的可见列表后修正；没有修改业务来迎合错误断言。
- 新分页用例抓到初始化搜索延迟重置页码：仅实际查询变化才重置offset，归档导致总数减少时钳制有效页码。
- 品牌归档恢复用例等待真实详情加载后发现无效恢复按钮，改为先恢复所属品牌；避免“数据还没加载”造成缺席断言假通过。
- 正常动效下的放大预览边界用例先失败，定位为Motion内联transform覆盖居中变换，改用独立CSS translate。随后正常动效和四尺寸减少动效检查通过。
- 全页截图与固定弹层混合会受底层滚动位置影响，因此弹层截图改为实际视口截图，并额外断言矩形边界，不以截图合成误差判断页面越界。

已知限制：仍有既存Starlette TestClient弃用警告；Docker环境未验收，本轮使用原生PostgreSQL；邮箱归属未验证。图片为私有本地存储，崩溃/删除提交后文件清理失败可能留下孤立或`.deleting`文件，需要人工核对；没有声称对象存储、自动恢复/迁移或公网正式上线就绪。没有实现库存、销售、支付、RAG，也没有把修订号称作历史版本回滚。

图片目录默认`apps/api/.private/catalog-media/`，随同数据库备份；已忽略Git。截图保存`artifacts/catalog-*.png`。用途、权限和步骤维护在原`docs/功能说明.md`第9节。

## 演示资料填充操作（2026-10-26）

- 用户明确要求向当前工作区填充资料。仅目标`845ea1f2-cf93-4a3b-88f1-bb7c49c58dd6`，不创建账户、会话、工作区或邀请，不改权限。
- 显式开发工具`python -m app.catalog_demo --workspace <UUID> --confirm-development [--assets <目录>]`；通过目标所有者权限检查，写入独立演示ID及`catalog.demo.seed`审计。不加入启动流程、迁移或公网接口。
- 新增3品牌、5分类、10商品、20SKU；9使用中商品的9张图片通过现有解码/私有存储服务保存。1个归档样例不补图，不擅自恢复它。
- 独立schema回归4项通过：重复执行不重复记录且保留手动编辑、仅写目标工作区、图片私有保存及去重、拒绝非开发环境。先观察缺失实现导致2项失败再完成填充工具。只声明本轮4项增量验证，不冒充重新运行全部业务测试。
- 对实际目标重复执行返回所有新增计数0。另行只读核对：10商品、9使用中、1归档、20SKU、9图片，全部9个私有图片文件内容与登记大小一致可读。实际操作未读取或打印用户凭据。
- 原始示意照片保存在忽略目录`.runtime/demo-catalog-assets/`；应用使用重新保存的私有副本。素材来源在组件资源记录第14节，全部业务参数明确标为构造。

## Module03 增量验收：品牌端内容计划（2026-10-27）

本轮实现品牌工作区内容计划，不把它当成创作者端、对外需求、制作执行或发布系统。原有账户、商品、演示资料保留。入口`/app/{workspaceId}/plans`，仅client工作区显示新导航；直接伪造API也拒绝creator工作区访问。

| 项目 | 本轮证据 | 结果 |
| --- | --- | --- |
| 后端完整回归 | 主线程重新执行真实PostgreSQL隔离schema测试；原224项加87项 | 311通过、0失败、0跳过，119.05秒 |
| 前端单元测试 | 原11项保留，新增月份/闰日/跨时区/工作区目的路由3项 | 14通过 |
| 浏览器完整回归 | 原账户7、商品6、试样7保留，新增内容计划6项；真实API与数据库 | 26通过，约1.2分钟 |
| 生产构建/类型 | 生成OpenAPI及TypeScript类型；最终CSS修订后重新构建 | 通过 |
| 实际应用迁移 | 项目启动脚本迁移0003后重启已记录的本项目前后端 | 原数据保留，3000/8000运行 |
| 响应式 | 1920×1080、1440×900、1024×768、390×844，清单/日历/详情/内容项表单 | 页面与表单横向溢出0，表单边界在视口内 |
| 日期与引用 | SQL DATE、日期范围及缩期保护、商品/SKU/参考图关联、归档恢复、只读、品牌端边界 | 自动用例通过 |
| 竞态回归 | 控制真实响应延迟，不替换返回数据；图片慢于SKU、内容项快于父计划 | 先失败再修复，2项通过并纳入26项 |

业务验证包括：创建计划和带SKU/图片的内容项、刷新保留、日历月份与渠道、取消/恢复内容项、启用/归档/恢复计划、空计划启用拒绝、缩小日期不能静默移动内容、旧页面冲突及重新打开最新版本、只读成员核对完整资料、创作者工作区拒绝和切换回退。数据库层另覆盖跨工作区/品牌/商品/SKU/图片伪造、当前成员撤权、并发单胜者、父计划修订更新、源资料删除保护和105项日历结果不被截断。不得把计划统计解释为制作完成率。

修复过程：

1. 新路由和日历/切换工具在实现前观察到缺失失败，保留原有关键断言；生成类型未就绪时的检查失败未计为通过。
2. 边界浏览器测试最初通过API创建新工作区后未刷新既有下拉列表，测试准备阶段等待了不存在的选项；重新加载列表后再验证切换，无须修改产品权限来迎合测试。
3. 独立前端审查指出：图片未返回就切SKU可能丢失兼容引用。新增真实响应延迟测试复现，再锁定相关选择直至资料就绪；未知引用保留，不能自动当作不兼容删除。测试还核对数据库最终仅移除旧SKU专属图、保留商品通用图。
4. 独立审查指出：内容项先于父计划返回时定位effect提前结束。先补就绪依赖；进一步实测发现弹层默认翻转动画影响`scrollIntoView`几何，未凭第一次修改声称修好。检查已安装AnimateUI源码后为共用Sheet设置`data-side=right`，使用容器内offset滚动，不移动底层页面，不靠任意延时。最终定位目标实际进入视口。
5. 共用Sheet动效变更后，旧商品与账户的浏览器测试仍全部保留并通过。

独立后端静态审查无P1/P2发现；前端两项P2已复现并验证修复。检查沿用当前模型，工具未提供单独计费，不编造费用或外部评审身份。

最终截图审查曾指出390详情页背景透叠。核对实际截图、已安装AnimateUI源码和浏览器样式后，定位为截图只等待标题可见，捕获了减少动效模式下仍存在的短暂淡入阶段，不是稳定态背景透明。补充抽屉opacity达到1且background-color为白色的自动断言，未添加固定等待或强制隐藏动画。随后内容计划6项完整重跑通过（20.5秒），重新生成四尺寸截图；主线程实际打开390详情、390内容项和1440详情，稳定态未见透叠、文字重叠或裁切。长表单使用内部纵向滚动，截图外的下部字段不等同被截断。最终本地API就绪检查与计划页面均返回HTTP200。

未改变的限制：使用明确的原生PostgreSQL验证实例，不代表Docker/云端部署验收；邮箱未验证；图片仍为私有本地存储。既有TestClient弃用警告仍在，本次主线程完整后端运行仅观察到该1条，未屏蔽。未新增运行依赖，因此没有把旧漏洞审计快照冒充今天的新审计。工作区锁为保守串行策略，不声称已完成高并发容量测试。没有向用户当前工作区自动写入计划演示记录，浏览器测试数据仅属于随机验收账户。

截图`artifacts/plans-{list,calendar,detail,item}-{1920,1440,1024,390}.png`；真实API协议`docs/module-03-contract.md`；用途、权限与操作步骤维护原`docs/功能说明.md`第10节。

## Module04 最终验收：正式品牌端整合（2026-10-27）

本轮按用户“直接一套做完，把品牌侧做完”执行。品牌内部主线、共享视觉和资料库一并接入，未把创作者市场、真实支付或RAG写成已完成。API合同见module-04-contract.md，执行记录见implementation-ledger.md；单一使用说明已更新第11—14节及旧状态说明。

| 验证项目 | 最终实际结果 | 证据与范围 |
| --- | --- | --- |
| 后端全量真实PG | 406通过、0失败、0跳过，279.17秒 | 主线程最终重新运行；原311项保留，新增95项；每项随机隔离schema和图片目录，不是SQLite/mock |
| 前端单元 | 18通过 | 原14项保留，新增全品牌路由切换、金额精度、任务可编辑状态、归档条件 |
| 浏览器全量 | 35通过，约2.4分钟 | 原账户7/商品6/试样7/计划6保留，品牌9项使用真实服务和DB；不伪造业务响应 |
| API类型/生产构建 | 通过 | 后端导出OpenAPI，生成TS模型别名，最终格式整理后构建通过，含overview/assets/briefs/projects/partners路由 |
| 真实应用迁移和启动 | 0004_module04 | 仅停止项目记录并校验过的API/web进程再启动，原生PostgreSQL保留，未动其他服务或操作系统 |
| 响应式 | 四尺寸通过 | 1920×1080、1440×900、1024×768、390×844；新页面、项目抽屉和审阅，页面横向溢出差值0；原模块四尺寸也回归 |
| 实际图片/下载 | 通过 | 私有上传、自然图像解码、预览、原图下载文件名、个人收藏刷新持久化；图片不是URL占位 |
| 独立审查 | 已修复确认发现 | 后端1项、前端3项及历史关闭连带问题先复现后修复，定点复核无剩余P1/P2；像素检查无确认布局阻断 |
| 本机就绪 | API、总览、资料库HTTP200 | 最终本地端口8000/3000健康；未声称Docker或云端已验收 |

### 主链和故障验证

- 浏览器完整执行：登记合作方，创建并完善简报，标记待立项，录入报价，内部确认立项，安排任务，第一版退回并填写意见，第二版验收，新增范围/费用获批后补建任务并交付验收，归档再刷新。数据库核对原始快照未被新增范围覆盖、两版内容与审阅结果均保留，项目约定金额变化不代表真实付款。
- 计划转简报要求计划已启用且内容项待发起，重复请求返回同一份简报，原计划项状态不变。首轮测试误把仍在计划页的同名标题当成路由完成，已补充明确URL断言；没有用错误测试结果冒充成功。
- 只读成员不能创建任务/确认/验收，外部账户不能读取项目与图片，创作者空间拒绝品牌API；同账户工作区切换不会带入原项目。跨品牌与嵌套资源伪造、当前成员失权、FK删除保护、状态和版本并发由后端真实PG覆盖。
- 旧简报页面保存被409拒绝后可关闭并核对最新内容；Deep-link刷新、浏览器前进后退、任务A/B切换、关闭任务与项目都实际验证。项目关闭采用明确清除id/task的新列表地址，不再假设一次Back能越过全部任务历史。
- 审查发现旧确认窗口可能接受后改的报价。金额/日期/合作方3个测试均先观察到错误200，再修复为同一事务内更新简报修订；旧确认409且不立项，重新核对后可成功。
- 审查发现新表单标题ID与页标题冲突，已用useId唯一化，嵌套表单标签回归由实施者先红后绿。共用抽屉已显式绑定标题，主线程浏览器按名称定位对话框通过。
- 审查发现慢速收藏完成可能重开已关闭预览，采用真实响应延迟复现，改为检查当前预览状态的函数更新；完成后不重新打开。个人收藏事件仍保留内部审计，但不进入共享动态列表或计数，真实PG新增断言先失败再通过。

### 用户数据与边界

最终只读核对用户工作区845ea1f2-cf93-4a3b-88f1-bb7c49c58dd6：原3品牌、10商品、9图片仍在；新简报/项目/合作方均为0，没有为展示效果擅自创建业务记录。浏览器合成账户的数据不是实际客户，截图仅为功能与布局证据。

新截图：`artifacts/brand-{overview,assets,briefs,partners,projects,project-detail,review}-{1920,1440,1024,390}.png`。独立像素审查实际打开6张；主线程另行打开4张；最终全量浏览器再次生成该四尺寸组。图片查看不能替代接口权限和键盘测试。

后端最后一次全量仍观察到3条非失败警告：既存Starlette TestClient/httpx弃用，以及并发创建应用时上游Pydantic别名警告（本次brand_id/channel）。没有屏蔽警告、换数据库或修改依赖来掩盖。工作区写锁偏保守，不代表高并发容量验收。开发服务器只绑定本机，邮箱归属仍未验证，Docker环境仍未验收，不宣称公网生产就绪。

现阶段交付为图片版本管理，不包括视频/音频/PDF、专业剪辑和区块编辑器；变更中的自由文本要求不能自动判定是否都拆为任务，需人工核对。跨工作区创作者接单/提交、对外发送、支付、自动仲裁、多模态检索与生成属于后续业务，当前不展示不能工作的操作入口。

## 品牌业务演示填充（2026-10-27）

- 用户要求“创建一批数据”，仅目标工作区845ea1f2-cf93-4a3b-88f1-bb7c49c58dd6。新增显式开发脚本`app.brand_demo`，不导入应用启动/迁移，不提供公网填充API。校验开发环境、目标品牌工作区及所有者，锁工作区后用一个事务写入演示模型与真实FK关联；不是伪造前端列表。
- 初始5项测试中的4项在实现前因缺失脚本失败；补充后的完整专项最终5通过、0失败、0跳过，4.61秒。覆盖可读图片与状态一致性、最新版本可继续真实审阅、重复运行保留手动修改、只写目标且不创建账户/会话/成员/邀请、无图片无部分记录、非开发环境拒绝、已有ID冲突时回滚计划并保留旧资料。此为脚本专项，不声称本轮重新运行此前全量406项。
- 实际新增：计划3、内容项12、合作方5、简报10、报价11、项目6、任务18、提交版本14、变更3。新标题与说明明确演示性质，联系电话/邮箱留空，不添加虚构用户，不声称外部合作或真实验收。
- 对同一工作区二次实际执行，全部新增计数为0。批次审计是一次性保护，不会在重跑时覆盖编辑、补回删除或重算日期。原3品牌/10商品/9图片只读核对仍在，未下载或写入新图片文件。
- 实际总览经DB服务只读核对：未归档简报9、进行中项目5、待审阅2、逾期2、图片9、未归档合作方4。任务状态：已验收6、待开始3、待修改2、待审核2、已取消1、进行中4；变更为待审批/批准/驳回各1。已归档项目的批准范围有已验收的对应任务，不以取消冒充新增范围完成。
- 已在用户现有IAB工作台刷新并读取实际可见UI：上述9/5/2/2统计、演示项目、两项待审阅与“填充了品牌业务演示数据”动态均出现。没有从浏览器提取凭据或模拟注册用户。前端仅添加审计动作中文名称，18项单元测试重新通过；未修改业务接口、样式、依赖或学校材料。
# Owner stage verification / 2026-10-28

- Scope: internal brand-owner entry and stale-confirmation protection, not all target role capabilities. No creator-side or platform-admin completion claimed.
- Backend before partner follow-up: full PostgreSQL suite 447 passed; parent independently reran owner hardening 36 passed. Partner follow-up: worker observed seven failing regressions, then targeted PostgreSQL suite 143 passed, zero skipped. Full backend suite was not rerun after that follow-up.
- Frontend: unit suite 26 passed; typecheck passed again after the login retry fix. Production build passed before the last auth `finally` edit; no final rebuild claimed.
- Browser: account suite plus initial owner login flow eight passed; owner-home assertions subsequently passed alone. New session-expiry test first failed with disabled submitting form, then passed after resetting busy in `finally`. Strict quote/change UI tests have not yet passed against the new backend.
- Ports requested by user: web 9001, API 9002. Automatic launch was rejected by the execution environment; these ports are not claimed live. `scripts/start-role-preview.ps1` prepares isolated Next output and both services, refuses occupied ports, preserves original 3000/8000, and only retires a verified temporary 8001 API after readiness. Script syntax checked; actual startup awaits user execution.
- Outstanding: new strict-contract E2E, role-home viewport screenshots and independent visual review. Existing L04/L05 audit findings remain outside this owner stage. Existing demo records were not reseeded or reverted.
- Final mixed-snapshot follow-up: worker observed eight focused PostgreSQL regressions fail before bumping affected proposal revisions as well as briefs, then all eight passed (10.19s, one dependency warning). Full-suite counts above predate this final follow-up.
- Independent focused source re-review found no remaining P1/P2 in the partner mixed-snapshot and login-retry fixes. This is source review, not new browser or full-suite execution evidence.

## Preview startup retry / 2026-10-28

- User explicitly requested retrying execution. Running the unchanged `scripts/start-role-preview.ps1` with PowerShell 7.6.9 succeeded, exit 0. The earlier tool rejection reason remains unknown; it is not evidence of a permanent startup restriction.
- Fresh HTTP checks: web `http://127.0.0.1:9001/login`, API `http://127.0.0.1:9002/health/ready`, and API `/docs` all returned 200. Startup reported original 3000/8000 preserved.
- `WEB_BASE_URL=http://127.0.0.1:9001` Playwright accounts and owner suites: 11 passed, zero failures, 20.9 seconds. Includes login entry/preferences, invitation/member controls, session-expiry retry, stale quote confirmation and stale pre-submit scope change. Newly created verification accounts/workspaces only.
- This supersedes the startup and focused E2E blocker above. Full browser suite and new owner-home four-viewport screenshot/independent visual acceptance are not claimed by this run. Full target role counts remain unchanged.

## 再次内部逻辑自检 / 2026-10-28

- 本轮只核查与记录，没有修改业务源码、权限规则、迁移、角色进度或用户已有记录。最新问题清单见`docs/内部逻辑自检.md`第7节；顶部已区分已修复的历史L01—L05和待修复的L06—L08。
- 主线程重新执行真实PostgreSQL图片及合作方身份专项：63通过、0失败、0跳过，54.75秒；保留既有Starlette TestClient/httpx弃用警告。没有据此声称全量519项再次执行。
- 隔离PostgreSQL/schema和临时图片目录的故障诊断1项通过，2.40秒：最后文件清理失败时，删除返回503但记录已不存在，重试404且留下待清理文件。此为错误行为确证，不是缺陷修复验收。
- 9001/9002真实浏览器诊断2项通过，3.7秒：手动创建简报、退出工作区两个迟到响应都会干扰用户后来进入的工作区。只延迟真实响应，不构造假成功；使用独立新验收账户/工作区。初次运行因诊断脚本相对导入路径错误未发现测试，修正导入后两项实际执行通过，没有将初次失败记为产品缺陷。
- 独立审查另报告后端38项定向通过、前端14项单测通过；范围可能重叠，不与主线程数量相加。未重新执行全部浏览器、布局、生产构建或压力测试；未声称公网就绪。
- 脚本保存在被忽略的`.runtime/audit/`；后续修复须将断言错误行为的诊断改成期望正常行为的正式回归。

## 品牌导航分组 / 2026-10-28

- 用户批准“五个业务入口＋底部管理”，本次只修改前端导航及样式：计划/需求、项目/合作方、设置/成员/日志在正文顶部显示对应导航页签；旧路由、详情/任务深链接及后端授权不变。创作者工作区原入口保留，未实现新的创作者业务。
- TDD：五入口浏览器断言先实际失败（期望5、实际10）；分组模型单测先因缺少实现失败。实现后新增4项分组单测通过；全前端33项单测通过。
- 新增`navigation.spec.ts`3项真实浏览器专项通过，覆盖全部四品牌角色、管理日志403、分组/子页高亮、返回与刷新、任务深链接、收起侧栏、键盘操作和手机管理入口。四视口1920×1080、1440×900、1024×768、390×844均测得页面横向溢出差值0。
- 首次全量浏览器59通过、1项账户权限用例的worker进程异常退出（3221226505，无业务断言失败）；该项单独重跑通过。最终修订后重新完整运行：60通过、0失败，2.6分钟，不以单项重跑冒充整轮成功。
- 独立评审实际打开4张新截图，无阻断或主要视觉问题；指出详情中父列表链接的aria-current语义不准确。先将详情预期改为location并观察失败，再修复为精确页面page、后代位置location；最终60项包含修复后的断言。
- 最终`npm run typecheck`及独立`.next-build`生产构建通过，未改动运行中的`.next-preview`、9001/9002端口或数据库迁移。现有9001页面实际读取到五个业务入口、独立底部管理、合作项目/合作方页签。
- 新截图：`.runtime/roles/navigation-{settings,partners}-{1920,1440,1024,390}.png`及`navigation-mobile-menu-390.png`。截图使用独立验收账户与工作区；没有操作用户已有业务记录、重填演示数据或改变角色。
- 使用说明第17节与角色进度第8节已同步。完整目标角色计数维持品牌0/4、创作者0/4、平台0/1；本次仅验收现有品牌内部四角色的导航兼容性。已知L06—L08继续待修，不因导航或全量测试通过而自动关闭。本轮未重跑全部后端测试或声称公网生产就绪。

## 工作主线与资料关联 / 2026-10-28

### 实现与数据保护

- 用户批准的范围：保留五个业务入口；商品详情可创建有来源的需求，计划转简报传递选定资料，内部确认后冻结到项目；简报显示下一步，项目优先显示当前工作，首页待办先于项目图片。计划仍可选，任务可并行及退回，不增加假进度或新权限。
- 新增`0006_brief_sources`：简报的可空商品/SKU、服务端JSONB资料快照和有序图片关联表，使用真实PostgreSQL scoped FK。创建或明确修改来源时验证；普通文字更新不重新捕获资料，历史记录不推断关联。SKU/图片引用沿用删除保护，立项锁定原简报资料。
- 实际已应用迁移至9002使用的数据库。只读核对用户工作区`845ea1f2-cf93-4a3b-88f1-bb7c49c58dd6`：原10份简报既有字段聚合MD5迁移前后均为`417428abbf33486af4271f9b6551fb64`，新增关联或非空快照回填数0。未运行演示填充、未改旧报告/PPT/Linear，也未让测试写入用户工作区。
- 开发期间模型热重载先于迁移，简报接口曾因缺列暂时503；迁移后恢复，最终浏览器全量使用正常真实接口。没有将中间失败称为成功，也不据此宣称无停机生产迁移能力。

### 自动验证

- 后端先观察10失败/5通过，再实现并通过来源定向测试。最终14个真实PostgreSQL模块539项通过、0失败/错误/跳过。主线程独立解析全部`apps/api/.pytest_cache/test_*-final.xml`核对总数，并另行执行`test_create_captures_selected_sources_and_order`通过；独立单项不累加到539。每项使用隔离schema，不替换为SQLite。
- 合同、OpenAPI和前端类型已同步，`npm run api:types`成功。后台完整测试命令与各模块数量见`apps/api/VERIFICATION.md`。
- `node --test apps/web/tests/*.test.mjs`最终38项通过，包含快照容错及当前工作排序的新增回归；排序测试先失败再实现。`npm run typecheck`最终通过。
- 第一次全量浏览器72项中71通过、1失败：来源商品独立校验未结束，表单允许点击保存后被自身校验拦截。新增人为延迟真实商品校验请求的用例，先观察保存按钮错误地可用，再修复Editor/SaveButton的禁用条件；该项及原失败项定向2项通过。
- 最终完整运行`$env:WEB_BASE_URL='http://127.0.0.1:9001'; npx playwright test`：74项通过、0失败，3.4分钟。没有用单项重跑或重试结果代替最终全量。覆盖来源创建/编辑/计划转入、引用保护、确认快照、商品后来改名不改写项目、首页DOM待办顺序、任务深链接及既有账户/四角色业务链。
- 最终独立生产构建`BCP_ISOLATED_PREVIEW=1 API_BASE_URL=http://127.0.0.1:9002 npm run build`通过，输出`.next-build`；运行中的`.next-preview`及9001/9002未被构建覆盖，原3000/8000未停止。

### 视觉、时序与剩余边界

- 新项目/快照页面实际在1920×1080、1440×900、1024×768、390×844截图并测得横向溢出差0；来源选择和简报另在1440、1024、390宽度检查。完整浏览器还回归既有四宽度页面。
- 截图：`.runtime/roles/mainline-{project,source-project}-{1920,1440,1024,390}.png`；`.runtime/brief-sources/{catalog,create,detail}-{1440,1024,390}.png`。均为单独构造的验收账户/数据，不是真实客户。独立像素审查实际打开5张并审阅相关源码，未确认P1/P2或主要遮挡/裁切；主线程另打开最终1440项目快照图确认。此为限定范围审查，不等于完整并发、容量或生产安全审计。
- L06原列时序已修：暂扣A工作区真实成功创建响应，离开并切到B后释放，不再跳回A；服务端已创建简报仍可读取。L07退出工作区迟到导航及L08已提交删除后的文件清理失败继续待修，未因全量通过而关闭。
- 上游Starlette TestClient/httpx弃用、并发测试的Pydantic别名警告保留，未屏蔽。邮箱归属、Docker部署、生产容量尚未验收。资料快照不是RAG、文件备份或参数真实性证明；新增文字范围仍须人工拆任务。
- 功能说明第11/12/14/18节、内部自检第8节、角色进度第9节及模块合同已同步。完整目标角色计数仍品牌0/4、创作者0/4、平台0/1；不把品牌内部验证说成双边平台、真实支付或外部创作者交付已经实现。

## 内容计划关键按钮确认 / 2026-10-28

- 范围：`PlanDetail`中的启用计划、转为规划中、恢复归档计划、恢复内容项、从计划内容项创建需求简报。复用现有`CatalogDialog`，展示目标名称及影响；取消/Esc不写入，明确确认才调用原API。已有归档/取消确认保留，普通查看不额外弹窗。未审计或修改全平台其他状态入口。
- TDD：新增6项浏览器用例。启用、转规划、恢复计划、创建简报和冲突场景先实际因无弹窗失败；恢复内容项首次因测试将已无待发起项的计划启用而被真实后端拒绝，修正为合法规划中夹具，再实际因无确认框失败。没有把夹具错误当产品缺陷。
- 确认计划状态使用打开弹窗时捕获的修订。测试在弹窗打开后由另一真实请求改名，确认得到冲突提示并保留弹窗，最新名称和规划状态未被覆盖。关闭错误弹窗会重新读取资料。提交中禁用操作及关闭；创建成功后原视图失效不会导航，保留既有生命周期保护。
- 定向首轮5通过/1失败：测试仍按“确认创建并打开”查找已改名为“处理中…”的忙态按钮。修正测试按真实忙态定位后，全部计划和迟到响应专项14项通过，37.7秒。随后完整执行`WEB_BASE_URL=http://127.0.0.1:9001 npx playwright test`：80项通过、0失败，3.2分钟，包括原四角色、资料链和计划转简报端到端。
- 前端单元38项、`npm run typecheck`、独立`.next-build`生产构建全部通过。后端源码、权限、API和迁移未改，本轮未重跑539项后端全量，不将上一轮结果冒充本轮执行。
- 转为规划中弹窗在1440×900、1024×768、390×844实测无页面横向溢出，弹窗边界在视口内；截图`.runtime/roles/plan-confirm-{1440,1024,390}.png`。独立只读评审实际打开1440和390两张图，未确认主要裁切/重叠或P1/P2；主线程另查看390图。未专门覆盖超长名称、放大缩放或极短视口。
- 验收只创建独立测试账户/工作区，未点击或修改用户演示计划的状态。9001/9002继续运行，未重启或停止原3000/8000。`NO_COLOR`与`FORCE_COLOR`工具环境警告保留，不影响测试退出码。
- 功能说明第10.4节、模块合同、AGENTS关键操作规则和角色进度已同步；目标角色计数不变。L07/L08继续待修；前端确认不是后端幂等、权限或生产安全保证。恢复项版本冲突、创建简报失败重试以及快速连击未分别新增专用时序用例，不将现有忙态断言称为穷尽测试。

## 本地验收区常驻角色切换栏 / 2026-10-29

- 仅新增开发调试界面与安全路由保留逻辑：四个固定真实账号直接切换，成功后整页刷新；共享业务页保留路径及查询参数，首页使用目标角色入口，成员/只读成员不能保留审计页。生产环境、Origin、固定账号及私有配置校验未改；没有新增后端业务接口、迁移或提权入口。原选择页仍为从其他工作区进入的备用入口，保留其确认框。
- TDD：三项路由测试先因缺少实现失败，新增浏览器用例先因缺少切换栏失败。实现后覆盖四角色真实身份切换、同页保留、无确认框、整页缓存丢弃、502失败维持原Cookie和选择态、键盘切换及审计403回退。首次测试误用缺少`/brand`的审计接口得到404，修正真实接口后通过。一次旧选择页用例未及时出现底部入口而超时；后续完整回归和最终定向回归均通过，未将该次失败隐去或擅自归因。
- 完整Playwright回归90项：89通过、1条件跳过、0失败，约3.5分钟。跳过项为实际私有验收配置已存在时的“无配置”用例，不删除私有文件来制造条件。最终样式微调后重新执行`dev-roles.spec.ts`与`navigation.spec.ts`：6通过、同一项条件跳过、0失败；普通工作区的四种角色均无常驻切换栏。
- PostgreSQL隔离测试`apps/api/tests/test_dev_role_demo.py`通过，实际执行102项前端/初始化测试，0失败、0跳过。`npm run typecheck`及隔离`.next-build`生产构建通过；生产依赖追踪检查27份，私有文件违规0。本轮未修改后端，不重跑上一轮587项后端全量，也不将旧结果作为本轮证据。
- 最终1440、1024、390宽截图`.runtime/roles/dev-role-tabs-{width}.png`，实测横向溢出均0；选中项opacity=1、点击高度至少44px。独立截图评审指出全局禁用透明度、触屏不可见的未保存警告及36px目标，已分别修正。使用现有UI令牌，不新增依赖。当前应用浏览器实际可见成员身份及四角色栏。
- 更新功能说明第20节及维护约定。切换同一浏览器身份仍影响其他标签页，未保存编辑会丢失，已有可见提示；多身份同时登录需隔离浏览器配置文件。仅为本地调试快捷入口，不增加目标角色完成数量；不改动用户原工作区的业务记录、报告、PPT或Linear。

## 品牌内部缺口补齐与四角色验收 / 2026-10-29

### 范围与真实数据

- 用户要求补齐已列业务缺口，并选择独立验收工作区。实现交付清单/数量、追加交付项与归档阻碍、约定修订与执行修订分离、当前有效资料历史及任务核对、有效负责人/交接、计划关联执行结果；补L07/L08。未开发公开市场、创作者业务端、真实支付、RAG或视频文件验证。
- 迁移`0007_brand_internal_closure`应用前以pg_dump备份public schema，私有备份`.runtime/backups/pre-0007-2026-10-29-180846.dump`；之后实际Alembic到0007(head)。旧交付数量不推测，原立项快照不改写。回收义务使用持久化outbox，不因文件回收失败伪报已提交的逻辑删除失败。
- 主线程迁移前后只读核对原工作区`845ea1f2-cf93-4a3b-88f1-bb7c49c58dd6`：10简报、6项目、18任务、14提交、3变更、5合作方、10商品、9图片全部保留。排除新增列后，8表原有字段的聚合MD5全部相同。未在该工作区初始化测试身份、补造历史数量或重填演示。
- 显式初始化四个随机凭据的真实账号及新品牌工作区`e45c2e03-643a-4ed8-89df-fc7b7fa944a5`，名称“品牌业务验收（四角色）”。使用正常注册、登录、邀请及接受，不改原账号权限。只在该新工作区运行catalog_demo/brand_demo（as-of2026-10-29），新增3品牌、5分类、10商品、20SKU、9图、3计划/12内容项、5合作方、10简报、11报价、6项目、18任务、14提交、3变更；再通过真实API将3项未结束工作分给管理员/成员。全部是明确演示，不是真实客户数据。

### 自动检查与独立评审

- 后端：先有失败回归，再实现；第一轮全量573通过，补约定表单及待审交接保护后575通过。独立评审真实PG发现取消任务恢复未重算负责人资格，新增11项先失败再修复；最终完整16模块**587通过、0失败/错误/跳过**，含父任务新增初始化harness1项。主线程独立解析`.pytest_cache/cancelled-handover-final-full.xml`及其16个源报告核对计数；详见`apps/api/VERIFICATION.md`，不以早期573/575代替最终结果。
- 初始化工具独立评审发现截断检查点文件、已提交邀请响应丢失导致无法恢复两项P2，已修：私有同目录临时文件同步后原子替换、目录/文件身份检查；仅对精确匹配的待处理演示邀请通过正常owner接口撤销并重新签发。真实PG隔离API+harness执行**99项前端及初始化测试全部通过、0跳过**；主线程实际执行`python -u -m pytest apps/api/tests/test_dev_role_demo.py -q -s`得到1通过（19.34秒）。该99项与后端harness有执行重叠，不合并成独立686个用例。
- 初次完整浏览器88项：86通过、1条件跳过、1旧断言失败。失败项仍查找创建按钮，现已关联时改为“查看关联简报”链接；更新断言后保留迟到回调不得导航、服务端只创建一次等实质校验。主线程新增普通成员待审交接断言，先失败再隐藏无权入口并明确管理员处理提示，后台仍403拒绝伪造请求。
- 最终完整浏览器**88通过、1条件跳过、0失败**（总89，3.5分钟）。唯一跳过为“没有私有配置时页面不可用”：本机已正式建立私有验收配置，不为跑该负例而移动/删除凭据；缺配置/生产/非本机/跨源/错误角色等由隔离测试验证。四真实身份切换、角色首页、权限API、业务全链、计划、来源、交接、L07均实际执行。
- `npm run api:types`、最终typecheck及隔离生产构建通过。构建加入发布追踪检查：先实际观察2个dev路由trace包含私有配置，再使用Next文件追踪排除和runtime-only文件访问标记修复；最终27份trace私有文件违规0。配置热重载期间首次构建因生成的dev类型文件暂时消失失败，网页就绪后重试通过，没有删除运行中的开发输出或关闭类型检查。
- 实际启动临时本项目生产进程于空闲9开头端口：GET`/dev/roles`、GET/POST`/dev/roles/session`均404且无Set-Cookie，随后进程已停止。未把仅单测NODE_ENV检查当真实生产验证。

### 视觉、运行与边界

- 6组业务截图各1920/1440/1024/390宽度共24张，横向溢出差均0：`.runtime/roles/closure-{quantities,sources,handover,plan-execution,change-editor,source-editor}-{width}.png`。角色入口另1440/1024/390及确认框截图，最终使用减少动效和禁用截图动画，避免中间透明帧。
- 两次独立只读像素评审分别实际打开角色入口3张和业务4张，无确认遮挡/重叠；主线程另查看角色桌面、业务手机截图。业务评审发现的恢复资格问题已修并有11项回归。390px资料区到任务区的滚动距离偏长，保留为可用性改进，不宣称所有布局/缩放完美。
- 本地入口`http://127.0.0.1:9001/dev/roles`，侧栏底部可进入。固定4真实身份、正常认证、切换前确认、整页刷新；同一浏览器所有普通标签共享新身份，恢复原账号需正常登录。仅私有配置保持四账号唯一验收工作区和既定角色时可用；不自动修复权限，不提供任意user_id impersonation，不在网页/localStorage/日志暴露凭据。
- 原9001/9002继续工作，未停止原3000/8000；所有临时验证进程结束。开发服务在改Next配置时自动重载，未擅自重启电脑。保留既有上游TestClient/httpx/Pydantic告警；未添加依赖、提交Git、修改Linear或学校材料。
- 剩余边界：历史数量需明确建立基线和核对任务，不自动追认；基线建立UI未另造专门历史浏览器fixture，其后端已有PG覆盖。结构化交付变更只追加，缩减/删除未做。图片按media_id防重复，不做重传像素去重；套/条/篇由人工声明与审阅，图片仅为凭证。不会自动判断自由文本中的未登记新增要求。未知旧孤儿文件不自动删除，生产部署、邮箱归属及容量未验收。
- 功能说明、角色基准、模块合同、内部自检及执行清单已同步。已列内部工作包验收通过；完整目标仍品牌0/4、创作者0/4、平台0/1，不把四个内部测试账号当作双边平台全部完成。

## 2026-11-17 G/H/I业务验收与工程保留项

原G全部约定子范围由新增有效期、明细/选项来源、候选比较和授权列表筛选补齐；H/I复用现有完整实现，新增跨流证据。父级最终72项真实PG通过0跳过，另跨模块177项通过0跳过；两批有交集，不累加。最终29浏览器通过：11真实隔离业务+18组件竞争。初轮F worker在用例开始前原生退出3221226505（0ms）导致28通过1失败，日志保留；同命令复跑通过，未改业务代码迁就该退出。

C在0032下157PG/96Node/6browser通过，固定C演示重启后2browser通过；B关键运行产物及16日冷栈快照未变。Node全集381通过、14项需专用真实API夹具的环境条件跳过、0失败；初轮C临时目录依赖cwd的测试失败，改为OS临时目录+清理前缀校验后通过。原0031有数据拒绝降级保留，历史revision体测试5项通过；该辅助不证明全Alembic链或stamp恢复，空库全链由C另验。

生产构建未通过：两次npm run build均在源码编译、类型与产物生成后被Next安全提示exit1。官方npm audit16.4.3为1中危，已核对GHSA-mfr8-8qww-v76h与修复版本并询问同项目升级授权；未回复前不改依赖。单独59trace检查私有/开发文档违规0、实际production4开发入口404/noCookie通过，不能替代构建通过。详见[当日报告](acceptance/2026-11-17-GHI-completion.md)。

备份3916媒体逐个校验，public0031/0032实际升级，最终原6表哈希不变、public管理员0。独立G三P2/H证据P3均关闭，I无范围内阻断；全角色0/4、0/4、0/1及六链partial不变。J为下一业务包，工程发布风险单列，Q仍暂停。

## 2026-11-17 J—P逐包验收

本轮按原规划核验，不改业务代码、不删除失败范围。完整矩阵、命令入口、历史失败与证据见[J—P验收报告](acceptance/2026-11-17-J-P.md)。实际计数分开登记，跨包/重跑不累加为唯一总数：

| 包 | PostgreSQL | 代表性真实隔离浏览器 | 结论 |
|---|---|---|---|
| J | 12通过 | 1通过 | 预留生成接口联结待核验 |
| K | 逐项最新8通过、2缺项失败；非单次全套结果 | 1通过 | 未通过：视频时间点/私有履约争议 |
| L | 19通过、0跳过 | 1通过 | 业务专项通过 |
| M | 36通过、0跳过 | 1通过 | 业务专项通过，不代表银行到账或上游K放行 |
| N | 57通过、2迁移回归失败 | 1通过 | 测试适配待复验，非已证实成果业务损坏 |
| O | 77通过、1旧schema失败、1宿主条件跳过 | 1通过 | 待复验，部分UI尚未覆盖 |
| P | 既有184通过；新增终止逾期1失败 | 平台10通过；隔离统计1通过，分批运行 | 未通过：终止后仍计入当前逾期 |

J/K/L/M/N/O两宽代表性截图由执行者实际查看；父级另查看M台账与P统计。P初始截图在加载，补就绪断言与新截图后单项通过，原截图/环境搭建失败均保留。N的2失败是旧降级目标被0031保护挡住；O的503尚无底层SQL定论，不强行归为同根因。符号链接宿主1314跳过不能由模拟检查替代。

只读最终核查`.runtime/jp-original-final.log`：原public revision0032，6核心表数量/散列均unchanged，原财务/成果/会话/平台管理员与治理相关表仍0。所有 required 测试会话结束；不改原9001/9002及C隔离演示。不据专项通过增加角色分子或六链通过状态；Q继续暂停，Next16.4.3安全/构建保留项未解除。

## 2026-12-23 样片台界面改版落地（macOS 本机验证）

按 docs/design-review/界面评审与改版方案.md 第5节把改版落到 apps/web：globals.css 统一样片台色板（旧令牌名保留为别名）、登录/注册左右分栏（auth-form.tsx，逻辑与测试钩子不变）、工作区行式列表（workspaces.tsx）、品牌壳层244px协作/管理分组（shell.tsx）、首页今日导语+保留「首页分区」导航与既有状态色（overview.tsx/home.css，去掉滚动进场动画）。业务逻辑、后端与API契约未改。范围外遗留：inbox/library/messaging css 中旧硬编码绿色 #216443 未动（不在第5节范围）。

- 回归先行：新增 apps/web/tests/redesign-contract.test.mjs 六项源码契约（统一令牌/别名、无 :root 覆盖、登录钩子与分栏、壳层导航钩子与分组、工作区行列表钩子、首页钩子/状态色/无 whileInView），实现前确认全红，实现后 6/6 通过。
- `npm run typecheck` 通过；`npm run build` exit 0（production traces 59，私有文件违规0、开发文档违规0）。
- `npm run test --workspace apps/web`：414项，400通过、0失败、14跳过（需专用真实API夹具的环境条件跳过，与既有基线一致）；测试基建修改后复跑仍 400/0/14。
- 三档截图（1440/1024/390，登录/注册/工作区/品牌首页含构造数据）人工查看通过，横向溢出全部为0；产物在 `.runtime/redesign-2026-12-22/screenshots/`。登录分栏三张示意图经像素比对确认与样稿同源（design-lab mountain/forest/camp），页面已标注「示意图片，仅用于设计展示」。
- 完整 e2e（905项，Playwright/msedge，workers 1）在隔离栈运行：新库 brand_content_e2e_20261223（同一PG容器内新建，alembic迁移）、API :9002（仅该实例 AUTH_LOGIN_LIMIT/AUTH_REGISTER_LIMIT=1000）、web :9001（BCP_ISOLATED_PREVIEW=1）。用户 bcp 库与 :3000/:8000 开发服务未动。首轮 883通过/15失败/7跳过（19.5m），日志 `.runtime/redesign-2026-12-22/e2e-isolated.log`。
- 15失败逐项处置（均为 macOS 环境/夹具原因，未发现改版回归）：
  - 6项 Windows 硬编码解释器路径（acceptance-j、accepted-library×2、detail-page、formal-video、page-artifacts、platform-operations）：按 helpers/platform-api.ts 同样方式加 `process.platform` 判断（`.venv/bin/python`；acceptance-j 的 pwsh Expand-Archive 在非 Windows 用 venv Python zipfile 解包）。仅测试基建可移植性修复，不改断言。修复后该6个spec重跑 13/13 通过。
  - 4项缺独立验收夹具（creator-dev-roles×3、navigation:41 的「本地角色验收」链接）：本机从未初始化 apps/web/.private 夹具，接口按设计404。用 scripts/dev-role-demo.mjs --init --confirm-new-workspace（含 --creator）在隔离库初始化品牌/创作者两套四真实角色夹具后重跑：navigation:41 通过、creator-dev-roles:46 通过、:57 因生产演示项目不存在按既有约定跳过；dev-roles.spec 补跑 3通过/1跳过（原「无夹具时404」用例现按既有约定跳过）。
  - 1项 creator-dev-roles:6 仍失败：断言需要 seed-creator-preview.mjs 的三条演示合作，而该脚本把品牌工作区硬编码为原Windows验收机上的 `e45c2e03-…`，本机新夹具无法匹配；不改脚本迁就，记为环境限制（该用例在本机从未具备通过条件）。
  - 4项 plans.spec:81 确认弹窗用例45s超时： Escape 关闭确认弹窗时连同底层计划详情抽屉一起关闭，导致「启用计划」按钮消失。用同一隔离API对 HEAD（改版前，git worktree + :9003）运行相同复现脚本，行为完全一致（Escape 后 dialogs=0、sheet=0、opener count=0），证明是既有缺陷而非本次改版引入；按「保留所有现有行为」未顺手修改，留待单独修复。复现脚本 `.runtime/redesign-2026-12-22/tmp/plans-escape-repro.mjs`。
- 汇总（不把重跑通过累加进首轮总数）：首轮883通过；重跑后新增确认通过 navigation:41、creator-dev-roles:46、dev-roles:8、dev-roles:78 及6个路径修复spec的7个原失败用例；最终未解决失败仅 creator-dev-roles:6（缺原机演示数据）与 plans.spec:81 四例（HEAD 已存在的 Escape 缺陷）。
- 用户预览：在 :3000 开发库注册 preview@local.dev 并构造品牌工作区「山雾咖啡」（简报/项目/待审阅提交+示意图）与空创作者工作区「野岸影像」，均为明确本地预览数据；原有38个测试账户与业务数据未动。
- 本次未提交、未推送；docs/功能说明.md §3.1/§3.2/§14/§8 与 docs/前端组件与设计资源记录.md §17 已在同任务更新。角色验收计数不变：品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）——本次为UI改版，不构成角色验收证据。

### 2026-12-23 追加：plans 确认弹窗 Escape 竞态修复（用户批准）

上节记录的 HEAD 既有缺陷已按用户指示修复。根因：CatalogSheet 的动画封装（@animate-ui）在关闭动画期间保留 force-mount 的 Radix dismissable layer；「取消确认→立即重开→按Esc」时若旧 layer 仍在退出序列中，Escape 会被 Radix 派发给底层抽屉的 layer，把计划详情连同 `?plan=` 一起关闭（插桩证实 close 由 DismissableLayer.handleKeyDown→onDismiss 触发）。修复在 catalog/primitives.tsx 的 CatalogDialog：打开期间于 window 捕获阶段拦截 Escape，`stopImmediatePropagation()+preventDefault()` 后按原 busy 守卫关闭自身；事件不再到达任何 document 级 dismissable layer。取消按钮、关闭按钮、busy 阻断与焦点归还行为不变；同组件的目录/计划所有确认弹窗一并受益。

- 回归先行：redesign-contract.test.mjs 新增第7项契约（window 捕获监听 + stopImmediatePropagation + busy 守卫），实现前确认红，修复后 7/7 通过。
- 插桩复现（`.runtime/redesign-2026-12-22/tmp/escape-detail3.mjs`，无等待连续操作）：修复前 Esc 后 `?plan=` 清空、抽屉关闭、按钮消失；修复后 Esc 只关确认弹窗，`?plan=` 保留、抽屉 data-state=open、「启用计划」按钮仍在。
- 隔离栈重跑 plans.spec 全文件 12/12 通过（含原4个45s超时用例）；typecheck 通过；web 单元 415项 401通过/0失败/14跳过；`npm run build` exit 0（traces 59，私有/开发文档违规0）。相关弹窗密集 spec（catalog/brand/detail-page-ui/design-lab）回归 87/87 通过（1.7m，日志 e2e-escape-related.log），无回归。
- docs/功能说明.md §10.4 与 §8 变更表已同步该修复；未提交、未推送。

### 2026-12-23 追加：模块视觉统一收尾（用户批准）

11 个模块 CSS（inbox / messaging / accepted-library / complaints / reporting / platform-accounts / public-governance / platform-operations / project-execution / brand-workflow / plans）的局部色板改为指向全局样片台令牌的别名；退役旧绿 #216443/#236445/#28664b/#395e4c/#326344/#405b49/#375542 与旧墨灰硬编码全部清除，白底改 var(--sheet)，状态色统一 --ok/--warn/--danger 及 wash。platform-operations 原引用未定义的 --text/--accent/--border/--surface（一直靠过期 fallback），现在在 .po 上显式定义并指回全局。execution.css 的过期 --cat-* fallback 移除（catalog 作用域已提供）。保留：home/workflow 的 #d9ac38/#d98c8c 状态线（brand.spec 断言）、plans 日历三类内容色相（类别编码）、design-lab 试样与 dev 选择器自有外观。仅颜色观感变化，无行为/权限/文案改动。

- 回归先行：契约测试第8项（退役色清单 + 别名断言 + po 令牌定义 + wash 断言 + workflow 状态线保留），实现前红，实现后 8/8 通过。
- typecheck 通过；web 单元 416项 402通过/0失败/14跳过；`npm run build` exit 0（traces 59，私有/开发文档违规0）。
- 隔离栈 e2e：覆盖全部11个改动模块的21个 spec（inbox/messaging/library×4/complaints×2/reporting×3/platform-accounts×2/public-governance×2/platform-operations/plans/brand/brand-closure/u06）**299/299 通过**（4.1m，日志 e2e-unify.log），零失败零跳过。
- 截图：通知/会话/成果/统计四页 1440/390 人工查看为统一样片台观感，横向溢出全0（screenshots/unify-*.png）。平台三页由对应 spec 的像素/溢出断言覆盖，未单独截图。
- docs/功能说明.md §14 与 §8 变更表、docs/前端组件与设计资源记录.md §17 已同步。未提交、未推送；角色计数不变。

### 2026-12-23 追加：AI 合成演示素材生成与上传（用户批准）

- 本机安装 ComfyUI 0.50.0（`~/ComfyUI`，独立 Python 3.12 venv，torch 2.16 MPS）+ RealVisXL V5.0 fp16（6,938,065,488 字节，8路分段下载后拼接，字节数与源一致）。生成15张演示图（seed=42，28步 dpmpp_2m karras CFG6；商品/场景 1024×1024，横幅 1344×768），人工拼图质检：无乱码文字；帐篷上有AI生成小三角标记（非真实logo）、键盘为青色键帽而非背光效果，两处瑕疵如实登记。素材包与提示词：`docs/design-review/demo-assets-pack.zip`、`docs/design-review/ai-asset-prompts.md`。
- 上传目标为独立角色验收工作区 `e174ab15-4d57-4327-b600-67c01efadabd`（dev-roles 私有夹具，库 `brand_content_e2e_20261223`）。该库当时无演示目录：以验收所有者身份通过正常 API（POST brands/products，均带「· 演示」与AI合成说明）新建3品牌9商品，再 POST catalog/media 上传15张JPG（9张挂商品、6张品牌级）。全部 201；上传台账 `.runtime/demo-asset-upload-20261223.json`。
- 验证：登录会话经认证 content 路由逐张读回，15/15 实际解码成功（PIL load），尺寸与源一致；列表接口按品牌/商品归属计数 15/15。字节级 SHA256 与本地不逐字节相同——上传管线按既有安全设计重编码净化（services/catalog_media.py 解码→exif_transpose→convert→重保存），属预期行为而非损坏。
- 环境说明：主 API(8000) 指向 `bcp` 业务库，未动；另起第二实例(127.0.0.1:8001) 指向验收库完成上传，未改任何原业务记录。原计划的 catalog_demo 直连种子命令被权限层拦截，改走正常 API 等价完成（未建 SKU/分类，素材上传不依赖它们）。docs/功能说明.md §8 变更表已同步。未提交、未推送；角色计数不变。

### 2026-12-23 追加：九角色共同前置矩阵（§4.1 缺口补证）

- 新增 `tests/e2e/roles-prerequisites.spec.ts`：按 4 品牌角色 + 4 创作者角色 + 平台管理员参数化，共 9 个用例。每个用例经 `platformFixture` 在独立 PostgreSQL schema（真实 API，非内存替身）中构造账户与工作区，公共 schema 与开发者本机业务数据不受影响。
- 每角色覆盖：①无工作区登录落点 `/workspaces` 空态；②匿名邀请链接→「登录并继续」→登录后回到 `/invite`→确认加入→成员页（邀请续作优先于其他落点；接受后凭据捕获清空）；③多工作区记忆落点（记忆优先→清空记忆回列表→访问二号区更新记忆→失效记忆回列表）；④`login?next=` 深链登录后继续原受保护页面；⑤成员页真实加载态→注入 503 失败显示「服务暂时不可用」+「返回工作区列表」→重试恢复；⑥角色对应真实页面的版本冲突（品牌 owner/admin 编辑品牌、品牌 member 编辑商品、创作者 owner/admin 保存档案、创作者 member 保存作品草稿均先由他人并发改版本，断言冲突文案且创作者草稿保存钮禁用）或只读拒写（viewer 页面只读提示 + 后端 403 双证）；⑦重复提交防护（owner/admin 重复邀请同邮箱 409 文案；已接受邀请重放显示终态不可复用）；⑧权限降级/移除：非 viewer 降为 viewer 后管理导航与写按钮消失、重登录落 `/overview`；移除后旧页面「工作区不存在或已没有访问权限」+返回列表、记忆失效回落唯一剩余工作区；owner 自身受保护（无退出入口、后端拒自降/自退）并对真实成员执行降级/移除验证旧页面失权。
- 平台管理员用例：门户落点优先于工作区记忆；`/platform/operations` next 续作；工作区深链登录后仍回平台门户；列表 503 失败重试恢复；确认弹窗打开期间外部并发办理→409 自动核对最新快照（状态/原因清空/按钮翻转，与 platform-accounts-ui 契约一致）；传输失败但服务端已提交→「办理结果未知」仅可原请求重试，重试请求体逐字节相同、办理历史不增；同 request_id API 重放返回原 operation 不二次跳变；撤销授权后页面清空「访问已失效，账户资料已清空」。
- 结果：**9/9 通过（1.4m，日志 .runtime/redesign-2026-12-22/tmp/matrix-final.log）**；相关回归 roles-home-navigation / roles-platform-admin / accounts / invitation-decline / workspace-leave-stale / roles 共 **22/22 通过（43.4s，matrix-regression.log）**。运行于隔离栈 :9001/:9002（库 brand_content_e2e_20261223），用户 :3000/:8000 未动。
- 调试过程中修的是测试自身问题（直连 API 缺 Origin 头、API-only 登出未清 SPA 会话、路由中途 unroute 竞态、目录页需先切「品牌档案」标签、平台未知态需「服务端已提交+传输失败」注入而非纯 abort），**未发现产品行为缺陷**；所有断言按现有实现契约成立。
- 口径：本矩阵补齐 §4.1 所列九角色共同前置证据，但 §4.2 各角色业务缺口（U05 双边收尾/归档、U06 来源失效、真实完整表单链等）仍在，**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）不变**，不因本矩阵上调。平台「发布前审核」「安全日志」仍未实现，首次公共平台管理员授权仍待用户决定。未提交、未推送。

### 2026-12-23 追加：平台范围/授权与卫生项决策（用户拍板）

- 平台端「发布前审核」「安全日志」：**用户决定暂不实现**，维持发布后治理 + 用量/清理现状；两项目标功能继续如实标记未实现（features.json S00-10 partial 不变）。
- 首次公共平台管理员授权：**用户决定暂不授权**。主业务库 `bcp` 继续没有平台管理员；平台角色验收全部走隔离夹具（isolated-platform-api）。公开注册不能自授平台权限的约束不变。
- 隔离验收库 `brand_content_e2e_20261223`：**用户决定保留**（内含 AI 演示素材、品牌/创作者验收夹具与 e2e schema）。本轮结束时隔离栈 :9001/:9002 已按 pid 停止，库保留在 Docker 容器内；用户 :3000/:8000 开发栈全程未动。
- 分支 `feat/module-01` 的两个已落地提交（b5d5a29、f799b4d）：**用户决定暂不推送**；本轮新增 roles-prerequisites spec 与文档更新也留在工作树，未提交。

### 2026-12-23 追加：U05 多角色真实页面补证（§4.2 U05 缺口）

- 缺口定性：核对 §4.2 与 12-19 正式关闭复核后确认，U05 双边收尾/归档、归档后只读与再修改拒绝已由 `u05-change-finance.spec.ts:299-409` 真实页面覆盖（12-19 复核已认定）；本轮剩余缺口为**证据缺口而非实现缺失**——品牌成员变更提议只在模块专项不在 U05 链、变更双确认/拒绝、争议全生命周期、双边终止在统一链多为 API 动作、终止被待处理变更阻塞与归档后只读缺少品牌管理员真实页面证据。后端与前端实现均已存在，本轮未改任何产品代码。
- 新增 `tests/e2e/u05-roles-pages.spec.ts`（单用例，platformFixture 独立 PostgreSQL schema，8 账户：品牌 owner/admin/member/viewer + 创作者 owner/admin/member/viewer，一条已确认双边合作 + 一条收尾合作），十段真实页面证据：
  ①品牌**成员**在合作变更页真实表单提出改期提议（含确认弹窗），页面显示「变更提议已登记」、本人无「确认本方同意/拒绝变更」按钮、有「撤回提议」，API 确认仍 403；②品牌 viewer 变更页只读（四类按钮全无）；③待处理变更阻塞终止：品牌管理员在合作详情终止区真实填写并提出，确认弹窗内**保持可见**错误「请先处理待审提交和未完成的变更，再确认终止合作。」，后端终止记录仍为空（零写入）；④品牌管理员真实页面拒绝成员提议（拒绝原因入历史、金额不变），成员旧页面刷新见「已拒绝」；⑤品牌管理员真实表单提出增项（+50元、新交付日、新增交付项），双方管理员分别真实页面「确认本方同意」，中途品牌单方确认时约定不变且归档阻断含 pending_changes，双确认后已生效、金额 20000/交付 2 项/日期与范围双侧更新；⑥创作者 member 可见提出入口但无确认钮、创作者 viewer 全只读；⑦争议真实页面全生命周期：品牌管理员发起（归档阻断含 pending_disputes）→创作者管理员追加讨论→品牌管理员记录解决（阻断解除）；双方成员页面「当前仅可查阅记录」且无任何写按钮；⑧终止真实页面：品牌 member/viewer 无终止表单（暂无终止记录），品牌管理员提出并确认本方（dl 显示品牌已确认/创作者待确认）→创作者管理员确认本方→双方页面「已双边确认终止」，争议区转只读；⑨终止后双方管理员变更页均显示锁定提示且无提出按钮；⑩第二条合作创作者管理员真实页面确认本方收尾→品牌**管理员**（此前证据为所有者）真实页面归档项目→刷新后已归档徽标、无归档/新建任务按钮，变更页锁定提示、合作详情无终止区、争议只读，创作者页面「合作已归档」无新建制作任务。
- 结果：新 spec **1/1 通过（15.8s，日志 .runtime/redesign-2026-12-22/tmp/u05r-sixth.log）**；相关回归 u05-change-finance + bilateral-changes 全文件 + 新 spec 共 **6/6 通过（33.2s，u05r-regression2.log）**；`tsc --noEmit --strict` 对新 spec 通过。运行于隔离栈 :9001/:9002（库 brand_content_e2e_20261223，API 以 AUTH_LOGIN_LIMIT/AUTH_REGISTER_LIMIT=1000 受控测试环境启动），用户 :3000/:8000 与主库 `bcp` 未动。
- 调试修的均为测试自身问题：状态徽标 span 的可访问文本与子串匹配不符改用 CSS 定位；`.dispute-record > header` 误把 article 自身当父级（应为 `.dispute-toolbar` 后代）；filter({has}) 内层定位器误根植于 panel（改根植于 page）；首轮 regression 4 个模块用例失败系 :9002 API 未启动（环境），启动后全绿。**未发现产品行为缺陷**。
- 口径：本轮补齐 §4.2 中 U05 的「品牌成员变更提议入统一链」「变更/争议/终止多角色真实页面」「品牌管理员终止阻塞与归档后只读页面」证据；U05 其余角色级缺口（完整表单链其他模块、成员移除/降级分支等）仍在，**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）不变**。未提交、未推送；本轮结束时隔离栈按 pid 停止（web 98585、api 99534），库保留。

### 2026-12-23 追加：P0 第一批真实联调（X-01 跨链权限失效 + U06-01 成果库真实表单 + U03-01 不可用时段真实页面）

- 依据 `docs/acceptance/2026-12-22-U01-U06-integration-backlog.md` §9 P0 第一批执行；全部使用 `platformFixture`/`creativeFixture` 真实隔离 PostgreSQL + 真实页面 + 真实 API，无 route mock。U04-01/U04-02 属主控产品/范围决策，本批未触碰。
- **X-01**：新增 `tests/e2e/role-chain-permissions.spec.ts`（476 行，5 用例，每链独立 schema），复用 `u02-role-permissions.spec.ts` 的「真实页面→移除/降级→陈旧 403/404→reload→重新登录」结构，补齐 U01/U03/U04/U05/U06 五链：
  - U01：品牌成员/只读被移除后计划页 shell 回退、GET/POST 真实 404 `workspace_not_found`、工作区列表排除、重登录空选择器。
  - U03：创作者成员被移除后制作/策划/资源三页真实拒绝——策划刷新 404 且「保存草稿」消失、资源详情陈旧不可用提交真实 404 `resource_not_found`（资源端点统一映射，非 workspace_not_found）、确认弹窗内保留错误；另一成员降级 viewer 后策划无保存钮（API 403）、资源详情无登记/编辑钮（API 403）、制作页无新建任务，重登录落 `/overview` 只读身份。
  - U04：详情页受派成员被移除后陈旧保存草稿确认真实 404、面板清空标题输入、导出/写 API 404、服务端草稿不变；任务移交管理员后（受派人被移除会使 can_submit 失效，须先 PATCH 重新分派）降级 member 的管理员陈旧正式提交真实 403「你没有执行此操作的权限。」，重载重选版本后无正式提交控件但保留个人编辑（降级者仍是受派人，载入此版可用），API 提交 403、版本数不变。
  - U05：品牌管理员降级 member 后陈旧财务刷新真实 403 → 「权限已失效，内部财务数据已清空。请重新核对管理权限。」；合作页争议转只读、终止区「暂无终止记录」；陈旧变更确认真实 403 弹窗可见、变更保持待确认；重载后无确认/拒绝钮但保留成员提出入口；再移除后陈旧刷新变更记录真实 404、shell 回退、撤回 API 404、重登录空选择器。
  - U06：成果库成员被移除后陈旧刷新真实 404 → 「当前内容或权限已失效，私有数据已清空。」、详情区清空、API 404、重登录空选择器；管理员降级后陈旧批准真实 403 同样清空、复用保持待审批、重载后无登记/批准/拒绝/他人取消钮、API decision/register 403、读仍可用。
  - 结果：**5/5 通过（24.8s，日志 .runtime/redesign-2026-12-22/tmp/x01-final.log）**。
- **U06-01**：新增 `tests/e2e/u06-library-actions.spec.ts`（412 行，2 用例），真实页面补齐此前仅 mock+API 的拒绝/取消/归档/政策修改：
  - 用例一（拒绝/取消）：viewer 与非申请人成员在真实复用详情无取消/批准/拒绝钮且 API 403；申请人真实页面「取消申请」（办理原因→核对办理→确认提交）→ 已取消 + API cancelled + 下载 409 `library_locked`；管理员真实页面「拒绝复用」→ 已拒绝 + 决策原因入详情 + 下载 409；两个陈旧表单分支——管理员拒绝表单开着时申请人先 API 取消 → 确认真实 409、弹窗错误「当前版本或范围已变化，本次确认停用」、确认钮禁用、**输入的原因保留**、「重新读取当前记录→核对后继续编辑」恢复流；申请人取消表单开着时管理员先 API 拒绝 → 同样 409 停用、输入保留、记录保持已拒绝。
  - 用例二（归档/政策）：viewer 真实成果详情无修订/归档/申请钮且 PATCH 403；成员真实页面「申请复用」（目标类型→计划内容项、选目标、用途→核对申请→确认提交）、管理员真实页面批准（原因+已核对勾选）→ 已批准 + 真实下载 200 zip；管理员真实页面「归档成果」→ 已归档、默认列表隐藏、「已归档」勾选后可见、新申请 API 409 `library_locked`、**既有已批准下载仍 200**；真实页面「恢复成果」解锁；陈旧批准分支——批准表单开着时政策先经 API 收窄 → 确认真实 409 停用、原因保留、重读后 scope_current=false；旧批准下载 409 `library_scope_conflict`、成员页面「已变化，须重新申请」且无下载钮；管理员真实「修订成果政策」表单改使用范围+勾选小红书+重新确认使用权 → PATCH 200、详情显示新范围与「网站、小红书」、修订历史 V 最新入档；按新政策真实页面重新申请（小红书目标）→ 批准 → 真实下载 200、成员页「仍符合」。
  - 结果：**2/2 通过（15.9s，u06-final.log）**。
- **U03-01**：新增 `tests/e2e/u03-unavailability-pages.spec.ts`（177 行，1 用例，creativeFixture），九段真实页面证据：①成员在本人人员资源详情真实登记不可用（时间+原因→核对不可用时段→确认登记不可用）→ 列表「不可用 ·」+ API 落库；②整页刷新重开详情仍在；③成员对他人人员/设备资源无登记/编辑钮且 API 403；④viewer 只读提示、无任何写钮、登记/取消 API 403；⑤管理者周历真实「登记不可用」卡片可见并可点开同一详情（含取消钮）；⑥重叠预约真实「检查冲突」显示「存在登记冲突，不能预约。」+ 冲突项含原因、核对预约禁用、直接 API 预约 409 `schedule_conflict`；⑦成员真实页面「取消不可用」→「已取消 ·」历史保留、取消钮消失、API cancelled=true；⑧同一预约对话框重查「检查通过」→ 真实创建成功、周历不可用卡片消失；⑨陈旧登记分支——确认前另一管理者先 PATCH 资源 → 真实 409 `resource_version_conflict`、弹窗「资源版本已变化。」、确认钮禁用、**输入原因保留**、关闭走「放弃不可用草稿」确认、零写入。结果：**1/1 通过（4.7s，u03a-third.log）**。
- **合并回归**：accepted-library（5）+ resource-scheduling（6）+ role-chain-permissions（5）+ u02-role-permissions（2）+ u03-unavailability-pages（1）+ u06-accepted-library（1）+ u06-library-actions（2）共 **22/22 通过（1.4m，p0-batch1-regression.log）**；`apps/web` `tsc --noEmit` 通过。运行于隔离栈 :9001/:9002（库 brand_content_e2e_20261223），用户 :3000/:8000 与主库 `bcp` 未动。
- **唯一产品代码改动**：`apps/web/src/components/accepted-library/content.tsx` 为四个表单下拉（正式验收来源/成果类别/目标类型/复用目标）补 `aria-label`。原因：包裹式 `<label>` 对 `<select>` 的可访问名会连带选项文本，自动化与读屏无法按标签名定位；纯可访问性补充，值、选项、行为、校验与样式均不变（3 行 diff）。其余调试修的均为测试自身问题：目标类型需先切「计划内容项」、资源详情循环误用旧 dialog 定位器、waitForResponse 二次 await、创意草稿需真实版本号（422 先于 403）、U04 受派人移除须先移交任务、重载后版本选择器回落草稿需重选、财务 403 清空文案与非管理者渲染文案不同。**除上述 aria-label 外未发现产品行为缺陷**。
- 口径：本批补齐 backlog X-01（含 U01-06/U03-06/U04-04/U05-07/U06-05 子项）、U06-01、U03-01 的真实页面证据；未覆盖边界如实保留——X-01 未覆盖 owner 结构性保护以外的全部角色转换组合（X-02 仍 P1）、U06-01 未覆盖来源文件丢失下的表单分支（已有 API 级证据）、U03-01 未覆盖不可用与既有预约反向冲突的页面分支（resource-scheduling.spec API 级已有）。**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）不变**。未提交、未推送；本轮结束时隔离栈按 pid 停止（web 1988、api 1994），库保留。

### 2026-12-23 追加：P1 第二批真实页面补强（U04-03 + U05-01..05 + U06-02/03 + U03-02/03/05 + X-02）

- 依据 `docs/acceptance/2026-12-22-U01-U06-integration-backlog.md` §9 P1 第二批执行；全部使用 `platformFixture` 真实隔离 PostgreSQL + 真实页面 + 真实 API，无 route mock 计入证据（迟到响应仅用 route 挂起真实 GET 的传输时序，响应体仍由真实 API 产生）。U04-01/U04-02 属主控产品/范围决策，本批未触碰。
- **U04-03**：扩展 `tests/e2e/u04-detail-page-revision.spec.ts:339-432`，同一正式提交上新增图片区域批注段：品牌管理员真实页面鼠标拖选区域（按 naturalWidth 缩放换算，X≈20%/宽≈35%）→ 键盘百分比输入（20/15/35/40）→ 添加批注确认弹窗取消零写入 → 确认后 API target 精确等于 {kind:'image', x:0.2, y:0.15, width:0.35, height:0.4}；创作者成员同一提交页看到相同区域（API target 全等）→ 真实页面「标记已处理」；创作者 viewer 同区域只读（此版本只读、无处理/添加钮）；品牌刷新后「解决批注」→ 整页重载百分比不漂移（target 仍 0.2/0.15/0.35/0.4，events [creator addressed, brand resolved]），验收数量不因批注处理漂移（仍 0）。**1/1 通过（18.9s，u0403-second.log）**。
- **U05-01..05**：新增 `tests/e2e/u05-full-chain.spec.ts`（623 行，单用例 timeout 420s，7 账户同链：品牌 owner/admin/member + 创作者 owner/admin/member/viewer），七段：①U05-01 创作者管理员真实页面提出「English detail page」变更（+30元/新交付日/detail_page 新交付项），取消零写入、待确认期间终止 409 `termination_pending_work` 且归档阻断含 pending_changes、品牌成员无确认钮且 API 403，双方管理员真实页面分别确认后已生效（金额 18000/2 项/terms_version+1）；②U05-02 新范围任务真实页面创建/成员草稿（品牌不可见）/viewer 只读/所有者正式提交（取消零写入），品牌真实页面验收后金额与条款不漂移；③U05-03 三段终止全流程：待审提交阻塞（页面弹窗内错误）、活跃预约阻塞（弹窗内新文案「仍有有效的资源预约…」，取消零写入）、同提议重放幂等、条款变更使旧签名失效（「项目约定版本已更新，请先驳回旧变更，再依据最新约定重新提出。」弹窗错误）、真实页面撤回后可重提且旧签名版本 409、第一签名者被降级后第二签名被拒（`termination_signer_ineligible` 文案）、现任管理者重提双签生效（保留 0/释放 2 入 dl）；终止后制作/收尾/归档/变更/争议全部页面只读 + API 409；④U05-04 双侧真实财务表单：品牌预算/事项/分次付款/凭据图片上传（取消零写入）/作废恢复余额/CSV 导出，付款草稿开着时另一管理者先 API 结算 → 真实 409、确认钮禁用、输入保留、「重新读取当前项目→核对后继续编辑」恢复后成功；创作者预算/变更记账（同 request_id 重放幂等、异 id 409 `finance_source_conflict`）/部分收款/CSV；双侧成员页面拒绝文案 + API 403；双方台账互不含对方行；⑤U05-05 争议全生命周期真实页面：发起（取消零写入）→对方追加→刷新后记录解决→重开（取消零写入，归档阻断恢复）→26 条记录真实分页（较早/最新往返）→viewer 只读→最终解决阻断解除。**1/1 通过（1.2m，u05f-seventh.log）**。
- **U06-02/03**：新增 `tests/e2e/u06-creator-download.spec.ts`（310 行，单用例），同链：创作者任务创建/成员草稿/所有者提交 V1 → 品牌真实页面退回 → 成员修订重提 V2 → 旧版本审核 API 409 `submission_not_reviewable`、验收弹窗开着时另一管理者先验收 → 真实 409 弹窗「其他成员已修改此资料」+「关闭并核对最新资料」、重复审核 API 409；仅验收 V2 成为可登记来源（V1 登记 404），创作者所有者真实页面登记（重复登记 409）、成员真实页面申请复用（目标类型仅项目）、viewer 申请 API 403、待审批任何人下载 409 `library_locked`；所有者批准（原因+核对勾选）后**所有者与 viewer 都真实页面下载用途包**（download 事件 accepted-assets.zip + 「用途包已下载。」），另加 viewer 直连后端下载正向断言（U06 关闭预审指出的缺口）；zipCheck 用 python zipfile 校验包内 usage.json/manifest.json、文件名唯一、无 media_id 泄漏、无绝对/穿越路径；跨工作区隔离：品牌读创作者私有成果/下载 404，创作者库仅自己的 1 条。**1/1 通过（11.8s，u06c-first.log）**。边界如实记录：成果库无「记录导出」功能，受控 ZIP 是唯一导出面，已在 spec 头注明。
- **U03-02/03/05**：新增 `tests/e2e/u03-real-chain.spec.ts`（516 行，单用例 timeout 600s，同一 projectId 贯穿），十段：①成员真实页面策划草稿（脚本段/分镜/参考图勾选，保存取消零写入）、无提交钮、品牌 draft 为 null，所有者提交（取消零写入）、品牌要求修改、成员修订；②陈旧策划保存：成员本地输入保留时另一管理员先 API 保存 → 真实 409 弹窗「策划或项目版本已变化」+ 确认禁用 + 输入保留，重载 rebase 后保存成功，所有者重提、品牌确认方案（revisions[0] confirmed / revisions[1] changes_requested）；③任务真实页面创建指派 + 策划「关联任务」确认关联（数量/状态不漂移）；④排期真实页面：新建资源（取消零写入）、新建预约关联项目/任务（检查冲突→核对→取消零写入→确认 200，2 资源）；⑤真实重叠预约「存在登记冲突，不能预约。」+ 核对禁用 + API 409 `schedule_conflict`；改期草稿开着时所有者先 API 改期 → 真实 409「本次确认已停用，输入保留」+ 确认禁用 + 取消后输入保留 +（recover() 自动重查后状态重现但确认仍禁用）显式重查→确认 200；⑥U03-05 受派成员降级 viewer：旧任务页无保存/安排钮 + API 403，周历预约卡「人员已不符合预约资格」、详情「资格失效」，真实改期换人（原摄影师可取消勾选）→ warnings 空；任务安排表单降级者不可选 → 真实转交 member2；brand_task_id 提交前为 null、品牌 POST tasks 409 `external_project_read_only`、品牌看板如实「暂无任务」、列表无新建任务钮；预约仍指向同一任务、数量不变；⑦member2 真实页面草稿上传（buffer 形式）、所有者正式提交（取消零写入）→ 品牌看板出现任务 +「外部创作者负责」、品牌 PATCH 镜像 409 `external_task_read_only`；⑧迟到响应守卫：挂起所有者页真实 GET（route.fallback 相位模式，不 unroute）期间品牌 API 验收 + 批注只读（此版本只读/can_write false），释放旧读后刷新状态不回退（已验收/accepted_quantity 1）；⑨真实归档品牌：脏草稿保存真实 409 `catalog_archived` 页面错误可见 + 输入保留，整页重载草稿从 sessionStorage 恢复（读路径不受归档影响，见下边界），归档期间再保存仍被拒，恢复品牌后同一输入保存成功，脏草稿阻塞收尾 → 放弃修改弹窗确认；⑩双边收尾：取消备用任务、取消预约、确认本方收尾、品牌真实页面归档项目，创作者重载「合作已归档」无新建任务，API 建任务 409 `project_locked`。**1/1 通过（17.1s，u03r-eleventh.log）**。
- **X-02**：新增 `tests/e2e/role-conversion-matrix.spec.ts`（312 行，3 用例）：①所有者驱动矩阵——品牌 admin→member→viewer、member→viewer、viewer→admin 任命（新管理员真实登录落 admin 首页）；创作者 admin→viewer、member→viewer、viewer→member（真实登录落 member 首页），每次页面改角色后 API 成员表与本人工作区列表双向核对；②管理员作为操作者——成员页对所有者/其他管理员/本人分别显示 所有者/无操作/本人 且无操作钮，PATCH+DELETE 三目标全 403、授予 admin 与邀请 admin 均 403；管理员真实页面 member↔viewer 转换成功；所有者降级开着页面的管理员后，其刷新页面无管理钮 + API 403；纯 viewer 无任何管理面 + API 403；③工作区记忆跨角色变化——同创作者双工作区记忆第二区，降级 viewer 后重登录仍落同一工作区 viewer 首页（记忆保留），升回 member 同理；混合品牌 admin+创作者 member 记忆创作者区，品牌侧降级不影响记忆落点，创作者侧再降级仍落同区 viewer 首页。owner 结构性不可移除与移除→选择器回退由 role-workspace-lifecycle.spec.ts 既有证据覆盖，未重写为「移除通过」。**3/3 通过（19.3s，x02-third.log）**。
- **合并回归**：u03-real-chain（1）+ u03-unavailability-pages（1）+ u04-detail-page-revision（1）+ u05-full-chain（1）+ u05-change-finance（1）+ u05-roles-pages（1）+ u06-creator-download（1）+ u06-library-actions（2）+ u06-accepted-library（1）+ role-conversion-matrix（3）+ role-chain-permissions（5）+ role-workspace-lifecycle（4）+ integration-role-transitions（4）+ u02-role-permissions（2）共 **28/28 通过（3.8m，p1-batch2-regression2.log；首轮 p1-batch2-regression.log 27/28，唯一失败为 U05 财务确认竞态，测试侧修复后全绿）**；`apps/web` `tsc --noEmit` 与新增/扩展 spec `tsc --noEmit --strict` 均通过。运行于隔离栈 :9001/:9002（库 brand_content_e2e_20261223），用户 :3000/:8000 与主库 `bcp` 未动。
- **唯一产品代码改动**：`apps/web/src/lib/api.ts` codeMessages 增加 `termination_active_bookings` 中文文案（1 行）。此前该错误码落到 409 通用兜底「当前状态已变化或记录已存在，请刷新后重试。」，用户看不出须先取消预约；阻塞规则与后端不变。其余调试修的均为测试自身问题：page 级 route 必须 fallback 而非 continue（continue 跳过夹具 context 路由打到共享栈导致 401 登录跳转）、挂起中不得 unroute（会自动 continue 在途请求），改相位标志模式；Next.js 路由播报器使裸 getByRole('alert') 严格模式冲突需 filter；品牌单条 GET 不存在需读列表；brand_task_id 首次正式提交才创建（提交前看板如实为空）；归档品牌只锁写路径（creator_production_common.get 仅 write=True 时 active_brand），读路径与重载仍可用，原「归档后整页加载失败」设想不符合真实设计，已改为验证真实写失败+草稿保留+恢复后可保存；成员行所有者徽标与操作列文案重复需按 .actions-cell 定位；X-02 对已是 viewer 的成员再次改 viewer 会因保存钮禁用挂起，删除冗余写；合并回归首轮 U05 财务段偶发失败（确认弹窗关闭与结算提交落地存在一拍竞态，读台账早于提交），已为全部财务确认动作补 waitForResponse 后复跑。**除上述文案补充外未发现产品行为缺陷**。
- 口径：本批补齐 backlog U04-03、U05-01/02/03/04/05、U06-02/03、U03-02/03/05、X-02 的真实同链页面证据。未覆盖边界如实保留——U03 真实「刷新失败→重试」分支需合作不再 confirmed（终止/归档链已有只读证据；creator-production.spec.ts 的 503 为路由注入，不计真实 API）；U06 无记录导出功能（受控 ZIP 为唯一导出面）；X-02 未覆盖平台管理员参与的转换（平台授权仍按用户决策暂不开通）；各链专属权限失效已由 P0 批 X-01 覆盖，本批未重复。**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）不变**。未提交、未推送；本轮结束时隔离栈按 pid 停止（web 9445、api 9446），库保留。

### 2026-12-23 追加：P0/P2 范围决策登记（U04-01 / U04-02 / U01-04，主控选项确认）

- 主控通过选项确认三项决策，记录于 `docs/acceptance/2026-12-23-P0-decisions-U04-U01.md`：**U04-01 选 A**（来源冻结确认为产品边界，不立项双边来源修订，零代码，关闭口径用组合证据）；**U04-02 独立专项＋补全生命周期**（视频不并入 U04 主链，U04-05 转为明确排期的 P1 测试项，尚未执行）；**U01-04 记为品牌内部提案能力**（不进公开链，零代码）。
- 本次仅登记决策与同步文档口径（backlog 三行与批次说明、功能说明 21.4/57/11 节与变更行）；未改任何产品代码或测试，未运行测试。**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）不变**；U04-05 生命周期补证完成前，不得把 formal-video 独立通过写成 S10 全生命周期通过。

### 2026-12-23 追加：P1 第二批＋范围决策独立复核（用户要求验证）

- 复核范围：已提交 5042d12（P1 第二批 5 个测试文件＋api.ts 文案）与未提交的三项范围决策文档。重启隔离栈（web pid 27141 :9001，`BCP_ISOLATED_PREVIEW=1` 独立 distDir；api pid 26839 :9002，AUTH_LOGIN_LIMIT/AUTH_REGISTER_LIMIT=1000，库 brand_content_e2e_20261223），用户 :3000/:8000 与主库 `bcp` 未动。
- 结果：`apps/web` `tsc --noEmit` 通过；5 个新增/扩展 spec `tsc --noEmit --strict` 通过；14 个 spec 文件合并回归**再次 28/28 通过（3.8m，p1-verify-rerun.log）**，与提交时结果一致，无偶发失败。
- 文档引用逐条核对：决策记录引用的 `u04:95-99`（409 bilateral_change_required）、`brand.spec.ts:527`、`test_brand_internal.py:118`、`test_cooperation_changes.py:64-100`（断言 current_source_snapshot 不变）、`formal_videos.py` video_task_required、来源文档 §1.5/§2.2 均属实。发现并修正一处自身引用错误：功能说明 21.4 决策段原写「内部项目的来源修订机制（第10节）」，实际「纠正项目资料」在第19节，已改为第19节。
- 本轮结束时隔离栈按 pid 停止（web 27141、api 26839），库保留。角色计数不变（0/4、0/4、0/1）。

### 2026-12-23 追加：P1 尾批真实页面补证（U04-05 + U02-04 + U01-01/02，用户「执行」）

- 依据 backlog §9 与三项范围决策的排期执行；全部使用 `platformFixture` 真实隔离 PostgreSQL + 真实页面 + 真实 API，无 route mock 计入证据；过期 UI 仅推进浏览器时钟（package-g 先例），服务端时间不动、始终权威。重启隔离栈（web pid 28852 :9001，`BCP_ISOLATED_PREVIEW=1` 独立 distDir；api pid 28825 :9002，AUTH_LOGIN_LIMIT/AUTH_REGISTER_LIMIT=1000，库 brand_content_e2e_20261223），用户 :3000/:8000 与主库 `bcp` 未动。**本批零产品代码改动**，全部调试修正为测试自身。
- **U04-05**：扩展 `tests/e2e/formal-video.spec.ts`（236 行，timeout 300s），在原品牌创建/播放/时间点/取消之后补齐完整生命周期：创作者真实页面处理批注（处理说明必填、取消零写入、waitForResponse 确认真实 POST）→ 创作者可自著「视频时间点意见」（修正原稿疑点：创作者 canWrite 时可见 composer）→ 创作者 viewer 只读 + API 403 → 创作者不能解决品牌批注（403 forbidden）→ 品牌真实页面解决（events [['creator','addressed'],['brand','resolved']]）→ 品牌 viewer 只读 → 验收后双侧 feedback_locked、迟到上传/提交 task_locked。新增数量边界段：约定 2 条只验收 1 条时「确认本方收尾」禁用 + `#production-closeout` 含「交付数量尚未验收齐全」+ API complete 409 `project_incomplete`；复用已验收视频上传 201 但提交 409 `video_proof_reused`；用 av 生成真实不同第二条视频（亮度序列不同）走第二任务上传/提交/验收 → accepted_quantity 2 → 收尾开放 → 真实弹窗双侧收尾 → 任务页只读/已解决、status API 409。**1/1 通过（11.9s，u0405-second.log）**。
- **U02-04**：`tests/e2e/u02-role-permissions.spec.ts:441` 新增第 3 用例（174 行）。降级前打开五类旧页并填入内容：成员报价编辑器（方案说明/报价备注）、成员作品编辑弹窗（标题）、管理员旧版公开档案（专长）、管理员合作列表与详情。API 降级两人为 viewer 后：陈旧报价保存 POST 403 输入保留且所有者侧 quotes 为 0；作品弹窗内保存 PATCH 403 报错在弹窗内、标题保留、取消保留服务端草稿；档案 PUT 403 专长保留；合作列表/详情刷新仍 200 只读无管理钮。整页重载（shell 缓存 workspace.role，仅刷新列表不够）后写钮全部消失、作品「团队内可见 · 只读」、档案无保存钮。API 电池：报价/作品/档案/接受邀请全 403，读正常。再移除成员：报价页刷新 GET 404、作品刷新 404 标题清空、合作/档案/作品 API 全 404 `workspace_not_found`；管理员保持 viewer 读；所有者记录未动。**1/1 通过（7.5s，u0204-first.log）**。
- **U01-01**：`tests/e2e/u01-procurement-unified.spec.ts:478` 新增第 4 用例。同链覆盖：公开需求超量申请在真实申请页被原生 max 约束拦截（`validity.rangeOverflow`，值保留、无弹窗、申请数 0），后端独立 409 `marketplace_unavailable`；A 真实页面申请、B API 申请，品牌真实申请页按候选名称筛选并逐一邀请（真实弹窗+waitForResponse）；双接受后 A 提交短有效期报价、B 先提交明细合计不符草稿被 **422 invalid_input** 拒绝（零报价落库）再提交正确明细；比较区（候选报价比较）双候选可见、明细行可见、按报价可用性筛选；浏览器时钟推过 A 有效期后比较区标「报价已过期」/B「可确认」、过期页确认钮禁用；重置真实时间走「要求修改报价」真实退改 → A 第 2 版提交；陈旧确认全部真实拒绝：version_conflict / brief_version_conflict / quote_version_conflict / 旧版 quote_not_current；品牌真实详情页确认 A 第 2 版立项（取消语义由既有弹窗用例承担），捕获页面实发 payload 重放同项目不重复；部分转化后简报 ready 余 1、公开需求仍 200 余 1；B 旧邀请确认 409 `brief_version_conflict`（邀请早于 A 确认的版本顶替）→ 真实页面撤销 → 按新版本重邀 → B 接受/报价/提交/确认第二立项 → 简报 converted、项目 2、公开需求 404；旧报价 id 重放 quote_not_current、当前报价 id 错版本重放 confirmation_conflict；双确认页「已确认」、被撤销邀请页「已撤销」无确认钮。**1/1 通过（u0101-u0102-fifteenth.log，双用例 14.1s）**。
- **U01-02**：`tests/e2e/u01-procurement-unified.spec.ts:752` 新增第 5 用例。同一需求双订单（A 2 + B 1，顺序邀请规避版本顶替）满额后公开详情 404/列表 0；A 建真实任务零交付；品牌与创作者真实合作页双签终止（提出/确认弹窗、待双方确认→已双边确认、保留 0/释放 2 入 dl）；按页面实发 version 的签名重放幂等 200；再终止 409 `termination_exists`；创作者制作页「合作已终止，制作区只读」无新建/收尾钮、任务历史可读、任务详情无保存/提交；API 电池：任务创建/草稿/收尾/品牌归档全 409 `cooperation_terminated`，策划 GET locked 全 false、策划草稿 409 **`project_locked`**（策划走自身 locked() 守卫，错误码与制作类不同，如实断言）；品牌项目页终止横幅+归档禁用。再采购边界：简报保持 **converted**（终止不回滚状态）、unallocated 2；公开需求按**原公开版本**重开（released 条款，demand_version 不变，与后端 package-f 一致）；A/B 直接重邀均 409 **`cooperation_exists`**（terminated/continuing 合作仍为 confirmed，开放唯一索引占用；不是 project_already_started——那是确认时才触发的另一层）；新替补真实申请页申请 2 → 邀请 → 接受/报价/提交 → 按提交后报价版本与最新简报版本确认新立项（≠A 项目）→ 需求再 404、简报 converted；兄弟订单 B 全程 read_only false、termination null、可建任务、页面「制作进行中」+新建钮。**1/1 通过（同上日志）**。
- **调试过程中确立的真实边界**（多次失败后核实源码/DB，均为产品既有设计而非缺陷）：①申请链邀请不携带共享服务选项（只有咨询链传 service_source），报价明细引用 option key 必 409/422，「遗漏选项」分支只能在咨询链验证（package-g 已覆盖）；明细合计不符在**请求 schema 层**即 422（`validate_quote_lines` 是 pydantic model_validator），服务端 409 `quote_line_items_invalid` 分支须存储数据被外部改动才可达，同链以 422 如实断言；②报价 valid_until 为过去时间在**提交时**即 409 `quote_expired`（u02-creator-operation 已有证据），「已提交后过期」只能由时钟推进产生，不能靠回填过去时间；③每次确认立项 bump 简报版本（部分转化保持 ready 也 bump），先发出的邀请会版本失效，须撤销重邀——这正是 brief_version_conflict 的产品语义；④终止不改 cooperation.status（保持 confirmed）也不改简报状态，重开公开需求走 released 条款，直接重邀被开放唯一索引/`cooperation_exists` 拒绝，重新采购的正道是**新候选人**申请；⑤策划写守卫返回 project_locked 而非 cooperation_terminated；⑥确认路由 latest_quote 先于 confirmed 分支执行，旧报价 id 重放得到 quote_not_current 而非 confirmation_conflict；⑦并发双确认不适合放在部分转化同链（版本顶替使败者错误码不稳定），保留给后端 `test_cooperations_concurrency.py` 真实并发套件，未折算为页面证据。
- **合并回归**：16 个 spec 文件（P1 第二批 14 个 + u01-procurement-unified 5 用例 + formal-video 1 用例，u02-role-permissions 扩为 3 用例）共 **35/35 通过（4.5m，p1-tail-regression.log）**，一次全绿无偶发失败。三个改动 spec `tsc --noEmit --strict` 通过。运行于隔离栈 :9001/:9002。
- 口径：本批补齐 backlog U04-05、U02-04、U01-01、U01-02 四项真实同链页面证据并在 backlog 各行标注；U01-01 的「并发确认」子项仍由后端并发测试承担（未覆盖边界如实保留），「遗漏选项」分支由 package-g 咨询链承担。U04-06/RAG 仍暂停；平台管理员授权仍按用户决策暂不开通。**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）不变**。未提交、未推送；本轮结束时隔离栈按 pid 停止（web 28852、api 28825），库保留。

### 2026-12-23 追加：昼夜双主题「苔原与潮池」实装（用户明确命令）

- 依据：用户先选定合并设计系统 F 为采纳方向并要求「等命令再放进正式端」，本日明确下令「把这个风格实装了，也要有文档跟别的说明」。本条为该命令的执行记录；设计说明见 `docs/design-review/昼夜合并系统F.md`（已更新实装状态），用户指南见 `docs/功能说明.md` 第61节。
- **改动范围（纯前端视觉层，零业务规则改动）**：①`apps/web/src/app/globals.css`：`:root` 既有样片台令牌逐值不动（作为日主题），新增 16 个壳层辅助令牌（日间值与原硬编码灰逐值相同）与完整 `[data-theme="night"]` 潮池覆盖层（paper #0C1420 / sheet #12202E / lime #5EEAD4 等，含 color-scheme:dark），规则区内残留硬编码十六进制全部改接 var()，追加昼夜 .5s 颜色过渡与天体开关样式；②新增 `apps/web/src/components/theme-toggle.tsx`（客户端组件：localStorage 键 `bcp:theme` 持久化、无手动选择时跟随 prefers-color-scheme 并监听系统变化、SSR 安全、aria-pressed/aria-label）；③`apps/web/src/app/layout.tsx`：head 内联 boot 脚本在首绘前写 `data-theme`（读存储→回落系统偏好→异常兜底 day），`<html suppressHydrationWarning>`，杜绝加载闪色；④`shell.tsx` 顶栏账户区插入 `<ThemeToggle />`，既有导航/通知钩子全部保留；⑤`brand.css`/`home.css` 残留灰改接辅助令牌；`overview.tsx` 待审数字与项目封面加 `data-live`（分别=待审数>0、项目 status==="active"）；`home.css` 追加夜间呼吸块（home-breathe / home-shoreline，6s，仅 `[data-theme="night"]`+`[data-live="true"]`），夜间仅覆盖首页警示/待处理徽标的墨色与洗色，状态线 #d9ac38/#d98c8c 原值不动。
- **测试先行**：新增 `apps/web/tests/daynight-contract.test.mjs` 8 项契约（夜间令牌值、辅助令牌日间值恒等、brand/home 灰已令牌化且断言线未动、开关持久化/系统偏好/SSR、boot 脚本、壳渲染不丢钩子、呼吸仅夜间+仅活物、工作台无滚动入场 reintroduce），先红后绿；实现后 **8/8 通过**。
- **回归**：`apps/web` 全量单测 **424 项：410 通过 / 0 失败 / 14 环境跳过**（与改动前基线一致）；`tsc --noEmit` 通过；`npm run build` 退出码 0（59 条路由，私有追踪检查 0 违规）。
- **真实浏览器实测**（Edge + Playwright，隔离栈 web :3001 `BCP_ISOLATED_PREVIEW=1` 独立 distDir + api :8001，库 brand_content_e2e_20261223，验收所有者真实登录；用户 :3000/:8000 与主库 `bcp` 未动）：
  - 四档宽度 1920×1080 / 1440×900 / 1024×768 / 390×844：日/夜各实拍截图（`.runtime/daynight-20261223/`），横向溢出全部 0，页面 JS 错误 0；默认 day、点天体→night（aria-pressed=true、localStorage=night）、整页刷新仍 night、再点回 day，四档全部通过。
  - 令牌落地核对：日间 html 背景 rgb(251,251,248)=#fbfbf8、--sheet #fff、--lime #d8ee52（与原值逐字相同）；夜间 rgb(12,20,32)=#0C1420、--sheet #12202e、--lime #5eead4。
  - 既有像素断言在真实页面复核：成员邀请弹窗日间 background rgb(255,255,255)（plans.spec/accounts.spec 断言值）、夜间 rgb(18,32,46)=#12202E 可读；首页状态线非空态 border-top 日间与夜间均 rgb(217,172,56)/rgb(217,140,140)（brand.spec 断言值），空态中性灰行为不变。
  - 呼吸动效：日间 animation none；夜间 home-breathe/home-shoreline 均 6s；prefers-reduced-motion:reduce 下压至 .01ms（globals.css 全局开关生效）。
- **如实记录的边界**：①验收工作区当前 0 待审、0 进行中合作，真实数据下无活物可呼吸——呼吸与状态线非空态是在真实页面上以临时注入 `data-live=true` / `data-empty=false` 元素测得计算样式（探针即删，不落库、不改服务端），未走「真实待审交付存在」的整链页面证据；②本次未重跑仓库级 Playwright e2e 套件（plans/accounts/brand spec），其像素断言以逐值保留的令牌值+上述真实页面复核背书；③设计稿中的开场文案昼夜换词、SVG 山脊昼夜变形、昼/夜视频交叉溶解、白天饱和度呼吸（8s）为试样页元素，正式端本次未实装（正式端呼吸按「工作台安静」原则仅保留夜间两处）；④`--night-pending`（海葵紫 #B48CF2）已定义未接线，留作后续待审语义夜色，当前夜间待审仍用珊瑚 danger；⑤实装中发现并移除一条冗余规则（夜间把封面右下裁切角 ::after border 清零，会造成昼夜角标不一致），裁切角现昼夜一致。
- **口径**：纯视觉/主题层实装+文档，非新业务功能；**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）不变**。未提交、未推送；本轮结束时本轮自启的隔离验证栈（api :8001、web :3001）按任务停止，库保留；用户的 :3000/:8000、ComfyUI :8188 与样片预览 :8791 未动。

### 2026-12-23 追加：昼夜主题首帧脚本告警修复（用户「修掉警告」）

- 现象与定位：用户 :3000 开发栈弹出 Next.js dev overlay Console Error「Encountered a script tag while rendering React component」（指向 layout.tsx 内联 themeBoot `<script>`）。核实为 React 19 对 JSX 内 script 的开发模式告警：SSR HTML 路径正常（curl 证实脚本仍在 `<head>` 首绘前执行），但客户端导航时 React 挂载 script 节点不执行并告警；data-theme 在软导航间保留，功能未坏。修复依据本机安装版官方文档 `node_modules/next/dist/docs/app/guides/preventing-flash-before-hydration.md`（Themes 节明确认可以 useServerInsertedHTML 承载文档级主题脚本）及其 API 文档（回调每次 flush 触发，需 useRef 单次守卫）。
- **测试先行**：先改写 `apps/web/tests/daynight-contract.test.mjs` 两项断言（layout 不得再含裸 `<script>`、须在 `<head>` 渲染 `<ThemeBoot />`；新组件须 "use client"+useServerInsertedHTML+useRef 守卫+防御性 try/catch boot 脚本；开关须 useLayoutEffect 初始回写），先红（6/8）后绿。
- **改动（3 文件＋1 新增）**：①新增 `apps/web/src/components/theme-boot.tsx`：themeBoot 脚本原样迁入，经 useServerInsertedHTML（useRef 单次守卫）注入，客户端返回 null；②`layout.tsx`：head 内改为 `<ThemeBoot />`，`<html suppressHydrationWarning>` 保留；③`theme-toggle.tsx`：初始主题回写由 useEffect 改为 **useLayoutEffect**（官方文档：开发模式 Strict Mode 重挂载会把 `<html>` 属性重置回 JSX 管理值，须绘制前补写；生产无操作），系统偏好监听仍留在 useEffect。
- **回归**：契约 8/8 通过；`apps/web` 全量单测 **424 项：410 通过 / 0 失败 / 14 环境跳过**（与基线一致）；`tsc --noEmit` 通过；`BCP_ISOLATED_PREVIEW=1 npm run build`（独立 .next-preview，不碰用户 .next）退出码 0，59 条生产追踪 0 违规。
- **真实浏览器实测**（headless Edge + Playwright，自启隔离栈 web pid 43487 :9001 + api pid 43486 :9002，库 brand_content_e2e_20261223；用户 :3000/:8000 与主库 `bcp` 未动）：**23/23 项通过**——匿名 login→register 软导航、验收所有者真实切换登录（/dev/roles）、工作台 overview→plans 软导航、整页刷新、模拟深色系统偏好五个场景全程 0 次 script-tag 告警、0 个其他页面 JS 错误（favicon 404 与匿名 /auth/me 401 探测为既有无关噪音，如实排除）；夜间点击→html 背景 rgb(12,20,32)=#0C1420、刷新后 data-theme=night 即刻恢复、Strict Mode 重挂载窗口后仍 night、软导航保持 night、开关仍可用；切回日间 rgb(251,251,248)=#FBFBF8；未存储选择+深色系统偏好→首绘即 night。
- **如实记录的边界**：①用户自己的 :3000 栈仅做只读访问（curl 确认 SSR 脚本仍在 head），无头浏览器功能实测在自启隔离栈完成；用户栈热更新后同一代码生效。②验证期间另一会话向同一测试文件追加了 3 项**未实现功能**的契约（登录页天体开关、主按钮点击动效、开发凭据预填）及 `apps/web/src/app/login/_server/dev-prefill.ts`（未跟踪新文件）；本任务未触碰这些内容，当前该文件 8 过/3 挂，3 挂全部属于另一会话的在途工作，与本次修复无关（本次修复完成时全量单测曾 410/410 全绿）。③本次未重跑仓库级 Playwright e2e 套件（纯脚本注入方式变更，令牌与像素值零改动）。
- 口径：开发工具层修复＋等价行为保持，非新功能；**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）不变**。未提交、未推送；本轮结束时自启隔离栈按 pid 停止（web 43487、api 43486），库保留。

### 2026-12-23 追加：昼夜体验补全（登录页开关＋按钮动作反馈＋开发登录预填，用户反馈驱动）

- 依据：用户实装后反馈「预览里的动效都没有」「按钮的效果也没有」「账号密码直接给我预设在首页」。诊断：①天体开关此前只在工作台壳内，登录页看不到也切不了；②F 试样的按钮动作反馈（昼落土/夜光浪）首轮实装未搬入正式端（当时记为有意取舍，用户反馈后补上）；③首页呼吸依赖真实待审/进行中数据，用户主库预览工作区「山雾咖啡」具备（1 待审＋1 进行中），此前验证用的隔离验收区为空所以看不到。
- **与并行会话的协调**：另一对话同期修复首帧脚本 React 19 告警（已提交 223984b，theme-boot.tsx 经 useServerInsertedHTML 注入）；本会话按用户指示暂停编辑并挂安静检测，用户确认对方完成后继续，先核对该提交与本会话契约测试兼容（8 绿不变）再增量实现，未覆盖对方任何改动。
- **改动**：①`auth-form.tsx`：面板右上角渲染 ThemeToggle（表单外，不会误触发提交）；新增 prefill prop（register 模式恒 null），邮箱/密码 defaultValue 种子；主按钮提交瞬间加 `.act-fired`，onAnimationEnd 按动画名（act-sink/act-surge）熄灭，忽略内部 spin。②`globals.css`：`.auth-theme-corner` 绝对定位；`.button.primary.act-fired` 白天 act-sink .5s 微沉回弹、夜间 `::before` act-surge .55s 青色光波，均一次性、基色不动，reduced-motion 由全局开关压停。③新增 `src/app/login/_server/dev-prefill.ts`（server-only；NODE_ENV=development＋Host 回环白名单＋`.private/dev-login.json` 格式校验，任一不满足静默 null）；`login/page.tsx` 改服务端组件（force-dynamic）读守卫后传 prop。④`.private/dev-login.json`（git 忽略，0600）：本地预览账号「改版预览」（山雾咖啡工作区），凭据取自既有 preview-fill 记录，未打印、未入任何日志/文档。
- **测试先行**：契约测试新增 3 项（登录页开关在表单外、双 keyframes 一次性＋昼夜分域＋基色恒等、预填三重守卫＋register 不预填），先红后绿；**11/11 通过**。全量单测 **427 项：413 通过 / 0 失败 / 14 环境跳过**；`tsc --noEmit` 通过；`npm run build` 退出码 0，**生产追踪 59 条：私有文件违规 0、开发文档违规 0**（dev-login.json 未进生产）。
- **真实浏览器实测**（Edge + Playwright，用户 :3000/:8000 开发栈，主库 bcp，只读验证＋一次真实登录，未写业务数据）：登录页邮箱/密码与夹具逐值相等（仅输出布尔）；登录页天体开关点击→night（面板 rgb(18,32,46)=#12202E）；夜间提交瞬间 `.act-fired` 存在且 `::before` animation=act-surge 0.55s；真实登录落山雾咖啡 overview：夜间待审数字 home-breathe、进行中封面 home-shoreline 均在播（真实 1 待审＋1 进行中，非注入探针）；切回日间呼吸归 none；页面 JS 错误 0。截图 `.runtime/daynight-20261223/{login-night,main-night-overview,main-day-overview}.png`。
- **边界如实**：①白天落土动画未单独截帧断言（keyframes 由契约测试覆盖，夜间光浪已真实页面实测）；②预填仅覆盖登录页，注册页按设计不预填；③dev-login.json 属本机私有夹具，换机/清理后预填自动失效（登录页照常空白），不随仓库分发；④仓库级 e2e 未重跑（登录表单 defaultValue 不影响 fill 类用例，getByRole 定位器不变）。
- 口径：纯视觉/开发体验补充，零业务规则改动；**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）不变**。未提交、未推送（等待用户指令）；本轮未启停任何服务，用户 :3000/:8000 全程未动。

### 2026-12-23 追加：活场景与白天呼吸进正式端（用户「我的动效/设计感/山呢」反馈驱动）

- 依据：用户在试样页看到山脊/浮游/昼夜换词后，反馈正式端「动效、设计感、山」都没有。此前实装把这些记为「有意取舍」，用户反馈即为采纳指令，本轮把 F 试样的氛围层搬进正式端登录/注册页，并恢复白天呼吸。
- **改动**：①`auth-form.tsx` 海报区新增 `auth-scene` 装饰层（aria-hidden）：三层山脊 SVG（与试样同一 path 数据）、三团雾、十点夜光浮游（位置/尺寸/相位与试样一致）、池底泛光；标题/导语换成试样昼夜双文案（words-day「内容在雾里慢慢长出来」/ words-night「夜里退潮光留在池子里」），四步流程与样片条保留。②`globals.css`：场景层样式——雾仅 `[data-theme="day"]` 漂移（scene-drift 21/26/34s alternate）、浮游与池光仅 `[data-theme="night"]`（scene-blink/scene-lumen 6s）、山脊三层 fill 昼苔绿夜礁石（.9s 过渡）、夜间标题青辉光 text-shadow；words 昼夜 display 切换；海报内容层 z-index 抬升，场景不挡操作。③`home.css`：白天呼吸回归——`[data-theme="day"] .home-project-photo[data-live="true"] img` 饱和度呼吸 home-grow 8s（saturate .55→1.08，试样「生长」物理量）；夜间辉光 6s 规则不变；注释同步为「物理量随主题切换」。
- **测试先行**：契约新增 2 项（登录页活场景结构+昼夜分域动画+山脊换色+换词；白天 8s 饱和度呼吸+夜间 6s 保持），先红后绿 **13/13**；旧「day ambient-still」断言口径同步改为「夜间辉光不得泄漏进白天」（白天生长呼吸是本轮明确采纳的行为）。全量单测 **429 项：415 通过 / 0 失败 / 14 环境跳过**；`tsc --noEmit` 通过；`npm run build` 退出码 0，生产追踪 59 条 0 违规。
- **真实浏览器实测**（Edge + Playwright，用户 :3000 开发栈）：1440/390 两档昼夜——白天 fog×3 scene-drift 在播、浮游 none、山脊 r3 rgba(46,61,42,.35)、day 文案 block/night none；夜间 fog 停+透明、浮游 scene-blink 6s、池光 scene-lumen、山脊 r3 rgba(10,16,24,.9)、night 文案 block、标题辉光存在；横向溢出 0、JS 错误 0。真实登录山雾咖啡首页：白天封面 img home-grow/8s 在播（真实 active 项目，非探针）、数字 none；夜间 img none、框 home-shoreline、数字 home-breathe——物理量随主题切换成立。reduced-motion：雾动画压至 .01ms、文案正常显示。截图 `.runtime/daynight-20261223/scene-{day,night}-{1440,390}.png`、`scene-day-home.png`。
- **边界如实**：①登录页原标语「把品牌的想法，交到对的人手里」被试样昼夜双文案替换（用户点名要试样文案；四步流程/样片条/「示意」标注保留，redesign-contract 登录行为钩子全绿）；②试样的整页 90vh 开场、向下滚动提示、veil 漫过、视频位仍未实装——正式登录页保持左陈述右表单布局，场景铺满左栏；③工作台内页不加环境场景（安静原则不变），活场景仅登录/注册页；④仓库级 e2e 未重跑（登录页断言均为行为钩子与「示意」标注，已核对保留）。
- 口径：视觉/氛围层，零业务规则改动；**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）不变**。未提交、未推送；用户 :3000/:8000 全程未动。

### 2026-12-23 追加：项目中心「宏观规划」视图（用户「我要全部的规划，给我生成个前端页面看宏观进度」）

- 需求：把全部规划（A—S 工作包、联调批次、后续主线、暂停决策）在一个前端页面宏观呈现。落点选择既有本地开发工具 `/dev/project`（功能说明第44节）新增「宏观规划」视图，不新建公开门户、不改业务数据；沿用其开发环境+回环 host 守卫与只读文档白名单。
- **测试先行**：`apps/web/tests/project-center-server.test.mjs` 追加 macro 契约（四色带恰好划分 A—S 各一次、批次镜像 backlog §9、四个已完成批次+P2 next、P2 清单不含已完成项、X-03/X-04 主线与暂停决策、角色计数与链状态不因 macro 改变、依据文档全部在白名单目录内），先红后绿；随后补一条更严断言（组内零门禁通过必须 pending）再次先红后绿。
- **改动**：①`types.ts` 新增 MacroBand/MacroBatch/MacroLine/MacroPlan；②`catalog.ts` 新增 macro 数据：四组色带状态严格由既有门禁 accepted 推导（全过=verified/部分=partial/零过=pending，修复过程中发现并纠正了初版把 Q/R「有实现」抬升为 partial 的虚高——J—P 组门禁失配时如实显示待核查）；批次/主线/暂停为按 backlog §9 与 2026-12-23 决策文档人工核对的快照并注明日期，非自动测试；③`dashboard.tsx` 新增视图（色带→点击字母跳「开发顺序」对应阶段、批次时间线、主线卡、暂停清单、依据文档链接）；④`project-center.css` 追加样式，全部使用昼夜令牌（--green/--amber/--muted/--surface/--line-strong 等），无新硬编码色。
- **回归**：契约 6/6；`apps/web` 全量单测 **430 项：416 通过 / 0 失败 / 14 环境跳过**（较上轮 +6 为另一会话已提交的昼夜收尾测试，非本任务新增；本任务新增 1 项 macro 契约）；`tsc --noEmit` 通过；`BCP_ISOLATED_PREVIEW=1 npm run build` 两次（修正前后各一）退出码 0，59 条生产追踪 0 违规、开发文档 0 违规。
- **真实浏览器实测**（headless Edge + Playwright，直接访问用户自己的 :3000 开发栈——只读浏览，未重启未写数据）：昼/夜两档 1440×900 + 移动 390×844 共 **27/27 通过**：视图切换、4 色带、19 个工作包字母、5 批次（4 done+1 next）、P2 列出 U02-01、3 主线卡、暂停含 RAG、计数文案 0/4、0/4、0/1、字母 R 跳转阶段详情、依据文档打开阅读器、三档横向溢出 0、控制台错误 0。
- **如实记录的边界**：①批次/主线/暂停内容是人工核对快照（标注 2026-12-23），执行新批次后需同步更新 catalog 定义，页面不自动读取 backlog 执行状态；②工作包色带状态跟随既有门禁哈希校验，当前 B/C/D/E/G/J—P 门禁因源码演进失配显示未放行/待核查，这是门禁机制如实降级，不代表功能回退；③原始总规划文件不在本机（外部毕业设计目录），估时不展示不虚构（沿用既有回退）；④/dev/project 仅本机开发环境开放，生产禁用，守卫未改动。
- 口径：本地开发工具视图新增，非业务功能；**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）不变**。未提交、未推送；未启动新的服务进程（复用用户 :3000 热更新）。

### 2026-12-23 追加：P2 边界批九项真实联调（U02-01/02/03/05 + U01-03/05 + U03-04 + U05-06 + U06-04，用户「做p2」）

- 依据 backlog §9 第 4 批执行；全部使用 `platformFixture` 真实隔离 PostgreSQL + 真实页面 + 真实 API，无 route mock 计入证据。隔离栈 api pid 47696 :9002、web pid 47697 :9001（`BCP_ISOLATED_PREVIEW=1`，库 brand_content_e2e_20261223）；用户 :3000/:8000 与主库 `bcp` 未动。**本批零产品代码改动**；唯一夹具改动为 `scripts/isolated-platform-api.py` 新增 stdin 测试准备命令 `expire-invitation <uuid>`（仅在一次性隔离 schema 内把邀请 expires_at 置过去，schema 断言防误写；产品无时间 API，服务器时钟不动）与 `tests/e2e/helpers/platform-api.ts` 的 `f.expireInvitation` 封装。
- **U02-01/05**：`role-invitation-continuation.spec.ts:260` 新增第 3 用例。过期：preview 返回 expired、accept/decline/管理员 revoke 全 410 `invitation_expired` 零成员；登出与登录两种真实 `/invite#token` 页均显示过期文案且无接受/拒绝/登录续作入口；同邮箱重邀退役旧行、旧 token 仍 410、新 token 真实页面接受。畸形 token（过短/300 超长）：API 422 `invalid_input`；登出真实页 `.feedback.error`「填写的内容不符合要求，请检查后重试。」（避开 Next.js 路由播报器同名 role=alert）、无接受入口；页面「重试」真实重发仍 422；零成员。原「短畸形 token 422 文本」覆盖边界关闭。**通过（全文件 4/4，与 U02 合并 6/6 46.0s，u02-invitation-final.log）**。
- **U02-02/03**：`u02-creator-operation.spec.ts:537` 新增第 2 用例（独立夹具，品牌/创作者 owner+admin 四账户）。U02-02：两张真实品牌管理页各开「确认报价并立项」弹窗后 Promise.all 同时确认——**同 payload 双 200 幂等**（confirmed 分支先行的产品语义），同一 project_id、项目总数恰 +1、confirmed 事件恰 1；确认后改 quote_version 重放 409 `confirmation_conflict` 不重复立项。DB 级真并发（Barrier：同 payload [200,200]、异 payload [200,409]）仍由后端 `test_cooperations_concurrency.py` 承担，页面计时不冒充 DB 并发。U02-03 五段：①旧 brief_version 邀请 409 `brief_version_conflict` 零合作、重复开放邀请 409 `cooperation_exists` 恰 1、draft 简报 409 `brief_not_ready`；②共享未附简报图片 422 `shared_media_invalid`、创作者读品牌私有简报 404 `workspace_not_found`；③咨询选中 rush 选项后幽灵 option 引用 409 `quote_line_items_invalid`、仅基础行可存但真实页面提交 409 弹窗内「请逐项列明咨询选项」、同版本重试 `quote_source_items_incomplete`、真实页删预填行→「引用套餐明细」播种基础 10000+rush500（合计 10500）→提交→品牌真实页确认，立项快照 service_source 与 external_quote 均含选中 rush 行；④需求 2 报价 3 确认 409 `allocation_capacity_exceeded` 零项目→真实退改→修订数量 2（按提交后报价版本）确认成功；⑤品牌真实页撤销→shared_brief null、respond/quotes/confirm/revoke 全 409 `cooperation_state_conflict`、创作者陈旧页刷新已撤销+共享已停止无写钮。**通过（7.2s；合并见上）**。
- **U01-03/05**：`u01-procurement-unified.spec.ts:1010` 新增第 6 用例（独立夹具）。U01-03：跨商品 SKU 404 `sku_not_found`、无商品 SKU 422 `invalid_input`（schema 层）；真实商品详情删除被引用 SKU→DELETE 409 弹窗内「此规格仍有关联图片或被内容计划引用」→取消后 SKU 仍在→API 复核 `sku_in_use`；旧版本内容项 PATCH 409 `version_conflict`；viewer 写 403 `forbidden`；真实计划页创建简报弹窗取消零写入→确认跳独立详情页；已关联简报内容项改数量 409 `plan_item_brief_linked`。U01-05：咨询同 request_id 重放幂等、改需求重放 409 `marketplace_request_conflict`、幽灵 option 422；重新发布后旧版创建咨询/旧咨询邀请 409 `marketplace_version_conflict` 零合作；新版咨询→邀请→selected_options 携带→重复邀请幂等。申请：同 payload 重放幂等、改说明 409 `marketplace_application_exists`、B 旧版申请 409 `marketplace_version_conflict`、超量 409 `marketplace_unavailable`；B 撤 A 申请 404、品牌代撤 403、真实创作者页撤回成功（列表读取——无单条 GET 路由）、旧版本撤回 409 `marketplace_version_conflict`、二次撤回与撤后邀请 409 `marketplace_unavailable`；全程零意外立项。**通过（5.5s；全文件 6/6 29.1s，u0103-u0105-final.log）**。
- **U03-04**：`u03-real-chain.spec.ts:524` 新增第 2 用例（独立夹具）。双边项目 POST sources 409 `bilateral_change_required`，品牌项目真实页「当前有效资料」区无「纠正项目资料」钮（前端同源守卫）；策划提交快照冻结：同 request_id 换 body 重放 409 `creative_request_conflict`、新 request_id 旧版本 409 `creative_version_conflict`；正式交付建镜像后品牌 acknowledge-sources 409 `external_task_read_only`。内部项目（提案+start-project）：挂待审变更与 v1 交付→真实页「纠正项目资料」（取消零写入→确认后 source_version/terms_version 各 +1、历史 2 条）→旧 source_version 核对 409 `source_version_conflict`、旧稿直接验收 409 `source_ack_required`、旧变更批准 409 `change_outdated`（拒绝可过）→真实「核对当前资料」弹窗（必填勾选拦截首次提交且无请求发出、勾选后 200）→旧稿仍拒验收→退回→v2 新图交付验收成功、archive_blockers 无 source_ack_required；双边项目 source_version 全程未动。**如实边界**：双边项目合法改源只走双边变更（bump terms_version 不 bump source_version），creative_source_conflict 的源版本漂移分支在双边链不可自然触达，由 U04/后端 stale source 测试承担。**通过（5.2s，u0304-final.log）**。
- **U05-06**：`u05-full-chain.spec.ts` 财务段后插入（终止前，双方管理员仍有效）。同一已生效 English detail page 变更在品牌真实「商业变更」页记账（取消零写入→确认 201，payable 3000）；同 payload 重放幂等、换 request_id 重复挂钩 409 `finance_source_conflict`；创作者台账不含品牌事项（与既有反向断言成对）；真实「登记付款」20 元（settled 2000/remaining 1000）→真实凭据上传（解码可见、1 份、content 200）→对方管理员读凭据列表 404 `finance_not_found`→真实「作废收付」（余额恢复 0/3000）→作废后新凭据 409 `finance_locked`、重复作废 409 `finance_locked`、既有凭据仍可下载 200；页面作废后凭据表单消失、历史行含已作废。**通过（全链 20.9s，u0506-final.log）**。
- **U06-04**：`u06-accepted-library.spec.ts` 删源段前插入损坏源段（同尺寸零字节覆写正式媒体文件，读原字节保存后还原，非 mock）。预览/新复用/待审批批准/旧批准下载全 409 `library_resource_invalid`（新复用零记录、待审批保持 pending）；还原字节后**同一批准请求成功**且下载 200（证明 409 来自字节非状态）；批准重放旧 version 409 `library_version_conflict`、当前 version 409 `library_locked`；再归档后新待审批批准 409 `library_locked`（字节完好），恢复后保持 pending 交既有删源段验证 503 批准拒绝/新复用 503/取消。来源撤权 404 与归档旧批准下载 200 由既有段承担。损坏源保护已存在（resources() 尺寸/PIL/manifest 校验），无需修代码。**通过（全链 6.2s，u0604-final.log）**。
- **调试确立的真实边界**（均为产品既有设计，非缺陷）：①同 payload 双确认幂等 200 是 confirmed-branch-first 语义，页面「并发」不产生一败者；②策划 submit 的重放守卫先按 request_id 匹配（换 body → request_conflict），版本守卫在其后；③品牌 Editor 的保存钮直接提交（无二段确认），零写入取消须先取消再保存；④双边项目源冻结使 creative 源漂移分支不可自然触达（见 U03-04）；⑤U06 前段已移除 brandMember，后段新申请须由 owner 发起；⑥财务历史行的「已作废」与金额同一文本节点，断言用容器包含而非 exact 文本。
- **合并回归**：6 个 spec 文件 16 用例 **16/16 通过（2.0m，p2-batch-regression.log）**；六个改动 spec `tsc --noEmit --strict` 通过。backlog 九行已标注执行结果与边界，§9 第 4 批补批次注记；`/dev/project` 宏观规划快照与契约同步更新（p2-edges 转 done）。
- 口径：本批补齐 backlog P2 全部可执行测试项（U03-06/U04-04 由 X-01 承担、U01-04/U04-01/U04-02 已决策、U04-05 已由尾批完成）；X-04 独立发布基础设施不在本轮。**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）不变**；平台管理员授权仍按用户决策暂不开通。

### 2026-12-23 追加：X-03 角色目标矩阵证据绑定＋Q 实现规划（用户「做p2，然后x-03这个也做完了就规划一下q怎么实现，做完就推送」）

- **X-03 交付物**：`docs/acceptance/2026-12-23-X03-role-target-matrix.md`——《角色权限与进度》§2 的 41 行操作 × 9 角色逐行绑定既有真实证据（同链真实页面 / 模块真实页面 / 后端授权 / 合成 HTTP 契约四级如实区分，不混称）；每角色按 §4 五条件核对；平台管理员列的发布前审核/安全日志标 ⛔（2026-12-23 主控决策暂不实现），首次公共授权暂不授权，均不计为通过。
- **新增测试** `tests/e2e/x03-account-surface.spec.ts`（10 用例，platformFixture 真实隔离 PG＋真实页面，**10/10 通过 35.5s，x03-surface-third.log**）：①:40 八团队角色各自真实登录→账户设置真实表单改名→PATCH /auth/me 200→刷新持久→绕过 maxLength 提交 81 字姓名→真实 422，`.feedback.error`「填写的内容不符合要求，请检查后重试。」留形、库中姓名不变（API 复核）→合法重试恢复；工作区设置页 owner/admin 真实保存+刷新持久，member/viewer 字段禁用、无保存按钮、API PATCH 403 forbidden；②:103 平台管理员真实门户会话改个人资料成功，客户工作区 PATCH/GET 均 404 workspace_not_found（平台权不授业务数据）；③:138 admin/member/viewer 真实「退出工作区」确认弹窗：取消零写（成员表仍在）→确认退出 200→跳 /workspaces 空态→成员表消失→重复退出 404→旧工作区壳「工作区不存在，或你已没有访问权限。」回退；所有者页面无退出按钮＋API 403 owner_cannot_leave。
- **调试修正（均为测试自身，零产品代码改动）**：①注册/受邀后 API 会话 cookie 仍在，/login 会自动跳走——登录前先真实登出（与 role-conversion-matrix 同模式）；②422 页面文案来自 invalid_input 码表而非状态码表。
- **合并回归**：7 个角色 spec 25 用例 **25/25 通过（1.8m，x03-regression.log）**：x03-account-surface 10＋roles-home-navigation 1＋role-conversion-matrix 3＋role-chain-permissions 5＋roles-platform-admin 1＋role-workspace-lifecycle 4＋workspace-leave-stale 1。`tsc --noEmit -p apps/web/tsconfig.json` 通过；`/dev/project` 宏观契约测试先行改红→catalog 更新（x03-matrix 批次 done、x03 主线转「只剩独立复核」、新增 q-plan 主线 blocked、paused 推送项更新）→6/6 绿。
- **文档同步**：角色权限与进度.md 顶部新增 2026-12-23 X-03 条＋§5 三表更新（八角色说明改「矩阵每行已绑定证据，计数上调待独立复核」；平台管理员由「未开始」改**阻塞**，依据三项主控暂缓决策）；backlog X-03 行标注执行完成（证据绑定部分）；功能说明 §8 新增当日条＋§44 宏观描述同步。
- **Q 实现规划（仅规划，未实施）**：`docs/superpowers/specs/2026-12-23-Q-rag-implementation-design.md`——现状基线（Q1 词项检索 114 行服务＋J 生成协议未接真实 provider）；放行门槛 G0—G4（八角色独立复核后 Q4 起才接业务、素材合法、模型环境隔离、数据边界沿用 Q1 双重授权、人工权威不变）；Q2 嵌入先导（离线可先行）→Q3 向量索引/混合检索（新表+Worker 构建+降级 lexical）→Q4 证据选择/近重复→Q5 生成适配（接 J 协议，request_id 幂等+四版本+证据服务端组装）→Q6 生命周期收口→Q7 独立复核；每包测试先行、写集边界、10 开发/20 测试任务隔离、1680 次生成预算待 Q2 实测核定。模型下载/依赖安装/外部 API 均须用户确认；本轮未下载权重、未装模型依赖、未产生外部模型请求。
- 口径：**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）不变**。八角色 §4 五条件证据已闭合到「矩阵每行有绑定证据」，计数上调须独立复核（不由本轮自证）；平台管理员为决策阻塞非工程缺陷。X-04 独立发布基础设施不在本轮。

### 2026-12-24 追加：X-03 首轮独立复核拒绝上调＋缺口关闭（A/B/C/E）

- **首轮独立复核**：`docs/acceptance/2026-12-23-X03-independent-review.md`（复核于 2026-12-24，HEAD ab512d8）——接受矩阵证据绑定交付，**拒绝计数上调**，指出 5 个真实缺口：A) 品牌 admin/member 提案 POST 无证据且台账误归属 u01:6（真实 owner 证据在 brand.spec.ts:527/:570）、viewer 提案拒绝未断言；B) admin/member 合作方 POST 创建半缺；C) 创作者工作区 admin/member/viewer 正向退出链缺失；D) 首页命名与矩阵行 1 偏差需主控裁决；E) 创作者成员无正向导出。另有两处台账措辞缺陷（u01:268 正向操作为 API 级非页面级；行 35 创作者管理员正向为后端 test_reporting.py:55 且实际断言是 manager-only 200、member/viewer 403）。
- **新增测试** `tests/e2e/x03-review-gaps.spec.ts`（5 用例，platformFixture 真实隔离 PG＋真实页面，**5/5 通过 21.7s，x03-gaps-third.log**）：①:38 品牌 admin/member 各自真实「新建合作方」弹窗创建（POST partners 201，owner 列表可见）＋内部 ready 简报真实「录入报价」弹窗提交（POST proposals 201，金额分单位核对）——关 A/B；②:92 viewer 合作方页只读提示、无新建按钮，简报页无录入报价按钮，API partners/proposals POST 均 403 forbidden，owner 侧数据不变——关 A/B 负向；③:128 创作者工作区 admin/member/viewer 真实退出确认弹窗：取消零写→确认退出 200→/workspaces 空态→成员表消失→重复退出 404→旧壳回退提示；owner 无按钮＋API 403 owner_cannot_leave——关 C；④:171 创作者成员完整双边详情页协作链（简报→报价→提交→确认→分派→一个含 heading/text/image/parameters 四类区块的草稿＋一次版本冻结）后真实页面查看版本→导出 HTML（文件名与内容核对）＋导出 ZIP（PK 头）＋API 200 attachment、外人 404——关 E。
- **D（命名偏差）按决策待办口径记录**：docs/角色权限与进度.md §2 行 1 后新增段落（2026-12-24 记录，待主控确认）——实现名（工作台/团队协作/品牌概览等）来自 2026-10-27/10-31 已批准 UX 文案，落点与路由一致；不擅自改矩阵也不改实现，命名口径须主控在「认可实现名并修矩阵」与「按矩阵改名」之间裁决；创作者 viewer 尚无专属「创作概览」名。
- **环境调试记录**：①`next dev` 不带 `-H 127.0.0.1` 时 Next 16.5 拒绝来自 127.0.0.1 的跨源 dev 资源（Blocked cross-origin request … /_next/hmr），登录卡在「正在确认登录状态」——重启 web 加 `-H 127.0.0.1`（pid 69019）后消除；②合并回归首轮 29/30，workspace-leave-stale 注册 403——排查为 9002 测试 API 进程缺 `APP_ORIGINS` 环境变量而回落默认 `http://127.0.0.1:3000`（origin_forbidden），与测试逻辑无关；重启该测试 API（pid 70204）显式 `APP_ORIGINS=http://127.0.0.1:9001,http://127.0.0.1:3000` 后复跑。均为本机测试环境问题，零产品代码改动。
- **缺口关闭后合并回归 30/30 通过（2.3m，x03-gaps-regression-clean.log，8 个 spec）**：x03-review-gaps（5）＋x03-account-surface（10）＋roles-home-navigation（1）＋role-conversion-matrix（3）＋role-chain-permissions（5）＋roles-platform-admin（1）＋role-workspace-lifecycle（4）＋workspace-leave-stale（1）。`tsc --noEmit -p apps/web/tsconfig.json` 通过；宏观契约测试 6/6 通过。
- **文档同步**：矩阵文档新增 §二点五（缺口关闭记录）＋行级台账更正＋§四改写；角色权限与进度.md 顶部新增 2026-12-24 条＋行 1 命名待决段落；backlog X-03 行更新；项目中心 catalog 新增 x03-review 批次（契约测试先行 6/6 绿）；功能说明 §8 当日条＋§44 同步。
- 口径：**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）不变**。上调须第二次独立复核通过＋行 1 命名口径主控确认；平台管理员仍为决策阻塞。

### 2026-12-24 追加：X-03 第二次独立复核（拒绝上调，剩命名裁决）

- **报告**：`docs/acceptance/2026-12-24-X03-second-review.md`（独立只读对抗复核，HEAD 700faa7，逐项证据行号＋§4 五条件×8 角色表＋SHA-256 指纹）。**A/B/C/E 关闭全部 CONFIRMED**：spec 断言与产品代码授权逻辑逐一相符（brand_briefs.py:18/:156＋brand_common.py:10-18、workspaces.py:57-66、detail_pages.py:199-206＋panel.tsx:160-169/:184），零写取消以库侧成员表/列表长度实证，viewer 页面＋API 双拒绝，创作者退出确在 kind:'creator'，成员导出为真实浏览器 download 事件＋文件名/内容/PK 断言；无 owner 代做偷换。**本轮无新增角色级硬缺口**。
- **裁决：仍拒绝上调，计数保持 0/4、0/4、0/1**。剩余实质阻断只有行 1 命名待主控裁决——复核明确立场：§4 条件 B 要求「符合矩阵」本身，历史 UX 批准（2026-10-27/10-31）不是对矩阵偏差（2026-10-28 批准）的裁决，复核员不能代主控记 ✅；受影响六角色（品牌 owner/admin＋创作者四角色）B 维持待决。**品牌成员/品牌只读**实现名（我的工作/品牌概览）与矩阵名逐字一致，五条件全部成立，可由主控依本复核明确放行上调（本记录不自行改计数）。
- **两处措辞更正（复核 §4.3/§7.2 第 3 点，已同日落实）**：本文件上一条「四版本草稿」更正为「一个含 heading/text/image/parameters 四类区块的草稿＋一次版本冻结」；矩阵文档行 35 行内残留「八角色 export 200」旧括注同步更正为 manager-only 实际断言。
- **日志完整性瑕疵如实记录（复核 §5）**：x03-gaps-regression-clean.log 仅存尾部 12 行（[20/30] 起），完整清单不可从该文件独立复核；复核以 8 spec 用例数静态核对（5+10+1+3+5+1+4+1=30）＋前轮 29+1 失败日志＋调试叙事吻合判可信。今后回归日志保留完整输出。
- 平台管理员维持阻塞 0/1，三项主控暂缓决策四处记录核对正确。

### 2026-12-24 追加：行 1 命名裁决（认可现名修矩阵）＋修订后重验

- **主控裁决**：用户在第二次独立复核给出的两条路径中明确选择「认可现名修矩阵」。《角色权限与进度》§2 行 1 已按已交付实现名修订：品牌 owner/admin＝工作台、品牌成员＝我的工作、品牌只读＝品牌概览、创作者 owner/admin＝工作台、创作者成员＝团队协作、创作者只读＝工作台（只读，不再设专属「创作概览」名）、平台管理员＝平台管理 · 用户管理（落 /platform/users，页头「平台管理」＋标题「用户管理」，roles-platform-admin.spec.ts:29-31 实证）。原目标名（品牌管理台/创作管理台/我的制作任务/创作概览/平台管理台）废弃。**实现与测试断言零改动**；修订后行 1 与实现逐字一致，语义映射与落点分流不变。
- **重验回归 30/30 通过（2.2m，x03-naming-regression-full.log，8 spec，完整日志自 [1/30] 起保留）**：x03-review-gaps（5）＋x03-account-surface（10）＋roles-home-navigation（1）＋role-conversion-matrix（3）＋role-chain-permissions（5）＋roles-platform-admin（1）＋role-workspace-lifecycle（4）＋workspace-leave-stale（1）。`tsc --noEmit` 通过；宏观契约测试先行改红→catalog 更新（x03-naming 批次）→6/6 绿。落实第二次复核 §5 的日志完整性建议。
- **环境插曲如实记录**：重验首轮 30/30 失败，全部为「Isolated platform API exited before readiness」——排查为本机 Docker Desktop 已退出、PostgreSQL 容器停止（API /health/ready 返回 database_unavailable），非测试或产品缺陷；重启 Docker Desktop 后容器自动恢复 healthy，复跑。期间一次手工探针误报 ValueError 系探针口令长度不足 20 位所致，属探针自身问题。
- **口径**：命名裁决只关闭口径项，**计数保持 0/4、0/4、0/1**；六角色条件 B 的命名阻断解除，上调须按 §4 对修订后矩阵做第三次独立复核放行。文档同步：角色权限与进度顶部条＋行 1 修订＋裁决段落、矩阵台账行 1/§二点五 D/§四、backlog X-03 行、功能说明当日条＋§44、项目中心 catalog。

### 2026-12-24 追加：X-03 第三次独立复核放行＋角色计数上调（4/4、4/4、0/1）

- **报告**：`docs/acceptance/2026-12-24-X03-third-review.md`（独立只读对抗复核，HEAD de840b3，§4 原文逐字引用＋命名逐字对照＋14 处基线抽查＋每角色五条件终表＋SHA-256 指纹）。核对结论：命名修订与实现及测试断言逐字一致（「工作台（只读）」为矩阵说明性括注、界面显示「工作台」；「平台管理 · 用户管理」为页头＋标题复合记法）；主控裁决五处文档记录诚实、git 核实 de840b3 零实现零断言改动；30/30 重验日志完整可信；第二次复核基线关键引用抽查 14 处全部真实无漂移；x03-review-gaps.spec.ts SHA-256 与第二轮指纹相同（零改动）。
- **裁决：放行全部八个团队角色**。主控依该复核执行上调：**品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**；基准 §5 八行状态改「已完成（2026-12-24）」，分母不变，历史条目不回改（最新说明优先惯例）。平台管理员维持**阻塞**（首次公共授权/发布前审核/安全日志三项主控暂缓决策，四处记录一致无翻转）。
- **残余边界补强（复核 §6）**：创作者侧财务/变更授权并非仅共享推断——`test_finance.py:160 test_creator_roles` 与 `test_cooperation_changes.py:125-147`（side×role 双参数化）在真实 creator kind 下直接断言 admin 放行、member/viewer 403；台账 §四第 7 条已同步更正。行 41 否定性命题以拒绝断言并集验收，属 §4 可达最强证据形式。
- **随上调落实的非阻断项**：①基准行 1 加记法脚注（括注非界面文案）；②台账残余边界措辞更新为后端直接证据；③复核指出的「创作者成员 /work 页内 h1 为我的工作而导航名为团队协作」如实记录为非阻断观察（矩阵行 1 口径是首页导航名，与断言逐字一致）；④失败轮回归日志未落盘的记录瑕疵如实保留，今后失败轮也落盘。
- **本轮验证**：宏观契约测试先行改红（计数断言 [[0,4],[0,4],[0,1]]→[[4,4],[4,4],[0,1]] 三处＋x03-third-review 批次断言＋focus 文案断言）→catalog 更新（roles 计数、x03 主线转 done、focus/R 文案、新批次、evidenceDocIds）→6/6 绿；`tsc --noEmit` 通过（MacroLine 类型扩 'done'＋lineLabels 增「已完成」，dev 工具 UI 两处小改）；全量 web 单测 430 项 416 通过/0 失败/14 跳过。
- **口径边界**：本放行仅针对 §2 修订后目标矩阵的 §4 口径；不宣称 Q（RAG）、X-04 发布基建或平台治理完成；R 包整体放行仍以本包全部门禁为准。

### 2026-12-24 追加：三端页面实跑（页面走查 136 页＋60 条真实浏览器用例）

- **环境**：本机 web `http://127.0.0.1:9001`（next dev，返回 200）、测试 API `http://127.0.0.1:9002` `/health/ready` 返回 `{"ok":true}`、Docker PostgreSQL 容器 healthy；Playwright 使用本机 Microsoft Edge（chromium channel msedge）。所有用例通过 `platformFixture`（`scripts/isolated-platform-api.py` 在 `brand_content_e2e_20261223` 库创建一次性 schema `test_<32hex>`、跑迁移、以真实 FastAPI 服务，浏览器 `/api/v1/**` 转发到该隔离 API，结束后 DROP），不是 mock HTTP。
- **页面走查（新增临时走查脚本，仅存 `.runtime/portal-pages-walk/`，未改产品代码）**：通过真实 API 注册 8 个团队角色账号（品牌/创作者各 owner/admin/member/viewer，经邀请接受入区），写入少量真实业务数据（品牌、商品、合作方、简报草稿、创作者档案草稿）；用真实浏览器逐页打开：品牌 19 条路由×4 角色＝76 页（overview 或 work 首页、messages、notifications、plans、briefs、engagements、projects、cooperations/list、marketplace、partners、resources、catalog、assets、library、settings、members、finance、reports、audit），创作者 14 条×4 角色＝56 页（首页、messages、notifications、projects、resources、library、cooperations/list、profile、marketplace、settings、members、finance、reports、audit），平台管理员 4 页（`/platform/users`、`/platform/content`、`/platform/complaints`、`/platform/operations`），共 **136 页全部 `ok`**（每页 h1 可见、终态 URL 正确），**0 个 API 5xx、0 个 4xx、0 个 pageerror**。角色受限页行为符合预期：品牌/创作者 member、viewer 的 finance、reports 显示拒绝提示且未调数据接口，非管理者 audit 显示「无权查看操作记录」。脚本创建、含 8 角色账号与数据的隔离 schema 在用例内创建并结束即销毁，主库 `bcp` 未写入。证据：`.runtime/portal-pages-walk/run.log`（`1 passed (2.5m)`）、`results.json`（136 行逐页记录）、`shots/` 11 张截图（品牌四角色首页、创作者 owner/member/viewer 首页、平台四页）。
- **角色回归重跑 30/30 通过（2.3m，`roles-regression.log`，完整 `[1/30]`—`[30/30]`）**：与 12-24 命名重验同 8 个 spec（role-chain-permissions 5、role-conversion-matrix 3、role-workspace-lifecycle 4、roles-home-navigation 1、roles-platform-admin 1、workspace-leave-stale 1、x03-account-surface 10、x03-review-gaps 5）。
- **深页与链页面实跑 17/17 通过（1.7m，`deep-pages.log`）**：u02-creator-operation（2）、u03-team-production（1）、u04-detail-page-revision（1）、u05-roles-pages（1）、u06-library-actions（2）、platform-accounts（3）、platform-operations（1）、public-governance（2）、complaints（2）。另 13/13 通过（1.8m，`deep-pages-2.log`）：u01-procurement-unified（6）、u05-full-chain（1）、u06-accepted-library（1）、u03-real-chain（2）、u02-role-permissions（3）。覆盖简报/项目详情、合作邀请与变更详情、创作者制作任务与详情页编辑、成果资产库、平台账号/公开内容/投诉/运行用量页面的真实接口读写。
- **口径与边界（如实）**：三端页面代码真实存在且本次实跑可渲染、可调真实接口；但**平台管理员仍为 0/1 阻塞**——本次平台管理员仍是隔离 schema 内临时管理员，主库 `bcp` 无 `platform_administrators` 行，发布前审核与安全日志无页面/接口；页面走查只验证顶层路由渲染（不代替链用例中的交互），深页交互由上述链路用例覆盖；创作者侧既有小缺口（无独立归档/恢复与整项目导出、「提交内部审阅」无独立状态、成员 /work 页 h1「我的工作」与导航「团队协作」措辞差异）不变。本次未改 `apps/web/src`、`apps/api` 产品代码与既有测试，未提交、未推送。

### 2026-12-24 追加：本机体验操作手册与入口只读核验

- **产出**：新增 `docs/本地体验操作手册.md`（面向本机体验的临时操作手册；功能口径仍以 `docs/功能说明.md` 为准，本次未改功能、未改产品代码）。
- **环境**：主体验栈 `http://127.0.0.1:3000`（web，API `127.0.0.1:8000`，主库 `bcp`）；独立角色验收栈 `http://127.0.0.1:9001`（web，API `127.0.0.1:9002`，隔离库 `brand_content_e2e_20261223`）；两栈均监听，Docker PostgreSQL 容器 healthy。
- **只读浏览器核验（`.runtime/manual-check/`，Playwright + 本机 Edge，未写业务数据）**：①`http://127.0.0.1:3000/login` 开发预填存在，直接点“登录”后落到 `/workspaces`；②品牌工作区“山雾咖啡”22 个页面（overview/work/briefs/简报详情/projects/项目详情/engagements/cooperations/partners/catalog/assets/plans/library/resources/members/settings/finance/reports/audit/marketplace/messages/notifications）均 200、无 pageerror、无告警；③创作者工作区“野岸影像”15 个页面（overview/work/projects/cooperations/profile/marketplace/library/resources/members/settings/finance/reports/audit/messages/notifications）均 200、无告警；④`/dev/project`（h1 项目中心）200；⑤9001 `/dev/roles`（h1 四角色验收）与 `/dev/creator-roles`（h1 创作者端验收）200；3000 上 `/dev/roles/session`、`/dev/creator-roles/session` 返回 404（符合端口守卫，角色验收固定 9001）。
- **示例数据核对**：`bcp` 中山雾咖啡预置链真实可点：简报“冬日挂耳礼盒影像”修订 3 已转立项；项目“冬日挂耳礼盒影像”active、¥100.00、截止 2026-12-30；交付项应交 2；任务“冬日礼盒 · 主视觉”提交 1 版（1 张图片、说明“第一版构图”、版本 1 待审核）；点任务后出现“退回修改 / 验收通过”。双边合作邀请当前 0 条（手册第 2.3 节给出从新建简报→标记待立项→邀请创作者工作区 `084721b2-7a02-4ab1-961f-2189fb6ea884` 的完整走法，未实际写入以免改动主库数据）。
- **平台管理员**：主库 `bcp` 与隔离库均仍为 0 行；未执行 grant。手册第 5 节给出可选的本机 `python -m app.platform_admin --grant/--revoke` 命令与影响说明；已用 `--help` 及针对隔离库的“不存在邮箱”探针确认 `scripts/common.sh` 环境加载与 CLI 入口可用（返回 `platform_user_not_found`，未产生写入）。
- **首次核验超时如实记录**：首轮只读脚本因每页等待 networkidle 触发 5 分钟用例超时，在品牌侧第 19 页（操作记录）等待期间页面被关闭，此前 18 页已确认 200 且无错误；改为等待 h1 后重跑 23.2s 补完品牌侧余下 4 页（audit/marketplace/messages/notifications）、创作者侧 15 页、`/dev/project` 与 9001 两角色页，结果如上。未提交、未推送。
- **2026-12-24 按用户明确确认（回复“临时授权”）执行临时授权**：对演示账号（改版预览）在**主库 `bcp`** 执行 `python -m app.platform_admin --grant`，输出 `{"user_id":"7bc3d4b3-aac9-4cde-a1ca-bf41fbeb8072","active":true}`；`platform_administrators` 现有 1 行有效记录。只读浏览器（Playwright）核验：预填登录后落到 `/platform/users`；`/platform/users`（h1 用户管理）、`/platform/content`（h1 公开内容）、`/platform/complaints`（h1 投诉管理）、`/platform/operations`（h1 运行与用量）均 200、无 API ≥400、无 pageerror；平台身份下 `/workspaces` 仍可打开（200，h1 工作区，可见山雾咖啡）。未改动工作区业务数据（cooperations 0、brand_briefs 17 不变）。**此授权为临时体验性质，验收口径仍为平台管理端-角色（0/1）；体验结束后按手册 5.2 执行 `--revoke` 恢复 `bcp` 0 个平台管理员**。手册第 5、7、8 节已同步标注该临时授权状态。

### 2026-12-24 追加：前端壳层与视觉逻辑重构（纯视觉层）

- **范围**：按用户 2026-12-24 要求「保证原风格、添加动效、修正导航位置乱跑/无分格/大白底」，只改壳层与视觉层。审计文档 `docs/design-review/2026-12-24-前端重构审计.md`；用户指南 `docs/功能说明.md` 第62节与第8节变更记录同步。
- **实现摘要**：①唯一持久壳层——`(protected)/layout.tsx` → `ProtectedShell`，由路径推导工作区并持久渲染侧栏/顶栏；工作区 layout 改为透传，`/workspaces`、`/account` 去掉各自 `Shell`；②平台四页并入壳层，新增 `platform-nav.tsx`（`PlatformHeading`/`PlatformNav`，保留 `nav[aria-label="平台导航"]`、6 入口、退出按钮及锁定/脏保护），根节点由 `<main>` 改 `<div>`，平台 CSS 根改为透明无 100vh 内边距 0；③`globals.css` 增补画布渐层、顶栏吸顶、面板/空态框、昼夜页面入场 `page-rise`/`page-lumen`、侧栏生长条、标签下划线、按钮/弹窗动效与平台页签样式；④新增契约测试 `apps/web/tests/shell-refine-contract.test.mjs`（先写红再实装）。
- **契约与静态验证**：`npm test`（apps/web）= 434 项，420 通过 / 0 失败 / 14 环境跳过；`npm run typecheck` 通过；`npm run build` 通过（Production traces checked: 59; private-file violations: 0; Development-document violations: 0）。
- **真实浏览器核验（本机 Edge + Playwright，复用的 `http://127.0.0.1:3000` 预览账号与主库 `bcp` 只读页面，未写业务数据；截图存 `.runtime/audit-20261224-after/` 与 `night/`）**：
  - 39 条受保护路由全部 200、控制台 0 页面错误、横向溢出 0；所有路由 `sidebar x=0 w=244`、`topbar y=0 h=61`、`main x=244 y=61 w=1196` 完全一致（重构前平台页为 4 套不同头部/宽度，公开内容与投诉页主区为 `rgb(255,255,255)`）。
  - 几何量测（平台4页 + `/workspaces` + `/account` + 品牌工作区 3 页）：身份框 y=151 h=67、分组标题 y=230、主导航首项 y=265 逐页一致；客户端跳转前后侧栏 DOM 探针与 `window` 标记均保留（未重挂载），platform users→operations 与 plans→account 的导航首项 y 均为 265。
  - 昼夜：经顶栏天体开关切到 night 后 `data-theme=night`，`.brand-page-content` 动画为 `page-lumen`、画布底色 `rgb(12, 20, 32)`；日间动画为 `page-rise`。
  - 窄屏 390×844 抽查 11 页横向溢出均为 0；平台页签换行显示正常。
- **未覆盖范围（如实）**：本轮未重跑依赖隔离验收栈（9001/9002 + 隔离库）的 Playwright 全量 e2e，也未重跑后端 pytest（零后端改动）；既有像素断言（弹窗/抽屉 `rgb(255,255,255)`、首页状态线 `rgb(217,172,56)`/`rgb(217,140,140)`）依赖的日间令牌与组件结构逐一保留并由契约测试守护，但未在本次实跑那些用例。


### 2026-12-24 追加：前端第二轮精修（快速跳转、滑动指示、分块入场与统一面板）

- **范围**：按用户 2026-12-24「继续做，参考优秀项目」要求，在第一轮壳层重构之上只改视觉与交互层；审计与参考归纳见 `docs/design-review/2026-12-24-前端重构审计.md` 第 5 节；用户指南 `docs/功能说明.md` 第 62.5 节与第 8 节变更记录同步。角色计数不变（品牌端 4/4、创作者端 4/4、平台管理端 0/1）。
- **实现摘要**：①新增 `apps/web/src/components/command-palette.tsx`（⌘K / Ctrl+K 快速跳转浮层：按名称/分组/路径过滤，分组列出当前工作区、工作区管理、其它工作区、个人入口；平台路由列平台管理四入口；↑↓ 环绕、Enter/点击打开、Esc 关闭归还焦点、空结果「没有匹配的页面」；跳转前用临时 `a[href]` 派发点击探测页面捕获阶段未保存守卫，被拦截不跳转，未被拦截走 `requestWorkspaceNavigation`）。②`shell.tsx` 集成 `CommandPalette` 与顶栏 `command-trigger`（`aria-label="快速跳转"`，窄屏只留图标），整壳包 `MotionConfig reducedMotion="user"`；侧栏激活项与分组标签激活条改为 `motion.span layoutId="rail-active" / "section-active"` 弹簧滑动（`bounce 0.18, duration 0.38`），旧静态下划线 `content: none`。③`globals.css` 补齐：分块入场 `block-rise`（单根页面 `.brand-home/.reporting/.pa > .pa-main` 子块依次 0/.05/.1/.15/.2s）；面板扩展至 `.plan-table/.market-list/.mc-list/.bw-partner-directory` 与 `.data-table`（`separate` + 圆角外框、表头浅底、末行去线、行悬停过渡）；页级标题统一 38px（≤700px 为 31px）；`.reporting/.InboxRoot/.MessagingRoot` 背景透明回到纸面；命令面板与触发钮样式（夜间用 `--sheet` 底色）。④新增契约测试 `apps/web/tests/shell-delight-contract.test.mjs`（4 项，先写红再实装）。
- **静态验证**：`npm test`（apps/web）= 438 项，424 通过 / 0 失败 / 14 环境跳过；`npm run typecheck` 通过；`npm run build` 通过（Production traces checked: 59; private-file violations: 0; Development-document violations: 0）。
- **真实浏览器核验（本机 Edge + Playwright，复用 `http://127.0.0.1:3000` 预览账号与主库 `bcp` 只读页面，未写业务数据；截图存 `.runtime/audit-20261224-after2/`）**：
  - 命令面板：`Meta+K` 打开后焦点在 `combobox`（`aria-modal=true`、`aria-controls=command-listbox`、`aria-activedescendant` 指向首项），4 分组 23 项；输入「预算」过滤为「预算与收支」一项，回车到 `/app/…/finance`；触发钮打开后 Esc 关闭且焦点回到「快速跳转」；无匹配显示「没有匹配的页面」（`role=status`）；注入捕获监听器拦截 `/reports` 时回车后 `guarded=true`、URL 仍为 `/plans`、面板关闭；鼠标点「需求简报」到 `/briefs`。夜间面板底色 `rgb(18, 32, 46)`、选中项 `rgb(18, 59, 54)`。
  - 滑动指示：激活链接背景 `rgba(0, 0, 0, 0)`、药丸 `rgb(216, 238, 82)` 位于激活链接内且全页 1 个；计划与需求→合作管理药丸 y 313→361；内容计划→需求简报激活条 x 284→369、全页 1 条、旧 `::after` 计算值 `none`。
  - 动效：工作台 7 个子块与经营统计子块 `animationName=block-rise`、延迟 0/.05/.1/.15/.2s；日间 `.brand-page-content` 为 `page-rise`，切夜间后 `data-theme=night` 且为 `page-lumen`。
  - 全量扫描 37 条路由（平台 4 + 个人 2 + 品牌 18 + 创作者 13）：横向溢出 0、`pageerror` 0、`sidebar x=0 w=244`、`topbar y=0 h=61`、`main x=244` 一致；页级 h1 计算字号 38px（含资源排期/总体项目/操作记录；第一轮时后三者为 28/28/28）；`.reporting/.InboxRoot/.MessagingRoot` 背景 `rgba(0, 0, 0, 0)`；面板计数：内容计划 1、合作方 1、供需中心 1、成员与邀请 1。
  - 视口：1024×768 抽查 8 页、390×844 抽查 8 页横向溢出 0；390 下命令面板 358×560、⌘K 键帽隐藏、顶栏 69px。
- **未覆盖（如实）**：依赖隔离验收栈（9001/9002 + 隔离库）的 Playwright 全量 e2e 与后端 pytest 本轮未重跑（零后端改动）；像素断言用例未在本环境重跑，其依赖的日间令牌与组件结构保留并由契约测试守护；命令面板未做触屏手势测试。未提交、未推送。


### 2026-12-24 追加：项目详情页信息层级精简（纯视觉层）

- **范围**：按用户 2026-12-24 对品牌端项目详情页「有点乱、极简应体现在只展示关键内容」的反馈，只改项目详情页的布局、视觉与层级；审计与前后量测见 `docs/design-review/2026-12-24-前端重构审计.md` 第 6 节，用户指南 `docs/功能说明.md` 第 62.6 节与第 8 节变更记录同步。角色计数不变（品牌端 4/4、创作者端 4/4、平台管理端 0/1）。
- **实现摘要**：①`projects.tsx`：约定交付清单与项目交付进度包进一个 `.bw-baseline-panel` 圆角面板；`ProjectSources`（当前有效资料）从主栏移到右侧 `aside`（新增 `bw-project-aside` 专属类）合作信息之后、立项资料快照之前；合作信息只留立项合作方与更新时间；范围与变更只留当前范围（去掉与顶部事实条重复的版本/截止日期/金额）。②`project-closure.tsx`：`ProjectSources` 改为 `.bw-source-current` 紧凑区块（`bw-source-heading` + `bw-source-version` 徽标 + 32px 纠正按钮）；调用 `BriefSourceSummary` 时传 `heading={false}`，历史版本仍在折叠 `<details>` 中。③`brief-source-summary.tsx`：新增 `heading?: boolean`（默认 true，其它调用处不变）；无参考图（`media.length > 0` 为假）时不渲染「选定参考图片」标题与图片区。④`workbench.css` 追加项目详情专属规则：基线面板、横向紧凑状态计数、文字下划线分区页签（仅 `.bw-workspace-main .bw-section-nav`）、右栏当前资料区块（仅 `.bw-project-aside` 下，避免影响需求简报详情的共用 aside）、分区标题 16px、原始快照收尾弱化。
- **契约先行**：新增 `apps/web/tests/project-detail-clarity-contract.test.mjs`（4 项：基线与主/侧栏结构、当前资料紧凑区块与空媒体标题保护、重复事实移除、样式规则），先写红再实装至绿。
- **静态验证**：`npm test`（apps/web）= 442 项，428 通过 / 0 失败 / 14 环境跳过；`npm run typecheck` 通过；`npm run build` 通过（Production traces checked: 59; private-file violations: 0; Development-document violations: 0）。
- **真实浏览器核验（本机 Edge + Playwright，复用 `http://127.0.0.1:3000` 预览账号与主库 `bcp` 只读页面，项目 `cb54c7f4-9c96-431f-9940-3bbe44330133`，未写业务数据；截图存 `.runtime/audit-20261224-project/after-full.png`、`after-top.png`、`after-390.png`）**：
  - 页面总高 2806 → 2121px；1440×900 与 390×844 横向溢出 0；`pageerror` 0。控制台 4xx 仅登录页探测 `/api/v1/auth/me`（401）与本地夹具探测 `/dev/roles/session`、`/dev/creator-roles/session`（404），重构前已存在，与本次无关。
  - 左栏：基线面板 468px（原交付清单 373 + 进度 212）；分区页签 69 → 40px；任务与交付 385px；范围与变更 575 → 373px；原始立项快照 163 → 109px。右栏：合作信息 378 → 190px；当前有效资料 162px；立项资料快照 162 → 77px；品牌参考资料 358px 不变。
  - 计算样式：分区标题 16px、进度标题 13px、原始快照标题 13px、右栏标题 14px；基线面板圆角 12px、白底 `rgb(255, 255, 255)`；状态计数 `display:flex`、单项 `flex-direction:row`、高 21px；页签链接 `border-bottom 2px`、背景透明。
  - 页面文本：不含「当前约定版本 / 当前截止日期 / 当前约定金额 / 当前资料内容 / 创建时间」；无参考图时不出现「选定参考图片」；`纠正项目资料`、`新建任务`、`发起范围变更` 各 1 个；`项目概况 / 当前工作 / 约定交付清单 / 项目交付进度 / 立项资料快照 / 当前有效资料 / 项目资料` 区域标签全部存在；右侧栏含 1 张参考图。
- **未覆盖（如实）**：依赖隔离验收栈（9001/9002 + 隔离库）的 Playwright 全量 e2e 与后端 pytest 本轮未重跑（零后端改动）；只读角色按钮隐藏、资料纠正流程、变更过期提示未在浏览器重新操作，只保留既有 e2e 定位约定并由结构契约守护；需求简报详情页共用 `.bw-detail-page`，其分区标题同样变为 16px，但未单独实拍。未提交、未推送。

### 2026-12-24 追加：按用户要求在主库实走一条双边合作（体验数据）

- **触发**：用户反馈“合作项目只在品牌方能看到、创作者端看不到”，确认原因是预置的「冬日挂耳礼盒影像」为品牌内部立项（`brand_proposals.external_quote_id IS NULL`，`cooperations` 无关联行），创作者端「我的项目」按 `Cooperation.creator_workspace_id=ws AND status='confirmed'` 过滤；用户回复“走一遍建出来”。
- **执行方式**：Playwright（本机 Edge）在 `http://127.0.0.1:3000` 真实页面走完完整用户路径，未走接口捷径：山雾咖啡新建简报（品牌/商品/参考图 reference.jpg、标题「春日限定挂耳礼盒主图」、官网、图片 2 张、截止 2027-01-15、预算 ¥120.00、含内容目标/受众/交付要求）→ 标记待立项 → 「邀请创作者」选合作方野岸影像、填创作者工作区 `084721b2-7a02-4ab1-961f-2189fb6ea884`、共享商品事实与参考图 → 野岸影像在「合作邀请」接受 → 方案草稿（承接 2 张、报价 ¥128.00、交付 2027-01-15、方案说明、含 1 次修改、备注）保存并正式提交 → 山雾咖啡「确认报价并立项」。脚本存 `.runtime/manual-check/bilateral.mjs`，阶段状态 `bilateral-state.json`；无 `pageerror`，仅登录前 1 次 `/api/v1/auth/me` 401（既有行为）。
- **落库结果（主库 `bcp`）**：brief `346fd4b7-1945-4d6e-8c7a-3886280f839d`（converted，version 3）；cooperation `9971d634-d828-446b-be47-32143a610b8a`（confirmed，brand 山雾咖啡 ws，creator 野岸影像 ws，confirmed_quote 非空）；quote submitted ¥128.00（2 张，2027-01-15，修改 1 次）；project `18fce5bf-51cd-40f2-bec2-979f5c59a31f`（active，¥128.00，due 2027-01-15，0 项制作任务，交付项「春日限定挂耳礼盒主图」图片应交 2）；`brand_partners` 的「野岸影像」已回填 `creator_workspace_id`。山雾咖啡项目数 1→2。
- **双方可见性核验（只读浏览器，`verify-bilateral.mjs`）**：品牌 `/app/07f429be…/projects` 出现新项目（共 2 条）；创作者 `/app/084721b2…/projects` 出现新项目「春日限定挂耳礼盒主图」（0 项制作任务 · 截止 2027-01-15 · 制作进行中 · ¥128.00），截图 `creator-projects.png`；两侧项目详情均 200 且无 pageerror（创作者标题：交付清单/制作任务/共享资料与约定/收尾核对；品牌标题：“等待创作者推进交付”、任务清单 0）。注：核验时项目详情页刚由另一并行改动做过视觉层级精简，本次未改任何代码。
- **文档**：手册 `docs/本地体验操作手册.md` 0/2.1/2.3/3.1/3.4 已同步这条真实数据与链接。平台管理员临时授权状态未变（主库 `bcp` 仍为 1 行有效临时授权，待用户通知撤销）。未提交、未推送。

### 2026-12-24 追加：导航改为六大模块（工作台 / 聊天 / 市场 / 合作 / 资料 / 管理）

- **触发**：用户提出“既然有站内对话，不管哪一方主页都应该是工作台、聊天、市场，而不是内嵌在某个功能里面；左边只保留大功能大模块切换，小功能不出现”，并在方案说明后回复“你先做出来我才知道怎么样”。本轮实现一级模块导航与页内页签；**市场只立一级入口和模块壳子**（页面标题与页内页签保持原样：品牌「供需中心」、创作者「作品与服务」），多模态检索/RAG 仍暂停未实现，不宣称 Q 有任何进展。
- **实现摘要**：①`apps/web/src/lib/workspace-navigation.ts`：品牌端与创作者端 `main` 统一为 `home / chat / market / cooperation / data / management` 六组；品牌端 `合作` 页签 = 内容计划、需求简报、合作项目、合作邀请、合作方、总体项目、资源排期，`资料` = 品牌与商品、资料库、成果资产；创作者端 `合作` = 我的项目、合作邀请、资源排期，`资料` = 创作者档案、成果资产；`管理` 成为第六大模块（基本设置、成员与邀请；所有者/管理员另有预算与收支、经营统计、操作记录），不再单独渲染管理侧栏块；`聊天`（站内会话）与 `市场`（供需中心/作品与服务）为单页模块，不显示页内页签。角色首页名保持原样（品牌端 工作台/我的工作/品牌概览，创作者端 工作台/团队协作），不重开已裁决的 X-03 首页命名。②`apps/web/src/components/shell.tsx`：主导航渲染六个模块，移除 `#brand-management-nav` 独立块，⌘K 快速跳转改为列出六个模块下全部小页并标注所属模块，面包屑不再重复“工作台 › 工作台”，移动端菜单与折叠侧栏沿用。③`apps/web/src/components/brand/brand.css`：删除 `#brand-management-nav` 死规则，侧栏底部入口恢复贴底（`margin-top: auto`）。④`apps/web/src/components/command-palette.tsx` 无需改动。
- **契约/单元测试先行**：重写 `apps/web/tests/workspace-navigation.test.mjs`（8 项：六模块顺序与角色首页、品牌/创作者各模块页签与 href、23 条工作区路径逐条唯一归属、深链接、角色可见管理项、通知/会话/成果归属、个人空间两条），同步 `marketplace.test.mjs`（市场归属 `market`、主模块数 6）、`engagements.test.mjs`（主模块数 6）、`redesign-contract.test.mjs`（壳层契约改为六模块、无旧管理侧栏块）。先写红后实装至绿。`cd apps/web && npm test`：**440 项，426 通过、0 失败、14 环境跳过**；`npm run typecheck` 通过。
- **真实浏览器核验（本机 Edge + Playwright，`http://127.0.0.1:3000` 演示账号，主库只读、未写业务数据；脚本 `.runtime/manual-check/nav-check.mjs`，截图 `.runtime/manual-check/nav/*.png`）**：品牌端 19 个页面 + 创作者端 14 个页面共 **33 个页面状态全部符合预期（0 不一致、0 运行时报错）**——每个页面主导航均为 `['工作台','聊天','市场','合作','资料','管理']`，当前模块高亮正确（多页模块 `aria-current=location`、单页模块 `page`），页内页签名称/顺序/当前项正确，无旧 `#brand-management-nav`，横向溢出 0。深链接 `/app/07f429be…/projects/18fce5bf…` 保持 合作 / 合作页面 / 合作项目 高亮，面包屑“山雾咖啡 › 合作 › 合作项目”。⌘K 面板列出 23 项并按模块分组（如“站内会话 聊天”“供需中心 市场”“操作记录 管理”）。390×844 展开导航显示六个模块、无溢出；截图 `brand-mobile-projects.png`。仅登录前 `/api/v1/auth/me` 401 与开发夹具 `/dev/*/session` 404 为既有噪音，已从报错统计排除。
- **Playwright e2e（隔离验收栈 9001 + 9002/隔离库，未写主库 `bcp`；其中 accounts/brand/owner 以 `WEB_BASE_URL=http://127.0.0.1:9001` 运行）**：同步更新 13 个 spec 的导航文案/选择器，并重写 `navigation.spec.ts`、`roles-home-navigation.spec.ts` 的六模块与页签断言。结果：`navigation.spec.ts` 3/3；`roles-home-navigation.spec.ts` 1/1；`accounts + roles + workspace-leave-stale` 15/15；`brand + owner` 20 项中首轮 19 通过、1 项在 `setupBrand` 注册阶段偶发失败（同一测试单独重跑通过）；`u02-role-permissions + acceptance-af` 7/7；`messaging + brief-sources` 19 项中首轮 16 通过、3 项因连续注册触发 429（与被改导航无关），等待 35 秒后 3/3 通过；`integration-cross-chain-permissions` 10/10；`roles-prerequisites` 9/9（含八个团队角色与平台管理员）。导航改动的 13 个 spec 均有通过记录。
- **未覆盖（如实）**：未重跑全部 Playwright 文件（只跑与导航相关及被改动的 13 个 spec）、未跑后端 pytest（本轮零后端改动）；`brand.spec.ts` 首次运行的 1 次注册失败为环境偶发，已单测通过但未重跑整文件；市场/多模态检索、RAG 未实现；平台管理员临时授权仍为主库 1 行（等待用户通知撤销）；未提交、未推送。角色计数不变：**品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**。
- **文档**：`docs/功能说明.md` 第 17 节改写为六模块版并在第 8 节变更记录首行登记；`docs/本地体验操作手册.md` 2.2/2.3/2.4/3.1–3.5 同步新入口与直链说明。

### 2026-12-25 追加：市场模块改为作品优先首页（直搜、优质作品、热度/预算、创作者协作邀请）

- **触发**：用户反馈“市场那块比较符合我的要求，但是需要改一下。你点开这个模块，肯定是先展示优质作品然后可以点进去跟对应的创作者合作，创作者也可以向别的优质创作者发起邀请，然后才是那一套链路，品牌方发布需求，这个可以展示热度展示预算也可以直接加一个搜索框而不是还要点一个发现需求按钮”。本轮实现市场首页改版与创作者协作邀请；**RAG/向量/多模态检索仍暂停未实现**，搜索沿用现有公开条目文字匹配。
- **实现摘要（后端，PostgreSQL）**：①`PublicListing` 新增计算字段 `heat`（不写入或回填历史公开快照，旧快照读出为 0）：作品按当前未撤回的创作者协作邀请数，服务套餐按服务咨询数，公开需求按未撤回申请数；`GET /api/v1/marketplace/listings` 新增 `sort=latest|featured`（默认 latest，featured 按热度、创建时间、id 倒序；非法值 422），分页/可见性/隐私过滤不变。②迁移 `0035_market_creator_invitations` 新增 `market_creator_invitations` 表（唯一约束 发送方+接收方+作品，版本/消息长度/状态/非自邀检查约束，目标查询索引），扩展 `messaging_conversations` 的来源类型检查为 `cooperation|consultation|creator_invitation`；降级锁表并拒绝丢失任何邀请或协作邀请会话记录。③新增 `/workspaces/{wid}/marketplace/creator-invitations` 的 POST 发送、GET received/sent 列表及 accept/decline/withdraw；发送要求创作者工作区所有者/管理员、作品当前公开且版本一致、不能向自己发；相同发送方/接收方/作品重复相同内容幂等返回原记录，不同内容/版本 409 `marketplace_invitation_exists`；状态变更要求正确的接收/发送方管理者与当前版本，非待处理 409 `marketplace_invitation_state`；接受时幂等创建/复用一条 `creator_invitation` 会话并记录 `conversation_id`，拒绝/撤回不建会话。④消息服务支持 `creator_invitation` 来源（只有已接受邀请可开启会话，来源链接指向 `/marketplace?tab=invitations`，来源列表仅发送/接收双方可见）。
- **实现摘要（前端）**：①`apps/web/src/components/marketplace/workspace-marketplace.tsx` 默认进入市场发现（home），移除旧“发现作品与需求”头部按钮；品牌页签改为 市场发现/公开需求/服务咨询/公开资料，创作者页签为 市场发现/作品管理/服务套餐/协作邀请/我的申请/公开资料；旧 `?tab=...`、`?service=&revision=`、`?apply=&revision=`、`?listing=` 地址保留。②新增 `market-home.tsx`：顶部直接搜索（`q` + `search_kind` + 24 条分页，写入 `replaceState`，250ms 防抖，调用现有 `/marketplace/listings?q=`，无 AI/RAG 接口）；搜索外按顺序展示「优质作品」（`kind=work&sort=featured&limit=6`，封面/创作者/标题/热度 + 与创作者合作或向创作者发起邀请）、仅创作者可见的「创作者协作邀请」摘要（待处理最多 3 条 + 去处理）、「公开需求」（预算/热度/可承接/截止日期 + 查看详情；创作者所有者/管理员可申请承接）。③`discover.tsx` 作品详情新增「与创作者合作」（创作者公开服务套餐 + 品牌工作区选择 + `?service=&revision=` 原链路）与「创作者之间发起邀请」（发送工作区选择、说明输入、`invitationInput` 校验、确认弹窗、成功提示与查看我发出的邀请）；需求/服务详情与列表展示预算/热度。④新增 `creator-invitations.tsx`（收到的/我发出的邀请，接受/拒绝/撤回均 ConfirmDialog，说明只开会话不立项/不收费/保留记录，仅所有者/管理员在已接受时可打开 `/messages?conversation=`，非管理者只读并提示；邀请是普通成员时显示“只有所有者或管理员可以打开协作会话”）；消息工作台接受 `creator_invitation` 来源与筛选选项。⑤补充 `marketplace.css` 样式（沿用既有令牌，含 1024/680 响应式与 reduced-motion 规则）。⑥前端复核修正（8 项）：重复提交已处理邀请时按返回状态显示“已接受/已被拒绝/已撤回”而非“等待对方处理”，已接受时直接给出站内会话入口；搜索框保留输入中的空格（仅查询与写地址时裁剪）；搜索结果、首页卡片和需求列表链接带上 `?kind=`，详情页“返回发现”在缺少 kind 参数时回退到条目本身类型，保留搜索上下文；作品详情每个服务套餐改为独立一行且按钮可见文字为“用“<套餐标题>”发起定制需求”，多套餐不再出现同名按钮；品牌只读成员与无品牌工作区分别提示，只读成员不显示发起合作按钮；作品详情先判断登录加载状态再判断未登录，避免闪现登录按钮；市场条目与分区标题长词换行，服务套餐行窄屏不溢出。
- **测试与验证（全部真实 PostgreSQL / 隔离栈，无 SQLite/内存替代）**：
  - 后端：`bash -c 'source scripts/common.sh && read_local_environment && cd apps/api && TEST_DATABASE_URL="$DATABASE_URL" ../../.venv/bin/python -m pytest tests/test_marketplace.py tests/test_marketplace_invitations.py tests/test_messaging.py tests/test_complaints.py tests/test_package_f_profiles.py tests/test_package_f_termination_capacity.py tests/test_public_governance.py tests/test_acceptance_k_20261117.py tests/test_architecture_inventory.py -q'` → **202 passed, 2 skipped (Windows junction), 2 warnings in 227.95s**。其中新增 `tests/test_marketplace_invitations.py` 5 项覆盖需求/作品/服务热度与 featured 排序、邀请权限/自邀/版本/幂等/双方/第三方隔离、接受开会话与消息可见性、拒绝/撤回、下架与重新发布后的旧版本拒绝；原有迁移数据保留测试（含 0022 降级守恒参数组）通过；`tests/test_marketplace.py` 公开字段集合断言同步加入 `heat`。
  - 前端静态（复核修正后重跑）：`cd apps/web && npm run typecheck` 通过；`npm test` → **446 项，432 通过、0 失败、14 环境跳过**（原有 441 项 + 新增 `market-home-contract.test.mjs` 5 项；`marketplace.test.mjs` 增加 `invitationInput`/`invitationLabels`/`invitationSendNotice` 校验）。重新导出 `apps/api/openapi.json` 与 `apps/web/src/lib/generated-api.d.ts`（新增 `sort`、`CreatorInvitationInput/Out`、三条状态接口及类型）。
  - 真实浏览器 e2e（本机 Edge + Playwright，`http://127.0.0.1:9001` 隔离前端 + `9002` 真实 API + 隔离库 `brand_content_e2e_20261223`，未写主库 `bcp`）：新增 `tests/e2e/market-home.spec.ts` 在复核修正后重跑 **2/2 通过（7.0s）**（品牌首页直搜并核对“搜索 → 优质作品 → 公开需求”顺序、预算 ¥300.00 与热度 1、搜索直达作品、服务套餐合作链接进入原 `?service=&revision=` 流程、需求详情预算/热度；创作者 B 从作品详情填写说明并经确认弹窗发送邀请 → 创作者 A 收到并确认接受 → 打开双方站内会话且来源会话列表一致）。截图由 `capture` 在 1920/1440/1024/390 四档宽度生成，无横向溢出：`.runtime/roles/market-home-brand-1440.png`、`.runtime/roles/market-work-invite-sent-1440.png`、`.runtime/roles/market-invitations-accepted-1440.png`。
  - 既有 e2e 更新与回归：`marketplace.spec.ts` 两处、`marketplace-conflicts.spec.ts` 一处、`roles-prerequisites.spec.ts` 一处、`u01-procurement-unified.spec.ts` 一处显式指向 `?tab=work` / `?tab=demands`。`marketplace.spec.ts + marketplace-conflicts.spec.ts` 首轮 9/10（匿名发现页图片自然宽度 0）；排查为本轮重启隔离 API 时遗漏隔离媒体目录 `CATALOG_STORAGE_DIR=.runtime/redesign-2026-12-22/e2e-private/catalog-media`，测试上传的 9 个文件落入默认目录后已移回隔离媒体目录，并以该环境变量重启 9002；复测匿名发现页 1/1 通过，隔离库 8 个公开作品图片均可读取（0 损坏）；复核修正完成后再整套重跑 `tests/e2e/marketplace.spec.ts` → **7/7 通过（12.1s）**。“`roles-prerequisites.spec.ts` + `u01-procurement-unified.spec.ts` 首条” → **10/10 通过（1.6 分钟）**。
- **迁移与运行环境**：迁移 `0035_market_creator_invitations` 已应用到主库 `bcp` 与隔离库 `brand_content_e2e_20261223`；两边 `alembic current` 均为 `0035_market_creator_invitations (head)`；已重启本机 8000 与 9002 API 进程并确认 `/health/ready` 200（9002 带隔离媒体目录）。主库 `bcp` 当前公开条目为 0（首页显示空状态与去发布入口），隔离库可看到公开作品/需求；平台管理员临时授权仍为主库 1 行有效，等待用户通知撤销。
- **独立复核**：对本次改动跑了一次聚焦的前端 + 后端独立复核；前端复核返回 8 条发现（均已修正并重跑上述静态检查与 `market-home.spec.ts`），后端复核子代理长时间未返回结果被中止、没有产出可用结论，因此后端仅以实际 pytest 用例与真实 PostgreSQL 运行结果为准（未获独立复核结论）。
- **未覆盖/限制**：未重跑全部 Playwright spec 与全套后端测试（只跑受影响文件/用例；`navigation.spec.ts + messaging.spec.ts` 合并运行 8 项通过、2 只因连续注册触发限流 429 失败；等待冷却后单独复测 `navigation.spec.ts:62`、`navigation.spec.ts:88` → 2/2 通过（6.1s），非导航或市场代码问题）；热度是互动计数，不含浏览量/推荐/人工审核；搜索是文字匹配，不是多模态或 RAG；接受邀请仅开启站内会话，不成立项目/预约/收费；不涉及外部发布、真实支付或平台审核；角色计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**。未提交、未推送。
- **文档**：`docs/module-01-contract.md` 追加 2026-12-25 合同补充（热度定义、featured 排序、0035、邀请接口/错误码/幂等与权限、消息来源与 href、前端路由与确认弹窗契约、范围限制）；`docs/功能说明.md` 更新第1、17、25.1、25.5 节，新增第25.6节并在第8节变更记录首行登记；`docs/本地体验操作手册.md` 更新2.4/3.5表格、新增2.5节体验步骤与边界/日期。
### 2026-12-25 追加：市场独立视觉「鲜作市场」与提需求入口去重（纯前端视觉与入口整理）

- **触发**：用户反馈“市场可以单独做视觉设计，做成独立大模块，可以参考行业内市场的风格设计，同时如片中提需求会重复。如果你需要素材，可以给我提示词生成”。本轮只改市场前端视觉与提需求入口，**未改后端、API、数据库、权限或热度规则**，RAG/向量/多模态检索仍暂停。
- **实现摘要（前端）**：①`apps/web/src/components/marketplace/market-masthead.tsx` 新增「鲜作市场 · CONTENT MARKET」主视觉（品牌标题“供需中心”/创作者标题“作品与服务”、三步提示、主视觉静物图 + CSS 印章/票券拼贴；子页用 compact 版）。②`workspace-marketplace.tsx` 将模块页签提到主视觉上方，首页与子页共用页签；子页在主视觉下保留原内容与上下文，compact 主视觉与内容间留 22px（窄屏 16px）间距。③`market-home.tsx` 重排为：页签 → 主视觉 → 悬浮搜索台（搜索框 + 范围药丸 全部/作品/服务/需求，URL 状态 `q/search_kind/offset`，沿用 `/marketplace/listings?` 现有文字搜索与 featured 排序，无关键词也可切换范围直达）→ 优质作品展台（≥3 件首件跨行主展品 + 右列双卡 + 下排三卡，不足 3 件保持三列卡片宽度、窄屏单列）→ 创作者协作邀请摘要 → 公开需求列表（预算/热度/截止日期分格）。④提需求去重：首页完全移除「去发布公开需求」按钮和 `?tab=demands` 链接；公开需求空态只提示“请前往上方「公开需求」页签新建”，发布入口只保留「公开需求」页签内「新建公开需求」；搜索范围标签改为 全部/作品/服务/需求，消除与「公开需求」页签的同名重复。⑤`marketplace.css` 增加作用域限定的市场专属日/夜令牌（`.market-page, .market-public` 与 `[data-theme="night"] :is(...)`，日间奶油纸面/深松绿/黄绿/陶土，夜间深海蓝/青绿）与上述组件样式、空态样片框、子页圆角面板与公开 `/discover` 同源视觉；不修改 `:root` 或既有夜间全局令牌。⑥公开 `/discover` 匿名浏览仍无登录墙。
- **独立复核实修（无障碍/体验，15 条 important 全部修复）**：①主模块页签改回真实导航链接（`aria-current=page`，不再用不完整 tab 角色）；搜索范围、公开发现分类和邀请方向改为 `role=group` + `aria-pressed` 按钮组；封面链接不再 `aria-hidden`，带可读标签；补齐装饰图标 `aria-hidden`；搜索框边框使用 `--market-field`（日间 #8A816B / 夜间 #6C8A95）与高对比焦点环；预算与分区小标改用 `--market-clay-ink`（日间 #9A4420，对陶土底 5.26:1、对画布 5.68:1）；分页条在页码加载时保留并禁用，减少键盘焦点丢失；发起定制需求/申请承接/核对结果标题降为 h2。②品牌申请处理「返回公开需求」回到 `?tab=demands`；邀请成功「查看我发出的邀请」带 `direction=sent` 并直接显示发出列表；首页邀请入口只对所有者/管理员且非本团队作品显示「向创作者发起邀请」，其他显示「查看作品」，邀请摘要「去处理」仅管理者可见；服务/需求详情只列可写工作区（品牌非只读、创作者所有者/管理员），只读或无工作区分别给出说明与工作区链接；≤680px 需求事实条改为纵向标签-值三行并隐藏标题孤立箭头；需求热度文案由“申请/邀请”改为“份申请”，页头说明同步；品牌「公开需求」页签补“本工作区发布管理，首页展示全市场公开需求”；从工作台市场打开的公开详情「返回市场发现」保留来源搜索/筛选（`from` 仅接受白名单内 `/app/{uuid}/marketplace?...`）；首件主展品徽标由「本周展台」改为「主展台」。
- **素材**：主视觉静物图 `apps/web/public/market/market-masthead.jpg`（960×约549，95,843 字节）由本机 ComfyUI（`RealVisXL_V5.0_fp16.safetensors`，1344×768，seed 20261225，steps 28，cfg 6，dpmpp_2m/karras）生成后缩放压缩；提示词与反向词记录在 `docs/功能说明.md` 第25.7节。属演示装饰图，无文字/商标；本轮结束后已停止为生成素材临时启动的 ComfyUI 进程 59767。
- **测试与验证（真实 PostgreSQL 隔离栈 + 真实浏览器）**：
  - 前端静态：`cd apps/web && npm run typecheck` 通过；`npm test` → **450 项，436 通过、0 失败、14 环境跳过**（新增 `tests/market-visual-contract.test.mjs` 4 项：市场专属日/夜令牌且不改 F 全局令牌；主视觉/搜索台/展台/空态结构与“搜索→作品→邀请→需求”顺序；首页无重复提需求入口；搜索范围可直达并可返回首页；既有 `market-home-contract.test.mjs`、`marketplace.test.mjs`、`redesign-contract.test.mjs` 与昼夜契约测试随全量通过）。
  - 真实浏览器 e2e（复核修正后最终回归）：`tests/e2e/market-home.spec.ts + marketplace.spec.ts + marketplace-conflicts.spec.ts + marketplace-creator-ui.spec.ts` 合并 → **25/25 通过（35.4s）**；各 spec 单独运行结果：market-home **3/3（8.0s）**、marketplace **7/7（12.8s）**、conflicts+creator-ui **15/15（16.6s）**。新增/加强断言：主视觉可见、页签「公开需求」唯一且首页无重复发布链接、搜索范围「作品」直达并返回首页、空态样片框与单一发布入口、主视觉图自然宽度>0、夜间 `bg=rgb(11,23,32)`、从搜索进入作品详情后「返回市场发现」带回查询、公开发现匿名浏览与图片自然宽度、品牌/创作者/四档宽度无横向溢出（`documentElement.scrollWidth - clientWidth === 0`）；空态用例用只读 `page.route` 模拟空列表，未写业务数据。全部运行于 `http://127.0.0.1:9001` 隔离前端 + `9002` 真实 API + 隔离库 `brand_content_e2e_20261223`，未写主库 `bcp`。
  - 视觉截图（视口截图，非 fullPage）：`.runtime/roles/market-home-empty-1440.png`、`market-home-empty-states-1440.png`、`market-home-empty-night-1440.png`、`market-home-works-1440.png`、`market-home-demands-1440.png`、`market-home-demands-390.png`（390 窄屏预算/热度/截止日期纵向可读）；`market-home-creator-1440.png` 因本机吸顶壳层在截图底部出现一条重复条带，仅作布局参考。四档 `capture` 全页图仅用于溢出断言。公开页匿名浏览截图随 `marketplace.spec.ts` 由现有 `capture` 刷新。
- **独立复核**：对本次改动启动三维度只读复核工作流（正确性、无障碍、体验）。无障碍分支返回 6 条 important 发现、体验分支返回 9 条 important 发现，均经对抗复核判为真实；本轮已修复全部 15 条 important 及主要 nit（见上方“独立复核实修”）；正确性分支运行十余分钟未返回结果，已中止，没有可用结论，正确性以实际 typecheck、450 项单测与 25 项真实浏览器 e2e 回归为准。复核后首轮回归曾因 `getByLabel('搜索市场')` 同时匹配表单与输入、以及邀请成功链接新增 `direction=sent` 导致 market-home 2 项失败，已修正后全套 25/25 通过。
- **未覆盖/限制**：本轮为视觉与入口整理，未新增人工榜单、付费推广、浏览量统计、多模态检索或任何写接口；搜索仍是服务端文字匹配；夜间令牌只作用于市场与公开发现页，不影响其他页面；品牌「公开需求」管理页签与首页「公开需求」分区同名，以副标题区分，未改页签名称以免破坏既有操作与测试；正确性独立复核分支未完成；本轮未重跑完整后端 pytest（无后端代码改动）、未重跑全部 Playwright spec；Playwright 在本机的 fullPage 截图会在分段处重复吸顶壳层，视觉证据以视口截图与溢出断言为准，不影响页面 DOM；生成图是本地合成演示素材，非真实客户案例；角色计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**；未提交、未推送。
- **文档**：`docs/功能说明.md` 第8节新增 2026-12-25 独立视觉变更行、更新第17节市场行与第25.1/25.6节并新增第25.7节（含素材提示词、复核修正与限制）；`docs/本地体验操作手册.md` 更新2.5节步骤与提需求入口/空态/夜间说明；`docs/module-01-contract.md` 未改（无 API/数据合同变化）。

### 2026-12-25 追加：市场独立视觉改为 Apple Store 风格并加入上下滑动态反馈（取代「鲜作市场」）

- **触发与范围**：用户先反馈上一版深松绿「鲜作市场」视觉“很烂”，要求参考苹果官网/苹果商城效果并在周围白色背景添加静态点缀；在确认新版视觉后，又提出“可以，他上下滑应该有动态的反馈，同时不要大改目前的视觉风格”。本轮只改市场前端视觉、静态点缀和滚动反馈，**没有修改后端接口、数据库迁移、角色权限、热度规则或公开条目排序**；RAG/多模态检索继续暂停。市场页与公开发现页仍使用作用域限定的市场日/夜令牌，未改 `apps/web/src/app/globals.css` 的壳层 F 令牌。
- **实现摘要（前端）**：
  - **Apple Store 风格视觉**：`marketplace.css` 以 `.market-page, .market-public` 作用域令牌重写市场视觉（日间白底 `#FFFFFF`、浅灰 `#F5F5F7`、墨色 `#1D1D1F`、Apple 蓝 `#0071E3`；夜间画布 `#0C1420`、表面 `#131E2A`、链接 `#6CB6FF` 等），移除被否决的 `--market-hero`/「鲜作市场」文案与深松绿主视觉。`market-masthead.tsx` 改为居中大标题（小标「内容合作市场」、标题「供需中心」/「作品与服务」、说明与三步提示，子页为左对齐紧凑版）；首页搜索区为无卡片浅灰圆角搜索框与分段范围，作品卡、需求卡、表单和确认弹窗统一白/浅灰圆角与 Apple 蓝胶囊按钮；空态改为浅灰圆角说明块（文案「还没有公开作品」「暂无公开需求」），不再用虚线框。公开发现页 `/discover` 复用同源视觉与 `MarketBackdrop`。
  - **静态点缀**：新增 `market-backdrop.tsx`，输出 13 个 `aria-hidden="true"`、`pointer-events: none`、无 `animation`/`transition` 的装饰节点（柔光晕、点阵、空心圆环、玻璃小方块、胶囊、小圆点、加号）；`overflow: hidden` 限制在页面内，子页把左侧点缀移入留白或隐藏，窄屏只保留少量；没有使用额外生成图片，旧 `apps/web/public/market/market-masthead.jpg` 不再被引用（文件暂留未删）。
  - **上下滑动态反馈**：新增客户端组件 `market-scroll-effects.tsx`，挂载于市场首页、市场子页与公开发现页，用 `requestAnimationFrame` 合并被动 `scroll`/`resize` 监听，只写 CSS 变量 `--market-scroll-y`（上限 1400px，减少动态效果下固定为 `0px`）与 `--market-scroll-progress`，并切换 `market-scrolled` 类。`marketplace.css` 增加：下滑超过 16px 后页签吸顶并出现毛玻璃底（`::before` 铺到页面留白边缘；窄屏因横向滚动容器会裁切伪元素，改为页签自身铺满宽度的毛玻璃底）；页签行顶部 2px 蓝色进度线按滚动比例 `scaleX`；光晕/点阵/圆环/小方块与标题区按变量做小幅视差；下滑超过 480px 出现 44px 圆形「回到顶部」按钮（隐藏时 `aria-hidden="true"`、`tabIndex=-1`、不接收指针），点击平滑回顶。`--market-topbar-height` 由组件实测 `.brand-frame .topbar` 高度：除窗口缩放外，还用 `ResizeObserver` 观察顶栏与内容尺寸，并在首帧补测，因此收起/展开左侧栏或首次加载恢复折叠状态导致顶栏折行高度变化时也会重新对齐页签与进度线。`prefers-reduced-motion: reduce` 下关闭视差、平滑滚动、按钮/页签/卡片过渡，仅保留进度线与回到顶部等功能性反馈；媒体查询变化立即刷新并取消未执行的帧，卸载时移除监听、断开观察器、清理样式变量和类名。没有新增卡片入场动画。
  - **测试与可维护性修正**：`market-visual-contract.test.mjs` 更新为日/夜 Apple 令牌、居中标题/搜索/圆角卡片、静态点缀无动画、过渡变量、减少动态效果（过渡/位移归零、change 监听清理）、吸顶页签实测顶栏偏移与 ResizeObserver、焦点迁移、内层页签滚动容器、桌面毛玻璃淡入、窄屏毛玻璃底等断言（5 项）；`tests/e2e/market-home.spec.ts` 覆盖静态点缀无动画/不拦截指针、四档宽度无横向溢出、显式 `no-preference` 下真实视差位移（圆环与标题基线→滚动后数值变化）、进度线宽度约等于页签宽×进度（两处滚动）、桌面毛玻璃 `opacity 0→1`、进度线/探针 `aria-hidden`、回到顶部隐藏/显示时 `aria-hidden`/`tabIndex`/computed 样式与 role 可见性切换、点击与滚回阈值内时焦点迁移到标题、reduce/no-preference 切换即时生效、mobile 390px 吸顶毛玻璃与内层横向滚动进度线固定、创作者 390px 六个页签横向滚动不带走进度线、1200px 侧栏收起/展开及持久化折叠首屏对齐、公开 `/discover` 详情页视差/进度/回到顶部/焦点，以及夜间画布与空态文案。另修复 e2e 稳定性问题：`helpers/roles.ts` 新增 `fitViewport` 在缩放后等两帧再断言溢出（规避 Chromium 对 `vw` 自定义属性填充值重算滞后一帧的瞬时误报；同时把 `.market-page` 水平内边距改为直接 `clamp(20px,4.4vw,64px)`），`marketplace-conflicts.spec.ts` 与 `market-home.spec.ts` 的缩放循环改用该等待；`marketplace.spec.ts` 的公开需求发布用例在创建后先等待「发布需求」按钮出现再查询列表（修复对话框关闭后创建请求尚未落库的竞态），`market-home.spec.ts` 的范围浏览断言改为验证结果卡片而不再假设新作品一定排在 featured 第一页（隔离库累计条目超过一页）。
  - **独立复核与修正**：`scroll-runtime` 与 `tests-a11y` 两路 finder 返回 13 条发现（12 条 CONFIRMED、1 条 REJECTED；其中顶栏重新测量、回到顶部焦点 2 组为两路重复报告）。已处理全部确认问题：顶栏/侧栏对齐、窄屏进度线横向滚动（拆出 `.market-tabs-scroll` 内层滚动容器）、回到顶部焦点迁移（`focusContent` + `preventScroll`）、媒体查询切换取消挂起帧、滚动范围缓存与 `ResizeObserver` 替代每帧读取 `scrollHeight`、无偏好动态断言与桌面/窄屏毛玻璃、内层滚动、公开发现页回归、契约对 reduced 清理与焦点/观察器的断言补强。REJECTED 的一条为“新增固定等待可能掩盖瞬时溢出”；虽被反证分支判定不成立，仍把页面水平内边距改为直接 `clamp()`，避免依赖自定义属性传 `vw`。**未完成项**：第三路 `visual-css` 审查分支在本机主栈只读巡检中运行超过 30 分钟、逾 100 次工具调用仍未返回结论，已手动停止工作流，未消费任何未返回的结论；其可能覆盖的额外视觉细节未作独立复核。
- **实际验证（真实 PostgreSQL 隔离栈 + 真实浏览器）**：
  - 前端静态：`cd apps/web && npm test` → **451 项，437 通过、0 失败、14 环境跳过（2.4s）**；`npm run typecheck` 通过；`node --test tests/market-visual-contract.test.mjs` → **5/5 通过**。
  - 真实浏览器 e2e：在仓库根目录运行 `npm run test:e2e -- tests/e2e/market-home.spec.ts tests/e2e/marketplace.spec.ts tests/e2e/marketplace-conflicts.spec.ts tests/e2e/marketplace-creator-ui.spec.ts` → **26/26 通过（42.8s）**；运行于 `http://127.0.0.1:9001` 隔离前端 + `9002` 真实 API + 隔离库 `brand_content_e2e_20261223`，未写主库 `bcp`。空市场用例用 `page.route` 模拟空列表，未写业务数据。
  - 视觉截图（视口图，更新于 `.runtime/roles/`）：`market-home-empty-1440.png`、`market-home-empty-states-1440.png`（滚动后可见吸顶毛玻璃页签与蓝色进度线）、`market-home-empty-states-390.png`（窄屏吸顶毛玻璃与进度线）、`market-home-empty-night-1440.png`、`market-home-creator-1440.png`、`market-home-creator-tabs-390.png`（创作者六页签横向滚动后进度线仍在左侧吸顶）、`market-home-works-1440.png`、`market-home-demands-1440.png`、`market-home-demands-390.png`、`market-tabs-sidebar-collapsed-1200.png`（侧栏收起后页签与进度线贴合较矮顶栏）、`market-public-scrolled-390.png`（公开详情页滚动后回到顶部按钮）、`marketplace-creator-real-1440.png`（真实市场子页，含紧凑标题、点缀与蓝色「新建作品」）、`marketplace-public-list-1440.png`（公开发现页同源视觉）。四档 `capture` 全页图同时通过无横向溢出断言。
- **未覆盖/限制**：未重跑全部 Playwright spec，也未重跑后端 pytest（本轮无后端改动，API 合同 `docs/module-01-contract.md` 未变）；`visual-css` 审查分支未返回结论，额外视觉细节未作独立复核；未在真实手机/平板做手势测试，未用真实屏幕阅读器验证朗读；毛玻璃吸顶底依赖 `backdrop-filter`，只在 Chromium 内核浏览器验证，其他浏览器可能退化为半透明底色；不支持 `:has()` 的旧浏览器保留主内容区原有内边距；Playwright fullPage 截图仍可能在分段处重复吸顶壳层（仅截图工件，非页面 DOM 问题）；旧主视觉图 `apps/web/public/market/market-masthead.jpg` 未删；搜索仍是服务端文字匹配，没有多模态/RAG、人工精选、付费推广、浏览量或真实收费。角色计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**；未提交、未推送。
- **文档**：`docs/功能说明.md` 第 8 节变更记录首行、第 17 节市场行、第 25.1/25.6 节同步更新，并重写第 25.7 节（含复核后的顶栏/侧栏对齐、内层页签滚动与进度线、焦点迁移、性能与缓存口径）；`docs/本地体验操作手册.md` 更新第 2 节市场行与 2.5 节体验步骤（含侧栏收起对齐、手机横向页签、键盘焦点、上下滑反馈、减少动态效果、空态与提需求入口）；`docs/verification.md` 追加本节。`docs/module-01-contract.md` 未改（无 API/数据合同变化）。

### 2026-12-25 追加：主体验库演示创作者账号、28 张合成图片作品与品牌方选品验证（仅演示数据，无代码改动）

- **触发**：用户认可 Apple Store 风格市场效果后提出“我准备生成一批图来网上放，你就创造对应的创作者账号然后发布作品 OK 吗我看看能不能在品牌方那里选，设计动漫人物，风景，电子产品，家居用品吧那就”，并在生成过程中补充“要至少25张照片哈”。任务范围为：本机生成至少 25 张四主题图片、通过正常业务接口创建对应创作者账号并公开作品与服务套餐，验证品牌方 `山雾咖啡` 能在市场里看到并点选。**本轮没有修改任何后端、前端、数据库迁移、权限或页面代码**，只写主体验库 `bcp` 的演示业务数据和 `.runtime/market-creators-20261225/` 运行工件；隔离验收库 `brand_content_e2e_20261223` 未写入。
- **账号与公开数据（经真实 API 创建，主库 `bcp`）**：4 个独立账号（均 `example.com` 演示邮箱，各自创建 `creator` 工作区并成为所有者，未加入主演示账号的工作区）：
  - 星野绘社 `71828372-a2fe-44be-8fca-1cb72239ce81`（`xingye.huashi.20261225@example.com`）：动漫人物 7 件 + 服务套餐「动漫角色半身立绘定制」¥399 · 7 天 · 2 次修改。
  - 远山映画 `8777c7c8-3f00-4ab0-b8de-c147b608993f`（`yuanshan.yinghua.20261225@example.com`）：风景 7 件 + 服务套餐「商业风景图授权定制」¥299 · 5 天 · 1 次修改。
  - 极光数码 `44f89bec-7fb2-44a4-a453-27c9610fd40b`（`jiguang.shuma.20261225@example.com`）：电子产品 7 件 + 服务套餐「电子产品主视觉定制」¥599 · 7 天 · 2 次修改。
  - 栖居家居 `c582f607-c16d-4dd9-9964-86f4f971a169`（`qiju.jiaju.20261225@example.com`）：家居用品 7 件 + 服务套餐「家居氛围场景图定制」¥399 · 5 天 · 1 次修改。
  - 共 **28 件公开作品（每主题 7 件）+ 4 个公开服务套餐 + 4 个公开创作者资料**。登录凭据只保存在 `apps/web/.private/market-creators-20261225.json`（权限 600，不纳入版本管理，未打印或写入日志、文档）；非敏感主数据在 `.runtime/market-creators-20261225/creators.json` 与 `ledger.json`（listing id/version/media id/published_at，无 password和令牌）。发布脚本 `provision_creators.py`、`publish_works.mjs` 通过正常 `/auth/register`、`/auth/login`、`/workspaces`、`/creator-profile`、`/marketplace/profile`、`/marketplace/uploads`、`/marketplace/listings`、`/marketplace/listings/{id}/publish` 接口完成，每个作品只使用自己上传的 1 张封面图并通过 `rights_confirmed: true` 发布；四主题按轮次交错发布，保证最新「优质作品」展台同时包含四个主题。文件位于仓库内，未提交、未推送。
- **图片生成**：使用本机 `~/ComfyUI`（仅 `RealVisXL_V5.0_fp16.safetensors`，本地 `127.0.0.1:8188`）运行 `.runtime/market-creators-20261225/generate_market_images.py`，共 28 张 PNG（动漫人物/风景/电子产品/家居各 7 张）：动漫 7 张 1024×1024（最早 2 张 28 步，其余 5 张 20 步）；风景、电子产品、家居共 21 张 768×768、18 步（1024 分辨率 20 步单张约 94–139 秒过慢，批次中途改 768、单张约 54–64 秒）；种子范围 20261326–20261632，原始 PNG 合计约 27.5 MB；生成日志 `.runtime/market-creators-20261225/logs/generate-28b.log` 以 `ALL DONE` 结束。`manifest.json` 记录 28 条的 prompt/negative/seed/width/height/steps/seconds/bytes/checkpoint。用 `.runtime/market-creators-20261225/contact_sheets.py` 生成 `sheets/{anime,landscape,tech,home}.jpg` 四张联系表并逐张目视检查；因实际画面与预设描述有出入，发布前把标题/说明改为与画面一致（霓虹少女为粉色头发、雪国法师提暖色提灯、沙漠无骆驼、雨林瀑布前景有栈道、智能腕表为指针式、航拍机停在沙丘上、耳机安放在充电盒内、卧室为灰绿色床头板、藤编阅读角有两把椅子、陶瓷花瓶场景为白色花瓶插花枝、电子产品带装饰性图案/类字母纹理等）。
- **品牌方选品验证（真实浏览器 + 真实主库，`.runtime/market-creators-20261225/verify_brand_view.mjs`，本机 Edge headless，1440×900 与 390×844）**：脚本用主演示账号经 `/api/v1/auth/login` 登录（cookie 与浏览器上下文共享），结果 exit 0：
  - 公开接口计数 `works=28, services=4, creatorProfiles=4`；逐个核对 ledger 中 28 件作品都在公开列表、`workspace_id` 与发布创作者一致、`payload.media_ids` 各有 1 张封面；主题计数 `anime:7, landscape:7, tech:7, home:7`。
  - 浏览器进入 `山雾咖啡` 的 `/app/07f429be-0039-4f2b-8c26-d7e1fe26548d/marketplace`：首页出现「优质作品」与 `.market-featured-card`，至少 3 张精选卡封面图 `complete && naturalWidth > 0`；首次截图在卡片图片/滚动反馈稳定前拍摄导致画面发白，已在脚本中增加封面加载与稳定等待后重拍。
  - 在首页搜索“动漫”→ 出现「搜索“动漫”」→ 点开「樱色少女·原创角色立绘」→ 出现「与创作者合作」及 `用“动漫角色半身立绘定制”发起定制需求` 链接，href 指向 `/app/07f429be…/marketplace?service=<anime 服务套餐 id>`。
  - 对其余三主题最新作品分别直达 `/discover/{id}`（雨林瀑布·峡谷栈道 / 纯白降噪耳机·蓝调静物 / 藤编吊灯·阅读角）：标题、「与创作者合作」及各自服务套餐按钮均可见，href 指向品牌工作区 `?service=<对应套餐 id>` 原有定制链路；四张桌面截图逐张目视确认图片正常显示、右侧套餐名/价格/天数/修改次数正确、页面无横向溢出迹象。
  - 390 窄屏首页、桌面首页复拍图目视确认：大标题、搜索台、范围、优质作品展台首卡（藤编吊灯）与右侧耳机卡显示正常，无横向溢出；测试结束已调用 `/api/v1/auth/logout`。
  - 工件：`.runtime/market-creators-20261225/brand-market-home-1440.png`、`brand-market-home-390.png`、`brand-detail-anime-1440.png`、`brand-detail-landscape-1440.png`、`brand-detail-tech-1440.png`、`brand-detail-home-1440.png`；脚本本身可重复运行（只读验证，不写业务数据）。
- **清理**：确认 PID 76492 的命令行与 cwd（`~/ComfyUI main.py --listen 127.0.0.1 --port 8188`）后已停止本轮临时启动的 ComfyUI 进程；用户原有 3000 前端与 8000 API 保持运行并在停止后复核 `api:200`、`web:200`。保留 `.runtime/market-creators-20261225/` 下脚本、manifest、ledger、图片、联系表与截图；`.runtime/comfyui-market-20261225.pid`/日志保留为记录。
- **未覆盖/限制**：本轮为演示数据投放与只读验证，未改代码，因此未重跑后端 pytest、前端单测/typecheck 或隔离栈 Playwright e2e（此前 2026-12-25 视觉与滚动反馈回归结果仍为 451 项单测/437 通过/14 跳过、26/26 市场 e2e）；没有验证从套餐按钮继续点下去创建定制需求草稿（链接目标与实际 href 已核对为既有 `/app/{brand}/marketplace?service=…&revision=…` 路由），也没有登录 4 个创作者账号逐一在 UI 查看作品管理（公开列表与发布响应已逐条核对）；28 张图是本地 AI 合成演示素材，21 张 768×768、7 张 1024×1024，非真实商业授权素材，细节可能有 AI 瑕疵（装饰性类文字纹理等）；未做真实性能/安全审查；未在真实手机做手势测试；未做独立复核工作流（本轮无代码改动，验证以脚本断言、目视截图和公开接口计数为准）；未在外部平台发布或真实收费；角色计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**。未提交、未推送。
- **文档**：`docs/功能说明.md` 第 8 节变更记录首行新增 2026-12-25 演示创作者条目，并新增第 25.8 节（4 个创作者/工作区/邮箱、28 件作品标题、服务套餐、品牌方选法、生成方式与限制，不含 password）；`docs/本地体验操作手册.md` 第 1 节表格后补 4 个独立演示创作者说明与凭据私有文件位置，2.5 第 7 条更新主体验库现有 28 件作品与 4 个套餐及搜索示例；`docs/verification.md` 追加本节；`docs/module-01-contract.md` 未改（无 API/数据合同变化）。

### 2026-12-25 追加：市场公开详情/公开发现页多浏览器宽度适配（修复套餐按钮溢出与搜索框内层双边框）

- **触发**：用户在品牌方查看公开作品详情（`/discover/{id}?kind=work`，页面显示「与创作者合作」与「创作者之间发起邀请」）时贴图反馈“需要考虑不同浏览器大小的兼容性”；截图中右侧合作卡片的蓝色套餐按钮越过卡片右边界。
- **复现与根因（真实主库 + 本机 Edge headless，脚本 `.runtime/responsive-market/audit.mjs`）**：
  - 公开详情 `.market-public .market-detail-grid` 右栏固定 `minmax(280px,344px)`，且 `.market-detail-side` 26px、`.market-cooperate-block` 24px 内边距，实际内容宽仅约 244px；套餐按钮 `.cat-button` 继承 `flex-shrink:0`、无 `max-width`、自然宽度约 302px（家居）/316px（动漫）→ 在 861–2560px 全部双栏宽度下超出合作卡片右边界 62px/76px（超出侧栏 10px/24px），1440/1920/2560 同样存在；≤860px 单栏时不受影响。861px 时左侧图片列被压到 403px 亦显局促。
  - 另外发现公开发现列表（`/discover`）搜索框的内层 `<input>` 受通用字段规则 `.market-public :is(input…)`（优先级 (0,3,1)）覆盖，原覆盖规则 `.market-public .market-search input`（(0,2,1)）不生效，导致白色底、1px 边框与 12px 圆角出现在圆角搜索外壳内部（320/390/1000/1440 均可见）。
- **修复（仅前端样式与一处 JSX 结构，无接口/数据/权限/全局令牌变更）**：
  - `apps/web/src/components/marketplace/marketplace.css`：公开详情右栏改为 `minmax(340px,400px)`，`≤1120px` 为 `minmax(300px,360px)`，间距 `clamp(32px,3.4vw,48px)`、窄桌面 28px；公开详情侧栏/合作块水平内边距调整为 24px/20px（≤680px 仍为 20px/18px）；`≥861px` 双栏时套餐行改为纵向排列、按钮占满卡片内宽；套餐按钮改为限宽可换行的块（`max-width:100%`、`white-space:normal`、`overflow-wrap:anywhere`、`height:auto`、`line-height:1.35`），新增 `.market-cta-tail {white-space: nowrap}` 让“发起定制需求”与箭头整体换行；≤860px 单栏结构保持不变。
  - `apps/web/src/components/marketplace/discover.tsx`：套餐 CTA 尾部改为 `<span className="market-cta-tail">发起定制需求<ArrowUpRight/></span>`（可访问名称仍为「用“<套餐标题>”发起定制需求」，链接 href 与业务行为未变）。
  - 搜索输入修复：选择器改为 `.market-public .market-filters .market-search input`（与通用规则同优先级但声明在后），并显式覆盖 `:hover/:focus`（`border:0; background:transparent; box-shadow:none; outline:none`），焦点环由外层 `.market-search:focus-within` 提供。
- **测试与回归**：
  - 单测：`cd apps/web && npm test` → **453 项，439 通过、0 失败、14 环境跳过（3.2s）**（新增 `tests/market-visual-contract.test.mjs` 2 项：公开详情 CTA 在跨宽度下受卡片约束及尾部换行、公开搜索输入覆盖通用字段规则且无内层边框/底色）；`node --test tests/market-visual-contract.test.mjs` 7/7 通过；`npm run typecheck` 通过。
  - 真实浏览器 e2e（隔离栈 `http://127.0.0.1:9001` 前端 + 9002 真实 API + 隔离库，未写主库）：`WEB_BASE_URL=http://127.0.0.1:9001 npm run test:e2e -- tests/e2e/market-home.spec.ts` → **4/4 通过（17.3s）**，其中首个用例新增在 1920/1440/1280/1121/1120/1024/1000/900/861/860/768/390px 下断言：页面无横向溢出、套餐 CTA 不越过合作卡片内边距、861px 起为两栏且 860px 起为单栏；公开发现列表在 320/390/1000/1440/2560px 下断言搜索输入 `border 0px`、背景透明且在搜索外壳内。其余市场 e2e 回归：`marketplace.spec.ts + marketplace-conflicts.spec.ts + marketplace-creator-ui.spec.ts` → **22/22 通过（30.9s）**（合计 26/26）。
  - 多宽度只读审计（`.runtime/responsive-market/audit.mjs`，真实主库演示数据，登录品牌账号后测量，reduced-motion）：4 个核心页面（公开家居作品详情、动漫作品详情、公开发现列表、品牌市场首页）× 29 个宽度（320,360,390,414,480,600,680,768,820,860,861,900,960,1000,1024,1080,1100,1120,1121,1180,1280,1366,1440,1536,1600,1728,1920,2048,2560）→ **116/116 组合 `scrollOverflow=0`、越界/子元素越出卡片计数 0**（修复前详情页在 861–2560 每个宽度均报告 3 处 CTA 越出）；另对公开资料列表/详情、品牌市场「公开需求」「服务咨询」「公开资料」子页在 13 个宽度（320–2560）抽查 **65/65 组合无溢出与越界**。日志 `.runtime/responsive-market/audit-before.log`、`audit-after2.log`、`audit-final.log`，报告 `report.json`，截图 `shots/` 与 `after/`。超长套餐标题压力测试（把标题替换为“超长服务套餐名称”重复 8 次，DOM 临时修改，未写库）在 390/1000/1440px 下按钮高度 114–133px、无横向溢出/越界。品牌方选品脚本 `.runtime/market-creators-20261225/verify_brand_view.mjs` 修复后重跑通过（28 作品/4 套餐/4 资料，四主题详情及套餐链接名称、href 全部一致），截图刷新。
  - 视觉证据：`.runtime/responsive-market/shots/detail-home-1000.png`（修复后）、`detail-home-1120.png`、`detail-home-1440.png`、`detail-home-1920.png`、`detail-home-2560.png`、`detail-home-390.png`、`detail-anime-1440.png`、`list-1000.png`、`after/home2-390.png`、`home2-1000.png`（修复后 CTA 换行）；主库真实数据详情截图 `.runtime/market-creators-20261225/brand-detail-{home,anime,landscape,tech}-1440.png` 已刷新。逐张目视确认 1440/1920 套餐按钮单行、1000/1120/900 两行文字居中且尾部箭头与“发起定制需求”同处一行、卡片无溢出。
- **未覆盖/限制**：只在本机 Edge（Chromium，macOS）模拟窗口宽度与等效缩放下验证，未在真实手机/平板、Firefox、Safari 或 Windows 高 DPI 实机测试；未重新跑完整后端 pytest（无后端改动）；未跑全部 Playwright spec（只跑市场相关 4 个 spec 26 项）；超长标题压力测试仅临时改 DOM 验证布局，未新增演示数据或测试数据入库；`apps/web/src/app/globals.css` 壳层 F 令牌与市场日/夜令牌未改；既有 2026-12-25 演示创作者数据保持不变；角色计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**。未提交、未推送。
- **文档**：`docs/功能说明.md` 第 8 节新增响应式修正变更行，第 25.7 节新增「不同浏览器宽度与尺寸适配」段并调整限制措辞；`docs/本地体验操作手册.md` 2.5 节新增第 7 条（换窗口大小/放大页面）并将原数据说明顺延为第 8 条；`docs/verification.md` 追加本节；`docs/module-01-contract.md` 未改（无 API/数据合同变化）。

### 2026-12-27 追加：Q2 图文嵌入离线先导实测（脚本与测量数据，零产品代码/零业务库改动）

- **触发与确认**：用户提出“下一步干什么根据计划”，在了解 Q 规划与开工前提后明确回复“开始 Q2 先导”。据此本轮只执行 `docs/superpowers/plans/2026-12-24-Q2-embedding-pilot.md` 与 `docs/superpowers/specs/2026-11-10-embedding-pilot-protocol.md` 的 **Q2 离线先导**：解除 Q 暂停仅限 Q2，Q3 起（向量索引/混合检索/证据选择/生成适配/生命周期/独立复核）不在范围；G0 口径按 2026-12-24 第三次独立复核后的 品牌端-角色 4/4、创作者端-角色 4/4、平台管理端-角色 0/1 推进；批准在项目专用独立 venv 安装依赖并从可达镜像下载冻结 revision；素材限定为 `docs/design-review/demo-assets-pack/jpg-upload/` 的 15 张本机 ComfyUI 合成图，不使用真实客户/私有数据或业务库数据；不调用任何外部模型/生成 API。
- **范围与写集**：仅 `scripts/embedding-pilot/`（脚本、脚本回归、`requirements.lock`、原始测量 JSON）、`docs/acceptance/2026-12-24-Q2-embedding-pilot-ledger.md`、`docs/verification.md`、`docs/功能说明.md`、项目中心 `apps/web/src/app/dev/project/_server/catalog.ts` 与其契约测试 `apps/web/tests/project-center-server.test.mjs`。**未改** `apps/api` 与 `apps/web/src` 业务代码、业务数据库/迁移/接口、业务 `.venv`、`apps/api/pyproject.toml` 或 `apps/api/requirements.lock`；无 API 合同变化，`docs/module-01-contract.md` 未改。运行环境在 `.runtime/q2-embedding-pilot/`（gitignored，未入库）：专用 venv 与冻结模型快照。
- **模型、环境与下载来源（完整指纹见台账第三/四节）**：
  - 候选模型 `Qwen/Qwen3-VL-Embedding-2B`（Apache-2.0，图文统一嵌入 2B），HF 冻结 revision `9f2f7e710d6d81056aa5c0a4f04764fec6bb7bda`；`model.safetensors` 4,255,140,312 字节，SHA-256 `c73fa9caeddeb3ff831d46c085a7a5708343248ca777e90f2d486964464509c1`。
  - 本机 `huggingface.co`/`github.com` 不可达，权重经 `hf-mirror.com` 与 `modelscope.cn` 分块下载；其余 17 个文件初取自 ModelScope（commit `df0de761…`）后逐一与 HF API 冻结 revision 元数据核对：LFS 文件按 SHA-256、普通文件按 git blob SHA-1 == HF blobId；`.gitattributes` 替换为 HF 冻结版本，ModelScope 独有的 `configuration.json` 移出模型目录；最终 18 个文件全部通过 `verify_model_snapshot`，快照清单摘要 `35f092c9cae9e2a36919ba79dbf605e7764dce7069d78ca23d169a57e314c72c` 纳入预处理 `config_fingerprint`（`368addcb…c255d5`）。
  - 专用环境 Python 3.12.16 + `scripts/embedding-pilot/requirements.lock` 29 个包（torch 2.8.0、torchvision 0.23.0、transformers 4.57.1、qwen-vl-utils 0.0.14 等）；未修改业务 `.venv`、未安装系统级依赖。
  - 主机 macOS 26.7.3 arm64 Apple M5，24 GiB 统一内存；设备实际 MPS，dtype 显式请求并实测 `bfloat16`。注意：transformers 4.57.1 `from_pretrained` 不传 `dtype` 会按 FP32 加载，故脚本默认显式 `torch.bfloat16` 并记录 requested/actual；BF16 `F.normalize` 输出范数实测有约 0.0024 舍入偏差，校验按 dtype 设容差（bfloat16 1e-2）并保留原始 `l2_norm`，不修改官方预处理/池化/归一化逻辑。
- **实现与独立复核修正**（脚本位于 `scripts/embedding-pilot/`）：
  - `pilot_core.py`（标准库纯函数）、`lexical_baseline.py`（Q1 词项基线等价复现）、`run_pilot.py`（先导运行器）、`queries.json`（10 条固定查询，5 中 5 英，运行前登记）、`requirements.lock`、`README.md`、`results/pilot-run-20261227.json`（原始输出）。
  - 修订了独立只读复核工作流发现并确认的问题：显式 dtype 传递与记录（原默认会以 FP32 运行）、BF16 范数容差与原始范数记录、NaN/非有限值拒绝与 `allow_nan=False`、失败台账结构与部分改名数据保留、`finish_failed` 输出通过 `validate_ledger`、18 文件完整快照校验与预处理指纹、`classify_failure` 用类型/边界正则避免 “bloom/room” 误判、哈希正则改 `fullmatch`、`content_key` 与 `config_fingerprint` 校验、新增 `tests/test_run_pilot.py` 离线覆盖 runner。
  - 离线回归：`/opt/homebrew/bin/python3.12 -m unittest discover -s scripts/embedding-pilot/tests -v` → **43 项，40 通过、0 失败、3 显式跳过**（3 项模型契约测试在系统 Python 无 torch 时显式跳过）；专用 venv 中 `Q2_RUN_MODEL_TESTS=1 Q2_MODEL_DIR=.runtime/q2-embedding-pilot/model .runtime/q2-embedding-pilot/venv/bin/python -m unittest discover -s scripts/embedding-pilot/tests -p 'test_model_contract.py' -v` → **3/3 通过（10.45s）**（真实模型加载、dtype、2048 维范数、改名一致）。
  - 项目中心：`apps/web/tests/project-center-server.test.mjs` 先改写并确认红灯，再同步 `catalog.ts`（新增 `q2-pilot` 完成批次、Q 主线 `next` 与 Q2 完成/Q3 待启动、L 行未交付项更新、macro 依据文档加入 Q2 台账），随后 `node --test tests/project-center-server.test.mjs` → **6/6 通过**。
- **真实测量结果（原始 JSON，退出码 0；12/12 measurement 状态 `ok`，0 失败、0 OOM、0 超时）**：
  - 模型加载 1.1157s；单图冷 2.4682s / 热 2.2460s；短文本冷 0.0696s / 热 0.0377s；4 张小批次 11.1923s（2.798s/张）；15 张索引 4 批（4/4/4/3）合计 35.3468s（2.356s/张）；改名副本单图 2.2777s；10 条查询批 1.2365s（0.124s/条）；实测阶段合计约 56.0s。
  - 全部向量 2048 维，L2 范数 0.998534–1.002100（最大偏差 0.002440768，BF16 舍入）。
  - 内存：MPS `driver_allocated_memory` 峰值 7,910,768,640 字节（7,544.3 MiB，第 2/4 索引批次后，推荐工作集 17.76 GiB 的 41.48%）；MPS `current_allocated_memory` 峰值 4,255,130,368 字节（4,058.0 MiB）；进程 RSS 峰值 1,388,118,016 字节（1,323.8 MiB）；未观察到 OOM/崩溃。驱动分配含 PyTorch 分配器缓存，不等同净显存占用。
  - 改名不变性：`demo-tent-light-reference.jpg` 逐字节复制为随机名 `rand-cae261ccc317.jpg`，内容键与向量 SHA-256 完全相同（`ce9aa170…e6ad2d`），余弦 1.0，`vectors_exact_match=true`；对照 Q1 词项查询 `tent` 对原名返回 1 项、对随机名返回 0 项（Q1 图像候选只看文件名）。
- **Q1 词项基线 vs 向量对照（仅 15 张小样本，不作为正式任务集结论）**：5 条中文查询在 Q1 词项下 `total=0`（英文文件名无词项重叠），向量基线对全部 15 张返回余弦排序；5 条英文查询 Q1 命中 1–3 项（0.333333–0.5），向量 Top 1 为：`en-tent` camp-kit（帐篷参考图第 4、5）、`en-headphone` digital-banner（耳机第 2）、`en-keyboard` keyboard（桌面套图第 2）、`en-home` home-banner（mug 第 2、home-scene 第 3）、`en-vase` vase（家居场景第 2）。中文向量 Top 1：`zh-camp` outdoor-banner（两张帐篷图第 4、5）、`zh-living` vase-clear、`zh-headphone` digital-banner（耳机第 2）、`zh-desk` desktop-kit（键盘第 2）、`zh-afternoon` cup-saucer。完整每条查询 15 项排序与 Q1 全部返回项见台账 6.1 与原始 JSON `retrieval[]`。
- **未覆盖/限制**：只在本机 MPS/BF16 单次真实运行测时与内存（未测 FP32、CPU、CUDA、量化、不同 batch size 或多轮稳定性）；样本仅 15 张合成图、10 条固定查询，不能据此宣称检索效果达标或替代正式标注评测；本条记录时未生成真实向量索引、未接入业务 API/页面/业务数据库，页面搜索仍是 Q1 文字匹配，RAG 业务接入未开始（后续见顶部 Q7 段）；Q3 起须用户另行确认/放行，Q 词项基线保留为降级路径；失败/OOM 台账路径仅由离线回归覆盖，未在真实运行触发；未调用外部 API；未提交、未推送。
- **文档**：`docs/acceptance/2026-12-24-Q2-embedding-pilot-ledger.md` 已填完整台账（状态“已执行完成（2026-12-27）”、下载来源、指纹、分阶段表、Q1 对照与限制）；`docs/功能说明.md` 更新日期、相关限制段、第 43 节末尾、第 44 节宏观规划 Q 状态与第 8 节变更记录；项目中心 `catalog.ts` 与契约测试同步；`docs/verification.md` 追加本节。

### 2026-12-28 追加：Q3/Q4 向量索引、混合检索、证据选择与近重复控制（本包验收，后续 Q5—Q7 见顶部 Q7 段）

- **触发与范围**：用户在 Q2 先导完成后明确回复「那继续q3-q4」，本轮按 `docs/superpowers/specs/2026-12-23-Q-rag-implementation-design.md` 与 `docs/superpowers/plans/2026-12-28-Q3-Q4-hybrid-retrieval.md` 实施并验收 Q3/Q4：新增 `evidence_embedding` 持久向量索引、Worker 回环嵌入构建、词项+向量混合检索与显式降级、Q4 整条覆盖选择与近重复仅展示合并、前端模式/降级/合并提示。**不包含** Q5 局部生成、Q6 生命周期清理/观测、Q7 全量独立收口；不宣称生成式 RAG 或 Q 整体完成。G0 固定计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**；不改变既有授权/候选上限/来源版本契约，不调用外部模型/生成 API，不安装系统级依赖、不改业务 `.venv`/`requirements.lock`。
- **实现与契约**：
  - 后端：`apps/api/app/models.py` 与 `migrations/versions/0036_evidence_embeddings.py` 新增 PG 原生 `REAL[2048]` 向量表（唯一键/索引/CHECK，复合键幂等）；`worker.py`/`services/worker_runtime.py` 注册 `bcp.evidence.index`（`bcp.maintenance`）；新增 `services/evidence_index.py`（候选重建、按 8 张与 45 MiB 原始字节双上限分批编码、单事务原子写）、`services/evidence_selection.py`（token 估算、整条贪心要求覆盖、可解释选择理由、仅展示近重复合并且双侧向量/维度校验）、`evidence_embedding_client.py`（仅回环、禁环境代理、拒绝重定向、超时/响应/指纹/维度/批量上限校验）；`config.py` 增加回环 URL/模型指纹/权重/阈值/超时设置并要求生产环境配置回环服务；`services/task_evidence.py`/`evidence_schemas.py`/`routes/task_evidence.py` 增加 `mode`/`token_budget` 与响应字段，三类降级显式标注，HTTP 模型调用后的成功与全部降级分支均执行最终鉴权与来源指纹/快照核验（变化 409 `evidence_source_conflict`）；`max_image_request_bytes=45 MiB` 与回环服务请求上限对齐。
  - 前端：`components/task-evidence/reader.ts` 严格解析新字段、枚举、总数/合并数/预算组合与真实 hybrid 向量分；`panel.tsx` 仅依据实际响应显示模式标签、降级原因（含来源已更新/刷新指引）、条目与响应顶层合并数量；保留折叠清空、拒绝清空与身份/版本/迟到响应防护；`evidence.css` 一处配套样式。
  - 契约与生成：`docs/module-01-contract.md` 增加 2026-12-28 Q3/Q4 增补；`apps/api/openapi.json`、`apps/web/src/lib/generated-api.d.ts` 同步；`export_architecture.py` 导出（API 操作 289、业务操作 287、字段 942、外键 234、页面 50、表 84、features 78、domains 9、journeys 6），`node scripts/check-architecture.mjs` 通过（errors []，sourceHash `ab68fce725593a89b9d97b60d7be9a12a5b4892ebc291833adb5a91f9bb1da55`），`--record` 记录 A 设计快照（不改 B—S、六链或角色计数）。
- **固定评估集与真实模型服务**：`scripts/embedding-pilot/evaluation/dataset.json`（`q3-q4-eval-v1`，SHA-256 `bbcc5c4fdacffaa04210ee12872cb6d4d149e635fced0fd2ea5c5beb038e468e`）含 10 开发任务/50 资料/2 图/20 查询与 20 测试任务/100 资料/8 图/40 查询，合计 30 任务/150 资料/10 图/60 查询；图片全部来自 Q2 合成素材台账，无真实客户/私有数据。本地回环服务使用 Q2 冻结模型（指纹 `368addcb833b29db7c58aa787c300033dfb5627fcbd972a21941091b8ce255d5`，2048 维，MPS/BF16，`127.0.0.1:9311`），业务 API 不依赖 torch。开发集用于调参/记录；冻结测试集在代码冻结后的最终验收只运行一次，不用于调参。
- **评估实测**：
  - 开发集 `scripts/embedding-pilot/results/q3-q4-eval-dev.json`（169,962 字节，SHA-256 `452ec2511ad461c72f9209cfe41cadd0341add55ddcdfbc20413d32499eeb01c`，退出码 0）：词项/混合 `mean_recall_at_limit_raw` 0.95→1.00，`mean_selected_recall` 0.825→0.75，`mean_coverage_ratio` 0.761197→0.772410，`mean_mrr_raw` 0.95→0.766667，`top1_hits` 19/20→11/20，图像语义查询 raw recall 0→1，`duplicates_merged_total` 均为 0。
  - 冻结测试集 `scripts/embedding-pilot/results/q3-q4-eval-test.json`（335,759 字节，SHA-256 `4e7efa773bf8fe750c14b85c33f80e858cd376f74afaa4aac29ed3522017e97d`，`generated_at` 2026-12-28T03:50:05Z，`frozen_test_split=true`，单次退出码 0）：词项/混合 `mean_recall_at_limit_raw` 0.900→0.975，`mean_selected_recall` 0.825→0.7875，`mean_coverage_ratio` 0.756364→0.769261，`mean_mrr_raw` 0.900→0.779167，`top1_hits` 36/40→24/40，图像语义查询 raw recall 0→0.75（selected 0→0.625），语义查询 selected 0.8125→0.5625，`hybrid_selected_better_tasks=4`，`duplicates_merged_total=0`。混合提升原始召回/要求覆盖，但 0.5/0.5 权重与覆盖优先选择下 MRR/selected recall 低于词项基线；合成集未触发近重复合并；小样本合成集不构成整体效果或真实素材结论。
- **测试与回归**：
  - 完整后端套件（真实 PostgreSQL，代码冻结后最终全量）：`bash -c 'cd /Users/xuannanche/Projects/creator-sync && source scripts/common.sh && read_local_environment && cd apps/api && TEST_DATABASE_URL="$DATABASE_URL" ../../.venv/bin/python -m pytest -q'` → **1902 通过、0 失败、3 跳过、19 警告（32 分 46 秒）**；跳过项为 `test_dev_role_demo.py:36`（宿主可丢弃 PostgreSQL 二进制不可用）与 `test_messaging.py:401/534`（Windows junction 专项，macOS 不适用），不计作通过。
  - 专项回归（真实 PostgreSQL，均在完整套件前单独通过）：`test_evidence_selection.py` 8 项（含固定开发集覆盖）；`test_evidence_embedding_client.py` 13 项（含 7 种非法响应参数化、超时、代理被忽略/重定向被拒、健康指纹、生产必配回环 URL、图片批量 45 MiB 上限）；`test_task_evidence_hybrid.py` 19 项（含参数化，覆盖幂等混合、三类显式降级、来源/摘要/指纹失效、并发共享撤销在成功与降级分支均 409、模型调用后最终凭据/版本栅栏、Worker 失败无半成品、近重复仅展示且复核媒体授权、长要求尾部预算不截断、参数边界、表约束/非空 downgrade 拒绝与删空往返、入队载荷安全重试）。
  - 嵌入服务脚本回归：`.runtime/q2-embedding-pilot/venv/bin/python -m unittest discover -s scripts/embedding-pilot/tests` → **46 项，43 通过、0 失败、3 显式跳过（模型契约项需显式环境开关）**；真实服务只绑定 `127.0.0.1`、启动校验冻结 18 文件快照；服务与客户端单测覆盖无效输入/超大批量拒绝、日志不记录正文；本次运行日志保留 `.runtime/q2-embedding-pilot/embedding-server.log`。
  - 前端静态：`cd apps/web && npm test` → **453 项，439 通过、0 失败、14 环境跳过（4.1s）**；`npm run typecheck` 通过；`node --test tests/project-center-server.test.mjs` → **6/6 通过**（含 Q3/Q4 台账与测试 JSON 引用、Q 路线图 evidenceDocIds、Q5 剩余项与暂停文案）。
  - Playwright：`WEB_BASE_URL=http://127.0.0.1:9001 npm run test:e2e -- tests/e2e/task-evidence-ui.spec.ts` → **4/4 通过（3.3s）**（含实际响应到达前不显示模式标签、顶层“已合并 1 条近似重复”可见、来源已更新降级、版本/权限/折叠迟到响应防护与 390/1024 响应式）；`tests/e2e/task-evidence.spec.ts` 假服务 **2/2 通过（7.5s）**、真实本地 9311 服务 **1/1 通过（9.8s）**（真实混合索引构建与页面混合溯源标签；与单元改动后一致，无后续检索代码改动）。
  - 独立对抗评审：工作流 `wvbbmiylx` / run `wf_80b45b88-0ef` 完成（3 审查维度 + 15 逐条复核），**15 条发现（14 CONFIRMED + 1 PLAUSIBLE）全部修复**：模型 HTTP 后全部降级分支补最终鉴权/来源核验；客户端禁代理、拒重定向；生产必配回环 URL；45 MiB 批量上限与按字节分批；评估 `top1_hits` 修复；开发集覆盖测试与生产过滤对齐并据实重设阈值；近重复缺主导向量/异维度不合并；前端总数/合并数与模式组合严格校验（保留空查询合法基线）、实际响应前不猜测模式标签、顶层合并数可见；补非空 downgrade 拒绝、超时/代理/重定向/批量上限测试与 e2e 服务 `finally` 清理。**该增量评审不等同尚未开始的 Q7 全量独立复核**。
- **清理与边界**：本轮自启的嵌入服务（后台任务 `bwis11jqx` / PID 26084，`127.0.0.1:9311`）在完成所有真实调用后停止，确认端口无监听；用户原有主开发栈（Web 3000、API 8000）、隔离验收栈（9001/9002）与 PostgreSQL 容器未停止、未重启；未停止 Redis（本轮未用）。全部 Q2/Q3/Q4 改动（含新台账/脚本/代码）与本轮文档**未提交、未推送**；工作区中约 88 个既有无关脏文件保持原样。本条记录时 Q5 局部生成适配、Q6 生命周期清理/观测、Q7 全量独立复核尚未开始（后续见顶部 Q7 段）；未做 ANN/OCR/全站搜索/生产性能并发测试/真实客户素材评估/外部 API；旧来源索引仅读时失效，无物理清理任务；平台管理员公共授权与 X-04 发布基建仍未放行；角色计数保持品牌端 4/4、创作者端 4/4、平台管理端 0/1。
- **文档同步**：`docs/acceptance/2026-12-28-Q3-Q4-hybrid-retrieval-ledger.md`；`docs/功能说明.md`（更新日期、第 43 节 Q3/Q4 实现与开发/测试集数字、第 44 节宏观规划状态、第 8 节 2026-12-28 变更行）；`docs/开发顺序与联调放行.md`（顶部状态、当前判断与角色放行计数）；`scripts/embedding-pilot/README.md`（开发集/冻结测试集结果、哈希与命令）；`docs/superpowers/plans/2026-12-28-Q3-Q4-hybrid-retrieval.md`（状态）；`apps/web/src/app/dev/project/_server/catalog.ts` 与 `apps/web/tests/project-center-server.test.mjs`；`docs/module-01-contract.md`、OpenAPI/生成类型与架构生成文件已同步。

### 2026-12-28 追加：Modern Web Guidance 全站前端审计与重构（用户「然后使用morden-web-guidance重构整个页面找找哪里能提升的」）

- **触发与范围**：使用 `npx --yes modern-web-guidance@latest` 读取指南（core / forms / ui-perf 等 38 篇指南、52 条规则），以 `legacy-scan src --json` 和五路审计工作流（`wbfyu3zcb` / `wf_e11d5bfc-b63`，5 个审查代理全部完成、0 错误）对 `apps/web/src` 全量页面与组件找差距。**仅改前端表现、语义、渐进增强与交互细节；未改后端、数据库迁移、权限、接口契约与业务数据，未改 `apps/web/next-env.d.ts` 与既有无关脏文件。**
- **已实施**：
  - 原生对话框：`components/ui.tsx` 的 `Modal`/`ConfirmDialog` 迁移到原生 `<dialog>` + `showModal()`，保留 `closedby` 行为（普通弹窗 `any`、确认弹窗 `closerequest`、busy 时 `none`）、`cancel` 拦截、焦点收回与遮罩回退；`command-palette.tsx` 同步原生对话框；`globals.css` 移除旧 `.modal-overlay` 依赖并保留弹窗动画。修复 `finance/content.tsx` 未保存离开确认检测 `[role=alertdialog][open]`，避免把始终挂载但关闭的原生确认框误判为已打开；财务/通知待办/成果资产/资源排期/项目任务/平台运营六处页签组接入共享 `lib/tablist.ts` 方向键与 Home/End 导航，同时保留既有 Tab 键顺序。
  - 主题与响应式：`app/layout.tsx` 与 `theme-boot.tsx`/`theme-toggle.tsx` 同步 `color-scheme` 元信息与根样式，日间显式 light、夜间与系统跟随保持既有令牌值不变；`globals.css` 修正 reduced-motion 延迟、移动端输入字号（最小 16px）、表格容器查询、面包屑省略与登录海报标题层级。
  - 图片与性能：市场首页/发现页首图优先（`fetchPriority="high"`、首图 eager），其余列表/预览/目录/头像补 lazy + async decoding 与宽高；登录页海报改为 `<picture>` AVIF/JPEG 多尺寸（新增 `public/design-lab/{mountain,forest,camp}-{320,640}.{jpg,avif}`，原图不动）。
  - 语义与表单：41 个服务端页面新增独立 `metadata.title`；表格补 `<caption>` 与 `scope="col"`；经营统计、平台账户等补错误关联与输入属性；通知铃铛错误 tooltip、图标按钮 Esc 关闭、平台代码块与候选报价比较可聚焦区域、页面跳转后主标题/主内容焦点收拢。
- **实际验证**：
  - `cd apps/web && npm run typecheck` 通过。
  - `cd apps/web && npm test -- --test-reporter=dot` → **458 项，444 通过、0 失败、14 环境跳过**（含新增 `tests/modern-web-guidance-contract.test.mjs` 对原生 dialog、色彩方案、页签键盘、响应式海报与表格语义的回归约束）。
  - `workspace` 内 `npx --yes modern-web-guidance@latest legacy-scan src --json` → **totalFindings 0，scannedFileCount 304**（38 指南 / 52 规则）。
  - 隔离构建：`BCP_ISOLATED_PREVIEW=1 NODE_ENV=production npm run build` → 成功，输出 59 项生产追踪、`private-file violations: 0`、`Development-document violations: 0`（未影响运行中的 3000/8000 与 9001/9002 开发栈）。
  - 真实 Edge 无头浏览器（对 3000 主开发栈，仅查看不写入业务数据）：登录页日/夜主题元信息、唯一 `h1`、AVIF 海报实际 `currentSrc`、主题按钮切换与 localStorage/系统语义、快速跳转原生 dialog 的位置与焦点返回、共享 Modal/ConfirmDialog 的模态状态与 Esc/Cancel、390px 输入字号均通过；仅观察到 `/favicon.ico` 既有 404 与未登录 `/auth/me` 预期 401。
  - 隔离栈（`WEB_BASE_URL=http://127.0.0.1:9001`）Playwright 选取用例：初始 `design-lab / navigation / market-home / finance-ui / inbox-ui` 共 99 项，92 通过、7 失败；定位到两个真实回归（原生 alertdialog 常驻 DOM 导致财务离开守卫误判、页签 `tabindex=-1` 破坏既有 Tab 顺序）并修复后：`finance-ui` 全量 **48/48 通过**（单独重跑；其中一次合并运行偶发 1 条超时后单独及全量均通过），`inbox-ui` 全部通过，`market-home` 滚动断言单独重复 **2/2 通过**，`design-lab`/`navigation` 初始运行通过。
- **已知限制与未做项**：为遵守既有 `inbox-ui` 的 Tab 键顺序契约，页签组只增加方向键/Home/End，未启用 roving tabindex；未对长列表引入 `content-visibility` 延迟渲染；未逐一改写全部表单的 `fieldset/legend` 与静态 `name`；未重做移动端抽屉导航；市场滚动脚本与详情图宽高比未做高风险改造；`/favicon.ico` 仍为 404。所有本轮前端改动（含新 `lib/tablist.ts`、测试、文档）**未提交、未推送**，角色计数保持 **品牌端 4/4、创作者端 4/4、平台管理端 0/1**。
- **文档同步**：`docs/功能说明.md`（第 63 节与第 8 节 2026-12-28 变更行）；`docs/verification.md` 本节；未新增接口文档变更。

### 2026-12-28 追加：站内会话页空状态与视觉层级修正（用户截图反馈“你觉不觉得这玩意丑死了”）

- **触发与范围**：用户提供主工作区 `/app/.../messages` 无会话截图，指出页面观感差。检查发现空态同时展示 312px 空列表（只有下拉框与一句话）、右侧占满高度的虚线空框与大面积无效留白，头部按钮为无层级方形控件。仅调整 `apps/web/src/components/messaging/workbench.tsx` 与 `apps/web/src/components/messaging/messaging.css`；**未改接口、权限、发送/关闭/草稿保护与测试语义**。
- **实际改动**：
  - 页面头部增加眉题与说明，刷新改为圆形图标按钮、新建会话改为深色胶囊主按钮；主面板改为 18px 圆角、细边线与统一 `--panel-shadow`。
  - 增加 `loading` 状态：首次读取返回前显示“正在加载会话…”，避免先闪空态；读取结束由 `live` 守卫只更新当前请求。
  - 无任何会话且未筛选时（`vacant`）隐藏空列表，整宽显示居中空态：圆角图标、衬线标题“还没有会话”、说明文案、管理者“发起会话”主按钮与“消息记录 / 文件附件 / 合作来源”三枚标签；夜间沿用潮汐令牌与渐变。
  - 有会话时左栏改为带浅渐层背景的列表面板，会话行圆角卡片、选中左侧指示条、未读黄绿圆点保持原有无读文字；右栏保留“选择会话”并补能力标签；消息区、只读条、输入区与弹窗同步圆角、间距与层级。
  - 移动端（≤700px）保持单列；空态整宽面板、无横向溢出；`is-vacant` 状态在移动端仍显示空态而不是被 `:not(.has-thread)` 规则隐藏。
- **验证**：`apps/web` 内 `npm run typecheck` 通过；`npm test -- --test-reporter=dot` → **458 项，444 通过、0 失败、14 环境跳过**；隔离栈 `WEB_BASE_URL=http://127.0.0.1:9001` 运行 `tests/e2e/messaging-ui.spec.ts` → **49/49 通过（22.8s）**，覆盖空列表、筛选/翻页、草稿守卫、长文本、四种宽度与确认弹窗。真实 Edge 无头在隔离栈以临时账号拍照核对桌面日间/夜间与 390px：无横向溢出、单列空态完整、按钮/标题层级正常；仅观察到既有 `/favicon.ico` 404。主开发栈（3000/8000）与隔离栈（9001/9002）未停止，本轮改动未提交、未推送，角色计数保持不变。
- **文档同步**：`docs/功能说明.md` 第 35.6 节与第 8 节 2026-12-28 变更行；`docs/verification.md` 本节。

### 2026-12-28 追加：全站剩余页面视觉精修（用户“还有哪些页面丑，都改了”）

- **触发与范围**：在站内会话页视觉重做后，用户要求找出其余观感薄弱的页面并全部修改。先以只读工作流 `wf_1b4cecdd-260` 分四组（列表页、运营设置页、创作者端、公开与平台页）对全部页面截图审计，再按“站内会话”基准统一精修。**仅改前端样式、展示结构与少量空数据表现；未改 `apps/api`、数据库迁移、权限、接口契约（`docs/module-01-contract.md` 未改）、状态含义或角色计数。**
- **主要改动文件（均未提交）**：
  - 全局：`apps/web/src/app/globals.css` 追加页面头部/工具条面板/胶囊页签/详情卡/工作区列表/账户与设置卡/平台管理/运营用量/简报详情/待办输入工具条/创作者制作列表/响应式与容器查询规则；保持日/夜令牌数值与既有契约选择器不变。`apps/web/src/components/ui.tsx` 修复原生 `<dialog>` 的关闭竞态：程序化 `close()` 设置的 `ignoreClose` 标记会吃掉对应的一次 `close` 事件，避免“取消后立即打开下一个弹窗”时旧关闭事件把新弹窗误关（`Modal` 与 `ConfirmDialog` 均处理）。
  - 页面与组件文案/结构：品牌素材库、内容计划、需求简报、合作方、项目详情、任务、成员、操作记录；创作者项目、成果资产、待办/输入工具条、制作项目、资源排期、财务、合作详情/档案；平台用户管理/公开治理/运行用量/举报投诉；工作区列表、账户设置、工作区设置、账户页、共享侧栏/页头。各页补齐眉题/导语、图标化空状态及主操作、圆角面板与统一按钮层级；财务无项目时隐藏空的项目下拉，制作项目无分页时不显示“0—0 / 0”，资源排期全空周只显示一张空态卡，创作者档案去掉重复“工作区名称”只读行，项目时间改用统一 `DateText`，简报数量汇总隐藏重复列标签。成果资产预览图撤掉 `loading="lazy"`（图片本已通过 Blob 读取；懒加载在四档视口用例中造成解码就绪竞态，撤掉后首屏预览即时显示）。
  - 测试修正：`tests/e2e/creator-production.spec.ts` 的 `getByLabel('我的项目', { exact: true })` 改为 `getByRole('link', { name: '我的项目', exact: true })`；前者在当前页面结构下匹配不到任何元素（该文字是分区导航链接，不是标签控件），原用例的超时问题由此暴露，现按原意点击“我的项目”导航链接。
- **实际验证**：
  - 视觉审计脚本 `.runtime/visual-audit-seed.mjs` 在隔离栈（9001 前端 / 9002 API，临时真实账号与合成数据）重新采集 `1440×900` 全站 33 条路由到 `.runtime/visual-audit-20261228/`，检查所有路由 `documentElement.scrollWidth - clientWidth === 0`，均无横向溢出；人工抽看品牌简报/项目详情/设置/合作方、创作者首页/项目/资源、通知与成果资产等截图，头部、面板、空态与按钮层级一致。
  - 前端静态：`npm run typecheck --workspace apps/web` 通过；`cd apps/web && npm test` → **458 项，444 通过、0 失败、14 环境跳过**。
  - 隔离生产构建：`BCP_ISOLATED_PREVIEW=1 NODE_ENV=production npm run build` 通过，输出 **Production traces checked: 59；private-file violations: 0；Development-document violations: 0**（写入 `.next-build`，未停止 3000/8000 与 9001/9002 开发栈）。
  - Playwright（`WEB_BASE_URL=http://127.0.0.1:9001`，`--workers=1`）：
    - `tests/e2e/accepted-library-ui.spec.ts` → **48/48 通过**（撤掉预览图懒加载后，N20 的 1920/1440/1024/390 四档 `naturalWidth > 0` 与无溢出断言全部通过）。
    - `tests/e2e/creator-production.spec.ts` → **2/2 通过**（修复弹窗关闭竞态与测试定位后；此前仅在“取消后立即切换工作区/登录”步骤失败）。
    - 批量回归 `finance-ui / inbox-ui / resource-scheduling-ui / messaging-ui / brief-sources / cooperations / accounts / reporting-ui` → **220/220 通过（3.0 分钟）**。
    - `multi-cooperation-quote-ui` **6/6**、`navigation` **3/3** 通过（首次并行批次遇注册接口 429 限流后冷却重跑）。
    - 早期批次 `platform-accounts-ui / public-governance-ui / complaints-ui / platform-operations / inbox-ui / resource-scheduling-ui / finance-ui` 当时为 **128 通过、5 失败、58 未运行**：其中三条失败（`complaints-ui` 平台列表、`platform-accounts-ui` capability denied、`public-governance-ui` no capability）停在自定义 HTML harness 的 `visit()` 模块加载，报 `EISDIR: illegal operation on a directory, read`（`next/dist/client/resolve-href.js` 相对解析命中同名目录，未改动任何相关代码，属既有 Next/Node 24 环境解析问题）；`platform-operations` 一条报 `Isolated platform API exited before readiness`（子进程未就绪，未定位为页面失败）；`finance-ui` 一条“evidence local tab collapse”首跑偶发后单独及全量两次通过。**以上未通过条目均未计作通过，也未修改其测试来绕过。**
  - 运行 E2E 产生的跟踪证据 PNG 已全部恢复为仓库原版本；`git status` 确认无 `.png` 变更。
- **限制与未做项**：全量逐页截图为 1440px 日间；390px 窄屏与夜间由响应式 CSS、容器查询及部分四档 E2E 覆盖，未逐页实拍所有平台/设置页；自定义 HTML harness 的 `EISDIR` 与平台运营隔离子进程就绪问题未处理；`/favicon.ico` 既有 404 未处理。本轮所有改动（含样式、组件、测试与文档）**未提交、未推送**；角色计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**。
- **文档同步**：`docs/功能说明.md` 第 64 节与第 8 节 2026-12-28 变更行；`docs/verification.md` 本节。未改接口文档/OpenAPI/生成类型。

### 2026-12-28 追加：工作区设置页尺寸与布局重构（用户“这个页面跟别的大小不一致，然后也不符合主流逻辑”）

- **触发与范围**：用户提供 `/app/07f429be-0039-4f2b-8c26-d7e1fe26548d/settings`（改版预览 / 山雾咖啡）截图，指出工作区设置页与相邻管理页尺寸不一致且不符合常见设置页逻辑。检查确认原页面内容与页面头部受 `max-width: 1040px` 限制，而页签与成员/预算/统计/操作记录等相邻管理页内容宽度为 1520px（1920px 视口实测），且卡内使用“左侧 200px 标签列＋右侧 620px 表单”，右侧出现大块空白。仅修改 `apps/web/src/components/workspace-settings.tsx` 与 `apps/web/src/app/globals.css`（追加 `.workspace-settings-page` / `.ws-*` 作用域样式及 1180px、760px 响应式规则）；**未改后端、数据库迁移、权限、接口契约、OpenAPI、生成类型、日/夜令牌数值、其他设置页或无关脏文件**。账户设置页保持 §64 的单卡布局，未在本轮改动。
- **实现要点**：
  - 用 `.workspace-settings-page` 包裹页面，页面头部、分区页签与设置内容占满主内容宽度；桌面两栏 `minmax(0,1fr) minmax(300px,360px)`，左侧“基本信息”卡采用“头部标题与说明＋两列字段（工作区名称/描述）＋底部提示与操作条”，右侧为“工作区信息”概览卡（字形、名称、类型、当前角色、创建时间）与退出区域。非所有者的退出卡保留原确认弹窗与致命错误在弹窗内的行为；所有者在侧栏显示不能退出的说明。成员与只读角色显示只读提示并隐藏保存操作条。
  - 表单改为受控输入并同步工作区切换；按去除首尾空白后的值判断是否有未保存修改，未修改时“撤销修改”“保存更改”禁用，修改后启用；新增“撤销修改”恢复已保存值；保存仍调用原 `PATCH /workspaces/:id`，保留原提交中禁用、成功文案“工作区信息已保存。”与错误反馈；必填限制与字段禁用规则保持。
  - 1180px 及以下改为单栏布局、侧栏卡片并排/换行；760px 及以下字段单列、卡片内边距收窄、操作按钮等宽；工作区字形沿用 `workspace-glyph` 并按品牌方/创作者区分颜色，全部使用现有日/夜令牌。
- **真实浏览器核对（主开发栈，只读查看 + 未提交的本地输入）**：
  - 使用临时脚本 `.runtime/check-settings-redesign.mjs` 在 `http://127.0.0.1:3000` 以“改版预览”正常登录后读取工作区设置页并截图（`.runtime/settings-redesign-1920.png`、`-1440.png`、`-1024.png`、`-390.png`、`-dirty.png`，均在 gitignore 的 `.runtime` 内）；未向主开发库写入业务数据。
  - 实测 DOM 宽度：1920px 视口主内容 1520px、页面头部 1520px、页签 1520px、布局 1520px（主栏 1136px＋侧栏 360px）；1440px 视口主内容 1116px、主栏 732px＋侧栏 360px；1024px 视口布局折成单栏 760px；390px 视口内容 350px、单列字段 312px。四档 `documentElement.scrollWidth === clientWidth`，无横向溢出；未发现超宽元素。修改名称后“撤销修改/保存更改”启用、提示变为“有未保存的修改。”，点击“撤销修改”恢复原值并重新禁用，全程未触发 PATCH。
  - 视觉检查：1920/1440 桌面两栏对齐、卡片层级与相邻管理页一致；1024 主卡在上、信息卡与所有者说明并排，390 单列、页签与操作条正常换行。未单独拍摄夜间截图；夜间样式沿用既有令牌与既有夜间契约测试。
- **静态与构建验证**：
  - `cd apps/web && npx tsc --noEmit --pretty false` → 通过。
  - `cd apps/web && npm test` → **458 项，444 通过、0 失败、14 环境跳过**（与改动前基线一致）。
  - 隔离生产构建：`BCP_ISOLATED_PREVIEW=1 NODE_ENV=production API_BASE_URL=http://127.0.0.1:9002 npm run build` → 退出码 0，输出 **Production traces checked: 59；private-file violations: 0；Development-document violations: 0**（写入 `.next-build`，未停止主开发栈 3000/8000 或隔离栈 9001/9002）。
- **Playwright 回归（`http://127.0.0.1:9001`，`--workers=1`）**：
  - `accounts.spec.ts` **8/8 通过**（含“profile and workspace settings persist through real API and reload”、工作区与成员弹窗无横向溢出）、`navigation.spec.ts` **3/3 通过**（含折叠侧栏与四档视口截图无溢出）、`workspace-leave-stale.spec.ts` **1/1 通过**，合计 **12/12 通过**。
  - `x03-account-surface.spec.ts` **10/10 通过**（需先 `source scripts/common.sh && read_local_environment` 再运行；覆盖品牌/创作者各 owner/admin/member/viewer 共八角色在真实隔离 PostgreSQL 页面上的账户资料保存、失败提示与工作区设置写边界：owner/admin 保存真实 PATCH 并重载持久化，member/viewer 字段禁用且无保存按钮、API 403；另含平台管理员拒绝与各角色退出工作区确认/取消/所有者拒绝，共 10 项）。
  - `x03-review-gaps.spec.ts` **5/5 通过**（含“gap C creator roles: real leave-workspace dialog per role and owner refusal”）。
  - `roles-prerequisites.spec.ts`（需先加载本地环境；首次未加载环境时全部停在隔离 API 就绪失败，不计入结果）：加载环境后的整轮 **5 通过 / 4 失败**；随后单独重跑失败的 4 项，`brand owner` 通过、`creator owner` 与 `creator member` 通过、`brand admin` 连续两次在清除工作区记忆后登录的 `expectUrl('/workspaces')` 处失败（实际留在 `/app/:id/overview`，位于进入工作区设置页之前的导航/记忆步骤）。因此该文件本环境可确认 **8/9 通过，`brand admin: prerequisite landing...` 仍失败，未计作通过，也未在本轮修改其导航逻辑**。从用例断言可见该失败与工作区设置页组件无直接关系，但本轮不宣称该文件全绿。
  - E2E 运行后确认无已跟踪 `.png` 被修改；未新增调试测试文件（临时测量脚本位于 gitignore 的 `.runtime/`）。
- **限制与未做项**：成员/只读角色的只读提示与无保存条由 `x03-account-surface` 的页面断言验证，未单独拍摄其截图；夜间与超宽 2560px 未专门实拍；账户设置页在本轮范围外（随后已在下一节「账户设置页同步重构」完成）；`roles-prerequisites` 的 `brand admin` 失败及隔离平台 API 子进程在未加载本地环境时的就绪问题未处理；未改后端，因此未重跑后端测试，不把旧后端结果当作本轮执行。本轮改动**未提交、未推送**；角色计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**。
- **文档同步**：`docs/功能说明.md` 新增第 65 节、第 64.3 节补注与第 8 节 2026-12-28 变更行；`docs/verification.md` 本节。未改 `docs/module-01-contract.md`、OpenAPI 或生成类型。

### 2026-12-28 追加：账户设置页同步重构（用户“把账户设置也改了吧”）

- **触发与范围**：工作区设置页按全宽主表单＋侧栏重构后，用户要求把账户设置页（`/account`）也照此修改。原页面头部 `我的投诉` 横跨主内容宽度而设置卡仍受 `.brand-page-content .settings-section { max-width: 1040px }` 限制（1920px 视口实测卡片宽 1040px，内容区 1520px），卡内为“左侧标签列＋右侧表单”，右侧大块留白。本轮仅修改 `apps/web/src/components/account.tsx` 与 `apps/web/src/app/globals.css`（复用 `.workspace-settings-page` / `.ws-*` 设置卡体系，新增 `.account-settings-page` 圆形头像、只读邮箱样式，并为 `.ws-meta-list` 长值补 `min-width: 0` 与换行保护）；**未改后端、数据库迁移、接口契约、OpenAPI、生成类型、日/夜令牌数值、测试断言或其他无关文件**。
- **实现要点**：
  - 根容器带 `.workspace-settings-page.account-settings-page`，页面头部（个人空间 / 账户设置 / 说明导语 / 我的投诉按钮）与两栏布局占满主内容宽度；左侧“基本信息”卡包含标题说明、并排的“姓名”输入与只读“邮箱”输入及各自说明、底部提示与操作条；右侧“账户概览”显示圆形首字头像、当前姓名、“个人账户”、登录邮箱与注册时间（`DateText`），下方为仅本人可修改/姓名影响范围的提示。
  - 姓名改为受控状态并监听当前用户姓名变化同步；新增未保存判断：修改后提示“有未保存的修改。”并启用“撤销修改”，撤销恢复已保存姓名并清除提示。保存仍调用 `PATCH /auth/me`，但通过 `FormData(event.currentTarget)` 读取表单实际值（去除首尾空白），以保留既有 E2E 直接改 DOM 值触发后端 422 的校验路径；成功后更新会话并显示原成功文案“账户信息已保存。”，保存中显示“正在保存...”并禁用输入与按钮。
  - 保留原标签“姓名”“邮箱”、`maxLength={80}`、只读邮箱与 `aria-readonly`、`autocomplete/inputMode` 等属性、`我的投诉` 链接与成功/错误文案；不新增修改邮箱、密码或注销账户能力。
- **真实浏览器核对（主开发栈 3000，只读查看 + 未提交的本地输入）**：
  - 使用临时脚本 `.runtime/check-account-redesign.mjs` 在 `http://127.0.0.1:3000` 以“改版预览”正常登录后访问 `/account`，截图 `.runtime/account-redesign-1920.png`、`-1440.png`、`-1024.png`、`-390.png`、`-dirty.png` 与强制切换夜间属性的 `-1440-night.png`（均在 gitignore 的 `.runtime/` 内）；未向主开发库发送 PATCH 或写入业务数据。
  - 实测宽度：1920px 视口内容/头部/布局均为 1520px（主栏 1136px＋侧栏 360px，左侧表单卡 1136×299，字段 468/586px）；1440px 视口内容 1116px（主栏 732px＋侧栏 360px）；1024px 视口折为单栏 760px（账户概览与说明并排）；390px 视口内容 350px、字段 312px。四档 `documentElement.scrollWidth === clientWidth`，无溢出元素。
  - 本地把姓名改为“原名 + 测试”后提示变为“有未保存的修改。”、“撤销修改”由禁用变为可用；点击撤销恢复原姓名并重新禁用按钮，全程未提交 PATCH。
  - 检查侧栏登录邮箱行在 390px 下由表单约束在卡片内；随后为 `.ws-meta-list` 增加 `min-width: 0` 与 `word-break: break-word`，防止更长邮箱或长文本撑破卡片（副作用同样保护工作区设置侧栏）。夜间截图仅通过 `document.documentElement.dataset.theme = 'night'` 临时检查令牌配色，不改变用户持久化主题。
- **静态与构建验证**：
  - `cd apps/web && npx tsc --noEmit --pretty false` → 通过。
  - `cd apps/web && npm test` → **458 项，444 通过、0 失败、14 环境跳过**（与基线一致）。
  - 隔离生产构建：`BCP_ISOLATED_PREVIEW=1 NODE_ENV=production API_BASE_URL=http://127.0.0.1:9002 npm run build` → 退出码 0，输出 **Production traces checked: 59；private-file violations: 0；Development-document violations: 0**（写入 `.next-build`，未停止 3000/8000 与 9001/9002）。
  - `node --test apps/web/tests/project-center-server.test.mjs` → **6/6 通过**（文档同步后复核）。
- **Playwright 回归（`http://127.0.0.1:9001`，`--workers=1`，先加载本地环境）**：
  - `tests/e2e/accounts.spec.ts` **8/8 通过**（含“profile and workspace settings persist through real API and reload”在真实 PostgreSQL 上保存账户姓名和工作区名称并刷新确认）。
  - `tests/e2e/x03-account-surface.spec.ts` **10/10 通过（2.9 分钟）**：覆盖品牌/创作者八角色与平台管理员真实改名、81 字超长姓名直接写入表单值后保存得到 422 且错误留在表单、改回合法姓名后重试成功；同时验证工作区设置写边界与各角色退出工作区。`FormData` 读取实际提交值的做法保证直接改 DOM 的 422 路径仍成立。
  - `tests/e2e/navigation.spec.ts` **3/3 通过**（含管理分区页签、折叠侧栏与四档视口截图无溢出）。
  - E2E 后确认无已跟踪 `.png` 被修改；未新增测试或调试文件（临时脚本位于 gitignore 的 `.runtime/`）。
- **限制与未做项**：账户设置页的“保存更改”在空闲时始终可用、“撤销修改”才在无修改时禁用（工作区设置是保存/撤销都按修改状态禁用）；这是为保留原有用例直接向 DOM 写超长值再点击保存触发 422 的路径，也符合部分账户页允许重复保存原值的习惯，但不假装与工作区设置逐项一致。未做修改邮箱、改密码、注销账户或头像上传；未单独拍摄各角色账户页截图（由 `x03-account-surface` 行为断言覆盖）；未重跑与账户页无关的 `x03-review-gaps` 及后端测试，不把上轮结果当作本轮执行。本轮改动**未提交、未推送**；角色计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**。
- **文档同步**：`docs/功能说明.md` 新增第 66 节、第 64.3/65 节补注与第 8 节 2026-12-28 变更行；`docs/verification.md` 本节。未改 `docs/module-01-contract.md`、OpenAPI 或生成类型。

### 2026-12-28 追加：市场 100 图数据、公开 API 与发现/工作区页面只读稳健性测试（用户“现在里面应该有一百张图了，你测试一下健壮性”）

- **触发与范围**：用户在 100 件公开作品（100 张 PNG、约 91.47 MiB）入库后要求测试稳健性。全程**只读**：只发 GET/HEAD/OPTIONS 与只读 `SELECT`，只登录既有预览账号查看已登录市场页，未点击任何写按钮、未改数据库或业务数据；未改业务代码；未停/重启任何服务；未读取 `.env`、`.private` 凭据文件。仅新增本节验证记录。原始脚本、JSON、逐项断言与截图位于 gitignore 的 `.runtime/market-robustness-20261228/{api,public,workspace}/`（三份 `report.md`）。
- **数据基线（SQL 只读复核）**：`market_listings` 已发布 104 条（100 work + 4 service，demand 0），4 位创作者各 25 work + 1 service；`marketplace_media` 100 行均为 PNG（768×768 或 1024×1024，421,106–1,720,105 B，合计 95,912,504 B = 91.47 MiB）；媒体引用 100 个唯一、缺失/跨工作区/孤儿/重复均为 0，100 个 `storage_key` 唯一且磁盘 100 文件大小与 DB 全部一致；104 个标题唯一，4 个公开 profile 与 API 一致。
- **公开 API 与数据（全部只读）**：
  - work 列表 `latest`/`featured` 各 5 页（24/24/24/24/4），`total=100`，并集 100 唯一无重复无遗漏、顺序与 DB 一致；无 kind 时 24/24/24/24/8、`total=104`；service `total=4`；每工作区 25；`content_type=image` total=100；216 组筛选/排序/分页组合 `total==并集==DB期望`，0 错位。
  - 搜索 `%`、`_`、反斜杠、引号均按字面量返回 0 而非通配，SQL 注入样式返回 0 且无 500；120 字符 200、121 字符及 NUL 返回 422；常规非法参数均 4xx。
  - 104/104 详情 200 且字段与 DB/列表一致（p50 7.40ms/p95 10.42ms）；100/100 图片 200、`image/png`、`Content-Length` 与 DB 一致、PNG 头尾与 SHA-256 与磁盘一致（p50 11.52ms/p95 15.06ms）；错误/跨 listing/跨工作区媒体访问均 404/422/401，无 PNG 字节泄露。
  - 16 并发：100 张图 100/100 成功、0 失败/超时，p50 47.42ms/p95 123.04ms，总耗时 0.367s；40 次列表 40/40 成功且响应一致，p50 90.08ms/p95 122.63ms；混合 150 请求全部 200，p95 230.38ms；`limit=100` 约 63.5KB、p50 31.16ms。
- **公开发现页 `/discover`、详情与公开资料（Playwright Edge 无头，主开发栈 3000/8000）**：5 页分页 24/24/24/24/4，所有滚动后图片 `complete && naturalWidth>0`、0 破图，无重复 id；第 3 页刷新保持 offset 与卡片集合；6 个详情抽样、4 个创作者资料页、4 个错误态均正常；搜索“角色”12 项与 API 一致；搜索/范围/延迟竞态下旧响应未覆盖新结果（AbortController + 序号校验）；XSS 载荷未执行；5 档视口（1920/1440/1024/768/390）与夜间主题、reduced-motion 均无横向溢出、无 pageerror；暗色对比度 16.97。
- **品牌工作区市场页 `/app/.../marketplace`（已登录只读走查）**：首页 6 张优质作品与 API 顺序一致、0 破图、0 溢出；关键词“角色”全部/作品/服务/需求分别 13/12/1/0 项并与 API 完全一致；作品范围 5 页 24/24/24/24/4、逐页与 API 顺序一致、第 5 页刷新保持状态、偏移切换重置正确；4 个详情与返回来源、CTA href、公开资料入口正常（完整走查 114 次 API GET、0 次非 GET，登录除外）；4 种延迟竞态均未被旧响应覆盖；5 档响应式、夜间、reduced-motion 通过（无溢出/破图/文字裁切，动效关闭）。
- **性能实测（本地回环，1440×900 无缓存）**：公开发现页首屏自动加载 15 张全尺寸 PNG / 13.64 MiB，首屏渲染完成 278–299ms、LCP 236–256ms、CLS 0.1363（3/3 复现）；第 1 页滚动后 24 张 / 22.04 MiB；5 页滚动合计 100 张 / 91.47 MiB（逐字节等于 DB 合计）；刷新第 4 页因 `cache-control: no-store` 重新下载 24 张 / 23.31 MiB；工作区列表页首屏 24 卡渲染 223ms，5 页累计 100 张唯一图片 / 91.47 MiB，累计墙钟约 6.5–7.2s，无全量预加载、无内存异常。
- **发现（按严重度）**：
  - **中｜工作区市场页关键词截断可切断 emoji 代理对，导致整页崩溃且“重新加载”循环**：`apps/web/src/components/marketplace/market-home.tsx:23` 用 `slice(0,120)` 按 UTF-16 码元截断 URL `q`，第 48 行 `encodeURIComponent(debounced)` 遇孤立高代理项抛 `URIError`，错误边界接管且同 URL 刷新持续失败（最小复现：`?q=` + `encodeURIComponent('😀'.repeat(59)+'a'+'😀')`，登录后打开）。正常输入受 `maxlength=120` 限制不易触发，但分享/直接打开超长 URL 可稳定复现；公开发现页因走 `URLSearchParams` 编码未复现此崩溃。未修复。
  - **低｜超大 `offset` 溢出 PostgreSQL bigint 返回 503**：`offset=9223372036854775808` 对 `/marketplace/listings` 与 `/marketplace/profiles` 返回 503 `database_unavailable`（`routes/marketplace.py` 的 `Offset` 无上界，`SQLAlchemyError` 统一映射 503）；随后正常请求 200，DB 未受损。已复现，未修复。
  - **中/性能风险｜公开作品全尺寸 PNG 直出且无缓存**：无缩略图/多尺寸，`no-store` 使刷新重下整页 22–23 MiB，弱网下首屏与翻页成本高；API 服务本身响应与并发稳定。未修复。
  - **低｜越界但为 24 倍数的 `offset` 形成空结果死页**：公开页 `offset=120/144` 可点 1–2 次上一页恢复；工作区 `offset=999984` 只显示“100 项”空态且上一页需点数万次，仅“返回市场首页”可退出。
  - **低｜数据/体验细节**：4 个服务套餐未关联服务分类（`listing_service_categories` 为 0），任何 `category_id` 过滤恒为 0；资料页“已发布内容”含 1 条服务套餐共 26 条且未标类型；搜索 `q` 未裁剪首尾空白（前端已 trim，直接 API 调用受影响）；公开媒体无 ETag/Range；`total` 与 `items` 分两次查询，在并发上下架/限制变更时理论上有短暂错位风险（当前数据未复现）；不存在详情带 `from` 时错误态丢失来源返回；详情作者名与公开资料链接无间距；匿名公开页每次整页加载产生 `/auth/me` 401 与 `/favicon.ico` 404 控制台噪音；开发模式 StrictMode 造成初始重复请求与 `ERR_ABORTED`；工作区壳层探测未启用的 `/dev/roles` 等端点产生 404 噪音；分页用 `replaceState` 故浏览器后退直接离站；首屏 Loading→网格 CLS 0.1363。
- **限制与未做项**：全部为本地 loopback、主开发栈（3000/8000，`next dev`）只读实测，未做生产构建、弱网限速、持久化压测或大规模数据（千级以上、单作品多图、>100 条资料）验证；当前 DB 无未发布/草稿/受限 listing、无 demand、热度均为 0，相关可见性与非零热度排序未实际触发，仅代码/SQL 分析；未触发 9001/9002 隔离栈；未修复任何发现的问题；测试后 `market_listings`/`marketplace_media` 行数与字节未变、无业务写操作。角色计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**。
- **文档同步**：仅 `docs/verification.md` 本节；未改功能说明（无功能变更）。

### 2026-12-28 追加：市场稳健性三类问题修复（用户“修复这几个问题”）

- **范围**：修复上一节 100 图稳健性测试发现的三个问题：工作区市场页 URL 搜索词截断切断 emoji 代理对导致整页崩溃、超大 `offset` 溢出 PostgreSQL bigint 返回 503、合法 24 倍数但越界页码显示空结果死页。仅修改相关前后端代码、OpenAPI、测试与文档；未新增迁移、权限或业务数据；修复验证阶段未停止/重启 3000/8000 主开发服务、9001/9002 隔离服务或 PostgreSQL；随后按用户要求重启后端（见下条）；未读取或输出 `.env`/`.private` 凭据；修复提交 `5dc9371` 已推送到 `origin/feat/module-01`。
- **实现**：
  - `apps/web/src/components/marketplace/domain.ts`：新增 `MARKET_PAGE_SIZE=24`、`MARKET_MAX_OFFSET=100000`、`MARKET_MAX_PAGE_OFFSET=99984`（上限内最大的 24 倍数）、`safeSearchQuery`（按完整 Unicode 码点截断至最多 120 个 UTF-16 码元，孤立代理项替换为 U+FFFD，不拆代理对）、`lastPageOffset(total)=floor((total-1)/24)*24`、`parseMarketOffset`（安全正整数且为 24 倍数即识别为请求页码，含超过 100000 的值）、`fetchMarketOffset`（请求 `offset` 超过 100000 时按 0 获取总数）、`navigableLastOffset(total)=min(lastPageOffset(total), 99984)` 与 `hasNextMarketPage(offset,total)`（下一页必须小于总数且不超过 99984）；`marketParams` 改用安全截断并要求 `offset` 为安全整数、24 倍数且不超过 99984。
  - `apps/web/src/components/marketplace/market-home.tsx` 与 `discover.tsx`：搜索词改用 `safeSearchQuery`；公开发现页 `debounced` 初始值改为裁剪后的关键词，避免首屏未裁剪查询的短暂总数把合法页码往回改；请求 `offset` 超过 100000 时按 0 获取总数，但保留原始合法 24 倍数页码用于越界判断；当当前查询返回任意总数（含 0）且请求页码超过 `navigableLastOffset(total)`，或原始 `offset` 参数存在但不是合法正 24 倍数时，用 `history.replaceState` 将地址页码改为最后一页偏移（0 时删除 `offset`），修正期间显示加载状态并禁用分页按钮；下一页按钮在 `offset+24 > 99984` 时禁用。公开发现页和工作区市场页均覆盖。
  - `apps/api/app/routes/marketplace.py`：共享 `Offset = Annotated[int, Query(ge=0, le=100_000)]` 增加上限，覆盖市场 7 个分页接口（公开 listings/profiles、工作区 listings、consultations、applications、需求 applications、creator-invitations）；超过上限（含 2^63、10^20）由 FastAPI 校验返回 422 `invalid_input`，不再进入数据库查询。
  - `apps/api/openapi.json`：用 `../../.venv/bin/python -m app.export_openapi` 重新生成，仅新增 7 处 `maximum: 100000`；`npm run api:types` 后 `apps/web/src/lib/generated-api.d.ts` 无差异。
  - `tests/e2e/marketplace-conflicts.spec.ts`：两处错误提示定位器加 `:visible`。原定位器因原生关闭态 `<dialog>` 仍保留隐藏的错误节点而同时匹配到隐藏节点；这是既有测试选择器回归（由先前原生对话框改造引入），测试改动不改变产品行为。
- **独立复核与补修**：只读独立复核工作流（3 个审查视角 + 对抗复核，未改代码、未读取凭据）确认 5 类真实边界缺陷并拒绝 1 项误报：零结果页码跳过越界修正导致地址残留且“上一页”可点；公开发现页首屏未裁剪关键词的短暂总数可能把合法页码往回改；非法页码请求回第一页但地址栏未清理；100000 上限与 24 页大小未对齐，超过 100008 条时下一页会跳回第一页；超过上限的合法 24 倍数（如 999984）被当作第一页而非回到最后一页。均已先补测试再修复：新增 `parseMarketOffset`/`fetchMarketOffset`/`navigableLastOffset`/`hasNextMarketPage` 单测在实现前因缺少导出失败，扩展 E2E 覆盖 `offset=999984` 与零结果 `offset=48`。
- **回归测试先红后绿**：新增的前端单测在实现前因模块缺少新导出而失败；后端新用例在实现前对 `offset=100001` 返回 200 而非 422；新增 E2E 在实现前 emoji 页面进入错误边界且越界页码不修正。实现后全部通过。
- **实际验证结果**：
  - 前端单测 `cd apps/web && npm test`：**461 项，447 通过、0 失败、14 环境跳过**（新增 `safeSearchQuery`/`lastPageOffset`/`parseMarketOffset`/`fetchMarketOffset`/`navigableLastOffset`/`hasNextMarketPage`/offset 上界断言）。
  - 类型检查 `cd apps/web && npx tsc --noEmit --pretty false`：通过。
  - 后端真实 PostgreSQL：`TEST_DATABASE_URL="$DATABASE_URL"` 下运行 `tests/test_marketplace.py`、`tests/test_marketplace_invitations.py`、`tests/test_package_f_profiles.py`、`tests/test_public_governance.py`、`tests/test_acceptance_k_20261117.py`：**99 passed，3 warnings**（Starlette/pydantic 依赖警告，无失败）；新增参数化测试覆盖公开 listings/profiles 的 `offset=100001`、`2**63`、`10**20` 均 422 `invalid_input`，`offset=100000` 返回 200，随后正常列表仍 200。
  - 隔离栈 E2E（`WEB_BASE_URL=http://127.0.0.1:9001`，Playwright Edge 单 worker）：扩展后的 `tests/e2e/market-robustness.spec.ts` **2/2 通过（4.9s）**（emoji 截断链接输入框值正确、无错误边界、空态和刷新正常；越界偏移 120/144/999984 在公开发现页与工作区市场页回到最后有效页并显示真实卡片；零结果 `offset=48` 在发现页与工作区清理 `offset`、显示空态并禁用“上一页”）。五份市场 spec 合并运行时，首次 **26 通过 / 2 失败**（上述隐藏对话框定位器问题）；修正定位器后冲突 spec **3/3 通过**。随后一次合并重跑为 **27 通过 / 1 失败**：失败项为既有 `market-home.spec.ts` 的滚动进度断言（`--market-scroll-progress` 与按当前 `scrollHeight` 重算的比值差 0.0119，阈值为 0.01，属滚动/布局测量时序波动）；该用例单独重跑 **1/1 通过**，随后五份 spec 合并重跑为 **28/28 通过（53.4s）**；完成复核补修后再次合并重跑为 **28/28 通过（53.6s）**。
  - 主开发栈 3000 真实 100 图只读页面核对（临时脚本 `.runtime/check-market-robustness-main.mjs`，未写业务数据、未读取凭据）：`/discover?kind=work&offset=144` 自动改为 `offset=96` 并显示 4 张卡、空态 0；emoji 截断链接搜索框长度 119、空态 1、无崩溃；工作区 `?search_kind=work&offset=120` 改为 `offset=96` 并显示 4 张卡、空态 0；工作区 emoji 链接搜索框长度 119、空态 1、无崩溃；工作区 `?search_kind=work&offset=999984` 在补修后改为 `offset=96` 并显示 4 张卡、空态 0；全程 `pageErrors=[]`。
  - **后端服务重启（2026-12-28 按用户“重启后端服务让新校验生效”）**：先确认监听与工作目录后，优雅停止旧 PID 53720（8000）与 54806（9002），以项目 `.venv` 重新启动并等待 `/health/ready` 200：8000 新 PID **89929**（`bcp`，`APP_ORIGINS` 沿用主 `.env`），9002 新 PID **89970**（隔离库 `brand_content_e2e_20261223`，`APP_ORIGINS` 为 `127.0.0.1:9001/localhost:9001`）；两个新进程均脱离父进程（PPID 1）。主开发 Web 3000（PID 55671）与隔离 Web 9001（PID 69021）未重启。实际 HTTP 核对：8000/9002 `/health/ready` 均 200；公开 listings 总数分别保持 104/500；`/marketplace/listings?offset=100001`、`offset=9223372036854775808` 与 `/marketplace/profiles?offset=100001` 均返回 **422**，响应体为 `{"error":{"code":"invalid_input","message":"Request data is invalid"}}`；`offset=100000` 返回 200（`total` 104/500、`items=[]`）；`offset=96&limit=24` 返回 200（items 8/24）。此前临时 8101 核对进程已停止，未残留。
  - 隔离生产构建 `cd apps/web && BCP_ISOLATED_PREVIEW=1 NODE_ENV=production API_BASE_URL=http://127.0.0.1:9002 npm run build`：退出码 0，输出 `Production traces checked: 59; private-file violations: 0; Development-document violations: 0`；构建验证时未重启服务。
- **限制与未改项**：前端可翻到的最后一页偏移为 99984（第 4167 页，覆盖前 100008 条），按钮在该页禁用，超过上限的合法 24 倍数会回到实际最后一页或 99984；若单一筛选结果超过约 100008 条，受 API `offset<=100000` 上限限制将无法翻到更后的记录（当前 104 条规模不触发），这是当前明确的保护上限而非分页游标方案。其余 100 图稳健性发现未修复：全尺寸 PNG 无缩略图/无缓存（首屏 15 张约 13.64 MiB、5 页累计 91.47 MiB）、服务套餐未关联服务分类、公开资料“已发布内容”含服务且未标类型、搜索 `q` 未裁剪首尾空白（前端已 trim）、作者名与资料链接间距、错误详情丢失来源、`total`/`items` 双查询理论竞态、开发模式控制台噪音等。未重跑弱网/性能基准或全站其他 E2E。角色计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**。
- **文档同步**：`docs/module-01-contract.md` 追加 2026-12-28 marketplace pagination and search robustness amendment；`docs/功能说明.md` 第 8 节新增变更行并新增第 67 节；`docs/verification.md` 本节。
