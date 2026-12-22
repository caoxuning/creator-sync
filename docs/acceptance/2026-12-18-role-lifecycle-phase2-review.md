# 角色生命周期阶段二独立复核（2026-12-18）

## 0. 复核结论

- 本报告为独立只读复核，只新建本文件；未修改测试、业务代码、state、角色计数或既有审计文件，未提交、推送或切换分支。
- 阶段二三项证据（`role-invitation-continuation.spec.ts` 3 项、`u02-role-permissions.spec.ts` 2 项、`role-workspace-lifecycle.spec.ts` 阶段一 4 项）**证据成立、隔离性成立、日志支持定向通过**；它们实质补强了邀请/登录续作、八团队角色合作与项目深链续作、邀请拒绝/撤销/无效、U02 角色移除、创作者 viewer 移除、creator admin 降级及陈旧页面 403/404、真实失败重试等角色生命周期证据。
- **角色计数仍不能上调：品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1），九角色均不能计为“已完成”。** 这些证据仍是角色生命周期子范围与模块/U02 证据，不覆盖九角色全部目标操作、全部链的权限失效、完整角色降级/任命矩阵和平台管理员。
- 证据时点：当前完整全量仍是 round-113 的 **885 项（881 通过/0 失败/4 跳过，22.1 分钟）**，该全量包含 `role-workspace-lifecycle.spec.ts` 阶段一 4 项，但**不包含**新增的 `role-invitation-continuation.spec.ts` 3 项与 `u02-role-permissions.spec.ts` 2 项；5 项仅有本轮定向通过记录，下一次含新 5 项的完整全量应为 890 项，尚未运行（`docs/verification.md:3-9`；`.runtime/long-task/state.json` 当前 `current_target`）。因此不能宣称“当前 890 项全量已通过”。

## 1. 证据文件、日志与隔离性核查

### 1.1 文件与哈希

| 文件 | 行数 | SHA-256 | 说明 |
|---|---:|---|---|
| `tests/e2e/role-invitation-continuation.spec.ts` | 364 | `9ea0fe8440b0dd2ecca5dee988b884ffa62307dce410f8c119080e9aedf4873c` | 3 项：邀请续作、邀请拒绝/撤销/无效、合作/项目深链续作 |
| `tests/e2e/u02-role-permissions.spec.ts` | 439 | `de2a1144ae038de398a778a5613a0ecf1735dcb5b4ae703fe123229dc0e585e9` | 2 项：品牌三角色移除、创作者 viewer 移除与 admin 降级 |
| `tests/e2e/role-workspace-lifecycle.spec.ts` | 210 | `0d965e269e806645ee63b6f0b996a689df948604cf65331a170410846c7cd79d` | 阶段一 4 项：无工作区、多工作区、移除回退、owner 结构性边界 |
| `.runtime/long-task/round-114/role-invitation-continuation.log` | 11 | `86ac0db7df996a0afb5eeb1d7a80367609b2af79f0322d82925a925e62a5e434` | 3 passed，49.2 秒 |
| `.runtime/long-task/round-114/role-invitation-continuation-regressions.log` | 18 | `75c94b227ad15c3846e210653068cc903e5bf2fd7ea9886d37deca23d4924319` | 含 invitation-decline/生命周期/导航共 10 passed，1.5 分钟 |
| `.runtime/long-task/round-114/u02-role-permissions-run2.log` | 9 | `398a06fd8a1aae0e9c25d851cd81520df49498c333e6ccc4ff3986acbe30d390` | 2 passed，31.8 秒 |
| `.runtime/long-task/round-114/u02-role-permissions-run3.log` | 9 | `cb8daf126e4f13fd9693d8b9419b56a54cee41467144e240c161fe7f38b09332` | 2 passed，31.8 秒（稳定性复跑） |
| `.runtime/long-task/round-114/u02-role-permissions-regression.log` | 9 | `c8ba4715de7eaf3e31957160fb4735b2ed212acd71703a03c05d7f430d885b14` | U02 + roles-home 2 passed，40.2 秒 |
| `.runtime/long-task/round-112/role-workspace-lifecycle.log` | 12 | `1945d01d346406080611ceabee74bef5d076749c18938d4702fadebbd9e37906` | 阶段一 4 passed，49.9 秒 |

三份 spec 当前为未跟踪文件（`git status --short` 显示 `??`），`role-workspace-lifecycle.spec.ts` 与阶段一证据、`role-invitation-continuation.spec.ts`、`u02-role-permissions.spec.ts` 都只能绑定当前工作树，不能绑定提交。新增 5 项不在 round-113 全量中已由日志确认：round-113 共 885 项，末尾第 885 项为 `workspace-leave-stale.spec.ts`，全文没有这两个新 spec，因此不能把定向通过写成“当前 890 全量通过”。

### 1.2 隔离性与真实性

- 三份 spec 均使用 `platformFixture(browser)`；该 helper 每次启动独立 `scripts/isolated-platform-api.py` 子进程，随机 `test_*` schema、随机端口、随机账号，浏览器请求通过 `ctx.route('**/api/v1/**')` 转到**真实隔离 API** 的 `route.fetch`，不是 route mock 返回夹具（`tests/e2e/helpers/platform-api.ts:9-43`）。测试结束调用 `f.close()`，确认子进程退出码 0。
- 三份 spec 中没有 `test.skip`、`test.fixme`、`page.route` 或 `fulfill` 伪造业务成功（检索仅命中 `platformFixture` 调用）；页面读取和写请求均经过真实隔离 PostgreSQL/API。
- 测试账号、工作区、服务、需求、合作、项目、邀请均为本文件随机创建，未使用固定演示账号 `c-demo-accounts` 或非隔离 `dev-roles` 夹具；与 `role-workspace-lifecycle`、`roles-home-navigation`、`u02-creator-operation` 的回归日志一致。
- 隔离边界仍需注意：`platformFixture` 的浏览器只代理 `/api/v1/**`，静态页面仍来自 `WEB_BASE_URL` 的本地开发服务；这属于现有所有隔离浏览器用例的共同边界，不是本轮新增问题。新增证据证明的是“当前开发前端 + 隔离真实 API/数据库”的页面行为，不能据此宣称生产构建或容器栈已验收。

### 1.3 保留的失败记录及修正含义

- `role-invitation-continuation.spec.ts` 第一次运行有 1 项失败（attempt1 日志）：原输入为 `/invite#not-a-valid-invitation-token`，期望显示“未找到此邀请”，实际未出现该文案。当前代码将该输入改为 `/invite#invalid-invitation-${crypto.randomUUID()}`（当前 spec 第 250 行）后 3 项通过。原因与边界：`apps/api/app/schemas.py:76-77` 的 `TokenInput` 要求 `token` 长度 32—256；短字符串会先得到请求校验错误而非 `invitation_not_found`。最终测试覆盖的是“格式合法但未知的邀请 token”，**没有覆盖短/畸形 token 的页面 422 错误文案**。既有 `apps/api/tests/test_invitation_decline.py:82-96` 用后端覆盖 accepted/revoked/expired 状态，`tests/e2e/invitation-decline.spec.ts` 覆盖撤销/错误邮箱/邀请人失权拒绝，但最终新增 UI 用例没有覆盖畸形短 token；这是需要保留的覆盖边界，不能把 attempt1 的失败简单当作“测试已全部覆盖”。
- `u02-role-permissions.spec.ts` 第一次运行 2 项失败：一份为 `getByRole('alert')` 同时命中通知错误和 Next route announcer（严格模式冲突），一份为误以为 viewer 会收到合作通知；日志显示第一次失败为测试选择器/产品通知可见性假设，而非真实权限数据错误。当前测试已改为带文本过滤的 alert，并明确合作通知只对 owner/admin 可见（品牌管理员移除前有通知，成员/只读移除前为空；创作者 viewer 移除前为空，creator admin 降级前有通知），最终 2 项在 run2/run3 均通过。该修正没有把非 manager 的通知伪造成存在，合理；但“viewer 通知清空”证据实际是产品语义下“viewer 从未收到合作通知”，不能写成“viewer 曾收到通知后被移除清除”。
- `role-workspace-lifecycle.spec.ts` 阶段一在 round-112 4 项通过；round-114 回归又以 10 项通过包含它，未发现重跑偏差。首次新增 5 项的定向日志与回归日志详见第 1.1 节。

## 2. 三份证据逐项覆盖与边界

### 2.1 `role-invitation-continuation.spec.ts`（3 项）

- **Test 1（第 166—207 行）“registered brand and creator accounts resume invitations after login and accept or decline”**：品牌/创作者 admin、member、viewer 各生成 accept/decline 两个账号，真实登出后打开邀请、点击“登录并继续”、登录、回到邀请确认接受或拒绝；接受后检查成员页、邀请状态 `accepted`、角色回写和再次登录后的角色首页；拒绝后检查 `declined`、不加入工作区、`/workspaces` 为空。真实覆盖“邀请—登录—续作—接受/拒绝”主路径，且角色首页断言包含 `/overview` 与成员 `/work` 的差异。
  - 边界：owner 不受邀请（结构性 N/A）；平台管理员不在本文件；没有覆盖过期邀请 UI（过期只在后端 `test_invitation_decline.py:82-96`），没有覆盖邀请人失权后的接受失败（既有 `tests/e2e/invitation-decline.spec.ts:102` 与后端 `test_invitation_decline.py:114` 覆盖，但不在本文件）。
- **Test 2（第 209—258 行）“registered accounts cannot join through wrong-email, revoked or invalid invitations”**：错误邮箱账号接受被拒且双方均未加入、邀请仍 `pending`；已撤销邀请显示撤销提示且无接受入口；未知但格式合法的 UUID 邀请显示“未找到此邀请”。真实页面与 API，无伪造路由。
  - 边界：短/畸形 token 分支未覆盖（见 1.3）；未覆盖过期邀请 UI；未覆盖接受/拒绝时邀请人权限变化后的页面重试。
- **Test 3（第 260—364 行）“signed-out roles resume confirmed cooperation and project links; invalid targets fall back”**：在真实已确认合作中，品牌/创作者 owner/admin/member/viewer 共八团队角色从合作深链登录后继续到原合作并显示标题；品牌/创作者 admin 从项目深链登录后继续到项目；品牌 owner 访问创作者工作区合作、创作者 owner 访问品牌项目时回退自身工作区首页并 API 404；移除品牌 admin 后项目深链回退到剩余工作区；移除创作者 viewer 后合作深链落到 `/workspaces`。
  - 边界：项目深链续作只验证 admin，没有验证 owner/member/viewer 的项目深链；跨工作区无效目标回退只验证两个 owner 代表；平台管理员不在本文件；owner 没有工作区邀请路径（结构性 N/A）。这些是剩余的角色覆盖缺口，不影响“合作深链八角色续作”这一范围的成立。
- 日志：`role-invitation-continuation.log` 3 passed（49.2 秒）；与 invitation-decline/生命周期/导航合并 10 passed（1.5 分钟）；attempt1 失败记录保留。当前全量 885 未包含此 3 项。

### 2.2 `u02-role-permissions.spec.ts`（2 项）

- **Test 1（第 98—251 行）“U02 brand roles lose old pages, writes, notifications and cooperation after removal; re-login returns to the workspace chooser”**：品牌 admin/member/viewer 先打开真实合作、通知、管理页面，再移除成员；移除前管理员有真实合作通知，member/viewer 按产品语义通知为空；移除后合作页刷新/重试真实 404、通知页刷新真实拒绝并清空行、管理员陈旧“邀请报价”页真实 404 `workspace_not_found` 且不产生合作、旧 U02 读写/通知读、工作区读取、`/workspaces` 列表均 404，重新登录回到空工作区选择页。真实页面+真实 API。
  - 边界：只针对 U02 场景；品牌 admin 只有“移除”，没有品牌 admin 降级；品牌 member/viewer 的降级未覆盖；其他 U 链（U01/U03/U04/U05/U06）没有对应“移除后旧页/旧写”统一断言。此文件已覆盖品牌三角色移除并保留“管理员通知/成员视图空通知”的真实语义。
- **Test 2（第 253—439 行）“U02 creator viewer removal and creator admin demotion revoke U02 writes, keep read-only pages and preserve stale input on a real 403”**：创作者 viewer 移除前可读服务列表/合作/通知页但写接口 403；移除后服务列表、通知、合作刷新真实 404，reload 走访问失败/返回工作区，API 读写 404，重新登录 `/workspaces`；creator admin 被 owner 降级为 viewer 后，旧公开资料页保存请求真实 403、输入保留、服务端草稿与版本不变，reload 后变只读、管理入口消失、降级前通知读请求 404，读接口保持 200、写接口全部 403，重新登录回 viewer 首页。真实页面/API。
  - 边界：没有覆盖品牌 admin 降级、member/viewer 降级、viewer→member 或 admin→member 等其他角色转换；没有覆盖其他 U 链的降级/移除；没有 409 业务冲突（U02 统一链覆盖相应 409）；creator admin 降级后“viewer 通知为空”是产品 manager-only 语义的结果，不应写成“原通知被删除”。
- 日志：run1 2 failed（测试选择器/通知假设问题，保留）；run2/run3 2 passed（31.8 秒）；与 U02 统一用例、roles-home 回归 2 passed（40.2 秒）。当前全量 885 未包含此 2 项。

### 2.3 `role-workspace-lifecycle.spec.ts`（阶段一 4 项，本轮作为上下文）

- T1 第 113—149 行：品牌/创作者 admin/member/viewer 六类非 owner 角色只在一个工作区时，移除后重新登录回 `/workspaces`，API 404，旧 `/app/.../overview` 显示访问失败。T2 第 151—171 行：品牌/创作者 admin/member/viewer 加入两个同类型工作区，首次登录选择，打开第二个工作区后记忆，移除第二个后回退第一个，移除第一个后回 `/workspaces`。T3 第 173—210 行：owner 不可被 admin 或自己删除、不可主动退出（结构性 403），owner 双工作区记忆与角色首页。
- 覆盖边界：只验证“同类型两个工作区”；未覆盖同一账号同时拥有品牌与创作者工作区、混合角色、工作区记忆后角色被降级、owner 任命/移除管理员等。T3 的 owner 不可移除/退出是结构性 N/A，不应写成通过 owner 移除分支。
- 日志：round-112 4 passed（49.9 秒）；round-114 回归日志包含此 4 项且全部通过。round-113 完整 885 已包含此 4 项（日志第 806—809 行）。

## 3. 九角色当前仍缺项（计数保持 0/4、0/4、0/1）

| 角色 | 阶段二新增/已有 | 仍不能计入完成的具体缺口 |
|---|---|---|
| 品牌所有者 | owner 双工作区记忆/不可移除不可退出（T3）；U02 合作深链续作；角色首页/导航；邀请不适用 | 不覆盖 owner 任命/移除管理员的当前统一证据（T3 只验证 admin 不能移除 owner）；未覆盖混合类型/混合角色多工作区；未覆盖 U01/U03/U04/U05/U06 的权限失效/降级页；未覆盖“加载/失败/冲突/重放”的角色级统一验证 |
| 品牌管理员 | 邀请登录续作、接受/拒绝；U02 移除后的旧页/旧写/通知/回退；合作与项目深链（项目深链用 admin 代表）；多工作区记忆（阶段一） | 没有品牌 admin 降级（如 admin→member/viewer）；没有品牌 admin 在 U01/U03/U04/U05/U06 的移除/降级页面；未覆盖 owner 对其任命/移除的全部流程；混合工作区/加载失败/冲突未统一 |
| 品牌成员 | 邀请登录续作、接受/拒绝；U02 移除后旧页/旧写/通知/回退；合作深链；多工作区记忆；无工作区 | 项目深链未由 member 验证；member 降级/角色变化未覆盖；U01/U03/U04/U05/U06 移除后旧页/旧写未统一；只读/管理入口变化的跨链覆盖不足；加载/失败/冲突/重放未完整 |
| 品牌只读成员 | 邀请登录续作、接受/拒绝；U02 移除后旧页/旧写/通知/回退；合作深链；多工作区记忆；无工作区 | 项目深链未由 viewer 验证；viewer→member 或其他降级未覆盖；U01/U03/U04/U05/U06 权限失效页未统一；旧通知在 viewer 处为空是 manager-only 语义，不能当作“曾收到后清除”的证据；加载/失败/冲突未完整 |
| 创作者所有者 | owner 双工作区记忆/不可移除不可退出（T3）；U02 合作深链；角色首页/导航；邀请不适用 | 项目深链只验证 admin；owner 作为团队成员管理/管理员任命的统一证据未覆盖；其他 U 链的权限失效/降级未覆盖；混合类型工作区与角色级失败/冲突未覆盖 |
| 创作者管理员 | 邀请登录续作、接受/拒绝；U02 移除（统一 U02 已覆盖）；creator admin→viewer 降级（阶段二）后只读/写拒绝/输入保留；项目与合作深链；多工作区记忆 | admin→member、member→viewer 等其余角色转换未覆盖；U01/U03/U04/U05/U06 的 admin 移除/降级旧页未统一；owner 任命/移除 admin 的完整角色管理链未在本文件覆盖；加载/失败/冲突/重放未完整 |
| 创作者成员 | 邀请登录续作、接受/拒绝；U02 移除（统一 U02 已覆盖）；合作深链；无工作区/多工作区；旧协作角色边界 | 项目深链未由 member 验证；member 降级未覆盖；其他 U 链移除/降级旧页未统一；团队管理（分配任务等）与评分/角色审计未统一；加载/失败/冲突/重放未完整 |
| 创作者只读成员 | 邀请登录续作、接受/拒绝；U02 viewer 移除（阶段二）；无工作区/多工作区；合作深链；角色首页/导航 | 项目深链未由 viewer 验证；viewer→member 或其他角色变化未覆盖；其他 U 链移除/降级旧页未统一；作者/创作者导出等目标操作与角色生命周期未合并；加载/失败/冲突未完整 |
| 平台管理员 | 不在本轮三份证据内；既有 `roles-platform-admin.spec.ts`、平台账户/运营/公开治理/投诉证据仍有效 | **0/1 不变**：首次公共管理员授权未确认；完整平台角色矩阵、全部运营/治理/投诉/用量流程未统一放行；目标“审核公开需求/公开作品”与“安全日志”等此前复核列出的边界仍需按平台范围确认；本轮不提供平台管理员生命周期新证据 |

**固定计数：品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）。阶段二 5 项与阶段一 4 项均不能计入分子。**

## 4. 当前最具体的剩余缺口与下一步

1. **跑含新 5 项的 890 完整全量**：当前 885 全量不含 `role-invitation-continuation` 3 项与 `u02-role-permissions` 2 项；在 890 全量通过前不得写“最新全量已包含阶段二”。`docs/verification.md:3-9` 已正确标注“890 全量待跑”。
2. **补角色转换矩阵**：当前只验证 creator admin→viewer；缺品牌 admin→member/viewer、品牌 member/viewer 降级、creator member 降级、viewer→member、owner 任命/移除 admin 以及多工作区混合类型/混合角色场景。验证时需同时检查后端授权、旧页面 403/404、输入保留、重新登录后的首页/导航和管理入口。
3. **把移除/降级页面证据扩展到其他链**：阶段二主要验证 U02 场景（及通用工作区生命周期）；U01/U03/U04/U05/U06 的角色移除/降级后旧合作、旧计划、旧详情页、旧任务、旧成果访问没有同等统一证据。不能把 U02 的 403/404 推断为所有链角色生命周期完成。
4. **补邀请边界**：过期邀请 UI（后端已有 `test_invitation_decline.py:82-96`）、短/畸形 token 的 422 页面反馈（attempt1 失败记录）、邀请人失权后的页面接受/拒绝（既有 `invitation-decline.spec.ts:102` 有模块证据但不在新 spec）、项目深链对 owner/member/viewer 的续作和跨工作区无效目标的全角色覆盖。
5. **平台管理员继续独立**：首次公共管理员授权未确认，且不在本轮八团队角色证据内；不能因 5 项新增而改变平台 0/1，也不能把平台管理员生命周期与八团队角色合并计数。
6. **角色级加载/失败/冲突/重放与完整目标操作**：当前新增证据主要集中在邀请/移除/降级/深链，九角色目标矩阵中全部必要业务操作、加载/失败/冲突/重复提交和各链组合仍未逐项统一复核；阶段二通过不改变角色“进行中”。

## 5. 结论

阶段二证据可以作为**角色生命周期方向的真实、隔离、可复核增量**接受，且没有发现测试通过伪造 route、共享公共数据库、跨测试固定账号或把未建立的邀请/权限结果伪造成成功的痕迹。它使八团队角色的邀请登录续作、合作深链续作、部分移除/降级和回退路径更完整；但仍存在角色转换矩阵、跨链权限失效、混合工作区、邀请过期/畸形 token、平台管理员和完整目标操作等缺口。**当前没有任何角色可以计为完成，品牌端-角色（0/4）、创作者端-角色（0/4）、平台管理端-角色（0/1）保持不变。**
