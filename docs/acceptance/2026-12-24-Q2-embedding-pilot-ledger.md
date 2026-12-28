# Q2 图文嵌入先导台账（2026-12-27 执行）

状态：**已执行完成（2026-12-27）**。本文件按 `docs/superpowers/plans/2026-12-24-Q2-embedding-pilot.md` 与 `docs/superpowers/specs/2026-11-10-embedding-pilot-protocol.md` 记录 Q2 离线先导的确认、素材、模型/环境冻结、真实测量与 Q1 词项对照。Q2 不触碰业务库、不新增业务表、不改 `apps/api` 与 `apps/web/src` 业务代码，产出是脚本与测量数据，不是产品功能。

## 一、用户确认与执行边界（2026-12-27）

- 用户在得知四项开工前提后明确回复「开始 Q2 先导」：
  1. 解除 Q 暂停，授权启动 Q2（仅 Q2 离线先导；Q3 起不在本次范围）。
  2. G0 口径按 2026-12-24 第三次独立复核后的八角色结论推进（品牌端-角色 4/4、创作者端-角色 4/4、平台管理端-角色 0/1）；项目中心旧文字随本轮实际状态同步。
  3. 批准在本机项目专用独立 venv 安装模型依赖，并从可达镜像下载候选模型冻结 revision 的权重；不修改 `apps/api` 的 `.venv`、`pyproject.toml` 或 `requirements.lock`，不安装系统级依赖。
  4. 确认先导素材范围为 `docs/design-review/demo-assets-pack/jpg-upload/` 的 15 张本机 ComfyUI 合成图（登记台账见下节）；不使用真实客户上传件、品牌私有文件或业务库数据。
- 外部 API：本包不调用任何外部模型/生成 API，仅本机推理。
- 专用环境与权重位置：`.runtime/q2-embedding-pilot/venv/` 与 `.runtime/q2-embedding-pilot/model/`（均在仓库 `.runtime/` 下，不入库）。
- 写集限制：`scripts/embedding-pilot/`（脚本、脚本回归、原始测量 JSON、`requirements.lock`）、本台账、`docs/verification.md`、`docs/功能说明.md`（状态/文字变化时）、项目中心 `apps/web/src/app/dev/project/_server/catalog.ts` 与 `apps/web/tests/project-center-server.test.mjs`。无接口变化，不修改契约文档。

## 二、先导素材台账（15 张，全部为 AI 合成）

- 来源：`docs/design-review/demo-assets-pack/README.txt` 登记：本机 ComfyUI 0.50.0 + RealVisXL V5.0 fp16（SDXL），seed=42，28 步 dpmpp_2m karras，CFG 6，日期 2026-12-23。
- 合成声明：全部为合成演示素材，不属于真实客户上传或真实交付证据；仅用于本机 Q2 先导测量与 Q1 词项对照，不写业务库、不对外发布。
- 文件目录：`docs/design-review/demo-assets-pack/jpg-upload/`（上传用 JPG，质量 92）。

| 文件名 | 尺寸(px) | 字节数 | SHA-256（内容摘要） |
|---|---:|---:|---|
| demo-camp-kit-scene.jpg | 1024×1024 | 288841 | `01ed8f4bd487e1c5385c00fa15706131354e63210186fce0364e27776901d10d` |
| demo-cup-saucer-scene.jpg | 1024×1024 | 163198 | `6b30ce12650bc7a57d2570a88871b20a73ff85bbf533eab3e6646626649ebb1c` |
| demo-desktop-kit-scene.jpg | 1024×1024 | 227255 | `71a85e058b4b4f4d37f410f73c4ac27707885f90df4e660d698756990677d00a` |
| demo-digital-banner.jpg | 1344×768 | 99248 | `b8755df9906912d4d5c724a1e1861a3a9dc3184e0af8bca96939929f90d7d4b6` |
| demo-digital-scene.jpg | 1344×768 | 119908 | `b20933278e8f8e0ed117fed82610f400c536f1f485b515c5c03528cf0fca5be6` |
| demo-headphone-reference.jpg | 1024×1024 | 145206 | `e0b75ec163f532f17b3e01d5391406bee355f1382e5235d57289c3ebed41a597` |
| demo-home-banner.jpg | 1344×768 | 117473 | `a021f139ca85bb7d4aa97dbb11991ec0f38f35965d613a85a94043643cacbf7c` |
| demo-home-scene.jpg | 1024×1024 | 254730 | `a6b42cd2bbdea2b41b25731d35ba43b24802f1c20ddfbb7b23eeb7985345c3d3` |
| demo-keyboard-reference.jpg | 1024×1024 | 134374 | `1902237fcba3c092326bccc72305097283c1a5db92e90af4493907c1f40e2168` |
| demo-mug-daily-reference.jpg | 1024×1024 | 92427 | `6778d8a80a0b22b0aab65182a58984c364bda8d8d9c36b549a5f2c1445ad71c5` |
| demo-outdoor-banner.jpg | 1344×768 | 223375 | `bbe72a391d8c7e86b6ee94b4b4d79d352fb389c6799460244eb455a6d684463f` |
| demo-outdoor-scene.jpg | 1344×768 | 166989 | `5d07e2a15dc7de8722b68b0a09277bb2640e00dd9d4ebba46000431ec2911451` |
| demo-tent-light-reference.jpg | 1024×1024 | 132932 | `38490ddb7eac7c7221b49fc0de0c38b96808bbb42f8aa5eed3a521743bcd1e50` |
| demo-tent-weekend-reference.jpg | 1024×1024 | 166535 | `f2db6e106ad17ff0516fc641d94493a78cfc246b688cc54585b06868cf91799c` |
| demo-vase-clear-reference.jpg | 1024×1024 | 124783 | `6b1a5a8d849f92d9f028062b2b235119dac7d9766b30e439a9a85bc0fdfb7d90` |

## 三、候选模型与冻结/下载记录（2026-12-27 核对）

- 官方代码仓库（模型卡所列）：`QwenLM/Qwen3-VL-Embedding`；模型卡 `/models/` 文件内含官方推理脚本 `scripts/qwen3_vl_embedding.py`（SHA-256 `8ffa74a1a6bb759610c57865ea416fd4daf9936cb787520e1112a3e1d547f36a`），随权重一并以锁定 revision 冻结。
- 候选模型：`Qwen/Qwen3-VL-Embedding-2B`（图文统一嵌入，2B 参数；不沿用 deepseek-r1 文本模型）。
- 冻结 revision：`9f2f7e710d6d81056aa5c0a4f04764fec6bb7bda`（`lastModified` 2026-04-16T08:54:25Z）。
- 许可证：`apache-2.0`（模型卡 front matter 与 Hugging Face API 标签一致，非 gated）。
- 权重：`model.safetensors`，4,255,140,312 字节（BF16 2,127,532,032 参数，safetensors totalFileSize 4,255,140,312），HF LFS sha256 `c73fa9caeddeb3ff831d46c085a7a5708343248ca777e90f2d486964464509c1`。
- 官方模型卡配置：`config.json` SHA-256 `9172f55b0b9cce70b7f67b10c58a408ccf3ec15c587e6efd4d5f41631237fded`；Embedding 维度 2048（支持 64—2048 MRL），上下文 32K，last-token pooling + L2 归一化（`1_Pooling/config.json`、`2_Normalize`）。
- 官方模型卡依赖声明：`transformers>=4.57.0`、`qwen-vl-utils>=0.0.14`、`torch==2.8.0`；实际锁定版本见 `scripts/embedding-pilot/requirements.lock` 与第四节运行环境记录。
- 下载源与完整性：本机 `huggingface.co` 与 `github.com` 不可达；权重经 `hf-mirror.com` 与 `modelscope.cn` 并行分块下载，合并后 `model.safetensors` 为 4,255,140,312 字节、SHA-256 `c73fa9caeddeb3ff831d46c085a7a5708343248ca777e90f2d486964464509c1`，与冻结 HF revision 的 LFS 摘要一致（摘要一致即内容绑定到冻结 revision）。其余 17 个快照文件先取 ModelScope 仓库（最新 commit `df0de7617d1dcc3bc263f1ff3c3aa27e4172ba8f`，各文件另有自身 revision，见 ModelScope 文件清单），随后逐一与 HF API 冻结 revision 元数据比对：`tokenizer.json`（11,423,705 字节）的 SHA-256 `def76fb086971c7867b829c23a26261e38d9d74e02139253b38aeb9df8b4b50a` 与 HF LFS 摘要一致；其余 15 个普通文件按内容计算的 git blob SHA-1 与 HF blobId 逐字节一致。`.gitattributes` 的 ModelScope 版本（2227 字节）与 HF 不同，已替换为 hf-mirror 冻结 revision 的 1570 字节版本（SHA-256 `34448b82c17d60fec9b65b1f093c115ddbaadc04beb1b0140b6bfed2e012a930`，git blob `52373fe24473b1aa44333d318f578ae6bf04b49b`）；ModelScope 独有的 `configuration.json` 不在冻结 HF 快照内，已移出模型目录。最终模型目录 18 个文件全部通过 `verify_model_snapshot`（逐个大小/SHA-256 与 HF API 清单一致），快照清单摘要 `35f092c9cae9e2a36919ba79dbf605e7764dce7069d78ca23d169a57e314c72c` 纳入预处理 `config_fingerprint`。

## 四、模型/环境/素材指纹

- 运行时间与原始输出：2026-12-27（`run_started_at` 2026-12-27T09:18:45Z，`generated_at` 2026-12-27T09:19:44Z），原始 JSON `scripts/embedding-pilot/results/pilot-run-20261227.json`（schema `q2-embedding-pilot-v1`，`pilot_id` `q2-embedding-pilot-20261227`），由 `run_pilot.py` 运行前 `validate_ledger` 通过。
- 主机：macOS 26.7.3（Darwin 25.6.0，arm64），Apple M5，统一内存 25,769,803,776 字节（24 GiB）；设备请求 `auto` → 实际使用 **MPS**；dtype 请求 `bfloat16` → 模型参数实际 dtype **bfloat16**（`torch.backends.mps.is_available()` 为 True）。
- 专用环境：Python 3.12.16，venv 位于 `.runtime/q2-embedding-pilot/venv/`（仓库 `.runtime/`，不入库）；`requirements.lock` 固定 **29 个包**，关键版本：torch 2.8.0、torchvision 0.23.0、transformers 4.57.1、qwen-vl-utils 0.0.14、numpy 2.5.5、pillow 13.0.0、safetensors 0.8.0、tokenizers 0.22.2、huggingface-hub 0.36.2、regex 2026.12.28。未修改业务 `.venv`、`apps/api/pyproject.toml` 或 `apps/api/requirements.lock`，未安装系统级依赖。
- 模型快照：18 个冻结文件全部通过 `verify_model_snapshot`（逐个文件大小 + SHA-256 与 HF API 冻结 revision 清单一致，不匹配会在运行前失败）；快照清单摘要 `35f092c9cae9e2a36919ba79dbf605e7764dce7069d78ca23d169a57e314c72c` 纳入预处理指纹。关键文件：`model.safetensors` 4,255,140,312 字节 sha256 `c73fa9caeddeb3ff831d46c085a7a5708343248ca777e90f2d486964464509c1`；`scripts/qwen3_vl_embedding.py` 13,258 字节 sha256 `8ffa74a1a6bb759610c57865ea416fd4daf9936cb787520e1112a3e1d547f36a`；`config.json` 1,570 字节 sha256 `9172f55b0b9cce70b7f67b10c58a408ccf3ec15c587e6efd4d5f41631237fded`；`tokenizer.json` sha256 `def76fb086971c7867b829c23a26261e38d9d74e02139253b38aeb9df8b4b50a`；`preprocessor_config.json` sha256 `d75c1f9f474add87cb0188d43c4fbf5c232d2af64f156fcefc5311089049100d`；`chat_template.jinja` sha256 `a47e6afb389f86f45be7810f17d2686fd42b2bec7ba6e6958abf85845af258c5`。18 个文件的完整路径/大小/SHA-256 见 JSON `model.verified_files`。
- 精度说明：transformers 4.57.1 的 `from_pretrained` 在未传 `dtype` 时默认加载 FP32（即使 `config.json` 声明 `dtype: bfloat16`）；本轮按冻结模型声明与官方命令行默认显式传入 `dtype=torch.bfloat16`，避免以 FP32 误代表候选并记录实际参数 dtype。官方脚本 `F.normalize` 在 BF16 下对输出分量做舍入，实测向量 L2 范数为 0.998534–1.002100（最大偏差 0.002440768），因此 `to_vectors` 的范数校验按 dtype 设容差（bfloat16 1e-2、float32 1e-4）并记录原始 `l2_norm` / `l2_norm_max_deviation`，不修改官方脚本的预处理、池化或归一化逻辑。未显式指定 `attn_implementation`（使用 transformers 对 Qwen3-VL 的默认实现）。
- 预处理参数（JSON `preprocessing`，`config_fingerprint` = `368addcb833b29db7c58aa787c300033dfb5627fcbd972a21941091b8ce255d5`）：`model_repo` `Qwen/Qwen3-VL-Embedding-2B`；`model_revision` `9f2f7e710d6d81056aa5c0a4f04764fec6bb7bda`；`official_script_sha256` `8ffa74a1…`；`model_weight_sha256` `c73fa9ca…`；`snapshot_manifest_sha256` `35f092c9…`；instruction `Represent the user's input.`；`max_length` 8192；`min_pixels` 4096；`max_pixels` 1843200；`image_factor` 32；`total_pixels` 7864320（10×768×32²）；`fps` 1；`num_frames` 64；`max_frames` 64；`pooling` `last_token`；`normalize` true；`dtype` `bfloat16`。
- 素材指纹：15 张合成 JPG 与第二节台账逐一一致（JSON `assets` 含 name/sha256/content_key/bytes/width/height/source/usage_limits，路径为仓库相对路径）；运行前 `load_assets` 校验目录内恰好 15 张 JPG。

## 五、真实测量记录

- 执行命令：`.runtime/q2-embedding-pilot/venv/bin/python scripts/embedding-pilot/run_pilot.py --model-dir .runtime/q2-embedding-pilot/model --output scripts/embedding-pilot/results/pilot-run-20261227.json`；退出码 0；JSON 共 12 条 measurement，状态全部 `ok`，**0 失败、0 OOM、0 超时**；未自动重试、未加预算、未换设备。
- 执行顺序：模型加载 → 单图冷/热 → 短文本冷/热 → 4 张小批次 → 15 张索引 4 批（4/4/4/3 张）→ 改名副本单图 → 10 条查询批次。
- 耗时汇总：模型加载 1.1157s；单图冷 2.4682s / 热 2.2460s；短文本冷 0.0696s / 热 0.0377s；4 张小批次 11.1923s（2.798s/张）；15 张索引 4 批合计 35.3468s（2.356s/张）；改名副本单图 2.2777s；10 条查询批次 1.2365s（0.124s/条）。各阶段实测耗时合计约 56.0s（不含进程启动与快照校验）。
- 向量：全部向量阶段 `vector_dimension=2048`；L2 范数均值范围 0.998534–1.002100，最大单向量范数偏差 0.002440768（BF16 舍入，见第四节）；每个阶段保存向量摘要 `vector_summary`（维度、范数、float32 打包 SHA-256）。
- 内存：MPS `driver_allocated_memory` 峰值 **7,910,768,640 字节（7,544.3 MiB，第 2/4 索引批次后）**；MPS `current_allocated_memory` 峰值 4,255,130,368 字节（4,058.0 MiB，模型权重常驻）；MPS `recommended_max_memory` 19,069,665,280 字节（17.76 GiB），峰值 driver 约占推荐上限 41.48%；进程 `ru_maxrss` 峰值 1,388,118,016 字节（1,323.8 MiB）。驱动分配包含 PyTorch MPS 分配器缓存，不等同于净显存占用；未观察到 OOM/崩溃。
- 改名不变性实测：`demo-tent-light-reference.jpg` 逐字节复制为随机文件名 `rand-cae261ccc317.jpg`。原文件与副本内容键同为 `sha256:38490ddb7eac7c7221b49fc0de0c38b96808bbb42f8aa5eed3a521743bcd1e50`；两次单图编码向量 SHA-256 完全相同（`ce9aa17062e923d4ac1daf17159ca38b573efb9fa7bcb6c91293d6e652e6ad2d`），余弦 1.0，`vectors_exact_match=true`；对照 Q1 词项：查询 `tent` 对原文件名返回 1 项、对随机文件名返回 0 项（Q1 图像候选只看文件名）。
- 失败/OOM 结果：本次唯一真实运行未产生失败或 OOM 记录；失败路径保留机制已由离线回归 `tests/test_run_pilot.py` 覆盖（Recorder 失败记录与 `finish_failed` 失败台账通过 `validate_ledger`）。

### 5.1 分阶段实测（设备 MPS / dtype bfloat16；原始值见 JSON measurements）

| 阶段 | 输入数 | 状态 | 耗时(s) | 向量维度 | L2 范数均值 | 最大范数偏差 | 进程 RSS 峰值(MiB) | MPS driver 峰值(MiB) | MPS current 峰值(MiB) |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 模型加载（官方 Qwen3VLEmbedder） | 0 | ok | 1.1157 | — | — | — | 511.1 | 4744.5 | 4057.9 |
| 单图冷启动（demo-tent-light-reference.jpg） | 1 | ok | 2.4682 | 2048 | 1.000798204 | 0.000798204 | 695.6 | 5887.0 | 4058.0 |
| 单图热调用（同图） | 1 | ok | 2.2460 | 2048 | 1.000798204 | 0.000798204 | 700.2 | 5887.0 | 4058.0 |
| 短文本冷调用（zh-camp） | 1 | ok | 0.0696 | 2048 | 1.002100036 | 0.002100036 | 714.2 | 5887.0 | 4058.0 |
| 短文本热调用（zh-camp） | 1 | ok | 0.0377 | 2048 | 1.002100036 | 0.002100036 | 714.3 | 5887.0 | 4058.0 |
| 4 张小批次 | 4 | ok | 11.1923 | 2048 | 1.000781349 | 0.001855151 | 1172.6 | 6668.2 | 4058.0 |
| 15 张索引批次 1/4（4 张） | 4 | ok | 9.7877 | 2048 | 1.000513251 | 0.001434026 | 1218.5 | 7180.3 | 4058.0 |
| 15 张索引批次 2/4（4 张） | 4 | ok | 9.1646 | 2048 | 0.999749263 | 0.002070207 | 1274.0 | 7544.3 | 4058.0 |
| 15 张索引批次 3/4（4 张） | 4 | ok | 9.1621 | 2048 | 0.998533899 | 0.002440768 | 1275.3 | 7180.3 | 4058.0 |
| 15 张索引批次 4/4（3 张） | 3 | ok | 7.2324 | 2048 | 1.000376193 | 0.000798204 | 1304.5 | 7145.5 | 4058.0 |
| 改名副本单图（随机文件名） | 1 | ok | 2.2777 | 2048 | 1.000798204 | 0.000798204 | 1305.8 | 7145.5 | 4058.0 |
| 10 条查询批次 | 10 | ok | 1.2365 | 2048 | 1.000003149 | 0.002098439 | 1323.8 | 7039.5 | 4058.0 |


## 六、Q1 词项基线 vs 图文向量基线原始对照

- 固定查询集：`scripts/embedding-pilot/queries.json` 10 条（5 中文 + 5 英文，运行前登记，未按结果调整）。
- Q1 词项基线：`scripts/embedding-pilot/lexical_baseline.py` 复现 `apps/api/app/services/task_evidence.py` 的分词/分块/重叠率评分；图像候选只以文件名作为 `text`（Q1 既有行为；image id 前缀 `image.pilot.`）。向量基线：15 张图像内容向量与 10 条查询文本向量的余弦相似度（在 float64 上计算以比较；模型原始输出为 BF16）。
- 原始结果事实（仅记录 15 张小样本，不据此宣称提升，也不用于正式 10 开发 / 20 测试任务集）：
  - 5 条中文查询在 Q1 词项下 `total=0`：图像候选文本为英文文件名，中文查询词项与文件名零重叠，按 Q1 非空查询过滤规则全部被过滤；向量基线对全部 15 张图像返回余弦排序。
  - 5 条英文查询在 Q1 词项下命中 1–3 个含对应文件名 token 的素材（得分 0.333333–0.5，即 3 个查询 token 中命中 1 个或 1/2 个）：`en-tent` 命中 2 张帐篷参考图（向量排名第 4、5，前 3 为露营/户外场景与横幅）；`en-headphone` 命中耳机参考图（向量第 2，数字产品横幅第 1）；`en-keyboard` 命中键盘参考图（向量第 1，桌面套图第 2）；`en-home` 命中 3 张 home/mug 素材（向量第 1、2、3，杯碟场景第 4）；`en-vase` 命中花瓶参考图（向量第 1，家居场景第 2）。
  - 中文向量 Top 1：`zh-camp` 户外横幅图（两张帐篷图第 4、5）；`zh-living` 透明花瓶参考图（家居场景第 2）；`zh-headphone` 数字产品横幅图（耳机参考图第 2）；`zh-desk` 桌面套图（键盘参考图第 2）；`zh-afternoon` 杯碟场景图（家居横幅第 2）。即同主题内容可排在前面，但本小样本中参考单品图并非总是第 1；结果按原始分数如实保留。
- 完整原始得分与排序：JSON `retrieval[]` 每条查询保存 `vector_ranking`（15 项含 rank/asset/content_key/score）、`q1_lexical_returned`（含 query_tokens/total/items）与 `q1_lexical_zero_filled`（15 项按 Q1 评分规则含 0 分项）。下表列出每条查询的向量 Top 5 与 Q1 全部返回项，保留 6 位小数原始分。

### 6.1 逐查询原始对照（每条查询：向量余弦 Top 5；Q1 词项返回项全部列出）

#### `zh-camp` — 户外露营的帐篷和营地

- 向量余弦 Top 5（共 15 项，完整原始分见 JSON `retrieval[].vector_ranking`）：

  | 排名 | 素材 | 余弦原始分 |
  |---:|---|---:|
  | 1 | demo-outdoor-banner.jpg | 0.513672 |
  | 2 | demo-camp-kit-scene.jpg | 0.506788 |
  | 3 | demo-outdoor-scene.jpg | 0.496762 |
  | 4 | demo-tent-light-reference.jpg | 0.400064 |
  | 5 | demo-tent-weekend-reference.jpg | 0.358245 |

- Q1 词项返回（total=0；query_tokens=['和', '和营', '地', '外', '外露', '帐', '帐篷', '户', '户外', '的', '的帐', '篷', '篷和', '营', '营地', '营的', '露', '露营']）：

  - 无（空列表；非空查询按 Q1 规则过滤零重叠，15 项均未返回）。

#### `zh-living` — 客厅里的玻璃花瓶和陶瓷杯

- 向量余弦 Top 5（共 15 项，完整原始分见 JSON `retrieval[].vector_ranking`）：

  | 排名 | 素材 | 余弦原始分 |
  |---:|---|---:|
  | 1 | demo-vase-clear-reference.jpg | 0.329518 |
  | 2 | demo-home-scene.jpg | 0.296120 |
  | 3 | demo-home-banner.jpg | 0.257203 |
  | 4 | demo-cup-saucer-scene.jpg | 0.225446 |
  | 5 | demo-digital-scene.jpg | 0.203466 |

- Q1 词项返回（total=0；query_tokens=['厅', '厅里', '和', '和陶', '客', '客厅', '杯', '玻', '玻璃', '璃', '璃花', '瓶', '瓶和', '瓷', '瓷杯', '的', '的玻', '花', '花瓶', '里', '里的', '陶', '陶瓷']）：

  - 无（空列表；非空查询按 Q1 规则过滤零重叠，15 项均未返回）。

#### `zh-headphone` — 头戴式无线耳机产品图

- 向量余弦 Top 5（共 15 项，完整原始分见 JSON `retrieval[].vector_ranking`）：

  | 排名 | 素材 | 余弦原始分 |
  |---:|---|---:|
  | 1 | demo-digital-banner.jpg | 0.421910 |
  | 2 | demo-headphone-reference.jpg | 0.381349 |
  | 3 | demo-digital-scene.jpg | 0.315968 |
  | 4 | demo-desktop-kit-scene.jpg | 0.221422 |
  | 5 | demo-home-banner.jpg | 0.130390 |

- Q1 词项返回（total=0；query_tokens=['产', '产品', '品', '品图', '图', '头', '头戴', '式', '式无', '戴', '戴式', '无', '无线', '机', '机产', '线', '线耳', '耳', '耳机']）：

  - 无（空列表；非空查询按 Q1 规则过滤零重叠，15 项均未返回）。

#### `zh-desk` — 机械键盘和夜晚创作桌面

- 向量余弦 Top 5（共 15 项，完整原始分见 JSON `retrieval[].vector_ranking`）：

  | 排名 | 素材 | 余弦原始分 |
  |---:|---|---:|
  | 1 | demo-desktop-kit-scene.jpg | 0.467528 |
  | 2 | demo-keyboard-reference.jpg | 0.381055 |
  | 3 | demo-digital-scene.jpg | 0.307489 |
  | 4 | demo-home-banner.jpg | 0.168771 |
  | 5 | demo-camp-kit-scene.jpg | 0.157798 |

- Q1 词项返回（total=0；query_tokens=['作', '作桌', '创', '创作', '和', '和夜', '夜', '夜晚', '晚', '晚创', '机', '机械', '桌', '桌面', '械', '械键', '盘', '盘和', '键', '键盘', '面']）：

  - 无（空列表；非空查询按 Q1 规则过滤零重叠，15 项均未返回）。

#### `zh-afternoon` — 午后窗边桌上的白瓷杯碟和书

- 向量余弦 Top 5（共 15 项，完整原始分见 JSON `retrieval[].vector_ranking`）：

  | 排名 | 素材 | 余弦原始分 |
  |---:|---|---:|
  | 1 | demo-cup-saucer-scene.jpg | 0.422457 |
  | 2 | demo-home-banner.jpg | 0.352903 |
  | 3 | demo-digital-scene.jpg | 0.293551 |
  | 4 | demo-home-scene.jpg | 0.247522 |
  | 5 | demo-mug-daily-reference.jpg | 0.247096 |

- Q1 词项返回（total=0；query_tokens=['上', '上的', '书', '午', '午后', '后', '后窗', '和', '和书', '杯', '杯碟', '桌', '桌上', '瓷', '瓷杯', '白', '白瓷', '的', '的白', '碟', '碟和', '窗', '窗边', '边', '边桌']）：

  - 无（空列表；非空查询按 Q1 规则过滤零重叠，15 项均未返回）。

#### `en-tent` — tent camping site

- 向量余弦 Top 5（共 15 项，完整原始分见 JSON `retrieval[].vector_ranking`）：

  | 排名 | 素材 | 余弦原始分 |
  |---:|---|---:|
  | 1 | demo-camp-kit-scene.jpg | 0.521525 |
  | 2 | demo-outdoor-banner.jpg | 0.516581 |
  | 3 | demo-outdoor-scene.jpg | 0.467091 |
  | 4 | demo-tent-light-reference.jpg | 0.431717 |
  | 5 | demo-tent-weekend-reference.jpg | 0.367008 |

- Q1 词项返回（total=2；query_tokens=['camping', 'site', 'tent']）：

  | 排名 | 图像候选键 | 文本(文件名) | 原始分 |
  |---:|---|---|---:|
  | 1 | `image.pilot.demo-tent-light-reference.jpg` | `demo-tent-light-reference.jpg` | 0.333333 |
  | 2 | `image.pilot.demo-tent-weekend-reference.jpg` | `demo-tent-weekend-reference.jpg` | 0.333333 |

#### `en-headphone` — headphone product

- 向量余弦 Top 5（共 15 项，完整原始分见 JSON `retrieval[].vector_ranking`）：

  | 排名 | 素材 | 余弦原始分 |
  |---:|---|---:|
  | 1 | demo-digital-banner.jpg | 0.438636 |
  | 2 | demo-headphone-reference.jpg | 0.355987 |
  | 3 | demo-digital-scene.jpg | 0.306614 |
  | 4 | demo-desktop-kit-scene.jpg | 0.225370 |
  | 5 | demo-home-banner.jpg | 0.133494 |

- Q1 词项返回（total=1；query_tokens=['headphone', 'product']）：

  | 排名 | 图像候选键 | 文本(文件名) | 原始分 |
  |---:|---|---|---:|
  | 1 | `image.pilot.demo-headphone-reference.jpg` | `demo-headphone-reference.jpg` | 0.500000 |

#### `en-keyboard` — mechanical keyboard desk

- 向量余弦 Top 5（共 15 项，完整原始分见 JSON `retrieval[].vector_ranking`）：

  | 排名 | 素材 | 余弦原始分 |
  |---:|---|---:|
  | 1 | demo-keyboard-reference.jpg | 0.435456 |
  | 2 | demo-desktop-kit-scene.jpg | 0.405488 |
  | 3 | demo-digital-scene.jpg | 0.307827 |
  | 4 | demo-home-banner.jpg | 0.149721 |
  | 5 | demo-digital-banner.jpg | 0.137090 |

- Q1 词项返回（total=1；query_tokens=['desk', 'keyboard', 'mechanical']）：

  | 排名 | 图像候选键 | 文本(文件名) | 原始分 |
  |---:|---|---|---:|
  | 1 | `image.pilot.demo-keyboard-reference.jpg` | `demo-keyboard-reference.jpg` | 0.333333 |

#### `en-home` — ceramic mug home

- 向量余弦 Top 5（共 15 项，完整原始分见 JSON `retrieval[].vector_ranking`）：

  | 排名 | 素材 | 余弦原始分 |
  |---:|---|---:|
  | 1 | demo-home-banner.jpg | 0.546729 |
  | 2 | demo-mug-daily-reference.jpg | 0.488120 |
  | 3 | demo-home-scene.jpg | 0.280320 |
  | 4 | demo-cup-saucer-scene.jpg | 0.198625 |
  | 5 | demo-digital-scene.jpg | 0.195326 |

- Q1 词项返回（total=3；query_tokens=['ceramic', 'home', 'mug']）：

  | 排名 | 图像候选键 | 文本(文件名) | 原始分 |
  |---:|---|---|---:|
  | 1 | `image.pilot.demo-home-banner.jpg` | `demo-home-banner.jpg` | 0.333333 |
  | 2 | `image.pilot.demo-home-scene.jpg` | `demo-home-scene.jpg` | 0.333333 |
  | 3 | `image.pilot.demo-mug-daily-reference.jpg` | `demo-mug-daily-reference.jpg` | 0.333333 |

#### `en-vase` — glass vase flower

- 向量余弦 Top 5（共 15 项，完整原始分见 JSON `retrieval[].vector_ranking`）：

  | 排名 | 素材 | 余弦原始分 |
  |---:|---|---:|
  | 1 | demo-vase-clear-reference.jpg | 0.468906 |
  | 2 | demo-home-scene.jpg | 0.153453 |
  | 3 | demo-mug-daily-reference.jpg | 0.121210 |
  | 4 | demo-home-banner.jpg | 0.120078 |
  | 5 | demo-cup-saucer-scene.jpg | 0.074170 |

- Q1 词项返回（total=1；query_tokens=['flower', 'glass', 'vase']）：

  | 排名 | 图像候选键 | 文本(文件名) | 原始分 |
  |---:|---|---|---:|
  | 1 | `image.pilot.demo-vase-clear-reference.jpg` | `demo-vase-clear-reference.jpg` | 0.333333 |


## 七、已知边界与限制

- 本包只验证候选模型在目标机（Apple M5、24 GiB 统一内存）上的离线可运行性、容量/延迟实测与先导素材上的原始排序对照；不是产品功能，不接入业务 API/页面，不写业务库。
- 本次测量为单机单次运行；MPS 内存/延迟受系统状态、缓存与后台进程影响。BF16 官方 `F.normalize` 输出范数存在约 1e-3 量级舍入偏差，已按原样记录并设置 dtype 对应容差；未在 FP32、CPU、其他显卡或 Windows 上做对照运行。
- 模型快照 18 个文件全部核对冻结 revision 清单；权重分块来自 hf-mirror 与 ModelScope 两个可达镜像，最终整文件 SHA-256 与 HF LFS 摘要一致；小文件先取 ModelScope 后与 HF 冻结元数据逐字节核对，`.gitattributes` 已替换为 HF 版本，ModelScope 独有 `configuration.json` 移出模型目录（详见第三节）。
- 先导与正式 10 开发 / 20 测试任务集隔离；15 张合成图与 10 条固定查询仅用于先导原始记录，不把本台账当作正式检索效果、1680 次生成预算或 RAG 完成依据。
- Q3 起的向量表、混合检索、证据选择、生成适配、生命周期与独立复核均未开始；Q1 双重授权与词项降级路径保持不变。
