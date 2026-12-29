# Q3/Q4 向量索引、混合检索与证据选择台账（2026-12-28 执行）

状态：**Q3/Q4 已实施并完成本包验收（2026-12-28）**。本文件按 `docs/superpowers/specs/2026-12-23-Q-rag-implementation-design.md` 的 Q3/Q4 范围与 `docs/superpowers/plans/2026-12-28-Q3-Q4-hybrid-retrieval.md` 记录授权、实现、固定评估集、独立评审与验证证据。仅覆盖 Q3/Q4；Q5 局部生成适配、Q6 生命周期清理/观测与 Q7 全链回归、独立复核整改由后续台账记录（Q7 见 `docs/acceptance/2026-12-28-Q7-full-chain-review.md`；Q7 与 Q 整体完成已于 2026-12-29 按第十四轮 clean 闭合），不折算任何角色完成数。

## 一、用户授权与放行门槛

- 用户在 Q2 离线先导完成并了解下一步边界后明确回复「那继续q3-q4」，授权实施 Q3（向量索引与混合检索）与 Q4（证据选择与近重复控制）。本轮未新增外部模型/生成 API 调用，未安装系统级依赖，未修改业务 `.venv` 或 `apps/api/requirements.lock`；嵌入模型仅在 Q2 专用 venv `.runtime/q2-embedding-pilot/venv/` 中本机运行。
- G0 口径沿用 2026-12-24 第三次独立复核：**品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**；Q3/Q4 不增加角色、不授予平台管理员项目私有资料权、不改变 Q1 授权/候选/来源指纹规则。
- 业务数据库仅为 PostgreSQL；测试使用真实 PostgreSQL（`TEST_DATABASE_URL` 指向本地数据库），未使用 SQLite/内存假库代替集成结论。
- 写集：`apps/api` evidence 相关模型/配置/Worker/路由/服务/迁移/测试、`apps/web` task-evidence 组件/样式/读取器/测试、`scripts/embedding-pilot/` 回环服务与固定评测集/脚本/结果、OpenAPI/生成类型、`docs/module-01-contract.md` Q3/Q4 增补、架构生成文件、本台账、`docs/verification.md`、`docs/功能说明.md`、`docs/开发顺序与联调放行.md`、项目中心目录与测试。既有约 88 个与 Q2/Q3/Q4 无关的脏文件未纳入本轮改动。

## 二、实现摘要

- **持久索引**：新增 `EvidenceEmbedding` 模型与 Alembic 迁移 `0036_evidence_embeddings`（下接 `0035_market_creator_invitations`）；PostgreSQL 原生 `REAL[2048]` 存向量，包含 workspace/project 外键、`evidence_id`、`kind`（text/image）、`source_version`、媒体摘要、64 位内容/模型指纹、维度与行类型 CHECK、幂等唯一键与查询索引。迁移为 additive；downgrade 在表非空时拒绝并抛 `RuntimeError`，不静默删除向量。
- **独立 Worker 索引**：`bcp.evidence.index` 在 `bcp.maintenance` 队列执行，调用 `evidence_index.run_index_build`：按 Q1 相同 allowlist 重建候选，在事务外经回环嵌入服务分批编码（图片每批最多 8 张且原始字节合计不超过 45 MiB，避免超出服务 64 MiB 请求体上限），重验候选指纹/项目来源版本后单事务 `ON CONFLICT DO NOTHING` 写入；任一失败整批回滚不留半成品。Worker 任务与运行期接入 `worker_runtime.py`/`worker.py`。
- **读时校验与混合检索**：`GET .../page/evidence` 保持 Q1 路径与授权、128 候选上限、来源版本指纹与 `Cache-Control: private, no-store`，新增 `mode=hybrid|lexical_baseline`（默认 hybrid）、`token_budget=500..100000`（默认 64000）。仅对查询文本调用回环嵌入服务；按当前候选摘要/媒体/来源版本/模型指纹逐条校验索引行，只有全部当前候选存在有效当前索引才执行混合检索；旧来源版本行自动失效，永不返回旧/撤销/指纹不匹配的向量内容。服务未配置/不可达/超时/响应非法 → 显式降级 `embedding_unavailable`；当前索引缺失 → `index_unavailable`；旧来源索引存在但当前索引不匹配 → `source_updated`。模型 HTTP 调用返回后、包括降级分支在内，均在返回前重新鉴权并重算候选指纹与项目来源版本/快照，变化则 409 `evidence_source_conflict`。
- **嵌入客户端与配置**：`evidence_embedding_client.py` 仅用标准库 HTTP，只允许显式回环 URL（`127.0.0.1`/`localhost`/`[::1]`），禁用环境代理、拒绝 HTTP 重定向；限制文本/图片/批量总字节；校验模型指纹、2048 维、数量与有限值。`config.py` 校验权重非负且和大于 0、阈值范围，并要求生产环境必须配置回环嵌入服务。默认指纹 `368addcb833b29db7c58aa787c300033dfb5627fcbd972a21941091b8ce255d5`，词项/向量权重 0.5/0.5，最小纳入相似度 0.25，近重复阈值 0.97，查询超时 5s，索引超时 120s。
- **Q4 选择与近重复**：`evidence_selection.py` 实现确定性 token 估算（CJK 每字 1；ASCII 字母数字连续串每 4 字符 1；非空至少 1）、整条贪心要求覆盖选择（要求 token 来自任务标题/规格/已确认共享简报要求，覆盖为 0 时按排序分补足，受 `limit` 与 `token_budget` 约束，不截断长文本）；同文本摘要、同索引图片摘要或双方向量余弦 ≥ 0.97 的重复项仅在授权候选内合并展示并记录 `merged_ids`/`duplicate_count`，不合并授权、不绕过各媒体校验。空查询保持按 id 稳定顺序与 `baseline` 理由。
- **前端**：`task-evidence/reader.ts` 严格解析新字段/枚举、`total`/`duplicates_merged` 上限与组合、`used_tokens` 等于选中项估算和、真实 hybrid 条目必须有向量分、降级与模式一致性；`panel.tsx` 仅在实际响应到达后显示模式标签（hybrid「混合检索：文字与图像语义向量」/否则「文字与文件名检索」），显示降级原因（含 `source_updated`「来源已更新」及刷新指引）、条目合并数与响应顶层合并总数；保留折叠/清空、拒绝清空、身份/版本与迟到响应防护。
- **契约与文档**：`docs/module-01-contract.md` 增补 Q3/Q4 接口/数据库/Worker/前端约定；`apps/api/openapi.json` 与 `apps/web/src/lib/generated-api.d.ts` 同步；架构清单/生成文件已导出并检查；`docs/功能说明.md` 第 43 节与 2026-12-28 变更行、项目进度中心目录同步。

## 三、固定评估集与模型服务

- 数据集：`scripts/embedding-pilot/evaluation/dataset.json`，schema `q3-q4-eval-v1`，SHA-256 `bbcc5c4fdacffaa04210ee12872cb6d4d149e635fced0fd2ea5c5beb038e468e`。开发集 10 任务 / 50 篇资料 / 2 张图 / 20 条查询（exact 10、semantic 9、semantic-image 1）；冻结测试集 20 任务 / 100 篇资料 / 8 张图 / 40 条查询（exact 20、semantic 16、semantic-image 4）；合计 30 任务 / 150 篇资料（10 张图）/ 60 条查询，开发/测试任务不重叠。每个任务固定 `token_budget=500`、`limit=4`。
- 素材：全部为合成文字与 Q2 合成图，10 张图片均来自 `docs/design-review/demo-assets-pack/jpg-upload/`（Q2 台账第二节）：开发集 2 张（`demo-home-scene.jpg`、`demo-vase-clear-reference.jpg`），测试集 8 张（`demo-camp-kit-scene.jpg`、`demo-cup-saucer-scene.jpg`、`demo-desktop-kit-scene.jpg`、`demo-digital-banner.jpg`、`demo-headphone-reference.jpg`、`demo-home-banner.jpg`、`demo-keyboard-reference.jpg`、`demo-outdoor-banner.jpg`）。均为本机 ComfyUI 合成演示素材，不含真实客户上传、品牌私有文件或业务库数据。
- 脚本：`scripts/embedding-pilot/evaluate_q3_q4.py` 使用业务 `.venv` 中既有 Pydantic/SQLAlchemy，与被测分词/选择逻辑保持同一实现；冻结测试集必须带 `--split test --final-acceptance`，只在最终验收运行一次，结果不用于调参。原始 JSON 保存每个查询全部候选的词项分、原始余弦、融合分、词项/混合排序、合并数量、选中项与选择理由、要求 token 覆盖率、召回率与 MRR。
- 真实模型服务：Q2 冻结模型 revision `9f2f7e710d6d81056aa5c0a4f04764fec6bb7bda`，18 文件快照摘要 `35f092c9cae9e2a36919ba79dbf605e7764dce7069d78ca23d169a57e314c72c`，模型/预处理指纹 `368addcb833b29db7c58aa787c300033dfb5627fcbd972a21941091b8ce255d5`，维度 2048；本机 Apple M5 / macOS 26.7.3 arm64，实际设备 `mps`、dtype `bfloat16`；服务仅监听 `127.0.0.1:9311`，日志 `.runtime/q2-embedding-pilot/embedding-server.log`，未记录输入正文或文件名。

## 四、实测结果（真实冻结模型；原始值见结果 JSON）

- 开发集：`scripts/embedding-pilot/results/q3-q4-eval-dev.json`（`generated_at` 2026-12-28T03:45:35Z，169,962 字节，SHA-256 `452ec2511ad461c72f9209cfe41cadd0341add55ddcdfbc20413d32499eeb01c`）。
- 冻结测试集：`scripts/embedding-pilot/results/q3-q4-eval-test.json`（`generated_at` 2026-12-28T03:50:05Z，335,759 字节，SHA-256 `4e7efa773bf8fe750c14b85c33f80e858cd376f74afaa4aac29ed3522017e97d`），命令退出码 0，`frozen_test_split=true`，在代码冻结后的最终验收只执行一次。

| 指标 | 开发集 词项 | 开发集 混合 | 冻结测试集 词项 | 冻结测试集 混合 |
|---|---:|---:|---:|---:|
| `mean_recall_at_limit_raw` | 0.95 | 1.00 | 0.900 | 0.975 |
| `mean_recall_at_limit_deduped` | 0.95 | 1.00 | 0.900 | 0.975 |
| `mean_selected_recall` | 0.825 | 0.75 | 0.825 | 0.7875 |
| `mean_coverage_ratio` | 0.761197 | 0.772410 | 0.756364 | 0.769261 |
| `mean_mrr_raw` | 0.95 | 0.766667 | 0.900 | 0.779167 |
| `top1_hits` | 19/20 | 11/20 | 36/40 | 24/40 |
| `duplicates_merged_total` | 0 | 0 | 0 | 0 |
| 图像语义查询 raw recall（条数/混合） | 0（1 条） | 1.00（1 条） | 0（4 条） | 0.75（4 条） |
| 精确/语义查询 raw recall（混合） | — | 1.00 / 1.00 | — | 1.00 / 1.00 |

- 开发集混合 `hybrid_selected_better_tasks=1`；冻结测试集 `hybrid_selected_better_tasks=4`；测试集语义查询 `selected_recall` 词项 0.8125 → 混合 0.5625，语义图像查询 `selected_recall` 词项 0 → 混合 0.625。
- 如实结论：在本合成固定集上，混合检索提高了原始召回与要求 token 覆盖率（尤其图像语义查询），但 0.5/0.5 线性融合与覆盖优先选择使 MRR 与 `mean_selected_recall` 低于词项基线（测试集图像语义 raw recall 为 0.75 而非 1.0）；该取舍需按真实场景继续调权与评估，不能据小样本宣称整体效果更好。合成测试集未触发近重复合并（合并总数 0），近重复/合并授权边界由单元与 PostgreSQL 回归覆盖。
- 限制：小型合成固定集，不是真实客户素材、OCR、人工大规模标注或统计置信结论；未测生产并发/延迟分布；未引入 ANN 索引，当前在最多 128 条候选上做精确余弦与 Python 选择。

## 五、独立评审与修复

- 2026-12-28 对 Q3/Q4 增量运行独立只读对抗评审工作流（任务 `wvbbmiylx` / run `wf_80b45b88-0ef`，3 个审查维度 + 15 个逐条对抗复核）：**15 条发现，14 条 CONFIRMED、1 条 PLAUSIBLE**，全部已修复并补回归；该评审覆盖本包增量质量问题，**不等同于 Q7 全量独立复核**（后续 Q5—Q7 与多轮独立复核见 Q7 台账）。
- 已修重点（每条均有对应回归）：嵌入模型 HTTP 等待后的全部降级分支缺少最终鉴权/来源指纹核验 → 统一在三个后置退出前执行 `final_fence()`；客户端会走环境代理并跟随重定向 → 禁用代理、拒绝重定向；生产环境未配置嵌入服务仍可启动 → `safe_production` 拒绝；单张/批量请求体与服务 64 MiB 上限不一致 → 45 MiB 原始字节合计上限与按字节分批；评估 `top1_hits` 误受 recall 门槛影响 → 按原始排序首位是否命中统计；开发集选择测试过滤 `lexical_score > 0` 与生产不一致 → 对齐并据实重设阈值；近重复向量合并在缺主导向量/维度不同时未拒绝 → 补双侧向量与长度检查；前端解析未限制总数/合并数组合及模式组合、hybrid 条目可为空向量分 → 严格校验并保留空查询合法基线例外；实际响应未到就显示模式标签、响应顶层合并数不可见 → 仅从实际响应显示并补顶层合并数；补非空表 downgrade 拒绝、超时/代理/重定向/批量上限测试与 e2e fake 服务 `finally` 清理。
- 其他验证：非空表 downgrade 抛 `RuntimeError` 且保留数据，删除后可往返；超时/代理/重定向/批量上限/缺服务配置测试通过；并发共享撤销在成功与降级分支均 409；Worker 失败无半成品行；真实临时 PG 与 Playwright 真实页面检索/混合溯源路径通过。

## 六、测试与验证证据

- 后端专项（真实 PostgreSQL）：`test_evidence_selection.py`（8 项，含固定开发集覆盖断言）、`test_evidence_embedding_client.py`（13 项，含 7 种非法响应参数化、超时、代理/重定向、健康指纹、生产配置、批量上限）、`test_task_evidence_hybrid.py`（19 项含参数化，覆盖幂等混合、显式降级、来源/摘要/指纹失效、共享撤销并发 409、Worker 原子失败、近重复仅展示、预算长尾、参数上限、表约束与迁移、入队载荷），以上专项先单独通过；代码冻结后完整后端 `pytest`（真实 PostgreSQL）最终 **1902 通过、0 失败、3 跳过（32 分 46 秒；跳过为宿主可丢弃 PG 二进制不可用与 2 项 Windows junction 专用测试）**。前端/端到端结果见 `docs/verification.md` 的 2026-12-28 节。
- 前端：`cd apps/web && npm test` → **453 项，439 通过、0 失败、14 环境跳过**；`npm run typecheck` 通过；项目中心目录与 `tests/project-center-server.test.mjs` 同步（台账创建后重跑记录见 `docs/verification.md`）。
- 真实浏览器/隔离栈：`tests/e2e/task-evidence-ui.spec.ts` 合成 UI 4 项（含实际响应前不显示模式标签、顶层合并数可见）；`tests/e2e/task-evidence.spec.ts` 假服务 2 项与真实 9311 服务 1 项（真实混合索引构建与页面溯源标签），最终重跑结果见 `docs/verification.md`。
- 架构：`export_architecture.py` 与 `check-architecture.mjs` 检查通过并按流程记录门禁（最终重签见 `docs/verification.md`）；`docs/module-01-contract.md`、OpenAPI 与生成类型已同步。

## 七、限制与后续

- **本包验收时后续未开始**：Q5 局部生成适配、Q6 生命周期清理/观测与 Q7 全链复核当时尚未开始；后续实现与验证见 Q5、Q6 与 Q7 台账（Q7 与 Q 整体完成已于 2026-12-29 按第十四轮 clean 闭合）。
- 本机回环嵌入服务需手动启动且模型权重/专用 venv 不在仓库；生产启动时必须配置显式回环 URL，未做远程模型服务、跨机部署或容器编排。
- 本机 macOS/mps/bfloat16 单机测试；未测 CPU/CUDA/FP32/量化、多并发压力、延迟 SLA 或不同 batch 容量；未接外部 API。
- 无 OCR、无 ANN、无公开市场/全站语义搜索；平台管理员公共授权与 X-04 发布基建仍未放行。
- 本条记录时 Q2—Q4 改动未提交、未推送；后续 Q2 与 Q3/Q4 已提交在 `ee94aca` 并存在于 `origin/feat/module-01`，当前 Q5/Q6/Q7 工作树改动未提交、未推送；不将本地通过写成远端 CI 或部署完成。
