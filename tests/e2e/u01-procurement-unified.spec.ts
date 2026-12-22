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
    await brandMarketPage.goto(`/app/${bw.id}/marketplace`);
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
