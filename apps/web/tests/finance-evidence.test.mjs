import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import ts from 'typescript';
const root=fileURLToPath(new URL('../',import.meta.url));
const file=path.join(root,'src/components/finance-evidence/domain.ts');
const domain=existsSync(file)?await import(pathToFileURL(file).href):{};
if(process.argv[1]===fileURLToPath(import.meta.url)){
  test('receipt selection permits only bounded JPEG PNG WebP',()=>{
    assert.equal(typeof domain.validateFile,'function','receipt validator missing');
    for(const type of ['image/jpeg','image/png','image/webp'])assert.doesNotThrow(()=>domain.validateFile({type,size:5242880,name:'receipt'}));
    for(const f of [{type:'application/pdf',size:10},{type:'image/svg+xml',size:10},{type:'image/png',size:5242881},{type:'image/png',size:0}])assert.throws(()=>domain.validateFile(f));
  });
  test('receipt content URL is exact same target finance path, never catalog or another scope',()=>{
    assert.equal(typeof domain.receiptPath,'function','receipt URL validator missing');
    const base='/workspaces/w/finance/entries/e/settlements/s/receipts';
    assert.equal(domain.receiptPath(base,{id:'r',content_url:`/api/v1${base}/r/content`}),`/api/v1${base}/r/content`);
    for(const u of ['https://evil.test/x',`${base}/r/content?x=1`,'/api/v1/catalog/x',`/api/v1${base}/other/content`])assert.throws(()=>domain.receiptPath(base,{id:'r',content_url:u}));
  });
  test('candidate response preserves server direction rather than deriving it from sign',()=>{
    assert.equal(typeof domain.candidatePage,'function','candidate parser missing');
    const item={source_kind:'bilateral',source_id:'c',source_version:2,title:'减额',delta_amount_minor:-120,amount_minor:120,kind:'payable',entry_id:null,entry_voided:false};
    assert.equal(domain.candidatePage({items:[item],total:1}).items[0].kind,'payable');
    assert.throws(()=>domain.candidatePage({items:[{...item,amount_minor:0}],total:1}));
  });
}

// Real React/Radix tree; the browser intercepts only HTTP, not component logic.
export async function startEvidenceHarness(){
  const require=createRequire(import.meta.url),modules=[],ids=new Map();
  function visit(filename){
    if(ids.has(filename))return ids.get(filename);
    const id=modules.length;ids.set(filename,id);modules.push('');
    let source=filename.endsWith('.css')?'':readFileSync(filename,'utf8');
    if(/\.tsx?$/.test(filename))source=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    source=source.replace(/require\(["']([^"']+)["']\)/g,(_,s)=>{
      const base=path.resolve(path.dirname(filename),s);
      const target=s.startsWith('.')?['','.ts','.tsx','.js','/index.ts','/index.js'].map(ext=>base+ext).find(existsSync):createRequire(filename).resolve(s);
      if(!target)throw Error(`Cannot resolve ${s}`);return `require(${visit(target)})`;
    });modules[id]=source;return id;
  }
  const entryPath=path.join(root,'src/components/finance-evidence/index.ts');
  const entry=existsSync(entryPath)?visit(entryPath):null,react=visit(require.resolve('react')),dom=visit(require.resolve('react-dom/client'));
  const bundle=`(()=>{const process={env:{NODE_ENV:'production'}},modules=[${modules.map(s=>`function(require,module,exports){${s}\n}`).join(',')}],cache={};function require(id){if(cache[id])return cache[id].exports;const m=cache[id]={exports:{}};modules[id](require,m,m.exports);return m.exports;}return {component:${entry===null?'{}':`require(${entry})`},React:require(${react}),DOM:require(${dom})};})()`;
  const css=['src/app/globals.css','src/components/finance/finance.css','src/components/finance-evidence/evidence.css'].filter(p=>existsSync(path.join(root,p))).map(p=>readFileSync(path.join(root,p),'utf8')).join('\n');
  const {createServer}=await import('node:http');const server=createServer((req,res)=>{
    if(req.url==='/bundle.js'){
      res.setHeader('Content-Type','text/javascript');res.end(`const h=${bundle},p=new URLSearchParams(location.search),root=h.DOM.createRoot(document.getElementById('root'));let generation=0,version=2,locked=p.has('locked');window.changed=0;window.expired=0;window.evidenceState={dirty:false,busy:false};window.addEventListener('bcp:unauthenticated',()=>window.expired++);function render(){const g=generation,props={base:'/workspaces/w/finance',scopeActive:()=>generation===g,onChanged:()=>{window.changed++},entryId:'e',settlementId:'s',entryVersion:version,locked,projectId:'p',...(p.has('callbacks')?{onDirtyChange:dirty=>{window.evidenceState.dirty=dirty},onBusyChange:busy=>{window.evidenceState.busy=busy}}:{})};root.render(h.React.createElement(h.component[p.has('change')?'FinanceChangePanel':'FinanceReceiptPanel']||(()=>h.React.createElement('p',null,'Evidence component missing')),{...props,key:g}));}window.addEventListener('fixture-context',e=>{if(e.detail.version)version=e.detail.version;else generation++;if(e.detail.locked!==undefined)locked=e.detail.locked;render();});window.addEventListener('fixture-unmount',()=>{generation++;root.render(null)});render();`);return;
    }
    res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Finance evidence React HTTP fixture</title><style>${css}</style><body><main class="finance-page" id="root" style="max-width:1000px;margin:auto;padding:24px;min-width:0"></main><script src="/bundle.js"></script></body></html>`);
  });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {origin:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise((resolve,reject)=>{server.close(e=>e?reject(e):resolve());server.closeAllConnections();})};
}
