import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {lstat,readFile,readdir,realpath} from 'node:fs/promises';
import {basename,dirname,relative,resolve,sep} from 'node:path';
import type {DocumentMeta,ProjectCenterData,RoadmapItem} from '../../../../components/project-center/types.ts';
import {readArchitectureGate} from './architecture-gate.ts';
import {readFoundationGate} from './foundation-gate.ts';
import {readAccountGate} from './account-gate.ts';
import {readBusinessGates} from './business-gates.ts';
import {readExecutionGates} from './execution-gates.ts';
import {readCollaborationGates} from './collaboration-gates.ts';
import {readJkGates} from './jk-gates.ts';
import {readRemainingGates} from './remaining-gates.ts';

export function allowProjectCenter(headers:Headers,environment=process.env.NODE_ENV):boolean {
  if(environment!=='development'||headers.get('sec-fetch-site')==='cross-site')return false;
  const host=headers.get('host')??'';
  if(!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host))return false;
  const origin=headers.get('origin');
  return !origin||origin===`http://${host}`;
}
export function projectRoot():string {
  let root=process.cwd();
  for(let i=0;i<6;i++){
    if(existsSync(resolve(root,'apps/api'))&&existsSync(resolve(root,'docs')))return root;
    root=dirname(root);
  }
  throw Error('Project root unavailable');
}
const key=(path:string)=>createHash('sha256').update(path).digest('hex').slice(0,24);
const normalize=(path:string)=>path.replaceAll('\\','/');
const contained=(root:string,path:string)=>{const r=relative(root,path);return r===''||(!r.startsWith('..'+sep)&&r!=='..'&&!resolve(path).startsWith('\\\\')&&!r.includes(':'));};
function category(path:string):string {
  if(path.startsWith('planning/'))return '原始总规划';
  if(path.includes('/acceptance/'))return '整包验收';
  if(path.includes('/architecture/'))return '架构与范围';
  if(path.includes('/engineering/'))return '运行与工程';
  if(path.includes('/specs/'))return '设计说明';
  if(path.includes('/plans/'))return '实施分包';
  if(/verification|自检/.test(path))return '测试与核查';
  if(/contract/.test(path))return '接口契约';
  if(/ledger|角色|功能说明/.test(path))return '当前基准';
  if(/licenses/.test(path))return '素材与许可';
  return '工程与历史方案';
}
type Entry={meta:DocumentMeta;file:string;root:string};
async function entries(root:string,includePlanning:boolean):Promise<Entry[]> {
  const result:Entry[]=[];
  async function add(file:string,boundary:string,path:string){
    const info=await lstat(file);
    if(info.isSymbolicLink()||!info.isFile()||info.size>4*1024*1024)return;
    const actual=await realpath(file),base=await realpath(boundary);
    if(!contained(base,actual))return;
    const text=await readFile(actual,'utf8');
    const title=text.match(/^#\s+(.+)$/m)?.[1]?.replace(/\*\*/g,'').trim()||basename(path,'.md');
    result.push({file:actual,root:base,meta:{id:key(path),path,title,category:category(path),updatedAt:info.mtime.toISOString(),bytes:info.size}});
  }
  async function walk(directory:string){
    const info=await lstat(directory);if(info.isSymbolicLink())return;
    if(!contained(await realpath(resolve(root,'docs')),await realpath(directory)))return;
    for(const entry of await readdir(directory,{withFileTypes:true})){
      if(entry.name.startsWith('.'))continue;
      const path=resolve(directory,entry.name);
      if(entry.isDirectory())await walk(path);
      else if(entry.isFile()&&entry.name.endsWith('.md'))await add(path,resolve(root,'docs'),normalize(relative(root,path)));
    }
  }
  if(existsSync(resolve(root,'docs')))await walk(resolve(root,'docs'));
  for(const name of ['README.md','AGENTS.md'])if(existsSync(/* turbopackIgnore: true */ resolve(root,name)))await add(resolve(root,name),root,name);
  if(includePlanning){
    const directory=resolve(root,'../项目规划'),file=resolve(directory,'完整进度规划-2026-10-25.md');
    if(existsSync(file))await add(file,directory,'planning/完整进度规划-2026-10-25.md');
  }
  return result.sort((a,b)=>a.meta.path.localeCompare(b.meta.path,'zh-CN'));
}
export async function readCatalog(root=projectRoot(),includePlanning=true):Promise<DocumentMeta[]>{return (await entries(root,includePlanning)).map(x=>x.meta);}
export async function readDocument(root:string,id:string,includePlanning=true):Promise<{document:DocumentMeta;content:string}|null>{
  if(!/^[0-9a-f]{24}$/.test(id))return null;
  const entry=(await entries(root,includePlanning)).find(x=>x.meta.id===id);if(!entry)return null;
  if((await lstat(entry.file)).isSymbolicLink()||!contained(entry.root,await realpath(entry.file)))return null;
  return {document:entry.meta,content:await readFile(entry.file,'utf8')};
}
const definitions:Record<string,{dependencies:string[];delivered:string[];remaining:string[];sources:string[]}>={
 A:{dependencies:[],delivered:['八域与共同支撑操作追踪、真实页面/API/数据字典、现行架构与核心ER已整理','两采购入口、对象边界、六链异常和旧图差异均有索引；仅为A设计交付'],remaining:[],sources:['acceptance/2026-11-11-A-completion.md','architecture/00-current-architecture.md','architecture/01-scope-trace.md','architecture/05-current-diagrams.md','architecture/06-user-journeys.md','architecture/07-decisions-and-differences.md','architecture/generated/02-page-map.md','architecture/generated/03-api-map.md','architecture/generated/04-data-dictionary.md']},
 B:{dependencies:['A'],delivered:['限定Celery/Redis任务、独立worker/beat与完整栈脚本已补，11月16日118项相关回归通过','11月16日同一独立冷环境完成空卷迁移、API/文件、Worker重试恢复、重启持久化与真实浏览器；验收快照另行校验'],remaining:['B运行验收快照缺失或关键产物发生变化，须重核干净环境、Worker与浏览器门槛'],sources:['acceptance/2026-11-16-B-resume.md','acceptance/2026-11-11-B-completion.md','engineering/full-stack.md','superpowers/plans/2026-11-11-B-completion.md','README']},
 C:{dependencies:['B'],delivered:['成员邀请拒绝、确认弹窗、终态/重放/并发与迁移保护已实现；账户与授权专项已有真实PG及浏览器证据','品牌、两独立创作者与独立管理员采用隔离验收身份，不在原public授予管理员','本团队共享可见沿用已批准基准，跨方资源仍须显式共享；原计划差异已由A CHG-01记录'],remaining:['C验收快照尚未记录或关键产物已变化，须核对拒绝邀请、四方固定演示与授权证据','功能完成与整角色完成分别计数，不能用C基础权限通过代替九角色验收'],sources:['acceptance/2026-11-16-C-completion.md','acceptance/2026-11-11-C.md','superpowers/plans/2026-11-16-C-completion.md','角色权限与进度']},
 D:{dependencies:['C'],delivered:['品牌/商品/SKU与图片保留；资料有效性、乐观版本和当前有效资料投影已实现','商品关联真实计划/项目/成果详情；新选过滤失效资料，保留旧引用；浏览器与竞争回归有证据'],remaining:['D有效资料与关联导航验收快照缺失或关键文件变化，须重核API、浏览器及独立复核','未来Q读取不作为当前人工路径放行前提'],sources:['acceptance/2026-11-16-DEF-completion.md','module-02-contract']},
 E:{dependencies:['D'],delivered:['三类内容、计划日历、分批合作保留；正式合作终止采用双方当前管理者确认','终止保留已验收与私账，释放未履行量并回算计划；其他单继续、终止单只读，已做跨包验证'],remaining:['E正式终止与计划进展验收快照缺失或关键文件变化，须核对双边签署、阻塞与数量回算','E不代表K视频/争议或L/M整包放行'],sources:['acceptance/2026-11-16-DEF-completion.md','module-03-contract']},
 F:{dependencies:['C','D'],delivered:['品牌/创作者独立公开资料草稿、发布快照、撤下及目录已实现；私有资料不自动复制','独立服务分类与已发布筛选、两采购入口和旧价保护；终止后的公开需求容量已联调'],remaining:['F公开资料与服务分类验收快照缺失或关键文件变化，须复核发布隔离、筛选和两入口','公开模块通过不代替平台治理或全部创作者经营链验收'],sources:['acceptance/2026-11-16-DEF-completion.md','marketplace-design','module-01-contract']},
 G:{dependencies:['E','F'],delivered:['申请/邀请筛选、同需求候选报价比较、结构化计价明细及可选项成交快照','独立报价有效期、过期修订、旧版拒绝、双入口与重复确认已有实际证据；工程风险另见当日报告'],remaining:['G验收快照缺失或关键源码变化，须重核有效期、来源选项、比较、筛选及双边确认','业务通过不等于工程发布、完整容器栈或九角色完成'],sources:['acceptance/2026-11-17-GHI-completion.md','superpowers/plans/2026-11-17-GHI-completion.md','creator-cooperation-design','multi-cooperation']},
 H:{dependencies:['G'],delivered:['项目、交付项、任务看板、负责人、截止与里程碑；任务完成和成果验收分别记录'],remaining:['H 历史清单/快照失配（含旧 N 源码散列与共享模型变化），未随当前源码重签，需重新核对交付证据','已实现模块不等于九角色完成或 U 链范围限定关闭完成'],sources:['acceptance/2026-11-17-GHI-completion.md','creator-production-design','module-04-contract']},
 I:{dependencies:['H'],delivered:['人工方案、脚本分段、分镜和素材关联；客户确认快照独立于新草稿'],remaining:['I 验收快照因共享模型变化失配，未随当前源码重签；需兼容复验后再判定','U03 资源冲突与改期由 L/U03 证据承载，不由 I 代验'],sources:['acceptance/2026-11-17-GHI-completion.md','creative-planning']},
 J:{dependencies:['H','I'],delivered:['局部生成正式协议、版本/身份校验、建议预览与确认采用已补；失败/取消不改人工稿，未配置真实模型不显示空入口','原编辑/历史/预览/导出真实PG与浏览器保留；另有7协议Node和91个React契约场景，后者明确为合成HTTP'],remaining:['J验收快照缺失或关键源码变化，需复核局部接入、编辑及导出证据','J只保留模型接入，不代表真实RAG生成或U04完整角色放行'],sources:['acceptance/2026-11-19-JK-completion.md','acceptance/2026-11-19-JK-recheck.md','detail-page','page-artifacts']},
 K:{dependencies:['H','J'],delivered:['正式MP4交付、受控播放/Range、具体版本毫秒批注已补；双方八角色、撤权/终态及重复证明有专项','私有履约争议、分页追加历史、人工处理/重开与新归档阻碍已补；旧审阅/变更/终止/归档跨流回归通过'],remaining:['K验收快照缺失或关键源码变化，需复核视频、争议及原审阅集成','受限MP4不是剪辑工具，人工记录不是双方签署或仲裁；终止/归档后只读'],sources:['acceptance/2026-11-19-JK-completion.md','acceptance/2026-11-19-JK-recheck.md','bilateral-changes','submission-feedback']},
 L:{dependencies:['H','I'],delivered:['本次业务专项通过：19项PG、1个隔离浏览器场景；三类资源、半开边界、并发、取消、改期影响和私有档期'],remaining:['L验收快照缺失或关键产物变化，需复核排期API和浏览器证据','L专项通过不代表 U03 同链全部页面或角色完成'],sources:['acceptance/2026-11-17-J-P.md','resource-scheduling']},
 M:{dependencies:['G','H','K'],delivered:['本次业务专项通过：36项PG、1个隔离浏览器场景；整数分预算、部分收付、凭据、变更来源、作废/重放、隔离及CSV'],remaining:['M验收快照缺失或关键产物变化，需复核费用API和浏览器证据','M局部通过不解除上游K缺项，不代表 U05 全部财务表单或真实银行到账'],sources:['acceptance/2026-11-17-J-P.md','finance-ledger','finance-evidence']},
 N:{dependencies:['D','K'],delivered:['11月21日60项PG、1个完整隔离浏览器场景通过；筛选、申请、批准、点击受控ZIP及目标计划跳转已补证据','历史0021 revision-body守恒与有损拒绝已适配，不放松0031保护；没有独立永久撤销批准能力'],remaining:['N关键产物变化或验收快照缺失，需重新核对成果复用证据'],sources:['acceptance/2026-11-21-NOP-completion.md','accepted-library']},
 O:{dependencies:['G','H'],delivered:['11月21日79项PG通过、1项宿主符号链接跳过；1个完整隔离浏览器场景通过','文件发送下载、咨询、正式报价/审阅/预约通知点击已验证；1314跳过不计安全验证通过'],remaining:['O关键产物变化或验收快照缺失，需重新核对消息/通知证据','真实宿主符号链接安全项仍未验证，不代表R安全或发布通过'],sources:['acceptance/2026-11-21-NOP-completion.md','messaging','inbox']},
 P:{dependencies:['G','H','M','O'],delivered:['终止合作从当前逾期排除，待确认/撤回仍计入；历史任务、本期创建数及明细保留','11月21日44项统计与142项平台PG分别通过，统计2及平台10个浏览器场景分别通过；未初始化public管理员'],remaining:['P关键产物变化或验收快照缺失，需重新核对统计与治理证据','首次公共管理员身份及完整平台角色仍未最终放行'],sources:['acceptance/2026-11-21-NOP-completion.md','platform-accounts','public-governance','complaints']},
 Q:{dependencies:['D','J'],delivered:['Q1任务资料授权、来源版本与词项基线与词项降级路径（2026-11-10）','Q2 离线图文嵌入先导已完成（2026-12-27）：15 张本机合成图/10 条固定查询真实 MPS/BF16 测量、改名不变性与 Q1 原始对照，见 docs/acceptance/2026-12-24-Q2-embedding-pilot-ledger.md；未接入业务 API/页面/库','Q3/Q4 向量索引、混合检索、证据选择与近重复控制已完成（2026-12-28）：迁移 0036、Worker 本地回环嵌入索引、显式降级、覆盖选择与页面模式/降级提示，固定评估集与冻结测试集台账见 docs/acceptance/2026-12-28-Q3-Q4-hybrid-retrieval-ledger.md'],remaining:['Q5 生成适配（接 J 协议、人工采用）、Q6 生命周期/清理/观测与 Q7 独立复核尚未开始；当前只实现任务资料检索，不生成文案、不接外部生成模型','生产环境须配置本机回环嵌入服务；平台管理员 0/1、X-04/R 仍按各自阻塞处理'],sources:['task-evidence','embedding-pilot','2026-12-28-Q3-Q4-hybrid-retrieval-ledger']},
 R:{dependencies:['G','H','K','M','N','O'],delivered:['各模块专项、部分隔离双端用例与一笔手工合作证据','U01—U06 已按主控范围决策范围限定正式整链关闭并完成 2026-12-21 收尾审计；B—M 十二包已于 2026-12-21 全部复核，门禁均 accepted、artifacts 失配 0（GHI releaseReady 仍 false）；round-129 当前源码完整 891 项 887 通过/0 失败/4 跳过（39.3 分钟）；九角色关键流程范围限定交付（均非无限定全链或角色完成）'],remaining:['八团队角色已于 2026-12-24 经第三次独立复核放行（品牌端 4/4、创作者端 4/4，见 x03-third-review）；平台管理员 0/1 为三项主控暂缓决策阻塞；R 包整体放行仍以本包全部门禁为准','完整容器栈已于 2026-12-19 通过离线基础镜像冷构建复验（Docker Hub 本身仍不可达）；生产部署、备份恢复、性能与故障容量验证仍未完成','NOP 旧限制文字、平台管理员首次公共授权与完整角色矩阵等遗留记录清理'],sources:['verification','内部逻辑自检','formal-closure-review','nine-role-key-flow-delivery-review']},
 S:{dependencies:['A','R'],delivered:['原规划含过程材料与论文交付安排'],remaining:['本页不推定报告/PPT/学校提交或通过情况'],sources:['完整进度规划']},
};
export async function projectData():Promise<ProjectCenterData>{
 const root=projectRoot(),documents=await readCatalog(root),aAccepted=await readArchitectureGate(root),bAccepted=await readFoundationGate(root),cAccepted=await readAccountGate(root),business=await readBusinessGates(root),execution=await readExecutionGates(root);
 const collaboration=await readCollaborationGates(root);
 const jk=await readJkGates(root);
 const remaining=await readRemainingGates(root);
 const accepted:Record<string,boolean>={A:aAccepted,B:bAccepted,C:cAccepted,...business,...execution,...collaboration,...jk,...remaining};
 const ids=(terms:string[])=>documents.filter(d=>terms.some(term=>d.path.includes(term))).map(d=>d.id);
 const original=documents.find(d=>d.category==='原始总规划');
 const content=original?(await readDocument(root,original.id))?.content??'':'';
 const headings=[...content.matchAll(/^### ([A-S])\.\s*([^：\r\n]+)：(\d+)小时[^\r\n]*/gm)];
 // The original roadmap lives outside this repository (graduation-project folder). A fresh
 // clone must still render the stage list from documented in-repo titles; hours stay null
 // because the original estimates are not copied into Git and must not be invented.
 const fallbackTitles:Record<string,string>={
  A:'业务范围与架构设计',B:'全栈工程与运行骨架',C:'账户、工作区与访问控制',D:'品牌与商品资料',E:'计划执行与正式终止',F:'公开门户与服务',G:'需求、申请邀请与报价确认',H:'项目、交付项与任务',I:'创意策划、脚本与分镜',J:'任务内详情页制作与离线导出',K:'详情页成品正式交付与版本反馈',L:'本团队资源与排期',M:'本方预算与收支基础台账',N:'已验收成果与本方复用',O:'业务会话、文件与通知',P:'经营统计、平台治理与投诉',Q:'任务资料与检索基线（RAG先导）',R:'性能、部署、容量与备份恢复',S:'论文、过程材料与学校交付',
 };
 const useOriginal=headings.length===19;
 const stages:Array<[string,string,number|null]>=useOriginal?headings.map(([,code,title,hours])=>[code,title,Number(hours)]):Object.keys(definitions).toSorted().map(code=>[code,fallbackTitles[code],null]);
 if(stages.length!==19)throw Error('Roadmap stage definitions incomplete; cannot infer stages');
 const roadmap:RoadmapItem[]=stages.map(([code,title,hours])=>{
  const row=definitions[code];return {code,title,hours,dependencies:row.dependencies,status:accepted[code]?'verified':code==='S'?'pending':'partial',delivered:row.delivered,remaining:accepted[code]?[]:code==='A'?['A设计验收记录缺失或产物已变化，请重新核查；不能据目录存在宣称放行']:row.remaining,evidenceDocIds:ids(row.sources)};
 });
 const chainNames=['品牌计划采购','创作者经营接单','团队策划制作','详情页创作返修','合作变更与费用核对','成果复用与新计划'];
 const covered=[
  ['范围限定正式整链关闭（2026-12-19 独立复核）：U01 同链覆盖计划/需求/公开需求与服务咨询两入口/申请邀请/基础报价提交与确认/同 payload 重放/终止释放与计划容量回算，并覆盖品牌侧市场真实页面与角色拒绝边界','S01—S03 失败分支、S07 比较/有效期/并发、S08 全终止与归档只读/再采购、线下报价与角色生命周期按范围决策采用模块/内部页面/后端/阶段一、二等价证据'],
  ['范围限定正式整链关闭（2026-12-18 独立复核）：U02 同链覆盖公开内容/咨询/申请/邀请与报价修订/确认与顺序冲突重放/品牌侧确认退修与真实下架/下架后业务影响/通知跳转/成员移除与角色权限移除、降级','邀请过期、真实并发报价确认及 S01/S02/S03/S06 若干失败分支按范围决策采用后端/模块等价证据'],
  ['范围限定正式整链关闭（2026-12-19 独立复核，组合证据）：U03 统一隔离 API 链覆盖非法来源引用、送审/审阅/验收、任务关联、资源冲突/改期与权限拒绝；真实页面由 creative-planning、resource-scheduling、creator-production、acceptance-l 模块专项承载','来源冻结按共享设计边界接受；S05 本人不可用时段为统一链 API+组件契约；页面失败/冲突/迟到主要由模块专项与组件契约承载'],
  ['范围限定正式整链关闭（2026-12-19 独立复核）：U04 同链真实页面覆盖草稿/版本比较/载入、正式提交、品牌退回、品牌所有者验收、品牌与创作者区块批注、处理/重开/再解决、页面级 409 陈旧确认、任务资料检索与版本 HTML/ZIP 导出','来源冻结（直接来源更新 409 与后端不变性）、视频 S10 独立 formal-video 专项、图片区域反馈模块/专项证据、角色生命周期阶段一/二作为范围边界被接受'],
  ['范围限定正式整链关闭（2026-12-19 独立复核）：U05 同链覆盖双边变更与双方确认、费用台账/部分收付/凭据/作废/CSV、私密争议、双边终止、双边项目自身成功收尾/归档及归档后写入拒绝，并含两端角色拒绝边界','英文版变更、新范围任务关联、更多终止阻断/旧确认、两端真实财务表单与失败并发、争议完整生命周期、变更差额凭据组合按模块/后端等价边界接受'],
  ['范围限定正式整链关闭（2026-12-19 独立复核）：U06 同链覆盖已验收成果登记、来源失效后的预览/旧批准下载失败、新复用与待审批拒绝、重新登记拒绝与成员移除；真实页面登记/申请/批准/下载/元数据修订/丢失响应重放/目标跳转由 accepted-library 与 acceptance-n 模块专项承载','U06-S01 上游验收采用既有证据；拒绝/取消/归档/政策修改采用组件+API/后端等价；创作者 viewer 下载/导出按共享 viewer/后端等价边界；阶段一/二仅作全局角色证据'],
 ];
 const missing=[
  ['不宣称 U01 同链真实页面逐项覆盖 S01—S03 失败分支、候选报价比较/有效期/并发确认、全终止零交付/归档只读/再采购或线下报价；模块/后端证据不等同同链页面','不宣称无限定全链 verified；U01 关闭不等于九角色完成或完整容器栈/部署通过'],
  ['不宣称 U02 同链真实页面覆盖邀请过期、双页面并发报价确认、旧资料版本/来源无权/可选项/超量分配/撤销邀请拒绝等失败分支；这些属于后端/模块等价边界','完整角色转换矩阵、混合多工作区、跨链权限失效与平台管理员完整流程仍属九角色全局缺口，不因 U02 关闭而上调角色计数'],
  ['不宣称 U03 统一链为同链真实页面主链，也不宣称其自证直接来源更新 409、来源变化后旧草稿/旧任务重检或全部页面级失败/迟到','资源/任务后半段（预约后成员移除、任务转交/重分配、通知/看板一致性、完整角色转换矩阵）留全局后续；U03 无 S10 视频分支；不宣称九角色完成'],
  ['不宣称双边合法来源修订或旧草稿按来源变化重检；不宣称 U04 主链覆盖视频时间点完整生命周期或同链图片区域完整流程','不宣称 U04 专属旧页面权限失效或角色计数上调；视频/图片区域完整生命周期仍需另立专项'],
  ['不宣称 U05 同链真实页面逐项覆盖英文版变更、新范围任务关联、全部终止阻断/旧确认/终止后写入、全部财务表单或双边变更差额事项凭据组合','不宣称真实银行到账、无限定全链 verified、角色完成或部署/完整容器栈'],
  ['不宣称 U06 同链真实页面逐项完成登记/申请/批准/下载/元数据修订/归档/政策修改全表单，也不宣称 S01 上游验收全流程在同链重跑','不宣称创作者 viewer 下载/导出有直接后端正向断言、角色完成或平台管理员首次公共授权；不宣称无限定全链 verified'],
 ];
 const closureDocs=[['2026-12-19-U01-formal-closure-review','2026-12-19-U01-formal-closure-scope-decision'],['2026-12-18-U02-formal-closure-review','2026-12-18-U02-formal-closure-scope-decision'],['2026-12-19-U03-formal-closure-review','2026-12-19-U03-formal-closure-scope-decision'],['2026-12-19-U04-formal-closure-review','2026-12-19-U04-formal-closure-scope-decision'],['2026-12-19-U05-formal-closure-review','2026-12-19-U05-formal-closure-scope-decision'],['2026-12-19-U06-formal-closure-review','2026-12-19-U06-formal-closure-scope-decision']];
 const focus={
  title:'当前阶段：Q3/Q4 向量索引与混合检索完成（2026-12-28），Q5 生成适配待启动；U01—U06 六链范围限定正式关闭并完成收尾；B—M 复核通过；八团队角色经三轮独立复核放行（2026-12-24），计数 品牌端 4/4、创作者端 4/4、平台管理端 0/1（决策阻塞）',
  reason:'U02 于 2026-12-18、U01/U03/U04/U05/U06 于 2026-12-19 经独立复核按主控范围决策正式关闭（范围限定，非无限定全链 verified）；B—M 十二包已于 2026-12-21 全部复核，门禁均 accepted、artifacts 失配 0（GHI releaseReady 仍 false），并完成 U 收尾审计；round-129 当前源码完整 891 项 887 通过/0 失败/4 跳过（39.3 分钟），A 门禁已按当前源码重新校验；八团队角色已于 2026-12-24 经第三次独立复核放行（品牌端 4/4、创作者端 4/4；平台管理端 0/1 决策阻塞），完整容器栈已通过离线基础镜像冷构建复验（Docker Hub 本身仍不可达），NOP 旧限制文字与生产部署等遗留保留；2026-12-27 完成 Q2 图文嵌入离线先导，2026-12-28 完成 Q3/Q4 任务资料向量索引、混合检索、覆盖选择、近重复合并与页面降级提示（Q5 生成适配、Q6 生命周期与 Q7 独立复核待启动），联调验收首批 P0 X-01 10 项 + B1 4 项共 14 项通过。'+(useOriginal?'':'原始总规划不在本仓库（外部毕业设计目录），阶段标题取自仓库内验收文档，原规划估时不展示、不虚构；放回原文件后自动恢复原标题与估时。'),
  steps:['U01—U06 均为“范围限定正式整链关闭”：各链“范围边界与未宣称”保留未宣称事项与遗留项，不把模块/后端/组件等价证据写成同链真实页面覆盖。','八团队角色已完成：2026-12-24 经首轮拒绝→缺口关闭→第二次确认→主控命名裁决→第三次独立复核放行，品牌端 4/4、创作者端 4/4；平台管理端 0/1 为三项主控暂缓决策阻塞（首次公共授权/发布前审核/安全日志）。','当前源码 round-129 完整 891 项全量 887 通过/0 失败/4 跳过（39.3 分钟）；A 门禁已按当前源码重新校验；完整容器栈已完成当前源码冷构建复验：从可达镜像源导入官方 python:3.12-slim-bookworm 后以 -SkipPull 通过（passed=true、coldBuild=true、Worker 与真实浏览器通过，round-126）；Docker Hub 本身仍不可达，不宣称部署恢复或生产发布。','B—M 十二包已于 2026-12-21 全部复核，门禁均 accepted、required artifacts 失配 0（B/C/DEF/GHI/LM 兼容重签，J/K 0 失配保留）；GHI H 历史失配已关闭但 releaseReady 仍为 false；O 宿主符号链接 1 项跳过、平台管理员首次公共授权未完成等 NOP/平台遗留项保留。','联调验收首批 P0 已通过：X-01 跨链权限失效 10 项 + B1 团队角色转换/项目深链 4 项，共 14 项真实页面 + 真实 API/PG；下一步 U03-S05、U06 真实页面拒绝/取消/归档/政策与剩余角色组合。','Q3/Q4 向量索引与混合检索已完成（2026-12-28）：新增 evidence_embedding 迁移、Worker 本地回环嵌入索引、混合检索显式降级、覆盖选择与近重复合并、页面模式与降级提示；完成固定开发集与冻结测试集验收及独立复核整改。Q5 生成适配、Q6 生命周期与 Q7 独立复核尚未开始；不宣称九角色完成、无限定全链 verified 或生产部署。'],
 };
 // 宏观规划快照：按 backlog §9 与开发顺序文档人工核对（2026-12-23），不是自动测试结果。
 // 分批状态只反映已登记的执行记录；P2 剩余项与批次口径以 backlog 原文为准。
 // 分组状态严格跟随门禁：全组门禁通过=verified；至少一个通过=partial；否则 pending。
 // 不用「有实现」抬升分组状态——J—P 有专项证据但门禁失配时仍如实显示待核查。
 const bandStatus=(codes:string[]):'verified'|'partial'|'pending'=>codes.every(c=>accepted[c])?'verified':codes.some(c=>accepted[c])?'partial':'pending';
 const macroBands=[
  {title:'设计与运行骨架',codes:['A','B','C'],note:'设计包、完整栈冷环境与账户权限已按当日证据验收；门禁随关键文件哈希失配自动降级。'},
  {title:'品牌与合作业务包',codes:['D','E','F','G','H','I'],note:'资料/计划/公开门户/报价确认/项目任务/策划已实现并通过整包复核；模块通过不等于角色完成。'},
  {title:'交付与协作专项',codes:['J','K','L','M','N','O','P'],note:'局部生成接入、视频交付、排期、台账、成果复用、消息与平台治理均有专项证据；平台管理员首次公共授权仍未确认。'},
  {title:'检索 · 发布 · 交付',codes:['Q','R','S'],note:'Q2 离线先导（2026-12-27）与 Q3/Q4 向量索引/混合检索/证据选择（2026-12-28）已完成；Q5 生成适配、Q6 生命周期与 Q7 独立复核尚未开始；R 的部署/备份/性能/安全未验收（releaseReady=false）；S 论文与学校提交不由代码推定。'},
 ];
 const macro:import('../../../../components/project-center/types.ts').MacroPlan={
  bands:macroBands.map(b=>({...b,status:bandStatus(b.codes)})),
  batches:[
   {id:'p0-batch1',title:'P0 第一批 · 真实联调',status:'done',date:'2026-12-23',items:['X-01 跨链权限失效（5链各1用例）','U06-01 成果库拒绝/取消/归档/政策修改','U03-01 S05 不可用时段真实页面'],evidence:'合并回归 22/22（p0-batch1-regression.log）；唯一产品改动为成果库下拉 aria-label'},
   {id:'p0-decisions',title:'P0 范围决策 · 主控已定',status:'done',date:'2026-12-23',items:['U04-01 来源冻结为产品边界（不立项双边来源修订）','U04-02 视频保持独立 S10 专项（生命周期转 U04-05）','U01-04 线下报价记为品牌内部提案能力'],evidence:'docs/acceptance/2026-12-23-P0-decisions-U04-U01.md；零代码'},
   {id:'p1-batch2',title:'P1 第二批 · 真实页面补强',status:'done',date:'2026-12-23',items:['U04-03 图片区域批注同链','U05-01…05 变更/终止/财务/争议同链','U06-02/03 下载与上游验收','U03-02/03/05 同 projectId 主链','X-02 角色转换矩阵'],evidence:'合并回归 28/28（p1-batch2-regression2.log）；唯一产品改动为终止预约冲突提示文案'},
   {id:'p1-tail',title:'P1 尾批 · 四项先行',status:'done',date:'2026-12-23',items:['U04-05 视频完整生命周期','U02-04 剩余旧页权限失效','U01-01 双候选比较/陈旧冲突','U01-02 零交付全终止/再采购'],evidence:'合并回归 35/35（p1-tail-regression.log，16 spec）；零产品代码改动'},
   {id:'p2-edges',title:'P2 边界批次 · 9 项',status:'done',date:'2026-12-23',items:['U02-01 邀请过期真实页面','U02-02 双页面并发确认（同 payload 幂等）','U02-03 失败分支同链','U02-05 畸形 token 错误路径','U01-03 计划/简报失败分支','U01-05 服务咨询补充分支','U03-04 来源冻结同链','U05-06 变更差额凭据组合','U06-04 损坏源/撤权次级分支'],evidence:'合并回归 16/16（p2-batch-regression.log，6 spec）；零产品代码改动；DB 真并发仍由后端并发套件承担'},
   {id:'x03-matrix',title:'X-03 角色目标矩阵 · 证据绑定',status:'done',date:'2026-12-23',items:['41 行 × 9 角色逐行绑定既有真实证据（docs/acceptance/2026-12-23-X03-role-target-matrix.md）','新增 x03-account-surface.spec.ts：九角色个人资料真实保存＋422 留形、工作区设置写边界、逐角色真实退出工作区','平台管理员改记阻塞：首次公共授权/发布前审核/安全日志三项主控决策暂缓'],evidence:'新 spec 10/10（x03-surface-third.log）；零产品代码改动；八角色五条件证据齐备，计数上调仍须独立复核，计数保持 0/4、0/4、0/1'},
   {id:'x03-review',title:'X-03 首轮独立复核 · 缺口关闭',status:'done',date:'2026-12-24',items:['首轮对抗复核（30+ 格抽查）接受绑定交付但拒绝上调：四处角色级证据缺口＋行 1 命名偏差待决策＋台账两处表述瑕疵','新增 x03-review-gaps.spec.ts：admin/member 真实创建合作方＋录入线下报价、viewer 页面/API 双拒绝、创作者三角色真实退出、创作者成员真实 HTML/ZIP 版本导出','台账归属/级别更正；行 1 命名偏差登记为待主控确认口径项（不擅改矩阵或实现）'],evidence:'缺口 spec 5/5（x03-gaps-third.log）；关闭后合并回归 30/30（x03-gaps-regression-clean.log，8 spec）；零产品代码改动；首轮复核拒绝上调如实记录，计数保持 0/4、0/4、0/1，上调须第二次独立复核＋命名口径确认'},
   {id:'x03-second-review',title:'X-03 第二次独立复核 · 仍拒上调',status:'done',date:'2026-12-24',items:['A/B/C/E 关闭逐条 CONFIRMED（对照产品代码核实真实页面级），本轮无新增角色级硬缺口','裁决仍拒绝上调：唯一实质阻断为行 1 命名待主控裁决（阻断六角色 §4 条件 B）；品牌成员/品牌只读五条件全部成立，可由主控依复核放行','两处台账措辞失真同日更正（四版本草稿→一个四类区块草稿＋一次冻结；行 35 旧八角色括注）；回归日志完整性瑕疵如实记录'],evidence:'docs/acceptance/2026-12-24-X03-second-review.md（HEAD 700faa7）：A/B/C/E 关闭逐条 CONFIRMED；仍拒绝上调，计数保持 0/4、0/4、0/1；剩余：行 1 命名口径主控裁决＋放行；平台管理员维持阻塞'},
   {id:'x03-naming',title:'X-03 行 1 命名 · 主控裁决',status:'done',date:'2026-12-24',items:['主控明确「认可现名修矩阵」：矩阵行 1 按已交付实现名修订（工作台/我的工作/品牌概览/团队协作/工作台（只读）/平台管理 · 用户管理），原目标名废弃','实现与测试断言零改动；修订后行 1 与实现逐字一致，六角色条件 B 命名阻断解除','修订后重跑 8 spec 角色合并回归，日志完整保留（落实第二轮复核日志完整性建议）'],evidence:'认可现名修矩阵（角色权限与进度 §2 行 1＋裁决段落）；修订后合并回归 30/30（x03-naming-regression-full.log）；计数保持 0/4、0/4、0/1，上调须第三次独立复核放行'},
   {id:'x03-third-review',title:'X-03 第三次独立复核 · 八角色放行',status:'done',date:'2026-12-24',items:['命名修订与实现及测试断言逐字一致核实通过（含「工作台（只读）」说明性括注与「平台管理 · 用户管理」复合记法解读）；主控裁决五处文档记录诚实、零实现改动','第二次复核基线关键引用抽查 14 处无漂移；30/30 重验日志完整可信；残余边界维持不阻断且有后端直接分角色断言补强','裁决放行全部八个团队角色，主控依复核执行上调：品牌端 4/4、创作者端 4/4、平台管理端 0/1（阻塞）；基准 §5 八行改已完成'],evidence:'docs/acceptance/2026-12-24-X03-third-review.md（HEAD de840b3）：八角色 §4 五条件对修订后矩阵全部成立，放行；新计数 4/4、4/4、0/1；不宣称 Q/RAG、X-04 或平台治理完成'},
   {id:'q2-pilot',title:'Q2 图文嵌入离线先导 · 实测完成',status:'done',date:'2026-12-27',items:['冻结模型/专用 venv（.runtime/q2-embedding-pilot/，不改业务环境）与 18 文件快照清单逐文件校验','15 张 ComfyUI 合成图 × 10 条固定查询：MPS/BF16 实测无 OOM，15 张索引 2.356s/张、10 条查询 0.124s/条、改名副本向量逐字节一致','Q1 词项 vs 向量原始得分与排序留存；不接入业务 API/页面/库，Q3 起待启动'],evidence:'docs/acceptance/2026-12-24-Q2-embedding-pilot-ledger.md；原始 JSON scripts/embedding-pilot/results/pilot-run-20261227.json；脚本离线回归 43 项（3 项模型契约测试在专用 venv 实跑 3/3，系统 Python 显式跳过）；零产品代码改动'},
   {id:'q3-q4-hybrid',title:'Q3/Q4 向量索引、混合检索与证据选择 · 验收完成',status:'done',date:'2026-12-28',items:['evidence_embedding 迁移 0036 与独立 Worker 本地回环嵌入索引；来源版本/共享撤销/指纹失配读时校验，失败显式降级词汇基线','混合排序、Q4 要求覆盖预算选择与近重复合并展示；前端显示实际模式、降级原因与合并数量，保留来源版本/迟到响应防护','固定评估集 10 开发/20 测试任务（冻结测试集仅最终验收跑一次）；真实 PG、真实页面与真实冻结模型回环服务验证；独立复核 15 项全部整改'],evidence:'docs/acceptance/2026-12-28-Q3-Q4-hybrid-retrieval-ledger.md；evaluate_q3_q4.py 原始 JSON scripts/embedding-pilot/results/q3-q4-eval-dev.json / q3-q4-eval-test.json；范围仅任务资料检索，不含 Q5 生成适配'},
  ],
  lines:[
   {id:'x03',title:'X-03 角色级完整目标矩阵',status:'done',summary:'唯一能把团队角色计入分子的线，已完成：2026-12-23 证据绑定→2026-12-24 首轮复核拒绝→缺口 spec 5/5 关闭 A/B/C/E（回归 30/30）→第二次复核逐条 CONFIRMED 仍拒（行 1 命名）→主控裁决「认可现名修矩阵」（实现零改动，重验 30/30）→第三次独立复核放行全部八团队角色。计数：品牌端 4/4、创作者端 4/4、平台管理端 0/1。平台管理员为阻塞：首次公共授权/发布前审核/安全日志三项主控决策暂缓，决策翻转前不可完成。'},
   {id:'q-plan',title:'Q 图文检索与局部生成',status:'next',summary:'Q2 离线先导（2026-12-27）与 Q3/Q4 向量索引、混合检索、证据选择/近重复控制（2026-12-28，docs/acceptance/2026-12-28-Q3-Q4-hybrid-retrieval-ledger.md）已完成：迁移 0036、Worker 回环嵌入索引、显式降级与真实页面检索证明；仍只覆盖任务资料检索，不生成文案。下一步 Q5 生成适配（接 J 协议、人工采用）→Q6 生命周期/清理/观测→Q7 独立复核，每包测试先行；私有数据不出本机，词项基线保留为降级路径。'},
   {id:'x04',title:'X-04 发布基础设施',status:'blocked',summary:'生产部署、备份恢复、性能容量与安全审计未验收，releaseReady 仍 false；独立专项，需主控明确授权后启动。'},
   {id:'s-docs',title:'S 论文与学校交付',status:'blocked',summary:'过程材料与论文交付按原规划推进；不由代码完成推定通过，本中心不代写结论。'},
  ],
  paused:['Q（RAG/生成）：Q2 离线先导与 Q3/Q4 向量索引/混合检索/证据选择已于 2026-12-27/28 完成；Q5 生成适配、Q6 生命周期与 Q7 独立复核尚未开始；词项基线保留为降级路径','平台管理员首次公共授权：按 2026-12-23 主控决策暂不授权，主库不建平台管理员；隔离 fixture 中的测试管理员不算公共授权','远程推送：2026-12-23 用户明确「做完就推送」，本轮完成后推送 feat/module-01（此前暂不推送决定已被取代）'],
  evidenceDocIds:ids(['2026-12-22-U01-U06-integration-backlog','开发顺序与联调放行','角色权限与进度','2026-12-23-P0-decisions-U04-U01','2026-12-23-X03-role-target-matrix','2026-12-23-X03-independent-review','2026-12-24-X03-second-review','2026-12-24-X03-third-review','2026-12-23-Q-rag-implementation-design','2026-12-24-Q2-embedding-pilot-ledger','2026-12-28-Q3-Q4-hybrid-retrieval-ledger','verification']),
 };
 return {updatedAt:new Date().toISOString(),documents,roadmap,
  chains:chainNames.map((title,i)=>({id:`U0${i+1}`,title,status:'scoped',covered:covered[i],missing:missing[i],evidenceDocIds:ids([...closureDocs[i],'2026-12-21-U01-U06-closure-consolidation','verification','功能说明'])})),
  roles:[{name:'品牌端',completed:4,total:4,roles:['品牌所有者','品牌管理员','品牌成员','品牌只读成员']},{name:'创作者端',completed:4,total:4,roles:['创作者所有者','创作者管理员','创作者成员','创作者只读成员']},{name:'平台管理端',completed:0,total:1,roles:['平台管理员']}],
  focus,macro};
}
