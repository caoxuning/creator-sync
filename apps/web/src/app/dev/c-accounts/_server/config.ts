import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { assertPrivateDirectory } from '../../roles/_server/config.ts';

export const slots = ['brand','creatorA','creatorB','platform'] as const;
export type Slot = typeof slots[number];
type Account = {email:string;password:string;userId:string;workspaceId:string|null};
export type Config = {version:1;instance:string;schema:string;apiBase:string;webOrigin:string;accounts:Record<Slot,Account>};
function exact(v:unknown, keys:readonly string[]): asserts v is Record<string,unknown> {
  if (!v || typeof v!=='object' || Array.isArray(v) || Object.keys(v).toSorted().join(',')!==keys.toSorted().join(',')) throw Error('Invalid private fixture');
}
export function validateConfig(v:unknown):Config {
  exact(v,['version','instance','schema','apiBase','webOrigin','accounts']);
  if(v.version!==1 || typeof v.instance!=='string' || !/^[a-f0-9]{32}$/.test(v.instance) || v.schema!==`test_${v.instance}` || v.apiBase!=='http://127.0.0.1:9052' || v.webOrigin!=='http://localhost:9051') throw Error('Invalid fixture boundary');
  exact(v.accounts,slots);const ids=new Set(),spaces=new Set();
  const uuid=(x:unknown)=>typeof x==='string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
  for(const slot of slots){const a=v.accounts[slot];exact(a,['email','password','userId','workspaceId']);
    if(a.email!==`c-${slot.toLowerCase()}-${v.instance}@example.com` || typeof a.password!=='string' || !/^[\w-]{40,128}$/.test(a.password) || !uuid(a.userId) || ids.has(a.userId) || (slot==='platform'?a.workspaceId!==null:!uuid(a.workspaceId)||spaces.has(a.workspaceId))) throw Error('Invalid fixture account');
    ids.add(a.userId);if(a.workspaceId)spaces.add(a.workspaceId);
  }
  return v as unknown as Config;
}
export async function loadConfig(webRoot:string):Promise<Config> {
  await assertPrivateDirectory(webRoot);
  const path=resolve(webRoot,'.private/c-accounts-localhost.json');const before=await lstat(path);
  if(!before.isFile() || before.isSymbolicLink() || before.nlink!==1 || before.size>16384 || await realpath(/* turbopackIgnore: true */ path)!==path) throw Error('Unsafe fixture file');
  if(process.platform==='win32'){
    const result=spawnSync('C:\\Program Files\\PowerShell\\7\\pwsh.exe',['-NoLogo','-NoProfile','-NonInteractive','-File',resolve(webRoot,'../../scripts/c-demo-private.ps1'),'-Check'],{env:{...process.env,C_DEMO_PRIVATE_PATH:path},stdio:'ignore',windowsHide:true});
    if(result.status!==0)throw Error('Unsafe fixture permissions');
  }else if(before.uid!==process.getuid?.() || (before.mode & 0o077)!==0)throw Error('Unsafe fixture permissions');
  const file=await open(/* turbopackIgnore: true */ path,constants.O_RDONLY | (constants.O_NOFOLLOW??0));
  try{const now=await file.stat();if(now.ino!==before.ino || now.dev!==before.dev || now.nlink!==1 || now.size!==before.size)throw Error('Fixture changed');return validateConfig(JSON.parse(await file.readFile('utf8')));}finally{await file.close();}
}
