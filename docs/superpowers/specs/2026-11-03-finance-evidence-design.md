# M补包：私有凭据图片与已生效变更关联

沿原M及用户2026-11-03“继续一直做”授权，接上已验收0019台账，不改原金额/作废/角色规则。默认不开放真实支付、发票验证或跨方内部成本。使用既有FastAPI/PG、Pillow私有图片存储及React确认交互，无新运行依赖。

## 凭据图片

每份图片绑定本方一个确切FinanceSettlement，不绑定私有catalog Media，不向对方共享。manager-only读写，授权与finance.project规则相同；普通成员/viewer不能看元数据/原图。已作废事项或收付不能新增图片，历史图片仍可查看/下载。图片不删除/覆盖；上传错可在备注记录并另传，历史保留。最多每收付10份（含历史）；每原文件及清洗后图片最多5MiB，JPEG/PNG/WebP、最多12M像素，复用既有Pillow decode清除元数据。显示为“凭据图片”，不声称验真；PDF不在本包支持格式。

新FinanceReceipt：id,workspace_id,entry_id,settlement_id,request_id,request_payload,filename,mime_type,size,width,height,sha256,storage_key,notes,created_by,created_at。同workspace/id唯一、workspace/request_id唯一；复合外键绑定正确workspace/entry/settlement。迁移0020新增表及所需复合唯一约束，不重写0019旧行/金额。receipt内容保存在现有私有存储的finance-receipts子目录，随机key，不接受客户端路径；拒绝越界、符号链接或摘要不符。字节每次读取前核验。

写入锁本workspace并重查管理角色，再锁entry；input entry_version匹配，成功上传递增entry.version。request_payload含actor/target/原filename/原始文件sha256/原notes/原version；同actor/key/body/file可重放，即使记录后来作废；换文件或notes同key409。先授权后重放，已成功请求不产生新文件。只有最终确认POST才落文件，不单设预上传孤儿池。文件用xb落盘后与receipt/audit同DB事务；COMMIT结果未知不得按本地rollback误删潜在已提交文件。本包异常时保留私有待核对文件，读接口不允许按裸key访问，自动垃圾回收留R且如实记录局限。提交前所有金额/状态/数量/权限校验先完成，拒绝请求不得落文件。

## 商业变更

manager-only读取本项目已生效、非零金额的候选：品牌内部BrandChange approved（仅该品牌），双边CooperationChange applied（实际双方各可见商业条款，但账目独立）。只接受绑定项目且真实可读的变更，pending/rejected/withdrawn等不可用。确认后创建新的FinanceEntry及不可变FinanceChangeLink，不修改原entry、不自动生成支付、不净额核销。

金额abs(delta_amount_minor)，方向由本方与差额推导：品牌正差额payable、负差额receivable；创作者正差额receivable、负差额payable。负差额形成调整事项，不意味着实际退款；原应收/应付仍独立核对。输入仅给source_kind、source_id、source_version、due_date、counterparty、category、notes、request_id；客户端不能覆盖推导金额/方向。每workspace/source_kind/source_id只生成一份关联，即使后来作废也不重复导入，历史回指原entry，人工纠错另建普通事项。Link冻结source版本、标题、差额和entry；源记录不可通过财务API改写。

新FinanceChangeLink：id/workspace_id/project_id/source_kind/source_id/source_version/source_title/delta_amount_minor/entry_id/created_by/created_at，唯一source，复合FK限制entry的workspace/project作用域。来源异构通过service显式核验，不伪造跨表FK。变更商业写与台账不相互调用，财政域不新锁其他工作区以免反转旧brand→creator锁序；已生效变更终态不可编辑，可在本workspace锁内读取并固定。请求幂等使用现有FinanceEntry.request_payload，必须原JSON+actor+target；新增entry类型不更改旧创建入参。

## 固定API

根`/api/v1/workspaces/{wid}/finance`，所有端点manager-only。

- GET `/entries/{eid}/settlements/{sid}/receipts` -> `{items:FinanceReceiptOut[]}`，最多10。
- POST 同路径，multipart `file`, `request_id:UUID`, `entry_version:int`, `notes:string<=1000` -> 201 `{receipt:FinanceReceiptOut,entry_version:int}`。表单原字符串必须规范且不接受额外字段/重复字段；request_id/version类型严格验证。图片原bytes和multipart预解析均有界（现有11MiB middleware新增精确此路径，单图5MiB）。
- GET `/entries/{eid}/settlements/{sid}/receipts/{rid}/content` -> 受保护image响应，安全Content-Disposition attachment/inline仅受控，原filename按RFC编码，no-store/nosniff，不泄storage_key。
- GET `/projects/{pid}/change-candidates?limit=24&offset=0` -> `{items:FinanceChangeCandidateOut[],total}`。
- POST `/projects/{pid}/change-entries` JSON `{request_id,source_kind:'internal'|'bilateral',source_id,source_version,category,due_date,counterparty,notes}` -> 201 FinanceWorkspace。

FinanceReceiptOut固定：`{id,filename,mime_type,size,width,height,sha256,notes,created_at,content_url}`，URL仅本方授权finance路径。
FinanceChangeCandidateOut：`{source_kind,source_id,source_version,title,delta_amount_minor,amount_minor,kind,entry_id:string|null,entry_voided:bool}`。分页包含已记账记录，明确历史回指，不假称候选可重复。

FinanceWorkspace/EntryOut原JSON保持不变。新页面ReceiptPanel/ChangePanel分开读取新端点，上传成功发`onChanged()`使父级台账重新读取而不丢其他草稿；回包entry_version及已冻结scope须核对。所有新schema类以Finance前缀避免OpenAPI旧键碰撞。错误复用finance_version_conflict/request_conflict/locked/limit/not_found，另finance_source_conflict409、finance_receipt_too_large413、finance_invalid_receipt422、finance_storage_unavailable503。

## UI与测试

在原财务页新增“商业变更”tab；分页候选带方向/差额/已记账状态，核对后创建本方事项，取消0写。已记账显示原事项且禁重复；减额说明不得暗示已退款。原分次收付历史每行展开“凭据图片”，选择文件/备注，最终确认后POST；取消不上传。显示真实图片或清晰下载入口，失效/摘要错误不回退catalog原图。主入口数量不变。

共享组件契约：`FinanceReceiptPanel({base,entryId,settlementId,entryVersion,locked,scopeActive,onChanged})`；base为`/workspaces/{wid}/finance`。`FinanceChangePanel({base,projectId,scopeActive,onChanged})`。父级用当前page/data lifetime提供scopeActive，身份/项目/角色变化旧POST/GET/图/下载及迟到401不得作用新页面。unknown multipart保留原File/UUID/form字段和输入冻结；409停旧确认、保留输入，重读当前entry/version并显式核对后再提交，不无声rebase。读403/404清私有图片/候选和草稿；网络错误保草稿。沿现有dirty/navigation协议，确认pending禁重复和离开。图片blob URL撤销，卸载中断请求。新子组件自己的输入也参与离开保护，不仅靠父级旧dirty。

集成补充：两组件可选`onDirtyChange(boolean)`与`onBusyChange(boolean)`，父级统一登记各子表单的脏/忙状态并接入切项目、切tab、折叠记录和全局离开保护，避免父子重复弹确认。ReceiptPanel默认折叠后按需读取，原台账查询不因此枚举所有凭据。存储路径拒绝Windows junction/reparse和symlink；不能仅依赖is_symlink判定。

权限清理补充：两组件可选`onDenied()`，仅当前有效scope收到拒绝时调用父级清除整页私有成本；同时解除已结束请求的busy/latch/dirty。失效旧scope不得清理新scope。Settings保留未resolve的原始配置绝对路径供finance-only检查，避免初始化时丢失链接节点；旧catalog路径解析行为不变。

真实PG：八角色/跨方/跨entry/sid、作废重放、原图解码/5MiB/12Mpx/摘要/路径、并发上限/降权、audit回滚/COMMIT未知保留、multipart有界/重复字段；内部approved和双边applied正负方向/来源版本/同source不重复/同request重放、非生效拒绝/不同工作区各自记录/商业字段不变；空/非空迁移。真实浏览器两侧确认商业差额、部分付款上传真实图、无权限原图404/403、作废保留证据、四宽截图overflow0。

分工：backend仅apps/api与报告；UI仅新finance-evidence目录/专属测试/报告；parent改旧FinanceContent接线、types、实际E2E、原数据备份迁移和唯一docs；独立review只读。0019及以前迁移升级体冻结，不改原项目资料或报告/PPT/Linear。不在此包未验收前写N源码。
