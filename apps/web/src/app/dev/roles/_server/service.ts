import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { workspaceHome } from '../../../../lib/workspace-entry.ts';
import { roleKeys, loadConfig, validateConfig, assertDemoKind, type DemoRole, type DemoKind } from './config.ts';

type Environment = {NODE_ENV?: string; API_BASE_URL?: string; DEV_ROLES_PORT?: string};
type Dependencies = {kind?: DemoKind; env?: Environment; readConfig?: () => Promise<unknown>; fetcher?: typeof fetch};
const labels: Record<DemoRole,string> = {owner:'所有者',admin:'管理员',member:'成员',viewer:'只读成员'};
const loopbacks = ['127.0.0.1', 'localhost', '[::1]'];
export function localOrigin(value: string, port?: string): string {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !loopbacks.includes(url.hostname) || url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
    (port && url.port !== port) || value.replace(/\/$/,'') !== url.origin) throw Error('Invalid local origin');
  return url.origin;
}
export function backendBase(env: Environment): string {
  return localOrigin(env.API_BASE_URL ?? 'http://127.0.0.1:8000');
}
export function guard(headers: Headers, method: string, env: Environment): string | null {
  if (env.NODE_ENV !== 'development') return null;
  const port = env.DEV_ROLES_PORT ?? '9001';
  if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535) return null;
  const host = headers.get('host');
  if (!loopbacks.some(name => host === `${name}:${port}`)) return null;
  const origin = `http://${host}`;
  if (headers.get('origin') !== origin && (method === 'POST' || headers.has('origin'))) return null;
  const site = headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return null;
  return origin;
}
export function webRoot(): string {
  const root = resolve(process.cwd(), 'apps/web');
  return existsSync(resolve(root,'package.json')) ? root : process.cwd();
}
export async function enabledConfig(headers: Headers, method: string, env: Environment = process.env, read: () => Promise<unknown> = () => loadConfig(webRoot())) {
  const origin = guard(headers, method, env);
  if (!origin) return null;
  try {
    const base = backendBase(env);
    const config = validateConfig(await read(), true);
    return {origin,base,config};
  } catch { return null; }
}
const response = (data: unknown, status = 200) => Response.json(data, {status, headers: {
  'Cache-Control':'no-store, max-age=0', 'Vary':'Host, Origin, Cookie', 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
}});
function sessionCookie(headers: Headers) {
  const values = headers.getSetCookie();
  const sessions = values.filter(value => value.startsWith('bcp_session='));
  if (sessions.length !== 1) throw Error('Invalid session');
  const cookie = sessions[0];
  if (!/^bcp_session=[\w-]{32,256};/.test(cookie) || !/;\s*HttpOnly(?:;|$)/i.test(cookie) || !/;\s*Path=\/(?:;|$)/i.test(cookie) ||
    !/;\s*SameSite=lax(?:;|$)/i.test(cookie) || /;\s*Domain=|;\s*Max-Age=(?:0|-)/i.test(cookie)) throw Error('Invalid session');
  return cookie;
}
function incomingSession(headers: Headers): string | null {
  const matches = (headers.get('cookie') ?? '').split(';').map(s=>s.trim()).filter(s=>s.startsWith('bcp_session='));
  return matches.length === 1 && /^bcp_session=[\w-]{32,256}$/.test(matches[0]) ? matches[0] : null;
}
export function createDevRolesHandler({kind = 'client', env = process.env, readConfig = () => loadConfig(webRoot(), kind), fetcher = fetch}: Dependencies = {}) {
  assertDemoKind(kind);
  return async function handle(request: Request): Promise<Response> {
    const enabled = await enabledConfig(request.headers, request.method, env, readConfig);
    if (!enabled) return response({error:'not_found'},404);
    const {config,origin,base} = enabled;
    async function backend(path: string, cookie?: string, body?: unknown) {
      const res = await fetcher(`${base}/api/v1${path}`, {
        method:body ? 'POST' : 'GET', redirect:'error', cache:'no-store', signal:AbortSignal.timeout(10000),
        headers:{Origin:origin, ...(cookie ? {Cookie:cookie} : {}), ...(body ? {'Content-Type':'application/json'} : {})},
        ...(body ? {body:JSON.stringify(body)} : {}),
      });
      if (!res.ok || res.status >= 300) throw Error('Backend verification failed');
      return res;
    }
    async function verified(cookie: string, expected?: DemoRole): Promise<DemoRole> {
      const user = await (await backend('/auth/me',cookie)).json();
      const role = roleKeys.find(key => config.accounts[key].userId === user.id && config.accounts[key].email === user.email);
      if (!role || expected && expected !== role) throw Error('Identity mismatch');
      const spaces = await (await backend('/workspaces',cookie)).json();
      if (!Array.isArray(spaces.items) || spaces.items.length !== 1 || spaces.items[0].id !== config.workspace.id || spaces.items[0].kind !== kind || spaces.items[0].role !== role) throw Error('Workspace mismatch');
      return role;
    }
    if (request.method === 'GET') {
      let currentRole: DemoRole | null = null;
      const cookie = incomingSession(request.headers);
      if (cookie) { try { currentRole = await verified(cookie); } catch {} }
      return response({workspaceId:config.workspace.id, roles:roleKeys.map(key=>({key,label:labels[key],name:config.accounts[key].name})),
        currentRole, currentName:currentRole ? config.accounts[currentRole].name : null});
    }
    if (request.method !== 'POST') return response({error:'method_not_allowed'},405);
    let role: DemoRole;
    try {
      if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '')) throw Error();
      const text = await request.text();
      if (text.length > 128) throw Error();
      const data = JSON.parse(text);
      if (!data || Object.keys(data).length !== 1 || !roleKeys.includes(data.role)) throw Error();
      role = data.role;
    } catch { return response({error:'invalid_role'},400); }
    try {
      const account = config.accounts[role];
      const login = await backend('/auth/login',undefined,{email:account.email,password:account.password});
      const cookie = sessionCookie(login.headers);
      await verified(cookie.split(';')[0],role);
      const res = response({destination:workspaceHome({id:config.workspace.id!,kind,role})});
      res.headers.set('Set-Cookie',cookie);
      return res;
    } catch { return response({error:'demo_login_failed'},502); }
  };
}
