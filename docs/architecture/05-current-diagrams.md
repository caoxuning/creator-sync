# A包：现行架构与功能图

核对基准：2026-11-11；11月16日按B/D/E/F、11月17日按G/H/I实际业务维护；2026-12-28按Q3/Q4混合检索、Q5局部生成建议与Q6生命周期收口维护Q相关图示。实线表示现行职责或依赖，灰色虚线为尚未实现组件；独立Worker栈与原本机同步兼容模式并存，不能混称同一部署。图示职责不等于业务模块整包放行。完整操作与缺口见[范围追踪](01-scope-trace.md)，字段和外键见[数据字典](generated/04-data-dictionary.md)。

## 图A1 系统上下文与信任边界

```mermaid
flowchart TB
  B[品牌工作区<br/>所有者 / 管理员 / 成员 / 只读]
  C[创作者工作区<br/>所有者 / 管理员 / 成员 / 只读]
  P[独立平台管理员]
  subgraph APP[" "]
    WEB[Next.js 前端 · 本机9001<br/>工作区路由 / 同源API代理]
    API[FastAPI 模块化单体 · 本机9002<br/>会话 / 当前成员 / 归属与跨方授权]
    PG[(PostgreSQL<br/>业务 / 会话 / 版本 / 审计)]
    FILE[本地私有文件目录<br/>受控上传 / 下载 / 导出]
    WEB -->|Cookie与同源写请求| API
    API -->|事务与版本检查| PG
    API -->|授权后读写| FILE
  end
  B --> WEB
  C --> WEB
  P --> WEB
  DEV[本机开发者] --> DOC[开发资料中心 /dev/project<br/>只读固定白名单文档 · 生产禁用]
  DOC -->|独立于业务数据库| WEB
```

外框为当前应用边界。来源：`apps/api/app/main.py`、`middleware.py`、各路由与服务，`apps/web/src/app`、`next.config.ts`。开发资料中心读取仓库文档，不读取用户业务素材、密钥或运行凭据；生产环境门禁仍需R部署时复验。

## 图A2 八域功能结构与支撑能力

```mermaid
flowchart TB
  ROOT[品牌内容合作平台]
  ROOT --> D01[D01 品牌与商品<br/>品牌 / 商品 / SKU / 参数<br/>有效图片 / 来源版本 / 下游关联]
  ROOT --> D02[D02 内容计划<br/>计划清单 / 日历 / 转需求<br/>分批制作 / 进展汇总]
  ROOT --> D03[D03 服务与供需<br/>公开资料 / 服务分类 / 作品套餐<br/>咨询 / 公开需求 / 申请 / 邀请]
  ROOT --> D04[D04 合作与项目<br/>总体项目 / 单笔履约 / 任务<br/>提交审阅 / 变更 / 双签终止 / 归档]
  ROOT --> D05[D05 策划与制作<br/>创意策划 / 脚本分镜<br/>详情页区块 / 版本 / 导出]
  ROOT --> D06[D06 资源与排期<br/>成员能力 / 人员设备场地<br/>日历 / 预约 / 冲突检查]
  ROOT --> D07[D07 成果资产<br/>验收入库 / 授权范围<br/>成果关联 / 复用 / 下载]
  ROOT --> D08[D08 预算与费用<br/>预算 / 应收应付 / 部分收付<br/>凭证 / 变更关联 / 汇总]
  SUPPORT[S00 共同支撑<br/>账户工作区与角色 / 消息通知<br/>平台治理 / 审计 / 文件 / 运行保障]
  ROOT --> SUPPORT
  Q[Q智能辅助 · Q1词项基线＋Q3/Q4混合检索与向量索引<br/>Q5本机局部生成建议 · Q6终止关闭/过期清理/运行观测]
  ROOT --> Q
```

这是职责划分，不是按框数计工作量。每域具体动作、现行表/API/页面、状态及缺口在功能ID清单中逐项登记；无法使用的功能保留为`planned`，部分能力为`partial`。图中域编号采用本包功能清单；跨域链路见U01—U06，原A—S工作包映射见范围说明。

## 图A3 模块依赖与运行组件

```mermaid
flowchart LR
  AUTH[账户 / 工作区 / 当前角色]
  DATA[商品资料 / 来源版本]
  PLAN[计划 / 简报]
  MARKET[作品服务 / 咨询申请]
  DEAL[合作 / 报价明细与有效期<br/>候选比较 / 双方确认]
  EXEC[执行项目 / 交付项 / 任务]
  MAKE[策划 / 排期 / 详情页]
  REVIEW[提交 / 审阅 / 双方变更]
  CLOSE[账务 / 成果 / 归档]
  MSG[业务消息 / 通知 / 审计]
  AUTH --> DATA
  DATA --> PLAN
  PLAN --> DEAL
  MARKET --> DEAL
  DEAL --> EXEC
  EXEC --> MAKE
  MAKE --> REVIEW
  REVIEW --> CLOSE
  TERM[正式终止<br/>双方管理者签署 / 再核阻塞]
  EXEC --> TERM
  TERM -->|保留已验收 / 释放未履行| PLAN
  TERM -->|历史只读 / 不自动改账| CLOSE
  EXEC --> MSG
  REVIEW --> MSG
  Q1[Q1授权资料与词项基线＋Q3/Q4回环嵌入/混合检索<br/>Q5本机局部生成建议 · Q6生命周期与运行观测]
  EXEC --> Q1
  WORKER[Celery Worker / beat / Redis<br/>独立Linux栈 · B冷运行已验收]
  DATA -->|持久回收义务| WORKER
  subgraph FUTURE[后续组件]
    OBJECT[S3对象存储 · 迁移候选]
    VECTOR[OCR / ANN索引 / 外部生成API · 尚未实现]
  end
  classDef planned fill:#fafafa,stroke:#9a9a9a,color:#555,stroke-dasharray:5 5
  class OBJECT,VECTOR planned
```

现有API路由包括`catalog`、`content_plans`、`marketplace`、`cooperations`、`production`、`creative_planning`、`detail_pages`、`resource_scheduling`、`finance`、`accepted_library`、`messaging`、`inbox`、`public_governance`等；它们运行在同一FastAPI应用，不是图中每个框部署一个服务。当前没有连接到FUTURE的运行箭头。

## 图A4 两条采购路径与共同执行边界

```mermaid
flowchart TB
  INPUT[品牌内容计划 / 已确认商品与参考资料]
  INPUT --> PUB[公开需求 · 创作者申请]
  INPUT --> SERVICE[浏览服务套餐 · 发起咨询]
  PUB --> INVITE[品牌选择创作者并邀请]
  SERVICE --> INVITE
  INVITE --> QUOTE[创作者接受邀请并报价<br/>计价行 / 可选项包含与排除 / 独立有效期]
  QUOTE --> CHECK{品牌确认当前报价?}
  CHECK -->|否 / 要求修订| QUOTE
  CHECK -->|确认| FREEZE[固定报价明细与咨询来源<br/>记录约定快照与单笔合作]
  FREEZE --> EXEC[建立执行项目与交付基线]
  EXEC --> TASK[分配制作任务 / 确认来源版本]
  TASK --> SUBMIT[制作草稿 / 选择成果正式提交]
  SUBMIT --> REVIEW{品牌分项审阅}
  REVIEW -->|退回附修改意见| TASK
  REVIEW -->|验收| GATE{归档条件均满足?}
  GATE -->|否| BLOCK[展示未完交付 / 待变更 / 交接等阻塞项]
  BLOCK --> TASK
  GATE -->|是| ARCHIVE[成果登记 / 费用核对 / 归档保留历史]
  INVITE -.-> ERR[异常保持原状态并提示<br/>过期撤销 / 重复处理 / 服务下架<br/>角色失效 / 版本冲突]
  CHECK -.-> ERR
  REVIEW -.-> ERR
```

图示主干不新增接口；导出是可选操作，不是正式提交的前置条件，也不替代提交。并非所有失败都回到制作，阻塞项应由对应角色进入实际处理入口。11月16日补齐的正式终止是独立双签流程，未完成提交/变更/活动排期先处理，已验收保留；争议已由 K 专项实现留痕（D04-15、U05-S10），见[六链设计](06-user-journeys.md)。总体项目可以组织多笔合作，单笔执行项目不能替代总体项目。

## 图A5 图文资料与多轮修改边界

```mermaid
flowchart LR
  CURRENT[当前有效约定与来源版本]
  ACCESS[当前成员 / 合作关系 / 共享授权过滤]
  EVIDENCE[Q1/Q3/Q4授权任务资料混合检索与证据选择<br/>终止关闭 · 显式降级 · 近重复合并]
  QGEN[Q5本机回环局部生成建议<br/>仅提案预览与人工采用]
  HUMAN[当前人工创作 / 区块编辑]
  SUBMIT[正式提交版本<br/>绑定任务与来源]
  REVIEW[审阅与修改意见]
  UPDATE[确认后的业务变更<br/>生成新来源或约定版本]
  CURRENT --> ACCESS --> EVIDENCE --> HUMAN --> SUBMIT --> REVIEW
  EVIDENCE -.-> QGEN
  QGEN -.->|仅建议| HUMAN
  REVIEW -->|约定内退改| HUMAN
  REVIEW -->|涉及新条件| UPDATE --> CURRENT
```

本图替代只有图题、没有图的技术流程表达；仅用于当前设计目录，不自动修改开题报告。当前可核查的是授权、来源版本、Q1词项基线、Q3/Q4混合检索与证据选择及Q5本机局部生成建议；Q5只产生可预览、人工采用的提案，不自动写草稿、保存或提交。外部生成API、ANN/OCR和多轮显式条件状态仍未实现；模型输出必须先成为草稿并经人工确认，不能直接验收或改写约定。

## 图A6 核心ER：采购与交付外键视图

```mermaid
flowchart TB
  engagements[engagements<br/>总体项目 · PK id]
  brand_briefs[brand_briefs<br/>需求 · PK id / FK engagement_id]
  cooperations[cooperations<br/>协商 · PK id / FK brief_id / project_id]
  brand_projects[brand_projects<br/>单笔履约 · PK id / FK brief_id / proposal_id]
  brand_deliverables[brand_deliverables<br/>交付项 · PK id / FK project_id]
  brand_tasks[brand_tasks<br/>审阅任务 · PK id / FK project_id / deliverable_id]
  brand_submissions[brand_submissions<br/>正式提交 · PK id / FK task_id / deliverable_id]
  brand_briefs -->|engagement_id| engagements
  cooperations -->|brief_id| brand_briefs
  cooperations -->|project_id| brand_projects
  brand_projects -->|brief_id| brand_briefs
  brand_deliverables -->|project_id| brand_projects
  brand_tasks -->|project_id| brand_projects
  brand_tasks -->|deliverable_id| brand_deliverables
  brand_submissions -->|task_id| brand_tasks
  brand_submissions -->|deliverable_id| brand_deliverables
```

箭头从外键所在实体指向被引用实体，省略复合外键中的工作区/品牌作用域字段，完整约束见字典；不从省略图推断可空性或业务基数。`cooperations`保存协商上下文，`brand_projects`是确认后的单笔履约记录，两者不是各一份独立订单。

## 图A7 核心ER：创作版本与来源

```mermaid
flowchart TB
  brand_projects[brand_projects<br/>单笔履约 / 当前来源版本]
  brand_source_versions[brand_source_versions<br/>来源历史 / snapshot / version]
  detail_page_documents[detail_page_documents<br/>任务草稿文档]
  detail_page_versions[detail_page_versions<br/>固定详情页版本 / document_id]
  page_artifacts[page_artifacts<br/>导出物 / version_id]
  brand_submissions[brand_submissions<br/>正式提交 / artifact_id / source_version]
  brand_source_versions -->|project_id| brand_projects
  detail_page_documents -->|project_id| brand_projects
  detail_page_versions -->|document_id| detail_page_documents
  page_artifacts -->|version_id| detail_page_versions
  page_artifacts -->|project_id| brand_projects
  brand_submissions -->|artifact_id| page_artifacts
```

`source_version`是版本值与业务校验，不虚构到`brand_source_versions.id`的数据库外键；图中只画元数据存在的真实FK。制作任务、成员、资源、费用、公开治理等更多关系见[分域外键图](generated/05-domain-er.md)。该图由实际元数据生成，不能代替数据库迁移与运行数据一致性验证。
