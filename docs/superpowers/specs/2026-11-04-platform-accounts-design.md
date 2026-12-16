# P2a：独立平台身份、用户状态与操作留痕

承接原规划P及固定9角色矩阵，P1统计已42PG/283Node/32browser/build46和独立源码像素审查关闭。本包先补平台身份/用户状态；P2b仍须公开内容治理、投诉受理、异常和用量查询，不把P2a等同全部P。持续执行授权，首次平台管理员归属已向用户异步确认；确认前不对public中任何现有账号授予平台权限，隔离test_<uuid>数据库测试可继续。

## 身份与范围

平台管理员不是Workspace.owner/admin角色，不建“平台工作区”，公开注册/邀请/URL/前端字段不自授。新增PlatformAdministrator(user_id PK FK users,active bool,created_at)，只有受控本机CLI可显式grant/revoke已有账号。公开HTTP不提供授予平台权限、更改密码/邮箱、删除用户、重写项目/代验收接口。

现有UserOut、会话Cookie、工作区角色和权限契约不变。GET `/api/v1/auth/capabilities` 返回PlatformCapabilities `{platform_admin:bool}`，当前有效账号读取，来自DB真实grant而非缓存或localStorage。平台接口每次重新核active grant，非管理员403，无需加入客户工作区；普通角色即使直接敲URL也拒绝。平台有权限管理账户状态不意味着读取私有文件、私账、聊天、原始audit payload或工作区业务资料。

CLI `python -m app.platform_admin --email <existing-email> --grant|--revoke`：精确现有邮箱，不创建用户、不自动挑第一个用户、不使用公开默认口令、不把密码/会话写日志。grant目标必须有效非暂停账号，revoke须避免使最后一位active管理员失去授权；平台grant写用户锁/必要grant锁后复查，显式数据库事务与平台操作审计。首次public执行必须用户确认目标；本包测试与API验收使用独立测试schema不算public启用。

所有CLI grant/revoke先获取固定命名的PG事务级advisory lock，再按目标User→grant顺序锁定并重算active管理员数，防止两次并发撤权各自以为还剩另一位。HTTP本人暂停在申请目标User锁前直接拒绝，避免与本机撤本人grant形成反向等待；其它状态操作不修改grant。

## 用户状态与持久性

新增PlatformAccountStatus(user_id PK FK users,suspended bool,version int>0,updated_at)；无行等于有效/version0，迁移不回填旧用户。新增PlatformAccountAction(Identity,actor_id,target_user_id,request_id,request_payload JSONB,previous_suspended,suspended,reason,created_at)，unique(actor_id,request_id)，reason1..1000字。它是办理记录，不复制私人资料或密码。所有状态变更必有同事务记录，普通GET不写。

暂停/恢复只可针对非平台管理员；所有active平台管理员（包含本人）均受保护，HTTP409 platform_account_protected。不提供HTTP授予/撤销管理员，防止误把自己锁在系统外。CLI grant/revoke与状态办理按目标User锁串行；状态命令先锁当前actor grant并重新核验，再锁目标User、重读平台grant/状态；不改工作区Membership/业务归属，不级联删除合作/交付/费用/文件。

状态POST必带request_id、当前version、suspended布尔、reason。确认操作前解释对象、暂停或恢复、会话效果和原因，取消零写。相同actor+request_id+target+原JSON请求只产生一次办理，成功回执丢失后仍可核对原记录；同key不同body409 platform_request_conflict。未知状态保留原ID/JSON，只重试原请求，不能换成别的目标。幂等重放返回原operation和当前user状态，不能把历史暂停回执说成当前仍暂停。版本冲突409 platform_account_version_conflict，当前已为目标状态的全新请求409 platform_account_unchanged。

暂停同事务撤销该账号当前全部未撤销SessionToken。恢复不复活旧会话，需正常登录。accounts.login在校验正确密码之后才判暂停（错误密码仍统一401 invalid_credentials），与状态命令锁相同User后重新核状态再发行session；暂停账号不给新session。current_user在已有会话检查中另核当前暂停状态，后续认证请求拒绝；不宣称可取消暂停前已经鉴权并正在执行的事务。issue_session的其它调用路径同样不得给暂停账号签发。恢复不改密码、邮箱、工作区成员或项目状态。

一般账号正常注册/登录/邀请/四角色/来源读取保持原行为；改动涉及共有认证，必须原auth/session/源安全回归。平台操作留痕仅actor/target/operation IDs进入AuditEvent(details不存原因原文/邮箱/token)；管理原因仅在受保护Action表及平台详情读取。

## API与DTO（全部Platform前缀）

根`/api/v1/platform`。

- GET `/users?q=&suspended=optionalBool&limit=24&offset=0` -> PlatformUserPage。q最多100字符，仅匹配账户name/email/精确UUID，ILIKE转义通配符；排序created_at/id倒序，过滤后total。响应不暴露password_hash、session、成员/工作区列表。管理员允许查看账户身份邮箱，这是账号管理数据，不是公开名录。
- GET `/users/{uid}` -> PlatformUserOut。
- GET `/users/{uid}/actions?limit=24&offset=0` -> PlatformAccountActionPage，当前有权管理员读取，仅该目标办理历史；没有raw audit查询。
- POST `/users/{uid}/status` PlatformAccountStatusInput `{request_id:UUID,version:int>=0,suspended:bool,reason:string}` -> PlatformAccountResult `{user:PlatformUserOut,operation:PlatformAccountActionOut}`。使用严格原JSON绑定，额外字段/无效reason/布尔版本等沿统一422，不在日志打印原body。

PlatformUserOut=`{id:UUID,name:string,email:string,created_at:awareDatetime,suspended:bool,status_version:int,is_platform_admin:bool}`。
PlatformUserPage=`{items:PlatformUserOut[],total:int}`。
PlatformAccountActionOut=`{id:UUID,actor_id:UUID,target_user_id:UUID,request_id:UUID,previous_suspended:bool,suspended:bool,reason:string,created_at:awareDatetime}`，不回传request_payload。
PlatformAccountActionPage=`{items:PlatformAccountActionOut[],total:int}`。
PlatformCapabilities=`{platform_admin:bool}`。

limit1..100，offset>=0。错误统一unauthenticated401、account_suspended403（正确密码暂停账号）、platform_forbidden403、platform_user_not_found404、上述409、invalid_input422、真实db503。权限检查先于目标枚举。请求scope不接受workspace/user_role自选。

## 新迁移0024

只新增上述3表与约束/索引，旧0023及之前升级体冻结，无默认平台账号、无旧用户状态回填，不改UserOut表结构。必要models导出新模块，exact-metadata/head测试同步；历史迁移测试固定原revision，不能把新表“从断言删掉”掩盖缺失。父级先独立真实PG、原6指纹及备份后才public upgrade；public grant另需确认。降级仅空3表，非空拒绝避免丢操作历史。

为保持现有预览认证可用，先完成3表迁移/模型与真实PG迁移守恒测试，通知父级做独立schema验收和备份应用；父级确认0024已应用后，才接shared accounts/dependencies对新表的必需查询。不得用“查不到表就忽略暂停”的fail-open兼容、默认关闭的安全开关或直接先改共享认证让现有9001长期503来规避顺序。

## 页面与登录接线

平台路由 `/platform/users`，`/platform`跳至users，无workspace参数；独立PlatformAccountsPage()与小型平台壳，顶栏显示平台管理/账户/退出，不冒充品牌端首页。只显示已实现的用户管理，不加未实现投诉/用量菜单；后续P2b再接。先请求capabilities并拒绝无grant，不发用户列表请求；current拒绝清所有用户/历史/表单/unknown/busy，旧账号迟到响应不污染新scope。

列表搜索/有效暂停筛选/分页；用户详情在页内展开或独立区域，不再一律右侧Drawer。身份id/email只读，状态与受保护管理员清楚，办理原因/历史可核；仅非平台管理员可核对暂停/恢复。未知回执/版本冲突、加载、空、失败、刷新、明确确认及键盘行为完整；状态按钮不能一点击就写。原用户数据不因示例fixture变动。

父级登录逻辑在原邀请优先和已授权业务deep link后加入真实capability：普通账号仍去工作区角色首页；平台管理员无明确业务deep link时去`/platform/users`，合法platform deep link仅真grant可恢复。失败不默认推断管理员或跳进页面；可重试权限读取。一个账号若也有工作区，显式业务链接仍按原授权回到工作区。既有登录函数可加可选参数默认false，旧调用不自增权限。平台壳重新核后端，不把登录路由判断当授权。

白底/中性色、克制强调色，Lucide图标、清楚表格/状态与确认，不做Hero/卡片墙/说明文案墙。四宽1920/1440/1024/390无整页横溢、长邮箱/编号可换行；个人信息仅在当前grant存在时保留。作用域账号/权限+列表query/page/选中目标生命周期分离，忙碌/未知/脏输入离开守卫；历史翻页不替换未知状态命令。生成实际DTO aliases并保留运行时响应校验。

## 任务分工与验收

backend worker仅apps/api/**+自己的.runtime/platform-accounts-backend-report.md（含sharedauth修改必须列清）、UI仅新components/platform-accounts/**、其Node/HTTPtests+报告，parent auth-form/登录helper/route/generatedtypes/独立真实API&浏览器/迁移备份/docs。fresh reviewer只报告，READY后一次源码/实际像素审查及有限fix，不重开O2/P1。

真实PG TDD：公开注册无grant、8团队角色不能平台接口、正确/错误密码暂停行为、旧session撤销恢复不复活、新session与暂停并发、actorgrant锁后撤权、目标变platformadmin保护、版本/重复/未知成功回执/原JSON冲突/全事务rollback、筛选与分页/安全DTO/全表守恒、空迁移及安全降级。回归auth/session/workspace基本链及真实Node初始化。

父级实际集成在**隔离test_<uuid> schema**的真实API上验证管理员账号生命周期、真实普通账号不能自授/角色伪造/后台访问、旧session与受保护管理员、UI确认取消零写/同JSON未知重试/当前撤权清理，正常品牌/创作者登录不回归。不通过public默认管理员seed绕过用户确认。public初始身份未确认不妨碍源码/隔离验收，但须明示尚未正式启用入口。
