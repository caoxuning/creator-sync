import {test, expect} from '@playwright/test';
import {fixture, capture} from './helpers/roles';

test('brand navigation switches six top-level modules and keeps small pages as section tabs', async ({browser}) => {
  const f = await fixture(browser);
  try {
    const page = await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/projects`);
    const primary = page.getByRole('navigation',{name:'主要导航',exact:true});
    await expect(primary.getByRole('link')).toHaveCount(6);
    await expect(primary.getByRole('link')).toHaveText(['工作台','聊天','市场','合作','资料','管理']);
    await expect(primary.getByRole('link',{name:'合作',exact:true})).toHaveAttribute('aria-current','location');
    const cooperation = page.getByRole('navigation',{name:'合作页面',exact:true});
    await expect(cooperation.getByRole('link')).toHaveText(['内容计划','需求简报','合作项目','合作邀请','合作方','总体项目','资源排期']);
    await cooperation.getByRole('link',{name:'合作方',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/partners$`));
    await expect(primary.getByRole('link',{name:'合作',exact:true})).toHaveAttribute('aria-current','location');
    await cooperation.getByRole('link',{name:'内容计划',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/plans$`));
    await expect(cooperation.getByRole('link',{name:'内容计划',exact:true})).toHaveAttribute('aria-current','page');
    await cooperation.getByRole('link',{name:'需求简报',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/briefs$`));
    await expect(cooperation.getByRole('link',{name:'需求简报',exact:true})).toHaveAttribute('aria-current','page');
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/plans$`));
    // 聊天 and 市场 are single-purpose modules: direct rail switch, no section tabs.
    await primary.getByRole('link',{name:'聊天',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/messages$`));
    await expect(primary.getByRole('link',{name:'聊天',exact:true})).toHaveAttribute('aria-current','page');
    await expect(page.locator('.section-navigation')).toHaveCount(0);
    await expect(page.getByRole('heading',{name:'站内会话',exact:true})).toBeVisible();
    await primary.getByRole('link',{name:'市场',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/marketplace$`));
    await expect(primary.getByRole('link',{name:'市场',exact:true})).toHaveAttribute('aria-current','page');
    await expect(page.locator('.section-navigation')).toHaveCount(0);
    // 资料 is the old 品牌与商品 + 资料库 + 成果资产.
    await primary.getByRole('link',{name:'资料',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/catalog$`));
    const data = page.getByRole('navigation',{name:'资料页面',exact:true});
    await expect(data.getByRole('link')).toHaveText(['品牌与商品','资料库','成果资产']);
    await data.getByRole('link',{name:'资料库',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/assets$`));
    await expect(page.getByRole('heading',{name:'资料库',exact:true})).toBeVisible();
    // 管理 is the sixth top-level module, not a separate rail block.
    await primary.getByRole('link',{name:'管理',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/settings$`));
    const management = page.getByRole('navigation',{name:'管理页面',exact:true});
    await expect(management.getByRole('link')).toHaveText(['基本设置','成员与邀请','预算与收支','经营统计','操作记录']);
    await management.getByRole('link',{name:'成员与邀请',exact:true}).click();
    await expect(page.getByRole('heading',{name:'成员与邀请',exact:true})).toBeVisible();
    const task = await f.task('导航深链接任务',f.owner.user.id);
    const deep = `/app/${f.ws.id}/projects/${f.project.id}?task=${task.id}`;
    await page.goto(deep);
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`projects/${f.project.id}\\?task=${task.id}$`));
    await expect(primary.getByRole('link',{name:'合作',exact:true})).toHaveAttribute('aria-current','location');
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
      const nav=page.getByRole('navigation',{name:'管理页面',exact:true});
      await expect(nav.getByRole('link',{name:'操作记录',exact:true})).toHaveCount(['owner','admin'].includes(role)?1:0);
      await expect(nav.getByRole('link',{name:'成员与邀请',exact:true})).toHaveAttribute('aria-current','page');
      await expect(page.getByRole('navigation',{name:'主要导航',exact:true}).getByRole('link',{name:'管理',exact:true})).toHaveAttribute('aria-current','location');
      // Ordinary workspaces must never display the independent demo's identity controls.
      await expect(page.getByRole('link',{name:'本地角色验收',exact:true})).toBeVisible();
      await expect(page.getByRole('group',{name:'本地调试角色'})).toHaveCount(0);
      if(role==='member'||role==='viewer') expect((await actor.context.request.get(`/api/v1${f.base}/audit`)).status()).toBe(403);
      await page.setViewportSize({width:390,height:844});
      const mobileNavButton = page.getByRole('button',{name:'打开导航',exact:true});
      await mobileNavButton.click();
      await expect(page.getByRole('link',{name:'管理',exact:true})).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('link',{name:'管理',exact:true})).toBeHidden();
      await expect(page.getByRole('button',{name:'打开导航',exact:true})).toBeFocused();
      await mobileNavButton.click();
      await page.getByRole('link',{name:'合作',exact:true}).click();
      await expect(page.getByRole('button',{name:'打开导航',exact:true})).toBeVisible();
      await expect(page.getByRole('heading',{name:'合作项目',exact:true})).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    } finally {if(actor!==f.owner)await actor.context.close();await f.owner.context.close();}
  }
});

test('workspace toolbar keeps a single row and readable switch at responsive boundaries', async ({browser}) => {
  const f = await fixture(browser);
  try {
    const page = await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/plans`);
    const select = page.getByTestId('workspace-switch');
    await expect(select.locator('option:checked')).toHaveText(f.ws.name);
    await expect(page.locator('.account-actions .avatar')).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    for (const width of [1440, 1281, 1280, 1200, 1101, 961, 960, 920, 901, 768, 761, 760, 481, 480, 421, 420, 390, 389, 375, 360, 320]) {
      await page.setViewportSize({width, height: 900});
      const bar = page.locator('.topbar');
      const layout = await bar.evaluate(el => {
        const controls = [...el.querySelectorAll('.command-trigger, .workspace-switch select, .account-actions')];
        const centers = controls.map(control => {
          const rect = control.getBoundingClientRect();
          return rect.top + rect.height / 2;
        });
        const field = el.querySelector('select')!;
        const style = getComputedStyle(field);
        const canvas = document.createElement('canvas').getContext('2d')!;
        canvas.font = `${style.fontSize} ${style.fontFamily}`;
        return {
          spread: Math.max(...centers) - Math.min(...centers),
          room: field.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
          label: canvas.measureText(field.selectedOptions[0].text.slice(0, 4)).width,
          commandHeight: el.querySelector('.command-trigger')?.getBoundingClientRect().height ?? 0,
          selectHeight: field.getBoundingClientRect().height,
          actionsHeight: el.querySelector('.account-actions')?.getBoundingClientRect().height ?? 0,
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      expect(layout.overflow, `${width}px`).toBe(0);
      if (width >= 421) expect(layout.spread, `${width}px`).toBeLessThan(2);
      else expect(layout.spread, `${width}px`).toBeGreaterThan(36);
      expect(layout.room, `${width}px`).toBeGreaterThanOrEqual(layout.label);
      if (width <= 1280) {
        expect(layout.commandHeight, `${width}px command`).toBeGreaterThanOrEqual(44);
        expect(layout.selectHeight, `${width}px select`).toBeGreaterThanOrEqual(44);
      }
      expect(layout.actionsHeight, `${width}px actions`).toBeGreaterThanOrEqual(44);
    }
  } finally { await f.owner.context.close(); }
});

test('module rail stays legible collapsed and at four viewport widths', async ({browser}) => {
  const f=await fixture(browser);
  try {
    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/projects`);
    await page.getByRole('button',{name:'收起侧栏',exact:true}).click();
    await expect(page.getByRole('link',{name:'合作',exact:true})).toHaveAttribute('title','合作');
    await page.getByRole('link',{name:'管理',exact:true}).click();
    await expect(page.getByRole('heading',{name:'工作区设置',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'展开侧栏',exact:true}).click();
    await capture(page,'navigation-settings');
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole('link',{name:'合作',exact:true}).click();
    const cooperation=page.getByRole('navigation',{name:'合作页面',exact:true});
    const first=cooperation.getByRole('link',{name:'合作项目',exact:true});
    await first.focus();
    await page.keyboard.press('Tab');
    await expect(cooperation.getByRole('link',{name:'合作邀请',exact:true})).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(cooperation.getByRole('link',{name:'合作方',exact:true})).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/partners$`));
    await capture(page,'navigation-partners');
    await page.getByRole('button',{name:'打开导航',exact:true}).click();
    await expect(page.getByRole('link',{name:'管理',exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({path:'.runtime/roles/navigation-mobile-menu-390.png',fullPage:true,animations:'disabled'});
  } finally {await f.owner.context.close();}
});
