import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
const file=new URL('../../../scripts/check-architecture.mjs',import.meta.url);
const d=existsSync(file)?await import(file):{};
const feature=()=>({id:'D01-01',domain:'D01',name:'Product',actors:['品牌成员'],operation:'Maintain',records:['products'],pages:['/app/[workspaceId]/catalog'],apis:[{method:'POST',path:'/api/v1/products'}],result:'Catalog',exceptions:['Forbidden'],status:'implemented',gaps:[],sources:['app.py']});
const inventory={pages:[{path:'/app/[workspaceId]/catalog'}],apis:[{method:'POST',path:'/api/v1/products'}],tables:[{name:'products'}]};
test('trace reference validation rejects phantom records, pages, API methods and duplicate IDs',()=>{
  assert.equal(typeof d.traceErrors,'function');
  assert.deepEqual(d.traceErrors([feature()],inventory),[]);
  for(const change of [f=>f.records=['other'],f=>f.pages=['/wrong'],f=>f.apis[0].method='DELETE',f=>f.status='finished',f=>f.actors=[],f=>f.operation='',f=>f.gaps=['unresolved']]){
    const f=feature();change(f);assert.ok(d.traceErrors([f],inventory).length);
  }
  assert.ok(d.traceErrors([feature(),feature()],inventory).some(x=>x.includes('duplicate')));
});
test('planned capabilities have no fictional live references and require a gap',()=>{
  const f={...feature(),status:'planned',records:[],pages:[],apis:[],gaps:['No implementation']};
  assert.deepEqual(d.traceErrors([f],inventory),[]);
  assert.ok(d.traceErrors([{...f,pages:['/imaginary']}],inventory).length);
  assert.ok(d.traceErrors([{...f,gaps:[]}],inventory).length);
  assert.ok(d.traceErrors([{...f,status:'partial',gaps:[]}],inventory).length);
});

test('non-HTTP worker traces require explicit source-bound entrypoints, not fictional pages',()=>{
  const worker={...feature(),pages:[],apis:[],entrypoints:['app.py']};
  assert.deepEqual(d.traceErrors([worker],inventory),[]);
  assert.ok(d.traceErrors([{...worker,entrypoints:[]}],inventory).length);
  assert.ok(d.traceErrors([{...worker,entrypoints:['unknown.py']}],inventory).length);
  assert.ok(d.traceErrors([{...worker,status:'planned',records:[],gaps:['Pending']}],inventory).length);
});
