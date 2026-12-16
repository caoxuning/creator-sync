# 交付版本图片区域与详情页区块批注

## 来源与边界

依据原规划K/U04，在已运行的正式图片交付、详情页成品、退改/验收链上补批注处理。用户明确授权沿原规划持续实施；本包属于已有审阅流程的扩展，不新增社区评论、实时协作、自动验收或专业绘图器。新增接口和数据需单独迁移，先验收0016成品包再实施。

采用服务端版本化批注+前端归一化区域选择。替代方案是仅在审核意见里写坐标（不能可靠定位），或引入完整白板引擎（范围过大）；本包选择轻量、可测试的矩形区域和稳定区块ID。视频文件/播放尚未接入，不提供假的时间点入口；其真实媒体能力与时间反馈作为原K后续任务，不计本包完成。

## 业务规则

- 批注必须绑定确切BrandSubmission.id。现有BrandSubmissionMedia只有submission_id/media_id复合主键，没有独立id；图片目标因此使用从本版关联派生的资源UUID，不使用任意Media ID或私有上传ID。详情页文字目标为该冻结artifact的block.id。不能将旧版目标复制到新版，不能以“最新版本”动态解析历史目标。
- 当前确实参与合作的双方成员可读正式反馈；品牌、创作者所有者/管理员/成员可写，只读不可写。品牌成员可以提出意见，但仍无最终验收权。创作者私有草稿不进入反馈读模型。
- 可写对象仅当前最新正式submission，decision为pending或changes_requested、项目仍可执行且本方账户/工作区有效。accepted/superseded/项目关闭后仅读。旧版批注在新版本提交后继续保留在旧版历史，不自动解决或重新定位。
- 图片区域x/y/width/height为相对实际图片的有限小数，均位于[0,1]，宽高>0，x+width、y+height不超1。区域选择不把object-fit的留白算成图片。支持拖动选择，也提供键盘可填写的百分比字段和整图区域，不靠鼠标独占功能。图片未加载成功不可创建区域。
- 详情页区块批注引用确切区块ID并显示冻结内容的简短摘要；输入意见1—2000字，纯文本。每份submission最多500条批注，每条最多50次状态事件，历史不可覆盖。
- 状态为open、addressed、resolved。另一方非只读可用说明将open标为addressed；提出方的非只读可resolve，或将addressed/resolved重新open。提出方不把自己的意见伪装成另一方已处理。事件记录操作者、侧、原/新状态、说明和时间。仅改变批注处理状态，不改变正式审阅decision、验收数量或归档门槛；本包不新增未解决批注强制阻断规则。
- 退回后可在旧的最新正式版本下标记处理情况，再保存/提交新成品。正式新版出现后旧版反馈锁定；新稿自行接受新的审阅，不继承旧版通过或批注完成状态。

## 数据和接口契约

0017_submission_feedback，父0016_page_artifacts；只新增submission_feedback表，不改已应用迁移。字段：id UUID，project_id、task_id(BrandTask)、submission_id、author_workspace_id、author_id、author_name、author_side，target JSONB，comment text，status，version int，events JSONB，request_id UUID，request_payload JSONB，created_at、updated_at。submission/author/request唯一；目标/comment创建后不可改。约束/服务验证上述类型、边界、状态和历史上限。有批注时拒绝有损降级；空库往返可行。

双方既有正式submission路径为base；creator的submission_id沿现有BrandSubmission.id。接口：

- GET `{base}/feedback`：返回FeedbackWorkspace={task_version,project_version,submission_id,submission_sequence,decision,can_write,side,images,blocks,items}。images={id:本版派生资源UUID,name,mime_type,width,height}；blocks={id,type,summary}仅来自当前artifact；items为完整本版批注及有界事件。输出不含storage_key、私图ID或请求payload。
- GET `{base}/feedback/images/{resource_id}`：当前成员、同项目/任务/submission、对应资源和品牌边界验证后返回本份正式图片，no-store/nosniff。详情页资源复用0016冻结manifest/hash核验；普通图片复用已发布图片的安全读取。不得以私有原图替代缺少的正式副本。
- POST `{base}/feedback`：{task_version,project_version,request_id,target,comment}。target为严格判别联合：{kind:'image',resource_id,x,y,width,height}或{kind:'block',block_id}。锁后检查当前成员和同一正式对象；相同author/request及完整body重放原条目，不新增事件或计数，不同body409；重放先于可写状态/版本门槛，但不能绕过当前授权。
- POST `{base}/feedback/{id}/status`：{task_version,project_version,version,status,note}。按上述双边状态权限检查，addressed说明必填；旧version409。没有宽泛PATCH/删除意见入口。

固定读模型：ReviewImageOut={id UUID,name str,mime_type str,width int,height int}；ReviewBlockOut={id UUID,type:'heading'|'text'|'image'|'parameters',summary str<=240}。FeedbackEventOut={id UUID,actor_name str,side:'brand'|'creator',from_status:'open'|'addressed'|'resolved',to_status:同枚举,note str,created_at datetime}。FeedbackOut={id UUID,submission_id UUID,target:FeedbackTarget,comment str,status,version int,author_name str,author_side:'brand'|'creator',created_at,updated_at,events:FeedbackEventOut[],can_address bool,can_resolve bool,can_reopen bool}。FeedbackWorkspace={task_version int,project_version int,submission_id UUID,submission_sequence int,decision:'pending'|'accepted'|'changes_requested',can_write bool,side:'brand'|'creator',images:ReviewImageOut[],blocks:ReviewBlockOut[],items:FeedbackOut[]}。创建及status写入返回完整FeedbackWorkspace，而非任意单条，便于统一接受单调计数。

资源标识协议：使用Python `uuid5(NAMESPACE_URL, f'urn:bcp:submission-resource:{formal.id}:{link.media_id}')`，不是给旧表补列或依赖不可用的link.id。读取和创建目标时只遍历已授权的这一版正式关联、计算并匹配标识，再执行原资源/manifest/字节校验；不作全库反向解析。相同物理图片在另一个正式版本有不同标识。JSON目标没有独立资源FK，因此每次访问仍需服务端验证现存同版关联；UUID不授予权限。

feedback读写使用的task_version明确为此正式BrandTask.version，两端一致，不混用creator私有制作任务计数。反馈写只递增该正式任务及项目计数，不改变任何任务status或私有稿；J保存仍因project_version变化要求刷新。创建request_payload保存完整输入及确切submission/target；事件仅记录实际状态变化，resolved再次resolved无效409，不追加假事件。

错误码固定：feedback_not_found404、forbidden403、invalid_input422；feedback_version_conflict409、feedback_locked409、feedback_request_conflict409、feedback_limit409、feedback_state_invalid409。实际图片损坏/缺失沿既有page_reference_invalid409或storage_unavailable503。主体路由严格判断正式参与方；brand内部代录记录可使用brand侧反馈，只有确实有CreatorProductionSubmission的另一方能访问creator侧。不要求给普通内部任务伪造第二方。

成功写入批注/事件和原task/project版本递增、审计在同事务；沿已有锁顺序brand→creator→project→formal task再feedback，锁后重查成员。跨项目、私有版本、错误side或资源404；只读写403；无效输入422；过期计数、历史不可写、限额409。反馈版本变化会要求旧审阅确认刷新，不静默覆写。纯读取无副作用。

## 界面与归属

每个正式版本内按需展开“批注与处理”，不是新主菜单；展开才读取。显示版本号、作者/侧、状态、定位目标及意见，按全部/未解决筛选。旧版明确只读。选图片后展示真实资源，区域外框与编号，选择或键盘字段均需明确确认才POST；选择区块采用冻结block选项和摘要。取消0写，busy防重复，错误/409留输入并刷新，未知创建结果重试原UUID/body；账号/项目/版本切换使旧读写和401失效。修改状态有目标和影响确认，不代表验收。

backend worker只apps/api及专属报告；frontend worker只components/submission-feedback/**及专属Node/HTTP UI tests；parent接brand和creator原正式记录、生成真实types、迁移/真实业务E2E/唯一文档。API/DTO改动先按本spec裁决；实现前确认0016包已收口，避免最终回归中途变化。

## 验证门槛

先真实PG缺接口RED，覆盖两端八角色、跨单/错误目标、最新/旧版/来源、有限坐标及边界、幂等并发、事件权限、锁后降权/移除、审核竞争/版本、实际图片字节、事务回滚/审计和有损迁移。几何Node覆盖拖动方向、缩放留白、键盘和归一化边界；真实React/模拟HTTP覆盖生命周期/409/未知重放，不充当PG。

真实两端：品牌成员在正式v1图片框选问题，创作者成员查看并标记处理，品牌方解决/重开；经理退回→新v2，v1批注只留v1不挪到v2；详情页block及图片目标都可用，历史读和只读拒写，批注本身验收量0。四尺寸实际图片/区域截图与键盘测试、独立源码和像素审查；备份/原记录核验后升级0017，完整回归后登记。不得把视频、争议或整个K宣称完成。
