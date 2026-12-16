import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import path from 'node:path';
import ts from 'typescript';
const domainURL=new URL('../src/components/reporting/domain.ts',import.meta.url);
const d=existsSync(domainURL)?await import(domainURL):{};
if(process.argv[1]===fileURLToPath(import.meta.url)){
 test('CNY minor values retain exact cents even at safe integer boundary',()=>{
  assert.equal(typeof d.money,'function');
  assert.equal(d.money(0),'0.00');assert.equal(d.money(1),'0.01');assert.equal(d.money(-12345),'-123.45');
  assert.equal(d.money(Number.MAX_SAFE_INTEGER),'90,071,992,547,409.91');assert.throws(()=>d.money(0.1));
 });
 test('Shanghai default, real dates, inclusive 366-day range',()=>{
  assert.equal(typeof d.defaultRange,'function');assert.deepEqual(d.defaultRange(new Date('2026-10-31T16:00:00Z')),{start_date:'2026-11-01',end_date:'2026-11-01'});
  assert.equal(d.validRange({start_date:'2024-02-29',end_date:'2025-02-28'},'2026-11-04'),true);
  assert.equal(d.validRange({start_date:'2024-02-30',end_date:'2024-03-01'},'2026-11-04'),false);
  assert.equal(d.validRange({start_date:'2024-02-28',end_date:'2025-02-28'},'2026-11-04'),false);
 });
 test('current 401/403/404 deny; late responses and generations never deny',async()=>{
  assert.equal(typeof d.ReportingTransport,'function');
  for(const status of [200,401,403,404]){let finish,current=true,denied=0;const t=new d.ReportingTransport(()=>current,()=>denied++,()=>new Promise(r=>finish=r));const p=t.request('/x');current=false;finish(new Response('{}',{status}));await assert.rejects(p,{name:'AbortError'});assert.equal(denied,0);}
  for(const status of [401,403,404]){let denied=0;const t=new d.ReportingTransport(()=>true,()=>denied++,async()=>new Response('{}',{status}));await assert.rejects(t.request('/x'));assert.equal(denied,1);await assert.rejects(t.request('/x'),{name:'AbortError'});}
 });
 test('export accepts only controlled matching CSV attachment, never JSON or foreign filename',()=>{
  assert.equal(typeof d.attachmentName,'function');const name='report-finance-2026-11-01-2026-11-04.csv';
  const response=(type,filename)=>new Response('x',{headers:{'Content-Type':type,'Content-Disposition':`attachment; filename="${filename}"`}});
  assert.equal(d.attachmentName(response('text/csv; charset=utf-8',name),'finance',{start_date:'2026-11-01',end_date:'2026-11-04'}),name);
  for(const [type,file] of [['application/json',name],['text/csv','../../private.csv'],['text/csv','report-workload-2026-11-01-2026-11-04.csv']])assert.throws(()=>d.attachmentName(response(type,file),'finance',{start_date:'2026-11-01',end_date:'2026-11-04'}));
 });
 test('source links cannot escape current workspace',()=>{
  assert.equal(typeof d.sourceHref,'function');assert.equal(d.sourceHref('/app/w/projects/p?task=t','w'),'/app/w/projects/p?task=t');
  for(const href of ['/app/other/projects/p','https://evil.test','//evil','/app/w/../other','/app/w/projects/%2e%2e/x','/app/w/projects/p%0a','/app/w/projects/p\\x'])assert.equal(d.sourceHref(href,'w'),null);
 });
 test('CSV body must be BOM CSV, even when JSON is mislabeled text/csv',async()=>{
  assert.equal(typeof d.validateCsvBlob,'function');await d.validateCsvBlob(new Blob(['\ufeffid,title\r\n']));
  await d.validateCsvBlob(new Blob(['\ufeffid,title,x\r\n'+'中'.repeat(2000)]));
  for(const body of ['','{"error":"failed"}','\ufeff{"error":"failed"}'])await assert.rejects(d.validateCsvBlob(new Blob([body])));
 });
 test('closing transport aborts outstanding requests and cannot be reused',async()=>{
  let signal;const t=new d.ReportingTransport(()=>true,()=>{},async(_,options)=>{signal=options.signal;return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError'))));});
  const pending=t.request('/x');t.close();assert.equal(signal.aborted,true);await assert.rejects(pending,{name:'AbortError'});await assert.rejects(t.request('/x'),{name:'AbortError'});
 });
}

// Real React and browser HTTP; only parent-owned providers are replaced.
export async function startReportingHarness(){
 const root=fileURLToPath(new URL('../',import.meta.url)),require=createRequire(import.meta.url),modules=[],ids=new Map();
 function visit(filename){
  if(ids.has(filename))return ids.get(filename);const id=modules.length;ids.set(filename,id);modules.push('');
  let source=filename.endsWith('.css')?'':readFileSync(filename,'utf8');
  if(/\.tsx?$/.test(filename))source=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  source=source.replace(/require\(["']([^"']+)["']\)/g,(_,s)=>{
   if(s==='../session')return '({useSession:()=>window.fixtureSession})';
   if(s==='../shell')return '({useWorkspace:()=>({workspace:window.fixtureWorkspace})})';
   const base=s.startsWith('@/')?path.join(root,'src',s.slice(2)):path.resolve(path.dirname(filename),s);
   const target=s.startsWith('.')||s.startsWith('@/')?['','.ts','.tsx','.js','/index.js'].map(ext=>base+ext).find(existsSync):createRequire(filename).resolve(s);
   if(!target)throw Error(`Cannot resolve ${s}`);return `require(${visit(target)})`;
  });modules[id]=source;return id;
 }
 const pagePath=path.join(root,'src/components/reporting/page.tsx');
 const entry=existsSync(pagePath)?visit(pagePath):null,react=visit(require.resolve('react')),dom=visit(require.resolve('react-dom/client'));
 const bundle=`(()=>{const process={env:{NODE_ENV:'production'}},modules=[${modules.map(s=>`function(require,module,exports){${s}\n}`).join(',')}],cache={};function require(id){if(cache[id])return cache[id].exports;const m=cache[id]={exports:{}};modules[id](require,m,m.exports);return m.exports;}return {page:${entry===null?'{}':`require(${entry})`},React:require(${react}),DOM:require(${dom})};})()`;
 const css=['src/app/globals.css','src/components/reporting/reporting.css'].filter(p=>existsSync(path.join(root,p))).map(p=>readFileSync(path.join(root,p),'utf8')).join('\n');
 const {createServer}=await import('node:http');const server=createServer((req,res)=>{
  if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(`const h=${bundle};window.fixtureSession={user:{id:'me'},loading:false};window.fixtureWorkspace={id:'fixture',kind:'client',role:new URLSearchParams(location.search).get('role')||'owner'};const root=h.DOM.createRoot(document.getElementById('root'));const render=()=>root.render(h.React.createElement(h.page.ReportsPage||(()=>h.React.createElement('p',null,'ReportsPage missing'))));window.addEventListener('fixture-context',e=>{Object.assign(window.fixtureWorkspace,e.detail.workspace||{});if(e.detail.user)window.fixtureSession.user={id:e.detail.user};render();});render();`);return;}
  res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><body><main id="root" style="max-width:1600px;margin:auto;padding:16px;min-width:0"></main><script src="/bundle.js"></script></body></html>`);
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));return {origin:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise((r,j)=>{server.closeAllConnections();server.close(e=>e?j(e):r());})};
}
