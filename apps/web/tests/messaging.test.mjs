import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import ts from 'typescript';
const root=fileURLToPath(new URL('../',import.meta.url));
const p=path.join(root,'src/components/messaging/domain.ts');
const d=existsSync(p)?await import(new URL('../src/components/messaging/domain.ts',import.meta.url)):{};
if(process.argv[1]===fileURLToPath(import.meta.url)){
 test('R1 watermark advances only through contiguous fetched sequences',()=>{
  assert.equal(typeof d.messagingWatermark,'function');assert.equal(d.messagingWatermark(1,[{sequence:2},{sequence:3}]),3);assert.equal(d.messagingWatermark(3,[{sequence:2},{sequence:3},{sequence:4}]),4);assert.throws(()=>d.messagingWatermark(1,[{sequence:3}]));assert.throws(()=>d.messagingWatermark(1,[{sequence:2},{sequence:4}]));assert.equal(d.messagingWatermark(9,[]),9);
 });
 test('O1 message metadata requires real nullable schema fields, never missing width height preview',()=>{
  assert.equal(typeof d.messagingMessage,'function');const m={id:'11111111-1111-4111-8111-111111111111',conversation_id:'11111111-1111-4111-8111-111111111111',sequence:1,sender_workspace_id:'11111111-1111-4111-8111-111111111111',sender_user_id:'11111111-1111-4111-8111-111111111111',sender_name:'name',text:'text',created_at:'2026-11-03T00:00:00Z',attachment:{filename:'a.txt',mime_type:'text/plain',size:1,width:null,height:null,content_url:'/private',preview_url:null}};
  assert.deepEqual(d.messagingMessage(m),m);for(const key of ['width','height','preview_url']){const bad=structuredClone(m);delete bad.attachment[key];assert.throws(()=>d.messagingMessage(bad));}assert.throws(()=>d.messagingMessage({...m,sequence:0}));
 });
 test('O1 transport invokes browser fetch without a class receiver',async()=>{const t=new d.MessagingTransport(()=>true,()=>{},function(){assert.equal(this,undefined);return Promise.resolve(new Response('{}'));});await t.read('/x');});
 test('O1 query omits empty enum and requires paired exact source',()=>{
  assert.equal(typeof d.messagingQuery,'function');
  assert.equal(d.messagingQuery({status:'',limit:24,offset:0}),'?limit=24&offset=0');
  assert.throws(()=>d.messagingQuery({source_kind:'cooperation'}));
  assert.match(d.messagingQuery({source_kind:'consultation',source_id:'id'}),/source_kind=consultation&source_id=id/);
 });
 test('O1 sequence merge is ascending and deduplicated',()=>{
  assert.equal(typeof d.mergeMessages,'function');assert.deepEqual(d.mergeMessages([{sequence:2},{sequence:1}],[{sequence:2},{sequence:3}]).map(x=>x.sequence),[1,2,3]);
 });
 test('O1 unknown holds exact JSON UUID and raw File; conflict stops replay',()=>{
  assert.equal(typeof d.MessageCommand,'function');const f=new File(['a'],'a.txt',{type:'text/plain'});
  const c=new d.MessageCommand('/files',{request_id:'uuid',text:'  原文\n'},f);const json=c.json;c.fail(503);
  assert.equal(c.state,'unknown');assert.equal(c.file,f);assert.equal(c.json,json);assert.equal(c.canSend,true);
  c.fail(409);assert.equal(c.canSend,false);assert.equal(c.state,'conflict');
 });
 test('O1 stale JSON/blob 200/401/403 never settles replacement scope',async()=>{
  assert.equal(typeof d.MessagingTransport,'function');
  for(const status of [200,401,403])for(const blob of [true,false]){let finish,live=true,denied=0;const t=new d.MessagingTransport(()=>live,()=>denied++,()=>new Promise(r=>finish=r));const pending=t.read('/x',{},blob);live=false;finish(new Response('{}',{status}));await assert.rejects(pending,{name:'AbortError'});assert.equal(denied,0);assert.equal(t.pending,0);}
 });
 test('O1 current refusal expires transport and releases pending',async()=>{
  let n=0;assert.equal(typeof d.MessagingTransport,'function');const t=new d.MessagingTransport(()=>true,()=>n++,async()=>new Response('{}',{status:403}));await assert.rejects(t.read('/x'));assert.equal(n,1);assert.equal(t.pending,0);await assert.rejects(t.read('/x'),{name:'AbortError'});
 });
}

// Bundles the real React subtree; Playwright supplies strict HTTP DTO fixtures.
export async function startMessagingHarness(){
 const require=createRequire(import.meta.url),modules=[],ids=new Map();
 function visit(filename){
  if(ids.has(filename))return ids.get(filename);const id=modules.length;ids.set(filename,id);modules.push('');
  let source=filename.endsWith('.css')?'':readFileSync(filename,'utf8');
  if(/\.tsx?$/.test(filename))source=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  source=source.replace(/require\(["']([^"']+)["']\)/g,(_,s)=>{
   if(s==='../session')return '({useSession:()=>window.fixtureSession})';
   if(s==='../shell')return '({useWorkspace:()=>({workspace:window.fixtureWorkspace})})';
   if(s==='next/navigation')return '({useSearchParams:()=>new URLSearchParams(location.search)})';
   const base=s.startsWith('@/')?path.join(root,'src',s.slice(2)):path.resolve(path.dirname(filename),s);
   const target=s.startsWith('.')||s.startsWith('@/')?['','.ts','.tsx','.js','/index.js'].map(ext=>base+ext).find(existsSync):createRequire(filename).resolve(s);
   if(!target)throw Error(`Cannot resolve ${s}`);return `require(${visit(target)})`;
  });modules[id]=source;return id;
 }
 const entryPath=path.join(root,'src/components/messaging/page.tsx'),entry=existsSync(entryPath)?visit(entryPath):null,react=visit(require.resolve('react')),dom=visit(require.resolve('react-dom/client'));
 const bundle=`(()=>{const process={env:{NODE_ENV:'production'}},modules=[${modules.map(s=>`function(require,module,exports){${s}\n}`).join(',')}],cache={};function require(id){if(cache[id])return cache[id].exports;const m=cache[id]={exports:{}};modules[id](require,m,m.exports);return m.exports;}return {component:${entry===null?'{}':`require(${entry})`},React:require(${react}),DOM:require(${dom})};})()`;
 const css=['src/app/globals.css','src/components/messaging/messaging.css'].filter(p=>existsSync(path.join(root,p))).map(p=>readFileSync(path.join(root,p),'utf8')).join('\n');
 const {createServer}=await import('node:http');const server=createServer((req,res)=>{
  if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(`const h=${bundle},p=new URLSearchParams(location.search);window.fixtureSession={user:{id:'me'},loading:false};window.fixtureWorkspace={id:'fixture',kind:'brand',role:p.get('role')||'owner'};const root=h.DOM.createRoot(document.getElementById('root'));const render=()=>root.render(h.React.createElement(h.component.MessagingPage||(()=>h.React.createElement('p',null,'MessagingPage missing'))));window.addEventListener('fixture-context',e=>{Object.assign(window.fixtureWorkspace,e.detail.workspace||{});if(e.detail.user)window.fixtureSession.user={id:e.detail.user};render();});window.mountMessagingRouteLink=()=>{window.routerPushes=0;const node=document.createElement('div');document.body.prepend(node);h.DOM.createRoot(node).render(h.React.createElement('a',{href:'/next-route',onClick:e=>{e.preventDefault();window.routerPushes++;history.pushState(null,'','/next-route');}},'React路由入口'));};render();`);return;}
  res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><body><a href="/outside">全局项目</a><main id="root" style="max-width:1600px;margin:auto;padding:16px;min-width:0"></main><script src="/bundle.js"></script></body></html>`);
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));return {origin:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise((r,j)=>server.close(e=>e?j(e):r()))};
}
