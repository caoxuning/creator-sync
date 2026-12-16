// Production React/geometry with synthetic HTTP only, never PostgreSQL acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import ts from 'typescript';
const root=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
export function feedbackGraph(filename){
  const modules=[],ids=new Map();
  function visit(file){
    if(ids.has(file))return ids.get(file);
    const id=modules.length;ids.set(file,id);modules.push('');
    let source=file.endsWith('.css')?'':readFileSync(file,'utf8');
    if(/[\\/]components[\\/]session.tsx$/.test(file))source='exports.useSession=()=>({user:window.identity.user?{id:window.identity.user}:null,loading:false});';
    if(/[\\/]components[\\/]shell.tsx$/.test(file))source='exports.useWorkspace=()=>({workspace:{id:window.identity.workspace,kind:window.identity.kind,role:window.identity.role}});';
    if(/\.tsx?$/.test(file))source=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    source=source.replace(/require\(["']([^"']+)["']\)/g,(_,name)=>{
      const base=name.startsWith('@/')?path.join(root,'src',name.slice(2)):path.resolve(path.dirname(file),name);
      const target=name.startsWith('.')||name.startsWith('@/')?['','.ts','.tsx','.js','/index.tsx','/index.ts'].map(ext=>base+ext).find(existsSync):createRequire(file).resolve(name);
      if(!target)throw Error(`Cannot resolve ${name}`);return `require(${visit(target)})`;
    });modules[id]=source;return id;
  }
  const component=visit(filename),react=visit(require.resolve('react')),dom=visit(require.resolve('react-dom/client'));
  return `(function(){const process={env:{NODE_ENV:'production'}};const modules=[${modules.map(s=>`function(require,module,exports){${s}\n}`).join(',')}];const cache={};function require(id){if(cache[id])return cache[id].exports;const m=cache[id]={exports:{}};modules[id](require,m,m.exports);return m.exports;}return {component:require(${component}),React:require(${react}),DOM:require(${dom})};})()`;
}
export async function startFeedbackHarness(){
  const {createServer}=await import('node:http');
  const bundle=feedbackGraph(path.join(root,'src/components/submission-feedback/panel.tsx'));
  const css=['src/app/globals.css','src/components/catalog/catalog.css','src/components/brand/brand.css','src/components/submission-feedback/feedback.css'].map(f=>readFileSync(path.join(root,f),'utf8')).join('\n');
  const server=createServer((req,res)=>{
    if(req.url==='/bundle.js'){
      res.setHeader('Content-Type','text/javascript');res.end(`const h=${bundle},q=new URLSearchParams(location.search),root=h.DOM.createRoot(document.getElementById('root'));window.identity={user:'user-1',workspace:'fixture',kind:q.get('side')==='creator'?'creator':'client',role:q.get('role')||'member'};let base='/workspaces/fixture/brand/projects/project-1/tasks/task-1/submissions/submission-1';const render=()=>root.render(h.React.createElement(h.component.FeedbackPanel,{base}));for(const action of ['account','base','role','workspace','kind','logout','unmount'])window.addEventListener('fixture-'+action,()=>{if(action==='account')window.identity.user='user-2';if(action==='base')base='/workspaces/fixture/brand/projects/project-1/tasks/task-1/submissions/submission-2';if(action==='role')window.identity.role='viewer';if(action==='workspace')window.identity.workspace='other';if(action==='kind')window.identity.kind='creator';if(action==='logout')window.identity.user=null;if(action==='unmount')root.render(null);else render();});window.addEventListener('bcp:unauthenticated',()=>window.expired=(window.expired||0)+1);render();`);return;
    }
    res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Submission feedback synthetic contract</title><style>${css}</style><body><main style="max-width:1100px;margin:auto;padding:24px;min-width:0"><div id="root"></div></main><script src="/bundle.js"></script></body></html>`);
  });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {origin:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  test('normalized drag stays invariant under image scaling and translation',()=>{
    const {dragRegion}=new Function(`return ${feedbackGraph(path.join(root,'src/components/submission-feedback/geometry.ts'))}`)().component;
    assert.deepEqual(dragRegion({left:0,top:0,width:200,height:100},{x:50,y:25},{x:150,y:75}),{x:.25,y:.25,width:.5,height:.5});
    assert.deepEqual(dragRegion({left:10,top:20,width:400,height:200},{x:110,y:70},{x:310,y:170}),{x:.25,y:.25,width:.5,height:.5});
  });
  test('contain geometry excludes horizontal and vertical letterboxing and scales',()=>{
    const {containedRect}=new Function(`return ${feedbackGraph(path.join(root,'src/components/submission-feedback/geometry.ts'))}`)().component;
    assert.deepEqual(containedRect({left:10,top:20,width:400,height:400},800,400),{left:10,top:120,width:400,height:200});
    assert.deepEqual(containedRect({left:0,top:0,width:200,height:100},100,200),{left:75,top:0,width:50,height:100});
    assert.equal(containedRect({left:0,top:0,width:0,height:100},100,200),null);
    assert.equal(containedRect({left:0,top:0,width:100,height:100},NaN,200),null);
  });
  test('reverse drag clamps to actual image and rejects zero-size and invalid regions',()=>{
    const {dragRegion,validRegion,percentRegion}=new Function(`return ${feedbackGraph(path.join(root,'src/components/submission-feedback/geometry.ts'))}`)().component;
    assert.deepEqual(dragRegion({left:10,top:120,width:400,height:200},{x:310,y:270},{x:110,y:170}),{x:.25,y:.25,width:.5,height:.5});
    assert.deepEqual(dragRegion({left:10,top:120,width:400,height:200},{x:10,y:120},{x:600,y:500}),{x:0,y:0,width:1,height:1});
    assert.equal(dragRegion({left:10,top:120,width:400,height:200},{x:10,y:100},{x:50,y:200}),null);
    assert.equal(dragRegion({left:0,top:0,width:100,height:100},{x:10,y:10},{x:10,y:10}),null);
    assert.deepEqual(percentRegion({x:'25',y:'10',width:'50',height:'90'}),{x:.25,y:.1,width:.5,height:.9});
    for(const r of [{x:NaN,y:0,width:1,height:1},{x:0,y:0,width:Infinity,height:1},{x:.9,y:0,width:.2,height:1},{x:0,y:0,width:0,height:1}])assert.equal(validRegion(r),false);
    assert.equal(percentRegion({x:'',y:'0',width:'100',height:'100'}),null);
  });
}
