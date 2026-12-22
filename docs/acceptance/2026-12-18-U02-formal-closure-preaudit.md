# U02 正式整链关闭前独立预审（2026-12-18）

## 0. 结论

- 本文件是独立只读预审，只新建本文件；未修改测试、业务代码、state、角色计数或既有报告，未提交/推送/切分支。
- **U02 当前不能立即发起正式整链关闭复核，也不能宣称 U02 已关闭。** U02 仍为 `partial`；固定计数保持品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1），本轮不上调任何计数。
- **硬门槛**：当前完整全量仍是 round-113 的 **885 项（881 通过/0 失败/4 跳过，22.1 分钟）**；包含 task-14/15/16 新 5 项的 **890 项完整全量尚未运行**。新 5 项目前只有定向通过证据，不能替代 890 全量。`docs/verification.md:3-8` 明确记录“890 全量待跑”。
- **正式关闭前仍需明确的同链场景**：
  1. **邀请过期**：U02/角色邀请续作只覆盖接受、拒绝、登录续作、错误邮箱、撤销、无效；没有 `invitation_expired` 的统一链 E2E。后端 `apps/api/tests/test_invitation_decline.py:82-96` 覆盖过期状态，但没有 U02 浏览器同链证据；当前没有合法时间推进入口。
  2. **真实并发报价确认**：U02 535 行用例覆盖顺序的旧合作版本/旧报价/旧需求/非最新报价冲突和同 payload 重放（`:294-327`），没有真正的两写者并发确认；后端 `apps/api/tests/test_cooperations_concurrency.py:17-61` 覆盖响应状态/唯一项目/唯一确认，但不是 U02 同一浏览器链。
  3. **U02 步骤表中的若干失败分支仍只在模块/后端，不在 U02 同链**：`docs/architecture/06-user-journeys.md:41-48` 列的公开资料旧版本冲突、作品来源无权/内容受限、服务可选项、超量分配/撤销邀请拒绝等，U02 535 没有逐项并入（其中部分有 `package-g.spec.ts:99-110`、`marketplace-creator-ui.spec.ts:181-193`、`test_multi_cooperation.py` 等模块/后端证据）。
- 上述第 1—3 项若由主控明确接受为“后端/模块证据 + 边界”，则可作为正式关闭复核中的范围豁免；否则仍需补同链 E2E。**无论是否豁免，都必须先完成 890 项全量通过**；之后再以本报告为前提发起正式整链关闭复核。

## 1. 当前证据基线

### 1.1 新证据文件

- `tests/e2e/u02-creator-operation.spec.ts`：535 行，SHA-256 `3cd7f0fe0e8b4e55509ab1363305e312633752bc3c1a73e839a4ee2f67f07c6e`。task-14 新增：
  - 品牌侧退修真实页面 `:244-262`（填写修改意见、要求修改报价、确认退改、状态/反馈断言）；
  - 品牌侧确认报价真实页面 `:300-327`（确认报价并立项、弹窗、已确认合作/项目链接、后续重放与冲突保留）；
  - 作品/服务/公开资料真实页面下架 `:346-394`（确认弹窗、响应、草稿/公开状态、保留原有匿名 404 与下架后业务影响 `:395-473`）。
- `tests/e2e/role-invitation-continuation.spec.ts`：364 行，SHA-256 `9ea0fe8440b0dd2ecca5dee988b884ffa62307dce410f8c119080e9aedf4873c`。task-15：
  - 已注册品牌/创作者 admin/member/viewer 登出后经 `/invite` 登录、回到邀请接受/拒绝、接受后进入正确角色落点（`:166-207`）；
  - 错误邮箱、被撤销、无效邀请不加入（`:209-258`）；
  - 八团队角色合作深链/项目深链登录续作、跨工作区/移除后回退（`:260-364`）。
  - 日志：`.runtime/long-task/round-114/role-invitation-continuation.log` 3 passed（49.2 秒）；`role-invitation-continuation-regressions.log` 10 passed（1.5 分钟）。中间首次尝试失败保留在 `role-invitation-continuation-attempt1.log`，最终通过已记录。
- `tests/e2e/u02-role-permissions.spec.ts`：439 行，SHA-256 `de2a1144ae038de398a778a5613a0ecf1735dcb5b4ae703fe123229dc0e585e9`。task-16：
  - 品牌 admin/member/viewer 移除后旧 U02 页面/写接口/通知/合作失权、真实 404 加载失败与重试、重新登录回工作区选择（`:98-239`）；
  - 创作者 viewer 移除、creator admin 降 viewer 后写拒绝/保持只读/真实 403 与输入保留（`:253-439`）。
  - 日志：`.runtime/long-task/round-114/u02-role-permissions-run2.log`、`run3.log` 各 2 passed（31.8 秒）；`u02-role-permissions-regression.log` 2 passed（40.2 秒）。首次 run1 失败记录保留，最终通过。
- `tests/e2e/role-workspace-lifecycle.spec.ts`：210 行，SHA-256 `0d965e269e806645ee63b6f0b996a689df948604cf65331a170410846c7cd79d`；round-112 4 passed，已在 round-113 885 全量中通过。

### 1.2 定向与全量边界

- task-14 U02 单文件：`.runtime/long-task/round-114/u02-single.log` 1 passed（23.7 秒）；U01—U06 合并 8 项：`.runtime/long-task/round-114/u01-u06-unified-8.log` 8 passed（1.8 分钟）。
- 当前完整全量：round-113 的 885 项（881/0/4，22.1 分钟）**不含**上述 5 项新测试（new role invitation 3 + u02-role-permissions 2）；U02 535 行版本也未包含在 885 中（885 使用上一版 U02；需要下一轮 890 验证）。
- 当前 `docs/verification.md:3-8` 已明确“890 全量待跑”；当前 `state.json` 的 `current_target` 也是“运行含新 5 项的 890 项完整全量并完成 U02 正式关闭独立复核”。
- A 门禁已按当前源码重签，inventory/A 门禁 source hash 均为 `9867a958...`（docs/verification.md:16、30-34）；Docker Hub 完整栈仍阻塞，属于全局发布门禁，不等于 U02 浏览器链证据。

## 2. 新证据已关闭的旧缺口

- 2026-12-18 早先模块交付复核指出的品牌确认/退修真实页面、作品/服务/资料下架真实页面已由 task-14 补入 U02 535（`:244-262`、`:300-327`、`:346-394`），不再作为本次正式关闭前的主阻断。
- 早先预审指出的拒绝邀请、下架后业务影响、确认顺序冲突/重放已由当前 U02 535（`:273-327`、`:395-473`）覆盖；邀请拒绝真实页面 `:425-452`。
- 角色移除/降级、邀请拒绝/登录续作、错误邮箱/撤销/无效、项目/合作深链续作已由 task-15/16 与 `role-workspace-lifecycle.spec.ts` 覆盖；本轮不重复要求。
- 当前 U02 535 的单文件、U01—U06 合并、新角色 spec、权限 spec 均已通过各自的定向/回归运行；但这些不能替代 890 全量。

## 3. 当前仍缺的正式关闭阻断（精确到场景）

### 3.1 必须先完成：890 项完整全量

- 新 5 项（role-invitation-continuation 3 项、u02-role-permissions 2 项）尚未进入任何完成的完整全量；当前 885 是最新完成全量但早于这 5 项。
- 当前 U02 535 行也未在该 885 中执行；因此必须先运行并取得 **890 项通过（预计 881 通过/0 失败/4 跳过）**的完整日志，否则不能进入正式整链关闭复核。

### 3.2 同链未覆盖 / 需主控决定的剩余场景

1. **邀请过期（`invitation_expired`）**：`role-invitation-continuation.spec.ts` 未包含 expired 邀请的浏览器路径（其 3 项分别是接受/拒绝续作、错误邮箱/撤销/无效、深链续作）；后端 `apps/api/tests/test_invitation_decline.py:82-96` 有 expired 状态断言，但没有 U02 同链。正式关闭若要求同链过期证据，需要可控时钟/测试入口或明确接受后端证据；当前无合法时间推进入口。
2. **真实并发确认**：U02 535 只有顺序旧版本/旧报价/旧需求/非最新报价冲突与同 payload 重放（`:294-327`）；后端 `test_cooperations_concurrency.py:17-61` 有真实并发确认，但 U02 没有两个真实页面/并发写者。正式关闭若要求同链并发，需要补真实并发或明确接受后端并发证据。
3. **U02-S01/S02/S03/S06 的同链失败分支**：`docs/architecture/06-user-journeys.md:41-46` 列的“旧版本/资料冲突”“来源无权/内容受限”“服务可选项”“超量分配/撤销邀请拒绝”等未在 U02 535 中逐项执行；其中服务可选项有 `package-g.spec.ts:99-110`（真实 API）与 `marketplace-creator-ui.spec.ts:181-193`（组件 UI），多合作/超量有 `test_multi_cooperation.py`，但它们不是 U02 同一链。正式关闭要么补同链，要么明确把这些列为模块/后端边界。
4. **文档同步**：`docs/开发顺序与联调放行.md:43` 仍列旧 U02 缺口（邀请拒绝/过期、下架后影响、确认/旧版/并发冲突重放、角色权限降级与默认落点），其中多项已被 task-14/15/16 补入；`docs/architecture/06-user-journeys.md:35,41-48` 也仍是旧摘要。正式关闭记录需同步这些文档，但文档同步不能代替 890 全量。

### 3.3 已不是本次阻断

- 品牌确认、退修、作品/服务/资料下架的真实页面（task-14）；
- 邀请接受/拒绝/登录续作、错误邮箱/撤销/无效、深链续作（task-15）；
- 品牌 admin/member/viewer 移除与 creator viewer 移除/creator admin 降级（task-16）；
- 阶段一八角色无工作区/多工作区/移除后登录落点（task-6/round-112）；
- 顺序确认冲突/重放、下架后既有业务影响、报价有效期过期等已有 U02 535 断言。

## 4. “即可发起正式关闭复核”与“仍需补测/全量”

- **即可发起：否。** 当前缺少 890 项完整全量；且 invitation expiry、真实并发确认、S01/S02/S03/S06 同链失败分支仍需要补测或主控明确的范围豁免。
- **完成 890 项全量后是否即可：取决于边界决定。**
  - 如果主控正式接受“后端 `test_invitation_decline.py` 的 expired + `test_cooperations_concurrency.py` 的并发确认”作为等价证据，并接受来源受限、服务可选项、旧资料版本等由模块/后端证据承担，那么完成 890 全量后即可进入 U02 正式整链关闭复核（关闭记录必须逐项写明这些边界）。
  - 如果不接受这些等价证据，则还需补最小同链断言：邀请过期、真实并发确认，以及 S01/S02/S03/S06 中未覆盖的失败分支；这些补测会改变测试数量，需要重新跑完整全量后才能再次发起复核。
- **最短行动顺序**：
  1. 运行含新 5 项的 **890 项完整全量**，取得 881/0/4（或实际完整结果）日志；当前 885 不能替代。
  2. 主控对 3.2 的 1—3 项作出“补测”或“边界豁免”的明确决定；豁免必须写入正式关闭记录，不能默认为通过。
  3. 同步 `docs/verification.md`、`docs/开发顺序与联调放行.md`、`docs/architecture/06-user-journeys.md` 和角色矩阵中的 U02 现状；不改角色计数。
  4. 发起独立 U02 正式整链关闭复核；复核前不得宣称 U02 `verified`，不得提升任何角色或链条计数。

## 5. 当前关键文件 SHA-256

| 文件 | SHA-256 |
|---|---|
| `tests/e2e/u02-creator-operation.spec.ts`（535 行） | `3cd7f0fe0e8b4e55509ab1363305e312633752bc3c1a73e839a4ee2f67f07c6e` |
| `tests/e2e/role-invitation-continuation.spec.ts`（364 行） | `9ea0fe8440b0dd2ecca5dee988b884ffa62307dce410f8c119080e9aedf4873c` |
| `tests/e2e/u02-role-permissions.spec.ts`（439 行） | `de2a1144ae038de398a778a5613a0ecf1735dcb5b4ae703fe123229dc0e585e9` |
| `tests/e2e/role-workspace-lifecycle.spec.ts`（210 行） | `0d965e269e806645ee63b6f0b996a689df948604cf65331a170410846c7cd79d` |
| `docs/verification.md` | `230d9d4aa32776ae01660b9f784f669bc373d4fef7ab9e6d29e47bed38f79969` |
| `.runtime/long-task/round-113/full-e2e-current.log` | `006eeb2de96f35bc8eeb47eb63415793a1cb89c3170dcfc3b3655ae139b67a4f` |
| `.runtime/long-task/round-114/u02-single.log` | `d299d2aba406119faa537c3e8043b4c613a01fa73ed2b6c6bbdd951dd23a0329` |
| `.runtime/long-task/round-114/u02-role-permissions-run3.log` | `cb8daf126e4f13fd9693d8b9419b56a54cee41467144e240c161fe7f38b09332` |
| `.runtime/long-task/round-114/role-invitation-continuation.log` | `86ac0db7df996a0afb5eeb1d7a80367609b2af79f0322d82925a925e62a5e434` |

- 当前 A 门禁/inventory source hash 均已为 `9867a95806d9f3adc13da86901a50f0dd30e68e49a912fae6aa3140360467b2f`（已重签）；Docker Hub 完整栈仍阻塞，属于全局发布门禁，不是 U02 浏览器链证据。
- 固定计数再确认：**品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）**；本轮不宣称 U02 已关闭，不上调任何计数。
