import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createConfig, createAtomicSaver } from '../../../scripts/dev-role-demo.mjs';
import { privatePaths, loadConfig, validateConfig } from '../src/app/dev/roles/_server/config.ts';
import { createDevRolesHandler } from '../src/app/dev/roles/_server/service.ts';

const roles=['owner','admin','member','viewer'];
const wid='11111111-1111-4111-8111-111111111111';
const token='s'.repeat(48);
const env={NODE_ENV:'development',API_BASE_URL:'http://127.0.0.1:9002'};
function complete() {
  const cfg=createConfig({kind:'creator'});
  cfg.workspace.id=wid;cfg.ready=true;
  for (const [i,role] of roles.entries()) {
    cfg.accounts[role].userId=`22222222-2222-4222-8222-22222222222${i}`;
    cfg.accounts[role].joined=true;
  }
  return validateConfig(cfg,true);
}
function request(method='POST',body={role:'member'},headers={}) {
  return new Request('http://127.0.0.1:9001/dev/creator-roles/session',{
    method,headers:{Host:'127.0.0.1:9001',Origin:'http://127.0.0.1:9001','Content-Type':'application/json',...headers},
    ...(method==='POST'?{body:JSON.stringify(body)}:{}),
  });
}
function backend(cfg,kind='creator',role='member',items) {
  return async url=>{
    if (String(url).endsWith('/auth/login')) return Response.json({}, {headers:{'Set-Cookie':`bcp_session=${token}; HttpOnly; Path=/; SameSite=lax`}});
    if (String(url).endsWith('/auth/me')) return Response.json({id:cfg.accounts[role].userId,email:cfg.accounts[role].email,name:cfg.accounts[role].name});
    return Response.json({items:items??[{id:wid,kind,role}]});
  };
}
async function sandbox(t) {
  const root=await fs.mkdtemp(join(tmpdir(),'dev-role-creator-'));
  t.after(async()=>{
    assert.ok(resolve(root).startsWith(resolve(tmpdir(),'dev-role-creator-')));
    await fs.rm(root,{recursive:true,force:true});
  });
  await fs.mkdir(join(root,'.private'));
  return root;
}

test('kind selects fixed independent private paths, with no traversal or client fallback',async t=>{
  const root=await sandbox(t);
  assert.equal(privatePaths(root).config,join(root,'.private','dev-roles.json'));
  assert.equal(privatePaths(root,'client').config,join(root,'.private','dev-roles.json'));
  assert.equal(privatePaths(root,'creator').config,join(root,'.private','dev-creator-roles.json'));
  const client=createConfig(); const creator=createConfig({kind:'creator'});
  await fs.writeFile(join(root,'.private','dev-roles.json'),JSON.stringify(client));
  assert.equal(await loadConfig(root,'creator'),null);
  const save=await createAtomicSaver(root,{kind:'creator'});await save(creator);
  assert.equal((await loadConfig(root)).instance,client.instance);
  assert.equal((await loadConfig(root,'creator')).instance,creator.instance);
  assert.deepEqual(Object.keys(creator).sort(),['accounts','instance','ready','version','workspace']);
  assert.ok(Object.values(creator.accounts).every(a=>a.password.length>=24));
  assert.equal(new Set(Object.values(creator.accounts).map(a=>a.password)).size,4);
  for (const kind of ['brand','../dev-roles','',null,{},['creator']]) {
    assert.throws(()=>privatePaths(root,kind));
    await assert.rejects(loadConfig(root,kind));
    await assert.rejects(createAtomicSaver(root,{kind}));
  }
});

test('creator saver preserves both checkpoints on failed atomic replacement',async t=>{
  const root=await sandbox(t);const creator=createConfig({kind:'creator'});
  const clientPath=join(root,'.private','dev-roles.json');
  const creatorPath=join(root,'.private','dev-creator-roles.json');
  const clientBytes=JSON.stringify(createConfig());const creatorBytes=JSON.stringify(creator);
  await fs.writeFile(clientPath,clientBytes);await fs.writeFile(creatorPath,creatorBytes);
  const save=await createAtomicSaver(root,{kind:'creator',fs:{...fs,rename:async()=>{throw Error('replace failed');}}});
  creator.accounts.owner.joined=true;await assert.rejects(save(creator));
  assert.ok(await fs.readFile(clientPath,'utf8')===clientBytes);
  assert.ok(await fs.readFile(creatorPath,'utf8')===creatorBytes);
  assert.deepEqual((await fs.readdir(join(root,'.private'))).sort(),['dev-creator-roles.json','dev-roles.json']);
});

for (const unsafe of ['hardlink','file-directory','directory-junction','oversize']) {
  test(`creator loader and saver retain private ${unsafe} rejection`,async t=>{
    const root=await sandbox(t);const path=join(root,'.private','dev-creator-roles.json');
    await fs.writeFile(path,JSON.stringify(createConfig({kind:'creator'})));
    if (unsafe==='hardlink') await fs.link(path,join(root,'alias'));
    if (unsafe==='file-directory') {await fs.unlink(path);await fs.mkdir(path);}
    if (unsafe==='oversize') await fs.writeFile(path,'x'.repeat(32769));
    if (unsafe==='directory-junction') {
      const moved=join(root,'moved');await fs.rename(join(root,'.private'),moved);
      await fs.symlink(moved,join(root,'.private'),process.platform==='win32'?'junction':'dir');
    }
    await assert.rejects(loadConfig(root,'creator'));
    await assert.rejects(createAtomicSaver(root,{kind:'creator'}));
  });
}

test('creator handler switches all four fixed identities through normal login and returns only a verified destination and session',async()=>{
  const cfg=complete();
  for (const role of roles) {
    const calls=[];const fetcher=backend(cfg,'creator',role);
    const handler=createDevRolesHandler({kind:'creator',env,readConfig:async()=>cfg,fetcher:async(url,options)=>{
      calls.push({url,options});return fetcher(url,options);
    }});
    const res=await handler(request('POST',{role}));
    assert.equal(res.status,200);
    assert.deepEqual(await res.json(),{destination:`/app/${wid}/${role==='member'?'work':'overview'}`});
    assert.equal(res.headers.getSetCookie().length,1);
    assert.deepEqual(JSON.parse(calls[0].options.body),{email:cfg.accounts[role].email,password:cfg.accounts[role].password});
    const info=await handler(request('GET',undefined,{Cookie:`bcp_session=${token}`}));
    const data=await info.json();assert.equal(data.currentRole,role);assert.equal(data.roles.length,4);
    assert.deepEqual(data.roles.map(r=>r.key),roles);
    const text=JSON.stringify(data);
    for (const account of Object.values(cfg.accounts)) {
      assert.equal(text.includes(account.email),false);assert.equal(text.includes(account.password),false);
    }
    assert.equal(text.includes(token),false);assert.equal(info.headers.has('set-cookie'),false);
  }
});

test('server-owned kind rejects cross-kind workspaces, extra workspaces, wrong IDs and roles without changing cookies',async()=>{
  const cfg=complete();
  for (const kind of ['client','creator']) {
    for (const items of [
      [{id:wid,kind:kind==='client'?'creator':'client',role:'member'}],
      [{id:wid,kind,role:'member'},{id:'original',kind,role:'member'}],
      [{id:'33333333-3333-4333-8333-333333333333',kind,role:'member'}],
      [{id:wid,kind,role:'owner'}],
    ]) {
      const handler=createDevRolesHandler({kind,env,readConfig:async()=>cfg,fetcher:backend(cfg,kind,'member',items)});
      const res=await handler(request());assert.equal(res.status,502);assert.equal(res.headers.has('set-cookie'),false);
      const info=await handler(request('GET',undefined,{Cookie:`bcp_session=${token}`}));
      const data=await info.json();assert.equal(data.currentRole,null);assert.equal(data.currentName,null);
    }
  }
});

test('creator POST accepts only role, never client-selected kind, user or workspace',async()=>{
  const cfg=complete();let calls=0;
  const handler=createDevRolesHandler({kind:'creator',env,readConfig:async()=>cfg,fetcher:async()=>{calls++;throw Error('not reachable');}});
  for (const body of [{role:'member',kind:'creator'},{role:'owner',workspaceId:wid},{role:'member',userId:cfg.accounts.member.userId},{role:'root'}]) {
    const res=await handler(request('POST',body));assert.equal(res.status,400);assert.equal(res.headers.has('set-cookie'),false);
  }
  assert.equal(calls,0);
});

test('creator has no production or untrusted-origin entry and does not read credentials before the guard',async()=>{
  for (const [NODE_ENV,headers] of [
    ['production',{}],['test',{}],['development',{Host:'evil.example:9001'}],
    ['development',{Host:'127.0.0.1:9002'}],['development',{Origin:'http://localhost:9001'}],
    ['development',{'Sec-Fetch-Site':'cross-site'}],
  ]) {
    let reads=0;let calls=0;
    const handler=createDevRolesHandler({kind:'creator',env:{...env,NODE_ENV},readConfig:async()=>{reads++;return complete();},fetcher:async()=>{calls++;}});
    for (const method of ['GET','POST','HEAD','OPTIONS','PUT','PATCH','DELETE']) {
      const res=await handler(request(method,undefined,headers));assert.equal(res.status,404);assert.equal(res.headers.has('set-cookie'),false);
    }
    assert.equal(reads,0);assert.equal(calls,0);
  }
  for (const kind of ['brand','',null,{},['creator']]) assert.throws(()=>createDevRolesHandler({kind}));
});

test('default creator handler reads only the creator file and never falls back to the client fixture',async t=>{
  const root=await sandbox(t);const previous=process.cwd();
  process.chdir(root);
  try {
    const cfg=complete();await fs.writeFile(join(root,'.private','dev-roles.json'),JSON.stringify(cfg));
    const handler=createDevRolesHandler({kind:'creator',env,fetcher:backend(cfg)});
    assert.equal((await handler(request('GET'))).status,404);
    await fs.writeFile(join(root,'.private','dev-creator-roles.json'),JSON.stringify(cfg));
    assert.equal((await handler(request())).status,200);
  } finally {process.chdir(previous);}
});

test('creator CLI help describes the explicit flag and production refuses init before any fixture is written',()=>{
  const script=fileURLToPath(new URL('../../../scripts/dev-role-demo.mjs',import.meta.url));
  const help=spawnSync(process.execPath,[script,'--help'],{encoding:'utf8'});
  assert.equal(help.status,0);assert.match(help.stdout,/--creator/);assert.match(help.stdout,/dev-creator-roles\.json/);
  const production=spawnSync(process.execPath,[script,'--init','--confirm-new-workspace','--creator'],{encoding:'utf8',env:{...process.env,NODE_ENV:'production'}});
  assert.equal(production.status,1);assert.equal(production.stdout,'');assert.match(production.stderr,/No password, role or business data reset/);
});
