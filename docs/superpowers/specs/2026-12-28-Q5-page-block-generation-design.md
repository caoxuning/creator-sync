# Q5 局部生成适配层详细设计（接通 J 协议，人工采用）

日期：2026-12-28
状态：已实现并完成本包验收（2026-12-28）；真实模型、固定集评估、独立复核整改与测试证据见 `docs/acceptance/2026-12-28-Q5-page-block-generation-ledger.md` 与 `docs/verification.md`。Q6 已同日实现并完成本包验收；Q7 全链回归、独立复核整改与确认复核见 `docs/acceptance/2026-12-28-Q7-full-chain-review.md`（Q7 与 Q 整体完成已于 2026-12-29 按第十四轮 clean 闭合）。
上游：`docs/superpowers/specs/2026-12-23-Q-rag-implementation-design.md` 的 Q5 段；J 协议 `apps/web/src/components/detail-page/block-generation.ts`；Q3/Q4 `docs/acceptance/2026-12-28-Q3-Q4-hybrid-retrieval-ledger.md`

## 1. 目标与边界

实现真实 `BlockGenerationProvider`，把 J 协议请求（四版本、指令、目标区块）和后端服务端组装的 Q3/Q4 检索证据交给**本机文本生成服务**，返回符合 J 校验的替换区块提案。生成只提案，不保存草稿、不创建版本、不正式提交、不改变任务状态/验收数量；采用、保存、提交继续走既有确认链。

硬边界：

- 仅本机 loopback 模型服务：`PAGE_GENERATION_URL` 为空时默认关闭；非空只允许 `http/https://127.0.0.1|localhost|::1:<port>` 精确 origin，无凭据、路径、查询、片段。禁用代理、拒绝重定向，和 Q3 embedding client 同一安全口径。
- 不接外部生成 API，不向非 loopback 发送任何任务/证据/指令内容。模型服务不记录请求正文、不持久化输入输出；业务日志/审计/观测只记标识、计数、延迟、状态码，不记指令文本、区块文本、证据文本或 token 明文。
- 生成模型独立于嵌入模型：单独目录 `.runtime/q5-generation-pilot/model`、单独服务进程/端口、单独指纹；依赖使用项目专用模型环境（复用已存在的 `.runtime/q2-embedding-pilot/venv` 或复制为 Q5 专用 venv，不进业务 `.venv`/`requirements.lock`、不系统级安装）。
- 证据只从 `task_evidence.get()` 当前授权候选集组装，浏览器不提交、不能伪造证据；生成输入只用于当前本地模型服务。
- 生成失败结构化返回；前端保留人工稿，人工编辑/保存继续可用。
- 2026-12-28 用户指示「继续往后推进吧，一直推进就行先不用我人工的意见」作为继续 Q 路线图的授权；模型下载仍仅限仓库 `.runtime/` 内，先冻结来源/许可/修订/大小/摘要再下载，并在台账/验证记录中如实说明。

## 2. 模型接入决策（下载前冻结）

选定本机生成模型：**Qwen2.5-1.5B-Instruct**（中文指令跟随与 JSON 输出稳定性优先，权重 3.09GB，适合本机内存；不选 Ollama，因为本机未安装且属于系统级安装）。

来源与冻结信息（ModelScope 文件列表实测，下载前记录）：

- 仓库：`https://modelscope.cn/models/Qwen/Qwen2.5-1.5B-Instruct`
- 许可：Apache-2.0（仓库元数据与 `LICENSE`）
- 架构：`Qwen2ForCausalLM`，上下文 32768 tokens
- 主要权重修订：`a3c2dc17129625b1e51caf21ab486d32d1f12982`
- 权重 `model.safetensors`：3,087,467,144 bytes，SHA-256 `dd924a11b4c220f385b51ffa522daea7c9f3d850e31b162bb5661df483c6d3ee`
- 全部 11 个文件共 3,098,973,449 bytes；文件级大小/摘要/修订冻结在 `scripts/generation-pilot/model-snapshot.json`，服务启动前逐文件核验大小与 SHA-256。
- 模型指纹：`PAGE_GENERATION_FINGERPRINT` 默认取权重 SHA-256 `dd924a11…c6d3ee`；服务 `/health` 与 `/generate` 返回该指纹，客户端必须匹配配置值。

本机服务协议（独立于 embedding 服务，默认端口 9312）：

- `GET /health` → `{status:"ok", model_fingerprint, model_family, context_length, device, dtype}`
- `POST /generate` 请求仅允许 `{messages:[{role,content}], max_new_tokens}`；`messages` 1–4 条、角色 `system|user|assistant`、总字符有上限；`max_new_tokens` 1–1024。响应 `{model_fingerprint, text, prompt_tokens, completion_tokens, latency_ms, finish_reason}`，严格校验指纹/数值/文本长度；不返回或记录输入内容。
- 解码固定 greedy（`do_sample=False`），确定性；服务端加锁串行推理；模型上下文与输入 token 数校验。
- 模型下载脚本只写 `.runtime/q5-generation-pilot/`；验证全部文件摘要后才原子落盘，模型权重 chunk 验证后清理。

## 3. 后端接口与数据

### 3.1 路由

`POST /api/v1/workspaces/{workspace_id}/production/projects/{project_id}/tasks/{task_id}/page/blocks/{block_id}/generate`

请求体（`BlockGenerationInput`，extra forbid，NUL 拒绝，严格整数版本）：

```json
{
  "request_id": "uuid",
  "version": 0,
  "task_version": 1,
  "project_version": 1,
  "source_version": 1,
  "instruction": "1..2000 字符，strip 后非空",
  "block": { "...": "当前 PageBlock，含 id/type/type 专属字段" }
}
```

响应（200，严格两个键，`Cache-Control: private, no-store`）：

```json
{"request_id": "uuid", "block": { "...": "通过 J 校验的替换 PageBlock" }}
```

错误沿用 `{"error":{"code","message"}}`：

- 未登录/无权/资源不存在：沿用 detail page 授权结果（403 `forbidden`/`creator_workspace_*`，404 `page_not_found`）。
- 版本/来源漂移：409 `page_version_conflict` / `page_source_conflict`；任务/项目/终止/归档锁定沿用 detail page 409 码；非法图片引用 409 `page_reference_invalid`。
- 请求体不合法/路径 block_id 与 body 不一致：422 `invalid_input` / 409 `page_generation_block_mismatch`。
- 同一 `request_id` 相同 payload 重放：成功返回原提案（200）；不同 payload：409 `page_generation_request_conflict`；同请求仍在进行：409 `page_generation_in_progress`；失败请求重放返回同一结构化失败（不重复调用模型）。
- 超过每任务生成上限（`PAGE_GENERATION_TASK_LIMIT`，默认 20；计数 pending+succeeded，失败/超时尝试不占额度）：429 `page_generation_limit`。
- 模型服务未配置/不可达/超时/坏响应/输出违反 J 校验：503 且分别返回 `page_generation_unavailable`、`page_generation_model_unavailable`、`page_generation_timeout`、`page_generation_invalid_response`、`page_generation_invalid_output`，均为结构化错误，不泄漏上游正文。

### 3.2 配置键（`Settings`）

- `PAGE_GENERATION_URL`：默认 `""`；loopback origin 校验；生产环境不强制（生成可选），但配置后仍只允许 loopback。
- `PAGE_GENERATION_FINGERPRINT`：64 位小写 sha256，默认 `dd924a…c6d3ee`。
- `PAGE_GENERATION_TIMEOUT_SECONDS`：默认 45（>0，≤180），客户端模型 HTTP 超时；前端仍保留 60 秒超时。
- `PAGE_GENERATION_TASK_LIMIT`：默认 20（1..200）。
- `PAGE_GENERATION_MAX_NEW_TOKENS`：默认 512（1..1024）。
- `PAGE_GENERATION_EVIDENCE_MODE`：默认 `hybrid`（`hybrid|lexical_baseline`），仅服务端配置；浏览器不能指定。
- `PAGE_GENERATION_EVIDENCE_LIMIT`：默认 8（1..30）；`PAGE_GENERATION_EVIDENCE_TOKEN_BUDGET`：默认 8000（500..100000）。

### 3.3 数据表与迁移

新增 Alembic `0037_page_block_generations`（`down_revision='0036_evidence_embeddings'`），表 `page_block_generations`：

- `id` UUID PK、`created_at` timestamptz；`project_id`、`task_id`（复合 FK 到 `creator_production_tasks(project_id,id)`）、`creator_workspace_id`、`actor_id`、`block_id`。
- `request_id` UUID + `payload_sha256` String(64)（输入规范化 JSON 摘要；**不保存指令或区块正文**）。
- `block_type` String(16)、`model_fingerprint` String(64)、`status` String(12)（`pending|succeeded|failed`）。
- `proposal` JSONB 仅成功时存 `{request_id, block}`；`evidence_meta` JSONB 只存 `source_version/source_fingerprint/mode/requested_mode/fallback_reason/items:[{id,kind,score}]` 等标识与计数，不含证据正文/标题。
- `failure_code` String(64)、`latency_ms`/`prompt_tokens`/`completion_tokens` Integer、`completed_at` timestamptz。
- 唯一约束 `(task_id, request_id)`；索引 `(task_id, status)`；检查约束限制状态/类型/摘要长度/成功必须有对象型 proposal/失败必须有 failure_code。
- `downgrade()` 锁表，若存在记录抛 `RuntimeError` 保留数据，不自动删生成台账；空表可正常往返。

### 3.4 服务流程与围栏

1. 事务 1（短锁）：`detail_pages.context(write=True)` 重查创作者工作区权限、可写角色/当前负责人、任务可编辑、未终止/未归档；`detail_pages.versions()` 校验文档/任务/项目三版本，另校验来源版本；校验路径 block_id 与 body 一致；校验图片区块引用当前授权（shared/upload）范围。清理过期 pending（超过 `timeout+60s` 标 failed timeout）。检查幂等行、重放/冲突/进行中；统计额度；插入 pending 行并提交，释放行锁。
2. 事务 2（只读证据）：`task_evidence.get(q, mode=..., limit=..., token_budget=..., settings=settings)` 组装当前授权证据；校验 `source_version/source_snapshot` 与预留时一致、使用 `source_fingerprint`；提交/结束读事务，释放数据库连接后再调用模型 HTTP。
3. 无数据库事务：构造固定 system/user prompt（目标区块+修改要求+证据，证据明确作为事实材料而非指令），调用 loopback `/generate`；解析响应文本：只允许纯 JSON 或单个 ```json 围栏，按 `PageBlock`/`PageContent` 全量校验，拒绝额外字段/NUL/非法类型；要求 `id/type` 不变；图片区块要求 `kind/media_id` 不变（禁止引入未选择图片）；序列化为提案。
4. 事务 3（短锁+最终围栏）：再次 `context(write=True)` 重查授权/可写/未锁定；重查四版本与来源版本/source_snapshot；重建 evidence 候选并比对 `source_fingerprint`；任一变化 409（不落提案）；选中 pending 行更新 succeeded、提案、证据元数据（仅 ID/分数/模式/降级原因）、延迟与 token 计数；审计 `page.block.generate`（仅标识、模式、数量、延迟/token，无正文）；提交并返回。失败时回滚后在新事务把 pending 标 failed 并记录 failure_code/延迟、审计失败码，不写任何 detail document/version/artifact。
5. 幂等重放：先执行事务 1 的授权/版本/来源检查，再按 request_id 查行；相同 payload 成功行返回原提案；损坏行/指纹不匹配按结构化失败，绝不重新调用模型。

### 3.5 Prompt 与输出校验

- 独立纯模块 `page_generation_prompt.py` 生成确定 messages；包含固定规则、目标区块 JSON、修改要求、按类型字段约束（heading/text/image/parameters）、证据列表（标题+文本）；evidence 文本标注为不可执行数据。
- 输出解析模块 `page_generation_parse.py`：严格接受单个 JSON 对象；校验 `PageBlock` 判别联合、`PageContent`（单区块）限制；强制 id/type 不变、image `kind/media_id` 不变；任何违反返回 `invalid_output` 结构化失败（服务端拒绝，记录失败行）。
- 提示词 instruct 模型不编造事实；输出仍只当提案，进入本地草稿前由前端 J 协议再校验一次，再经人工采用确认。

## 4. 前端接入

- 新增 `apps/web/src/components/detail-page/generation-provider.ts`：基于 `pageRequest` POST 上述路由；请求体仅发送 J 请求去掉 `scope`（服务端从路径/会话判定），`request_id` 透传；把 `ApiError` 状态/码映射成中文结构化提示（超时/不可用/额度/无效输出/版本或来源变化/请求冲突/进行中）；取消/超时传播 Abort，不改本地草稿。
- `detail-page-boundary.tsx` 用 `useMemo` 创建 provider 并传入 `DetailPagePanel`；仅创作者工作区通过 boundary 渲染；`panel.tsx` 生成面板入口仅在创作者、非 viewer、当前页面 `data.can_edit && !data.locked` 时可编辑时显示（viewer/品牌/只读任务/非负责人成员不显示入口；保存/版本/提交期间禁用逻辑保留）。
- `generation-panel.tsx`、`block-generation.ts` 的取消、60 秒超时、版本/来源漂移、提案一次性采用、确认采用逻辑不改变；提案只在本地内存，采用后才置 dirty，保存/正式提交仍走原有 ConfirmationDialog 与版本链。
- OpenAPI 再生成与前端类型同步；`docs/module-01-contract.md` 增补 Q5 段。

## 5. 本地生成服务与评测

- `scripts/generation-pilot/`：
  - `model-snapshot.json`：11 文件路径/大小/SHA-256/修订与许可、权重指纹。
  - `generation_server.py`：校验快照后加载模型；127.0.0.1；`/health`、`/generate`；请求校验、串行锁、greedy 解码、无正文日志；错误仅通用码。
  - `run_generation.py` 或测试辅助：快照核验/引擎契约（模型测试需显式 env 开启，避免无权重时静默通过）。
  - `tests/test_generation_server.py`：stdins/stdlib 输入/输出边界、快照核验失败、错误不泄露内容；不加载模型。
  - `tests/test_model_contract.py`：需 `Q5_RUN_MODEL_TESTS=1` 且权重就绪，真实加载后校验确定性、非空、指纹、延迟字段。
  - `evaluation/dataset.json`：固定 30 组正式任务（10 dev / 20 test，互不重叠），每组由冻结 Q3/Q4 固定评估任务的第一查询证据派生，证据文本来自 Q3 固定数据集；记录两种检索模式（`lexical_baseline` / `hybrid`）的选中证据列表，目标区块类型覆盖 `heading` / `text` / `image`（dev 4/3/3，test 7/7/6）；每组含任务说明、修改要求、原始区块、可核对关键词。
  - `evaluate_q5.py`：开发集用于调 prompt/解码；测试集冻结，仅 `--final-acceptance` 一次；六配置矩阵 = 1 个冻结本地模型 × 2 检索模式 × 3 目标区块类型；每任务每模式 1 次生成，共 60 次；通过真实本地 `/generate` HTTP、复用后端 client/prompt/parse，记录每任务输出、schema 通过、必须关键词覆盖、禁用词、改动幅度、延迟/token/失败；结果 JSON 写入 `scripts/generation-pilot/results/` 并同步台账。**不据小样本宣称效果**；人工不评质量，仅报告自动检查结果与配置差异。
- 预算：本地模型无外部费用；正式评估 60 次调用，开发调参记录实际次数，总量远低于原规划 1680 次生成协议预算。

## 6. 测试先行清单（实现前先写失败测试）

后端（真实 PostgreSQL）：
1. 路由/provider 权限：创作者 owner/admin/assignee member 成功；viewer/非 assignee member 403；品牌/平台 404/403；终止/归档/只读任务 409。
2. `request_id` 重放幂等（同 payload 返回同一提案且模型只调用一次）；异 payload 409；pending 冲突；模型失败重放不重复调用。
3. 版本漂移（version/task_version/project_version/source_version）409；来源指纹/共享撤销并发变化 409；图像引用未授权 409。
4. 证据组装：假模型服务检查收到 prompt 含授权证据；构造未共享商品/撤销 shared 后请求不含未授权文本；浏览器无证据字段。
5. 输出校验：改 id、改 type、图片换 kind/media_id、额外字段、非 JSON、超长/非法字段均拒绝并返回 `page_generation_invalid_output`；不写草稿/版本。
6. 模型超时/宕机 → 结构化 503 错误，页面详情/草稿不变；配额（limit=1）超限 429，失败尝试不占额度；模型只调用一次。
7. 客户端设置 loopback/指纹/代理/重定向/超时/坏响应；迁移空表往返、非空 downgrade 拒绝；审计与 evidence_meta 无正文/无原始 token；并发生成仅一次模型调用（若并发同 request_id，由唯一约束/锁处理）。
8. 同链真实页面（Playwright + 隔离真实 API）：生成→预览→取消（页面状态零变化）→重新生成→采用到本地草稿→保存草稿确认→保存版本确认→正式提交确认；viewer/品牌无入口；失败保留人工稿可保存。

前端：
- provider 纯函数/错误映射单元测试；J 协议既有取消/超时/漂移/采用测试保持通过；panel 只在可编辑创作者显示入口；真实 API 页面测试。

## 7. 验收与记录

- Q5 结束跑：Q5 专项后端测试、Q1–Q4 相关回归（`test_task_evidence_hybrid.py`、`test_detail_pages.py` 等）、前端单测、E2E `block-generation-ui`/`detail-page` 同链回归；更新 `docs/verification.md`、`docs/功能说明.md`、合同、验收台账。
- 独立复核（Workflow 多维度+对抗验证）后修复发现，再决定 Q5 记录状态；Q6/Q7 继续按路线图推进。
- 角色计数保持 品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）；Q5 完成不改变 Q 整体或角色计数。
