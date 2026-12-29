# Q6 状态维护、索引清理与运行观测台账（2026-12-28 执行）

状态：**Q6 已实施并完成本包验收（2026-12-28）**。本文件按 `docs/superpowers/specs/2026-12-23-Q-rag-implementation-design.md` 的 Q6 段记录生命周期收口、过期向量物理清理与脱敏运行观测的实现和验证。仅覆盖 Q6；后续 Q7 全链回归、独立对抗复核整改与确认复核见 `docs/acceptance/2026-12-28-Q7-full-chain-review.md`，Q 整体完成判定以该 Q7 台账为准（Q7 与 Q 整体完成已闭合），不折算任何角色完成数。

## 一、授权与边界

- 用户 `继续往后推进吧，一直推进就行先不用我人工的意见` 作为继续 Q 路线图的授权；沿用 Q5 边界，不接入任何外部生成/嵌入 API、不安装系统级依赖、不修改生产部署配置。
- 治理与隐私边界：终止合作后的检索关闭、归档项目只读、过期向量清理只删旧来源版本、运行观测仅聚合计数与耗时/token，不记录或展示正文、提示词、模型输出、请求载荷、证据元数据或密钥明文；不增加费用推算或外部 API 调用记录。
- 固定角色计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**；业务库仅 PostgreSQL，测试使用真实 PostgreSQL。

## 二、实现摘要

- **生命周期收口**：`services/task_evidence.py` 增加 `_assert_open()`；Q6 初验时在首次授权上下文后和混合模型调用的 `final_fence()` 重新鉴权后检查 `cooperation_terminations`，Q7 复核后首次授权/来源指纹预检（在所有路径选择前执行，非 `final_fence()`）之后，所有返回路径（空查询、显式词项、嵌入不可用降级、索引/来源降级、混合成功）在选择后返回前均调用 `final_fence()` 重新鉴权、重建候选指纹并检查终止状态；其中嵌入不可用降级与索引/来源降级分支还在选择前额外调用一次 `final_fence()`；已终止合作调用 `GET .../page/evidence` 返回 `403 cooperation_terminated`，不再返回任何资料内容。归档项目、已完成收尾或品牌归档仍保留原有只读详情页与证据读取（仍受当前成员与确认合作关系约束，不扩大授权）；生成入口继续由既有写上下文返回 `409 project_locked`/`cooperation_terminated`/`task_locked`，不创建生成行。共享资料撤销仍由 Q3/Q5 的读时校验与前后围栏排除旧内容。`components/detail-page/request.ts` 对 `cooperation_terminated` 返回明确中文关闭提示，任务资料面板在重新检索被拒时清空旧结果。
- **过期向量物理清理**：新增 `services/evidence_cleanup.py` 与 Worker 任务 `bcp.evidence.cleanup`，注册到 `bcp.maintenance` 队列并按 `cleanup_interval` 周期调度（与既有文件清理同队列、同等默认 100 条上限与 `limit=1..100` 校验）。清理仅选择 `EvidenceEmbedding.source_version < BrandProject.source_version` 的过期行，按创建时间/ID 有界排序并使用 `FOR UPDATE SKIP LOCKED` 锁定后删除；当前来源版本行永不匹配。任务最多重试 3 次，失败以固定安全错误码 `evidence_cleanup_unavailable` 重试，不携带原始异常文字。
- **运行观测与迁移**：新增迁移 `0038_evidence_index_runs`（下接 `0037_page_block_generations`）与 `evidence_index_runs` 表：只保存 workspace/project/task 引用、`status`（`succeeded|failed`）、安全失败码（`evidence_index_not_found|evidence_index_unavailable`）、`latency_ms` 与候选数 `candidates`，不保存资料正文、文件名、向量、提示词或错误原文；空表可降级往返，非空 downgrade 拒绝并保留记录。`services/evidence_index.py` 在每次索引运行成功/失败时记录一条观测行（记录自身失败只记安全警告，不改变索引结果）。`GET /api/v1/platform/operations/usage` 的 `PlatformUsage` 新增 `ai.embedding`（`runs/succeeded/failed/total_latency_ms`）与 `ai.generation`（`requests/succeeded/failed/pending/total_latency_ms/prompt_tokens/completion_tokens`），由单次聚合查询从 `evidence_index_runs` 与 `page_block_generations` 汇总，不选择提案、请求摘要、指令或证据元数据列；既有用户/工作区/展示条目/文件登记用量保持不变。
- **前端观测与契约**：`platform-operations/domain.ts` 严格校验新增 `ai` 结构与分项和一致性；`page.tsx` 在“平台用量”展示资料向量索引与局部内容生成的运行次数、失败率、平均耗时、排队/进行中与输入输出 token（失败率按已结束任务计算，等待中不计入），并注明不含正文/提示词/模型输出/密钥且不计费。`docs/module-01-contract.md` 增补 Q6 契约，`apps/api/openapi.json` 与 `apps/web/src/lib/generated-api.d.ts` 重新生成。

## 三、验证证据

- 新增真实 PostgreSQL 回归 `apps/api/tests/test_q6_lifecycle.py`（Q6 初验 5 项；Q7 首轮复核增补并发终止围栏参数化与 Worker 安全错误码/日志脱敏，首轮确认复核再补 `embedding_fallback` 路径选择后围栏，共 **10 passed**）：终止后证据 403、归档项目只读证据仍可读但生成 409、清理有界且只删除旧来源版本/保留当前版本、清理 Worker 契约与安全重试、索引成功/失败与生成成功/失败进入运行观测且查询不读取私有列/响应不含正文、0038 非空降级保护与空表往返、并发终止后 `empty/lexical/embedding_fallback/hybrid` 各分支不返回证据、Q6 错误码保留且未知异常脱敏。Q7 合并后端复跑 292 passed，见 Q7 台账。
- 后端关联套件合并回归（真实 PostgreSQL，`test_q6_lifecycle.py`、`test_platform_operations.py`、`test_task_evidence.py`、`test_task_evidence_hybrid.py`、`test_detail_pages.py`、`test_page_block_generation.py`、`test_worker.py`）：Q6 包验收时 **150 passed**（2 条既有警告：Starlette httpx 弃用与 `test_detail_pages` 的 Pydantic alias 提示）；Q7 全链复核扩为 **292 passed**（见 Q7 台账），其中 `test_platform_operations.py` 已更新对新增 `ai` 安全字段结构的断言。
- 前端：`npm run test --workspace apps/web` → **467 项，453 通过、0 失败、14 环境跳过**；`npm run typecheck --workspace apps/web` 通过；新增/既有定向单测覆盖 AI 用量解析、终止关闭提示与项目中心目录。
- 真实页面隔离栈（隔离 PostgreSQL/API 与 Web）：`tests/e2e/platform-operations.spec.ts` **1 passed**（验证 AI 运行观测区域可见、用量 JSON 新结构、撤销管理员后清空与宽窄视口无横向溢出）；`tests/e2e/page-block-generation.spec.ts` **4 passed**（Q6 改动后 Q5 生成链回归）。
- 数据与架构：本地开发库 Alembic 从 `0035_market_creator_invitations` 升级到 `0038_evidence_index_runs (head)`；Q7 复核修正后重新导出架构为 API 操作 **290** / 业务操作 **288** / 字段 **970** / 外键 **242** / 页面 **50** / 表 **86**（features 78/domains 9/journeys 6，77 implemented/1 partial/0 planned），`export_architecture.py --check` 退出 0、`node scripts/check-architecture.mjs` errors []（Q7 复核阶段 sourceHash `65910a9cc4d1c7d5fb6ab0307d315e7c7f43192797f7b75942ff4b83434beb66`，第二轮整改后 pending 状态重签 sourceHash `c152e4ec1e86140645c658efd318f761eb7085b885e4f75d7bd4470ed6901bf2`，第三轮整改后最终 pending 状态重签 sourceHash `e7186bf83da38c6ee63e6175a8588fbf6b6a86172cff92950be93c69c01d9593`，第四轮整改后 pending 重签 sourceHash `a3aa5e22124e0c7856d052a2dfc3e41a9562c979681e1a435daa55c5922334a9`，第五轮整改后 pending 重签 sourceHash `dd12b5870cb6f5e51eaa9aa53c448653c7f58557f9dfcc5c07670127ee833363`，第六轮整改后 pending 重签 sourceHash `1ae4c33f818810a1d2acad0e91cda43c7c61830c09963017ba2b73d96d99a919`，第七轮整改后 pending 重签 sourceHash `71184401ad0e98e59b5bdaee8e009e5bcba91355b430dc62ae6d13ec99be0205`，第八轮整改后 pending 重签 sourceHash `75541f0021e166467e144f1b8715f0e59dd8e50dcf1badcef3f649e63407c54e`，第九轮整改后 pending 重签 sourceHash `7ada00d1589a4075589ffb4eb700c410ac9a9bce73d75c8eb418f066202610ab`，第十轮整改后 pending 重签 sourceHash `2800477e6d44b556269c96be9923a3bc7d7f4e3531f6240e95ae7f5242815df5`，第十一轮整改后 pending 重签 sourceHash `732ac40d80f6c2394e88cc229479dc1310d786ca23c01090ed30cadfccb49050`，第十二轮整改后 pending 重签 sourceHash `56cdbdcd8c8f741672e2e97b37fd70bbf0f1ba3ff5303f8bf828ab00be22041e`，第十三轮整改后 pending 重签 sourceHash `59512467f03d5713d28522c7dfa9fe0806bdf950119d264605d5e32d8ac4d5e4`，第十四轮最终闭合工作树重导出并重签 sourceHash `521616c3245dc147b5a616e288b89be63bf8b51aa730a9841a6b88ae8704ecff`（见 Q7 台账与 `docs/verification.md`）。

## 四、限制与后续

- **Q7 后续**：Q1 + Q2/Q3/Q4/Q5/Q6 全链合并独立复核与确认复核见 Q7 台账；Q7 与 Q 整体完成已按第十四轮 clean 闭合（2026-12-29）。
- 生命周期按当前产品边界处理已终止合作的检索关闭与归档只读；不新增双边来源修订、历史证据导出或终止后恢复。清理只处理过期 `source_version`，不清理撤销共享但来源版本未变化的旧向量（仍靠读时校验失效），也没有历史完成记录或仪表盘趋势。
- 运行观测只覆盖已写入台账的本地索引运行与 Q5 局部生成；样本很小，不能推算长期容量、SLA、GPU 预算或费用，也不包含外部 API 调用。
- 本机嵌入/生成服务仍需手动启动；本地长期运行的 API 进程（8000）在 Q6 期间未重启加载新路由/schema，隔离真实栈与测试已用当前源码验证。相关代码、迁移、测试与文档均**未提交、未推送**。
