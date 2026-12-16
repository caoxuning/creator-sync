# B包实施与待验收记录

日期：2026-11-11。基准为原规划B「全栈工程与运行骨架」。**当前结论：partial，尚未整包放行。** 工程代码和本机专项已完成一轮验证；Windows组件要求用户重启，真实Linux Redis/Worker与干净全栈运行仍待执行，不能以静态配置或进程内任务调用代替。

## 逐项状态

| 原B条款 | 当前交付与证据 | 状态 |
|---|---|---|
| 单仓库与运行骨架 | 保留Next/FastAPI/PG；增加独立完整栈启动、恢复、停止及冷验收脚本，默认9041/9042并保护9001/9002 | 代码完成，容器待运行 |
| 锁依赖 | Celery5.7.0、redis客户端8.1.0直接固定；重新生成Python3.12锁并通过pip check，npm继续使用现有锁；Linux锁安装交由无缓存镜像构建验证 | 本机通过，Linux待验 |
| 环境与私有配置 | 新栈独立生成应用/管理员/Redis口令及所有权记录；不覆盖原.env；拒绝未知资源和跨项目停止/删除 | 静态与本机安全契约通过 |
| 空库与迁移 | 新栈检查public表/Redis键/媒体均为空后才迁移；一次性迁移门禁，应用为非超级用户；没有修改迁移或原库 | 隔离PG专项通过，容器空卷待验 |
| 前端到真实API | 现有同源路径保留；新栈Next构建时固定内部API地址；新增真实浏览器验收，必须显式隔离项目和URL | 准备完成，新栈浏览器未执行 |
| 文件与元数据 | 既有真实上传/回读和删除保护回归；API与Worker仅共享私有媒体卷，删除后持久记录回收义务 | 本机PG回归通过，容器待验 |
| 独立Worker真实小任务 | 实现限定Celery任务、JSON队列/结果、晚确认、重试、超时、beat补投、安全CLI；无通用任务或新业务表 | 本机逻辑通过，独立Linux执行待验 |
| 基础任务状态与恢复 | Redis结果7天；PG义务持续保留；CLI区分交给broker、未知PENDING及批次SUCCESS；失败结果不假报完成 | 逻辑通过，真实队列/重启待验 |
| 健康/错误/日志 | 数据库SQL健康、API ready、Web及指定Worker ping；安全错误/日志/结果与脱敏诊断，失败保留验收阶段 | 本机契约通过，整栈健康待验 |
| 自动检查与最小E2E | 本地静态安全测试、专用冷环境验证、真实浏览器用例及Linux CI配置 | 配置完成；远程CI未触发 |
| 新环境与可移植性 | Docker只从允许源码和锁构建，排除本机依赖/私有文件；相对路径、独立卷和9xxx端口，无开发者盘符依赖 | 静态通过，实际冷构建待验 |

## 本轮实际执行

- 本机115项Worker/CLI/catalog/media组合测试通过，134.23秒，0跳过；均使用真实PostgreSQL随机隔离schema及临时私有目录，不写public业务记录。包含新24项Worker/CLI检查与相邻回归；早期114项和后续24项互有重叠，不累加为独立总数。保留既有Starlette/httpx弃用告警。
- 最初父级复跑23通过1失败：CLI子进程未继承pytest的包搜索路径。先用显式PYTHONPATH复现通过，再将该测试固定到按自身位置推导的API工作目录；完整115项重新通过，不修改产品来放宽断言。
- `tests/infra-contract.tests.ps1`通过：PowerShell解析、受限项目名称、私有文件拒绝覆盖、端口占用与9xxx边界、诊断脱敏、禁止私有构建上下文、非root运行以及Docker Compose七服务语义。Compose配置核查无需引擎，不当作容器运行。
- 新浏览器目标守卫先失败后通过，禁止误写9001/9002和远端；Playwright已实际发现新用例。因为隔离栈没有启动，未执行此真实浏览器流程，不登记通过。
- 本地资料中心回归10项实际浏览器通过，29.8秒；覆盖维护后的架构图、文档及状态，产物`.runtime/b-center-final`。这不是新容器浏览器验收。Node相关11项和前端构建/类型检查通过，55份追踪中private/devdoc均0；原六张业务表条数及完整哈希不变，public仍0026。最终界面A=verified、B=partial，原API健康200。
- 父级发现并修复两个集成问题：浏览器验收缺少显式项目环境变量；完整栈原设置将应用账户初始化为PG超级用户。已补明确目标变量保存/恢复，改为独立管理员口令、受限bcp初始化及只读脚本挂载，静态回归通过。实际容器角色检查仍待执行。
- 一次有限独立复核确认P1：扁平的镜像目录导致Settings祖先路径越界，迁移前即会失败。已将API镜像工作目录改为`/app/apps/api`，对齐单仓库层级；静态回归先失败后通过，另有1项从实际Dockerfile推导部署路径的无数据库回归通过，并保留web/public存储拒绝。没有因此宣称Linux镜像已实际构建。

## 安装与当前阻塞

用户在本轮明确允许安装Docker Desktop/WSL2，并要求重启由本人操作。已完成：

- 已有官方Docker安装包签名Valid（Docker Inc），版本4.96.3，按用户模式安装退出0；CLI29.9.2、Compose5.6.1可调用。
- WSL和VirtualMachinePlatform两组件启用成功，均返回restartNeeded=true。未自动重启。
- 从Microsoft官方WSL发布页安装3.0.5 x64 MSI，SHA256为`2313efc5873e3f8552f42e77f950fabd913c0289078fa89d2100f3421a525eaa`，与发布值一致，Microsoft签名Valid，MSI退出0；`wsl --version`实际返回3.0.5.0、内核6.18.58.1-1。
- 最新`docker info`未获得可用Linux服务端，返回dockerDesktopLinuxEngine接口500。CLI安装成功不等于引擎可运行；当前不声称失败由权限或API版本不匹配造成，先处理Windows已明确要求的重启。

安装说明来源：[Docker官方Windows安装](https://docs.docker.com/desktop/setup/install/windows-install/)、[Microsoft WSL安装](https://learn.microsoft.com/en-us/windows/wsl/install)、[Microsoft WSL 3.0.5发布](https://github.com/microsoft/WSL/releases/tag/3.0.5)。安装/组件本机证据为`.runtime/windows-features.json`及`.runtime/wsl-install.log`，不将其等同B运行验收。

## 重启后接续

1. 用户手动重启；启动Docker Desktop并检查Linux引擎就绪。
2. 执行`./scripts/verify-full-stack.ps1 -KeepRunning`：真实冷构建、空卷、迁移、API/文件、Worker离线入队、RETRY恢复、容器重启持久化及真实浏览器。
3. 检查凭据无泄露的empty/result分阶段证据、实际镜像和任务状态，处理真实失败后再复跑；仅全部必需门槛通过才关闭B。

详细用法见[完整栈说明](../engineering/full-stack.md)。原9001/9002与原数据保留；没有执行新栈迁移、原库填数、公共提权、RAG调用或旧报告/PPT/Linear/Git变更。C—S、U01—U06及品牌0/4、创作者0/4、平台0/1均不因本轮工程代码增加而放行。
