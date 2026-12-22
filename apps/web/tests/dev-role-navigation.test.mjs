import test from 'node:test';

test('reporting debug routes preserve same-scope manager filters but never grant ordinary roles reporting access',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    const path='/app/brand-a/reports',query='?category=finance';
    assert.equal(devRoleDestination('brand-a',role,path,query,kind),['owner','admin'].includes(role)?path+query:`/app/brand-a/${role==='member'?'work':'overview'}`);
  }
});
import assert from 'node:assert/strict';
import {devRoleDestination} from '../src/lib/dev-role-navigation.ts';

const id='e45c2e03-643a-4ed8-89df-fc7b7fa944a5';
const base=`/app/${id}`;

test('inbox debug role switches keep only same-workspace filters without promising event access',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    assert.equal(devRoleDestination(id,role,`${base}/notifications`,'?tab=todos',kind),`${base}/notifications?tab=todos`);
    assert.notEqual(devRoleDestination(id,role,'/app/other/notifications','?as_of=old',kind),`${base}/notifications?as_of=old`);
  }
});

test('messaging debug switches preserve own-team source context without granting thread access',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    assert.equal(devRoleDestination(id,role,`${base}/messages`,'?conversation=c',kind),`${base}/messages?conversation=c`);
    assert.notEqual(devRoleDestination(id,role,'/app/other/messages','?conversation=c',kind),`${base}/messages?conversation=c`);
  }
});

test('library debug switching retains the exact own-workspace context for all roles',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    assert.equal(devRoleDestination(id,role,`${base}/library`,'?target_kind=project&target_id=p',kind),`${base}/library?target_kind=project&target_id=p`);
    assert.notEqual(devRoleDestination(id,role,'/app/other/library','?target_id=p',kind),`${base}/library?target_id=p`);
  }
});

test('finance debug switching retains manager access only',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    assert.equal(devRoleDestination(id,role,`${base}/finance`,'?project_id=p',kind),['owner','admin'].includes(role)?`${base}/finance?project_id=p`:`${base}/${role==='member'?'work':'overview'}`);
  }
});
test('debug role switches preserve shared business routes and their filters',()=>{
  for(const role of ['owner','admin','member','viewer']) {
    assert.equal(devRoleDestination(id,role,`${base}/assets`,'?type=image'),`${base}/assets?type=image`);
    assert.equal(devRoleDestination(id,role,`${base}/projects/abc-123`,'?task=task-1'),`${base}/projects/abc-123?task=task-1`);
    assert.equal(devRoleDestination(id,role,`${base}/cooperations/list`),`${base}/cooperations/list`);
    assert.equal(devRoleDestination(id,role,`${base}/cooperations/abc-123`),`${base}/cooperations/abc-123`);
  }
});
test('role homes and manager-only audit resolve to an accessible role destination',()=>{
  for(const kind of ['client','creator']) for(const role of ['owner','admin','member','viewer']) {
    const home=`${base}/${role==='member'?'work':'overview'}`;
    assert.equal(devRoleDestination(id,role,`${base}/work`,'',kind),home);
    assert.equal(devRoleDestination(id,role,`${base}/overview`,'',kind),home);
    assert.equal(devRoleDestination(id,role,`${base}/audit`,'',kind),['owner','admin'].includes(role)?`${base}/audit`:home);
  }
});
test('foreign, unknown, encoded or external paths cannot be used as debug redirects',()=>{
  for(const path of ['/app/other/assets','https://evil.example','//evil.example','/dev/roles',`${base}/assets/../../audit`,`${base}/%61udit`,`${base}/unknown`,`${base}/projects/abc/../../audit`]) {
    assert.equal(devRoleDestination(id,'member',path),`${base}/work`);
  }
});

test('creator debug switching retains its own profile but brand switching never uses a creator profile route',()=>{
  assert.equal(devRoleDestination(id,'admin',`${base}/profile`,'','creator'),`${base}/profile`);
  assert.equal(devRoleDestination(id,'admin',`${base}/profile`),`${base}/overview`);
  assert.equal(devRoleDestination(id,'member',`${base}/projects/abc-123`,'?task=t','creator'),`${base}/projects/abc-123?task=t`);
});

test('both sides retain the exact bilateral changes page when switching debug roles',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']) {
    assert.equal(devRoleDestination(id,role,`${base}/cooperations/abc-123/changes`,'?offset=24',kind),`${base}/cooperations/abc-123/changes?offset=24`);
    assert.equal(devRoleDestination(id,role,`${base}/cooperations/abc-123/changes/../../audit`,'',kind),`${base}/${role==='member'?'work':'overview'}`);
  }
});

test('debug roles preserve the project creative route without broadening the route allowlist',()=>{
  for(const kind of ['client','creator'])for(const role of ['owner','admin','member','viewer']){
    const route=`${base}/projects/abc-123/creative`;
    assert.equal(devRoleDestination(id,role,route,'?revision=2',kind),`${route}?revision=2`);
    assert.equal(devRoleDestination(id,role,`${route}/extra`,'',kind),`${base}/${role==='member'?'work':'overview'}`);
  }
});

test('only creator debug pages preserve the exact task detail-page editor route',()=>{
  const route=`${base}/projects/p-123/pages/t-456`;
  for(const role of ['owner','admin','member','viewer']){
    assert.equal(devRoleDestination(id,role,route,'?version=2','creator'),`${route}?version=2`);
    assert.equal(devRoleDestination(id,role,route,'','client'),`${base}/${role==='member'?'work':'overview'}`);
    assert.equal(devRoleDestination(id,role,`${route}/extra`,'','creator'),`${base}/${role==='member'?'work':'overview'}`);
  }
});
