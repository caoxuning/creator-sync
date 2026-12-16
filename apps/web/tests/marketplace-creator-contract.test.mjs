// Real component code, HTTP contract fixtures only; not PostgreSQL integration.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const entry = path.join(root, 'src/components/marketplace/creator-listings.tsx');
const editorPath = path.join(root, 'src/components/marketplace/listing-editor.tsx');

export function componentGraph() {
  const modules = [];
  const ids = new Map();
  function visit(filename) {
    if (ids.has(filename)) return ids.get(filename);
    const id = modules.length;
    ids.set(filename, id);
    modules.push(null);
    let source = filename.endsWith('.css') ? '' : readFileSync(filename, 'utf8');
    if (/\.tsx?$/.test(filename)) source = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    source = source.replace(/require\(["']([^"']+)["']\)/g, (match, specifier) => {
      const local = createRequire(filename);
      let target;
      if (specifier.startsWith('.')) {
        const base = path.resolve(path.dirname(filename), specifier);
        target = ['', '.ts', '.tsx', '.js', '/index.js'].map(ext => base + ext).find(existsSync);
      } else target = local.resolve(specifier);
      if (!target) throw Error(`Cannot resolve ${specifier} from ${filename}`);
      return `require(${visit(target)})`;
    });
    modules[id] = source;
    return id;
  }
  const component = visit(entry);
  const editor = visit(editorPath);
  const react = visit(require.resolve('react'));
  const dom = visit(require.resolve('react-dom/client'));
  const bundle = `(function(){const process={env:{NODE_ENV:'production'}};const modules=[${modules.map(source => `function(require,module,exports){${source}\n}`).join(',')}];const cache={};function require(id){if(cache[id])return cache[id].exports;const module=cache[id]={exports:{}};modules[id](require,module,module.exports);return module.exports;}return {component:require(${component}),editor:require(${editor}),React:require(${react}),DOM:require(${dom})};})()`;
  return bundle;
}

export function loadComponents() {
  if (!existsSync(entry) || !existsSync(editorPath)) return {component:{},editor:{}};
  return new Function(`return ${componentGraph()}`)();
}

export async function startCreatorHarness() {
  const {createServer} = await import('node:http');
  const bundle = componentGraph();
  const css = ['src/app/globals.css','src/components/catalog/catalog.css','src/components/brand/brand.css','src/components/marketplace/creator-listings.css'].map(name => readFileSync(path.join(root,name),'utf8')).join('\n');
  const server = createServer((req,res) => {
    if (req.url === '/bundle.js') {res.setHeader('Content-Type','text/javascript');res.end(`window.creatorHarness=${bundle};const p=new URLSearchParams(location.search);const h=window.creatorHarness;const root=h.DOM.createRoot(document.getElementById('root'));const render=()=>root.render(p.get('editor')==='1'?h.React.createElement(h.editor.ListingEditor,{base:'/workspaces/creator-fixture/marketplace',kind:'work',listing:null,onClose:()=>root.render(null),onSaved:()=>window.dispatchEvent(new Event('creator-fixture-saved'))}):h.React.createElement(h.component.CreatorListings,{base:'/workspaces/creator-fixture/marketplace',workspaceId:'creator-fixture',role:p.get('role')||'owner',kind:p.get('kind')||'work'}));window.addEventListener('creator-fixture-unmount',()=>root.render(null));window.addEventListener('creator-fixture-remount',render);render();`);return;}
    res.setHeader('Content-Type','text/html; charset=utf-8');
    res.end(`<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Creator component contract fixture</title><style>${css}</style><body><main style="max-width:1320px;margin:auto;padding:24px;min-width:0" id="root"></main><script src="/bundle.js"></script></body></html>`);
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  return {origin:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()))};
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  test('creator roles cannot mutate services or publish as members/viewers', () => {
    const {component} = loadComponents();
    assert.equal(typeof component.creatorPermissions,'function','creator permission behavior is not implemented');
    for (const role of ['owner','admin']) for (const kind of ['work','service']) assert.deepEqual(component.creatorPermissions(role,kind),{edit:true,publish:true});
    assert.deepEqual(component.creatorPermissions('member','work'),{edit:true,publish:false});
    for (const role of ['viewer','unknown']) for (const kind of ['work','service']) assert.deepEqual(component.creatorPermissions(role,kind),{edit:false,publish:false});
    assert.deepEqual(component.creatorPermissions('member','service'),{edit:false,publish:false});
  });
  test('draft serialization retains version-independent payload, stable option keys and exact minor amounts', () => {
    const {editor} = loadComponents();
    assert.equal(typeof editor.serializeListing,'function','draft serialization is not implemented');
    const form = {title:' 套餐 ',description:'说明',content_type:'image',quantity:'3',amount:'100.01',delivery_days:'7',revision_limit:'2',due_date:'',options:[{key:'rush_1',label:'加急',amount:'0.29'}],media_ids:['media-1']};
    assert.deepEqual(editor.serializeListing(form),{title:'套餐',description:'说明',content_type:'image',quantity:3,amount_minor:10001,delivery_days:7,revision_limit:2,due_date:null,options:[{key:'rush_1',label:'加急',amount_minor:29}],media_ids:['media-1']});
    for (const amount of ['','1.001','-1','Infinity','1e2','1000000.01']) assert.throws(()=>editor.serializeListing({...form,amount}));
    for (const quantity of ['','0','1.5','1000','1e2']) assert.throws(()=>editor.serializeListing({...form,quantity}));
    assert.throws(()=>editor.serializeListing({...form,options:[form.options[0],form.options[0]]}));
    assert.throws(()=>editor.serializeListing({...form,options:Array.from({length:13},(_,i)=>({...form.options[0],key:`k${i}`}))}));
    assert.throws(()=>editor.serializeListing({...form,media_ids:Array.from({length:11},(_,i)=>`m${i}`)}));
    assert.throws(()=>editor.serializeListing({...form,media_ids:['m','m']}));
    assert.throws(()=>editor.serializeListing({...form,due_date:'2026-02-30'}));
  });
}
