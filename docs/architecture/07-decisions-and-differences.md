# 决定与旧方案差异索引

核对日期：2026-11-11，11月16—17日按实际实现与验收维护，12月17日按 G/K 实现与专项验收维护。本文件记录既有批准、实现差异和待交付，不新增可见性、终止、支付或模型政策。CHG 编号是稳定差异标识，不是本轮用户批准新功能的凭证。A设计产物可记录尚未实现范围，不要求在A提前实现B–Q，也不能删减原范围以宣称设计完成。

## 来源与时间

| 来源 | 日期与只读边界 |
| --- | --- |
| 外部原规划 `E:/毕业设计/项目规划/完整进度规划-2026-10-25.md` | v1.0，制定于2026-10-25；第2节八域、第5节A–S、第9节U01–U06。只读原始范围，不覆盖、不改写日期。 |
| 外部旧图目录 `E:/毕业设计/开题材料/2026-10-24/架构图` | 2026-10-24目录中的拟定设计快照；目录日期不证明每张图生成时间、审批时间或学校通过。只读取下列相关.puml，不修改外部任何文件。 |
| `AGENTS.md` | 各条本身注明2026-10-27/28/31、11-01及11-11授权或推进澄清；最新明确授权优先于历史阶段排除。 |
| `docs/角色权限与进度.md` | 2026-10-28确认目标矩阵；后续日期增补不等于九角色完整验收。 |
| `docs/acceptance/2026-11-11-A-F.md` | 当前逐包验收及收尾证据，不能据模块结果宣布全部六包放行。 |
| `docs/superpowers/plans/2026-11-11-A-completion.md` | A设计目录的交付范围与一致性门槛；不据此改变业务权限或业务状态。 |

## CHG 索引

| ID | 原范围 / 旧图 | 已批准基准与当前事实 | 功能 / 链 / 后续处理 |
| --- | --- | --- | --- |
| CHG-01 团队共享与项目授权 | 原规划C要求成员加入不默认读取全部私有项目；旧 `05-core-er.puml` 以项目成员建模。 | 2026-10-28角色基准明确本团队项目共享可见，“我的任务”只是默认筛选；对方团队仍须显式项目共享，平台管理员不默认读私有文件。这是已批准基线与原C的差异，不是新发现越权漏洞，不在本轮改回项目私有策略。 | S00-02、S00-05、D01-06；U01–U06。证据 `docs/角色权限与进度.md` 第3节、`AGENTS.md`、`docs/acceptance/2026-11-11-C.md`、`.runtime/af-c-report.md`。后续按已批准基准回归，不由A代替用户决定新策略。 |
| CHG-02 当前本地文件与拟定S3 | 旧 `03-architecture.puml`、`07-offline-indexing.puml` 设计S3适配、授权直传及派生媒体。 | 当前媒体由API授权后读写本地私有根，配置为 `Settings.catalog_storage_dir`；不在web/public目录，浏览器不获私有物理路径。S3、直传凭证、视频代理/抽帧不是当前已实现。 | D01-05、D05-04/07、D07-05、D08-04；证据 `apps/api/app/config.py`、`apps/api/app/services/catalog_media.py`、`apps/api/app/services/page_artifacts.py`。S3仍拟定适配方案，迁移不在A实施；本地文件与DB非分布式原子事务。 |
| CHG-03 独立Worker与恢复 | 原B要求真实Worker执行一个小任务；旧 `03-architecture.puml`、`07-offline-indexing.puml` 设计Linux Celery/Redis和持久任务/outbox。 | 原预览保留同步兼容；限定Celery任务、Redis触发与结果、独立worker/beat及完整栈于11月16日完成同轮Linux冷验收。空卷迁移、独立重试恢复、重启持久化与浏览器均通过，未把原B门槛转移R。 | S00-13 implemented；B运行证据及失败记录见 `docs/acceptance/2026-11-16-B-resume.md`。数据库保存回收义务、Redis结果7天，不是通用任务平台；公网TLS、容量、备份恢复仍归R，Q未据此完成。 |
| CHG-04 pgvector与图像索引 | 原Q及旧 `07-offline-indexing.puml`、`08-online-rag.puml` 设计视觉编码、vector/halfvec、版本索引和来源授权。 | 2026-12-28 Q3/Q4以PG原生`REAL[2048]`数组保存授权任务资料向量，应用层计算余弦；未安装pgvector或近似最近邻索引。编码经专用模型venv的本机回环服务调用冻结Q2模型，业务环境不装torch；旧候选2048维现为实际冻结维度与快照指纹。 | S00-14 implemented（限定任务证据索引）；证据 `apps/api/app/services/evidence_index.py`、`apps/api/migrations/versions/0036_evidence_embeddings.py`、`scripts/embedding-pilot/embedding_server.py`、`docs/acceptance/2026-12-28-Q3-Q4-hybrid-retrieval-ledger.md`。 |
| CHG-05 Q1基线与完整RAG | 原Q与旧 `08-online-rag.puml` 还包括条件覆盖、近重复控制、生成、引用、多轮显式状态及六配置评估。 | Q1授权的任务资料/词项检索基线保留；2026-12-28 Q3/Q4新增持久图文向量索引、显式混合/降级检索、预算覆盖选择和近重复合并展示；Q5新增本机回环局部生成建议（仅预览与人工采用，不自动写稿），Q6新增终止后检索关闭、Worker过期向量清理与脱敏运行观测。仍不包含外部生成API、ANN索引、OCR、完整引用审核或六配置外部评估。 | D05-08 implemented（词项+Q3/Q4混合检索+Q6终止关闭）；S00-14 implemented（Worker索引/过期清理/脱敏观测）；S00-15 implemented（Q5本机局部生成与人工采用）。证据 `apps/api/app/services/task_evidence.py::get`、`apps/api/app/services/evidence_selection.py`、`apps/api/app/services/page_block_generation.py`、`apps/api/app/services/evidence_cleanup.py`、`apps/api/tests/test_page_block_generation.py`、`apps/api/tests/test_q6_lifecycle.py`、`docs/acceptance/2026-12-28-Q7-full-chain-review.md`。 |
| CHG-06 财务业务台账与真实支付 | 原D08/M为预算/应收应付/部分收付/凭据，不接银行托管；旧 `17-system-functions-report.puml` 的费用核对标简化，真实支付清分为预留。 | 当前已有本方预算、费用、固定精度收付登记、凭据和变更关联。登记收款不代表银行到账；没有自动转账、托管、税务总账。旧“费用尚未实现”的历史文字不再代表最新模块事实。 | D08-01–D08-06；U05。证据 `apps/api/app/services/finance.py`、`apps/api/app/services/finance_evidence.py`、`docs/功能说明.md` 第32/33节；整链和私账隔离仍需核验，不以模块已实现关闭整链。 |
| CHG-07 视频边界 | 原K明确视频时间点反馈，Q范围含按业务需要抽帧/播放；旧 `17-system-functions-report.puml` 将视频脚本与时间点反馈列简化。 | 内容计划可记录video，脚本/分镜可写视频策划；专业剪辑、抽帧和完整音视频语义理解仍不在当前实现范围。K 专项另实现独立视频上传、正式版本关联、鉴权播放/Range、毫秒时间点批注和真实解码限制。录制视频字段或图片区域批注仍不能替代正式版本视频反馈。 | D04-16 implemented；U03/U04整链仍partial。证据 `apps/api/app/services/formal_videos.py`、`apps/api/app/services/submission_feedback.py`、`tests/e2e/formal-video.spec.ts`。不提供专业剪辑/转码，不擅自缩小原视频反馈范围。 |
| CHG-08 正式取消与争议 | 原K含取消和争议记录；旧 `06d-change-states.puml` 提到取消与变更并发；旧功能图仅简化争议，不是自动仲裁。 | 11月11日正式终止缺口已于11月16日E补齐：对活跃未完成且数量核对的订单，双方当前管理者双签，保留已验收和历史分配，仅释放未履行量；有待审/变更/活动排期先处理。合作争议已由 K 专项实现双方管理者记录、追加历史、未解决阻止新归档和处理结果留痕；不提供自动仲裁、自动退款、重聘或重开归档单。邀请revoke仍仅确认前撤销。 | D04-14、D02-06、D04-15 implemented；U01/U05整链仍partial。证据 `apps/api/app/services/cooperation_terminations.py`、`apps/api/app/services/cooperation_disputes.py`、`tests/e2e/cooperation-disputes.spec.ts`。 |
| CHG-09 两条获客采购入口 | 原A/F/G要求公开需求与服务套餐两入口；旧需求发现主干未完整包含八域扩展。 | 2026-11-01明确授权本地公开快照：A为套餐选项→私有咨询→定制需求/邀请；B为公开需求→申请/筛选→邀请。两者均复用cooperations与报价确认，再生成独立BrandProject，套餐标价不是自动成交。独立公开图片不复用私有资料授权。 | D03-01–06、D04-03–05；U01/U02。证据 `docs/superpowers/specs/2026-11-01-marketplace-design.md`、`apps/api/app/services/marketplace.py`、`tests/e2e/acceptance-af.spec.ts`。不得因入口子链已有实证宣称全部F完成。 |
| CHG-10 八域、19工作包与实现模块 | 原规划第2节是8业务域，第5节是A–S共19工作包；旧 `04-module-boundaries.puml`、`17-system-functions-report.puml` 的9类功能框不是后来八域ID。 | 当前追踪保持D01品牌与商品、D02内容计划、D03服务与供需、D04合作与项目、D05策划与制作、D06资源与排期、D07成果资产、D08预算与费用，另S00支撑。现有catalog/marketplace/finance等众多实现模块不改变原编号。“当前19项”指工作包口径，不得混称19个原业务域或19项全完成。 | 全78功能；A–S仍19包，详见 `docs/architecture/01-scope-trace.md` 和 `apps/web/src/app/dev/project/_server/catalog.ts` 原规划19标题检查。图中职责分组须对齐原八域，不能把预算并到资源域或消息平台塞入D08。 |
| CHG-11 总体项目、单笔单与同路由投影 | 原A/H区分项目、合作单、交付项、任务；旧 `05-core-er.puml` 是拟定ER，不是当前表字典。 | 现行engagements聚合多需求/多单；cooperations为邀请报价上下文，confirmed后对应brand_projects单笔履约。双方共用 `/app/[workspaceId]/projects/[projectId]`，但workspace.kind决定品牌/创作组件与API授权投影。 | D04-01/05/07/09/13；词汇详见追踪文档。证据 `apps/api/app/services/engagements.py::projection`、`apps/api/app/models.py`、`apps/web/src/components/creator-production/boundary.tsx::WorkspaceProjectDetail`。不得虚构/creator/projects新路由或把旧图实体名直接当现有表名。 |
| CHG-12 公共展示与成员拒绝缺项 | 原C要求成员接受/拒绝；原F要求公开品牌、完整创作者展示、独立服务分类。 | 11月11日缺项已于16日补齐：成员decline独立于合作respond；public_profiles显式草稿/发布快照与service_categories独立分类，不复制私有档案。 | S00-04、D03-07/08/09 implemented；分别见 `docs/acceptance/2026-11-16-C-completion.md`、`docs/acceptance/2026-11-16-DEF-completion.md`。原public平台管理员仍未自动授权。 |
| CHG-13 代码、模块、链与角色验收 | 原A/R区分设计、代码、模块、整链与角色；11月16—17日按顺序推进B—I。 | implemented仅指限定操作；U01—U06已按主控范围决策范围限定正式关闭、B—M十二包复核通过；八团队角色经2026-12-24第三次独立复核放行（品牌端4/4、创作者端4/4），平台管理端0/1仍为决策阻塞；完整容器栈已通过离线基础镜像冷构建复验，但Docker Hub本身仍不可达。全量统一用例通过不等同无限定整链或整角色闭环。 | 最新结论见 `docs/acceptance/2026-12-24-X03-third-review.md`、`docs/acceptance/2026-12-21-B-M-full-review.md` 与 `docs/verification.md`；A 门禁已按当前源码重签。 |

## 已只读核对的旧图

以下文件均位于上述外部旧图目录；不把历史图复制为当前实现证明，不改历史报告/PPT。

| 文件 | 本轮对照用途 |
| --- | --- |
| `03-architecture.puml` | 单前端/单体API、PostgreSQL/pgvector、S3、Celery/Redis、模型适配层；CHG-02–05。 |
| `04-module-boundaries.puml` | 模块职责、统一授权与智能服务不能代确认；CHG-01/10。 |
| `05-core-er.puml` | 总体项目、需求版本、合作、交付、正式提交和审阅的拟定关系；CHG-01/11。 |
| `06d-change-states.puml` | 变更双确认、失效基线、旧约定有效、取消并发设计；CHG-08。不能据图认定取消已实现。 |
| `07-offline-indexing.puml` | 图文/视频处理、任务、向量索引、版本与授权复核设计；CHG-03/04/07。 |
| `08-online-rag.puml` | 词项检索与图文生成的区别、条件/证据/人工采用、实验与演示区别；CHG-04/05。 |
| `17-system-functions-report.puml` | 历史9类功能框及简化费用、视频/争议等边界；CHG-06/07/10。 |

## 尚需后续决定或验证

- 不在A新增业务政策：工作区可见性沿用批准基准；显式公开资料及正式终止已在 F/E 实现，履约争议留痕与视频时间点反馈已在 K 专项实现，不凭架构索引提前授权。
- D有效资料与商品侧导航已完成限定验收；同一需求分给两个独立创作者已有正向证据。H沿用逐单独立结项及项目级授权成果复用，不引入第二套任务或DAG。
- G于11月17日补齐报价独立valid_until、结构化line_items、同需求候选比较及授权列表筛选；邀请expires_at仍独立。历史null/[]不推断回填；新非空咨询来源选项须在报价明确包含或排除，确认固定协商明细与service_source。旧版、过期、未处理来源项拒绝；重复确认不重新立项。证据见当日GHI报告，不据G完成推定整条U02通过。
- B已有独立Linux冷栈、Worker重试恢复与重启持久化证据；仍不等于公网TLS、容量或灾备恢复。R性能/备份恢复/部署与S论文/正式材料按原包独立验收。
- 本目录不改变业务权限或业务状态；最新A结论见 `docs/acceptance/2026-11-11-A-completion.md`，其他工作包仍按各自验收结论判断。
