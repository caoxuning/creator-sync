import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createConfig, initializeDemo } from '../../../scripts/dev-role-demo.mjs';
import { createDevRolesHandler } from '../src/app/dev/roles/_server/service.ts';

// Supplied only by test_dev_role_demo.py's disposable PostgreSQL + real API.
const apiBase = process.env.ROLE_DEMO_TEST_API_BASE;
const origin = 'http://127.0.0.1:3000';
const integration = (name, fn) => test(name, {skip:!apiBase}, fn);
async function api(path, cookie, body, method = body ? 'POST' : 'GET') {
  const response = await fetch(`${apiBase}/api/v1${path}`, {
    method, headers:{Origin:origin,...(cookie ? {Cookie:cookie} : {}),...(body ? {'Content-Type':'application/json'} : {})},
    ...(body ? {body:JSON.stringify(body)} : {}),
  });
  assert.ok(response.ok, `test setup API status ${response.status}`);
  return response;
}
async function login(account) {
  const response = await api('/auth/login', null, {email:account.email,password:account.password});
  return response.headers.getSetCookie()[0].split(';')[0];
}
function harness(kind='client') {
  const config = createConfig({kind}); let saved = structuredClone(config); const writes = [];
  const run = (cfg, fetcher = fetch, save = async value => {saved=structuredClone(value);}) => initializeDemo(cfg, {
    apiBase, origin, save, kind, fetcher:async (url, options) => {
      if (options.method === 'POST') writes.push({path:new URL(url).pathname, body:JSON.parse(options.body)});
      return fetcher(url, options);
    },
  });
  return {config, run, writes, saved:()=>structuredClone(saved)};
}

integration('real PostgreSQL creator fixture uses four normal accounts, fixed creator kind and refuses cross-kind reuse',async()=>{
  const h=harness('creator');await h.run(h.config);
  assert.equal(h.config.ready,true);
  assert.equal(new Set(Object.values(h.config.accounts).map(a=>a.userId)).size,4);
  assert.deepEqual(h.writes.filter(r=>r.path==='/api/v1/workspaces').map(r=>r.body.kind),['creator']);
  for (const role of ['owner','admin','member','viewer']) {
    const cookie=await login(h.config.accounts[role]);
    const spaces=(await (await api('/workspaces',cookie)).json()).items;
    assert.equal(spaces.length,1);assert.equal(spaces[0].id,h.config.workspace.id);
    assert.equal(spaces[0].kind,'creator');assert.equal(spaces[0].role,role);
    for (const kind of ['creator','client']) {
      const handler=createDevRolesHandler({kind,env:{NODE_ENV:'development',API_BASE_URL:apiBase,DEV_ROLES_PORT:'3000'},readConfig:async()=>h.config});
      const res=await handler(new Request(`${origin}/dev/creator-roles/session`,{
        method:'POST',headers:{Host:'127.0.0.1:3000',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({role}),
      }));
      assert.equal(res.status,kind==='creator'?200:502);
      assert.equal(res.headers.getSetCookie().length,kind==='creator'?1:0);
    }
  }
  const snapshot=JSON.stringify(h.config);h.writes.length=0;
  await h.run(h.config);assert.ok(JSON.stringify(h.config)===snapshot);
  assert.ok(h.writes.every(r=>r.path==='/api/v1/auth/login'));
  await assert.rejects(initializeDemo(h.config,{kind:'client',apiBase,origin,save:async()=>{throw Error('no checkpoint expected');}}));
});
async function loseCreate(h, mode = 'network', role = 'admin') {
  let lost = false;let token;
  await assert.rejects(h.run(h.config, async (url, options) => {
    const response = await fetch(url, options);
    if (!lost && options.method === 'POST' && String(url).endsWith('/invitations') && JSON.parse(options.body).role === role) {
      lost = true;
      token=(await response.clone().json()).token;
      if (mode === 'body') return new Proxy(response, {get(target, key) {
        return key === 'json' ? async()=>{throw Error('lost response body');} : Reflect.get(target,key,target);
      }});
      throw Error('lost committed response');
    }
    return response;
  }));
  assert.equal(lost, true);
  assert.equal(h.saved().accounts[role].invitationToken, null);
  return token;
}
async function invitations(cfg) {
  return (await (await api(`/workspaces/${cfg.workspace.id}/invitations`, await login(cfg.accounts.owner))).json()).items;
}

for (const boundary of ['network','body','checkpoint']) {
  integration(`real API recovers committed invitation after lost ${boundary} without resetting generated credentials`, async () => {
    const h = harness();
    let checkpoint;
    if (boundary === 'checkpoint') {
      await assert.rejects(h.run(h.config, fetch, async cfg => {
        if (cfg.accounts.admin.invitationToken) throw Error('checkpoint interrupted');
        // Use the real harness saver to preserve only successfully saved state.
        checkpoint = structuredClone(cfg);
      }));
    } else await loseCreate(h, boundary);
    const cfg = boundary === 'checkpoint' ? checkpoint : h.saved();
    const before = await invitations(cfg);
    const pending = before.find(item=>item.email === cfg.accounts.admin.email && item.status === 'pending');
    assert.ok(pending);
    h.writes.length = 0;
    await h.run(cfg);
    assert.equal(cfg.ready, true);
    assert.ok(Object.keys(cfg.accounts).every(role=>cfg.accounts[role].password === h.config.accounts[role].password));
    const after = await invitations(cfg);
    assert.equal(after.find(item=>item.id === pending.id).status, 'revoked');
    assert.equal(after.filter(item=>item.email === cfg.accounts.admin.email && item.status === 'accepted').length, 1);
    assert.deepEqual(h.writes.filter(item=>item.path.endsWith('/revoke')).map(item=>item.path), [`/api/v1/workspaces/${cfg.workspace.id}/invitations/${pending.id}/revoke`]);
    assert.ok(!h.writes.some(item=>/password|\/members\//.test(item.path)));
    h.writes.length = 0;
    await h.run(cfg);
    assert.ok(h.writes.every(item=>item.path === '/api/v1/auth/login'));
  });
}

integration('real API resumes a lost committed acceptance via membership without revoking or reissuing', async () => {
  const h = harness(); let lost = false;
  await assert.rejects(h.run(h.config, async (url, options) => {
    const response = await fetch(url, options);
    if (!lost && String(url).endsWith('/invitations/accept')) {lost=true;throw Error('lost accepted response');}
    return response;
  }));
  const cfg = h.saved();
  const before = await invitations(cfg);
  h.writes.length = 0;
  await h.run(cfg);
  assert.equal(cfg.ready, true);
  assert.ok(!h.writes.some(item=>item.path.endsWith('/revoke')));
  assert.ok(!h.writes.some(item=>item.path.endsWith('/invitations') && item.body.email === cfg.accounts.admin.email));
  assert.equal((await invitations(cfg)).find(item=>item.id === before[0].id).status, 'accepted');
});

for (const drift of ['wrong-role','unknown-user','existing-member','unknown-member','workspace-name']) {
  integration(`real API refuses invitation recovery for ${drift} without revoking anything`, async () => {
    const h = harness(); await loseCreate(h);
    const cfg = h.saved(); const owner = await login(cfg.accounts.owner);
    const path = `/workspaces/${cfg.workspace.id}`;
    const pending = (await invitations(cfg))[0];
    if (drift === 'wrong-role') {
      await api(`${path}/invitations/${pending.id}/revoke`,owner,{});
      await api(`${path}/invitations`,owner,{email:cfg.accounts.admin.email,role:'viewer'});
    }
    if (drift === 'unknown-user') cfg.accounts.admin.userId = '11111111-1111-4111-8111-111111111111';
    if (drift === 'existing-member') {
      await api(`${path}/invitations/${pending.id}/revoke`,owner,{});
      const invite = await (await api(`${path}/invitations`,owner,{email:cfg.accounts.admin.email,role:'viewer'})).json();
      await api('/invitations/accept',await login(cfg.accounts.admin),{token:invite.token});
    }
    if (drift === 'unknown-member') {
      const outsider = createConfig().accounts.member;
      await api('/auth/register',null,{email:outsider.email,password:outsider.password,name:outsider.name});
      const invite = await (await api(`${path}/invitations`,owner,{email:outsider.email,role:'admin'})).json();
      const outsiderCookie = await login(outsider);
      await api('/invitations/accept',outsiderCookie,{token:invite.token});
    }
    if (drift === 'workspace-name') await api(path,owner,{name:'Changed isolated workspace',description:''},'PATCH');
    const before = await invitations(cfg);
    h.writes.length = 0;
    await assert.rejects(h.run(cfg));
    assert.ok(!h.writes.some(item=>item.path.endsWith('/revoke')));
    assert.deepEqual(await invitations(cfg), before);
  });
}

integration('real API recovery leaves accepted, expired and unrelated pending/revoked invitations untouched', async () => {
  const h = harness(); await loseCreate(h, 'network', 'member');
  const cfg = h.saved(); const owner = await login(cfg.accounts.owner);
  const path = `/workspaces/${cfg.workspace.id}`;
  const issued = [];
  const accepted = (await invitations(cfg)).find(item=>item.status === 'accepted');
  assert.ok(accepted);
  issued.push(accepted.id);
  for (const state of ['pending','revoked','expired']) {
    const outsider = createConfig().accounts.viewer;
    const invite = await (await api(`${path}/invitations`,owner,{email:outsider.email,role:'viewer'})).json();
    if (state === 'revoked') await api(`${path}/invitations/${invite.invitation.id}/revoke`,owner,{});
    if (state === 'expired') {
      // Age only this generated test row in the disposable PostgreSQL schema.
      const result=spawnSync(process.env.ROLE_DEMO_TEST_PYTHON,[fileURLToPath(new URL('../../api/tests/test_dev_role_demo.py',import.meta.url)),'--expire',invite.invitation.id],{encoding:'utf8',timeout:20000});
      assert.ok(result.status===0,'disposable expiration fixture must succeed');
    }
    issued.push(invite.invitation.id);
  }
  const before = (await invitations(cfg)).filter(item=>issued.includes(item.id));
  assert.ok(before.some(item=>item.status === 'expired'));
  await h.run(cfg);
  assert.deepEqual((await invitations(cfg)).filter(item=>issued.includes(item.id)),before);
});

integration('real API ready initializer permits a legitimate workspace rename and remains login/read only', async () => {
  const h = harness(); await h.run(h.config);
  await api(`/workspaces/${h.config.workspace.id}`,await login(h.config.accounts.owner),{name:'Renamed demo workspace',description:''},'PATCH');
  h.writes.length=0;
  await h.run(h.config);
  assert.equal(h.config.ready,true);
  assert.ok(h.writes.every(item=>item.path === '/api/v1/auth/login'));
});

integration('real API already-member conflict is never treated as a recoverable lost invitation', async () => {
  const h=harness();const token=await loseCreate(h);const cfg=h.saved();let accepted=false;
  h.writes.length=0;
  await assert.rejects(h.run(cfg,async (url,options)=>{
    if (!accepted && options.method==='POST' && String(url).endsWith('/invitations')) {
      accepted=true;
      await api('/invitations/accept',await login(cfg.accounts.admin),{token});
    }
    return fetch(url,options);
  }));
  assert.equal(accepted,true);
  assert.ok(!h.writes.some(item=>item.path.endsWith('/revoke')));
  await h.run(cfg);
  assert.equal(cfg.ready,true);
});

integration('generated credential registration failure emits no credentials and resumes with the saved password', async t => {
  const h=harness();const output=[];
  for (const method of ['log','error','warn']) t.mock.method(console,method,(...args)=>output.push(args.join(' ')));
  let interrupted=false;
  await assert.rejects(h.run(h.config,async (url,options)=>{
    const response=await fetch(url,options);
    if (!interrupted && String(url).endsWith('/auth/register')) {
      interrupted=true;
      throw Error(`${h.config.accounts.owner.password} ${response.headers.get('set-cookie')}`);
    }
    return response;
  }));
  assert.equal(interrupted,true);
  assert.equal(output.length,0,'no generated credentials may be logged on failure');
  const cfg=h.saved();await h.run(cfg);
  assert.equal(cfg.ready,true);
  assert.ok(cfg.accounts.owner.password===h.config.accounts.owner.password,'resume must keep the saved generated password');
  assert.equal(output.length,0);
});
