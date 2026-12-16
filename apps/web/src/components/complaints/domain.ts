import type {Category,Status,ComplaintOut,ComplaintActionOut,ComplaintPage,ComplaintActionPage,PublicListing} from './types';

export const statuses = {submitted:'待受理',reviewing:'受理中',resolved:'已处理',rejected:'已驳回'};
export const categories = {misleading:'误导信息',rights:'权利侵害',inappropriate:'不当内容',other:'其他'};
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const text=(v:unknown):v is string=>typeof v==='string';
const date=(v:unknown)=>text(v)&&/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
function check(v:unknown):asserts v {if(!v)throw Error('响应不符合投诉契约，请重试。');}
function record(v:unknown,keys:string[]):Record<string,unknown>{check(v&&typeof v==='object'&&!Array.isArray(v));const o=v as Record<string,unknown>;check(Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k)));return o;}
export function parseListing(v:unknown):PublicListing{
 const s=record(v,['id','workspace_id','kind','publisher_name','version','payload','available_quantity','published_at']);
 check(uuid(s.id)&&uuid(s.workspace_id)&&['work','service','demand'].includes(String(s.kind))&&text(s.publisher_name)&&integer(s.version)&&s.version>0&&date(s.published_at)&&(s.available_quantity===null||integer(s.available_quantity)));
 const p=record(s.payload,['title','description','content_type','quantity','amount_minor','delivery_days','revision_limit','due_date','options','media_ids']);
 check(text(p.title)&&text(p.description)&&['image','detail_page','short_video','article'].includes(String(p.content_type))&&integer(p.quantity)&&integer(p.amount_minor)&&integer(p.delivery_days)&&integer(p.revision_limit)&&(p.due_date===null||(text(p.due_date)&&/^\d{4}-\d{2}-\d{2}$/.test(p.due_date)))&&Array.isArray(p.media_ids)&&p.media_ids.every(uuid)&&Array.isArray(p.options));
 for(const option of p.options){const x=record(option,['key','label','amount_minor']);check(text(x.key)&&text(x.label)&&integer(x.amount_minor));}
 return s as PublicListing;
}
export function parseComplaint(v:unknown):ComplaintOut{
 const o=record(v,['id','listing_id','published_version','public_snapshot','category','description','status','version','created_at']);
 check(uuid(o.id)&&uuid(o.listing_id)&&integer(o.published_version)&&o.published_version>0&&Object.hasOwn(categories,String(o.category))&&text(o.description)&&o.description.trim()&&Array.from(o.description).length<=2000&&Object.hasOwn(statuses,String(o.status))&&integer(o.version)&&o.version>0&&date(o.created_at));
 const s=parseListing(o.public_snapshot);check(s.id===o.listing_id&&s.version===o.published_version);return o as ComplaintOut;
}
function parseAction(v:unknown):ComplaintActionOut{
 const o=record(v,['id','complaint_id','actor_id','request_id','status','reason','created_at']);check(uuid(o.id)&&uuid(o.complaint_id)&&uuid(o.actor_id)&&uuid(o.request_id)&&['reviewing','resolved','rejected'].includes(String(o.status))&&text(o.reason)&&o.reason.trim()&&Array.from(o.reason).length<=1000&&date(o.created_at));return o as ComplaintActionOut;
}
function page<T>(v:unknown,parse:(v:unknown)=>T):{items:T[];total:number}{const o=record(v,['items','total']);check(Array.isArray(o.items)&&o.items.length<=24&&integer(o.total)&&o.total>=o.items.length);return {items:o.items.map(parse),total:o.total};}
class RequestError extends Error {status:number;code:string;constructor(status:number,code:string){super(status===422?'请检查填写的内容。':'读取失败，请重试。');this.status=status;this.code=code;}}
type Command={target:string;title:string;body:string;phase:'confirm'|'sending'|'unknown';report:boolean};
type State={identity:string|null;phase:'checking'|'ready'|'denied'|'error';error:string;list:ComplaintPage|null;listLoading:boolean;listError:string;status:string;offset:number;selectedId:string|null;selected:ComplaintOut|null;detailLoading:boolean;detailError:string;history:ComplaintActionPage|null;historyLoading:boolean;historyError:string;historyOffset:number;reason:string;command:Command|null;commandError:string;receipt:ComplaintActionOut|null;reported:ComplaintOut|null;busy:boolean;reconciling:boolean;reportConflict:boolean};
const initial=(identity:string|null=null):State=>({identity,phase:'checking',error:'',list:null,listLoading:false,listError:'',status:'',offset:0,selectedId:null,selected:null,detailLoading:false,detailError:'',history:null,historyLoading:false,historyError:'',historyOffset:0,reason:'',command:null,commandError:'',receipt:null,reported:null,busy:false,reconciling:false,reportConflict:false});
const message=(e:unknown)=>e instanceof Error?e.message:'读取失败，请重试。';
export class ComplaintsStore {
 state=initial();platform:boolean;transport:typeof fetch;
 private epoch=0;private listGeneration=0;private detailGeneration=0;private historyGeneration=0;private listeners=new Set<()=>void>();
 constructor(platform=false,transport:typeof fetch=(...args)=>fetch(...args)){this.platform=platform;this.transport=transport;}
 subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
 snapshot=()=>this.state;
 private patch(values:Partial<State>){this.state={...this.state,...values};this.listeners.forEach(f=>f());}
 close(){++this.epoch;this.state=initial();this.patch({});}
 private deny(){++this.epoch;this.state={...initial(this.state.identity),phase:'denied',error:'访问已失效，投诉资料已清空。'};this.patch({});}
 private base(){return this.platform?'/platform/complaints':'/complaints';}
 private async request<T>(path:string,parse:(v:unknown)=>T,current:()=>boolean,body?:string):Promise<T>{
  if(!current())throw Error('Superseded');
  const response=await this.transport(`/api/v1${path}`,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?undefined:{'Content-Type':'application/json'},body});
  if(!current())throw Error('Superseded');
  if([401,403,404].includes(response.status)){this.deny();throw Error('Denied');}
  const data=await response.json().catch(()=>null);if(!current())throw Error('Superseded');
  if(!response.ok)throw new RequestError(response.status,typeof data?.error?.code==='string'?data.error.code:'');return parse(data);
 }
 private async grant(current:()=>boolean){if(!this.platform)return true;const cap=await this.request('/auth/capabilities',v=>{const o=record(v,['platform_admin']);check(typeof o.platform_admin==='boolean');return o.platform_admin;},current);if(!cap)this.deny();return cap;}
 async start(identity:string,reportOnly=false){const epoch=++this.epoch;this.state=initial(identity);this.patch({});const current=()=>epoch===this.epoch;try{if(!await this.grant(current))return;this.patch({phase:'ready'});if(!reportOnly)await this.list();}catch(e){if(current())this.patch({phase:'error',error:message(e)});}}
 locked(){return this.state.busy||this.state.reconciling||!!this.state.command;}
 dirty(){return !!this.state.reason;}
 setReason(reason:string){if(!this.locked())this.patch({reason});}
 discard(){if(!this.locked())this.patch({reason:''});}
 async list(status=this.state.status,offset=this.state.offset){
  if(this.state.phase!=='ready'||this.locked()||this.dirty())return;
  const epoch=this.epoch,generation=++this.listGeneration,current=()=>epoch===this.epoch&&generation===this.listGeneration;
  this.patch({status,offset,list:null,listLoading:true,listError:''});const params=new URLSearchParams({limit:'24',offset:String(offset)});if(status)params.set('status',status);
  try{const value=await this.request(`${this.base()}?${params}`,v=>page(v,parseComplaint),current);if(current())this.patch({list:value});}catch(e){if(current())this.patch({listError:message(e)});}finally{if(current())this.patch({listLoading:false});}
 }
 closeDetail(){if(this.locked()||this.dirty())return;++this.detailGeneration;++this.historyGeneration;this.patch({selectedId:null,selected:null,history:null,detailLoading:false,historyLoading:false,reason:'',commandError:'',receipt:null});}
 async select(id:string){
  if(this.state.phase!=='ready'||this.locked()||this.dirty()||!uuid(id))return;
  const epoch=this.epoch,generation=++this.detailGeneration,current=()=>epoch===this.epoch&&generation===this.detailGeneration;++this.historyGeneration;
  this.patch({selectedId:id,selected:null,detailLoading:true,detailError:'',history:null,historyLoading:false,historyError:'',receipt:null,commandError:''});
  try{const value=await this.request(`${this.base()}/${id}`,parseComplaint,current);check(value.id===id);if(current()){this.patch({selected:value});await this.history(0);}}catch(e){if(current())this.patch({detailError:message(e)});}finally{if(current())this.patch({detailLoading:false});}
 }
 async history(offset=this.state.historyOffset){const id=this.state.selectedId;if(this.state.phase!=='ready'||!id)return;const epoch=this.epoch,generation=++this.historyGeneration,current=()=>epoch===this.epoch&&generation===this.historyGeneration&&id===this.state.selectedId;
  this.patch({historyOffset:offset,history:null,historyLoading:true,historyError:''});try{const value=await this.request(`${this.base()}/${id}/actions?limit=24&offset=${offset}`,v=>page(v,parseAction),current);check(value.items.every(a=>a.complaint_id===id));if(current())this.patch({history:value});}catch(e){if(current())this.patch({historyError:message(e)});}finally{if(current())this.patch({historyLoading:false});}}
 prepare(status:Exclude<Status,'submitted'>){const c=this.state.selected,reason=this.state.reason.trim();if(!this.platform||this.state.phase!=='ready'||this.locked()||!c||!reason||Array.from(reason).length>1000||!(c.status==='submitted'?status==='reviewing':c.status==='reviewing'&&['resolved','rejected'].includes(status)))return false;
  this.patch({command:{target:c.id,title:c.public_snapshot.payload.title,body:JSON.stringify({request_id:crypto.randomUUID(),version:c.version,status,reason}),phase:'confirm',report:false},commandError:''});return true;
 }
 prepareReport(listing:PublicListing,category:Category,description:string){if(this.platform||this.state.phase!=='ready'||this.locked()||this.state.reported||this.state.reportConflict||!description.trim()||Array.from(description.trim()).length>2000||!Object.hasOwn(categories,category))return false;
  parseListing(listing);this.patch({command:{target:listing.id,title:listing.payload.title,body:JSON.stringify({request_id:crypto.randomUUID(),listing_id:listing.id,published_version:listing.version,category,description:description.trim()}),phase:'confirm',report:true},commandError:''});return true;
 }
 cancel(){if(!this.state.busy&&this.state.command?.phase==='confirm')this.patch({command:null,commandError:''});}
 async reconcile(){const id=this.state.selectedId;if(!id||this.state.busy)return;this.patch({reconciling:false});await this.select(id);if(this.state.phase==='ready')this.patch({reconciling:!this.state.selected,commandError:'状态已变化，请重新核对最新状态、填写原因并确认。'});}
 async submit(){const command=this.state.command;if(!command||this.state.busy||this.state.phase!=='ready')return;const epoch=this.epoch,current=()=>epoch===this.epoch;this.patch({busy:true,command:{...command,phase:'sending'},commandError:''});
  try{
   if(!await this.grant(current))return;
   const input=JSON.parse(command.body);
   if(command.report){const c=await this.request('/complaints',parseComplaint,current,command.body);check(c.listing_id===input.listing_id&&c.published_version===input.published_version&&c.category===input.category&&c.description===input.description);if(current())this.patch({reported:c,command:null,busy:false,reason:''});}
   else {const result=await this.request(`${this.base()}/${command.target}/actions`,v=>{const o=record(v,['complaint','operation']);return {complaint:parseComplaint(o.complaint),operation:parseAction(o.operation)};},current,command.body);
    check(result.complaint.id===command.target&&result.operation.complaint_id===command.target&&result.operation.actor_id===this.state.identity&&result.operation.request_id===input.request_id&&result.operation.status===input.status&&result.operation.reason===input.reason);
    if(current()){this.patch({selected:result.complaint,receipt:result.operation,command:null,busy:false,reason:''});await this.history(0);await this.list();}
   }
  }catch(e){if(!current())return;
   if(e instanceof RequestError&&e.status===409){this.patch({command:null,busy:false,reason:'',commandError:e.code==='complaint_duplicate'?'此公开版本已举报，请查看我的投诉。':'状态或公开版本已变化，请重新核对后确认。',reportConflict:command.report,reconciling:!command.report});if(!command.report)await this.reconcile();}
   else if(e instanceof RequestError&&e.status===422)this.patch({busy:false,command:{...command,phase:'confirm'},commandError:e.message});
   else this.patch({busy:false,command:{...command,phase:'unknown'},commandError:'结果未知。请使用原请求重试，不要重复提交。'});
  }
 }
}
