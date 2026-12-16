# 总体项目、多合作单与计划汇总实施计划

**Goal:** 原规划G/H/E：需求5张→A承接2张、B承接3张→A单独验收归档→计划仍部分完成→B交付后完成。
**Spec:** docs/superpowers/specs/2026-10-31-multi-cooperation-design.md。
**Architecture:** 新增Engagement作为总体项目，原BrandProject继续作执行合作单；原URL、任务、版本、K变更及归档不搬迁。新增不可变数量分配记录，确认事务校验容量；所有读模型按明确映射汇总。
**Constraints:** PostgreSQL真实迁移/测试，PowerShell7；不提交Git、不改历史工程/报告/PPT/Linear、不更改原业务数据字段。不新增支付、公开市场或自动排程。完整目标角色分母4/4/1不改。

- [x] 1. 后端契约与迁移：真实PG红测；Engagement及OrderAllocation、需求内容修订、报价承接数量、0011增量迁移；旧数据兼容与回退保护。
- [x] 2. 多单业务：双边和内部共用分配校验，确认幂等/并发额度、保留其他候选、冻结已成交需求；总体项目API、简报及计划多单读模型与权限测试。
- [x] 3. 前端：总体项目清单/详情、多单汇总，需求及双方报价显示承接数量，确认说明本单数量；计划分批交付结果及多单入口；原合作单执行界面保留。
- [x] 4. 集成：备份public及文件，0011实际迁移、类型生成、9001/9002真实联调；5图分2/3的独立双方链、并发/权限及历史回归。
- [x] 5. 独立源码/像素评审、修复回归、四尺寸检查、构建；更新唯一功能说明、角色、台账及验证，不把局部完成称全G/H/E完成。

## 任务边界和接口交接

后端代理只写apps/api，父代理写web/tests/docs并负责实际应用迁移，避免同时改同一文件。后端生成契约前先明确新增字段，父代理最终使用生成类型。

总体项目API `/workspaces/{wid}/brand/engagements`：GET带q/brand_id/limit24/offset；POST `{brand_id,title,description}`；GET `/{id}`。只面向client工作区，同团队沿用共享可见；非viewer可创建，其他创作者不可读。

EngagementOut：id/workspace_id/brand_id/title/description/version/created_at/updated_at/brief_count/order_count。EngagementDetail追加briefs:BriefOut[]及orders:ProjectOut[]。不同单位不加成一个总数。

BriefInput可选engagement_id，未提供时事务内建一个同名总体项目。BriefOut追加engagement_id/demand_version/allocated_quantity/unallocated_quantity/accepted_quantity/orders:BriefOrderOut[]。BriefOrderOut包含project_id/proposal_id/title/partner_name/status/quantity/accepted_quantity/reconciled；proposal_id直接来自已确认合作单，不能按名称推断是否成交。保留project_id仅在恰好一单时返回，其余null。

ProposalInput/Update/Out、QuoteInput/Out及QuoteForm追加quantity（输入可缺省，解释为原完整需求量；输出必须具体正整数）。不是由品牌确认时单方覆盖对方已报数量。ProjectOut追加engagement_id、allocated_quantity（原始承接量）；不改已有交付数量和K追加的语义。

ContentPlanItemOut及CalendarItem追加engagement_id/order_count/allocated_quantity/unallocated_quantity/accepted_quantity/orders:BriefOrderOut[]，以及可空demand_quantity/demand_content_type。后两者读取关联需求当前定义，无需求时为null；采购验收分母和单位必须用它们，不能混用原计划quantity/content_type。execution_status保留旧值，并可追加partially_fulfilled/fulfilled。只有全量需求已验收且全部合作单归档才archived，A归档时不冒称全部完成；K新增项不满足原采购基数。plan item status仍独立。

## 关键裁定

1. 引入BrandBrief.demand_version和Cooperation.brief_demand_version，前者仅在需求内容/资料/状态真实变动时更新，报价/分配进度不改变它。保留已有version用于UI乐观锁；确认核对邀请保存的需求修订及客户看到的原邀请brief_version。A成交不使B未变需求失效。
2. 任何已分配需求不能直接修改采购内容/数量或归档隐藏剩余量，走单级变更不回写需求。计划项已生成需求后，需求定义字段真实变更须拒绝；状态取消/恢复仍沿原规则且不能暗中释放已分配量。相同值提交不当作变更。
3. 分配和创建合作单同事务，在品牌工作区锁保护下重读需求容量，两端及内部入口共用。允许两个不同创作者各自一单；归档不释放额度；取消后释放、同创作者反复成交不在本包。
4. 旧数据逐需求建立独立总体项目，不猜归组；从原立项快照及明确初始交付映射回填。映射不明保守保留采购占用、标reconciled=false，不制造已验收量。禁止会丢失多单的降级迁移；不以删业务记录让迁移通过。
5. 旧“一家确认其他撤销”测试应改为匹配新业务：已满量不能再成交但不隐式撤销其他报价；保留超量竞争、未授权和版本断言，不简单删除用例。
