import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {loadConfig} from '../apps/web/src/app/dev/roles/_server/config.ts';
import {backendBase,createDevRolesHandler,localOrigin} from '../apps/web/src/app/dev/roles/_server/service.ts';

const brandId='e45c2e03-643a-4ed8-89df-fc7b7fa944a5';
const creatorId='9531e47c-a274-415d-8cec-8d835c8252bb';
const title='新品主视觉制作 · 创作者验收演示';
const taskNames=['主视觉构图与成片 · 演示','细节图与交付核对 · 演示'];
const draftNote='【演示草稿】此图为视觉占位，非实际商品交付；尚未正式提交给品牌。';
export function assertProductionDemoTarget(row) {
  if(row?.brand_workspace_id!==brandId||row.creator_workspace_id!==creatorId||row.title!==title) throw Error('Only the fixed synthetic cooperation may be seeded');
}

export function productionDemoState(project,assignees) {
  const tasks=taskNames.map(name=>{
    const matches=project.tasks.filter(task=>task.title===name);
    if(matches.length!==1)throw Error('Preview tasks incomplete or changed');
    return matches[0];
  });
  if(project.status!=='active'||project.creator_completed_at||tasks.some((task,index)=>task.submissions.length>0||task.assignee_id!==assignees[index]||task.deliverable_id!==project.deliverables[0]?.id))return 'in_use';
  if(tasks.some(task=>task.status!=='in_progress'||task.draft.media.length!==1||task.draft.declared_quantity!==1))throw Error('Preview draft or state incomplete');
  return tasks.every(task=>task.draft.note===draftNote)?'prepared':'in_use';
}

async function main() {
  if(process.argv.slice(2).join(' ')!=='--confirm-production-demo'||process.env.NODE_ENV!=='development') throw Error('Explicit local seed approval required');
  const root=fileURLToPath(new URL('..',import.meta.url));
  const config=await loadConfig(resolve(root,'apps/web'),'creator');
  const brand=await loadConfig(resolve(root,'apps/web'));
  if(!config?.ready||!brand?.ready||config.workspace.id!==creatorId||brand.workspace.id!==brandId) throw Error('Independent fixtures required');
  const origin=localOrigin(process.env.WEB_BASE_URL??'http://127.0.0.1:9001','9001');
  const base=backendBase(process.env);
  async function login(kind) {
    const handler=createDevRolesHandler({kind});
    const response=await handler(new Request(`${origin}/dev/${kind==='creator'?'creator-roles':'roles'}/session`,{method:'POST',headers:{Host:new URL(origin).host,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({role:'owner'})}));
    if(!response.ok)throw Error('Verified local login unavailable');
    const cookie=response.headers.getSetCookie().find(value=>value.startsWith('bcp_session='))?.split(';')[0];
    if(!cookie)throw Error('Verified session missing');
    return cookie;
  }
  async function request(path,cookie,method='GET',body) {
    const multipart=body instanceof FormData;
    const response=await fetch(`${base}/api/v1${path}`,{method,redirect:'error',signal:AbortSignal.timeout(20000),headers:{Origin:origin,Cookie:cookie,...(body&&!multipart?{'Content-Type':'application/json'}:{})},...(body?{body:multipart?body:JSON.stringify(body)}:{})});
    if(!response.ok)throw Error('Preview operation failed');
    return response.json();
  }
  let bc,cc;
  try {
    bc=await login('client');cc=await login('creator');
    const rows=await request(`/workspaces/${creatorId}/cooperations?limit=100`,cc);
    const matches=rows.items.filter(row=>row.title===title);
    if(matches.length!==1)throw Error('One exact preview cooperation is required');
    let coop=matches[0];assertProductionDemoTarget(coop);
    if(coop.status!=='confirmed') {
      const quote=coop.quotes.at(-1);
      if(coop.status!=='accepted'||quote?.status!=='submitted')throw Error('Preview has changed; preserve current state');
      coop=await request(`/workspaces/${brandId}/cooperations/${coop.id}/quotes/${quote.id}/confirm`,bc,'POST',{version:coop.version,brief_version:coop.brief_version,quote_version:quote.version});
    }
    const pp=`/workspaces/${creatorId}/production/projects/${coop.project_id}`;
    let project=await request(pp,cc);
    const names=taskNames;
    for(let index=0;index<names.length;index++) {
      if(project.tasks.some(task=>task.title===names[index]))continue;
      if(project.status!=='active'||project.creator_completed_at)throw Error('Closed preview will not be reset');
      let task=await request(`${pp}/tasks`,cc,'POST',{project_version:project.version,title:names[index],specification:'【演示任务】占位图片用于界面与流程验收，不代表真实商品创作交付。',assignee_id:config.accounts[index===0?'member':'owner'].userId,due_date:project.due_date,deliverable_id:project.deliverables[0].id});
      const content=await readFile(resolve(root,'apps/web/public/design-lab',index===0?'mountain.jpg':'forest.jpg'));
      const form=new FormData();form.append('file',new Blob([content],{type:'image/jpeg'}),index===0?'主视觉占位图-演示.jpg':'细节占位图-演示.jpg');
      const image=await request(`${pp}/uploads`,cc,'POST',form);
      task=await request(`${pp}/tasks/${task.id}/draft`,cc,'POST',{version:task.version,note:draftNote,declared_quantity:1,media_ids:[image.id]});
      await request(`${pp}/tasks/${task.id}`,cc,'PATCH',{version:task.version,status:'in_progress'});
      project=await request(pp,cc);
    }
    const state=productionDemoState(project,[config.accounts.member.userId,config.accounts.owner.userId]);
    console.log(state==='prepared'?'Production preview ready. Existing tasks and user edits were not reset.':'Existing preview has been advanced or edited; it was preserved, not reset to a fresh demo.');
    console.log(`${origin}/app/${creatorId}/projects/${project.id}`);
  } finally {
    for(const cookie of [bc,cc].filter(Boolean))await request('/auth/logout',cookie,'POST').catch(()=>{});
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(()=>{console.error('Production preview stopped; check local readiness or continue partial demo through normal pages. No existing state was reset and no secrets are printed.');process.exitCode=1;});
}
