import { guard, webRoot } from '../../roles/_server/service.ts';
import { loadConfig, slots, validateConfig, type Slot } from './config.ts';
type Environment={NODE_ENV?:string;API_BASE_URL?:string;BCP_C_DEMO?:string};
export async function enabled(headers:Headers,method:string,env:Environment=process.env,read:()=>Promise<unknown>=()=>loadConfig(webRoot())){
  if(env.BCP_C_DEMO!=='1' || env.API_BASE_URL!=='http://127.0.0.1:9052' || headers.get('host')!=='localhost:9051')return null;
  const origin=guard(headers,method,{...env,DEV_ROLES_PORT:'9051'});if(!origin)return null;
  try{return {origin,config:validateConfig(await read())};}catch{return null;}
}
const response=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store, max-age=0','Vary':'Host, Origin, Cookie','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
export function createHandler({env=process.env,readConfig=()=>loadConfig(webRoot()),fetcher=fetch}:{env?:Environment;readConfig?:()=>Promise<unknown>;fetcher?:typeof fetch}={}){
 return async(request:Request)=>{
  const active=await enabled(request.headers,request.method,env,readConfig);if(!active)return response({error:'not_found'},404);
  if(request.method==='GET')return response({slots});
  if(request.method!=='POST')return response({error:'method_not_allowed'},405);
  let slot:Slot;
  try{if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')??''))throw Error();const raw=await request.text();if(raw.length>80)throw Error();const data=JSON.parse(raw);if(!data || Object.keys(data).join(',')!=='slot' || !slots.includes(data.slot))throw Error();slot=data.slot;}catch{return response({error:'invalid_slot'},400);}
  const {config,origin}=active;let candidate:string|undefined;
  async function api(path:string,cookie?:string,body?:unknown){
   const res=await fetcher(`${config.apiBase}/api/v1${path}`,{method:body?'POST':'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   if(!res.ok)throw Error('Verification failed');return res;
  }
  try{
   const identity=await fetcher(`${config.apiBase}/c-demo/identity`,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
   const proof=await identity.json();if(!identity.ok || proof.instance!==config.instance || proof.schema!==config.schema)throw Error();
   const a=config.accounts[slot];const login=await api('/auth/login',undefined,{email:a.email,password:a.password});
   const cookies=login.headers.getSetCookie().filter(v=>v.startsWith('bcp_session='));
   // Capture a valid opaque candidate before attribute checks, so failed candidates are revoked.
   if(cookies.length===1 && /^bcp_session=[\w-]{32,256};/.test(cookies[0]))candidate=cookies[0].split(';')[0];
   const cookie=cookies[0]??'';
   if(!candidate || !/;\s*HttpOnly(?:;|$)/i.test(cookie) || !/;\s*Path=\/(?:;|$)/i.test(cookie) || !/;\s*SameSite=lax(?:;|$)/i.test(cookie) || /;\s*Domain=|;\s*Max-Age=(?:0|-)/i.test(cookie))throw Error();
   const me=await(await api('/auth/me',candidate)).json();if(me.id!==a.userId || me.email!==a.email)throw Error();
   const spaces=await(await api('/workspaces',candidate)).json();const cap=await(await api('/auth/capabilities',candidate)).json();
   if(!Array.isArray(spaces.items) || cap.platform_admin!==(slot==='platform'))throw Error();
   if(slot==='platform'){if(spaces.items.length!==0)throw Error();}
   else{const s=spaces.items[0];if(spaces.items.length!==1 || s.id!==a.workspaceId || s.kind!==(slot==='brand'?'client':'creator') || s.role!=='owner')throw Error();}
   const result=response({destination:slot==='platform'?'/platform/users':`/app/${a.workspaceId}/overview`});result.headers.set('Set-Cookie',cookie);candidate=undefined;return result;
  }catch{return response({error:'demo_login_failed'},502);}
  finally{if(candidate){try{await api('/auth/logout',candidate,{});}catch{ /* No candidate is forwarded when verification or cleanup fails. */ }}}
 };
}
