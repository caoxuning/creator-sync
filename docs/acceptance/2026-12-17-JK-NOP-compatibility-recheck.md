# J/K/N/O/P 证书兼容复验与显式重签（2026-12-17）

## 结论与范围

J/K/N/O/P 的证书因测试基础设施、测试用例和 `requirements.lock` 编码字节变化而回到 partial。2026-12-17 按原业务范围重跑相关 PostgreSQL、真实浏览器、前端 Node 与依赖检查，全部通过后显式更新受影响证书的散列。此次是兼容性复签，不是新增业务功能验收，也不改变六链、九角色、发布或安全结论。

生产源码未变；J/K/N/O/P 原业务独立复核结论保留。本轮未重新进行独立人工评审，也没有把测试基础设施变化表述为新的业务行为。

## 证书差异与依据

| 包 | 变化的证书产物 | 变化性质 |
|---|---|---|
| J | `apps/api/tests/conftest.py`、`apps/api/tests/test_detail_pages.py`、`tests/e2e/block-generation-ui.spec.ts`、`tests/e2e/acceptance-j-20261117.spec.ts` | 测试基础设施、迁移测试适配、J 日志目录准备与迟到响应时序等待；J 业务源码未变 |
| K | `apps/api/tests/conftest.py`、`apps/api/requirements.lock` | 测试基础设施；当前锁与原始验收文件逐行相同，仅 CRLF→LF 导致散列变化，已另核对锁版本、安装环境、审计和完整栈构建 |
| N/O/P | `apps/api/tests/conftest.py` | 同一测试基础设施修复；各包业务源码和浏览器用例未改变 |

`requirements.lock` 当前 56 个锁定版本全部与当前已安装环境一致；`pip check` 无破损；`pip-audit -r apps/api/requirements.lock` 未发现已知漏洞；当前锁已用于本轮独立完整栈冷构建与验收。原始验收文件的散列保留为历史事实，不能伪造回 CRLF；本次以内容一致和兼容复验结论接受 LF 规范化后的当前文件。

## 复验证据

后端使用真实 PostgreSQL 随机隔离 schema，不以 SQLite 或内存库替代：

| 批次 | 结果 | 日志 |
|---|---|---|
| J/K 父级整合 | 109 通过、0 失败/跳过，319.36 秒 | `.runtime/long-task/round-018/gate-reverify-jk-parent.log` |
| 音轨修复后视频 | 21 通过、0 失败/跳过，43.33 秒 | `.runtime/long-task/round-018/gate-reverify-jk-video.log` |
| J 详情页套件 | 40 通过、0 失败，110.62 秒 | `.runtime/long-task/round-018/gate-reverify-j-detail-pages.log` |
| N 成果复用 | 60 通过、0 失败/跳过，173.11 秒 | `.runtime/long-task/round-018/gate-reverify-n.log` |
| O 消息通知 | 79 通过、1 跳过、0 失败，207.85 秒 | `.runtime/long-task/round-018/gate-reverify-o.log` |
| P 经营统计 | 44 通过、0 失败/跳过，82.03 秒 | `.runtime/long-task/round-018/gate-reverify-p-reporting.log` |
| P 平台扩展集 | 169 通过、0 失败/跳过，401.21 秒 | `.runtime/long-task/round-018/gate-reverify-p-platform.log` |

O 唯一跳过仍为 `tests/test_messaging.py:601` 的真实宿主符号链接 `WinError 1314`；这不是通过项，也不改变 R 宿主安全清单。

真实浏览器最终一次完整批次（J/K、N/O、P 统计、P 平台、J 生成 UI）共 **51 通过、0 失败**，3.2 分钟：`.runtime/long-task/round-018/gate-browser-reverify-final.log`。此前同一批首次运行 50/51，O 用例因隔离 API 出现 `route.fetch: ECONNRESET` 而失败，单独重跑通过（`.runtime/long-task/round-018/gate-browser-o-rerun.log`）；随后完整重跑取得全通过结果，未用单项重跑替代整批最终结果。

前端复验：J 包 Node 测试 13 通过；完整前端 Node 408 项中 394 通过、14 项专用环境跳过、0 失败；类型检查通过。证据为 `.runtime/long-task/round-018/j-node-tests.log`、`web-unit.log`、`web-typecheck.log`。

依赖证据：`.runtime/long-task/round-018/lock-version-check.log`、`pip-check.log`、`pip-audit-lock.log`。当前锁构建的独立完整栈结果 `passed=true / coldBuild=true / apiWorkerVerified=true / browserVerified=true` 见 `.runtime/long-task/round-015/full-stack-verify.log`。

## 处置与边界

已显式更新 `docs/acceptance/JK-closure-gate.json` 与 `docs/acceptance/NOP-closure-gate.json` 中上述受影响测试基础设施/锁文件散列，并记录 `compatibility_recheck` 引用本报告；原 `verified_at` 保留在 `previous_verified_at`。`decision`、`apiVerified`、`browserVerified`、`reviewed` 和原业务范围未改写。

本轮不把工作区测试快照复原成历史 CRLF 文件，也不修改历史验收报告内容；兼容复验只让当前源码、测试和证书重新一致。J 仍不宣称真实模型已运行；K 仍为受限视频/争议；N 策略过滤不是永久撤销；P 当前逾期过滤不改历史统计；O 宿主符号链接安全项仍未验证；六链、九角色和最终发布仍未整体放行，Q 继续暂停。

## 追加：平台隔离夹具关闭清理（2026-12-17）

全量 E2E 在修复退出登录竞态后，仍有 `acceptance-af` 与 `package-d` 用例偶发在 `platformFixture` 结束时出现 `route.fetch: Request context disposed`。夹具在仍有后台请求时直接关闭浏览器上下文，导致正在执行的 `route.fetch` 回调失去请求上下文。Playwright 1.64.1 的错误提示明确建议在结束前使用带 `behavior: 'ignoreErrors'` 的 `unrouteAll`。

已将 `tests/e2e/helpers/platform-api.ts` 的 `close()` 调整为：对每个上下文先 `await ctx.unrouteAll({behavior:'ignoreErrors'})`，再关闭上下文。该改动仅影响测试夹具的收尾，不改变生产代码或业务断言。失败的两项用例单独复跑通过；随后门禁相关浏览器批次 51 项完整复跑通过（3.0 分钟），未再出现 `route.fetch` 上下文已释放错误。重复压力运行中仍出现一次 Edge worker 进程异常退出（3221226505，无路由或业务断言失败），该浏览器进程稳定性问题另行保留。

本追加复验只更新 J/K/N/O/P 证书中 `tests/e2e/helpers/platform-api.ts` 的散列，并保留前次兼容复签记录；后端复验结论不受此测试夹具收尾改动影响。

## 追加：隔离平台 API keep-alive（2026-12-17）

全量复跑中 `acceptance-o-20261117` 偶发 `route.fetch: read ECONNRESET`。隔离 API 使用 Uvicorn 默认 5 秒 keep-alive，长流程空闲后 Node 端可能复用已被服务端关闭的连接；将 `scripts/isolated-platform-api.py` 的 `timeout_keep_alive` 设为 60 秒。该脚本仅用于测试隔离 API，不改变生产服务配置。

验证：O 验收连续运行 5 次全部通过；J/K/N/O/P 与平台相关 51 项门禁浏览器批次全部通过（3.0 分钟）。证据：`.runtime/long-task/round-026/o-keepalive-repeat5.log`、`gate-browser-after-keepalive.log`。

证书处理：J/K 证书包含该脚本，已更新其散列并记录 `isolated_api_recheck`；LM 证书也列该脚本但 LM 仍为 partial，未作重签；NOP 证书当前产物清单没有该脚本，因此散列未变，但 N/O/P 相关浏览器已实际重跑通过。该检查器未把隔离 API 脚本纳入 NOP 产物是一个门禁定义局限，后续若调整门禁文件清单需一并复核。
