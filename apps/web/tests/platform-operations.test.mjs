import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
const url=new URL('../src/components/platform-operations/domain.ts',import.meta.url);
const d=existsSync(url)?await import(url):{};
const json=(v,status=200)=>new Response(JSON.stringify(v),{status});
const empty={items:[],total:0,pending:0,failed:0};
const task={id:'11111111-1111-4111-8111-111111111111',created_at:'2026-11-09T00:00:00Z',attempts:3,error_code:'storage_unavailable'};
function fixture(){let read=()=>json(empty),cap=true;const calls=[];const store=new d.OperationsStore(async(u,o)=>{calls.push({u,o});return u.endsWith('capabilities')?json({platform_admin:cap}):read(u);});return {store,calls,read:f=>read=f,deny:()=>cap=false};}
test('requires current platform capability before any operations read',async()=>{assert.equal(typeof d.OperationsStore,'function');const f=fixture();f.deny();await f.store.start('a');assert.equal(f.store.state.phase,'denied');assert.equal(f.calls.length,1);});
test('reads only and sends explicit filter and server pagination',async()=>{const f=fixture();await f.store.start('a');await f.store.load('cleanup','failed',24);assert.equal(f.calls.at(-1).u,'/api/v1/platform/operations/cleanup?state=failed&limit=24&offset=24');assert.ok(f.calls.every(c=>c.o.method==='GET'&&c.o.cache==='no-store'));});
test('forbidden refresh clears all retained sensitive results',async()=>{const f=fixture();f.read(()=>json({...empty,items:[task],total:1,failed:1}));await f.store.start('a');assert.equal(f.store.state.cleanup.items.length,1);f.read(()=>json({},403));await f.store.load();assert.equal(f.store.state.phase,'denied');assert.equal(f.store.state.cleanup,null);assert.equal(f.store.state.usage,null);});
test('late earlier filter response cannot restore an obsolete page',async()=>{const f=fixture();await f.store.start('a');let release;f.read(u=>u.includes('state=pending')?new Promise(r=>release=r):json(empty));const old=f.store.load('cleanup','pending');await f.store.load('cleanup','failed');release(json({...empty,items:[task],total:1,failed:1}));await old;assert.equal(f.store.state.filter,'failed');assert.equal(f.store.state.cleanup.items.length,0);});
test('closing an identity rejects in-flight responses',async()=>{const f=fixture();await f.store.start('a');let release;f.read(()=>new Promise(r=>release=r));const read=f.store.load();f.store.close();release(json({...empty,items:[task],total:1,failed:1}));await read;assert.equal(f.store.state.cleanup,null);});
test('unavailable or malformed refresh never displays stale zero-success or raw errors',async()=>{const f=fixture();await f.store.start('a');f.read(()=>json({error:{message:'SECRET storage/path'}},503));await f.store.load();assert.equal(f.store.state.cleanup,null);assert.ok(f.store.state.error);assert.ok(!f.store.state.error.includes('SECRET'));f.read(()=>json({...empty,items:[{...task,error_code:'/SECRET/path'}],total:1,failed:1}));await f.store.load();assert.equal(f.store.state.cleanup,null);assert.ok(f.store.state.error);});
test('format bytes keeps zero and large registered values meaningful',()=>{assert.equal(d.formatBytes(0),'0 B');assert.equal(d.formatBytes(1024),'1 KiB');assert.equal(d.formatBytes(2**40),'1 TiB');});
test('cleanup parser enforces exact filter totals and row state consistency',()=>{
  const pending={id:'22222222-2222-4222-8222-222222222222',created_at:'2026-11-09T00:00:00Z',attempts:0,error_code:null};
  assert.deepEqual(d.parseCleanup({...empty,items:[pending],total:1,pending:1},'pending'),{...empty,items:[pending],total:1,pending:1});
  assert.deepEqual(d.parseCleanup({...empty,items:[task],total:1,failed:1},'failed'),{...empty,items:[task],total:1,failed:1});
  assert.deepEqual(d.parseCleanup({items:[task,pending],total:2,pending:1,failed:1},'all'),{items:[task,pending],total:2,pending:1,failed:1});
  for(const [value,filter] of [
    [{items:[task],total:1,pending:1,failed:1},'all'],
    [{items:[task],total:1,pending:0,failed:1},'pending'],
    [{items:[pending],total:1,pending:1,failed:0},'failed'],
    [{items:[{...task,error_code:null}],total:1,failed:1},'failed'],
    [{items:[{...pending,error_code:'unclassified'}],total:1,pending:1},'pending'],
    [{items:[{...task,attempts:0,error_code:'unclassified'}],total:1,failed:1},'failed'],
    [{items:[pending],total:1,pending:1,failed:0},'unknown'],
  ]) assert.throws(()=>d.parseCleanup(value,filter));
});

const usage={captured_at:'2026-11-09T00:00:00Z',users:{total:2,suspended:1},workspaces:{total:1,client:0,creator:1},listings:{total:0,draft:0,published:0,work:0,service:0,demand:0},files:{records:0,bytes:0,sources:['catalog','production','marketplace','finance_receipts','message_attachments'].map(source=>({source,records:0,bytes:0}))},ai:{embedding:{runs:0,succeeded:0,failed:0,total_latency_ms:0},generation:{requests:0,succeeded:0,failed:0,pending:0,total_latency_ms:0,prompt_tokens:0,completion_tokens:0}}};
test('usage parser accepts complete reconciled aggregate but rejects missing sources or inconsistent totals',()=>{assert.deepEqual(d.parseUsage(usage),usage);assert.throws(()=>d.parseUsage({...usage,files:{...usage.files,sources:[]}}));assert.throws(()=>d.parseUsage({...usage,workspaces:{...usage.workspaces,total:3}}));assert.throws(()=>d.parseUsage({...usage,files:{...usage.files,bytes:1}}));assert.throws(()=>d.parseUsage({...usage,users:{total:0,suspended:1}}));for(const bad of [{...usage,ai:undefined},{...usage,ai:{...usage.ai,embedding:{...usage.ai.embedding,runs:1}}},{...usage,ai:{...usage.ai,generation:{...usage.ai.generation,requests:1}}},{...usage,ai:{...usage.ai,generation:{...usage.ai.generation,succeeded:1}}},{...usage,ai:{...usage.ai,embedding:{...usage.ai.embedding,failed:-1}}}])assert.throws(()=>d.parseUsage(bad));});
test('switching from cleanup to usage clears the previous view and uses only its read endpoint',async()=>{const f=fixture();await f.store.start('a');f.read(()=>json(usage));await f.store.load('usage');assert.deepEqual(f.store.state.usage,usage);assert.equal(f.store.state.cleanup,null);assert.equal(f.calls.at(-1).u,'/api/v1/platform/operations/usage');});

const actor='11111111-1111-4111-8111-111111111111';
const target='22222222-2222-4222-8222-222222222222';
const operation='33333333-3333-4333-8333-333333333333';
const grant={id:'44444444-4444-4444-8444-444444444444',created_at:'2026-12-01T00:00:00Z',action:'platform.administrator.grant',effect:'granted',actor_id:actor,target_id:target,operation_id:null};
const restriction={id:'55555555-5555-4555-8555-555555555555',created_at:'2026-12-02T00:00:00Z',action:'platform.content.restriction',effect:'restricted',actor_id:actor,target_id:target,operation_id:operation};
const security={items:[restriction,grant],total:2,retention_days:90};
test('security parser accepts exact redacted rows and rejects wrong action/effect or extra fields',()=>{
  assert.deepEqual(d.parseSecurity(security),security);
  assert.deepEqual(d.parseSecurity({items:[restriction],total:1,retention_days:90},'platform.content.restriction').items,[restriction]);
  for(const bad of [
    {...security,retention_days:0}, {...security,retention_days:3651}, {...security,extra:1},
    {...security,items:[{...grant,reason:'private'}],total:1},
    {...security,items:[{...restriction,effect:'suspended'}],total:1},
    {...security,items:[{...grant,action:'unknown'}],total:1},
    {...security,items:[{...grant,operation_id:'not-uuid'}],total:1},
    {...security,items:[{...grant,actor_id:'not-uuid'}],total:1},
    {...security,items:[{...grant,target_id:null}],total:1},
  ]) assert.throws(()=>d.parseSecurity(bad));
  assert.throws(()=>d.parseSecurity(security,'platform.account.status'));
});
function securityFixture(){let read=()=>json(empty),caps=true;const calls=[];const store=new d.OperationsStore(async(u,o)=>{calls.push({u,o});return u.endsWith('capabilities')?json({platform_admin:caps}):read(u);});return {store,calls,read:f=>read=f};}
test('security tab loads only its endpoint and explicit action filter',async()=>{
  const f=securityFixture();f.read(u=>u.includes('security-events')?json(u.includes('action=platform.content.restriction')?{...security,items:[restriction],total:1}:security):json(empty));await f.store.start('a');
  await f.store.load('security','platform.content.restriction',24);
  assert.equal(f.calls.at(-1).u,'/api/v1/platform/operations/security-events?action=platform.content.restriction&limit=24&offset=24');
  assert.deepEqual(f.store.state.security,{...security,items:[restriction],total:1});assert.equal(f.store.state.cleanup,null);assert.equal(f.store.state.usage,null);
  assert.ok(f.calls.every(c=>c.o.method==='GET'&&c.o.cache==='no-store'));
  await f.store.load();
  assert.equal(f.calls.at(-1).u,'/api/v1/platform/operations/security-events?action=platform.content.restriction&limit=24&offset=24');
  await f.store.load('security','all',0);
  assert.equal(f.calls.at(-1).u,'/api/v1/platform/operations/security-events?limit=24&offset=0');
});
test('security load failure and denial clear retained rows',async()=>{
  const f=securityFixture();f.read(u=>u.includes('security-events')?json(security):json(empty));await f.store.start('a');await f.store.load('security','all',0);assert.equal(f.store.state.security.items.length,2);
  f.read(()=>json({error:{message:'SECRET'}},503));await f.store.load();assert.equal(f.store.state.security,null);assert.ok(f.store.state.error);assert.ok(!f.store.state.error.includes('SECRET'));
  f.read(u=>u.includes('security-events')?json(security):json(empty));await f.store.load();f.read(()=>json({},403));await f.store.load();assert.equal(f.store.state.phase,'denied');assert.equal(f.store.state.security,null);
});
test('security late response cannot overwrite a newer filter or closed identity',async()=>{
  const f=securityFixture();f.read(u=>u.includes('security-events')?json(security):json(empty));await f.store.start('a');
  let release;f.read(()=>new Promise(r=>release=r));const old=f.store.load('security','all',0);
  f.read(u=>u.includes('security-events')?json({items:[grant],total:1,retention_days:90}):json(empty));
  await f.store.load('security','platform.administrator.grant',0);release(json(security));await old;
  assert.equal(f.store.state.securityFilter,'platform.administrator.grant');assert.equal(f.store.state.security.items.length,1);
  let release2;f.read(()=>new Promise(r=>release2=r));const pending=f.store.load('security','all',0);f.store.close();release2(json(security));await pending;assert.equal(f.store.state.security,null);
});
