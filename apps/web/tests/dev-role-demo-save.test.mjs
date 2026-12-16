import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as demo from '../../../scripts/dev-role-demo.mjs';
import { loadConfig, privatePaths } from '../src/app/dev/roles/_server/config.ts';

async function sandbox(t) {
  const root = await fs.mkdtemp(join(tmpdir(), 'demo-atomic-'));
  t.after(async () => {
    assert.ok(root.startsWith(join(tmpdir(), 'demo-atomic-')));
    await fs.rm(root, {recursive:true, force:true});
  });
  const paths = privatePaths(root);
  await fs.mkdir(paths.directory, {mode:0o700});
  const config = demo.createConfig();
  const original = JSON.stringify(config);
  await fs.writeFile(paths.config, original, {mode:0o600});
  return {root, paths, config, original};
}

function faultFS(onFile, overrides = {}) {
  return {...fs, ...overrides, open:async (...args) => {
    const handle = await fs.open(...args);
    return String(args[0]).endsWith('.tmp') ? onFile(handle, args[0]) : handle;
  }};
}

for (const stage of ['write', 'sync', 'rename']) {
  test(`atomic checkpoint preserves generated credentials after ${stage} failure`, async t => {
    const {root, paths, config, original} = await sandbox(t);
    const io = faultFS(handle => {
      if (stage === 'write') handle.writeFile = async () => {
        await handle.write('partial'); throw Error('injected disk failure');
      };
      if (stage === 'sync') handle.sync = async () => {throw Error('injected sync failure');};
      return handle;
    }, stage === 'rename' ? {rename:async()=>{throw Error('injected replace failure');}} : {});
    const save = await demo.createAtomicSaver(root, {fs:io});
    config.accounts.owner.userId = '11111111-1111-4111-8111-111111111111';
    await assert.rejects(save(config));
    assert.ok(await fs.readFile(paths.config, 'utf8') === original, 'last checkpoint bytes must survive');
    assert.ok(JSON.stringify(await loadConfig(root)) === original, 'generated passwords must remain recoverable');
    assert.deepEqual(await fs.readdir(paths.directory), ['dev-roles.json']);
  });
}

test('checkpoint syncs a private same-directory temporary file before native atomic replacement', async t => {
  const {root, paths, config, original} = await sandbox(t);
  const events = [];
  const io = faultFS((handle, path) => {
    assert.equal(join(path, '..'), paths.directory);
    const sync = handle.sync.bind(handle);
    handle.sync = async () => {
      assert.ok(await fs.readFile(paths.config, 'utf8') === original, 'destination must remain intact until replacement');
      const stat = await handle.stat();
      assert.equal(stat.nlink, 1);
      if (process.platform !== 'win32') assert.equal(stat.mode & 0o777, 0o600);
      events.push('sync'); await sync();
    };
    return handle;
  }, {rename:async (source, destination) => {
    assert.deepEqual(events, ['sync']);
    assert.equal(destination, paths.config);
    events.push('rename'); await fs.rename(source, destination);
  }});
  const save = await demo.createAtomicSaver(root, {fs:io});
  config.accounts.owner.joined = true;
  await save(config);
  assert.deepEqual(events, ['sync', 'rename']);
  assert.equal((await loadConfig(root)).accounts.owner.joined, true);
  assert.deepEqual(await fs.readdir(paths.directory), ['dev-roles.json']);
});

test('atomic saver creates an initial checkpoint and supports repeated saves without rotating credentials', async t => {
  const {root, paths, config} = await sandbox(t);
  await fs.unlink(paths.config);
  const save = await demo.createAtomicSaver(root);
  await save(config);
  config.accounts.owner.joined = true;
  await save(config);
  const loaded = await loadConfig(root);
  assert.equal(loaded.accounts.owner.joined, true);
  assert.ok(Object.keys(config.accounts).every(role => loaded.accounts[role].password === config.accounts[role].password));
});

for (const kind of ['hardlink', 'file-directory', 'directory-junction', 'oversize']) {
  test(`atomic saver preserves read-guard rejection of ${kind}`, async t => {
    const {root, paths, config} = await sandbox(t);
    if (kind === 'hardlink') await fs.link(paths.config, join(root, 'alias'));
    if (kind === 'file-directory') {await fs.unlink(paths.config); await fs.mkdir(paths.config);}
    if (kind === 'oversize') await fs.writeFile(paths.config, 'x'.repeat(32769));
    if (kind === 'directory-junction') {
      const moved = join(root, 'moved'); await fs.rename(paths.directory, moved);
      await fs.symlink(moved, paths.directory, process.platform === 'win32' ? 'junction' : 'dir');
    }
    await assert.rejects(async () => (await demo.createAtomicSaver(root))(config), /Unsafe|changed/);
  });
}

test('atomic saver rejects file-symlink metadata at the filesystem boundary', async t => {
  const {root, paths, config, original}=await sandbox(t);
  // Windows may deny native file-symlink creation; junctions/hardlinks above are real.
  const io={...fs,lstat:async (path,options)=>{
    const stat=await fs.lstat(path,options);
    if (path===paths.config) stat.isSymbolicLink=()=>true;
    return stat;
  }};
  await assert.rejects(demo.createAtomicSaver(root,{fs:io}),/Unsafe/);
  assert.ok(await fs.readFile(paths.config,'utf8')===original,'generated credentials must remain intact');
});

for (const kind of ['file', 'hardlink', 'directory', 'directory-junction', 'initial-file', 'temp', 'temp-hardlink']) {
  test(`checkpoint refuses changed ${kind} ownership and cleans only its own temporary file`, async t => {
    const {root, paths, config, original} = await sandbox(t);
    if (kind === 'initial-file') await fs.unlink(paths.config);
    let changedPath;
    const io = faultFS((handle, temp) => {
      const sync = handle.sync.bind(handle);
      const close = handle.close.bind(handle);
      const change = async () => {
        if (kind === 'directory' || kind === 'directory-junction') {
          const moved = join(root, 'moved'); await fs.rename(paths.directory, moved);
          if (kind === 'directory-junction') await fs.symlink(moved, paths.directory, process.platform === 'win32' ? 'junction' : 'dir');
          else {await fs.mkdir(paths.directory); await fs.writeFile(paths.config, 'foreign');}
          changedPath = kind === 'directory' ? paths.config : join(moved, 'dev-roles.json');
        } else if (kind === 'temp' || kind === 'temp-hardlink') {
          if (kind === 'temp') {await fs.rename(temp, join(root, 'old-temp')); await fs.writeFile(temp, 'foreign');}
          else await fs.link(temp, join(root, 'temp-alias'));
          changedPath = temp;
        } else if (kind === 'hardlink') {
          await fs.link(paths.config, join(root, 'alias')); changedPath = paths.config;
        } else {
          if (kind !== 'initial-file') await fs.rename(paths.config, join(root, 'old-config'));
          await fs.writeFile(paths.config, 'foreign'); changedPath = paths.config;
        }
      };
      if (kind.startsWith('directory')) handle.close = async () => {await close(); await change();};
      else handle.sync = async () => {await sync(); await change();};
      return handle;
    });
    const save = await demo.createAtomicSaver(root, {fs:io});
    await assert.rejects(save(config));
    const bytes = await fs.readFile(changedPath, 'utf8');
    assert.ok(bytes === (['file','initial-file','temp','directory'].includes(kind) ? 'foreign' : kind === 'temp-hardlink' ? JSON.stringify(config,null,2) : original), 'unowned paths must not be replaced or removed');
    if (!kind.startsWith('directory') && !kind.startsWith('temp')) assert.deepEqual(await fs.readdir(paths.directory), ['dev-roles.json']);
  });
}

test('saver does not adopt a replacement private file between checkpoints', async t => {
  const {root, paths, config} = await sandbox(t);
  const save = await demo.createAtomicSaver(root);
  await save(config);
  await fs.rename(paths.config, join(root, 'old-config'));
  await fs.writeFile(paths.config, 'foreign');
  await assert.rejects(save(config));
  assert.equal(await fs.readFile(paths.config, 'utf8'), 'foreign');
});

test('saver rejects in-place changes made by another writer between checkpoints', async t => {
  const {root, paths, config} = await sandbox(t);
  const save=await demo.createAtomicSaver(root);
  await fs.writeFile(paths.config,'foreign');
  await assert.rejects(save(config));
  assert.equal(await fs.readFile(paths.config,'utf8'),'foreign');
});

test('temporary name collision cannot remove or overwrite an unowned file', async t => {
  const {root, paths, config, original} = await sandbox(t);
  let collision;
  const io={...fs,open:async (path,...args)=>{
    if (String(path).endsWith('.tmp')) {collision=path;await fs.writeFile(path,'foreign');}
    return fs.open(path,...args);
  }};
  const save=await demo.createAtomicSaver(root,{fs:io});
  await assert.rejects(save(config));
  assert.equal(await fs.readFile(collision,'utf8'),'foreign');
  assert.ok(await fs.readFile(paths.config,'utf8')===original,'generated credentials must not be printed or replaced');
});

test('destination identity is rechecked after the final temporary-path inspection', async t => {
  const {root, paths, config}=await sandbox(t);
  let changed=false;
  const io={...fs,lstat:async (path,options)=>{
    const stat=await fs.lstat(path,options);
    if (!changed && String(path).endsWith('.tmp')) {
      changed=true;
      await fs.rename(paths.config,join(root,'old-config'));
      await fs.writeFile(paths.config,'foreign');
    }
    return stat;
  }};
  const save=await demo.createAtomicSaver(root,{fs:io});
  await assert.rejects(save(config));
  assert.equal(changed,true);
  assert.equal(await fs.readFile(paths.config,'utf8'),'foreign');
});

for (const field of ['ino', 'dev']) {
  test(`cleanup preserves a foreign temporary file when Number ${field} identities collide`, async t => {
    const {root, paths, config, original} = await sandbox(t);
    const owned = 2n ** 60n;
    const foreign = owned + 1n;
    assert.equal(Number(owned), Number(foreign));
    assert.notEqual(owned, foreign);
    let changed = false;
    let temporary;
    const identity = (stat, options, replaced) => {
      const exact = {dev:1n, ino:42n, [field]:replaced ? foreign : owned};
      for (const key of ['dev', 'ino']) stat[key] = options?.bigint ? exact[key] : Number(exact[key]);
      return stat;
    };
    const io = faultFS((handle, path) => {
      temporary = path;
      const stat = handle.stat.bind(handle);
      const sync = handle.sync.bind(handle);
      handle.stat = async options => identity(await stat(options), options, false);
      handle.sync = async () => {
        await sync();
        await fs.rename(path, join(root, 'old-temp'));
        await fs.writeFile(path, 'foreign');
        changed = true;
      };
      return handle;
    }, {lstat:async (path, options) => {
      const stat = await fs.lstat(path, options);
      return path === temporary ? identity(stat, options, changed) : stat;
    }});
    const save = await demo.createAtomicSaver(root, {fs:io});
    await assert.rejects(save(config), /Private temporary file changed/);
    assert.equal(changed, true);
    assert.equal(await fs.readFile(temporary, 'utf8').catch(error => error.code), 'foreign', 'foreign replacement must survive cleanup');
    assert.equal(await fs.readFile(join(root, 'old-temp'), 'utf8'), JSON.stringify(config, null, 2));
    assert.ok(await fs.readFile(paths.config, 'utf8') === original, 'last checkpoint must remain intact');
  });
}

test('checkpoint detects a sub-millisecond destination change with unchanged integer mtimeMs', async t => {
  const {root, paths, config, original} = await sandbox(t);
  let changed = false;
  const timestamp = (stat, options) => {
    stat.mtimeMs = options?.bigint ? 1000000000000n : 1000000000000;
    if (options?.bigint) stat.mtimeNs = 1000000000000000000n + (changed ? 100n : 0n);
    return stat;
  };
  const io = {...fs, lstat:async (path, options) => {
    const stat = await fs.lstat(path, options);
    return path === paths.config ? timestamp(stat, options) : stat;
  }, open:async (path, ...args) => {
    const handle = await fs.open(path, ...args);
    if (path === paths.config) {
      const stat = handle.stat.bind(handle);
      handle.stat = async options => timestamp(await stat(options), options);
    }
    return handle;
  }};
  const save = await demo.createAtomicSaver(root, {fs:io});
  changed = true;
  await assert.rejects(save(config), /Private file changed/);
  assert.ok(await fs.readFile(paths.config, 'utf8') === original, 'last checkpoint must remain intact');
  assert.deepEqual(await fs.readdir(paths.directory), ['dev-roles.json']);
});
