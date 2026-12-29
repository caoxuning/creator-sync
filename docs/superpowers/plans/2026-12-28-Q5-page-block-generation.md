# Q5 局部生成适配层实施计划

日期：2026-12-28
设计：`docs/superpowers/specs/2026-12-28-Q5-page-block-generation-design.md`
状态：已完成（2026-12-28）——实现、真实本机模型与固定集评估、独立复核整改及验证证据见 `docs/acceptance/2026-12-28-Q5-page-block-generation-ledger.md`；Q6 已同日实现并完成本包验收；Q7 全链回归、独立复核整改与确认复核见 `docs/acceptance/2026-12-28-Q7-full-chain-review.md`（首轮对抗与首轮确认问题已整改、第二轮确认复核 13 条原始发现（9 个唯一问题）已整改，第三轮独立确认复核 11 条原始发现（3 个唯一问题）已整改，第四轮独立确认复核 16 条原始发现（11 个唯一问题）已整改，第五轮独立确认复核 5 条原始发现（4 条确认问题已整改、1 条驳回）已整改，第六轮独立确认复核 3 条确认发现（2 个唯一缺陷：两客户端截断 Content-Length 未校验）已整改，第七轮独立确认复核返回 5 条原始发现（对抗核验另新增 2 条同源重复确认，共 7 条确认发现、4 个唯一缺陷）已整改，第八轮独立确认复核返回 4 条原始发现（对抗核验另新增 3 条确认发现，共 7 条确认发现、6 个唯一缺陷：页面生成慢速响应体到期超时误分类、区块生成 block_id 不一致检查先于授权与生命周期、类型检查日志为空、嵌入离线测试日志过期、生成离线测试日志过期、无关 accepted-library 截图被误改）已整改，第九轮独立确认复核返回 4 条原始发现（对抗核验另新增 2 条同源重复确认，共 6 条确认发现、4 个唯一缺陷：说明书第六轮客户端计数误写、项目中心两个 E2E spec 角色计数与旧文案陈旧、项目中心仪表盘旧角色计数与“非角色完成”文案）已整改，第十轮独立确认复核返回 2 条确认发现（2 个唯一缺陷：说明书顶部现状摘要遗漏第九轮整改、项目中心仪表盘 gate 标题仍写联调验收（RAG暂停））已整改，第十一轮独立确认复核返回 2 条原始发现（对抗核验另新增 1 条同源重复确认，共 3 条确认发现、2 个唯一缺陷：说明书宏观规划行旧轮次状态（仍把第十轮列为待确认、主线仅写到第八轮）、Q7 台账第十轮整改行引述项目中心仪表盘 gate 标题插入编辑性短语与代码不一致）已整改，第十二轮独立确认复核 5 个确认维度均 clean、对抗核验新增 1 条确认发现（1 个唯一 low 缺陷：Q7 台账第 12、13 节记录了仓库源码与日志中不存在的更早 gate 标题阶段，与第十轮记录的“第十一轮待执行”及时间线不一致）已整改，第十三轮独立确认复核 3 个确认维度返回 3 条同源确认发现（1 个唯一 low 缺陷：验证记录第 12 行架构重导出轮次仍写第十一轮，应为第十二轮；code-tests、catalog-tests clean，对抗核验无新增发现）已整改，第十四轮独立确认复核 clean（5 个确认维度均 0 条原始发现，对抗核验 0 条新增发现，0 条确认发现），Q7 全链回归与独立确认复核闭合完成（2026-12-29））。

## 1. 模型与本地服务

1. 建立 `.runtime/q5-generation-pilot/`，从 ModelScope 下载已冻结的 `Qwen/Qwen2.5-1.5B-Instruct` 至 `.runtime/q5-generation-pilot/model`，逐文件验证大小/SHA-256；记录总大小、修订、许可与下载验证结果。
2. 准备 Q5 专用模型环境（复制 `.runtime/q2-embedding-pilot/venv` 到 `.runtime/q5-generation-pilot/venv`，不改业务 `.venv`/锁文件、不装系统依赖）；验证 `torch/transformers` 可导入。
3. 新增 `scripts/generation-pilot/model-snapshot.json`（11 文件摘要/大小/修订/许可/指纹）。
4. 先写 `scripts/generation-pilot/tests/test_generation_server.py` 与 `test_model_contract.py`，再实现 `generation_server.py`（`/health`,`/generate`、输入边界、快照校验、串行 greedy 推理、无内容日志）。
5. 启动真实模型服务于 `127.0.0.1:9312`，运行模型契约测试与手工 `/health`/`/generate` 验证；不保存正文日志。

## 2. 固定评测集与脚本

1. 从冻结 Q3/Q4 结果派生 `scripts/generation-pilot/evaluation/dataset.json`（10 dev / 20 test；任务类型 heading/text/image；每任务含两种检索模式证据快照、原始区块、指令、核对关键词）。
2. 写 `tests/test_evaluate_q5.py`（纯函数：任务文本构造、评分函数、test 集冻结守卫、矩阵分组），先失败。
3. 实现 `evaluate_q5.py`：复用业务侧 `Settings/PageGenerationClient/page_generation_prompt/page_generation_parse`；真实调用 `/generate`；`--split dev` 可调参，`--split test` 必须 `--final-acceptance`；输出每任务/每配置汇总 JSON。
4. 启动生成服务后先跑 dev（必要时仅用 dev 调 prompt/解码），冻结后一次跑 test，保存结果并记录实际调用次数、延迟、失败率、schema/关键词检查；不宣称小样本效果。
5. 记录到新台账 `docs/acceptance/2026-12-28-Q5-page-block-generation-ledger.md`。

## 3. 后端（测试先行）

1. 写 `apps/api/tests/test_page_generation_client.py`：设置 loopback/指纹校验；代理绕过/拒绝重定向；响应校验；超时/坏 JSON/坏指纹/坏 token 数；请求边界。先失败。
2. 写 `apps/api/tests/test_page_block_generation.py`（真实 PostgreSQL）：
   - 权限矩阵（owner/admin/assignee member/非负责人 member/viewer/品牌/平台）与缺失资源；
   - 生命周期锁定（任务 submitted、项目归档、终止、品牌归档）；
   - 四版本/来源版本/共享撤销/来源快照漂移 409，模型不被调用前/调用后围栏；
   - 幂等重放（同 payload 一次模型、异 payload 409、pending/in-progress、失败重放同一错误）；
   - 额度（默认/配置上限，失败不占，超限 429）；
   - 证据服务端组装与未授权资料排除（撤销 shared 后 prompt 无秘密；浏览器伪造字段 422）；
   - 输出违反 J（改 id/type、图片换 kind/media_id、额外字段、非 JSON、空文本、超长）拒绝；
   - 模型超时/宕机/坏响应结构化 503，详情页草稿/版本/任务状态不变；
   - 审计与 `evidence_meta` 脱敏（无正文、无 token/指令），行保存经校验的脱敏替换提案与 `payload_sha256` 等摘要元数据，不保存原始指令、区块正文/证据正文或模型原文；
   - 迁移 0037 空表往返、非空 downgrade 拒绝、表约束。
3. 在 `apps/api/app/config.py` 加设置与校验；新增 `page_generation_client.py`、`page_generation_prompt.py`、`page_generation_parse.py`、`services/page_block_generation.py`；`page_schemas.py` 增加输入输出；`models.py` 加 `PageBlockGeneration`；迁移 `0037_page_block_generations.py`；`routes/detail_pages.py` 加路由；OpenAPI 再生成。
4. 先跑新增测试失败，再实现到通过；确保不传正文到日志/异常。

## 4. 前端接入（测试先行）

1. 新增 `apps/web/tests/generation-provider.test.mjs`（或扩展 `block-generation.test.mjs`）：provider body 不含 scope/evidence；请求路径正确；错误码映射中文；取消/超时传播；响应严格透传。
2. 实现 `generation-provider.ts`，在 `detail-page-boundary.tsx` 注入；调整 `panel.tsx` 入口仅在创作者可编辑时显示；保持 `generation-panel.tsx`/`block-generation.ts` 既有行为。
3. 先跑既有 J 单测与 `detail-page-contract.test.mjs`，再跑 `block-generation-ui.spec.ts`，确认合成 provider 测试无回归。
4. 扩展 `tests/e2e/helpers/platform-api.ts` 与 `scripts/isolated-platform-api.py` 传递 `PAGE_GENERATION_URL/FINGERPRINT/TIMEOUT/LIMIT` 环境；写 `tests/e2e/page-block-generation.spec.ts`：
   - 本地假生成服务协议测试：真实隔离 API/页面 生成→预览→取消页面零变化→采用→保存草稿→保存版本→正式提交全链；失败/超时保留人工稿；viewer/品牌无入口；版本漂移 409 提示；
   - 可选真实模型服务 `E2E_PAGE_GENERATION_URL` 跑同链生成（真实 Qwen 输出）取证。
5. 跑真实页面同链与 U04 回退回归；保存截图/测试输出。

## 5. 收口

1. 运行针对性后端 pytest（真实 PG）、前端 `npm test`/tsc、Playwright 相关 specs；记录实际结果。
2. 运行独立复核 Workflow（安全/幂等/围栏/前端/测试覆盖等维度，发现逐条对抗验证），修复确认问题并回归。
3. 更新 `docs/verification.md`、`docs/功能说明.md`、`docs/开发顺序与联调放行.md`、`docs/module-01-contract.md`、架构/范围追踪及相关索引；按仓库规则不擅自提交/推送（除非用户明确要求），如实汇报未完成项并继续 Q6/Q7。
