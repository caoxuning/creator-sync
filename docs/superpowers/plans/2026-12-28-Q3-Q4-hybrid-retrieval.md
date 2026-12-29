# Q3–Q4 向量索引、混合检索、证据选择与近重复控制实施计划（2026-12-28）

状态：**Q3/Q4 已实施并完成本包验收（2026-12-28）**；冻结测试集只在最终验收运行一次，原始结果 `scripts/embedding-pilot/results/q3-q4-eval-test.json`，台账 `docs/acceptance/2026-12-28-Q3-Q4-hybrid-retrieval-ledger.md`。本包独立评审不等同 Q7 全量独立复核；本条记录时 Q5 局部生成适配、Q6 生命周期与 Q7 收口尚未开始（后续状态见 Q7 台账与 Q 规格），不把 Q 整体标记完成。

设计依据：`docs/superpowers/specs/2026-12-23-Q-rag-implementation-design.md` 的 Q3、Q4 部分，以及 Q1（`docs/superpowers/specs/2026-11-10-task-evidence-design.md`）已确认的授权、双读校验、零写入检索契约。

## 范围与边界

- Q3：新增 `evidence_embedding` 表与 Alembic 迁移；由已有独立 Worker 通过本地回环嵌入服务构建任务资料向量；GET 检索按词项 + 向量线性融合返回 `hybrid`；模型服务不可用、索引未就绪、来源更新时显式降级 `lexical_baseline` 并标注原因，不静默失败。
- Q4：任务检索结果在授权候选集内做预算/条数约束下的要求覆盖选择、同摘要或高相似向量近重复合并展示（不改变授权与指纹校验），来源更新给出明确提示。
- 不在本批：Q5 真实 BlockGenerationProvider、Q6 生命周期/清理、Q7 最终评审；不接外部生成/嵌入 API，不把 torch/transformers 安装进业务 `.venv`。
- 既有 Q1 `tokens` 函数及 `MAX_TEXT` / `TEXT_OVERLAP` / `MAX_CANDIDATES` / `MAX_TITLE` 常量保留，供 `scripts/embedding-pilot/tests/test_lexical_baseline.py` 对拍。

## 接口契约（OpenAPI 同步）

`GET /api/v1/workspaces/{workspace_id}/production/projects/{project_id}/tasks/{task_id}/page/evidence`

查询参数在 Q1 基础上新增：
- `mode`: `hybrid`（默认）或 `lexical_baseline`。
- `token_budget`: 整数，默认 `64000`，范围 `500..100000`。

响应 `TaskEvidence` 保留 Q1 字段，新增：
- `mode`: 实际使用的模式，`hybrid` 或 `lexical_baseline`。
- `requested_mode`: 请求模式。
- `fallback_reason`: `embedding_unavailable` | `index_unavailable` | `source_updated` | `null`。
- `duplicates_merged`: 本次近重复合并掉的条数。
- `token_budget`: 生效的预算值。
- `used_tokens`: 选中条目的估算 token 总数。

`EvidenceItem` 保留 Q1 字段，新增：
- `lexical_score`: 0..1 词项得分；`vector_score`: 原始余弦相似度或 `null`。
- `estimated_tokens`: 该条估算 token 数。
- `selection_reason`: `baseline` | `requirement_coverage` | `relevance`。
- `merged_ids`: 被并入该主条目的其他证据 id 列表。
- `duplicate_count`: 被合并的条数（等于 `len(merged_ids)`）。

约束保持不变：`q` 最长 200，`limit` 1..30（默认 12），`total` 不超过候选上限 128，接口零业务写入（`run_index_build` 独立调用除外），`Cache-Control: private, no-store`，来源变化仍 409 `evidence_source_conflict`。

## 数据库与 Worker

- `evidence_embedding`（复合键唯一，避免重复构建）：
  - `id UUID PK`、`workspace_id`（创作者工作区）、`project_id`、`evidence_id`、`kind`（`text`/`image`）、`source_version`、`media_id`、`media_kind`（`shared`/`upload`）、`content_sha256`、`model_fingerprint`、`vector REAL[2048]`、`vector_dimension` 默认 2048、`created_at`。
  - 唯一键 `(workspace_id, project_id, evidence_id, source_version, content_sha256, model_fingerprint)`；查询索引 `(workspace_id, project_id, source_version, model_fingerprint)`。
  - CHECK：来源版本 > 0、摘要/指纹 64 位、向量维度 2048 且 `cardinality(vector)=2048`、文本行不带媒体字段、图像行必须带 `media_id` 与合法 `media_kind`。
  - 迁移为可逆 additive 迁移；非空时 downgrade 拒绝删除，避免静默丢向量。
- 读时校验：按当前授权候选的 `evidence_id` 取同项目、同模型指纹的索引行；文本必须 `content_sha256 == sha256(text)`，图像必须匹配 `media_id`/`media_kind`；必须覆盖全部当前文本与图像候选才作为有效混合索引。旧 `source_version` 行存在而当前版本不匹配时降级原因 `source_updated`；缺失当前索引为 `index_unavailable`。
- 模型服务不可用（未配置/连接失败/超时/响应不合法/指纹不一致）降级 `embedding_unavailable`。
- Worker 任务 `bcp.evidence.index`（队列 `bcp.maintenance`）：
  - 入参 `workspace_id`、`project_id`、`task_id`；无业务用户身份，内部读取确认合作/项目/任务并按 Q1 相同 allowlist 生成候选。
  - 文本按 `text` 编码、共享/上传图片读取存储字节按 `image` 编码；向量化前逐项校验模型指纹、2048 维、数值有限、范数误差容限（BF16）。
  - 全量成功后在单事务内写入，使用 `ON CONFLICT DO NOTHING` 保证幂等；任一失败整批回滚，不留半成品。
  - GET 仅在 `worker_enabled=true` 时 best-effort 入队，不阻塞也不抛错；测试环境不触发 Redis。
- 本地嵌入服务 `scripts/embedding-pilot/embedding_server.py`（Q2 独立 venv）：仅监听 `127.0.0.1`，启动校验 18 文件快照，加载冻结 `Qwen/Qwen3-VL-Embedding-2B`、显式 BF16/MPS（可配置 CPU 回落），提供 `GET /health`、`POST /embed`（文本或 base64 图片），返回 `model_fingerprint` 与向量；限制请求体/文本/图片大小，单线程锁串行推理，不记录原始内容或文件名。
- 业务 API 侧 `evidence_embedding_client.py` 仅用标准库 HTTP，配置项：`evidence_embedding_url`（默认空）、`evidence_embedding_fingerprint`（默认 Q2 指纹 `368addcb833b29db7c58aa787c300033dfb5627fcbd972a21941091b8ce255d5`）、`evidence_hybrid_lexical_weight`（0.5）、`evidence_hybrid_vector_weight`（0.5）、`evidence_vector_min_similarity`（0.25）、`evidence_near_duplicate_similarity`（0.97）、`evidence_query_timeout_seconds`（5）、`evidence_index_timeout_seconds`（120）。校验权重非负且和 > 0、仅允许回环地址（生产环境禁止未配置/非回环）、阈值范围。

## Q4 检索质量层

- 融合：`score = lw * lexical + vw * max(0, raw_cosine)`；混合模式纳入 `lexical > 0` 或 `raw_cosine >= evidence_vector_min_similarity` 的条目；词项模式只纳入 `lexical > 0`。排序键 `(-score, -lexical, -(vector or -2), id)` 确定性排序。
- 去重：在授权候选集内、排序后贪心合并；文本同 `sha256(text)`、图像同索引 `content_sha256`、或双方向量余弦 `>= evidence_near_duplicate_similarity` 时并入先出现的主条目，仅记录 `merged_ids`，不改变授权、不跳过各媒体授权校验。降级模式没有图像摘要时不合并图像。
- 选择：估算 token 规则（CJK 每字 1；ASCII 字母数字连续串每 4 字符 1；至少 1）。非空查询先按贪心最大新增要求 token 覆盖选条，覆盖为 0 时按排序分数补足，受 `limit` 与 `token_budget` 约束；条目要么整条选中、要么跳过，不截断文本。要求 token 来自任务标题、任务规格和已确认共享简报 requirements。空查询保持 Q1 的按 id 稳定顺序，`selection_reason=baseline`，仍受预算约束。
- 来源更新提示：响应 `fallback_reason=source_updated`；前端提示“来源已更新”并保留刷新详情页动作，旧版本/迟到响应防护不变。

## 前端

- `reader.ts` 严格解析新增字段与枚举，拒绝超限/非法值并剥离未知字段；`evidencePath` 保持既有 `q`、`limit` 参数（默认混合模式由后端执行，兼容原 URL 断言）。
- `panel.tsx`：实际模式说明（`hybrid` 显示“混合检索：文字与图像语义向量”，降级保持“文字与文件名检索”）；降级提示区显示 `fallback_reason` 中文说明，`source_updated` 明示“来源已更新”和刷新；显示近重复合并条数；保留键盘、折叠、拒绝清空与迟到响应防护。
- 更新合成 fixture、前端单测与 Playwright 合成 UI 测试，保持 390/1024 响应式与可访问性。

## 测试先行与验收

1. 纯单测：`evidence_selection`（预算、最长要求尾部、近重复仅展示、确定性排序）、嵌入客户端校验/超时/回环与指纹校验、嵌入服务脚本输入校验（Q2 venv 可选实跑）。
2. PostgreSQL 回归：新表迁移/约束/可逆；索引构建幂等与 Worker 失败整批回滚；跨工作区/项目/拒绝未授权媒体与共享撤销；来源更新旧向量排除并 409 或 `source_updated`；指纹不一致排除；模型服务不可用/索引未就绪降级原因；`mode=lexical_baseline` 显式切换；分页/条数与查询上限不变；预算裁剪与长文本尾部；近重复合并展示不绕过授权；来源更新显式状态。
3. 前端单测/类型检查/构建，Playwright 合成与真实隔离 API/浏览器用例（隔离测试准备命令可调用真实索引服务构建，Redis 不可用时不依赖 Worker 在线）。
4. 固定评估集：新增 `scripts/embedding-pilot/evaluation/`，含 10 个开发任务与 20 个验收任务（互不重叠，任务/资料/查询/期望覆盖均为固定语料与确定性真值）、评估脚本与结果 JSON。仅用开发集调参；验收集在最终验收阶段运行一次并记录原始词项/向量/融合分数、排序、选中理由与覆盖。文档如实记录限制。
5. 同步：`apps/api/openapi.json` / `apps/web/src/lib/generated-api.d.ts`、`docs/module-01-contract.md`、架构清单与生成文件、`docs/功能说明.md`（含 2026-12-28 变更记录）、`docs/verification.md`、项目中心目录与测试；最后做独立评审并修复发现。
