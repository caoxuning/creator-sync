# 创作者接单与报价设计

用户在“下一步”说明后以“做”批准本次实现。沿用一套账户、PostgreSQL和模块化单体，新增邀请制的跨工作区合作，不开发公开市场、支付、创作者制作交付或RAG。保留内部代录流程，不将其认作创作者已同意。

## 业务与权限

品牌所有者/管理员从已就绪简报邀请指定创作者工作区，选择是否共享商品事实及最多10张简报参考图。收件人为创作者工作区，不是加入品牌团队。品牌备注、其他报价、未共享商品和原文件地址不得泄漏。

创作者所有者/管理员接受或拒绝邀请；所有者/管理员/成员可保存方案草稿，仅所有者/管理员可正式提交。只读成员仅查看。品牌所有者/管理员可要求修改、撤销未确认邀请、确认当前已提交报价。接受邀请后才关联内部合作方与真实创作者工作区，品牌不能修改对方档案。档案采用创作者自填专长、简介、联系邮箱，邮箱不声称通过验证。

邀请状态pending/accepted/declined/revoked/expired/confirmed；pending七天失效，accepted不再按邀请到期自动关闭。终止邀请后停止共享文件，旧条目仍可显示必要历史和自己的报价。报价draft/submitted/changes_requested，草稿可改；已提交条款不可原地改，要求修改后创建下一版。固定数量及交付类型取邀请快照，方案补充说明不默默改变交付数量。站内待办/动态为真实状态推导，无邮件推送。

每次写带请求version；确认同时带quote_version与brief_version。简报已变化则拒绝确认，提示撤销旧邀请后重新邀请，不能默默用新需求覆盖已报价内容。确认创建现有BrandProposal映射及BrandProject，必须同一事务；正常品牌start-project接口不能绕过创作者报价校验，不能从品牌PATCH修改创作者报价。一个简报仍只允许一个项目（沿用原边界），其他候选停止提交和确认。已确认项目的单方商业条款变更必须暂时禁止，直到双方变更能力实施；内部任务执行保留，但不声称创作者已交付。

## API约定

均在/api/v1下，错误沿用error_response，分页items/total。所有操作重新核对本方成员身份，不以客户端传来的角色授权。跨方写需统一锁定顺序、版本和唯一约束，失败不留半个项目。

- GET/PUT /workspaces/{wid}/creator-profile：仅创作者本方；PUT经理权限。返回workspace_id,name,bio,specialty,contact_email,version。name取工作区正式名称，修改工作区仍用已有接口。无profile返回空白默认version=1，PUT在锁定工作区后创建/更新。
- GET /workspaces/{wid}/cooperations?limit=24&offset=0：品牌和创作者读取各自条目，可选brief_id过滤本次有权访问的简报邀请，不能绕过授权。
- POST /workspaces/{brandWid}/cooperations：{brief_id,partner_id,creator_workspace_id,brief_version,share_product_facts,shared_media_ids}，返回201 CooperationOut。
- GET /workspaces/{wid}/cooperations/{id}：仅这次邀请的双方成员。
- POST .../{id}/respond：{version,decision:accepted|declined}，仅创作者经理。
- POST .../{id}/revoke：{version}，仅品牌经理，confirmed不可撤销。
- POST .../{id}/quotes：{version,amount_minor,due_date,scope,revision_limit,notes}，保存/覆盖最新草稿，或在changes_requested后新建一版；只读禁止。
- POST .../{id}/quotes/{quoteId}/submit：{version}，仅创作者经理。
- POST .../{id}/quotes/{quoteId}/request-changes：{version,comment}，仅品牌经理。
- POST .../{id}/quotes/{quoteId}/confirm：{version,brief_version,quote_version}，仅品牌经理，返回CooperationOut。
- GET .../{id}/media/{mediaId}：严格校验受邀双方、有效状态、显式共享清单后返回文件，无公共链接。

所有动作返回CooperationOut：id,brand_workspace_id,creator_workspace_id,partner_id,brief_id,brand_name,creator_name,title,status,version,brief_version,expires_at,created_at,updated_at,shared_brief（白名单快照或null）,shared_media（id,filename,width,height,mime_type）,profile（上述CreatorProfileOut公开字段）,quotes[],events[],project_id,project_status。报价：id,sequence,version,status,amount_minor,due_date,scope,revision_limit,notes,comment,created_by_name,submitted_at。事件：id,action,actor_name,created_at。共享简报：title,objective,audience,requirements,channel,content_type,quantity,due_date,budget_minor,product_facts（选择共享时才含name/description/sku参数，不含私有品牌指南和内部备注）。报价金额以分持久化，前端沿用金额解析。

## 页面与实现分工

- 创作者工作区登录落点/overview、work按类型分支，展示真实邀请、报价与合作；cooperations列表及独立详情；profile档案页；复用members/settings。绝不显示品牌商品管理菜单。普通成员当前显示团队协作及可保存草稿的范围，不虚构制作任务。
- 品牌简报详情增加合作邀请及往返模块，独立详情用于看快照、共享图、报价历史、修改与确认；原代录报价明确区分。工作区编号在创作者档案可复制，用于定向邀请，无全球用户搜索。
- 新增0008迁移及合作数据模型；不修改已应用0007。更新OpenAPI/前端类型，保持原接口兼容。

## 验收

真实PostgreSQL验证四角色、双边流程、邀请到期/撤销、跨工作区猜ID、图片白名单、第三方拒绝、普通成员/只读越权、旧简报/旧报价冲突、重复确认、品牌绕过修改和单方条款修改禁止。真实浏览器覆盖双方往返和桌面/1024/390无溢出，截图独立评审。迁移前备份并验证本机服务归属，仅9001/9002；所有演示资料标注构造、不触碰原工作区业务记录。不因完成此工作包将完整目标角色计为完成。
