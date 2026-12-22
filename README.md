# 品牌内容合作平台

独立开发的品牌内容合作平台。当前已有品牌内部链路，以及邀请制创作者接单报价、显式跨方共享、图片制作与正式交付、品牌退改验收、双方变更确认和收尾归档；部分公开供需、策划制作、排期费用与成果资产模块也已有实现。完整业务链、角色和部署仍待整体验收，多模态RAG及视频反馈未完成，未把整个系统登记完成。演示数据不代表真实客户经营记录。

不知道页面和按钮有什么用时，先看[功能说明](docs/功能说明.md)。这份文件按用途和操作过程解释当前功能，后续功能变更继续在同一份文件维护。

**现行范围与架构：**[A设计入口](docs/architecture/00-current-architecture.md)包含八域功能追踪、真实页面/API/数据字典、架构及核心ER、六链与旧图差异。最新结论见[A设计验收](docs/acceptance/2026-11-11-A-completion.md)，本机可从 http://127.0.0.1:9001/dev/project 查看；A通过不表示B—S或完整角色通过。下方历史分期说明按各自日期理解，当前用途与限制以功能说明和最新验收为准。

**独立完整栈（B）：**新增容器化PostgreSQL/Redis、API/Web、迁移与Celery worker/beat，默认9041/9042，不接管9001/9002和原数据。使用说明见[完整栈与验收](docs/engineering/full-stack.md)。当前代码和本机专项已完成，Windows要求手动重启，Linux冷启动/真实任务/容器浏览器仍待验证，B尚未整包通过。

前端设计来源见[组件与设计资源记录](docs/前端组件与设计资源记录.md)，区分旧官网实际依赖、具体参考组件、评审 skill 和未证实采用的候选资源。

**动态设计试样：**启动前端后打开 http://127.0.0.1:3000/design-lab 。正式工作台已采用确认后的中性设计方向，但试样中的作品/人员/版本仍是独立示例，不会导入真实工作区。正式资料、项目和审阅均走真实后端。组件采用与图片来源见资源记录第12节，依赖许可原文保留在 `docs/licenses/`。

**本地四角色验收：**当前9001预览可打开 http://127.0.0.1:9001/dev/roles ，或从侧栏底部“本地角色验收”进入。选择真实账号、确认后完整刷新；四账号共用独立验收工作区，不改变原工作区。仅开发环境和已初始化的本机地址可用，生产环境404。同一浏览器标签页共享登录身份，恢复原账号需正常登录。用途、限制与操作见功能说明第20节。

## 环境

Windows + PowerShell 7、Node.js 24、Python 3.12、Docker Desktop Linux容器。数据库为PostgreSQL 17；不支持SQLite替代。

macOS/Linux 开发另有对应的 `scripts/setup.sh`、`scripts/start.sh`、`scripts/stop.sh`（2026-12-22 新增，Windows 脚本不变）：要求本机 Python 3.12（可用 `PYTHON=/path/to/python3.12` 指定）、Node.js 24 与可用的 Docker。`apps/api/requirements.lock` 按生成平台锁定；POSIX 上锁定安装失败时 setup.sh 会从 pyproject 解析并重新生成本平台 lock，提交前需人工审阅差异。使用说明见[跨平台开发启动](docs/engineering/posix-development.md)。

本地版本尚未验证邮箱归属，不包含邮件发送、找回密码、第三方登录、所有者转移及工作区删除。不要直接作为公网正式服务部署。

## 正常启动（Docker）

在项目目录使用PowerShell 7运行：

```powershell
& ./scripts/setup.ps1
& ./scripts/start.ps1
```

setup安装项目依赖、生成随机本地数据库密码、创建PostgreSQL容器并迁移。不会创建固定密码的演示账户。首次请在页面注册自己的账户。

默认访问 http://127.0.0.1:3000/login ，接口文档 http://127.0.0.1:8000/docs 。端口被占用时使用下一空闲端口，以启动提示为准，不关闭现有服务。所有服务只绑定本机。

```powershell
& ./scripts/stop.ps1
```

只停止本项目记录的前后端进程，校验进程启动时间；保留数据库容器和数据卷。不要执行`docker compose down -v`，否则会删除数据库卷。

如果Docker提示缺少Windows功能，可以由本人以管理员身份运行`scripts/enable-container-features.ps1`，随后在合适时间手动重启；脚本本身不自动重启。安装被系统授权拦截时，不把它记为已完成。

## 操作路径

**品牌工作台：**从工作区列表进入品牌空间，默认打开工作台总览。导航包含工作台、品牌与商品、内容计划、需求简报、合作项目、资料库、合作方、成员与邀请、工作区设置；桌面可收起侧栏，手机可展开导航。全部数据按工作区隔离。

**合作主线：**先登记合作方，在需求简报填写目标与交付要求，录入线下沟通所得报价，管理员内部确认立项；接着安排任务、提交图片版本、退回/验收、处理范围变更并归档。合作方只是内部联系人，立项不是外部自动签约。报价/约定金额不是实际支付。具体步骤及角色边界见功能说明第11—14节。

**品牌端内容计划：**建立品牌计划并添加内容项，可关联现有商品、SKU和参考图，按需要日期在清单或日历中查看。启用计划后可手动将待发起项转成一份需求简报，重复操作不会重复创建。成员维护、只读成员查看、管理员归档恢复。计划状态不代表项目完成进度。见功能说明第10—11节。

**品牌与商品：**维护品牌、分类、商品、SKU参数及图片。资料库集中查看真实图片，支持搜索、品牌筛选、预览下载和个人收藏；被计划或交付版本引用的图片不能删除。具体权限、归档及图片限制见功能说明第9、14节；无库存、销售或RAG功能。

商品图片默认保存在 `apps/api/.private/catalog-media/`（已忽略，不提交到版本库），可通过 `CATALOG_STORAGE_DIR` 设置私有目录，不可放入 `apps/web` 或 public。备份和迁移时必须同时保存数据库与此目录；目前不是云对象存储，不提供文件崩溃恢复保障。大小/格式/访问权限由后端校验，原图会解码重存并去除元数据。

注册或登录 → 创建品牌方/创作者工作区 → 成员页面 → 邀请成员 → 复制邀请链接 → 受邀者用匹配邮箱注册或登录 → 接受邀请。

一账户可参与多个工作区，工作区切换体现在URL中；不同标签页不共享一个可变的“当前工作区”。所有者、管理员、成员、只读成员由后端校验。所有者不能被移除或退出。邀请7天到期、一次有效，原始链接只在创建后显示一次。

邀请令牌在URL片段中（`/invite#...`），不会作为URL路径/查询参数发送给服务器。请勿公开邀请链接、密码或Cookie。会话Cookie不会存进localStorage。

## 验证命令

```powershell
. ./scripts/common.ps1
Read-LocalEnvironment
$env:TEST_DATABASE_URL = $env:DATABASE_URL
Push-Location apps/api
& ../../.venv/Scripts/python.exe -m pytest -q
Pop-Location
npm run typecheck
npm run build
npm run test --workspace apps/web
npm run test:e2e
```

数据库测试创建独立随机schema并在结束时清理，只操作自己的schema，不截断业务表。没有配置TEST_DATABASE_URL会明确跳过集成测试，不能据此声称数据库验证通过。前端端到端测试会创建带随机邮箱的验收账户及工作区，不使用真实客户数据；需先启动前后端。默认测试使用已安装Edge，可用PLAYWRIGHT_CHANNEL更改。

更新前端接口类型：

```powershell
Push-Location apps/api
& ../../.venv/Scripts/python.exe -m app.export_openapi
Pop-Location
npx openapi-typescript apps/api/openapi.json -o apps/web/src/lib/generated-api.d.ts
```

OpenAPI与前端类型由后端模型生成，不另写一套协议。API配置见`apps/api/README.md`，本模块约定见`docs/module-01-contract.md`。

## 当前环境特别说明

Docker安装曾被缺少VirtualMachinePlatform及管理员授权拦截，尚不能把容器部署记为验收通过。项目目录内的PostgreSQL原生二进制仅用于真实数据库验证和本地预览，不替代Docker交付要求：

```powershell
& ./scripts/start.ps1 -VerificationDatabase
```

此参数只用于明确的验证环境，需要已准备的`.runtime/postgresql`二进制及数据。它仍然运行真实PostgreSQL并持久保存数据；不会在Docker不可用时悄悄回退。Docker数据卷和验证实例数据彼此独立，之后切换Docker不会自动带入测试数据或注册账户。

切换到Docker前，先运行`scripts/stop.ps1`和`scripts/stop-verification-database.ps1`释放验证服务端口，再运行正常setup/start。停止不会删除原数据；需要迁移数据时另行备份恢复，不自动合并。

实际完成度、测试数量、截图和未完成项以`docs/verification.md`为准。`.env`、`.runtime`、截图及测试产物均不进入Git。（2026-12-22 更正：仓库现托管于 https://github.com/caoxuning/creator-sync ；此前"没有推送任何远端仓库"为历史表述。本地验收凭据与私有夹具始终不入库。）

## 品牌内部闭环补齐（2026-10-29）

项目增加交付清单及数量核对、约定修订、追加交付项、当前有效资料/来源历史与任务核对、负责人资格及交接；内容计划展示关联执行结果。原立项快照不改写，历史数量不自动追认；当前仍不包括外部创作者承接和真实支付。接口边界见`docs/brand-internal-api-contract.md`。

初始化独立四角色工作区（随机凭据仅在Git忽略的私有文件，不打印）：

```powershell
$env:API_BASE_URL='http://127.0.0.1:9002'
$env:WEB_BASE_URL='http://127.0.0.1:9001'
node scripts/dev-role-demo.mjs --init --confirm-new-workspace
```

不要为重试删除`apps/web/.private/dev-roles.json`。工具恢复同一实例，不重置密码、角色或业务。正常生产构建同时检查文件追踪清单，禁止将`.private`文件带入发布包。初始化恢复的真实API测试由隔离PG harness执行：`python -m pytest apps/api/tests/test_dev_role_demo.py -q -s`，先按前述脚本设置`TEST_DATABASE_URL`。
