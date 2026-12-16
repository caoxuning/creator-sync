import type {LibraryAssetOut,LibraryReuseOut} from './types';

const libraryText=(v:unknown)=>typeof v==='string';
const libraryNullableText=(v:unknown)=>v===null||libraryText(v);
const libraryTexts=(v:unknown)=>Array.isArray(v)&&v.every(libraryText);
export function libraryAsset(value:unknown):LibraryAssetOut {
  const a=value as LibraryAssetOut;
  if(!a||!Number.isInteger(a.version)||a.version<1||!['id','title','usage_scope','policy_hash','brand_id','source_project_id','source_task_id','submission_id','accepted_at','created_at','updated_at'].every(k=>libraryText(a[k as keyof LibraryAssetOut]))||!libraryNullableText(a.product_id)||!libraryNullableText(a.preview_url)||!libraryTexts(a.tags)||!libraryTexts(a.allowed_channels)||!a.allowed_channels.length||!['photography','detail_page','other'].includes(a.category)||!['image','detail_page'].includes(a.content_type)||!Number.isInteger(a.sequence)||a.sequence<1||!Number.isInteger(a.resource_count)||a.resource_count<0||typeof a.archived!=='boolean')throw new LibraryHttpError(0,'invalid_response');
  return a;
}
export function libraryReuse(value:unknown):LibraryReuseOut {
  const r=value as LibraryReuseOut;
  if(!r||!Number.isInteger(r.version)||r.version<1||!Number.isInteger(r.policy_version)||r.policy_version<1||!['id','asset_id','asset_title','target_id','target_title','target_href','channel','purpose','policy_hash','usage_scope','created_by','created_by_name','decision_reason','created_at','updated_at'].every(k=>libraryText(r[k as keyof LibraryReuseOut]))||!['project','plan_item'].includes(r.target_kind)||!['pending','approved','rejected','cancelled'].includes(r.status)||!libraryTexts(r.allowed_channels)||typeof r.scope_current!=='boolean'||typeof r.can_download!=='boolean'||!libraryNullableText(r.decided_by_name)||!libraryNullableText(r.decided_at))throw new LibraryHttpError(0,'invalid_response');
  return r;
}
export function libraryPermissions(role:string,userId:string,reuse?:{status:string;created_by:string}) {
  const manage=role==='owner'||role==='admin';
  return {manage,apply:manage||role==='member',cancel:reuse?.status==='pending'&&(manage||role==='member'&&reuse.created_by===userId)};
}
export function libraryTargetAllowed(asset:{brand_id:string;product_id:string|null;allowed_channels:string[]},target:{brand_id:string;product_id?:string|null;channel:string}) {
  return asset.brand_id===target.brand_id&&asset.product_id===target.product_id&&asset.allowed_channels.includes(target.channel);
}
export class LibraryCommand {
  path:string;json:string;create:boolean;state:'ready'|'unknown'|'conflict'|'blocked'='ready';
  constructor(path:string,body:unknown,create=false){this.path=path;this.json=JSON.stringify(body);this.create=create;}
  get canSend(){return this.state==='ready'||this.state==='unknown'&&this.create;}
  fail(status:number){this.state=status===409?'conflict':status===0||status>=500?(this.create?'unknown':'blocked'):'blocked';}
}
export class LibraryHttpError extends Error {
  status:number;code:string;
  constructor(status:number,code:string){super(code);this.status=status;this.code=code;}
}
export class LibraryTransport {
  active:()=>boolean;denied:()=>void;fetcher:typeof fetch;controllers=new Set<AbortController>();expired=false;
  constructor(active:()=>boolean,denied:()=>void,fetcher:typeof fetch=fetch){this.active=active;this.denied=denied;this.fetcher=fetcher;}
  get pending(){return this.controllers.size;}
  check(){if(this.expired||!this.active())throw new DOMException('Expired','AbortError');}
  dispose(){this.expired=true;this.controllers.forEach(c=>c.abort());}
  async read<T>(path:string,options:{method?:string;json?:string;active?:()=>boolean}={},blob=false):Promise<T>{
    this.check();if(options.active&&!options.active())throw new DOMException('Expired','AbortError');const c=new AbortController();this.controllers.add(c);let timeout=false;
    const timer=setTimeout(()=>{timeout=true;c.abort();},20000);
    const check=()=>{this.check();if(c.signal.aborted||options.active&&!options.active())throw new DOMException('Expired','AbortError');};
    try{
      const fetcher=this.fetcher;
      const response=await fetcher(`/api/v1${path}`,{method:options.method??'GET',body:options.json,headers:options.json?{'Content-Type':'application/json'}:undefined,credentials:'same-origin',cache:'no-store',signal:c.signal});
      check();
      if(!response.ok){const value=await response.json().catch(()=>null);check();if([401,403,404].includes(response.status)) {this.dispose();this.denied();if(response.status===401&&typeof window!=='undefined')window.dispatchEvent(new Event('bcp:unauthenticated'));}throw new LibraryHttpError(response.status,value?.error?.code??'http_error');}
      const result=blob?await response.blob():await response.json();check();return result as T;
    }catch(e){if(!this.active())throw new DOMException('Expired','AbortError');if(timeout)throw new LibraryHttpError(0,'timeout');throw e;}
    finally{clearTimeout(timer);this.controllers.delete(c);}
  }
}
export const libraryChannels={xiaohongshu:'小红书',wechat_video:'微信视频号',taobao:'淘宝',douyin:'抖音',website:'网站',other:'其他'};
export const libraryCategories={photography:'摄影',detail_page:'详情页',other:'其他'};
export const libraryStatuses={pending:'待审批',approved:'已批准',rejected:'已拒绝',cancelled:'已取消'};
export const libraryUuid=(value:string)=>/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value);
