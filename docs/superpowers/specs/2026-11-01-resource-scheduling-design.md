# 本方资源与排期

## 依据与选择

按原工作包L/D06/U03继续；H、账户和双方项目已可用。原K区域/区块反馈已验收，真实视频时间点和取消争议仍保留，不冒充完成。用户授权连续执行。现有Membership有独立UUID及workspace/user唯一键，Workspace无version；BrandProject与品牌/创作者任务是现存不同表，资源/预约表尚不存在。

本包建设本方人员、设备、场地档案、成员能力及登记不可用时段、多资源预约、周日历、取消/改期和受影响任务提示。不做外部日历同步、设备租赁交易、收费或数学优化排程。所有日历私有到工作区，不因双方合作自动共享。

采用现有React/原日历布局与原生日期输入，无新日历依赖。冲突使用数据库行锁后重查半开区间，不安装全局PG扩展；相比只在前端提示可保证API并发不双占，相比自动调度保持范围可实施。资源容量固定1；多台同型号设备分别登记，不能以未实现的数量容量掩盖冲突。

## 权限与规则

- 原四角色不变：owner/admin管理资源及预约；member/viewer读本方日历和资源。非只读成员可登记/取消自己对应人员资源的不可用时段；经理可管理全部不可用时段。成员不能预约他人、编辑设备或代表团队改期。此为新L域在原角色层次的保守落地，不增加跨方权力。
- 资源kind为person/equipment/venue，创建后kind及person的user_id不可改。person仅关联本工作区当前非只读成员，同一workspace/user只登记一份，即使已归档也复用原档。其他kind的user_id必须null。人员被移除/转只读后历史不删除，eligible=false，不可用于新预约；历史预约显示警告。重新符合资格可恢复使用。
- 资源有name<=100、skills<=20个不重复非空标签(每个<=40)、notes<=1000、archived、version。设备/场地也可登记能力标签。没有价格、银行卡或私人联系方式。资源不硬删除；归档时存在end_at>now的未取消预约则409，先取消/改期。人员资源归档后不可新登记不可用时段。
- “可用”明确指本团队登记：active且eligible，排除已确认预约与有效不可用时段，不保证成员的外部真实空闲。不可用时段有start/end/reason<=1000、version、cancelled，person本人或经理可管理；新增不得覆盖已确认预约。可用时间无需捏造外部日历数据。
- 预约一次选择1—10个不同本方资源，所有资源原子确认；任一冲突则整单不保存。区间使用aware datetime，统一存UTC，界面按Asia/Shanghai(+08:00)显示；[start,end)允许前后相接，end>start，单次最多7天。不可用时段单次最多31天。查询区间最多62天，列表分页，不把截断列表冒充无冲突。
- 预约可不关联项目，用于内部准备；关联时项目必须当前本方可执行，task可选但必须同项目、本方且可执行。creator只能关联自己的CreatorProductionTask；brand内部任务用BrandTask，外部合作的品牌方只关联项目、不把对方制作任务当本方任务。task无project不合法。
- 项目/任务关联创建后不可改；要换关联先明确取消旧预约再创建新记录。改期可改title、时间、资源集合、notes，保留前后快照和说明；取消要求理由并保留历史。state仅confirmed/cancelled，取消立即释放占用，不更改任务状态、费用、交付数量或商业约定。
- 预约历史最多100次事件，其中预留最后一次给取消：最多99次改期，达到99次后不能再改期，但仍可取消并写入第100次事件释放资源。不能因本系统设置的历史上限把正常预约永久锁死。此规则不改已冻结events<=100约束，不截断历史。
- 新建/改期不得晚于关联项目/任务的截止日(按上海日期)。项目关闭或任务终态后不得新预约/改期，但经理仍可取消旧预约释放资源。其他业务后来缩短交期、取消任务或成员失去资格时，不静默移动/取消预约；GET显示outside_project_deadline/outside_task_deadline/task_closed/resource_ineligible警告及原关联，人工核对调整。

## 数据与并发

0018_resource_scheduling，父0017，仅新增：team_resources(Identity+Revision,workspace_id,kind,user_id nullable FKUser,name,skills JSONB,notes,archived,request_id,payload,created_by)；resource_unavailability(Identity+Revision,workspace_id,resource_id FK,starts_at,ends_at,reason,cancelled,request_id,payload,created_by)；resource_bookings(Identity+Revision,workspace_id,title,starts_at,ends_at,state,project_id nullable FK,task_id nullableUUID,notes,events JSONB<=100,request_id,payload,created_by)；resource_booking_items(workspace_id,booking_id,resource_id复合关联，booking/resource复合主键，不假定有独立id)。

资源workspace/id唯一，人员workspace/user唯一；其他表用同workspace复合FK防串单。独立task_id由side/项目服务严格验证，不伪造跨表FK；保存target_side由workspace.kind推导。JSON字段和状态/长度/版本/时间边界有DB约束。新建request_id在各表workspace范围唯一，payload含actor及完整原输入；相同actor/key/body返回原结果，改body409；授权先于重放，已取消或归档的同请求不新建资源。空迁移往返可行；任一新增表有数据时拒绝有损降级。冻结0015—0017不改。

锁规则：关联项目时先读权限定位，再按原brand workspace→creator workspace→project顺序锁定并重查成员/项目/任务；然后按UUID排序锁定全部旧/新资源，重查eligible、资源version及区间重叠。无项目时锁本workspace后资源。项目关联不可改，不制造跨项目锁次序。资源修改/不可用登记同workspace/资源锁序；行锁后冲突检查覆盖数据库中全部confirmed占用，而非已分页界面。团队经理权限锁后再次核验。所有DB写、版本递增和审计同事务，无文件写入/跨服务补偿。

创建/改期携带资源{id,version}列表，避免确认后资源被归档/换名仍盲写。资源PATCH、不可用取消、预约改期/取消各用自身version；若关联项目/任务，新建与改期另带project_version/task_version并核对当前对象。预约不修改项目/任务，因此不假增其业务版本。GET警告计算当前状态。

## 固定API/DTO

全部在 `/api/v1/workspaces/{wid}`。对象只输出本方范围，UUID不授予权限，所有Input额外字段禁止。

ResourceOut={id,kind:'person'|'equipment'|'venue',user_id UUID|null,member_name str|null,name str,skills:str[],notes str,archived bool,eligible bool,version int,created_at,updated_at}。
UnavailabilityOut={id,resource_id,starts_at,ends_at,reason,cancelled,version,can_manage bool,created_at,updated_at}。
ResourceRefInput={id UUID,version int}。
TargetProjectOut={id,title,version,due_date}；TargetTaskOut={id,title,version,due_date,status}。
BookingEventOut={id UUID,action:'rescheduled'|'cancelled',actor_name str,note str,before JSON snapshot,after JSON snapshot,created_at}；snapshot仅title/time/resource ids/state/notes，不含私有任务内容。
BookingOut={id,title,starts_at,ends_at,state:'confirmed'|'cancelled',resources:ResourceOut[],project:TargetProjectOut|null,task:TargetTaskOut|null,notes,version,events:BookingEventOut[],warnings:str[],can_manage bool,created_at,updated_at}。
ConflictOut={resource_id,kind:'booking'|'unavailability',id,title,starts_at,ends_at}；CheckOut={available bool,conflicts:ConflictOut[]}。
Page<T>={items:T[],total:int}。

- GET `/resources?kind=&q=&archived=false&limit=24&offset=0`，kind可省略；GET `/resources/{id}`。
- POST `/resources` {request_id,name,kind,user_id:null默认,skills:[]默认,notes:''默认}→200 ResourceOut；PATCH `/resources/{id}` {version,name?,skills?,notes?,archived?}→ResourceOut，kind/user_id不可传。
- GET `/resources/{id}/unavailability?from=aware&to=aware&limit=100&offset=0`→Page；POST同base {request_id,resource_version,starts_at,ends_at,reason}→200 UnavailabilityOut；POST `/{entry_id}/cancel` {version,resource_version}→UnavailabilityOut。取消已cancelled同version可409，不生成重复事件。
- GET `/resource-targets?limit=24&offset=0`→Page<TargetProjectOut>，只当前可执行本方项目；GET `/resource-targets/{pid}/tasks?limit=100&offset=0`→Page<TargetTaskOut>，只本方可执行任务，brand外部项目返回空任务而非创作者私有稿。项目详情沿原API，不另扩权。
- GET `/resource-bookings?from=aware&to=aware&resource_id=&project_id=&state=&limit=100&offset=0`→Page<BookingOut>；GET `/resource-bookings/{id}`→BookingOut。时间条件为与区间重叠，不是仅start落入区间。
- POST `/resource-bookings/check` {resources:ResourceRefInput[],starts_at,ends_at,exclude_booking_id:null默认}→CheckOut，纯检查无预留；不替代真正写入锁后检查。可被当前成员读取本方冲突，不跨workspace。
- POST `/resource-bookings` {request_id,title,resources,starts_at,ends_at,notes:'',project_id:null,task_id:null,project_version:null,task_version:null}→200 BookingOut。
- POST `/resource-bookings/{id}/reschedule` {version,title,resources,starts_at,ends_at,notes:'',reason,project_version:null,task_version:null}→BookingOut；reason必填1—1000。project/task关联只能使用原记录，不接受更换字段。
- POST `/resource-bookings/{id}/cancel` {version,reason}→BookingOut。所有成功变更追加事件，不删旧预约。

错误：resource_not_found404、forbidden403、invalid_input422；resource_version_conflict409、resource_request_conflict409、resource_in_use409、resource_ineligible409、schedule_conflict409、schedule_target_invalid409、schedule_deadline409、booking_locked409、booking_history_limit409。跨workspace对象404。普通参数校验不暴露SQL/路径。冲突具体项可由check接口取得，写冲突后刷新check/日历，不伪称已占位。

## UI与归属

新页面 `/app/{wid}/resources`，入口嵌入既有合作执行/项目导航分组，不再新增一列菜单墙。页面“排期”“资源”两个tab；排期为7天周视图+可切清单，手机按天纵向，周切换/今天/资源筛选/状态，真实预约可打开详情/改期/取消；资源页列表按人员/设备/场地筛选、标签、可用登记与归档。所有数值不伪造空资源占位数据。

经理新建预约有名称、开始/结束、资源多选、可选项目/任务及备注；先检查冲突，最终显式确认才写。展示资源名称、时间区间、当前关联和改期影响；取消与归档必须确认。人员本人可从资源详情登记自己的不可用，其他普通成员只看。普通成员不出现不可工作的经理按钮。原任务详情可以进入同项目筛选的资源页；这不隐含预约或任务完成。

用既有表格、Dialog/原生输入和Lucide，操作反馈及键盘可用；空/加载/错误/只读齐备。创建结果未知重放固定UUID/body，409停旧确认、保留输入并重新检查。状态事件不盲重试；权限/身份/base变化销毁旧读取/401广播。真实生成schema别名，不保留并行临时契约。与K的私有制作/正式审阅不混用状态。

backend worker仅apps/api/**及专属报告；frontend worker仅components/resource-scheduling/**、专属Node/HTTP UI测试及报告。parent负责route/导航/原任务入口、OpenAPI/types、public备份迁移、真实E2E与唯一文档；独立review只读。

## 验证

真实PG先缺端点RED；八角色/跨团队、人员资格与移除/只读后历史、不重复人员、标签/时间与timezone边界、半开相接/重叠、同资源并发预约单成功、多资源部分失败整单回滚、改期释放原占用/取消后新预约、不可用与预约竞争、资源归档、三类target绑定、交期后来缩短的警告、幂等/回包未知、版本/锁后降权、事件上限/审计回滚、空/有损迁移及原任务计量不变。

前端Node验证时区/周区间/精确输入，HTTP契约验证操作/冲突/原请求/迟到和四尺寸，不充PG。真两账户同一团队安排摄影师+设备+场地，制造冲突→改期→取消释放→不可用约束；另一团队不可读，成员只登记自己，关联本方任务而非对方私稿，实际周历/清单可用。备份原指纹后0018仅重启verified9002，独立源码/像素review、完整回归、build/private traces/健康后登记。不算优化调度/外部日历或全部L之外模块。
