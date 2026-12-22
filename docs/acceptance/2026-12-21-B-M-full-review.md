# B—M 全部复核总表（2026-12-21）

## 1. 结论

- B、C、D、E、F、G、H、I、J、K、L、M 十二个包均已完成本轮独立复核；**全部门禁当前均为 `accepted`，且 required artifacts 与当前工作树 SHA-256 失配为 0**。
- B/C/D/E/F/G/H/I/L/M 为按现有包级测试、当前源码与兼容性证据的**范围限定复核/兼容重签**；J/K 原有门禁保持 accepted，required artifacts 失配为 0，并补做了定向复验。
- 本轮没有新增或修改测试、业务代码；只更新门禁 JSON、复核报告与证据日志。U 收尾与 B—M 复核均不改变六链范围限定关闭结论，不上调任何角色计数（品牌端 0/4、创作者端 0/4、平台管理端 0/1）。
- 最终当前源码全量：**round-129 完整 891 项 = 887 通过、0 失败、4 跳过（39.3 分钟，退出 0）**；A 门禁已按当前源码重签为 `05fe1c0f...`。
- 2026-12-22 项目中心只读页面刷新后，A 门禁再次按页面源码重签为 `05fe1c0f...`；项目中心单元 5 项、定向 e2e 9 项、typecheck 通过；完整 891 基线仍为 2026-12-21 的 round-129（页面改动未触及业务代码/测试，B—M 门禁 artifacts 未变）。

## 2. B—M 逐包复核结果

| 包 | 复核结论 | required artifacts | 本轮主要证据 | 主要限制 |
|---|---|---|---|---|
| B | accepted，重签 | 19/19 匹配 | 当前源码完整栈 c597：`passed=true`、`coldBuild=true`、`skipPull=true`、`apiWorkerVerified=true`、`browserVerified=true`；B 单元/项目中心读门禁 6 项通过 | Docker Hub 仍不可达；基础镜像为 `public.ecr.aws` 离线导入；`skipPull=true` 非默认在线冷构建；非生产发布 |
| C | accepted，重签 | 35/35 匹配 | 157 PostgreSQL API、96 Node、6 真实浏览器通过；`readAccountGate=true` | 固定四方 C 演示与临时生产守卫本轮未重跑，沿用原声明；c-demo 两项在 round-117 为环境跳过 |
| D | accepted，重签 | 19/19 匹配 | D/E/F 共 42 后端、25 浏览器通过；D 专属业务断言保留 | 兼容性复签，不代表新增业务或生产验收 |
| E | accepted，重签 | 27/27 匹配 | E 终止/计划回算、只读语义及迁移测试适配复核 | 旧 proof 文件部分已不保留；历史结论保留在 2026-11-16 报告 |
| F | accepted，重签 | 15/15 匹配 | F 公开资料/服务分类与迁移测试适配复核 | 范围限定，不代表完整角色/生产发布 |
| G | accepted，重签 | 26/26 匹配 | G/H/I 三包后端 28 passed；浏览器证据沿用 round-117；当前 Next 16.5.2/生产构建/完整栈证据 | `releaseReady` 仍为 false；无公网部署/备份/性能/完整安全认证 |
| H | accepted，重签 | 19/19 匹配 | H 项目/任务/成果与 accepted_library 共享变化已重新绑定 | 同上；业务范围不扩展 |
| I | accepted，重签 | 10/10 匹配 | I 策划及共享模型变更已重新绑定 | 同上 |
| J | accepted，保留原门禁 | 28/28 匹配 | 当前树浏览器 104 项通过、`test_page_artifacts` 57 项通过、J Node 13 项通过；门禁原哈希不变 | required 清单未列部分 J 相关文件；原始 11-19 日志未保留，沿用 12-17 证据并补跑部分 |
| K | accepted，保留原门禁 | 46/46 匹配 | K 视频时间点/私有争议相关复验随 J/K 浏览器与后端批次通过 | required 清单未列部分 K 相关文件；不宣称真实模型、自动仲裁或发布 |
| L | accepted，重签 | 23/23 匹配 | L acceptance 19、`test_resource_scheduling` 31 通过；`readCollaborationGates` 返回 L true | 仅业务专项范围；旧 jp-L 原始日志未保留，当前已补跑 |
| M | accepted，重签 | 25/25 匹配 | M acceptance 36、`test_finance` 52、`test_finance_evidence` 68 通过 | 仅业务专项范围；不代表自动记账/真实支付或角色完成 |

## 3. 复核与证据链

- 逐包独立复核报告：
  - `docs/acceptance/2026-12-21-B-runtime-review.md`
  - `docs/acceptance/2026-12-21-C-account-review.md`
  - `docs/acceptance/2026-12-21-DEF-review.md`
  - `docs/acceptance/2026-12-21-GHI-review.md`
  - `docs/acceptance/2026-12-21-JK-review.md`
  - `docs/acceptance/2026-12-21-LM-review.md`
- U 收尾独立审计：`docs/acceptance/2026-12-21-U01-U06-closure-consolidation.md`（U01—U06 六链范围限定正式关闭；A 当前绑定 `05fe1c0f...`；六链不存在未关闭项；角色计数不变）。
- 当前源码终验日志：`.runtime/long-task/round-129/full-e2e-current.log`：**891 项，887 passed、0 failed、4 skipped，39.3 分钟，退出 0**。
- 当前源码完整栈：`.runtime/bcp-full-stack-verify-c597654c6d54.result.json`：`passed=true`、`coldBuild=true`、`skipPull=true`、`apiWorkerVerified=true`、`browserVerified=true`；Docker Hub 仍不可达，基础镜像由本地离线导入。
- 本轮门禁/复核日志：`.runtime/long-task/round-128/`；总复核由主控汇总，逐包结论由独立复核成员给出。

## 4. 不得据此宣称

- 不得把 B—M 门禁复签说成生产发布、公网部署、备份恢复、性能容量或完整安全认证；GHI `releaseReady` 仍为 false。
- 不得把范围限定业务复签说成九角色完成、无限定 U 链 `verified`、所有失败分支/真实页面全量覆盖或所有角色默认生命周期闭合。
- 不得把 C 固定四方演示、生产守卫的快照声明说成本轮重跑通过；不得把 round-117 通过的 890 项当作当前源码已自动全绿——当前源码以 round-129 的 891 项结果为准。
- 不得把 B 的 `skipPull`、离线基础镜像结果写成 Docker Hub 恢复或默认 `--pull` 冷构建已通过。
- 不得把门禁绑定工作树说成绑定提交/远端；当前工作树仍有未提交改动。

## 5. 后续仍需处理

- 九角色完整目标矩阵、平台管理员首次公共授权/完整平台矩阵与完整安全日志；
- NOP 旧限制文字、项目中心/README 等对外说明与最新门禁的最终一致性；
- C 的固定四方演示/生产守卫、J/K required 清单补全、K 真实模型/自动仲裁范围外事项；
- 生产部署、备份恢复、性能容量与正式发布验收；受限多模态 RAG 尚未开始。
