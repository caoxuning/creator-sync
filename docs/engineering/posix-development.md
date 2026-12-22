# macOS/Linux 开发启动（POSIX）

新增日期：2026-12-22（工程升级第 1 项）。本文件描述与 Windows PowerShell 流程等价的 POSIX 开发路径；Windows 脚本与流程不变，完整栈（B）验收脚本仍为 PowerShell 7 专用（CI 在 Linux 上用 pwsh 执行，见 `.github/workflows/basic-checks.yml`）。

## 要求

- Python 3.12（`python3.12` 在 PATH 中，或 `PYTHON=/path/to/python3.12`；macOS 可 `brew install python@3.12`）
- Node.js 24 与 npm
- Docker（Docker Desktop for Mac 或 Linux 引擎），数据库为容器化 PostgreSQL 17；不支持 SQLite 替代

## 使用

```bash
./scripts/setup.sh   # 依赖 + 随机本地口令 .env + PostgreSQL 容器 + 迁移
./scripts/start.sh   # 本机 API/Web 开发进程，端口被占用时顺延
./scripts/stop.sh    # 只停止记录的 API/Web 进程；容器与数据卷保留
```

与 Windows 相同的约定：所有服务只绑定 127.0.0.1；`.env` 口令随机生成且文件权限 0600；不创建固定密码演示账户；不要执行 `docker compose down -v`（删除数据卷）。进程记录写入 `.runtime/processes-posix.json`（与 Windows 的 `processes.json` 分开，两平台记录互不干扰）。

## 与 Windows 流程的差异（如实登记）

- **依赖锁定**：`apps/api/requirements.lock` 由 `apps/api/scripts/lock_dependencies.py` 按当前平台生成（头部注明平台）。POSIX 上 `pip install -r requirements.lock` 失败时，setup.sh 回退为从 `pyproject.toml` 解析安装并重新生成本平台 lock；**提交前必须人工审阅 lock 差异**。本轮在 Linux aarch64 实测：Windows 生成的 lock 直接安装成功（纯 Python/多平台 wheel），未触发回退。
- **进程管理**：POSIX 记录 PID 并以 `kill` 停止，无 Windows 的进程启动时间指纹与 CIM 父子树校验；PID 复用风险由"只杀记录 PID + 短超时"约束，弱于 Windows 实现，如实登记。开发机单用户场景可接受；不要在共享多租户主机上使用。
- **验证数据库参数**：`start.ps1 -VerificationDatabase` 无 POSIX 对应；POSIX 验证可用本机原生 PostgreSQL 自行设 `DATABASE_URL`/`TEST_DATABASE_URL`（测试仍要求真实 PostgreSQL，隔离 schema 自动建删）。
- **完整栈（B）**：`start-full-stack.ps1`/`verify-full-stack.ps1` 未提供 POSIX 版本；`infra/full-stack.compose.yaml` 本身平台无关，Linux CI 已用 pwsh 跑通。需要时在 Linux 安装 PowerShell 7 后使用原脚本。

## 本轮实际验证边界

见[工程升级变更记录](2026-12-22-upgrade-changelog.md)第 1 节：Linux 沙箱已完成语法、Python/端口探测及无 Docker 边界验证；2026-12-22 又在 macOS arm64 + Docker Desktop + PostgreSQL 17 上完成 `setup.sh → start.sh → /health/ready 与 /login → stop.sh` 全链路复验。复验首次暴露 `infra/init-db.sh` 的 `0600` 工作副本在容器内不可读的问题，已通过 POSIX 权限回归测试和 Git `0755` 模式修复；初始化脚本、Alembic 至 `0034`、API/Web 200、浏览器登录页和停止后不再连通均已实测。Windows 生成的 `requirements.lock` 在这台 macOS 上也直接安装成功，平台回退分支仍未被真实触发。
