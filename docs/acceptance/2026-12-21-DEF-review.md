# D/E/F 业务门禁兼容复核与重签（2026-12-21）

## 0. 复核结论

- 本文件为独立只读复核；本次仅修改 `docs/acceptance/DEF-business-gate.json`、新建本报告并写入 `.runtime/long-task/round-128/` 日志；运行既有包级测试时按测试既有断言刷新了 `.runtime/package-*` 截图与隔离平台临时目录（运行时产物，不是源码或测试改动）；未修改测试、业务代码、state、A 门禁或其他门禁，未提交/切换分支。
- **D/E/F 三包可按原业务范围完成兼容性重签**：`docs/acceptance/DEF-business-gate.json` 中 D/E/F 的 `artifacts` 已更新为当前工作树 required artifacts 的 SHA-256，并分别新增 `compatibility_recheck`；`decision=accepted`、`apiVerified=true`、`browserVerified=true`、`reviewed=true` 保持。
- **重签仅代表原 D/E/F 限定业务范围在当前源码下兼容复验通过**，不扩大范围，也不等于六链/九角色/发布或生产验收：D 仍限于有效媒体与关联导航，E 仍限于正式终止与计划回算，F 仍限于显式公开资料/服务分类；不宣称全 DAM、自动退款/重开/重聘、外部发布或真实付费。
- 失配基线：原 gate（`verified_at=2026-11-17T00:28:23.164Z`）required 文件 D 19、E 27、F 15 项；当前失配为 **D 1 项、E 4 项、F 2 项**，逐项为后续共享文件/测试兼容变化。更新后当前哈希匹配：**D 19/19、E 27/27、F 15/15**；`readBusinessGates` 返回 `{"D":true,"E":true,"F":true}`。
- 当前源码包级复验（2026-12-21，环境恢复后顺序执行）：
  - D/E/F 后端：**42 passed、0 failed、0 skipped**（D 11、E 20、F 9+2；167.57 秒，退出 0），日志 `.runtime/long-task/round-128/def-backend-pytest.log`、JUnit `.runtime/long-task/round-128/def-backend-pytest.xml`。
  - D/E/F 浏览器：**25 passed、0 failed、0 skipped**（1.9 分钟，退出 0）：7 条真实隔离 API 业务 + 18 条 D 成果库组件竞争；日志 `.runtime/long-task/round-128/def-browser.log`。
  - 门禁/项目中心单元：`node --test apps/web/tests/business-gates.test.mjs apps/web/tests/project-center-server.test.mjs` **6 passed、0 failed**，确认 gate 读取与动态项目中心状态一致。
- 全量/运行边界：**没有在本次重跑完整 890/891**。最新完整通过全量为 round-117 **890 项 886 通过/0 失败/4 跳过（23.6 分钟）**，其 D/E/F 25 条浏览器用例通过；当前源码 891 项 round-123 因本地 PostgreSQL 共享内存环境失败（843 通过/39 失败/4 跳过/5 未运行），但其中 D/E/F 25 条已通过；当前源码完整容器栈 c597 已通过（`passed=true`、`coldBuild=true`、`apiWorkerVerified=true`、`browserVerified=true`）。本次重签依据为当前源码 D/E/F 包级复验 + 未变的 required artifacts + round-117 全量 + c597 完整栈；不宣称当前源码 891 全量已通过。

## 1. 原范围、证据与证明文件

- 原范围依据 `docs/acceptance/2026-11-16-DEF-completion.md`：D 有效资料/当前来源/商品关联导航；E 双边正式终止、阻塞与计划容量回算；F 显式公开资料、发布快照/撤下与服务分类。原报告同时限定：不代表九角色、六链整体验收、完整 DAM、自动退款/改判、外部发布/真实付费。
- 原 gate 的 proof 指向 `.runtime/ghi-final-api.xml`、`.runtime/ghi-release-browser.log`、`.runtime/package-de-review.md`、`.runtime/package-f-review.md`、`.runtime/package-g-review.md`；这些旧 `.runtime` 文件当前工作树已不存在，历史结论仍以 `2026-11-16-DEF-completion.md` 保留。本次把各包 `apiProof`/`browserProof`/`reviewProof`/`compatibilityReview` 指向当前可核验证据和本报告，并在 `compatibility_recheck` 中记录原 `verified_at`、变更文件、当前证据与限制；不伪造旧文件或旧结果。
- 原 `compatibilityReview` 路径 `.runtime/package-g-review.md` 已替换为当前报告；旧路径仅在历史意义上保留于本说明。

## 2. 当前 artifact 失配与兼容性核对

### 2.1 失配总览（按 `business-gates.ts` required 清单）

| 包 | required | 旧快照匹配 | 失配 | 更新后当前匹配 | 失配文件 |
|---|---:|---:|---:|---:|---|
| D | 19 | 18 | 1 | 19/19 | `apps/api/app/models.py` |
| E | 27 | 23 | 4 | 27/27 | `apps/api/app/main.py`、`apps/api/app/models.py`、`apps/web/src/components/creator-production/domain.ts`、`apps/web/src/components/cooperations/detail.tsx` |
| F | 15 | 13 | 2 | 15/15 | `apps/api/app/models.py`、`apps/api/tests/test_package_f_profiles.py` |

- 失配 old/new SHA-256、mtime 与当前 complete required 清单核对见 `.runtime/long-task/round-128/def-artifact-audit.log`。本次未在当前工作树找到旧快照副本，无法逐行 diff 旧文件；兼容性判断基于当前文件结构、未变的 D/E/F 专属文件与迁移、后续迁移/模型新增项及当前包级测试。
- D/E/F 专属迁移文件 `0028_catalog_effective.py`、`0029_cooperation_termination.py`、`0030_public_profiles_categories.py` 的哈希均与原 gate 一致，未发生变化；D 其余 18 项、E 其余 23 项、F 其余 13 项也全部保持原哈希。

### 2.2 失配文件变化性质

1. **`apps/api/app/models.py`（D/E/F 共享，旧 `7978eccf...` → 新 `7b080527...`）**：
   - 当前仍保留 D 的媒体有效性/版本字段（`:172-173`）、E 的 `CooperationTermination` 导入/模型（`:1007`）和 F 的 `PublicProfile`/`ServiceCategory`/`ListingServiceCategory`（`:1008`），以及 D/E/F 迁移与模型。
   - 相对 DEF gate 的差异对应后续包新增内容：报价有效期/明细字段（`:653-654`，迁移 0031/0032）和争议/视频模型导入（`:1009-1010`，迁移 0033/0034，K）；属于后续功能的增量模型变化，不是移除或改写 D/E/F 的既有字段/约束。当前 D/E/F 包级 API 与浏览器测试全部通过，D/E/F 迁移文件未变。
2. **`apps/api/app/main.py`（E，旧 `77b5ae60...` → 新 `73f15de2...`）**：
   - 当前仍导入并注册 `cooperation_terminations` 路由（`:27,85`）；其后新增 `cooperation_disputes`、`formal_videos` 路由（`:28-29,86-87`，K），以及原有其他路由。属于后续包路由追加，E 的终止路由未被移除。
3. **`apps/web/src/components/creator-production/domain.ts`（E，旧 `6fe77621...` → 新 `9f42cc0d...`）**：
   - 当前扩展了后续状态/阻断标签与权限：`pending_disputes`、`creator_completion_required`、`creator_tasks_incomplete`、`handover_required`、`source_ack_required` 及 `complete`/`completionReady` 等（`:5,7-18`）；E 终止后的只读条件（`project.read_only` / `active` 判断）仍在 `:9` 等位置保留。当前 E/创作交付真实浏览器用例通过，未发现 E 终止只读语义被移除。
4. **`apps/web/src/components/cooperations/detail.tsx`（E，旧 `4be920c1...` → 新 `ecefe377...`）**：
   - 当前仍渲染 `CooperationTermination`（`:17,97`）；后增 `CooperationDisputes`（`:18,98`，K）和报价有效期/明细 UI（`:168-169,191-192`，G）；属于后续功能增量。当前 `package-e.spec.ts` 真实双边终止通过。
5. **`apps/api/tests/test_package_f_profiles.py`（F，旧 `d9f942e6...` → 新 `6400c3f4...`）**：
   - 文本变化集中在迁移测试改用 `_migration_head.run_revision` 执行 0030 的单 revision 降级/升级与数据拒绝（`:100-127`），保留公开资料快照/隐私、服务分类筛选、manager-only 权限、重发布与有损降级拒绝断言；未放宽 F 业务断言。当前 9 项 F profiles 测试全部通过。

**兼容结论**：失配集中在共享模型、共享路由注册、共享创作/合作 UI 与 F 迁移测试适配，均系 DEF 之后 G/K/U05 等后续包的增量变化；D/E/F 专属服务、路由、迁移、UI/测试仍大量保持旧哈希，当前 D/E/F 包级 API 与真实浏览器测试全部通过。按“只重签兼容性、不扩大业务范围”处理。

## 3. 当前源码包级复验与证据

### 3.1 本次（2026-12-21）顺序执行

环境：本地 PostgreSQL 5432、API 8000、Web 3000 就绪；在其它复核测试结束后顺序运行，仅运行现有 D/E/F 包级测试，未新增/修改测试，未跑完整 890/891。

| 验证 | 命令/条件 | 结果与日志 |
|---|---|---|
| D/E/F 后端 | `Read-LocalEnvironment`；`TEST_DATABASE_URL=$env:DATABASE_URL`；`PYTHONPATH=apps/api`；`.venv/Scripts/python.exe -m pytest apps/api/tests/test_package_d.py apps/api/tests/test_package_e_termination.py apps/api/tests/test_package_f_profiles.py apps/api/tests/test_package_f_termination_capacity.py -q --junitxml=.runtime/long-task/round-128/def-backend-pytest.xml` | **42 passed, 0 failed, 0 skipped, 1 warning，167.57 秒，退出 0**；D 11、E 20、F profiles 9、F capacity 2；`.runtime/long-task/round-128/def-backend-pytest.log`（`PYTEST_EXIT=0`）、`def-backend-pytest.xml` |
| D/E/F 浏览器 | `WEB_BASE_URL=http://127.0.0.1:3000`、`API_BASE_URL=http://127.0.0.1:8000`；`npx playwright test tests/e2e/package-d.spec.ts tests/e2e/package-d-pickers.spec.ts tests/e2e/package-d-library-ui.spec.ts tests/e2e/package-e.spec.ts tests/e2e/package-f.spec.ts --reporter=list` | **25 passed, 0 failed, 0 skipped，1.9 分钟，退出 0**；D 真实业务 4、E 真实业务 1、F 真实业务 2、D 成果库组件契约 18；`.runtime/long-task/round-128/def-browser.log`（`PLAYWRIGHT_EXIT=0`） |
| Gate/项目中心单元 | `node --test apps/web/tests/business-gates.test.mjs apps/web/tests/project-center-server.test.mjs`（在更新 gate 后执行） | **6 passed、0 failed**；确认 D/E/F 证据门禁、项目中心动态状态与证据门槛行为正常；`.runtime/long-task/round-128/def-project-center-unit.log` |

### 3.2 既有全量/完整栈证据与边界

- **round-117 完整全量**（`.runtime/long-task/round-117/full-e2e-current.log`，919 行，890 项中 886 通过/0 失败/4 跳过，23.6 分钟）：D/E/F 25 条浏览器用例全部通过（日志 `:536-563`，7 真实业务 + 18 组件）；D/E/F required artifacts 在该日志后无改动。
- **round-123 当前源码 891 全量**（`.runtime/long-task/round-123/full-e2e-current.log`）：D/E/F 25 条在 `:536-563` 全部通过；整轮后续因本地 PostgreSQL 共享内存权限错误有 39 失败、4 跳过、5 未运行（843 通过），不是 D/E/F 断言失败；当前源码 891 全量尚未干净通过。
- **当前源码完整容器栈 c597**（`.runtime/bcp-full-stack-verify-c597654c6d54.result.json`）：`passed=true`、`coldBuild=true`、`skipPull=true`、`apiWorkerVerified=true`、`browserVerified=true`，空库/空卷/Worker/浏览器通过；其中包含 0028—0030 及后续迁移的全链升级。该证据属于 B 范围，不能替代 D/E/F 包级浏览器测试，但支持当前源码运行/迁移环境。
- **历史后端全量**（`.runtime/long-task/round-002/api-pytest-final.xml`）：1832 passed、0 failed、0 errors、1 skipped；其中 D/E/F 42 个用例全部通过。当前 DEF 后端 required 文件在该轮后未变；本次 2026-12-21 又对当前工作树重跑 42 个 D/E/F 用例通过，故不再单独依赖历史全量。
- **边界**：本次未重跑完整 890/891；当前源码 891 全量仍受本地 DB 环境阻塞。DEF gate 仅绑定 D/E/F required artifacts 与包级证据，不宣称当前源码全量全绿、六链/九角色、发布或生产；也不因本次重签修改角色/链计数、A 门禁或架构文档。

## 4. Gate 更新内容与范围保持

- 更新 `docs/acceptance/DEF-business-gate.json`：
  - `verified_at`：`2026-11-17T00:28:23.164Z` → `2026-12-21T13:29:08.508Z`；
  - D/E/F 各包 `artifacts`：对全部 required 文件写入当前工作树 SHA-256（匹配项保持不变，7 个失配项更新；更新后 D 19/19、E 27/27、F 15/15）；
  - D/E/F 各包 `apiProof`/`browserProof`/`reviewProof`/`compatibilityReview`：指向当前日志与本报告；
  - D/E/F 各包新增 `compatibility_recheck`：记录当前复核时间、原 `verified_at`、保留的原范围/限制、变更 artifact 清单、当前后端/浏览器/全量/完整栈证据、包级测试计数与边界；
  - `decision=accepted`、`apiVerified=true`、`browserVerified=true`、`reviewed=true` 保持；没有扩大 D/E/F 业务范围，没有改写原报告或历史结果。
- 更新后读取结果：`readBusinessGates` 返回 `{"D":true,"E":true,"F":true}`；项目中心单元测试 6/6 通过。项目中心会按既有动态逻辑把 D/E/F 显示为 `verified` 并清空 `remaining`，这是 gate 读取行为而非新业务/角色完成；角色计数、六链状态和 A 门禁不因此改变。
- 本次未改 `docs/verification.md`、`docs/architecture/`、`docs/角色权限与进度.md`、A 门禁或其他 gate；如需在验证记录/项目中心展示中登记本次重签，由主控按其文档流程同步（不改变本报告事实）。运行测试产生的 `.runtime/package-d-screenshots/`、`.runtime/package-e/`、`.runtime/package-f-*.png` 与隔离平台临时目录属于既有测试运行时产物，不在源码/测试版本控制范围内。

## 5. 限制与后续

1. **兼容性重签，不是新验收范围**：原 D/E/F 限定范围与限制不变；不声称完整 DAM、自动退款/改分账、自动重聘、外部发布/真实付费、九角色、六链整体、发布或生产。
2. **旧证明文件缺失**：2026-11-17 的原 `.runtime` proof 文件当前不存在；历史结论以 `docs/acceptance/2026-11-16-DEF-completion.md` 为准，本次重签以当前可核验日志/报告替换 proof 路径并在 `compatibility_recheck` 记录原 `verified_at`。这属于证据归档限制，不是 D/E/F 业务失败。
3. **当前源码全量边界**：最新完整通过全量是 round-117（890/886/0/4）；当前源码 891 全量 round-123 因本地 DB 环境失败；D/E/F 当前源码包级 API/浏览器测试已通过，但不能写成“当前源码 891 全量通过”。若主控要求全量绿色后再签正式门禁，最小剩余项是修复 DB 环境后重跑当前 891 全量；本次没有越权运行全量。
4. **后续变化再次失效**：任何 required artifact 后续变更都会令 `readBusinessGates` 对相应包返回 false；需重新兼容复核，不得沿用本次哈希。
5. **不涉及 B/C/G/H/I/J/K/L/M 或 N/O/P 门禁**；其他包由各自复核处理。本次仅登记 D/E/F。

## 6. 证据文件 SHA-256

| 文件 | 行数 | SHA-256 |
|---|---:|---|
| `.runtime/long-task/round-128/def-backend-pytest.log` | 9 | `33a2159a587ab66d215d9845ebab8e8062c0eefb1f12daaa2f826a44fa5e46e2` |
| `.runtime/long-task/round-128/def-backend-pytest.xml` | 1 | `252599584be2bc98433eae11eaf3c795e6f5935a45d973cec6ffbcb88f95f7d6` |
| `.runtime/long-task/round-128/def-browser.log` | 36 | `44f1eb1eb60919ff080640cb2be94b573e3e2d0d97541b85b0ac8baee90f2f98` |
| `.runtime/long-task/round-128/def-project-center-unit.log` | 15 | `2727f328705c5e3344ca445ada5f395c3059251d01c4cbbf9bf7fe8ab54bd616` |
| `.runtime/long-task/round-117/full-e2e-current.log` | 919 | `b6a2619c5649a696c5a8d6f403ec9cd0a36c5dffc91e6544923cc3e6764a49c5` |
| `.runtime/long-task/round-123/full-e2e-current.log` | 1922 | `d023c76fbdda2c4aded9637085433a5dd477c91ecf1c935e3a727a300533a9a8` |
| `.runtime/long-task/round-002/api-pytest-final.xml` | 1 | `f71f5e69dd41e026073738db3ebd1ee0230adfdc120c639807e84bd6333fdf70` |
| `.runtime/bcp-full-stack-verify-c597654c6d54.result.json` | 14 | `849265b03bc4454f4ccd12952b1cd80907ccd4e2c27a015c3bc700d303f94f59` |
| `docs/acceptance/2026-11-16-DEF-completion.md` | 60 | `8d60318f2e31e6da2e4fd9fae20486e288a6bcb443cba23b50cf9c0a1bb2908e` |
| `docs/acceptance/DEF-business-gate.json` | 175 | `6bfd545f7a48c0df7f0e42278fa2919419e5d50459407812a73fdc486d20e7b0` |

- 本次改动/新增：`docs/acceptance/DEF-business-gate.json`（M）、`docs/acceptance/2026-12-21-DEF-review.md`（新）、`.runtime/long-task/round-128/def-*.log|xml`；未改测试/业务代码/state/A 门禁/其他 gate。
- 证据时点：gate 重签 `verified_at=2026-12-21T13:29:08.508Z`；当前 D/E/F 包级复验完成于 2026-12-21 21:26—21:29（本地时间）。
