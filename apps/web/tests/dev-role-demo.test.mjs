import test from 'node:test';
import assert from 'node:assert/strict';
import { createConfig, initializeDemo } from '../../../scripts/dev-role-demo.mjs';

// Stateful HTTP boundary: no real backend or database is contacted by these tests.
function fixture() {
  const users = new Map(); const memberships = new Map(); const invites = new Map();
  const requests = []; let workspace = null; let nextId = 1;
  const id = () => `11111111-1111-4111-8111-${String(nextId++).padStart(12,'0')}`;
  const ok = data => Response.json(data);
  const fetcher = async (url, options) => {
    const path = new URL(url).pathname.replace('/api/v1','');
    const body = options.body ? JSON.parse(options.body) : null;
    requests.push({path,method:options.method,body});
    const email = options.headers.Cookie ? [...users.values()].find(u=>`bcp_session=${u.token}` === options.headers.Cookie)?.email : null;
    if (path === '/auth/register') {
      if (users.has(body.email)) return new Response(null,{status:409});
      const user = {...body,id:id(),token:`t${String(nextId).padStart(47,'0')}`}; users.set(body.email,user); return ok(user);
    }
    if (path === '/auth/login') {
      const user = users.get(body.email);
      if (!user || user.password !== body.password) return new Response(null,{status:401});
      return Response.json(user,{headers:{'Set-Cookie':`bcp_session=${user.token}; HttpOnly; Path=/; SameSite=lax`}});
    }
    assert.ok(email,'protected API must have a normal session');
    if (path === '/auth/me') return ok(users.get(email));
    if (path === '/workspaces' && options.method === 'POST') {
      assert.equal(workspace,null,'must never duplicate a workspace');
      workspace = {...body,id:id()}; memberships.set(email,'owner');return ok({...workspace,role:'owner'});
    }
    if (path === '/workspaces') return ok({items:memberships.has(email) ? [{...workspace,role:memberships.get(email)}] : []});
    if (path.endsWith('/invitations') && options.method === 'POST') {
      assert.equal(memberships.get(email),'owner');
      const token = 'i'.repeat(32)+nextId++;
      invites.set(token,body); return ok({token});
    }
    if (path === '/invitations/accept') {
      const invite=invites.get(body.token);assert.equal(invite.email,email);
      memberships.set(email,invite.role);return ok({...workspace,role:invite.role});
    }
    if (path.endsWith('/members')) return ok({items:[...memberships].map(([email,role])=>({user_id:users.get(email).id,email,role}))});
    throw Error('Unexpected API operation');
  };
  return {fetcher,requests,users,memberships,injectOriginal:()=>{workspace={id:id(),kind:'client',name:'Original workspace'};memberships.set([...users.keys()][0],'owner');}};
}
test('initializes only a new isolated brand workspace and four real accounts through normal endpoints; rerun is read/login only', async () => {
  const cfg=createConfig(); const f=fixture(); let saves=0;
  const run=()=>initializeDemo(cfg,{fetcher:f.fetcher,save:async()=>{saves++;},apiBase:'http://127.0.0.1:9002',origin:'http://127.0.0.1:9001'});
  await run(); assert.equal(cfg.ready,true); assert.equal(f.users.size,4); assert.ok(saves>4);
  assert.equal(f.requests.filter(r=>r.path==='/workspaces' && r.method==='POST').length,1);
  assert.deepEqual([...f.memberships.values()].sort(),['admin','member','owner','viewer']);
  const snapshot=JSON.stringify(cfg); f.requests.length=0;
  await run(); assert.equal(JSON.stringify(cfg),snapshot);
  assert.ok(f.requests.every(r=>r.method==='GET'||r.path==='/auth/login'));
  assert.ok(!f.requests.some(r=>r.method==='PATCH'||r.method==='DELETE'));
});

test('creator initialization uses normal registration and invitations, fixes workspace kind server-side and resumes without resets', async () => {
  const cfg=createConfig({kind:'creator'}); const f=fixture();
  const run=(kind='creator')=>initializeDemo(cfg,{kind,fetcher:f.fetcher,save:async()=>{},apiBase:'http://127.0.0.1:9002',origin:'http://127.0.0.1:9001'});
  await run();
  assert.equal(cfg.ready,true); assert.equal(f.users.size,4);
  assert.equal(f.requests.find(r=>r.path==='/workspaces'&&r.method==='POST').body.kind,'creator');
  assert.equal(f.requests.filter(r=>r.path==='/auth/register').length,4);
  assert.equal(f.requests.filter(r=>r.path==='/invitations/accept').length,3);
  assert.deepEqual([...f.memberships.values()].sort(),['admin','member','owner','viewer']);
  const snapshot=JSON.stringify(cfg); f.requests.length=0;
  await run(); assert.equal(JSON.stringify(cfg),snapshot);
  assert.ok(f.requests.every(r=>r.method==='GET'||r.path==='/auth/login'));
  f.requests.length=0;
  await assert.rejects(run('client'),/Workspace or role changed/);
  assert.ok(f.requests.every(r=>r.method==='GET'||r.path==='/auth/login'));
});

test('creator initialization rejects a client fixture and invalid kinds before any repair or registration', async () => {
  const cfg=createConfig(); const f=fixture();
  const options={fetcher:f.fetcher,save:async()=>{},apiBase:'http://127.0.0.1:9002',origin:'http://127.0.0.1:9001'};
  await initializeDemo(cfg,options); f.requests.length=0;
  await assert.rejects(initializeDemo(cfg,{...options,kind:'creator'}),/Workspace or role changed/);
  assert.ok(f.requests.every(r=>r.method==='GET'||r.path==='/auth/login'));
  for (const kind of ['brand','../creator','',null,{},['creator']]) {
    f.requests.length=0;
    await assert.rejects(initializeDemo(cfg,{...options,kind}));
    assert.equal(f.requests.length,0);
    assert.throws(()=>createConfig({kind}));
  }
});
test('changed role, removed membership or changed password fail without repairing existing accounts', async () => {
  for (const drift of ['role','removed','password']) {
    const cfg=createConfig();const f=fixture();
    const run=()=>initializeDemo(cfg,{fetcher:f.fetcher,save:async()=>{},apiBase:'http://127.0.0.1:9002',origin:'http://127.0.0.1:9001'});
    await run();
    if (drift==='role') f.memberships.set(cfg.accounts.member.email,'viewer');
    if (drift==='removed') f.memberships.delete(cfg.accounts.member.email);
    if (drift==='password') f.users.get(cfg.accounts.member.email).password='changed-password';
    f.requests.length=0;await assert.rejects(run());
    assert.ok(f.requests.every(r=>r.method==='GET'||r.path==='/auth/login'));
  }
});
test('interrupted invite acceptance resumes the saved invitation without duplicating or changing roles', async () => {
  const cfg=createConfig();const f=fixture();let interrupted=false;
  const fetcher=async(url,options)=>{
    if (!interrupted && String(url).endsWith('/invitations/accept')) {interrupted=true;throw Error('connection interrupted');}
    return f.fetcher(url,options);
  };
  const args={fetcher,save:async()=>{},apiBase:'http://127.0.0.1:9002',origin:'http://127.0.0.1:9001'};
  await assert.rejects(initializeDemo(cfg,args));assert.ok(cfg.accounts.admin.invitationToken);
  await initializeDemo(cfg,args);assert.equal(cfg.ready,true);
  assert.equal(f.requests.filter(r=>r.path.endsWith('/invitations')&&r.body?.role==='admin').length,1);
});
test('a preexisting non-demo workspace cannot be adopted or seeded',async()=>{
  const cfg=createConfig();const f=fixture();let injected=false;
  const fetcher=async(url,options)=>{
    const res=await f.fetcher(url,options);
    if(!injected&&String(url).endsWith('/auth/register')){f.injectOriginal();injected=true;}
    return res;
  };
  await assert.rejects(initializeDemo(cfg,{fetcher,save:async()=>{},apiBase:'http://127.0.0.1:9002',origin:'http://127.0.0.1:9001'}));
  assert.equal(cfg.ready,false);assert.equal(cfg.workspace.id,null);
  assert.equal(f.users.size,1);
  assert.ok(!f.requests.some(r=>r.path==='/workspaces'&&r.method==='POST'));
  assert.ok(!f.requests.some(r=>r.path.includes('/invitations')));
});
