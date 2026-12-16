# 详情页结构化编辑、历史与导出设计

## 范围和依据

沿用户持续执行授权及原规划J/D05推进，先完成任务内真实编辑、草稿/私有保存版本、预览/比较/恢复、HTML与资源包导出。引用只读接入探查`.runtime/detail-page-integration-notes.md`。现有detail_page只是“套”分类，原正式提交仍是图片证明，不能据此宣称HTML已交付。本包不改旧提交schema；随后K另做真正artifact提交与品牌验收。保存版本和导出均不改任务状态或验收量。

选择现有React受控字段和结构化区块，不编造富文本引擎。标准库html.escape/zipfile/hashlib复用成熟实现；不新增依赖、网页爬取、外部发布、专业设计工具或AI按钮。不改报告/PPT/任务书/Linear/旧数据，不提交Git。

## 任务、角色与页面

一份详情页文档绑定一个CreatorProductionTask（唯一task_id），该任务必须对应本项目content_type=detail_page交付项。创作者所有者/管理员可编辑；普通成员仅本人负责且可编辑状态任务可编辑；只读及其他成员可读同团队文档/历史/导出，不能写。沿现有团队可见边界，不擅自新建ACL。品牌任何角色不读本方私有文档，未来只读正式artifact提交。

项目/品牌归档、本方收尾、任务非todo/in_progress/changes_requested时只读。写沿brand workspace→creator workspace→project→task并锁后重验角色、任务归属与版本。GET先项目授权再查同任务，foreign404不泄漏；非detail_page交付409 page_delivery_required。任务无需重新创建，原交期/负责人/草稿图片业务不变。

入口为creator项目现有任务详情中的“详情页编辑”，仅该交付类型显示。独立页`/app/{wid}/projects/{pid}/pages/{task_id}`，返回原项目`?task={task_id}`。不增加主导航、不建设空品牌编辑页。登录与本地角色跳转仅放行这一精确嵌套路由，换workspace仍丢弃旧对象ID。

## 数据/0015

父0014_creative_planning；0015_detail_pages增量。

DetailPageDocument={id UUID,task_id FK CreatorProductionTask唯一,project_id FK,creator_workspace_id FK,version正整数,draft JSONB,draft_source_version正整数,created_at,updated_at}。
DetailPageVersion={id UUID,document_id FK,sequence正整数且doc内唯一,request_id UUID且doc内唯一,request_payload JSONB,content JSONB,source_version正整数,manifest JSONB,created_at}；所有保存快照不可变，最多50份。任何文档存在时拒绝有损downgrade；空库upgrade/downgrade/upgrade测试。

PageContent={title非空≤120字,blocks:PageBlock[]≤80}，block.id UUID全局唯一，数组即顺序。四种discriminated union：

```
HeadingBlock={id,type:'heading',text:非空≤120,level:2|3}
TextBlock={id,type:'text',text:≤4000}
ImageBlock={id,type:'image',kind:'shared'|'upload',media_id:UUID,alt:≤200,caption:≤500}
ParametersBlock={id,type:'parameters',rows:[{key:非空≤80,value:≤300,unit:≤30}]最多30条}
```

总JSON UTF8≤128KiB，最多20个image blocks（重复引用只打包一次）。纯文本不允许HTML、URL、自定义CSS/JS字段；输入HTML字符保留为普通文字，不执行。草稿可空blocks，快照至少1block。image必须是当前合作明确共享的Media或同项目CreatorProductionUpload，不能任意品牌catalog、外单上传、远程URL或存储key。

每份快照冻结对应唯一图片manifest，项={kind,id,name,mime_type,size,sha256}，name由服务端kind+UUID及安全扩展名构成，不用用户文件名作ZIP路径。创建快照时实际读取已授权文件、计算SHA256并验证全部图片合计≤24MiB，失败整次拒绝，不留半成品。导出时再核验当前授权、大小/哈希和文件存在，已撤销共享不能借旧快照继续导出；历史已下载副本无法追回。文件沿用已有不可变图片存储，不新增复制或公开URL。

## 固定API

base=`/api/v1/workspaces/{wid}/production/projects/{pid}/tasks/{tid}/page`。仅production，现有Origin/session守卫不变。

GET空文档也返回200 PageWorkspace：
```
project_id UUID,task_id UUID,cooperation_id UUID,version int(空0),
task_version int,project_version int,source_version int,
draft_source_version int|null,draft PageContent|null,
versions PageVersionOut[](sequence倒序≤50),
can_edit bool,can_snapshot bool,locked bool
```
PageVersionOut={id,sequence,content,source_version,manifest:PageManifestItem[],created_at}，不输出request身份/存储key。

- GET `/images?kind=all|shared|upload&limit=24&offset=0`（limit1..100,offset≥0），PageImagePage={items:PageImageOut[],total}。PageImageOut={id UUID,kind shared|upload,filename str,width int,height int,mime_type str}，共享图按snapshot顺序再本项目upload按created_at/id倒序，分页稳定。不扫描磁盘、不列其他项目，仅读元数据。没有此列表的既有能力，作为本包明确新增。
- POST `/draft` body={version:int≥0,task_version:int≥1,project_version:int≥1,source_version:int≥1,content:PageContent}，首版0创建唯一document，其后更新，200返回PageWorkspace。所有版本与当前source检查；bump doc/task/project及审计同事务。保存不更新图片证明草稿或任务状态。
- POST `/versions` body={version,task_version,project_version,source_version,request_id UUID}，把已保存draft及manifest冻结为私有保存版本，200返回PageWorkspace。锁后同key同完整请求返回当前workspace、不再增加snapshot；异body409 page_request_conflict。新快照要求doc/draft/current source与所有版本一致、非空、图片有效/合计≤24MiB、总数<50；bump doc/task/project，审计同事务。成员本人可保存快照，因为这不是对外提交。
- GET `/versions/{vid}/export/html` 导出自包含HTML（图片data URL）attachment。
- GET `/versions/{vid}/export/zip` 返回index.html+assets/受控文件名+manifest.json+README.txt，attachment。HTML的title、每段文字、alt/caption/参数通过html.escape，固定响应式CSS，没有脚本、表单、外链或API/Cookie/token。标准库zipfile打包、有界内存，先完整验证资源再输出，不返回缺图的半包。真实HTML可离线打开；ZIP解压直接打开index.html。文件名由UUID生成，no-store/nosniff，不将不可信HTML放到app同源inline执行。

图片显示/上传复用已有项目POST`/uploads`、GET`/uploads/{id}`及cooperation媒体路由；不新开上传通道。新页面只能选择本身有授权的image，上传后再写具体block；保存图片不代表页面版本已保存。

错误：page_not_found404,page_delivery_required409,page_version_conflict409,page_source_conflict409,page_request_conflict409,page_reference_invalid409,page_empty409,page_snapshot_limit409,page_export_limit409；沿用forbidden403/project_locked/task_locked、invalid_input422/storage_unavailable503。导出文件丢失/摘要不符拒绝，并用page_reference_invalid或既有storage错误，不能静默跳图。引用foreign按不泄漏策略404或page_reference_invalid（统一该引用错误，不含真实对象信息）。

## 前端固定接线

`DetailPagePanel({base:string})`，base为原production project路径，另传`taskId:string`；面板构造`${base}/tasks/${taskId}/page`。parent wrapper提供“返回制作任务”，面板h1“详情页编辑”。使用真实生成schema别名，不碰手写generated文件。

工作台：页名/区块序列，新增四类区块、移除/上下排序、参数行，选择共享图/制作图（分页/来源筛选）及现有上传。预览由React安全渲染（不用dangerouslySetInnerHTML），面板内预览或页签；保存草稿、保存版本都先确认。历史选版、双版文本/区块预览比较；“载入此版”仅将历史内容带入本地待保存草稿，需确认并保留原历史，不能一点击就覆盖服务端。导出按具体snapshot UUID，不导出未保存的内存稿。

未保存离页保护沿原事件/链接/beforeunload；刷新保留已保存稿。本地未保存内容无跨设备保证。409禁旧确认并刷新、保留输入，用户重核对后才写；snapshot结果不明保留原key/body重试。页面/身份/权限变化abort+generation、GET/POST共同doc/task/project三版本单调，不能重现I已修回退。输入期间busy禁退出/重复，UI不显示尚未工作的AI/正式提交按钮。

视觉沿现有shell、克制中性和Lucide；不是卡片套卡片，编辑页连续工作区，个别重复block可有≤6px边界。图片真实呈现，选不到不拿演示图冒充。工具栏自然换行，390/1024整页横溢0；四尺寸真实截图独立审查。保存/导出不是正式交付：成果版本可供随后K artifact流程引用，但本包不假改原提交接口/验收状态。

## 验收与归属

backend worker仅apps/api及.runtime/detail-page-backend-report.md；UI worker仅components/detail-page/*、detail-page*.test.mjs、tests/e2e/detail-page-ui.spec.ts及.runtime/detail-page-ui-report.md。parent做路由/任务入口/精确导航/生成类型/真实迁移/业务E2E/唯一文档，review只读。0015实际应用后不得再修改升级体，后续schema另迁移。

真实PG先RED：四creator角色/外部品牌拒读/跨单task、source/version/关闭/交接、严格block/schema/文本转义、三种资源scope、manifest真哈希/缺文件/篡改/总包上限、同key并发、版本不可变/恢复不改旧、迁移有损拒绝、审计失败回滚。真实E2E从detail_page简报确认合作→安排本人任务→从任务进入→编四种block+真实图→保存/刷新→预览/版本→修改/历史比较/载入/重新保存→下载HTML/ZIP并检查解压图实际呈现且无API依赖；多角色及取消/冲突/离页；旧image/creative/milestone全回归。备份和原指纹后0015、仅verified9002重载；不修改原数据/学校材料。
