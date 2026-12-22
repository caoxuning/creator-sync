# 工程升级变更记录（2026-12-22 起）

本文件是本轮工程升级的唯一变更记录：每项改动登记动机、涉及文件、验证方式、实际结果与未验证边界。业务功能范围、角色计数（品牌端 0/4、创作者端 0/4、平台管理端 0/1）、U 链范围限定关闭结论与 B—M 门禁结论均不因本轮升级而改变；本轮属工程加固，不是新的业务验收，也不把任何模块通过宣称为角色完成。

约定：

- 每项按"动机 → 改动 → 验证 → 边界"登记；先写失败回归再改实现的项注明 TDD。
- 本环境无法执行的验证明确写"未在本环境执行"，不冒充通过；需用户 Windows 机器复验的项单列。
- 不 commit、不 push、不改分支（AGENTS 约定）；改动以工作区文件为准。
- 不修改 `docs/acceptance/` 既有门禁 JSON；若门禁源码散列因本轮改动失配，在收尾节登记，由用户决定重签。

## 0. 基线（改动前）

- 仓库：`https://github.com/caoxuning/creator-sync`，分支 `feat/module-01`，基线提交 `5bcef1b`。
- 本机验证环境：沙箱 Linux aarch64，Python 3.12.16（uv 安装）、Node 22.24.0、npm 10.9.9；真实 PostgreSQL **14.25**（Ubuntu 包提取到临时目录，端口 55432，仅供隔离测试 schema；非项目交付要求的 PG17）。无 Docker、无 Windows/PowerShell、无图形浏览器会话。
- 改动前基线实测（2026-12-22）：
  - 后端 `pytest tests/test_security.py tests/test_policies.py tests/test_integration.py`：**95 通过、0 失败**（TEST_DATABASE_URL 指向本地 PG14；22.8s）。
  - `npm ci`：成功（360 包）。
  - `npm run typecheck`：通过。
  - `node --test apps/web/tests/*.test.mjs`：**408 项，391 通过、3 失败、14 环境条件跳过**。3 项失败均为 `project-center-server.test.mjs` 的项目中心数据测试，根因：`catalog.ts` 硬依赖仓库外部的 `../项目规划/完整进度规划-2026-10-25.md`（毕业设计目录私有文件，不在 Git 内），新克隆环境该文件不存在 → `projectData()` 抛错。这是**克隆可复现性缺陷**，不是本机环境配置错误。
- 因此新增第 8 项工作：修复项目中心对外部私有规划文件的硬依赖（见 §8）。

## 计划项与状态

| # | 项 | 状态 |
|---|---|---|
| 1 | 跨平台启动路径（macOS/Linux） | 已完成（Docker 段待用户机器复验） |
| 2 | 登录/注册限流与登录双重 argon2 校验修复 | 已完成 |
| 3 | 请求级可观测性（脱敏错误日志 + 错误 ID） | 已完成 |
| 4 | 上传策略表统一（middleware 与 http_error 重复规则） | 已完成（spool 缓冲未实施，见 §4 边界） |
| 5 | CI 扩展（typecheck/单测/pytest + nightly e2e） | 已完成（GitHub 首跑待推送后观察） |
| 6 | 工程卫生（lint 配置、import 整理、redis URL 拼接、README 过时表述） | 已完成（大文件拆分登记不做） |
| 7 | 整体验证与收尾登记 | 已完成（见 §7） |
| 8 | 项目中心外部规划文件硬依赖修复（基线检查发现的真实缺陷） | 已完成 |

（各项完成后在下文追加对应小节。）

## 1. 跨平台启动路径（macOS/Linux）

**动机**：全部 21 个开发脚本为 Windows 专用 PowerShell（硬编码 `python.exe`、`.venv/Scripts`、Docker Desktop 路径），macOS/Linux 克隆无法启动。

**改动**：

- 新增 `scripts/common.sh`、`scripts/setup.sh`、`scripts/start.sh`、`scripts/stop.sh`：与 PS1 等价的 POSIX 开发路径（随机口令 {{PASSWORD_ftrvprxz}}、0600 `.env`、本机绑定、端口顺延、只停记录进程、保留数据卷、无 Docker 明确报错不替代数据库）。进程记录独立为 `.runtime/processes-posix.json`，与 Windows `processes.json` 互不干扰。**未修改任何现有 .ps1**。
- `apps/api/scripts/lock_dependencies.py`：lock 头部平台名改为 `platform.system()` 实际值（原硬编码 "Windows"，在 Linux 重新生成时会写出错误的平台标注）。
- `README.md` 环境节：补 POSIX 路径一段。
- 新增 `docs/engineering/posix-development.md`：使用说明与差异如实登记（PID 管理弱于 Windows 指纹校验；`-VerificationDatabase` 与完整栈 B 脚本无 POSIX 版）。

**验证（本环境实际执行）**：

- `bash -n` 四个脚本语法通过。
- `find_python312`（显式 PYTHON 与 PATH 探测）、`find_free_port`（5432 空闲返回 5432；55432 被真实 PG 占用时返回 55433）实测正确。
- `setup.sh` 全流程走到 Docker 边界：venv 创建、Windows lock 在 Linux aarch64 直接 `pip install -r` 成功（未触发平台回退）、`npm ci` 360 包成功、`.env` 生成且权限 0600、无 Docker 时明确报错退出 1。
- `start.sh` 无 Docker 时在派生任何进程前失败（exit 1，无残留 pid 文件）。
- `stop.sh` 生命周期实测：记录两个子进程 → 全部停止 → pid 文件删除 → 幂等重跑输出"No owned processes recorded."。

**边界**：Docker 容器启动、Alembic 迁移到容器 PG17、浏览器预览未在沙箱执行（无 Docker）；需用户在带 Docker 的 macOS/Linux 机器复验。setup.sh 的平台回退分支（lock 安装失败→重新生成 lock）本轮未被真实触发，仅代码审阅。`.env` 为沙箱运行产物，已被 .gitignore 忽略，不入库。

**macOS 复验（2026-12-22，用户机器）**：环境为 macOS 26.7.3 arm64、Python 3.12.16、Node 24.24.0/npm 11.21.3、Docker Desktop 4.103.0（Engine 29.10.2 Linux/arm64）、PostgreSQL 17.12。首次 `./scripts/setup.sh` 在 `docker compose up -d --wait db` 报告 `container brand-content-platform-db-1 is unhealthy`，未进入迁移；`docker logs` 显示 `/docker-entrypoint-initdb.d/10-init-bcp.sh: /usr/bin/env: bad interpreter: Permission denied`，随后 `FATAL: role "bcp" does not exist`。根因为 `infra/init-db.sh` 在 Git 中为 `100644`、本次 macOS 工作副本又是 `0600`，容器内呈 root 所有 `0600`，`postgres` 用户无法读取/执行初始化脚本。按 TDD 先新增 POSIX 权限回归测试 `apps/api/tests/test_container_layout.py::test_posix_db_init_script_is_readable_and_executable_by_container_postgres`（修复前 1 failed / 1 passed），再把脚本模式改为 `0755`（Git `100644 → 100755`，修复后 2 passed）；另用全新一次性 PostgreSQL 17 容器实测初始化后 `bcp` 角色、`bcp` 数据库及 `bcp|bcp` 登录均成功。为避免删除本次新建的数据卷，未执行 `docker compose down -v`，而是对本次失败新建卷执行修正后的初始化脚本补齐角色/数据库后重跑：`setup.sh` 退出 0，pip 直接使用 lock（未回退、`requirements.lock` 零 diff）、`npm ci` 358 包、`postgres:17` 容器 healthy、Alembic `0034_cooperation_disputes (head)`；`start.sh` 退出 0，`/health/ready=200`（`{"ok":true}`）、`/login=200`（标题“品牌内容工作台”，浏览器可见登录页，截图 `.runtime/macos-verify-2026-12-22/login-page.png`）；`stop.sh` 退出 0，记录的两个 PID 已停止、`curl` 均为 `000`，数据库容器与数据卷保留。执行工具会在普通非交互命令结束后回收后台子进程，因此实时端点检查使用持久 PTY 保持 `start.sh` 所记录的进程，随后由 `stop.sh` 正常停止。Docker 段缺口关闭；首次失败与修复过程保留在上文，不计作首次即通过。

## 2. 登录/注册限流与登录双重 argon2 校验修复（TDD）

**动机**：`/auth/login`、`/auth/register` 无任何速率限制——argon2（64MB 内存/次）使登录既是暴力破解入口也是廉价 CPU/内存 DoS 入口；且 `accounts.login` 在 dummy-hash 抗时序校验后、行锁重读内又做一次完整 argon2 verify，每次登录成本翻倍。

**改动**：

- 新增 `apps/api/app/services/rate_limit.py`：固定窗口按客户端 IP 限流器（进程内、挂在 app 实例上而非模块全局，隔离测试互不影响；LRU+过期驱逐，容量 4096）。只计 IP，不记邮箱/密码/令牌。模块头明确：单进程本机拓扑适用，多进程需换 Redis，不得宣称分布式限流。
- `apps/api/app/middleware.py` 新增 `AuthThrottle`：在路由/数据库/argon2 之前拒绝超限请求，返回 `429 rate_limited` + `Retry-After`；`main.py` 挂载于 SecurityMiddleware（Origin 校验）之后、CatalogUploadLimit 之前。
- `apps/api/app/config.py`：`AUTH_LOGIN_LIMIT=20`、`AUTH_REGISTER_LIMIT=30`、`AUTH_THROTTLE_WINDOW=60`（可调，有上下界）。阈值依据：现有测试/夹具单 app 实例 auth 调用峰值 <15（实测盘点），e2e 每测试注册 ≤10 且 Playwright workers=1。
- `apps/api/app/services/accounts.py`：行锁重读后不再第二次 argon2 verify，改为比对哈希串是否变化（argon2 每次加盐，哈希串不变即密码未变）；密码在登录中途被并发修改的竞态仍被拒绝（有专门回归）。
- `apps/web/src/lib/api.ts`：429/`rate_limited` 中文提示。
- `docs/module-01-contract.md`：auth 节补限流契约。
- 新增 `apps/api/tests/test_rate_limit.py` 8 项：窗口语义、容量有界、暴力破解在边界被 429+Retry-After（响应不含邮箱）、注册风暴边界、限流器 per-app 隔离、正常用户流程不受影响、单次登录仅 1 次 argon2 verify、密码修改竞态仍 401。

**验证（本环境实际执行，真实 PG14 隔离 schema）**：

- TDD：实现前 5 失败/3 通过（其中 1 项失败是测试自身夹具密码不匹配 conftest，先修测试；随后真实失败 3 项均为缺实现）。实现后 **8/8 通过**。
- 受影响面回归 `test_security + test_integration + test_platform_accounts + test_owner_hardening + test_rate_limit + test_architecture_inventory`：**167 通过、0 失败**（114.6s）。
- `npm run typecheck` 通过；`python -m app.export_openapi` 与 `npx openapi-typescript` 重新导出后 **openapi.json 与 generated-api.d.ts 均无 diff**（限流在 middleware 层，不改路由 schema，A 门禁的 API 面无漂移）；`node scripts/check-architecture.mjs` errors=[]。

**边界**：进程内限流对多进程/多副本部署无效（当前交付拓扑为单进程，已在代码与契约注明）；429 会使源码散列（inventory source_hash 覆盖 apps/api/app/*.py）变化，A 门禁 artifacts 是否失配在收尾节统一登记。`test_platform_accounts` 中经 `parallel_request` 的并发登录走独立 app 实例，天然不受共享计数影响（有测试证明 per-app 隔离）。邮箱枚举（register 409 email_exists）为已知既有取舍，本轮不改，留待用户决定是否加邮箱验证流程。

## 3. 请求级可观测性：脱敏错误日志 + 关联 ID（TDD）

**动机**：`SecurityMiddleware` 捕获所有未处理异常后静默返回 500，零日志；线上排障只能盲猜。原注释的防泄露动机正确（异常文本/URL 可能含凭据），需要在不泄露的前提下恢复可观测性。

**改动**：

- `apps/api/app/errors.py` 新增 `internal_error_response(method, exc)`：生成 12 位十六进制关联 ID；日志（logger `bcp.error`，ERROR 级）只记 `error_id / HTTP method / 异常类型名 / 抛出点文件名:函数:行号`（取 traceback 最后一帧），**不记异常消息、URL、请求体、凭据**；响应体 `error.error_id` + 响应头 `X-Error-Id` 携带同一 ID。
- `apps/api/app/middleware.py`：SecurityMiddleware 的兜底 except 改调 `internal_error_response`；防泄露注释保留。
- 4xx 业务错误契约不变（无 error_id 字段，有回归测试锁定）；500 不在 OpenAPI ErrorOut 声明列表内，schema 无漂移。
- 新增 `apps/api/tests/test_observability.py` 4 项：500 带关联 ID 且日志可关联、日志与响应均不含注入的密码/令牌/URL、ID 每次唯一、抛出点定位到真实 raise 帧、4xx 形状不变。

**验证（本环境实际执行，真实 PG14）**：

- TDD：实现前 3 失败/1 通过；实现后 **4/4 通过**。
- 受影响面回归（含全部断言 `internal_error` 的业务套件）`test_accepted_library + test_finance + test_finance_evidence + test_security + test_observability`：**216 通过、0 失败**（219s）。
- 全前端单测 408 项：**394 通过、0 失败、14 环境条件跳过**（与基线跳过一致）。
- `export_openapi` 重导出无 diff（500 形状不在路由 responses 声明中）。

**边界**：请求 ID 只覆盖 500 路径，未做全请求 tracing（保持最小改动）；`uvicorn.access` 仍按原设计整体关闭（URL 可能含邀请令牌），未恢复访问日志。SQLAlchemyError→503 的既有 handler 不变（数据库不可用是已知类别，不需要关联 ID）。日志输出目的地由部署方 logging 配置决定，本改动只保证记录内容与脱敏。

## 4. 上传策略表统一（TDD）

**动机**：上传路径规则在两处独立硬编码——`CatalogUploadLimit` 的正则组合与 `main.http_error` 的手写路径判断（且后者已漏掉 video/receipt 两类，靠 finance 路由内部兜底补 400→422）。新增上传接口极易只改一处造成漂移。

**改动**：

- `apps/api/app/middleware.py`：新增 `UploadPolicy` dataclass + `UPLOAD_POLICIES` 声明式策略表（6 类上传：catalog 图片 / marketplace 图片 / production 图片 / 正式视频 33MiB / 财务凭据 / 消息文件 6MiB，各带 pre-parser 限额与错误码）+ `match_upload(path)`。`CatalogUploadLimit` 改为查表（行为不变，含尾部斜杠容忍）；删除原 if/else 硬编码组合。
- `apps/api/app/main.py`：`http_error` 的 multipart 400→422 映射改用同一 `match_upload`。这使 video/receipt 的畸形 multipart 在 handler 层也被统一覆盖（原表遗漏；receipt 原有路由内兜底保留，行为兼容）。
- 新增 `apps/api/tests/test_upload_policy.py` 9 项：6 类路径与错误码对照、限额预算锁定（11/33/11/6 MiB）、非上传/读取/子路径不匹配、尾斜杠、**漂移守卫**（遍历运行时路由，凡 POST 且取 UploadFile/request.form 的路由必须有策略行）、4 类畸形 multipart 统一 422。

**验证（本环境实际执行，真实 PG14）**：

- TDD：实现前收集期 ImportError（策略表不存在）；实现后 9/9 通过（其中 1 项断言错误码拼写先失败，核实真实错误码为 `finance_invalid_receipt` 后修正测试断言——是测试预期错误，不是产品缺陷）。
- 上传全受影响面回归 `test_upload_policy + test_catalog_media + test_messaging + test_formal_videos + test_finance_evidence + test_marketplace + test_creator_production`：**258 通过、0 失败、2 跳过**（跳过为 Windows junction 宿主条件项，Linux 无法执行，如实登记；299.9s）。原有 pre-parser 时序断言（declared 0 次 receive / undeclared 177 次）不变仍通过。

**边界（如实登记，未实施部分）**：原建议中"请求体改 spool 临时文件"**本轮未实施**：现有测试明确锁定"全缓冲后一次性投递"的 receive 语义（`received == 177` 等断言），改动会重写既有安全时序契约，且 Starlette 表单解析器自身已带 1MB spool。当前内存上界 = 并发上传数 × 各自限额（最大 33MiB），本机单进程拓扑可接受；公网多用户部署前应连同分布式限流一起重做，登记为后续项而非本轮完成。

## 5. CI 扩展（push 快速检查 + nightly 全量浏览器）

**动机**：GitHub Actions 仅有 B 包基础设施检查（且依赖 pwsh 冷构建）；887 项通过基线全靠原 Windows 机器手工执行，换机器无法复现。

**改动**：

- 新增 `.github/workflows/ci-checks.yml`（push/PR/手动）：① web-checks：npm ci → typecheck → 前端单测 → check-architecture（无数据库）；② api-tests：postgres:17 service 容器 + Python 3.12 + **锁定依赖安装**（`pip install -r requirements.lock` + `--no-deps -e apps/api` + `pip check`，失配即失败不静默解析）→ 全量 pytest（真实 PG，隔离 schema）→ junitxml 工件。CI 数据库口令仅为一次性 service 容器凭据，不是生产秘密。
- 新增 `.github/workflows/nightly-e2e.yml`（每日 02:30 Asia/Shanghai + 手动）：PG17 service + 空库迁移 + 真实 API(9002)/Next dev(9001) + Chromium + **dev 路由预热步骤** + 全量 Playwright + 失败日志/trace 工件。依赖私有夹具的 spec（dev-roles/creator-dev-roles/c-demo/full-stack-foundation）按既有 test.skip 语义显式跳过，跳过不计通过；注释明确本 job 是"新克隆基线"，不是完整验收工作区跑法。
- 现有 `basic-checks.yml`（B 包）未改动。
- `tests/e2e/project-center-server.spec.ts`：两处新增条件跳过——① J/K/N/O/P verified 断言在源码散列漂移（待重签）环境显式 skip；② creator 角色栏用例缺私有夹具时显式 skip（与 dev-roles.spec 既有模式一致）。

**验证（本环境实际执行）**：

- 三个 workflow YAML 解析通过（pyyaml）。
- **CI api-tests job 本地等价模拟**：全新 venv → `pip install -r requirements.lock`（Windows lock 在 Linux 直接成功）→ `--no-deps -e` → `pip check` 无冲突 → 新增 21 项测试（rate_limit/upload_policy/observability）在 CI 模拟环境全通过。
- **nightly job 本地等价模拟**（Linux + PG14 代替 CI 的 PG17 + Chromium）：空库 `alembic upgrade head` 至 0034 → 真实 uvicorn 9002 + Next dev 9001 就绪 200 → 真实浏览器：accounts + project-center-server + project-center **15 通过/2 显式跳过/0 失败**（34.5s）；catalog + plans + navigation 业务流 **17 通过**（3.5 分钟，其中 plans 2 项首轮失败，见下）。
- **plans 2 项失败的定位（如实登记）**：`转为规划中/恢复为规划中` 确认框用例在冷 dev 服务器首轮超时。用 git stash 二分验证：**pristine HEAD 同环境同 grep 也失败**（首轮通过是路由已被之前跑热），且逐组回退我的前端/后端改动均不改变结果 → 判定为 Next dev 冷编译超过 45s 测试超时的环境时序问题，**不是本轮改动引入的缺陷**。全量 plans spec（路由跑热后）**10 通过/0 失败**。nightly workflow 因此加"预热"步骤（只预热编译，不改业务行为，不掩盖测试内加载回归）。

**门禁散列漂移审计（重要，需用户决定）**：本轮源码改动使 8 个门禁 JSON 中 B/C/E/G/J/K/L/M/N/O/P 的 artifacts 出现散列失配（`main.py`/`middleware.py`/`config.py`/`accounts.py`/`api.ts` 为共享覆盖文件）。逐文件与 HEAD 比对确认：**全部失配均由本轮升级改动引起，无既有失配**。按 AGENTS"新模型/类型/依赖变更需兼容复验，不自动重签"约定，本轮**未重签任何门禁**；project-center 的 verified 显示会如实回落 partial。待用户在原验收环境复核后按既有 `--record` 工具重签（收尾节汇总）。

**边界**：CI 尚未在 GitHub 上真实运行（本地未 commit/push，遵守 AGENTS）；nightly 的 PG17/Chromium 组合与本地 PG14 模拟存在版本差异；全量 891+ 项浏览器套件未在沙箱完整执行（时长与私有夹具限制），nightly 首跑结果以 GitHub Actions 为准。

## 6. 工程卫生与文档修正

**动机**：无 lint 配置；`main.py` 末尾 13 行零散历史 import；`redis_result_url` 用字符串切片换 DB 号；README"没有推送任何远端仓库"与托管现状矛盾。

**改动**：

- 新增 `apps/api/ruff.toml`：保守正确性基线（F/E9/B；忽略 FastAPI 惯用 B008）；tests 目录豁免既有夹具重导入模式（F811/F401/F841——483 处 F811 为共享 pytest 夹具的既定导入方式，不是缺陷，不批量改写）；排除 `build/`（已提交的历史 setuptools 产物快照）。
- `ruff --fix` 清理 **app 内 7 处真实未用 import**（finance_models/resource_models/services 下 5 文件）；app 与全仓 lint 归零。
- `apps/api/app/main.py`：13 行零散 `from app.routes import x` 合并为一个按字母序的 import 块（纯排版，路由注册顺序不变）。
- `apps/api/app/config.py`：`redis_result_url` 改 `urlsplit/urlunsplit` 替换 path（原 `[:-1]+"1"` 切片依赖"URL 恰好以 /0 结尾"的隐式假设；行为等价，test_worker 既有断言通过）。
- `README.md`：远端表述更正（注明 2026-12-22 更正与托管地址，保留历史语义）。
- `.github/workflows/ci-checks.yml`：api-tests job 增加 ruff==0.17.8 lint 步骤。
- **未做**（登记为后续项，不擅动）：`models.py`(1010行)/30 个 `*_models.py` 的拆分标准统一、`briefs.tsx`(1219行) 拆分、ESLint 引入（Next 16 已移除内置 lint 集成，需选型 flat config，影响面大）。这些是纯结构调整，收益低风险高，留待用户排期。

**验证（本环境实际执行）**：

- `ruff check .`（apps/api）：All checks passed。
- import 清理受影响面回归 `test_finance + test_resource_scheduling + test_catalog + test_content_plans + test_cooperations + test_worker`：**271 通过、0 失败**（221.9s）。
- `test_architecture_inventory + test_worker_cli`：22 通过（inventory 直接对比运行时路由/表集合，import 重排无漂移）。
- `npm run typecheck` 通过。

**边界**：ruff 基线刻意保守，不代表全代码风格审计；F811 豁免如未来要收敛需按夹具重构专项处理。`config.py`/`main.py` 属门禁覆盖文件，其散列漂移已计入第 5 节审计。

## 8. 项目中心外部规划文件硬依赖修复（TDD）

**动机**：基线检查发现的真实克隆可复现性缺陷。`catalog.ts` 的 `projectData()` 硬依赖仓库外部 `../项目规划/完整进度规划-2026-10-25.md`（毕业设计目录私有文件，不在 Git 内）；文件不存在时直接抛错，`/dev/project` 数据接口不可用，3 项前端单测在任何新克隆环境必然失败。

**改动**：

- `apps/web/tests/project-center-server.test.mjs`：先改测试——原文件在时仍断言真实估时>0；不在时断言 19 阶段齐全、`hours===null`（不虚构估时）、`focus.reason` 说明回退。改后先运行：3 项仍失败（实现未动，符合 TDD 预期）。
- `apps/web/src/app/dev/project/_server/catalog.ts`：`headings.length===19` 时用原文件标题与估时（行为不变）；否则回退到仓库内验收文档可证的 19 个阶段标题（A 见 `2026-11-11-A-completion.md`"业务范围与架构设计"，C 见 C 包计划标题，D/E/F 见 `2026-11-16-DEF-completion.md`，G/H/I 见 `2026-11-17-GHI-completion.md`，J—P 见 `docs/verification.md` 各"总规划X"节标题，Q/R/S 见《开发顺序与联调放行》推进顺序第 5/6 条），`hours=null`。`focus.reason` 追加回退说明。原文件优先，不改写、不复制原规划内容。
- `apps/web/src/components/project-center/types.ts`：`RoadmapItem.hours` 类型 `number → number|null`。
- `apps/web/src/components/project-center/dashboard.tsx`：阶段列表与详情对 `hours===null` 显示"原估时见外部总规划"/说明文字，不再渲染 `null 小时`。
- `tests/e2e/project-center-server.spec.ts`：原"必须存在 planning/ 文档"断言改为条件断言（在→估时为正数；不在→全部 null 且 reason 含说明）。
- `docs/功能说明.md` 第 39 节开发顺序条目：补充回退行为说明。

**验证（本环境实际执行）**：

- TDD 失败观察：改测试后 `node --test tests/project-center-server.test.mjs` 3 失败（实现前）。
- 实现后同命令：**5 通过、0 失败**。
- 全前端单测 `node --test apps/web/tests/*.test.mjs`：**408 项，394 通过、0 失败、14 环境条件跳过**（基线 391/3 失败 → 修复后 0 失败；14 跳过与基线一致，为需专用真实 API 夹具的条件项）。
- `npm run typecheck`：通过。

**边界**：回退标题是仓库内文档记载名称的归纳，不是原规划标题的逐字复制；原估时数字不在 Git 内，回退时不展示、不虚构。放回原文件后自动恢复原行为（原路径逻辑未删）。`/dev/project` 为开发专用页面，不影响生产构建。（收尾更新：两个 project-center Playwright spec 已在第 5 节的真实浏览器环境实际执行，15 通过/2 显式跳过，见 §5/§7。）

## 7. 整体验证与收尾（2026-12-22）

### 全量后端回归（本环境，真实 PostgreSQL 14.25，隔离 schema）

68 个测试文件按 6 批全部执行（单批前台限时，避免沙箱后台进程不可持久问题）：

| 批次 | 文件 | tests | 通过 | 失败 | 跳过 | 用时 |
|---|---|---|---|---|---|---|
| 1 | 1–12 | 309 | 309 | 0 | 0 | 5:16 |
| 2 | 13–24 | 396 | 396 | 0 | 0 | 5:48 |
| 3 | 25–36 | 324 | 323 | 0 | 1 | 6:01 |
| 4 | 37–48 | 240 | 238 | 0 | 2 | 4:05 |
| 5 | 49–60 | 414 | 414 | 0 | 0 | 5:48 |
| 6 | 61–68 | 176 | 176 | 0 | 0 | 2:15 |
| **合计** | 68 | **1859** | **1856** | **0** | **3** | ~29 分钟 |

- 3 项跳过均为主机条件项，不计通过：dev_role_demo 需项目自备 PG 二进制 1 项；Windows junction 符号链接 2 项（Linux 无法构造）。
- junitxml 证据：`.runtime/upgrade-2026-12-22/full-b1..6.xml`（Git 忽略目录）。
- 口径说明：本环境为 Linux aarch64 + PG14，非交付要求的 Windows + PG17；1859 含本轮新增 21 项（rate_limit 8 + observability 4 + upload_policy 9）。**不据此宣称原 round-129 口径的 Windows/PG17 全量通过**；两套环境结论各自独立。
- 过程如实登记：最初整仓单命令跑全量与 17/23 文件大批次均超沙箱单命令时限被截断（无业务失败证据产出）；改为 6 批前台执行全部完成。acceptance-M 单文件曾两次整批超时，单独 verbose 运行 36/36 通过（38s），判定为批量会话下的偶发慢批而非挂死；后续批次含该文件正常通过。

### 前端与静态检查（本环境）

- `npm run typecheck`：通过（收尾复跑）。
- 前端单测 408 项：**394 通过、0 失败、14 环境条件跳过**（需专用真实 API 夹具，与基线一致）。
- `ruff check .`（apps/api，0.17.8）：All checks passed。
- `node scripts/check-architecture.mjs`：errors=[]（78 功能/284 API/50 页面/82 表对账无漂移）。
- `export_openapi` + `openapi-typescript` 重导出：openapi.json 与 generated-api.d.ts 均零 diff。

### 真实浏览器（本环境，Chromium + 真实 API/PG）

- accounts + project-center-server + project-center：15 通过 / 2 显式跳过 / 0 失败。
- catalog + plans + navigation：17 通过（plans 冷编译时序问题已定位为环境因素，pristine HEAD 复现，见 §5）。

### 门禁散列漂移汇总（需用户决定，本轮未重签）

改动引起 artifacts 失配的门禁：**B、C、E、G、J、K、L、M、N、O、P**（A/D/F/H/I 无失配）。涉及共享文件：`apps/api/app/main.py`、`middleware.py`、`config.py`、`errors.py`、`services/accounts.py`、`apps/web/src/lib/api.ts` 及 §6 import 清理的 5 个 model/service 文件。逐文件与 HEAD 比对确认失配全部由本轮升级引起、无既有失配。按 AGENTS 约定不自动重签；建议在原验收环境按既有 `--record` 工具（check-architecture / record-jk-closure 等）复核后重签。`/dev/project` 的 verified 显示在此之前如实回落 partial，属预期行为。

### 需用户机器/后续动作

1. **Windows + PG17 原环境全量复跑**（pytest 全量 + Playwright 全量 905+ 项），确认本轮改动在原口径下无回归，然后重签失配门禁。
2. **macOS/Linux Docker 启动复验**（setup.sh/start.sh 完整链路，沙箱无 Docker 未验）。
3. **commit/push 决定**：本轮全部改动仅在工作区（AGENTS：不擅自 commit/push）。推送后观察 ci-checks 与 nightly-e2e 首跑。
4. **遗留登记不实施项**：上传 body spool 化（§4）、分布式限流（多进程部署前）、邮箱验证/枚举取舍、models.py 与 briefs.tsx 拆分、ESLint 选型、`.env.example` 中 WORKER_ENABLED 注释口径。
5. Playwright 全量 905+ 项未在沙箱完整执行（时长与私有夹具限制）；nightly 首跑为准。

### 角色计数与验收口径

本轮为工程加固：品牌端 0/4、创作者端 0/4、平台管理端 0/1 不变；U01—U06 范围限定关闭结论不变；不新增任何"角色完成/整链 verified/生产就绪"宣称。
