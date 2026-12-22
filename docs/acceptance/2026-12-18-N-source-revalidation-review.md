# N 包“来源文件失效后新复用/审批”独立只读复核（2026-12-18）

## 0. 结论先行

- 本报告为独立只读复核，只新建本文件；未修改业务代码、测试代码、既有证书、角色计数或既有报告；未提交、未推送、未切分支。
- **N 包可以按原限定业务范围重签为 `accepted`，核心后端实现不需要再改。** 新校验只增加 N 原有“来源完整性”边界，没有新增业务端点、数据库迁移、角色、跨团队授权或永久撤销能力。
- **重签前必须完成两项收口**：
  1. 修正 `docs/功能说明.md:942` 的“页面显示对应的不可用错误”表述，或补足新复用/批准遇到 503 的真实页面证据并修正前端提示；当前前端对这两种 503 并不显示 `library_storage_unavailable`。
  2. N 重签记录必须写明：N 自身的浏览器用例 `tests/e2e/acceptance-n-20261117.spec.ts` 未新增来源失效断言；新增行为的真实浏览器证据来自 `tests/e2e/u06-accepted-library.spec.ts` 的日志。或者把等价断言补进 N 浏览器用例后重跑。
- **当前证据判断**：本次独立的单条新增后端回归通过，N 后端完整套件 `61 passed`，N 浏览器 `1 passed`，U06 真实浏览器来源失效用例通过。**61 后端 + N 单条浏览器本身不足以证明新路径的浏览器层**；与 U06 真实浏览器证据合并后，足以支撑 N 原限定业务门禁，但不足以支撑 U06 整链关闭或任何角色/六链计数上调。
- **角色/六链不得上调**：品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）保持；U01—U06 仍全部为 `partial`；现有独立关闭复核的结论保持，本轮不写入任何 `verified`。

## 1. 复核对象与工作树边界

- 分支：`feat/module-01`；HEAD：`5c55bc7`（工作树有大量与本次无关的修改和未跟踪文件，本报告只审查任务指定范围，不把其他工作树变化计入 N）。
- 关键差异：
  - `apps/api/app/services/accepted_library.py`：`create_reuse` 新建复用前调用 `verified`；`decide` 仅在批准复用前调用 `verified`；`cancel=True` 与拒绝分支不调用。
  - `apps/api/app/routes/accepted_library.py`：`create_reuse`、`decision`、`cancel` 传入来源存储根 `root(request)`；`root` 仍为 `finance_storage_dir`。
  - `apps/api/tests/test_accepted_library.py`：新增 `test_source_loss_blocks_new_and_pending_reuse_but_allows_cancel`（第 154—166 行）。
  - `tests/e2e/u06-accepted-library.spec.ts`：增加真实源文件删除后的预览/下载/新复用/待审批批准/取消及页面反馈断言（第 299—363 行）；该文件不在 N 门禁产物清单中。
  - `docs/功能说明.md` 第 34.3 节及变更日志；`docs/module-01-contract.md` accepted-library 段落。
- 原始设计依据：`docs/superpowers/specs/2026-11-03-accepted-library-design.md`。相关原文包括：
  - 第 19 行：登记前逐个验证原文件/完整性，缺失/损坏整份拒绝；读取需校验原始配置根和符号链接/重解析点。
  - 第 29 行：写入仅锁本 workspace 并重查当前角色；创建幂等保存 actor+target+完整原 JSON，当前授权先于重放，同 key/body 返回原结果，换 body 409；状态终态不重开，只 pending 可审批/取消。
  - 第 44—46 行：批准须当前 policy/target hash 一致；下载重查来源、范围和文件摘要；原文件变质拒绝且不残包。
  - 第 67 行：验收包含“授权丢失/路径破坏/ZIP安全”。

## 2. 设计符合性与行为分析

### 2.1 校验位置正确，未越过既有边界

- `verified` 是既有函数（`accepted_library.py:210—214`），内部复用 `resources`，会重新执行 `source` 的来源授权/映射校验、逐文件读取、图片完整解码、符号链接/重解析点检查、manifest 与 `artifact_digest` 比对。
- `create_reuse`（`accepted_library.py:415—425`）顺序为：`authorize`（锁 workspace、重查当前角色）→ `replay`（幂等重放）→ `asset`/版本/归档检查 → `verified` → 目标与政策兼容/重复检查 → 创建记录。新校验发生在任何新记录写入之前。
- `decide`（`accepted_library.py:463—483`）顺序为：`authorize` → `reuse` → 取消人权限 → 版本/状态检查 → 对非取消动作检查资产版本 → 仅 `decision='approved'` 时检查归档、当前政策/目标范围、`verified` → 写状态。**取消与拒绝都不进入 `verified`**；取消/拒绝不因来源文件缺失而被阻断。
- 权限和审计路径未变：仍只锁本地 workspace，仍由 `authorize` 重查当前角色；`finish` 仍写审计并提交。没有跨 workspace 锁、没有新增原制作写操作、没有修改来源 accepted/文件。
- 路由签名变更的唯一调用方已同步：除路由外，只有 `apps/api/build/lib` 下存在旧副本；未发现运行或测试引用该构建目录。

### 2.2 错误语义

| 场景 | 结果 | 依据 |
|---|---|---|
| 来源媒体文件缺失（删除） | `503 library_storage_unavailable` | `resources` 打开文件 `OSError` 映射；新增后端/浏览器用例均断言 503 |
| 来源路径为符号链接/联接/重解析点、存储助手不可用 | `503 library_storage_unavailable` | 既有 `safe_path` 与测试 |
| 来源文件被篡改/截断/图片解码失败/尺寸或 MIME 不符/manifest 或摘要不匹配 | `409 library_resource_invalid`（超预算为 413） | 既有 `resources`/`verified`；原设计第 19、53 行 |
| 来源授权或正式验收关系失效 | 404 `library_not_found` | `source`/`asset` 既有校验 |
| 新建复用遇到缺失来源 | 503 | 新增后端与 U06 浏览器断言 |
| 待审批复用批准遇到缺失来源 | 503 | 新增后端与 U06 浏览器断言 |
| 待审批复用取消 | 200，状态 `cancelled` | 新增后端与 U06 浏览器断言 |
| 待审批复用拒绝 | 200，状态 `rejected`；代码跳过 `verified` | 代码核对；本轮未新增“来源失效后拒绝”测试 |
| 完全相同 request_id/body 的幂等重放 | 在 `verified` 之前返回原结果（201） | `create_reuse:417—420`；本轮未新增“来源失效后重放”测试 |

### 2.3 边界与顺序变化

- **幂等重放**：重放只做 `asset` 的数据库来源校验，不读文件；因此来源文件缺失时仍返回原结果。这与设计第 29 行“当前授权先于重放、同 key/body 返回原结果”一致。若来源授权本身失效，重放仍会因 `asset`/`source` 失败而拒绝，符合“当前授权先于重放”。
- **取消/拒绝**：取消完全跳过 `verified`；拒绝也只跳过 `verified`，但仍保持既有版本检查。没有看到取消/拒绝被新校验阻断。
- **错误优先级变化**：
  - 新建复用时 `verified` 位于目标校验和重复检查之前。来源文件缺失时，原本会返回 `library_duplicate` 或目标版本错误的请求，现在会先返回 503。新增后端用例恰好使用“同目标已有 pending”的场景，验证了 503 优先于 409 duplicate；真实“新目标”场景由 U06 浏览器用例覆盖。
  - 批准时 `current` 先于 `verified`，所以政策/目标范围冲突仍先返回 409 scope，再到来源文件 503。这一顺序合理。
  - 这些是错误优先级变化，不产生错误写入；所有失败都发生在目标状态修改之前。
- **性能/可用性**：每个新复用和每个批准现在都会读取并解码最多 64 MiB 的来源文件，且 `authorize` 持有 workspace 行锁。它不会扩大权限，但会延长锁持有时间和请求耗时；这是满足“重新校验来源完整性”的代价，建议在运行观察中保留。原设计和既有 `create_asset`/`preview`/`download` 已有同类文件读取模式，不属于新的越权读取。
- **无过度扩张**：没有新增永久撤销、跨团队资料授权、验收数量、角色权限或链状态变更；没有新增端点或迁移；没有改变“策略过滤不是永久撤销”的原边界。

### 2.4 构建目录观察

`apps/api/build/lib/app/services/accepted_library.py` 和 `apps/api/build/lib/app/routes/accepted_library.py` 仍保留旧签名（`create_reuse` 没有 `root`，`decide` 没有 `root`），未随本次修改同步。该目录在仓库中被跟踪，但不属于 N 门禁产物清单；本轮未发现运行时、测试或脚本引用它。**若发布或独立构建实际使用 `apps/api/build/lib`，必须重新生成，不能把当前 N 源码通过等同于该旧副本已更新。** 这不在本轮 N 门禁重签范围内，但应作为发布前检查项保留。

## 3. 测试证据复核

### 3.1 证据清单

| 证据 | 结果 | 位置/说明 |
|---|---|---|
| 新增后端回归（本次独立重跑） | `1 passed, 1 warning in 5.27s` | 在真实 PostgreSQL 随机 `test_<uuid>` schema 上运行，使用仓库外临时 `basetemp` 并在结束后删除；命令见下 |
| `test_accepted_library.py` 全套 | `59 passed, 1 warning in 200.59s` | `.runtime/long-task/round-078/accepted-library-pytest.log`（12:06:01）；当前收集确认为 59 项，包含新增用例 |
| N 后端完整套件 | `61 passed, 3 warnings in 194.31s` | `.runtime/long-task/round-078/n-gate-backend.log`（12:13:17）；当前收集确认 `test_accepted_library.py` 59 项 + `test_acceptance_n_20261117.py` 2 项 = 61 项 |
| N 真实浏览器用例 | `1 passed (13.2s)` | `.runtime/long-task/round-078/n-gate-browser.log`（12:13:35）；`acceptance-n-20261117.spec.ts` 未修改，且不含来源失效断言 |
| U06 真实浏览器来源失效用例 | `1 passed (12.7s)` | `.runtime/long-task/round-078/u06-reuse-source-loss.log`（12:06:38）；`u06-accepted-library.spec.ts` 第 299—363 行 |
| U01—U06 合并浏览器复跑 | `8 passed (1.4m)` | `.runtime/long-task/round-078/u01-u06-with-u06-reuse-source-loss.log`（12:08:05），包含 U06 扩展断言 |
| 全量 881 项浏览器 | `877 passed, 4 skipped (22.7m)` | `.runtime/long-task/round-077/full-e2e-current.log`（结束 12:00:41）；**完成时间早于 12:02 的后端改动和 12:06 的 U06 断言扩展，不能作为本次新断言证据** |

独立重跑命令（未打印任何口令；`TEST_DATABASE_URL` 取自本机 `DATABASE_URL`）：

```powershell
. scripts/common.ps1
Read-LocalEnvironment
$env:TEST_DATABASE_URL=$env:DATABASE_URL
$env:PYTHONPATH='apps/api'
.venv\Scripts\python.exe -m pytest apps/api/tests/test_accepted_library.py::test_source_loss_blocks_new_and_pending_reuse_but_allows_cancel -q
```

### 3.2 覆盖矩阵与遗漏

| 需求/边界 | 后端证据 | 浏览器证据 | 结论 |
|---|---|---|---|
| 删除真实源文件后预览失败 | 既有预览/存储测试 + 新增用例的前置环境 | U06：品牌/创作者预览 503，创作者页显示“预览不可用” | 已覆盖 |
| 删除真实源文件后旧批准下载失败 | 既有下载/完整性测试 | U06：品牌/创作者已批准下载 503，页面显示错误码 | 已覆盖 |
| 删除真实源文件后新复用被拒绝 | 新增用例：同目标已有 pending，返回 503（验证 `verified` 先于 duplicate） | U06：独立新目标 `/reuses` 返回 503 | 已覆盖（后端用例本身是重复目标场景，真实新目标由 U06 覆盖） |
| 删除真实源文件后待审批批准被拒绝 | 新增用例：`approve` 返回 503 | U06：相同请求返回 503 | 已覆盖 |
| 删除真实源文件后待审批仍可取消 | 新增用例：取消成功、状态 cancelled | U06：取消成功、状态 cancelled | 已覆盖 |
| 删除真实源文件后待审批仍可拒绝 | 代码核对：拒绝不调用 `verified` | 无新增断言 | 未直接覆盖，仅代码级成立 |
| 删除真实源文件后幂等重放仍返回原结果 | 代码核对：`replay` 在 `verified` 之前 | 无新增断言 | 未直接覆盖，仅代码级成立 |
| 来源文件损坏（非删除）时新复用/批准返回 409 | 既有预览/下载/登记完整性测试；新路径无专门用例 | 无 | 核心实现由同一 `verified` 路径保证，但新路径未单独断言 |
| 来源文件失效后的重新登记来源校验 | 既有 `create_asset -> resources` 实现，无本次新增用例 | 无 | 仍属 U06 统一链待补项；`docs/acceptance/2026-12-17-U01-U06-nine-role-independent-audit.md` 与 `docs/开发顺序与联调放行.md` 仍列为剩余 |
| 新复用/批准 503 的页面反馈 | — | 仅 API 断言，未点击申请/批准表单；实际前端 5xx 提示见 5.2 | 未覆盖，且文案与实际不符 |

**测试证据结论**：

- 核心新行为（新复用/待审批批准被 503 阻断、取消仍可用）有真实 PostgreSQL 后端回归、N 后端完整套件和 U06 真实浏览器证据，**足以支撑 N 原限定业务门禁的核心部分**。
- N 自身浏览器用例 `acceptance-n-20261117.spec.ts` 未新增新断言；如果把“N 真实浏览器用例通过”直接当作“新浏览器路径已验证”，属于夸大。必须引用 U06 浏览器日志或补充 N 断言。
- 拒绝、幂等重放、损坏源、独立新目标的后端断言未新增；这些是建议补强项，不是本轮核心阻断项，但不应在报告或证书中表述为已被测试覆盖。
- 全量 881 项结果早于本次代码/用例改动，不能替代本轮定向证据，也不能被描述为已覆盖最终的新复用/批准 503 断言。

## 4. 产物散列与门禁影响

### 4.1 N 门禁产物中实际受影响文件

当前计算（SHA-256）与 `docs/acceptance/NOP-closure-gate.json` 中 N 记录对比：

| 文件 | 证书记录值 | 当前 SHA-256 | 结论 |
|---|---|---|---|
| `apps/api/app/services/accepted_library.py` | `ff22aa8f863899eb9212c5b15dbaf10972d6f8a9e410704b0c31831975732162` | `3b9f4a72717294f9b19cf8366649f60e9c6f368e658108d62b6fbfde8fccf316` | 已变 |
| `apps/api/app/routes/accepted_library.py` | `3b28cfb8ae4dd3c8b0ee3cc56dcdb6070724a22e452bd854a8d704d3bcb8fc1b` | `9d7be763e8ec9b35d448095d444fea89bdddec7c6ec7ac3ab8b3c58c8d85ef9e` | 已变 |
| `apps/api/tests/test_accepted_library.py` | `c3cb56512d050d747b7cf21c91b89709811546f7f0a5e18efee84b5482ab8e30` | `de7b938f108453fc22e48f20db3e5045210e991fc84c8be2812c676603218605` | 已变 |

N 清单共 16 项，其余 13 项当前均与证书一致。N 证书仍写 `decision: accepted`，但按散列绑定已失效（3/16 不一致），**当前不能当作有效 N 门禁**。

被复核的其余当前散列：

| 文件 | 当前 SHA-256 | 备注 |
|---|---|---|
| `tests/e2e/u06-accepted-library.spec.ts` | `1e0ad35154bbdd618f23de97423109b18eab603e6cf250fbeced9091342351c9` | 不在 N 门禁清单；U06 证据 |
| `tests/e2e/acceptance-n-20261117.spec.ts` | `9b588b0adaf6421b880b8d815745774b2ef2a8581b35ce862e0e304442fa7ac1` | 与 N 证书一致，未修改 |
| `apps/api/tests/test_acceptance_n_20261117.py` | `4bcce6639035c0656a8ecccb1566ee74baa370bfe74955cf3fc9e0764c11b071` | 与 N 证书一致，未修改 |
| `apps/api/tests/conftest.py` | `91d770077be24b010ec4c5cad72f890e437ed55a5158c720f64a7f57ecb18ddf` | 与 N/O/P 证书一致 |
| `tests/e2e/helpers/platform-api.ts` | `52563f2f6d06a043cf8dd155bb8bd3ccbd6ec16dcf4603520d40d49ad7b0e10f` | 与 N/O/P 证书一致 |
| `docs/module-01-contract.md` | `62d25e9ebe543d48d9a0704b2ddfee14c874bc30c88d2653091f72512147c034` | 文档，不在 NOP 产物清单 |
| `docs/功能说明.md` | `6a11cd89b0f7a40faacfd0aa0deb81b78d79de34f3df401850130225b89b3464` | 文档，不在 NOP 产物清单 |

### 4.2 O/P 与其他包

- **O 包**：18 项产物全部与 `NOP-closure-gate.json` 一致，**不受本次业务改动影响**。
- **P 包**：18 项产物全部与证书一致，**不受本次业务改动影响**。
- **G/H/I 包**：`docs/acceptance/GHI-execution-gate.json` 的 H 产物清单（第 67—68 行）也包含 `accepted_library.py` 服务和路由，且记录的正是旧散列；这两项现在失配。**因此从证书哈希角度，不能笼统说“其他包都不受影响”。** 但：
  - 该 GHI 证书在本次改动前就已经因 `models.py`、`generated-api.d.ts`、`brand_closure.py`、`task-workspace.tsx` 等其他产物失配而处于历史状态；
  - H 的业务行为没有新增端点或流程变化，N 的收紧只会在 N 的成果复用/审批路径触发；
  - 本轮不重签 GHI，也不把 N 重签扩大为 H/G 业务验收；
  - 若后续要重签 GHI，必须把这两项新散列、H 相关回归与浏览器证据一并复核，不能只复制 N 的重签结果。
- **JK 与 A 门禁**：当前产物散列均匹配；未因本次改动变化。
- **B/C/DEF/LM 等其他门禁**：在本次改动前已有与本范围无关的失配项；本报告不改写、不推断其业务状态。
- **结论**：O/P 不受影响；N 自身 3 项失效；GHI 的 H 清单新增 2 项与本改动相关的失配（该门禁此前已失效）。N 重签不能声称“已恢复所有旧包门禁”。

### 4.3 若重签 `NOP-closure-gate.json` 需要的字段与证据（仅说明，本轮不修改）

按现有证书结构（`docs/acceptance/NOP-closure-gate.json`）和 2026-12-17 兼容复签的先例，稳妥做法是：

1. `packages.N.artifacts`：只把上表 3 项更新为当前 SHA-256；其余 13 项保持不变。
2. `packages.N.decision`：保持 `"accepted"`；`apiVerified`、`browserVerified`、`reviewed` 保持 `true`。
3. `packages.N.limitations`：建议明确记录本次证据边界，例如“本轮新增来源失效拦截的真实浏览器证据来自 `tests/e2e/u06-accepted-library.spec.ts`，该文件不在 N 原产物清单；N 原浏览器用例未新增该断言；新复用/批准 503 的页面反馈未单独验证”。是否把未直接覆盖的拒绝/重放/损坏源测试列为限制，由签发人明确决定，不能默默省略。
4. `verified_at`：更新为本次重签时间；把原值保留到 `previous_verified_at`（当前为 `2026-11-21T15:39:46.490Z`），并明确本次只重签 N。若为了不误导 O/P 而保留顶层旧时间，也必须在新增复验记录中说明；不能只改时间而不说明范围。
5. 新增一个与 `compatibility_recheck`/`fixture_recheck` 同类的复验记录（例如 `source_revalidation_recheck`），至少包含：
   - `report`：指向本报告；
   - `date_utc` 与一句范围说明（N 来源文件失效后新复用/审批，原业务范围）；
   - `updated_artifacts.N`：列出上述 3 项；
   - 证据日志：新增后端回归、61 项 N 后端完整套件、N 浏览器 1 项、U06 浏览器 1 项（及 8 项合并复跑）、本次独立单测结果；
   - 明确说明 O/P 18/18 散列未变、未重跑；GHI 的 H 清单也引用这两项，尚未重签。
6. 不修改 `packages.O`、`packages.P` 的产物、decision 或证据；不因为 `N` 重签而把 O/P 的旧证据表述为本次已重跑。
7. 重新校验 N 全部 16 项散列均一致后，才写入新的 `verified_at`；本报告只记录字段与证据要求，不代替签发人执行。

## 5. 文档一致性审查

### 5.1 `docs/module-01-contract.md`

第 157 行新增：“reuse creation and approval also recheck source file integrity, so missing/corrupt source rejects new reuse or approval while a pending request may still be cancelled or rejected for cleanup”。与当前 API 行为一致：

- 缺失/损坏来源会拒绝新复用或批准（503/409）；
- 待审批仍可取消或拒绝；
- 没有声称永久撤销，也没有改变原权限/边界。

可选的精确化：该句没有点出“完全相同 request_id/body 的幂等重放仍在重放阶段返回原结果”，而同一合同前文已有“Current workspace membership precedes idempotent replay”。为避免读者误认为重放也会被新校验拦截，建议后续补一句重放例外。这属于可读性改进，不是本次错误。

### 5.2 `docs/功能说明.md`

- 第 34.3 节第 942 行：“新申请和批准也会重新核对来源文件；来源缺失或损坏时不能创建或批准新用途，页面显示对应的不可用错误。已存在的待审批申请仍可由有权成员取消或由管理者拒绝，以便清理，不会生成新的有效批准。”
- **前半句的 API 行为准确**：不能创建或批准新用途；待审批仍可取消或拒绝；不会生成新的有效批准。
- **“页面显示对应的不可用错误”不准确**：
  - `apps/web/src/components/accepted-library/content.tsx:129—130` 按 `LibraryCommand.state` 分类；`domain.ts:27` 对 `create=true` 的 5xx 设为 `unknown`，对非创建 5xx 设为 `blocked`。
  - 新复用返回 503 时，页面错误为“结果未知，仅可重试完全相同的原请求”，并保留重放按钮；不显示 `library_storage_unavailable`。
  - 待审批批准返回 503 时，页面错误为“当前版本或范围已变化，本次确认停用；草稿保留，请重读并显式核对”，并触发重新读取；实际原因不是范围变化，而是来源存储 503。
  - 只有预览（显示“预览不可用”）和下载（显示“操作未完成：library_storage_unavailable”）有当前浏览器断言，见 U06 用例第 354、362 行。
- 因此，**要么把第 942 行收窄为“接口拒绝并返回来源存储/资源错误；下载用途包时页面显示错误码”，要么先修正前端 5xx 分类并补真实页面断言，才能保留“页面显示对应的不可用错误”**。后者会新增前端文件改动，属于比当前后端收紧更大的变更，本轮不建议在未复核前顺带扩张。
- 变更日志第 171 行“来源缺失或损坏时拒绝申请/批准，待审批仍可取消”没有页面表述，基本准确；但“拒绝”路径本轮也无新增测试，只有代码级成立。
- 除此之外，未发现第 34.3/34.4 节或本次新增变更日志有夸大实现范围、永久撤销或跨团队授权的表述。

### 5.3 既有独立关闭复核的绑定状态

`docs/acceptance/2026-12-18-U01-U06-nine-role-closure-review.md` 的结论（U01—U06 全部 `partial`、九角色计数不变）保持；但其第 7 节的源码绑定已被本次改动打破：

- 该报告记录 `tests/e2e/u06-accepted-library.spec.ts` 为 294 行、SHA-256 `8375e4f010da5bb86431a1ee59315b8bf3c9ca1e589cacee284cb290172e1785`；当前为 367 行、`1e0ad35154bbdd618f23de97423109b18eab603e6cf250fbeced9091342351c9`。
- 该报告记录 `apps/api/tests/test_accepted_library.py` 为 621 行、SHA-256 `c3cb56512d050d747b7cf21c91b89709811546f7f0a5e18efee84b5482ab8e30`；当前为 636 行、`de7b938f108453fc22e48f20db3e5045210e991fc84c8be2812c676603218605`。
- 该报告记录 `docs/开发顺序与联调放行.md` 的 SHA-256 为 `cc7ccf2e...`；当前为 `15e0436cdc8606ae46e95b1af66619a2975b6d724c68cf787dfdc81076deb2b7`。

因此：**该报告的结论仍可作为“当前不能上调角色/六链计数”的结论引用，但其“当前工作树哈希绑定”已经过期，不能继续声称其哈希表对应当前源码。** 若要把本次新增证据纳入正式源码绑定，需要另写新的独立复核记录；本报告只重签 N 的限定业务门禁依据，不替代 U06 整链关闭复核。

`docs/acceptance/2026-12-17-U01-U06-nine-role-independent-audit.md` 已在 2026-12-18 追加本次新增证据，但仍把“来源失效后的重新登记来源校验/U06 完整表单”等列为待补；与本报告判断一致：新增证据只缩小了子缺口，不构成 U06 整链关闭。

## 6. 独立性与限制

- 本次只独立重跑了新增的后端单测；**没有重跑** N 的 61 项完整后端套件、N 浏览器、U06 浏览器或全量 881 项浏览器；这些以现有日志和当前测试收集数核对。日志对应的测试文件次数与当前收集数一致（59+2=61），但日志没有记录每个文件当时的 SHA-256。
- 本次没有运行 Windows 宿主符号链接的实际创建测试；该既有跳过项属于 R 宿主安全清单，未因本轮 N 重签视为通过。
- 本报告不是提交级绑定；当前工作树含大量其他未提交变化，N 源码与测试的散列只能绑定到当前工作树，不能声称绑定到某个提交。
- 本报告不修改 `docs/acceptance/NOP-closure-gate.json`、GHI 证书、任何角色/链计数文件或既有报告。角色分母保持品牌端 4、创作者端 4、平台管理端 1；现有角色计数 0/4、0/4、0/1 不变。
- `apps/api/build/lib` 旧副本、前端 5xx 文案、GHI 已失配等其他问题均已在本报告记录；它们不应被本次 N 重签悄悄视为已解决。

## 7. 最终判定与最少必要动作

### 判定

**N 包可以按原限定业务范围重签为 `accepted`（附条件，核心后端无需再改）。** 本次修改属于 N 原“来源完整性/复用审批”边界内的安全收紧，不新增端点、迁移、角色或链能力；新增测试和 U06 真实浏览器证据证明核心输入文件失效后被拦截且待审批可取消。不能由此上调任何角色或六链计数，也不能关闭 U06 整链。

### 必须补项（重签前/重签记录中）

1. **文档/页面一致性**：修正 `docs/功能说明.md:942` 的“页面显示对应的不可用错误”，或修正前端 5xx 分类并补新复用/批准 503 的真实页面断言；不得保留与实际不符的表述。
2. **N 浏览器证据边界**：重签记录中必须明确新行为的真实浏览器证据来自 `tests/e2e/u06-accepted-library.spec.ts` 的日志（或把等价断言补进 `acceptance-n-20261117.spec.ts` 后重跑），不能写成 N 原浏览器用例已覆盖新行为。

### 建议补强（非阻断，但不应表述为已覆盖）

- 后端补“来源失效后拒绝仍成功”“来源失效后幂等重放仍返回原结果”“来源损坏（409）时新复用/批准”“使用独立新目标的新复用”断言。
- 后端补“来源文件失效后重新登记来源校验”的用例，供 U06 统一链使用；这属于 U06 整链剩余项，不是 N 门禁原范围。
- 如后续修改前端错误提示，需把相关前端产物纳入相应门禁并重新跑真实浏览器。
- 发布前确认不会使用 `apps/api/build/lib` 的旧副本；若使用则重新生成。

### 对任务问题的直接回答

- **可否重签**：可以按原限定范围重签为 `accepted`，但先完成上述两项必须收口；不需为本次扩展角色/六链或重签 GHI。
- **61 后端 + 1 浏览器是否足够**：61 项后端（含新增回归）足以支撑核心后端行为；仅 1 条 N 浏览器不足，因为 N 浏览器用例未断言新的来源失效路径。合并 U06 真实浏览器日志后，**足以支撑 N 原限定业务门禁**；仍不足以支撑 U06 整链关闭、页面新复用/批准的错误反馈或任何角色/链计数上调。
- **不得上调**：品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）；U01—U06 全部 `partial`；现有独立关闭复核结论保持。
