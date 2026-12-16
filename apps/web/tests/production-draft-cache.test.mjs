import test from 'node:test';
import assert from 'node:assert/strict';
import {productionDraftKey,readProductionDrafts,writeProductionDrafts} from '../src/lib/production-draft-cache.ts';

test('temporary drafts are scoped to account, workspace and project and never mistaken for server submissions',()=>{
  const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  const key=productionDraftKey('alice','ws','project');
  const drafts={task:{version:2,form:{note:'未保存',quantity:'1',media:[]}}};
  assert.equal(writeProductionDrafts(storage,key,drafts),true);
  assert.deepEqual(readProductionDrafts(storage,key),drafts);
  assert.deepEqual(readProductionDrafts(storage,productionDraftKey('bob','ws','project')),{});
  writeProductionDrafts(storage,key,{});assert.deepEqual(readProductionDrafts(storage,key),{});
});
test('malformed, oversized or unavailable browser draft storage cannot create broken forms',()=>{
  for(const value of ['null','[]','{"task":{"version":1,"form":{"note":null}}}','x'.repeat(140000)]) assert.deepEqual(readProductionDrafts({getItem:()=>value},'key'),{});
  const denied={getItem(){throw Error();},setItem(){throw Error();},removeItem(){throw Error();}};
  assert.deepEqual(readProductionDrafts(denied,'key'),{});
  assert.equal(writeProductionDrafts(denied,'key',{}),false);
});

test('temporary recovery preserves unfinished quantity input and other task notes until server-save validation',()=>{
  for(const quantity of ['','-','1.5','1e']) {
    const drafts={task:{version:2,form:{note:'正在修改说明',quantity,media:[]}},other:{version:1,form:{note:'其他任务',quantity:'1',media:[]}}};
    let raw='';const storage={getItem:()=>raw,setItem:(_key,value)=>{raw=value;},removeItem:()=>{raw='';}};
    assert.equal(writeProductionDrafts(storage,'key',drafts),true);
    assert.deepEqual(readProductionDrafts(storage,'key'),drafts);
  }
});
