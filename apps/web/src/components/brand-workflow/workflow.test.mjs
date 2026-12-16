import test from 'node:test';
import assert from 'node:assert/strict';
import * as domain from '../../lib/brand-workflow.ts';

test('CNY form values retain exact cents and reject excess precision and negative budgets', () => {
  assert.equal(typeof domain.moneyMinor, 'function');
  assert.equal(domain.moneyMinor('12.01'), 1201);
  assert.equal(domain.moneyMinor('0'), 0);
  assert.equal(domain.moneyMinor('-0.01', true), -1);
  for (const value of ['1.001', '-1', 'Infinity', '', '1000000.01']) {
    assert.throws(() => domain.moneyMinor(value));
  }
});

test('only editable task states allow new immutable submissions', () => {
  assert.equal(typeof domain.taskEditable, 'function');
  for (const status of ['todo', 'in_progress', 'changes_requested']) assert.equal(domain.taskEditable(status), true);
  for (const status of ['submitted', 'accepted', 'cancelled']) assert.equal(domain.taskEditable(status), false);
});

test('project archive gate requires acceptance, completed tasks and no pending scope change', () => {
  const project = {delivery_baseline_established:true,archive_blockers:[]};
  assert.equal(typeof domain.canArchiveProject, 'function');
  assert.equal(domain.canArchiveProject([], []), false);
  assert.equal(domain.canArchiveProject([{ status: 'accepted' }, { status: 'cancelled' }], [], project), true);
  assert.equal(domain.canArchiveProject([{ status: 'accepted' }, { status: 'submitted' }], []), false);
  assert.equal(domain.canArchiveProject([{ status: 'accepted' }], [{ status: 'pending' }]), false);
});
