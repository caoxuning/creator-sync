import type {components} from '@/lib/generated-api';

export type ConsultationInput=components['schemas']['ConsultationInput'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseConsultationIntent(raw:string|null,serviceId:string):ConsultationInput|null {
  if(!raw||raw.length>20000)return null;
  try {
    const value:unknown=JSON.parse(raw);
    if(!value||typeof value!=='object')return null;
    const v=value as Record<string,unknown>;
    const bounded=(key:string,max:number)=>typeof v[key]==='string'&&(v[key] as string).trim().length>0&&(v[key] as string).length<=max;
    if(v.service_id!==serviceId||!uuid.test(serviceId)||typeof v.request_id!=='string'||!uuid.test(v.request_id)||typeof v.brand_id!=='string'||!uuid.test(v.brand_id))return null;
    if(!Number.isSafeInteger(v.service_version)||(v.service_version as number)<1||!bounded('title',120)||!bounded('requirements',4000))return null;
    if(typeof v.due_date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v.due_date)||!Number.isFinite(Date.parse(v.due_date)))return null;
    if(!Array.isArray(v.option_keys)||v.option_keys.length>30||v.option_keys.some(k=>typeof k!=='string'||!k||k.length>80)||new Set(v.option_keys).size!==v.option_keys.length)return null;
    return {request_id:v.request_id,service_id:serviceId,service_version:v.service_version as number,brand_id:v.brand_id,title:v.title as string,requirements:v.requirements as string,due_date:v.due_date,option_keys:v.option_keys as string[]};
  } catch {return null;}
}

export function isDefiniteRejection(status:number,code:string) {
  return status===422||status===400||(status===409&&['marketplace_version_conflict','marketplace_unavailable'].includes(code));
}

export function listingDisplay<T>(row:{status:string;draft:T;published:{payload:T}|null}):T {
  return row.status==='published'&&row.published?row.published.payload:row.draft;
}
