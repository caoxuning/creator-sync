import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

test('U02 creator operation: public profile, service, consultation, quote validity, notification jump and member removal', async ({browser}) => {
  test.setTimeout(180000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('U02 brand owner');
    const creatorOwner = await f.account('U02 creator owner');
    const bw = await f.json(brandOwner.context, '/workspaces', 'POST', {name: 'U02 brand workspace', kind: 'client'});
    const cw = await f.json(creatorOwner.context, '/workspaces', 'POST', {name: 'U02 creator workspace', kind: 'creator'});
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    async function inviteRole(role: 'admin' | 'member' | 'viewer', name: string) {
      const person = await f.account(name);
      const issued = await f.json(creatorOwner.context, `${cp}/invitations`, 'POST', {email: person.email, role});
      await f.json(person.context, '/invitations/accept', 'POST', {token: issued.token});
      return person;
    }
    async function inviteBrandRole(role: 'admin' | 'member' | 'viewer', name: string) {
      const person = await f.account(name);
      const issued = await f.json(brandOwner.context, `${bp}/invitations`, 'POST', {email: person.email, role});
      await f.json(person.context, '/invitations/accept', 'POST', {token: issued.token});
      return person;
    }
    async function expectError(context: typeof brandOwner.context, method: string, path: string, data: unknown, status: number, code: string) {
      const response = await context.request.fetch(f.apiBase + `/api/v1${path}`, {method, headers, data});
      expect(response.status(), `${method} ${path}`).toBe(status);
      expect((await response.json()).error.code).toBe(code);
    }
    const currentQuoteStatus = (page: Page) => page.locator('.coop-section').filter({has: page.getByRole('heading', {name: '当前报价', exact: true})}).locator('.coop-quote-heading .coop-status');
    const creatorAdmin = await inviteRole('admin', 'U02 creator admin');
    const creatorMember = await inviteRole('member', 'U02 creator member');
    const creatorViewer = await inviteRole('viewer', 'U02 creator viewer');
    const brandAdmin = await inviteBrandRole('admin', 'U02 brand admin');
    const brandMember = await inviteBrandRole('member', 'U02 brand member');
    const brandViewer = await inviteBrandRole('viewer', 'U02 brand viewer');

    const profilePath = `${cp}/marketplace/profile`;
    const publicPayload = {display_name: 'U02 public studio', description: 'U02 approved introduction', specialties: ['Photography']};
    await expectError(creatorMember.context, 'PUT', profilePath, {version: 0, payload: publicPayload}, 403, 'forbidden');
    await expectError(creatorViewer.context, 'PUT', profilePath, {version: 0, payload: publicPayload}, 403, 'forbidden');
    const profilePage = await creatorOwner.context.newPage();
    await profilePage.goto(`/app/${cw.id}/marketplace?tab=profile`);
    await profilePage.getByLabel('公开名称', {exact: true}).fill('U02 public studio');
    await profilePage.getByLabel('公开介绍', {exact: true}).fill('U02 approved introduction');
    await profilePage.getByLabel(/专业领域/).fill('Photography');
    const saveProfileReply = profilePage.waitForResponse(r => r.request().method() === 'PUT' && new URL(r.url()).pathname.endsWith('/marketplace/profile'));
    await profilePage.getByRole('button', {name: '保存草稿', exact: true}).click();
    await profilePage.getByRole('alertdialog').getByRole('button', {name: '确认保存', exact: true}).click();
    expect((await saveProfileReply).ok()).toBeTruthy();
    await expect(profilePage.getByRole('alertdialog')).toHaveCount(0);
    await profilePage.close();
    const savedProfile = await f.json(creatorOwner.context, profilePath);
    expect(savedProfile.draft.display_name).toBe('U02 public studio');
    const publishPage = await creatorAdmin.context.newPage();
    await publishPage.goto(`/app/${cw.id}/marketplace?tab=profile`);
    const publishProfileReply = publishPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/marketplace/profile/publish'));
    await publishPage.getByRole('button', {name: '发布已保存草稿', exact: true}).click();
    await publishPage.getByRole('alertdialog').getByRole('button', {name: '确认公开', exact: true}).click();
    expect((await publishProfileReply).ok()).toBeTruthy();
    await expect(publishPage.getByRole('alertdialog')).toHaveCount(0);
    await publishPage.close();
    let profile = await f.json(creatorOwner.context, profilePath);
    const anonymous = await f.context();
    expect((await f.json(anonymous, `/marketplace/profiles/${cw.id}`)).payload.display_name).toBe('U02 public studio');

    const uploaded = await creatorMember.context.request.post(f.apiBase + `/api/v1${cp}/marketplace/uploads`, {
      headers,
      multipart: {file: {name: 'u02-work.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/forest.jpg')}},
    });
    expect(uploaded.status()).toBe(201);
    const workMedia = await uploaded.json();
    const workPayload = {
      title: 'U02 member work', description: 'U02 work draft', content_type: 'image', quantity: 1,
      amount_minor: 10000, delivery_days: 5, revision_limit: 1, due_date: '2028-04-20', options: [], media_ids: [workMedia.id],
    };
    await expectError(creatorViewer.context, 'POST', `${cp}/marketplace/listings`, {kind: 'work', payload: workPayload}, 403, 'forbidden');
    const workPage = await creatorMember.context.newPage();
    await workPage.goto(`/app/${cw.id}/marketplace?tab=work`);
    await workPage.getByRole('button', {name: '新建作品', exact: true}).click();
    const workForm = workPage.getByRole('dialog', {name: '新建作品', exact: true});
    await workForm.getByLabel('标题', {exact: true}).fill('U02 member work');
    await workForm.getByLabel('公开说明', {exact: true}).fill('U02 work draft');
    await workForm.getByLabel('内容类型', {exact: true}).selectOption('image');
    await workForm.getByLabel('套餐数量', {exact: true}).fill('1');
    await workForm.getByLabel('参考价格（元）', {exact: true}).fill('100.00');
    await workForm.getByLabel('交付周期（天）', {exact: true}).fill('5');
    await workForm.getByLabel('修改次数', {exact: true}).fill('1');
    await workForm.getByLabel('截止日期', {exact: true}).fill('2028-04-20');
    const uploadReply = workPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/marketplace/uploads'));
    await workForm.getByLabel('上传公开图片', {exact: true}).setInputFiles({
      name: 'u02-work.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/forest.jpg'),
    });
    const uploadResponse = await uploadReply;
    expect(uploadResponse.ok()).toBeTruthy();
    await expect(workForm.locator('img')).toHaveCount(1);
    const saveWorkReply = workPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/marketplace/listings'));
    await workForm.getByRole('button', {name: '保存草稿', exact: true}).click();
    expect((await saveWorkReply).ok()).toBeTruthy();
    await expect(workForm).toHaveCount(0);
    await workPage.close();
    let work = (await f.json(creatorMember.context, `${cp}/marketplace/listings?kind=work`)).items.find((row: {draft: {title: string}}) => row.draft.title === 'U02 member work');
    expect(work.status).toBe('draft');
    await expectError(creatorMember.context, 'POST', `${cp}/marketplace/listings/${work.id}/publish`, {version: work.version, rights_confirmed: true}, 403, 'forbidden');
    const publishWorkPage = await creatorAdmin.context.newPage();
    await publishWorkPage.goto(`/app/${cw.id}/marketplace?tab=work`);
    await publishWorkPage.getByRole('button', {name: '发布U02 member work', exact: true}).click();
    const publishWorkDialog = publishWorkPage.getByRole('dialog', {name: '发布作品', exact: true});
    await publishWorkDialog.getByRole('checkbox').check();
    const publishWorkReply = publishWorkPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/publish'));
    await publishWorkDialog.getByRole('button', {name: '确认发布', exact: true}).click();
    expect((await publishWorkReply).ok()).toBeTruthy();
    await expect(publishWorkDialog).toHaveCount(0);
    await publishWorkPage.close();
    work = (await f.json(creatorAdmin.context, `${cp}/marketplace/listings?kind=work`)).items.find((row: {id: string}) => row.id === work.id);
    expect(work.published_version).toBeTruthy();
    for (const person of [brandAdmin, brandMember, brandViewer]) {
      expect((await f.json(person.context, `/marketplace/listings/${work.id}`)).id).toBe(work.id);
      expect((await f.json(person.context, `/marketplace/profiles/${cw.id}`)).payload.display_name).toBe('U02 public studio');
    }

    const serviceTitle = 'U02 service';
    const servicePage = await creatorAdmin.context.newPage();
    await servicePage.goto(`/app/${cw.id}/marketplace?tab=service`);
    await servicePage.getByRole('button', {name: '新建服务套餐', exact: true}).click();
    const serviceForm = servicePage.getByRole('dialog', {name: '新建服务套餐', exact: true});
    await serviceForm.getByLabel('标题', {exact: true}).fill(serviceTitle);
    await serviceForm.getByLabel('公开说明', {exact: true}).fill('U02 service description');
    await serviceForm.getByLabel('内容类型', {exact: true}).selectOption('image');
    await serviceForm.getByLabel('套餐数量', {exact: true}).fill('1');
    await serviceForm.getByLabel('参考价格（元）', {exact: true}).fill('120.00');
    await serviceForm.getByLabel('交付周期（天）', {exact: true}).fill('7');
    await serviceForm.getByLabel('修改次数', {exact: true}).fill('1');
    await serviceForm.getByLabel('截止日期', {exact: true}).fill('2028-04-20');
    const serviceSaveReply = servicePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/marketplace/listings'));
    await serviceForm.getByRole('button', {name: '保存草稿', exact: true}).click();
    expect((await serviceSaveReply).ok()).toBeTruthy();
    await expect(serviceForm).toHaveCount(0);
    const savedService = (await f.json(creatorAdmin.context, `${cp}/marketplace/listings?kind=service`)).items.find((row: {draft: {title: string}}) => row.draft.title === serviceTitle);
    expect(savedService.status).toBe('draft');
    await servicePage.getByRole('button', {name: `发布${serviceTitle}`, exact: true}).click();
    const servicePublishDialog = servicePage.getByRole('dialog', {name: '发布服务套餐', exact: true});
    await servicePublishDialog.getByRole('checkbox').check();
    const servicePublishReply = servicePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/publish'));
    await servicePublishDialog.getByRole('button', {name: '确认发布', exact: true}).click();
    expect((await servicePublishReply).ok()).toBeTruthy();
    await expect(servicePublishDialog).toHaveCount(0);
    await servicePage.close();
    let service = (await f.json(creatorAdmin.context, `${cp}/marketplace/listings?kind=service`)).items.find((row: {id: string}) => row.id === savedService.id);
    expect(service.status).toBe('published');
    const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', {name: 'U02 brand'});
    const consultationInput = (title: string) => ({
      service_id: service.id, service_version: service.published_version, brand_id: brandRow.id,
      title, requirements: `U02 ${title}`, due_date: '2028-04-20', option_keys: [], request_id: crypto.randomUUID(),
    });
    await expectError(brandViewer.context, 'POST', `${bp}/marketplace/consultations`, consultationInput('U02 viewer demand'), 403, 'forbidden');
    for (const [person, title] of [[brandAdmin, 'U02 admin demand'], [brandMember, 'U02 member demand']] as const) {
      const roleConsultation = await f.json(person.context, `${bp}/marketplace/consultations`, 'POST', consultationInput(title));
      expect(roleConsultation.cooperation_id).toBeNull();
      expect(roleConsultation.creator_workspace_id).toBe(cw.id);
      expect((await f.json(brandOwner.context, `${bp}/brand/briefs/${roleConsultation.brief_id}`)).title).toBe(title);
    }
    const consultationPage = await brandOwner.context.newPage();
    await consultationPage.goto(`/discover/${service.id}`);
    await consultationPage.getByRole('link', {name: '发起定制需求', exact: true}).click();
    await consultationPage.getByLabel('所属品牌').selectOption(brandRow.id);
    await consultationPage.getByLabel('需求标题').fill('U02 creator demand');
    await consultationPage.getByLabel('定制要求').fill('U02 private consultation');
    await consultationPage.getByLabel('截止日期').fill('2028-04-20');
    await consultationPage.getByRole('button', {name: '核对并创建需求'}).click();
    const consultationCreated = consultationPage.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/marketplace/consultations'));
    await consultationPage.getByRole('alertdialog').getByRole('button', {name: '确认创建定制需求'}).click();
    const consultationResponse = await consultationCreated;
    expect(consultationResponse.status()).toBe(201);
    const consultation = await consultationResponse.json();
    await expect(consultationPage.getByRole('heading', {name: 'U02 creator demand', exact: true})).toBeVisible();
    await consultationPage.close();
    expect(consultation.cooperation_id).toBeNull();
    let brief = await f.json(brandOwner.context, `${bp}/brand/briefs/${consultation.brief_id}`);
    brief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', {version: brief.version, status: 'ready'});
    const consultationInvitePage = await brandOwner.context.newPage();
    await consultationInvitePage.goto(`/app/${bw.id}/marketplace?tab=consultations`);
    await consultationInvitePage.getByRole('button', {name: '邀请报价 U02 creator demand', exact: true}).click();
    const consultationInviteReply = consultationInvitePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/marketplace/consultations/${consultation.id}/invite`));
    await consultationInvitePage.getByRole('alertdialog').getByRole('button', {name: '确认邀请报价', exact: true}).click();
    const consultationInviteResponse = await consultationInviteReply;
    expect(consultationInviteResponse.ok()).toBeTruthy();
    const invited = await consultationInviteResponse.json();
    await expect(consultationInvitePage.getByRole('alertdialog')).toHaveCount(0);
    await consultationInvitePage.close();
    const cooperationPath = `${cp}/cooperations/${invited.cooperation_id}`;
    for (const person of [creatorMember, creatorViewer]) {
      await expectError(person.context, 'POST', cooperationPath + '/respond', {version: 1, decision: 'accepted'}, 403, 'forbidden');
    }
    const acceptPage = await creatorAdmin.context.newPage();
    await acceptPage.goto(`/app/${cw.id}/cooperations/${invited.cooperation_id}`);
    await acceptPage.getByRole('button', {name: '接受邀请', exact: true}).click();
    const acceptReply = acceptPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${invited.cooperation_id}/respond`));
    await acceptPage.getByRole('alertdialog').getByRole('button', {name: '确认接受', exact: true}).click();
    const acceptResponse = await acceptReply;
    expect(acceptResponse.ok()).toBeTruthy();
    let cooperation = await acceptResponse.json();
    await expect(acceptPage.getByRole('alertdialog')).toHaveCount(0);
    await acceptPage.close();

    const managerInbox = await f.json(creatorAdmin.context, `${cp}/inbox/notifications`);
    const notice = managerInbox.items.find((item: {source_href: string}) => item.source_href.includes(invited.cooperation_id));
    expect(notice).toBeTruthy();
    expect(notice.source_href).toBe(`/app/${cw.id}/cooperations/${invited.cooperation_id}`);
    const managerPage = await creatorAdmin.context.newPage();
    await managerPage.goto(notice.source_href);
    await expect(managerPage.getByRole('heading', {name: 'U02 creator demand', exact: true})).toBeVisible();
    const inboxPage = await creatorAdmin.context.newPage();
    await inboxPage.goto(`/app/${cw.id}/notifications`);
    await expect(inboxPage.getByRole('article').first()).toBeVisible();

    let quotePage = await f.json(creatorMember.context, cooperationPath + '/quotes', 'POST', {
      version: cooperation.version, quantity: 1, amount_minor: 12000, due_date: '2028-04-19',
      scope: 'U02 quote scope', revision_limit: 1, notes: '', valid_until: '2020-01-01T10:00:00Z',
    });
    const expiredQuote = quotePage.quotes[0];
    await expectError(creatorAdmin.context, 'POST', cooperationPath + `/quotes/${expiredQuote.id}/submit`, {
      version: quotePage.version,
    }, 409, 'quote_expired');
    expect((await f.json(creatorAdmin.context, cooperationPath)).project_id).toBeNull();
    cooperation = await f.json(creatorAdmin.context, cooperationPath);
    quotePage = await f.json(creatorMember.context, cooperationPath + '/quotes', 'POST', {
      version: cooperation.version, quantity: 1, amount_minor: 12000, due_date: '2028-04-19',
      scope: 'U02 quote scope revised', revision_limit: 1, notes: '', valid_until: '2028-04-20T12:00:00Z',
    });
    const futureQuote = quotePage.quotes[quotePage.quotes.length - 1];
    quotePage = await f.json(creatorAdmin.context, cooperationPath + `/quotes/${futureQuote.id}/submit`, 'POST', {
      version: quotePage.version,
    });
    expect(quotePage.project_id).toBeNull();
    for (const person of [brandMember, brandViewer]) {
      await expectError(person.context, 'POST', `${bp}/cooperations/${invited.cooperation_id}/quotes/${futureQuote.id}/request-changes`, {
        version: quotePage.version, comment: 'U02 requested revision',
      }, 403, 'forbidden');
    }
    const requestChangesPage = await brandOwner.context.newPage();
    await requestChangesPage.goto(`/app/${bw.id}/cooperations/${invited.cooperation_id}`);
    await expect(requestChangesPage.getByRole('heading', {name: 'U02 creator demand', exact: true})).toBeVisible();
    await expect(currentQuoteStatus(requestChangesPage)).toHaveText('已提交');
    await requestChangesPage.getByLabel('修改意见', {exact: true}).fill('U02 clarify scope before confirmation');
    await requestChangesPage.getByRole('button', {name: '要求修改报价', exact: true}).click();
    const requestChangesDialog = requestChangesPage.getByRole('alertdialog');
    await expect(requestChangesDialog).toContainText('退回第 1 版报价');
    await expect(requestChangesDialog).toContainText('U02 clarify scope before confirmation');
    const requestChangesReply = requestChangesPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${invited.cooperation_id}/quotes/${futureQuote.id}/request-changes`));
    await requestChangesDialog.getByRole('button', {name: '确认退改', exact: true}).click();
    const requestChangesResponse = await requestChangesReply;
    expect(requestChangesResponse.ok()).toBeTruthy();
    quotePage = await requestChangesResponse.json();
    await expect(requestChangesPage.getByRole('alertdialog')).toHaveCount(0);
    await expect(currentQuoteStatus(requestChangesPage)).toHaveText('待修改');
    await expect(requestChangesPage.locator('.coop-comment').filter({hasText: 'U02 clarify scope before confirmation'}).first()).toBeVisible();
    await expect(requestChangesPage.getByRole('button', {name: '要求修改报价', exact: true})).toHaveCount(0);
    await requestChangesPage.close();
    expect(quotePage.quotes.find((row: {id: string}) => row.id === futureQuote.id).status).toBe('changes_requested');
    expect(quotePage.project_id).toBeNull();
    const quoteDraftPage = await creatorMember.context.newPage();
    await quoteDraftPage.goto(`/app/${cw.id}/cooperations/${invited.cooperation_id}`);
    await expect(quoteDraftPage.getByRole('heading', {name: '新一版方案', exact: true})).toBeVisible();
    await quoteDraftPage.getByLabel('报价金额（元）', {exact: true}).fill('115.00');
    await quoteDraftPage.getByLabel('方案说明', {exact: true}).fill('U02 quote scope returned and revised');
    const quoteDraftReply = quoteDraftPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${invited.cooperation_id}/quotes`));
    await quoteDraftPage.getByRole('button', {name: '保存方案草稿', exact: true}).click();
    expect((await quoteDraftReply).ok()).toBeTruthy();
    await expect(quoteDraftPage.getByText('方案草稿已保存', {exact: true})).toBeVisible();
    await quoteDraftPage.close();
    quotePage = await f.json(creatorAdmin.context, cooperationPath);
    const revisedQuote = quotePage.quotes[quotePage.quotes.length - 1];
    await expectError(creatorMember.context, 'POST', cooperationPath + `/quotes/${revisedQuote.id}/submit`, {
      version: quotePage.version,
    }, 403, 'forbidden');
    const quoteSubmitPage = await creatorAdmin.context.newPage();
    await quoteSubmitPage.goto(`/app/${cw.id}/cooperations/${invited.cooperation_id}`);
    const quoteSubmitReply = quoteSubmitPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${invited.cooperation_id}/quotes/${revisedQuote.id}/submit`));
    await quoteSubmitPage.getByRole('button', {name: '正式提交报价', exact: true}).click();
    await quoteSubmitPage.getByRole('alertdialog').getByRole('button', {name: '确认提交', exact: true}).click();
    expect((await quoteSubmitReply).ok()).toBeTruthy();
    await expect(quoteSubmitPage.getByRole('alertdialog')).toHaveCount(0);
    await quoteSubmitPage.close();
    quotePage = await f.json(creatorAdmin.context, cooperationPath);
    expect(quotePage.project_id).toBeNull();
    const latestBrief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`);
    const submittedQuote = quotePage.quotes.find((row: {id: string}) => row.id === revisedQuote.id);
    const confirmPath = `${bp}/cooperations/${invited.cooperation_id}/quotes/${revisedQuote.id}/confirm`;
    const confirmBody = {version: quotePage.version, brief_version: latestBrief.version, quote_version: submittedQuote.version};
    const projectsBeforeConfirm = await f.json(brandOwner.context, `${bp}/brand/projects`);
    await expectError(brandAdmin.context, 'POST', confirmPath, {...confirmBody, version: quotePage.version - 1}, 409, 'version_conflict');
    await expectError(brandAdmin.context, 'POST', confirmPath, {...confirmBody, quote_version: submittedQuote.version - 1}, 409, 'quote_version_conflict');
    await expectError(brandAdmin.context, 'POST', confirmPath, {...confirmBody, brief_version: latestBrief.version - 1}, 409, 'brief_version_conflict');
    expect((await f.json(brandOwner.context, `${bp}/cooperations/${invited.cooperation_id}`)).project_id).toBeNull();
    expect((await f.json(brandOwner.context, `${bp}/brand/projects`)).total).toBe(projectsBeforeConfirm.total);
    const confirmPage = await brandAdmin.context.newPage();
    await confirmPage.goto(`/app/${bw.id}/cooperations/${invited.cooperation_id}`);
    await expect(confirmPage.getByRole('heading', {name: 'U02 creator demand', exact: true})).toBeVisible();
    await expect(currentQuoteStatus(confirmPage)).toHaveText('已提交');
    await confirmPage.getByRole('button', {name: '确认报价并立项', exact: true}).click();
    const confirmDialog = confirmPage.getByRole('alertdialog');
    await expect(confirmDialog).toContainText('确认第 2 版报价');
    await expect(confirmDialog).toContainText('并创建合作项目');
    const confirmReply = confirmPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${invited.cooperation_id}/quotes/${revisedQuote.id}/confirm`));
    await confirmDialog.getByRole('button', {name: '确认立项', exact: true}).click();
    const confirmResponse = await confirmReply;
    expect(confirmResponse.ok()).toBeTruthy();
    const confirmed = await confirmResponse.json();
    await expect(confirmPage.getByRole('alertdialog')).toHaveCount(0);
    await expect(confirmPage.getByText('已确认合作', {exact: true}).first()).toBeVisible();
    await expect(confirmPage.locator('.coop-heading .coop-status')).toHaveText('已确认');
    await expect(confirmPage.getByRole('link', {name: '查看合作项目', exact: true})).toBeVisible();
    await confirmPage.close();
    expect(confirmed.project_id).toBeTruthy();
    expect((await f.json(creatorViewer.context, `${cp}/production/projects/${confirmed.project_id}`)).id).toBe(confirmed.project_id);
    const replayedConfirm = await f.json(brandAdmin.context, confirmPath, 'POST', confirmBody);
    expect(replayedConfirm.project_id).toBe(confirmed.project_id);
    expect(replayedConfirm.events.filter((event: {action: string}) => event.action === 'confirmed')).toHaveLength(1);
    await expectError(brandAdmin.context, 'POST', confirmPath, {...confirmBody, quote_version: submittedQuote.version - 1}, 409, 'confirmation_conflict');
    await expectError(brandAdmin.context, 'POST', `${bp}/cooperations/${invited.cooperation_id}/quotes/${futureQuote.id}/confirm`, confirmBody, 409, 'quote_not_current');
    const projectsAfterConfirm = await f.json(brandOwner.context, `${bp}/brand/projects`);
    expect(projectsAfterConfirm.total).toBe(projectsBeforeConfirm.total + 1);
    expect(projectsAfterConfirm.items.filter((row: {id: string}) => row.id === confirmed.project_id)).toHaveLength(1);

    const declineConsultation = await f.json(brandOwner.context, `${bp}/marketplace/consultations`, 'POST', consultationInput('U02 decline demand'));
    expect(declineConsultation.cooperation_id).toBeNull();
    let declineBrief = await f.json(brandOwner.context, `${bp}/brand/briefs/${declineConsultation.brief_id}`);
    declineBrief = await f.json(brandOwner.context, `${bp}/brand/briefs/${declineBrief.id}`, 'PATCH', {version: declineBrief.version, status: 'ready'});
    const pendingInvitation = await f.json(brandOwner.context, `${bp}/marketplace/consultations/${declineConsultation.id}/invite`, 'POST', {
      version: declineConsultation.version, brief_version: declineBrief.version,
    });
    expect(pendingInvitation.cooperation_id).toBeTruthy();
    const staleInviteConsultation = await f.json(brandOwner.context, `${bp}/marketplace/consultations`, 'POST', consultationInput('U02 stale invite demand'));
    expect(staleInviteConsultation.cooperation_id).toBeNull();
    let staleInviteBrief = await f.json(brandOwner.context, `${bp}/brand/briefs/${staleInviteConsultation.brief_id}`);
    staleInviteBrief = await f.json(brandOwner.context, `${bp}/brand/briefs/${staleInviteBrief.id}`, 'PATCH', {version: staleInviteBrief.version, status: 'ready'});

    for (const person of [creatorMember, creatorViewer]) {
      await expectError(person.context, 'POST', `${cp}/marketplace/listings/${work.id}/unpublish`, {version: work.version}, 403, 'forbidden');
    }
    await expectError(creatorViewer.context, 'POST', `${cp}/marketplace/profile/unpublish`, {version: profile.version}, 403, 'forbidden');
    const unpublishWorkPage = await creatorAdmin.context.newPage();
    await unpublishWorkPage.goto(`/app/${cw.id}/marketplace?tab=work`);
    await expect(unpublishWorkPage.getByRole('heading', {name: 'U02 member work', exact: true})).toBeVisible();
    await unpublishWorkPage.getByRole('button', {name: '下架U02 member work', exact: true}).click();
    const unpublishWorkDialog = unpublishWorkPage.getByRole('dialog', {name: '下架作品', exact: true});
    await expect(unpublishWorkDialog).toContainText('将从公开发现中移除');
    await expect(unpublishWorkDialog).toContainText('团队草稿和既有合作记录保留');
    const unpublishWorkReply = unpublishWorkPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/marketplace/listings/${work.id}/unpublish`));
    await unpublishWorkDialog.getByRole('button', {name: '确认下架', exact: true}).click();
    const unpublishWorkResponse = await unpublishWorkReply;
    expect(unpublishWorkResponse.ok()).toBeTruthy();
    await expect(unpublishWorkDialog).toHaveCount(0);
    await expect(unpublishWorkPage.getByText('已下架，团队草稿保留', {exact: true})).toBeVisible();
    await expect(unpublishWorkPage.locator('article').filter({has: unpublishWorkPage.getByRole('heading', {name: 'U02 member work', exact: true})}).locator('.mc-status')).toHaveText('草稿');
    await expect(unpublishWorkPage.getByRole('button', {name: '下架U02 member work', exact: true})).toHaveCount(0);
    await unpublishWorkPage.close();
    const unpublishServicePage = await creatorAdmin.context.newPage();
    await unpublishServicePage.goto(`/app/${cw.id}/marketplace?tab=service`);
    await expect(unpublishServicePage.getByRole('heading', {name: serviceTitle, exact: true})).toBeVisible();
    await unpublishServicePage.getByRole('button', {name: `下架${serviceTitle}`, exact: true}).click();
    const unpublishServiceDialog = unpublishServicePage.getByRole('dialog', {name: '下架服务套餐', exact: true});
    await expect(unpublishServiceDialog).toContainText('将从公开发现中移除');
    const unpublishServiceReply = unpublishServicePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/marketplace/listings/${service.id}/unpublish`));
    await unpublishServiceDialog.getByRole('button', {name: '确认下架', exact: true}).click();
    const unpublishServiceResponse = await unpublishServiceReply;
    expect(unpublishServiceResponse.ok()).toBeTruthy();
    await expect(unpublishServiceDialog).toHaveCount(0);
    await expect(unpublishServicePage.getByText('已下架，团队草稿保留', {exact: true})).toBeVisible();
    await expect(unpublishServicePage.getByRole('heading', {name: serviceTitle, exact: true})).toBeVisible();
    await expect(unpublishServicePage.locator('article').filter({has: unpublishServicePage.getByRole('heading', {name: serviceTitle, exact: true})}).locator('.mc-status')).toHaveText('草稿');
    await expect(unpublishServicePage.getByRole('button', {name: `下架${serviceTitle}`, exact: true})).toHaveCount(0);
    await unpublishServicePage.close();
    const unpublishProfilePage = await creatorAdmin.context.newPage();
    await unpublishProfilePage.goto(`/app/${cw.id}/marketplace?tab=profile`);
    await expect(unpublishProfilePage.getByRole('button', {name: '撤下资料', exact: true})).toBeVisible();
    await unpublishProfilePage.getByRole('button', {name: '撤下资料', exact: true}).click();
    const unpublishProfileDialog = unpublishProfilePage.getByRole('alertdialog');
    await expect(unpublishProfileDialog).toContainText('撤下后访客不能再读取此资料');
    const unpublishProfileReply = unpublishProfilePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/marketplace/profile/unpublish'));
    await unpublishProfileDialog.getByRole('button', {name: '确认撤下', exact: true}).click();
    const unpublishProfileResponse = await unpublishProfileReply;
    expect(unpublishProfileResponse.ok()).toBeTruthy();
    await expect(unpublishProfilePage.getByRole('alertdialog')).toHaveCount(0);
    await expect(unpublishProfilePage.getByRole('button', {name: '撤下资料', exact: true})).toHaveCount(0);
    await expect(unpublishProfilePage.getByRole('link', {name: '查看已发布资料', exact: true})).toHaveCount(0);
    await unpublishProfilePage.close();
    expect((await anonymous.request.get(f.apiBase + `/api/v1/marketplace/listings/${work.id}`)).status()).toBe(404);
    expect((await anonymous.request.get(f.apiBase + `/api/v1/marketplace/listings/${service.id}`)).status()).toBe(404);
    expect((await anonymous.request.get(f.apiBase + `/api/v1/marketplace/profiles/${cw.id}`)).status()).toBe(404);
    const retainedWork = await f.json(creatorAdmin.context, `${cp}/marketplace/listings/${work.id}`);
    expect(retainedWork.status).toBe('draft');
    expect(retainedWork.published_version).toBeNull();
    expect(retainedWork.published).toBeNull();
    const retainedService = await f.json(creatorAdmin.context, `${cp}/marketplace/listings/${service.id}`);
    expect(retainedService.status).toBe('draft');
    expect(retainedService.published_version).toBeNull();
    const retainedProfile = await f.json(creatorOwner.context, profilePath);
    expect(retainedProfile.published).toBeNull();
    expect(retainedProfile.draft.display_name).toBe('U02 public studio');
    const retainedConsultation = await f.json(brandOwner.context, `${bp}/marketplace/consultations/${consultation.id}`);
    expect(retainedConsultation.cooperation_id).toBe(invited.cooperation_id);
    expect(retainedConsultation.service_snapshot.version).toBe(service.published_version);
    expect(retainedConsultation.service_snapshot.payload.title).toBe(serviceTitle);
    expect(retainedConsultation.reference_amount_minor).toBe(12000);
    const staleInviteBefore = await f.json(brandOwner.context, `${bp}/marketplace/consultations/${staleInviteConsultation.id}`);
    expect(staleInviteBefore.cooperation_id).toBeNull();
    expect(staleInviteBefore.service_snapshot.version).toBe(service.published_version);
    const retainedCooperation = await f.json(brandOwner.context, `${bp}/cooperations/${invited.cooperation_id}`);
    expect(retainedCooperation.status).toBe('confirmed');
    expect(retainedCooperation.project_id).toBe(confirmed.project_id);
    expect(retainedCooperation.shared_brief.title).toBe('U02 creator demand');
    expect(retainedCooperation.profile.name).toBe('U02 creator workspace');
    expect((await f.json(brandOwner.context, `${bp}/brand/projects/${confirmed.project_id}`)).id).toBe(confirmed.project_id);
    expect((await f.json(creatorOwner.context, `${cp}/production/projects/${confirmed.project_id}`)).id).toBe(confirmed.project_id);
    const retainedInvitation = await f.json(creatorOwner.context, `${cp}/cooperations/${pendingInvitation.cooperation_id}`);
    expect(retainedInvitation.status).toBe('pending');
    expect(retainedInvitation.project_id).toBeNull();
    expect(retainedInvitation.shared_brief.title).toBe('U02 decline demand');

    const declinePage = await creatorOwner.context.newPage();
    await declinePage.goto(`/app/${cw.id}/cooperations/${pendingInvitation.cooperation_id}`);
    await expect(declinePage.getByRole('heading', {name: 'U02 decline demand', exact: true})).toBeVisible();
    await expect(declinePage.locator('.coop-heading .coop-status')).toHaveText('待接受');
    await declinePage.getByRole('button', {name: '拒绝邀请', exact: true}).click();
    const declineReply = declinePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${pendingInvitation.cooperation_id}/respond`));
    await declinePage.getByRole('alertdialog').getByRole('button', {name: '确认拒绝', exact: true}).click();
    const declineResponse = await declineReply;
    expect(declineResponse.ok()).toBeTruthy();
    expect((await declineResponse.json()).status).toBe('declined');
    await expect(declinePage.getByRole('alertdialog')).toHaveCount(0);
    await expect(declinePage.locator('.coop-heading .coop-status')).toHaveText('已拒绝');
    await expect(declinePage.getByRole('button', {name: '接受邀请', exact: true})).toHaveCount(0);
    await expect(declinePage.getByRole('button', {name: '拒绝邀请', exact: true})).toHaveCount(0);
    await expect(declinePage.getByText('共享已停止', {exact: true})).toBeVisible();
    await declinePage.reload();
    await expect(declinePage.locator('.coop-heading .coop-status')).toHaveText('已拒绝');
    await expect(declinePage.getByText('共享已停止', {exact: true})).toBeVisible();
    await declinePage.close();
    const declinedCooperation = await f.json(brandOwner.context, `${bp}/cooperations/${pendingInvitation.cooperation_id}`);
    expect(declinedCooperation.status).toBe('declined');
    expect(declinedCooperation.shared_brief).toBeNull();
    expect(declinedCooperation.shared_media).toEqual([]);
    expect(declinedCooperation.project_id).toBeNull();
    expect(declinedCooperation.events.filter((event: {action: string}) => event.action === 'declined')).toHaveLength(1);
    await expectError(creatorOwner.context, 'POST', `${cp}/cooperations/${pendingInvitation.cooperation_id}/respond`, {
      version: declinedCooperation.version, decision: 'accepted',
    }, 409, 'cooperation_state_conflict');

    const staleInvitePage = await brandOwner.context.newPage();
    await staleInvitePage.goto(`/app/${bw.id}/marketplace?tab=consultations`);
    const retainedConsultationRow = staleInvitePage.locator('article').filter({has: staleInvitePage.getByRole('heading', {name: 'U02 creator demand', exact: true})});
    await expect(retainedConsultationRow).toContainText('已邀请报价');
    await expect(retainedConsultationRow.getByRole('link', {name: '查看合作邀请', exact: true})).toBeVisible();
    await expect(staleInvitePage.getByRole('heading', {name: 'U02 stale invite demand', exact: true})).toBeVisible();
    await staleInvitePage.getByRole('button', {name: '邀请报价 U02 stale invite demand', exact: true}).click();
    const staleInviteReply = staleInvitePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/marketplace/consultations/${staleInviteConsultation.id}/invite`));
    await staleInvitePage.getByRole('alertdialog').getByRole('button', {name: '确认邀请报价', exact: true}).click();
    const staleInviteResponse = await staleInviteReply;
    expect(staleInviteResponse.status()).toBe(404);
    expect((await staleInviteResponse.json()).error.code).toBe('marketplace_not_found');
    await expect(staleInvitePage.getByRole('alertdialog').getByRole('alert')).toContainText('公开内容不存在或已下架');
    await expect(staleInvitePage.getByRole('alertdialog')).toBeVisible();
    await staleInvitePage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    await expect(staleInvitePage.getByRole('alertdialog')).toHaveCount(0);
    await staleInvitePage.close();
    const staleInviteAfter = await f.json(brandOwner.context, `${bp}/marketplace/consultations/${staleInviteConsultation.id}`);
    expect(staleInviteAfter.cooperation_id).toBeNull();
    expect((await f.json(brandOwner.context, `${bp}/cooperations`)).items.filter((row: {brief_id: string}) => row.brief_id === staleInviteConsultation.brief_id)).toHaveLength(0);

    let demandBrief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, title: 'U02 public demand brief', objective: 'U02 public demand', requirements: 'U02 public demand requirements',
      audience: '', channel: 'website', content_type: 'image', quantity: 2, due_date: '2028-04-22', budget_minor: 20000,
    });
    demandBrief = await f.json(brandOwner.context, `${bp}/brand/briefs/${demandBrief.id}`, 'PATCH', {version: demandBrief.version, status: 'ready'});
    let demand = await f.json(brandOwner.context, `${bp}/marketplace/listings`, 'POST', {
      kind: 'demand', brief_id: demandBrief.id, payload: {
        title: 'U02 public demand', description: 'U02 public demand summary', content_type: 'image', quantity: 2,
        amount_minor: 10000, delivery_days: 7, revision_limit: 1, due_date: '2028-04-22', options: [], media_ids: [],
      },
    });
    demand = await f.json(brandOwner.context, `${bp}/marketplace/listings/${demand.id}/publish`, 'POST', {
      version: demand.version, rights_confirmed: true,
    });
    const applicationBody = {listing_id: demand.id, listing_version: demand.published_version, message: 'U02 demand application', quantity: 1};
    for (const person of [creatorMember, creatorViewer]) {
      await expectError(person.context, 'POST', `${cp}/marketplace/applications`, applicationBody, 403, 'forbidden');
    }
    const applicationPage = await creatorAdmin.context.newPage();
    await applicationPage.goto(`/discover/${demand.id}`);
    await applicationPage.getByRole('link', {name: '申请承接', exact: true}).click();
    await applicationPage.getByLabel('申请数量').fill('1');
    await applicationPage.getByLabel('申请说明').fill('U02 demand application');
    await applicationPage.getByRole('button', {name: '核对申请', exact: true}).click();
    const applicationCreated = applicationPage.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/marketplace/applications'));
    await applicationPage.getByRole('alertdialog').getByRole('button', {name: '确认提交申请'}).click();
    expect((await applicationCreated).status()).toBe(201);
    await applicationPage.close();
    let application = (await f.json(creatorAdmin.context, `${cp}/marketplace/applications`)).items[0];
    const replayedApplication = await f.json(creatorAdmin.context, `${cp}/marketplace/applications`, 'POST', applicationBody);
    expect(replayedApplication.id).toBe(application.id);
    expect((await f.json(creatorAdmin.context, `${cp}/marketplace/applications`)).total).toBe(1);
    await expectError(creatorAdmin.context, 'POST', `${cp}/marketplace/applications`, {
      ...applicationBody, message: 'U02 changed application',
    }, 409, 'marketplace_application_exists');
    const otherCreator = await f.account('U02 other creator');
    const otherWorkspace = await f.json(otherCreator.context, '/workspaces', 'POST', {name: 'U02 other creator workspace', kind: 'creator'});
    expect((await f.json(otherCreator.context, `/workspaces/${otherWorkspace.id}/marketplace/applications`)).items.some((row: {id: string}) => row.id === application.id)).toBe(false);
    await expectError(otherCreator.context, 'POST', `/workspaces/${otherWorkspace.id}/marketplace/applications/${application.id}/withdraw`, {
      version: application.version,
    }, 404, 'marketplace_not_found');

    for (const person of [creatorAdmin, creatorMember]) {
      const members = await f.json(creatorOwner.context, `${cp}/members`);
      const memberRow = members.items.find((row: {user_id: string}) => row.user_id === person.user.id);
      const removed = await creatorOwner.context.request.delete(f.apiBase + `/api/v1${cp}/members/${memberRow.id}`, {headers});
      expect(removed.ok()).toBeTruthy();
    }
    await inboxPage.reload();
    await expect(inboxPage.getByRole('article')).toHaveCount(0);
    await managerPage.reload();
    await expect(managerPage.getByRole('heading', {name: 'U02 creator demand', exact: true})).toHaveCount(0);
    await expectError(creatorAdmin.context, 'GET', cooperationPath, undefined, 404, 'workspace_not_found');
    await expectError(creatorAdmin.context, 'GET', `${cp}/inbox/notifications`, undefined, 404, 'inbox_not_found');
    await expectError(creatorAdmin.context, 'POST', `${cp}/inbox/notifications/${notice.id}/read`, {}, 404, 'inbox_not_found');
    await expectError(creatorMember.context, 'GET', cooperationPath, undefined, 404, 'workspace_not_found');
    expect((await f.json(creatorViewer.context, cooperationPath)).project_id).toBe(confirmed.project_id);
  } finally {
    await f.close();
  }
});

test('U02-02/03 two-page concurrent confirmation and same-chain failure branches', async ({browser}) => {
  test.setTimeout(240000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('U02C brand owner');
    const creatorOwner = await f.account('U02C creator owner');
    const bw = await f.json(brandOwner.context, '/workspaces', 'POST', {name: 'U02C brand workspace', kind: 'client'});
    const cw = await f.json(creatorOwner.context, '/workspaces', 'POST', {name: 'U02C creator workspace', kind: 'creator'});
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    const brandAdmin = await (async () => {
      const person = await f.account('U02C brand admin');
      const issued = await f.json(brandOwner.context, `${bp}/invitations`, 'POST', {email: person.email, role: 'admin'});
      await f.json(person.context, '/invitations/accept', 'POST', {token: issued.token});
      return person;
    })();
    const creatorAdmin = await (async () => {
      const person = await f.account('U02C creator admin');
      const issued = await f.json(creatorOwner.context, `${cp}/invitations`, 'POST', {email: person.email, role: 'admin'});
      await f.json(person.context, '/invitations/accept', 'POST', {token: issued.token});
      return person;
    })();
    async function expectError(context: typeof brandOwner.context, method: string, path: string, data: unknown, status: number, code: string) {
      const response = await context.request.fetch(f.apiBase + `/api/v1${path}`, {method, headers, data});
      expect(response.status(), `${method} ${path}`).toBe(status);
      expect((await response.json()).error.code).toBe(code);
    }
    const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', {name: 'U02C brand'});
    const partner = await f.json(brandOwner.context, `${bp}/brand/partners`, 'POST', {name: 'U02C studio', kind: 'team'});
    const briefInput = (title: string, quantity: number) => ({
      brand_id: brandRow.id, title, objective: `U02C ${title}`, requirements: 'U02C requirements', audience: '',
      channel: 'website', content_type: 'image', quantity, due_date: '2028-05-20', budget_minor: 30000,
    });
    const quoteInput = (version: number, quantity: number, extra: Record<string, unknown> = {}) => ({
      version, quantity, amount_minor: 12000, due_date: '2028-05-19', scope: 'U02C quote scope', revision_limit: 1, notes: '',
      valid_until: '2028-05-20T12:00:00Z', ...extra,
    });
    async function readyBrief(title: string, quantity: number) {
      let brief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', briefInput(title, quantity));
      brief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', {version: brief.version, status: 'ready'});
      return brief;
    }
    async function invite(brief: {id: string; version: number}) {
      return f.json(brandOwner.context, `${bp}/cooperations`, 'POST', {
        brief_id: brief.id, brief_version: brief.version, partner_id: partner.id,
        creator_workspace_id: cw.id, share_product_facts: false, shared_media_ids: [],
      });
    }
    async function submittedQuote(coop: {id: string; version: number}, quantity: number, extra: Record<string, unknown> = {}) {
      const cc = `${cp}/cooperations/${coop.id}`;
      let row = await f.json(creatorOwner.context, cc + '/respond', 'POST', {version: coop.version, decision: 'accepted'});
      row = await f.json(creatorOwner.context, cc + '/quotes', 'POST', quoteInput(row.version, quantity, extra));
      const quote = row.quotes[row.quotes.length - 1];
      row = await f.json(creatorOwner.context, `${cc}/quotes/${quote.id}/submit`, 'POST', {version: row.version});
      return row;
    }

    // U02-02: two real brand-manager pages race the same submitted quote.
    // The confirmed branch is idempotent by design (see apps/api/tests/test_cooperations_concurrency.py):
    // the same payload wins twice with exactly one project and one 'confirmed' event;
    // DB-level true parallelism is proven by that backend suite, not by page timing.
    const raceBrief = await readyBrief('U02C concurrent confirm', 2);
    const raceCoop = await invite(raceBrief);
    const racePath = `${bp}/cooperations/${raceCoop.id}`;
    let raceRow = await submittedQuote(raceCoop, 2);
    const raceQuote = raceRow.quotes[raceRow.quotes.length - 1];
    const raceConfirmBody = {version: raceRow.version, brief_version: raceBrief.version, quote_version: raceQuote.version};
    const projectsBeforeRace = await f.json(brandOwner.context, `${bp}/brand/projects`);
    const racePages: Page[] = [];
    const raceDialogs = [];
    for (const person of [brandOwner, brandAdmin]) {
      const page = await person.context.newPage();
      racePages.push(page);
      await page.goto(`/app/${bw.id}/cooperations/${raceCoop.id}`);
      await page.getByRole('button', {name: '确认报价并立项', exact: true}).click();
      const dialog = page.getByRole('alertdialog');
      await expect(dialog).toContainText('确认第 1 版报价');
      raceDialogs.push(dialog);
    }
    const raceReplies = racePages.map(page => page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${raceCoop.id}/quotes/${raceQuote.id}/confirm`)));
    await Promise.all(raceDialogs.map(dialog => dialog.getByRole('button', {name: '确认立项', exact: true}).click()));
    const raceResponses = await Promise.all(raceReplies);
    for (const response of raceResponses) {
      expect(response.status(), `concurrent confirm ${response.url()}`).toBe(200);
    }
    const raceResults = await Promise.all(raceResponses.map(response => response.json()));
    expect(raceResults[0].project_id).toBeTruthy();
    expect(raceResults[1].project_id).toBe(raceResults[0].project_id);
    for (const page of racePages) {
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(page.locator('.coop-heading .coop-status')).toHaveText('已确认');
      await page.close();
    }
    const projectsAfterRace = await f.json(brandOwner.context, `${bp}/brand/projects`);
    expect(projectsAfterRace.total).toBe(projectsBeforeRace.total + 1);
    expect(projectsAfterRace.items.filter((row: {id: string}) => row.id === raceResults[0].project_id)).toHaveLength(1);
    raceRow = await f.json(brandOwner.context, racePath);
    expect(raceRow.events.filter((event: {action: string}) => event.action === 'confirmed')).toHaveLength(1);
    // Changed payload after confirmation must fail, never re-project.
    await expectError(brandAdmin.context, 'POST', `${racePath}/quotes/${raceQuote.id}/confirm`, {...raceConfirmBody, quote_version: raceQuote.version - 1}, 409, 'confirmation_conflict');
    expect((await f.json(brandOwner.context, `${bp}/brand/projects`)).total).toBe(projectsAfterRace.total);

    // U02-03 (旧资料版本): a stale brief version is rejected at invitation time with no cooperation created.
    const staleBrief = await readyBrief('U02C stale brief version', 1);
    const editedBrief = await f.json(brandOwner.context, `${bp}/brand/briefs/${staleBrief.id}`, 'PATCH', {version: staleBrief.version, requirements: 'U02C requirements revised before inviting'});
    expect(editedBrief.demand_version).toBe(staleBrief.demand_version + 1);
    await expectError(brandOwner.context, 'POST', `${bp}/cooperations`, {
      brief_id: staleBrief.id, brief_version: staleBrief.version, partner_id: partner.id,
      creator_workspace_id: cw.id, share_product_facts: false, shared_media_ids: [],
    }, 409, 'brief_version_conflict');
    expect((await f.json(brandOwner.context, `${bp}/cooperations`)).items.filter((row: {brief_id: string}) => row.brief_id === staleBrief.id)).toHaveLength(0);
    // A second open invitation on the same brief+creator is refused while the first is open.
    const existsBrief = await readyBrief('U02C duplicate invitation', 2);
    const existsCoop = await invite(existsBrief);
    await expectError(brandOwner.context, 'POST', `${bp}/cooperations`, {
      brief_id: existsBrief.id, brief_version: existsBrief.version, partner_id: partner.id,
      creator_workspace_id: cw.id, share_product_facts: false, shared_media_ids: [],
    }, 409, 'cooperation_exists');
    expect((await f.json(brandOwner.context, `${bp}/cooperations`)).items.filter((row: {brief_id: string}) => row.brief_id === existsBrief.id)).toHaveLength(1);
    // Draft brief cannot be invited at all.
    const draftBrief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', briefInput('U02C draft brief', 1));
    await expectError(brandOwner.context, 'POST', `${bp}/cooperations`, {
      brief_id: draftBrief.id, brief_version: draftBrief.version, partner_id: partner.id,
      creator_workspace_id: cw.id, share_product_facts: false, shared_media_ids: [],
    }, 409, 'brief_not_ready');

    // U02-03 (来源无权/内容受限): only images explicitly attached to this brief may be shared;
    // the creator cannot read the brand's private brief either.
    const upload = await brandOwner.context.request.post(f.apiBase + `/api/v1${bp}/catalog/media`, {
      headers, multipart: {brand_id: brandRow.id, file: {name: 'u02c-reference.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/forest.jpg')}},
    });
    expect(upload.status()).toBe(201);
    const media = await upload.json();
    const mediaBrief = await readyBrief('U02C restricted sources', 1);
    await expectError(brandOwner.context, 'POST', `${bp}/cooperations`, {
      brief_id: mediaBrief.id, brief_version: mediaBrief.version, partner_id: partner.id,
      creator_workspace_id: cw.id, share_product_facts: false, shared_media_ids: [media.id],
    }, 422, 'shared_media_invalid');
    await expectError(creatorOwner.context, 'GET', `${bp}/brand/briefs/${mediaBrief.id}`, undefined, 404, 'workspace_not_found');
    expect((await f.json(brandOwner.context, `${bp}/cooperations`)).items.filter((row: {brief_id: string}) => row.brief_id === mediaBrief.id)).toHaveLength(0);

    // U02-03 (服务可选项): the selected consultation option must be explicitly priced in the quote.
    const optionService = await f.json(creatorOwner.context, `${cp}/marketplace/listings`, 'POST', {kind: 'service', payload: {
      title: 'U02C option service', description: 'U02C option service description', content_type: 'image', quantity: 1,
      amount_minor: 10000, delivery_days: 7, revision_limit: 1, due_date: null,
      options: [{key: 'rush', label: '加急选项', amount_minor: 500}], media_ids: [],
    }});
    const optionPublished = await f.json(creatorOwner.context, `${cp}/marketplace/listings/${optionService.id}/publish`, 'POST', {version: optionService.version, rights_confirmed: true});
    const optionConsultation = await f.json(brandOwner.context, `${bp}/marketplace/consultations`, 'POST', {
      service_id: optionService.id, service_version: optionPublished.published_version, brand_id: brandRow.id,
      title: 'U02C option demand', requirements: 'U02C option requirements', due_date: '2028-05-20', option_keys: ['rush'], request_id: crypto.randomUUID(),
    });
    let optionBrief = await f.json(brandOwner.context, `${bp}/brand/briefs/${optionConsultation.brief_id}`);
    optionBrief = await f.json(brandOwner.context, `${bp}/brand/briefs/${optionBrief.id}`, 'PATCH', {version: optionBrief.version, status: 'ready'});
    const optionInvited = await f.json(brandOwner.context, `${bp}/marketplace/consultations/${optionConsultation.id}/invite`, 'POST', {version: optionConsultation.version, brief_version: optionBrief.version});
    const optionPath = `${cp}/cooperations/${optionInvited.cooperation_id}`;
    // The invite endpoint returns the consultation row; the new cooperation starts at version 1.
    let optionRow = await f.json(creatorOwner.context, optionPath + '/respond', 'POST', {version: 1, decision: 'accepted'});
    expect(optionRow.shared_brief.service_source.selected_options).toEqual([{key: 'rush', title: '加急选项', amount_minor: 500}]);
    // A quote referencing an option the consultation never selected is rejected on save.
    await expectError(creatorOwner.context, 'POST', optionPath + '/quotes', quoteInput(optionRow.version, 1, {
      line_items: [{id: crypto.randomUUID(), title: '虚构选项', quantity: 1, unit_amount_minor: 12000, optional: true, selected: true, source_option_key: 'ghost'}],
    }), 409, 'quote_line_items_invalid');
    // Base-only quote saves but cannot be submitted while the selected option is unpriced; the page keeps the error.
    optionRow = await f.json(creatorOwner.context, optionPath + '/quotes', 'POST', quoteInput(optionRow.version, 1, {
      line_items: [{id: crypto.randomUUID(), title: '基础制作', quantity: 1, unit_amount_minor: 12000, optional: false, selected: true, source_option_key: null}],
    }));
    const incompleteQuote = optionRow.quotes[optionRow.quotes.length - 1];
    const incompleteSubmitPage = await creatorOwner.context.newPage();
    await incompleteSubmitPage.goto(`/app/${cw.id}/cooperations/${optionInvited.cooperation_id}`);
    await incompleteSubmitPage.getByRole('button', {name: '正式提交报价', exact: true}).click();
    const incompleteReply = incompleteSubmitPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/quotes/${incompleteQuote.id}/submit`));
    await incompleteSubmitPage.getByRole('alertdialog').getByRole('button', {name: '确认提交', exact: true}).click();
    expect((await incompleteReply).status()).toBe(409);
    await expect(incompleteSubmitPage.getByRole('alertdialog').locator('.feedback.error')).toContainText('请逐项列明咨询选项');
    await incompleteSubmitPage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    await incompleteSubmitPage.close();
    // Retrying the submit with the same version fails the same way: completeness needs a line per selected option.
    await expectError(creatorOwner.context, 'POST', `${optionPath}/quotes/${incompleteQuote.id}/submit`, {version: optionRow.version}, 409, 'quote_source_items_incomplete');
    // On the real page, seeding the package lines prices every selected option; submit and confirm then succeed.
    const completeQuotePage = await creatorOwner.context.newPage();
    await completeQuotePage.goto(`/app/${cw.id}/cooperations/${optionInvited.cooperation_id}`);
    // The editor pre-fills the existing draft line; clear it so the package seeding is available.
    await completeQuotePage.getByRole('button', {name: '删除计价行 1', exact: true}).click();
    await completeQuotePage.getByRole('button', {name: '引用套餐明细', exact: true}).click();
    await expect(completeQuotePage.getByRole('group', {name: '计价行 2'}).getByLabel('明细名称')).toHaveValue('加急选项');
    await completeQuotePage.getByLabel('方案说明', {exact: true}).fill('U02C 全选项报价');
    const completeSaveReply = completeQuotePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${optionInvited.cooperation_id}/quotes`));
    await completeQuotePage.getByRole('button', {name: '保存方案草稿', exact: true}).click();
    expect((await completeSaveReply).ok()).toBeTruthy();
    optionRow = await (await completeSaveReply).json();
    const completeQuote = optionRow.quotes[optionRow.quotes.length - 1];
    expect(completeQuote.amount_minor).toBe(10500);
    expect(completeQuote.line_items.find((line: {source_option_key: string | null}) => line.source_option_key === 'rush')).toMatchObject({selected: true, unit_amount_minor: 500});
    const completeSubmitReply = completeQuotePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/quotes/${completeQuote.id}/submit`));
    await completeQuotePage.getByRole('button', {name: '正式提交报价', exact: true}).click();
    await completeQuotePage.getByRole('alertdialog').getByRole('button', {name: '确认提交', exact: true}).click();
    expect((await completeSubmitReply).ok()).toBeTruthy();
    optionRow = await (await completeSubmitReply).json();
    await completeQuotePage.close();
    const optionConfirmPage = await brandOwner.context.newPage();
    await optionConfirmPage.goto(`/app/${bw.id}/cooperations/${optionInvited.cooperation_id}`);
    const optionConfirmReply = optionConfirmPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/quotes/${completeQuote.id}/confirm`));
    await optionConfirmPage.getByRole('button', {name: '确认报价并立项', exact: true}).click();
    await optionConfirmPage.getByRole('alertdialog').getByRole('button', {name: '确认立项', exact: true}).click();
    expect((await optionConfirmReply).ok()).toBeTruthy();
    const optionConfirmed = await (await optionConfirmReply).json();
    expect(optionConfirmed.project_id).toBeTruthy();
    await optionConfirmPage.close();
    const optionProject = await f.json(brandOwner.context, `${bp}/brand/projects/${optionConfirmed.project_id}`);
    expect(optionProject.scope_snapshot.service_source.selected_options[0].key).toBe('rush');
    expect(optionProject.scope_snapshot.external_quote.line_items.find((line: {source_option_key: string | null}) => line.source_option_key === 'rush')).toMatchObject({selected: true, unit_amount_minor: 500});

    // U02-03 (超量分配): a quote above the demand's remaining capacity fails at confirmation without creating a project.
    const capacityBrief = await readyBrief('U02C capacity demand', 2);
    const capacityCoop = await invite(capacityBrief);
    const capacityPath = `${bp}/cooperations/${capacityCoop.id}`;
    let capacityRow = await submittedQuote(capacityCoop, 3);
    const capacityQuote = capacityRow.quotes[capacityRow.quotes.length - 1];
    expect(capacityQuote.quantity).toBe(3);
    const projectsBeforeCapacity = await f.json(brandOwner.context, `${bp}/brand/projects`);
    await expectError(brandOwner.context, 'POST', `${capacityPath}/quotes/${capacityQuote.id}/confirm`, {
      version: capacityRow.version, brief_version: capacityBrief.version, quote_version: capacityQuote.version,
    }, 409, 'allocation_capacity_exceeded');
    expect((await f.json(brandOwner.context, capacityPath)).project_id).toBeNull();
    expect((await f.json(brandOwner.context, `${bp}/brand/projects`)).total).toBe(projectsBeforeCapacity.total);
    // A revised in-capacity quote on the same invitation confirms cleanly.
    await f.json(brandOwner.context, `${capacityPath}/quotes/${capacityQuote.id}/request-changes`, 'POST', {version: capacityRow.version, comment: '数量超出需求，请修订'});
    capacityRow = await f.json(creatorOwner.context, `${cp}/cooperations/${capacityCoop.id}`);
    capacityRow = await f.json(creatorOwner.context, `${cp}/cooperations/${capacityCoop.id}/quotes`, 'POST', quoteInput(capacityRow.version, 2));
    const revisedCapacityQuote = capacityRow.quotes[capacityRow.quotes.length - 1];
    capacityRow = await f.json(creatorOwner.context, `${cp}/cooperations/${capacityCoop.id}/quotes/${revisedCapacityQuote.id}/submit`, 'POST', {version: capacityRow.version});
    const submittedCapacityQuote = capacityRow.quotes[capacityRow.quotes.length - 1];
    const capacityConfirmed = await f.json(brandOwner.context, `${capacityPath}/quotes/${submittedCapacityQuote.id}/confirm`, 'POST', {
      version: capacityRow.version, brief_version: capacityBrief.version, quote_version: submittedCapacityQuote.version,
    });
    expect(capacityConfirmed.project_id).toBeTruthy();
    expect((await f.json(brandOwner.context, `${bp}/brand/projects`)).total).toBe(projectsBeforeCapacity.total + 1);

    // U02-03 (撤销邀请拒绝): revocation on the real page stops sharing and every later retry is refused.
    const revokeBrief = await readyBrief('U02C revoke demand', 1);
    const revokeCoop = await invite(revokeBrief);
    const revokeCreatorPath = `${cp}/cooperations/${revokeCoop.id}`;
    let revokeRow = await submittedQuote(revokeCoop, 1);
    const revokeQuote = revokeRow.quotes[revokeRow.quotes.length - 1];
    const revokePage = await brandOwner.context.newPage();
    await revokePage.goto(`/app/${bw.id}/cooperations/${revokeCoop.id}`);
    await revokePage.getByRole('button', {name: '撤销邀请', exact: true}).click();
    const revokeReply = revokePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${revokeCoop.id}/revoke`));
    await revokePage.getByRole('alertdialog').getByRole('button', {name: '确认撤销', exact: true}).click();
    expect((await revokeReply).ok()).toBeTruthy();
    await expect(revokePage.locator('.coop-heading .coop-status')).toHaveText('已撤销');
    await revokePage.close();
    revokeRow = await f.json(brandOwner.context, `${bp}/cooperations/${revokeCoop.id}`);
    expect(revokeRow.shared_brief).toBeNull();
    expect(revokeRow.project_id).toBeNull();
    await expectError(creatorOwner.context, 'POST', revokeCreatorPath + '/respond', {version: revokeRow.version, decision: 'accepted'}, 409, 'cooperation_state_conflict');
    await expectError(creatorOwner.context, 'POST', revokeCreatorPath + '/quotes', quoteInput(revokeRow.version, 1), 409, 'cooperation_state_conflict');
    await expectError(brandOwner.context, 'POST', `${bp}/cooperations/${revokeCoop.id}/quotes/${revokeQuote.id}/confirm`, {
      version: revokeRow.version, brief_version: revokeBrief.version, quote_version: revokeQuote.version,
    }, 409, 'cooperation_state_conflict');
    await expectError(brandOwner.context, 'POST', `${bp}/cooperations/${revokeCoop.id}/revoke`, {version: revokeRow.version}, 409, 'cooperation_state_conflict');
    // The creator's stale page shows the revoked state after refresh with no write affordances.
    const revokedCreatorPage = await creatorOwner.context.newPage();
    await revokedCreatorPage.goto(`/app/${cw.id}/cooperations/${revokeCoop.id}`);
    await expect(revokedCreatorPage.locator('.coop-heading .coop-status')).toHaveText('已撤销');
    await expect(revokedCreatorPage.getByText('共享已停止', {exact: true})).toBeVisible();
    await expect(revokedCreatorPage.getByRole('button', {name: '接受邀请', exact: true})).toHaveCount(0);
    await expect(revokedCreatorPage.getByRole('button', {name: '保存方案草稿', exact: true})).toHaveCount(0);
    await revokedCreatorPage.close();
    expect((await f.json(brandOwner.context, `${bp}/brand/projects`)).total).toBe(projectsBeforeCapacity.total + 1);
  } finally {
    await f.close();
  }
});
