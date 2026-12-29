# Q5 局部生成适配层台账（2026-12-28 执行）

状态：**Q5 已实施并完成本包验收（2026-12-28）**。本文件按 `docs/superpowers/specs/2026-12-23-Q-rag-implementation-design.md` 的 Q5 段、`docs/superpowers/specs/2026-12-28-Q5-page-block-generation-design.md` 与 `docs/superpowers/plans/2026-12-28-Q5-page-block-generation.md` 记录授权、实现、真实模型与固定集评估、独立评审整改及验证证据。仅覆盖 Q5；Q6 生命周期清理/观测与 Q7 全链回归、独立复核整改由后续台账记录（Q7 见 `docs/acceptance/2026-12-28-Q7-full-chain-review.md`，首轮对抗与首轮确认问题已整改、第二轮确认复核 13 条原始发现（9 个唯一问题）已整改，第三轮独立确认复核 11 条原始发现（3 个唯一问题）已整改，第四轮独立确认复核 16 条原始发现（11 个唯一问题）已整改，第五轮独立确认复核 5 条原始发现（4 条确认问题已整改、1 条驳回）已整改，第六轮独立确认复核 3 条确认发现（2 个唯一缺陷：两客户端截断 Content-Length 未校验）已整改，第七轮独立确认复核返回 5 条原始发现（对抗核验另新增 2 条同源重复确认，共 7 条确认发现、4 个唯一缺陷）已整改，第八轮独立确认复核返回 4 条原始发现（对抗核验另新增 3 条确认发现，共 7 条确认发现、6 个唯一缺陷：页面生成慢速响应体到期超时误分类、区块生成 block_id 不一致检查先于授权与生命周期、类型检查日志为空、嵌入离线测试日志过期、生成离线测试日志过期、无关 accepted-library 截图被误改）已整改，第九轮独立确认复核返回 4 条原始发现（对抗核验另新增 2 条同源重复确认，共 6 条确认发现、4 个唯一缺陷：说明书第六轮客户端计数误写、项目中心两个 E2E spec 角色计数与旧文案陈旧、项目中心仪表盘旧角色计数与“非角色完成”文案）已整改，第十轮独立确认复核返回 2 条确认发现（2 个唯一缺陷：说明书顶部现状摘要遗漏第九轮整改、项目中心仪表盘 gate 标题仍写联调验收（RAG暂停））已整改，第十一轮独立确认复核返回 2 条原始发现（对抗核验另新增 1 条同源重复确认，共 3 条确认发现、2 个唯一缺陷：说明书宏观规划行旧轮次状态（仍把第十轮列为待确认、主线仅写到第八轮）、Q7 台账第十轮整改行引述项目中心仪表盘 gate 标题插入编辑性短语与代码不一致）已整改，第十二轮独立确认复核 5 个确认维度均 clean、对抗核验新增 1 条确认发现（1 个唯一 low 缺陷：Q7 台账第 12、13 节记录了仓库源码与日志中不存在的更早 gate 标题阶段，与第十轮记录的“第十一轮待执行”及时间线不一致）已整改，第十三轮独立确认复核 3 个确认维度返回 3 条同源确认发现（1 个唯一 low 缺陷：验证记录第 12 行架构重导出轮次仍写第十一轮，应为第十二轮；code-tests、catalog-tests clean，对抗核验无新增发现）已整改，第十四轮独立确认复核 clean（5 个确认维度均 0 条原始发现，对抗核验 0 条新增发现，0 条确认发现），Q7 全链回归与独立确认复核闭合完成（2026-12-29）），不折算任何角色完成数。

## 一、用户授权与边界

- 用户在「继续往后推进吧，一直推进就行先不用我人工的意见」中要求按路线图持续自主推进。本轮将该指示理解为继续 Q 路线图的授权：实施 Q5 局部生成适配，并允许按 Q5 设计在**仓库 `.runtime/` 内**下载已冻结的本机模型、创建专用模型 venv（不安装系统级依赖、不改业务 `.venv`/锁文件）。未因此接入任何外部生成 API、云服务、付费服务或公网模型；模型权重与专用 venv 位于 gitignored `.runtime/q5-generation-pilot/`，不入库、不作为部署产物。
- 证据只由后端 `task_evidence.get()` 按当前 Q3/Q4 授权候选集组装，浏览器不能提交或伪造证据；生成只产生替换区块提案，采用到本地草稿、保存草稿、保存版本和正式提交仍需人工逐次确认，不改变 J 协议“提案不直接写入草稿/版本/正式提交”的边界；为幂等重放与审计仅保存经校验的替换提案，不保存原始指令、原始区块/证据正文或模型原始文本。
- 固定角色计数保持 **品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）**；不新增角色、不授予平台管理员私有资料权、不改变既有品牌/创作者授权与项目私有性。
- 业务数据库仅使用 PostgreSQL；后端集成测试使用真实 PostgreSQL（`TEST_DATABASE_URL` 指向本地数据库），未以 SQLite/内存假库代替。

## 二、冻结模型与本机服务

- 模型：**Qwen2.5-1.5B-Instruct**，来源 `https://modelscope.cn/models/Qwen/Qwen2.5-1.5B-Instruct`，许可 Apache-2.0，架构 `Qwen2ForCausalLM`，上下文 32768，主要权重修订 `a3c2dc17129625b1e51caf21ab486d32d1f12982`。
- 权重与快照：`model.safetensors` 3,087,467,144 bytes，SHA-256 `dd924a11b4c220f385b51ffa522daea7c9f3d850e31b162bb5661df483c6d3ee`；`scripts/generation-pilot/model-snapshot.json` 冻结 11 个文件，快照文件 SHA-256 `1a862095942ec69eb00f181107fa90fa3a0ddf65c276d077a3e242b30788c1bc`，下载日志 `.runtime/q5-generation-pilot/download.log`（摘要校验通过）。`run_generation.py` 快照校验 11 文件共 3,098,973,449 bytes 通过。
- 专用环境：`.runtime/q5-generation-pilot/venv`（Python 3.12.16、torch 2.8.0、transformers 4.57.1），独立于业务 `.venv` 与 Q2 嵌入环境；权重位于 `.runtime/q5-generation-pilot/model`。
- 本机服务：`scripts/generation-pilot/generation_server.py` 仅监听 `127.0.0.1:9312`，启动前逐文件验证快照；实际设备 `mps`、dtype `float16`，`/health` 指纹与 `dd924a11…c6d3ee` 一致。协议 `/health` 与 `/generate`（请求只允许 `messages`、`max_new_tokens`；串行 greedy 推理；不记录/持久化内容）。初始服务完成模型契约测试与评估后，按独立复核整改加固了请求校验、Host/Origin/Content-Type 检查、请求超时与有界队列，并已停止旧进程后以同一 9312 端口重启；重启后经业务侧 `GenerationClient` 实测 `/health` 与一次短生成成功（`finish_reason=stop`，`prompt_tokens=25`，`completion_tokens=10`）。服务当前仅在本机开发环境手动运行，不属于生产启动链。

## 三、实现摘要

- **后端接口与数据**：新增 `POST /api/v1/workspaces/{workspace_id}/production/projects/{project_id}/tasks/{task_id}/page/blocks/{block_id}/generate`（`BlockGenerationInput` / `BlockGenerationOut`），仅创作者工作区具有写权限的 `owner`/`admin`/被指派 `member` 可调用，品牌工作区、访客、非负责人成员、锁定任务、归档项目与已终止合作均被拒绝。新增 `page_block_generations` 表与迁移 `0037_page_block_generations`（下接 `0036_evidence_embeddings`），以 `(task_id, request_id)` 唯一约束保存请求载荷摘要、模型指纹、状态、提案、脱敏 `evidence_meta`、失败码、延迟与 token 计数；不保存指令、区块/证据正文或模型原文。空表迁移可往返，非空 downgrade 拒绝并保留数据。
- **服务端组装与围栏**：`services/page_block_generation.py` 校验路径区块与 body 一致、四版本（文档/任务/项目/来源）、区块图片引用与当前授权；先取 `task_evidence.get()`（Q3/Q4 当前授权候选），在模型调用前后均重新鉴权、校验来源版本/快照、重建证据指纹并校验区块引用；幂等重放校验请求载荷与模型指纹，重验已存图片提案引用与链接有效性。模型不可用、超时、坏响应、非法输出、证据源冲突（`evidence_source_conflict` 规范为 `page_source_conflict`）等返回结构化中文错误，不改变草稿、版本、任务状态或验收数量。额度只统计 pending+succeeded；超时遗留 pending 行会在后续请求中回收为 `timeout` 并写脱敏审计，独立提交，不因重放异常回滚。
- **提示与输出解析**：`page_generation_prompt.py` 生成固定系统约束与目标区块 JSON、用户指令、证据 JSON 数组；证据逐项 JSON 序列化，换行/引号等被转义，避免直接拼接伪造 `[E#]`/章节边界；证据字符与总提示长度有界（30 条、120000 证据字符、180000 提示字符，至少与模型服务/客户端上限对齐）。`page_generation_parse.py` 只接受纯 JSON 或单个 ```json 围栏，并强制保持区块 id/type 与图片 kind/media_id，最终经既有 J `PageContent` 校验。
- **客户端与设置**：`page_generation_client.py` 为 stdlib-only 回环 HTTP 客户端，拒绝非回环/带凭据或路径的 URL，禁用环境代理与重定向；校验指纹、非负 token/延迟上限与结构；坏 JSON、非法 UTF-8、截断响应统一为 `invalid_response`，使用墙钟截止时间而非仅单次 socket 超时，处理慢速滴流响应；`config.py` 新增 Q5 设置与 loopback/指纹校验，生产环境不会自动启用；业务依赖保持 torch-free。
- **前端**：新增 `generation-provider.ts` 注入创作者详情页边界，只发送契约字段（`scope` 仅作客户端围栏），将结构化错误映射为中文消息并保留取消/超时语义（`TimeoutError` 不再被当成用户取消）；`panel.tsx` 仅在创作者可编辑且未锁定/阻止时显示局部内容修改区域，生成结果先在对话框预览原文与建议，取消不写草稿，采用只改一个本地区块，保存仍需确认；失败保留人工稿并可继续编辑/保存。既有 `block-generation.ts` 提案单次使用、防篡改与版本栅栏不变。
- **本机服务加固**：生成服务拒绝畸形 JSON/非法 UTF-8/非字符串或非法 role（400）、非 `application/json`（400）、非允许 Host 或 Origin（403），对请求读取设置 10 秒超时，最多 4 个在途/排队名额并带等待上限（超限 503 `busy`），不主动回显提示或正文；仍不支持推理中途取消或断线立即中止（见限制）。
- **契约与生成文件**：`docs/module-01-contract.md` 增加 Q5 增补；`apps/api/openapi.json`、`apps/web/src/lib/generated-api.d.ts` 同步；架构导出更新为 API 操作 290 / 业务操作 288 / 字段 961 / 外键 239 / 页面 50 / 表 85，`export_architecture.py --check` 退出 0、`check-architecture.mjs` errors 为空（`sourceHash 36a5520f755d3839d6d3cf9e2da342ed96948d39fa6e298d4f7ac8d16d66c0a9`）。

## 四、固定评估集与实测结果

- 数据集：`scripts/generation-pilot/evaluation/dataset.json`，schema `q5-generation-eval-v1`，SHA-256 `c1bcfffa10152905a96879edc0e8e04da53dd76884fb3402c75341df53bffede`；从冻结 Q3/Q4 开发/测试任务及其首条查询的两种检索模式证据派生，共 30 任务（开发 10：heading 4 / text 3 / image 3；测试 20：heading 7 / text 7 / image 6），全部为合成文字与既有合成/测试素材，无真实私有数据。评估脚本现固定核验数据集、模型快照与权重摘要，重建数据源摘要；`--final-acceptance` 仅允许测试集，测试集输出必须为规范路径且存在即拒绝覆盖；数据集构建脚本也拒绝覆盖既有冻结文件。评分规则为：区块身份/类型/图片引用不变、无禁忌词、无占位符（如 `X厘米`、`待补充` 等）、目标内容字段确有修改、并覆盖对应目标关键词（标题按指令只要求保留商品名，正文/图片要求覆盖商品名与全部特征词）。
- **开发集（最终提示与严格评分）**：`scripts/generation-pilot/results/q5-eval-dev.json`（SHA-256 `efede701f1dcd4b2d662ca55ee87a53c67b287cce451d184fc38580ad47a4c3d`，20 次调用）：服务成功 20/20、schema 通过 20/20、自动通过 18/20（90%），`changed_calls=20`、均值关键词覆盖 0.716667、均值特征覆盖 0.5、禁忌词 0、占位符命中 1 条；未通过为 `q5-dev-05` 文本任务（lexical 输出 `X厘米`/`Y厘米` 占位符且缺特征词，hybrid 缺特征词）。hybrid 与 lexical 自动通过各 9/10；标题 8/8、图片 6/6、正文 4/6。
- **冻结测试集（按冻结规则仅运行一次）**：`scripts/generation-pilot/results/q5-eval-test.json`（`generated_at=2026-12-28T12:22:02Z`，SHA-256 `b2115ec0feba4c0b22869f7f93d2076c2c9445f2cd088f8e90105c3c92736f6b`，`final_acceptance=true`，40 次调用 = 1 模型 × 2 模式 × 20 任务）。原始运行结果：服务成功 40/40、schema 通过 39/40（97.5%），失败 1 次为 `q5-test-15` lexical 路径 `finish_reason=length` 导致截断非 JSON（`invalid_output`），未出现服务错误；`changed_calls=33`，旧版宽松评分自动通过 39/40。**独立复核发现旧评分过宽（未要求内容修改、仅命中商品名即算覆盖、未处理占位符），整改后用离线重评脚本 `rescore_q5.py` 对同一批已保存输出做 0 次模型调用的严格重评**：`scripts/generation-pilot/results/q5-eval-test-rescore.json`（SHA-256 `a5453c4d0989f9e0fcf6a5886281d2b2b21481f8472d073fad691e1b07a8f73e`）结果：40 次中 schema 39/40、严格自动通过 **23/40（57.5%）**；其中 hybrid 20/20 schema、12/20 自动通过（60%），lexical 19/20 schema、11/20 自动通过（55%）；按类型 heading 8/14、image 4/12、text 11/14（text 含 1 次截断失败与 2 次占位符失败）；严格评分下 `changed_calls=33/39` 有效输出、`placeholder_free_calls=37/40`、禁忌词 0、均值关键词覆盖 0.692308、均值特征覆盖 0.435897。原始 `q5-eval-test.json` 未被修改，重评 JSON 保存原始摘要与重评元信息。
- **重要时间顺序说明**：冻结测试集的这一次真实模型运行发生在独立复核之前，使用的是复核前的原始证据行提示与旧评分；复核后我们修复了证据 JSON 转义、提示/客户端/服务上限、模型服务输入与队列加固、后端重放/围栏/审计、前端超时语义与评分/冻结守卫，并用**开发集**重新跑了最终提示与严格评分（上条 18/20）。因测试集冻结规则要求只运行一次，未用修复后的提示重跑测试集；严格测试集指标是对原输出的离线重评，不等同于“最终提示在测试集上重新实测”。不据此宣称小样本效果、生成质量达标或 Q 整体完成。
- 真实模型评估使用业务 `.venv` 的客户端/提示/解析与本地 9312 服务，模型调用不写入日志；评估原始 JSON、任务级原始输出与分模式/分类型汇总均保存在上述文件，未宣称统计置信度。

## 五、独立复核与整改

- 2026-12-28 对 Q5 增量运行独立只读对抗评审工作流（安全/幂等/围栏、客户端/服务协议、提示与证据、评估、前端/测试覆盖等维度，发现逐条对抗验证）；确认问题均已整改或明确记录，主要包括：
  - **评估**：`passed` 未要求目标内容实际修改、仅商品名覆盖即通过、未检查特征词与占位符、冻结数据/快照未钉住摘要、测试一次性守卫可被 `--output`/删除绕过、`--final-acceptance` 可用于开发集、数据集构建器可覆盖冻结文件 → 细化目标字段变更/标题与正文图片差异化关键词/占位符检测，新增严格离线重评并保留原始测试结果与哈希，固定数据/快照/权重摘要与源文件摘要，测试输出强制规范路径且存在即拒绝，`--final-acceptance` 限测试集，构建器拒绝覆盖既有数据集；补相应单测。
  - **客户端/服务**：坏 JSON、非法 UTF-8、截断 200 响应被误报为服务不可用、超时只按单次 socket 操作而非墙钟、role 不可哈希/类型错误返回 500、未校 Host/Origin/Content-Type、无请求超时与有界队列、提示/证据上限在最大合法输入下可能超过服务/客户端限制 → 规范化错误分类、按截止时间读取并支持慢速响应超时、类型校验先于集合判断、检查 Host/Origin/Content-Type、设置 handler 读取超时与 4 名额有界队列、统一并提高消息/证据/提示上限；补协议与安全回归。
  - **后端**：`evidence_source_conflict` 与交付物类型错误未映射为稳定 Q5 错误码、重放未校验模型指纹/图片引用/存储提案、失效 pending 清理在重放异常时回滚且无审计、提示直接拼接证据可伪造边界 → 别名规范化并统一重放错误、重放校验模型指纹与图片 kind/media_id 及当前引用授权、失效 pending 单独审计并持久化、证据改 JSON 转义；补真实 PostgreSQL 回归（含幂等重放、来源冲突、图片撤销、失效 pending 审计、迁移约束）。
  - **前端/E2E**：`generateBlock`/`pageRequest` 将 60 秒超时 reason 改写为取消、`prepare` 失败时泄漏 fixture/上下文、E2E 缺超时/版本漂移/非负责人成员与锁定后入口消失检查 → 保留 `TimeoutError` 并补单测；`prepare` 失败关闭 fixture；E2E 增加超时、版本漂移真实页面与提交后锁定/非负责人成员无入口验证，全部通过。

## 六、验证证据

- 后端真实 PostgreSQL：Q5 专项 `test_page_block_generation.py` 22 项通过；合并 `test_page_generation_client.py + test_page_block_generation.py + test_detail_pages.py + test_page_artifacts.py` **148 passed**（1 条既有 Starlette httpx 弃用警告）；客户端/提示/设置单测 29 项通过；既有 `test_architecture_inventory.py` 通过。
- 前端：`npm run test --workspace apps/web` → **466 项，452 通过、0 失败、14 环境跳过**；`npm run typecheck --workspace apps/web` 通过；新增/既有 Q5 Node 单测 12 项通过（含 timeout 原因传播）。
- 真实页面/隔离栈：`tests/e2e/page-block-generation.spec.ts` 在隔离真实 PostgreSQL/隔离 API (`9002`) 与隔离 Web (`9001`) 上 **4 passed**：生成预览→取消零变化→采用→确认保存草稿→保存版本→正式提交全链；模型失败结构化且保留人工稿；模型超时提示且不写草稿；版本漂移 409 且不调用模型；提交后锁定、非负责人成员、访客与品牌工作区无生成入口。既有 `block-generation-ui.spec.ts` 回归通过。
- 本地生成服务/评估脚本：`test_generation_server.py` 8 项与 `test_evaluation_dataset.py` 7 项通过（共 15 项，含快照、畸形输入、媒体类型、Host/Origin、队列上限、部分评分与守卫）；模型契约 `test_model_contract.py` 3 项在专用 venv 真实模型下通过（引擎逻辑未因服务加固改变）；旧服务/新服务切换后经业务客户端实测 `/health`、短生成与最终开发集评估通过。
- 架构：`export_architecture.py --check` 退出 0，`node scripts/check-architecture.mjs` errors []，源哈希 `36a5520f755d3839d6d3cf9e2da342ed96948d39fa6e298d4f7ac8d16d66c0a9`；OpenAPI/生成类型已同步。

## 七、限制与后续

- **本包验收时后续未开始**：Q6 生命周期清理/观测与 Q7 全链复核在本包验收时尚未建设；后续分别见 Q6 与 Q7 台账。
- 本机模型/专用 venv 不在仓库，服务需手动启动；未做 CPU/CUDA/量化、多并发压力、延迟 SLA、长上下文或容器化模型部署测试；推理中途取消/断线立即中止尚未实现（队列有界、请求读取有超时，但已开始的推理会完成）。
- 证据提示注入采用 JSON 转义与系统约束降低风险，模型仍可能在本地生成中受证据/指令影响；结果必须人工预览，采用、保存、提交均需确认；未接入外部模型 API 或外部发布。
- 固定集仅 30 个合成任务、两种检索证据模式，1 次真实冻结测试运行出现 1 次截断非法输出；标题任务按指令仅校验商品名保留，正文/图片校验特征词覆盖；占位符检测为规则启发式，不能替代人工审阅或真实客户素材评估。严格测试集指标为复核后离线重评，未重跑冻结测试集。
- 本轮所有 Q5 代码、脚本、评估结果、生成架构文件与文档均**未提交、未推送**；本地开发栈（Web 3000、API 8000）、隔离验收栈（Web 9001、API 9002）与本地生成服务（9312）当前保持运行，不影响既有业务数据。角色计数保持 品牌端-角色（4/4）、创作者端-角色（4/4）、平台管理端-角色（0/1）。
