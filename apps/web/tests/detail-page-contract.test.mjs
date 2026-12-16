// Real React and domain code with synthetic HTTP, never PostgreSQL integration.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const root=fileURLToPath(new URL('../',import.meta.url));
const entry=path.join(root,'src/components/detail-page/panel.tsx');
const require=createRequire(import.meta.url);
function graph(filename){
  const modules=[],ids=new Map();
  function visit(file){
    if(ids.has(file))return ids.get(file);
    const id=modules.length;ids.set(file,id);modules.push('');
    let source=file.endsWith('.css')?'':readFileSync(file,'utf8');
    if(/[\\/]components[\\/]session.tsx$/.test(file))source='exports.useSession=()=>({user:window.pageIdentity.user?{id:window.pageIdentity.user}:null});';
    if(/[\\/]components[\\/]shell.tsx$/.test(file))source='exports.useWorkspace=()=>({workspace:{id:"fixture",kind:window.pageIdentity.side,role:window.pageIdentity.role}});';
    if(/\.tsx?$/.test(file))source=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    source=source.replace(/require\(["']([^"']+)["']\)/g,(_,name)=>{
      const base=name.startsWith('@/')?path.join(root,'src',name.slice(2)):path.resolve(path.dirname(file),name);
      const target=name.startsWith('.')||name.startsWith('@/')?['','.ts','.tsx','.js','/index.tsx'].map(ext=>base+ext).find(existsSync):createRequire(file).resolve(name);
      if(!target)throw Error(`Cannot resolve ${name}`);
      return `require(${visit(target)})`;
    });modules[id]=source;return id;
  }
  const component=visit(filename),react=visit(require.resolve('react')),dom=visit(require.resolve('react-dom/client'));
  return `(function(){const process={env:{NODE_ENV:'production'}};const modules=[${modules.map(s=>`function(require,module,exports){${s}\n}`).join(',')}];const cache={};function require(id){if(cache[id])return cache[id].exports;const m=cache[id]={exports:{}};modules[id](require,m,m.exports);return m.exports;}return {component:require(${component}),React:require(${react}),DOM:require(${dom})};})()`;
}
export async function startDetailHarness(){
  assert.ok(existsSync(entry),'DetailPagePanel has not been implemented');
  const {createServer}=await import('node:http'),bundle=graph(entry);
  // Explicit test-only injection. Deferred results deliberately ignore abort to test stale-result guards.
  const testProvider=`window.generationFixture={requests:[],pending:[]};
const providerMode=q.get('provider');
const generationProvider=['test','failing','deferred'].includes(providerMode)?async(request,signal)=>{
 const trace={request:structuredClone(request),aborted:signal.aborted,settled:false};window.generationFixture.requests.push(trace);
 signal.addEventListener('abort',()=>{trace.aborted=true;},{once:true});
 try{
  if(providerMode==='failing')throw Error('TEST ONLY provider failure');
  if(request.block.type!=='text')throw Error('TEST ONLY fixture expects a text block');
  const ordinal=window.generationFixture.requests.length;
  const result={request_id:request.request_id,block:{...request.block,text:'TEST ONLY generated replacement'+(ordinal>1?' #'+ordinal:'')}};
  if(providerMode==='deferred')return await new Promise(resolve=>window.generationFixture.pending.push(()=>resolve(result)));
  return result;
 }finally{trace.settled=true;}
}:undefined;
`;
  const css=['src/app/globals.css','src/components/catalog/catalog.css','src/components/brand/brand.css','src/components/detail-page/detail-page.css'].map(f=>readFileSync(path.join(root,f),'utf8')).join('\n');
  const server=createServer((req,res)=>{
    if(req.url==='/bundle.js'){
      res.setHeader('Content-Type','text/javascript');res.end(`const h=${bundle},q=new URLSearchParams(location.search),root=h.DOM.createRoot(document.getElementById('root'));window.pageIdentity={user:'user-1',role:q.get('role')||'owner',side:q.get('side')||'creator'};${testProvider}let base='/workspaces/fixture/production/projects/project-1',taskId='00000000-0000-4000-8000-000000000005';const render=()=>root.render(h.React.createElement(h.component.DetailPagePanel,{base,taskId,generationProvider}));for(const action of ['switch','task','account','role','unmount'])window.addEventListener('page-fixture-'+action,()=>{if(action==='switch')base='/workspaces/other/production/projects/project-2';if(action==='task')taskId='00000000-0000-4000-8000-000000000006';if(action==='account')window.pageIdentity.user='user-2';if(action==='role')window.pageIdentity.role='viewer';if(action==='unmount')root.render(null);else render();});window.addEventListener('bcp:detail-page-changed',()=>window.pageChanged=(window.pageChanged||0)+1);window.pageProceed=0;document.getElementById('navigate').onclick=()=>{const proceed=()=>window.pageProceed++;const e=new CustomEvent('bcp:before-navigation',{cancelable:true,detail:{href:'/elsewhere',proceed}});if(window.dispatchEvent(e))proceed();};render();`);return;
    }
    res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Detail page contract fixture</title><style>${css}</style><body><main style="max-width:1248px;margin:auto;padding:24px;min-width:0"><a href="/elsewhere" id="link">返回制作任务</a><div id="root"></div><button id="navigate">切换工作区</button></main><script src="/bundle.js"></script></body></html>`);
  });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {origin:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))};
}
const domainFile=path.join(root,'src/components/detail-page/domain.ts');
const domain=()=>existsSync(domainFile)?new Function(`return ${graph(domainFile)}`)().component:{};
const id=i=>`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`;
const content=()=>({title:'商品详情',blocks:[{id:id(1),type:'heading',text:'<script>纯文本</script>',level:2},{id:id(2),type:'text',text:'正文'},{id:id(3),type:'image',kind:'shared',media_id:id(8),alt:'产品',caption:''},{id:id(4),type:'parameters',rows:[{key:'容量',value:'500',unit:'ml'}]}]});
if(process.argv[1]===fileURLToPath(import.meta.url)){
  test('validates four exact discriminated blocks and retains literal HTML without mutation',()=>{
    const d=domain();assert.equal(typeof d.validatePageContent,'function','page validation missing');const c=content();assert.deepEqual(d.validatePageContent(c,true),c);assert.deepEqual(c,content());assert.deepEqual(d.validatePageContent({title:'空稿',blocks:[]}),{title:'空稿',blocks:[]});assert.throws(()=>d.validatePageContent({title:'空稿',blocks:[]},true),/至少/);
  });
  test('rejects unknown fields, invalid UUIDs, duplicate IDs and malformed block unions',()=>{
    const d=domain();assert.equal(typeof d.validatePageContent,'function');
    for(const c of [{...content(),url:'https://example.com'},{...content(),blocks:[...content().blocks,content().blocks[0]]},...[
      {...content().blocks[0],level:1},{...content().blocks[0],text:''},{...content().blocks[1],id:'bad'},{...content().blocks[2],kind:'catalog'},{...content().blocks[2],media_id:'bad'},{...content().blocks[2],url:'/secret'},{...content().blocks[3],rows:[{key:'',value:'1',unit:''}]},{...content().blocks[3],rows:[{key:'k',value:'v',unit:'',css:'bad'}]},{id:id(1),type:'html',text:'x'}].map(b=>({title:'测试',blocks:[b]}))])assert.throws(()=>d.validatePageContent(c));
  });
  test('enforces codepoint, UTF8, block, row and image boundaries',()=>{
    const d=domain();assert.equal(typeof d.validatePageContent,'function');
    assert.equal(d.validatePageContent({title:'😀'.repeat(120),blocks:[]}).title.length,240);
    for(const c of [{title:' ',blocks:[]},{title:'字'.repeat(121),blocks:[]},{title:'t',blocks:[{id:id(1),type:'text',text:'a'.repeat(4001)}]},{title:'t',blocks:Array.from({length:81},(_,i)=>({id:id(i),type:'text',text:''}))},{title:'t',blocks:Array.from({length:21},(_,i)=>({...content().blocks[2],id:id(i)}))},{title:'t',blocks:[{...content().blocks[3],rows:Array.from({length:31},()=>({key:'k',value:'',unit:''}))}]},{title:'t',blocks:Array.from({length:20},(_,i)=>({id:id(i),type:'text',text:'字'.repeat(4000)}))}])assert.throws(()=>d.validatePageContent(c));
    for(const [index,field,max] of [[0,'text',120],[2,'alt',200],[2,'caption',500]])assert.throws(()=>d.validatePageContent({title:'t',blocks:[{...content().blocks[index],[field]:'a'.repeat(max+1)}]}));
    for(const [field,max] of [['key',80],['value',300],['unit',30]])assert.throws(()=>d.validatePageContent({title:'t',blocks:[{...content().blocks[3],rows:[{key:'k',value:'v',unit:'',[field]:'a'.repeat(max+1)}]}]}));
  });
  test('discriminator and image kind reject coercible arrays rather than accepting them as strings',()=>{
    const d=domain();assert.equal(typeof d.validatePageContent,'function');
    assert.throws(()=>d.validatePageContent({title:'t',blocks:[{id:id(1),type:['text'],text:'unsafe union'}]}));
    assert.throws(()=>d.validatePageContent({title:'t',blocks:[{...content().blocks[2],kind:['shared']}]}));
  });
  test('rejects any individually regressing document/task/project counter before accepting draft',()=>{
    const d=domain();assert.equal(typeof d.isMonotonic,'function');const old={version:5,task_version:9,project_version:12};for(const next of [{version:4,task_version:10,project_version:13},{version:6,task_version:8,project_version:13},{version:6,task_version:10,project_version:11}])assert.equal(d.isMonotonic(old,next),false);assert.equal(d.isMonotonic(old,{...old}),true);
  });
  test('reorders without mutation and builds only authorized scoped image paths',()=>{
    const d=domain();assert.equal(typeof d.moveBlock,'function');const blocks=content().blocks;assert.equal(d.moveBlock(blocks,1,-1)[0].id,id(2));assert.equal(blocks[0].id,id(1));assert.deepEqual(d.moveBlock(blocks,0,-1),blocks);
    assert.equal(d.imageHref('/workspaces/w/production/projects/p','c',{kind:'upload',media_id:id(8)}),`/api/v1/workspaces/w/production/projects/p/uploads/${id(8)}`);assert.equal(d.imageHref('/workspaces/w/production/projects/p','c',{kind:'shared',media_id:id(8)}),`/api/v1/workspaces/w/cooperations/c/media/${id(8)}`);
  });
}
