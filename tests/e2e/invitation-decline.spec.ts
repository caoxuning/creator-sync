import {test,expect} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

test('recipient confirms refusal without joining; cancel sends no write and terminal survives reopening',async({browser})=>{
  test.setTimeout(120000);
  const f=await platformFixture(browser);
  try{
    const owner=await f.account('C邀请人'),recipient=await f.account('C受邀人');
    const ws=await f.json(owner.context,'/workspaces','POST',{name:'C邀请验收品牌',kind:'client'});
    const issued=await f.json(owner.context,`/workspaces/${ws.id}/invitations`,'POST',{email:recipient.email,role:'member'});
    const page=await recipient.context.newPage();
    await page.goto(`/invite#${issued.token}`);
    await expect(page.getByTestId('invite-decline')).toBeVisible();
    for(const width of [1440,1024,390]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:`.runtime/c-invite-pending-${width}.png`,fullPage:true});
    }
    let writes=0;
    page.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname==='/api/v1/invitations/decline')writes++;});
    await page.getByTestId('invite-decline').click();
    const dialog=page.getByRole('alertdialog');
    await expect(dialog).toContainText('C邀请验收品牌');
    for(const width of [1440,1024,390]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:`.runtime/c-invite-confirm-${width}.png`,fullPage:true});
    }
    await dialog.getByRole('button',{name:'取消',exact:true}).click();
    expect(writes).toBe(0);
    await page.getByTestId('invite-decline').click();
    await dialog.getByRole('button',{name:'确认拒绝',exact:true}).click();
    await expect(page.getByRole('status')).toContainText('已拒绝');
    expect(writes).toBe(1);
    expect((await f.json(recipient.context,'/workspaces')).items).toHaveLength(0);
    const rows=await f.json(owner.context,`/workspaces/${ws.id}/invitations`);
    expect(rows.items.find((x:{id:string})=>x.id===issued.invitation.id).status).toBe('declined');
    await page.goto(`/invite#${issued.token}`);
    await expect(page.getByText('此邀请已被拒绝', {exact:false})).toBeVisible();
    await expect(page.getByTestId('invite-accept')).toHaveCount(0);
    const replay=await recipient.context.request.post(f.apiBase+'/api/v1/invitations/accept',{headers,data:{token:issued.token}});
    expect(replay.status()).toBe(409);
    for(const width of [1440,1024,390]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:`.runtime/c-invite-declined-${width}.png`,fullPage:true});
    }
  }finally{await f.close();}
});

test('refusal errors remain in confirmation; wrong email and revoked invitations never join',async({browser})=>{
  test.setTimeout(120000);const f=await platformFixture(browser);
  try{
    const owner=await f.account('C邀请人'),recipient=await f.account('C受邀人'),outsider=await f.account('C其他邮箱');
    const ws=await f.json(owner.context,'/workspaces','POST',{name:'C错误分支工作区',kind:'client'});
    const issued=await f.json(owner.context,`/workspaces/${ws.id}/invitations`,'POST',{email:recipient.email,role:'viewer'});
    const wrong=await outsider.context.newPage();await wrong.goto(`/invite#${issued.token}`);
    await wrong.getByTestId('invite-decline').click();
    await wrong.getByRole('alertdialog').getByRole('button',{name:'确认拒绝',exact:true}).click();
    await expect(wrong.getByRole('alertdialog').getByRole('alert')).toContainText('邮箱不一致');
    expect((await f.json(outsider.context,'/workspaces')).items).toHaveLength(0);
    const page=await recipient.context.newPage();await page.goto(`/invite#${issued.token}`);
    await page.getByTestId('invite-decline').click();
    const dialog=page.getByRole('alertdialog');
    await page.route('**/api/v1/invitations/decline',route=>route.fulfill({status:503,json:{error:{code:'unavailable',message:'Unavailable'}}}));
    await dialog.getByRole('button',{name:'确认拒绝',exact:true}).click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(dialog.getByRole('button',{name:'确认拒绝',exact:true})).toBeEnabled();
    expect((await f.json(owner.context,`/workspaces/${ws.id}/invitations`)).items[0].status).toBe('pending');
    await page.unroute('**/api/v1/invitations/decline');
    await f.json(owner.context,`/workspaces/${ws.id}/invitations/${issued.invitation.id}/revoke`,'POST');
    await dialog.getByRole('button',{name:'确认拒绝',exact:true}).click();
    await expect(dialog.getByRole('alert')).toContainText('撤销');
    await expect(dialog.getByRole('button',{name:'确认拒绝',exact:true})).toBeDisabled();
    await dialog.getByRole('button',{name:'取消',exact:true}).click();
    await expect(page.getByTestId('invite-decline')).toHaveCount(0);
    expect((await f.json(recipient.context,'/workspaces')).items).toHaveLength(0);
  }finally{await f.close();}
});

test('accept requires confirmation; cancellation is read-only and membership survives reload',async({browser})=>{
  test.setTimeout(120000);const f=await platformFixture(browser);
  try{
    const owner=await f.account('C所有者'),recipient=await f.account('C确认加入者');
    const ws=await f.json(owner.context,'/workspaces','POST',{name:'C加入确认品牌',kind:'client'});
    const issued=await f.json(owner.context,`/workspaces/${ws.id}/invitations`,'POST',{email:recipient.email,role:'member'});
    const page=await recipient.context.newPage();await page.goto(`/invite#${issued.token}`);
    await page.getByTestId('invite-accept').click();
    const dialog=page.getByRole('alertdialog');await expect(dialog).toContainText('成员');
    await dialog.getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(recipient.context,'/workspaces')).items).toHaveLength(0);
    await page.getByTestId('invite-accept').focus();await page.keyboard.press('Enter');
    await dialog.getByRole('button',{name:'确认加入',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/${ws.id}/members$`));
    await page.reload();await expect(page.getByRole('heading',{name:'成员与邀请',exact:true})).toBeVisible();
    expect((await f.json(recipient.context,'/workspaces')).items).toHaveLength(1);
    expect(await page.evaluate(()=>sessionStorage.getItem('bcp.pending-invitation'))).toBeNull();
  }finally{await f.close();}
});

test('recipient can refuse after acceptance fails because inviter lost permissions',async({browser})=>{
  test.setTimeout(120000);const f=await platformFixture(browser);
  try{
    const owner=await f.account('C所有者'),inviter=await f.account('C离职管理员'),recipient=await f.account('C受邀人');
    const ws=await f.json(owner.context,'/workspaces','POST',{name:'C邀请人失效工作区',kind:'client'});
    const base=`/workspaces/${ws.id}`;
    const adminInvite=await f.json(owner.context,base+'/invitations','POST',{email:inviter.email,role:'admin'});
    await f.json(inviter.context,'/invitations/accept','POST',{token:adminInvite.token});
    const issued=await f.json(inviter.context,base+'/invitations','POST',{email:recipient.email,role:'member'});
    const membership=(await f.json(owner.context,base+'/members')).items.find((x:{user_id:string})=>x.user_id===inviter.user.id);
    await f.json(owner.context,base+'/members/'+membership.id,'DELETE');
    const page=await recipient.context.newPage();await page.goto(`/invite#${issued.token}`);
    await page.getByTestId('invite-accept').click();
    const dialog=page.getByRole('alertdialog');
    await dialog.getByRole('button',{name:'确认加入',exact:true}).click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await dialog.getByRole('button',{name:'取消',exact:true}).click();
    await expect(page.getByTestId('invite-accept')).toBeDisabled();
    await expect(page.getByTestId('invite-decline')).toBeVisible();
    await page.getByTestId('invite-decline').click();
    await dialog.getByRole('button',{name:'确认拒绝',exact:true}).click();
    await expect(page.getByRole('status')).toContainText('已拒绝');
    expect((await f.json(recipient.context,'/workspaces')).items).toHaveLength(0);
  }finally{await f.close();}
});

test('recipient registration returns to invitation and refusal clears only the pending invite',async({browser})=>{
  test.setTimeout(120000);const f=await platformFixture(browser);
  try{
    const owner=await f.account('C邀请人'),email=`c-invited-${crypto.randomUUID()}@example.com`;
    const ws=await f.json(owner.context,'/workspaces','POST',{name:'C注册后拒绝工作区',kind:'client'});
    const issued=await f.json(owner.context,`/workspaces/${ws.id}/invitations`,'POST',{email,role:'member'});
    const context=await f.context(),page=await context.newPage(),urls:string[]=[];
    page.on('request',request=>urls.push(request.url()));
    await page.goto(`/invite#${issued.token}`);
    await page.getByRole('link',{name:'注册账户',exact:true}).click();
    await page.getByLabel('姓名',{exact:true}).fill('C新受邀账户');
    await page.getByLabel('邮箱',{exact:true}).fill(email);
    await page.getByLabel(/^密码/).fill(f.password);
    await page.getByRole('button',{name:'注册并登录',exact:true}).click();
    await expect(page).toHaveURL(/\/invite$/);
    await page.getByTestId('invite-decline').click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认拒绝',exact:true}).click();
    await expect(page.getByRole('status')).toContainText('已拒绝');
    expect(await page.evaluate(()=>sessionStorage.getItem('bcp.pending-invitation'))).toBeNull();
    expect((await f.json(context,'/workspaces')).items).toHaveLength(0);
    expect(urls.some(url=>url.includes(issued.token)||url.includes(f.password))).toBe(false);
    expect(await page.evaluate(()=>Object.keys(localStorage).some(k=>/token|password|session/i.test(k)))).toBe(false);
  }finally{await f.close();}
});
