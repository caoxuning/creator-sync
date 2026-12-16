# M：本方项目预算与收支台账

来源：原规划M及2026-11-03继续实施指令。沿用模块化单体及已有九角色层次，不改真实支付或会计系统。

## 业务边界

本包交付项目分类预算、应收/应付事项、分次收付登记、作废、余额核对和CSV导出。品牌和创作者分别维护自己的账；合作项目可相同，但内部预算、成本、凭据说明绝不跨方共享。owner/admin可读写，member/viewer不读内部成本，API同样拒绝。平台管理员不新增通行权限。金额CNY整数分，单笔1至1000000000000；预算允许0。付款登记是人工记录，不等于银行到账。

本包凭据提供编号和文字说明，不上传文件；真实凭据附件、变更金额自动/显式关联待后续M补包，本包不得称完整M完成。不自动按合同金额生成应收或应付，也不修改合同、任务、验收或项目归档状态。已归档项目仍可登记滞后收付款；不能据此改变合作状态。

## 数据与约束

0019_finance_ledger仅新增表，0018及以前升级体冻结。每个本方项目独立FinanceBudget(version, workspace_id, project_id, categories JSON对象, notes, created/updated)，项目与workspace组合唯一；四固定类别outsourcing/production/licensing/other，值非负整数分、各不超过上限。初次读取无预算返回version0、四项0，不创建；PUT时version0才创建。

FinanceEntry：id/version/workspace/project/request_id/request_payload/created_by/created_at/updated_at，kind receivable/payable、category上述四类、title1..120、amount_minor正数、due_date日期、counterparty1..120、notes<=2000、voided/void_reason。事项创建后金额、方向、项目、日期及文本不可修改；有错作废另建，不覆盖历史。每本方项目最多500事项（含作废）。

FinanceSettlement：id/workspace/entry/request_id/payload/created_by/created_at、amount_minor正数、paid_on日期、reference<=120、notes<=2000、voided/void_reason。每事项最多100笔（含作废）。收付方向由事项推导，不接受客户端另传。有效收付累计不得超事项金额。事项有任何有效收付时不能作废，需先逐笔作废。作废收付恢复未结余额；重复作废409，不删除历史。

新建request_id在workspace表内唯一；payload存操作者及原输入，授权先于重放，同actor/key/body返回原记录，即使已经作废；改内容409。已作废事项不可新增收付，即使提交的是作废后的最新版本也须锁内拒绝；原成功请求仍按相同UUID/body重放。收付新增、作废收付、作废事项均比较entry_version并递增事项version，消除并发超付和旧确认。写入先锁本workspace并重新检查管理角色，再锁事项；预算也锁workspace。审计与写入同事务；幂等回包未知后重试原UUID/body。无文件副作用。

项目权限：brand_projects.workspace_id等于本方，或本方为confirmed Cooperation.creator_workspace_id且project_id匹配；不允许凭项目UUID跨方读取。内部项目允许，列表包括归档项目。内部账与业务表不设自动级联删除。新表DB约束金额/类型/字长/唯一/作用域，降级有数据拒绝。

## 固定API与DTO

根路径`/api/v1/workspaces/{wid}/finance`。所有GET亦仅管理角色。

- GET `/projects?limit=24&offset=0` -> `{items:[{id,title,status}],total}`。
- GET `/projects/{pid}` -> FinanceWorkspace：`{project:{id,title,status},budget:{version,categories,notes},entries:FinanceEntryOut[],summary:FinanceSummary}`。一次返回本项目最多500事项，每项最多100笔；不提供跨项目无界聚合。summary只按有效事项/收付计整数分。
- PUT `/projects/{pid}/budget` 输入`{version,categories:{outsourcing,production,licensing,other},notes}` -> FinanceWorkspace。category四个键均必填，拒绝额外键及bool/float金额。
- POST `/projects/{pid}/entries` 输入`{request_id,kind,category,title,amount_minor,due_date,counterparty,notes}` -> FinanceWorkspace。
- POST `/entries/{eid}/void` 输入`{entry_version,reason}` -> FinanceWorkspace。
- POST `/entries/{eid}/settlements` 输入`{request_id,entry_version,amount_minor,paid_on,reference,notes}` -> FinanceWorkspace。
- POST `/entries/{eid}/settlements/{sid}/void` 输入`{entry_version,reason}` -> FinanceWorkspace。
- GET `/projects/{pid}/export` -> UTF-8 BOM CSV，附件文件名仅固定finance-ledger.csv，不放私有名称。CSV包含事项及各收付行、金额分/状态/日期/凭据说明；用户文本以=,+,-,@,TAB/CR开头时安全前缀，RFC4180引号。逐次重新授权，不给公开URL。

FinanceEntryOut：`{id,version,kind,category,title,amount_minor,due_date,counterparty,notes,voided,void_reason,created_at,settled_minor,remaining_minor,settlements:[{id,amount_minor,paid_on,reference,notes,voided,void_reason,created_at}]}`。

FinanceSummary：`{budget_minor,receivable_minor,payable_minor,received_minor,paid_minor,remaining_receivable_minor,remaining_payable_minor}`，不把预算减总支出写成利润，不跨币种。

错误统一：finance_not_found404、forbidden403、finance_version_conflict409、finance_request_conflict409、finance_overpayment409、finance_has_settlements409、finance_locked409、finance_limit409、invalid_input422。事务授权失败不返回成本字段。AuthorizationDenied清空前端旧数据，不能仅隐藏按钮。

## 页面与交互

`/app/{wid}/finance`：管理者才有导航入口，合并在工作区管理，不增主菜单分组。项目选择器、概览金额条、预算/收支两个tab。项目可用查询参数project_id；工作区切换丢弃旧project_id。无项目真实空态，无伪造金额。

预算编辑以四类别输入元，严格十进制解析成整数分；事项为应收/应付、类别、金额、截止日期、往来方及说明。事项展开查看收付款和作废历史，分次登记需有当前未结余额。关键命令先核对弹窗，取消0写，pending禁重复。CSV使用认证下载，无模型或第三方依赖。

409保留草稿并阻断旧确认，提供重新读取当前项目；用户明确核对后再编辑，不静默更换entry_version。未知新增保留原UUID/body只重试原请求；预算/作废未知先重读核对，不盲写。账号/workspace/role/base变化使旧读写及迟到401不能作用新页面。背景错误保留编辑输入但禁旧确认。沿用现有Dialog/AlertDialog、Lucide、白底墨字和中性分隔，无嵌套卡片或右侧抽屉主详情。四宽1920/1440/1024/390零横溢，表格手机用纵向事项。

## 验收与分工

后端真实PG先RED再实现：八角色/跨方/跨单；预算版本0及冲突；分次收付余额；超额和同事项并发；作废余额恢复/事项有收付款拒绝；精确UUID重放及不同body；锁后降权；CSV转义；审计回滚；空与有数据迁移保护。测试不得改原工作区。

backend worker只写apps/api及专属报告；frontend worker只写新components/finance及专属测试和报告。parent负责路由、导航、实际类型、独立PG/真业务E2E、备份迁移、原记录核查、唯一文档。没有集成验收前不在原库升级，不启动后续N。
