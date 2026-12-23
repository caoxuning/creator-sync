import 'server-only';

// 开发环境登录预填：仅当 NODE_ENV=development 且请求来自本机回环地址时，
// 读取 .private/dev-login.json（git 忽略，不进生产追踪）里的本地预览账号。
// 生产构建/非本机访问一律返回 null；文件缺失或格式不对也静默返回 null。
// 凭据只作为 defaultValue 种子进入开发页面，不写日志、不进任何公开接口。
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { existsSync } from 'node:fs';

export type DevPrefill = { email: string; password: string };

const loopbacks = new Set(['127.0.0.1', 'localhost', '[::1]']);

function webRoot(): string {
  const root = resolve(process.cwd(), 'apps/web');
  return existsSync(resolve(root, 'package.json')) ? root : process.cwd();
}

export async function devLoginPrefill(host: string | null): Promise<DevPrefill | null> {
  if (process.env.NODE_ENV !== 'development') return null;
  if (!host) return null;
  const hostname = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0];
  if (!loopbacks.has(hostname)) return null;
  try {
    const path = join(webRoot(), '.private', 'dev-login.json');
    const raw = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
    if (typeof raw.email !== 'string' || typeof raw.password !== 'string') return null;
    if (!/^[^\s@]+@[^\s@]+$/.test(raw.email) || raw.password.length < 10 || raw.password.length > 128) return null;
    return { email: raw.email, password: raw.password };
  } catch {
    return null;
  }
}
