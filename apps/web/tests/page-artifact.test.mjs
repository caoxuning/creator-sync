// Real production React, synthetic HTTP only. Not PostgreSQL integration.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import ts from 'typescript';
const root=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
export function artifactGraph(filename){
  const modules=[],ids=new Map();
  function visit(file){
    if(ids.has(file))return ids.get(file);
    const id=modules.length;ids.set(file,id);modules.push('');
    let source=file.endsWith('.css')?'':readFileSync(file,'utf8');
    if(/[\\/]components[\\/]session.tsx$/.test(file))source='exports.useSession=()=>({user:{id:window.identity.user}});';
    if(/[\\/]components[\\/]shell.tsx$/.test(file))source='exports.useWorkspace=()=>({workspace:{id:"fixture",kind:"creator",role:window.identity.role}});';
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
export async function startArtifactHarness(){
  const {createServer}=await import('node:http');
  const panel=artifactGraph(path.join(root,'src/components/detail-page/panel.tsx'));
  const artifactFile=path.join(root,'src/components/page-artifacts/index.tsx');
  const artifact=existsSync(artifactFile)?artifactGraph(artifactFile):panel;
  const css=['src/app/globals.css','src/components/catalog/catalog.css','src/components/brand/brand.css','src/components/detail-page/detail-page.css','src/components/page-artifacts/artifact.css'].filter(f=>existsSync(path.join(root,f))).map(f=>readFileSync(path.join(root,f),'utf8')).join('\n');
  const server=createServer((req,res)=>{
    if(req.url==='/bundle.js'){
      res.setHeader('Content-Type','text/javascript');res.end(`const q=new URLSearchParams(location.search),h=q.has('artifact')?${artifact}:${panel},root=h.DOM.createRoot(document.getElementById('root'));window.identity={user:'user-1',role:q.get('role')||'owner'};let base='/workspaces/fixture/production/projects/project-1';const render=()=>root.render(h.React.createElement(q.has('artifact')?h.component.ArtifactPreview:h.component.DetailPagePanel,q.has('artifact')?{artifact:JSON.parse(q.get('artifact')),base:base+'/tasks/task-1/submissions/submission-1'}:{base,taskId:'task-1'}));window.addEventListener('fixture-account',()=>{window.identity.user='user-2';render();});window.addEventListener('fixture-unmount',()=>root.render(null));window.addEventListener('fixture-base',()=>{base='/workspaces/other/production/projects/other';render();});window.addEventListener('bcp:unauthenticated',()=>window.expired=(window.expired||0)+1);render();`);return;
    }
    res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Artifact React contract</title><style>${css}</style><body><main style="max-width:1248px;margin:auto;padding:24px;min-width:0"><div id="root"></div></main><script src="/bundle.js"></script></body></html>`);
  });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {origin:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  test('formal submission helpers require explicit capability and build immutable saved-version command',()=>{
    const file=path.join(root,'src/components/page-artifacts/domain.ts');
    assert.ok(existsSync(file),'formal saved-version submission domain missing');
    const d=new Function(`return ${artifactGraph(file)}`)().component;
    const workspace={version:3,task_version:6,project_version:9,source_version:2,locked:false,can_submit:true};
    const version={id:'saved-vid',source_version:2};
    assert.equal(d.canSubmitArtifact(workspace,version,'owner',false,false),true);
    for(const role of ['member','viewer'])assert.equal(d.canSubmitArtifact(workspace,version,role,false,false),false);
    assert.equal(d.canSubmitArtifact({...workspace,can_submit:undefined},version,'owner',false,false),false);
    assert.equal(d.canSubmitArtifact({...workspace,locked:true},version,'admin',false,false),false);
    assert.equal(d.canSubmitArtifact(workspace,{...version,source_version:1},'owner',false,false),false);
    assert.equal(d.canSubmitArtifact(workspace,version,'owner',true,false),false);
    assert.equal(d.canSubmitArtifact(workspace,version,'owner',false,true),false);
    assert.deepEqual(d.artifactSubmitBody(workspace,'request-1','note'),{version:3,task_version:6,project_version:9,source_version:2,request_id:'request-1',note:'note'});
  });
}
