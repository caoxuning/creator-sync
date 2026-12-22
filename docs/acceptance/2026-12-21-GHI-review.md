# G/H/I 业务门禁复核与重签（2026-12-21）

## 0. 结论

- 本报告为独立只读复核；仅更新了 `docs/acceptance/GHI-execution-gate.json` 的当前工作树 artifacts/兼容说明，并新建本报告与 `.runtime/long-task/round-128/` 日志。未新增或修改测试、业务代码、角色计数、`state`、既有验收报告，未提交/推送/切换分支。
- **G/H/I 可以按原业务范围重新绑定当前工作树并通过兼容复核。** 当前三个包的门禁 artifacts 已与实际文件逐一匹配（G 3 项、H 5 项、I 1 项失配全部消除），`apiVerified`/`browserVerified`/`reviewed` 保持原业务范围结论，不扩大为九角色、完整 U 链或工程发布通过。
- **`releaseReady` 保持 `false`；本轮没有把全局工程发布改成通过。** `productionBuildVerified` 依据当前证据更新为 `true`，但明确保留“当前完整工作树未重新构建、未做生产公网部署/备份恢复/性能容量/完整安全审计”的限制。
- Next 依赖事实已据实更新：当前安装/锁定均为 **16.5.2**，原 GHSA-mfr8-8qww-v76h 补丁已应用；升级后官方审计为 0 漏洞；Next 16.5.2 生产构建和完整栈 c597 均有证据。`engineeringRisk` 保留原 advisory/severity 与历史记录，并显式保留安全审计不是全面供应链/运行安全认证的限制。
- 当前完整浏览器全量仍以 round-117 的 890 项（886 通过、0 失败、4 跳过，23.6 分钟）为准；本轮按主控要求只运行现有 G/H/I 包级后端定向回归，未运行完整 890/891，也未新增测试。

## 1. 复核前失配与兼容判断

### 1.1 失配定位（实算当前工作树）

| 包 | 失配数 | 失配文件 |
|---|---:|---|
| G | 3 | `apps/api/app/models.py`、`apps/web/src/lib/generated-api.d.ts`、`apps/web/src/components/cooperations/detail.tsx` |
| H | 5 | `apps/api/app/models.py`、`apps/api/app/services/accepted_library.py`、`apps/api/app/routes/accepted_library.py`、`apps/api/app/services/brand_closure.py`、`apps/web/src/components/creator-production/task-workspace.tsx` |
| I | 1 | `apps/api/app/models.py` |

原门禁 `releaseReady=false`、`productionBuildVerified=false`、`engineeringRisk.installed=16.4.3`、`advisory=GHSA-mfr8-8qww-v76h`、`patchAuthorization=pending`。上述三个包的原始 API 证明、浏览器证明和独立评审结论保留在门禁中；本轮没有抹去 2026-11-17 的历史事实。

### 1.2 哪些可以兼容复签，哪些不能

| 变更类别 | 判断 | 依据 |
|---|---|---|
| 共享 `apps/api/app/models.py`（G/H/I 共同） | **可兼容复签** | 当前 G/H/I 包级后端测试全部通过（G/H/I 三文件 28 passed）；round-117 当前 G/H/I 浏览器用例通过；后续 N 门禁/共享模型兼容工作已将该文件散列更新到当前值，本轮按当前工作树重新绑定。 |
| G 生成 API 契约 `generated-api.d.ts` 与 `detail.tsx` | **可兼容复签** | 当前 G 浏览器 2 项（报价有效期/确认/响应式详情，套餐选项/候选比较/申请筛选）在 round-117 通过；Next 16.5.2 生产构建的 TypeScript/页面生成通过；包级后端 G 测试通过。 |
| H `accepted_library.py` 服务/路由（U06 来源完整性校验改动） | **可兼容复签** | 当前 H 包级后端通过（4 项 H 包测试包含在 28 passed 中），round-117 `package-h.spec.ts` 通过；该两个文件已经由独立 N 源校验复核单独接受，本轮不扩大 N 范围，也不把 N 关闭等同于 H 新范围。 |
| H `brand_closure.py`、`task-workspace.tsx` | **可兼容复签** | 当前 H 包级后端通过；round-117 H 浏览器用例通过；改动落在既有 H 项目/任务/收尾边界内。 |
| I `models.py` | **可兼容复签** | 当前 I 包级后端通过；round-117 `package-i.spec.ts` 通过；未出现新的 I 生产源码改变。 |
| `releaseReady` 改为 true | **不能** | 完整容器栈 c597 通过和本地生产构建通过只覆盖特定环境；生产公网部署、备份恢复、性能容量、完整安全审计和最终发布验收仍未在此范围完成。 |
| 将安全清单改写成“全面安全通过” | **不能** | 只能证明 Next 16.5.2 已应用对应补丁、当前官方 npm audit 报 0 漏洞；不能据此宣称供应链或运行安全全覆盖。 |
| 将历史 11 月 17 日快照直接冒充当前源码 | **不能** | 三个包的多项 artifacts 已变化；必须更新当前工作树散列并由当前包级测试/浏览器证据支持兼容结论，且只绑定当前工作树，不绑定提交。 |

## 2. 本轮实际证据

### 2.1 现有 G/H/I 包级后端定向回归

- 命令：在读取本地 `.env` 后以真实 PostgreSQL 的 `TEST_DATABASE_URL` 运行
  `python -m pytest tests/test_package_g.py tests/test_package_h.py tests/test_package_i.py -q`。
- 结果：**28 passed, 1 warning in 119.70s**，退出码 0；唯一 warning 是 `StarletteDeprecationWarning`（httpx/TestClient 依赖提示），不是业务断言失败。日志：`.runtime/long-task/round-128/ghi-package-pytest.log`（SHA-256 `74d521e4b191e24b52d1e95b02021dc4015d2517ef04f9c54f33a0c23fa7e94b`）。
- 该结果覆盖 G 的报价有效期/计价行/比较/申请邀请等后端测试、H 的多交付项/任务与收尾/授权前置成果、I 的策划关联与品牌当前管理者边界；未运行完整 890/891，也未新增测试。

### 2.2 G/H/I 当前浏览器证据

- round-117 完整 890 项：**886 通过、0 失败、4 跳过（23.6 分钟，退出 0）**，日志 `.runtime/long-task/round-117/full-e2e-current.log`（SHA-256 `b6a2619c5649a696c5a8d6f403ec9cd0a36c5dffc91e6544923cc3e6764a49c5`）。
- 其中 G/H/I 当前用例在日志第 568、575、578、579 行通过：`package-g.spec.ts` 2 项、`package-h.spec.ts` 1 项、`package-i.spec.ts` 1 项。4 项跳过为环境条件跳过，未计为通过。
- 该轮全量早于后续仅 `project-center` 开发页/测试的改动；G/H/I 业务 artifacts 在其后没有变化。本轮没有重新运行完整全量，不把 round-117 写成“当前 891 全量已通过”。

### 2.3 Next 16.5.2、构建、完整栈与安全事实

- `apps/web/package.json`、`package-lock.json` 与 `node_modules/next/package.json` 当前均为 **Next 16.5.2**；原报告中的 Next 16.4.3 已过期。
- 升级后官方审计 `.runtime/long-task/round-011-final-audit.json` 为 **0 vulnerabilities**（SHA-256 `a31cfaa316b5a02c75ab5dab189cc59a4127f91df4ddd5568458409442f41337`）。
- 当前 G/H/I 业务源码的生产构建：`.runtime/long-task/round-119/current-web-build.log`，Next.js **16.5.2** Turbopack 编译/TypeScript/静态页面生成成功，59 份生产追踪，私有文件违规 0、开发文档违规 0，退出 0（SHA-256 `7a0246061abc43ee618b3d117a16767a6773c7d855d7a916f9e18d4009a1e922`）。
- 当前源码完整容器栈：`.runtime/bcp-full-stack-verify-c597654c6d54.result.json`，`passed=true`、`coldBuild=true`、`skipPull=true`、`apiWorkerVerified=true`、`browserVerified=true`、`stage=passed`；通过本地导入官方 `python:3.12-slim-bookworm` 后在 `-SkipPull` 路径完成冷构建（SHA-256 `849265b03bc4454f4ccd12952b1cd80907ccd4e2c27a015c3bc700d303f94f59`）。Docker Hub 本身仍不可达，这不是公网发布或部署恢复的自动通过。
- 当前证据只覆盖 G/H/I 业务包兼容、Next 升级后的构建/栈与审计事实；不证明生产公网部署、备份恢复、性能容量、完整安全审计或最终发布。

## 3. 门禁实际修改

更新 `docs/acceptance/GHI-execution-gate.json`：

1. `verified_at` 更新为 `2026-12-21T13:22:06.824Z`，新增/保留 `previous_verified_at=2026-11-17T00:28:23.164Z`。
2. G 的 3 项、H 的 5 项、I 的 1 项 artifacts 更新为当前工作树 SHA-256；G/H/I 三个包原有 `decision=accepted`、`apiVerified=true`、`browserVerified=true`、`reviewed=true` 与 11 月 17 日证明路径保留。
3. 新增 `compatibility_recheck`，记录本次独立复核报告、更新 artifacts 清单、round-128 包级后端结果、round-117 G/H/I 浏览器结果、round-119 生产构建、c597 完整栈和 Next 16.5.2 审计事实，并保留范围/提交绑定限制。
4. `releaseReady` 保持 `false`；`productionBuildVerified` 更新为 `true`，并注明其依据 round-119 构建且早于后续 project-center-only 编辑，未重新构建整个工作树。
5. `engineeringRisk` 更新为当前事实：`installed=16.5.2`、`patchAuthorization=applied`、`status=resolved-and-verified`，保留 `advisory=GHSA-mfr8-8qww-v76h`、`severity=moderate` 和 `previous={installed:16.4.3,patchAuthorization:pending}`，并保留“npm audit=0 不是全面安全认证”的限制。
6. 门禁当前 SHA-256 为 `9773b8b131eef03dcc8c0c6e6db7f0651fe2ea99c8d1dcb9f18d5cbae15cda04`；G 26 项、H 19 项、I 10 项 artifacts 逐个实算失配均为 0，JSON 可解析。

> 旧项目中心告警条件是 `releaseReady===false && advisory===GHSA-mfr8-8qww-v76h && patchAuthorization===pending`。当前补丁已应用且 `patchAuthorization=applied`，该“补丁待确认/构建受告警阻断”的旧条件不再成立；这不等于 `releaseReady=true`，全局发布限制仍保留在 `releaseReady=false` 和上述 limitations 中。

## 4. 可宣称与不可宣称

### 4.1 可宣称

- **G/H/I 业务门禁已按当前工作树兼容复签**：当前 G/H/I artifacts 与文件一致；G/H/I 既有业务范围可用现有包级后端（28 passed）和 round-117 当前浏览器用例（G 2、H 1、I 1）复核；原 2026-11-17 业务验收报告仍作历史依据保留。
- **当前依赖事实**：Next 16.5.2、官方 npm audit 0、当前 Next 16.5.2 生产构建 59 份生产追踪/零私有与开发文档违规、完整栈 c597 通过（含 `-SkipPull` 冷构建、API/Worker/真实浏览器）。
- **发布限制已被明确保留**：`releaseReady=false`；只有业务范围兼容复签，不是生产、角色或整链放行。

### 4.2 不可宣称/不得写入

- 不得宣称 `releaseReady=true`、生产公网部署通过、备份恢复/性能容量/完整安全审计/最终发布通过；不得把 c597 完整栈或生产构建等同于这些。
- 不得宣称 Next/GHSA 风险“全面消失”或 npm audit 0 等于完整供应链/运行安全认证；只能宣称本轮已安装 Next 16.5.2、补丁已应用且当前审计 0。
- 不得宣称 G/H/I 三个包的 11 月 17 日历史快照未变；它们已更新到当前工作树，且只绑定当前工作树，不能绑定提交/远端。
- 不得宣称本轮运行了完整 890/891 全量；本轮仅运行现有 G/H/I 包级定向后端 28 项，浏览器证据沿用 round-117。后续 `state` 及其他门禁不以本报告自动重签。
- 不得宣称九角色完成、角色计数上调、U01—U06 扩大关闭范围、B/完整栈门禁重签或 N 门禁范围扩大；本报告只处理 G/H/I 业务门禁。
- 不得宣称未来共享模型/契约/UI 继续变化不会使本次 G/H/I 快照再次失配；任何后续相关源码变化均需重新实算并评估复验。

## 5. 证据文件 SHA-256 与日志

| 文件 | SHA-256 |
|---|---|
| `docs/acceptance/GHI-execution-gate.json`（160 行，修改后） | `9773b8b131eef03dcc8c0c6e6db7f0651fe2ea99c8d1dcb9f18d5cbae15cda04` |
| `.runtime/long-task/round-128/ghi-package-pytest.log`（8 行） | `74d521e4b191e24b52d1e95b02021dc4015d2517ef04f9c54f33a0c23fa7e94b` |
| `.runtime/long-task/round-128/ghi-review-evidence.md` | `36c059571d5feecbc96e7575a0c5c6f51cac95b5d70560405bdbaed3859e7050` |
| `.runtime/long-task/round-117/full-e2e-current.log`（919 行） | `b6a2619c5649a696c5a8d6f403ec9cd0a36c5dffc91e6544923cc3e6764a49c5` |
| `.runtime/long-task/round-119/current-web-build.log`（87 行） | `7a0246061abc43ee618b3d117a16767a6773c7d855d7a916f9e18d4009a1e922` |
| `.runtime/bcp-full-stack-verify-c597654c6d54.result.json`（14 行） | `849265b03bc4454f4ccd12952b1cd80907ccd4e2c27a015c3bc700d303f94f59` |
| `.runtime/long-task/round-011-final-audit.json`（22 行） | `a31cfaa316b5a02c75ab5dab189cc59a4127f91df4ddd5568458409442f41337` |
| `docs/acceptance/2026-11-17-GHI-completion.md`（58 行） | `c993af690e8061bbbf02cc9a540dba469b22f270a56ba0eec37d54092751f730` |

- 修改前门禁 SHA-256：`bae359015bcdacdbcb0e4140e10b53e2ea602c9336223acf5b4f727d1ba9209c`。
- 当前 G/H/I artifacts：G 26 项、H 19 项、I 10 项，逐个实算失配 **0**。
- 固定角色计数仍为 **品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）**；G/H/I 兼容复签不改变角色、九角色或各 U 链关闭范围。
