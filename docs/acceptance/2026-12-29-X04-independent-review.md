# X-04 独立对抗复核报告（2026-12-29）

## 一、审查范围与方法

- 只读审查，仅新建本报告；未修改产品代码、测试、数据库或服务（未重启、未跑破坏性命令）。
- 读取源码：`security_log.py`、`0039_platform_security_events.py`、`platform_models.py`、`platform_admin.py`、`services/{platform_accounts,public_governance,complaints}.py`、`routes/platform_operations.py`、`platform_operations_schemas.py`、`worker.py`、`config.py`、`services/worker_runtime.py`、`services/worker_cleanup.py`、`db.py`；前端 `platform-operations/{domain.ts,page.tsx,platform-operations.css}`、`public-governance/page.tsx`；测试与相关 spec；契约/说明书/台账/角色基准；`infra/api.Dockerfile`、`infra/full-stack.compose.yaml`、`infra/init-full-stack-db.sh`。
- 日志与产物：`.runtime/logs/{backend-targeted,backend-full,web-tests,web-typecheck,web-prod-build,e2e-platform-accounts,e2e-platform-operations,e2e-public-governance,e2e-roles-platform-admin,architecture-check,architecture-export,architecture-gate,architecture-record,x04-backup,x04-compose-up,x04-api-rebuild}.log`、`npm-audit.json`、`x04-{perf,security,smoke}.json`、`e2e-platform-extra*.log`、`.runtime/backups/` 清单与 tar SHA-256。
- 主库只读 SQL（`brand-content-platform-db-1`/`bcp`）：管理员聚合、目标匹配与成员数、Alembic 版本、安全事件动作/结果/时间/actor-target 关系、表列与约束、`audit_events` 计数；未输出哈希、令牌、密码或其他账号邮箱。`platform-admin-login.json` 仅检查 mode 与 `email` 键是否匹配，未读取或打印秘密值。
- 运行时核对：`docker ps/inspect`（主栈与 `bcp-x04-local`）、`x04-local` 库版本查询。未重跑任何测试/构建；`git diff --check` 退出 0。
- 快照时间 2026-12-29 14:16–14:17 CST。审查期间 `docs/功能说明.md` 于 14:15 补入 2026-12-29 变更记录行、`docs/verification.md` 于 14:13 补入当日条目；本报告以写入前重新 grep 的工作树为准（两处缺陷 M1/M2 仍在）。

## 二、发现列表

### [MEDIUM][CONFIRMED] M1：安全日志清理任务的“安全错误码”未接入 Worker 白名单，实际被改写/丢失
- 位置：`apps/api/app/services/worker_runtime.py:8-10`（`SAFE_ERRORS` 缺少 `security_cleanup_unavailable`、`invalid_security_cleanup_limit`）、`:41-54`；`apps/api/app/worker.py:105`；`apps/api/app/services/security_log.py:28,88`；影响文档 `docs/module-01-contract.md:303`、`docs/功能说明.md:1737`、`docs/acceptance/2026-12-29-X04-local-release-closure.md:47`。
- 失败场景：`bcp.security.cleanup` 失败重试时抛出 `RuntimeError('security_cleanup_unavailable')`，但 `SafeRedisBackend.store_result` 因该码不在 `SAFE_ERRORS` 会存成 `RuntimeError('cleanup_unavailable')`（媒体清理旧码），`SafeWorkerFormatter` 因不匹配会完全省略 `code` 字段；非法 limit 的 `invalid_security_cleanup_limit` 同样被改写/丢失。已用 `.venv/bin/python` 导入确认两个码均不在 `SAFE_ERRORS`；现有测试（`test_worker.py:64-84`、`test_q6_lifecycle.py:164-188`）只断言返回码字符串/旧码，未断言新码进入 `SAFE_ERRORS`。契约与说明书称“失败安全错误码 security_cleanup_unavailable”在真实 Worker 边界不成立。

### [MEDIUM][CONFIRMED] M2：新增表导致既有后端回归测试必然失败（全仓套件未重跑而被遗漏）
- 位置：`apps/api/tests/test_integration.py:255`（`test_migration_roundtrip_and_metadata` 的精确表集合断言未包含 `platform_security_events`）。
- 失败场景：该测试先 `downgrade base` 再 `upgrade head`，必然创建 `platform_security_events`；随后 `set(get_table_names()) == {...}` 与缺少该表的旧集合比较必然失败。未在定向 9 文件中，故 215 项绿色未暴露。结论由代码静态核对（未执行该重测试），但确定成立；违反“未解决缺陷不计完成”与回归可信要求。

### [MEDIUM][CONFIRMED] M3：CLI 授权/撤销的安全事件把目标账号记为“操作人”，且重复/无变化操作仍写事件
- 位置：`apps/api/app/platform_admin.py:32-39`；迁移回填 `apps/api/migrations/versions/0039_platform_security_events.py:39-47`；展示 `apps/web/src/components/platform-operations/page.tsx:41-42`（“操作人编号”）。
- 失败场景：本地命令 `platform_admin.py --grant/--revoke` 以 `user.id`（被授权/撤销的目标本人）作为 security event 的 `actor_id`，前端显示为“操作人编号”，等于宣称目标账号自己完成了授权/撤销；主库现有 3 条事件全部 `actor_id = target_id`、`operation_id IS NULL`。此外 `change_grant` 未判断状态是否实际变化：对已有效管理员重复 `--grant` 会再加一条 `granted`，对未激活/从未授权的已有账号执行 `--revoke` 会写出虚假的 `revoked` 事件（无操作记录，无法区分）。
- 期望：本机 CLI 无登录操作人时记 `actor_id = NULL`（界面已有“未记录操作人”）或在契约中明确约定，并只在状态实际变更时写入事件；迁移回填同步处理，补测试。

### [LOW][CONFIRMED] L1：说明书第 7 节残留“尚未完成容器部署验收”
- 位置：`docs/功能说明.md:164`。与第 71.4 节 X-04 已完成的本地全栈容器验证存在字面冲突；建议限定为“未完成公网/完整 B 重签的容器部署验收”，否则用户说明自相不一致。

### [LOW][CONFIRMED] L2：安全日志前端/Worker 覆盖缺口
- `bcp.security.cleanup` 无类似 `test_q6_lifecycle.py:137-158` 的安全重试错误码契约测试；`public-governance/page.tsx` 新增的“发布后限制/下架即算审核”说明文案无浏览器断言。非阻断，但使上述回归/表述漂移不易被捕获。

## 三、逐项核验结论

### 任务 1：安全日志（主体通过，M1/M3 除外）
- 隐私：主库表实列仅 `id, created_at, actor_id, action, effect, target_id, operation_id`，有 FK `ON DELETE SET NULL` 与 `platform_security_event_kind` CHECK，无原因/正文/提示词/令牌/路径/错误列；API DTO 与前端严格解析均为同 7 字段；后端/前端测试用 `PRIVATE-REASON`、`SECRET` 断言不泄露；错误映射不输出原始异常（`security_log.py:87-88`）。PASS。
- 事务/幂等：`platform_accounts.py:113`、`public_governance.py:128`、`complaints.py:122` 均在 `if not operation` 首次写入分支、同一 session 内 `db.add` 并于 `commit` 前完成；重放返回原 operation 不重复写。失败回滚由 `test_security_event_failure_rolls_back_status_action`（触发器拒绝插入→503、状态/操作/审计/安全事件均无）覆盖。PASS（CLI 路径见 M3）。
- 授权/输入/保留：路由依赖 `PlatformActor`（`require_admin` 校验有效 grant 且未暂停），未登录 401、团队角色 403、撤销/暂停 403 均有测试；`limit` 1–100、`offset>=0`、`action` 枚举 422 有测试；列表按 `created_at >= now-retention` 过滤且单语句快照、排序与空页正确；`run_cleanup` 校验 retention 1–3650/limit 1–100（拒绝 bool/字符串），`FOR UPDATE SKIP LOCKED` 分批物理删除，失败包装 `security_cleanup_unavailable`。PASS（Worker 边界见 M1）。
- 迁移：`down_revision=0038`，建表+索引+CHECK 后从 `audit_events` 回填五类（仅 UUID 形态，join 操作表推导 effect）；主库版本 `0039_platform_security_events`，存活表列/约束与模型一致；测试覆盖回填、有数据降级抛 `Preserve platform security events before downgrade`、清空后往返。PASS。
- 前端：`parseSecurity` 校验恰好 3 顶层/7 行字段、UUID、动作-结果一致、筛选一致与上限；store 切换视图清旧数据、权限拒绝清空、迟到响应按 epoch/generation 丢弃、错误不含原始报文；E2E 通过。PASS。

### 任务 2：审核语义与公开管理员（通过）
- 审核语义：代码无发布前审批路径/接口，公开内容仍由授权工作区按原流程发布；平台通过 `restrict/restore` 与投诉办理审核，恢复不自动重新发布（既有治理规则未改）。公开治理页顶部说明、契约补充段、说明书 39/71.2 一致。PASS。
- 主库只读 SQL：`platform_administrators` 活跃记录 1 条、其中匹配 `xuannanche@outlook.com` 1 条、活跃非目标 0 条；总记录 2、非活跃 1；目标账号工作区成员数 0；Alembic `0039_platform_security_events`；安全事件共 3 条（2 grant、1 revoke；时间 2026-12-24T07:21:07Z 与 2026-12-29T05:46:39Z；均 `actor_id=target_id`、`operation_id NULL`）。旧管理员确认为非活跃且非目标（未打印邮箱；仅聚合校验，见限制）。PASS。
- 私有文件 `apps/web/.private/platform-admin-login.json`：mode 600（目录 700），JSON 键为 `email` 与密码键，`email` 键值匹配 `xuannanche@outlook.com`；未读取/记录密码。`.runtime/x04-local.env` mode 600 且被 gitignore。PASS。
- 运行容器：`bcp-x04-local` api/web/worker/beat/db/redis healthy；api/web user 10001:10001 / node，`no-new-privileges:true`；仅 9051/9052 绑定 127.0.0.1；`migrate` 退出码 0；x04-local 库版本 `0039_platform_security_events`。PASS。

### 任务 3：X-04 证据一致性（基本一致，见 M1/M2/L1）
- `backend-targeted.log` 审查开始仍在运行（约 04:36），已完成 `215 passed, 3 warnings in 282.49s`，与 `docs/verification.md` 2026-12-29 条及台账一致；`verification.md` 条目在 14:13 已落盘。定向 9 文件不含 `test_integration.py`，故 M2 未被发现。
- `web-tests.log` 472/458 通过/0 失败/14 跳过；typecheck 退出 0；`web-prod-build.log` 59 条路由、私有文件与开发文档违规 0；`npm-audit.json` 0 漏洞；`infra/init-full-stack-db.sh` 755；`api.Dockerfile` 新增 `chmod -R a+rX /app/apps/api`。
- E2E 日志：platform-operations 1 passed、platform-accounts-ui 25 passed、public-governance-ui 28 passed、roles-platform-admin 1 passed，与台账一致；早期 `e2e-platform-extra*.log` 的失败已被后续日志替代，台账未引用旧失败。
- `x04-perf.json`（240/0 错误、786.74/476.53/600.74 rps、p95 33.52/44.07/31.93 ms）、`x04-security.json`（401/403/404、Cookie 属性、nosniff/no-referrer、74 行日志 0 命中、db_volume 12 MB|88|0039、容器安全项与限制）、`x04-smoke.json`（注册/建工作区/概览、未登录无安全日志、/dev/project 404）与台账数字逐项一致。容器限制（development、COOKIE_SECURE=false、无 CSP/HSTS/XFO/Permissions-Policy、server: uvicorn、rootfs 非只读、无 cap_drop、db/redis 无 no-new-privileges、B 门禁哈希失效、无全仓后端、无公网部署/浸泡/故障注入/pip-audit）均如实记录；B 门禁当前哈希核对仍有 5 个绑定文件变化（补充确认 `main.py`、`worker_runtime.py` 也变，台账“等”表述可接受）。
- 备份：`pre-0039-20261229-135644.dump` 2,832,210 字节、`bcp.dump` 3,261,691 字节；`x04-backup.log` 记 4,149 restore entries、88 表 7,640 行、版本/安全事件数一致、临时恢复库已删；`catalog-media.tar.gz` 实测 SHA-256 `7b1b2624…85110` 与台账一致（逐文件 SHA 清单与原文件无法在本轮重验，见限制）。
- 架构导出与 A 门禁：日志计数 291/289/977/243/50/87、sourceHash `4e482c0e…5f3`；`A-design-gate.json` 制品哈希逐文件重算全部匹配；B 门禁未重签属实。

### 任务 4：角色计数建议（DENY）
- 矩阵与 §4 核对：平台管理员矩阵行（登录落点/默认首页、本人账户资料、平台账户状态与举报、公开内容审核=发布后限制/恢复、运行异常与安全日志、团队私有数据拒绝）均有后端真实 PostgreSQL 测试、真实隔离 API/浏览器 E2E 或既有 X-03 证据支撑；本轮首次公共授权、审核语义与安全日志三项原暂缓决策均已有代码与文档实现；`roles-platform-admin.spec.ts`、`platform-accounts.spec.ts`、`public-governance.spec.ts`、`complaints.spec.ts`、`platform-operations.spec.ts`、`test_platform_*`/`test_public_governance.py`/`test_complaints.py`/`test_worker.py` 覆盖主要正常/越权/冲突/重放路径。核心功能与隔离证据总体成立。
- 但按“仅完全核验的证据计数、未解决阻断缺陷不计完成”的保守口径，以下缺口需修复后才能上调：
  1. M2：现有后端测试 `test_integration.py:255` 必失败，关闭前后端回归并非全绿（且因未重跑全仓套件未被台账披露）。
  2. M1：安全日志保留/清理所宣称的 `security_cleanup_unavailable` 安全错误码在真实 Worker 结果/日志边界被改写/丢失，说明书/契约与实现不一致，需补 `SAFE_ERRORS` 与对应测试。
  3. M3：安全日志 CLI 授权/撤销事件操作人归属错误与无变化重复写事件（主库 3 条事件均如此），审计数据准确性缺口，需修正写入/回填语义并补测试。
- 修复并重跑相关后端回归后，可由主控依复核结论把 `docs/角色权限与进度.md` §5/顶部计数同步为 `平台管理端-角色（1/1）`；本轮不代为改计数。

## 四、限制

- 未重跑测试/构建/浏览器；M2 为静态确定结论未实跑；M1 以导入 `SAFE_ERRORS` 与源码核对确认。未验证主库非活跃管理员行对应的具体旧账号身份（只验证其为唯一非目标非活跃行，未打印其邮箱/姓名）。
- 未独立重放容器日志脱敏扫描、数据库/Redis 口令独立性、媒体恢复逐文件 SHA 清单（仅核对归档 SHA 与条目数 315，含目录/元数据，未确认 312 文件口径）；以落盘产物/日志为准。
- 未做长时间/并发写入性能、故障注入或第三方渗透；未做公网/TLS 验证。工作树在审查期间仍有文档更新，结论针对 14:17 CST 前核查的代码状态。

## 五、首轮最终结论（整改前）

COUNT_UPGRADE: DENY
BLOCKERS: 3

## 六、复审记录（整改后，2026-12-29 14:19 CST 后）

只读核验整改工作树、测试日志、运行容器与主库；未修改产品代码、测试或数据库，未重启服务。

- **M1 已修复**：`apps/api/app/services/worker_runtime.py:8-11` 的 `SAFE_ERRORS` 已加入 `security_cleanup_unavailable` 与 `invalid_security_cleanup_limit`（`.venv/bin/python` 导入核对均为 `True`）；`apps/api/tests/test_worker.py` 新增 `test_security_cleanup_safe_errors_are_preserved_and_redacted`，断言两种码经 `SafeRedisBackend.store_result` 保留且不存 traceback、未知错误映射为 `cleanup_unavailable`，`SafeWorkerFormatter` 保留安全码并屏蔽未知码与原始异常文字；测试同时覆盖安全清理任务软/硬超时、重试、参数校验与 beat/route 契约。`.runtime/logs/backend-review-fixes.log` 实测 `92 passed, 2 warnings in 77.10s`，文件 mtime 14:19:44。
- **M2 已修复**：`apps/api/tests/test_integration.py:255` 的 head 精确表集合已加入 `platform_security_events`；上述 92 项日志命令包含 `tests/test_integration.py::test_migration_roundtrip_and_metadata` 且通过，不再必然失败。
- **M3 已修复**：`apps/api/app/platform_admin.py:32-44` 以 `changed` 判定实际状态变化，仅在 grant 新建/激活状态或 revoke 停用状态时于同一事务写 `audit(db, None, ...)` 与 `security_log.record(db, None, ...)` 后提交；无变化/重复调用不写任何记录；返回值取自实际 `row.active`。`AuditEvent.actor_id` 可为空且 `audit()` 接受 `None`，兼容。迁移 `0039_platform_security_events.py:39-47` 的 CLI grant/revoke 回填固定 `actor_id=NULL`、`operation_id=NULL`。新增测试 `test_cli_grant_events_have_no_target_as_actor_and_skip_noops` 覆盖首次授权、重复授权、从未授权撤销、授权后撤销与重复撤销；`test_read_and_status_preserve_all_unrelated_rows` 补安全事件字段断言。主库只读查询：3 条事件全部 `actor_id IS NULL`、`target_id IS NOT NULL`、`operation_id IS NULL`、`actor_id = target_id` 计数为空；Alembic 仍为 `0039_platform_security_events`；`actor_id` 未再归咎目标账号。
- **L1 已修复**：`docs/功能说明.md:164` 已改为“本机完整栈容器已完成 X-04 本地生产级验证（见第71节），但尚未完成公网/TLS 部署或完整 B 运行门禁重签”；全文检索旧句“尚未完成容器部署验收”及“首次授权待确认/首次日常环境”等旧措辞为 0 处；第 38/39/41/42 节与顶部摘要已同步首次授权与投诉/安全日志入口。
- **L2 已修复**：Worker 安全码/清理契约测试已新增；`tests/e2e/public-governance-ui.spec.ts` 增加“发布后限制或下架即视为审核”可见性断言，并将未知结果重试按钮定位收紧到确认弹窗；`.runtime/logs/e2e-public-governance.log` 实测 `28 passed (18.5s)`，mtime 14:18:47。
- **回归与运行时核验**：复审 diff 未见新引入缺陷；`git diff --check` 退出 0。`docker ps` 显示 `bcp-x04-local` 的 api/worker/beat/web/db/redis 均运行且 healthy/running；主库安全事件/版本保持上述状态。首轮限制仍成立（未重跑全仓后端套件/前端构建/E2E，未做公网/TLS、浸泡/故障注入/渗透测试；B 门禁仍为历史快照），不因此扩大完成声明。

## 七、复审最终结论

原 M1/M2/M3 阻断项与 L1/L2 均已独立核验整改且相关定向回归、E2E 与主库事件一致，无剩余阻断项。按 `docs/角色权限与进度.md` §4 与保守计数口径，可将 `平台管理端-角色` 由 0/1 上调为 **1/1**（分母不变；仅代表本地 X-04 平台管理端角色核验，不代表公网部署或完整 B 门禁重签）；计数文档由主控同步。

COUNT_UPGRADE: APPROVE
BLOCKERS: 0
