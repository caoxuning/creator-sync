import {resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {loadConfig} from '../apps/web/src/app/dev/roles/_server/config.ts';
import {backendBase, localOrigin} from '../apps/web/src/app/dev/roles/_server/service.ts';

export const previewBriefs = [
  {title:'露营灯详情页设计 · 创作者验收演示',stage:'pending',scope:'设计一套商品详情页，包含外观、材质和使用场景区块。'},
  {title:'户外场景拍摄 · 创作者验收演示',stage:'draft',scope:'拍摄两张户外使用场景图，保留商品实际外观，不添加未确认参数。'},
  {title:'新品主视觉制作 · 创作者验收演示',stage:'submitted',scope:'制作两张新品主视觉图片，并提供一轮版式修改。'},
];

export function assertSeedWorkspace(brand,creator) {
  if (!brand?.ready || !creator?.ready || brand.workspace.id!=='e45c2e03-643a-4ed8-89df-fc7b7fa944a5' ||
      !creator.workspace.id || creator.workspace.id===brand.workspace.id ||
      !brand.accounts.owner.userId || !creator.accounts.owner.userId ||
      brand.accounts.owner.userId===creator.accounts.owner.userId) throw Error('Independent acceptance workspaces required');
}

export function assertPreviewComplete(cooperations) {
  for(const item of previewBriefs) {
    const matches=cooperations.filter(row=>row.title===item.title);
    if (matches.length!==1) throw Error('Preview scenario incomplete');
    const coop=matches[0];
    // Preserve intentionally closed scenarios instead of resurrecting them.
    if (['declined','revoked','expired','confirmed'].includes(coop.status)) continue;
    if (item.stage==='draft' && !coop.quotes?.length) throw Error('Preview draft incomplete');
    if (item.stage==='submitted' && !coop.quotes?.some(quote=>['submitted','changes_requested'].includes(quote.status))) throw Error('Preview submission incomplete');
  }
}

async function main() {
  if (process.argv.slice(2).join(' ')!=='--confirm-demo-data' || process.env.NODE_ENV!=='development') throw Error('Explicit development seed required');
  const root=fileURLToPath(new URL('..',import.meta.url));
  const webRoot=resolve(root,'apps/web');
  const brand=await loadConfig(webRoot);
  const creator=await loadConfig(webRoot,'creator');
  assertSeedWorkspace(brand,creator);
  const base=backendBase(process.env);
  const origin=localOrigin(process.env.WEB_BASE_URL??'http://127.0.0.1:9001','9001');
  async function request(path,cookie,method='GET',body) {
    const res=await fetch(`${base}/api/v1${path}`,{method,redirect:'error',signal:AbortSignal.timeout(15000),
      headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},
      ...(body?{body:JSON.stringify(body)}:{})});
    if (!res.ok) throw Error('Preview API request failed');
    return res;
  }
  async function login(config,kind) {
    const account=config.accounts.owner;
    const res=await request('/auth/login',null,'POST',{email:account.email,password:account.password});
    const session=res.headers.getSetCookie().find(value=>value.startsWith('bcp_session='))?.split(';')[0];
    if (!session) throw Error('Session unavailable');
    const user=await (await request('/auth/me',session)).json();
    const spaces=await (await request('/workspaces',session)).json();
    if (user.id!==account.userId || user.email!==account.email || spaces.items.length!==1 ||
      spaces.items[0].id!==config.workspace.id || spaces.items[0].kind!==kind || spaces.items[0].role!=='owner') throw Error('Preview identity mismatch');
    return session;
  }
  let bc,cc;
  try {
    bc=await login(brand,'client');cc=await login(creator,'creator');
    const bp=`/workspaces/${brand.workspace.id}/brand`;
    const cp=`/workspaces/${creator.workspace.id}`;
    const catalog=`/workspaces/${brand.workspace.id}/catalog`;
    const json=async(path,cookie,method='GET',body)=>(await request(path,cookie,method,body)).json();
    const current=await json(cp,cc);
    if (current.name===creator.workspace.name) await json(cp,cc,'PATCH',{name:'光合创作工作室 · 验收',description:'四角色独立验收；所有合作均为构造的演示数据。'});
    const profile=await json(`${cp}/creator-profile`,cc);
    if (profile.version===1 && !profile.bio && !profile.specialty && !profile.contact_email) {
      await json(`${cp}/creator-profile`,cc,'PUT',{version:profile.version,bio:'【演示档案】用于验收邀请与报价流程，不代表真实创作者。',specialty:'商品摄影、主视觉设计与详情页制作',contact_email:'studio@example.com'});
    }
    const brands=(await json(`${catalog}/brands`,bc)).items.filter(item=>!item.archived);
    if (!brands.length) throw Error('Acceptance brand is required');
    const brandRow=brands[0];
    const products=(await json(`${catalog}/products?brand_id=${brandRow.id}&limit=1`,bc)).items;
    const product=products[0];
    const media=(await json(`${catalog}/media?brand_id=${brandRow.id}${product?`&product_id=${product.id}`:''}`,bc)).items;
    const partnerName='光合创作工作室 · 创作者验收演示';
    const partners=(await json(`${bp}/partners?limit=100`,bc)).items.filter(item=>item.name===partnerName);
    if (partners.length>1 || partners[0]?.archived) throw Error('Preview partner changed; preserve it');
    const partner=partners[0]??await json(`${bp}/partners`,bc,'POST',{name:partnerName,kind:'team',specialty:'商品摄影与详情页制作',email:'studio@example.com',notes:'【演示数据】仅用于独立工作区的创作者端验收，不代表真实合作方。'});
    const existing=(await json(`${bp}/briefs?limit=100`,bc)).items;
    let created=0;
    for (const item of previewBriefs) {
      // Never reset a demo that someone has already opened or advanced.
      if (existing.some(row=>row.title===item.title)) continue;
      const deadline=new Date(Date.now()+30*86400000).toISOString().slice(0,10);
      let brief=await json(`${bp}/briefs`,bc,'POST',{brand_id:brandRow.id,product_id:product?.id??null,
        reference_media_ids:media.slice(0,2).map(image=>image.id),title:item.title,
        objective:'【演示数据】检查品牌邀请、创作者报价与跨工作区授权。',audience:'户外生活方式消费者（构造示例）',
        requirements:`【演示数据，非真实交易】${item.scope} 参考图仅用于沟通，不表示已完成交付。`,channel:'website',
        content_type:item.stage==='pending'?'detail_page':'image',quantity:item.stage==='pending'?1:2,due_date:deadline,budget_minor:200000});
      brief=await json(`${bp}/briefs/${brief.id}`,bc,'PATCH',{version:brief.version,status:'ready'});
      const brandCoop=`/workspaces/${brand.workspace.id}/cooperations`;
      let coop=await json(brandCoop,bc,'POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:creator.workspace.id,
        brief_version:brief.version,share_product_facts:!!product,shared_media_ids:media.slice(0,2).map(image=>image.id)});
      const path=`${cp}/cooperations/${coop.id}`;
      if (item.stage!=='pending') {
        coop=await json(`${path}/respond`,cc,'POST',{version:coop.version,decision:'accepted'});
        coop=await json(`${path}/quotes`,cc,'POST',{version:coop.version,amount_minor:item.stage==='draft'?128000:96000,
          due_date:deadline,scope:item.scope,revision_limit:2,notes:'【演示报价】用于本地验收，不构成真实承诺或交易。'});
        if (item.stage==='submitted') coop=await json(`${path}/quotes/${coop.quotes.at(-1).id}/submit`,cc,'POST',{version:coop.version});
      }
      created++;
    }
    const preview=await json(`${cp}/cooperations?limit=100`,cc);
    if (preview.total>preview.items.length) throw Error('Preview completeness requires an untruncated fixture');
    assertPreviewComplete(preview.items);
    console.log(`Creator preview ready: ${created} new demo invitations. Existing scenarios were not reset.`);
    console.log(`Open ${origin}/dev/creator-roles`);
  } finally {
    for (const cookie of [bc,cc].filter(Boolean)) await request('/auth/logout',cookie,'POST').catch(()=>{});
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(()=>{console.error('Creator preview is not ready. Check API readiness; partial scenarios must be continued through normal pages. Existing scenarios were not reset. No secrets are printed.');process.exitCode=1;});
}
