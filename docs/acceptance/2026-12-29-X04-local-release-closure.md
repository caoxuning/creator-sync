# X-04 本地生产级收口、首次平台管理员公共授权与最小脱敏安全日志台账（2026-12-29）

状态：**已完成本地实现、迁移、定向回归、全栈容器验证、备份恢复演练、容量/安全检查、文档同步与独立复核**。本轮不做公网部署、TLS 配置或对外发布；`B-runtime-gate.json` 保持 2026-12-18 历史快照，不伪造重签。独立复核首轮 3 个 medium 缺陷已整改，复审结论 `COUNT_UPGRADE: APPROVE / BLOCKERS: 0`（`docs/acceptance/2026-12-29-X04-independent-review.md`）；固定计数更新为品牌端 4/4、创作者端 4/4、**平台管理端 1/1**（仅本地 X-04 范围）。

## 一、授权与范围

- 用户以「完成收口」要求推进本轮，并通过选择明确四项政策：
  1. 首次公共平台管理员授权账号：`xuannanche@outlook.com`。
  2. 公开内容审核语义：**发布后限制/下架即算审核**，沿用既有公开治理能力，不做发布前审批。
  3. 安全日志范围：**最小脱敏安全日志**，覆盖平台授权/撤销、账户状态变更、公开内容处置、投诉受理等敏感管理操作；不保存客户私有正文，带脱敏与保留期。
  4. X-04 发布基建：**本地生产级收口**（生产构建、全栈容器、备份恢复演练、容量/性能与安全检查；不做公网部署）。
- 约束：不公网部署；不接入外部生成/嵌入 API；不绕过平台后端授权；不打印密码、会话令牌、邀请令牌或原始错误；数据库只使用 PostgreSQL；不以 SQLite/内存假实现替代集成验证。

## 二、首次公共平台管理员授权

- 在本地主库创建/确认 `xuannanche@outlook.com` 账号，并通过 `platform_admin` 显式授权路径授予平台管理权；此前临时本地演示管理员已撤销。当前本地主库 `platform_administrators` 有效记录数为 1，仅目标账号有效。
- 登录凭据只存于本机 0600 私有文件，不写入仓库、文档、日志或页面；文档中不出现密码。
- 迁移与普通注册不会创建默认管理员；平台管理员独立于团队工作区角色，不能读取客户私有文件、聊天、费用或项目私有资料。
- 首次授权与临时管理员撤销各写入 1 条脱敏安全日志；撤销回执/审计后主库安全事件共 3 条（2 条 grant、1 条 revoke）。

## 三、最小脱敏安全日志

### 3.1 数据与迁移

- 新增独立表 `platform_security_events`（迁移 `0039_platform_security_events`），不复用或污染普通业务审计表。
- 字段仅为 `id`、`created_at`、`actor_id`（外键删除置空）、受约束 `action`/`effect`、`target_id`、`operation_id`；数据库 CHECK 约束动作与结果组合。
- 迁移从既有 `audit_events` 回填五类历史动作（仅接受 UUID 形态目标/操作记录）；降级时若存在安全事件则抛 `Preserve platform security events before downgrade`，避免静默丢历史。

### 3.2 记录动作与最小披露

仅记录以下五类动作：

| 动作 | 结果 |
| --- | --- |
| `platform.administrator.grant` | `granted` |
| `platform.administrator.revoke` | `revoked` |
| `platform.account.status` | `suspended` / `restored` |
| `platform.content.restriction` | `restricted` / `restored` |
| `platform.complaint.action` | `reviewing` / `resolved` / `rejected` |

不记录客户私有正文、办理原因原文、提示词、密码、会话令牌、邀请令牌或原始错误。安全事件与业务写操作处于同一事务，幂等重放不重复写入，业务失败不留下孤立事件。本机命令行授权/撤销无登录操作人时 `actor_id = NULL`（页面显示“未记录操作人”），只在实际状态变化时写入，命令行重复授权/撤销不产生虚假事件；迁移回填历史授权/撤销同样使用空操作人。

### 3.3 读取、保留与清理

- `GET /api/v1/platform/operations/security-events` 仅对当前有效平台管理员开放，支持 `action` 筛选（省略表示全部）、`limit` 1—100（默认 24）、`offset >= 0`，按 `created_at desc, id desc` 倒序；返回 `items`、`total`、`retention_days`。
- 默认保留 90 天（`SECURITY_LOG_RETENTION_DAYS`，1—3650）；列表只返回保留期内记录。
- Worker 任务 `bcp.security.cleanup` 分批物理清理过期事件，失败安全错误码 `security_cleanup_unavailable`（非法上限 `invalid_security_cleanup_limit`），两个码均加入 `worker_runtime.SAFE_ERRORS`，真实 Redis 结果与 Worker 日志边界保留安全码、不输出原始异常或私有内容。
- 前端“平台管理 → 运行与用量 → 安全日志”页签严格校验响应，支持操作类型筛选、分页、空状态、迟到响应与离开保护；只读，不能在本页修改或删除。

## 四、发布后审核语义

- 按用户确认，公开内容在发布后由平台按限制或恢复处置；**发布后限制或下架即视为审核**，不提供发布前审批。
- 公开治理页顶部已显示该说明；限制/恢复仍要求填写原因、二次确认、版本校验、幂等重试与冲突重读，取消不发写请求。
- 平台管理员通过限制/恢复与投诉办理履行审核，不自动删除原内容、不修改既有合作与交付；品牌/创作者团队角色不因团队身份获得平台治理权。

## 五、X-04 本地生产级收口

### 5.1 生产构建与依赖检查

- Next 生产构建（隔离预览环境）通过：59 条路由，私有文件违规 0、开发文档违规 0；日志 `.runtime/logs/web-prod-build.log`。
- 前端 TypeScript 类型检查通过（`npm run typecheck`，退出 0）；前端全量 Node 测试 472 项：458 通过、0 失败、14 环境跳过，日志 `.runtime/logs/web-tests.log`。
- `npm audit --omit=dev --audit-level=high` 退出 0，漏洞总数 0（`.runtime/logs/npm-audit.json`）；`.venv/bin/python -m pip check` 无破损。本机未安装 `pip-audit`，未做 Python 漏洞库扫描。

### 5.2 全栈容器与可移植性修复

- 使用独立 Compose 项目 `bcp-x04-local`、私有随机环境文件 `.runtime/x04-local.env`（0600，gitignored）启动 PostgreSQL 17、Redis 7、一次性迁移、FastAPI、Next 生产前端、Celery worker 与 beat。
- 修复两处真实可移植性问题：
  - `infra/api.Dockerfile`：在切换到 `USER 10001:10001` 前执行 `chmod -R a+rX /app/apps/api`，解决 macOS 仓库中 0600 的 `alembic.ini`/迁移脚本导致非 root 容器无法读取的问题。
  - `infra/init-full-stack-db.sh`：补齐执行位，解决容器初始化阶段 `/usr/bin/env: bad interpreter: Permission denied` 导致未创建应用数据库角色的问题。
- 从空数据卷启动后迁移成功到 `0039_platform_security_events`（`migrate` 退出 0）；api、web、worker、db、redis 均 healthy，beat 运行中；worker `inspect ping` 返回 `pong`。
- 端口仅 `127.0.0.1:9051`（Web）与 `127.0.0.1:9052`（API）发布；db/redis 不发布主机端口，使用内部网络。

### 5.3 备份恢复演练

- 迁移前主库备份：`.runtime/backups/pre-0039-20261229-135644.dump`（约 2.7 MB）。
- 迁移后主库 `pg_dump`：`.runtime/backups/x04-local-20261229-135947/bcp.dump`（3,261,691 字节，`pg_restore -l` 4,149 项）；媒体目录打包 `catalog-media.tar.gz`（138 MB，SHA-256 `7b1b26242a5b304b5fffb7f75eaebea3ecd4bff421d23559acca780c25b85110`）。
- 在临时恢复库逐表校验 88 张 public 表共 7,640 行，源库/恢复库逐表计数与 `alembic_version` 完全一致（均为 `0039_platform_security_events`），安全事件均为 3 条；临时恢复库已删除。
- 媒体恢复：312 个文件、145,276,299 字节；tar 恢复后逐文件 SHA-256 清单 `cmp` 一致。

### 5.4 本地合成性能与容量

对运行中的完整栈执行 16 并发、每目标 240 次请求的短时合成读取负载（`.runtime/x04_load.py`，结果 `.runtime/logs/x04-perf.json`）：

| 目标 | 请求数 | 错误 | 吞吐 (req/s) | p50 (ms) | p95 (ms) | p99 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `GET /health/ready`（API 直连） | 240 | 0 | 786.74 | 17.52 | 33.52 | 38.62 |
| 经 Web 代理的已登录商品品牌列表 | 240 | 0 | 476.53 | 29.91 | 44.07 | 56.37 |
| `GET /login`（生产 Web） | 240 | 0 | 600.74 | 24.27 | 31.93 | 33.66 |

- 容量快照：`bcp` 数据库约 12 MB、88 张 public 表；`docker stats --no-stream` 中 api 约 129 MiB、web 约 243 MiB、worker 约 192 MiB、beat 约 91 MiB、db 约 59 MiB、redis 约 11 MiB。
- 以上仅为本地短时合成读取探测，不是长时间浸泡、写入峰值或生产容量承诺。

### 5.5 安全检查

结果保存在 `.runtime/logs/x04-security.json`：

- **端口与身份**：`lsof` 确认 9051/9052 仅绑定 `127.0.0.1`；db/redis 无主机端口。api/worker/beat/migrate 以 `10001:10001` 运行，web 以 `node` 运行；api/web/worker/beat/migrate 启用 `no-new-privileges:true`。
- **认证与跨源**：未认证访问 `/api/v1/platform/operations/security-events`、`/api/v1/platform/users`、`/api/v1/platform/content` 均返回 401；错误 Origin 的注册写请求返回 403；`/dev/project` 返回 404。
- **Cookie 与响应头**：注册响应 `bcp_session` 带 `HttpOnly; SameSite=lax; Path=/`；Web 与 API 返回 `x-content-type-options: nosniff`、`referrer-policy: no-referrer`；Web 页面 `cache-control: private, no-cache, no-store, max-age=0, must-revalidate`。
- **日志脱敏**：扫描 74 行 compose 日志，随机管理员/应用/Redis 口令、合成邮箱、合成密码命中 0，Bearer 令牌样式命中 0。
- **限制**：当前本地栈未设置 CSP、`X-Frame-Options`、`HSTS`、`Permissions-Policy`，API 响应仍带 `server: uvicorn`；Cookie 未带 `Secure`（因 HTTP/`COOKIE_SECURE=false`）；db/redis 未启用 `no-new-privileges`；容器根文件系统非只读、未额外 `cap_drop`。这些不满足公网生产安全基线，属于本地生产级收口的明确差距。

### 5.6 浏览器与运行冒烟

- 用 Playwright 在完整栈生产 Web（9051）完成真实注册、创建工作区并进入概览页，0 页面错误；未登录访问 `/platform/operations` 不显示安全日志；`/dev/project` 显示“页面不存在”（`.runtime/logs/x04-smoke.json`、截图 `.runtime/roles/x04-fullstack-login-1440.png`）。
- 主开发栈 8000 端口后端已重启加载当前代码；用目标平台管理员凭据（不打印）验证登录 200、安全日志读取 200（total 3、retention_days 90）、平台用户/公开内容列表 200。

## 六、回归、契约与门禁

- 后端定向回归（真实 PostgreSQL，`TEST_DATABASE_URL`）：`test_platform_operations.py`、`test_platform_accounts.py`、`test_platform_accounts_schema.py`、`test_public_governance.py`、`test_public_governance_schema.py`、`test_complaints.py`、`test_worker.py`、`test_worker_cli.py`、`test_architecture_inventory.py` 合并 **215 passed、0 failed、3 warnings（282.49s，无跳过）**，日志 `.runtime/logs/backend-targeted.log`。
- 前端全量 Node：472 项，458 通过、0 失败、14 跳过（`.runtime/logs/web-tests.log`）；`npm run typecheck` 退出 0。
- 平台运营 E2E：`tests/e2e/platform-operations.spec.ts` 通过（1 passed，含安全日志状态暂停/恢复、secret reason 不泄露、筛选与三视口截图 `.runtime/roles/operations-security-{1440,1024,390}.png`）。
- 受影响平台 E2E：
  - `platform-accounts-ui.spec.ts`：25 passed（`.runtime/logs/e2e-platform-accounts.log`）。
  - `public-governance-ui.spec.ts`：28 passed（`.runtime/logs/e2e-public-governance.log`）。
  - `roles-platform-admin.spec.ts`：1 passed（`.runtime/logs/e2e-roles-platform-admin.log`，按测试约定设置 `WEB_BASE_URL=http://127.0.0.1:9001` 使隔离 API 与浏览器 Origin 一致）。
  - 修复了这两个合成 harness 在 Node 24 下的模块解析缺陷：相对导入只接受真实文件而非同名目录、`@swc/helpers/_/*` 走 CJS 入口、平台导航对 session 的相对导入纳入 mock；治理确认未知状态断言限定到 `alertdialog` 内重试按钮，避免与详情区同名按钮产生严格模式歧义。
- OpenAPI 与生成类型已重新生成（`apps/api/openapi.json`、`apps/web/src/lib/generated-api.d.ts`）。
- 架构导出与检查通过：`api_operations=291`、`business_operations=289`、`fields=977`、`foreign_key_constraints=243`、`pages=50`、`tables=87`（含 `platform_security_events`）；A 设计门禁已按当前工作树重签（sourceHash `4e482c0e49ed0dc5f98f3e42194b36d0875b0a6d25fc3209e3b373d99c11b5f3`）。B 运行门禁保持历史快照，未重签。

## 七、限制与未完成后项

1. **非公网生产/TLS**：本地栈使用 HTTP、`ENVIRONMENT=development`、`COOKIE_SECURE=false`；未做反向代理、TLS 终止、HSTS/CSP 等公网安全配置，不宣称可公网部署。
2. **B 当前性**：`B-runtime-gate.json` 绑定的 `config.py`、`worker.py`、`api.Dockerfile`、`init-full-stack-db.sh` 等哈希已因 Q5—Q7 与本轮改动变化；项目中心会按 `foundation-gate.ts` 如实判为待核查。本轮没有完整重跑 B 的冷构建、Worker 重试恢复、重启持久化与隔离浏览器流程，故不重签、不将 X-04 本地验证冒充 B 复验。
3. **测试范围**：未重跑全仓后端套件；已运行与改动相关的真实 PostgreSQL 定向回归。未做长时间浸泡、故障注入或第三方渗透测试。
4. **镜像来源**：本机 Docker Hub 不可达，基础镜像经 `public.ecr.aws` 官方命名空间导入并本地打标签；默认在线拉取路径未验证。完整栈使用 `pg`/`redis` 基础镜像本地缓存，非 digest 锁定（历史 B 限制同样适用）。
5. **角色计数**：品牌端 4/4、创作者端 4/4 保持；平台管理端经独立复核首轮整改后复审放行（`COUNT_UPGRADE: APPROVE / BLOCKERS: 0`），已同步为 **平台管理端-角色（1/1）**。该计数仅限本地 X-04 收口范围，不代表公网部署、TLS 或 B 运行门禁重签。

## 八、独立复核整改记录

首轮独立对抗复核（`docs/acceptance/2026-12-29-X04-independent-review.md`）确认 3 个 medium 阻断与 2 个 low 发现，已逐项修复：

| 编号 | 级别 | 问题 | 整改与证据 |
| --- | --- | --- | --- |
| M1 | medium | `worker_runtime.SAFE_ERRORS` 缺少 `security_cleanup_unavailable`、`invalid_security_cleanup_limit`，真实 Worker 结果/日志边界会被改写或丢失安全码 | 两个码加入 `SAFE_ERRORS`；`test_worker.py` 新增 `test_security_cleanup_safe_errors_are_preserved_and_redacted` 覆盖安全码保留、未知异常脱敏和路径不泄露；92 项后端回归通过 |
| M2 | medium | `test_integration.py:255` 的 head 表集合漏列 `platform_security_events`，迁移往返测试必然失败 | 表集合加入新表；`test_integration.py::test_migration_roundtrip_and_metadata` 实际运行通过（92 项回归之一） |
| M3 | medium | CLI 授权/撤销把目标账号写为 `actor_id`，且重复/无变化操作仍写事件 | `platform_admin.change_grant` 仅在实际 active 状态变化时写审计与安全事件，CLI 事件 `actor_id=NULL`；迁移 0039 回填 CLI grant/revoke 事件改为空操作人；主库 3 条既有事件已通过 SQL 更正为 `actor_id=NULL`；新增测试覆盖空操作人、重复 grant/revoke 与从未授权 revoke 不写事件；迁移回填断言同步更新 |
| L1 | low | 功能说明第 7 节残留“尚未完成容器部署验收”与 X-04 本地验证矛盾 | 改为本地 X-04 全栈验证已完成，公网/TLS 与完整 B 重签仍未完成 |
| L2 | low | 安全清理安全码缺测试、发布后审核文案缺浏览器断言 | 已补 Worker 安全码测试与 `public-governance-ui.spec.ts` 审核文案断言（28 passed，`.runtime/logs/e2e-public-governance.log`） |

整改后已重建并重启 `bcp-x04-local` 的 API/worker/beat 容器（api/worker/db/redis/web 均 healthy，worker ping OK），主开发栈 8000 后端已重启并健康。复审结论见独立复核报告更新。

## 九、最终回归与文档同步（2026-12-29）

- 项目中心 `catalog.ts` 当前状态同步为平台管理端 1/1、独立复核复审 `APPROVE/0`、X-04 本地生产级收口与公网/TLS/B 历史门禁限制；新增 `x04-local-closure` 批次、`2026-12-29-X04-local-release-closure.md` 与 `2026-12-29-X04-independent-review.md` 证据链接，X-04 主线条目改为 `done`（本地），保留历史批次中的 0/1 当时记录。
- `dashboard.tsx` 总览 gate 与宏观规划文案同步为 2026-12-29 收口状态，角色计数按数据渲染为 9/9，不再显示“平台管理端待主控决策”或 `8/9`。
- `docs/本地体验操作手册.md` 第 5/7/8 节更新为当前公共管理员 `xuannanche@outlook.com` 与受限私有凭据文件，删除体验后撤销公共管理员的旧指令；标题日期改为 2026-12-29。
- 最终回归：`npm run typecheck` 退出 0（`.runtime/logs/web-typecheck-final.log`）；全量前端 Node 472 项（458 通过、0 失败、14 环境跳过，`.runtime/logs/web-tests-final.log`）；项目中心 Node 6/6（`.runtime/logs/project-center-node-20261229.log`）；项目中心两个 E2E 在 9001 隔离预览 8 passed、1 skipped（J/K/N/O/P 源绑定历史门禁跳过）、0 failed（`.runtime/logs/e2e-project-center-final.log`）。主开发 3000 因启动目录未加载独立角色配置，`/dev/creator-roles` 返回 404，按手册约定在 9001 运行；不影响 `/dev/project` 页面与只读资料读取。
