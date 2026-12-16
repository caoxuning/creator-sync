# 项目里程碑与任务看板设计

依据：原完整进度规划H、角色矩阵及用户确认的项目概览／任务看板／里程碑设计。2026-11-01用户要求继续实施。保留现有任务、正式交付、数量验收和多合作单；不改报告、PPT、任务书或Linear。

## 业务边界

- 项目＝已有合作单执行页，品牌总体项目继续做跨单汇总。里程碑只属于一个执行项目和一个工作区，创作者内部计划不自动向品牌共享。
- 品牌内部项目与创作者制作项目可设置本方里程碑；品牌外部合作页只读正式镜像任务与验收进展，不通过本包获得对方草稿或内部里程碑。
- 准备类checkpoint：负责人填写阶段目标，关联任务作进度参考；负责人以非空说明明确确认目标已核对。该确认不改变任务状态和交付数量。
- 验收类acceptance：关联至少一个本单交付项，只有每个交付项实际accepted_quantity达到required_quantity且不存在来源待核对时才能完成。不能以任务数、取消、提交或手动勾选冒充数量验收。
- 里程碑planned／active／completed／cancelled；planned可开始、取消，active可完成、取消，completed/cancelled可带原因重新打开到planned。完成/重开/取消均需确认弹窗。改名、日期、关联对象限planned/active；无硬删除。
- completed记录保留完成时说明/时间。若实际验收条件后来不满足，读模型标记needs_recheck，不倒改历史或自动验收。项目归档/创作者收尾后本方里程碑只读。
- 里程碑是阶段管理记录，不改商业交期、不新增支付或原归档阻断条件。其目标日不得在写入时晚于本单有效交期；后续商业变更令目标日越界时显示风险，不静默改期。
- 负责人管理本方里程碑，成员及只读可读。品牌内部普通成员仍可按原规则管理任务；创作者普通成员只能把本人可编辑任务开始为in_progress，不能代表团队提交。

## 实现与接口

新增project_milestones表：id、workspace_id FK、project_id FK、request_id UUID、request_payload JSONB、title、description、kind、due_date、status、task_ids JSONB、deliverable_ids JSONB、version、completion_note、completed_at nullable、created_at、updated_at；workspace/project/request_id唯一。无需修改旧任务表及原响应字段。JSON引用在每次写入按当前工作区、项目和实际任务源验证，跨团队/跨单404，重复和超限422。每单每方最多100条（含历史），单条最多200任务、50交付项；不截断已有任务列表。

两套路径共用服务：`/workspaces/{wid}/brand/projects/{pid}/milestones`、`/workspaces/{wid}/production/projects/{pid}/milestones`。品牌外部项目在该私有里程碑接口不可读写；创作者通过既有确认合作授权。

- GET列表返回`{items:MilestoneOut[],total:int}`，全部有序记录，最多100。
- POST创建`{request_id,project_version,title,description,kind,due_date,task_ids:[],deliverable_ids:[]}`，201返回MilestoneOut；初始planned。新建编辑器生命周期固定request_id；锁后检查同key，业务payload（排除project_version/request_id）相同返回原记录，不同409 milestone_request_conflict。结果未知重试保留原key及内容，不因项目版本变化重复建阶段。重新核对同一新建输入仍使用原key，已存在结果必须先读回。
- PATCH `/{id}`，`{project_version,version,title,description,kind,due_date,task_ids,deliverable_ids}`全量可编辑字段；kind创建后不可改变（传原kind，变更422/409），200返回MilestoneOut。
- POST `/{id}/{start|complete|cancel|reopen}`，`{project_version,version,note}`；complete/cancel/reopen非空note，start允许空。完整前置校验，200返回MilestoneOut。

MilestoneOut字段：id UUID、workspace_id UUID、project_id UUID、title str、description str、kind checkpoint|acceptance、due_date date、status planned|active|completed|cancelled、task_ids UUID[]、deliverable_ids UUID[]、version int、completion_note str、completed_at datetime|null、created_at datetime、updated_at datetime、can_complete bool、blockers str[]、needs_recheck bool、overdue bool、outside_project_deadline bool。blockers稳定码：milestone_acceptance_incomplete、milestone_source_unverified。checkpoint的can_complete仅代表active且可人工核对，不代替已完成。

错误：milestone_not_found404、milestone_version_conflict409（含项目版本）、milestone_request_conflict409、milestone_state_conflict409、milestone_incomplete409、milestone_limit409、milestone_dates_conflict409；沿用403、project_locked、external_project_read_only等。POST/PATCH沿用同源验证，审计不记录会话/密码/私有草稿。

创建/编辑/开始/完成校验目标日不晚于当前项目交期；取消/重新打开保留日期风险但允许执行，避免交期缩短后完成态既不能编辑也不能重新打开。重新打开后上次完成说明/时间作为历史显示，不冒充当前已完成。

品牌写：先锁workspace并重验成员，拒绝外部项目，锁项目；创作者写：复用brand→creator→project锁序并锁后重验成员。再检查project_version/milestone.version、引用、有效项目/品牌。所有修改bump项目及记录、审计同事务提交。GET不按错误工作区泄露记录。0013增量迁移保留旧表；有新记录时拒绝有损降级。

## 页面与看板

沿原中性白底/深色文字/克制状态色与滚动布局；不新增主导航。项目任务区增加列表／看板／里程碑视图，默认保持列表，`view=board|milestones`可刷新恢复；选中任务始终可回到原详情，保留所有其他查询参数和hash。

看板5列：待开始、进行中、待审核、待修改、已验收；已取消通过筛选显示单独分组。按任务状态真实分组，搜索标题、负责人、里程碑；空列不消失。卡片展示负责人、交付项、版本数、截止日、逾期/待交接/资料待核对。原列表和任务详情可切换，不能重复显示两份清单。

桌面原生拖放只产生待确认移动；必须确认后调用旧TaskUpdate。提供同权限的下拉移动入口供键盘/触屏操作。普通todo↔in_progress和changes_requested→in_progress依旧后端校验；创作者成员只能本人→in_progress，品牌外部只读。submitted/accepted/changes_requested不能用拖动伪造；点卡片进入原提交/审阅页面。取消/恢复仍走原规则与确认，不由拖动代办。409保持错误、锁住当前确认，刷新任务并让用户重新核对，禁自动重试和虚假本地成功。

本方里程碑页为紧凑有序阶段列表，顶部下一阶段/最近目标日/逾期计数，表单用居中对话框。现有商品/交付图保持；没有素材时不虚构缩略图。品牌外部看板不请求创作者私有里程碑接口。

## 验收

先真实PG RED再实现：两类执行项目、全角色/外国工作区、旧版本/锁后降权、非法状态、重复命令、日期、无副作用准备确认、数量验收/来源核对、关闭后只读、迁移往返与降级拒绝。看板回归覆盖拖动取消0写、确认一次、非法跨列/角色不可写、409刷新、键盘触屏替代、过滤、深链接、两团队隔离、里程碑创建/完成/重开。1920/1440/1024/390实际渲染，文档横向溢出0，独立源码及像素评审。先public/媒体备份再0013升级，原工作区指纹核对，只重启本项目9002；旧服务不动。
