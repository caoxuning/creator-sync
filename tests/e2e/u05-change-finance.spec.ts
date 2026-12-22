import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

test('U05 bilateral change and private ledgers: confirm, budget, partial settlement, receipt, change source and CSV', async ({browser}) => {
  test.setTimeout(180000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('U05 brand owner');
    const creatorOwner = await f.account('U05 creator owner');
    const bw = await f.json(brandOwner.context, '/workspaces', 'POST', {name: 'U05 brand workspace', kind: 'client'});
    const cw = await f.json(creatorOwner.context, '/workspaces', 'POST', {name: 'U05 creator workspace', kind: 'creator'});
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    async function invite(owner: typeof brandOwner, workspacePath: string, role: 'admin' | 'member' | 'viewer', name: string) {
      const person = await f.account(name);
      const issued = await f.json(owner.context, `${workspacePath}/invitations`, 'POST', {email: person.email, role});
      await f.json(person.context, '/invitations/accept', 'POST', {token: issued.token});
      return person;
    }
    async function expectError(context: typeof brandOwner.context, method: string, path: string, data: unknown, status: number, code: string) {
      const response = await context.request.fetch(f.apiBase + `/api/v1${path}`, {method, headers, data});
      expect(response.status(), `${method} ${path}`).toBe(status);
      expect((await response.json()).error.code).toBe(code);
    }
    const brandMember = await invite(brandOwner, bp, 'member', 'U05 brand member');
    const creatorMember = await invite(creatorOwner, cp, 'member', 'U05 creator member');
    const brandAdmin = await invite(brandOwner, bp, 'admin', 'U05 brand admin');
    const brandViewer = await invite(brandOwner, bp, 'viewer', 'U05 brand viewer');
    const creatorAdmin = await invite(creatorOwner, cp, 'admin', 'U05 creator admin');
    const creatorViewer = await invite(creatorOwner, cp, 'viewer', 'U05 creator viewer');

    const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', {name: 'U05 brand'});
    const partner = await f.json(brandOwner.context, `${bp}/brand/partners`, 'POST', {name: 'U05 studio', kind: 'team', specialty: '', contact: '', notes: ''});
    let brief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, title: 'U05 change brief', objective: 'U05 change and finance', requirements: 'Initial U05 scope',
      audience: '', channel: 'website', content_type: 'image', quantity: 2, due_date: '2028-01-20', budget_minor: 20000,
    });
    brief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', {version: brief.version, status: 'ready'});
    let cooperation = await f.json(brandOwner.context, `${bp}/cooperations`, 'POST', {
      brief_id: brief.id, partner_id: partner.id, creator_workspace_id: cw.id, brief_version: brief.version,
      share_product_facts: false, shared_media_ids: [],
    });
    const cooperationPath = `${cp}/cooperations/${cooperation.id}`;
    const brandCooperationPath = `${bp}/cooperations/${cooperation.id}`;
    cooperation = await f.json(creatorOwner.context, cooperationPath + '/respond', 'POST', {version: cooperation.version, decision: 'accepted'});
    cooperation = await f.json(creatorOwner.context, cooperationPath + '/quotes', 'POST', {
      version: cooperation.version, quantity: 2, amount_minor: 15000, due_date: '2028-01-19',
      scope: 'U05 initial scope', revision_limit: 2, notes: '',
    });
    cooperation = await f.json(creatorOwner.context, cooperationPath + `/quotes/${cooperation.quotes[0].id}/submit`, 'POST', {version: cooperation.version});
    const quote = cooperation.quotes[0];
    cooperation = await f.json(brandOwner.context, `${brandCooperationPath}/quotes/${quote.id}/confirm`, 'POST', {
      version: cooperation.version, brief_version: brief.version, quote_version: quote.version,
    });
    const projectId = cooperation.project_id;
    const creatorProject = `${cp}/production/projects/${projectId}`;
    const brandProjectPath = `${bp}/brand/projects/${projectId}`;
    const brandFinance = `/workspaces/${bw.id}/finance`;
    const creatorFinance = `/workspaces/${cw.id}/finance`;
    const brandFinanceProject = `${brandFinance}/projects/${projectId}`;
    const creatorFinanceProject = `${creatorFinance}/projects/${projectId}`;

    const budgetBody = {version: 0, categories: {outsourcing: 0, production: 100000, licensing: 0, other: 0}, notes: 'U05 private budget'};
    let brandWorkspace = await f.json(brandAdmin.context, brandFinanceProject + '/budget', 'PUT', budgetBody);
    expect(brandWorkspace.budget.version).toBe(1);
    expect(brandWorkspace.summary.budget_minor).toBe(100000);
    const manualEntryBody = {
      request_id: crypto.randomUUID(), kind: 'payable', category: 'production', title: 'U05 manual fee',
      amount_minor: 30000, due_date: '2028-02-01', counterparty: 'U05 studio', notes: '',
    };
    brandWorkspace = await f.json(brandOwner.context, brandFinanceProject + '/entries', 'POST', manualEntryBody);
    let manualEntry = brandWorkspace.entries.find((entry: {title: string}) => entry.title === 'U05 manual fee');
    expect(manualEntry.id).toBeTruthy();
    const settlementBody = {
      request_id: crypto.randomUUID(), entry_version: manualEntry.version, amount_minor: 10000,
      paid_on: '2028-02-03', reference: 'U05-partial', notes: '',
    };
    brandWorkspace = await f.json(brandOwner.context, `${brandFinance}/entries/${manualEntry.id}/settlements`, 'POST', settlementBody);
    manualEntry = brandWorkspace.entries.find((entry: {id: string}) => entry.id === manualEntry.id);
    expect([manualEntry.settled_minor, manualEntry.remaining_minor]).toEqual([10000, 20000]);
    expect(brandWorkspace.summary.paid_minor).toBe(10000);
    const settlementReplay = await f.json(brandOwner.context, `${brandFinance}/entries/${manualEntry.id}/settlements`, 'POST', settlementBody);
    expect(settlementReplay.entries.find((entry: {id: string}) => entry.id === manualEntry.id).settled_minor).toBe(10000);
    await expectError(brandOwner.context, 'POST', `${brandFinance}/entries/${manualEntry.id}/settlements`, {...settlementBody, notes: 'changed'}, 409, 'finance_request_conflict');
    const settlementId = manualEntry.settlements[0].id;
    const receiptUpload = await brandOwner.context.request.post(f.apiBase + `/api/v1${brandFinance}/entries/${manualEntry.id}/settlements/${settlementId}/receipts`, {
      headers,
      multipart: {
        request_id: crypto.randomUUID(), entry_version: String(manualEntry.version), notes: 'U05 receipt',
        file: {name: 'u05-proof.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/forest.jpg')},
      },
    });
    expect(receiptUpload.status()).toBe(201);
    const receiptResult = await receiptUpload.json();
    const receiptContent = await brandOwner.context.request.get(f.apiBase + receiptResult.receipt.content_url, {headers});
    expect(receiptContent.status()).toBe(200);
    expect((await receiptContent.body()).length).toBeGreaterThan(100);
    const voided = await f.json(brandOwner.context, `${brandFinance}/entries/${manualEntry.id}/settlements/${settlementId}/void`, 'POST', {
      entry_version: receiptResult.entry_version, reason: 'U05 void test',
    });
    expect(voided.entries.find((entry: {id: string}) => entry.id === manualEntry.id).remaining_minor).toBe(30000);

    const terms = await f.json(brandOwner.context, `${brandCooperationPath}/changes`);
    let change = await f.json(brandOwner.context, `${brandCooperationPath}/changes`, 'POST', {
      base_terms_version: terms.terms_version, title: 'U05 additional image', reason: 'U05 scope extension',
      scope: 'U05 updated scope plus one image', delta_amount_minor: 5000, new_due_date: '2028-01-22',
      deliverables: [{title: 'U05 additional image', content_type: 'image', required_quantity: 1}],
    });
    expect(change.status).toBe('pending');
    await expectError(brandAdmin.context, 'POST', `${brandCooperationPath}/termination`, {
      base_terms_version: terms.terms_version, reason: 'U05 pending change termination',
    }, 409, 'termination_pending_work');
    let blockedProject = await f.json(brandOwner.context, brandProjectPath);
    expect(blockedProject.archive_blockers).toContain('pending_changes');
    for (const person of [brandMember, brandViewer]) {
      await expectError(person.context, 'POST', `${brandCooperationPath}/changes/${change.id}/confirm`, {version: change.version}, 403, 'forbidden');
    }
    change = await f.json(brandAdmin.context, `${brandCooperationPath}/changes/${change.id}/confirm`, 'POST', {version: change.version});
    expect(change.status).toBe('pending');
    let project = await f.json(brandOwner.context, brandProjectPath);
    expect([project.amount_minor, project.deliverables.length]).toEqual([15000, 1]);
    for (const person of [creatorMember, creatorViewer]) {
      await expectError(person.context, 'POST', `${cooperationPath}/changes/${change.id}/confirm`, {version: change.version}, 403, 'forbidden');
    }
    change = await f.json(creatorAdmin.context, `${cooperationPath}/changes/${change.id}/confirm`, 'POST', {version: change.version});
    expect(change.status).toBe('applied');
    project = await f.json(creatorOwner.context, creatorProject);
    expect([project.amount_minor, project.deliverables.length]).toEqual([20000, 2]);
    expect(project.scope).toBe('U05 updated scope plus one image');
    expect(project.due_date).toBe('2028-01-22');
    blockedProject = await f.json(brandOwner.context, brandProjectPath);
    expect(blockedProject.archive_blockers).not.toContain('pending_changes');

    const changeEntryBody = {
      request_id: crypto.randomUUID(), source_kind: 'bilateral', source_id: change.id, source_version: change.version,
      category: 'other', due_date: '2028-02-01', counterparty: 'U05 studio', notes: '',
    };
    const brandChanged = await f.json(brandOwner.context, brandFinanceProject + '/change-entries', 'POST', changeEntryBody);
    const brandChangeEntry = brandChanged.entries.find((entry: {amount_minor: number; kind: string}) => entry.amount_minor === 5000 && entry.kind === 'payable');
    expect(brandChangeEntry).toBeTruthy();
    const brandReplay = await f.json(brandOwner.context, brandFinanceProject + '/change-entries', 'POST', changeEntryBody);
    expect(brandReplay.entries.filter((entry: {amount_minor: number}) => entry.amount_minor === 5000)).toHaveLength(1);
    await expectError(brandOwner.context, 'POST', brandFinanceProject + '/change-entries', {...changeEntryBody, request_id: crypto.randomUUID()}, 409, 'finance_source_conflict');
    const creatorChanged = await f.json(creatorOwner.context, creatorFinanceProject + '/change-entries', 'POST', {...changeEntryBody, request_id: crypto.randomUUID()});
    const creatorChangeEntry = creatorChanged.entries.find((entry: {amount_minor: number; kind: string}) => entry.amount_minor === 5000 && entry.kind === 'receivable');
    expect(creatorChangeEntry).toBeTruthy();
    const creatorWorkspace = await f.json(creatorOwner.context, creatorFinanceProject);
    expect(creatorWorkspace.entries.some((entry: {id: string}) => entry.id === manualEntry.id)).toBe(false);
    expect((await f.json(brandOwner.context, brandFinanceProject)).entries.some((entry: {id: string}) => entry.id === creatorChangeEntry.id)).toBe(false);
    for (const person of [brandMember, brandViewer]) {
      await expectError(person.context, 'GET', brandFinanceProject, undefined, 403, 'forbidden');
    }
    for (const person of [creatorMember, creatorViewer]) {
      await expectError(person.context, 'GET', creatorFinanceProject, undefined, 403, 'forbidden');
    }
    expect((await f.json(brandAdmin.context, brandFinanceProject)).summary.budget_minor).toBe(100000);
    expect((await f.json(creatorAdmin.context, creatorFinanceProject)).entries.some((entry: {id: string}) => entry.id === creatorChangeEntry.id)).toBe(true);
    const csv = await brandOwner.context.request.get(f.apiBase + `/api/v1${brandFinanceProject}/export`, {headers});
    expect(csv.status()).toBe(200);
    expect(csv.headers()['content-disposition']).toContain('attachment');
    const financePage = await brandAdmin.context.newPage();
    await financePage.goto(`/app/${bw.id}/finance?project_id=${projectId}`);
    await expect(financePage.getByRole('heading', {name: '财务台账', exact: true})).toBeVisible();
    const deniedFinancePage = await brandMember.context.newPage();
    await deniedFinancePage.goto(`/app/${bw.id}/finance?project_id=${projectId}`);
    await expect(deniedFinancePage.getByText('仅本方管理者（所有者、管理员）可访问内部财务台账。', {exact: true})).toBeVisible();

    const creatorTerms = await f.json(creatorMember.context, `${cooperationPath}/changes`);
    let creatorChange = await f.json(creatorMember.context, `${cooperationPath}/changes`, 'POST', {
      base_terms_version: creatorTerms.terms_version, title: 'U05 creator requested change', reason: 'U05 creator requested scope',
      scope: 'U05 creator proposed scope', delta_amount_minor: 1000, new_due_date: '2028-01-23', deliverables: [],
    });
    expect(creatorChange.status).toBe('pending');
    await expectError(brandMember.context, 'POST', `${brandCooperationPath}/changes/${creatorChange.id}/reject`, {
      version: creatorChange.version, comment: 'U05 creator request rejected by member',
    }, 403, 'forbidden');
    creatorChange = await f.json(brandAdmin.context, `${brandCooperationPath}/changes/${creatorChange.id}/reject`, 'POST', {
      version: creatorChange.version, comment: 'U05 creator request rejected',
    });
    expect(creatorChange.status).toBe('rejected');
    expect((await f.json(brandOwner.context, brandProjectPath)).amount_minor).toBe(20000);
    const changePage = await brandAdmin.context.newPage();
    await changePage.goto(`/app/${bw.id}/cooperations/${cooperation.id}/changes`);
    await expect(changePage.getByRole('heading', {name: '合作变更', exact: true})).toBeVisible();
    await expect(changePage.getByRole('heading', {name: 'U05 additional image', exact: true})).toBeVisible();
    await expect(changePage.getByText('已生效', {exact: true})).toBeVisible();
    await expect(changePage.getByRole('heading', {name: 'U05 creator requested change', exact: true})).toBeVisible();
    await expect(changePage.getByText('已拒绝', {exact: true})).toBeVisible();
    await expect(changePage.getByText('拒绝原因：U05 creator request rejected', {exact: true})).toBeVisible();
    await changePage.close();

    const disputeCoop = await f.json(brandOwner.context, brandCooperationPath);
    const disputeInput = {reason: 'U05 private dispute', cooperation_version: disputeCoop.version, request_id: crypto.randomUUID()};
    for (const person of [brandMember, brandViewer]) {
      await expectError(person.context, 'POST', `${brandCooperationPath}/disputes`, disputeInput, 403, 'forbidden');
    }
    for (const person of [creatorMember, creatorViewer]) {
      await expectError(person.context, 'POST', `${cooperationPath}/disputes`, disputeInput, 403, 'forbidden');
    }
    let dispute = await f.json(brandAdmin.context, `${brandCooperationPath}/disputes`, 'POST', disputeInput);
    expect(dispute.status).toBe('open');
    let disputeProject = await f.json(brandOwner.context, brandProjectPath);
    expect(disputeProject.archive_blockers).toContain('pending_disputes');
    dispute = await f.json(creatorAdmin.context, `${cooperationPath}/disputes/${dispute.id}/notes`, 'POST', {
      version: dispute.version, body: 'U05 creator private note',
    });
    expect(dispute.status).toBe('open');
    expect(dispute.entries).toHaveLength(2);
    dispute = await f.json(brandAdmin.context, `${brandCooperationPath}/disputes/${dispute.id}/resolve`, 'POST', {
      version: dispute.version, body: 'U05 dispute resolved',
    });
    expect(dispute.status).toBe('resolved');
    disputeProject = await f.json(brandOwner.context, brandProjectPath);
    expect(disputeProject.archive_blockers).not.toContain('pending_disputes');
    const brandDisputes = await f.json(brandMember.context, `${brandCooperationPath}/disputes`);
    expect(brandDisputes.can_write).toBe(false);
    expect(brandDisputes.items.find((row: {id: string}) => row.id === dispute.id).version).toBe(dispute.version);
    const creatorDisputes = await f.json(creatorMember.context, `${cooperationPath}/disputes`);
    expect(creatorDisputes.can_write).toBe(false);
    expect(creatorDisputes.items.find((row: {id: string}) => row.id === dispute.id).entries).toHaveLength(3);
    const disputePage = await brandOwner.context.newPage();
    await disputePage.goto(`/app/${bw.id}/cooperations/${cooperation.id}`);
    const disputePanel = disputePage.getByRole('region', {name: '履约争议', exact: true});
    await expect(disputePanel).toBeVisible();
    await expect(disputePanel.getByText('已记录解决', {exact: true})).toBeVisible();
    await expect(disputePanel.getByText('U05 creator private note', {exact: true})).toBeVisible();
    await expect(disputePanel.getByText('U05 dispute resolved', {exact: true})).toBeVisible();
    await disputePage.close();
    const terminationInfo = await f.json(brandOwner.context, `${brandCooperationPath}/termination`);
    const terminationBody = {base_terms_version: terminationInfo.terms_version, reason: 'U05 bilateral termination'};
    for (const person of [brandMember, brandViewer]) {
      await expectError(person.context, 'POST', `${brandCooperationPath}/termination`, terminationBody, 403, 'forbidden');
    }
    let termination = await f.json(brandAdmin.context, `${brandCooperationPath}/termination`, 'POST', terminationBody);
    expect(termination.status).toBe('pending');
    termination = await f.json(brandAdmin.context, `${brandCooperationPath}/termination/confirm`, 'POST', {version: termination.version});
    expect(termination.status).toBe('pending');
    for (const person of [creatorMember, creatorViewer]) {
      await expectError(person.context, 'POST', `${cooperationPath}/termination/confirm`, {version: termination.version}, 403, 'forbidden');
    }
    termination = await f.json(creatorAdmin.context, `${cooperationPath}/termination/confirm`, 'POST', {version: termination.version});
    expect(termination.status).toBe('terminated');
    expect(termination.retained_quantity + termination.released_quantity).toBeGreaterThanOrEqual(0);
    const terminationPage = await brandOwner.context.newPage();
    await terminationPage.goto(`/app/${bw.id}/cooperations/${cooperation.id}`);
    const terminationPanel = terminationPage.getByRole('region', {name: '合作终止', exact: true});
    await expect(terminationPanel.getByText('已双边确认终止', {exact: true})).toBeVisible();
    await expect(terminationPanel.getByText('U05 bilateral termination', {exact: true})).toBeVisible();
    await terminationPage.close();
    const terminatedCoop = await f.json(brandOwner.context, brandCooperationPath);
    await expectError(brandAdmin.context, 'POST', `${brandCooperationPath}/disputes`, {
      reason: 'U05 post-termination dispute', cooperation_version: terminatedCoop.version, request_id: crypto.randomUUID(),
    }, 409, 'dispute_read_only');
    const terminatedDisputes = await f.json(brandAdmin.context, `${brandCooperationPath}/disputes`);
    expect(terminatedDisputes.can_write).toBe(false);

    const closureBrief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, title: 'U05 closure brief', objective: 'U05 successful closeout', requirements: 'Accept one image proof before archive',
      audience: '', channel: 'website', content_type: 'image', quantity: 1, due_date: '2028-01-20', budget_minor: 10000,
    });
    let closureReady = await f.json(brandOwner.context, `${bp}/brand/briefs/${closureBrief.id}`, 'PATCH', {
      version: closureBrief.version, status: 'ready',
    });
    const closureProposal = await f.json(brandOwner.context, `${bp}/brand/briefs/${closureReady.id}/proposals`, 'POST', {
      partner_id: partner.id, amount_minor: 10000, due_date: '2028-01-20', notes: '',
    });
    closureReady = await f.json(brandOwner.context, `${bp}/brand/briefs/${closureReady.id}`);
    let closureProject = await f.json(brandOwner.context, `${bp}/brand/briefs/${closureReady.id}/start-project`, 'POST', {
      version: closureReady.version, proposal_id: closureProposal.id, proposal_version: closureProposal.version,
    });
    const closurePath = `${bp}/brand/projects/${closureProject.id}`;
    const closureTask = await f.json(brandOwner.context, `${closurePath}/tasks`, 'POST', {
      title: 'U05 closure image task', specification: 'Accept one image then close', due_date: '2028-01-19',
      assignee_id: brandOwner.user.id, deliverable_id: closureProject.deliverables[0].id,
    });
    const closureUpload = await brandOwner.context.request.post(f.apiBase + `/api/v1${bp}/catalog/media`, {
      headers,
      multipart: {
        brand_id: brandRow.id,
        file: {name: 'u05-closure.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/mountain.jpg')},
      },
    });
    expect(closureUpload.status()).toBe(201);
    const closureImage = await closureUpload.json();
    const closureSubmission = await f.json(brandOwner.context, `${closurePath}/tasks/${closureTask.id}/submissions`, 'POST', {
      version: closureTask.version, note: 'U05 closure proof', media_ids: [closureImage.id], declared_quantity: 1,
    });
    const closureTaskState = (await f.json(brandOwner.context, `${closurePath}/tasks`)).items.find((row: {id: string}) => row.id === closureTask.id);
    await f.json(brandOwner.context, `${closurePath}/tasks/${closureTask.id}/submissions/${closureSubmission.id}/review`, 'POST', {
      version: closureTaskState.version, decision: 'accepted', comment: 'U05 closure accepted',
    });
    closureProject = await f.json(brandOwner.context, closurePath);
    expect(closureProject.deliverables[0].accepted_quantity).toBe(1);
    expect(closureProject.archive_blockers).toEqual([]);
    expect((await f.json(brandOwner.context, `${closurePath}/archive`, 'POST', {version: closureProject.version})).status).toBe('archived');

    const bilateralBrief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, title: 'U05 bilateral closeout brief', objective: 'U05 bilateral successful closeout',
      requirements: 'Accept one image before bilateral closeout and archive', audience: '', channel: 'website',
      content_type: 'image', quantity: 1, due_date: '2028-01-20', budget_minor: 10000,
    });
    const bilateralReady = await f.json(brandOwner.context, `${bp}/brand/briefs/${bilateralBrief.id}`, 'PATCH', {
      version: bilateralBrief.version, status: 'ready',
    });
    let bilateralCooperation = await f.json(brandOwner.context, `${bp}/cooperations`, 'POST', {
      brief_id: bilateralBrief.id, partner_id: partner.id, creator_workspace_id: cw.id,
      brief_version: bilateralReady.version, share_product_facts: false, shared_media_ids: [],
    });
    const bilateralCreatorCooperation = `${cp}/cooperations/${bilateralCooperation.id}`;
    const bilateralBrandCooperation = `${bp}/cooperations/${bilateralCooperation.id}`;
    bilateralCooperation = await f.json(creatorOwner.context, bilateralCreatorCooperation + '/respond', 'POST', {
      version: bilateralCooperation.version, decision: 'accepted',
    });
    bilateralCooperation = await f.json(creatorOwner.context, bilateralCreatorCooperation + '/quotes', 'POST', {
      version: bilateralCooperation.version, quantity: 1, amount_minor: 10000, due_date: '2028-01-19',
      scope: 'U05 bilateral closeout scope', revision_limit: 1, notes: '',
    });
    bilateralCooperation = await f.json(creatorOwner.context, `${bilateralCreatorCooperation}/quotes/${bilateralCooperation.quotes[0].id}/submit`, 'POST', {
      version: bilateralCooperation.version,
    });
    const bilateralQuote = bilateralCooperation.quotes[0];
    bilateralCooperation = await f.json(brandOwner.context, `${bilateralBrandCooperation}/quotes/${bilateralQuote.id}/confirm`, 'POST', {
      version: bilateralCooperation.version, brief_version: bilateralReady.version, quote_version: bilateralQuote.version,
    });
    const bilateralProjectId = bilateralCooperation.project_id;
    const bilateralBrandProjectPath = `${bp}/brand/projects/${bilateralProjectId}`;
    const bilateralCreatorProjectPath = `${cp}/production/projects/${bilateralProjectId}`;
    const bilateralCreatorProject = await f.json(creatorOwner.context, bilateralCreatorProjectPath);
    const bilateralTask = await f.json(creatorAdmin.context, `${bilateralCreatorProjectPath}/tasks`, 'POST', {
      project_version: bilateralCreatorProject.version, title: 'U05 bilateral closeout task',
      specification: 'Accept one image then bilateral closeout', assignee_id: creatorOwner.user.id,
      due_date: '2028-01-19', deliverable_id: bilateralCreatorProject.deliverables[0].id,
    });
    const bilateralUpload = await creatorAdmin.context.request.post(f.apiBase + `/api/v1${bilateralCreatorProjectPath}/uploads`, {
      headers,
      multipart: {file: {name: 'u05-bilateral-closeout.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/mountain.jpg')}},
    });
    expect(bilateralUpload.status()).toBe(201);
    const bilateralImage = await bilateralUpload.json();
    const bilateralDraft = await f.json(creatorAdmin.context, `${bilateralCreatorProjectPath}/tasks/${bilateralTask.id}/draft`, 'POST', {
      version: bilateralTask.version, note: 'U05 bilateral closeout proof', declared_quantity: 1, media_ids: [bilateralImage.id],
    });
    const bilateralSubmitted = await f.json(creatorAdmin.context, `${bilateralCreatorProjectPath}/tasks/${bilateralTask.id}/submit`, 'POST', {
      version: bilateralDraft.version,
    });
    const bilateralBrandTasks = await f.json(brandAdmin.context, `${bilateralBrandProjectPath}/tasks`);
    const bilateralBrandTask = bilateralBrandTasks.items.find((row: {id: string}) => row.id === bilateralSubmitted.brand_task_id);
    const bilateralSubmissionId = bilateralSubmitted.submissions[bilateralSubmitted.submissions.length - 1].id;
    await f.json(brandAdmin.context, `${bilateralBrandProjectPath}/tasks/${bilateralBrandTask.id}/submissions/${bilateralSubmissionId}/review`, 'POST', {
      version: bilateralBrandTask.version, decision: 'accepted', comment: 'U05 bilateral accepted',
    });
    let bilateralBrandProject = await f.json(brandOwner.context, bilateralBrandProjectPath);
    expect(bilateralBrandProject.deliverables[0].accepted_quantity).toBe(1);
    expect(bilateralBrandProject.archive_blockers).toContain('creator_completion_required');
    const archiveBeforeComplete = await brandOwner.context.request.post(f.apiBase + `/api/v1${bilateralBrandProjectPath}/archive`, {
      headers, data: {version: bilateralBrandProject.version},
    });
    expect(archiveBeforeComplete.status()).toBe(409);
    expect((await archiveBeforeComplete.json()).error.code).toBe('project_incomplete');

    const creatorCloseoutPage = await creatorAdmin.context.newPage();
    await creatorCloseoutPage.goto(`/app/${cw.id}/projects/${bilateralProjectId}`);
    const creatorCompleteReply = creatorCloseoutPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/complete'));
    await creatorCloseoutPage.getByRole('button', {name: '确认本方收尾', exact: true}).click();
    await creatorCloseoutPage.getByRole('alertdialog').getByRole('button', {name: '确认本方已完成', exact: true}).click();
    expect((await creatorCompleteReply).ok()).toBeTruthy();
    await expect(creatorCloseoutPage.getByText('本方已确认收尾', {exact: true})).toBeVisible();
    expect((await f.json(creatorOwner.context, bilateralCreatorProjectPath)).read_only).toBe(true);
    bilateralBrandProject = await f.json(brandOwner.context, bilateralBrandProjectPath);
    expect(bilateralBrandProject.archive_blockers).toEqual([]);

    const brandArchivePage = await brandOwner.context.newPage();
    await brandArchivePage.goto(`/app/${bw.id}/projects/${bilateralProjectId}`);
    const brandArchiveReply = brandArchivePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/archive'));
    await brandArchivePage.getByRole('button', {name: '归档项目', exact: true}).click();
    await brandArchivePage.getByRole('dialog', {name: '归档项目', exact: true}).getByRole('button', {name: '归档项目', exact: true}).click();
    expect((await brandArchiveReply).ok()).toBeTruthy();
    await expect(brandArchivePage.getByRole('dialog', {name: '归档项目', exact: true})).toHaveCount(0);
    await creatorCloseoutPage.reload();
    await expect(creatorCloseoutPage.getByText('合作已归档', {exact: true})).toBeVisible();
    await expect(creatorCloseoutPage.getByRole('button', {name: '新建制作任务', exact: true})).toHaveCount(0);
    const archivedBrandProject = await f.json(brandOwner.context, bilateralBrandProjectPath);
    expect(archivedBrandProject.status).toBe('archived');
    const blockedBrandTask = await brandOwner.context.request.post(f.apiBase + `/api/v1${bilateralBrandProjectPath}/tasks`, {
      headers, data: {
        title: 'U05 blocked archived task', specification: 'Must be rejected', due_date: '2028-01-19',
        assignee_id: brandOwner.user.id, deliverable_id: archivedBrandProject.deliverables[0].id,
      },
    });
    expect(blockedBrandTask.status()).toBe(409);
    expect((await blockedBrandTask.json()).error.code).toBe('project_archived');
    const archivedCreatorProject = await f.json(creatorOwner.context, bilateralCreatorProjectPath);
    expect(archivedCreatorProject.read_only).toBe(true);
    const blockedCreatorTask = await creatorAdmin.context.request.post(f.apiBase + `/api/v1${bilateralCreatorProjectPath}/tasks`, {
      headers, data: {
        project_version: archivedCreatorProject.version, title: 'U05 blocked creator task', due_date: '2028-01-19',
        assignee_id: creatorOwner.user.id, deliverable_id: archivedCreatorProject.deliverables[0].id,
      },
    });
    expect(blockedCreatorTask.status()).toBe(409);
    expect((await blockedCreatorTask.json()).error.code).toBe('project_locked');
    await creatorCloseoutPage.close();
    await brandArchivePage.close();
  } finally {
    await f.close();
  }
});
