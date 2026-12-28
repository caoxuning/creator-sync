import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceNavigation, activeNavigationGroup, navigationItem} from '../src/lib/workspace-navigation.ts';

const owner = {id:'brand-a',kind:'client',role:'owner'};
const MODULES = ['聊天','市场','合作','资料','管理'];
const brandHome = role => role === 'member' ? '我的工作' : role === 'viewer' ? '品牌概览' : '工作台';
const creatorHome = role => role === 'member' ? '团队协作' : '工作台';

test('both portals expose the same six top-level modules with the role home first',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    const nav=workspaceNavigation({...owner,kind,role});
    assert.equal(nav.main.length,6);
    assert.equal(nav.main[0].label,kind==='client'?brandHome(role):creatorHome(role));
    assert.deepEqual(nav.main.slice(1).map(group=>group.label),MODULES);
    assert.equal(nav.management,undefined,'管理 is a top-level module, not a side channel');
    // Module hrefs are unique so the rail reads as one ordered set of large destinations.
    const hrefs=nav.main.map(group=>group.href);
    assert.equal(new Set(hrefs).size,hrefs.length);
  }
});

test('brand modules group every business destination under 聊天 / 市场 / 合作 / 资料 / 管理',()=>{
  const nav=workspaceNavigation(owner);
  const byId=Object.fromEntries(nav.main.map(group=>[group.id,group]));
  assert.deepEqual(nav.main.map(group=>group.id),['home','chat','market','cooperation','data','management']);
  assert.deepEqual(byId.home.items.map(item=>item.label),['工作台','通知与待办']);
  assert.deepEqual(byId.chat.items,[{label:'站内会话',href:'/app/brand-a/messages'}]);
  assert.equal(byId.chat.href,'/app/brand-a/messages');
  assert.deepEqual(byId.market.items,[{label:'供需中心',href:'/app/brand-a/marketplace'}]);
  assert.equal(byId.market.href,'/app/brand-a/marketplace');
  assert.equal(byId.cooperation.href,'/app/brand-a/projects');
  assert.deepEqual(byId.cooperation.items.map(item=>item.label),['内容计划','需求简报','合作项目','合作邀请','合作方','总体项目','资源排期']);
  assert.deepEqual(byId.cooperation.items.map(item=>item.href),[
    '/app/brand-a/plans','/app/brand-a/briefs','/app/brand-a/projects','/app/brand-a/cooperations/list',
    '/app/brand-a/partners','/app/brand-a/engagements','/app/brand-a/resources',
  ]);
  assert.equal(byId.data.href,'/app/brand-a/catalog');
  assert.deepEqual(byId.data.items.map(item=>item.label),['品牌与商品','资料库','成果资产']);
  assert.deepEqual(byId.data.items.map(item=>item.href),['/app/brand-a/catalog','/app/brand-a/assets','/app/brand-a/library']);
  assert.equal(byId.management.href,'/app/brand-a/settings');
  assert.deepEqual(byId.management.items.map(item=>item.label),['基本设置','成员与邀请','预算与收支','经营统计','操作记录']);
});

test('creator modules expose cooperation, profile data and shared management without brand catalog',()=>{
  const nav=workspaceNavigation({...owner,kind:'creator'});
  const byId=Object.fromEntries(nav.main.map(group=>[group.id,group]));
  assert.deepEqual(nav.main.map(group=>group.id),['home','chat','market','cooperation','data','management']);
  assert.deepEqual(byId.home.items.map(item=>item.label),['工作台','通知与待办']);
  assert.deepEqual(byId.chat.items,[{label:'站内会话',href:'/app/brand-a/messages'}]);
  assert.deepEqual(byId.market.items,[{label:'作品与服务',href:'/app/brand-a/marketplace'}]);
  assert.equal(byId.cooperation.href,'/app/brand-a/projects');
  assert.deepEqual(byId.cooperation.items.map(item=>item.label),['我的项目','合作邀请','资源排期']);
  assert.deepEqual(byId.cooperation.items.map(item=>item.href),['/app/brand-a/projects','/app/brand-a/cooperations/list','/app/brand-a/resources']);
  assert.equal(byId.data.href,'/app/brand-a/profile');
  assert.deepEqual(byId.data.items.map(item=>item.label),['创作者档案','成果资产']);
  assert.deepEqual(byId.data.items.map(item=>item.href),['/app/brand-a/profile','/app/brand-a/library']);
  assert.equal(activeNavigationGroup(nav,'/app/brand-a/catalog'),undefined,'brand catalog never crosses into creator navigation');
});

test('each workspace page resolves to exactly one top-level module and one item',()=>{
  const cases=[
    ['/app/brand-a/overview','home','工作台'],['/app/brand-a/notifications','home','通知与待办'],
    ['/app/brand-a/messages','chat','站内会话'],['/app/brand-a/messages?conversation=x','chat','站内会话'],
    ['/app/brand-a/marketplace','market','供需中心'],['/app/brand-a/marketplace?tab=demands','market','供需中心'],
    ['/app/brand-a/plans','cooperation','内容计划'],['/app/brand-a/briefs/brief-id','cooperation','需求简报'],
    ['/app/brand-a/projects/project-id','cooperation','合作项目'],['/app/brand-a/cooperations/list','cooperation','合作邀请'],
    ['/app/brand-a/cooperations/44444444-4444-4444-8444-444444444444','cooperation','合作邀请'],
    ['/app/brand-a/partners','cooperation','合作方'],['/app/brand-a/engagements/eng-id','cooperation','总体项目'],['/app/brand-a/resources','cooperation','资源排期'],
    ['/app/brand-a/catalog','data','品牌与商品'],['/app/brand-a/assets','data','资料库'],['/app/brand-a/library','data','成果资产'],
    ['/app/brand-a/settings','management','基本设置'],['/app/brand-a/members','management','成员与邀请'],
    ['/app/brand-a/finance','management','预算与收支'],['/app/brand-a/reports','management','经营统计'],['/app/brand-a/audit','management','操作记录'],
  ];
  const nav=workspaceNavigation(owner);
  for(const [pathname,group,label] of cases){
    assert.equal(activeNavigationGroup(nav,pathname.split('?')[0])?.id,group,pathname);
    assert.equal(navigationItem(nav,pathname.split('?')[0])?.label,label,pathname);
  }
  assert.equal(activeNavigationGroup(nav,'/app/brand-b/projects'),undefined);
  assert.equal(activeNavigationGroup(nav,'/app/brand-a/projects-extra'),undefined);
  assert.equal(navigationItem(nav,'/app/other/messages'),undefined);
});

test('creator deep links resolve to the matching module without losing the destination',()=>{
  const nav=workspaceNavigation({...owner,kind:'creator'});
  assert.equal(activeNavigationGroup(nav,'/app/brand-a/projects/p')?.id,'cooperation');
  assert.equal(navigationItem(nav,'/app/brand-a/projects/p')?.label,'我的项目');
  assert.equal(activeNavigationGroup(nav,'/app/brand-a/cooperations/44444444-4444-4444-8444-444444444444')?.id,'cooperation');
  assert.equal(navigationItem(nav,'/app/brand-a/cooperations/44444444-4444-4444-8444-444444444444')?.label,'合作邀请');
  assert.equal(activeNavigationGroup(nav,'/app/brand-a/library')?.id,'data');
  assert.equal(navigationItem(nav,'/app/brand-a/library')?.label,'成果资产');
  assert.equal(activeNavigationGroup(nav,'/app/brand-a/profile')?.id,'data');
  assert.equal(activeNavigationGroup(nav,'/app/brand-a/marketplace')?.id,'market');
  assert.equal(navigationItem(nav,'/app/brand-a/catalog'),undefined);
});

test('role homes are preserved in the first module and manager-only items stay inside 管理',()=>{
  for (const role of ['owner','admin','member','viewer']) {
    const brand=workspaceNavigation({...owner,role});
    const creator=workspaceNavigation({...owner,kind:'creator',role});
    const manager=['owner','admin'].includes(role);
    assert.equal(brand.main[0].label,brandHome(role));
    assert.equal(brand.main[0].href,`/app/brand-a/${role==='member'?'work':'overview'}`);
    assert.equal(creator.main[0].label,creatorHome(role));
    assert.equal(creator.main[0].href,`/app/brand-a/${role==='member'?'work':'overview'}`);
    for (const nav of [brand,creator]) {
      const management=nav.main.find(group=>group.id==='management');
      assert.deepEqual(management.items.map(item=>item.href),[
        '/app/brand-a/settings','/app/brand-a/members',
        ...(manager?['/app/brand-a/finance','/app/brand-a/reports','/app/brand-a/audit']:[]),
      ]);
      assert.equal(!!navigationItem(nav,'/app/brand-a/finance'),manager);
      assert.equal(!!navigationItem(nav,'/app/brand-a/reports'),manager);
      assert.equal(!!navigationItem(nav,'/app/brand-a/audit'),manager);
      // Ordinary roles still reach the two management pages that concern them.
      assert.equal(navigationItem(nav,'/app/brand-a/settings')?.label,'基本设置');
      assert.equal(navigationItem(nav,'/app/brand-a/members')?.label,'成员与邀请');
    }
  }
});

test('accessory destinations never add a primary module and stay in their home module',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    const nav=workspaceNavigation({...owner,kind,role});
    assert.equal(navigationItem(nav,'/app/brand-a/notifications')?.label,'通知与待办');
    assert.equal(activeNavigationGroup(nav,'/app/brand-a/notifications')?.id,'home');
    assert.equal(navigationItem(nav,'/app/brand-a/messages')?.label,'站内会话');
    assert.equal(activeNavigationGroup(nav,'/app/brand-a/messages')?.id,'chat');
    assert.equal(navigationItem(nav,'/app/brand-a/library')?.label,'成果资产');
    assert.equal(activeNavigationGroup(nav,'/app/brand-a/library')?.id,'data');
    assert.equal(nav.main.length,6);
  }
});

test('personal routes keep the two personal entries and no workspace modules',()=>{
  const nav=workspaceNavigation(undefined);
  assert.deepEqual(nav.main.map(group=>group.label),['工作区','账户设置']);
  assert.equal(nav.management,undefined);
  assert.equal(activeNavigationGroup(nav,'/workspaces')?.id,'workspaces');
  assert.equal(activeNavigationGroup(nav,'/account')?.id,'account');
});
