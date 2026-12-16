import {createHash} from 'node:crypto';
import {lstat,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

export const accountFiles=[
  'apps/api/app/models.py','apps/api/app/schemas.py','apps/api/app/policies.py',
  'apps/api/app/security.py','apps/api/app/dependencies.py','apps/api/app/db.py',
  'apps/api/app/routes/auth.py','apps/api/app/routes/workspaces.py','apps/api/app/routes/invitations.py',
  'apps/api/app/services/accounts.py','apps/api/app/services/workspaces.py','apps/api/app/services/invitations.py',
  'apps/api/migrations/versions/0027_invitation_decline.py','apps/api/tests/test_invitation_decline.py',
  'apps/web/src/components/invite.tsx','apps/web/src/components/ui.tsx',
  'apps/web/src/lib/domain.ts','apps/web/src/lib/api.ts','apps/web/src/lib/generated-api.d.ts',
  'scripts/verify-c-package.ps1','tests/e2e/invitation-decline.spec.ts',
  'scripts/start-c-demo.ps1','scripts/stop-c-demo.ps1','scripts/c-demo-api.py',
  'scripts/c-demo-private.ps1','scripts/c-demo-process.ps1','scripts/test_c_demo.py',
  'apps/web/src/app/dev/c-accounts/page.tsx','apps/web/src/app/dev/c-accounts/session/route.ts',
  'apps/web/src/app/dev/c-accounts/_server/config.ts','apps/web/src/app/dev/c-accounts/_server/service.ts',
  'apps/web/src/app/dev/c-accounts/selector.tsx','apps/web/src/app/dev/c-accounts/selector.css',
  'apps/web/tests/c-accounts.test.mjs','tests/e2e/c-demo-accounts.spec.ts',
];

// C's dated account/authorization evidence does not certify complete business roles.
export async function readAccountGate(root:string):Promise<boolean>{
  try{
    const file=resolve(root,'docs/acceptance/C-account-gate.json');
    const stamp=JSON.parse(await readFile(/* turbopackIgnore: true */ file,'utf8'));
    if(stamp.schema_version!==1||stamp.package!=='C'||stamp.scope!=='accounts'||stamp.decision!=='accepted'||!Number.isFinite(Date.parse(stamp.verified_at)))return false;
    const core=stamp.core;
    if(core?.passed!==true||core.apiVerified!==true||core.browserVerified!==true||core.nodeVerified!==true||core.apiSkipped!==0||!Number.isInteger(core.apiTests)||core.apiTests<1)return false;
    if(stamp.demoVerified!==true||stamp.policy!=='team-shared-2026-10-28')return false;
    for(const path of accountFiles){
      const file=resolve(root,path),info=await lstat(file);
      if(!info.isFile()||info.isSymbolicLink()||info.size>4*1024*1024)return false;
      if(stamp.artifacts?.[path]!==createHash('sha256').update(await readFile(/* turbopackIgnore: true */ file)).digest('hex'))return false;
    }
    return true;
  }catch{return false;}
}
