# P1：本方经营统计、来源明细与导出

承接原规划P第223—228行，O2最终60PG/273Node/146browser/build45及独立R1闭环后启动。用户持续执行授权；先实现无需全局管理身份的本方统计，再做P2平台身份与用户/公开内容治理、投诉、任务异常及用量。不是将P缩成统计，也不提前登记平台角色完成。工程已有真实合作、正式交付、两方私有账本与制作任务；不添加历史事实表、费用或业务状态。

## 决策与边界

- 选择按已有业务数据即时汇总并提供可回查明细，而不是先做全平台图表、随机演示指标或新建报表仓库。代价：当前状态会影响重查结果，不提供历史时点还原；海量负载留R验证。
- 本方所有者/管理员可读、导出；普通和只读成员403，非成员404。平台无默认读取、公开注册不自授管理权。同一合作双方的私有账本、人员分工绝不互相透出。
- 无迁移、新表、持久报表缓存、自动任务或业务写接口。原0023及以前升级体冻结；不改auth、原费用写流程、报告/PPT/Linear/Git或部署服务。
- 统计指标均带实际口径：版本数不是作品件数；当前新建任务状态不是工时/生产力；手工收付记录不是银行实付、营业额或利润。不同交付单位不混加。本包不算接模型或RAG。

## 范围与日期

查询start_date/end_date均必需ISO日期，闭区间、最长366天，start<=end<=服务器当前Shanghai日期；无时区歧义。涉及created_at/reviewed_at的记录使用Asia/Shanghai当地自然日，SQL边界为起日00:00到末日次日00:00半开。收付按已有paid_on业务日期，不按录入日期；不把未来记录当当期实收付。generated_at为当前aware时间。

一次请求先锁本Workspace并重新核Membership/manager，按本方实际来源投影；沿finance现有工作区锁策略，跨团队只读关系，不反向锁对方。没有业务写或audit副作用。源投影失败不退回裸ID或跨方链接。所有统计先过滤当前授权来源再计数；不先截取一页/固定前N再假称全量。不同HTTP请求不承诺同一快照，UI查询变更清旧摘要/明细，成功日期显式显示；刷新重读全部。

## 四类可核对统计

1. cooperation：Cooperation真实两方之一，本期created_at的邀请记录总数及当前持久status分布（pending/accepted/declined/revoked/expired/confirmed）。不将内部代录Proposal再算成一份对外合作，不从amount推算营收。source_href本方/cooperations/{id}。
2. delivery：品牌方实际BrandSubmission→BrandTask→BrandProject同workspace正式记录；创作者只经本方confirmed Cooperation→CreatorProductionTask→CreatorProductionSubmission→真实BrandSubmission完整映射。草稿/上传/私人页面保存不算提交。按created_at统计本期正式提交版本；按reviewed_at统计本期accepted/changes_requested版本，包括上期提交本期审阅。一个版本本期提交并审阅产生两条不同事件明细（submission/review），不是两个作品；各summary各自对应。href本方/projects/{pid}?task={本方真实tid}，创作者不拿品牌镜像ID。
3. finance：只读本方FinanceEntry及其同workspace有效FinanceSettlement，并核本方有权项目。未作废Entry按created_at计本期新记应收/应付；有效Settlement且原Entry未作废按paid_on计本期已登记收款/付款，不限Entry创建期。不得用“本期应收减本期收款”冒充未收余额，也不显示利润。金额全CNY整数分，无重复join累计；无效/作废、外方账本不计。href本方/finance?project_id={pid}。不读凭据文件/备注/付款reference或对方名称。
4. workload：本期新建的本方任务当前status分布及当前逾期未结数。品牌只统计内部BrandTask，排除真实CreatorProductionTask.brand_task_id镜像；创作者只本方confirmed合作的CreatorProductionTask，不能把品牌内部分工作本方任务。status沿现有6种任务状态，overdue只todo/in_progress/changes_requested/submitted、due_date<当前Shanghai日且项目active、创作者未收尾。任务仍可在归档项目历史中列为新建记录，但不算待执行逾期。assignee_name只已有任务有权姓名或null，不输出邮箱、成本、历史输入正文。href本方实际任务。无工时记录，不输出利用率/小时。

所有四类来源必须实际存在且其父关系一致。第三工作区、损坏正式映射、外部私稿/费用不能改变summary/total；用户可通过明细链接回到已有业务页面。标题等不执行HTML。

## 固定API与DTO

根`/api/v1/workspaces/{wid}/reports`，所有DTO Reporting前缀。

- GET `/overview?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD` -> ReportingOverview。
- GET `/records?category=cooperation|delivery|finance|workload&start_date=...&end_date=...&limit=24&offset=0` -> ReportingRecordPage；limit1..100，offset>=0，按occurred_on降序/id稳定排序。过滤后total。
- GET `/export?category=...&start_date=...&end_date=...` ->完整同口径CSV附件（UTF-8 BOM、逗号、csv标准库、固定表头），最多10000条，超过上限422 report_too_large，无截断假完整。空数据只有表头。文件名只使用受控category/ISO日期。响应不含storage path/原始payload；保留no-store和attachment。用户文本以=,+,-,@或tab/CR/LF起头（含前导空白）须防公式注入，纯整数金额作为数值；不通过公式显示金额。

ReportingStatusCount=`{status:string,count:int}`，status固定实际所属模型枚举。

ReportingOverview=`{workspace_id:UUID,workspace_kind:'client'|'creator',start_date:date,end_date:date,timezone:'Asia/Shanghai',generated_at:awareDatetime,cooperation:{created_total:int,by_status:ReportingStatusCount[]},delivery:{submitted_versions:int,accepted_versions:int,returned_versions:int},finance:{currency:'CNY',receivable_created_minor:int,payable_created_minor:int,received_minor:int,paid_minor:int},workload:{created_tasks:int,by_status:ReportingStatusCount[],overdue_current:int}}`。

ReportingRecordOut=`{id:string,record_id:UUID,kind:'cooperation'|'submission'|'review'|'entry'|'settlement'|'task',title:string,source_href:string,occurred_on:date,status:string,status_label:string,assignee_name:null|string,amount_minor:null|int,direction:null|'receivable'|'payable'}`。稳定id为kind:record_id，同一正式版本submission/review分别去重；额外源正文/版本payload不返回。

ReportingRecordPage=`{items:ReportingRecordOut[],total:int,start_date:date,end_date:date,generated_at:awareDatetime}`。

错误沿已有统一错误：非成员404 reports_not_found，非manager403 forbidden，日期/分页/category422 invalid_input，过大导出422 report_too_large，真实db503。GET不写审计，数据库可核来源，原数据完整行守恒。

## 界面与接线

`/app/{wid}/reports` export `ReportsPage()` 无必需props。入口在原“工作区管理”内manager-only“经营统计”，仍品牌5主组/创作者4主组；登录/deep-link/debug入口同manager范围，换工作区丢旧筛选。非manager有清楚无权状态且不发私有统计请求，服务端仍权威。

默认本月1号至今日；日期表单应用查询后固定已应用的日期，编辑尚未应用不偷偷改报表标签或导出。四个tab合作/交付/费用/工作量，摘要是全期指标不是当前页；当前tab明细含来源链接/当前状态/对应日期。费用金额按分准确格式化，数值列对齐；无“AI能力”、无卡片墙/营销、无随机趋势。白底/现有中性色与少量绿色强调，Lucide图标，真实状态、空/失败/重试及最后读取时刻；四宽390/1024/1440/1920无横向页面溢出，数据表可局部横滚或改小屏条目。

请求按workspace/kind/role/user及已应用日期/category/page隔离，旧200/401/403/404不能清当前scope；当前401/403/404清摘要、明细、已准备导出并释放busy。不在新日期标签下保留上期数据；任一摘要/明细失败不伪装成功全0。GET导出不改业务，进行中禁重复；blob来源严格API附件与安全文件名，URL及时释放，不能在失败时下载错误JSON。分页/导出须用已应用参数，刷新重置当前页并重读摘要和明细，retry不改变范围。可用响应与当前scope一致才下载。

## 执行与证据

后端worker仅apps/api/**及.runtime/reporting-backend-report.md；UIworker仅新components/reporting/**、专属Node/HTTP tests及.runtime/reporting-ui-report.md。父级nav/route/entry/debug/generatedtypes/实际API-E2E/docs/原数据/独立复核；新reviewer仅报告。旧组件/O2/服务/DB公共迁移/Git不分给worker。

真实PG TDD覆盖两个端8角色、第三方/损坏映射、日期边界含Shanghai午夜/闰日/366限制、跨期提交审阅、正式版本去重、镜像任务排除、作废收付与paid_on跨期、分页总数、CSV全量/公式防护/超限、GET全表守恒与并发锁后角色重读。HTTP组件覆盖异步迟到/撤权、日期草稿vs应用、失败不全0、分页/导出准确性及4宽；父级实际业务构造核对JSON/CSV与来源链接。所有测试真实证据登记，不用一组mock证明后端权限。
