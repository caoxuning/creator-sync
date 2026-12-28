# Q2–Q4 图文嵌入先导、回环服务与检索评测脚本

本目录最初是 `docs/superpowers/plans/2026-12-24-Q2-embedding-pilot.md` 的离线先导实现；2026-12-28 起新增 Q3/Q4 的本地回环嵌入服务（`embedding_server.py`）、固定评测集与评测脚本（`evaluation/dataset.json`、`evaluate_q3_q4.py`）以及服务输入边界回归。服务只在专用模型 venv 中运行，仍不调用任何外部模型/生成 API。

## 冻结对象

- 模型：`Qwen/Qwen3-VL-Embedding-2B`（Apache-2.0），revision `9f2f7e710d6d81056aa5c0a4f04764fec6bb7bda`，权重 4,255,140,312 字节，HF LFS sha256 `c73fa9caeddeb3ff831d46c085a7a5708343248ca777e90f2d486964464509c1`。
- 官方脚本：模型仓内 `scripts/qwen3_vl_embedding.py`（sha256 `8ffa74a1a6bb759610c57865ea416fd4daf9936cb787520e1112a3e1d547f36a`），随权重冻结；本目录只使用它，不改其预处理/池化逻辑。
- 全快照清单：18 个冻结文件逐一校验大小与 SHA-256，清单摘要 `35f092c9cae9e2a36919ba79dbf605e7764dce7069d78ca23d169a57e314c72c` 写入预处理指纹；缺文件、改字节或清单摘要不符都会在运行前失败。
- 精度：默认 `--dtype bfloat16`（与冻结 `config.json` 声明的 BF16 权重和官方 CLI 默认一致）；transformers 4.57 不传 dtype 时会默认 FP32，因此显式传入并记录实际参数 dtype。
- 依赖：`requirements.lock`（专用 venv `.runtime/q2-embedding-pilot/venv/`，不修改业务 `.venv` 与 `apps/api/requirements.lock`）。
- 素材：`docs/design-review/demo-assets-pack/jpg-upload/` 的 15 张本机 ComfyUI 合成图；台账见 `docs/acceptance/2026-12-24-Q2-embedding-pilot-ledger.md`。
- 固定查询：`queries.json`（10 条，事先登记；不是正式 10 开发 / 20 测试任务集）。

## 离线脚本回归（系统 Python 3.12 即可，无第三方依赖）

```bash
python3.12 -m unittest discover -s scripts/embedding-pilot/tests -v
```

未下载权重时，`test_model_contract.py` 会以明确原因 skip（不是通过）；权重就绪后在专用 venv 中执行：

```bash
Q2_RUN_MODEL_TESTS=1 Q2_MODEL_DIR=.runtime/q2-embedding-pilot/model \
  .runtime/q2-embedding-pilot/venv/bin/python -m unittest discover -s scripts/embedding-pilot/tests -p 'test_model_contract.py' -v
```

## 运行真实测量（仅专用 venv）

```bash
.runtime/q2-embedding-pilot/venv/bin/python scripts/embedding-pilot/run_pilot.py \
  --model-dir .runtime/q2-embedding-pilot/model \
  --output scripts/embedding-pilot/results/pilot-run-20261227.json
```

输出 JSON 包含：环境与依赖版本、冻结模型文件校验、预处理/模型指纹、15 张素材内容摘要、分阶段计时（模型加载、冷/热单图、冷/热短文本、4 张小批次、15 张索引批次、改名副本、10 条查询批次）、峰值内存、失败/OOM 记录（如有）、改名不变性实测、以及 10 条查询下向量余弦与 Q1 词项基线的原始得分和排序。

## 2026-12-27 实测摘要

- 原始输出：`results/pilot-run-20261227.json`（退出码 0；12/12 阶段 `ok`，0 失败/OOM/超时）；完整台账：`docs/acceptance/2026-12-24-Q2-embedding-pilot-ledger.md`。
- 环境：Apple M5 / macOS arm64，设备 MPS，dtype 请求并实际为 `bfloat16`，24 GiB 统一内存。
- 关键耗时：模型加载 1.1157s；单图冷 2.4682s / 热 2.2460s；短文本冷 0.0696s / 热 0.0377s；4 图小批次 11.1923s；15 张索引 4 批合计 35.3468s（2.356s/张）；改名副本 2.2777s；10 条查询批 1.2365s（0.124s/条）。
- 内存：MPS driver 峰值 7,544.3 MiB（第 2/4 索引批次，推荐工作集 17.76 GiB 的 41.48%），MPS current 峰值 4,058.0 MiB，进程 RSS 峰值 1,323.8 MiB；驱动分配含分配器缓存，不等同净显存占用。
- 向量：全部 2048 维，L2 范数 0.998534–1.002100（BF16 `F.normalize` 舍入，最大偏差 0.002440768）；校验按 dtype 设容差并保留原始范数。
- 改名不变性：`demo-tent-light-reference.jpg` 的随机文件名副本与原件向量 SHA-256 完全相同（余弦 1.0）；Q1 词项因只看文件名，对随机名返回 0 项。
- Q1 对照（仅 15 张合成图、10 条固定查询）：5 条中文查询在 Q1 词项下返回 0，向量基线返回余弦排序；5 条英文查询 Q1 命中 1–3 项，向量 Top 1 见台账 6.1。样本小，不据此宣称检索效果达标，也不用于正式标注任务集。
- 测试：离线回归 43 项（40 通过、3 模型契约项在系统 Python 显式跳过）；专用 venv 实跑模型契约 3/3 通过。本先导未接入业务 API/页面/数据库，未调用外部 API。

## Q3/Q4 本地回环嵌入服务与评测（2026-12-28）

回环服务只绑定 `127.0.0.1`，启动前校验冻结模型快照与预处理指纹，串行执行推理，不记录输入正文或文件名：

```bash
.runtime/q2-embedding-pilot/venv/bin/python scripts/embedding-pilot/embedding_server.py \
  --model-dir .runtime/q2-embedding-pilot/model --host 127.0.0.1 --port 9311 --dtype bfloat16
```

就绪后输出一行含 `status=ready`、实际 `device/dtype`、`model_fingerprint`、`dimension=2048` 的 JSON。业务 API 不需要 torch，只通过 `EVIDENCE_EMBEDDING_URL=http://127.0.0.1:9311` 调用它。

评测脚本需使用业务 `.venv`（仅依赖其中既有 Pydantic/SQLAlchemy，与被测业务选择/分词逻辑一致）：

```bash
# 固定开发集（10 任务/20 查询），用于调参与质量记录
.venv/bin/python scripts/embedding-pilot/evaluate_q3_q4.py --split dev \
  --embedding-url http://127.0.0.1:9311 \
  --output scripts/embedding-pilot/results/q3-q4-eval-dev.json

# 冻结测试集（20 任务/40 查询）；只在最终验收运行一次，需显式确认参数
.venv/bin/python scripts/embedding-pilot/evaluate_q3_q4.py --split test --final-acceptance \
  --embedding-url http://127.0.0.1:9311 \
  --output scripts/embedding-pilot/results/q3-q4-eval-test.json
```

评测数据集 `evaluation/dataset.json`（`q3-q4-eval-v1`）包含 10 个开发任务与 20 个测试任务，共 150 篇资料（含 10 张来自 Q2 合成素材台账的图片）和 60 条查询；每个任务固定 `token_budget=500`、`limit=4`。原始 JSON 记录每个查询的全部候选 `lexical_score`、原始余弦 `vector_score`、融合分、词项/混合排序、合并数量、选中项与选择理由、覆盖要求 token 比例、召回率和 MRR；测试集结果不用于调参。注意：这是合成固定集，不是真实客户素材或人工大规模标注结论。

- 2026-12-28 开发集实测（真实冻结模型，MPS/BF16，默认权重 0.5/0.5、阈值 0.25/0.97）：20 条查询 `mean_recall_at_limit_raw` 词项 0.95 → 混合 1.00；图像语义查询 0 → 1；要求 token 平均覆盖率 0.7612 → 0.7724；但 Q4 覆盖优先选择下 `mean_selected_recall` 词项 0.825 → 混合 0.75，混合 MRR 0.7667 低于词项 0.95（精确词重叠的融合权重与向量排序差异），说明覆盖选择、排序质量与延迟之间仍需按场景权衡。原始结果见 `results/q3-q4-eval-dev.json`（SHA-256 `452ec2511ad461c72f9209cfe41cadd0341add55ddcdfbc20413d32499eeb01c`），完整台账见 `docs/acceptance/2026-12-28-Q3-Q4-hybrid-retrieval-ledger.md`。
- 2026-12-28 冻结测试集最终验收（代码冻结后只运行一次，输出 `results/q3-q4-eval-test.json`，SHA-256 `4e7efa773bf8fe750c14b85c33f80e858cd376f74afaa4aac29ed3522017e97d`）：20 任务 / 40 查询 / 100 篇资料含 8 张图；`mean_recall_at_limit_raw` 词项 0.900 → 混合 0.975，图像语义查询 0 → 0.75；要求 token 平均覆盖率 0.7564 → 0.7693；`mean_selected_recall` 词项 0.825 → 混合 0.7875，MRR 0.900 → 0.7792；该合成集 `duplicates_merged_total=0`。测试集结果不用于调参；完整数字、未覆盖边界与台账口径以台账为准。

## 模块

- `pilot_core.py`：内容摘要/内容键、向量归一化/摘要、指纹、台账结构校验（纯标准库）。
- `lexical_baseline.py`：Q1 `task_evidence.py` 分词/分块/重叠率评分的等价离线实现（与 `apps/api` 源码保持 parity 测试；不写库）。
- `run_pilot.py`：专用 venv 下的真实测量入口；失败与 OOM 如实写入 `status: "failed"` 记录并停止，不自动重试加预算。
- `embedding_server.py`：Q3 本地回环嵌入 HTTP 服务（仅 127.0.0.1，`/health` + `/embed`）。
- `evaluate_q3_q4.py`：Q3/Q4 固定数据集的词项基线 vs 混合检索/覆盖选择/近重复评测脚本。
- `evaluation/dataset.json`：固定开发/测试评测数据（合成文字与 Q2 合成素材）。
- `results/`：原始测量/评测输出 JSON。
