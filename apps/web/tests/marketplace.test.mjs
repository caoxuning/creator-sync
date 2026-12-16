import test from 'node:test';
import assert from 'node:assert/strict';
import {marketParams,referenceAmount,applicationInput,publicImageHref} from '../src/components/marketplace/domain.ts';
import {loginDestination,workspaceSwitchDestination} from '../src/lib/workspace-entry.ts';
import {devRoleDestination} from '../src/lib/dev-role-navigation.ts';
import {workspaceNavigation,activeNavigationGroup} from '../src/lib/workspace-navigation.ts';
import {api} from '../src/lib/api.ts';

test('acquisition errors explain stale publication and idempotency without leaking server text',async t=>{
  for(const [code,pattern] of [['marketplace_not_found',/公开.*下架/],['marketplace_unavailable',/需求.*可用/],['marketplace_version_conflict',/公开版本/],['marketplace_application_exists',/申请/],['marketplace_request_conflict',/请求.*内容/]]) {
    t.mock.method(globalThis,'fetch',async()=>Response.json({error:{code,message:'private source data'}},{status:409}));
    await assert.rejects(api('/marketplace/listings'),error=>pattern.test(error.message)&&!error.message.includes('private'));
    t.mock.restoreAll();
  }
});

test('public discovery query allows only stable filters and page offsets',()=>{
  assert.equal(marketParams(new URLSearchParams('kind=service&q=摄影&offset=24&content_type=image&token=secret')).toString(),'kind=service&q=%E6%91%84%E5%BD%B1&content_type=image&offset=24');
  assert.equal(marketParams(new URLSearchParams('kind=unknown&offset=1&content_type=unsafe')).toString(),'kind=work');
});
test('a package price is one package plus selected options, never multiplied by content count',()=>{
  const payload={quantity:5,amount_minor:10001,options:[{key:'rush',label:'加急',amount_minor:500},{key:'raw',label:'源文件',amount_minor:1000}]};
  assert.equal(referenceAmount(payload,['rush']),10501);
  assert.throws(()=>referenceAmount(payload,['missing']));
  assert.throws(()=>referenceAmount(payload,['rush','rush']));
});
test('application requires concrete positive quantity, nonblank message and current public identity',()=>{
  assert.deepEqual(applicationInput('listing',3,'2',' 保留产品外观 ',3),{listing_id:'listing',listing_version:3,quantity:2,message:'保留产品外观'});
  for(const qty of ['','0','-1','1.5','1e2','4'])assert.throws(()=>applicationInput('listing',3,qty,'说明',3));
  assert.throws(()=>applicationInput('listing',3,'1',' ',3));
});
test('public image paths never reuse private catalog/production paths',()=>{
  assert.equal(publicImageHref('listing','image'),'/api/v1/marketplace/listings/listing/media/image');
  assert.equal(publicImageHref('bad/id','image'),null);
});
test('discovery login return and marketplace role switches preserve only authorized page context',()=>{
  const id='845ea1f2-cf93-4a3b-88f1-bb7c49c58dd6';
  assert.equal(loginDestination([],`/discover/${id}`),`/discover/${id}`);
  assert.equal(loginDestination([],'/discover/../account'),'/workspaces');
  const space={id,kind:'client',role:'owner'};
  assert.equal(activeNavigationGroup(workspaceNavigation(space),`/app/${id}/marketplace`)?.id,'cooperation');
  assert.equal(workspaceNavigation(space).main.length,5);
  assert.equal(devRoleDestination(id,'member',`/app/${id}/marketplace`),`/app/${id}/marketplace`);
  assert.equal(workspaceSwitchDestination({...space,kind:'creator'},`/app/${id}/marketplace?service=old`),`/app/${id}/marketplace`);
});
