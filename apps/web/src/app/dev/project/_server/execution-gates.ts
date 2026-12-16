import {createHash} from 'node:crypto';
import {lstat,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

export const executionFiles={
 G:['apps/api/app/models.py','apps/api/app/cooperation_schemas.py','apps/api/app/services/cooperations.py','apps/api/app/services/inbox.py','apps/api/app/services/marketplace.py','apps/api/app/routes/cooperations.py','apps/api/migrations/versions/0031_quote_validity.py','apps/api/migrations/versions/0032_quote_line_items.py','apps/web/src/lib/api.ts','apps/web/src/lib/generated-api.d.ts','apps/web/src/components/cooperations/types.ts','apps/web/src/components/cooperations/domain.ts','apps/web/src/components/cooperations/detail.tsx','apps/web/src/components/cooperations/list.tsx','apps/web/src/components/cooperations/use-write.ts','apps/web/src/components/cooperations/quote-lines.tsx','apps/web/src/components/cooperations/candidate-filters.tsx','apps/web/src/components/cooperations/comparison.tsx','apps/web/src/components/cooperations/cooperations.css','apps/web/src/components/brand-workflow/brand-cooperations.tsx','apps/web/src/components/marketplace/brand-demands.tsx','apps/web/src/components/marketplace/acquisition.tsx','apps/api/tests/test_package_g.py','apps/api/tests/test_cooperations.py','tests/e2e/package-g.spec.ts','apps/web/tests/ghi-api-errors.test.mjs'],
 H:['apps/api/app/models.py','apps/api/app/routes/production.py','apps/api/app/services/creator_production_common.py','apps/api/app/services/brand_common.py','apps/api/app/services/accepted_library.py','apps/api/app/routes/accepted_library.py','apps/api/app/library_schemas.py','apps/api/app/services/brand_projects.py','apps/api/app/services/brand_closure.py','apps/api/app/services/creator_production.py','apps/api/app/services/project_milestones.py','apps/api/app/brand_schemas.py','apps/api/app/production_schemas.py','apps/web/src/components/brand-workflow/projects.tsx','apps/web/src/components/creator-production/detail.tsx','apps/web/src/components/creator-production/task-workspace.tsx','apps/web/src/components/creator-production/task-arrangement.tsx','apps/api/tests/test_package_h.py','tests/e2e/package-h.spec.ts'],
 I:['apps/api/app/models.py','apps/api/app/creative_schemas.py','apps/api/app/services/creative_planning.py','apps/api/app/routes/creative_planning.py','apps/web/src/components/creative-planning/panel.tsx','apps/web/src/components/creative-planning/content.tsx','apps/web/src/components/creative-planning/domain.ts','apps/web/src/components/creative-planning/creative.css','apps/api/tests/test_package_i.py','tests/e2e/package-i.spec.ts'],
} as const;

export async function readExecutionReleaseWarning(root:string):Promise<string|null>{
 try{
  const path=resolve(root,'docs/acceptance/GHI-execution-gate.json');
  const stamp=JSON.parse(await readFile(/* turbopackIgnore: true */ path,'utf8'));
  if(stamp.releaseReady===false&&stamp.engineeringRisk?.advisory==='GHSA-mfr8-8qww-v76h'&&stamp.engineeringRisk?.patchAuthorization==='pending')
   return '依赖安全补丁待确认，生产构建受安全告警阻断；业务模块验收不代表可发布，详见当日GHI报告。';
 }catch{/* No unverified warning is inferred from missing evidence. */}
 return null;
}

export async function readExecutionGates(root:string):Promise<Record<'G'|'H'|'I',boolean>>{
 const result={G:false,H:false,I:false};
 let stamp;
 try{
  const path=resolve(root,'docs/acceptance/GHI-execution-gate.json');
  stamp=JSON.parse(await readFile(/* turbopackIgnore: true */ path,'utf8'));
  if(stamp.schema_version!==1||!Number.isFinite(Date.parse(stamp.verified_at)))return result;
 }catch{return result;}
 for(const code of ['G','H','I'] as const){
  const record=stamp.packages?.[code];
  if(record?.decision!=='accepted'||record.apiVerified!==true||record.browserVerified!==true||record.reviewed!==true)continue;
  try{
   let valid=true;
   for(const source of executionFiles[code]){
    const file=resolve(root,source),info=await lstat(file);
    if(!info.isFile()||info.isSymbolicLink()||info.size>4*1024*1024||record.artifacts?.[source]!==createHash('sha256').update(await readFile(/* turbopackIgnore: true */ file)).digest('hex')){valid=false;break;}
   }
   result[code]=valid;
  }catch{/* One missing package artifact cannot certify or invalidate another package. */}
 }
 return result;
}
