import test from 'node:test';
import assert from 'node:assert/strict';
import {changePermissions,changePayload,changeSide,changeStatusLabel} from '../src/components/bilateral-changes/domain.ts';

const cooperation={brand_workspace_id:'brand',creator_workspace_id:'creator'};
const row={status:'pending',outdated:false,proposed_by:'member-id',proposed_workspace_id:'brand',brand_confirmed_at:null,creator_confirmed_at:null};

test('both team roles can propose but only managers confirm their own side',()=>{
  assert.equal(changeSide('brand',cooperation),'brand');
  assert.equal(changeSide('creator',cooperation),'creator');
  assert.equal(changeSide('stranger',cooperation),null);
  for(const wid of ['brand','creator']) {
    for(const role of ['owner','admin']) {
      const p=changePermissions(role,'manager',wid,cooperation,false,row);
      assert.equal(p.propose,true);assert.equal(p.confirm,true);assert.equal(p.reject,true);
    }
    const p=changePermissions('member','member-id',wid,cooperation,false,row);
    assert.equal(p.propose,true);assert.equal(p.confirm,false);assert.equal(p.reject,false);
    assert.equal(p.withdraw,wid==='brand');
  }
  assert.equal(changePermissions('member','other','brand',cooperation,false,row).withdraw,false);
  assert.equal(changePermissions('owner','manager','creator',cooperation,false,row).withdraw,false);
  for(const wid of ['brand','creator','stranger']) {
    const p=changePermissions('viewer','member-id',wid,cooperation,false,row);
    assert.deepEqual(p,{propose:false,confirm:false,reject:false,withdraw:false});
  }
});
test('outdated proposals can be closed but cannot be confirmed; locks deny all writes',()=>{
  assert.equal(changePermissions('admin','manager','brand',cooperation,false,{...row,outdated:true}).confirm,false);
  assert.equal(changePermissions('admin','manager','brand',cooperation,false,{...row,outdated:true}).reject,true);
  assert.equal(changePermissions('admin','manager','brand',cooperation,false,{...row,brand_confirmed_at:'now'}).confirm,false);
  for(const status of ['applied','rejected','withdrawn']) {
    const p=changePermissions('admin','manager','brand',cooperation,false,{...row,status});
    assert.equal(p.confirm,false);assert.equal(p.reject,false);assert.equal(p.withdraw,false);
  }
  assert.deepEqual(changePermissions('owner','member-id','brand',cooperation,true,row),{propose:false,confirm:false,reject:false,withdraw:false});
  assert.equal(changeStatusLabel({...row,outdated:true}),'约定已变化');
});
test('change payload uses integer minor units, fixed baseline and explicit added deliveries',()=>{
  const form={title:' 增加细节图 ',reason:' 新增渠道 ',scope:'原两张主图及一张细节图',delta:'150.25',due:'2026-12-10',deliveries:[{title:'细节图',content_type:'image',quantity:'1'}]};
  assert.deepEqual(changePayload(form,7),{base_terms_version:7,title:'增加细节图',reason:'新增渠道',scope:form.scope,delta_amount_minor:15025,new_due_date:'2026-12-10',deliverables:[{title:'细节图',content_type:'image',required_quantity:1}]});
  assert.equal(changePayload({...form,delta:'-1.50',due:''},7).delta_amount_minor,-150);
  assert.equal(changePayload({...form,due:''},7).new_due_date,null);
  for(const patch of [{title:' '},{reason:' '},{scope:' '},{delta:'1.005'},{due:'2026-02-30'},{deliveries:[{title:'图',content_type:'image',quantity:'1.5'}]}]) assert.throws(()=>changePayload({...form,...patch},7));
});
