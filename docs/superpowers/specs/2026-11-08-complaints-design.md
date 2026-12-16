# 公开内容投诉：原规划P包

用户已批准上一轮的投诉闭环范围并要求Superpowers继续实施。只做平台内公开作品/服务/需求投诉，不做争议仲裁、自动判责、附件举证、异常或用量。复用当前Actor/PlatformActor、公开快照和治理，不新授公共管理员。所有原业务数据保留。

## 行为与数据

登录用户从当前可公开详情举报；只查看自己的投诉，管理员查看全部。分类misleading/rights/inappropriate/other，说明1..2000非空；提交二次确认，绑定公开版本。每个用户对同一内容同一发布版本只一份投诉，重复新请求409 complaint_duplicate；原request_id与原JSON精确重放返回原记录，即使后来内容撤回。不同body同key409 complaint_request_conflict。匿名401，跨用户404，8团队角色无平台办理权。

0026_complaints仅新增content_complaints及content_complaint_actions，旧迁移冻结、无回填，非空拒绝降级。Complaint保存id/reporter_id/listing_id/published_version/public_snapshot（PublicListing公开快照）、category/description/status/version/request_id/request_payload/created_at。唯一reporter/request及reporter/listing/published_version。Action保存id/complaint_id/actor_id/request_id/request_payload/status/reason/created_at，唯一actor/request。请求原文只内存/数据库，不进入日志/DTO。快照只用于文字证据，不开放历史图片或任何私有源。

状态submitted→reviewing→resolved或rejected，终态不重开；管理员每次填写原因、确认、检查version，原JSON幂等重放返回历史operation+当前complaint。submitted不能直接结案。处理不自动更改内容治理；可跳转既有/platform/content核对后独立限制，明确不是投诉结案自动下架。结果对举报人可读，不对被举报方泄露举报人信息。

提交锁目标Workspace→listing，重新用marketplace公共资格检查并核对发布版本；锁前后的原请求重放应当前Actor可用。办理锁actor grant→complaint，等待后重查grant/version。无需锁User。GET只读、SQL筛选后计数分页。审计只受控ID，保存投诉/action与audit同事务，失败回滚。已有业务历史不改。

## 固定接口及DTO

所有路径在/api/v1下。
POST /complaints `{request_id:UUID,listing_id:UUID,published_version:int>0,category,description}` → ComplaintOut。
GET /complaints?limit=24&offset=0&status=optional → ComplaintPage（仅本人）。
GET /complaints/{id} → ComplaintOut（本人）。
GET /complaints/{id}/actions?limit=24&offset=0 → ComplaintActionPage（本人）。
GET /platform/complaints?limit=24&offset=0&status=optional → ComplaintPage。
GET /platform/complaints/{id} → ComplaintOut。
GET /platform/complaints/{id}/actions?limit=24&offset=0 → ComplaintActionPage。
POST /platform/complaints/{id}/actions `{request_id:UUID,version:int>0,status:reviewing|resolved|rejected,reason:string1..1000}` → ComplaintResult。

ComplaintOut=`{id,listing_id,published_version,public_snapshot:PublicListing,category,description,status:submitted|reviewing|resolved|rejected,version:int,created_at:awareDatetime}`。不输出reporter_id或request_payload。
ComplaintActionOut=`{id,complaint_id,actor_id,request_id,status,reason,created_at}`。
ComplaintPage/ComplaintActionPage=`{items:[...],total:int}`。ComplaintResult=`{complaint:ComplaintOut,operation:ComplaintActionOut}`。
当前公开来源不存在/受限404；版本变化409 complaint_version_conflict；状态非法409 complaint_transition_invalid；未知投诉404 complaint_not_found；输入422，数据库503。

## 页面与验证

ReportContent({listing:PublicListing})用于公开详情；未登录给/login?next=公开详情，登录后用当前快照。提交成功显示编号并链接/complaints；错误清楚，未知结果保留原请求重试，422可更正，409先重新核对。组件不更改公开发布。
ComplaintsPage({platform?:boolean})本人/complaints、管理员/platform/complaints；当前session/身份隔离，平台capability核对，筛选分页、页内详情/文字快照/办理历史；管理员原因和状态明确二次确认。取消0写、busy防重、未知结果原请求、409重读并重新确认，401/403清理，迟到响应不跨scope。离开dirty/unknown有保护。UI沿用克制平台样式，不增加无功能菜单。

验证仅覆盖本包PG迁移/角色/公开版本/幂等/并发/回滚/终态和一条实际投诉→受理→处理→本人查结果主链；必要HTTP未知/拒绝/手机布局，原公开与治理邻域。一次有限独立review，避免重复全系统回归。父级负责备份、应用迁移及原数据守恒，不由worker重启服务/公共seed。
