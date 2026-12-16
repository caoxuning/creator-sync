import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, enabled } from '../src/app/dev/c-accounts/_server/service.ts';
import { validateConfig, slots, loadConfig } from '../src/app/dev/c-accounts/_server/config.ts';
import { mkdtemp, mkdir, writeFile, link, symlink, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
export function fixture() {
  const instance='a'.repeat(32);
  return {version:1,instance,schema:`test_${instance}`,apiBase:'http://127.0.0.1:9052',webOrigin:'http://localhost:9051',accounts:Object.fromEntries(['brand','creatorA','creatorB','platform'].map((s,i)=>[s,{email:`c-${s.toLowerCase()}-${instance}@example.com`,password:'x'.repeat(48),userId:`11111111-1111-4111-8111-11111111111${i}`,workspaceId:i===3?null:`22222222-2222-4222-8222-22222222222${i}`}]))};
}
const env={NODE_ENV:'development',API_BASE_URL:'http://127.0.0.1:9052',BCP_C_DEMO:'1'};
const headers={host:'localhost:9051',origin:'http://localhost:9051','content-type':'application/json'};
const req=(body={slot:'brand'},extra={})=>new Request('http://127.0.0.1:9051/dev/c-accounts/session',{method:'POST',headers:{...headers,...extra},body:JSON.stringify(body)});
test('refuses public schema, duplicate identities, extra credential fields',()=>{
  for(const change of [c=>c.schema='public',c=>c.accounts.creatorA.userId=c.accounts.brand.userId,c=>c.accounts.brand.path='/tmp']) {const c=fixture();change(c);assert.throws(()=>validateConfig(c));}
});
test('private hardlinks and directory junctions rejected before credential reads',async()=>{
 const root=await mkdtemp(join(tmpdir(),'bcp-c-demo-private-'));
 try{
  const web=join(root,'web'),other=join(root,'other');await mkdir(web);await mkdir(other);await mkdir(join(web,'.private'));
  const source=join(root,'source.json');await writeFile(source,'{}');await link(source,join(web,'.private/c-accounts-localhost.json'));
  await assert.rejects(()=>loadConfig(web),/Unsafe fixture file/);
  const linked=join(root,'linked');await mkdir(linked);await symlink(other,join(linked,'.private'),process.platform==='win32'?'junction':'dir');
  await assert.rejects(()=>loadConfig(linked),/Unsafe private directory/);
 }finally{assert.ok(root.startsWith(join(tmpdir(),'bcp-c-demo-private-')));await rm(root,{recursive:true,force:true});}
});
test('disabled environments never read private credentials',async()=>{
  let reads=0;const read=async()=>{reads++;return fixture();};
  for(const e of [{...env,NODE_ENV:'production'},{...env,API_BASE_URL:'http://127.0.0.1:9002'},{...env,BCP_C_DEMO:undefined}]) assert.equal(await enabled(new Headers(headers),'GET',e,read),null);
  for(const h of [{...headers,host:'127.0.0.1:9001'},{...headers,host:'127.0.0.1:9051'},{...headers,origin:'https://evil.test'},{...headers,'sec-fetch-site':'cross-site'}]) assert.equal(await enabled(new Headers(h),'POST',env,read),null);
  assert.equal(reads,0);
});
test('enum only and metadata excludes secrets',async()=>{
 const handle=createHandler({env,readConfig:async()=>fixture(),fetcher:async()=>{throw Error('unexpected');}});
 for(const body of [{slot:'owner'},{slot:'brand',user:'x'},{slot:'__proto__'}]) assert.equal((await handle(req(body))).status,400);
 const result=await handle(new Request('http://127.0.0.1:9051/dev/c-accounts/session',{headers}));
 const data=await result.json();assert.deepEqual(data.slots,slots);assert.ok(!JSON.stringify(data).includes('password'));assert.ok(!JSON.stringify(data).includes('@'));
});
for(const slot of ['brand','creatorA','creatorB','platform']) test(`normal login exact ${slot} verification and fixed landing`,async()=>{
 const c=fixture(),a=c.accounts[slot];
 const handle=createHandler({env,readConfig:async()=>c,fetcher:async(url)=>{
 if(url.endsWith('/c-demo/identity'))return Response.json({instance:c.instance,schema:c.schema});
 if(url.endsWith('/auth/login'))return Response.json({}, {headers:{'Set-Cookie':`bcp_session=${'s'.repeat(48)}; HttpOnly; Path=/; SameSite=lax`}});
 if(url.endsWith('/auth/me'))return Response.json({id:a.userId,email:a.email});
 if(url.endsWith('/auth/capabilities'))return Response.json({platform_admin:slot==='platform'});
 return Response.json({items:slot==='platform'?[]:[{id:a.workspaceId,kind:slot==='brand'?'client':'creator',role:'owner'}]});
 }});
 const res=await handle(req({slot}));assert.equal(res.status,200);assert.ok(res.headers.get('set-cookie'));assert.equal((await res.json()).destination,slot==='platform'?'/platform/users':`/app/${a.workspaceId}/overview`);
});
test('failed candidate is logged out and never forwarded',async()=>{
 const calls=[];const handle=createHandler({env,readConfig:async()=>fixture(),fetcher:async(url)=>{
 calls.push(url);if(url.endsWith('/c-demo/identity'))return Response.json({instance:fixture().instance,schema:fixture().schema});if(url.endsWith('/auth/login'))return Response.json({}, {headers:{'Set-Cookie':`bcp_session=${'s'.repeat(48)}; HttpOnly; Path=/; SameSite=lax`}});return Response.json({id:'wrong'});
 }});const res=await handle(req());assert.equal(res.status,502);assert.equal(res.headers.get('set-cookie'),null);assert.ok(calls.at(-1).endsWith('/auth/logout'));
});
test('unattested backend never receives login credentials',async()=>{
 const paths=[];const handle=createHandler({env,readConfig:async()=>fixture(),fetcher:async(url)=>{paths.push(url);return Response.json({schema:'public',instance:fixture().instance});}});
 assert.equal((await handle(req())).status,502);assert.equal(paths.length,1);assert.ok(paths[0].endsWith('/c-demo/identity'));
});
for(const mode of ['wrong-kind','wrong-owner','extra-membership','platform-membership','wrong-capability'])test(`${mode} refuses and cleans candidate`,async()=>{
 const c=fixture(),slot=mode==='platform-membership'?'platform':'creatorA',a=c.accounts[slot];let revoked=false;
 const handle=createHandler({env,readConfig:async()=>c,fetcher:async(url)=>{
  if(url.endsWith('/c-demo/identity'))return Response.json({schema:c.schema,instance:c.instance});
  if(url.endsWith('/auth/login'))return Response.json({}, {headers:{'Set-Cookie':`bcp_session=${'s'.repeat(48)}; HttpOnly; Path=/; SameSite=lax`}});
  if(url.endsWith('/auth/logout')){revoked=true;return Response.json({ok:true});}
  if(url.endsWith('/auth/me'))return Response.json({id:a.userId,email:a.email});
  if(url.endsWith('/auth/capabilities'))return Response.json({platform_admin:mode==='wrong-capability'||slot==='platform'});
  const space={id:a.workspaceId,kind:mode==='wrong-kind'?'client':'creator',role:mode==='wrong-owner'?'admin':'owner'};
  return Response.json({items:mode==='extra-membership'?[space,space]:[space]});
 }});
 const res=await handle(req({slot}));assert.equal(res.status,502);assert.equal(res.headers.get('set-cookie'),null);assert.ok(revoked);
});
