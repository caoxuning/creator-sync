import test from 'node:test';
import assert from 'node:assert/strict';
import {changeDraftKey,readChangeDraft,writeChangeDraft} from '../src/lib/change-draft-cache.ts';
const store=()=>{const map=new Map();return {getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)};};
const draft={proposal:{version:3,form:{title:'未完成提议',reason:'',scope:'范围',delta:'-',due:'',deliveries:[{title:'',content_type:'image',quantity:''}]}},rejectNotes:{'row-1':'不同意交期'}};
test('bilateral drafts survive same-tab back and remain account/workspace/cooperation isolated',()=>{
  const s=store(),key=changeDraftKey('user','workspace','cooperation');
  assert.equal(writeChangeDraft(s,key,draft),true);
  assert.deepEqual(readChangeDraft(s,key),draft);
  for(const k of [changeDraftKey('other','workspace','cooperation'),changeDraftKey('user','other','cooperation'),changeDraftKey('user','workspace','other')]) assert.equal(readChangeDraft(s,k),null);
  assert.equal(writeChangeDraft(s,key,null),true);assert.equal(readChangeDraft(s,key),null);
});
test('invalid or unavailable temporary storage cannot create malformed proposal forms',()=>{
  const s=store();
  for(const value of ['not json','{"proposal":1}',JSON.stringify({...draft,rejectNotes:[]}),JSON.stringify({...draft,proposal:{...draft.proposal,version:-1}}),'x'.repeat(131073)]) {s.setItem('key',value);assert.equal(readChangeDraft(s,'key'),null);}
  const broken={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');},removeItem(){throw Error('blocked');}};
  assert.equal(readChangeDraft(broken,'key'),null);assert.equal(writeChangeDraft(broken,'key',draft),false);
});

test('temporary recovery preserves invalid quantity and extended date input for later correction',()=>{
  const s=store();
  const unfinished={...draft,proposal:{...draft.proposal,form:{...draft.proposal.form,due:'10000-01-01',deliveries:[{title:'图',content_type:'image',quantity:'10000'}]}}};
  assert.equal(writeChangeDraft(s,'key',unfinished),true);
  assert.deepEqual(readChangeDraft(s,'key'),unfinished);
});
