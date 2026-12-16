import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {lstat,readFile,readdir,realpath} from 'node:fs/promises';
import {basename,dirname,relative,resolve,sep} from 'node:path';
import type {DocumentMeta,ProjectCenterData,RoadmapItem} from '../../../../components/project-center/types.ts';
import {readArchitectureGate} from './architecture-gate.ts';
import {readFoundationGate} from './foundation-gate.ts';
import {readAccountGate} from './account-gate.ts';
import {readBusinessGates} from './business-gates.ts';
import {readExecutionGates,readExecutionReleaseWarning} from './execution-gates.ts';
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
 G:{dependencies:['E','F'],delivered:['申请/邀请筛选、同需求候选报价比较、结构化计价明细及可选项成交快照','独立报价有效期、过期修订、旧版拒绝、双入口与重复确认已有实际证据；工程风险另见当日报告'],remaining:['G验收快照缺失或关键源码变化，须重核有效期、来源选项、比较、筛选及双边确认','业务通过不等于工程发布或U01/U02/U05整链通过'],sources:['acceptance/2026-11-17-GHI-completion.md','superpowers/plans/2026-11-17-GHI-completion.md','creator-cooperation-design','multi-cooperation']},
 H:{dependencies:['G'],delivered:['项目、交付项、任务看板、负责人、截止与里程碑；任务完成和成果验收分别记录'],remaining:['H一单多交付项、逐单结项、四角色任务范围及授权前置成果须统一核查','已实现模块不等于六条链全角色验收'],sources:['acceptance/2026-11-17-GHI-completion.md','creator-production-design','module-04-contract']},
 I:{dependencies:['H'],delivered:['人工方案、脚本分段、分镜和素材关联；客户确认快照独立于新草稿'],remaining:['I客户确认、版本不可变、来源追溯、制作任务关联须有固定验收证据','U03资源冲突与改期仍在L核查，不由I代验'],sources:['acceptance/2026-11-17-GHI-completion.md','creative-planning']},
 J:{dependencies:['H','I'],delivered:['局部生成正式协议、版本/身份校验、建议预览与确认采用已补；失败/取消不改人工稿，未配置真实模型不显示空入口','原编辑/历史/预览/导出真实PG与浏览器保留；另有7协议Node和91个React契约场景，后者明确为合成HTTP'],remaining:['J验收快照缺失或关键源码变化，需复核局部接入、编辑及导出证据','J只保留模型接入，不代表真实RAG生成或U04完整角色放行'],sources:['acceptance/2026-11-19-JK-completion.md','acceptance/2026-11-19-JK-recheck.md','detail-page','page-artifacts']},
 K:{dependencies:['H','J'],delivered:['正式MP4交付、受控播放/Range、具体版本毫秒批注已补；双方八角色、撤权/终态及重复证明有专项','私有履约争议、分页追加历史、人工处理/重开与新归档阻碍已补；旧审阅/变更/终止/归档跨流回归通过'],remaining:['K验收快照缺失或关键源码变化，需复核视频、争议及原审阅集成','受限MP4不是剪辑工具，人工记录不是双方签署或仲裁；终止/归档后只读'],sources:['acceptance/2026-11-19-JK-completion.md','acceptance/2026-11-19-JK-recheck.md','bilateral-changes','submission-feedback']},
 L:{dependencies:['H','I'],delivered:['本次业务专项通过：19项PG、1个隔离浏览器场景；三类资源、半开边界、并发、取消、改期影响和私有档期'],remaining:['L验收快照缺失或关键产物变化，需复核排期API和浏览器证据','L专项通过不代表U03整链或全部角色完成'],sources:['acceptance/2026-11-17-J-P.md','resource-scheduling']},
 M:{dependencies:['G','H','K'],delivered:['本次业务专项通过：36项PG、1个隔离浏览器场景；整数分预算、部分收付、凭据、变更来源、作废/重放、隔离及CSV'],remaining:['M验收快照缺失或关键产物变化，需复核费用API和浏览器证据','M局部通过不解除上游K缺项，不代表U05整链或真实银行到账'],sources:['acceptance/2026-11-17-J-P.md','finance-ledger','finance-evidence']},
 N:{dependencies:['D','K'],delivered:['11月21日60项PG、1个完整隔离浏览器场景通过；筛选、申请、批准、点击受控ZIP及目标计划跳转已补证据','历史0021 revision-body守恒与有损拒绝已适配，不放松0031保护；没有独立永久撤销批准能力'],remaining:['N关键产物变化或验收快照缺失，需重新核对成果复用证据'],sources:['acceptance/2026-11-21-NOP-completion.md','accepted-library']},
 O:{dependencies:['G','H'],delivered:['11月21日79项PG通过、1项宿主符号链接跳过；1个完整隔离浏览器场景通过','文件发送下载、咨询、正式报价/审阅/预约通知点击已验证；1314跳过不计安全验证通过'],remaining:['O关键产物变化或验收快照缺失，需重新核对消息/通知证据','真实宿主符号链接安全项仍未验证，不代表R安全或发布通过'],sources:['acceptance/2026-11-21-NOP-completion.md','messaging','inbox']},
 P:{dependencies:['G','H','M','O'],delivered:['终止合作从当前逾期排除，待确认/撤回仍计入；历史任务、本期创建数及明细保留','11月21日44项统计与142项平台PG分别通过，统计2及平台10个浏览器场景分别通过；未初始化public管理员'],remaining:['P关键产物变化或验收快照缺失，需重新核对统计与治理证据','首次公共管理员身份及完整平台角色仍未最终放行'],sources:['acceptance/2026-11-21-NOP-completion.md','platform-accounts','public-governance','complaints']},
 Q:{dependencies:['D','J'],delivered:['Q1任务资料授权、来源版本与词项基线；不是图像语义RAG'],remaining:['暂停新增，先完成联调清单与缺口排序','后续：真实图像编码、向量索引、证据选择、状态维护及生成验证'],sources:['task-evidence','embedding-pilot']},
 R:{dependencies:['G','H','K','M','N','O'],delivered:['各模块专项、部分隔离双端用例与一笔手工合作证据'],remaining:['U01—U06统一验收表及九角色跨模块放行','性能、部署、备份恢复与故障容量验证'],sources:['verification','内部逻辑自检']},
 S:{dependencies:['A','R'],delivered:['原规划含过程材料与论文交付安排'],remaining:['本页不推定报告/PPT/学校提交或通过情况'],sources:['完整进度规划']},
};
export async function projectData():Promise<ProjectCenterData>{
 const root=projectRoot(),documents=await readCatalog(root),aAccepted=await readArchitectureGate(root),bAccepted=await readFoundationGate(root),cAccepted=await readAccountGate(root),business=await readBusinessGates(root),execution=await readExecutionGates(root);
 const collaboration=await readCollaborationGates(root);
 const jk=await readJkGates(root);
 const remaining=await readRemainingGates(root);
 const accepted:Record<string,boolean>={A:aAccepted,B:bAccepted,C:cAccepted,...business,...execution,...collaboration,...jk,...remaining};
 const releaseWarning=await readExecutionReleaseWarning(root);
 const next=['A','B','C','D','E','F','G','H','I'].find(code=>!accepted[code])??'J';
 const ids=(terms:string[])=>documents.filter(d=>terms.some(term=>d.path.includes(term))).map(d=>d.id);
 const original=documents.find(d=>d.category==='原始总规划');
 const content=original?(await readDocument(root,original.id))?.content??'':'';
 const headings=[...content.matchAll(/^### ([A-S])\.\s*([^：\r\n]+)：(\d+)小时[^\r\n]*/gm)];
 if(headings.length!==19)throw Error('Original roadmap unavailable or changed; cannot infer stages');
 const roadmap:RoadmapItem[]=headings.map(([,code,title,hours])=>{
  const row=definitions[code];return {code,title,hours:Number(hours),dependencies:row.dependencies,status:accepted[code]?'verified':code==='S'?'pending':'partial',delivered:row.delivered,remaining:accepted[code]?[]:code==='A'?['A设计验收记录缺失或产物已变化，请重新核查；不能据目录存在宣称放行']:row.remaining,evidenceDocIds:ids(row.sources)};
 });
 const chainNames=['品牌计划采购','创作者经营接单','团队策划制作','详情页创作返修','合作变更与费用核对','成果复用与新计划'];
 const covered=[['商品、内容计划、需求及合作相关专项已有记录'],['作品/套餐、咨询及报价相关专项已有记录'],['策划、制作任务和资源排期模块已有专项'],['已有详情页保存/导出/正式提交专项及一笔双端手工合作记录'],['双方变更、费用登记和凭证专项已有记录'],['成果目录、复用授权与受控下载专项已有记录']];
 const missing=[['重复转需求、服务撤回及两个采购入口统一复核'],['过期报价、成员移除及通知跳转整链复核'],['确认策划→分配成员→预约冲突→改期整链复核'],['覆盖全部相关角色、旧来源与退改冲突；模型分支接入后另验，不阻塞当前人工路径放行'],['新增范围、预算变化、重复确认、部分收付及双方私账隔离整链复核'],['进入新计划、撤权与旧引用下载约束整链复核']];
 const remainingReady=Object.values(remaining).every(Boolean);
 return {updatedAt:new Date().toISOString(),documents,roadmap,
  chains:chainNames.map((title,i)=>({id:`U0${i+1}`,title,status:'partial',covered:covered[i],missing:missing[i],evidenceDocIds:ids(['verification','功能说明'])})),
  roles:[{name:'品牌端',completed:0,total:4,roles:['品牌所有者','品牌管理员','品牌成员','品牌只读成员']},{name:'创作者端',completed:0,total:4,roles:['创作者所有者','创作者管理员','创作者成员','创作者只读成员']},{name:'平台管理端',completed:0,total:1,roles:['平台管理员']}],
  focus:remainingReady?{title:'N/O/P限定业务专项已通过；A设计包及旧运行快照仍独立核对',reason:'成果复用、消息通知证据已补，终止后逾期统计已修。O有1项Windows符号链接权限跳过，不能据此放行R安全、整角色或发布。J/K等其他包继续按各自源码快照判断。',steps:[...(releaseWarning?[releaseWarning]:[]),'复核因共享模型/类型/依赖变化失效的旧包证据，不能自动重签','再按U01—U06统一串联角色与异常验收','O符号链接宿主安全项保留；公共管理员不擅自初始化','角色计数保持0/4、0/4、0/1，Q真实模型继续暂停']}:{title:jk.J&&jk.K?`J/K三项缺口已补齐并专项验证；A设计包及既有快照${next==='J'?'保留':`待复核：${next}`}`:next==='J'?'A设计包及B—I原验收保留；J—P已逐项核验，缺项尚未放行':`A设计包及B—I证据核查：${next}待放行`,reason:jk.J&&jk.K?'J局部生成受控接入、K正式视频与时间点反馈、私有履约争议已补并有动态证据。新模型/依赖/约束改变会使旧关键源码快照失效；历史通过记录保留，但须兼容复验，不能直接重签旧包。N/O/P与六链/九角色仍独立。':next==='J'?'J/K证据快照缺失或关键源码变化，请按最新闭合报告复验；N/O/P既有未放行项保留。':'相应验收记录缺失或关键产物发生变化，须先核对该包快照；不凭目录、代码量或其他包通过判定完成。',steps:[...(releaseWarning?[releaseWarning]:[]),'核对J/K最新证据：局部采用不自动保存，视频批注绑定版本，争议只作人工记录','旧包关键源码快照因共享模型/类型/依赖变化时需兼容复验，不自动重签','N/O/P快照缺失或改变的分包按最新报告独立复核，不沿用旧失败作为现状','六条业务链未统一放行，角色计数保持0/4、0/4、0/1','未接入真实模型生成，不提前推进Q']}};
}
