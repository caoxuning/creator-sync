import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const root=fileURLToPath(new URL('../',import.meta.url));
const domainPath=path.join(root,'src/components/resource-scheduling/domain.ts');
const domain=existsSync(domainPath)?await import(pathToFileURL(domainPath).href):{};
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  test('Shanghai input serialization is independent of browser timezone and rejects rollover dates',()=>{
    assert.equal(typeof domain.shanghaiInput,'function','Shanghai date serialization missing');
    assert.equal(domain.shanghaiInput('2026-11-02T09:30'),'2026-11-02T09:30:00+08:00');
    assert.equal(domain.toShanghaiInput('2026-11-01T23:30:00Z'),'2026-11-02T07:30');
    for(const value of ['2026-02-30T09:30','2026-11-02T24:00','2026-11-02','2026-11-02T09:30Z',''])assert.throws(()=>domain.shanghaiInput(value));
    assert.throws(()=>domain.toShanghaiInput('2026-11-02T09:30:00'));
  });
  test('Shanghai week spans Monday to exclusive next Monday even across years',()=>{
    assert.equal(typeof domain.weekDays,'function','week range missing');
    assert.deepEqual(domain.weekDays('2027-01-03'),['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']);
    assert.deepEqual(domain.weekRange('2026-11-01'),{from:'2026-10-26T00:00:00+08:00',to:'2026-11-02T00:00:00+08:00'});
  });
  test('calendar clips crossing-midnight bookings and places half-open adjacent bookings without overlap',()=>{
    assert.equal(typeof domain.daySegments,'function','calendar geometry missing');
    const a={id:'a',starts_at:'2026-11-01T15:00:00Z',ends_at:'2026-11-01T17:00:00Z'},b={id:'b',starts_at:'2026-11-02T01:00:00Z',ends_at:'2026-11-02T02:00:00Z'},c={id:'c',starts_at:'2026-11-02T02:00:00Z',ends_at:'2026-11-02T03:00:00Z'};
    assert.deepEqual(domain.daySegments([a,b,c],'2026-11-02').map(x=>[x.item.id,x.startMinute,x.endMinute,x.lane]),[['a',0,60,0],['b',540,600,0],['c',600,660,0]]);
    assert.equal(domain.daySegments([{...b,id:'d',ends_at:c.ends_at},b],'2026-11-02')[1].lane,1);
  });
  test('intervals enforce strict aware positive bounded ranges; resource permissions never grant members booking control',()=>{
    assert.equal(typeof domain.interval,'function','interval validation missing');
    assert.deepEqual(domain.interval('2026-11-02T09:00','2026-11-02T10:00',7),{starts_at:'2026-11-02T09:00:00+08:00',ends_at:'2026-11-02T10:00:00+08:00'});
    for(const end of ['2026-11-02T08:00','2026-11-02T09:00','2026-11-10T09:00'])assert.throws(()=>domain.interval('2026-11-02T09:00',end,7));
    const resource={kind:'person',user_id:'me',eligible:true,archived:false};
    assert.equal(domain.canRegister('member','me',resource),true);
    for(const role of ['viewer','other'])assert.equal(domain.canRegister(role,'me',resource),false);
    assert.equal(domain.canRegister('member','other',resource),false);
    assert.equal(domain.canRegister('member','me',{...resource,archived:true}),false);
    assert.equal(domain.canRegister('owner','other',resource),true);
  });
  test('last occupied Shanghai date respects exclusive midnight and rejects naive instants',()=>{
    assert.equal(typeof domain.lastOccupiedShanghaiDate,'function','half-open deadline date helper missing');
    assert.equal(domain.lastOccupiedShanghaiDate('2026-11-09T00:00:00+08:00'),'2026-11-08');
    assert.equal(domain.lastOccupiedShanghaiDate('2026-11-09T00:00:01+08:00'),'2026-11-09');
    assert.equal(domain.lastOccupiedShanghaiDate('2026-11-08T16:00:00Z'),'2026-11-08');
    assert.throws(()=>domain.lastOccupiedShanghaiDate('2026-11-09T00:00:00'));
  });
}

// Bundles the actual component tree; only Next/session/workspace hooks are substituted.
export async function startResourceSchedulingHarness(){
  const require=createRequire(import.meta.url),modules=[],ids=new Map();
  function visit(filename){
    if(ids.has(filename))return ids.get(filename);
    const id=modules.length;ids.set(filename,id);modules.push('');
    let source=filename.endsWith('.css')?'':readFileSync(filename,'utf8');
    if(/\.tsx?$/.test(filename))source=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    source=source.replace(/require\(["']([^"']+)["']\)/g,(_,specifier)=>{
      if(specifier==='../session')return '({useSession:()=>window.fixtureSession})';
      if(specifier==='../shell')return '({useWorkspace:()=>({workspace:window.fixtureWorkspace})})';
      if(specifier==='next/navigation')return '({useSearchParams:()=>new URLSearchParams(location.search)})';
      const base=specifier.startsWith('@/')?path.join(root,'src',specifier.slice(2)):path.resolve(path.dirname(filename),specifier);
      const target=specifier.startsWith('.')||specifier.startsWith('@/')?['','.ts','.tsx','.js','/index.js'].map(ext=>base+ext).find(existsSync):createRequire(filename).resolve(specifier);
      if(!target)throw Error(`Cannot resolve ${specifier}`);
      return `require(${visit(target)})`;
    });modules[id]=source;return id;
  }
  const entry=visit(path.join(root,'src/components/resource-scheduling/page.tsx')),react=visit(require.resolve('react')),dom=visit(require.resolve('react-dom/client'));
  const bundle=`(function(){const process={env:{NODE_ENV:'production'}};const modules=[${modules.map(s=>`function(require,module,exports){${s}\n}`).join(',')}],cache={};function require(id){if(cache[id])return cache[id].exports;const m=cache[id]={exports:{}};modules[id](require,m,m.exports);return m.exports;}return {component:require(${entry}),React:require(${react}),DOM:require(${dom})};})()`;
  const css=['src/app/globals.css','src/components/catalog/catalog.css','src/components/brand/brand.css','src/components/resource-scheduling/scheduling.css'].map(p=>readFileSync(path.join(root,p),'utf8')).join('\n');
  const {createServer}=await import('node:http');
  const server=createServer((req,res)=>{
    if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(`const h=${bundle};const p=new URLSearchParams(location.search);window.fixtureSession={user:{id:'me'},loading:false};window.fixtureWorkspace={id:'fixture',kind:'client',role:p.get('role')||'owner'};const root=h.DOM.createRoot(document.getElementById('root')),render=()=>root.render(h.React.createElement(h.component.ResourceSchedulingPage));window.addEventListener('fixture-role',()=>{window.fixtureWorkspace={...window.fixtureWorkspace,role:'viewer'};render();});window.addEventListener('fixture-user',()=>{window.fixtureSession={user:{id:'other'},loading:false};render();});window.addEventListener('fixture-switch',()=>{window.fixtureWorkspace={...window.fixtureWorkspace,id:'other'};render();});window.addEventListener('fixture-unmount',()=>root.render(null));render();`);return;}
    res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Resource scheduling React HTTP fixture</title><style>${css}</style><body><main id="root" style="max-width:1500px;margin:auto;padding:24px;min-width:0"></main><script src="/bundle.js"></script></body></html>`);
  });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {origin:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))};
}
