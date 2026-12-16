import test from 'node:test';
import assert from 'node:assert/strict';
import {allocationSummary,canProcure,engagementInput,quantityInput} from '../src/components/engagements/domain.ts';
import {workspaceNavigation,activeNavigationGroup} from '../src/lib/workspace-navigation.ts';
import {loginDestination,workspaceSwitchDestination} from '../src/lib/workspace-entry.ts';
import {devRoleDestination} from '../src/lib/dev-role-navigation.ts';
import {planDemandProgress} from '../src/lib/planning-domain.ts';

test('plan demand progress uses current brief definition rather than original planning units',()=>{
  assert.equal(planDemandProgress({brief_id:null,demand_quantity:null,demand_content_type:null,accepted_quantity:0}),null);
  assert.deepEqual(planDemandProgress({brief_id:'brief',quantity:5,content_type:'image',demand_quantity:3,demand_content_type:'article',accepted_quantity:3}),{quantity:3,unit:'篇',accepted:3,label:'已验收 3 / 3 篇'});
  assert.equal(planDemandProgress({brief_id:'legacy',demand_quantity:null,demand_content_type:null,accepted_quantity:0}),null);
});

test('overall projects live within cooperation navigation and never cross into creator workspace',()=>{
  const space={id:'6f2fa8b2-d192-51ad-8e7c-985f135de3ab',kind:'client',role:'owner'};
  const id='845ea1f2-cf93-4a3b-88f1-bb7c49c58dd6';
  const route=`/app/${space.id}/engagements/${id}`;
  const nav=workspaceNavigation(space);
  assert.equal(nav.main.length,5);
  assert.equal(activeNavigationGroup(nav,route)?.id,'cooperation');
  assert.equal(loginDestination([space],route),route);
  assert.equal(devRoleDestination(space.id,'member',route),route);
  assert.equal(workspaceSwitchDestination(space,route),`/app/${space.id}/engagements`);
  assert.equal(loginDestination([{...space,kind:'creator'}],route),`/app/${space.id}/overview`);
  assert.equal(devRoleDestination(space.id,'owner',route,'','creator'),`/app/${space.id}/overview`);
});

test('procurement summary counts allocated and accepted units separately from archived orders',()=>{
  const brief={quantity:5,allocated_quantity:5,accepted_quantity:2,orders:[{status:'archived',quantity:2,accepted_quantity:2},{status:'active',quantity:3,accepted_quantity:0}]};
  assert.deepEqual(allocationSummary(brief),{required:5,allocated:5,unallocated:0,accepted:2,remaining:3,fulfilled:false});
  assert.equal(allocationSummary({...brief,accepted_quantity:5}).fulfilled,true);
  assert.equal(allocationSummary({...brief,accepted_quantity:0}).fulfilled,false);
});
test('only ready unfilled demand can procure; labels do not authorize backend operations',()=>{
  assert.equal(canProcure({status:'ready',unallocated_quantity:3}),true);
  for(const status of ['draft','converted','archived'])assert.equal(canProcure({status,unallocated_quantity:3}),false);
  assert.equal(canProcure({status:'ready',unallocated_quantity:0}),false);
});
test('engagement and quantity form input reject blank names and noninteger allocations',()=>{
  assert.deepEqual(engagementInput('brand',' 新品内容 ',' 拍摄和详情 '),{brand_id:'brand',title:'新品内容',description:'拍摄和详情'});
  assert.throws(()=>engagementInput('brand',' ',''));
  assert.equal(quantityInput('2'),2);
  for(const value of ['','0','-1','1.5','1e2','1000'])assert.throws(()=>quantityInput(value));
});
