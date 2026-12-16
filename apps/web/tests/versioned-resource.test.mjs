// Actual hook source with an injected React lifecycle and controlled HTTP promises.
// No resource/version algorithm is implemented in this harness; no server is contacted.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setImmediate} from 'node:timers/promises';
import ts from 'typescript';

const resourceSource = readFileSync(new URL('../src/lib/use-resource.ts', import.meta.url), 'utf8');
const workflowSource = readFileSync(new URL('../src/components/brand-workflow/shared.tsx', import.meta.url), 'utf8');

function loadSource(source, dependencies) {
  const compiled = ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText;
  const module = {exports: {}};
  const require = name => {
    assert.ok(Object.hasOwn(dependencies, name), `Unexpected hook dependency: ${name}`);
    return dependencies[name];
  };
  new Function('require', 'module', 'exports', compiled)(require, module, module.exports);
  return module.exports;
}

function exportedFunction(source, name) {
  const file = ts.createSourceFile('shared.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declaration = file.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert.ok(declaration, `Actual source must export ${name}`);
  return declaration.getText(file);
}

function createLifecycle() {
  const slots = [];
  let cursor = 0, dirty = false, mounted = true, hook, args, value;
  let pending = [];
  let writesAfterUnmount = 0;
  const sameDeps = (a, b) => a !== undefined && b !== undefined &&
    a.length === b.length && a.every((entry, index) => Object.is(entry, b[index]));

  function effect(setup, deps) {
    const index = cursor++;
    const previous = slots[index];
    if (!previous || !sameDeps(previous.deps, deps)) {
      const slot = {deps, cleanup: previous?.cleanup};
      slots[index] = slot;
      pending.push({slot, setup});
    }
  }

  const React = {
    useState(initial) {
      const index = cursor++;
      if (!slots[index]) {
        const slot = {state: typeof initial === 'function' ? initial() : initial};
        slot.set = next => {
          if (!mounted) { writesAfterUnmount++; return; }
          const nextValue = typeof next === 'function' ? next(slot.state) : next;
          if (!Object.is(slot.state, nextValue)) { slot.state = nextValue; dirty = true; }
        };
        slots[index] = slot;
      }
      return [slots[index].state, slots[index].set];
    },
    useRef(initial) {
      const index = cursor++;
      if (!slots[index]) slots[index] = {current: initial};
      return slots[index];
    },
    useMemo(factory, deps) {
      const index = cursor++;
      if (!slots[index] || !sameDeps(slots[index].deps, deps)) slots[index] = {deps, value: factory()};
      return slots[index].value;
    },
    useCallback(callback, deps) { return React.useMemo(() => callback, deps); },
    useEffect: effect,
    useLayoutEffect: effect,
  };

  function flush() {
    for (let renders = 0; dirty; renders++) {
      assert.ok(renders < 50, 'Hook did not settle after 50 lifecycle renders');
      dirty = false;
      cursor = 0;
      pending = [];
      value = hook(...args);
      const effects = pending;
      pending = [];
      for (const {slot} of effects) { slot.cleanup?.(); slot.cleanup = undefined; }
      for (const {slot, setup} of effects) slot.cleanup = setup();
    }
    return value;
  }

  return {
    React,
    mount(callback, ...initialArgs) { hook = callback; args = initialArgs; dirty = true; return flush(); },
    render(...nextArgs) { args = nextArgs; dirty = true; return flush(); },
    flush,
    get current() { return value; },
    get writesAfterUnmount() { return writesAfterUnmount; },
    unmount() {
      mounted = false;
      for (const slot of slots) slot.cleanup?.();
    },
  };
}

function resourceHarness(path = '/projects/a', ...versionOption) {
  const lifecycle = createLifecycle();
  const requests = [];
  const api = (requestPath, options = {}) => new Promise((resolve, reject) => {
    // Intentionally settle even after AbortSignal cancellation to exercise the hook's own guards.
    requests.push({path: requestPath, signal: options.signal, resolve, reject});
  });
  const {useResource} = loadSource(resourceSource, {
    react: lifecycle.React,
    './api': {api, errorMessage: error => error.message},
  });
  const initialArgs = versionOption.length === 0 ? [path, true] :
    versionOption[0] === undefined ? [path] : [path, versionOption[0]];
  lifecycle.mount(useResource, ...initialArgs);
  return {
    lifecycle, requests,
    get current() { return lifecycle.current; },
    render: (...args) => lifecycle.render(...args),
    replace(data) { lifecycle.current.replace(data); lifecycle.flush(); },
    reload() { lifecycle.current.reload(); lifecycle.flush(); },
    async resolve(index, data) { requests[index].resolve(data); await setImmediate(); lifecycle.flush(); },
    async reject(index, message) { requests[index].reject(new Error(message)); await setImmediate(); lifecycle.flush(); },
  };
}

test('actual useResource source mounts and settles a normal versioned GET', async () => {
  const h = resourceHarness();
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].path, '/projects/a');
  assert.equal(h.current.loading, true);
  await h.resolve(0, {id: 'a', version: 10});
  assert.deepEqual(h.current.data, {id: 'a', version: 10});
  assert.equal(h.current.loading, false);
  assert.equal(h.current.error, undefined);
});

test('opt-in replace invalidates an in-flight ordinary GET with an older version', async () => {
  const h = resourceHarness();
  h.replace({id: 'a', version: 12, title: 'Write result'});
  await h.resolve(0, {id: 'a', version: 10, title: 'Stale GET'});
  assert.deepEqual(h.current.data, {id: 'a', version: 12, title: 'Write result'});
  assert.equal(h.current.loading, false);
});

test('replace invalidates its entire earlier GET lifecycle, even if the late payload has a higher version', async () => {
  const h = resourceHarness();
  h.replace({id: 'a', version: 12, title: 'Write result'});
  await h.resolve(0, {id: 'a', version: 13, title: 'Invalidated GET'});
  assert.equal(h.current.data.version, 12);
  assert.equal(h.current.data.title, 'Write result');
});

test('an in-flight ordinary GET failure cannot replace a successful execution replace with an error', async () => {
  const h = resourceHarness();
  h.replace({id: 'a', version: 12});
  await h.reject(0, 'Obsolete execution GET failed');
  assert.equal(h.current.error, undefined);
  assert.deepEqual(h.current.data, {id: 'a', version: 12});
  assert.equal(h.current.loading, false);
});

test('opt-in reload GET cannot lower the last accepted version or leave the resource loading', async () => {
  const h = resourceHarness();
  await h.resolve(0, {id: 'a', version: 12});
  h.reload();
  assert.equal(h.requests.length, 2);
  await h.resolve(1, {id: 'a', version: 11});
  assert.deepEqual(h.current.data, {id: 'a', version: 12});
  assert.equal(h.current.loading, false);
  assert.equal(h.current.error, undefined);
});

test('opt-in lower-version replace cannot overwrite a newer accepted resource', async () => {
  const h = resourceHarness();
  await h.resolve(0, {id: 'a', version: 12});
  h.replace({id: 'a', version: 11});
  assert.deepEqual(h.current.data, {id: 'a', version: 12});
});

test('monotonic versions permit an equal-version replacement and a later higher-version GET', async () => {
  const h = resourceHarness();
  await h.resolve(0, {id: 'a', version: 12, title: 'Before'});
  h.replace({id: 'a', version: 12, title: 'Same revision'});
  assert.equal(h.current.data.title, 'Same revision');
  h.reload();
  await h.resolve(1, {id: 'a', version: 13, title: 'New revision'});
  assert.equal(h.current.data.version, 13);
});

test('changing the path resets the version floor for a different resource', async () => {
  const h = resourceHarness();
  await h.resolve(0, {id: 'a', version: 50});
  h.render('/projects/b', true);
  await h.resolve(1, {id: 'b', version: 1});
  assert.deepEqual(h.current.data, {id: 'b', version: 1});
  h.replace({id: 'b', version: 2});
  assert.equal(h.current.data.version, 2);
});

test('a replace callback retained from the previous path cannot erase the new resource', async () => {
  const h = resourceHarness();
  await h.resolve(0, {id: 'a', version: 50});
  const oldReplace = h.current.replace;
  h.render('/projects/b', true);
  await h.resolve(1, {id: 'b', version: 1});
  oldReplace({id: 'a', version: 51});
  h.lifecycle.flush();
  assert.deepEqual(h.current.data, {id: 'b', version: 1});
  assert.equal(h.current.loading, false);
});

test('late successes and failures from an old path cannot leak into a new path', async () => {
  for (const failure of [false, true]) {
    const h = resourceHarness();
    h.render('/projects/b', true);
    await h.resolve(1, {id: 'b', version: 1});
    if (failure) await h.reject(0, 'Wrong path error');
    else await h.resolve(0, {id: 'a', version: 50});
    assert.deepEqual(h.current.data, {id: 'b', version: 1});
    assert.equal(h.current.error, undefined);
  }
});

test('a superseded GET failure cannot overwrite a newer reload result', async () => {
  const h = resourceHarness();
  h.reload();
  await h.resolve(1, {id: 'a', version: 12});
  await h.reject(0, 'Old reload failed');
  assert.equal(h.current.error, undefined);
  assert.equal(h.current.data.version, 12);
});

test('unmount prevents both late GET settlements from issuing state writes', async () => {
  for (const failure of [false, true]) {
    const h = resourceHarness();
    h.lifecycle.unmount();
    if (failure) await h.reject(0, 'Unmounted request failed');
    else await h.resolve(0, {id: 'a', version: 10});
    assert.equal(h.lifecycle.writesAfterUnmount, 0);
  }
});

test('a retained replace callback cannot issue a state write after unmount', async () => {
  const h = resourceHarness();
  await h.resolve(0, {id: 'a', version: 10});
  const replace = h.current.replace;
  h.lifecycle.unmount();
  replace({id: 'a', version: 11});
  assert.equal(h.lifecycle.writesAfterUnmount, 0);
});

test('default and explicit false opt-out preserve ordinary versioned-resource replacement', async () => {
  for (const optIn of [undefined, false]) {
    const h = resourceHarness('/projects/a', optIn);
    await h.resolve(0, {id: 'a', version: 12});
    h.replace({id: 'a', version: 3});
    assert.equal(h.current.data.version, 3);
    h.reload();
    await h.resolve(1, {id: 'a', version: 2});
    assert.equal(h.current.data.version, 2);
  }
});

test('default non-versioned collections still support GET, replace, and reload', async () => {
  const h = resourceHarness('/tasks', undefined);
  await h.resolve(0, {items: [{id: 'one'}], total: 1});
  h.replace({items: [{id: 'two'}], total: 1});
  assert.deepEqual(h.current.data.items, [{id: 'two'}]);
  h.reload();
  await h.resolve(1, {items: [], total: 0});
  assert.deepEqual(h.current.data, {items: [], total: 0});
  assert.equal(h.current.loading, false);
});

test('null paths do not fetch and a subsequent resource may start at a lower version', async () => {
  const h = resourceHarness();
  await h.resolve(0, {id: 'a', version: 50});
  h.render(null, true);
  assert.equal(h.current.data, undefined);
  assert.equal(h.current.loading, false);
  assert.equal(h.requests.length, 1);
  h.render('/projects/b', true);
  await h.resolve(1, {id: 'b', version: 1});
  assert.equal(h.current.data.version, 1);
});

test('actual useWorkflowResource forwards its opt-in argument to useResource', () => {
  const lifecycle = createLifecycle();
  const calls = [];
  const source = `import {useEffect,useRef} from 'react';\nimport {useResource} from '@/lib/use-resource';\n${exportedFunction(workflowSource, 'useWorkflowResource')}`;
  const {useWorkflowResource} = loadSource(source, {
    react: lifecycle.React,
    '@/lib/use-resource': {useResource: (...args) => {
      calls.push(args);
      return {path: args[0], data: {version: 12}, loading: false};
    }},
  });
  lifecycle.mount(useWorkflowResource, '/projects/a', true);
  assert.deepEqual(calls[0], ['/projects/a', true]);
  assert.equal(lifecycle.current.data.version, 12);
});
