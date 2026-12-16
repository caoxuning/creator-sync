import test from 'node:test';
import assert from 'node:assert/strict';
import {createExecutionReadGuard} from '../src/components/project-execution/domain.ts';

function guardWithFailureCheck() {
  const guard = createExecutionReadGuard();
  assert.equal(typeof guard.isCurrent, 'function', 'Execution read guard must expose isCurrent(ticket) for failure handlers');
  return guard;
}

test('only the latest execution read ticket may publish a GET failure', () => {
  const guard = guardWithFailureCheck();
  const old = guard.begin(10);
  assert.equal(guard.isCurrent(old), true);
  const current = guard.begin(10);
  assert.equal(guard.isCurrent(old), false);
  assert.equal(guard.isCurrent(current), true);
});

test('invalidating execution reads also invalidates pending failures before another read starts', () => {
  const guard = guardWithFailureCheck();
  const ticket = guard.begin(10);
  guard.invalidate();
  assert.equal(guard.isCurrent(ticket), false);
  const replacement = guard.begin(11);
  assert.equal(guard.isCurrent(ticket), false);
  assert.equal(guard.isCurrent(replacement), true);
});

test('checking a stale failure neither changes the version floor nor invalidates the current ticket', () => {
  const guard = guardWithFailureCheck();
  const old = guard.begin(10);
  const current = guard.begin(11);
  assert.equal(guard.isCurrent(old), false);
  assert.equal(guard.accept(current, 11, 11), true);
  assert.equal(guard.isCurrent(current), true);
  assert.equal(guard.accept(old, 99, 11), false);
  assert.equal(guard.isCurrent(current), true);
});

test('a late failed execution GET cannot replace a newer successful read with its error', async () => {
  const guard = guardWithFailureCheck();
  const old = guard.begin(10);
  const current = guard.begin(10);
  let visibleError;
  const staleFailure = Promise.reject(new Error('Obsolete execution GET failed')).catch(error => {
    if (guard.isCurrent(old)) visibleError = error.message;
  });
  assert.equal(guard.accept(current, 11, 10), true);
  await staleFailure;
  assert.equal(visibleError, undefined);
});
