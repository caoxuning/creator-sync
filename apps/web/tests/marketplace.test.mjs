import test from 'node:test';
import assert from 'node:assert/strict';
import {marketParams,safeSearchQuery,lastPageOffset,navigableLastOffset,parseMarketOffset,fetchMarketOffset,hasNextMarketPage,MARKET_MAX_OFFSET,MARKET_MAX_PAGE_OFFSET,referenceAmount,applicationInput,publicImageHref,invitationInput,invitationLabels,invitationSendNotice} from '../src/components/marketplace/domain.ts';
import {loginDestination,workspaceSwitchDestination} from '../src/lib/workspace-entry.ts';
import {devRoleDestination} from '../src/lib/dev-role-navigation.ts';
import {workspaceNavigation,activeNavigationGroup} from '../src/lib/workspace-navigation.ts';
import {api} from '../src/lib/api.ts';

test('acquisition errors explain stale publication and idempotency without leaking server text',async t=>{
  for(const [code,pattern] of [['marketplace_not_found',/公开.*下架/],['marketplace_unavailable',/需求.*可用/],['marketplace_version_conflict',/公开版本/],['marketplace_application_exists',/申请/],['marketplace_request_conflict',/请求.*内容/],['marketplace_invitation_exists',/邀请/],['marketplace_invitation_state',/邀请/]]) {
    t.mock.method(globalThis,'fetch',async()=>Response.json({error:{code,message:'private source data'}},{status:409}));
    await assert.rejects(api('/marketplace/listings'),error=>pattern.test(error.message)&&!error.message.includes('private'));
    t.mock.restoreAll();
  }
});

test('public discovery query allows only stable filters and page offsets',()=>{
  assert.equal(marketParams(new URLSearchParams('kind=service&q=摄影&offset=24&content_type=image&token=secret')).toString(),'kind=service&q=%E6%91%84%E5%BD%B1&content_type=image&offset=24');
  assert.equal(marketParams(new URLSearchParams('kind=unknown&offset=1&content_type=unsafe')).toString(),'kind=work');
  assert.equal(marketParams(new URLSearchParams('kind=work&offset=100008')).has('offset'),false);
  assert.equal(marketParams(new URLSearchParams('kind=work&offset=100000')).has('offset'),false);
  assert.equal(marketParams(new URLSearchParams('kind=work&offset=999984')).has('offset'),false);
  assert.equal(marketParams(new URLSearchParams('kind=work&offset=99984')).get('offset'),'99984');
});

test('market query truncation keeps UTF-16 length within 120 without splitting surrogate pairs',()=>{
  const emojiCut='😀'.repeat(59)+'a'+'😀';
  const safe=safeSearchQuery(emojiCut);
  assert.equal(safe,'😀'.repeat(59)+'a');
  assert.ok(safe.length<=120);
  assert.ok(safe.isWellFormed());
  assert.doesNotThrow(()=>encodeURIComponent(safe));
  assert.equal(safeSearchQuery('角'.repeat(121)),'角'.repeat(120));
  assert.equal(safeSearchQuery('ab\uD83D'), 'ab\uFFFD');
  assert.equal(safeSearchQuery('正常文字'.repeat(30)),'正常文字'.repeat(30));
  assert.doesNotThrow(()=>encodeURIComponent(marketParams(new URLSearchParams({kind:'work',q:emojiCut})).get('q')??''));
});

test('out-of-range page offsets clamp to the last valid page',()=>{
  assert.equal(lastPageOffset(0),0);
  assert.equal(lastPageOffset(1),0);
  assert.equal(lastPageOffset(24),0);
  assert.equal(lastPageOffset(25),24);
  assert.equal(lastPageOffset(100),96);
  assert.equal(lastPageOffset(104),96);
});

test('requested offsets keep huge valid pages identifiable while requests stay within the API cap',()=>{
  assert.equal(MARKET_MAX_OFFSET,100000);
  assert.equal(MARKET_MAX_PAGE_OFFSET,99984);
  assert.equal(parseMarketOffset('120'),120);
  assert.equal(parseMarketOffset('99984'),99984);
  assert.equal(parseMarketOffset('100008'),100008);
  assert.equal(parseMarketOffset('999984'),999984);
  assert.equal(parseMarketOffset('100000'),0);
  assert.equal(parseMarketOffset('25'),0);
  assert.equal(parseMarketOffset('abc'),0);
  assert.equal(parseMarketOffset(''),0);
  assert.equal(parseMarketOffset(null),0);
  assert.equal(parseMarketOffset('9007199254740992'),0);
  assert.equal(fetchMarketOffset(120),120);
  assert.equal(fetchMarketOffset(99984),99984);
  assert.equal(fetchMarketOffset(100008),0);
  assert.equal(fetchMarketOffset(999984),0);
  assert.equal(navigableLastOffset(0),0);
  assert.equal(navigableLastOffset(104),96);
  assert.equal(navigableLastOffset(100009),99984);
  assert.equal(navigableLastOffset(1_100_000),99984);
  assert.equal(hasNextMarketPage(72,104),true);
  assert.equal(hasNextMarketPage(96,104),false);
  assert.equal(hasNextMarketPage(0,25),true);
  assert.equal(hasNextMarketPage(0,24),false);
  assert.equal(hasNextMarketPage(99960,200000),true);
  assert.equal(hasNextMarketPage(99984,200000),false);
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
test('creator invitation input binds the current public work version and a nonblank message',()=>{
  assert.deepEqual(invitationInput('listing',3,' 想一起做春日拍摄 '),{listing_id:'listing',listing_version:3,message:'想一起做春日拍摄'});
  for(const [id,version,message] of [['',3,'说明'],['listing',0,'说明'],['listing',1.5,'说明'],['listing',3,' '],['listing',3,'字'.repeat(4001)]])assert.throws(()=>invitationInput(id,version,message));
  assert.equal(invitationLabels.pending,'待处理');
  assert.equal(invitationLabels.accepted,'已接受');
  assert.equal(invitationLabels.declined,'已拒绝');
  assert.equal(invitationLabels.withdrawn,'已撤回');
  assert.match(invitationSendNotice('pending','某工作室'),/已向某工作室发出协作邀请，等待对方处理/);
  assert.match(invitationSendNotice('accepted','某工作室'),/已被接受.*站内会话/);
  assert.match(invitationSendNotice('declined','某工作室'),/已被拒绝.*不能覆盖重发/);
  assert.match(invitationSendNotice('withdrawn','某工作室'),/已撤回.*不能覆盖重发/);
});
test('discovery login return and marketplace role switches preserve only authorized page context',()=>{
  const id='845ea1f2-cf93-4a3b-88f1-bb7c49c58dd6';
  assert.equal(loginDestination([],`/discover/${id}`),`/discover/${id}`);
  assert.equal(loginDestination([],'/discover/../account'),'/workspaces');
  const space={id,kind:'client',role:'owner'};
  assert.equal(activeNavigationGroup(workspaceNavigation(space),`/app/${id}/marketplace`)?.id,'market');
  assert.equal(workspaceNavigation(space).main.length,6);
  assert.equal(devRoleDestination(id,'member',`/app/${id}/marketplace`),`/app/${id}/marketplace`);
  assert.equal(workspaceSwitchDestination({...space,kind:'creator'},`/app/${id}/marketplace?service=old`),`/app/${id}/marketplace`);
});
