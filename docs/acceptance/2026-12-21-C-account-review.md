# C 包账户/工作区门禁兼容复核与重签（2026-12-21）

## 0. 结论

- 本复核为独立只读审计后的门禁重签；未修改测试、业务代码、`state`、角色计数或既有业务报告；新增/修改文件仅 `docs/acceptance/C-account-gate.json`、本报告与 `.runtime/long-task/round-128/` 下的本轮证据日志/结果。
- **结论：C 包可在原范围（账户、工作区、邀请、访问控制）内按当前源码重新接受，`C-account-gate.json` 已重签为 `decision=accepted`。** 这是兼容复签，不是 C 新增功能验收，不改变角色计数（品牌 0/4、创作者 0/4、平台 0/1），也不代表九角色、六条 U 链或发布验收。
- 触发原因：`apps/web/src/app/dev/project/_server/account-gate.ts` 的 35 项 required artifacts 中仅 **2 项**失配（`apps/api/app/models.py`、`apps/web/src/lib/generated-api.d.ts`），其余 **33 项**当前 SHA-256 与旧 gate 一致。两项均为共享模型注册/生成 API 文件；C 专属的 schemas、policies、security、dependencies、db、auth/workspaces/invitations routes、accounts/workspaces/invitations services、迁移 0027、邀请测试、Web 组件、演示脚本与相关页面均未变化。当前两项新散列也可在 `JK-closure-gate.json` 当前绑定中看到。
- **没有只做“换哈希”处理。** 在按既有脚本同组命令实际重跑当前源码后，C 核心验证全部真实通过：**157 项真实 PostgreSQL API 测试、96 项 Node 测试、6 项真实浏览器测试；失败 0、跳过 0**（2026-12-21，约 6 分 50 秒；日志与 JUnit 见第 2 节）。`readAccountGate` 对当前仓库返回 `true`，`account-gate.test.mjs` 通过。
- **保留的声明**：`scope=accounts`、`policy=team-shared-2026-10-28`、`demoVerified=true`、`productionVerified=true`、`productionScope=development-route-guards-only` 按主控要求原样保留。**本轮未重新运行固定四方 C 演示或临时生产守卫检查**；它们沿用原 C 验收证据，且其 required artifacts 未变化。`c-demo-accounts.spec.ts` 2 项在 round-117 因未启动 C 专用夹具而跳过（日志第 155—156 行），本轮未把它写成新通过。详见第 3 节。
- 最新**完整通过**全量仍是 round-117：890 项中 886 通过、0 失败、4 跳过（23.6 分钟）；C 相关 `invitation-decline` 5 项与 `acceptance-af` 4 项在该全量中通过。当前源码 891 项尝试（round-123）因本地 PostgreSQL 共享内存故障为 843 通过/39 失败/4 跳过/5 未运行，**不作为完整通过证据**；本轮 C 包验证是单独的、当前源码的包级证据，不声称 890/891 全量已重跑通过。

## 1. 触发差异与变更性质

`account-gate.ts` 的 `accountFiles` 为 35 项。逐项重算当前 SHA-256 后，C gate 旧 artifacts 中仅下列两项不同：

| Required artifact | 旧 C gate 散列 | 当前散列 |
|---|---|---|
| `apps/api/app/models.py` | `7978eccf303236528aa4e58ceeafca1d95fcc37d297da3e01a8d410d7fc65826` | `7b08052732c96cc5682ad2bd3a5b29be2413a375416ed69562c096b92a41cbca` |
| `apps/web/src/lib/generated-api.d.ts` | `9fa7469fec15c6000ba137b0e78467dd7b2f5b17fba1cfb8ffe4fed05bd74ae8` | `a37525b5a7eafa4dcf7ad0076d5ca7780e653367d5e7487b3173c14868c03a39` |

- `models.py` 是跨包共享模型注册文件；当前文件包含后续包的模型注册，C 专属模型表定义仍在文件前部，C 的路由/服务/策略/迁移及 required 测试文件未随之变化。`generated-api.d.ts` 是架构生成物，当前仍包含 C 的 auth/workspaces/invitations 端点；这两个当前散列也出现在 `JK-closure-gate.json` 的当前 artifacts 中，说明后续包已在当前共享文件基线上完成各自复核。
- 其余 33 项 required artifacts 均与旧 C gate 一致，包括 C 的 `schemas.py`、`policies.py`、`security.py`、`dependencies.py`、`db.py`、auth/workspaces/invitations routes、accounts/workspaces/invitations services、`0027_invitation_decline.py`、`test_invitation_decline.py`、邀请 Web 组件、前端 lib（生成 API 除外）、C 演示脚本、C 页面/selector 与 `c-demo-accounts.spec.ts`。
- 旧 C gate 的核心证据为 `c-package-verify-4fd11c509098`（2026-11-17，157 PG/96 Node/6 浏览器，0 跳过）；原 C 验收报告另记 `c-package-verify-de6e86056224`（2026-11-16，157 PG/96 Node/6 浏览器、0 跳过；另固定演示 2 条浏览器通过）。本轮把旧核心证据保留在 `compatibility_recheck.previous_core`，并把当前实测结果更新为新的 core。
- **脚本参数限制的如实记录**：先按要求尝试 `pwsh -NoProfile -File ./scripts/verify-c-package.ps1 -WebUrl http://127.0.0.1:3000`，脚本的参数校验正则只接受 `http://127.0.0.1:9xxx`，因此在任何测试开始前以参数校验失败退出 1（日志 `.runtime/long-task/round-128/c-package-verify.log`）。按主控批准，不修改脚本、不在 9xxx 另起 Web，改为直接顺序执行脚本内同一组 API、Node、浏览器命令，使用当前已恢复的 Web `http://127.0.0.1:3000` 与各测试自己的隔离平台 API/真实 PostgreSQL schema。此限制属于验证脚本入口，不是 C 业务测试失败。

## 2. 当前源码 C 包验证结果

所有阶段均使用当前工作树；未改测试或业务代码；无完整 890/891 运行。

| 阶段 | 实际结果 | 证据 |
|---|---|---|
| PostgreSQL API（脚本同列表：5 个文件 + 8 个专项） | **157 passed、0 failed、0 errors、0 skipped**，338.53 秒 | `.runtime/long-task/round-128/c-package-api.log`、`c-package-api.xml` |
| Node（脚本同 8 个文件） | **96 tests、96 pass、0 fail、0 skipped**，约 0.72 秒 | `.runtime/long-task/round-128/c-package-node.log` |
| 真实浏览器（脚本同 2 个 spec、同 grep，Web 3000） | **6 passed、0 failed、0 skipped**，1.1 分钟；含 AF 真实注册/刷新/退出重登、邀请拒绝确认/取消不写/重放、错误邮箱/撤销/接受确认/邀请人失效/注册连续性 | `.runtime/long-task/round-128/c-package-browser.log` |

执行详情与机器可读结果见 `.runtime/long-task/round-128/c-package-verify-result.json`。API JUnit 的 `tests=157 failures=0 errors=0 skipped=0`；Node 日志末尾为 `tests 96 / pass 96 / fail 0 / skipped 0`；浏览器日志为 `6 passed (1.1m)`。浏览器用例使用现有 `platformFixture` 的真实隔离 API，不是路由伪造成功。

**最新全量关系**：

- round-117 完整 890 项：886 通过、0 失败、4 跳过（23.6 分钟）；`acceptance-af` 在日志第 6—9 行通过，`invitation-decline` 5 项在第 436—440 行通过；`c-demo-accounts` 2 项在第 155—156 行跳过（未启动 C 专用演示）。
- round-123 当前源码 891 项尝试运行到 36.1 分钟，因本地 PostgreSQL 共享内存权限故障只得到 843 通过/39 失败/4 跳过/5 未运行；其中 C 的 `acceptance-af` 与 `invitation-decline` 浏览器子集仍通过，但全量失败不能计为完整通过，不能用于宣称当前 891 全量通过。
- 本轮 C 包阶段是当前源码的独立包级验证，不把它说成完整 890/891；最新完整通过全量仍是 round-117。

## 3. 门禁更新、保留声明与边界

`docs/acceptance/C-account-gate.json` 的改动：

- 保留 `schema_version=1`、`package=C`、`scope=accounts`、`policy=team-shared-2026-10-28`、`demoVerified=true`、`productionVerified=true`、`productionScope=development-route-guards-only`；
- `verified_at` 更新为 `2026-12-21T13:32:23.845Z`，`previous_verified_at` 保留 `2026-11-17T00:28:23.164Z`；
- `core` 更新为当前实际结果：`passed/apiVerified/nodeVerified/browserVerified=true`、`apiTests=157`、`apiSkipped=0`、`stage=passed`、`run=c-package-compat-20261221T1331Z`、`checkedUtc=2026-12-21T13:31:22Z`；旧 run `c-package-verify-4fd11c509098` 保存在 `compatibility_recheck.previous_core`；
- 35 项 `artifacts` 全部更新为当前 SHA-256（只有上表两项与旧值不同）；
- 新增 `compatibility_recheck`，记录本报告、日期、变更摘要、两项 updated artifacts、API/Node/浏览器证据路径与本轮分段执行说明；
- 当前 `readAccountGate(process.cwd())` 返回 `true`（`.runtime/long-task/round-128/c-gate-readcheck.log`）；`node --test apps/web/tests/account-gate.test.mjs` 1 项通过（`.runtime/long-task/round-128/c-account-gate-test.log`）。

**保留声明的准确含义**：

- `demoVerified=true` 与原固定四方演示、`productionVerified=true` 与“仅开发路由守卫”的原证据保留为历史验收声明；本轮没有启动 9051/9052 固定演示，也没有重跑临时生产守卫，因此不宣称本轮重新证明了这两项。
- 由于 demo/production 相关 required artifacts（启动/停止/进程脚本、固定 C 页面/selector、`c-demo-accounts.spec.ts` 等）全部未变，且本轮当前源码的 API/Node/浏览器核心 C 验证全通过，本复核将其视为兼容复签中保留的原验收范围，而不是新增 C 功能或角色完成。
- C 仍不是九角色完成，不改变 0/4、0/4、0/1；不表示 U 链关闭、完整容器栈、Docker Hub、生产发布、备份恢复或真实多模态 RAG 完成。

## 4. 可宣称与不可宣称

**可宣称**：

- C 包在原有账户/工作区/邀请/访问控制范围内，可按当前源码重新接受（兼容复签）；C 门禁 required 35 项与当前文件一致。
- 2026-12-21 当前源码 C 包核心验证：157 真实 PostgreSQL API、96 Node、6 真实浏览器，全部通过、0 跳过；当前 C gate 读取成立。
- 旧 C 验收的 35 项范围、四方固定演示声明、生产路由守卫声明与 `team-shared-2026-10-28` policy 仍保留；C 包本轮没有新增/修改测试或业务代码。

**不可宣称**：

- 不宣称 C 新增了业务能力、角色完成、九角色完成、U01—U06 完成或正式发布完成；
- 不宣称当前 890/891 完整 E2E 已重新全量通过（最新完整通过仍是 round-117；round-123 是环境失败，不是通过）；
- 不宣称本轮重新跑了固定 C 演示或生产守卫检查；不把它说成新的 demo/production 验证；
- 不宣称邮箱验证、真实邮件/找回密码/OAuth、公网部署、负载/备份恢复、独立平台管理员首次授权等超出 C 原范围的事项完成；
- 不把本轮 C 包重签当作 `C` 之外任何 gate 的通过依据，也不修改任何其他 gate 或角色计数。

## 5. 关键证据散列与最终结论

| 项目 | 值 |
|---|---|
| `C-account-gate.json`（重签后） | `5c48349706a031efedec510ea0092955af3132ede03e25a51024137ccd8d753f`（99 行） |
| `apps/api/app/models.py` | `7b08052732c96cc5682ad2bd3a5b29be2413a375416ed69562c096b92a41cbca` |
| `apps/web/src/lib/generated-api.d.ts` | `a37525b5a7eafa4dcf7ad0076d5ca7780e653367d5e7487b3173c14868c03a39` |
| API 日志 / JUnit | `c-package-api.log`（1483 字节）/ `c-package-api.xml`（157 tests） |
| Node / 浏览器日志 | `c-package-node.log`（96 pass）/ `c-package-browser.log`（6 passed） |
| 运行结果 JSON | `.runtime/long-task/round-128/c-package-verify-result.json` |

**最终结论：C 包可按原账户/工作区/邀请/访问控制范围在当前源码上兼容复签；`C-account-gate.json` 已更新为 accepted，当前核心 157/96/6 全通过、0 跳过，35 项 artifacts 一致。保留原 demo/production 声明不等同于本轮重跑该两项；不改变角色计数，不宣称完整 890/891 全量、九角色、发布或超出 C 范围的能力完成。**
