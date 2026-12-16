# 创作者制作与交付设计

用户在“我的项目、项目详情、制作与交付；报价确认至两张图片验收”方案后回复“做”，批准本轮实现。沿用品牌已有项目/任务/正式提交/数量审阅模型，不另造独立验收结果。

## 边界与方案

创作者本方保存内部制作任务、草稿和图片上传。正式提交时才向既有品牌项目生成对应BrandTask与不可变BrandSubmission，并将所选图片复制为品牌受保护的交付图片。镜像任务保留关联，品牌不得用内部代录接口冒充外部提交或覆盖创作者任务。品牌经理沿既有审阅接口退改或验收，创作者读取同一结果。无需把创作者加入品牌工作区。

不把创作者草稿存进品牌目录；不让创作者调用品牌目录接口；不返回完整品牌scope/source snapshot、内部任务或其他候选数据。商品事实和参考图仍只用原邀请的显式授权投影。本轮只上传JPEG/PNG/WebP，沿用10MB、1200万像素、重编码去元数据和私有文件读取；无视频剪辑、支付、RAG、双方商业条款变更。

## 权限与状态

- 创作者所有者/管理员：安排任务、分配合资格本方成员、编辑草稿、正式提交、确认本方收尾。普通成员只可对分配给自己的未结束任务开始制作、保存草稿和上传图片，不可代团队正式提交。只读成员无写权限。
- 所有创作者成员可查看本团队项目与草稿，仍不扩大品牌可见范围；正式版本才被品牌读取。
- 内部任务todo/in_progress/changes_requested可编辑草稿；submitted待品牌审阅、accepted终态、cancelled取消。品牌审阅是正式结果的唯一来源，退回需要评语；新版本保留旧稿。
- 首次正式提交建立品牌镜像任务，后续沿同一镜像追加序号。草稿、上传均不计交付；只有品牌验收通过累计数量。重复提交/旧version拒绝，不能验收旧版、超量或重复图片编号。
- 指派必须属于本创作者工作区且非只读；离职/降权后立即无写权限，正式提交前重新检查负责人资格。经理可对未提交/退回任务重新分配；待审版本先由品牌退回，避免隐式修改待审稿。
- 已确认报价数量/期限/价格不由任务默默改写。任务日期不得超过确认期限。双方尚无商业变更接口，保留拒绝单方变更。
- 验收齐全、内部任务无遗留后，创作者经理确认本方收尾；品牌仍需按既有归档阻碍核对后归档。不能将“已上传”或“本方收尾”当成品牌验收。

## API契约

新增creator-only `/api/v1/workspaces/{wid}/production/projects`：GET分页items/total，status=active|archived，mine可筛选本人成员任务。明细GET `/{pid}`。只可读取confirmed Cooperation关联项目；猜测其他项目、其他创作者、品牌路径ID均拒绝。

Project summary：id,cooperation_id,title,brand_name,creator_name,status,version,due_date,amount_minor,task_count,pending_review_count,changes_requested_count,creator_completed_at。

Project detail追加：scope,revision_limit,source_version,shared_brief,shared_media,deliverables（沿用DeliveryOut）,archive_blockers,members（user_id,name,role；无对方邮箱）,tasks[]。

Task：id,title,specification,assignee_id,assignee_name,due_date,deliverable_id,status,version,brand_task_id,draft:{note,declared_quantity,media:UploadOut[]},submissions:[{id,sequence,note,declared_quantity,decision,review_comment,reviewed_at,created_at,media:UploadOut[]}]。

UploadOut：id,filename,mime_type,width,height,size。图片由本方鉴权路径`/{pid}/uploads/{id}`读取，不返回storage_key。

- POST `/{pid}/tasks`：{project_version,title,specification,assignee_id,due_date,deliverable_id}，经理。
- PATCH `/{pid}/tasks/{tid}`：{version,title?,specification?,assignee_id?,due_date?,status?:todo|in_progress|cancelled}。成员仅自己任务的in_progress；经理可安排任务，已正式提交的交付项绑定不变。
- POST `/{pid}/uploads`：multipart file，经理或该项目当前合资格负责人；返回UploadOut。图片先仅在创作者本方可读。
- POST `/{pid}/tasks/{tid}/draft`：{version,note,declared_quantity,media_ids}，经理或当前被分配成员。最多10图，保存时可为空，正式提交必须有图；返回Task。
- POST `/{pid}/tasks/{tid}/submit`：{version}，经理；从已保存草稿生成正式版本，返回Task。
- POST `/{pid}/complete`：{version}，经理；本方收尾；返回Project detail。

任务写返回Task；新建任务返回201。业务写带version，跨方修改按固定品牌→创作者工作区→项目锁顺序；重新核对身份、成员角色和状态。正式复制文件失败必须清理新文件并回滚数据库，不能留下半个版本。映射后brand catalog原始删除保护继续有效。

## 页面与验收

复用 `/app/{wid}/projects` 和 `projects/{pid}`，按workspace.kind渲染创作者页面。详情通过task查询参数进入制作面板，保留版本列表、品牌反馈、草稿编辑与正式提交确认。合作详情确认后，两端都显示正确本方项目入口；创作者工作台优先展示本人工作/待修改/待提交与项目，邀请仍可进入。

测试先行，真实PG覆盖四角色、私有草稿不泄露、上传白名单、猜ID、失效成员、非法状态、版本冲突、重复提交、退回→新版本、数量门槛与归档。浏览器演示双方从已提交演示报价确认到两张图片验收；用独立验收数据，不修改原工作区。桌面/1024/390截图及溢出0，独立视觉与权限评审。迁移前备份，禁止改已应用0008；不将单工作包通过计为全角色目标完成。
