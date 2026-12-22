# U01—U06 最终收尾审计（2026-12-21）

## 0. 结论

- 本报告为只读收尾审计；只新建本文件，未修改测试、业务代码、state、A/B 门禁或既有报告；未重跑完整 890/891，未提交。
- **按六份正式关闭复核和对应主控范围决策，U01—U06 可以视为本轮“U 收尾”完成：六条链均为“范围限定正式整链关闭”，不存在尚未关闭的 U 链。** 这不是无限定全链 `verified`，也不是 U01—U06 所有步骤/所有失败分支都在同一条链真实页面逐项通过。
- 固定角色计数保持**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）**；九角色关键流程范围限定交付（非角色完成）已独立复核，完整角色和平台管理员首次公共授权/完整平台矩阵仍未完成。
- **当前最需要注意的差异是证据时点，不是某个 U 链又出现未关闭功能：**
  - 最新完整通过的全量是 **round-117 的 890 项：886 通过、0 失败、4 跳过（23.6 分钟）**；U 收尾复核及六份关闭记录使用的就是该全量。
  - 当前工作树当前测试约 891 项；`round-123` 尝试为 **843 通过、39 失败、4 跳过、5 未运行（36.1 分钟）**，失败原因为本地 PostgreSQL 共享内存段权限错误（`could not open shared memory segment "Global/PostgreSQL.1198807396": Permission denied`）导致隔离 API 无法就绪，不是 U 断言回归。本地环境已恢复，但按本轮指令未重跑 890/891；因此**当前源码 891 全量仍没有通过证据**，最新通过全量仍是旧源码的 round-117 890。
  - 当前 A 门禁记录为 `accepted`、source hash `08da411b...`，但当前工作树实算 source hash 为 `f92fc244...`，`export_architecture.py --check` 报告 5 个生成物漂移（`inventory.json`、`02-page-map.md`、`03-api-map.md`、`04-data-dictionary.md`、`05-domain-er.md`）；A 门禁文件自身的产物 SHA-256 与当前文件一致，但生成物并非当前源码最新结果。**当前源码并未被 A 08da 门禁绑定。**
- 因此准确表述应为：**U01—U06 已按范围决策收尾（范围限定正式整链关闭）；当前源码 891 全量、当前源码 A 门禁和最终源码绑定仍需另行补齐，不能把“U 收尾”写成“当前工作树所有门禁/全量均通过”。**

## 1. 六条 U 链最终状态

| 链 | 最终状态与复核日期 | 关闭复核 / 范围决策 | 仍保留的范围边界（不得写成无限定全链） |
|---|---|---|---|
| U01 品牌计划采购 | **范围限定正式整链关闭**，2026-12-19 | `docs/acceptance/2026-12-19-U01-formal-closure-review.md`、`...-scope-decision.md` | S01—S03 的失败分支、S07 候选比较/有效期/并发、S08 全终止/归档只读/再采购、线下报价及角色生命周期按模块/后端/等价边界；不宣称 U01 同链全部失败分支真实页面覆盖 |
| U02 创作者经营接单 | **范围限定正式整链关闭**，2026-12-18 | `docs/acceptance/2026-12-18-U02-formal-closure-review.md`、`...-scope-decision.md` | 邀请过期、真实并发报价确认、S01/S02/S03/S06 若干失败分支按后端/模块等价边界；不得写成 U02 同链真实页面覆盖 |
| U03 团队策划制作 | **范围限定正式整链关闭**，2026-12-19 | `docs/acceptance/2026-12-19-U03-formal-closure-review.md`、`...-scope-decision.md` | 组合证据：统一隔离 API 链 + 模块真实页面专项；来源冻结沿用共享边界；S05 本人不可用时段、页面失败/冲突/迟到、角色生命周期按边界；不宣称 U03 统一链是同链真实页面主链 |
| U04 详情页创作返修 | **范围限定正式整链关闭**，2026-12-19 | `docs/acceptance/2026-12-19-U04-formal-closure-review.md`、`...-scope-decision.md` | 来源冻结（无双边合法来源修订）、视频 S10 独立 `formal-video`、图片区域模块/专项证据、角色阶段一/二全局边界；不宣称 U04 同链视频/图片区域/U04 专属权限失效 |
| U05 合作变更与费用 | **范围限定正式整链关闭**，2026-12-19 | `docs/acceptance/2026-12-19-U05-formal-closure-review.md`、`...-scope-decision.md` | 英文版变更、变更后任务关联、部分终止/财务/争议/变更差额凭据组合按模块/后端等价边界；不宣称 U05 同链全部财务/争议页面和终止写路径已覆盖 |
| U06 成果复用与新计划 | **范围限定正式整链关闭**，2026-12-19 | `docs/acceptance/2026-12-19-U06-formal-closure-review.md`、`...-scope-decision.md` | S01 上游验收、拒绝/取消/归档/政策修改、创作者 viewer 下载/导出来源、角色生命周期按边界；不宣称 U06 同链全表单真实页面覆盖 |

六份复核均明确：U 链关闭不等于九角色完成、不等于 U01—U06 整体完成、不等于无限定全链 verified。关闭记录与范围决策均未要求新增功能或测试；本轮不需要重开任一 U 链。

## 2. 当前证据核对

### 2.1 round-117 完整通过全量

- `.runtime/long-task/round-117/full-e2e-current.log`：`Running 890 tests`，结尾 `4 skipped`、`886 passed (23.6m)`。
- 当前 U 统一用例、角色生命周期阶段一/二、角色权限及平台模块均在该全量中通过；这是目前最新完整通过的全量。
- 六条 U 链关闭报告均引用此 890 全量及其时点的范围决策/源码快照；它们不是基于当前失败 891 全量作出的。

### 2.2 当前源码 891 失败

- `.runtime/long-task/round-123/full-e2e-current.log`：`Running 891 tests`，`843 passed (36.1m)`、`39 failed`、`4 skipped`、`5 did not run`。
- 失败机制为本地 PostgreSQL 共享内存权限；页面显示“数据库暂时不可用”，随后隔离平台 API 启动即退出；单跑同样失败（`.runtime/long-task/round-124/isolated-failures.log`）。`state.json` 记录待重启本地 DB 后复跑。
- 当前 891 相较 round-117 890 的差异落在项目中心 scoped 用例（round-123 出现 `project center shows scope-limited closure, boundaries and non-completion instead of stale release wording` 等更新后的项目中心测试）；不是新增 U 统一链断言或 U 业务代码改动。
- 本地环境已恢复但本轮按指令不重跑全量；**当前没有 891 全量通过日志**。因此不能把 round-117 的 890 通过写成“当前源码 891 全量已通过”。

### 2.3 A 门禁、项目中心与完整栈

- **A 门禁现状**：`docs/acceptance/A-design-gate.json` 为 `accepted`，`source_hash=08da411b542d4c08a436ac453dba2a1fb209f4a1d522a4f1d2863082a41cf93d`，`verified_at=2026-12-18T16:47:13Z`；其列出的产物与当前文件一致，`node scripts/check-architecture.mjs` 可读取该 inventory，但 `export_architecture.py --check` 退出 1 并报告 5 个生成物漂移；当前实算 source hash 为 `f92fc244459ffdaf99c4dbb3b4bb20afdc7dc07e3bc036ea6145d060a8eebea3`。当前 `apps/web/src/app/dev/project/_server/catalog.ts` 的修改时间晚于该门禁时点，说明项目中心/A 门禁之后工作树又有源码变化。**A 08da 不能被当作当前工作树 A 门禁绑定；需要重新生成/校验/评估重签，本轮按指令不修改门禁。**
- **项目中心 scoped**：`apps/web/src/app/dev/project/_server/catalog.ts:138-143` 当前把六链状态设为 `scoped`，focus 明确“U01—U06 六链范围限定正式整链关闭；九角色关键流程范围限定交付（非角色完成）”，角色计数为 0/4、0/4、0/1；相关 unit/e2e（`.runtime/long-task/round-120/`）已记录通过。该状态是项目中心当前文件事实，但仍受上述 A 门禁源码绑定漂移约束。
- **完整栈 c597**：`.runtime/bcp-full-stack-verify-c597654c6d54.result.json` 显示 `passed=true`、`stage=passed`、`coldBuild=true`、`skipPull=true`、`apiWorkerVerified=true`、`browserVerified=true`，日志 `.runtime/long-task/round-126/full-stack-cold-verify.log`；Docker Hub 本身仍不可达，通过的是离线导入官方基础镜像后的 `-SkipPull` 冷构建。该结果早于当前 `catalog.ts` 的最后修改/当前源码 hash 变化，故可作为“当前源码完整栈曾通过”的证据，但若要求绑定当前精确 source hash，仍需按当前源码条件复核；B 门禁按 `state.json` 尚未重签，不能把 B 全栈通过等同于 B 门禁已重签。

## 3. 当前源码 891 失败对 U 收尾的影响

- **不构成 U 链重新打开的依据。** 失败契约是本地 PostgreSQL 共享内存权限导致隔离 API 不可用，不是 U01—U06 的业务断言失败；六链的关闭复核和范围决策基于已通过且稳定的 round-117 890 全量，当前 U06/U04 等统一 spec 未在该失败后被改写。
- **但会影响“当前源码全量已通过”的宣称。** 当前源码 891 没有绿色全量，因此不能从 round-117 890 直接推导“当前工作树 891 全量通过”；U 收尾报告必须区分“六链按范围决策已关闭（证据时点 round-117 890）”和“当前源码 891 全量待复跑”。
- **也会影响当前源码门禁/源码绑定。** A 门禁 08da 与当前 source hash `f92f...` 漂移；若最终交付要求当前 source hash 的 A 门禁与当前全量同时成立，需要先重新生成/重签 A 门禁并完成当前 891 全量（或确认等价源码范围），否则只能写“U 收尾完成、当前源码全量/A 门禁绑定待补”，不能写“当前源码全部通过”。
- 环境已恢复不等于已重跑通过；在取得新的 891 完整通过日志前，最新完整通过全量仍是 round-117 890。

## 4. 遗留条件与未收尾项

### 4.1 U 项

**按六份范围决策，没有未关闭的 U 链或未收尾的 U 功能项。** 但以下不是“新增功能”，而是收尾宣称必须保留的边界：

- 各链 scope decision 明确列出的模块/后端/专项等价证据边界仍不可写成同链真实页面全覆盖；
- 当前 891 全量通过、当前源码 A 门禁绑定、当前源码完整栈的精确 source hash 绑定仍待补齐/确认；
- U 链关闭不等于九角色完整完成，也不等于 U01—U06 无限定 overall verified。

### 4.2 非 U 或全局遗留

- GHI H 历史清单失配、NOP 旧限制文字仍待清理；项目中心已为 scoped，但 A 门禁源码漂移需处理。
- 九角色完整目标矩阵、完整角色转换矩阵、混合工作区、跨链权限失效、平台管理员首次公共授权/完整平台矩阵/安全日志未完成；角色计数保持 0/4、0/4、0/1。
- B 门禁尚未按 c597/当前源码重签；完整栈 c597 通过不等于生产部署、备份恢复、性能容量或正式发布验收。
- 受限多模态 RAG 尚未开始；当前只有 Q1 基线，不能宣称图像编码、向量索引或生成。
- 旧源码 round-015 完整栈通过、旧 881/round-107 全量通过均不能替代当前源码/当前全量结果。

## 5. 审计结论

- **U 收尾结论：接受“U01—U06 按范围决策完成范围限定正式整链关闭”，六条链均已收尾，不存在尚未关闭的 U 链。**
- **不能宣称**：无限定 U01—U06 全链 `verified`；当前源码 891 全量已通过；当前源码已被 A 08da 门禁绑定；九角色完成；生产发布/容器所有门禁全部重签；RAG 完成。
- **当前仍需注意的关键条件**：当前 891 全量复跑（本地 DB 共享内存已恢复但尚未重跑通过）、A 门禁与当前源码 `f92f...` 的重新绑定、c597 完整栈的当前 source hash 复核、B 门禁重签、GHI H/NOP 遗留记录、完整角色/平台管理员和 RAG 门禁。

## 6. 关键证据文件

| 文件 | SHA-256 / 说明 |
|---|---|
| `.runtime/long-task/round-117/full-e2e-current.log` | `b6a2619c5649a696c5a8d6f403ec9cd0a36c5dffc91e6544923cc3e6764a49c5`；890 项 886 通过/4 跳过 |
| `.runtime/long-task/round-123/full-e2e-current.log` | `d023c76fbdda2c4aded9637085433a5dd477c91ecf1c935e3a727a300533a9a8`；891 项 843 通过/39 失败/4 跳过/5 未运行 |
| `docs/acceptance/A-design-gate.json` | `eaefb1130e86157809d4e237fb9b33463b6a8209440a47552d10e4bc1e63499f`；source hash 08da，当前 source hash 已变为 f92f |
| `.runtime/bcp-full-stack-verify-c597654c6d54.result.json` | `849265b03bc4454f4ccd12952b1cd80907ccd4e2c27a015c3bc700d303f94f59`；c597 passed |
| `apps/web/src/app/dev/project/_server/catalog.ts` | `8a009b6a4934f61bde54556d9e6d5f2b0001fc5e0d611ad17aeedac3cdd8a35f`；六链 `scoped`、角色 0/4、0/4、0/1 |

- 六条 U 链的关闭复核与 scope decision 均位于 `docs/acceptance/`；本轮只读核对，未修改任何关闭记录或范围决策。
- 当前 source hash 实算：`f92fc244459ffdaf99c4dbb3b4bb20afdc7dc07e3bc036ea6145d060a8eebea3`；inventory/A 门禁 currently `08da411b542d4c08a436ac453dba2a1fb209f4a1d522a4f1d2863082a41cf93d`。本轮未重新生成架构清单或重签门禁。
- 固定计数再确认：**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）**。

## 2026-12-21 更新（附录）

- 主控已处理本报告正文记录的 A 门禁源码漂移：重新生成架构产物并重签 A 门禁。当前 `docs/acceptance/A-design-gate.json` 为 `accepted`，`source_hash` 与 `docs/architecture/generated/inventory.json` 的 source hash 均为 `f92fc244459ffdaf99c4dbb3b4bb20afdc7dc07e3bc036ea6145d060a8eebea3`，`verified_at` 为 2026-12-21T13:21:23Z；`export_architecture.py --check` 退出 0，`check-architecture.mjs` errors 为空。
- 因此本附录生效后，正文第 2.3、3、4 节中“当前源码未被 A 08da 门禁绑定”的当时状态已被取代：**A 门禁现已绑定当前源码 `f92f...`**；A 08da/旧 inventory 的审计记录仍作为历史证据保留。
- **U 收尾口径不变**：U01—U06 仍为“范围限定正式整链关闭”，没有未关闭 U 链；不是无限定全链 `verified`，角色计数保持 0/4、0/4、0/1。
- **当前源码 891 全量仍待最终复跑**：最新完整通过全量仍是 round-117 890（886 通过/0 失败/4 跳过，23.6 分钟）；round-123 的 891 失败为本地 PostgreSQL 共享内存环境问题（843 通过/39 失败/4 跳过/5 未运行），环境恢复后尚未有新的 891 全量通过记录。该项仍是当前源码全量证据的待补条件，不据此重开 U 链。
- 其余独立审计结论保留：项目中心六链 `scoped`、角色 0/4、0/4、0/1；完整栈 c597 通过但 B 门禁尚未重签；GHI H/旧记录、完整角色/平台管理员和受限多模态 RAG 仍属遗留条件。

## 2026-12-21 最终终验（附录）

- 当前源码终验已通过：`round-129` 完整 **891 项：887 通过、0 失败、4 跳过（39.3 分钟，退出 0）**；日志 `.runtime/long-task/round-129/full-e2e-current.log`（`Running 891 tests`、`4 skipped`、`887 passed (39.3m)`），包含当前 U01—U06 统一用例及角色生命周期等用例。上一附录中“当前源码 891 全量仍待最终复跑”的条件已由本轮终验满足。
- A 门禁已绑定当前源码：`source_hash` 为 `f92fc244459ffdaf99c4dbb3b4bb20afdc7dc07e3bc036ea6145d060a8eebea3`，`export_architecture.py --check` 退出 0、`check-architecture.mjs` errors 为空。B—M 门禁已按现有包级测试兼容重签（B/C/DEF/GHI/LM；JK 0 失配保留）。
- **U 收尾口径不变**：U01—U06 仍为“范围限定正式整链关闭”，六链均无未关闭 U 项，各链原范围决策中的边界继续保留（不是无限定全链 `verified`）；角色计数保持**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）**。
- 原独立审计结论中仍未完成的事项继续保留：完整角色目标矩阵、平台管理员首次公共授权/完整平台矩阵、GHI H/NOP 历史记录、受限多模态 RAG 与生产部署等；本轮终验不改变这些边界。

## 2026-12-22 前端刷新（附录）

- 2026-12-22 更新项目中心前端页面（`catalog.ts`/`dashboard.tsx`：U 收尾、B—M 全部复核、round-129 891、完整栈与范围边界），并按页面源码重新生成/重签 A。
- A 最终绑定为 `source_hash=0defe2f7e913ba4c27b3193c4ed4637bd61151974bec9f08270d41e0af90f227`（`docs/acceptance/A-design-gate.json` 与 `docs/architecture/generated/inventory.json` 一致，decision accepted）；`export_architecture.py --check` 退出 0、`check-architecture.mjs` errors 为空。
- 项目中心 unit 5、e2e 9、typecheck 通过；**未重跑完整 891**。最新完整 891 通过基线仍为 round-129（887 通过/0 失败/4 跳过，39.3 分钟）；本轮前端刷新不改变该全量基线，也不构成本轮又完成一次完整 891 终验的宣称。
- **U 收尾口径不变**：U01—U06 仍为“范围限定正式整链关闭”，六链均无未关闭 U 项，原范围决策边界继续保留（不是无限定全链 `verified`）；角色计数保持**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）**，其余完整角色、平台管理员、GHI H/NOP、受限多模态 RAG 与生产部署等遗留结论继续保留。

## 2026-12-22 联调验收阶段（附录）

- 2026-12-22 用户要求 RAG 暂停、进入联调验收；项目中心焦点已切换为“联调验收 + 首批 P0 通过”，并按页面源码重新重签 A。A 最终绑定为 `source_hash=05fe1c0f2122a434aa76a02c68a210399355d41868fde1ff2f3a1b0660a88468`（A 门禁与 inventory 一致、decision accepted；`export_architecture.py --check` 退出 0、`check-architecture.mjs` errors 为空；页面单测 5/e2e 9/typecheck 通过）。
- 首批 **X-01 10 项 + B1 4 项，共 14 项通过**，属于新增的联调验收证据；它们是独立于 U01—U06 关闭复核的新增验收范围，**不改变 U 收尾关闭结论，也不改变原范围决策边界**。
- **U 收尾口径不变**：U01—U06 仍为“范围限定正式整链关闭”，六链均无未关闭 U 项，不是无限定全链 `verified`；角色计数保持**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）**。完整角色、平台管理员首次授权、GHI H/NOP、受限多模态 RAG 与生产部署等遗留结论继续保留。
