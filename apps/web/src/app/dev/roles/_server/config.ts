import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export const roleKeys = ['owner', 'admin', 'member', 'viewer'] as const;
export type DemoRole = typeof roleKeys[number];
export type DemoKind = 'client' | 'creator';
export function assertDemoKind(value: unknown): asserts value is DemoKind {
  if (value !== 'client' && value !== 'creator') throw Error('Invalid demo kind');
}
export type DemoAccount = {
  email: string; password: string; name: string; userId: string | null; invitationToken: string | null; joined: boolean;
};
export type DemoConfig = {
  version: 1; instance: string; ready: boolean;
  workspace: {id: string | null; name: string};
  accounts: Record<DemoRole, DemoAccount>;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
function exact(value: unknown, keys: readonly string[]): asserts value is Record<string, unknown> {
  if (!record(value) || Object.keys(value).toSorted().join(',') !== keys.toSorted().join(',')) throw Error('Invalid private config');
}
export function validateConfig(value: unknown, complete = false): DemoConfig {
  exact(value, ['version','instance','ready','workspace','accounts']);
  if (value.version !== 1 || typeof value.instance !== 'string' || !/^[a-f0-9]{32}$/.test(value.instance) || typeof value.ready !== 'boolean') throw Error('Invalid private config');
  exact(value.workspace, ['id','name']);
  if (value.workspace.name !== `Role acceptance ${value.instance}` || !(value.workspace.id === null || typeof value.workspace.id === 'string' && uuid.test(value.workspace.id))) throw Error('Invalid demo workspace');
  exact(value.accounts, roleKeys);
  const ids = new Set();
  for (const role of roleKeys) {
    const account = value.accounts[role];
    exact(account, ['email','password','name','userId','invitationToken','joined']);
    if (account.email !== `dev-role-${role}-${value.instance}@example.com` ||
      typeof account.password !== 'string' || account.password.length < 24 || account.password.length > 128 || /[\x00-\x20\x7f]/.test(account.password) ||
      typeof account.name !== 'string' || !account.name.trim() || account.name.length > 80 || /[\x00-\x1f\x7f]/.test(account.name) ||
      !(account.userId === null || typeof account.userId === 'string' && uuid.test(account.userId)) ||
      typeof account.joined !== 'boolean' ||
      !(account.invitationToken === null || typeof account.invitationToken === 'string' && /^[\w-]{32,256}$/.test(account.invitationToken))) throw Error('Invalid demo account');
    if (account.userId) {
      if (ids.has(account.userId)) throw Error('Duplicate demo account');
      ids.add(account.userId);
    }
    if ((complete || value.ready) && (!account.userId || account.invitationToken || !account.joined)) throw Error('Incomplete private config');
  }
  if ((complete || value.ready) && (!value.ready || !value.workspace.id)) throw Error('Incomplete private config');
  return value as unknown as DemoConfig;
}
export const privatePaths = (webRoot: string, kind: DemoKind = 'client') => {
  assertDemoKind(kind);
  return {directory: join(resolve(webRoot), '.private'), config: join(resolve(webRoot), '.private', kind === 'creator' ? 'dev-creator-roles.json' : 'dev-roles.json')};
};

export async function assertPrivateDirectory(webRoot: string) {
  const {directory} = privatePaths(webRoot);
  const stat = await lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink() || await realpath(/* turbopackIgnore: true */ directory) !== join(await realpath(/* turbopackIgnore: true */ webRoot), '.private')) throw Error('Unsafe private directory');
}
export async function loadConfig(webRoot: string, kind: DemoKind = 'client'): Promise<DemoConfig | null> {
  const paths = privatePaths(webRoot, kind);
  try {
    await assertPrivateDirectory(webRoot);
    const stat = await lstat(paths.config);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 32768) throw Error('Unsafe private file');
    const file = await open(/* turbopackIgnore: true */ paths.config, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const current = await file.stat();
      if (current.ino !== stat.ino || current.size > 32768) throw Error('Private file changed');
      return validateConfig(JSON.parse(await file.readFile('utf8')));
    } finally { await file.close(); }
  } catch (error) {
    if (record(error) && error.code === 'ENOENT') return null;
    throw Error('Private configuration unavailable');
  }
}
