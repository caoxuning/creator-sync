# 联调验收首批 P0 结果（2026-12-22）

## 结论

- RAG 暂停；本轮进入联调验收后的首批 P0 已执行：**X-01 跨链权限失效 10 项 + B1 团队角色转换/项目深链 4 项，合并复跑 14/14 通过，0 失败，2.8 分钟，退出 0**（真实页面 + `platformFixture` 隔离真实 PostgreSQL/API；无 route mock、无伪造成功）。
- 未发现真实应用授权或页面越权缺陷；仅修正新验收用例自身的 1 处严格模式定位器（U06 列表标题与详情标题同名）并处理了 1 次 Edge worker 偶发退出（随后单测与 4 项完整复跑均通过）。未改业务代码、未改既有门禁/测试。
- 角色计数仍为品牌端 0/4、创作者端 0/4、平台管理端 0/1；六链仍为范围限定关闭；本轮结果不转化为角色完成或无限定全链 / 生产发布结论。

## 验收范围与结果

### X-01 跨链权限失效（10 项）

每条链均覆盖“移除”和“降级”两条路径：真实页面打开 → 成员被移除/降级 → 旧页面陈旧确认/刷新/重试被真实服务端拒绝 → 旧读写 API 拒绝 → 页面清空或只读 → 重新登录落点。

| 链 | 移除路径 | 降级路径 |
|---|---|---|
| U01 | 移除 brand admin：市场陈旧下架 404、计划旧页；需求未下架；旧写 404；重载回退 `/workspaces` | 降级 admin→viewer：陈旧下架 403；市场/计划页只读；旧写 403；落 viewer 首页 |
| U03 | 移除 creator member：创意页陈旧保存草稿 404，重试仍 404；草稿未改写；回退 `/workspaces` | 降级 creator admin→viewer：陈旧提交 403；页面只读、草稿保留、预览可用；旧写 403；落 viewer 首页 |
| U04 | 移除 brand member：反馈面板陈旧添加批注 404；私有批注/输入区清空；旧读写 404；回退 `/workspaces` | 降级 member→viewer：陈旧批注 403；面板“此版本只读”、已有批注保留；旧写 403、读 200；落 viewer 首页 |
| U05 | 移除 brand admin：changes 陈旧确认 404、finance 刷新 404 清空私账；旧读写 404；回退 `/workspaces` | 降级 admin→viewer：陈旧确认 403；财务刷新 403 清空私账；重载仅管理者可访问；旧写 403；落 viewer 首页 |
| U06 | 移除 brand admin：库页陈旧归档 404；库数据清空；资产未归档；旧写 404；回退 `/workspaces` | 降级 admin→viewer：陈旧归档 403；库数据清空；viewer 只读；旧写 403、读 200；落 viewer 首页 |

### B1 团队角色转换与项目深链（4 项）

- 品牌所有者真实成员页任命/移除管理员，并完成 admin→member/viewer、member→viewer、viewer→member 转换；
- 创作者所有者真实成员页任命/移除管理员，并完成 admin→member、member→viewer 转换；
- 混合类型/混合角色多工作区账户记住 creator member 首页，并在权限/工作区变化后回退到 brand owner 首页；
- owner/member/viewer 在双端登录后恢复已确认项目深链（含项目深链身份与权限校验）。

## 证据

- 合并最终日志：`.runtime/long-task/round-131/first-batch-combined-rerun.log`（`14 passed (2.8m)`，退出 0）。
- 首轮合并日志：`.runtime/long-task/round-131/first-batch-combined.log`（1 项 U06 标题严格模式定位器失败；同轮其余 13 项通过）。
- X-01：`tests/e2e/integration-cross-chain-permissions.spec.ts`（SHA-256 `cbd3eb602abd504edbf1e753d8635efafa16ac05afb9e73554859503ed9b4e6d`）；单独完整 10/10 两次（`x01-cross-chain-full.log`、`x01-cross-chain-full-rerun.log`）；覆盖矩阵 `x01-cross-chain-permissions-summary.md`。
- B1：`tests/e2e/integration-role-transitions.spec.ts`（SHA-256 `c87c955ed82920b2dcae40a0ea58689b2ef702ce46d8edb6191c54c9711afa20`）；4/4 完整复跑 `role-transitions-full-rerun.log`；此前首轮深链用例 Edge worker 退出码 3221226505，单独重跑与完整复跑均通过。
- 阶段入口与缺口：`docs/acceptance/2026-12-22-integration-acceptance-kickoff.md`、`docs/acceptance/2026-12-22-U01-U06-integration-backlog.md`、`docs/acceptance/2026-12-22-nine-role-integration-backlog.md`。

## 限制与下一批

- 本轮仅执行新增首批验收 spec（14 项），未重跑完整 890/891；round-129 的 891 项基线仍有效，但新 spec 加入后全量套件将为 905 项，后续需一次完整回归确认。
- X-01 每链取代表性页面/动作：未覆盖 U01 计划项陈旧写、U03 资源排期/交付提交页、U04 创作者详情页编辑器、U05 终止/争议页、U06 复用审批/下载旧写；未覆盖 creator viewer/owner、brand viewer、平台管理员；U02 已有独立旧证据。B1 未覆盖全部角色组合与全部项目深链分支。
- 平台管理员首次公共授权、授予/撤销/最后管理员、公开内容“审核”语义、安全日志与 PII 边界需用户政策决定（见九角色 backlog）；本轮未实施、未改动这些规则。
- 下一批候选：U03-S05 真实页面不可用登记/取消、U06 真实页面拒绝/取消/归档/政策修改，以及上述 X-01/B1 遗留页面与角色组合；之后再做完整 905 项回归与独立复核。
