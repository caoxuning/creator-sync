import {test,expect,type BrowserContext,type Page} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

type Fixture = Awaited<ReturnType<typeof platformFixture>>;
type Account = Awaited<ReturnType<Fixture['account']>>;

async function invite(f:Fixture,owner:Account,workspacePath:string,role:'admin'|'member'|'viewer',name:string){
  const person=await f.account(name);
  const issued=await f.json(owner.context,`${workspacePath}/invitations`,'POST',{email:person.email,role});
  await f.json(person.context,'/invitations/accept','POST',{token:issued.token});
  return person;
}
async function loginViaUi(f:Fixture,person:Account){
  // Registration/accept left an API session cookie; log out first so /login shows the form.
  const response=await person.context.request.post(`${f.apiBase}/api/v1/auth/logout`,{headers});
  expect(response.ok()).toBeTruthy();
  const page=await person.context.newPage();
  await page.goto('/login');
  const emailField=page.getByLabel('邮箱',{exact:true});
  await expect(emailField).toBeVisible({timeout:20000});
  await emailField.fill(person.email);
  await page.getByLabel(/^密码/).fill(f.password);
  await page.getByRole('button',{name:'登录',exact:true}).click();
  return page;
}
async function expectApiError(f:Fixture,context:BrowserContext,method:string,path:string,data:unknown,status:number,code?:string){
  const response=await context.request.fetch(f.apiBase+`/api/v1${path}`,{method,headers,data});
  expect(response.status(),`${method} ${path}`).toBe(status);
  if(code)expect((await response.json()).error.code).toBe(code);
}

// X-03 §2 row 2 (修改本人账户资料, allowed for all nine roles) and row 4 (修改工作区名称、介绍,
// owner/admin only) had no per-role real-page failure evidence: accounts.spec.ts proves the
// owner happy path only. Every role saves a real profile edit through the real form, a real
// 422 stays visible in the form without changing the stored name, and the workspace-settings
// write boundary is proven on the page AND the API.
for(const kind of ['brand','creator'] as const){
  for(const role of ['owner','admin','member','viewer'] as const){
    test(`X-03 ${kind} ${role}: account profile real save + visible failure; workspace-settings write boundary`,async({browser})=>{
      test.setTimeout(240000);
      const f=await platformFixture(browser);
      try{
        const owner=await f.account(`X03 ${kind} owner`);
        const ws=await f.json(owner.context,'/workspaces','POST',{name:`X03 ${kind} 工作区`,kind:kind==='brand'?'client':'creator'});
        const person=role==='owner'?owner:await invite(f,owner,`/workspaces/${ws.id}`,role,`X03 ${kind} ${role}`);
        const page=await loginViaUi(f,person);
        await expect(page).toHaveURL(new RegExp(`/app/${ws.id}/${role==='member'?'work':'overview'}$`),{timeout:20000});

        // Account profile: real save through the real form, persisted through the real API.
        await page.goto('/account');
        const nameField=page.getByLabel('姓名',{exact:true});
        await expect(nameField).toBeVisible({timeout:20000});
        const savedName=`X03 ${kind} ${role} 已改名`;
        await nameField.fill(savedName);
        const saved=page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/me')&&r.request().method()==='PATCH');
        await page.getByRole('button',{name:'保存更改',exact:true}).click();
        expect((await saved).status()).toBe(200);
        await expect(page.getByText('账户信息已保存。',{exact:true})).toBeVisible();
        await page.reload();
        await expect(page.getByLabel('姓名',{exact:true})).toHaveValue(savedName);
        expect((await f.json(person.context,'/auth/me')).name).toBe(savedName);

        // Real 422 (over-length name past the input's maxLength): error stays visible in the
        // form, the stored name is unchanged, and a valid retry recovers.
        await page.getByLabel('姓名',{exact:true}).evaluate((node,value)=>{(node as HTMLInputElement).value=value;},'超'.repeat(81));
        const refused=page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/me')&&r.request().method()==='PATCH');
        await page.getByRole('button',{name:'保存更改',exact:true}).click();
        expect((await refused).status()).toBe(422);
        await expect(page.getByRole('alert').filter({hasText:'填写的内容不符合要求，请检查后重试。'})).toBeVisible();
        expect((await f.json(person.context,'/auth/me')).name).toBe(savedName);
        await page.getByLabel('姓名',{exact:true}).fill(savedName);
        await page.getByRole('button',{name:'保存更改',exact:true}).click();
        await expect(page.getByText('账户信息已保存。',{exact:true})).toBeVisible();
        await page.close();

        // Workspace settings write boundary: owner/admin save on the real page; member/viewer
        // see disabled fields with no save button, and the API refuses their write.
        const settings=await person.context.newPage();
        await settings.goto(`/app/${ws.id}/settings`);
        const workspaceName=settings.getByLabel('工作区名称',{exact:true});
        await expect(workspaceName).toBeVisible({timeout:20000});
        if(role==='owner'||role==='admin'){
          await expect(workspaceName).toBeEnabled();
          await workspaceName.fill(`X03 ${kind} ${role} 更新的工作区`);
          const patched=settings.waitForResponse(r=>r.url().endsWith(`/api/v1/workspaces/${ws.id}`)&&r.request().method()==='PATCH');
          await settings.getByRole('button',{name:'保存更改',exact:true}).click();
          expect((await patched).status()).toBe(200);
          await expect(settings.getByText('工作区信息已保存。',{exact:true})).toBeVisible();
          await settings.reload();
          await expect(settings.getByLabel('工作区名称',{exact:true})).toHaveValue(`X03 ${kind} ${role} 更新的工作区`);
        }else{
          await expect(workspaceName).toBeDisabled();
          await expect(settings.getByRole('button',{name:'保存更改',exact:true})).toHaveCount(0);
          await expectApiError(f,person.context,'PATCH',`/workspaces/${ws.id}`,{name:'越权改名',description:''},403,'forbidden');
        }
        await settings.close();
      }finally{await f.close();}
    });
  }
}

test('X-03 platform admin: account profile save on the real portal session; team workspace settings stay refused',async({browser})=>{
  test.setTimeout(240000);
  const f=await platformFixture(browser);
  try{
    const teamOwner=await f.account('X03 平台对照所有者');
    const ws=await f.json(teamOwner.context,'/workspaces','POST',{name:'X03 平台对照工作区',kind:'client'});
    const ui=await f.context();
    const page=await ui.newPage();
    await page.goto('/login');
    await page.getByLabel('邮箱',{exact:true}).fill(f.adminEmail);
    await page.getByLabel(/^密码/).fill(f.password);
    await page.getByRole('button',{name:'登录',exact:true}).click();
    await expect(page).toHaveURL(/\/platform\/users$/,{timeout:20000});

    // The platform administrator is still a normal account for personal profile edits.
    await page.goto('/account');
    await expect(page.getByLabel('姓名',{exact:true})).toBeVisible({timeout:20000});
    await page.getByLabel('姓名',{exact:true}).fill('X03 平台管理员已改名');
    const saved=page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/me')&&r.request().method()==='PATCH');
    await page.getByRole('button',{name:'保存更改',exact:true}).click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByText('账户信息已保存。',{exact:true})).toBeVisible();
    expect((await f.json(f.admin,'/auth/me')).name).toBe('X03 平台管理员已改名');

    // Platform authority grants nothing inside a customer workspace: settings write and read
    // both refuse, matching the isolation already proven for business data.
    await expectApiError(f,f.admin,'PATCH',`/workspaces/${ws.id}`,{name:'平台越权改名',description:''},404,'workspace_not_found');
    await expectApiError(f,f.admin,'GET',`/workspaces/${ws.id}/members`,undefined,404,'workspace_not_found');
  }finally{await f.close();}
});

// X-03 §2 row 7 (主动退出工作区): admin/member/viewer may leave, owner may not. Existing
// evidence covers the delayed-response race (workspace-leave-stale) and owner 403 only;
// this walks the real confirm dialog per role, including zero-write cancel, and proves the
// membership actually disappears and the old workspace shell falls back.
test('X-03 leave workspace per role: cancel zero writes, real leave, owner refusal on page and API',async({browser})=>{
  test.setTimeout(300000);
  const f=await platformFixture(browser);
  try{
    const owner=await f.account('X03 退出所有者');
    const ws=await f.json(owner.context,'/workspaces','POST',{name:'X03 退出工作区',kind:'client'});
    const p=`/workspaces/${ws.id}`;
    for(const role of ['admin','member','viewer'] as const){
      const person=await invite(f,owner,p,role,`X03 退出${role}`);
      const page=await loginViaUi(f,person);
      await expect(page).toHaveURL(new RegExp(`/app/${ws.id}/${role==='member'?'work':'overview'}$`),{timeout:20000});
      await page.goto(`/app/${ws.id}/settings`);
      await page.getByRole('button',{name:'退出工作区',exact:true}).click();
      const dialog=page.getByRole('alertdialog');
      await expect(dialog).toContainText('重新加入需要新的邀请');
      // Cancel is zero writes: the membership survives and the dialog closes.
      await dialog.getByRole('button',{name:'取消',exact:true}).click();
      await expect(dialog).toHaveCount(0);
      expect((await f.json(owner.context,`${p}/members`)).items.some((m:{user_id:string})=>m.user_id===person.user.id)).toBe(true);
      // Real leave through the same dialog.
      await page.getByRole('button',{name:'退出工作区',exact:true}).click();
      const left=page.waitForResponse(r=>r.url().endsWith(`/api/v1${p}/leave`)&&r.request().method()==='POST');
      await page.getByRole('alertdialog').getByRole('button',{name:'确认退出',exact:true}).click();
      expect((await left).status()).toBe(200);
      await expect(page).toHaveURL(/\/workspaces$/,{timeout:20000});
      await expect(page.getByText('暂无工作区',{exact:true})).toBeVisible();
      expect((await f.json(owner.context,`${p}/members`)).items.some((m:{user_id:string})=>m.user_id===person.user.id)).toBe(false);
      // Replaying the leave after it succeeded is refused, not silently repeated.
      await expectApiError(f,person.context,'POST',`${p}/leave`,{},404,'workspace_not_found');
      // The old workspace shell falls back instead of showing stale data.
      await page.goto(`/app/${ws.id}/overview`);
      await expect(page.getByRole('alert').filter({hasText:'工作区不存在，或你已没有访问权限。'}).first()).toBeVisible({timeout:20000});
      await page.close();
    }
    // Owner: no leave button on the page, and the API refuses owner_cannot_leave.
    const ownerPage=await loginViaUi(f,owner);
    await expect(ownerPage).toHaveURL(new RegExp(`/app/${ws.id}/overview$`),{timeout:20000});
    await ownerPage.goto(`/app/${ws.id}/settings`);
    await expect(ownerPage.getByLabel('工作区名称',{exact:true})).toBeVisible({timeout:20000});
    await expect(ownerPage.getByRole('button',{name:'退出工作区',exact:true})).toHaveCount(0);
    await expectApiError(f,owner.context,'POST',`${p}/leave`,{},403,'owner_cannot_leave');
    await ownerPage.close();
  }finally{await f.close();}
});