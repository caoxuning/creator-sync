# A 门禁源码漂移独立审计（2026-12-18）

## 0. 结论

- 本报告为独立只读审计，只新建本文件；未修改生成物、测试、业务代码、A/N 门禁或 state，未提交/推送/切分支。
- **结论：A 门禁可以在重新生成架构产物并完成校验后安全重签；当前不能直接宣称 A 已与当前源码绑定。**
  - 当前 `docs/acceptance/A-design-gate.json` 仍为 `accepted`，12 项 artifact 与当前文件全部一致，`source_hash` 为 `d993e12e...`；工作树中的 A 门禁和 5 个生成物相对 HEAD 已有 2026-12-17T18:00:03Z 的未提交更新，这一版自身是内部一致的。
  - 但 `scripts/export_architecture.py --check` 当前退出码为 1，报告 `02-page-map.md`、`03-api-map.md`、`04-data-dictionary.md`、`05-domain-er.md`、`inventory.json` 漂移；独立计算当前权威 `source_hash` 为 `9867a958...`，内容 hash 为 `6db97d89...`，与生成物中的 `d993e12e...` / `5f6d6323...` 不同。
- **漂移来源已被隔离证明为 N 包的两处生产源码**：`apps/api/app/services/accepted_library.py` 与 `apps/api/app/routes/accepted_library.py`（2026-12-18 12:02 的 N 来源重新校验改动）。把这两个文件替换为 HEAD 版本后，按 A 源码集合重算的 `source_hash` 精确等于 `d993e12e...`；其余当前生产源码均已包含在 A 的 d993 快照中。
- **重新生成是安全的**：在内存中按当前源码重新生成 5 个产物，与当前产物相比只有 `Content SHA256` 头部和 `inventory.revision.source_hash/content_hash` 变化；API 操作数、业务操作数、页面数、表数、字段数、外键数均未变，页面/API/表/ER 条目没有新增、删除或改写。
- **N 门禁仍然成立**：当前 N 的 16 项 artifact 全部与工作树一致，N 决定仍为 `accepted`，`source_revalidation` 记录指向已完成的独立复核；N 重新验收发生在本次 N 源码改动之后。A 的重新生成/重签不改变任何 N artifact，因此不需要为 A 重签重新跑 N 验收；但 N 门禁中“重新登记来源校验仍是 U06 开放缺口”的限制文字已被当前 U06 证据超越，属于记录文字滞后，不是 N 哈希失效。
- **最小前置条件**：先运行生成器（不是 `--check`）写出 5 个生成物；确认差异只包含 hash 头部；运行生成器 `--check` 和 `check-architecture.mjs` 无错误后，再用 `check-architecture.mjs --record` 重签 A。不要先运行 `--record`，也不要把单独一次 `check-architecture.mjs` 退出码 0 当作源码已绑定。

## 1. 当前检查结果（只读命令）

### 1.1 `export_architecture.py --check`

```text
Architecture inventory drift: 02-page-map.md, 03-api-map.md, 04-data-dictionary.md, 05-domain-er.md, inventory.json
{"api_operations":284,"business_operations":282,"fields":916,"foreign_key_constraints":229,"health_operations":2,"pages":50,"tables":82}
EXPORT_EXIT=1
```

- 命令：`.venv\Scripts\python.exe scripts\export_architecture.py --check`。
- 当前生成物的内容 SHA-256 头部仍为 `5f6d632355c2de995fcc05e034e6d92ca03c537939c0dab034c8b51a9e559b62`；`inventory.json` 中 `source_hash` 仍为 `d993e12e2ecc1a07e29eb9400ebab5700e894ef251a3a78df432ef1a906aac32`。
- 当前源码独立计算（不写入）：`source_hash=9867a95806d9f3adc13da86901a50f0dd30e68e49a912fae6aa3140360467b2f`，`content_hash=6db97d8915a269929cf40e95e68d2404c98ad7be7d006aa6e14c46c3200dc14c`。

### 1.2 `check-architecture.mjs` 的通过不能证明源码一致

- 命令：`node scripts\check-architecture.mjs`，输出 `errors: []`，退出码 0；但返回的 `sourceHash` 是 `d993e12e...`。
- 原因：该脚本只读取现有 `docs/architecture/generated/inventory.json` 并在第 61 行返回 `inventory.revision.source_hash`，不重新计算源码哈希。`--record` 分支才在第 71 行再调用 `export_architecture.py --check`；当前直接运行 `--record` 会因其内部检查失败而退出，不会写入 A 门禁。
- 因此当前状态应表述为：**A 门禁内部 artifact 完整、但源码绑定落后**；不能表述为“架构校验通过，A 与当前源码一致”。

## 2. A/N 门禁当前状态

| 门禁 | 当前值/核对结果 |
|---|---|
| A `decision` | `accepted` |
| A `verified_at` | `2026-12-17T18:00:03.522Z` |
| A `source_hash` | `d993e12e2ecc1a07e29eb9400ebab5700e894ef251a3a78df432ef1a906aac32` |
| A artifacts | 12/12 当前文件 SHA-256 一致 |
| N `decision` | `accepted` |
| N `verified_at` | `2026-12-18T04:18:53Z` |
| N artifacts | 16/16 当前文件 SHA-256 一致 |
| N `source_revalidation` | 指向 `docs/acceptance/2026-12-18-N-source-revalidation-review.md`；`updated_artifacts.N` 列出 service、route、`test_accepted_library.py` 三项 |
| O/P artifacts | 18/18、18/18 当前文件一致（本轮未重跑） |

A 门禁 artifact 清单包括 7 份手工架构文档/清单和 5 个生成物；当前 12 项全部匹配，说明上一轮 d993 重签时生成物与 A 证书自身一致。当前失配只在“当前源码 → 生成物 source_hash”这一层。

## 3. 漂移原因与影响面

### 3.1 源码集合与时间线

A 的 `source_hash` 由 `export_architecture.py:216-221` 收集文件、`:229-231` 生成 `source_hash/content_hash`，集合为：

- `apps/api/app/**/*.py`
- `apps/api/migrations/**/*.py`
- `apps/web/src/app/**/*.tsx` 和 `*.ts`
- `scripts/export_architecture.py` 自身

它不包含测试、E2E 或 `docs/`。因此 `docs/功能说明.md`、`docs/module-01-contract.md`、`tests/e2e/u06-accepted-library.spec.ts` 等的修改不会进入 A `source_hash`。

以 A 快照时间 `2026-12-18 02:00:03`（本地）检查，A 集合内只有以下两个文件的 mtime 晚于该快照：

| 文件 | mtime（本地） | SHA-256 | 是否进入 N 门禁 |
|---|---|---|---|
| `apps/api/app/services/accepted_library.py` | 2026-12-18 12:02:19 | `3b9f4a72717294f9b19cf8366649f60e9c6f368e658108d62b6fbfde8fccf316` | 是 |
| `apps/api/app/routes/accepted_library.py` | 2026-12-18 12:02:19 | `9d7be763e8ec9b35d448095d444fea89bdddec7c6ec7ac3ab8b3c58c8d85ef9e` | 是 |

`apps/api/app/routes/brand.py`（mtime 2026-12-17 02:37）与 `apps/web/src/app/**` 虽相对 HEAD 有未提交改动，但都早于 A 快照，已被包含在 d993 中；它们不是本次 A→当前源码的增量。`test_accepted_library.py` 也改了，但不属于 A 的源码集合（它属于 N 门禁）。

### 3.2 可复现的源码归因

在内存中按 A 的源码集合重算，并把上述两个 N 文件替换为 HEAD 版本：

```text
CURRENT=9867a95806d9f3adc13da86901a50f0dd30e68e49a912fae6aa3140360467b2f
HEAD_VERSION_OF_TWO_FILES=d993e12e2ecc1a07e29eb9400ebab5700e894ef251a3a78df432ef1a906aac32
A_GATE_D993=d993e12e2ecc1a07e29eb9400ebab5700e894ef251a3a78df432ef1a906aac32
```

这证明：**除这两个 N 文件外，当前 A 源码集合与 A 门禁 d993 快照完全一致**。也就是说，本次 A 漂移不是新的未归属业务改动，而是已通过 N 独立复核并已重签 N 的同一对文件；没有发现其他生产源码在 A 快照后发生变化。

### 3.3 重新生成的语义差异

在内存中渲染当前源码的 5 个生成物，与工作树中的文件逐项比较：

- 4 个 Markdown 文件只有第 5 行 `Content SHA256` 变化，其余页面/API/数据字典/ER 内容不变；
- `inventory.json` 只有 `revision.content_hash` 与 `revision.source_hash` 变化；
- 当前/预期 counts 均为：`pages=50`、`api_operations=284`、`business_operations=282`、`health_operations=2`、`tables=82`、`fields=916`、`foreign_key_constraints=229`；
- 没有新增/删除/修改 API 路径、页面、表或字段。

预期生成物 SHA-256（用于重生成后核对；若环境变化以实际为准）：

| 文件 | 预期 SHA-256 |
|---|---|
| `docs/architecture/generated/02-page-map.md` | `8761b23a557c1195461700495c4c8ad7b9d60a755a8bf09bafd237933a73fe8e` |
| `docs/architecture/generated/03-api-map.md` | `542ffaac46990cc06cb687eac9fd7a1c58df87fee265f631c8d3a04eb7701448` |
| `docs/architecture/generated/04-data-dictionary.md` | `1414da1f164e841db3be85934be9a3ab0c4b382e67ec98d5d2511c24ded4711a` |
| `docs/architecture/generated/05-domain-er.md` | `7c4ceceb15626011aaa9d1ab46f3b8ede81c44d14fa8b9255844c31801522369` |
| `docs/architecture/generated/inventory.json` | `6f632e011db95186f9f156dd8b7637d214c640d7a479f1dc8efbafc86b514fe3` |

## 4. 可重签结论与最小前置条件

### 4.1 结论

**可重签 A。** 当前没有发现需要先改业务代码、先补测试或先改设计文档的阻断项。N 已经独立复核并重签，且 N artifact 与当前源码一致；A 重新生成后的业务内容与之前相同。重签只是把 A 的源码绑定从 d993 推进到 9867，并记录新的生成物 hash。

不建议只改 `A-design-gate.json` 的 `source_hash` 而跳过生成物；也不建议只运行 `check-architecture.mjs` 后宣称通过。应使用现有生成器和 `--record` 流程。

### 4.2 最小前置条件

1. 确认当前工作树只有预期的 5 个生成物会发生内容变化（运行后看 `git diff`）；不要同时修改测试/业务源码。
2. 运行 `scripts/export_architecture.py`（不带 `--check`）重新生成 5 个文件。
3. 运行 `scripts/export_architecture.py --check`，必须退出 0，不再列出 drift。
4. 运行 `node scripts/check-architecture.mjs`，`errors` 必须为空，`sourceHash` 应为 `9867a958...`。
5. 再运行 `node scripts/check-architecture.mjs --record` 更新 A 门禁；它会再次内部运行生成器 `--check`，并写入 `source_hash=9867...` 和 12 项 artifact 新 hash。
6. 重跑 `node scripts/check-architecture.mjs` 复核 A 门禁与生成物；可选运行项目中心 `architecture-gate` 相关测试。
7. 不需要因此重跑 N/O/P 业务测试，不需要修改 N/O/P 门禁，不需要提升任何角色/链计数。

### 4.3 建议命令（从仓库根目录运行）

```powershell
cd E:\brand-creator-sync
$env:PYTHONPATH = 'apps/api'

# 1) 先重新生成；此步会写 5 个生成物
.venv\Scripts\python.exe scripts\export_architecture.py

# 2) 生成后必须通过；当前未生成前该命令会退出 1
.venv\Scripts\python.exe scripts\export_architecture.py --check

# 3) 检查 A 结构、链接、trace、diagram FK
node scripts\check-architecture.mjs

# 4) 写入 A 门禁（source_hash + 12 项 artifacts + verified_at）
node scripts\check-architecture.mjs --record

# 5) 最终复核；期望 sourceHash=9867a958...，errors=[]
node scripts\check-architecture.mjs
```

可选检查：

```powershell
git diff -- docs/architecture/generated docs/acceptance/A-design-gate.json
node --test apps/web/tests/project-center-server.test.mjs
```

`--record` 之前不要运行它；当前它会因内部 `export_architecture.py --check` 失败而中止，不会写 A。生成后应确认 `inventory.json` 的 `source_hash` 为 `9867a958...`、`content_hash` 为 `6db97d89...`。

## 5. N 门禁是否仍成立

| 检查项 | 结果 |
|---|---|
| N artifacts | 16/16 与当前文件一致；含 `accepted_library.py` 服务/路由、`test_accepted_library.py`、`test_acceptance_n_20261117.py`、`acceptance-n-20261117.spec.ts` 等 |
| N decision | 仍为 `accepted`，`apiVerified/browserVerified/reviewed` 均为 true |
| N source revalidation | 已记录；报告为 `docs/acceptance/2026-12-18-N-source-revalidation-review.md`，其结论是 N 可按原限定范围重签 |
| N 证据 | N 后端 61 passed（`test_accepted_library.py` 59 + `test_acceptance_n_20261117.py` 2）、N 浏览器 1 passed；当前 U06 来源失效/重新登记真实浏览器和 885 全量也通过（`.runtime/long-task/round-113/full-e2e-current.log`，881/0/4） |
| 改动时间线 | N 两处生产源码在 2026-12-18 12:02 修改；N 门禁在 2026-12-18 04:18（本地 12:18）重签；之后没有新的 N artifact 变化 |

**结论：N 不因当前 A 源码漂移而失效。** A 的重新生成只写 `docs/architecture/generated` 和（通过 `--record`）`A-design-gate.json`；这些文件不在 N 的 16 项 artifact 清单中。A 重签后 N 仍成立，不需要因 A 重签重跑 N 测试或重签 N。

**需要记录的 N 限制文字滞后**：`NOP-closure-gate.json` 的 `source_revalidation.limitations` 仍写“Re-registration source validation remains an open U06 unified-chain gap”。当前 `tests/e2e/u06-accepted-library.spec.ts:365-411` 已加入来源失效后重新登记拒绝断言，并进入 round-113 通过；该限制已过时（是保守性文字滞后，不会使 N 的哈希或已接受范围失效）。本轮不改 N 门禁；后续若因独立记录同步而编辑 N 门禁，应一并更正该限制，不能继续把它当作当前未覆盖项。前述限制中“来源失效后重放/拒绝仅代码复核”等仍需按现状保留或重新评估。

## 6. 风险、边界与不做的事

1. **`check-architecture.mjs` 的 0 退出码不等于源码绑定**：它只校验现有 inventory/文档结构并回显 inventory 的 `source_hash`；必须以 `export_architecture.py --check` 和 `inventory.source_hash` 为准。
2. **A 设计门禁不等于业务/安全/整链验收**：A 只做架构设计产物快照。本次重签不改变 U01—U06、九角色、N/O/P 业务验收结论，也不改变角色计数。
3. **GHI 的 H 清单同一 N 源码**：`GHI-execution-gate.json` 的 H artifact 清单也包含 `accepted_library.py` 服务/路由，当前仍记录旧 d993 时代的 N 源码散列；它在本次改动之前就已因其他产物失配而处于历史状态。本审计不重签 GHI；A/N 重签不应被表述为恢复了 GHI。
4. **同步项**：`docs/verification.md` 第 9 行仍记录“A 生成物与当前源码 hash 漂移”，A 重签成功后应单独更新该记录与项目中心/开发顺序中可能残留的 A 状态说明；这不构成 A 重签前置条件。
5. **未执行的动作**：本轮没有运行生成器（写模式）、没有运行 `--record`、没有重跑 885 全量或 N/O/P 测试；所有结论来自当前证据、只读 `--check`、独立源码哈希复算和内存差异核对。885 全量结果引用 round-113（881/0/4）。
6. **环境限制**：本机未验证 Docker Hub 完整栈；A 生成只需本地 Python/Node 与源码，不连接数据库，不修改业务数据。

## 7. 证据文件与散列

| 文件 | 当前 SHA-256 / 结果 |
|---|---|
| `docs/acceptance/A-design-gate.json` | `fd25c391ec0fd91374ea588ed9ebc8784fcd92a4a07945c900876657d6f8b845`；source_hash `d993e12e...`；artifacts 12/12 一致 |
| `docs/acceptance/NOP-closure-gate.json` | `61a1e15fe416006eb19e37977c1b11ba5def1b02939613007325db348c31b986`；N/O/P artifacts 均一致 |
| `docs/architecture/generated/inventory.json` | `a639d024780f16db541719af62e8829192db3b2eb19ca3ecbfc4d7986a6d940f`；source_hash `d993e12e...`；content_hash `5f6d6323...` |
| `apps/api/app/services/accepted_library.py` | `3b9f4a72717294f9b19cf8366649f60e9c6f368e658108d62b6fbfde8fccf316` |
| `apps/api/app/routes/accepted_library.py` | `9d7be763e8ec9b35d448095d444fea89bdddec7c6ec7ac3ab8b3c58c8d85ef9e` |
| `apps/api/tests/test_accepted_library.py` | `de7b938f108453fc22e48f20db3e5045210e991fc84c8be2812c676603218605`（不在 A 源码集合，但在 N 门禁中） |
| `apps/api/app/routes/brand.py` | `96689d6b0281a61c1975938d0e7f7ad3884e3ec7cb6bb6ebf0039a1eb14ecb69`（早于 A 快照，已含在 d993 中） |
| `apps/web/src/app/dev/project/_server/catalog.ts` | `b0375c6c4d67f7524707367c4e83a911e92ba26f161f9ffcc159d97cf9dd5f37`（早于 A 快照，已含在 d993 中） |
| `scripts/export_architecture.py` | `559f76844d19cc93e5e327214904ef0d5e5d3356794cc733ce26b566d9ed21bc` |
| `scripts/check-architecture.mjs` | `5914b6abbf762749e6c76036feede3c8b51be2197d0d55e75a6651e513e1cae9` |

- 固定计数再确认：**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）**。
- 当前权威源码 hash：`9867a95806d9f3adc13da86901a50f0dd30e68e49a912fae6aa3140360467b2f`；当前权威内容 hash：`6db97d8915a269929cf40e95e68d2404c98ad7be7d006aa6e14c46c3200dc14c`。
- 本报告不修改任何门禁、生成物、测试、业务代码或 state；最终是否执行生成与 `--record` 由主控决定。
