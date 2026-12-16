import {expect,type Browser,type BrowserContext} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {fixture,account,headers} from './roles';

export async function creativeJson(context:BrowserContext,path:string,method='GET',data?:unknown){
  const response=await context.request.fetch(`/api/v1${path}`,{method,headers,data});
  expect(response.ok(),`${method} ${path}: ${response.status()}`).toBeTruthy();return response.json();
}

export async function creativeFixture(browser:Browser,contentType:'image'|'detail_page'='image'){
  const brand=await fixture(browser),owner=await account(browser,'策划验收创作负责人');
  const cw=await creativeJson(owner.context,'/workspaces','POST',{name:'策划与分镜验收团队',kind:'creator'}),wp=`/workspaces/${cw.id}`;
  async function join(role:'member'|'viewer'){
    const user=await account(browser,`策划验收${role}`),invitation=await creativeJson(owner.context,`${wp}/invitations`,'POST',{email:user.email,role});
    await creativeJson(user.context,'/invitations/accept','POST',{token:invitation.token});return user;
  }
  const member=await join('member'),viewer=await join('viewer');
  const uploaded=await brand.owner.context.request.post(`/api/v1${brand.wp}/catalog/media`,{headers,multipart:{brand_id:brand.brand.id,product_id:brand.product.id,file:{name:'reference.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
  expect(uploaded.status()).toBe(201);const image=await uploaded.json();
  let brief=await brand.post(`${brand.base}/briefs`,{brand_id:brand.brand.id,product_id:brand.product.id,reference_media_ids:[image.id],title:contentType==='image'?'商品拍摄策划 · 独立验收':'商品详情页制作 · 独立验收',objective:'核对内容与制作依据',requirements:'构造测试而非真实客户；保留商品真实外观。',audience:'',channel:'website',content_type:contentType,quantity:2,due_date:'2028-01-20',budget_minor:20000});
  brief=await creativeJson(brand.owner.context,`${brand.base}/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
  let coop=await creativeJson(brand.owner.context,`${brand.wp}/cooperations`,'POST',{brief_id:brief.id,partner_id:brand.partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[image.id]});
  const cc=`${wp}/cooperations/${coop.id}`;
  coop=await creativeJson(owner.context,`${cc}/respond`,'POST',{version:coop.version,decision:'accepted'});
  coop=await creativeJson(owner.context,`${cc}/quotes`,'POST',{version:coop.version,quantity:2,amount_minor:15000,due_date:'2028-01-19',scope:contentType==='image'?'两张图片的脚本与拍摄':'两套详情页的内容编排与导出',revision_limit:2,notes:'独立构造测试'});
  coop=await creativeJson(owner.context,`${cc}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
  const quote=coop.quotes[0];
  coop=await creativeJson(brand.owner.context,`${brand.wp}/cooperations/${coop.id}/quotes/${quote.id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:quote.version});
  return {brand,owner,member,viewer,cw,wp,coop,image,pp:`${wp}/production/projects/${coop.project_id}`,bp:`${brand.base}/projects/${coop.project_id}`,
    async close(){for(const user of [brand.owner,owner,member,viewer])await user.context.close();}};
}
