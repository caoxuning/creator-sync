import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import * as filesystem from 'node:fs/promises';
import { mkdir, open, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { roleKeys, validateConfig, loadConfig, privatePaths, assertPrivateDirectory, assertDemoKind } from '../apps/web/src/app/dev/roles/_server/config.ts';
import { backendBase, localOrigin } from '../apps/web/src/app/dev/roles/_server/service.ts';

const names = {owner:'验收所有者',admin:'验收管理员',member:'验收制作成员',viewer:'验收只读成员'};
export function createConfig({kind = 'client'} = {}) {
  assertDemoKind(kind);
  const instance = randomBytes(16).toString('hex');
  return {
    version:1, instance, ready:false, workspace:{id:null,name:`Role acceptance ${instance}`},
    accounts:Object.fromEntries(roleKeys.map(role=>[role,{
      email:`dev-role-${role}-${instance}@example.com`,password:randomBytes(36).toString('base64url'),
      name:kind === 'creator' ? `创作者${names[role]}` : names[role],userId:null,invitationToken:null,joined:false,
    }])),
  };
}

export async function createAtomicSaver(webRoot, {fs = filesystem, kind = 'client'} = {}) {
  const paths = privatePaths(webRoot, kind);
  const sameIdentity = (a,b) => a.dev===b.dev && a.ino===b.ino && a.uid===b.uid && a.gid===b.gid && a.mode===b.mode;
  const sameFile = (a,b) => sameIdentity(a,b) && a.nlink===b.nlink && a.size===b.size && a.mtimeNs===b.mtimeNs;
  function regular(stat) {
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink!==1n || stat.size>32768n) throw Error('Unsafe private file.');
    return stat;
  }
  await assertPrivateDirectory(webRoot);
  const directory = await fs.lstat(paths.directory,{bigint:true});
  async function checkDirectory() {
    await assertPrivateDirectory(webRoot);
    if (!sameIdentity(directory,await fs.lstat(paths.directory,{bigint:true}))) throw Error('Private directory changed.');
  }
  async function currentFile() {
    let stat;
    try {stat=regular(await fs.lstat(paths.config,{bigint:true}));} catch (error) {
      if (error.code==='ENOENT') return null;
      throw error;
    }
    const handle=await fs.open(paths.config,constants.O_RDONLY | (constants.O_NOFOLLOW??0));
    try {
      if (!sameFile(stat,regular(await handle.stat({bigint:true})))) throw Error('Private file changed.');
      return stat;
    } finally {await handle.close();}
  }
  let expected=await currentFile();
  await checkDirectory();
  let saving=false;
  return async function save(value) {
    validateConfig(value);
    if (saving) throw Error('Private checkpoint already in progress.');
    saving=true;
    let file;let owned;let temporary;
    async function checkDestination() {
      await checkDirectory();
      const current=await currentFile();
      if (expected===null ? current!==null : current===null || !sameFile(expected,current)) throw Error('Private file changed.');
    }
    try {
      await checkDestination();
      temporary=resolve(paths.directory,`${kind === 'creator' ? 'dev-creator-roles' : 'dev-roles'}.${randomBytes(16).toString('hex')}.tmp`);
      file=await fs.open(temporary,'wx',0o600);
      owned=regular(await file.stat({bigint:true}));
      await checkDirectory();
      await file.writeFile(JSON.stringify(value,null,2),'utf8');
      await file.sync();
      const written=regular(await file.stat({bigint:true}));
      if (!sameIdentity(owned,written)) throw Error('Private temporary file changed.');
      await file.close();file=null;
      if (!sameFile(written,regular(await fs.lstat(temporary,{bigint:true})))) throw Error('Private temporary file changed.');
      await checkDestination();
      // Native same-directory replacement leaves the previous checkpoint intact on failure.
      await fs.rename(temporary,paths.config);
      temporary=null;
      expected=written;
    } finally {
      try {await file?.close();} finally {
        try {
          if (temporary && owned) {
            await checkDirectory();
            const stat=await fs.lstat(temporary,{bigint:true});
            if (stat.isFile() && !stat.isSymbolicLink() && stat.nlink===1n && sameIdentity(owned,stat)) await fs.unlink(temporary);
          }
        } catch {
          // A changed directory or temporary path is not ours to clean up.
        } finally {saving=false;}
      }
    }
  };
}

export async function initializeDemo(config, {save, fetcher = fetch, apiBase, origin, kind = 'client'}) {
  assertDemoKind(kind);
  validateConfig(config);
  apiBase = localOrigin(apiBase); origin = localOrigin(origin);
  async function api(path, cookie, body, allowFailure = false) {
    const result = await fetcher(`${apiBase}/api/v1${path}`, {
      method:body ? 'POST' : 'GET', cache:'no-store', redirect:'error', signal:AbortSignal.timeout(15000),
      headers:{Origin:origin,...(cookie ? {Cookie:cookie} : {}),...(body ? {'Content-Type':'application/json'} : {})},
      ...(body ? {body:JSON.stringify(body)} : {}),
    });
    if (!allowFailure && !result.ok) throw Error(`Normal API operation failed (${result.status}); no credentials or permissions were reset.`);
    return result;
  }
  async function checkpoint() { validateConfig(config); await save(config); }
  async function login(role) {
    const account = config.accounts[role];
    const credentials = {email:account.email,password:account.password};
    let result = await api('/auth/login',null,credentials,true);
    if (result.status === 401 && !account.userId && !config.ready) {
      const registered = await api('/auth/register',null,{...credentials,name:account.name},true);
      // A lost registration response is recovered only with the same saved password.
      if (!registered.ok && registered.status !== 409) throw Error(`Registration failed (${registered.status}).`);
      result = await api('/auth/login',null,credentials);
    }
    if (!result.ok) throw Error(`Demo login failed (${result.status}); existing passwords are never reset.`);
    const cookies = result.headers.getSetCookie().filter(value=>value.startsWith('bcp_session='));
    if (cookies.length !== 1 || !/^bcp_session=[\w-]{32,256};/.test(cookies[0])) throw Error('Normal login did not issue a valid session.');
    const cookie = cookies[0].split(';')[0];
    const user = await (await api('/auth/me',cookie)).json();
    if (user.email !== account.email || account.userId && user.id !== account.userId) throw Error('Demo identity mismatch.');
    if (!account.userId) {account.userId=user.id;await checkpoint();}
    return cookie;
  }
  async function spaces(cookie) {
    const result = await (await api('/workspaces',cookie)).json();
    if (!Array.isArray(result.items) || result.items.length > 1) throw Error('Demo identity has unexpected workspaces; nothing was changed.');
    return result.items;
  }
  function verifySpace(space,role) {
    if (space.id !== config.workspace.id || space.kind !== kind || space.role !== role) throw Error('Workspace or role changed; nothing was repaired.');
  }
  const owner = await login('owner');
  const owned = await spaces(owner);
  if (!config.workspace.id) {
    if (owned.length && (owned[0].kind !== kind || owned[0].role !== 'owner' || owned[0].name !== config.workspace.name)) throw Error('Refusing an existing non-demo workspace.');
    const space = owned[0] ?? await (await api('/workspaces',owner,{name:config.workspace.name,kind,description:'独立四角色本地验收；不写入原工作区。'})).json();
    config.workspace.id=space.id;await checkpoint();
    verifySpace(space,'owner');
  } else {
    if (owned.length !== 1) throw Error('Demo workspace is missing; it will not be recreated.');
    verifySpace(owned[0],'owner');
  }
  config.accounts.owner.joined=true;await checkpoint();
  const path = `/workspaces/${config.workspace.id}`;
  async function recoverInvitation(role, cookie) {
    const account=config.accounts[role];
    async function verifyRecoveryWorkspace() {
      if (config.ready || account.joined || !account.userId) throw Error('Invitation recovery is only for an unfinished demo identity.');
      const owned=await spaces(owner);
      if (owned.length!==1 || owned[0].name!==config.workspace.name) throw Error('Unfinished demo workspace changed; no invitation was revoked.');
      verifySpace(owned[0],'owner');
      if ((await spaces(cookie)).length) throw Error('Demo identity already has a membership; no invitation was revoked.');
      const members=await (await api(`${path}/members`,owner)).json();
      if (!Array.isArray(members.items) || !members.items.length || members.items.length>4 ||
          new Set(members.items.map(member=>member.user_id)).size!==members.items.length ||
          !members.items.some(member=>member.user_id===config.accounts.owner.userId && member.role==='owner') ||
          !members.items.every(member=>roleKeys.some(key=>member.user_id===config.accounts[key].userId && member.email===config.accounts[key].email && member.role===key)) ||
          members.items.some(member=>member.user_id===account.userId || member.email===account.email)) throw Error('Demo membership changed; no invitation was revoked.');
    }
    await verifyRecoveryWorkspace();
    const invitations=await (await api(`${path}/invitations`,owner)).json();
    if (!Array.isArray(invitations.items)) throw Error('Invitation list unavailable.');
    const pending=invitations.items.filter(invitation=>invitation.email===account.email && invitation.status==='pending');
    if (pending.length!==1 || pending[0].role!==role ||
        typeof pending[0].id!=='string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pending[0].id) ||
        !(Date.parse(pending[0].expires_at)>Date.now())) throw Error('No exact pending demo invitation can be recovered.');
    await verifyRecoveryWorkspace();
    await api(`${path}/invitations/${pending[0].id}/revoke`,owner,{});
    return (await api(`${path}/invitations`,owner,{email:account.email,role})).json();
  }
  for (const role of roleKeys.filter(key=>key!=='owner')) {
    const account = config.accounts[role];const cookie=await login(role);const memberships=await spaces(cookie);
    if (memberships.length) {
      verifySpace(memberships[0],role);
    } else {
      if (config.ready || account.joined) throw Error('Demo membership was removed; it will not be restored.');
      if (!account.invitationToken) {
        const issued=await api(`${path}/invitations`,owner,{email:account.email,role},true);
        let invitation;
        if (issued.ok) invitation=await issued.json();
        else if (issued.status===409 && (await issued.json()).error?.code==='invitation_exists') invitation=await recoverInvitation(role,cookie);
        else throw Error(`Invitation creation failed (${issued.status}); no invitation was repaired.`);
        account.invitationToken=invitation.token;await checkpoint();
      }
      const accepted=await (await api('/invitations/accept',cookie,{token:account.invitationToken})).json();
      verifySpace(accepted,role);
    }
    account.joined=true;account.invitationToken=null;await checkpoint();
  }
  const members=await (await api(`${path}/members`,owner)).json();
  if (!Array.isArray(members.items) || members.items.length !== 4 || !roleKeys.every(role=>members.items.some(member=>member.user_id===config.accounts[role].userId && member.email===config.accounts[role].email && member.role===role))) throw Error('Demo workspace must contain exactly the four configured real identities.');
  config.ready=true;await checkpoint();
  return config.workspace.id;
}

async function main() {
  const args=process.argv.slice(2);
  if (!args.length || args.includes('--help')) {
    console.log('Local four-real-role acceptance workspace (Node 24+).');
    console.log('Initialize/resume: node scripts/dev-role-demo.mjs --init --confirm-new-workspace');
    console.log('Creator initialize/resume: node scripts/dev-role-demo.mjs --init --confirm-new-workspace --creator');
    console.log('This creates a NEW isolated brand workspace, never joins an existing workspace.');
    console.log('Uses trusted API_BASE_URL (default http://127.0.0.1:8000) and WEB_BASE_URL (default http://127.0.0.1:9001).');
    console.log('Only private file: apps/web/.private/dev-roles.json. Never delete it to retry; rerun resumes without resets.');
    console.log('With --creator: NEW isolated creator workspace; only apps/web/.private/dev-creator-roles.json and dev-creator-roles.lock.');
    return;
  }
  const kind=args.includes('--creator') ? 'creator' : 'client';
  const expected=['--init','--confirm-new-workspace',...(kind==='creator'?['--creator']:[])];
  if (args.length!==expected.length || !expected.every(arg=>args.includes(arg))) throw Error('Explicit --init --confirm-new-workspace is required; only --creator may be added.');
  if (process.env.NODE_ENV && process.env.NODE_ENV!=='development') throw Error('Initialization is local development only.');
  const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');const webRoot=resolve(root,'apps/web');
  const apiBase=backendBase(process.env);const origin=localOrigin(process.env.WEB_BASE_URL??'http://127.0.0.1:9001');
  const paths=privatePaths(webRoot,kind);
  const ignored=spawnSync('git',['check-ignore','--quiet','--',kind==='creator'?'apps/web/.private/dev-creator-roles.json':'apps/web/.private/dev-roles.json'],{cwd:root,stdio:'ignore'});
  if (ignored.status!==0) throw Error('Private config must be Git-ignored before initialization.');
  await mkdir(paths.directory,{recursive:true,mode:0o700});await assertPrivateDirectory(webRoot);
  const lockPath=resolve(paths.directory,kind==='creator'?'dev-creator-roles.lock':'dev-roles.lock');
  let lock;
  try {lock=await open(lockPath,'wx',0o600);} catch {throw Error('Initializer lock exists; verify no other initializer is running before removing only the lock.');}
  try {
    const save=await createAtomicSaver(webRoot,{kind});
    let config=await loadConfig(webRoot,kind);
    if (!config) {config=createConfig({kind});await save(config);}
    await initializeDemo(config,{save,apiBase,origin,kind});
    console.log('Four real demo identities verified in the isolated workspace.');
    console.log(`Open ${origin}/dev/${kind==='creator'?'creator-roles':'roles'}. No web restart is required. No passwords or tokens are printed.`);
  } finally {await lock.close();await rm(lockPath);}
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(()=>{
    // Do not print exception objects: fetch/validation errors may contain credentials.
    console.error('Demo initialization stopped. Check API readiness and private config; rerun the same command to resume. No password, role or business data reset was attempted.');
    process.exitCode=1;
  });
}
