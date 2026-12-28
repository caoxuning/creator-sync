import {test,expect} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';

test('eight team roles land on their actual home and receive role-specific navigation', async ({browser}) => {
  test.setTimeout(180000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('Nine-home brand owner');
    const creatorOwner = await f.account('Nine-home creator owner');
    const bw = await f.json(brandOwner.context, '/workspaces', 'POST', {name: 'Nine-home brand', kind: 'client'});
    const cw = await f.json(creatorOwner.context, '/workspaces', 'POST', {name: 'Nine-home creator', kind: 'creator'});
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    async function inviteRole(owner: typeof brandOwner, workspacePath: string, role: 'admin' | 'member' | 'viewer', name: string) {
      const person = await f.account(name);
      const issued = await f.json(owner.context, `${workspacePath}/invitations`, 'POST', {email: person.email, role});
      await f.json(person.context, '/invitations/accept', 'POST', {token: issued.token});
      return {role, person};
    }
    const brandRows = [
      {role: 'owner' as const, person: brandOwner},
      await inviteRole(brandOwner, bp, 'admin', 'Nine-home brand admin'),
      await inviteRole(brandOwner, bp, 'member', 'Nine-home brand member'),
      await inviteRole(brandOwner, bp, 'viewer', 'Nine-home brand viewer'),
    ];
    const creatorRows = [
      {role: 'owner' as const, person: creatorOwner},
      await inviteRole(creatorOwner, cp, 'admin', 'Nine-home creator admin'),
      await inviteRole(creatorOwner, cp, 'member', 'Nine-home creator member'),
      await inviteRole(creatorOwner, cp, 'viewer', 'Nine-home creator viewer'),
    ];

    for (const [kind, workspace, rows] of [['brand', bw, brandRows], ['creator', cw, creatorRows]] as const) {
      for (const {role, person} of rows) {
        const page = await person.context.newPage();
        const home = `/app/${workspace.id}/${role === 'member' ? 'work' : 'overview'}`;
        await page.goto('/login');
        await expect(page).toHaveURL(new RegExp(`${home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
        await expect(page.getByRole('navigation', {name: '主要导航', exact: true})).toBeVisible();
        if (kind === 'brand') {
          await expect(page.getByRole('navigation', {name: '主要导航', exact: true}).getByRole('link')).toHaveCount(6);
          await expect(page.getByRole('navigation', {name: '主要导航', exact: true}).getByRole('link', {name: '资料', exact: true})).toBeVisible();
          for (const moduleLabel of ['聊天', '市场', '合作', '管理'])
            await expect(page.getByRole('navigation', {name: '主要导航', exact: true}).getByRole('link', {name: moduleLabel, exact: true})).toBeVisible();
          const homeLabel = role === 'member' ? '我的工作' : role === 'viewer' ? '品牌概览' : '工作台';
          await expect(page.getByRole('navigation', {name: '主要导航', exact: true}).getByRole('link', {name: homeLabel, exact: true})).toBeVisible();
          await page.goto(`/app/${workspace.id}/members`);
          const management = page.getByRole('navigation', {name: '管理页面', exact: true});
          await expect(management.getByRole('link', {name: '操作记录', exact: true})).toHaveCount(['owner', 'admin'].includes(role) ? 1 : 0);
          await expect(management.getByRole('link', {name: '预算与收支', exact: true})).toHaveCount(['owner', 'admin'].includes(role) ? 1 : 0);
        } else {
          await expect(page.getByRole('navigation', {name: '主要导航', exact: true}).getByRole('link')).toHaveCount(6);
          await expect(page.getByRole('navigation', {name: '主要导航', exact: true}).getByRole('link', {name: '品牌与商品', exact: true})).toHaveCount(0);
          for (const moduleLabel of ['聊天', '市场', '合作', '资料', '管理'])
            await expect(page.getByRole('navigation', {name: '主要导航', exact: true}).getByRole('link', {name: moduleLabel, exact: true})).toBeVisible();
          const homeLabel = role === 'member' ? '团队协作' : '工作台';
          await expect(page.getByRole('navigation', {name: '主要导航', exact: true}).getByRole('link', {name: homeLabel, exact: true})).toBeVisible();
          await page.goto(`/app/${workspace.id}/projects`);
          const cooperation = page.getByRole('navigation', {name: '合作页面', exact: true});
          await expect(cooperation.getByRole('link', {name: '我的项目', exact: true})).toHaveAttribute('aria-current', 'page');
          await expect(cooperation.getByRole('link', {name: '合作邀请', exact: true})).toBeVisible();
          await expect(cooperation.getByRole('link', {name: '资源排期', exact: true})).toBeVisible();
          await page.goto(`/app/${workspace.id}/members`);
          const management = page.getByRole('navigation', {name: '管理页面', exact: true});
          await expect(management.getByRole('link', {name: '预算与收支', exact: true})).toHaveCount(['owner', 'admin'].includes(role) ? 1 : 0);
          await expect(management.getByRole('link', {name: '经营统计', exact: true})).toHaveCount(['owner', 'admin'].includes(role) ? 1 : 0);
          await expect(management.getByRole('link', {name: '操作记录', exact: true})).toHaveCount(['owner', 'admin'].includes(role) ? 1 : 0);
          if (['owner', 'admin'].includes(role)) {
            await management.getByRole('link', {name: '操作记录', exact: true}).click();
            await expect(page.getByRole('heading', {name: '操作记录', exact: true})).toBeVisible();
            await page.goto(`/app/${workspace.id}/members`);
          }
        }
        await page.close();
      }
    }
  } finally {
    await f.close();
  }
});
