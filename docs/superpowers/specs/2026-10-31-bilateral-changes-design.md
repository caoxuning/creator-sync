# 双方合作变更设计

依据总进度规划K、U05及角色矩阵第2、3节。用户已在下一步建议后要求继续按总规划实施。只实现既有图片制作链的追加交付、范围、费用和交期协商，不新增支付或自动仲裁。

## 边界与决策

- 复用已confirmed的Cooperation与BrandProject。内部项目沿用BrandChange，外部项目仍禁止从内部接口单方修改约定。
- 新增CooperationChange独立持久记录。提议不可原地改写；修改方案先撤回再提。保留提议时原约定快照、base_terms_version、完整新范围、费用差额、拟定交期和结构化新增交付项。
- 双方owner/admin/member可提出，viewer只读。提出不代表确认，双方owner/admin分别明确确认；同一账号即使属于双方也不能一次代表两方确认。每个确认关联确认工作区和账号。撤权立即生效，所有写入重新校验。
- pending/applied/rejected/withdrawn四状态。pending时任一方经理可拒绝并填写原因；提议人或提议方经理可撤回。只有本方经理可确认本方；双方均确认后同事务生效。原提议和确认历史不可覆盖。重试同一已成功确认返回当前结果，不重复追加交付或金额；不同终态或过期版本409。
- 使用约定修订而非任务进度修订检测过时。任务制作不使提议失效，另一个约定/资料修改使旧提议过时；仍可拒绝或撤回但不可确认。生效时重新校验总金额0至100000000分、日期不得排除活动的品牌及创作者任务；追加项沿用已有类型/单位/数量校验，现阶段创作者正式文件仍仅图片。
- 生效只更新当前范围、总额、交期、追加交付及terms_version，保留原立项快照、报价、提交和验收。创作者项目scope读取当前有效范围，不再只显示原报价。任务仍需经理人工安排，不自动派单。
- 项目已归档或创作者已收尾时禁止新提议和确认，避免静默重开制作。pending变更阻止创作者收尾和品牌归档；明确结清后继续。尚不支持删除/缩减既有交付、取消合作、重开收尾或修改原资料授权。
- 写锁沿用品牌工作区→创作者工作区→合作→项目顺序，随后读取变更；确认/生效/审计同事务。不得共享品牌内部快照、成本、其他候选或创作者草稿。

## API约定

前缀 `/api/v1/workspaces/{wid}/cooperations/{cid}/changes`，同一契约供两端。

- GET：返回ChangePage `{items,total,project_id,terms_version,current_scope,current_amount_minor,current_due_date,locked}`；按created_at/id倒序，limit/offset分页。只允许合作双方当前成员。
- POST：`{base_terms_version,title,reason,scope,delta_amount_minor,new_due_date?,deliverables:DeliveryInput[]}`。返回201 ChangeOut，双方确认均为空。有效confirmed且未收尾项目、非只读角色。
- POST `/{change_id}/confirm`：`{version}`，本方经理；返回ChangeOut。
- POST `/{change_id}/reject`：`{version,comment}`，任一方经理；非空comment。
- POST `/{change_id}/withdraw`：`{version}`，原提议人或提议方经理。

ChangeOut包含id/cooperation_id/project_id/version/title/reason/scope/delta_amount_minor/new_due_date/deliverables/base_terms_version/base_scope/base_amount_minor/base_due_date/status/proposed_by/proposed_by_name/proposed_workspace_id/created_at/updated_at/brand_confirmed_by_name/brand_confirmed_at/creator_confirmed_by_name/creator_confirmed_at/decision_comment/outdated。不返回邮箱、内部成本或私有存储路径。新附加字段可由实现时精确化，但前后端使用同一生成类型。

## 页面及验收

两端合作详情及项目页链接至独立 `/app/{wid}/cooperations/{cid}/changes`；展示当前有效约定、提议前后差异、双方确认状态及终态历史。提出表单支持结构化追加项，提交、确认、拒绝、撤回均有确认弹窗，失败保留输入并可重载数据；只读无写入口。复用现有白底、文字层次、克制强调色和Lucide，不造新装饰主题。

先写真实PG失败测试：角色/跨方授权、成员仅提议、双方分别确认、重复确认、过时条款、数量金额日期、终态、锁定、归档阻碍、审计回滚、原快照不变。浏览器用独立fixture完整走追加一图→双方确认→制作验收，另覆盖取消弹窗无请求和越权。迁移前备份；不修改已应用0009。390及1024溢出测量，真实截图独立评审。记录实际验证和全部未完成范围，不将K局部完成写成K或全平台完成。
