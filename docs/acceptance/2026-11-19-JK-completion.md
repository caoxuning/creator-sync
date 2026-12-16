# J/K三项缺口补齐与专项验收

日期2026-11-19。承接同日复验及用户“逐一补齐”授权，验收顺序J接入协议、K视频批注、K私有履约争议。原规划范围不删减，不以真实模型或自动仲裁作前提。

## 结论与入口

| 原缺口 | 实现与本轮证据 | 结论 |
|---|---|---|
| J局部生成正式接入点 | DetailPagePanel可注入typed provider；请求固定账号/工作区/项目/任务、四类版本与目标区块，返回先校验再预览确认，只形成未保存局部草稿；失败、取消、过期或本地修改不覆盖 | J业务专项通过；真实模型未配置、默认不显示生成入口 |
| K视频时间点批注 | 创作者短视频任务上传并确认正式交付；品牌原“批注与处理”原生播放，按毫秒批注、点击定位；版本/权限/终态校验及受控Range；同一证明不重复计量 | K新增范围专项通过 |
| K私有履约争议 | 双方普通合作详情集成发起、讨论、人工处理、重开和只追加历史；分页及当前管理者权限，未解决争议阻止新收尾归档 | K新增范围专项通过；非自动仲裁/对方签署 |

J原人工编辑/保存/版本/导出，以及K原图片/区块反馈、变更、终止、独立归档继续有跨流回归，不以新功能替代旧流程。用户操作详见功能说明56—58，接口约定见module-01-contract。

## 实际验证

全部Windows命令使用PowerShell7全路径及login=false。PG先读取scripts/common.ps1的本机环境，设置TEST_DATABASE_URL=DATABASE_URL、PYTHONPATH=apps/api；API测试通过conftest随机test_UUID schema及真实Alembic head升级，不使用SQLite/create_all冒充迁移。浏览器正式链只用platformFixture隔离真实API，不调用写public的legacy fixture，不伪造业务响应。

| 批次 | 结果与证据 | 范围说明 |
|---|---|---|
| 父级J/K+视频+争议+既有反馈整合 | 109 passed、0失败/跳过，383.89秒；`.runtime/jk-closure-parent.xml/log` | 单次完整批次，发生在独立复核AAC修复前 |
| 音轨漏洞修复后视频专项 | 21 passed、0失败/跳过，51.52秒；`.runtime/jk-video-final.xml/log` | 16既有视频+5真实音视频时间线，和109有交集，不累加 |
| 修复后父级真实浏览器最终批次 | 3 passed、0失败/跳过/flaky，55.52秒；`.runtime/jk-closure-browser-final.json/log` | J从空白编辑/离线导出、视频上传播放/像素/时间点与取消、双边争议/历史/归档阻碍 |
| J生成协议与原编辑器契约UI | 91 passed，其中33新增；`.runtime/J-generation-ui-report.md` | 真实React+合成HTTP，不是PG或真实模型；采用本地稿与确认保存分别断言 |
| J纯协议/内容Node | 13 passed（7新增协议+6既有内容） | 同次执行，含NUL、单次采用、防篡改、错版/权限、非法区块、图片替换与取消 |
| 前端Node全集（最后门禁接线前） | 391 passed、14需专用环境跳过，0失败；`.runtime/jk-web-tests-integration.log` | 不将跳过说成已测；最终接线另核对 |
| 独立争议与视频 | 争议21PG/66相邻PG/1浏览器；视频16PG/1浏览器 | 与父级批次大量重叠，不作累计总数 |

复现主批次：`python -m pytest test_acceptance_j_20261117.py test_acceptance_k_20261117.py test_formal_videos.py test_cooperation_disputes.py test_submission_feedback.py`（路径在apps/api/tests）；修复后为`test_formal_videos.py test_video_probe_timeline.py`。最终浏览器为`acceptance-j-20261117.spec.ts formal-video.spec.ts cooperation-disputes.spec.ts`，WEB_BASE_URL为本机9001。所有需要的执行会话须收集退出后才登记完成。

## RED/GREEN与独立复核

- J先出现缺模块的RED；实现后协议6通过。新增NUL文本用例再RED，补与服务端一致的输入校验后7协议通过。UI注入前缺入口的RED保留于专属报告；注入仅发生在测试harness，未添加产品假模型。
- 视频缺API时2失败；缓存头测试把重复no-store误判，改为检查安全指令而不修改既有安全middleware。正式证明重复使用曾RED，已补同项目待审/已验收身份保护。多次浏览器失败记录保留，不冒称首轮成功；较早green日志曾被覆写，后续r5—r8及final分路径保留，不以不存在的日志作证。
- 解码最初继承服务stdin导致Windows venv启动器等待。真实浏览器复现startup超时后，改为stdin=DEVNULL并对超时的本次进程树终止；保留20秒限时，不放大超时。遗留解码进程核查0个，未停止原API或无关进程。
- 独立复核确认AAC可比视频晚开始或更长：原probe只计算视频，65秒才开始的音轨被错误收成2000ms。真实样本先RED；修复为全允许轨道实际解码/时间线计算及容器、采样/帧数边界，五例覆盖纯视频、正常AAC、较长音轨、5秒偏移和65秒超限。复核者确认该P2已关闭。
- 争议API/UI缺入口、历史无界、NUL和中文归档提示均有失败后修复记录。真实PG验证只追加触发器、并发、重放、等锁后成员变化、审计回滚和终态，不据按钮存在宣称完成。
- 既有反馈两项旧迁移测试被0031有效期保护阻断。按仓库已有、强制test_schema的`_migration_head.run_revision`适配为0017历史revision body测试，保留行/表守恒与有损拒绝断言，不清空报价、不放松迁移保护。该辅助不是全Alembic链降级证明；新head完整升级由每例随机库执行。适配后2项通过并纳入109整合批次，原85通过/2失败日志保留。

J代码/截图由非实现者复核，无确认P1/P2；K跨任务/版本、文件、权限、数量、终态与锁顺序独立复核无其他P1/P2。实际查看390/1024的J建议确认、争议历史/确认，以及视频真实帧与时间点确认；最终视频补1024宽。界面测量无横向溢出，不推定全站所有状态已验收。

## 迁移、依赖与原数据

已先用backup-project.ps1完成public dump目录校验及3916媒体逐个散列校验，保留`.runtime/backups/before-jk-gaps-20261119-010112`。新0033/0034在真实隔离库验收后应用本机public至0034_cooperation_disputes。四新表空，不播种真实合作/视频/争议，也不初始化管理员。父级metadata与新约束同步，仍保留PageArtifact不可携带image media_ids的旧限制。

`.runtime/jk-public-migration.log`及`jk-original-final.log`确认：简报10、报价11、项目6、任务18、提交14、变更3的旧散列全部不变，原财务/成果/会话/治理/公共管理员仍0。9002已读取新路由且health/ready为true，9001同源界面继续使用；未改学校材料、Linear或Git。

项目依赖只新增固定`av==19.0.2`并保持其他锁定版本；pip check无破损。使用[官方PyAV发行](https://pypi.org/project/av/19.0.2/)的FFmpeg二进制轮子，不安装系统FFmpeg/不重启。当前接收32MiB、60秒、H.264 MP4、可选AAC，最大2073600像素/3600视频帧；音轨有限采样率/声道/帧数/样本数，解码子进程限时20秒。不是剪辑、转码或全格式媒体平台。

## 放行边界

最终接线后工程核对：前端Node392通过、14项专用环境条件跳过、0失败（`.runtime/jk-web-tests-final.log`）；TypeScript noEmit通过；项目中心3个真实浏览器核对通过（`jk-center-browser.log`），J/K显示已验证、N/O/P保持未放行、角色分子不变。现行架构校验0错误：50页面、284API（282业务+2健康）、82表/916字段；此为源码映射，不是发布或完整角色证明。

JK-closure-gate.json独立记录本次已复核关键产物散列，缺失或变化返回待核查。不重签因共享模型/类型/依赖变化而失效的旧A—I或L/M快照；旧日通过事实保留，新的兼容与冷环境/依赖验证需独立复验。A现行设计清单重新生成仅确认源码映射，不是业务验收。

J不宣称真实模型已运行；K单方记录解决不是双边裁决，正式终止/归档后保留只读历史，不自动解决旧争议。N/O迁移待复验、P逾期统计问题、Q暂停、Next安全/构建保留项、六链partial及品牌0/4/创作者0/4/平台0/1均不由本次自动解除。
