import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

test('U01 unified procurement: plan demand, service consultation, invitation, quote confirmation and withdrawal', async ({browser}) => {
  test.setTimeout(180000);
  const f = await platformFixture(browser);
  try {
    const brand = await f.account('U01 brand');
    const creatorA = await f.account('U01 creator A');
    const creatorB = await f.account('U01 creator B');
    const bw = await f.json(brand.context, '/workspaces', 'POST', {name: 'U01 brand workspace', kind: 'client'});
    const ca = await f.json(creatorA.context, '/workspaces', 'POST', {name: 'U01 creator A workspace', kind: 'creator'});
    const cb = await f.json(creatorB.context, '/workspaces', 'POST', {name: 'U01 creator B workspace', kind: 'creator'});
    const bp = `/workspaces/${bw.id}`;
    const cap = `/workspaces/${ca.id}`;
    const cbp = `/workspaces/${cb.id}`;

    const brandRow = await f.json(brand.context, `${bp}/catalog/brands`, 'POST', {
      name: 'U01 private brand', description: 'Isolated U01 procurement', guidelines: 'No real customer data',
    });
    const category = await f.json(brand.context, `${bp}/catalog/categories`, 'POST', {name: 'U01 category'});
    const product = await f.json(brand.context, `${bp}/catalog/products`, 'POST', {
      brand_id: brandRow.id, category_id: category.id, name: 'U01 product', description: 'Synthetic product',
    });
    const sku = await f.json(brand.context, `${bp}/catalog/products/${product.id}/skus`, 'POST', {
      code: 'U01-SKU', name: 'U01 green', parameters: [{key: '颜色', value: 'green', unit: ''}],
    });

    let plan = await f.json(brand.context, `${bp}/content-plans`, 'POST', {
      name: 'U01 plan', brand_id: brandRow.id, start_date: '2028-02-01', end_date: '2028-02-29',
    });
    const item = await f.json(brand.context, `${bp}/content-plans/${plan.id}/items`, 'POST', {
      title: 'U01 plan demand', product_id: product.id, sku_id: sku.id, channel: 'website', content_type: 'image',
      quantity: 2, specification: 'U01 specification', purpose: 'U01 procurement', due_date: '2028-02-20', reference_media_ids: [],
    });
    plan = await f.json(brand.context, `${bp}/content-plans/${plan.id}`);
    plan = await f.json(brand.context, `${bp}/content-plans/${plan.id}`, 'PATCH', {version: plan.version, status: 'active'});

    // Entry B: repeated plan-to-brief conversion must return the same brief.
    let brief = await f.json(brand.context, `${bp}/brand/briefs/from-plan-item`, 'POST', {item_id: item.id});
    const repeatedBrief = await f.json(brand.context, `${bp}/brand/briefs/from-plan-item`, 'POST', {item_id: item.id});
    expect(repeatedBrief.id).toBe(brief.id);
    expect((await f.json(brand.context, `${bp}/brand/briefs`)).total).toBe(1);
    brief = await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', {version: brief.version, status: 'ready'});

    const demandPayload = {
      title: 'U01 public demand', description: 'U01 public demand description', content_type: 'image',
      quantity: 2, amount_minor: 10000, delivery_days: 7, revision_limit: 1, due_date: '2028-02-20',
      options: [], media_ids: [],
    };
    let demand = await f.json(brand.context, `${bp}/marketplace/listings`, 'POST', {
      kind: 'demand', brief_id: brief.id, payload: demandPayload,
    });
    demand = await f.json(brand.context, `${bp}/marketplace/listings/${demand.id}/publish`, 'POST', {
      version: demand.version, rights_confirmed: true,
    });

    const creatorPage = await creatorA.context.newPage();
    await creatorPage.goto(`/discover/${demand.id}`);
    await creatorPage.getByRole('link', {name: '申请承接', exact: true}).click();
    await creatorPage.getByLabel('申请数量').fill('1');
    await creatorPage.getByLabel('申请说明').fill('U01 creator A application');
    await creatorPage.getByRole('button', {name: '核对申请', exact: true}).click();
    const applied = creatorPage.waitForResponse(r => r.url().endsWith('/marketplace/applications') && r.request().method() === 'POST');
    await creatorPage.getByRole('alertdialog').getByRole('button', {name: '确认提交申请'}).click();
    expect((await applied).status()).toBe(201);
    const application = (await f.json(creatorA.context, `${cap}/marketplace/applications`)).items[0];
    expect(application.cooperation_id).toBeNull();

    const currentBrief = await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`);
    const invited = await f.json(brand.context, `${bp}/marketplace/applications/${application.id}/invite`, 'POST', {
      version: application.version, brief_version: currentBrief.version,
    });
    let demandCoop = await f.json(creatorA.context, `/workspaces/${ca.id}/cooperations/${invited.cooperation_id}`);
    expect(demandCoop.project_id).toBeNull();
    expect(demandCoop.status).not.toBe('confirmed');
    demandCoop = await f.json(creatorA.context, `/workspaces/${ca.id}/cooperations/${invited.cooperation_id}/respond`, 'POST', {
      version: demandCoop.version, decision: 'accepted',
    });
    let demandQuote = await f.json(creatorA.context, `/workspaces/${ca.id}/cooperations/${invited.cooperation_id}/quotes`, 'POST', {
      version: demandCoop.version, quantity: 1, amount_minor: 12000, due_date: '2028-02-19',
      scope: 'U01 demand images', revision_limit: 1, notes: '',
    });
    const demandQuoteRow = demandQuote.quotes[0];
    demandQuote = await f.json(creatorA.context, `/workspaces/${ca.id}/cooperations/${invited.cooperation_id}/quotes/${demandQuoteRow.id}/submit`, 'POST', {
      version: demandQuote.version,
    });
    expect(demandQuote.project_id).toBeNull();
    const demandSubmittedQuote = demandQuote.quotes.find((row: {id: string}) => row.id === demandQuoteRow.id);
    const latestBrief = await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`);
    const demandConfirmBody = {
      version: demandQuote.version, brief_version: latestBrief.version, quote_version: demandSubmittedQuote.version,
    };
    const demandConfirmed = await f.json(brand.context, `${bp}/cooperations/${invited.cooperation_id}/quotes/${demandQuoteRow.id}/confirm`, 'POST', demandConfirmBody);
    expect(demandConfirmed.project_id).toBeTruthy();
    const demandReplay = await f.json(brand.context, `${bp}/cooperations/${invited.cooperation_id}/quotes/${demandQuoteRow.id}/confirm`, 'POST', demandConfirmBody);
    expect(demandReplay.project_id).toBe(demandConfirmed.project_id);
    const progress = await f.json(brand.context, `${bp}/content-plans/${plan.id}/items`);
    const linked = progress.items.find((row: {id: string}) => row.id === item.id);
    expect(linked.order_count).toBe(1);
    expect(linked.allocated_quantity).toBe(1);
    expect(linked.accepted_quantity).toBe(0);

    // Entry A: a published service creates a private consultation, then follows the same invitation/quote/confirmation rules.
    const servicePayload = {
      title: 'U01 service', description: 'U01 service description', content_type: 'image',
      quantity: 1, amount_minor: 9000, delivery_days: 5, revision_limit: 1, due_date: '2028-02-20',
      options: [], media_ids: [],
    };
    let service = await f.json(creatorB.context, `${cbp}/marketplace/listings`, 'POST', {kind: 'service', payload: servicePayload});
    service = await f.json(creatorB.context, `${cbp}/marketplace/listings/${service.id}/publish`, 'POST', {
      version: service.version, rights_confirmed: true,
    });
    const servicePage = await brand.context.newPage();
    await servicePage.goto(`/discover/${service.id}`);
    await servicePage.getByRole('link', {name: '发起定制需求', exact: true}).click();
    await servicePage.getByLabel('所属品牌').selectOption(brandRow.id);
    await servicePage.getByLabel('需求标题').fill('U01 service consultation');
    await servicePage.getByLabel('定制要求').fill('U01 private consultation');
    await servicePage.getByLabel('截止日期').fill('2028-02-20');
    await servicePage.getByRole('button', {name: '核对并创建需求'}).click();
    const consultationCreated = servicePage.waitForResponse(r => r.url().endsWith('/marketplace/consultations') && r.request().method() === 'POST');
    await servicePage.getByRole('alertdialog').getByRole('button', {name: '确认创建定制需求'}).click();
    const createdResponse = await consultationCreated;
    expect(createdResponse.status()).toBe(201);
    const consultation = await createdResponse.json();
    await expect(servicePage.getByRole('heading', {name: 'U01 service consultation'})).toBeVisible();
    expect(consultation.cooperation_id).toBeNull();
    let serviceBrief = await f.json(brand.context, `${bp}/brand/briefs/${consultation.brief_id}`);
    serviceBrief = await f.json(brand.context, `${bp}/brand/briefs/${serviceBrief.id}`, 'PATCH', {
      version: serviceBrief.version, status: 'ready',
    });
    const serviceInvited = await f.json(brand.context, `${bp}/marketplace/consultations/${consultation.id}/invite`, 'POST', {
      version: consultation.version, brief_version: serviceBrief.version,
    });
    let serviceCoop = await f.json(creatorB.context, `/workspaces/${cb.id}/cooperations/${serviceInvited.cooperation_id}`);
    expect(serviceCoop.project_id).toBeNull();
    expect(serviceCoop.status).not.toBe('confirmed');

    const stale = await f.json(brand.context, `${bp}/marketplace/consultations`, 'POST', {
      service_id: service.id, service_version: service.published_version, brand_id: brandRow.id,
      title: 'U01 stale consultation', requirements: 'U01 stale consultation', due_date: '2028-02-20',
      option_keys: [], request_id: crypto.randomUUID(),
    });
    let staleBrief = await f.json(brand.context, `${bp}/brand/briefs/${stale.brief_id}`);
    staleBrief = await f.json(brand.context, `${bp}/brand/briefs/${staleBrief.id}`, 'PATCH', {
      version: staleBrief.version, status: 'ready',
    });
    service = await f.json(creatorB.context, `${cbp}/marketplace/listings/${service.id}/unpublish`, 'POST', {version: service.version});
    const rejected = await brand.context.request.post(
      f.apiBase + `/api/v1${bp}/marketplace/consultations/${stale.id}/invite`,
      {headers, data: {version: stale.version, brief_version: staleBrief.version}});
    expect(rejected.status()).toBe(404);
    expect((await rejected.json()).error.code).toBe('marketplace_not_found');
    expect((await f.json(brand.context, `${bp}/marketplace/consultations/${stale.id}`)).cooperation_id).toBeNull();
    await servicePage.goto(`/discover/${service.id}`);
    await expect(servicePage.locator('.market-public-main').getByRole('alert')).toContainText('公开内容不存在或已下架');
    await expect(servicePage.getByRole('button', {name: '核对并创建需求'})).toHaveCount(0);

    serviceCoop = await f.json(creatorB.context, `/workspaces/${cb.id}/cooperations/${serviceInvited.cooperation_id}/respond`, 'POST', {
      version: serviceCoop.version, decision: 'accepted',
    });
    let serviceQuote = await f.json(creatorB.context, `/workspaces/${cb.id}/cooperations/${serviceInvited.cooperation_id}/quotes`, 'POST', {
      version: serviceCoop.version, quantity: 1, amount_minor: 9000, due_date: '2028-02-19',
      scope: 'U01 service delivery', revision_limit: 1, notes: '',
    });
    const serviceQuoteRow = serviceQuote.quotes[0];
    serviceQuote = await f.json(creatorB.context, `/workspaces/${cb.id}/cooperations/${serviceInvited.cooperation_id}/quotes/${serviceQuoteRow.id}/submit`, 'POST', {
      version: serviceQuote.version,
    });
    expect(serviceQuote.project_id).toBeNull();
    const serviceSubmittedQuote = serviceQuote.quotes.find((row: {id: string}) => row.id === serviceQuoteRow.id);
    const latestServiceBrief = await f.json(brand.context, `${bp}/brand/briefs/${serviceBrief.id}`);
    const serviceConfirm = await f.json(brand.context, `${bp}/cooperations/${serviceInvited.cooperation_id}/quotes/${serviceQuoteRow.id}/confirm`, 'POST', {
      version: serviceQuote.version, brief_version: latestServiceBrief.version, quote_version: serviceSubmittedQuote.version,
    });
    expect(serviceConfirm.project_id).toBeTruthy();
    expect((await f.json(creatorB.context, `/workspaces/${cb.id}/production/projects/${serviceConfirm.project_id}`)).id).toBe(serviceConfirm.project_id);

    const brandPage = await brand.context.newPage();
    await brandPage.goto(`/app/${bw.id}/plans`);
    await expect(brandPage.getByText('U01 plan', {exact: true}).first()).toBeVisible();
    await brandPage.getByRole('button', {name: '打开计划 U01 plan', exact: true}).click();
    await expect(brandPage.getByText('U01 plan demand', {exact: true}).first()).toBeVisible();
    await brandPage.goto(`/app/${bw.id}/cooperations/${invited.cooperation_id}`);
    await expect(brandPage.getByText('已确认合作', {exact: true})).toBeVisible();
    await mkdir('.runtime/u01-evidence', {recursive: true});
    await brandPage.screenshot({path: '.runtime/u01-evidence/demand-confirmed.png', fullPage: true});
    await brandPage.goto(`/app/${bw.id}/plans`);
    await brandPage.getByRole('button', {name: '打开计划 U01 plan', exact: true}).click();
    await brandPage.screenshot({path: '.runtime/u01-evidence/plan-progress.png', fullPage: true});
    let brandUiBrief = await f.json(brand.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, product_id: product.id, sku_id: sku.id, title: 'U01 brand page demand brief',
      objective: 'U01 brand marketplace page', requirements: 'Publish and withdraw a public demand from the real page',
      audience: '', channel: 'website', content_type: 'image', quantity: 1, due_date: '2028-02-20', budget_minor: 10000,
    });
    brandUiBrief = await f.json(brand.context, `${bp}/brand/briefs/${brandUiBrief.id}`, 'PATCH', {
      version: brandUiBrief.version, status: 'ready',
    });
    const brandMarketPage = await brand.context.newPage();
    await brandMarketPage.goto(`/app/${bw.id}/marketplace?tab=demands`);
    await brandMarketPage.getByRole('button', {name: '新建公开需求', exact: true}).click();
    const demandEditor = brandMarketPage.getByRole('dialog', {name: '新建公开需求', exact: true});
    await demandEditor.getByLabel('关联需求简报', {exact: true}).selectOption(brandUiBrief.id);
    await demandEditor.getByLabel('公开标题', {exact: true}).fill('U01 brand page demand');
    await demandEditor.getByLabel('公开摘要', {exact: true}).fill('U01 brand public summary for page verification.');
    const saveDraftReply = brandMarketPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/marketplace/listings'));
    await demandEditor.getByRole('button', {name: '核对并保存草稿', exact: true}).click();
    await brandMarketPage.getByRole('alertdialog').getByRole('button', {name: '确认保存草稿', exact: true}).click();
    expect((await saveDraftReply).status()).toBe(201);
    await expect(demandEditor).toHaveCount(0);
    await brandMarketPage.getByRole('button', {name: '发布需求 U01 brand page demand', exact: true}).click();
    const publishReply = brandMarketPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/publish'));
    await brandMarketPage.getByRole('alertdialog').getByRole('button', {name: '确认发布需求', exact: true}).click();
    expect((await publishReply).ok()).toBeTruthy();
    await expect(brandMarketPage.getByRole('alertdialog')).toHaveCount(0);
    let brandUiListing = (await f.json(brand.context, `${bp}/marketplace/listings?kind=demand`)).items.find((row: {draft: {title: string}}) => row.draft.title === 'U01 brand page demand');
    expect(brandUiListing.status).toBe('published');
    await expect(brandMarketPage.getByRole('link', {name: '查看公开页', exact: true}).last()).toBeVisible();
    const brandUiApplication = await f.json(creatorA.context, `${cap}/marketplace/applications`, 'POST', {
      listing_id: brandUiListing.id, listing_version: brandUiListing.published_version,
      message: 'U01 brand page application', quantity: 1,
    });
    const brandUiSecondApplication = await f.json(creatorB.context, `${cbp}/marketplace/applications`, 'POST', {
      listing_id: brandUiListing.id, listing_version: brandUiListing.published_version,
      message: 'U01 brand page second application', quantity: 1,
    });
    const brandApplicationsPage = await brand.context.newPage();
    await brandApplicationsPage.goto(`/app/${bw.id}/marketplace?listing=${brandUiListing.id}`);
    const brandApplications = await f.json(brand.context, `${bp}/marketplace/listings/${brandUiListing.id}/applications`);
    const brandUiApplicationRow = brandApplications.items.find((row: {id: string}) => row.id === brandUiApplication.id);
    const brandUiSecondApplicationRow = brandApplications.items.find((row: {id: string}) => row.id === brandUiSecondApplication.id);
    await expect(brandApplicationsPage.getByRole('button', {name: `邀请报价 ${brandUiApplicationRow.creator_name}`, exact: true})).toBeVisible();
    await expect(brandApplicationsPage.getByRole('button', {name: `不采纳申请 ${brandUiSecondApplicationRow.creator_name}`, exact: true})).toBeVisible();
    await brandApplicationsPage.getByLabel('候选名称').fill(brandUiApplicationRow.creator_name);
    await expect(brandApplicationsPage.getByRole('button', {name: `不采纳申请 ${brandUiSecondApplicationRow.creator_name}`, exact: true})).toHaveCount(0);
    await brandApplicationsPage.getByLabel('候选名称').fill('');
    const brandInviteReply = brandApplicationsPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/marketplace/applications/${brandUiApplication.id}/invite`));
    await brandApplicationsPage.getByRole('button', {name: `邀请报价 ${brandUiApplicationRow.creator_name}`, exact: true}).click();
    await brandApplicationsPage.getByRole('alertdialog').getByRole('button', {name: '确认邀请报价', exact: true}).click();
    expect((await brandInviteReply).ok()).toBeTruthy();
    await expect(brandApplicationsPage.getByRole('alertdialog')).toHaveCount(0);
    const invitedApplication = (await f.json(brand.context, `${bp}/marketplace/listings/${brandUiListing.id}/applications`)).items.find((row: {id: string}) => row.id === brandUiApplication.id);
    expect(invitedApplication.cooperation_id).toBeTruthy();
    const brandDeclineReply = brandApplicationsPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/marketplace/applications/${brandUiSecondApplication.id}/decline`));
    await brandApplicationsPage.getByRole('button', {name: `不采纳申请 ${brandUiSecondApplicationRow.creator_name}`, exact: true}).click();
    await brandApplicationsPage.getByRole('alertdialog').getByRole('button', {name: '确认不采纳', exact: true}).click();
    expect((await brandDeclineReply).ok()).toBeTruthy();
    await expect(brandApplicationsPage.getByRole('alertdialog')).toHaveCount(0);
    const declinedApplication = (await f.json(brand.context, `${bp}/marketplace/listings/${brandUiListing.id}/applications`)).items.find((row: {id: string}) => row.id === brandUiSecondApplication.id);
    expect(declinedApplication.status).toBe('declined');
    await brandApplicationsPage.close();
    await brandMarketPage.getByRole('button', {name: '下架需求 U01 brand page demand', exact: true}).click();
    const unpublishReply = brandMarketPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/unpublish'));
    await brandMarketPage.getByRole('alertdialog').getByRole('button', {name: '确认下架需求', exact: true}).click();
    expect((await unpublishReply).ok()).toBeTruthy();
    await expect(brandMarketPage.getByRole('alertdialog')).toHaveCount(0);
    brandUiListing = (await f.json(brand.context, `${bp}/marketplace/listings?kind=demand`)).items.find((row: {id: string}) => row.id === brandUiListing.id);
    expect(brandUiListing.status).toBe('draft');
    await brandMarketPage.close();
  } finally {
    await f.close();
  }
});

test('U01 role boundaries and bilateral termination release plan capacity', async ({browser}) => {
  test.setTimeout(180000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('U01 role brand owner');
    const creatorOwner = await f.account('U01 role creator owner');
    const bw = await f.json(brandOwner.context, '/workspaces', 'POST', {name: 'U01 role brand workspace', kind: 'client'});
    const cw = await f.json(creatorOwner.context, '/workspaces', 'POST', {name: 'U01 role creator workspace', kind: 'creator'});
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    async function inviteRole(ownerContext: typeof brandOwner.context, workspacePath: string, role: 'admin' | 'member' | 'viewer', name: string) {
      const person = await f.account(name);
      const issued = await f.json(ownerContext, `${workspacePath}/invitations`, 'POST', {email: person.email, role});
      await f.json(person.context, '/invitations/accept', 'POST', {token: issued.token});
      return person;
    }
    async function denied(context: typeof brandOwner.context, method: string, path: string, data?: unknown) {
      const response = await context.request.fetch(f.apiBase + `/api/v1${path}`, {method, headers, data});
      expect(response.status(), `${method} ${path}`).toBe(403);
      expect((await response.json()).error.code).toBe('forbidden');
    }
    const brandAdmin = await inviteRole(brandOwner.context, bp, 'admin', 'U01 role brand admin');
    const brandMember = await inviteRole(brandOwner.context, bp, 'member', 'U01 role brand member');
    const brandViewer = await inviteRole(brandOwner.context, bp, 'viewer', 'U01 role brand viewer');
    const creatorAdmin = await inviteRole(creatorOwner.context, cp, 'admin', 'U01 role creator admin');
    const creatorMember = await inviteRole(creatorOwner.context, cp, 'member', 'U01 role creator member');
    const creatorViewer = await inviteRole(creatorOwner.context, cp, 'viewer', 'U01 role creator viewer');

    const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', {name: 'U01 role brand'});
    await denied(brandViewer.context, 'POST', `${bp}/catalog/categories`, {name: 'U01 viewer category'});
    const category = await f.json(brandAdmin.context, `${bp}/catalog/categories`, 'POST', {name: 'U01 admin category'});
    const product = await f.json(brandMember.context, `${bp}/catalog/products`, 'POST', {
      brand_id: brandRow.id, category_id: category.id, name: 'U01 member product', description: 'U01 role product',
    });
    await denied(brandViewer.context, 'POST', `${bp}/catalog/products/${product.id}/skus`, {
      code: 'U01-VIEWER-SKU', name: 'Viewer SKU', parameters: [],
    });
    const sku = await f.json(brandMember.context, `${bp}/catalog/products/${product.id}/skus`, 'POST', {
      code: 'U01-MEMBER-SKU', name: 'Member SKU', parameters: [{key: '颜色', value: 'green', unit: ''}],
    });
    expect((await f.json(brandViewer.context, `${bp}/catalog/products/${product.id}/skus`)).items.find((row: {id: string}) => row.id === sku.id).parameters[0].value).toBe('green');
    const planBody = {name: 'U01 role plan', brand_id: brandRow.id, start_date: '2028-03-01', end_date: '2028-03-31'};
    await denied(brandViewer.context, 'POST', `${bp}/content-plans`, planBody);
    const memberPlan = await f.json(brandMember.context, `${bp}/content-plans`, 'POST', planBody);
    const memberItem = await f.json(brandMember.context, `${bp}/content-plans/${memberPlan.id}/items`, 'POST', {
      title: 'U01 member item', channel: 'website', content_type: 'image', quantity: 2,
      specification: 'U01 role specification', purpose: 'U01 role purpose', due_date: '2028-03-20', reference_media_ids: [],
    });
    expect(memberItem.id).toBeTruthy();
    await denied(brandViewer.context, 'POST', `${bp}/content-plans/${memberPlan.id}/items`, {
      title: 'U01 viewer item', channel: 'website', content_type: 'image', quantity: 1,
      specification: 'U01 role specification', purpose: 'U01 role purpose', due_date: '2028-03-20', reference_media_ids: [],
    });

    let plan = await f.json(brandOwner.context, `${bp}/content-plans`, 'POST', planBody);
    const item = await f.json(brandOwner.context, `${bp}/content-plans/${plan.id}/items`, 'POST', {
      title: 'U01 role demand', channel: 'website', content_type: 'image', quantity: 2,
      specification: 'U01 role specification', purpose: 'U01 role purpose', due_date: '2028-03-20', reference_media_ids: [],
    });
    plan = await f.json(brandOwner.context, `${bp}/content-plans/${plan.id}`);
    plan = await f.json(brandOwner.context, `${bp}/content-plans/${plan.id}`, 'PATCH', {version: plan.version, status: 'active'});
    await denied(brandViewer.context, 'POST', `${bp}/brand/briefs/from-plan-item`, {item_id: item.id});
    let brief = await f.json(brandMember.context, `${bp}/brand/briefs/from-plan-item`, 'POST', {item_id: item.id});
    expect(brief.source_item_id).toBe(item.id);
    brief = await f.json(brandAdmin.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', {version: brief.version, status: 'ready'});
    await denied(brandViewer.context, 'POST', `${bp}/marketplace/listings`, {kind: 'demand', brief_id: brief.id, payload: {
      title: 'U01 role public demand', description: 'U01 role demand', content_type: 'image', quantity: 2,
      amount_minor: 10000, delivery_days: 7, revision_limit: 1, due_date: '2028-03-20', options: [], media_ids: [],
    }});
    let demand = await f.json(brandAdmin.context, `${bp}/marketplace/listings`, 'POST', {kind: 'demand', brief_id: brief.id, payload: {
      title: 'U01 role public demand', description: 'U01 role demand', content_type: 'image', quantity: 2,
      amount_minor: 10000, delivery_days: 7, revision_limit: 1, due_date: '2028-03-20', options: [], media_ids: [],
    }});
    await denied(brandMember.context, 'POST', `${bp}/marketplace/listings/${demand.id}/publish`, {version: demand.version, rights_confirmed: true});
    demand = await f.json(brandAdmin.context, `${bp}/marketplace/listings/${demand.id}/publish`, 'POST', {version: demand.version, rights_confirmed: true});

    for (const deniedCreator of [creatorMember, creatorViewer]) {
      await denied(deniedCreator.context, 'POST', `${cp}/marketplace/applications`, {
        listing_id: demand.id, listing_version: demand.published_version, message: 'U01 role application', quantity: 1,
      });
    }
    const application = await f.json(creatorOwner.context, `${cp}/marketplace/applications`, 'POST', {
      listing_id: demand.id, listing_version: demand.published_version, message: 'U01 owner application', quantity: 1,
    });
    const latestBrief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`);
    for (const deniedBrand of [brandMember, brandViewer]) {
      await denied(deniedBrand.context, 'POST', `${bp}/marketplace/applications/${application.id}/invite`, {
        version: application.version, brief_version: latestBrief.version,
      });
    }
    const invited = await f.json(brandAdmin.context, `${bp}/marketplace/applications/${application.id}/invite`, 'POST', {
      version: application.version, brief_version: latestBrief.version,
    });
    const cooperationPath = `/workspaces/${cw.id}/cooperations/${invited.cooperation_id}`;
    for (const deniedCreator of [creatorMember, creatorViewer]) {
      await denied(deniedCreator.context, 'POST', cooperationPath + '/respond', {version: 1, decision: 'accepted'});
    }
    let cooperation = await f.json(creatorAdmin.context, cooperationPath);
    cooperation = await f.json(creatorAdmin.context, cooperationPath + '/respond', 'POST', {version: cooperation.version, decision: 'accepted'});
    await denied(creatorViewer.context, 'POST', cooperationPath + '/quotes', {
      version: cooperation.version, quantity: 1, amount_minor: 12000, due_date: '2028-03-19',
      scope: 'U01 role scope', revision_limit: 1, notes: '',
    });
    let quotePage = await f.json(creatorMember.context, cooperationPath + '/quotes', 'POST', {
      version: cooperation.version, quantity: 1, amount_minor: 12000, due_date: '2028-03-19',
      scope: 'U01 member draft', revision_limit: 1, notes: '',
    });
    const quote = quotePage.quotes[0];
    await denied(creatorMember.context, 'POST', cooperationPath + `/quotes/${quote.id}/submit`, {version: quotePage.version});
    await denied(creatorViewer.context, 'POST', cooperationPath + `/quotes/${quote.id}/submit`, {version: quotePage.version});
    quotePage = await f.json(creatorAdmin.context, cooperationPath + `/quotes/${quote.id}/submit`, 'POST', {version: quotePage.version});
    expect(quotePage.project_id).toBeNull();
    const submittedQuote = quotePage.quotes.find((row: {id: string}) => row.id === quote.id);
    const confirmingBrief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`);
    const confirmBody = {version: quotePage.version, brief_version: confirmingBrief.version, quote_version: submittedQuote.version};
    for (const deniedBrand of [brandMember, brandViewer]) {
      await denied(deniedBrand.context, 'POST', `${bp}/cooperations/${invited.cooperation_id}/quotes/${quote.id}/confirm`, confirmBody);
    }
    const confirmed = await f.json(brandAdmin.context, `${bp}/cooperations/${invited.cooperation_id}/quotes/${quote.id}/confirm`, 'POST', confirmBody);
    expect(confirmed.project_id).toBeTruthy();
    let progress = (await f.json(brandViewer.context, `${bp}/content-plans/${plan.id}/items`)).items.find((row: {id: string}) => row.id === item.id);
    expect([progress.order_count, progress.allocated_quantity, progress.unallocated_quantity, progress.accepted_quantity]).toEqual([1, 1, 1, 0]);

    for (const deniedBrand of [brandMember, brandViewer]) {
      await denied(deniedBrand.context, 'POST', `${bp}/cooperations/${invited.cooperation_id}/termination`, {
        base_terms_version: 1, reason: 'U01 role stop',
      });
    }
    let termination = await f.json(brandAdmin.context, `${bp}/cooperations/${invited.cooperation_id}/termination`, 'POST', {
      base_terms_version: 1, reason: 'U01 bilateral stop',
    });
    expect(termination.status).toBe('pending');
    termination = await f.json(brandAdmin.context, `${bp}/cooperations/${invited.cooperation_id}/termination/confirm`, 'POST', {version: termination.version});
    expect(termination.status).toBe('pending');
    for (const deniedCreator of [creatorMember, creatorViewer]) {
      await denied(deniedCreator.context, 'POST', cooperationPath + '/termination/confirm', {version: termination.version});
    }
    termination = await f.json(creatorAdmin.context, cooperationPath + '/termination/confirm', 'POST', {version: termination.version});
    expect(termination.status).toBe('terminated');
    expect([termination.released_quantity, termination.retained_quantity]).toEqual([1, 0]);
    progress = (await f.json(brandViewer.context, `${bp}/content-plans/${plan.id}/items`)).items.find((row: {id: string}) => row.id === item.id);
    expect([progress.order_count, progress.allocated_quantity, progress.unallocated_quantity, progress.accepted_quantity]).toEqual([1, 0, 2, 0]);
    expect(progress.execution_status).toBe('awaiting_project');
    expect((await f.json(creatorViewer.context, `${cp}/cooperations/${invited.cooperation_id}`)).project_id).toBe(confirmed.project_id);
  } finally {
    await f.close();
  }
});

test('U01 demand withdrawal blocks stale public detail and pending application invitation', async ({browser}) => {
  test.setTimeout(180000);
  const f = await platformFixture(browser);
  try {
    const brand = await f.account('U01 withdrawal brand');
    const creator = await f.account('U01 withdrawal creator');
    const bw = await f.json(brand.context, '/workspaces', 'POST', {name: 'U01 withdrawal brand workspace', kind: 'client'});
    const cw = await f.json(creator.context, '/workspaces', 'POST', {name: 'U01 withdrawal creator workspace', kind: 'creator'});
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    const brandRow = await f.json(brand.context, `${bp}/catalog/brands`, 'POST', {name: 'U01 withdrawal brand profile'});
    let brief = await f.json(brand.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, title: 'U01 withdrawal demand', objective: 'U01 withdrawal',
      requirements: 'U01 withdrawal requirements', audience: '', channel: 'website', content_type: 'image',
      quantity: 1, due_date: '2028-02-20', budget_minor: 10000,
    });
    brief = await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', {version: brief.version, status: 'ready'});
    let demand = await f.json(brand.context, `${bp}/marketplace/listings`, 'POST', {
      kind: 'demand', brief_id: brief.id, payload: {
        title: 'U01 withdrawal public demand', description: 'U01 withdrawal demonstration', content_type: 'image',
        quantity: 1, amount_minor: 10000, delivery_days: 7, revision_limit: 0, due_date: '2028-02-20',
        options: [], media_ids: [],
      },
    });
    demand = await f.json(brand.context, `${bp}/marketplace/listings/${demand.id}/publish`, 'POST', {
      version: demand.version, rights_confirmed: true,
    });
    const application = await f.json(creator.context, `${cp}/marketplace/applications`, 'POST', {
      listing_id: demand.id, listing_version: demand.published_version,
      message: 'U01 withdrawal application', quantity: 1,
    });
    expect(application.cooperation_id).toBeNull();
    const page = await creator.context.newPage();
    await page.goto(`/discover/${demand.id}`);
    await expect(page.getByRole('link', {name: '申请承接', exact: true})).toBeVisible();
    const unpublished = await f.json(brand.context, `${bp}/marketplace/listings/${demand.id}/unpublish`, 'POST', {
      version: demand.version,
    });
    expect(unpublished.status).toBe('draft');
    expect(unpublished.published_version).toBeNull();
    const publicResponse = await creator.context.request.get(f.apiBase + `/api/v1/marketplace/listings/${demand.id}`);
    expect(publicResponse.status()).toBe(404);
    await page.goto(`/discover/${demand.id}`);
    await expect(page.locator('.market-public-main').getByRole('alert')).toContainText('公开内容不存在或已下架');
    await expect(page.getByRole('link', {name: '申请承接', exact: true})).toHaveCount(0);
    const currentBrief = await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`);
    const invite = await brand.context.request.post(
      f.apiBase + `/api/v1${bp}/marketplace/applications/${application.id}/invite`,
      {headers, data: {version: application.version, brief_version: currentBrief.version}});
    expect(invite.status()).toBe(409);
    expect((await invite.json()).error.code).toBe('marketplace_unavailable');
    const applications = await f.json(brand.context, `${bp}/marketplace/listings/${demand.id}/applications`);
    const row = applications.items.find((item: {id: string}) => item.id === application.id);
    expect(row.cooperation_id).toBeNull();
    expect(row.source_current).toBe(false);

  } finally {
    await f.close();
  }
});

test('U01-01 two candidates on one public demand: real-page comparison, selection and every stale/conflict confirmation branch', async ({browser}) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brand = await f.account('U01-01 brand');
    const creatorA = await f.account('U01-01 candidate A');
    const creatorB = await f.account('U01-01 candidate B');
    const bw = await f.json(brand.context, '/workspaces', 'POST', {name: 'U01-01 brand space', kind: 'client'});
    const ca = await f.json(creatorA.context, '/workspaces', 'POST', {name: 'U01-01 candidate A space', kind: 'creator'});
    const cb = await f.json(creatorB.context, '/workspaces', 'POST', {name: 'U01-01 candidate B space', kind: 'creator'});
    const bp = `/workspaces/${bw.id}`, cap = `/workspaces/${ca.id}`, cbp = `/workspaces/${cb.id}`;
    async function apiError(context: typeof brand.context, method: string, path: string, data: unknown, status: number, code?: string) {
      const response = await context.request.fetch(f.apiBase + `/api/v1${path}`, {method, headers, data});
      expect(response.status(), `${method} ${path}: ${await response.text()}`).toBe(status);
      if (code) expect((await response.json()).error.code).toBe(code);
    }
    async function checked(context: typeof brand.context, path: string, method: string, data: unknown) {
      const response = await context.request.fetch(f.apiBase + `/api/v1${path}`, {method, headers, data});
      expect(response.ok(), `${method} ${path}: ${response.status()} ${await response.text()}`).toBeTruthy();
      return response.json();
    }
    const brandRow = await f.json(brand.context, `${bp}/catalog/brands`, 'POST', {name: 'U01-01 brand'});

    // The demand starts from a plain ready brief; application invitations carry no shared service options.
    let brief = await f.json(brand.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, title: 'U01-01 two-candidate demand', objective: 'U01-01 comparison',
      requirements: 'Two images from two candidates', audience: '', channel: 'website', content_type: 'image',
      quantity: 2, due_date: '2028-06-30', budget_minor: 20000,
    });
    brief = await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', {version: brief.version, status: 'ready'});
    let demand = await f.json(brand.context, `${bp}/marketplace/listings`, 'POST', {kind: 'demand', brief_id: brief.id, payload: {
      title: 'U01-01 public demand', description: 'Public demand description', content_type: 'image',
      quantity: 2, amount_minor: 10000, delivery_days: 7, revision_limit: 1, due_date: '2028-06-30', options: [], media_ids: [],
    }});
    demand = await f.json(brand.context, `${bp}/marketplace/listings/${demand.id}/publish`, 'POST', {version: demand.version, rights_confirmed: true});

    // Over-quantity applications never leave the page: the native max constraint blocks submit,
    // the typed value stays, no confirmation opens; the backend independently answers a real 409.
    const applyPage = await creatorA.context.newPage();
    await applyPage.goto(`/app/${ca.id}/marketplace?apply=${demand.id}&revision=${demand.published_version}`);
    const quantityInput = applyPage.getByLabel('申请数量');
    await quantityInput.fill('3');
    await applyPage.getByLabel('申请说明').fill('U01-01 candidate A application');
    await applyPage.getByRole('button', {name: '核对申请', exact: true}).click();
    expect(await quantityInput.evaluate((input: HTMLInputElement) => input.validity.rangeOverflow)).toBe(true);
    await expect(quantityInput).toHaveValue('3');
    await expect(applyPage.getByRole('alertdialog')).toHaveCount(0);
    expect((await f.json(creatorA.context, `${cap}/marketplace/applications`)).total).toBe(0);
    await apiError(creatorA.context, 'POST', `${cap}/marketplace/applications`, {
      listing_id: demand.id, listing_version: demand.published_version, message: 'U01-01 over quantity', quantity: 3,
    }, 409, 'marketplace_unavailable');
    await quantityInput.fill('1');
    const appliedA = applyPage.waitForResponse(r => r.url().endsWith('/marketplace/applications') && r.request().method() === 'POST');
    await applyPage.getByRole('button', {name: '核对申请', exact: true}).click();
    await applyPage.getByRole('alertdialog').getByRole('button', {name: '确认提交申请'}).click();
    expect((await appliedA).status()).toBe(201);
    await applyPage.close();
    const appA = (await f.json(creatorA.context, `${cap}/marketplace/applications`)).items[0];
    const appB = await f.json(creatorB.context, `${cbp}/marketplace/applications`, 'POST', {
      listing_id: demand.id, listing_version: demand.published_version, message: 'U01-01 candidate B application', quantity: 1,
    });

    // The brand compares both applicants on the real applications page, then invites both.
    const applicationsPage = await brand.context.newPage();
    await applicationsPage.goto(`/app/${bw.id}/marketplace?listing=${demand.id}`);
    await expect(applicationsPage.getByRole('heading', {name: 'U01-01 candidate A space', exact: true})).toBeVisible();
    await expect(applicationsPage.getByRole('heading', {name: 'U01-01 candidate B space', exact: true})).toBeVisible();
    await applicationsPage.getByLabel('候选名称', {exact: true}).fill('U01-01 candidate B space');
    await expect(applicationsPage.getByRole('heading', {name: 'U01-01 candidate A space', exact: true})).toHaveCount(0);
    await applicationsPage.getByLabel('候选名称', {exact: true}).fill('');
    const inviteAReply = applicationsPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/marketplace/applications/${appA.id}/invite`));
    await applicationsPage.getByRole('button', {name: '邀请报价 U01-01 candidate A space', exact: true}).click();
    await applicationsPage.getByRole('alertdialog').getByRole('button', {name: '确认邀请报价', exact: true}).click();
    expect((await inviteAReply).ok()).toBeTruthy();
    const inviteBReply = applicationsPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/marketplace/applications/${appB.id}/invite`));
    await applicationsPage.getByRole('button', {name: '邀请报价 U01-01 candidate B space', exact: true}).click();
    await applicationsPage.getByRole('alertdialog').getByRole('button', {name: '确认邀请报价', exact: true}).click();
    expect((await inviteBReply).ok()).toBeTruthy();
    await applicationsPage.close();
    const brandApplications = await f.json(brand.context, `${bp}/marketplace/listings/${demand.id}/applications`);
    const coopAId = brandApplications.items.find((row: {id: string}) => row.id === appA.id).cooperation_id as string;
    const coopBId = brandApplications.items.find((row: {id: string}) => row.id === appB.id).cooperation_id as string;
    expect(coopAId).toBeTruthy();
    expect(coopBId).toBeTruthy();

    // Both candidates accept and submit valid quotes; A's validity ends soon, so only a
    // clock-advanced page sees it expired (the server stays authoritative, package-g precedent).
    let coopA = await f.json(creatorA.context, `${cap}/cooperations/${coopAId}`);
    coopA = await f.json(creatorA.context, `${cap}/cooperations/${coopAId}/respond`, 'POST', {version: coopA.version, decision: 'accepted'});
    let coopB = await f.json(creatorB.context, `${cbp}/cooperations/${coopBId}`);
    coopB = await f.json(creatorB.context, `${cbp}/cooperations/${coopBId}/respond`, 'POST', {version: coopB.version, decision: 'accepted'});
    // Application invites carry no shared service options, so lines must not reference option keys.
    const quoteLines = [
      {id: crypto.randomUUID(), title: 'BaseImage', quantity: 1, unit_amount_minor: 11500, optional: false, selected: true},
      {id: crypto.randomUUID(), title: 'RushOption', quantity: 1, unit_amount_minor: 500, optional: true, selected: true},
    ];
    coopA = await checked(creatorA.context, `${cap}/cooperations/${coopAId}/quotes`, 'POST', {
      version: coopA.version, quantity: 1, amount_minor: 12000, due_date: '2028-06-28',
      scope: 'Candidate A scope', revision_limit: 1, notes: '', valid_until: '2027-01-01T00:00:00Z',
    });
    const quoteA = coopA.quotes[0];
    coopA = await checked(creatorA.context, `${cap}/cooperations/${coopAId}/quotes/${quoteA.id}/submit`, 'POST', {version: coopA.version});

    // B first tries a draft whose selected line total does not equal the quoted amount.
    // The request schema itself rejects the mismatch (422 invalid_input) before any service
    // logic runs; nothing is persisted. The 409 quote_line_items_invalid service branch needs
    // a shared-service chain (package-g covers it) and cannot trigger on an application invite.
    const badLines = quoteLines.map(line => ({...line, id: crypto.randomUUID(), unit_amount_minor: line.optional ? 900 : line.unit_amount_minor}));
    await apiError(creatorB.context, 'POST', `${cbp}/cooperations/${coopBId}/quotes`, {
      version: coopB.version, quantity: 1, amount_minor: 12000, due_date: '2028-06-29',
      scope: 'Candidate B mismatched lines', revision_limit: 1, notes: '', valid_until: '2099-01-01T00:00:00Z',
      line_items: badLines,
    }, 422, 'invalid_input');
    expect((await f.json(creatorB.context, `${cbp}/cooperations/${coopBId}`)).quotes).toHaveLength(0);
    // Corrected lines covering the same scope save as B's first draft, then submission succeeds.
    coopB = await checked(creatorB.context, `${cbp}/cooperations/${coopBId}/quotes`, 'POST', {
      version: coopB.version, quantity: 1, amount_minor: 12000, due_date: '2028-06-29',
      scope: 'Candidate B scope with lines', revision_limit: 1, notes: '', valid_until: '2099-01-01T00:00:00Z',
      line_items: quoteLines.map(line => ({...line, id: crypto.randomUUID()})),
    });
    const quoteB = coopB.quotes[0];
    coopB = await checked(creatorB.context, `${cbp}/cooperations/${coopBId}/quotes/${quoteB.id}/submit`, 'POST', {version: coopB.version});

    // Stale-version confirmations are refused by the real server while both quotes are still valid.
    const briefNow = await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`);
    const quoteAOut = coopA.quotes.find((row: {id: string}) => row.id === quoteA.id);
    const quoteBOut = coopB.quotes.find((row: {id: string}) => row.id === quoteB.id);
    const confirmA = `${bp}/cooperations/${coopAId}/quotes/${quoteA.id}/confirm`;
    const confirmB = `${bp}/cooperations/${coopBId}/quotes/${quoteB.id}/confirm`;
    await apiError(brand.context, 'POST', confirmB, {version: coopB.version + 1, brief_version: briefNow.version, quote_version: quoteBOut.version}, 409, 'version_conflict');
    await apiError(brand.context, 'POST', confirmB, {version: coopB.version, brief_version: briefNow.version + 1, quote_version: quoteBOut.version}, 409, 'brief_version_conflict');
    await apiError(brand.context, 'POST', confirmB, {version: coopB.version, brief_version: briefNow.version, quote_version: quoteBOut.version + 1}, 409, 'quote_version_conflict');

    // The brand compares both submitted quotes on the real brief detail page.
    const briefPage = await brand.context.newPage();
    await briefPage.goto(`/app/${bw.id}/briefs/${brief.id}`);
    await briefPage.getByRole('link', {name: '比较候选报价', exact: true}).click();
    const comparison = briefPage.getByRole('region', {name: '候选报价比较', exact: true});
    await expect(comparison.getByRole('link', {name: 'U01-01 candidate A space', exact: true})).toBeVisible();
    await expect(comparison.getByRole('link', {name: 'U01-01 candidate B space', exact: true})).toBeVisible();
    // Scope to table cells: the availability filter's <option> carries the same labels.
    await expect(comparison.locator('td').getByText('可确认', {exact: true}).first()).toBeVisible();
    await expect(comparison.getByText('BaseImage').first()).toBeVisible();
    // Advance only the browser clock past A's validity (server untouched): the comparison marks A expired.
    await briefPage.clock.install({time: new Date('2027-06-01T00:00:00Z')});
    await briefPage.reload();
    await briefPage.getByRole('link', {name: '比较候选报价', exact: true}).click();
    const expiredComparison = briefPage.getByRole('region', {name: '候选报价比较', exact: true});
    await expect(expiredComparison.locator('td').getByText('报价已过期', {exact: true})).toBeVisible();
    await expect(expiredComparison.locator('td').getByText('可确认', {exact: true})).toBeVisible();
    await expiredComparison.getByLabel('报价可用性', {exact: true}).selectOption('available');
    await expect(expiredComparison.getByRole('link', {name: 'U01-01 candidate B space', exact: true})).toBeVisible();
    await expect(expiredComparison.getByRole('link', {name: 'U01-01 candidate A space', exact: true})).toHaveCount(0);
    await expiredComparison.getByLabel('报价可用性', {exact: true}).selectOption('');

    // The expired quote's real page disables confirmation; a revision cycle produces a valid second version.
    const expiredPage = await brand.context.newPage();
    await expiredPage.clock.install({time: new Date('2027-06-01T00:00:00Z')});
    await expiredPage.goto(`/app/${bw.id}/cooperations/${coopAId}`);
    await expect(expiredPage.getByText('报价已过期，请由创作者修订后重新提交。', {exact: true})).toBeVisible();
    await expect(expiredPage.getByRole('button', {name: '确认报价并立项', exact: true})).toBeDisabled();
    // Reset to real time for the revision request: the server must still see the quote as submitted.
    await expiredPage.clock.setFixedTime(new Date());
    await expiredPage.reload();
    await expiredPage.getByLabel('修改意见', {exact: true}).fill('请更新报价有效期后重新提交');
    const changesReply = expiredPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/quotes/${quoteA.id}/request-changes`));
    await expiredPage.getByRole('button', {name: '要求修改报价', exact: true}).click();
    await expiredPage.getByRole('alertdialog').getByRole('button', {name: '确认退改', exact: true}).click();
    expect((await changesReply).ok()).toBeTruthy();
    await expiredPage.close();
    coopA = await f.json(creatorA.context, `${cap}/cooperations/${coopAId}`);
    coopA = await checked(creatorA.context, `${cap}/cooperations/${coopAId}/quotes`, 'POST', {
      version: coopA.version, quantity: 1, amount_minor: 12000, due_date: '2028-06-28',
      scope: 'Candidate A revised scope', revision_limit: 1, notes: '', valid_until: '2099-01-01T00:00:00Z',
    });
    const quoteA2 = coopA.quotes.find((row: {sequence: number}) => row.sequence === 2);
    coopA = await checked(creatorA.context, `${cap}/cooperations/${coopAId}/quotes/${quoteA2.id}/submit`, 'POST', {version: coopA.version});
    // Confirming the superseded first version is refused even though its payload was once valid.
    await apiError(brand.context, 'POST', confirmA, {version: coopA.version, brief_version: briefNow.version, quote_version: quoteAOut.version}, 409, 'quote_not_current');

    // Selection: the brand confirms A's revised quote on the real detail page. A takes 1 of 2,
    // so the demand stays open with 1 remaining (partial conversion bumps the brief version).
    const selectPage = await brand.context.newPage();
    await selectPage.goto(`/app/${bw.id}/cooperations/${coopAId}`);
    const selectReply = selectPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${coopAId}/quotes/${quoteA2.id}/confirm`));
    const selectRequest = selectPage.waitForRequest(r => r.method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${coopAId}/quotes/${quoteA2.id}/confirm`));
    await selectPage.getByRole('button', {name: '确认报价并立项', exact: true}).click();
    await selectPage.getByRole('alertdialog').getByRole('button', {name: '确认立项', exact: true}).click();
    const selectResponse = await selectReply;
    expect(selectResponse.ok()).toBeTruthy();
    const confirmedQuoteA = await selectResponse.json();
    expect(confirmedQuoteA.project_id).toBeTruthy();
    await expect(selectPage.getByText('已确认合作', {exact: true})).toBeVisible();
    // Replay the exact payload the page sent: same project, no duplicate.
    const confirmBodyA = (await selectRequest).postDataJSON();
    const replayA = await f.json(brand.context, `${bp}/cooperations/${coopAId}/quotes/${quoteA2.id}/confirm`, 'POST', confirmBodyA);
    expect(replayA.project_id).toBe(confirmedQuoteA.project_id);
    expect((await f.json(brand.context, `${bp}/brand/projects`)).total).toBe(1);
    const partialBrief = await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`);
    expect(partialBrief.status).toBe('ready');
    expect(partialBrief.unallocated_quantity).toBe(1);
    // The demand stays public with the remaining quantity while A's order runs.
    const partialPublic = await creatorB.context.request.get(f.apiBase + `/api/v1/marketplace/listings/${demand.id}`);
    expect(partialPublic.status()).toBe(200);
    expect((await partialPublic.json()).available_quantity).toBe(1);
    // B's invitation predates A's confirmation, so its confirmation is refused with the real
    // stale-brief message telling the brand to revoke and invite again — even with fresh versions.
    const seqCoopB = await f.json(brand.context, `${bp}/cooperations/${coopBId}`);
    await apiError(brand.context, 'POST', confirmB, {
      version: seqCoopB.version, brief_version: partialBrief.version,
      quote_version: seqCoopB.quotes.find((row: {id: string}) => row.id === quoteB.id).version,
    }, 409, 'brief_version_conflict');
    // The brand revokes B's stale invitation on the real page and re-invites against the new
    // brief version; B accepts and quotes again, then the second confirmation closes the demand.
    await selectPage.goto(`/app/${bw.id}/cooperations/${coopBId}`);
    const revokeReply = selectPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${coopBId}/revoke`));
    await selectPage.getByRole('button', {name: '撤销邀请', exact: true}).click();
    await selectPage.getByRole('alertdialog').getByRole('button', {name: '确认撤销', exact: true}).click();
    expect((await revokeReply).ok()).toBeTruthy();
    await selectPage.close();
    const reinviteBrief = await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`);
    const partnerBId = (await f.json(brand.context, `${bp}/cooperations/${coopBId}`)).partner_id;
    const reinvited = await f.json(brand.context, `${bp}/cooperations`, 'POST', {
      brief_id: brief.id, partner_id: partnerBId, creator_workspace_id: cb.id,
      brief_version: reinviteBrief.version, share_product_facts: false, shared_media_ids: [],
    });
    let coopB2 = await f.json(creatorB.context, `${cbp}/cooperations/${reinvited.id}/respond`, 'POST', {version: reinvited.version, decision: 'accepted'});
    coopB2 = await checked(creatorB.context, `${cbp}/cooperations/${reinvited.id}/quotes`, 'POST', {
      version: coopB2.version, quantity: 1, amount_minor: 12000, due_date: '2028-06-29',
      scope: 'Candidate B re-invited scope', revision_limit: 1, notes: '', valid_until: '2099-01-01T00:00:00Z',
    });
    const quoteB2 = coopB2.quotes[0];
    coopB2 = await checked(creatorB.context, `${cbp}/cooperations/${reinvited.id}/quotes/${quoteB2.id}/submit`, 'POST', {version: coopB2.version});
    const finalBrief = await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`);
    const confirmedQuoteB = await checked(brand.context, `${bp}/cooperations/${reinvited.id}/quotes/${quoteB2.id}/confirm`, 'POST', {
      version: coopB2.version, brief_version: finalBrief.version, quote_version: coopB2.quotes.find((row: {id: string}) => row.id === quoteB2.id).version,
    });
    expect(confirmedQuoteB.project_id).toBeTruthy();
    expect(confirmedQuoteB.project_id).not.toBe(confirmedQuoteA.project_id);
    expect((await f.json(brand.context, `${bp}/brand/projects`)).total).toBe(2);
    expect((await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`)).status).toBe('converted');
    // Replaying the superseded quote's id is refused (latest_quote runs before the confirmed
    // branch, so the real code is quote_not_current).
    await apiError(brand.context, 'POST', confirmA, {
      version: confirmBodyA.version, brief_version: confirmBodyA.brief_version, quote_version: quoteAOut.version,
    }, 409, 'quote_not_current');
    // Replaying the CURRENT quote id with a wrong quote_version hits the confirmed branch's
    // confirmation_conflict: a different quotation payload is already confirmed.
    await apiError(brand.context, 'POST', `${bp}/cooperations/${coopAId}/quotes/${quoteA2.id}/confirm`, {
      ...confirmBodyA, quote_version: confirmBodyA.quote_version + 1,
    }, 409, 'confirmation_conflict');
    // The public demand disappears once its capacity is fully allocated.
    const publicDetail = await creatorB.context.request.get(f.apiBase + `/api/v1/marketplace/listings/${demand.id}`);
    expect(publicDetail.status()).toBe(404);
    // Both confirmed candidates see 已确认 on their real pages; the revoked first invitation
    // keeps its preserved history as 已撤销 with no confirm action.
    for (const [account, workspaceId, coopId] of [[creatorA, ca.id, coopAId], [creatorB, cb.id, reinvited.id]] as const) {
      const confirmedPage = await account.context.newPage();
      await confirmedPage.goto(`/app/${workspaceId}/cooperations/${coopId}`);
      await expect(confirmedPage.getByRole('heading', {name: 'U01-01 two-candidate demand', exact: true})).toBeVisible();
      await expect(confirmedPage.locator('.coop-heading .coop-status')).toHaveText('已确认');
      await confirmedPage.close();
    }
    const revokedPage = await creatorB.context.newPage();
    await revokedPage.goto(`/app/${cb.id}/cooperations/${coopBId}`);
    await expect(revokedPage.locator('.coop-heading .coop-status')).toHaveText('已撤销');
    await expect(revokedPage.getByRole('button', {name: '确认报价并立项', exact: true})).toHaveCount(0);
    await revokedPage.close();
    await briefPage.close();
  } finally {
    await f.close();
  }
});

test('U01-02 full zero-delivery termination: final state, read-only archives, re-procurement boundary and untouched sibling order', async ({browser}) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brand = await f.account('U01-02 brand');
    const creatorA = await f.account('U01-02 terminated creator');
    const creatorB = await f.account('U01-02 continuing creator');
    const replacement = await f.account('U01-02 replacement creator');
    const bw = await f.json(brand.context, '/workspaces', 'POST', {name: 'U01-02 brand space', kind: 'client'});
    const ca = await f.json(creatorA.context, '/workspaces', 'POST', {name: 'U01-02 terminated space', kind: 'creator'});
    const cb = await f.json(creatorB.context, '/workspaces', 'POST', {name: 'U01-02 continuing space', kind: 'creator'});
    const cr = await f.json(replacement.context, '/workspaces', 'POST', {name: 'U01-02 replacement space', kind: 'creator'});
    const bp = `/workspaces/${bw.id}`, cap = `/workspaces/${ca.id}`, cbp = `/workspaces/${cb.id}`, crp = `/workspaces/${cr.id}`;
    async function apiError(context: typeof brand.context, method: string, path: string, data: unknown, status: number, code?: string) {
      const response = await context.request.fetch(f.apiBase + `/api/v1${path}`, {method, headers, data});
      expect(response.status(), `${method} ${path}: ${await response.text()}`).toBe(status);
      if (code) expect((await response.json()).error.code).toBe(code);
    }
    async function checked(context: typeof brand.context, path: string, method: string, data: unknown) {
      const response = await context.request.fetch(f.apiBase + `/api/v1${path}`, {method, headers, data});
      expect(response.ok(), `${method} ${path}: ${response.status()} ${await response.text()}`).toBeTruthy();
      return response.json();
    }
    const brandRow = await f.json(brand.context, `${bp}/catalog/brands`, 'POST', {name: 'U01-02 brand'});
    let brief = await f.json(brand.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, title: 'U01-02 shared demand', objective: 'U01-02 termination boundary',
      requirements: 'Three images across two orders', audience: '', channel: 'website', content_type: 'image',
      quantity: 3, due_date: '2028-07-20', budget_minor: 30000,
    });
    brief = await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', {version: brief.version, status: 'ready'});
    let demand = await f.json(brand.context, `${bp}/marketplace/listings`, 'POST', {kind: 'demand', brief_id: brief.id, payload: {
      title: 'U01-02 public demand', description: 'Public demand for termination boundary', content_type: 'image',
      quantity: 3, amount_minor: 30000, delivery_days: 7, revision_limit: 1, due_date: '2028-07-20', options: [], media_ids: [],
    }});
    demand = await f.json(brand.context, `${bp}/marketplace/listings/${demand.id}/publish`, 'POST', {version: demand.version, rights_confirmed: true});

    // Two orders on one demand: A takes 2 (later terminated with zero delivery), B takes 1 (continues).
    async function applyInviteQuoteRespond(creator: typeof creatorA, cp: string, quantity: number, amount: number) {
      const application = await f.json(creator.context, `${cp}/marketplace/applications`, 'POST', {
        listing_id: demand.id, listing_version: demand.published_version, message: `U01-02 application ${quantity}`, quantity,
      });
      const briefNow = await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`);
      const invited = await f.json(brand.context, `${bp}/marketplace/applications/${application.id}/invite`, 'POST', {
        version: application.version, brief_version: briefNow.version,
      });
      let coop = await f.json(creator.context, `${cp}/cooperations/${invited.cooperation_id}`);
      coop = await f.json(creator.context, `${cp}/cooperations/${coop.id}/respond`, 'POST', {version: coop.version, decision: 'accepted'});
      coop = await f.json(creator.context, `${cp}/cooperations/${coop.id}/quotes`, 'POST', {
        version: coop.version, quantity, amount_minor: amount, due_date: '2028-07-18',
        scope: `U01-02 scope ${quantity}`, revision_limit: 1, notes: '',
      });
      const quote = coop.quotes[0];
      coop = await f.json(creator.context, `${cp}/cooperations/${coop.id}/quotes/${quote.id}/submit`, 'POST', {version: coop.version});
      return {coop, quote: coop.quotes[0]};
    }
    async function confirmQuote(candidate: {coop: {id: string}; quote: {id: string}}) {
      // Re-read both versions right before the write, like the real detail page does.
      const briefNow = await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`);
      const coopNow = await f.json(brand.context, `${bp}/cooperations/${candidate.coop.id}`);
      const quoteNow = coopNow.quotes.find((row: {id: string}) => row.id === candidate.quote.id);
      return checked(brand.context, `${bp}/cooperations/${candidate.coop.id}/quotes/${candidate.quote.id}/confirm`, 'POST', {
        version: coopNow.version, brief_version: briefNow.version, quote_version: quoteNow.version,
      });
    }
    const a = await applyInviteQuoteRespond(creatorA, cap, 2, 20000);
    const confirmedA = await confirmQuote(a);
    // Confirming A bumps the brief version (partial conversion keeps it ready); B is invited against the new version.
    const b = await applyInviteQuoteRespond(creatorB, cbp, 1, 10000);
    const confirmedB = await confirmQuote(b);
    const projectA = confirmedA.project_id as string, projectB = confirmedB.project_id as string;
    expect(projectA).toBeTruthy();
    expect(projectB).toBeTruthy();
    const ppA = `${cap}/production/projects/${projectA}`, bpA = `${bp}/brand/projects/${projectA}`;
    const ppB = `${cbp}/production/projects/${projectB}`, bpB = `${bp}/brand/projects/${projectB}`;
    // The demand is fully allocated: its public detail and list entry disappear.
    expect((await creatorA.context.request.get(f.apiBase + `/api/v1/marketplace/listings/${demand.id}`)).status()).toBe(404);
    const publicList = await replacement.context.request.get(f.apiBase + `/api/v1/marketplace/listings?kind=demand&workspace_id=${bw.id}`);
    expect((await publicList.json()).total).toBe(0);

    // A arranges a real task but never delivers: zero accepted quantity on both sides.
    const detailA = await f.json(creatorA.context, ppA);
    const taskA = await f.json(creatorA.context, `${ppA}/tasks`, 'POST', {
      project_version: detailA.version, title: 'U01-02 terminated task', specification: 'Never delivered',
      assignee_id: creatorA.user.id, due_date: '2028-07-18', deliverable_id: detailA.deliverables[0].id,
    });
    expect((await f.json(creatorA.context, ppA)).deliverables[0].accepted_quantity).toBe(0);
    expect((await f.json(brand.context, bpA)).deliverables[0].accepted_quantity).toBe(0);

    // Bilateral termination on real pages: brand proposes and signs, creator signs; zero delivery releases everything.
    const brandCoopPage = await brand.context.newPage();
    await brandCoopPage.goto(`/app/${bw.id}/cooperations/${confirmedA.id}`);
    const terminationSection = brandCoopPage.getByRole('region', {name: '合作终止', exact: true});
    await terminationSection.getByLabel('终止原因', {exact: true}).fill('U01-02 双边终止：零交付全部释放');
    const proposeReply = brandCoopPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${confirmedA.id}/termination`));
    await terminationSection.getByRole('button', {name: '提出终止合作', exact: true}).click();
    await brandCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认提出', exact: true}).click();
    expect((await proposeReply).status()).toBe(201);
    await expect(terminationSection.getByText('待双方确认终止', {exact: true})).toBeVisible();
    const brandSignReply = brandCoopPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${confirmedA.id}/termination/confirm`));
    await terminationSection.getByRole('button', {name: '确认本方终止', exact: true}).click();
    await brandCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认终止', exact: true}).click();
    expect((await brandSignReply).ok()).toBeTruthy();
    await expect(terminationSection.getByRole('button', {name: '确认本方终止', exact: true})).toHaveCount(0);
    const creatorCoopPage = await creatorA.context.newPage();
    await creatorCoopPage.goto(`/app/${ca.id}/cooperations/${confirmedA.id}`);
    const creatorTermination = creatorCoopPage.getByRole('region', {name: '合作终止', exact: true});
    const creatorSignReply = creatorCoopPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${confirmedA.id}/termination/confirm`));
    const creatorSignRequest = creatorCoopPage.waitForRequest(r => r.method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${confirmedA.id}/termination/confirm`));
    await creatorTermination.getByRole('button', {name: '确认本方终止', exact: true}).click();
    await creatorCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认终止', exact: true}).click();
    expect((await creatorSignReply).ok()).toBeTruthy();
    await expect(creatorTermination.getByText('已双边确认终止', {exact: true})).toBeVisible();
    await expect(creatorTermination).toContainText('保留已验收数量');
    await expect(creatorTermination.locator('dd', {hasText: /^0$/}).first()).toBeVisible();
    await expect(creatorTermination).toContainText('释放未履行分配');
    await expect(creatorTermination.locator('dd', {hasText: /^2$/}).first()).toBeVisible();
    const finalRecord = (await f.json(brand.context, `${bp}/cooperations/${confirmedA.id}/termination`)).record;
    expect(finalRecord.status).toBe('terminated');
    expect([finalRecord.retained_quantity, finalRecord.released_quantity]).toEqual([0, 2]);

    // Same-payload signature replay is idempotent; a NEW termination proposal is refused.
    const signedVersion = (await creatorSignRequest).postDataJSON().version as number;
    const replayResponse = await creatorA.context.request.fetch(f.apiBase + `/api/v1${cap}/cooperations/${confirmedA.id}/termination/confirm`, {
      method: 'POST', headers, data: {version: signedVersion},
    });
    expect(replayResponse.status()).toBe(200);
    expect((await replayResponse.json()).status).toBe('terminated');
    await apiError(brand.context, 'POST', `${bp}/cooperations/${confirmedA.id}/termination`, {
      base_terms_version: (await f.json(brand.context, `${bp}/cooperations/${confirmedA.id}/termination`)).terms_version, reason: '再次终止',
    }, 409, 'termination_exists');

    // The terminated production project is read-only on the real creator page; history stays visible.
    const productionPage = await creatorA.context.newPage();
    await productionPage.goto(`/app/${ca.id}/projects/${projectA}`);
    await expect(productionPage.getByText('合作已终止，制作区只读', {exact: true})).toBeVisible();
    await expect(productionPage.getByRole('button', {name: '新建制作任务', exact: true})).toHaveCount(0);
    await expect(productionPage.getByRole('button', {name: '确认本方收尾', exact: true})).toHaveCount(0);
    await expect(productionPage.locator('.production-task-row', {hasText: 'U01-02 terminated task'})).toBeVisible();
    await productionPage.locator('.production-task-row', {hasText: 'U01-02 terminated task'}).click();
    await expect(productionPage.getByRole('button', {name: '保存草稿', exact: true})).toHaveCount(0);
    await expect(productionPage.getByRole('button', {name: '正式提交', exact: true})).toHaveCount(0);
    const readOnlyDetail = await f.json(creatorA.context, ppA);
    expect(readOnlyDetail.read_only).toBe(true);
    expect(readOnlyDetail.termination_status).toBe('terminated');
    expect(readOnlyDetail.tasks[0].id).toBe(taskA.id);
    // Backend refuses every production write and the brand archive with real 409s.
    await apiError(creatorA.context, 'POST', `${ppA}/tasks`, {
      project_version: readOnlyDetail.version, title: 'U01-02 late task', specification: 'Refused',
      assignee_id: creatorA.user.id, due_date: '2028-07-18', deliverable_id: readOnlyDetail.deliverables[0].id,
    }, 409, 'cooperation_terminated');
    await apiError(creatorA.context, 'POST', `${ppA}/tasks/${taskA.id}/draft`, {version: readOnlyDetail.tasks[0].version, note: 'late draft', declared_quantity: 1, media_ids: []}, 409, 'cooperation_terminated');
    await apiError(creatorA.context, 'POST', `${ppA}/complete`, {version: readOnlyDetail.version}, 409, 'cooperation_terminated');
    await apiError(brand.context, 'POST', `${bpA}/archive`, {version: (await f.json(brand.context, bpA)).version}, 409, 'cooperation_terminated');
    // Creative planning is locked on read and refuses draft writes.
    const creative = await f.json(creatorA.context, `${ppA}/creative`);
    expect(creative.locked).toBe(true);
    expect([creative.can_edit, creative.can_submit, creative.can_review, creative.can_link]).toEqual([false, false, false, false]);
    // Creative planning locks through its own guard (locked() treats terminated as read-only).
    await apiError(creatorA.context, 'POST', `${ppA}/creative/draft`, {
      version: creative.version, project_version: creative.project_version, source_version: creative.source_version,
      content: {title: 'U01-02 late creative', concept: 'Refused after termination', sections: [], shots: []},
    }, 409, 'project_locked');
    // The brand project page shows the terminated read-only banner and no archive action.
    const brandProjectPage = await brand.context.newPage();
    await brandProjectPage.goto(`/app/${bw.id}/projects/${projectA}`);
    await expect(brandProjectPage.getByText('合作已由双方确认终止，历史记录保留，当前项目只读。费用请在本方台账继续核对。', {exact: true})).toBeVisible();
    await expect(brandProjectPage.getByRole('button', {name: '归档项目', exact: true})).toBeDisabled();

    // Re-procurement: the released quantity reopens the SAME public demand for a replacement creator.
    const reopened = await replacement.context.request.get(f.apiBase + `/api/v1/marketplace/listings/${demand.id}`);
    expect(reopened.status()).toBe(200);
    expect((await reopened.json()).available_quantity).toBe(2);
    const reopenedList = await replacement.context.request.get(f.apiBase + `/api/v1/marketplace/listings?kind=demand&workspace_id=${bw.id}`);
    expect((await reopenedList.json()).total).toBe(1);
    // The brief itself stays converted (termination never rolls its status back); the released
    // clause is what reopens the public demand. Capacity is recomputed from retained quantity.
    const briefAfter = await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`);
    expect(briefAfter.status).toBe('converted');
    expect(briefAfter.unallocated_quantity).toBe(2);
    const terminatedPartner = (await f.json(brand.context, `${bp}/brand/projects/${projectA}`)).partner_id;
    const partnerB = (await f.json(brand.context, `${bp}/brand/projects/${projectB}`)).partner_id;
    // Boundary: the brief gate accepts a converted brief with released capacity, but the terminated
    // and continuing cooperations stay CONFIRMED (termination never rolls their status back), so a
    // direct re-invite of either order holder is refused with cooperation_exists and creates nothing.
    // Fresh applicants are the supported re-entry (backend package-f precedent).
    await apiError(brand.context, 'POST', `${bp}/cooperations`, {
      brief_id: brief.id, partner_id: terminatedPartner, creator_workspace_id: ca.id,
      brief_version: briefAfter.version, share_product_facts: false, shared_media_ids: [],
    }, 409, 'cooperation_exists');
    await apiError(brand.context, 'POST', `${bp}/cooperations`, {
      brief_id: brief.id, partner_id: partnerB, creator_workspace_id: cb.id,
      brief_version: briefAfter.version, share_product_facts: false, shared_media_ids: [],
    }, 409, 'cooperation_exists');
    expect((await f.json(brand.context, `${bp}/cooperations`)).total).toBe(2);
    expect((await f.json(brand.context, `${bp}/brand/projects`)).total).toBe(2);
    // The demand reopens at its ORIGINAL published version (termination never bumps demand_version),
    // so fresh applications reference the same public version (backend package-f precedent).
    expect((await reopened.json()).version).toBe(demand.published_version);
    // A fresh replacement creator applies on the real public page for exactly the released quantity.
    const replacementPage = await replacement.context.newPage();
    await replacementPage.goto(`/app/${cr.id}/marketplace?apply=${demand.id}&revision=${demand.published_version}`);
    await expect(replacementPage.getByText('可承接 2 张', {exact: false}).first()).toBeVisible();
    await replacementPage.getByLabel('申请数量').fill('2');
    await replacementPage.getByLabel('申请说明').fill('U01-02 replacement application');
    const replacementApply = replacementPage.waitForResponse(r => r.url().endsWith('/marketplace/applications') && r.request().method() === 'POST');
    await replacementPage.getByRole('button', {name: '核对申请', exact: true}).click();
    await replacementPage.getByRole('alertdialog').getByRole('button', {name: '确认提交申请'}).click();
    expect((await replacementApply).status()).toBe(201);
    await replacementPage.close();
    const replacementApp = (await f.json(replacement.context, `${crp}/marketplace/applications`)).items[0];
    const replacementInvite = await f.json(brand.context, `${bp}/marketplace/applications/${replacementApp.id}/invite`, 'POST', {
      version: replacementApp.version, brief_version: briefAfter.version,
    });
    let replacementCoop = await f.json(replacement.context, `${crp}/cooperations/${replacementInvite.cooperation_id}`);
    expect(replacementCoop.status).toBe('pending');
    replacementCoop = await f.json(replacement.context, `${crp}/cooperations/${replacementInvite.cooperation_id}/respond`, 'POST', {version: replacementCoop.version, decision: 'accepted'});
    replacementCoop = await f.json(replacement.context, `${crp}/cooperations/${replacementInvite.cooperation_id}/quotes`, 'POST', {
      version: replacementCoop.version, quantity: 2, amount_minor: 20000, due_date: '2028-07-18',
      scope: 'U01-02 replacement scope', revision_limit: 1, notes: '',
    });
    const replacementQuote = replacementCoop.quotes[0];
    replacementCoop = await f.json(replacement.context, `${crp}/cooperations/${replacementInvite.cooperation_id}/quotes/${replacementQuote.id}/submit`, 'POST', {version: replacementCoop.version});
    // Re-read the submitted quote version and the brief right before confirming, like the real page.
    const replacementQuoteNow = replacementCoop.quotes.find((row: {id: string}) => row.id === replacementQuote.id);
    const replacementConfirmed = await checked(brand.context, `${bp}/cooperations/${replacementInvite.cooperation_id}/quotes/${replacementQuote.id}/confirm`, 'POST', {
      version: replacementCoop.version, brief_version: (await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`)).version, quote_version: replacementQuoteNow.version,
    });
    expect(replacementConfirmed.project_id).toBeTruthy();
    expect(replacementConfirmed.project_id).not.toBe(projectA);
    // The demand closes again at full allocation; the brief converts.
    expect((await replacement.context.request.get(f.apiBase + `/api/v1/marketplace/listings/${demand.id}`)).status()).toBe(404);
    expect((await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`)).status).toBe('converted');

    // The sibling order B is untouched throughout: still active, writable and un-terminated.
    const siblingDetail = await f.json(creatorB.context, ppB);
    expect(siblingDetail.read_only).toBe(false);
    expect(siblingDetail.termination_status).toBeNull();
    expect(siblingDetail.status).toBe('active');
    expect((await f.json(brand.context, `${bp}/cooperations/${confirmedB.id}/termination`)).record).toBeNull();
    const siblingTask = await f.json(creatorB.context, `${ppB}/tasks`, 'POST', {
      project_version: siblingDetail.version, title: 'U01-02 continuing task', specification: 'Sibling continues',
      assignee_id: creatorB.user.id, due_date: '2028-07-18', deliverable_id: siblingDetail.deliverables[0].id,
    });
    expect(siblingTask.id).toBeTruthy();
    const siblingPage = await creatorB.context.newPage();
    await siblingPage.goto(`/app/${cb.id}/projects/${projectB}`);
    await expect(siblingPage.getByText('制作进行中', {exact: true})).toBeVisible();
    await expect(siblingPage.getByRole('button', {name: '新建制作任务', exact: true})).toBeVisible();
    await siblingPage.close();
    await productionPage.close();
    await brandProjectPage.close();
    await brandCoopPage.close();
    await creatorCoopPage.close();
  } finally {
    await f.close();
  }
});

test('U01-03/05 same-chain failure branches: catalog sources, plan writes, brief-cancel, service options and application boundaries', async ({browser}) => {
  test.setTimeout(240000);
  const f = await platformFixture(browser);
  try {
    const brand = await f.account('U01F brand');
    const creatorA = await f.account('U01F creator A');
    const creatorB = await f.account('U01F creator B');
    const bw = await f.json(brand.context, '/workspaces', 'POST', {name: 'U01F brand space', kind: 'client'});
    const ca = await f.json(creatorA.context, '/workspaces', 'POST', {name: 'U01F creator A space', kind: 'creator'});
    const cb = await f.json(creatorB.context, '/workspaces', 'POST', {name: 'U01F creator B space', kind: 'creator'});
    const bp = `/workspaces/${bw.id}`, cap = `/workspaces/${ca.id}`, cbp = `/workspaces/${cb.id}`;
    async function apiError(context: typeof brand.context, method: string, path: string, data: unknown, status: number, code?: string) {
      const response = await context.request.fetch(f.apiBase + `/api/v1${path}`, {method, headers, data});
      expect(response.status(), `${method} ${path}: ${await response.text()}`).toBe(status);
      if (code) expect((await response.json()).error.code).toBe(code);
    }
    const viewer = await (async () => {
      const person = await f.account('U01F brand viewer');
      const issued = await f.json(brand.context, `${bp}/invitations`, 'POST', {email: person.email, role: 'viewer'});
      await f.json(person.context, '/invitations/accept', 'POST', {token: issued.token});
      return person;
    })();

    const brandRow = await f.json(brand.context, `${bp}/catalog/brands`, 'POST', {name: 'U01F brand'});
    const productA = await f.json(brand.context, `${bp}/catalog/products`, 'POST', {brand_id: brandRow.id, name: 'U01F product A', description: 'First product'});
    const productB = await f.json(brand.context, `${bp}/catalog/products`, 'POST', {brand_id: brandRow.id, name: 'U01F product B', description: 'Second product'});
    const skuA = await f.json(brand.context, `${bp}/catalog/products/${productA.id}/skus`, 'POST', {code: 'U01F-A', name: 'A 款', parameters: []});
    const skuB = await f.json(brand.context, `${bp}/catalog/products/${productB.id}/skus`, 'POST', {code: 'U01F-B', name: 'B 款', parameters: []});
    let plan = await f.json(brand.context, `${bp}/content-plans`, 'POST', {name: 'U01F plan', brand_id: brandRow.id, start_date: '2028-07-01', end_date: '2028-07-31'});
    const itemBody = {
      title: 'U01F source item', product_id: productA.id, sku_id: skuA.id, channel: 'website', content_type: 'image',
      quantity: 2, specification: 'U01F specification', purpose: 'U01F purpose', due_date: '2028-07-20', reference_media_ids: [],
    };

    // U01-03 (跨商品 SKU / 无商品 SKU): both fail without creating an item.
    await apiError(brand.context, 'POST', `${bp}/content-plans/${plan.id}/items`, {...itemBody, product_id: productB.id}, 404, 'sku_not_found');
    await apiError(brand.context, 'POST', `${bp}/content-plans/${plan.id}/items`, {...itemBody, product_id: null}, 422, 'invalid_input');
    expect((await f.json(brand.context, `${bp}/content-plans/${plan.id}/items`)).items).toHaveLength(0);
    const item = await f.json(brand.context, `${bp}/content-plans/${plan.id}/items`, 'POST', itemBody);

    // U01-03 (被引用删除): deleting a referenced SKU on the real catalog page keeps the dialog open with the mapped error.
    const catalogPage = await brand.context.newPage();
    await catalogPage.goto(`/app/${bw.id}/catalog`);
    await catalogPage.getByRole('button', {name: '查看 U01F product A', exact: true}).click();
    await catalogPage.getByRole('tab', {name: 'SKU 与参数', exact: true}).click();
    await catalogPage.getByRole('button', {name: '删除 SKU U01F-A', exact: true}).click();
    const deleteSkuDialog = catalogPage.getByRole('dialog', {name: '删除规格？', exact: true});
    const deleteSkuReply = catalogPage.waitForResponse(r => r.request().method() === 'DELETE' && new URL(r.url()).pathname.endsWith(`/skus/${skuA.id}`));
    await deleteSkuDialog.getByRole('button', {name: '确认删除', exact: true}).click();
    expect((await deleteSkuReply).status()).toBe(409);
    await expect(deleteSkuDialog.locator('.feedback.error')).toContainText('此规格仍有关联图片或被内容计划引用');
    await deleteSkuDialog.getByRole('button', {name: '取消', exact: true}).click();
    await expect(deleteSkuDialog).toHaveCount(0);
    expect((await f.json(brand.context, `${bp}/catalog/products/${productA.id}/skus`)).items.some((row: {id: string}) => row.id === skuA.id)).toBe(true);
    await catalogPage.getByRole('button', {name: '关闭商品详情', exact: true}).click();
    await catalogPage.close();
    await apiError(brand.context, 'DELETE', `${bp}/catalog/products/${productA.id}/skus/${skuA.id}`, undefined, 409, 'sku_in_use');

    // U01-03 (旧版本提交 / 无权写入): a stale item version conflicts; a viewer cannot write items or briefs.
    const bumpedItem = await f.json(brand.context, `${bp}/content-plans/${plan.id}/items/${item.id}`, 'PATCH', {version: item.version, purpose: 'U01F purpose revised'});
    await apiError(brand.context, 'PATCH', `${bp}/content-plans/${plan.id}/items/${item.id}`, {version: item.version, purpose: 'stale write'}, 409, 'version_conflict');
    await apiError(viewer.context, 'PATCH', `${bp}/content-plans/${plan.id}/items/${item.id}`, {version: bumpedItem.version, purpose: 'viewer write'}, 403, 'forbidden');
    await apiError(viewer.context, 'POST', `${bp}/content-plans/${plan.id}/items`, {...itemBody, title: 'U01F viewer item'}, 403, 'forbidden');

    // U01-03 (取消创建简报确认不写入): cancelling the real dialog writes nothing; confirming creates exactly one brief.
    plan = await f.json(brand.context, `${bp}/content-plans/${plan.id}`);
    plan = await f.json(brand.context, `${bp}/content-plans/${plan.id}`, 'PATCH', {version: plan.version, status: 'active'});
    const planPage = await brand.context.newPage();
    await planPage.goto(`/app/${bw.id}/plans`);
    await planPage.getByRole('button', {name: '打开计划 U01F plan', exact: true}).click();
    await planPage.getByRole('button', {name: '创建需求简报 U01F source item', exact: true}).click();
    const briefDialog = planPage.getByRole('dialog', {name: '创建需求简报？', exact: true});
    await briefDialog.getByRole('button', {name: '取消', exact: true}).click();
    await expect(briefDialog).toHaveCount(0);
    expect((await f.json(brand.context, `${bp}/brand/briefs`)).total).toBe(0);
    await planPage.getByRole('button', {name: '创建需求简报 U01F source item', exact: true}).click();
    await planPage.getByRole('dialog', {name: '创建需求简报？', exact: true}).getByRole('button', {name: '确认创建并打开', exact: true}).click();
    await expect(planPage).toHaveURL(/\/briefs\/[0-9a-f-]+$/);
    const briefsAfterCreate = await f.json(brand.context, `${bp}/brand/briefs`);
    expect(briefsAfterCreate.total).toBe(1);
    const brief = briefsAfterCreate.items[0];
    await planPage.close();
    // The linked item's demand definition is frozen; only its status may change.
    await apiError(brand.context, 'PATCH', `${bp}/content-plans/${plan.id}/items/${item.id}`, {version: bumpedItem.version, quantity: 3}, 409, 'plan_item_brief_linked');
    // A ready brief requires objective and requirements: the item purpose/specification are copied, so mark ready then edit.
    let readyBrief = await f.json(brand.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', {version: brief.version, status: 'ready'});

    // U01-05 (服务可选项 / 旧选项): a service with a real option; consultation replay is idempotent,
    // a changed payload under the same request id conflicts, and an unknown option key is invalid.
    const servicePayload = {
      title: 'U01F option service', description: 'U01F service description', content_type: 'image', quantity: 1,
      amount_minor: 9000, delivery_days: 5, revision_limit: 1, due_date: null,
      options: [{key: 'detail', label: '追加细节图', amount_minor: 3000}], media_ids: [],
    };
    let service = await f.json(creatorA.context, `${cap}/marketplace/listings`, 'POST', {kind: 'service', payload: servicePayload});
    service = await f.json(creatorA.context, `${cap}/marketplace/listings/${service.id}/publish`, 'POST', {version: service.version, rights_confirmed: true});
    const consultBody = {
      service_id: service.id, service_version: service.published_version, brand_id: brandRow.id,
      title: 'U01F option demand', requirements: 'U01F option requirements', due_date: '2028-07-20',
      option_keys: ['detail'], request_id: crypto.randomUUID(),
    };
    const consultation = await f.json(brand.context, `${bp}/marketplace/consultations`, 'POST', consultBody);
    expect(consultation.reference_amount_minor).toBe(12000);
    const replayedConsultation = await f.json(brand.context, `${bp}/marketplace/consultations`, 'POST', consultBody);
    expect(replayedConsultation.id).toBe(consultation.id);
    expect((await f.json(brand.context, `${bp}/marketplace/consultations`)).total).toBe(1);
    await apiError(brand.context, 'POST', `${bp}/marketplace/consultations`, {...consultBody, requirements: 'changed requirements'}, 409, 'marketplace_request_conflict');
    await apiError(brand.context, 'POST', `${bp}/marketplace/consultations`, {...consultBody, request_id: crypto.randomUUID(), option_keys: ['ghost']}, 422, 'invalid_input');
    // A consultation created against the old published version cannot be created again after re-publish.
    const republished = await f.json(creatorA.context, `${cap}/marketplace/listings/${service.id}/publish`, 'POST', {version: service.version, rights_confirmed: true});
    expect(republished.published_version).toBeGreaterThan(service.published_version);
    await apiError(brand.context, 'POST', `${bp}/marketplace/consultations`, {...consultBody, request_id: crypto.randomUUID()}, 409, 'marketplace_version_conflict');
    // The original consultation keeps its old-version agreement but cannot invite against the new published version.
    let consultBrief = await f.json(brand.context, `${bp}/brand/briefs/${consultation.brief_id}`);
    consultBrief = await f.json(brand.context, `${bp}/brand/briefs/${consultBrief.id}`, 'PATCH', {version: consultBrief.version, status: 'ready'});
    await apiError(brand.context, 'POST', `${bp}/marketplace/consultations/${consultation.id}/invite`, {version: consultation.version, brief_version: consultBrief.version}, 409, 'marketplace_version_conflict');
    expect((await f.json(brand.context, `${bp}/marketplace/consultations/${consultation.id}`)).cooperation_id).toBeNull();
    // A fresh consultation on the current version invites normally with the selected option carried into the shared brief.
    const freshConsultation = await f.json(brand.context, `${bp}/marketplace/consultations`, 'POST', {...consultBody, request_id: crypto.randomUUID(), service_version: republished.published_version, title: 'U01F fresh option demand'});
    let freshBrief = await f.json(brand.context, `${bp}/brand/briefs/${freshConsultation.brief_id}`);
    freshBrief = await f.json(brand.context, `${bp}/brand/briefs/${freshBrief.id}`, 'PATCH', {version: freshBrief.version, status: 'ready'});
    const freshInvited = await f.json(brand.context, `${bp}/marketplace/consultations/${freshConsultation.id}/invite`, 'POST', {version: freshConsultation.version, brief_version: freshBrief.version});
    const freshCoop = await f.json(creatorA.context, `${cap}/cooperations/${freshInvited.cooperation_id}`);
    expect(freshCoop.shared_brief.service_source.selected_options).toEqual([{key: 'detail', title: '追加细节图', amount_minor: 3000}]);
    // Re-inviting the same consultation is idempotent, never a second cooperation.
    const replayedInvite = await f.json(brand.context, `${bp}/marketplace/consultations/${freshConsultation.id}/invite`, 'POST', {version: freshConsultation.version, brief_version: freshBrief.version});
    expect(replayedInvite.cooperation_id).toBe(freshInvited.cooperation_id);

    // U01-05 (重复/失效申请): replay is idempotent, a changed application conflicts, a stale published version conflicts.
    let demandBrief = await f.json(brand.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, title: 'U01F application demand', objective: 'U01F applications', requirements: 'U01F demand requirements',
      audience: '', channel: 'website', content_type: 'image', quantity: 2, due_date: '2028-07-25', budget_minor: 20000,
    });
    demandBrief = await f.json(brand.context, `${bp}/brand/briefs/${demandBrief.id}`, 'PATCH', {version: demandBrief.version, status: 'ready'});
    let demand = await f.json(brand.context, `${bp}/marketplace/listings`, 'POST', {kind: 'demand', brief_id: demandBrief.id, payload: {
      title: 'U01F public demand', description: 'U01F public demand description', content_type: 'image', quantity: 2,
      amount_minor: 10000, delivery_days: 7, revision_limit: 1, due_date: '2028-07-25', options: [], media_ids: [],
    }});
    demand = await f.json(brand.context, `${bp}/marketplace/listings/${demand.id}/publish`, 'POST', {version: demand.version, rights_confirmed: true});
    const applicationBody = {listing_id: demand.id, listing_version: demand.published_version, message: 'U01F creator A application', quantity: 1};
    const application = await f.json(creatorA.context, `${cap}/marketplace/applications`, 'POST', applicationBody);
    const replayedApplication = await f.json(creatorA.context, `${cap}/marketplace/applications`, 'POST', applicationBody);
    expect(replayedApplication.id).toBe(application.id);
    expect((await f.json(creatorA.context, `${cap}/marketplace/applications`)).total).toBe(1);
    await apiError(creatorA.context, 'POST', `${cap}/marketplace/applications`, {...applicationBody, message: 'changed message'}, 409, 'marketplace_application_exists');
    await apiError(creatorB.context, 'POST', `${cbp}/marketplace/applications`, {...applicationBody, listing_version: demand.published_version - 1, message: 'U01F stale version'}, 409, 'marketplace_version_conflict');
    await apiError(creatorB.context, 'POST', `${cbp}/marketplace/applications`, {...applicationBody, message: 'U01F over quantity', quantity: 3}, 409, 'marketplace_unavailable');

    // U01-05 (跨申请人访问/撤回): the other creator can neither see nor withdraw this application; the brand side cannot withdraw either.
    expect((await f.json(creatorB.context, `${cbp}/marketplace/applications`)).items.some((row: {id: string}) => row.id === application.id)).toBe(false);
    await apiError(creatorB.context, 'POST', `${cbp}/marketplace/applications/${application.id}/withdraw`, {version: application.version}, 404, 'marketplace_not_found');
    await apiError(brand.context, 'POST', `${bp}/marketplace/applications/${application.id}/withdraw`, {version: application.version}, 403, 'forbidden');
    // The real owner withdraws on the real page; a stale-version retry then conflicts and a second withdraw is unavailable.
    const withdrawPage = await creatorA.context.newPage();
    await withdrawPage.goto(`/app/${ca.id}/marketplace?tab=applications`);
    await withdrawPage.getByRole('button', {name: '撤回申请', exact: true}).click();
    const withdrawDialog = withdrawPage.getByRole('alertdialog');
    const withdrawReply = withdrawPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/marketplace/applications/${application.id}/withdraw`));
    await withdrawDialog.getByRole('button', {name: '确认撤回申请', exact: true}).click();
    expect((await withdrawReply).ok()).toBeTruthy();
    await expect(withdrawPage.getByRole('alertdialog')).toHaveCount(0);
    await expect(withdrawPage.getByRole('button', {name: '撤回申请', exact: true})).toHaveCount(0);
    await withdrawPage.close();
    const withdrawn = (await f.json(creatorA.context, `${cap}/marketplace/applications`)).items.find((row: {id: string}) => row.id === application.id);
    expect(withdrawn.status).toBe('withdrawn');
    await apiError(creatorA.context, 'POST', `${cap}/marketplace/applications/${application.id}/withdraw`, {version: withdrawn.version}, 409, 'marketplace_unavailable');
    await apiError(creatorA.context, 'POST', `${cap}/marketplace/applications/${application.id}/withdraw`, {version: application.version}, 409, 'marketplace_version_conflict');
    // A withdrawn application blocks the brand invitation: the stale invite is refused and no cooperation exists.
    await apiError(brand.context, 'POST', `${bp}/marketplace/applications/${application.id}/invite`, {version: withdrawn.version, brief_version: demandBrief.version}, 409, 'marketplace_unavailable');
    expect((await f.json(brand.context, `${bp}/marketplace/listings/${demand.id}/applications`)).items.find((row: {id: string}) => row.id === application.id).cooperation_id).toBeNull();
    expect((await f.json(brand.context, `${bp}/brand/projects`)).total).toBe(0);
    expect(readyBrief.id).toBe(brief.id);
  } finally {
    await f.close();
  }
});
