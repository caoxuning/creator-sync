import test from 'node:test';
import assert from 'node:assert/strict';
import { loginDestination, rememberWorkspace, lastWorkspace, workspaceHome, workspaceSwitchDestination } from '../src/lib/workspace-entry.ts';

const a = {id:'11111111-1111-4111-8111-111111111111',kind:'client',role:'owner'};
const b = {id:'22222222-2222-4222-8222-222222222222',kind:'client',role:'owner'};
const creator = {id:'33333333-3333-4333-8333-333333333333',kind:'creator',role:'owner'};
const store = () => { const values = new Map(); return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)}; };

test('only an actual platform capability changes default login; authorized business links still win',()=>{
  assert.equal(loginDestination([],null,null,true),'/platform/users');
  assert.equal(loginDestination([a],null,a.id,true),'/platform/users');
  assert.equal(loginDestination([a],`/app/${a.id}/reports`,null,true),`/app/${a.id}/reports`);
  assert.equal(loginDestination([],'/platform/users',null,true),'/platform/users');
  assert.equal(loginDestination([],'/platform',null,true),'/platform/users');
  assert.equal(loginDestination([],'/platform/content',null,true),'/platform/content');
  assert.equal(loginDestination([a],'/platform/content',null,false),`/app/${a.id}/overview`);
  assert.equal(loginDestination([a],'/platform/users',null,false),`/app/${a.id}/overview`);
  assert.equal(loginDestination([a],'/platform/users',null,'true'),`/app/${a.id}/overview`);
  assert.equal(loginDestination([],'/platform/users/extra',null,true),'/platform/users');
  assert.equal(loginDestination([],'https://evil.test/platform/users',null,false),'/workspaces');
  assert.equal(loginDestination([a],'/platform/%75sers',null,false),`/app/${a.id}/overview`);
});

test('single workspace opens its available home; no workspaces and first-time multi-space use selection', () => {
  assert.equal(loginDestination([a]), `/app/${a.id}/overview`);
  assert.equal(loginDestination([creator]), `/app/${creator.id}/overview`);
  assert.equal(loginDestination([]), '/workspaces');
  assert.equal(loginDestination([a,b]), '/workspaces');
});
test('last-workspace preference never grants membership and is isolated by account', () => {
  const storage = store();
  rememberWorkspace(storage,'alice',b.id);
  assert.equal(lastWorkspace(storage,'alice'),b.id);
  assert.equal(lastWorkspace(storage,'bob'),null);
  assert.equal(loginDestination([a,b],null,lastWorkspace(storage,'alice')),`/app/${b.id}/overview`);
  assert.equal(loginDestination([a,b],null,creator.id),'/workspaces');
  assert.equal(loginDestination([a],null,b.id),`/app/${a.id}/overview`);
});
test('authorized deep links override preference and preserve task/query/hash context', () => {
  const next = `/app/${a.id}/projects/44444444-4444-4444-8444-444444444444?task=55555555-5555-4555-8555-555555555555#bw-project-tasks`;
  assert.equal(loginDestination([a,b],next,b.id),next);
});
test('external, malformed, inaccessible and auth-loop next destinations are discarded', () => {
  for (const next of ['https://evil.example/app/'+a.id+'/overview','//evil.example','javascript:alert(1)','/login','/register',`/app/${b.id}/overview`,`/app/${a.id}/unknown`, '/app/../login']) {
    assert.equal(loginDestination([a],next),`/app/${a.id}/overview`);
  }
  assert.equal(loginDestination([creator],`/app/${creator.id}/projects`),`/app/${creator.id}/projects`);
});
test('disabled or missing preference storage does not break login selection', () => {
  const denied = {getItem(){throw Error('denied');},setItem(){throw Error('denied');}};
  assert.doesNotThrow(()=>rememberWorkspace(denied,'alice',a.id));
  assert.equal(lastWorkspace(denied,'alice'),null);
  assert.equal(lastWorkspace(null,'alice'),null);
});

test('brand member defaults to personal work while viewer and managers use their overview', () => {
  assert.equal(loginDestination([{...a,role:'member'}]),`/app/${a.id}/work`);
  assert.equal(loginDestination([{...a,role:'viewer'}]),`/app/${a.id}/overview`);
  assert.equal(loginDestination([{...a,role:'admin'}]),`/app/${a.id}/overview`);
  assert.equal(loginDestination([{...a,role:'member'}],`/app/${a.id}/audit`),`/app/${a.id}/work`);
});

test('creator role homes expose authorized production pages without brand catalog access', () => {
  for (const role of ['owner','admin','member','viewer']) {
    const space = {...creator,role};
    const home = `/app/${creator.id}/${role==='member'?'work':'overview'}`;
    assert.equal(workspaceHome(space), home);
    for (const section of ['catalog','briefs','assets','partners','plans']) {
      assert.equal(loginDestination([space],`/app/${creator.id}/${section}`), home);
    }
    assert.equal(loginDestination([space],`/app/${creator.id}/audit`), ['owner','admin'].includes(role) ? `/app/${creator.id}/audit` : home);
    for (const section of ['profile','members','settings','projects','projects/44444444-4444-4444-8444-444444444444','cooperations/list','cooperations/44444444-4444-4444-8444-444444444444']) {
      const next = `/app/${creator.id}/${section}?from=overview`;
      assert.equal(loginDestination([space],next), next);
    }
    for (const section of ['cooperations/not-an-id','cooperations/list/extra','profile/extra']) {
      assert.equal(loginDestination([space],`/app/${creator.id}/${section}`),home);
    }
  }
});

test('brand cooperation list and canonical detail are valid deep links', () => {
  for (const section of ['cooperations/list','cooperations/44444444-4444-4444-8444-444444444444']) {
    const next = `/app/${a.id}/${section}`;
    assert.equal(loginDestination([a],next),next);
  }
});

test('both sides return to the exact authorized bilateral change page after login',()=>{
  for(const space of [a,creator]) {
    const next=`/app/${space.id}/cooperations/44444444-4444-4444-8444-444444444444/changes?offset=24`;
    assert.equal(loginDestination([space],next),next);
    for(const invalid of ['list/changes','44444444-4444-4444-8444-444444444444/changes/extra'])assert.equal(loginDestination([space],`/app/${space.id}/cooperations/${invalid}`),workspaceHome(space));
  }
});

test('workspace switching drops resource ids and never routes creators to brand catalog or production', () => {
  for (const role of ['owner','admin','member','viewer']) {
    const space = {...creator,role};
    const home = workspaceHome(space);
    for (const section of ['catalog','briefs/old','projects/old','assets','partners','plans','overview','work']) {
      assert.equal(workspaceSwitchDestination(space,`/app/${a.id}/${section}`),home);
    }
    assert.equal(workspaceSwitchDestination(space,`/app/${a.id}/audit`), ['owner','admin'].includes(role) ? `/app/${creator.id}/audit` : home);
    assert.equal(workspaceSwitchDestination(space,`/app/${a.id}/cooperations/old?offset=24`),`/app/${creator.id}/cooperations/list`);
    assert.equal(workspaceSwitchDestination(space,`/app/${a.id}/members`),`/app/${creator.id}/members`);
    assert.equal(workspaceSwitchDestination(space,`/app/${a.id}/settings`),`/app/${creator.id}/settings`);
    assert.equal(workspaceSwitchDestination(space,`/app/${a.id}/profile`),`/app/${creator.id}/profile`);
    assert.equal(workspaceSwitchDestination({...a,role},`/app/${creator.id}/profile`),workspaceHome({...a,role}));
  }
  assert.equal(workspaceSwitchDestination(b,`/app/${a.id}/projects/old`),`/app/${b.id}/projects`);
});

test('both sides restore only the exact project creative page after login',()=>{
  for(const space of [a,creator]){
    const next=`/app/${space.id}/projects/44444444-4444-4444-8444-444444444444/creative?revision=2#shots`;
    assert.equal(loginDestination([space],next),next);
    for(const suffix of ['creative/extra','unknown','creative/../../audit'])assert.equal(loginDestination([space],`/app/${space.id}/projects/44444444-4444-4444-8444-444444444444/${suffix}`),workspaceHome(space));
  }
});

test('only creator workspaces restore the exact task-bound detail-page editor',()=>{
  const tail='projects/44444444-4444-4444-8444-444444444444/pages/55555555-5555-4555-8555-555555555555';
  const next=`/app/${creator.id}/${tail}?version=2`;
  assert.equal(loginDestination([creator],next),next);
  assert.equal(loginDestination([a],`/app/${a.id}/${tail}`),workspaceHome(a));
  for(const suffix of ['/extra','/../../audit'])assert.equal(loginDestination([creator],next.split('?')[0]+suffix),workspaceHome(creator));
});

test('authorized resource calendars restore filters but workspace switching drops old resource targets',()=>{
  for(const space of [a,creator]){
    const next=`/app/${space.id}/resources?project_id=44444444-4444-4444-8444-444444444444#schedule`;
    assert.equal(loginDestination([space],next),next);
    assert.equal(loginDestination([space],`/app/${space.id}/resources/unknown`),workspaceHome(space));
    assert.equal(workspaceSwitchDestination(space,'/app/other/resources?project_id=old'),`/app/${space.id}/resources`);
  }
});

test('finance entry is manager-only on both sides and drops project context when switching',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    const space={...a,kind,role},allowed=['owner','admin'].includes(role),next=`/app/${a.id}/finance?project_id=old`;
    assert.equal(loginDestination([space],next),allowed?next:workspaceHome(space));
    assert.equal(loginDestination([space],`/app/${a.id}/finance/extra`),workspaceHome(space));
    assert.equal(workspaceSwitchDestination(space,'/app/other/finance?project_id=old'),allowed?`/app/${a.id}/finance`:workspaceHome(space));
  }
});

test('accepted library restores authorized target context and drops it on workspace switch',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    const space={...a,kind,role},next=`/app/${a.id}/library?target_kind=project&target_id=old`;
    assert.equal(loginDestination([space],next),next);
    assert.equal(loginDestination([space],`/app/${a.id}/library/extra`),workspaceHome(space));
    assert.equal(workspaceSwitchDestination(space,'/app/other/library?target_kind=project&target_id=old'),`/app/${a.id}/library`);
  }
});

test('messages preserve only exact authorized deep links and never carry a conversation across workspaces',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    const space={...a,kind,role},next=`/app/${a.id}/messages?conversation=old`;
    assert.equal(loginDestination([space],next),next);
    assert.equal(loginDestination([space],`/app/${a.id}/messages/extra`),workspaceHome(space));
    assert.equal(workspaceSwitchDestination(space,'/app/other/messages?source_kind=cooperation&source_id=old'),`/app/${a.id}/messages`);
  }
});

test('inbox login retains only the own-workspace route and switching discards stale snapshot filters',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    const space={...a,kind,role},next=`/app/${a.id}/notifications?tab=todos&category=task`;
    assert.equal(loginDestination([space],next),next);
    assert.equal(loginDestination([space],`/app/${a.id}/notifications/extra`),workspaceHome(space));
    assert.equal(workspaceSwitchDestination(space,'/app/other/notifications?as_of=old&category=delivery'),`/app/${a.id}/notifications`);
  }
});

test('complaint entry keeps personal route and gates the platform portal by current capability',()=>{
  assert.equal(loginDestination([], '/complaints'), '/complaints');
  assert.equal(loginDestination([], '/platform/complaints', null, true), '/platform/complaints');
  assert.equal(loginDestination([], '/platform/complaints', null, false), '/workspaces');
  assert.equal(loginDestination([], '//other.test/complaints'), '/workspaces');
  assert.equal(loginDestination([], '/complaints/arbitrary'), '/workspaces');
});

test('operations entry requires current platform capability and rejects nested routes',()=>{
  assert.equal(loginDestination([], '/platform/operations', null, true), '/platform/operations');
  assert.equal(loginDestination([], '/platform/operations', null, false), '/workspaces');
  assert.equal(loginDestination([], '/platform/operations/arbitrary', null, true), '/platform/users');
});

test('reports restore only a current manager route and workspace switching drops old reporting dates',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    const space={...a,kind,role},next=`/app/${a.id}/reports?start_date=2026-11-01&end_date=2026-11-04`,allowed=['owner','admin'].includes(role);
    assert.equal(loginDestination([space],next),allowed?next:workspaceHome(space));
    assert.equal(loginDestination([space],`/app/${a.id}/reports/extra`),workspaceHome(space));
    assert.equal(workspaceSwitchDestination(space,'/app/old/reports?category=finance&start_date=old'),allowed?`/app/${a.id}/reports`:workspaceHome(space));
  }
});
