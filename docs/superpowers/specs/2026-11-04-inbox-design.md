# O2：业务通知、本人待办与办理跳转

原O后半包；O1已42PG+1宿主symlink跳过、259Node、67浏览器、3P2/P3独立复核及原数据核对收口。继续原规划，不新增角色或另造报价/验收/排期事实。仅项目内代码与唯一docs，不改报告/PPT/Linear/旧工程。

## 数据立场

通知是**已提交业务AuditEvent的受授权只读投影**，不是把所有日志端给用户：明确action白名单、解析并核当前业务来源/双方、按角色与本人职责筛选、提供安全的办理链接和本人已读状态。事件ID就是通知ID，同一事件不会因刷新/轮询反复创建；生成同一业务结果的幂等重放本来不产生第二audit，本包也不新造audit事件代替业务。GET纯读，原工作区不自动回填通知或已读记录。

仅新增InboxReadReceipt：workspace_id、membership_id、event_id三列作用域主键，read_at；FK真实Membership、AuditEvent。membership与workspace复合FK若需添加原memberships(wid,id)唯一可在新0023中加/降级删除，不改旧迁移。当前membership推导用户，客户端不传actor或membership。删除/重新加入workspace不会复用旧Membership或旧读状态。只保存个人“已读”，没有业务完成复选框、重写原event、自动任务推进或另造通知事实表。

事件窗口固定近30天，起点不早于当前Membership.created_at；允许初次进入显示该范围内历史业务更新，UI明确“近30天”，不将其称刚刚新推送。无后台定时补历史/外发邮件/短信/push或Redis。GET捕获as_of UTC时刻，分页保持同一事件上界，current授权和源状态始终实时重查，不能把as_of当旧权限快照。

## 来源、权限与五类通知

当前成员鉴权先于任何历史状态；移除/失权后GET/标读均拒绝，第三工作区不能通过event_id猜测读取。平台无默认访问。actor_id等于本人时不通知本人；相同用户拥有两个工作区也不会收自己的操作通知。输出不含AuditEvent.details原JSON、业务payload、金额、邮箱、私有草稿/正文或storage_key；actor_name为当前可读姓名或null，null显示历史账号，不假称系统自动操作。

每类先解析严格UUID，再从真实关系恢复作用域，不能信任details里裸ID；损坏、缺失或作用域不一致的audit跳过不泄记录存在。audit.workspace_id亦核对对应源动作所属方。不能仅用“actor属于某团队”推断发送方或让外部工作区读私有事项。

1. cooperation：`cooperation.invited/accepted/declined/revoked/expired/quote.submitted/quote.changes_requested/confirmed`，source=真实Cooperation，当前wid必须双方之一，owner/admin可见，href为本方cooperations/{id}；不透传金额。品牌内部`brand.proposal.create/update`仅本方manager、严格Proposal→Brief同workspace，href=/briefs/{brief_id}。普通/只读不会因此被授予商业确认权。
2. delivery：`brand.submission.create/review`（details.submission_id + project_id），核真实BrandSubmission/Task/Project；`production.task.submit/production.page.submit`（details.task_id为CreatorProductionTask + project_id），核真实confirmed Cooperation和正式映射。品牌manager可见本项目对外提交/审阅更新；创作者manager或当前关联制作任务assignee member可见本方正式更新。内部品牌任务的member只有当前assignee可见，其余普通成员/只读不订阅。跨方只投影正式提交事件，绝不投影production草稿/page保存/上传日志。href按本方实际task ID，不能把brand_task_id作creator任务id；审阅通知措辞用“已提交/有审阅更新”等历史事实，不把已处理通知称当前仍待办。
3. change：`cooperation.change.proposed/applied/rejected/withdrawn`，真实Change→Cooperation→Project双方且manager；不同时纳入同一applied操作额外的brand_confirmed/creator_confirmed audit，避免双计该结果。href=/cooperations/{id}/changes。内部`brand.change.create/review`仅本方manager，严格同project/source，href=/projects/{pid}；不含差额或新约定正文。
4. schedule：`resource.booking.create/rescheduled/cancelled`（兼容历史`reschedule/cancel`拼写；实际resource_id是ResourceBooking.id，不是TeamResource.id），仅本方manager或被该预约ResourceBookingItem关联的person.user_id为本人的member，核项目/任务本方关联。href=/resources?booking_id={id}&week={该预约开始日所在Shanghai周一}，可以看取消历史但不误称仍有效；不读对方资源/成本。
5. library：`library.reuse_create/reuse_approved/reuse_rejected/reuse_cancelled`，record_id=本方LibraryReuse，核Asset正式来源及目标当前读取授权；本方manager或申请人member可见，href=/library?reuse_id={id}。历史批准通知不表示现在仍可下载，实际用途页重新判当前政策/来源。source损坏/跨方私有目录不可投影。

其他audit不推送，尤其账户/会话/登录/邀请令牌、财务私账、目录上传、私有草稿及inbox已读audit。聊天未读由O1维持，不复制为另份业务通知。损坏/无权来源不使用fallback裸href。默认先SQL限制白名单及可能有权workspace，再严格来源投影；分页total/unread必须在授权过滤后计算，不漏出过滤前数量，不以截前N条伪装全量结果。性能尚未压测，不宣称生产海量吞吐。

## 本人待办：实时只读投影

不创建新Task表/状态，不允许在通知页直接“完成任务”。读取时按当前角色、有效源及现有状态生成稳定kind:id，办理仍去原页面，其版本、资料、角色校验保持原样。

- task：本方member或manager本人负责的BrandTask（仅内部任务，排除外部制作镜像）、或本方confirmed合作的CreatorProductionTask，状态todo/in_progress/changes_requested；active项目、creator未收尾、当下有制作资格。交接阻断可标注但不伪装能提交；viewer无此项。
- review：品牌owner/admin，本方active项目status=submitted的BrandTask，源实际有最新pending提交；链接对应project?task。不把已验收/取消/归档继续当待审。
- quotation：creator manager待回应的未过期pending合作、accepted但需准备/修订最新报价的合作；brand manager有submitted最新报价待核对的合作。按现有状态判断，不捏造报价有效期字段。已拒绝/撤销/过期/confirmed不继续列为报价待办。
- change：本方manager，active项目下仍pending且base_terms_version有效的双边变更，且本方尚未确认；品牌另含有效pending内部变更。已确认本方/失效/终结的不列待确认。
- reuse：本方manager，仍pending且本方可读的复用申请，办理页核对政策/批准/拒绝/取消，不因显示待办而跳过N约束。
- booking：本方manager或本人绑定person的member，confirmed、ends_at>now、starts_at<=now+7天的预约；显示真实进行中/未来日程，不自动改期/取消。viewer不生成需办理项，但原排期只读权限不改。

日期用Asia/Shanghai：任务/交付实际due_date、邀请expires_at、预约starts_at；标题明确日期含义（任务截止日/交付日期/邀请有效至/预约开始），没有独立截止日的报价/变更/复用返回null，不能把创建日或拟议交付日冒充审批截止日。priority=overdue|today|upcoming|normal；无日期normal，预约/任务按实际业务日期，未来7天upcoming，其余normal。counts基于全部当前可见待办，不只一页，受权限/源状态变化同步变化。

## 固定API与DTO

根`/api/v1/workspaces/{wid}/inbox`，全部Inbox前缀；创建只有已读元数据，返回200，无业务新增201。没有原始日志泛用查询/任意actor参数。

- GET `/notifications?category=cooperation|delivery|change|schedule|library&unread_only=false&as_of={awareISO}&limit=24&offset=0` -> InboxNotificationPage。空category必须省略；as_of可选、必须有时区且不晚于服务器当前时刻，省略取now。服务端窗口起点=max(server_now-30天,membership.created_at)，上界=as_of；as_of不早于server_now-30天，失效快照返回invalid_input422，前端明确重新读取。items按occurred_at/id降序；total为当前category/unread过滤后的授权总数；unread_count为同窗口全类别的授权未读总数。as_of只冻结事件时间上界，不冻结已读/权限/业务状态，也不使过期事件保留在窗口内。未来、无时区、过期as_of均422。列表、单条及批量标读统一当前近30天边界。
- GET `/unread` -> InboxUnreadOut `{unread_count,as_of,window_start}`，新now近30天全类别，供顶栏无侵入15秒可见页面轮询。GET不写receipt/audit。
- POST `/notifications/{event_id}/read` -> InboxReadOut `{event_ids:[UUID],read:true}`，当前授权且近30天内，幂等只插一次receipt，不重复audit/不碰业务源。
- POST `/notifications/read` `{event_ids:[UUID]}`1..100且唯一 -> 同InboxReadOut。全部逐个当下可读才同事务写入；一项无权/失效则404全回滚，不部分标读。只标当前选择/当前页，UI不把它叫全历史全部已读。
- GET `/todos?category=task|review|quotation|change|reuse|booking&limit=24&offset=0` -> InboxTodoPage `{items,total,counts:{total,overdue,today,upcoming},evaluated_at}`，当前状态，无完成/编辑接口。

InboxNotificationOut=`{id,category,title,resource_title,source_href,actor_name:null|string,occurred_at,read:boolean}`。id=AuditEvent.id，标题为动作事实，resource_title仅当前授权的安全业务名称，source_href本方/app/{wid}路径。

InboxNotificationPage=`{items,total,unread_count,as_of,window_start}`。

InboxTodoOut=`{id:string,category,title,resource_title,source_href,status_label,priority,due_date:null|YYYY-MM-DD,starts_at:null|awareDatetime,due_label:null|string}`，无私有成本/原文/身份grant字段。

错误：inbox_not_found404（失权、非本方或来源不可读），invalid_input422，forbidden403（已有当前scope但不允许写的非法用途；正常viewer可写本人read），database_unavailable503沿旧统一错误。标读先锁本workspace，fresh Membership后授权投影；不反向锁别方，原Audit和业务表不修改。读receipt重复/并发幂等；audit若记录仅firstread元数据ids且原事务一致，绝不被通知白名单递归。

## UI、真实链接与分工

`/app/{wid}/notifications`，export `InboxPage()`无必需props；export `InboxBell({workspaceId,role,userId}:{workspaceId:string;role:string;userId:string})`供parent接shell，三字段均参与scope隔离。工作台原home组增加“通知与待办”，主组仍5/4；顶栏Bell图标直达（有tooltip/aria及稳定尺寸计数），不做Toast轰炸/历史推送弹窗。通知/我的待办两个tab，类别筛选、仅未读、分页、近30天说明，deadline颜色按现有红/黄语义，数据为真实返回。列表不营销、不嵌套浮卡、不新造AI咨询入口。

通知源Link与单条已读图标分开；GET/查看列表不标读，单条明确操作后服务确认才更新；选中/本页标读有明确范围确认，取消零写。状态未知可重试同一组ids这一幂等操作，不直接显示已读；pending禁止重复/换选择，冲突/失权保真实数据语义，不当markread成功。分页携带初始as_of；刷新/类别重置offset并显式取新窗口；新事件轮询只更新badge/更新提示，不把当前页突然挤走。todos直达原办理页面，不给假的“完成”按钮。

父级补两个必要来源deeplink，不改原业务权限：预约`booking_id`打开本方实际Booking详情（包括取消历史），按其真实日期定位周；关闭详情清booking身份、切工作区丢旧参数，dirty/pending遵守原守卫。成果`reuse_id`打开实际复用完整详情并选复用tab，不能只停在资产列表；旧资料/项目/合作跳转沿原路径，creator任务不能误用brand镜像ID。来源不可读则清私有数据，不fallback别的对象。

身份/workspace/role/filter/tab/pagination生命周期隔离，late200/401/403不污染新scope；当前拒绝清行/选择/badge并释放busy。并发badge刷新不能把个人已读回退，GET慢响应有generation token；计数只用服务器已确认结果，不乐观fake归零。hidden暂停poll，清理timer/controllers，bcp:unauthenticated也隔离。页内选中/待标元数据不搬到另一workspace；离开pending阻止，选择草稿/未知元数据需明确放弃。四宽1920/1440/1024/390、键盘、长名/空状态/失败重试实际验证。

0023_inbox_reads只新增receipt及必要Membership scope唯一，0022及以前升级体冻结，原数据无回填。backend仅apps/api/**+报告；UI仅新inbox组件及专属Node/HTTP tests+报告（含可复用InboxBell供parent接shell，不能自改shell）；parent nav/routes/entry/debug/shellBell/两个既有来源deeplink/真实types/实际E2E/备份迁移/唯一docs；review只读一次source/pixel及有限fix。O1关闭才实施本包，本包后原P，不把全部角色或RAG/发布计完成。
