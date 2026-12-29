# 本机完整栈与B验收

2026-12-29 本地生产级收口补充：已在 macOS Docker 上以独立项目 `bcp-x04-local`（Compose 文件 `infra/full-stack.compose.yaml`）验证当前源码的生产构建镜像、空卷迁移到 `0039_platform_security_events`、PostgreSQL/Redis/API/Next 生产前端/Celery worker/beat 健康启动、Worker ping、真实浏览器注册与工作区冒烟、本地备份恢复演练、短时合成读取负载与端口/Origin/Cookie/响应头/日志脱敏检查。修复了 API 镜像中非 root 用户读取 0600 源码/配置的权限问题与初始化脚本执行位。该栈仍使用 `ENVIRONMENT=development`、`COOKIE_SECURE=false` 与本地 HTTP，仅绑定 `127.0.0.1:9051/9052`，不是公网部署、TLS 终止或生产容量认证；`B-runtime-gate.json` 仍为 2026-12-18 的历史快照（文件哈希已因 Q5—Q7 与本轮改动失效），本轮不伪造重签。详见 `docs/acceptance/2026-12-29-X04-local-release-closure.md`。

更新日期：2026-11-11（上段为 2026-12-29 补充）。当前已完成代码、锁依赖及本机专项检查；Docker Linux引擎尚未就绪，Windows要求手动重启。以下冷启动、实际Worker及容器浏览器流程为待执行的验收步骤，不是已通过记录。

2026-11-16接续：重启和Docker修复已完成，处理依赖下载、结果后端URL与PNG测试误判后，同一全新Linux栈已完成冷构建、空卷迁移、独立Worker重试恢复、重启持久化及浏览器验收，B已放行。上段为11月11日历史状态；完整结果及失败过程见[最新核查](../acceptance/2026-11-16-B-resume.md)，无需重复重启。本次保留的新栈前端9045、API9046，不复用原9001/9002数据。

## 运行模式

现有9001/9002预览和手工PostgreSQL继续使用原配置，默认`WORKER_ENABLED=false`，保留同步回收兼容行为。新完整栈是独立的`bcp-full-stack` Compose项目，默认前端9041、API9042，冲突时选其他9xxx端口，不使用9001/9002、不终止已有服务。它有独立数据库、Redis和私有媒体卷，不导入原业务或旧角色账号。

完整栈为PostgreSQL17、Redis7、一次性Alembic迁移、FastAPI、Next生产前端、Celery worker及beat。只有本机API/前端端口对主机发布；数据库和Redis不开放主机端口，内部使用独立网络。应用用受限bcp数据库角色，管理员和应用口令分别生成，不共享口令。Next为生产构建，因此开发资料中心/角色快捷登录在这个栈里不可用。

## 安装与启动

Windows使用PowerShell7。Docker Desktop和WSL已经得到用户授权并安装；系统组件变更需用户手动重启，不由脚本自动重启。重启后启动Docker Desktop，确认Linux引擎可用。首次镜像构建需要正常联网；不在应用脚本中安装系统组件或更改系统虚拟化设置。

从仓库根目录运行：

```powershell
./tests/infra-contract.tests.ps1
./scripts/start-full-stack.ps1
# 已建立的独立栈显式恢复，不重新生成口令：
./scripts/start-full-stack.ps1 -Resume
# 停止此独立栈，保留全部数据卷：
./scripts/stop-full-stack.ps1
```

启动脚本从锁文件构建镜像，等待数据库、迁移、API、前端和Worker健康后输出本次实际地址。私有随机口令及所有权记录只放在`.runtime`的受限文件中，不覆盖仓库原`.env`。同名记录/卷或所有权不一致时拒绝接管；失败保留证据和资源，不清空其他环境。停止后要恢复请使用`-Resume`；不要删除私有记录来强行重建。

## 冷环境验收

```powershell
./scripts/verify-full-stack.ps1 -KeepRunning
```

脚本生成全新的`bcp-full-stack-verify-12位随机值`项目，默认拉取并无缓存构建。迁移前检查public表0、Redis键0、媒体文件0；随后走真实注册、工作区、上传与受控读取、后台停止期间的持久回收义务、非root回收失败重试、恢复成功，以及容器重启后的会话/工作区/文件持久化。最后运行真实浏览器注册、商品和图片表单。API读取不能替代浏览器步骤。

成功或失败均保留分阶段结果；未成功不宣称B通过。结果分开登记`coldBuild`、`apiWorkerVerified`、`browserVerified`，不可把`-SkipColdBuild`开发捷径作为冷构建证据。`-KeepRunning`便于实际检查；不带该选项时，仅完全成功的本次一次性验收环境自动回收。失败环境不会自动删除。

网络不可达但本机已有全部基础镜像时，可显式使用 `./scripts/verify-full-stack.ps1 -SkipColdBuild -SkipPull` 尝试离线复验；该模式不拉取基础镜像，不等同冷构建，结果会标记 `skipPull`。2026-12-19 已从可达的 `public.ecr.aws` 官方镜像命名空间导入 linux/amd64 的 `python:3.12-slim-bookworm`（index `sha256:44cf1793...`、amd64 manifest `sha256:1475c4f5...`、config `sha256:f4a31709...`，Python 3.12.16）并以本地标签加载；随后 `./scripts/verify-full-stack.ps1 -SkipPull` 以当前源码完成冷构建并通过空库迁移、Worker 重试恢复、重启持久化与真实浏览器，结果 `passed=true / coldBuild=true / skipPull=true`（项目 `bcp-full-stack-verify-c597654c6d54`）。Docker Hub 本身仍不可达，默认 `--pull` 路径仍会失败，不能据此宣称生产发布。

检查结束可按输出的`recordPath`停止本次验收栈；只有明确标为一次性验收、名称及Docker所有权匹配的记录才能使用`-RemoveVerificationVolumes`移除新建验收卷。正常开发栈停止保留数据。不要把原环境、未知卷或任意用户路径交给清理命令。

浏览器验收需项目锁定的Playwright与浏览器：本机沿用Edge；CI使用安装的Chromium。浏览器测试只接收脚本设置的显式验收项目与9xxx地址，禁止9001/9002、远程地址或含凭据URL；缺少验收环境时不运行，不能将跳过计为通过。

## 后台任务契约

入口`app.worker:celery_app`，任务`bcp.media.cleanup`，队列`bcp.maintenance`。任务只接受整数`limit`，范围1—100，不接受任意文件路径、数据库地址、用户或工作区ID。数据库`MediaCleanup`及原恢复日志保存待完成义务；Redis传触发和有限期任务结果，不代替业务事实。

逻辑删除与回收义务在同一数据库事务提交，之后尝试入队。Redis不可用不会反转已提交的删除；独立beat定期重投触发。Worker使用跳过已锁行的有界批次，只回收已登记文件；重复执行与缺文件可安全重试。任务状态包括PENDING、STARTED、RETRY、SUCCESS、FAILURE；结果保留7天。PENDING也可能是未知或过期ID，不能据此判断一定在队列中。

容器内可使用：

```text
python -m app.worker_cli cleanup --limit 100
python -m app.worker_cli status <任务UUID> --wait 60
```

CLI只输出安全JSON。`QUEUED`表示生产端成功交给broker，不表示已执行；`SUCCESS`表示本批处理成功，`queue_empty`只是查询时快照，不保证之后无新增任务。软/硬限时40/45秒、可见性90秒，失败最多重试3次；耗尽保留FAILURE，未完成的PG义务仍可被后续调度恢复。晚确认和重复投递意味着不能承诺“只执行一次”。

配置包括`WORKER_ENABLED`、`REDIS_URL`（DB0，结果派生DB1）、`CLEANUP_INTERVAL`（1—3600秒，默认60）及现有数据库/私有根目录。生产模式要求Redis密码及原HTTPS安全配置。日志与结果只使用允许的任务事件、UUID、安全错误码和计数，不记录原始异常、路径或凭据。

## 自动检查与边界

`.github/workflows/basic-checks.yml`定义Linux上的锁依赖、浏览器安装、安全静态检查及同一冷环境验证；本轮只写入配置，没有提交或触发远程CI。镜像使用显式主版本/发行版标签，尚未固定不可变digest，首次实测应登记实际镜像ID。

本路径不等于R的公网TLS、容量、备份恢复、真实资金或全业务链验收。B最终结论见[11月16日验收记录](../acceptance/2026-11-16-B-resume.md)。
