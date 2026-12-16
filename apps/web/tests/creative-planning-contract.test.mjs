// Real React UI and domain code, synthetic HTTP only. Never PG integration.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const root=fileURLToPath(new URL('../',import.meta.url));
const entry=path.join(root,'src/components/creative-planning/index.tsx');
const domain=path.join(root,'src/components/creative-planning/domain.ts');
const require=createRequire(import.meta.url);
function graph(filename){
  const modules=[],ids=new Map();
  function visit(file){
    if(ids.has(file))return ids.get(file);
    const id=modules.length;ids.set(file,id);modules.push('');
    let source=file.endsWith('.css')?'':readFileSync(file,'utf8');
    // Only identity contexts are supplied by this standalone parent fixture.
    if(file.endsWith('/components/session.tsx')||file.endsWith('\\components\\session.tsx'))source='exports.useSession=()=>({user:{id:window.creativeIdentity.user}});';
    if(file.endsWith('/components/shell.tsx')||file.endsWith('\\components\\shell.tsx'))source='exports.useWorkspace=()=>({workspace:{id:"fixture",kind:window.creativeIdentity.side,role:window.creativeIdentity.role}});';
    if(/\.tsx?$/.test(file))source=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    source=source.replace(/require\(["']([^"']+)["']\)/g,(_,name)=>{
      const base=name.startsWith('@/')?path.join(root,'src',name.slice(2)):path.resolve(path.dirname(file),name);
      const target=name.startsWith('.')||name.startsWith('@/')?['','.ts','.tsx','.js','/index.tsx','/index.js'].map(ext=>base+ext).find(existsSync):createRequire(file).resolve(name);
      if(!target)throw Error(`Cannot resolve ${name} from ${file}`);
      return `require(${visit(target)})`;
    });
    modules[id]=source;return id;
  }
  const component=visit(filename),react=visit(require.resolve('react')),dom=visit(require.resolve('react-dom/client'));
  return `(function(){const process={env:{NODE_ENV:'production'}};const modules=[${modules.map(s=>`function(require,module,exports){${s}\n}`).join(',')}];const cache={};function require(id){if(cache[id])return cache[id].exports;const m=cache[id]={exports:{}};modules[id](require,m,m.exports);return m.exports;}return {component:require(${component}),React:require(${react}),DOM:require(${dom})};})()`;
}
const loadDomain=()=>existsSync(domain)?new Function(`return ${graph(domain)}`)().component:{};

export async function startCreativeHarness(){
  const {createServer}=await import('node:http');
  assert.ok(existsSync(entry),'CreativePanel entry has not been implemented');
  const bundle=graph(entry);
  const css=['src/app/globals.css','src/components/catalog/catalog.css','src/components/brand/brand.css','src/components/creative-planning/creative.css'].map(f=>readFileSync(path.join(root,f),'utf8')).join('\n');
  const server=createServer((req,res)=>{
    if(req.url==='/bundle.js'){
      res.setHeader('Content-Type','text/javascript');
      res.end(`const h=${bundle},q=new URLSearchParams(location.search),root=h.DOM.createRoot(document.getElementById('root'));window.creativeIdentity={user:'user-1',role:q.get('role')||'owner',side:q.get('side')||'creator'};let base='/workspaces/fixture/'+(q.get('side')==='brand'?'brand':'production')+'/projects/project-1';const render=()=>root.render(h.React.createElement(h.component.CreativePanel,{base}));window.addEventListener('creative-fixture-switch',()=>{base='/workspaces/other/production/projects/project-2';render();});window.addEventListener('creative-fixture-account',()=>{window.creativeIdentity.user='user-2';render();});window.addEventListener('creative-fixture-role',()=>{window.creativeIdentity.role='viewer';render();});window.addEventListener('creative-fixture-unmount',()=>root.render(null));window.addEventListener('bcp:creative-changed',()=>{window.creativeChanged=(window.creativeChanged||0)+1;});window.creativeProceed=0;document.getElementById('navigate').onclick=()=>{const proceed=()=>window.creativeProceed++;const e=new CustomEvent('bcp:before-navigation',{cancelable:true,detail:{href:'/elsewhere',proceed}});if(window.dispatchEvent(e))proceed();};render();`);return;
    }
    res.setHeader('Content-Type','text/html; charset=utf-8');
    res.end(`<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Creative contract fixture</title><style>${css}</style><body><main style="max-width:1248px;margin:auto;padding:24px;min-width:0"><div id="root"></div><a href="/elsewhere" id="link">返回项目</a><button id="navigate">切换工作区</button></main><script src="/bundle.js"></script></body></html>`);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {origin:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002',m='00000000-0000-4000-8000-000000000003';
  const content={title:'方案',concept:'<script>plain text</script>',sections:[{id:a,title:'开场',copy:'正文',voiceover:'口播'}],shots:[{id:b,title:'产品近景',visual:'画面',voiceover:'口播',duration_seconds:5,section_id:a,media_ids:[m]}]};
  test('validates exact text content and current explicitly shared media without mutation',()=>{
    const d=loadDomain();assert.equal(typeof d.validateCreativeContent,'function','content validation missing');
    const before=structuredClone(content);assert.deepEqual(d.validateCreativeContent(content,[{id:m}],true),before);assert.deepEqual(content,before);
    assert.throws(()=>d.validateCreativeContent(content,[],true),/共享/);
    assert.deepEqual(d.validateCreativeContent({...content,sections:[],shots:[]},[],false).sections,[]);
    assert.throws(()=>d.validateCreativeContent({...content,sections:[],shots:[]},[],true),/至少/);
  });
  test('rejects global duplicate IDs, missing section references, UUID errors and duplicate media',()=>{
    const d=loadDomain();assert.equal(typeof d.validateCreativeContent,'function');
    for(const change of [{sections:[content.sections[0],content.sections[0]]},{shots:[{...content.shots[0],id:a}]},{sections:[]},{shots:[{...content.shots[0],id:'bad'}]},{shots:[{...content.shots[0],media_ids:[m,m]}]}])assert.throws(()=>d.validateCreativeContent({...content,...change},[{id:m}],false));
  });
  test('enforces all text, count, duration and UTF8 byte boundaries',()=>{
    const d=loadDomain();assert.equal(typeof d.validateCreativeContent,'function');
    const run=c=>d.validateCreativeContent(c,[{id:m}],false);
    for(const c of [{...content,title:' '},{...content,title:'字'.repeat(121)},{...content,concept:'a'.repeat(4001)},{...content,sections:[{...content.sections[0],copy:'a'.repeat(4001)}]},{...content,sections:[{...content.sections[0],voiceover:'a'.repeat(2001)}]},{...content,shots:[{...content.shots[0],visual:'a'.repeat(2001)}]},{...content,shots:[{...content.shots[0],voiceover:'a'.repeat(2001)}]}])assert.throws(()=>run(c));
    for(const duration_seconds of [0,601,1.2,NaN])assert.throws(()=>run({...content,shots:[{...content.shots[0],duration_seconds}]}));
    for(const duration_seconds of [1,600])assert.equal(run({...content,shots:[{...content.shots[0],duration_seconds}]}).shots[0].duration_seconds,duration_seconds);
    const id=i=>`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`;
    assert.throws(()=>run({...content,sections:Array.from({length:31},(_,i)=>({...content.sections[0],id:id(i+10)}))}));
    assert.throws(()=>run({...content,shots:Array.from({length:61},(_,i)=>({...content.shots[0],id:id(i+100)}))}));
    const huge={...content,sections:Array.from({length:30},(_,i)=>({...content.sections[0],id:id(i+10),copy:'字'.repeat(4000)})),shots:[]};assert.throws(()=>run(huge),/128/);
    assert.equal(run({...content,title:'😀'.repeat(120)}).title,'😀'.repeat(120));
    const refs=Array.from({length:11},(_,i)=>({id:id(i+500)}));
    assert.equal(d.validateCreativeContent({...content,shots:[{...content.shots[0],media_ids:refs.slice(0,10).map(m=>m.id)}]},refs).shots[0].media_ids.length,10);
    assert.throws(()=>d.validateCreativeContent({...content,shots:[{...content.shots[0],media_ids:refs.map(m=>m.id)}]},refs));
  });
  test('reordering preserves IDs and removing a section detaches its shots without deleting them',()=>{
    const d=loadDomain();assert.equal(typeof d.moveItem,'function','ordered editor missing');assert.equal(typeof d.removeSection,'function');
    const items=[{id:'a'},{id:'b'},{id:'c'}];assert.deepEqual(d.moveItem(items,1,-1),[{id:'b'},{id:'a'},{id:'c'}]);assert.deepEqual(items,[{id:'a'},{id:'b'},{id:'c'}]);assert.deepEqual(d.moveItem(items,0,-1),items);
    const next=d.removeSection(content,a);assert.deepEqual(next.sections,[]);assert.equal(next.shots[0].section_id,null);assert.equal(content.shots[0].section_id,a);
  });
  test('reference URL uses authorized cooperation endpoint, never arbitrary media URLs',()=>{
    const d=loadDomain();assert.equal(typeof d.referenceHref,'function');assert.equal(d.referenceHref('/workspaces/fixture/production/projects/project-1','cooperation-1',m),`/api/v1/workspaces/fixture/cooperations/cooperation-1/media/${m}`);
    assert.equal(d.referenceHref('/workspaces/fixture/brand/projects/project-1','cooperation-1',m),`/api/v1/workspaces/fixture/cooperations/cooperation-1/media/${m}`);
  });
}
