import {createHash} from 'node:crypto';
import {lstat,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

export const businessFiles={
 D:['apps/api/app/models.py','apps/api/app/catalog_schemas.py','apps/api/app/routes/catalog.py','apps/api/app/services/catalog.py','apps/api/app/services/catalog_media.py','apps/api/app/services/content_plans.py','apps/api/migrations/versions/0028_catalog_effective.py','apps/web/src/components/catalog/product-details.tsx','apps/web/src/components/catalog/media-panel.tsx','apps/web/src/components/catalog/media-effectivity.tsx','apps/web/src/components/catalog/product-relations.tsx','apps/web/src/components/plans/item-editor.tsx','apps/web/src/components/brand-workflow/brief-source-editor.tsx','apps/web/src/components/accepted-library/page.tsx','apps/web/src/components/accepted-library/content.tsx','apps/api/tests/test_package_d.py','tests/e2e/package-d.spec.ts','tests/e2e/package-d-pickers.spec.ts','tests/e2e/package-d-library-ui.spec.ts'],
 E:['apps/api/app/main.py','apps/api/app/models.py','apps/web/src/lib/api.ts','apps/web/src/components/plans/plan-detail.tsx','apps/web/src/components/creator-production/detail.tsx','apps/web/src/components/creator-production/domain.ts','apps/web/src/components/creator-production/types.ts','apps/api/app/cooperation_termination_models.py','apps/api/app/cooperation_termination_schemas.py','apps/api/app/routes/cooperation_terminations.py','apps/api/app/services/cooperation_terminations.py','apps/api/app/services/cooperations.py','apps/api/app/services/cooperation_changes.py','apps/api/app/services/content_plans.py','apps/api/app/services/engagements.py','apps/api/app/services/brand_common.py','apps/api/app/services/creative_planning.py','apps/api/app/services/resource_scheduling.py','apps/api/app/services/creator_production_common.py','apps/api/app/brand_schemas.py','apps/api/app/production_schemas.py','apps/api/migrations/versions/0029_cooperation_termination.py','apps/web/src/components/cooperations/termination.tsx','apps/web/src/components/cooperations/detail.tsx','apps/web/src/components/brand-workflow/projects.tsx','apps/api/tests/test_package_e_termination.py','tests/e2e/package-e.spec.ts'],
 F:['apps/api/app/models.py','apps/api/app/public_profile_models.py','apps/api/app/marketplace_schemas.py','apps/api/app/routes/marketplace.py','apps/api/app/services/marketplace.py','apps/api/migrations/versions/0030_public_profiles_categories.py','apps/web/src/components/marketplace/public-profile.tsx','apps/web/src/components/marketplace/listing-editor.tsx','apps/web/src/components/marketplace/discover.tsx','apps/web/src/components/marketplace/marketplace.css','apps/web/src/app/discover/profiles/page.tsx','apps/web/src/app/discover/profiles/[id]/page.tsx','apps/api/tests/test_package_f_profiles.py','apps/api/tests/test_package_f_termination_capacity.py','tests/e2e/package-f.spec.ts'],
} as const;

export async function readBusinessGates(root:string):Promise<Record<'D'|'E'|'F',boolean>>{
 const result={D:false,E:false,F:false};
 try{
  const path=resolve(root,'docs/acceptance/DEF-business-gate.json');
  const stamp=JSON.parse(await readFile(/* turbopackIgnore: true */ path,'utf8'));
  if(stamp.schema_version!==1||!Number.isFinite(Date.parse(stamp.verified_at)))return result;
  for(const code of ['D','E','F'] as const){
   const record=stamp.packages?.[code];
   if(record?.decision!=='accepted'||record.apiVerified!==true||record.browserVerified!==true||record.reviewed!==true)continue;
   let valid=true;
   for(const source of businessFiles[code]){
    const file=resolve(root,source),info=await lstat(file);
    if(!info.isFile()||info.isSymbolicLink()||info.size>4*1024*1024||record.artifacts?.[source]!==createHash('sha256').update(await readFile(/* turbopackIgnore: true */ file)).digest('hex')){valid=false;break;}
   }
   result[code]=valid;
  }
 }catch{/* Missing or changed evidence cannot complete a package. */}
 return result;
}
