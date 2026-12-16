# 详情页成品正式提交与验收

## 依据与范围

用户授权沿原规划持续实施；本包衔接已验收I/J与原K/U04的“制作→正式提交→返修→验收”。J保存版本/下载不是正式交付。本包把选定的真实详情页保存版本冻结为明确的detail_page artifact，接入既有BrandSubmission、镜像任务、品牌审阅、数量和收尾，不复制一套验收状态机。

采用已验证图片文件复制与MediaCleanup补偿路径：正式提交时冻结content/source/manifest，并把全部选中图片复制成新的品牌侧Media、关联BrandSubmissionMedia作为本次交付的资源。不是把HTML伪装成图片；图片只是该artifact资源，artifact自己有明确类型和文档内容。这样避免新ZIP存储通道、Blob数据库或不兼容清理器，品牌不读创作者私稿/原始uploads。HTML/ZIP按冻结内容和交付资源即时导出，不依赖后来私有草稿或原图授权。

不实施专业剪辑、真实收费、跨项目复用或区域批注；其余K/L等继续按原规划。图片旧提交保持原契约和规则，不能借artifact空载荷绕过。报告/PPT/任务书/Linear/旧数据和Git不改。

## 业务和权限

- creator owner/admin可选一个本任务已保存、当前source有效的详情页版本正式提交；member只能制作/保存私有版本，不能对外提交；viewer仅读。任务当前负责人须仍为本方有效非只读成员，任务状态仅todo/in_progress/changes_requested，项目/品牌有效且未收尾。
- 每份详情页artifact固定申报1套，由服务端赋值；不能把一份页面申报多套。多套使用不同制作任务分别履约；图片证明旧分支不改。
- 正式提交需要明确确认，展示目标任务、版本号/标题、来源、1套及对外共享资源范围；有未保存本地修改时不可提交，先保存。取消0写，409锁旧确认并刷新，未知结果重试同原request_id/body。
- 成功后原任务/品牌镜像进入submitted。品牌owner/admin沿原review接口确认或退回；成员/viewer不能验收。只有品牌真实接受的BrandSubmission计1套；保存、导出、提交待审都不增加已验收数量。
- 退回后继续原任务修改、保存新版本和再提交，新正式sequence保留旧artifact。原草稿变动、源图删除/授权改变不反向改变已提交资源；新的正式提交仍检查当前授权和source。品牌审核仍检查当前source/数量和版本，不能接受过时依据。
- 双方团队当前成员只能读取本方确实参与的正式submission artifact；品牌不读取其他私有版本或项目全部uploads。归档后的正式交付历史仍可读。下载的历史副本不能追回。

## 0016与不可变数据

父0015_detail_pages；新0016_page_artifacts。

PageArtifact={id UUID,project_id FK,task_id FK CreatorProductionTask(同project复合约束),creator_workspace_id FK,version_id FK DetailPageVersion,version_sequence int,source_version int,content JSONB,manifest JSONB,content_sha256 str64,request_id UUID,request_payload JSONB,created_at}。task/request唯一；request_payload加入URL version_id，完全一致才可重放。content_sha256为规范化文档/来源/公开manifest的摘要，不冒充每次ZIP文件字节摘要。

内部manifest每项沿J字段{kind,id,name,mime_type,size,sha256}另加published_media_id UUID，绑定本次复制的品牌Media。API不输出published_media_id或storage_key。原content里的kind/source id只用于受保护artifact图像路由，不授予原私图读取权限。最多20唯一图/24MiB，沿J标准库renderer/exporter及哈希检查。

BrandSubmission增加nullable artifact_id FK且唯一，旧行null。CreatorProductionSubmission增加同样nullable artifact_id FK唯一，并把旧1..10 images约束替换为：artifact_id为空时media_ids仍1..10；artifact_id非空时media_ids必须[]。两端同一次正式记录绑定同一artifact；资源图片放BrandSubmissionMedia，不放creator旧证明数组。旧图片提交不接受artifact字段并继续非空图片/原数量规则。

新artifact存在或新增关联非空时拒绝有损downgrade，空库/只有旧图片数据可升级降级往返。禁止编辑已应用0015升级体。全部新业务同事务，文件仅使用现有受控图片路径和独占文件创建，失败仅清理本次新文件并复用MediaCleanup/本地journal；不得删除既有引用文件或留“已提交”半成品。

## 固定接口与读模型

PageWorkspace新增can_submit:bool（仅creator manager且当前任务可正式提交），其余J字段保持。capability不替代锁后权限验证。现有brand_schemas.SubmissionOut与production_schemas.SubmissionOut增加artifact:PageArtifactOut|null，旧image响应为null；旧字段都保留，精确字段测试仅补这一字段不删旧断言。

PageArtifactOut={id UUID,kind:'detail_page',title str,version_id UUID,version_sequence int,source_version int,content:PageContent,manifest:ArtifactImageOut[],content_sha256 str,created_at datetime}。
ArtifactImageOut={kind:'shared'|'upload',id UUID,name str,mime_type str,size int,sha256 str}。manifest name均为受控UUID派生文件名，不是用户路径；无request_payload/key、creator task id、uploaded_by或存储键。

- POST `/api/v1/workspaces/{wid}/production/projects/{pid}/tasks/{tid}/page/versions/{vid}/submit`，PageArtifactSubmitInput={version:int>=0,task_version:int>=1,project_version:int>=1,source_version:int>=1,request_id UUID,note:str<=4000默认''}，version为当前document版本，不是sequence。返回200原production TaskOut（包含新增artifact）。不收declared_quantity，服务端固定1。
- 授权/锁先brand→creator→project→task，重验owner/admin及合作。锁后先查本task request_id：同完整body+vid直接返回已提交结果，不增正式sequence/资源；不同409 page_request_conflict。旧request重放可在task已submitted/accepted/changes_requested时取回，不能被task可编辑门槛提前挡住；项目最终关闭仍可要求用户读取已有正式记录，不开放任何新写。
- 新请求按J doc/task/project/source检查；vid属于本task文档且source当前；负责人、可编辑状态、detail_page类型、原delivery剩余数量均有效；按J实际资源函数读取/核验冻结manifest及授权。每种唯一资源复制一次，创建品牌Media并建立资源manifest，冻结content/content_sha256。
- 复用/创建原BrandTask镜像、追加BrandSubmission(sequence/declared_quantity=1/source/deliverable/artifact)、资源BrandSubmissionMedia、CreatorProductionSubmission(media_ids=[],artifact_id)，不覆盖旧正式记录。显式提交当前来源后镜像acknowledged_source_version更新当前，任务/镜像submitted，doc/task/project版本递增、审计同事务。失败回滚DB并清理本次文件；同key并发只产生一次提交。
- 既有brand `/brand/projects/{pid}/tasks/{btid}/submissions/{sid}/review` 保持接口；继续pending/版本/source/交付项/数量校验，同步creator任务状态。新分支验收不按资源图片张数计套数，不借20张资源申报20套。
- 双侧正式artifact导出GET：既有submission路径下`/artifact/export/html|zip`。brand base为`/workspaces/{wid}/brand/projects/{pid}/tasks/{btid}/submissions/{sid}`；creator base为`/workspaces/{wid}/production/projects/{pid}/tasks/{tid}/submissions/{sid}`（sid是原正式BrandSubmission.id，与creator TaskOut.submissions.id一致）。先验证当前本方成员、同项目/任务及正式submission，再读artifact，attachment/no-store/nosniff/sandbox，不能从creator页面任意读取品牌catalog。
- 双侧GET同submission下`/artifact/images/{kind}/{source_id}`，仅manifest中该kind/id的复制Media，同时验证属于本submission的BrandSubmissionMedia及品牌workspace/project，实际字节和SHA256匹配才返回图片，no-store/nosniff。不暴露或重读原私有图片。GET导出读取所有冻结复制资源并重验完整manifest/content_sha256，缺图或篡改拒绝而非部分导出。

错误复用page_not_found404/page_delivery_required409/page_version_conflict409/page_source_conflict409/page_request_conflict409/page_reference_invalid409/page_export_limit409；沿用forbidden403/project_locked/task_locked/assignee_ineligible/delivery_quantity_invalid/invalid_input422/storage_unavailable503。所有Origin/session规则不变。跨单、私有vid和错误sid不泄露对象。

## UI与兼容

详情页选中保存版本后owner/admin可“正式提交详情页”，与保存版本/导出明确分开；有dirty/busy/locked禁用。复用本页确认/错误/原请求重放/lifetime/三版本规则，不制造第二层无保护写请求。成功重新读取当前任务/文档，留明确待品牌审阅反馈，不静默导航丢稿。

两端原正式交付记录增加ArtifactPreview：显示详情页标题/保存版本/1套和安全React内容预览，图片只走submission artifact图像路由；HTML/ZIP下载绑定该sid，先校验HTTP再触发download，错误可见，不inline执行返回HTML。使用现有中性字体/Lucide/缩略图布局，不建设新主菜单。可复用J PagePreview的可选imageSrc回调，不复制一套四区块渲染器；普通J预览默认行为不变。

brand原审阅按钮继续使用旧实际review，creator原任务详情读取反馈和新正式版本。旧图片交付不出现假的HTML按钮。视图数据变化/账号切换/卸载抑制旧读取和401广播；新GET和POST版本仍单调。四尺寸实际截图/overflow0及独立源码/像素评审。

## 归属与验证

backend worker仅apps/api及.runtime/page-artifact-backend-report.md；frontend worker仅components/page-artifacts/**、detail-page/panel.tsx/content.tsx和专属Node/UI测试，不碰brand tasks或creator TaskWorkspace；parent在这两处接ArtifactPreview，负责OpenAPI/types、真正PG迁移、真实E2E和唯一文档。review只读。同一写集不交叉，契约变更先告父级裁决，冻结迁移应用后不改升级体。

TDD：缺submit端点先RED；四角色/任意品牌不能提交、锁后降权/转交、跨单vid/sid、source/所有版本、同key并发与已提交响应丢失、普通image空载荷仍拒绝、text-only artifact可用、每artifact仅1套/并发审核数量、manifest复制字节/清理回滚/摘要篡改、源私图后来删除不破坏已提交副本、两端授权/归档历史、有损降级、旧image全链。真实两账户：J成员制作→owner正式提交→brand安全预览/离线下载→退回→编辑新版本→重提→验收，两任务分别交1套凑齐原2套→creator收尾→brand归档；oldartifact不变、private新稿不可读。先public+媒体备份/原指纹再0016；原数据不改。没有代码证据不记完成。
