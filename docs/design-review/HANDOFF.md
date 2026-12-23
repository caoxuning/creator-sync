# 设计改版交接说明（给 Claude Code）

日期：2026-12-22 ｜ 来源：桌面应用会话的前端评审与改版样稿

## 当前状态

- 前端位于 `apps/web`（Next.js 16.5.2）。15:45 的 macOS 复验结束后，`scripts/stop.sh` 已停止 API（:8000）与 Web（:3000）进程；`.runtime/processes-posix.json` 不存在，数据库容器与数据卷保留。需要重新启动：`./scripts/start.sh`。
- 本目录的两个文件来自桌面应用会话，**`apps/web` 尚未做任何改动**：
  - `redesign-preview.html`：离线单文件高保真样稿，顶部三个标签切换「登录 / 工作区 / 品牌工作台」，已在 1440px 与 593px 下截图检查。示例数据，不代表真实业务。
  - `界面评审与改版方案.md`：现状评审、令牌、字号、线框、自检、落到正式代码的改动清单与验证计划。
- 两个新增文件未提交；按 `AGENTS.md` 要求，不要擅自提交或推送。

## 在 Claude Code 中接着做的事

1. 先读 `AGENTS.md`（项目约束，尤其是确认弹窗、无远程字体、保留测试钩子、PowerShell/POSIX 约定）与 `docs/前端组件与设计资源记录.md` 第 10、16 节（已确认的中性灰阶 + 黄绿方向）。
2. 启动并确认前端可打开：`./scripts/start.sh`，访问提示的 `/login`（默认 `http://127.0.0.1:3000/login`）。如果失败，先看 `.runtime/api.err.log`、`.runtime/web.err.log`。
3. 打开样稿确认方向（可直接在浏览器打开 `docs/design-review/redesign-preview.html`）。
4. 按 `界面评审与改版方案.md` 第 5 节顺序实施：
   - 统一 `globals.css` 令牌，移除 `brand.css` / `catalog.css` 的重复覆盖；
   - 登录/注册页左右布局（保留待接受邀请、能力检查失败、密码显示切换、跳转逻辑，不新增找回密码）；
   - `shell.tsx` 侧栏分组与激活态（保留 `data-testid="workspace-switch"`、折叠、移动端与 aria）；
   - `workspaces.tsx` 行式列表；
   - `overview.tsx` + `home.css` 今日导语与首页区块，去掉工作台列表滚动入场；
   - 保留 44px 触控、焦点可见、减少动效降级与现有 e2e 文案/角色。
5. 验证：`npm run typecheck`、`npm run build`、`npm run test --workspace apps/web`、`npm run test:e2e`，并补 1440 / 1024 / 390 截图检查；实际改了什么、验证到哪一步如实记录到 `docs/verification.md`。

## 仍待确认的设计决定

- 登录页样片条使用 `apps/web/public/design-lab/` 的三张示意照片并标注「示意」；如果不希望在登录页出现图片，可改为纯排版的同一布局。
- 样稿使用宋体（`Songti SC` / `Source Han Serif SC` 等本地字体）做标题；Windows 上需确认替代字体的实际观感。
