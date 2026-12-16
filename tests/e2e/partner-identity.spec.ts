import {test,expect} from '@playwright/test';
import {fixture,capture,headers} from './helpers/roles';

test('partner identity is read-only while brand notes remain editable',async({browser})=>{
  const f=await fixture(browser);
  try {
    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/partners`);
    const row=page.locator(`[data-partner-id="${f.partner.id}"]`);
    await expect(row).toContainText(f.partner.id);
    await expect(row).toContainText('未登记');
    await row.getByRole('button',{name:`编辑备注 ${f.partner.name}`,exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'编辑备注',exact:true});
    await expect(dialog).toContainText(f.partner.id);
    await expect(dialog.getByRole('textbox')).toHaveCount(1);
    await dialog.getByLabel('备注',{exact:true}).fill('品牌私有备注：交付前核对授权');
    const saved=page.waitForResponse(r=>r.url().endsWith(`/partners/${f.partner.id}`)&&r.request().method()==='PATCH');
    await dialog.getByRole('button',{name:'保存备注',exact:true}).click();
    const response=await saved;
    expect(response.status()).toBe(200);
    const current=await response.json();
    expect(current.id).toBe(f.partner.id);
    expect(current.name).toBe(f.partner.name);
    expect(current.email).toBeNull();
    await page.reload();
    await row.getByText('查看备注',{exact:true}).click();
    await expect(row).toContainText('品牌私有备注：交付前核对授权');
    await capture(page,'partner-identity');
  } finally {await f.owner.context.close();}
});

test('newly registered email is displayed unchanged and forged edits are rejected atomically',async({browser})=>{
  const f=await fixture(browser);
  try {
    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/partners`);
    await page.getByRole('button',{name:'新建合作方',exact:true}).click();
    const create=page.getByRole('dialog',{name:'新建合作方',exact:true});
    await create.getByLabel('合作方名称',{exact:true}).fill('登记邮箱验收工作室');
    await create.getByLabel('邮箱',{exact:true}).fill('identity@example.com');
    await create.getByRole('button',{name:'保存合作方',exact:true}).click();
    await expect(create).not.toBeVisible();
    const row=page.getByRole('listitem').filter({hasText:'登记邮箱验收工作室'});
    await expect(row).toContainText('identity@example.com');
    const id=await row.getAttribute('data-partner-id');
    const path=`/api/v1${f.base}/partners/${id}`;
    const before=await (await f.owner.context.request.get(`/api/v1${f.base}/partners?limit=100`)).json();
    const original=before.items.find((item:{id:string})=>item.id===id);
    const forged=await f.owner.context.request.patch(path,{headers,data:{version:original.version,email:'replacement@example.com',notes:'不应一并保存'}});
    expect(forged.status()).toBe(422);
    const after=await (await f.owner.context.request.get(`/api/v1${f.base}/partners?limit=100`)).json();
    expect(after.items.find((item:{id:string})=>item.id===id)).toEqual(original);
    await row.getByRole('button',{name:'编辑备注 登记邮箱验收工作室',exact:true}).click();
    const edit=page.getByRole('dialog',{name:'编辑备注',exact:true});
    await expect(edit).toContainText('identity@example.com');
    await expect(edit.getByRole('textbox')).toHaveCount(1);
    await capture(page,'partner-note-editor');
  } finally {await f.owner.context.close();}
});
