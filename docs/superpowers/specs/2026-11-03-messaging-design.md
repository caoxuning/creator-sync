# O1：业务绑定的站内会话、文件与未读

绑定原规划O，N已58PG/69浏览器及U1审查关闭后推进。持续执行授权，不改旧报告/PPT/Linear/其他项目。O分两包：本包完成持久会话/文本与文件/成员范围/分页/未读；O2再做业务通知与待办跳转，不把活动日志或消息未读称完整业务通知。

## 业务与角色

一个会话绑定一份已存在Cooperation或MarketConsultation，source_kind=cooperation|consultation、source_id唯一全局。品牌/创作者双方ID仅由真实来源推导，不接任意用户/工作区对话。允许在邀请pending/accepted和confirmed阶段交流；declined/revoked/expired或项目archived只读历史、不可发新消息/新建/重开。咨询转合作后亦核对其cooperation_id同一双方及状态，不能借旧咨询绕开终止合作。

品牌owner/admin可从本方咨询或合作新建，创作者owner/admin可从本方合作新建；创作者无本方尚未开启会话的品牌私有咨询候选。明确新建才向双方开放会话壳，不复制咨询生成的私有brief/requirements/options/费用或历史内部备注。咨询标题只取已保存的服务公开快照标题；合作取已明确共享的简报标题，源内容缺失不猜。创建同source已有会话返回同一份，不自动发消息。来源链接仅指向本方有权的来源页面，创作者咨询无品牌私有链接。

双方当前owner/admin自动访问其双方范围内会话，可发消息、管理本方成员、关闭/重开。普通member只有本方明确加入的有效Membership.id才可读和发送；viewer需同样明确加入，仅可读、下载、标读。无参与资格的member/viewer不能从列表/ID猜测读取。管理员只能添加/移除本方当前member/viewer，不能添加另一团队或非成员，不能通过参与者修改工作区角色。新增成员核对中明确其可读全部历史与附件。

移除参与者或工作区成员，下一请求立即拒绝，包括旧附件；重新加入工作区产生新Membership，不复用旧grant。管理员降为member/viewer且未获显式grant后无访问。平台无全局读取权。发送/创建/成员/状态写入按既有brand workspace→creator workspace→conversation固定锁序，锁后重新核当前角色、Membership和来源，不能因前端按钮隐藏省略后端检查。授权先于幂等重放。

任一方管理员可明确关闭会话，双方均不可继续发送；这不取消合作或改变交付/费用。重开仍需业务来源有效。成员不能改变状态。消息不可编辑/删除，避免改写协作历史；聊天不是确认报价/验收/变更的替代入口。

## 数据与文件

0022_messaging仅新增四表及必要复合唯一，0021及以前升级体冻结，无回填/自动开启旧会话。

- MessagingConversation：Identity+Revision,source_kind/id唯一,brand_workspace_id/creator_workspace_id FK且不同,title<=120,status active/closed,last_sequence0..10000,attachment_bytes0..67108864,created_by/closed_by/closed_at。title固定来源显示快照，不写任意私有brief内容。source多态由服务端核验。
- MessagingParticipant：Identity,conversation_id,workspace_id,membership_id（精确Membership FK，可on delete cascade仅grant）,granted_by，作用域唯一conversation/workspace/membership。只存被明确加入的非manager；不存在记录不影响双方当前manager的本域权利。成员清单以当前membership/role重算，不泄邮箱。
- MessagingMessage：Identity,conversation_id,sequence正整数唯一(cid,seq),sender_workspace_id,sender_user_id/name快照,request_id唯一(cid,request_id),request_payload私有精确text及上传rawSHA256/原filename/原MIME，body text<=4000，attachment_filename/mime/size/storage_key/sha256/width/height可空且成组。文本空白无文件拒绝；最多一份附件，发送多文件可分条。UUID请求同actor/同source/原始字段才重放原消息，不trim后替代原JSON比较；新key确实是新消息。成功重放不重复seq、未读或文件。
- MessagingReadCursor：conversation_id/workspace_id/membership_id唯一,read_sequence>=0,updated_at。精确当前Membership，标读取max(old,requested)且requested<=已存在lastseq，不接受未来序号。新grant默认从当前lastseq开始计算未读，但可明确读全部历史；移除后重加也从当前seq计，历史不制造新未读。

文件JPEG/PNG/WebP及UTF-8 .txt。图片复用既有Pillow可靠解码、清洗及格式检查，原/清洗后各<=5MiB、<=12Mpx；txt原/结果<=1MiB、严格UTF-8且无NUL，存text/plain，不当HTML/脚本执行。PDF/Office/压缩包不在本包格式白名单，不放无效入口。附件是本条消息的文件，不是商品资料/正式提交/成果资产；不能凭任意media_id挂私图，也不复制已有受限文件为聊天附件。用户须显式选择本地文件并确认发送给对方。

multipart在解析前限定body<=6MiB、拒重复/多余字段、超大流/伪MIME/损坏图；文件名安全basename/长度、控制字符及换行防护。私有新randomkey在原catalog私有根的messaging子目录，检查原始配置根及文件/祖先symlink/junction/reparse；复用raw-root机制不改旧catalog解析。每次文件读取核当前会话/成员/来源权限及摘要；content强制attachment、no-store/nosniff，txt绝不inline。图片preview为额外<=320x240 JPEG，绝不以原图fallback。禁止公开URL、storage_key、邮箱或request_payload出现在DTO/audit。明确失败可清理本次未提交文件；COMMIT结果未知保留私有文件等待R核对，不误删可能已提交文件、不声称自动GC。

消息发送原子增加sequence、会话version、计附件预算并audit；会话状态/成员集合核对因此不能悄悄跨过新消息。JSON与multipart正文均拒NUL等数据库不可存内容，不以数据库500充当输入校验。每会话上限10000条/64MiB清洗后附件，整条失败不占seq/增加未读；不自动删历史腾空间。审计只ID/状态，与业务事务同提交。读/列表仅投影当前授权消息；先捕获上界lastseq，结果不越过该上界，轮询后来消息留到下一次，不在未见消息上自动标读。

成功请求回执重放与新发送区分：当下仍有发送角色/参与权限、源pair仍匹配时，查到同actor/原body/rawFile的已提交消息，即使后来会话关闭或来源终止，返回原回执而不新增。无权成员或只读角色不能借重放访问POST；真正新请求仍须sourceactive且会话active，不能复用旧key发送不同内容。

## 固定接口与DTO

根`/api/v1/workspaces/{wid}/messaging`；所有DTO以Messaging前缀防旧Page/Project碰撞。创建会话/消息201（同source原会话亦201），其余200。

- GET `/sources?kind=cooperation|consultation&limit=24&offset=0` -> MessagingPage<MessagingSourceOut>，owner/admin-only。候选仅当前可新建源，带existing_conversation_id不自动新建。
- POST `/conversations` `{source_kind,source_id}` -> MessagingConversationOut。来源唯一，manager明示开启，已有返回原记录。
- GET `/conversations?status=active|closed&limit=24&offset=0` -> MessagingPage<MessagingConversationOut>，status不选则省略。可选source_kind/source_id须成对传入用于精确来源深链，缺一422；仍只投影当下可读记录，不借筛选透露无权会话是否存在。按updated_at/id降序，仅当下可读。
- GET `/conversations/{cid}` -> MessagingConversationOut。
- POST `/conversations/{cid}/status` `{version,status:'active'|'closed'}` -> MessagingConversationOut，manager-only，乐观版本检查，状态相同不新增audit/版本。
- GET `/conversations/{cid}/participants` -> MessagingParticipantPage `{items,eligible,version}`，所有当前可读者能看items，只有本方manager有eligible本方当前member/viewer，不给邮箱。
- PUT `/conversations/{cid}/participants` `{version,membership_ids:[UUID]}` -> MessagingParticipantPage，本方显式非manager完整集合，<=100，不能改对方集合。version为会话version，变化则409要求重读。
- GET `/conversations/{cid}/messages?limit=50&before=N|after=N` -> MessagingMessagesPage。before/after互斥、非负；默认最新limit条，items按seq升序，before返回更早一页，after返回seq>N的最早一页；`has_more`反映该方向是否仍有，`last_sequence`为本次读取上界。before/after分页不隐式标读。
- POST `/conversations/{cid}/messages` JSON `{request_id,text}` -> MessagingMessageOut。
- POST `/conversations/{cid}/files` multipart `{request_id,text,file}` -> MessagingMessageOut。同样原请求精确重放，一文件一消息无独立上传池；file字段必须存在。
- POST `/conversations/{cid}/read` `{up_to_sequence:N}` -> MessagingCursorOut `{conversation_id,read_sequence,unread_count}`，viewer也能标读自身，不能代他人。
- GET `/unread` -> MessagingUnreadOut `{unread_count,conversation_count}`，只计算当下可读会话及非本人发出、seq>本人的cursor的消息；不包含对话已失去授权的数据。
- GET `/conversations/{cid}/messages/{mid}/attachment` -> 受保护附件attachment下载。
- GET `/conversations/{cid}/messages/{mid}/preview` -> 受保护JPEG预览，仅图片有效，否则404，不返回原文件字节。

MessagingSourceOut=`{id,kind,title,other_workspace_name,existing_conversation_id:null|string}`。

MessagingConversationOut=`{id,version,title,source_kind,source_id,source_href:null|string,other_workspace_name,status,last_sequence,unread_count,can_send,can_manage,created_at,updated_at}`。

MessagingParticipantOut=`{membership_id,workspace_id,user_id,name,role,automatic:boolean}`；MessagingParticipantPage.items含双方当前自动manager和双方grant，eligible仅本方可加名单。无敏感联系资料。

MessagingMessageOut=`{id,conversation_id,sequence,sender_workspace_id,sender_user_id,sender_name,text,attachment:null|{filename,mime_type,size,width:null|number,height:null|number,content_url,preview_url:null|string},created_at}`。

MessagingMessagesPage=`{items:MessagingMessageOut[],has_more:boolean,last_sequence:number}`；MessagingPage<T>=`{items,total}`。正文纯文本render，既不拼HTML也不回显request_payload/storagekey。

错误：messaging_not_found404（无参与资格也404不泄存在）、forbidden403（已可读但写无权）、invalid_input422、messaging_version_conflict409、messaging_request_conflict409、messaging_locked409、messaging_limit409、messaging_resource_invalid409、messaging_file_too_large413、messaging_storage_unavailable503。读取无权限后不能fallback读来源或旧文件。

## 页面与接线

`/app/{wid}/messages`，export `MessagingPage()`无必需props；parent路由/nav/types/source入口，worker新messaging目录和专属测试。工作台原home分组增加“站内会话”，仍保持主组5/4；不抢占财务/资料菜单。URL可有conversation={cid}或source_kind/source_id；只自动打开已可读记录，不因进入页面自动创建会话/发消息。无访问的source/id明确报错，不浏览他方咨询。

桌面左会话列表、右主对话区，移动端切列表/详情并有返回；不用全局右侧抽屉。列表分页、active/closed筛选、真实未读；消息按时序、加载更早、查看已读上界与安全文件预览/下载。实际发送前明确当前对方、文本和文件，外部文件发送走确认；聊天文本Enter可换行，提交有清楚按钮，不能误把输入中Enter当发送。manager新建/成员可见范围/关重开明确确认，取消零写。

15秒可见页面轮询（不请求后台hidden页），不引Redis/WebSocket或新组件库。轮询仅获取当前thread新增messages，先合并唯一seq；只有当前可见且实际已呈现的最新页标读，不把加载更早/未见页/其他thread标已读；滚动离底部不自动标新消息，可按钮“查看新消息”滚底后标读。用户正在输入时不覆盖草稿或把列表滚走。

身份/workspace/thread变更取消旧请求/定时器，迟到200/401/403、文件blob和下载不回填新scope；当前403/404清私有消息/附件/草稿、释放busy、可离开。dirty（文字/文件）和unknown原请求保护本地thread/分页/筛选/全局导航；切不同thread取消离开保输入，不把同一草稿搬到另一对方。pending期间防重复与切换。消息unknown保原UUID/body/rawFile并只重试原请求；409停旧确认重读并显式核对，不改key盲发。四宽1920/1440/1024/390零溢出、键盘、真实附件decode及长文/用户名排版验证。O2前不放不能用的通知/待办按钮。

## 验收及分工

backend apps/api/**+专属报告：真实PG先RED，双方角色/显式成员/移除后旧附件拒绝/旧membership不复活/锁后降权、consult私有信息不复制、来源终止/项目归档写禁/源唯一、跨方participant禁止、消息/原文件幂等与竞争、单调seq/游标/分页、未读只算别人及当前授权、全部文件安全/限额/unknown、审计回滚、空/非空迁移与原6表守恒。原0021冻结。

UI只新messaging目录/专属Node与HTTP tests+报告；parent nav/route/实际APItypes/sourcecontextlinks/实际两方E2E/备份迁移/唯一docs；review只读一次source/pixel及有限修复。parent直接检查实际发送/成员授权/附件下载/刷新未读、移除后拒绝，不能用mock代替。N未收口不开始O代码，O1收口再做原O2通知与待办，不称O已经全部完成。
