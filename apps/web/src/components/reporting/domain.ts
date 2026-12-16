import type {ReportingCategory,ReportingRange,ReportingOverview,ReportingRecordPage} from './types.ts';

export function money(value:number):string {
  if(!Number.isSafeInteger(value))throw Error('金额不是安全整数分。');
  const amount=BigInt(value),absolute=amount<0n?-amount:amount;
  return `${amount<0n?'-':''}${(absolute/100n).toLocaleString('en-US')}.${String(absolute%100n).padStart(2,'0')}`;
}
export function defaultRange(now=new Date()):ReportingRange {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const part=(name:string)=>parts.find(p=>p.type===name)!.value;
  const end_date=`${part('year')}-${part('month')}-${part('day')}`;
  return {start_date:end_date.slice(0,8)+'01',end_date};
}
export function validDate(value:string){return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;}
export function validRange(range:ReportingRange,today=defaultRange().end_date){return validDate(range.start_date)&&validDate(range.end_date)&&range.start_date<=range.end_date&&range.end_date<=today&&(Date.parse(range.end_date)-Date.parse(range.start_date))/86400000<366;}
export function reportQuery(range:ReportingRange,category?:ReportingCategory,offset?:number){const q=new URLSearchParams(range);if(category)q.set('category',category);if(offset!==undefined){q.set('limit','24');q.set('offset',String(offset));}return `?${q}`;}
export function sourceHref(href:string,wid:string){
  if(!href.startsWith(`/app/${wid}/`)||/[\\\s\x00-\x1f]/.test(href)||/%(?:2e|2f|5c|0[0-9a-f]|1[0-9a-f]|7f)/i.test(href))return null;
  const url=new URL(href,'https://local.invalid');
  return url.pathname.startsWith(`/app/${wid}/`)&&/^\/app\/[^/]+\/(cooperations\/[^/]+|projects\/[^/]+|finance)$/.test(url.pathname)?href:null;
}
export class ReportingError extends Error {
  status:number;
  constructor(status:number){super([401,403,404].includes(status)?'统计访问权限已变化，已清空本页数据。':status===422?'日期或导出范围无效；单次导出最多 10000 条，请缩小日期范围。':'统计读取失败，请重试。');this.status=status;}
}
export class ReportingTransport {
  controller=new AbortController();expired=false;
  active:()=>boolean;deny:()=>void;fetcher:typeof fetch;
  constructor(active:()=>boolean,deny:()=>void,fetcher:typeof fetch=(...args)=>fetch(...args)){this.active=active;this.deny=deny;this.fetcher=fetcher;}
  check(){if(this.expired||this.controller.signal.aborted||!this.active())throw new DOMException('Stale report','AbortError');}
  close(){this.controller.abort();}
  async request(path:string){this.check();const response=await this.fetcher(path,{signal:this.controller.signal,credentials:'same-origin',cache:'no-store'});this.check();if(!response.ok){if([401,403,404].includes(response.status)){this.expired=true;this.close();this.deny();}throw new ReportingError(response.status);}return response;}
  async json(path:string){const response=await this.request(path);const body:unknown=await response.json();this.check();return body;}
}
export function attachmentName(response:Response,category:ReportingCategory,range:ReportingRange){
  const type=response.headers.get('content-type')??'',disposition=response.headers.get('content-disposition')??'';
  const match=/^attachment;\s*filename="?([a-z0-9_-]+\.csv)"?$/i.exec(disposition);
  if(!/^text\/csv(?:;|$)/i.test(type)||!match||!new RegExp(`^(?:report|reports|reporting)[_-]${category}[_-]${range.start_date}[_-]${range.end_date}\\.csv$`).test(match[1]))throw Error('导出响应不是有效的 CSV 附件。');
  return match[1];
}
export async function validateCsvBlob(blob:Blob){
  const bytes=new Uint8Array(await blob.slice(0,4096).arrayBuffer());
  const header=new TextDecoder('utf-8',{fatal:true}).decode(bytes,{stream:blob.size>bytes.length}).trimStart();
  if(bytes[0]!==239||bytes[1]!==187||bytes[2]!==191||!header.includes(',')||/^[{[]/.test(header))throw Error('导出响应不是有效的 CSV 附件。');
}
function object(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw Error('统计响应无效。');return value as Record<string,unknown>;}
function integer(value:unknown){if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0)throw Error('统计数值无效。');}
function period(value:Record<string,unknown>,range:ReportingRange){if(value.start_date!==range.start_date||value.end_date!==range.end_date||typeof value.generated_at!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(value.generated_at)||!Number.isFinite(Date.parse(value.generated_at)))throw Error('统计日期响应不一致。');}
export function overviewOut(value:unknown,range:ReportingRange,wid:string,kind:string):ReportingOverview {
  const o=object(value);period(o,range);if(o.workspace_id!==wid||o.workspace_kind!==kind||o.timezone!=='Asia/Shanghai')throw Error('统计工作区响应不一致。');
  for(const [section,keys] of Object.entries({cooperation:['created_total'],delivery:['submitted_versions','accepted_versions','returned_versions'],finance:['receivable_created_minor','payable_created_minor','received_minor','paid_minor'],workload:['created_tasks','overdue_current']})){const data=object(o[section]);for(const key of keys)integer(data[key]);}
  if(object(o.finance).currency!=='CNY')throw Error('币种无效。');
  for(const name of ['cooperation','workload']){const counts=object(o[name]).by_status;if(!Array.isArray(counts))throw Error('状态分布无效。');for(const entry of counts){const c=object(entry);if(typeof c.status!=='string')throw Error('状态无效。');integer(c.count);}}
  return value as ReportingOverview;
}
export function recordPageOut(value:unknown,range:ReportingRange,wid:string):ReportingRecordPage {
  const p=object(value);period(p,range);integer(p.total);if(!Array.isArray(p.items)||p.items.length>24||p.items.length>(p.total as number))throw Error('统计明细无效。');
  const ids=new Set();for(const entry of p.items){const r=object(entry);for(const name of ['id','record_id','kind','title','source_href','occurred_on','status','status_label'])if(typeof r[name]!=='string')throw Error('来源记录无效。');
    if(!['cooperation','submission','review','entry','settlement','task'].includes(r.kind as string)||r.id!==`${r.kind}:${r.record_id}`||ids.has(r.id)||!validDate(r.occurred_on as string)||!sourceHref(r.source_href as string,wid)||!(r.assignee_name===null||typeof r.assignee_name==='string')||!(r.direction===null||r.direction==='receivable'||r.direction==='payable')||!(r.amount_minor===null||(typeof r.amount_minor==='number'&&Number.isSafeInteger(r.amount_minor))))throw Error('来源记录无效。');ids.add(r.id);
  }return value as ReportingRecordPage;
}
