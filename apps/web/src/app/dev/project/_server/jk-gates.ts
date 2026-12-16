import {createHash} from 'node:crypto';
import {lstat,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const shared=['apps/api/app/models.py','apps/api/app/main.py','apps/api/app/dependencies.py','apps/api/app/services/common.py','apps/api/app/services/brand_common.py','apps/api/app/services/creator_production_common.py','apps/api/tests/conftest.py','apps/api/tests/test_catalog.py','apps/api/tests/test_brand.py','apps/api/tests/test_cooperations.py','apps/api/tests/test_creator_production.py','apps/web/src/lib/api.ts','apps/web/src/lib/generated-api.d.ts','apps/web/src/components/ui.tsx','tests/e2e/helpers/platform-api.ts','scripts/isolated-platform-api.py'];
export const jkFiles={
 J:[...shared,'apps/api/app/page_schemas.py','apps/api/app/services/detail_pages.py','apps/api/app/services/page_artifacts.py','apps/web/src/components/detail-page/block-generation.ts','apps/web/src/components/detail-page/generation-panel.tsx','apps/web/src/components/detail-page/panel.tsx','apps/web/src/components/detail-page/domain.ts','apps/web/tests/block-generation.test.mjs','apps/web/tests/detail-page-contract.test.mjs','apps/api/tests/test_detail_pages.py','tests/e2e/block-generation-ui.spec.ts','tests/e2e/acceptance-j-20261117.spec.ts'],
 K:[...shared,
  'apps/api/app/video_models.py','apps/api/app/video_schemas.py','apps/api/app/services/formal_videos.py','apps/api/app/services/formal_video_probe.py','apps/api/app/routes/formal_videos.py','apps/api/app/middleware.py','apps/api/app/feedback_schemas.py','apps/api/app/services/submission_feedback.py',
  'apps/api/app/cooperation_dispute_models.py','apps/api/app/cooperation_dispute_schemas.py','apps/api/app/services/cooperation_disputes.py','apps/api/app/routes/cooperation_disputes.py','apps/api/app/services/brand_closure.py','apps/api/migrations/versions/0033_formal_videos.py','apps/api/migrations/versions/0034_cooperation_disputes.py','apps/api/pyproject.toml','apps/api/requirements.lock',
  'apps/web/src/components/formal-video/workspace.tsx','apps/web/src/components/formal-video/review.tsx','apps/web/src/components/submission-feedback/panel.tsx','apps/web/src/components/cooperation-disputes/cooperation-disputes.tsx','apps/web/src/components/cooperations/detail.tsx','apps/web/src/components/creator-production/task-workspace.tsx',
  'apps/api/tests/test_formal_videos.py','apps/api/tests/test_video_probe_timeline.py','apps/api/tests/test_cooperation_disputes.py','apps/api/tests/test_submission_feedback.py','apps/api/tests/_migration_head.py','tests/e2e/formal-video.spec.ts','tests/e2e/cooperation-disputes.spec.ts'],
} as const;

export async function readJkGates(root:string):Promise<Record<'J'|'K',boolean>>{
 const result={J:false,K:false};let stamp;
 try{
  const file=resolve(root,'docs/acceptance/JK-closure-gate.json');
  stamp=JSON.parse(await readFile(/* turbopackIgnore: true */ file,'utf8'));
  if(stamp.schema_version!==1||!Number.isFinite(Date.parse(stamp.verified_at)))return result;
 }catch{return result;}
 for(const code of ['J','K'] as const){
  const record=stamp.packages?.[code];
  if(record?.decision!=='accepted'||record.apiVerified!==true||record.browserVerified!==true||record.reviewed!==true)continue;
  try{
   let valid=true;
   for(const source of jkFiles[code]){
    const file=resolve(root,source),info=await lstat(file);
    if(!info.isFile()||info.isSymbolicLink()||info.size>4*1024*1024||record.artifacts?.[source]!==createHash('sha256').update(await readFile(/* turbopackIgnore: true */ file)).digest('hex')){valid=false;break;}
   }
   result[code]=valid;
  }catch{/* Stale evidence never certifies another package. */}
 }
 return result;
}
