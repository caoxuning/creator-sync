# J/K缺口定点复验

后续用户授权补齐，最新实现及放行证据见[三项缺口闭合](2026-11-19-JK-completion.md)。本文保留补齐前的失败事实，不作为当前仍缺实现的结论。

日期2026-11-19。按原完整规划J/K条款核查，仅验证，不补建子系统、不改原业务数据。PowerShell7实测7.6.9；真实PostgreSQL随机schema与隔离API，无伪造业务响应。

## 结论

| 范围 | 新证据 | 结论 |
|---|---|---|
| J编辑、历史、预览与HTML/ZIP | 12项PG通过；浏览器从空白制作四类区块、两版比较、恢复、离线HTML/解包ZIP图片解码与XSS断言通过 | 人工路径通过 |
| J局部生成正式接入点 | PageContent引用仅内容校验、保存、预览和导出；编辑器change为人工编辑函数；TaskEvidencePanel仅检索，没有生成输出回写回调/协议 | 当前没有可验收的正式联结，待补接入点，不要求提前完成Q模型生成 |
| K现有审阅与变更 | 8项PG通过；真实浏览器版本反馈与英文页双边变更通过 | 已实现子范围通过 |
| K视频时间点反馈 | OpenAPI缺入口；FeedbackTarget只有image/block，工作区仅images/blocks；D04-16仍planned | 缺实现，范围断言失败，不是只缺验证 |
| K私有履约争议 | 合作接口缺争议创建/处理入口，生产模型与审阅组件未找到履约争议记录；D04-15仍planned | 缺实现；公开投诉不能替代 |

正式接入点不等于马上调用模型，但应明确输入/输出、目标区块及版本、结果校验与回写边界。不能凭通用PageContent类型算完成。J此项是代码接线核查，不是假称运行了生成/失败回退。K两项负向测试只检查能力入口存在性；结合schema、模型、前端与范围记录确认缺实现，路径字符串检查不能替代功能完成后的行为验收。

## 实际执行

在项目目录读取既有环境，不输出凭据：

```powershell
. ./scripts/common.ps1
Read-LocalEnvironment
$env:TEST_DATABASE_URL=$env:DATABASE_URL
$env:PYTHONPATH='apps/api'
& ./.venv/Scripts/python.exe -m pytest apps/api/tests/test_acceptance_j_20261117.py apps/api/tests/test_acceptance_k_20261117.py -q --tb=short --junitxml=.runtime/jk-reverify-20261119.xml
```

同一完整批次20通过、2失败、0跳过，70.16秒，exit1。J12通过，K8通过/2失败。失败为test_k_video_timepoint_required、test_k_private_dispute_required。未xfail、未删除；日志`.runtime/jk-reverify-20261119.log`与XML保留。本次不再沿用17日跨次逐项统计。

```powershell
$env:WEB_BASE_URL='http://127.0.0.1:9001'
$env:J_MANUAL_HOLD='0'
& ./node_modules/.bin/playwright.cmd test tests/e2e/acceptance-j-20261117.spec.ts tests/e2e/acceptance-k-20261117.spec.ts --output=.runtime/jk-browser-20261119 --reporter=list
```

浏览器2通过、0失败/跳过，21.6秒，exit0；日志`.runtime/jk-browser-20261119.log`。只用platformFixture隔离真实API，不用原public业务夹具。两场景验证现有能力，不含不存在的视频/争议交互。所有测试会话已结束。

## 定位与剩余

- `apps/api/app/page_schemas.py:59`：PageContent内容类型，不是生成provider。
- `apps/web/src/components/detail-page/panel.tsx:98`：人工change；`:174`挂载资料检索。
- `apps/web/src/components/task-evidence/panel.tsx:8`：只有endpoint/sourceVersion输入，无生成输出回调。
- `apps/api/app/feedback_schemas.py:44`：ImageTarget/BlockTarget联合类型。
- `docs/architecture/01-scope-trace.md:120`、`:121`：D04-15/16 planned。

J整体尚未满足原全部工作条款，K整体未通过；下一实施应补明确接入协议、正式版本视频时间点反馈与人工履约争议记录，再验证正常/异常、版本和跨方权限，而非反复重跑图片测试。本轮不改业务逻辑、迁移、依赖、角色授权、学校材料或Linear；原Next/发布风险、六链和角色进度不变。
