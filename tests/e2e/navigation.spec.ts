import {test, expect} from '@playwright/test';
import {fixture, capture} from './helpers/roles';

test('brand navigation exposes five business groups and contextual destination links', async ({browser}) => {
  const f = await fixture(browser);
  try {
    const page = await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/projects`);
    const primary = page.getByRole('navigation',{name:'主要导航',exact:true});
    await expect(primary.getByRole('link')).toHaveCount(5);
    await expect(primary.getByRole('link')).toHaveText(['工作台','计划与需求','合作管理','品牌与商品','资料库']);
    await expect(primary.getByRole('link',{name:'合作管理',exact:true})).toHaveAttribute('aria-current','location');
    const cooperation = page.getByRole('navigation',{name:'合作管理页面',exact:true});
    await cooperation.getByRole('link',{name:'合作方',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/partners$`));
    await expect(primary.getByRole('link',{name:'合作管理',exact:true})).toHaveAttribute('aria-current','location');
    await cooperation.getByRole('link',{name:'合作项目',exact:true}).click();
    await page.getByRole('link',{name:'计划与需求',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/plans$`));
    await page.getByRole('navigation',{name:'计划与需求页面',exact:true}).getByRole('link',{name:'需求简报',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/briefs$`));
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/plans$`));
    await page.getByRole('link',{name:'工作区管理',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/settings$`));
    const management = page.getByRole('navigation',{name:'工作区管理页面',exact:true});
    await expect(management.getByRole('link')).toHaveText(['基本设置','成员与邀请','预算与收支','经营统计','操作记录']);
    await management.getByRole('link',{name:'成员与邀请',exact:true}).click();
    await expect(page.getByRole('heading',{name:'成员与邀请',exact:true})).toBeVisible();
    const task = await f.task('导航深链接任务',f.owner.user.id);
    const deep = `/app/${f.ws.id}/projects/${f.project.id}?task=${task.id}`;
    await page.goto(deep);
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`projects/${f.project.id}\\?task=${task.id}$`));
    await expect(primary.getByRole('link',{name:'合作管理',exact:true})).toHaveAttribute('aria-current','location');
    await expect(cooperation.getByRole('link',{name:'合作项目',exact:true})).toHaveAttribute('aria-current','location');
    await expect(page.getByRole('heading',{name:'导航深链接任务',exact:true})).toBeVisible();
  } finally {await f.owner.context.close();}
});

test('all brand roles retain available management tabs without gaining audit access', async ({browser}) => {
  for (const role of ['owner','admin','member','viewer'] as const) {
    const f = await fixture(browser);
    const actor = role==='owner'?f.owner:await f.invite(role);
    try {
      const page=await actor.context.newPage();
      await page.goto(`/app/${f.ws.id}/members`);
      const nav=page.getByRole('navigation',{name:'工作区管理页面',exact:true});
      await expect(nav.getByRole('link',{name:'操作记录',exact:true})).toHaveCount(['owner','admin'].includes(role)?1:0);
      await expect(nav.getByRole('link',{name:'成员与邀请',exact:true})).toHaveAttribute('aria-current','page');
      // Ordinary workspaces must never display the independent demo's identity controls.
      await expect(page.getByRole('link',{name:'本地角色验收',exact:true})).toBeVisible();
      await expect(page.getByRole('group',{name:'本地调试角色'})).toHaveCount(0);
      if(role==='member'||role==='viewer') expect((await actor.context.request.get(`/api/v1${f.base}/audit`)).status()).toBe(403);
      await page.setViewportSize({width:390,height:844});
      await page.getByRole('button',{name:'打开导航',exact:true}).click();
      await expect(page.getByRole('link',{name:'工作区管理',exact:true})).toBeVisible();
      await page.getByRole('link',{name:'合作管理',exact:true}).click();
      await expect(page.getByRole('button',{name:'打开导航',exact:true})).toBeVisible();
      await expect(page.getByRole('heading',{name:'合作项目',exact:true})).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    } finally {if(actor!==f.owner)await actor.context.close();await f.owner.context.close();}
  }
});

test('grouped navigation stays legible collapsed and at four viewport widths', async ({browser}) => {
  const f=await fixture(browser);
  try {
    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/projects`);
    await page.getByRole('button',{name:'收起侧栏',exact:true}).click();
    await expect(page.getByRole('link',{name:'合作管理',exact:true})).toHaveAttribute('title','合作管理');
    await page.getByRole('link',{name:'工作区管理',exact:true}).click();
    await expect(page.getByRole('heading',{name:'工作区设置',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'展开侧栏',exact:true}).click();
    await capture(page,'navigation-settings');
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole('link',{name:'合作管理',exact:true}).click();
    const first=page.getByRole('navigation',{name:'合作管理页面',exact:true}).getByRole('link',{name:'合作项目',exact:true});
    await first.focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('navigation',{name:'合作管理页面',exact:true}).getByRole('link',{name:'合作邀请',exact:true})).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('navigation',{name:'合作管理页面',exact:true}).getByRole('link',{name:'合作方',exact:true})).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/partners$`));
    await capture(page,'navigation-partners');
    await page.getByRole('button',{name:'打开导航',exact:true}).click();
    await expect(page.getByRole('link',{name:'工作区管理',exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({path:'.runtime/roles/navigation-mobile-menu-390.png',fullPage:true,animations:'disabled'});
  } finally {await f.owner.context.close();}
});
