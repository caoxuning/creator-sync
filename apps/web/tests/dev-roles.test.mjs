import test from 'node:test';
import assert from 'node:assert/strict';
import { createDevRolesHandler } from '../src/app/dev/roles/_server/service.ts';
import { validateConfig, loadConfig, privatePaths } from '../src/app/dev/roles/_server/config.ts';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const keys = ['owner', 'admin', 'member', 'viewer'];
const wid = '11111111-1111-4111-8111-111111111111';
function config() {
  return {
    version: 1, instance: 'a'.repeat(32), ready: true,
    workspace: {id: wid, name: `Role acceptance ${'a'.repeat(32)}`},
    accounts: Object.fromEntries(keys.map((key, i) => [key, {
      email: `dev-role-${key}-${'a'.repeat(32)}@example.com`,
      password: `test-only-not-a-real-password-${i}`,
      name: `Demo ${key}`, userId: `22222222-2222-4222-8222-22222222222${i}`,
      invitationToken: null, joined: true,
    }])),
  };
}
function request(role = 'member', headers = {}, method = 'POST', body) {
  return new Request('http://127.0.0.1:9001/dev/roles/session', {
    method, headers: {Host: '127.0.0.1:9001', Origin: 'http://127.0.0.1:9001', 'Content-Type': 'application/json', ...headers},
    ...(method === 'POST' ? {body: body ?? JSON.stringify({role})} : {}),
  });
}
function setup(overrides = {}) {
  const cfg = config(); const calls = [];
  const backend = async (url, options) => {
    calls.push({url: String(url), options});
    const role = 'member'; const account = cfg.accounts[role];
    if (String(url).endsWith('/auth/login')) return Response.json(account, {headers: {
      'Set-Cookie': `bcp_session=${'s'.repeat(48)}; HttpOnly; Path=/; SameSite=lax; Max-Age=604800`,
      'X-Untrusted': 'never-forward',
    }});
    if (String(url).endsWith('/auth/me')) return Response.json({id: account.userId, email: account.email, name: account.name});
    return Response.json({items: [{id: wid, kind: 'client', role}]});
  };
  return {cfg, calls, handler: createDevRolesHandler({
    env: {NODE_ENV: 'development', API_BASE_URL: 'http://127.0.0.1:9002'},
    readConfig: async () => cfg, fetcher: backend, ...overrides,
  })};
}
test('production, bad Host, wrong port and cross-origin fail before any credentials are read or sent', async () => {
  for (const [env, headers] of [
    [{NODE_ENV:'production'}, {}], [{NODE_ENV:'test'}, {}],
    [{NODE_ENV:'development'}, {Host:'evil.example:9001'}],
    [{NODE_ENV:'development'}, {Host:'127.0.0.1.evil.example:9001'}],
    [{NODE_ENV:'development'}, {Host:'127.0.0.1:9002'}],
    [{NODE_ENV:'development'}, {Origin:'http://localhost:9001'}],
    [{NODE_ENV:'development'}, {Origin:'null'}],
    [{NODE_ENV:'development'}, {'Sec-Fetch-Site':'cross-site'}],
  ]) {
    let reads = 0;
    const {handler, calls} = setup({env, readConfig:async()=>{reads++;return config();}});
    const res = await handler(request('member', headers));
    assert.equal(res.status, 404); assert.equal(reads, 0); assert.equal(calls.length, 0);
    assert.equal(res.headers.has('set-cookie'), false);
  }
});
test('missing Origin, unknown role, extra selectors and malformed JSON cannot mutate cookies', async () => {
  for (const body of ['{"role":"root"}', '{"role":"owner","user_id":"original"}', '{}', 'null', '{']) {
    const {handler,calls} = setup();
    const res = await handler(request('member', {}, 'POST', body));
    assert.equal(res.status, 400); assert.equal(calls.length,0); assert.equal(res.headers.has('set-cookie'),false);
  }
  const {handler,calls} = setup(); const req = request(); req.headers.delete('origin');
  assert.equal((await handler(req)).status,404); assert.equal(calls.length,0);
});
test('missing, invalid, incomplete or unreadable config disables both verbs without cookie changes', async () => {
  for (const readConfig of [async()=>null, async()=>({}), async()=>({...config(),ready:false}), async()=>{throw Error('secret file contents');}]) {
    for (const method of ['GET','POST','HEAD','OPTIONS','PATCH','DELETE']) {
      const {handler,calls} = setup({readConfig}); const res = await handler(request('member', {}, method));
      assert.equal(res.status,404); assert.equal(calls.length,0); assert.equal(res.headers.has('set-cookie'),false);
      assert.equal((await res.text()).includes('secret'),false);
    }
  }
});
test('production disables every registered HTTP verb even with a valid private config',async()=>{
  for(const method of ['GET','POST','HEAD','OPTIONS','PUT','PATCH','DELETE']) {
    const {handler,calls}=setup({env:{NODE_ENV:'production'}});
    const res=await handler(request('member',{},method));
    assert.equal(res.status,404);assert.equal(res.headers.has('set-cookie'),false);assert.equal(calls.length,0);
  }
});
test('normal login is server-only, verifies me and workspace then forwards only the session cookie', async () => {
  const {handler,calls,cfg} = setup(); const res = await handler(request());
  assert.equal(res.status,200);
  assert.deepEqual(await res.json(),{destination:`/app/${wid}/work`});
  assert.equal(calls[0].url,'http://127.0.0.1:9002/api/v1/auth/login');
  assert.deepEqual(JSON.parse(calls[0].options.body),{email:cfg.accounts.member.email,password:cfg.accounts.member.password});
  assert.equal(calls[0].options.headers.Origin,'http://127.0.0.1:9001');
  assert.equal(calls[0].options.redirect,'error');
  assert.equal(calls[1].options.headers.Cookie,`bcp_session=${'s'.repeat(48)}`);
  assert.equal(res.headers.get('x-untrusted'),null);
  assert.match(res.headers.get('set-cookie'),/^bcp_session=/);
  assert.match(res.headers.get('cache-control'),/no-store/);
});
test('cookie allowlist drops unrelated backend cookies and rejects unsafe or duplicate session cookies', async () => {
  for (const variant of ['extra','duplicate','domain','no-http-only','wrong-path']) {
    const cfg=config();const good=`bcp_session=${'s'.repeat(48)}; HttpOnly; Path=/; SameSite=lax`;
    const {handler}=setup({fetcher:async url=>{
      if(String(url).endsWith('/auth/login')) {
        const headers=new Headers();
        headers.append('Set-Cookie',variant==='domain'?`${good}; Domain=localhost`:variant==='no-http-only'?good.replace('; HttpOnly',''):variant==='wrong-path'?good.replace('Path=/;','Path=/api;'):good);
        if(variant==='extra') headers.append('Set-Cookie','unrelated=never-forward; Path=/');
        if(variant==='duplicate') headers.append('Set-Cookie',good);
        return Response.json({}, {headers});
      }
      if(String(url).endsWith('/auth/me')) return Response.json({id:cfg.accounts.member.userId,email:cfg.accounts.member.email});
      return Response.json({items:[{id:wid,kind:'client',role:'member'}]});
    }});
    const res=await handler(request());
    assert.equal(res.status,variant==='extra'?200:502);
    assert.equal(res.headers.getSetCookie().length,variant==='extra'?1:0);
    assert.equal((res.headers.get('set-cookie')??'').includes('unrelated'),false);
  }
});
test('only exact loopback names and configured port are accepted, without trusting forwarded host', async () => {
  for(const host of ['localhost:9011','127.0.0.1:9011','[::1]:9011']) {
    const {handler}=setup({env:{NODE_ENV:'development',DEV_ROLES_PORT:'9011'}});
    const res=await handler(new Request(`http://${host}/dev/roles/session`,{headers:{Host:host,Origin:`http://${host}`}}));
    assert.equal(res.status,200);
  }
  for(const host of ['localhost.:9001','127.1:9001','2130706433:9001','localhost:9001@evil.example','localhost:09001']) {
    const {handler,calls}=setup();const res=await handler(request('member',{Host:host}));
    assert.equal(res.status,404);assert.equal(calls.length,0);
  }
});
test('backend failure, identity mismatch, extra workspace, wrong role and missing cookie preserve the old session', async () => {
  for (const problem of ['login','me','email','workspace','role','extra','cookie','redirect','network']) {
    const cfg = config();
    const {handler} = setup({fetcher: async (url) => {
      if (problem === 'network') throw Error('password-or-token');
      if (String(url).endsWith('/auth/login')) {
        if (problem === 'login') return new Response('secret', {status:401});
        if (problem === 'redirect') return new Response(null,{status:302,headers:{Location:'https://evil.example'}});
        return Response.json({}, {headers:problem === 'cookie' ? {} : {'Set-Cookie':`bcp_session=${'s'.repeat(48)}; HttpOnly; Path=/; SameSite=lax`}});
      }
      if (String(url).endsWith('/auth/me')) return Response.json({id: problem === 'me' ? wid : cfg.accounts.member.userId, email:problem === 'email' ? 'original@example.com' : cfg.accounts.member.email});
      const space = {id: problem === 'workspace' ? 'other' : wid, kind:'client', role:problem === 'role' ? 'admin' : 'member'};
      return Response.json({items:problem === 'extra' ? [space,{id:'original'}] : [space]});
    }});
    const res = await handler(request());
    assert.equal(res.status,502,problem); assert.equal(res.headers.has('set-cookie'),false,problem);
    assert.equal((await res.text()).includes('secret'),false);
  }
});
test('GET exposes display names, labels and verified current identity only, never email/password/token', async () => {
  const {handler,cfg} = setup();
  const res = await handler(request('member', {Cookie:`bcp_session=${'s'.repeat(48)}`}, 'GET'));
  assert.equal(res.status,200); const data = await res.json();
  assert.equal(data.workspaceId,wid); assert.equal(data.currentRole,'member'); assert.equal(data.currentName,'Demo member');
  assert.equal(data.roles.length,4);
  assert.deepEqual(Object.keys(data.roles[0]).sort(),['key','label','name']);
  const text = JSON.stringify(data);
  for (const account of Object.values(cfg.accounts)) {
    assert.equal(text.includes(account.email),false); assert.equal(text.includes(account.password),false);
  }
  assert.equal(text.includes('s'.repeat(48)),false); assert.equal(res.headers.has('set-cookie'),false);
});
test('GET without a verified demo identity does not describe an original account', async () => {
  const {handler} = setup({fetcher:async()=>Response.json({id:wid,email:'original@example.com',name:'Original user'})});
  const res = await handler(request('member',{Cookie:`bcp_session=${'s'.repeat(48)}`},'GET'));
  const data = await res.json(); assert.equal(data.currentRole,null); assert.equal(data.currentName,null);
  assert.equal(JSON.stringify(data).includes('Original'),false);
});
test('untrusted API URL and forwarded headers never become an outbound target', async () => {
  for (const API_BASE_URL of ['https://evil.example','http://127.0.0.1:9002/evil','http://a:b@localhost:9002','http://127.0.0.1:9002?x=1']) {
    const {handler,calls} = setup({env:{NODE_ENV:'development',API_BASE_URL}});
    assert.equal((await handler(request())).status,404); assert.equal(calls.length,0);
  }
  const {handler,calls} = setup(); await handler(request('member', {'X-Forwarded-Host':'evil.example'}));
  assert.ok(calls.every(call=>call.url.startsWith('http://127.0.0.1:9002/api/v1/')));
});
test('config allowlist requires exactly four unique instance-bound accounts and one workspace', () => {
  assert.ok(validateConfig(config(),true));
  for (const mutate of [
    c=>c.accounts.extra=c.accounts.owner, c=>delete c.accounts.viewer,
    c=>c.accounts.member.email='original@example.com', c=>c.accounts.admin.userId=c.accounts.owner.userId,
    c=>c.workspace.name='Original workspace', c=>c.workspace.id='../original', c=>c.accounts.viewer.password=42,
  ]) {const cfg=config();mutate(cfg);assert.throws(()=>validateConfig(cfg,true));}
});
test('private file must be a bounded regular JSON file at the fixed path, not a directory or symlink', async t => {
  const root = await mkdtemp(join(tmpdir(),'dev-roles-test-')); t.after(()=>rm(root,{recursive:true,force:true}));
  const paths = privatePaths(root); await mkdir(paths.directory);
  assert.equal(await loadConfig(root),null);
  await writeFile(paths.config,JSON.stringify(config())); assert.equal((await loadConfig(root)).workspace.id,wid);
  await writeFile(paths.config,'x'.repeat(40000)); await assert.rejects(loadConfig(root));
  await rm(paths.config); await mkdir(paths.config); await assert.rejects(loadConfig(root));
});
test('a redirected private directory cannot load credentials from outside the fixed workspace', async t=>{
  const root=await mkdtemp(join(tmpdir(),'dev-roles-path-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const target=join(root,'elsewhere');await mkdir(target);await writeFile(join(target,'dev-roles.json'),JSON.stringify(config()));
  await symlink(target,privatePaths(root).directory,process.platform==='win32'?'junction':'dir');
  await assert.rejects(loadConfig(root));
});
