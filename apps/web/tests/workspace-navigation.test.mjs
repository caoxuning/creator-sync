import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceNavigation, activeNavigationGroup, navigationItem} from '../src/lib/workspace-navigation.ts';

const owner = {id:'brand-a',kind:'client',role:'owner'};

test('reporting belongs to manager administration on both sides without adding primary groups',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    const nav=workspaceNavigation({...owner,kind,role}),href='/app/brand-a/reports',allowed=['owner','admin'].includes(role);
    assert.equal(nav.main.length,kind==='client'?5:4);assert.equal(!!navigationItem(nav,href),allowed);
    if(allowed){assert.equal(navigationItem(nav,href).label,'经营统计');assert.equal(activeNavigationGroup(nav,href).id,'management');}
  }
});
test('brand navigation groups the existing destinations into five business entries and separate management', () => {
  const nav = workspaceNavigation(owner);
  assert.deepEqual(nav.main.map(group=>group.label), ['工作台','计划与需求','合作管理','品牌与商品','资料库']);
  assert.deepEqual(nav.main[1].items.map(item=>item.label), ['内容计划','需求简报']);
  assert.deepEqual(nav.main[2].items.map(item=>item.label), ['总体项目','供需中心','合作项目','合作邀请','合作方','资源排期']);
  assert.equal(nav.management.label, '工作区管理');
  assert.deepEqual(nav.management.items.map(item=>item.label), ['基本设置','成员与邀请','预算与收支','经营统计','操作记录']);
  assert.equal(nav.main[2].href, '/app/brand-a/projects');
});

test('private resource scheduling stays in the existing project group on both sides',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    const nav=workspaceNavigation({...owner,kind,role}),item=navigationItem(nav,'/app/brand-a/resources');
    assert.equal(item?.label,'资源排期');
    assert.equal(activeNavigationGroup(nav,'/app/brand-a/resources')?.id,kind==='client'?'cooperation':'projects');
    assert.equal(nav.main.length,kind==='client'?5:4);
    assert.equal(activeNavigationGroup(nav,'/app/other/resources'),undefined);
  }
});
test('deep links highlight the owning group without losing the actual destination', () => {
  const nav = workspaceNavigation(owner);
  assert.equal(activeNavigationGroup(nav, '/app/brand-a/projects/project-id').id, 'cooperation');
  assert.equal(navigationItem(nav, '/app/brand-a/projects/project-id').label, '合作项目');
  assert.equal(activeNavigationGroup(nav, '/app/brand-a/briefs/brief-id').id, 'planning');
  assert.equal(activeNavigationGroup(nav, '/app/brand-b/projects'), undefined);
  assert.equal(activeNavigationGroup(nav, '/app/brand-a/projects-extra'), undefined);
});
test('grouping preserves role homes and does not expose manager-only audit', () => {
  for (const role of ['owner','admin','member','viewer']) {
    const nav = workspaceNavigation({...owner,role});
    assert.equal(nav.main.length,5);
    assert.equal(nav.main[0].href, `/app/brand-a/${role==='member'?'work':'overview'}`);
    assert.equal(nav.management.items.some(item=>item.href.endsWith('/audit')), ['owner','admin'].includes(role));
    assert.equal(nav.management.items.some(item=>item.href.endsWith('/members')), true);
  }
});
test('creator navigation exposes creator production without brand catalog and retains cooperation and management', () => {
  for (const role of ['owner','admin','member','viewer']) {
    const nav = workspaceNavigation({...owner,kind:'creator',role});
    assert.deepEqual(nav.main.map(group=>group.href), [`/app/brand-a/${role==='member'?'work':'overview'}`,'/app/brand-a/projects','/app/brand-a/cooperations/list','/app/brand-a/profile']);
    assert.deepEqual(nav.management.items.map(item=>item.href), ['/app/brand-a/settings','/app/brand-a/members',...(['owner','admin'].includes(role)?['/app/brand-a/finance','/app/brand-a/reports','/app/brand-a/audit']:[])]);
    assert.equal(activeNavigationGroup(nav,'/app/brand-a/cooperations/44444444-4444-4444-8444-444444444444')?.id,'cooperation');
    assert.equal(navigationItem(nav,'/app/brand-a/cooperations/44444444-4444-4444-8444-444444444444')?.label,'合作邀请');
    assert.equal(activeNavigationGroup(nav,'/app/brand-a/catalog'),undefined);
  }
});

test('finance remains manager-only and never adds a primary navigation group',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    const nav=workspaceNavigation({...owner,kind,role});
    assert.equal(!!navigationItem(nav,'/app/brand-a/finance'),['owner','admin'].includes(role));
    assert.equal(nav.main.length,kind==='client'?5:4);
  }
});

test('accepted library stays in the existing data or project group for every team role',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    const nav=workspaceNavigation({...owner,kind,role});
    assert.equal(navigationItem(nav,'/app/brand-a/library')?.label,'成果资产');
    assert.equal(activeNavigationGroup(nav,'/app/brand-a/library')?.id,kind==='client'?'assets':'projects');
    assert.equal(nav.main.length,kind==='client'?5:4);
    assert.equal(navigationItem(nav,'/app/other/library'),undefined);
  }
});

test('messaging stays under the existing home group for all team roles',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    const nav=workspaceNavigation({...owner,kind,role});
    assert.equal(navigationItem(nav,'/app/brand-a/messages')?.label,'站内会话');
    assert.equal(activeNavigationGroup(nav,'/app/brand-a/messages')?.id,'home');
    assert.equal(nav.main.length,kind==='client'?5:4);
    assert.equal(navigationItem(nav,'/app/other/messages'),undefined);
  }
});

test('actionable inbox remains a home-group destination for every team role',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    const nav=workspaceNavigation({...owner,kind,role});
    assert.equal(navigationItem(nav,'/app/brand-a/notifications')?.label,'通知与待办');
    assert.equal(activeNavigationGroup(nav,'/app/brand-a/notifications')?.id,'home');
    assert.equal(nav.main.length,kind==='client'?5:4);
    assert.equal(navigationItem(nav,'/app/other/notifications'),undefined);
  }
});
