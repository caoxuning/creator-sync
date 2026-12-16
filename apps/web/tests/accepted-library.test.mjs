import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import ts from 'typescript';
const root=fileURLToPath(new URL('../',import.meta.url));
const domainPath=path.join(root,'src/components/accepted-library/domain.ts');
const d=existsSync(domainPath)?await import(new URL('../src/components/accepted-library/domain.ts',import.meta.url)):{};
if(process.argv[1]===fileURLToPath(import.meta.url)){
 test('N01 roles: manager only registration; member own pending cancellation; viewer read-only',()=>{
  assert.equal(typeof d.libraryPermissions,'function','Library permission boundary missing');
  for(const role of ['owner','admin'])assert.equal(d.libraryPermissions(role,'me',{status:'pending',created_by:'other'}).manage,true);
  assert.deepEqual(d.libraryPermissions('member','me',{status:'pending',created_by:'other'}),{manage:false,apply:true,cancel:false});
  assert.equal(d.libraryPermissions('member','me',{status:'pending',created_by:'me'}).cancel,true);
  for(const role of ['viewer','platform_admin',''])assert.deepEqual(d.libraryPermissions(role,'me',{status:'pending',created_by:'me'}),{manage:false,apply:false,cancel:false});
 });
 test('N02 exact null product/channel target boundary, never asset/source ID substitution',()=>{
  assert.equal(typeof d.libraryTargetAllowed,'function','Library target check missing');
  const a={brand_id:'b',product_id:null,allowed_channels:['social']};
  assert.equal(d.libraryTargetAllowed(a,{brand_id:'b',product_id:null,channel:'social'}),true);
  for(const t of [{brand_id:'x',product_id:null,channel:'social'},{brand_id:'b',product_id:'p',channel:'social'},{brand_id:'b',channel:'social'},{brand_id:'b',product_id:null,channel:'web'}])assert.equal(d.libraryTargetAllowed(a,t),false);
 });
 test('N03 unknown freezes original UUID and JSON; conflict forbids stale confirmation',()=>{
  assert.equal(typeof d.LibraryCommand,'function','Library command boundary missing');
  const c=new d.LibraryCommand('/assets',{request_id:'uuid',tags:['one']},true);const json=c.json;
  c.fail(503);assert.equal(c.state,'unknown');assert.equal(c.json,json);assert.equal(c.canSend,true);
  c.fail(409);assert.equal(c.state,'conflict');assert.equal(c.canSend,false);assert.equal(c.json,json);
 });
 test('N04 late 200/401/403 and blob results do not affect a replacement scope',async()=>{
  assert.equal(typeof d.LibraryTransport,'function','Library scoped transport missing');
  for(const status of [200,401,403])for(const blob of [false,true]){
   let resolve;let active=true,denied=0;const transport=new d.LibraryTransport(()=>active,()=>denied++,()=>new Promise(r=>resolve=r));
   const pending=transport.read('/workspaces/a/library/assets',{},blob);active=false;
   resolve(new Response(blob?'private':JSON.stringify({id:'old'}),{status}));
   await assert.rejects(pending,{name:'AbortError'});assert.equal(denied,0);
  }
 });
 test('N05 live rejection clears data once and transport can release pending without replay',async()=>{
  assert.equal(typeof d.LibraryTransport,'function','Library scoped transport missing');
  let denied=0;const transport=new d.LibraryTransport(()=>true,()=>denied++,async()=>new Response('{}',{status:403}));
  await assert.rejects(transport.read('/workspaces/a/library/assets'));assert.equal(denied,1);assert.equal(transport.pending,0);
  await assert.rejects(transport.read('/workspaces/a/library/assets'),{name:'AbortError'});assert.equal(denied,1);
 });
 test('N06 disposed request cannot return after StrictMode lifetime starts again',async()=>{
  let resolve;const transport=new d.LibraryTransport(()=>true,()=>{},()=>new Promise(r=>resolve=r));
  const pending=transport.read('/workspaces/a/library/assets');transport.dispose();transport.expired=false;
  resolve(new Response(JSON.stringify({id:'stale'})));await assert.rejects(pending,{name:'AbortError'});
 });
 test('N07 malformed successful DTO cannot confirm writes or crash details',()=>{
  assert.equal(typeof d.libraryAsset,'function','Library asset response decoder missing');
  assert.equal(typeof d.libraryReuse,'function','Library reuse response decoder missing');
  for(const value of [null,{}, {id:'asset',version:1}]){assert.throws(()=>d.libraryAsset(value));assert.throws(()=>d.libraryReuse(value));}
 });
}

// Real React tree, HTTP controlled by Playwright; no business/database acceptance claim.
export async function startLibraryHarness(){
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
 const entryPath=path.join(root,'src/components/accepted-library/page.tsx'),entry=existsSync(entryPath)?visit(entryPath):null,react=visit(require.resolve('react')),dom=visit(require.resolve('react-dom/client'));
 const bundle=`(()=>{const process={env:{NODE_ENV:'production'}},modules=[${modules.map(s=>`function(require,module,exports){${s}\n}`).join(',')}],cache={};function require(id){if(cache[id])return cache[id].exports;const m=cache[id]={exports:{}};modules[id](require,m,m.exports);return m.exports;}return {component:${entry===null?'{}':`require(${entry})`},React:require(${react}),DOM:require(${dom})};})()`;
 const css=['src/app/globals.css','src/components/accepted-library/library.css'].filter(p=>existsSync(path.join(root,p))).map(p=>readFileSync(path.join(root,p),'utf8')).join('\n');
 const {createServer}=await import('node:http');const server=createServer((req,res)=>{
  if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(`const h=${bundle},p=new URLSearchParams(location.search);window.fixtureSession={user:{id:'me'},loading:false};window.fixtureWorkspace={id:'fixture',kind:p.get('kind')||'client',role:p.get('role')||'owner'};const root=h.DOM.createRoot(document.getElementById('root'));const render=()=>root.render(h.React.createElement(h.component.AcceptedLibraryPage||(()=>h.React.createElement('p',null,'AcceptedLibraryPage missing'))));window.addEventListener('fixture-context',e=>{Object.assign(window.fixtureWorkspace,e.detail.workspace||{});if(e.detail.user)window.fixtureSession={user:{id:e.detail.user},loading:false};render();});render();`);return;}
  res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><body><a href="/outside">全局项目</a><main id="root" style="max-width:1440px;margin:auto;padding:24px;min-width:0"></main><script src="/bundle.js"></script></body></html>`);
 });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));return {origin:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))};
}
