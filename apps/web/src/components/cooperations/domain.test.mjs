import test from 'node:test';
import assert from 'node:assert/strict';
import {cooperationPermissions, latestQuote, quoteInput, cooperationStatus, createRequestScope} from './domain.ts';
import * as domain from './domain.ts';

const invitation = {status:'accepted',expires_at:'2099-11-10T00:00:00Z',project_id:null,quotes:[]};
test('cooperation permissions preserve four roles and both sides', () => {
  for (const role of ['owner','admin','member','viewer']) {
    const manager = ['owner','admin'].includes(role);
    const creator = cooperationPermissions('creator',role,invitation);
    assert.equal(creator.saveDraft,role!=='viewer');
    assert.equal(creator.submit,false);
    assert.equal(creator.revoke,false);
    assert.equal(cooperationPermissions('creator',role,{...invitation,status:'pending'}).respond,manager);
    const submitted = {...invitation,quotes:[{id:'quote',sequence:2,status:'submitted',version:1}]};
    assert.equal(cooperationPermissions('client',role,submitted).confirm,manager);
    assert.equal(cooperationPermissions('client',role,submitted).requestChanges,manager);
    assert.equal(cooperationPermissions('creator',role,submitted).saveDraft,false);
    assert.equal(cooperationPermissions('creator',role,{...submitted,quotes:[{sequence:2,status:'draft'}]}).submit,manager);
    assert.equal(cooperationPermissions('client',role,invitation).revoke,manager);
    assert.equal(cooperationPermissions('client',role,invitation).saveDraft,false);
  }
});
test('terminal, expired and converted entries cannot write while accepted invitations do not expire', () => {
  for (const status of ['confirmed','declined','revoked','expired']) {
    for (const kind of ['creator','client']) {
      assert.ok(Object.values(cooperationPermissions(kind,'owner',{...invitation,status})).every(value=>!value));
    }
  }
  const old = {...invitation,expires_at:'2020-01-01T00:00:00Z'};
  assert.equal(cooperationStatus({...old,status:'pending'}),'expired');
  assert.equal(cooperationStatus(old),'accepted');
  assert.equal(cooperationPermissions('creator','owner',old).saveDraft,true);
  assert.equal(cooperationPermissions('creator','owner',{...invitation,project_id:'another'}).saveDraft,false);
});
test('latest quote uses sequence, not server array order, and drafts preserve exact minor units', () => {
  assert.equal(latestQuote([{sequence:2},{sequence:1}]).sequence,2);
  assert.equal(latestQuote([]),undefined);
  const form={amount:'100.01',due_date:'2027-01-01',scope:'  图片方案  ',revision_limit:'2',notes:' 补充 '};
  assert.deepEqual(quoteInput(form,7),{version:7,amount_minor:10001,due_date:'2027-01-01',scope:'图片方案',revision_limit:2,notes:'补充'});
  for (const patch of [{amount:'1.001'},{revision_limit:'1.5'},{revision_limit:'-1'},{revision_limit:'100'},{due_date:'2027-02-30'},{scope:' '},{scope:'a'.repeat(4001)},{notes:'a'.repeat(4001)},{amount:'-1'}]) {
    assert.throws(()=>quoteInput({...form,...patch},7));
  }
});
test('disposing a request scope aborts and rejects late responses even when fetch ignores cancellation', () => {
  const scope=createRequestScope();
  assert.equal(scope.active(),true);
  scope.dispose();
  assert.equal(scope.signal.aborted,true);
  assert.equal(scope.active(),false);
  const next=createRequestScope();
  assert.equal(next.active(),true);
});

test('quote quantity is explicit in payloads and rejects invalid or excess commitments', () => {
  const form={quantity:'2',amount:'100.01',due_date:'2028-01-01',scope:'图片方案',revision_limit:'1',notes:''};
  assert.equal(quoteInput(form,7,5).quantity,2);
  for (const quantity of ['', '0', '-1', '1.5', '1e2', '1000', '9007199254740992', '6']) {
    assert.throws(()=>quoteInput({...form,quantity},7,5), /承接数量/);
  }
  assert.equal(quoteInput({...form,quantity:'5'},7,5).quantity,5);
});

test('partial allocation freezes content without blocking remaining procurement', () => {
  assert.equal(typeof domain.briefCapabilities,'function');
  assert.deepEqual(domain.briefCapabilities({status:'ready',allocated_quantity:2,unallocated_quantity:3},true),{editContent:false,procure:true});
  assert.deepEqual(domain.briefCapabilities({status:'ready',allocated_quantity:5,unallocated_quantity:0},true),{editContent:false,procure:false});
  assert.deepEqual(domain.briefCapabilities({status:'draft',allocated_quantity:0,unallocated_quantity:5},true),{editContent:true,procure:false});
  assert.deepEqual(domain.briefCapabilities({status:'archived',allocated_quantity:0,unallocated_quantity:5},true),{editContent:false,procure:false});
  assert.deepEqual(domain.briefCapabilities({status:'ready',allocated_quantity:0,unallocated_quantity:5},false),{editContent:false,procure:false});
});

test('bound brief creation retains the parent and rejects a changed or missing brand', () => {
  assert.equal(typeof domain.boundBriefInput,'function');
  const engagement='11111111-1111-4111-8111-111111111111';
  const prefill={brand:'brand-a',engagement};
  assert.deepEqual(domain.boundBriefInput({brand_id:'brand-a',quantity:5},prefill),{brand_id:'brand-a',quantity:5,engagement_id:engagement});
  for (const brand_id of ['brand-b','']) assert.throws(()=>domain.boundBriefInput({brand_id},prefill),/总体项目.*品牌/);
  assert.throws(()=>domain.boundBriefInput({brand_id:'brand-a'},{brand:'brand-a',engagement:'bad-id'}),/总体项目/);
  assert.deepEqual(domain.boundBriefInput({brand_id:'brand-a'},{brand:'',engagement:''}),{brand_id:'brand-a'});
});

test('quote quantity units follow shared content type rather than assuming images', () => {
  assert.equal(typeof domain.quoteUnit,'function');
  for (const [type,unit] of [['image','张'],['detail_page','套'],['short_video','条'],['article','篇'],['unknown','份']]) assert.equal(domain.quoteUnit(type),unit);
});
