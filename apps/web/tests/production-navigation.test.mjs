import test from 'node:test';
import assert from 'node:assert/strict';
import {productionNavigationTarget} from '../src/lib/production-navigation.ts';

test('unsaved production guards same-origin page changes but not anchors or new-tab previews',()=>{
  const here='http://127.0.0.1:9001/app/ws/projects/p?task=t';
  assert.equal(productionNavigationTarget(here,'/app/ws/projects'),'/app/ws/projects');
  assert.equal(productionNavigationTarget(here,'/app/ws/cooperations/c'),'/app/ws/cooperations/c');
  assert.equal(productionNavigationTarget(here,'#production-sources'),null);
  assert.equal(productionNavigationTarget(here,here+'#production-tasks'),null);
  assert.equal(productionNavigationTarget(here,'/api/v1/image','_blank'),null);
  assert.equal(productionNavigationTarget(here,'https://example.com'),null);
  assert.equal(productionNavigationTarget(here,'javascript:alert(1)'),null);
});
