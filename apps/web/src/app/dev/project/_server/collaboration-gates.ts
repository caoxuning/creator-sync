import {createHash} from 'node:crypto';
import {lstat,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const shared=['apps/api/app/models.py','apps/api/app/dependencies.py','apps/api/app/services/common.py','apps/api/app/services/brand_common.py','apps/web/src/lib/api.ts','tests/e2e/helpers/platform-api.ts','scripts/isolated-platform-api.py','apps/api/tests/conftest.py','apps/api/tests/test_catalog.py','apps/api/tests/test_brand.py','apps/api/tests/test_cooperations.py','apps/api/tests/test_creator_production.py'];
export const collaborationFiles={
 L:[...shared,'apps/api/app/resource_models.py','apps/api/app/resource_schemas.py','apps/api/app/services/resource_scheduling.py','apps/api/app/routes/resource_scheduling.py','apps/web/src/components/resource-scheduling/booking-editor.tsx','apps/web/src/components/resource-scheduling/content.tsx','apps/web/src/components/resource-scheduling/resource-editor.tsx','apps/web/src/components/resource-scheduling/requests.ts','apps/api/tests/test_resource_scheduling.py','apps/api/tests/test_acceptance_l_20261117.py','tests/e2e/acceptance-l-20261117.spec.ts'],
 M:[...shared,'apps/api/app/finance_models.py','apps/api/app/finance_schemas.py','apps/api/app/services/finance.py','apps/api/app/services/finance_evidence.py','apps/api/app/routes/finance.py','apps/web/src/components/finance/content.tsx','apps/web/src/components/finance/requests.ts','apps/web/src/components/finance-evidence/receipt-panel.tsx','apps/web/src/components/finance-evidence/change-panel.tsx','apps/api/tests/test_finance.py','apps/api/tests/test_finance_evidence.py','apps/api/tests/test_acceptance_m_20261117.py','tests/e2e/acceptance-m-20261117.spec.ts'],
} as const;

export async function readCollaborationGates(root:string):Promise<Record<'L'|'M',boolean>>{
 const result={L:false,M:false};
 let stamp;
 try{
  const path=resolve(root,'docs/acceptance/LM-collaboration-gate.json');
  stamp=JSON.parse(await readFile(/* turbopackIgnore: true */ path,'utf8'));
  if(stamp.schema_version!==1||!Number.isFinite(Date.parse(stamp.verified_at)))return result;
 }catch{return result;}
 for(const code of ['L','M'] as const){
  const record=stamp.packages?.[code];
  if(record?.decision!=='accepted'||record.apiVerified!==true||record.browserVerified!==true||record.reviewed!==true)continue;
  try{
   let valid=true;
   for(const source of collaborationFiles[code]){
    const file=resolve(root,source),info=await lstat(file);
    if(!info.isFile()||info.isSymbolicLink()||info.size>4*1024*1024||record.artifacts?.[source]!==createHash('sha256').update(await readFile(/* turbopackIgnore: true */ file)).digest('hex')){valid=false;break;}
   }
   result[code]=valid;
  }catch{/* A missing artifact cannot certify this package or invalidate another. */}
 }
 return result;
}
