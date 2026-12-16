import {createHash} from 'node:crypto';
import {lstat,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const shared=['apps/api/app/models.py','apps/api/app/dependencies.py','apps/api/app/services/common.py','apps/api/tests/conftest.py','apps/api/tests/_migration_head.py','apps/web/src/lib/api.ts','apps/web/src/lib/generated-api.d.ts','tests/e2e/helpers/platform-api.ts'];
export const remainingFiles={
 N:[...shared,'apps/api/app/library_models.py','apps/api/app/services/accepted_library.py','apps/api/app/routes/accepted_library.py','apps/web/src/components/accepted-library/content.tsx','apps/web/src/components/accepted-library/domain.ts','apps/api/tests/test_accepted_library.py','apps/api/tests/test_acceptance_n_20261117.py','tests/e2e/acceptance-n-20261117.spec.ts'],
 O:[...shared,'apps/api/app/messaging_models.py','apps/api/app/services/messaging.py','apps/api/app/services/inbox.py','apps/web/src/components/messaging/thread.tsx','apps/web/src/components/messaging/workbench.tsx','apps/web/src/components/inbox/page.tsx','apps/api/tests/test_messaging.py','apps/api/tests/test_inbox.py','apps/api/tests/test_acceptance_o_20261117.py','tests/e2e/acceptance-o-20261117.spec.ts'],
 P:[...shared,'apps/api/app/services/reporting.py','apps/api/app/services/platform_accounts.py','apps/api/app/services/platform_operations.py','apps/api/app/services/public_governance.py','apps/api/app/services/complaints.py','apps/web/src/components/reporting/page.tsx','apps/api/tests/test_reporting.py','apps/api/tests/test_acceptance_p_20261117.py','tests/e2e/reporting-termination.spec.ts','tests/e2e/acceptance-p-20261117.spec.ts'],
} as const;
export async function readRemainingGates(root:string):Promise<Record<'N'|'O'|'P',boolean>>{
 const result={N:false,O:false,P:false};let stamp;
 try{const path=resolve(root,'docs/acceptance/NOP-closure-gate.json');stamp=JSON.parse(await readFile(/* turbopackIgnore: true */ path,'utf8'));if(stamp.schema_version!==1||!Number.isFinite(Date.parse(stamp.verified_at)))return result;}catch{return result;}
 for(const code of ['N','O','P'] as const){
  const r=stamp.packages?.[code];if(r?.decision!=='accepted'||r.apiVerified!==true||r.browserVerified!==true||r.reviewed!==true)continue;
  try{let valid=true;for(const source of remainingFiles[code]){const path=resolve(root,source),info=await lstat(path);if(!info.isFile()||info.isSymbolicLink()||info.size>4*1024*1024||r.artifacts?.[source]!==createHash('sha256').update(await readFile(/* turbopackIgnore: true */ path)).digest('hex')){valid=false;break;}}result[code]=valid;}catch{/* No certificate is inferred from absent artifacts. */}
 }
 return result;
}
