import type {components} from '../../lib/generated-api';

export const notificationCategories = {cooperation:'合作',delivery:'交付',change:'变更',schedule:'排期',library:'成果复用'};
export const todoCategories = {task:'任务',review:'审阅',quotation:'报价',change:'变更',reuse:'复用',booking:'预约'};
export type InboxNotificationOut = components['schemas']['InboxNotificationOut'];
export type InboxNotificationPage = components['schemas']['InboxNotificationPage'];
export type InboxTodoOut = components['schemas']['InboxTodoOut'];
export type InboxTodoPage = components['schemas']['InboxTodoPage'];
export type InboxUnreadOut = components['schemas']['InboxUnreadOut'];
export type InboxReadOut = components['schemas']['InboxReadOut'];
type Obj = Record<string,unknown>;
function obj(v:unknown):Obj {if(!v||typeof v!=='object'||Array.isArray(v))throw Error('通知数据格式不正确');return v as Obj;}
function str(v:unknown):string {if(typeof v!=='string')throw Error('通知数据字段缺失');return v;}
function count(v:unknown):number {if(!Number.isSafeInteger(v)||Number(v)<0)throw Error('通知计数格式不正确');return Number(v);}
function date(v:unknown):string {const s=str(v);if(!/(Z|[+-]\d{2}:\d{2})$/.test(s)||!Number.isFinite(Date.parse(s)))throw Error('通知时间格式不正确');return s;}
function nullable(v:unknown,parse:(v:unknown)=>string):string|null {return v===null?null:parse(v);}
function enumeration<T extends string>(v:unknown,keys:readonly T[]):T {if(!keys.includes(v as T))throw Error('通知类别格式不正确');return v as T;}
function uuid(v:unknown):string {const s=str(v);if(!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(s))throw Error('通知编号格式不正确');return s;}
function rows(v:unknown):unknown[] {if(!Array.isArray(v))throw Error('通知列表格式不正确');return v;}
export function unreadOut(v:unknown):InboxUnreadOut {const o=obj(v);return {unread_count:count(o.unread_count),as_of:date(o.as_of),window_start:date(o.window_start)};}
export function notificationPage(v:unknown):InboxNotificationPage {const o=obj(v);return {...unreadOut(o),total:count(o.total),items:rows(o.items).map(v=>{const r=obj(v);if(typeof r.read!=='boolean')throw Error('已读字段缺失');return {id:uuid(r.id),category:enumeration(r.category,Object.keys(notificationCategories) as (keyof typeof notificationCategories)[]),title:str(r.title),resource_title:str(r.resource_title),source_href:str(r.source_href),actor_name:nullable(r.actor_name,str),occurred_at:date(r.occurred_at),read:r.read};})};}
export function todoPage(v:unknown):InboxTodoPage {const o=obj(v),c=obj(o.counts);return {total:count(o.total),evaluated_at:date(o.evaluated_at),counts:{total:count(c.total),overdue:count(c.overdue),today:count(c.today),upcoming:count(c.upcoming)},items:rows(o.items).map(v=>{const r=obj(v);return {id:str(r.id),category:enumeration(r.category,Object.keys(todoCategories) as (keyof typeof todoCategories)[]),title:str(r.title),resource_title:str(r.resource_title),source_href:str(r.source_href),status_label:str(r.status_label),priority:enumeration(r.priority,['overdue','today','upcoming','normal']),due_date:nullable(r.due_date,v=>{const s=str(v);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error('截止日期格式不正确');return s;}),starts_at:nullable(r.starts_at,date),due_label:nullable(r.due_label,str)};})};}
export function readOut(v:unknown,ids:string[]):InboxReadOut {const o=obj(v),actual=rows(o.event_ids).map(uuid);if(o.read!==true||actual.length!==ids.length||new Set(actual).size!==ids.length||ids.some(id=>!actual.includes(id)))throw Error('服务未确认这组通知已读，请重试原请求');return {event_ids:actual,read:true};}
export function inboxQuery(values:Record<string,string|number|boolean|undefined>):string {const p=new URLSearchParams();for(const [k,v] of Object.entries(values))if(v!==undefined&&v!=='')p.set(k,String(v));return '?'+p;}
export function sourceHref(href:string,wid:string):string|null {
 if(!href.startsWith(`/app/${encodeURIComponent(wid)}/`)||/[\\\s\u0000-\u001f]/.test(href)||/%(?:2e|2f|5c|0[0-9a-f]|1[0-9a-f]|7f)/i.test(href)||href.split(/[?#]/)[0].split('/').some(s=>s==='.'||s==='..'))return null;
 const u=new URL(href,'http://inbox.local');return u.origin==='http://inbox.local'&&u.pathname.startsWith(`/app/${encodeURIComponent(wid)}/`)?href:null;
}
export class InboxError extends Error {status:number;constructor(status:number){super(status===401?'登录已失效，请重新登录。':status===403?'当前工作区访问已被拒绝。':status===404?'通知来源已不可访问，请刷新核对。':status===422?'快照或输入已失效，请点击“刷新通知与待办”重新读取。':'请求未完成，请重试。');this.status=status;}}
export class InboxTransport {
 active:()=>boolean;denied:(status:number)=>void;fetcher:typeof fetch;controllers=new Set<AbortController>();expired=false;
 constructor(active:()=>boolean,denied:(status:number)=>void,fetcher:typeof fetch=fetch){this.active=active;this.denied=denied;this.fetcher=fetcher;}
 get pending(){return this.controllers.size;}
 close(){this.expired=true;for(const c of this.controllers)c.abort();this.controllers.clear();}
 async request(path:string,options:{method?:string;body?:unknown;signal?:AbortSignal}={},current:()=>boolean=()=>true):Promise<unknown>{
  const c=new AbortController(),valid=()=>!c.signal.aborted&&!this.expired&&this.active()&&current();
  const cancel=()=>c.abort();if(options.signal?.aborted)c.abort();else options.signal?.addEventListener('abort',cancel,{once:true});
  if(!valid()){options.signal?.removeEventListener('abort',cancel);throw new DOMException('Expired','AbortError');}this.controllers.add(c);
  try {const f=this.fetcher;const r=await f(path,{method:options.method??'GET',credentials:'same-origin',cache:'no-store',signal:c.signal,headers:options.body===undefined?undefined:{'Content-Type':'application/json'},body:options.body===undefined?undefined:JSON.stringify(options.body)});if(!valid())throw new DOMException('Expired','AbortError');
   const topLevelGet=(options.method??'GET').toUpperCase()==='GET'&&/^\/api\/v1\/workspaces\/[^/]+\/inbox\/(notifications|todos|unread)$/.test(path.split('?')[0]);
   if(r.status===401||r.status===403||(r.status===404&&topLevelGet)){this.close();this.denied(r.status);throw new InboxError(r.status);}if(!r.ok)throw new InboxError(r.status);const data=await r.json();if(!valid())throw new DOMException('Expired','AbortError');return data;
  }finally{options.signal?.removeEventListener('abort',cancel);this.controllers.delete(c);}
 }
}
export const isAbort=(e:unknown)=>e instanceof Error&&e.name==='AbortError';
export const inboxError=(e:unknown)=>e instanceof Error?e.message:'请求未完成，请重试。';
export const scopeKey=(wid:string,role:string,userId:string)=>JSON.stringify([wid,role,userId]);
