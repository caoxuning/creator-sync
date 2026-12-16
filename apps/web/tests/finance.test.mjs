import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import ts from 'typescript';
const root=fileURLToPath(new URL('../',import.meta.url));
const file=path.join(root,'src/components/finance/domain.ts');
const domain=existsSync(file)?await import(pathToFileURL(file).href):{};
if(process.argv[1]===fileURLToPath(import.meta.url)){
  test('strict decimal yuan becomes exact bounded integer cents',()=>{
    assert.equal(typeof domain.parseMoney,'function','finance amount parser missing');
    assert.equal(domain.parseMoney('0.01'),1);assert.equal(domain.parseMoney('10000000000.00'),1000000000000);
    assert.equal(domain.parseMoney('0',true),0);assert.equal(domain.parseMoney('123.45'),12345);
    for(const v of ['0','-1','1e2','1.001',' 1','1 ','NaN','1,000','10000000000.01','.5','1.'])assert.throws(()=>domain.parseMoney(v));
  });
  test('date validation rejects rollover and permission is manager-only',()=>{
    assert.equal(typeof domain.validDate,'function','finance date validator missing');
    assert.equal(domain.validDate('2026-02-28'),true);assert.equal(domain.validDate('2026-02-30'),false);
    assert.equal(domain.validDate('2026-2-1'),false);
    for(const role of ['member','viewer','platform_admin',''])assert.equal(domain.isManager(role),false);
    assert.equal(domain.isManager('owner'),true);assert.equal(domain.isManager('admin'),true);
  });
}
// Real React tree and existing Radix UI; only HTTP and context hooks are mocked.
export async function startFinanceHarness(){
  const require=createRequire(import.meta.url),modules=[],ids=new Map();
  function visit(filename){
    if(ids.has(filename))return ids.get(filename);
    const id=modules.length;ids.set(filename,id);modules.push('');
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
  const entryPath=path.join(root,'src/components/finance/page.tsx');
  const entry=existsSync(entryPath)?visit(entryPath):null,react=visit(require.resolve('react')),dom=visit(require.resolve('react-dom/client'));
  const bundle=`(()=>{const process={env:{NODE_ENV:'production'}},modules=[${modules.map(s=>`function(require,module,exports){${s}\n}`).join(',')}],cache={};function require(id){if(cache[id])return cache[id].exports;const m=cache[id]={exports:{}};modules[id](require,m,m.exports);return m.exports;}return {component:${entry===null?'{}':`require(${entry})`},React:require(${react}),DOM:require(${dom})};})()`;
  const css=['src/app/globals.css','src/components/catalog/catalog.css','src/components/brand/brand.css','src/components/finance/finance.css'].filter(p=>existsSync(path.join(root,p))).map(p=>readFileSync(path.join(root,p),'utf8')).join('\n');
  const {createServer}=await import('node:http');const server=createServer((req,res)=>{
    if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(`const h=${bundle},p=new URLSearchParams(location.search);window.fixtureSession={user:{id:'me'},loading:false};window.fixtureWorkspace={id:'fixture',kind:'client',role:p.get('role')||'owner'};const root=h.DOM.createRoot(document.getElementById('root')),render=()=>root.render(h.React.createElement(h.component.FinancePage||(()=>h.React.createElement('p',null,'FinancePage missing'))));window.addEventListener('fixture-context',e=>{Object.assign(window.fixtureWorkspace,e.detail.workspace||{});if(e.detail.user)window.fixtureSession={user:{id:e.detail.user},loading:false};render();});window.addEventListener('fixture-unmount',()=>root.render(null));render();`);return;}
    res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Finance React HTTP fixture</title><style>${css}</style><body><main id="root" style="max-width:1500px;margin:auto;padding:24px;min-width:0"></main><script src="/bundle.js"></script></body></html>`);
  });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {origin:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))};
}
