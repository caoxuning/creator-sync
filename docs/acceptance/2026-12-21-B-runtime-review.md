# B 包运行门禁独立复核与重签（2026-12-21）

## 0. 复核结论

- **结论：B 包可按当前源码重新接受（B 运行门禁重签为 `accepted`）。** 依据是当前源码的完整栈冷构建单次验证项目 `bcp-full-stack-verify-c597654c6d54`：`passed=true`、`coldBuild=true`、`skipPull=true`、`apiWorkerVerified=true`、`browserVerified=true`、`stage=passed`，空库/空卷/空媒体证明成立，真实浏览器用例通过；`foundation-gate.ts` 的 19 项 required artifacts 与 c597 构建时一致，当前 SHA-256 全部核对通过。
- 本次重签**不等于**生产公网发布、Docker Hub 恢复、默认联网 `--pull` 冷构建通过、备份恢复/性能容量、九角色或业务链完成。B 的既有范围与限制继续保留，详见第 5 节。
- 复核方式：静态核对 c597 保留证据、当前 19 项 artifact 哈希、源码变更时间与 `foundation-gate.ts` 读取结果；未修改测试/业务代码/state/A 门禁/其他门禁，未重跑完整 890/891 或完整栈。复核时 Docker daemon 未运行，未重新 inspect 镜像/容器或重新探测 Docker Hub；结论仅基于保留证据与当前文件，限制见第 5 节。
- 变更文件：仅 `docs/acceptance/B-runtime-gate.json`（重签）与本报告；日志写 `.runtime/long-task/round-128/`。未改 `docs/verification.md`、`state.json`、A 门禁、其他包门禁。

## 1. c597 完整栈冷构建证据核对

### 1.1 结果与命令

| 项 | 证据 |
|---|---|
| 项目 | `bcp-full-stack-verify-c597654c6d54`（符合 `^bcp-full-stack-verify-[a-f0-9]{12}$`） |
| 执行命令 | `pwsh -NoProfile -File ./scripts/verify-full-stack.ps1 -SkipPull`（默认 `ColdBuild` 生效，即 `build --no-cache` 且不 `--pull`） |
| 结果 JSON | `.runtime/bcp-full-stack-verify-c597654c6d54.result.json`：`passed=true`、`stage=passed`、`coldBuild=true`、`skipPull=true`、`apiWorkerVerified=true`、`browserVerified=true`、`checkedUtc=2026-12-18T17:37:32.7284286Z` |
| 验证日志 | `.runtime/long-task/round-126/full-stack-cold-verify.log`：首行 `Building isolated full stack without pulling base images (local images/cache only).`；结果字段 `coldBuild: True`、`skipPull: True`、`passed: True`、`apiWorkerVerified: True`、`browserVerified: True`；`Owned verification stack and disposable volumes removed; private record retained.` |
| 退出码 | `docs/verification.md` 2026-12-19 条目与本轮前置记录 `.runtime/solve-docker/README.md` 均记录退出码 **0**；结果 JSON 的 `passed=true`/`stage=passed` 与之—致。原始 round-126 日志未单独打印退出码行，本报告不把该记录写成原始退出码捕获。 |
| 非冷补充 | `.runtime/bcp-full-stack-verify-b618e567270e.result.json`：`passed=true`、`coldBuild=false`、`skipPull=true`、`apiWorkerVerified=true`、`browserVerified=true`（仅作补充，不替代 c597 的冷构建证据） |

### 1.2 空库/空卷/空媒体证明

- `.runtime/bcp-full-stack-verify-c597654c6d54.empty.json`：`{"databaseTables":0,"redisKeys":0,"mediaFiles":0,"beforeMigrations":true}`（mtime `2026-12-18T17:36:40Z`，早于结果时间 `17:37:32Z`）。
- 对应 `start-full-stack.ps1` 的 `-Verification` 流程在迁移前检查 PostgreSQL public 表数、Redis dbsize、媒体文件数均为 0，并写入该证明；随后才执行迁移、启动完整服务和验证。
- 与旧 B 门禁 `empty` 字段要求一致；新门禁 `empty` 直接取自该证明，未改写。

### 1.3 API/Worker/重启/浏览器验证

- c597 验证日志显示 stage 为 `passed`，`apiWorkerVerified=true`、`browserVerified=true`；结果 JSON 同。
- 真实浏览器日志 `.runtime/bcp-full-stack-verify-c597654c6d54-browser.log`：`tests/e2e/full-stack-foundation.spec.ts:8:5` **1 passed（5.3s，用例 4.1s）**，覆盖真实账号、工作区、品牌、图片上传与回读等 B 浏览器流程。
- 验证脚本 c597 期间执行了完整栈验证：独立 PG/Redis/API/worker/beat/web 启动、空卷迁移、API/媒体读写、worker/beat 离线时持久回收记录、只读目录触发 RETRY 后恢复 SUCCESS 并清零待回收与文件、DB/Redis/API/worker/beat/web 重启后会话/工作区/媒体持久化；验收后清理验收容器与一次性卷，只保留私有记录与证据文件。上述流程代码位于 `scripts/verify-full-stack.ps1`（当前哈希见第 2 节），c597 日志确认执行到 `passed`。

### 1.4 离线基础镜像来源（Docker Hub 不可达）

- 阻塞事实：Docker Hub `registry-1.docker.io` 连接被重置/超时、`auth.docker.io` 超时；默认 `--pull` 路径不可用（round-118 冷构建失败、退出 1，见 `docs/verification.md` 2026-12-19 条目）。
- 处置：`.runtime/solve-docker/import_python_base.py` 从宿主机可达的 `public.ecr.aws` 官方 Docker 命名空间（`docker/library/python`）获取 `python:3.12-slim-bookworm` linux/amd64，校验 OCI index、amd64 manifest、config、逐层压缩/解压 digest 后生成 `docker load` tar，导入本地标签 `python:3.12-slim-bookworm`（Python 3.12.16）。
- 校验值（`.runtime/solve-docker/import_python_base.log`、`.runtime/solve-docker/README.md`）：
  - 官方 OCI index：`sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64`
  - linux/amd64 manifest：`sha256:1475c4f5b6bcb7d35e57661d6f5d7429ec4041275633c15f2b49350ac898276d`
  - config：`sha256:f4a31709c79ea38eafccf1234211e87d36625b5f9752d3df28319b43b48c0f23`
  - 本地 `docker load` tar：`.runtime/docker-images/python-3.12-slim-bookworm-linux-amd64-docker.tar`，SHA-256 `2c383fbb956ece6ab37b7dca45830c950bf9aca7d6cf4add1dcefbea01d28512`（源 tar `…-linux-amd64.tar` SHA-256 `dbd9be592c39ff8267e54be20f23267a6edd6bf4cb126e2ea3d3df1ee376a399`）
  - 未改 Dockerfile，未用旧 verify 镜像替代当前源码。
- 边界：这是离线导入官方 digest 对应的基础镜像后完成的冷构建；Docker Hub 网络本身未修复，`--pull` 默认路径未验证；Dockerfile 仍引用可变 tag `python:3.12-slim-bookworm` 而非 digest，重拉标签时存在版本漂移风险。

## 2. 当前源码 required artifacts 核对

`apps/web/src/app/dev/project/_server/foundation-gate.ts` 的 `foundationFiles` 共 **19** 项；当前门禁旧 `artifacts` 也有 19 项。复核脚本按 `foundationFiles` 顺序逐项计算当前工作树 SHA-256，并检查每项 mtime 是否晚于 c597 构建开始 `2026-12-18T17:33:47Z`：**19 项全部早于 c597 且此后未改**。

### 2.1 与旧门禁的差异（5 项变更）

| 路径 | 旧门禁 SHA-256 | 当前 SHA-256 |
|---|---|---|
| `package-lock.json` | `1625549e10b3394af64d459628749ef050a3303da9cb96386510378d450c6a21` | `03b7ab28b125c3c7cdc81d4273044701560c0b02d3f99a1babd5c05d8adc20d5` |
| `apps/api/requirements.lock` | `ceb458103804dae2c2cf2ea4a4ac341d4610575355d264e527a1de2e13098f9f` | `af76f21e46931b0bf9c632b467915543170467d22e0d740fcab64e03af5a681f` |
| `apps/api/app/main.py` | `77b5ae60dc5393b642613ce83732f21315117c7ffd6562f1200229a0cceec428` | `73f15de2b17f0d27f874959bde96caf5a9c0a16decfbe8d5ac8a4ec49eef3648` |
| `scripts/start-full-stack.ps1` | `2144e984c3d9523210cb78c96e4784c16e4c339a2655140eb17727f2e9be63fc` | `e2ecef3e017c5b50a97711c11bd5cc6115a6f12c1abe17e0c9dd6c0a041afb6f` |
| `scripts/verify-full-stack.ps1` | `2a1d73d609261484a8873e41c680dde2d36c2e0583cd70a3ea288f04312613a1` | `f95e208835634160ca453ce3b5e304fc211d9adb82d40fb130e7d351e61faa5f` |

- 这 5 项 mtime 分别为 2026-12-16T18:30:59Z、2026-12-16T15:19:27Z、2026-12-16T15:19:27Z、2026-12-18T16:24:09Z、2026-12-18T16:24:08Z，均早于 c597（17:33:47Z）。其中两份全栈脚本为 task-31 的 `-SkipPull` 透传版本（c597 日志首行与 `skipPull=true` 证明实际使用了该版本）。
- 其余 **14 项**与旧门禁哈希相同（见 `B-runtime-gate.json` 与 `.runtime/long-task/round-128/B-runtime-hashes.log`）。

### 2.2 当前 19 项完整 SHA-256（即新门禁 artifacts）

| 路径 | 当前 SHA-256 |
|---|---|
| `package-lock.json` | `03b7ab28b125c3c7cdc81d4273044701560c0b02d3f99a1babd5c05d8adc20d5` |
| `apps/api/requirements.lock` | `af76f21e46931b0bf9c632b467915543170467d22e0d740fcab64e03af5a681f` |
| `apps/api/app/worker.py` | `d5fde6da03b96646e198cf38f11bb09fada2016bf0fd3ae46601f2852ebc97e5` |
| `apps/api/app/worker_cli.py` | `b43fdceafef7b6ad8a48de9935c2dead3869424b495b9a45eefc31e99d63d7a6` |
| `apps/api/app/services/worker_cleanup.py` | `9a82f7c32e86b8cb505e4e211f93b32d708b9a8bb60aa23dd2f5200cc30d622a` |
| `apps/api/app/services/worker_runtime.py` | `70485b63e477b1ad9d97ed8d099fd8552f358d6fdb005b9a177192df2b6ad621` |
| `apps/api/app/config.py` | `f9e4767ae9d938b00363f4d2cd13d6ba9a5db0cd38fc153b2a7e777d359f0011` |
| `apps/api/app/main.py` | `73f15de2b17f0d27f874959bde96caf5a9c0a16decfbe8d5ac8a4ec49eef3648` |
| `apps/api/app/routes/catalog.py` | `9ed84e599be55e552d7c345d2ace6264c73e0ecdb92c6de7f723889e420a8cc9` |
| `apps/api/app/services/catalog_media.py` | `c5d35772e52242a39bb9b9934116399e6d5396806e22189a4424cfdd90873d5c` |
| `infra/api.Dockerfile` | `dff1ce451b69cdb72177672db3d51c645058a07179cb4d6b844b48caf3049aa0` |
| `infra/web.Dockerfile` | `1921cb37188c45577c65a3109569dbde979099efe5eced3ad5974a39e65c9f3c` |
| `infra/full-stack.compose.yaml` | `7e7869efcda823c95061869c0a15b09408bb5a67a604705b068d51607ba090d7` |
| `infra/init-full-stack-db.sh` | `101b3f557f64c67dc088b7a885237c771fe3e63386f5de99c314d358fab516c7` |
| `.dockerignore` | `0c3ac98f07301086cb63d9d3d95c592f7d1dafd3ba061e3108d87de0213cb7ec` |
| `tests/infra-common.ps1` | `3e65d0fd97c719f1b1a2915e0551c551faf8915842545611817515c3208f7eb5` |
| `scripts/start-full-stack.ps1` | `e2ecef3e017c5b50a97711c11bd5cc6115a6f12c1abe17e0c9dd6c0a041afb6f` |
| `scripts/verify-full-stack.ps1` | `f95e208835634160ca453ce3b5e304fc211d9adb82d40fb130e7d351e61faa5f` |
| `tests/e2e/full-stack-foundation.spec.ts` | `c8f6fd632a941a68d5f2660d8a1d981bb5e82a2756ff6f52064c97d819796f6f` |

### 2.3 c597 后的非 B 文件变更

- 对 B 构建/运行相关路径（`apps/api/app`、`apps/api/migrations`、`apps/web/src`、`apps/web/public`、`apps/web/package.json`、`package.json`、`package-lock.json`、`infra`、`scripts`、`tests/e2e/full-stack-foundation.spec.ts`；排除 `node_modules/.next/__pycache__/docs/.runtime`）扫描：c597 构建开始后仅 **`apps/web/src/app/dev/project/_server/catalog.ts`** 变更（mtime `2026-12-18T17:39:05Z`，dev-only 项目中心 catalog 同步；见 `.runtime/long-task/round-128/B-runtime-source-scan.log`）。该文件不在 `foundationFiles` 清单，是开发态 `/dev/project` 文档目录数据；完整栈验证中的 web 以生产模式运行（`/dev/project` 在生产为 404），B 浏览器用例不依赖它。
- 因此 B 的 19 项 required artifacts 与 c597 构建输入一致；若要求“全仓逐字节一致”，c597 的 web 构建上下文与当前工作树在 dev-only `catalog.ts` 上不同，但这不影响 B 范围。该事实已写入门禁 `limitations`。

## 3. 门禁变更与验证

- 更新 `docs/acceptance/B-runtime-gate.json`：
  - `verified_at` 改为 c597 完成时间 `2026-12-18T17:37:32.7284286Z`；新增 `reviewed_at=2026-12-21T13:22:50.950Z`、`report` 指向本报告。
  - `project` 改为 `bcp-full-stack-verify-c597654c6d54`。
  - `checks` 保留 `passed/coldBuild/apiWorkerVerified/browserVerified` 均为 `true`，并新增 `skipPull: true`。
  - `empty` 取自 c597 `.empty.json`（四项）。
  - `artifacts` 替换为第 2.2 节 19 项当前 SHA-256。
  - 新增 `evidence`（结果/空证明/浏览器日志/验证日志/命令/退出码来源）、`baseImage`（离线导入、官方 digest、tar hash、`dockerHubReachable=false`、`defaultPullPathVerified=false`、`tagPinnedByDigest=false`）、`limitations`（5 条边界）。
  - `foundation-gate.ts` 实际读取结果：重签前 `readFoundationGate=false`（旧 gate 与 5 项哈希不匹配）；重签后 **`readFoundationGate=true`**。
- 只读/静态验证：
  - `node --test tests/foundation-gate.test.mjs tests/project-center-server.test.mjs`：**6 passed / 0 failed**（`.runtime/long-task/round-128/B-runtime-unit.log`）。
  - `projectData()` 读取：B 路线图状态由 `partial` 变为 **`verified`**、remaining 为空；六链/角色/其他门禁未改（`.runtime/long-task/round-128/B-runtime-project-center-check.log`）。
  - 未运行完整 890/891；未运行完整栈；未改测试或业务代码；未改 state/docs/A 门禁/其他包门禁。`docs/verification.md`、`state.json` 的 B 状态如需同步，由主控另行处理。

## 4. 范围与可宣称事项

- **可宣称**：在 2026-12-19 c597 验证所用当前源码（B 19 项 required artifacts 未变）上，B 完整容器运行栈完成一次 `--no-cache`、`-SkipPull` 冷构建验收：空库/空 Redis/空媒体迁移前证明、7 服务启动与健康、API/媒体读写、worker/beat 离线持久回收记录、只读目录 RETRY 后恢复 SUCCESS 并清理、重启持久化、真实浏览器流程均通过；验收容器与一次性卷已清理。
- **不可宣称**：
  - 不是生产发布、公网部署、TLS/域名、备份恢复、性能容量或安全渗透验收。
  - 不是 Docker Hub 恢复或默认联网 `--pull` 冷构建通过；c597 使用离线导入的官方基础镜像。
  - 不是九角色完成、U01—U06 新的无限定全链 `verified` 或业务链完成（六链仅按既有范围限定关闭）。
  - 不是实时健康监控；门禁是日期限定的运行验收快照，19 项 artifact 任一变化将按 `foundation-gate.ts` 规则失效回退。

## 5. 限制、残余风险与未完成项

1. **离线基础镜像与 `--pull` 路径**：Docker Hub 仍不可达；默认 `--pull` 冷构建未验证；`-SkipPull` 下的“冷构建”是 `--no-cache` 项目构建 + 本地/离线基础镜像，不是在线拉取基础镜像。Dockerfile 仍用可变 tag `python:3.12-slim-bookworm`，未用 digest 锁定；来源依赖 `public.ecr.aws` 导入记录与 tar 哈希，重拉标签时存在版本漂移风险。
2. **复核时 Docker daemon 未运行**：本次未重新 inspect c597 镜像/容器、未重新探测 Docker Hub；c597 验收栈已按记录清理，复核依赖保留的 result/empty/browser/verify 日志、导入日志与当前哈希。若需镜像/容器级再核验，可在 Docker 恢复后做只读检查或重跑完整栈（需主控安排，避免与 891 全量/其他包并发抢环境）。
3. **退出码来源**：`verifyExitCode=0` 来自 `docs/verification.md` 与 `.runtime/solve-docker/README.md` 的主控记录，原始 round-126 日志未单独打印退出码行；原始结果 JSON 的 `passed=true`、`stage=passed` 是直接证据。未把未捕获的退出码伪装成日志原文。
4. **c597 后非 B 文件**：仅 dev-only `apps/web/src/app/dev/project/_server/catalog.ts` 变更（不在 B required artifacts）；B 范围结论不变；若要求全仓逐字节绑定，需另行说明/复验。
5. **完整 E2E 基线**：最新完整通过全量仍为旧源码 round-117 890 项（886 通过/0 失败/4 跳过）；当前源码 891 项全量在 round-123 因本地 PostgreSQL 共享内存权限失败（843 通过/39 失败/4 跳过/5 未运行），属环境问题，不是 B 断言；本次未修复/未重跑。B 重签不替代 891 全量通过。
6. **旧门禁与旧项目**：旧 `B-runtime-gate.json` 绑定 `bcp-full-stack-verify-01e4e05cac57`（2026-11-16）；本轮以 c597 当前源码冷构建替换，不再沿用旧项目作为当前绑定。历史项目与 B-resume 记录继续保留在文档中。

## 6. 建议（未执行）

1. Docker Hub/授权镜像源恢复后，补一次默认 `--pull` 冷构建（`pwsh -NoProfile -File ./scripts/verify-full-stack.ps1`）以验证默认联网路径；若仍走离线，至少将基础镜像 digest 固化或记录镜像 tar 校验，降低 tag 漂移风险。
2. 主控将本报告与 `docs/verification.md`、`state.json`、项目中心 B 状态同步；本次按任务约束未改这些文件。
3. 修复本地 PostgreSQL 共享内存/实例后复跑当前源码 891 项全量；B 运行门禁与业务链全量证据分别维护。
4. 如需更严格“全仓当前源码”绑定，可对 c597 后的 dev-only `catalog.ts` 做说明或在下一轮完整栈验收中重新构建；B required artifacts 当前 19 项已全部绑定。

## 7. 证据文件清单

- 结果：`.runtime/bcp-full-stack-verify-c597654c6d54.result.json`
- 空证明：`.runtime/bcp-full-stack-verify-c597654c6d54.empty.json`
- 浏览器日志：`.runtime/bcp-full-stack-verify-c597654c6d54-browser.log`
- 验证输出：`.runtime/long-task/round-126/full-stack-cold-verify.log`
- 离线导入：`.runtime/solve-docker/import_python_base.log`、`.runtime/solve-docker/README.md`、`.runtime/docker-images/python-3.12-slim-bookworm-linux-amd64-docker.tar`
- 本轮日志：`.runtime/long-task/round-128/B-runtime-evidence.log`、`B-runtime-hashes.log`、`B-runtime-source-scan.log`、`B-runtime-resign.log`、`B-runtime-unit.log`、`B-runtime-project-center-check.log`
- 门禁：`docs/acceptance/B-runtime-gate.json`
