# 项目里程碑与任务看板实施计划

> For agentic workers: use subagent-driven-development with scoped implementers and independent review. Preserve existing work and do not commit.

**Goal:** 在既有项目中完成本方阶段管理、真实状态看板及受控移动。
**Architecture:** 共享Milestone单体服务，独立增量表；看板调用既有任务命令，不复制状态机。
**Tech Stack:** FastAPI、SQLAlchemy/Alembic、真实PostgreSQL；Next/React/TypeScript、Radix、Lucide、现有CSS，无新运行依赖。
**Spec:** docs/superpowers/specs/2026-11-01-project-execution-design.md（完整固定API与角色/状态协议）。

## 约束与归属

PowerShell7全路径、apply_patch、先红后绿、只本仓库、不提交Git、不改报告/PPT/任务书/Linear，不输出私有凭据。原9001/9002继续使用；实际升级前备份。任务书编写已结束，本工作包不改其文件。角色总分母仍4/4/1。

后端实施者仅apps/api（models、0013迁移、新milestone_schemas/routes/services及测试，必要旧head/表集合契约同步）；里程碑前端实施者仅components/project-execution/milestones.tsx、milestone-editor.tsx、milestones.css及专属测试；父线程负责共享types/domain/看板/CSS/项目页集成、OpenAPI生成、真实迁移、E2E、文档。独立审查者只读代码与截图。共享API以spec为准，冲突先记录裁决再继续，不擅自改另一方文件。

## 任务一 里程碑后端

- [x] 以test_project_milestones.py调用两类路径先观察404失败，再实现模型/0013/schema/服务/router；用现有cooperation/production fixture，不打印登录token。
- [x] 验证`checkpoint`完成仅记录核对不改tasks/accepted_quantity；`acceptance`未验收返回409，数量齐全且来源有效才可完成，状态/锁后权限/跨项目引用/有损downgrade有明确断言。
- [x] 运行新专项及production/closure/cooperation关键回归，保留原精确响应字段，不借新模块改写原有状态接口。

## 任务二 里程碑UI

- [x] 契约测试先失败：manager可建、member/viewer只读，弹窗取消无写，错误保留、409不可盲重试，引用ID与完成说明正确。
- [x] 实现`MilestonePanel({base,projectVersion,dueDate,locked,manager,tasks,deliverables,onChanged})`，其中base为已有projectAPI路径，tasks为共享ExecutionTask[]，deliverables含id/title/unit/required_quantity/accepted_quantity/remaining_quantity。类型位于父线程types.ts，直接别名生成MilestoneOut。
- [x] 新建/编辑先核对再写；各状态命令ConfirmDialog；PATCH全量字段/原kind与乐观版本；成功刷新里程碑和项目，待请求期间禁重复/退出，离开后忽略迟到回调。

## 任务三 看板与项目集成

- [x] domain单测先RED：5状态分组、取消过滤、角色移动权限、日期/交接提示、原query/hash保留。
- [x] 看板桌面拖放与移动select共用确认命令，只调用原TaskUpdate；卡片用原任务详情回调，非法列禁拖。暂不增加新库。
- [x] 品牌ProjectTasks及creator Detail增加列表/看板/里程碑切换，保留默认列表与task深链接，外部品牌仅列表/只读看板。里程碑摘要不泄露对方私有阶段。正在编辑制作稿时按原离页保护核对，不能切换丢稿。

## 任务四 备份迁移与端到端

- [x] OpenAPI实际导出并生成TS；真实PG专项及Node/API初始化harness通过。
- [x] `scripts/backup-project.ps1 -Label pre-0013`，校验public dump及媒体；原工作区六表全行指纹。仅成功后升级0013并重载9002。
- [x] 真实浏览器新fixture两端创建阶段、准备确认不验收、验收型数量门槛、成员/只读、拖动取消及确认、409刷新、深链接恢复，保留原业务链断言。
- [x] 1920/1440/1024/390截图与DOM溢出0；独立源码/像素审查、最后类型/生产构建/私有trace检查、health200。

## 任务五 收口

- [x] 关闭实际发现的P1/P2并复测，说明未覆盖范围，不用子集和当全量通过。
- [x] 更新唯一功能说明、角色进度、接口约定、实施台账和verification，逐项登记本计划，不将本包等同全部H或完整角色完成。

## 实际收口

2026-11-01：public0013及已核实9002重载完成，原六表全行指纹不变。父级PG里程碑60通过，实施者最终150/129为有重叠的限定后端集合。最后真实API Node201通过；全浏览器169项为168通过、1私有配置条件跳过、0失败（6.1分钟）；类型/生产构建38traces、私有违规0。独立源码4项P2均关闭，16张真实四尺寸图审查无新增视觉P1/P2。实际health均200。详见verification本轮节及review报告；不宣称全部H、完整角色或完整API验收结束。
