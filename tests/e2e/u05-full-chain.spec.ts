import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

// U05-01..05 same-chain real-page evidence: English detail-page change with
// bilateral page confirmations, new-scope task acceptance without terms drift,
// full termination blockers/withdraw/stale-signature flow, both-side real
// finance forms with a genuine concurrent conflict, and the complete dispute
// lifecycle including reopen and pagination. No route mocks: every failure is
// produced by real concurrent writes against the isolated PostgreSQL API.
test('U05 full chain: English change pages, new-scope acceptance, termination blockers, both-side finance forms, dispute reopen', async ({browser}) => {
  test.setTimeout(420000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('U05F brand owner');
    const creatorOwner = await f.account('U05F creator owner');
    const bw = await f.json(brandOwner.context, '/workspaces', 'POST', {name: 'U05F brand workspace', kind: 'client'});
    const cw = await f.json(creatorOwner.context, '/workspaces', 'POST', {name: 'U05F creator workspace', kind: 'creator'});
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
    const brandAdmin = await invite(brandOwner, bp, 'admin', 'U05F brand admin');
    const brandMember = await invite(brandOwner, bp, 'member', 'U05F brand member');
    const creatorAdmin = await invite(creatorOwner, cp, 'admin', 'U05F creator admin');
    const creatorMember = await invite(creatorOwner, cp, 'member', 'U05F creator member');
    const creatorViewer = await invite(creatorOwner, cp, 'viewer', 'U05F creator viewer');

    const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', {name: 'U05F brand'});
    const partner = await f.json(brandOwner.context, `${bp}/brand/partners`, 'POST', {name: 'U05F studio', kind: 'team', specialty: '', contact: '', notes: ''});
    let brief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, title: 'U05F full chain brief', objective: 'U05 full chain', requirements: 'Two product images',
      audience: '', channel: 'website', content_type: 'image', quantity: 2, due_date: '2028-01-20', budget_minor: 20000,
    });
    brief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', {version: brief.version, status: 'ready'});
    let cooperation = await f.json(brandOwner.context, `${bp}/cooperations`, 'POST', {
      brief_id: brief.id, partner_id: partner.id, creator_workspace_id: cw.id, brief_version: brief.version,
      share_product_facts: false, shared_media_ids: [],
    });
    const brandCooperationPath = `${bp}/cooperations/${cooperation.id}`;
    const cooperationPath = `${cp}/cooperations/${cooperation.id}`;
    cooperation = await f.json(creatorOwner.context, cooperationPath + '/respond', 'POST', {version: cooperation.version, decision: 'accepted'});
    cooperation = await f.json(creatorOwner.context, cooperationPath + '/quotes', 'POST', {
      version: cooperation.version, quantity: 2, amount_minor: 15000, due_date: '2028-01-19',
      scope: 'Two product images', revision_limit: 2, notes: '',
    });
    cooperation = await f.json(creatorOwner.context, `${cooperationPath}/quotes/${cooperation.quotes[0].id}/submit`, 'POST', {version: cooperation.version});
    cooperation = await f.json(brandOwner.context, `${brandCooperationPath}/quotes/${cooperation.quotes[0].id}/confirm`, 'POST', {
      version: cooperation.version, brief_version: brief.version, quote_version: cooperation.quotes[0].version,
    });
    const projectId = cooperation.project_id;
    const brandProjectPath = `${bp}/brand/projects/${projectId}`;
    const creatorProjectPath = `${cp}/production/projects/${projectId}`;
    const brandFinanceProject = `${bp}/finance/projects/${projectId}`;
    const creatorFinanceProject = `${cp}/finance/projects/${projectId}`;
    const brandChangesUrl = `/app/${bw.id}/cooperations/${cooperation.id}/changes`;
    const creatorChangesUrl = `/app/${cw.id}/cooperations/${cooperation.id}/changes`;
    const brandCoopUrl = `/app/${bw.id}/cooperations/${cooperation.id}`;
    const creatorCoopUrl = `/app/${cw.id}/cooperations/${cooperation.id}`;

    // ---- U05-01: English detail-page change proposed and confirmed on real pages ----
    const termsBefore = await f.json(creatorAdmin.context, `${cooperationPath}/changes`);
    const proposePage = await creatorAdmin.context.newPage();
    await proposePage.goto(creatorChangesUrl);
    await expect(proposePage.getByRole('heading', {name: '合作变更', exact: true})).toBeVisible();
    await proposePage.getByRole('button', {name: '提出变更', exact: true}).click();
    await proposePage.getByLabel('变更标题', {exact: true}).fill('English detail page');
    await proposePage.getByLabel('费用差额（元）', {exact: true}).fill('30');
    await proposePage.getByLabel('变更后交付日', {exact: true}).fill('2028-01-24');
    await proposePage.getByLabel('变更原因', {exact: true}).fill('Additional language requested');
    await proposePage.getByLabel('变更后完整范围', {exact: true}).fill('Two images plus one English detail page');
    await proposePage.getByRole('button', {name: '添加交付项', exact: true}).click();
    await proposePage.getByLabel('新增项1名称', {exact: true}).fill('English detail page');
    await proposePage.getByLabel('新增项1类型', {exact: true}).selectOption('detail_page');
    await proposePage.getByLabel('新增项1数量', {exact: true}).fill('1');
    await proposePage.getByRole('button', {name: '提交变更提议', exact: true}).click();
    await proposePage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    expect((await f.json(creatorAdmin.context, `${cooperationPath}/changes`)).total).toBe(0);
    const proposeReply = proposePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/changes'));
    await proposePage.getByRole('button', {name: '提交变更提议', exact: true}).click();
    await proposePage.getByRole('alertdialog').getByRole('button', {name: '确认提出变更', exact: true}).click();
    const proposeResponse = await proposeReply;
    expect(proposeResponse.status()).toBe(201);
    const englishChange = await proposeResponse.json();
    expect(englishChange.status).toBe('pending');
    await expect(proposePage.getByText('变更提议已登记，等待双方分别确认。', {exact: true})).toBeVisible();
    // Pending change blocks termination and archive while unconfirmed.
    await expectError(brandAdmin.context, 'POST', `${brandCooperationPath}/termination`, {
      base_terms_version: termsBefore.terms_version, reason: 'U05F blocked by pending change',
    }, 409, 'termination_pending_work');
    expect((await f.json(brandOwner.context, brandProjectPath)).archive_blockers).toContain('pending_changes');
    // Members can read the change page but cannot confirm.
    const memberChangePage = await brandMember.context.newPage();
    await memberChangePage.goto(brandChangesUrl);
    await expect(memberChangePage.getByRole('heading', {name: 'English detail page', exact: true})).toBeVisible();
    await expect(memberChangePage.getByRole('button', {name: '确认本方同意', exact: true})).toHaveCount(0);
    await expectError(brandMember.context, 'POST', `${brandCooperationPath}/changes/${englishChange.id}/confirm`, {version: englishChange.version}, 403, 'forbidden');
    await memberChangePage.close();
    const brandChangePage = await brandAdmin.context.newPage();
    await brandChangePage.goto(brandChangesUrl);
    await expect(brandChangePage.getByText('待双方确认', {exact: true})).toBeVisible();
    await brandChangePage.getByRole('button', {name: '确认本方同意', exact: true}).click();
    await brandChangePage.getByRole('alertdialog').getByRole('button', {name: '确认本方同意', exact: true}).click();
    await expect(brandChangePage.getByText('品牌方已确认', {exact: true})).toBeVisible();
    let project = await f.json(brandOwner.context, brandProjectPath);
    expect([project.amount_minor, project.deliverables.length]).toEqual([15000, 1]);
    await proposePage.reload();
    await expect(proposePage.getByText('品牌方已确认', {exact: true})).toBeVisible();
    await proposePage.getByRole('button', {name: '确认本方同意', exact: true}).click();
    await proposePage.getByRole('alertdialog').getByRole('button', {name: '确认本方同意', exact: true}).click();
    await expect(proposePage.getByText('已生效', {exact: true})).toBeVisible();
    project = await f.json(creatorOwner.context, creatorProjectPath);
    expect([project.amount_minor, project.deliverables.length, project.due_date]).toEqual([18000, 2, '2028-01-24']);
    expect(project.scope).toBe('Two images plus one English detail page');
    const appliedTerms = await f.json(creatorOwner.context, `${cooperationPath}/changes`);
    expect(appliedTerms.terms_version).toBe(termsBefore.terms_version + 1);
    const englishDelivery = project.deliverables.find((item: {title: string}) => item.title === 'English detail page');
    expect(englishDelivery.content_type).toBe('detail_page');
    await brandChangePage.close();

    // ---- U05-02: new-scope task on real production pages, acceptance keeps terms ----
    const arrangePage = await creatorOwner.context.newPage();
    await arrangePage.goto(`/app/${cw.id}/projects/${projectId}`);
    await arrangePage.getByRole('button', {name: '新建制作任务', exact: true}).click();
    const taskModal = arrangePage.getByRole('dialog', {name: '新建制作任务', exact: true});
    await taskModal.getByLabel('任务名称', {exact: true}).fill('English page production');
    await taskModal.getByLabel('对应交付项', {exact: true}).selectOption(englishDelivery.id);
    await taskModal.getByLabel('制作负责人', {exact: true}).selectOption(creatorMember.user.id);
    await taskModal.getByLabel('制作要求', {exact: true}).fill('Deliver one English detail page proof.');
    await taskModal.getByRole('button', {name: '确认创建任务', exact: true}).click();
    await expect(taskModal).toHaveCount(0);
    let creatorProject = await f.json(creatorOwner.context, creatorProjectPath);
    const englishTask = creatorProject.tasks.find((row: {title: string}) => row.title === 'English page production');
    expect(englishTask.deliverable_id).toBe(englishDelivery.id);
    const taskUrl = `/app/${cw.id}/projects/${projectId}?task=${englishTask.id}`;
    const memberPage = await creatorMember.context.newPage();
    await memberPage.goto(taskUrl);
    await expect(memberPage.getByRole('button', {name: '正式提交交付', exact: true})).toHaveCount(0);
    await memberPage.getByLabel('交付说明', {exact: true}).fill('English page layout proof, isolated test asset.');
    // In-memory payload: path-based setInputFiles bodies are truncated when the
    // fixture forwards multipart through route.fetch, so the buffer form is used.
    await memberPage.getByLabel('上传制作图片', {exact: true}).setInputFiles({name: 'mountain.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/mountain.jpg')});
    await expect(memberPage.getByRole('img', {name: 'mountain.jpg', exact: true}).first()).toBeVisible();
    await expect(memberPage.getByLabel('本次交付数量（套）', {exact: true})).toHaveValue('1');
    await memberPage.getByRole('button', {name: '保存制作草稿', exact: true}).click();
    await expect(memberPage.getByText('已保存于本方团队', {exact: true})).toBeVisible();
    expect((await f.json(brandOwner.context, `${brandProjectPath}/tasks`)).total).toBe(0);
    const viewerTaskPage = await creatorViewer.context.newPage();
    await viewerTaskPage.goto(taskUrl);
    await expect(viewerTaskPage.getByRole('heading', {name: '本方制作草稿', exact: true})).toBeVisible();
    await expect(viewerTaskPage.getByRole('button', {name: '保存制作草稿', exact: true})).toHaveCount(0);
    await viewerTaskPage.close();
    await arrangePage.reload();
    await arrangePage.getByRole('button', {name: '正式提交交付', exact: true}).click();
    await arrangePage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    expect((await f.json(brandOwner.context, `${brandProjectPath}/tasks`)).total).toBe(0);
    await arrangePage.getByRole('button', {name: '正式提交交付', exact: true}).click();
    await arrangePage.getByRole('alertdialog').getByRole('button', {name: '确认提交品牌审阅', exact: true}).click();
    await expect(arrangePage.getByText('已正式提交，等待品牌审阅', {exact: true})).toBeVisible();
    creatorProject = await f.json(creatorOwner.context, creatorProjectPath);
    const submittedTask = creatorProject.tasks.find((row: {id: string}) => row.id === englishTask.id);
    const brandTaskId = submittedTask.brand_task_id;

    // ---- U05-03 (part 1): pending submission blocks termination on the real page ----
    const brandCoopPage = await brandAdmin.context.newPage();
    await brandCoopPage.goto(brandCoopUrl);
    const terminationPanel = brandCoopPage.getByRole('region', {name: '合作终止', exact: true});
    await terminationPanel.getByLabel('终止原因', {exact: true}).fill('U05F stop while submission pending');
    await terminationPanel.getByRole('button', {name: '提出终止合作', exact: true}).click();
    await brandCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认提出', exact: true}).click();
    await expect(brandCoopPage.getByRole('alertdialog').getByRole('alert')).toContainText('请先处理待审提交和未完成的变更，再确认终止合作。');
    await brandCoopPage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    expect((await f.json(brandAdmin.context, `${brandCooperationPath}/termination`)).record).toBeNull();

    // Brand accepts the English proof on the real review page; terms must not drift.
    const reviewPage = await brandAdmin.context.newPage();
    await reviewPage.goto(`/app/${bw.id}/projects/${projectId}?task=${brandTaskId}`);
    await reviewPage.getByRole('button', {name: '验收通过', exact: true}).click();
    await reviewPage.getByRole('dialog', {name: '验收通过', exact: true}).getByRole('button', {name: '确认验收', exact: true}).click();
    await expect(reviewPage.getByRole('dialog', {name: '验收通过', exact: true})).toHaveCount(0);
    project = await f.json(brandOwner.context, brandProjectPath);
    expect(project.deliverables.find((item: {id: string}) => item.id === englishDelivery.id).accepted_quantity).toBe(1);
    expect(project.deliverables.find((item: {content_type: string}) => item.content_type === 'image').accepted_quantity).toBe(0);
    expect([project.amount_minor, project.due_date, project.current_scope]).toEqual([18000, '2028-01-24', 'Two images plus one English detail page']);
    expect((await f.json(creatorOwner.context, `${cooperationPath}/changes`)).terms_version).toBe(appliedTerms.terms_version);
    await reviewPage.close();
    await memberPage.close();

    // ---- U05-04: both-side real finance forms with a genuine concurrent conflict ----
    const brandFinancePage = await brandAdmin.context.newPage();
    await brandFinancePage.goto(`/app/${bw.id}/finance?project_id=${projectId}`);
    await expect(brandFinancePage.getByRole('heading', {name: '财务台账', exact: true})).toBeVisible();
    await brandFinancePage.getByRole('tab', {name: '预算', exact: true}).click();
    await brandFinancePage.getByLabel('外包（元）', {exact: true}).fill('100');
    await brandFinancePage.getByLabel('制作（元）', {exact: true}).fill('900');
    await brandFinancePage.getByLabel('预算说明', {exact: true}).fill('U05F brand private budget');
    await brandFinancePage.getByRole('button', {name: '核对预算', exact: true}).click();
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    expect((await f.json(brandAdmin.context, brandFinanceProject)).budget.version).toBe(0);
    await brandFinancePage.getByRole('button', {name: '核对预算', exact: true}).click();
    const budgetReply = brandFinancePage.waitForResponse(r => r.request().method() === 'PUT' && new URL(r.url()).pathname.endsWith('/budget'));
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '确认登记', exact: true}).click();
    expect((await budgetReply).ok()).toBeTruthy();
    await expect(brandFinancePage.getByRole('alertdialog')).toHaveCount(0);
    let brandLedger = await f.json(brandAdmin.context, brandFinanceProject);
    expect([brandLedger.budget.version, brandLedger.summary.budget_minor]).toEqual([1, 100000]);
    await brandFinancePage.getByRole('tab', {name: '收支', exact: true}).click();
    await brandFinancePage.getByRole('button', {name: '新建事项', exact: true}).click();
    const entryModal = brandFinancePage.getByRole('dialog', {name: '新建事项', exact: true});
    await entryModal.getByLabel('事项名称', {exact: true}).fill('U05F brand fee');
    await entryModal.getByLabel('类别', {exact: true}).selectOption('production');
    await entryModal.getByLabel('往来方', {exact: true}).fill('U05F studio');
    await entryModal.getByLabel('金额（元）', {exact: true}).fill('300');
    await entryModal.getByLabel('截止日期', {exact: true}).fill('2028-02-01');
    await entryModal.getByLabel('说明', {exact: true}).fill('Isolated manual entry, not a real transaction');
    await entryModal.getByRole('button', {name: '核对', exact: true}).click();
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    expect((await f.json(brandAdmin.context, brandFinanceProject)).entries).toHaveLength(0);
    await entryModal.getByRole('button', {name: '核对', exact: true}).click();
    const entryReply = brandFinancePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/entries'));
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '确认登记', exact: true}).click();
    expect((await entryReply).ok()).toBeTruthy();
    await expect(entryModal).toHaveCount(0);
    brandLedger = await f.json(brandAdmin.context, brandFinanceProject);
    const brandEntry = brandLedger.entries.find((row: {title: string}) => row.title === 'U05F brand fee');
    expect([brandEntry.kind, brandEntry.amount_minor, brandEntry.remaining_minor]).toEqual(['payable', 30000, 30000]);
    await brandFinancePage.getByRole('button', {name: '展开 U05F brand fee', exact: true}).click();
    await brandFinancePage.getByRole('button', {name: '登记付款', exact: true}).click();
    const paymentModal = brandFinancePage.getByRole('dialog', {name: '登记分次收付', exact: true});
    await paymentModal.getByLabel('金额（元）', {exact: true}).fill('100');
    await paymentModal.getByLabel('收付日期', {exact: true}).fill('2028-01-18');
    await paymentModal.getByLabel('凭据编号', {exact: true}).fill('U05F-first');
    await paymentModal.getByRole('button', {name: '核对', exact: true}).click();
    // Await the real POST before reading the ledger: the dialog can close a tick
    // before the settlement commit lands (race seen in the combined regression).
    const firstPaymentReply = brandFinancePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/settlements'));
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '确认登记', exact: true}).click();
    expect((await firstPaymentReply).ok()).toBeTruthy();
    await expect(paymentModal).toHaveCount(0);
    brandLedger = await f.json(brandAdmin.context, brandFinanceProject);
    let brandEntryNow = brandLedger.entries.find((row: {id: string}) => row.id === brandEntry.id);
    expect([brandEntryNow.settled_minor, brandEntryNow.remaining_minor]).toEqual([10000, 20000]);
    expect(brandEntryNow.version).toBe(brandEntry.version + 1);
    // Genuine concurrent write: another manager settles while this draft stays open.
    await brandFinancePage.getByRole('button', {name: '登记付款', exact: true}).click();
    const staleModal = brandFinancePage.getByRole('dialog', {name: '登记分次收付', exact: true});
    await staleModal.getByLabel('金额（元）', {exact: true}).fill('50');
    await staleModal.getByLabel('收付日期', {exact: true}).fill('2028-01-19');
    const concurrent = await f.json(brandOwner.context, `${bp}/finance/entries/${brandEntry.id}/settlements`, 'POST', {
      request_id: crypto.randomUUID(), entry_version: brandEntryNow.version, amount_minor: 1000,
      paid_on: '2028-01-19', reference: 'U05F-concurrent', notes: '',
    });
    const concurrentEntry = concurrent.entries.find((row: {id: string}) => row.id === brandEntry.id);
    expect(concurrentEntry.settled_minor).toBe(11000);
    await staleModal.getByRole('button', {name: '核对', exact: true}).click();
    const staleReply = brandFinancePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/settlements'));
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '确认登记', exact: true}).click();
    expect((await staleReply).status()).toBe(409);
    await expect(brandFinancePage.getByRole('alertdialog').getByRole('alert')).toContainText('版本冲突，请核对当前项目。');
    await expect(brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '确认登记', exact: true})).toBeDisabled();
    // Radix marks background content inert while the alertdialog is open, so the
    // reconcile region is asserted after cancelling the stale confirmation.
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    const reconcile = brandFinancePage.getByRole('region', {name: '当前项目核对', exact: true});
    await expect(reconcile.getByText('旧确认已停用，本地输入保留。', {exact: true})).toBeVisible();
    await expect(staleModal.getByLabel('金额（元）', {exact: true})).toHaveValue('50');
    await reconcile.getByRole('button', {name: '重新读取当前项目', exact: true}).click();
    await reconcile.getByRole('button', {name: '核对后继续编辑', exact: true}).click();
    await expect(reconcile).toHaveCount(0);
    await staleModal.getByRole('button', {name: '核对', exact: true}).click();
    const replayReply = brandFinancePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/settlements'));
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '确认登记', exact: true}).click();
    expect((await replayReply).ok()).toBeTruthy();
    await expect(staleModal).toHaveCount(0);
    brandLedger = await f.json(brandAdmin.context, brandFinanceProject);
    brandEntryNow = brandLedger.entries.find((row: {id: string}) => row.id === brandEntry.id);
    expect([brandEntryNow.settled_minor, brandEntryNow.remaining_minor]).toEqual([16000, 14000]);
    // Real receipt upload bound to the first settlement, with a zero-write cancel.
    const firstSettlement = brandEntryNow.settlements.find((row: {reference: string}) => row.reference === 'U05F-first');
    const receiptPath = `${bp}/finance/entries/${brandEntry.id}/settlements/${firstSettlement.id}/receipts`;
    await brandFinancePage.getByRole('button', {name: '凭据图片', exact: true}).first().click();
    await brandFinancePage.getByLabel('凭据文件', {exact: true}).setInputFiles({name: 'u05f-receipt.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/forest.jpg')});
    await brandFinancePage.getByLabel('凭据备注', {exact: true}).fill('U05F isolated receipt image');
    await brandFinancePage.getByRole('button', {name: '核对上传', exact: true}).click();
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    expect((await f.json(brandAdmin.context, receiptPath)).items).toHaveLength(0);
    await brandFinancePage.getByRole('button', {name: '核对上传', exact: true}).click();
    const receiptReply = brandFinancePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/receipts'));
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '确认上传凭据', exact: true}).click();
    expect((await receiptReply).ok()).toBeTruthy();
    await expect(brandFinancePage.getByRole('alertdialog')).toHaveCount(0);
    const receiptImage = brandFinancePage.getByRole('img', {name: 'u05f-receipt.jpg', exact: true});
    await expect(receiptImage).toBeVisible();
    await expect.poll(() => receiptImage.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
    const receipts = await f.json(brandAdmin.context, receiptPath);
    expect(receipts.items).toHaveLength(1);
    // Void the reconciled settlement through the real form; balances restore.
    const voidRow = brandFinancePage.locator('ol.fin-history > li').filter({hasText: '50.00'});
    await expect(voidRow).toHaveCount(1);
    await voidRow.getByRole('button', {name: '作废收付', exact: true}).click();
    const voidModal = brandFinancePage.getByRole('dialog', {name: '作废登记', exact: true});
    await voidModal.getByLabel('作废原因', {exact: true}).fill('U05F duplicate entry void');
    await voidModal.getByRole('button', {name: '核对', exact: true}).click();
    const voidReply = brandFinancePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/void'));
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '确认登记', exact: true}).click();
    expect((await voidReply).ok()).toBeTruthy();
    await expect(voidModal).toHaveCount(0);
    brandLedger = await f.json(brandAdmin.context, brandFinanceProject);
    brandEntryNow = brandLedger.entries.find((row: {id: string}) => row.id === brandEntry.id);
    expect([brandEntryNow.settled_minor, brandEntryNow.remaining_minor]).toEqual([11000, 19000]);
    const brandDownload = brandFinancePage.waitForEvent('download');
    await brandFinancePage.getByRole('button', {name: '导出 CSV', exact: true}).click();
    expect((await brandDownload).suggestedFilename()).toBe('finance-ledger.csv');
    const deniedBrand = await brandMember.context.newPage();
    await deniedBrand.goto(`/app/${bw.id}/finance?project_id=${projectId}`);
    await expect(deniedBrand.getByText('仅本方管理者（所有者、管理员）可访问内部财务台账。', {exact: true})).toBeVisible();
    await expect(deniedBrand.getByRole('button', {name: '新建事项', exact: true})).toHaveCount(0);
    await deniedBrand.close();
    await expectError(brandMember.context, 'GET', brandFinanceProject, undefined, 403, 'forbidden');

    // Creator side: private budget, change-entry booking from the applied change,
    // partial receipt and CSV — all through the real ledger forms.
    const creatorFinancePage = await creatorAdmin.context.newPage();
    await creatorFinancePage.goto(`/app/${cw.id}/finance?project_id=${projectId}`);
    await expect(creatorFinancePage.getByRole('heading', {name: '财务台账', exact: true})).toBeVisible();
    await creatorFinancePage.getByRole('tab', {name: '预算', exact: true}).click();
    await creatorFinancePage.getByLabel('制作（元）', {exact: true}).fill('200');
    await creatorFinancePage.getByRole('button', {name: '核对预算', exact: true}).click();
    const creatorBudgetReply = creatorFinancePage.waitForResponse(r => r.request().method() === 'PUT' && new URL(r.url()).pathname.endsWith('/budget'));
    await creatorFinancePage.getByRole('alertdialog').getByRole('button', {name: '确认登记', exact: true}).click();
    expect((await creatorBudgetReply).ok()).toBeTruthy();
    await expect(creatorFinancePage.getByRole('alertdialog')).toHaveCount(0);
    expect((await f.json(creatorAdmin.context, creatorFinanceProject)).summary.budget_minor).toBe(20000);
    await creatorFinancePage.getByRole('tab', {name: '商业变更', exact: true}).click();
    await creatorFinancePage.getByRole('button', {name: '选择 English detail page', exact: true}).click();
    const changeDraft = creatorFinancePage.getByRole('form', {name: '变更记账草稿', exact: true});
    await changeDraft.getByLabel('往来方', {exact: true}).fill('U05F brand');
    await changeDraft.getByLabel('截止日期', {exact: true}).fill('2028-01-24');
    await changeDraft.getByLabel('变更记账说明', {exact: true}).fill('Creator-side receivable for the English page');
    await changeDraft.getByRole('button', {name: '核对记账', exact: true}).click();
    await creatorFinancePage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    expect((await f.json(creatorAdmin.context, creatorFinanceProject)).entries).toHaveLength(0);
    const changeEntryReply = creatorFinancePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/change-entries'));
    await changeDraft.getByRole('button', {name: '核对记账', exact: true}).click();
    await creatorFinancePage.getByRole('alertdialog').getByRole('button', {name: '确认变更记账', exact: true}).click();
    const changeEntryResponse = await changeEntryReply;
    expect(changeEntryResponse.status()).toBe(201);
    const changeEntryBody = changeEntryResponse.request().postDataJSON();
    await expect(changeDraft).toHaveCount(0);
    let creatorLedger = await f.json(creatorAdmin.context, creatorFinanceProject);
    expect(creatorLedger.entries).toHaveLength(1);
    const creatorChangeEntry = creatorLedger.entries[0];
    expect([creatorChangeEntry.kind, creatorChangeEntry.amount_minor, creatorChangeEntry.title]).toEqual(['receivable', 3000, 'English detail page']);
    const replay = await f.json(creatorAdmin.context, `${creatorFinanceProject}/change-entries`, 'POST', changeEntryBody);
    expect(replay.entries).toHaveLength(1);
    await expectError(creatorAdmin.context, 'POST', `${creatorFinanceProject}/change-entries`, {...changeEntryBody, request_id: crypto.randomUUID()}, 409, 'finance_source_conflict');
    await creatorFinancePage.getByRole('tab', {name: '收支', exact: true}).click();
    await creatorFinancePage.getByRole('button', {name: '展开 English detail page', exact: true}).click();
    await creatorFinancePage.getByRole('button', {name: '登记收款', exact: true}).click();
    const receiptModal = creatorFinancePage.getByRole('dialog', {name: '登记分次收付', exact: true});
    await receiptModal.getByLabel('金额（元）', {exact: true}).fill('10');
    await receiptModal.getByLabel('收付日期', {exact: true}).fill('2028-01-19');
    await receiptModal.getByRole('button', {name: '核对', exact: true}).click();
    const creatorReceiptReply = creatorFinancePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/settlements'));
    await creatorFinancePage.getByRole('alertdialog').getByRole('button', {name: '确认登记', exact: true}).click();
    expect((await creatorReceiptReply).ok()).toBeTruthy();
    await expect(receiptModal).toHaveCount(0);
    creatorLedger = await f.json(creatorAdmin.context, creatorFinanceProject);
    expect([creatorLedger.entries[0].settled_minor, creatorLedger.entries[0].remaining_minor]).toEqual([1000, 2000]);
    expect(creatorLedger.summary.received_minor).toBe(1000);
    const creatorDownload = creatorFinancePage.waitForEvent('download');
    await creatorFinancePage.getByRole('button', {name: '导出 CSV', exact: true}).click();
    expect((await creatorDownload).suggestedFilename()).toBe('finance-ledger.csv');
    const deniedCreator = await creatorMember.context.newPage();
    await deniedCreator.goto(`/app/${cw.id}/finance?project_id=${projectId}`);
    await expect(deniedCreator.getByText('仅本方管理者（所有者、管理员）可访问内部财务台账。', {exact: true})).toBeVisible();
    await deniedCreator.close();
    await expectError(creatorMember.context, 'GET', creatorFinanceProject, undefined, 403, 'forbidden');
    // Private isolation: neither ledger contains the other party's rows.
    expect((await f.json(brandAdmin.context, brandFinanceProject)).entries.some((row: {id: string}) => row.id === creatorChangeEntry.id)).toBe(false);
    expect(creatorLedger.entries.some((row: {id: string}) => row.id === brandEntry.id)).toBe(false);

    // ---- U05-06: receipt combination on the applied bilateral change (brand payable side) ----
    // The same applied change books a payable on the brand ledger; settle it, attach a
    // receipt, then void the settlement and prove the locked record refuses new receipts.
    await brandFinancePage.getByRole('tab', {name: '商业变更', exact: true}).click();
    await brandFinancePage.getByRole('button', {name: '选择 English detail page', exact: true}).click();
    const brandChangeDraft = brandFinancePage.getByRole('form', {name: '变更记账草稿', exact: true});
    await brandChangeDraft.getByLabel('往来方', {exact: true}).fill('U05F studio');
    await brandChangeDraft.getByLabel('截止日期', {exact: true}).fill('2028-01-24');
    await brandChangeDraft.getByLabel('变更记账说明', {exact: true}).fill('Brand-side payable for the English page');
    await brandChangeDraft.getByRole('button', {name: '核对记账', exact: true}).click();
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    expect((await f.json(brandAdmin.context, brandFinanceProject)).entries).toHaveLength(1);
    const brandChangeReply = brandFinancePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/change-entries'));
    await brandChangeDraft.getByRole('button', {name: '核对记账', exact: true}).click();
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '确认变更记账', exact: true}).click();
    const brandChangeResponse = await brandChangeReply;
    expect(brandChangeResponse.status()).toBe(201);
    const brandChangeBody = brandChangeResponse.request().postDataJSON();
    await expect(brandChangeDraft).toHaveCount(0);
    brandLedger = await f.json(brandAdmin.context, brandFinanceProject);
    const brandChangeEntry = brandLedger.entries.find((row: {title: string}) => row.title === 'English detail page');
    expect([brandChangeEntry.kind, brandChangeEntry.amount_minor]).toEqual(['payable', 3000]);
    // Replay of the identical booking is idempotent; a second link to the same source is refused.
    const brandChangeReplay = await f.json(brandAdmin.context, `${brandFinanceProject}/change-entries`, 'POST', brandChangeBody);
    expect(brandChangeReplay.entries).toHaveLength(2);
    await expectError(brandAdmin.context, 'POST', `${brandFinanceProject}/change-entries`, {...brandChangeBody, request_id: crypto.randomUUID()}, 409, 'finance_source_conflict');
    // Private isolation: the creator ledger never sees the brand's payable booking.
    expect((await f.json(creatorAdmin.context, creatorFinanceProject)).entries.some((row: {id: string}) => row.id === brandChangeEntry.id)).toBe(false);
    await brandFinancePage.getByRole('tab', {name: '收支', exact: true}).click();
    await brandFinancePage.getByRole('button', {name: '展开 English detail page', exact: true}).click();
    const changeCard = brandFinancePage.locator('article.fin-entry').filter({hasText: 'English detail page'});
    await changeCard.getByRole('button', {name: '登记付款', exact: true}).click();
    const changePaymentModal = brandFinancePage.getByRole('dialog', {name: '登记分次收付', exact: true});
    await changePaymentModal.getByLabel('金额（元）', {exact: true}).fill('20');
    await changePaymentModal.getByLabel('收付日期', {exact: true}).fill('2028-01-20');
    await changePaymentModal.getByLabel('凭据编号', {exact: true}).fill('U05F-change-pay');
    await changePaymentModal.getByRole('button', {name: '核对', exact: true}).click();
    const changePayReply = brandFinancePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/settlements'));
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '确认登记', exact: true}).click();
    expect((await changePayReply).ok()).toBeTruthy();
    await expect(changePaymentModal).toHaveCount(0);
    brandLedger = await f.json(brandAdmin.context, brandFinanceProject);
    let changeEntryNow = brandLedger.entries.find((row: {id: string}) => row.id === brandChangeEntry.id);
    expect([changeEntryNow.settled_minor, changeEntryNow.remaining_minor]).toEqual([2000, 1000]);
    const changeSettlement = changeEntryNow.settlements.find((row: {reference: string}) => row.reference === 'U05F-change-pay');
    const changeReceiptPath = `${bp}/finance/entries/${brandChangeEntry.id}/settlements/${changeSettlement.id}/receipts`;
    await changeCard.getByRole('button', {name: '凭据图片', exact: true}).click();
    await brandFinancePage.getByLabel('凭据文件', {exact: true}).setInputFiles({name: 'u05f-change-receipt.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/mountain.jpg')});
    await brandFinancePage.getByLabel('凭据备注', {exact: true}).fill('U05F change payable receipt');
    await brandFinancePage.getByRole('button', {name: '核对上传', exact: true}).click();
    const changeReceiptReply = brandFinancePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/receipts'));
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '确认上传凭据', exact: true}).click();
    expect((await changeReceiptReply).ok()).toBeTruthy();
    const changeReceiptImage = brandFinancePage.getByRole('img', {name: 'u05f-change-receipt.jpg', exact: true});
    await expect(changeReceiptImage).toBeVisible();
    await expect.poll(() => changeReceiptImage.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
    const changeReceipts = await f.json(brandAdmin.context, changeReceiptPath);
    expect(changeReceipts.items).toHaveLength(1);
    const receiptContent = await brandAdmin.context.request.get(f.apiBase + `/api/v1${changeReceiptPath}/${changeReceipts.items[0].id}/content`, {headers});
    expect(receiptContent.status()).toBe(200);
    // The other party cannot read this private receipt at all.
    const foreignReceipt = await creatorAdmin.context.request.get(f.apiBase + `/api/v1${changeReceiptPath}`, {headers});
    expect(foreignReceipt.status()).toBe(404);
    expect((await foreignReceipt.json()).error.code).toBe('finance_not_found');
    // Void the settlement on the real page; the balance restores and the record locks.
    brandLedger = await f.json(brandAdmin.context, brandFinanceProject);
    changeEntryNow = brandLedger.entries.find((row: {id: string}) => row.id === brandChangeEntry.id);
    const changeVoidRow = changeCard.locator('ol.fin-history > li').filter({hasText: 'U05F-change-pay'});
    await changeVoidRow.getByRole('button', {name: '作废收付', exact: true}).click();
    const changeVoidModal = brandFinancePage.getByRole('dialog', {name: '作废登记', exact: true});
    await changeVoidModal.getByLabel('作废原因', {exact: true}).fill('U05F change receipt combination void');
    await changeVoidModal.getByRole('button', {name: '核对', exact: true}).click();
    const changeVoidReply = brandFinancePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/void'));
    await brandFinancePage.getByRole('alertdialog').getByRole('button', {name: '确认登记', exact: true}).click();
    expect((await changeVoidReply).ok()).toBeTruthy();
    await expect(changeVoidModal).toHaveCount(0);
    brandLedger = await f.json(brandAdmin.context, brandFinanceProject);
    changeEntryNow = brandLedger.entries.find((row: {id: string}) => row.id === brandChangeEntry.id);
    expect([changeEntryNow.settled_minor, changeEntryNow.remaining_minor]).toEqual([0, 3000]);
    // A voided settlement refuses further receipts and repeat voids; the kept receipt stays downloadable.
    const lockedReceipt = await brandAdmin.context.request.post(f.apiBase + `/api/v1${changeReceiptPath}`, {
      headers, multipart: {request_id: crypto.randomUUID(), entry_version: String(changeEntryNow.version), notes: 'U05F after void', file: {name: 'late.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/forest.jpg')}},
    });
    expect(lockedReceipt.status()).toBe(409);
    expect((await lockedReceipt.json()).error.code).toBe('finance_locked');
    await expectError(brandAdmin.context, 'POST', `${bp}/finance/entries/${brandChangeEntry.id}/settlements/${changeSettlement.id}/void`, {entry_version: changeEntryNow.version, reason: 'repeat void'}, 409, 'finance_locked');
    expect((await brandAdmin.context.request.get(f.apiBase + `/api/v1${changeReceiptPath}/${changeReceipts.items[0].id}/content`, {headers})).status()).toBe(200);
    // The real page removes the upload form for the locked settlement.
    await expect(changeCard.getByLabel('凭据文件', {exact: true})).toHaveCount(0);
    await expect(changeVoidRow).toContainText('已作废');
    // The entry itself can now be voided (no active settlements remain) — but keep it
    // alive here: the termination section later asserts paid totals stay 11000.
    await brandFinancePage.close();
    await creatorFinancePage.close();

    // ---- U05-05: full dispute lifecycle on real pages, reopen and pagination ----
    const disputePage = await brandAdmin.context.newPage();
    await disputePage.goto(brandCoopUrl);
    const disputePanel = disputePage.getByRole('region', {name: '履约争议', exact: true});
    await disputePanel.getByLabel('争议原因', {exact: true}).fill('U05F English page scope disagreement');
    await disputePanel.getByRole('button', {name: '发起争议', exact: true}).click();
    await disputePage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    expect((await f.json(brandAdmin.context, `${brandCooperationPath}/disputes`)).total).toBe(0);
    await disputePanel.getByRole('button', {name: '发起争议', exact: true}).click();
    await disputePage.getByRole('alertdialog').getByRole('button', {name: '确认记录', exact: true}).click();
    await expect(disputePanel.getByText('待解决', {exact: true})).toBeVisible();
    const creatorDisputePage = await creatorAdmin.context.newPage();
    await creatorDisputePage.goto(creatorCoopUrl);
    const creatorDisputePanel = creatorDisputePage.getByRole('region', {name: '履约争议', exact: true});
    await expect(creatorDisputePanel.getByText('待解决', {exact: true})).toBeVisible();
    await creatorDisputePanel.getByLabel('讨论或处理记录', {exact: true}).fill('双方先核对英文页范围');
    await creatorDisputePanel.getByRole('button', {name: '追加讨论', exact: true}).click();
    await creatorDisputePage.getByRole('alertdialog').getByRole('button', {name: '确认记录', exact: true}).click();
    await expect(creatorDisputePanel.getByText('双方先核对英文页范围', {exact: true})).toBeVisible();
    // The brand page must refresh first: the creator note advanced the record
    // version, and resolving from the stale version would correctly 409.
    await disputePanel.getByRole('button', {name: '刷新争议记录', exact: true}).click();
    await expect(disputePanel.getByText('双方先核对英文页范围', {exact: true})).toBeVisible();
    await disputePanel.getByLabel('讨论或处理记录', {exact: true}).fill('U05F first manual resolution');
    await disputePanel.getByRole('button', {name: '记录解决', exact: true}).click();
    await disputePage.getByRole('alertdialog').getByRole('button', {name: '确认记录', exact: true}).click();
    await expect(disputePanel.getByText('已记录解决', {exact: true})).toBeVisible();
    await expect(disputePanel.getByText('人工记录解决（非裁决）', {exact: true})).toBeVisible();
    const resolvedVersion = (await f.json(brandAdmin.context, `${brandCooperationPath}/disputes`)).items[0].version;
    await disputePanel.getByLabel('讨论或处理记录', {exact: true}).fill('U05F reopen for a follow-up question');
    await disputePanel.getByRole('button', {name: '重新打开', exact: true}).click();
    await disputePage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    expect((await f.json(brandAdmin.context, `${brandCooperationPath}/disputes`)).items[0].version).toBe(resolvedVersion);
    await disputePanel.getByRole('button', {name: '重新打开', exact: true}).click();
    await disputePage.getByRole('alertdialog').getByRole('button', {name: '确认记录', exact: true}).click();
    await expect(disputePanel.getByText('待解决', {exact: true})).toBeVisible();
    expect((await f.json(brandOwner.context, brandProjectPath)).archive_blockers).toContain('pending_disputes');
    await arrangePage.goto(`/app/${cw.id}/projects/${projectId}`);
    await expect(arrangePage.getByText('仍有未解决履约争议', {exact: true})).toBeVisible();
    // Pagination through real history: 4 lifecycle entries + 22 notes = 26.
    let disputeRow = (await f.json(brandAdmin.context, `${brandCooperationPath}/disputes`)).items[0];
    for (let index = 0; index < 22; index++) {
      disputeRow = await f.json(creatorOwner.context, `${cooperationPath}/disputes/${disputeRow.id}/notes`, 'POST', {version: disputeRow.version, body: `U05F 分页讨论 ${index}`});
    }
    await disputePanel.getByRole('button', {name: '刷新争议记录', exact: true}).click();
    await expect(disputePanel.getByText('共 26 条记录', {exact: true})).toBeVisible();
    await expect(disputePanel.getByText('U05F 分页讨论 21', {exact: true})).toBeVisible();
    await disputePanel.getByRole('button', {name: '较早记录', exact: true}).click();
    await expect(disputePanel.getByText('U05F first manual resolution', {exact: true})).toBeVisible();
    await disputePanel.getByRole('button', {name: '最新记录', exact: true}).click();
    await expect(disputePanel.getByText('U05F 分页讨论 21', {exact: true})).toBeVisible();
    // Refresh after the API notes so the final resolve uses the current version.
    await disputePanel.getByRole('button', {name: '刷新争议记录', exact: true}).click();
    await expect(disputePanel.getByText('U05F 分页讨论 21', {exact: true})).toBeVisible();
    const viewerDisputePage = await creatorViewer.context.newPage();
    await viewerDisputePage.goto(creatorCoopUrl);
    const viewerPanel = viewerDisputePage.getByRole('region', {name: '履约争议', exact: true});
    await expect(viewerPanel.getByText('当前仅可查阅记录', {exact: true})).toBeVisible();
    await expect(viewerPanel.getByLabel('争议原因', {exact: true})).toHaveCount(0);
    await expect(viewerPanel.getByRole('button', {name: '记录解决', exact: true})).toHaveCount(0);
    await viewerDisputePage.close();
    await disputePanel.getByLabel('讨论或处理记录', {exact: true}).fill('U05F final manual resolution');
    await disputePanel.getByRole('button', {name: '记录解决', exact: true}).click();
    await disputePage.getByRole('alertdialog').getByRole('button', {name: '确认记录', exact: true}).click();
    await expect(disputePanel.getByText('已记录解决', {exact: true})).toBeVisible();
    expect((await f.json(brandOwner.context, brandProjectPath)).archive_blockers).not.toContain('pending_disputes');
    await creatorDisputePage.close();

    // ---- U05-03 (part 2): booking blocker, idempotency, withdraw, stale signatures ----
    // Stale base terms are rejected before any record exists.
    const currentTerms = await f.json(brandAdmin.context, `${brandCooperationPath}/termination`);
    await expectError(brandAdmin.context, 'POST', `${brandCooperationPath}/termination`, {
      base_terms_version: currentTerms.terms_version - 1, reason: 'U05F stale base terms',
    }, 409, 'change_outdated');
    // An active future resource booking on this project blocks the proposal.
    const equipment = await f.json(creatorOwner.context, `${cp}/resources`, 'POST', {request_id: crypto.randomUUID(), name: 'U05F camera', kind: 'equipment'});
    const bookingProject = await f.json(creatorOwner.context, creatorProjectPath);
    const booking = await f.json(creatorOwner.context, `${cp}/resource-bookings`, 'POST', {
      request_id: crypto.randomUUID(), title: 'U05F shoot slot',
      resources: [{id: equipment.id, version: equipment.version}],
      starts_at: '2028-01-23T09:00:00+08:00', ends_at: '2028-01-23T10:00:00+08:00',
      project_id: projectId, project_version: bookingProject.version,
    });
    expect(booking.state).toBe('confirmed');
    await brandCoopPage.reload();
    await terminationPanel.getByLabel('终止原因', {exact: true}).fill('U05F stop with active booking');
    await terminationPanel.getByRole('button', {name: '提出终止合作', exact: true}).click();
    await brandCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认提出', exact: true}).click();
    await expect(brandCoopPage.getByRole('alertdialog').getByRole('alert')).toContainText('仍有有效的资源预约，请先取消本项目相关预约，再提出或确认终止合作。');
    await brandCoopPage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    expect((await f.json(brandAdmin.context, `${brandCooperationPath}/termination`)).record).toBeNull();
    await f.json(creatorOwner.context, `${cp}/resource-bookings/${booking.id}/cancel`, 'POST', {version: booking.version, reason: 'Resolve booking before termination'});
    await terminationPanel.getByRole('button', {name: '提出终止合作', exact: true}).click();
    await brandCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认提出', exact: true}).click();
    await expect(terminationPanel.getByText('待双方确认终止', {exact: true})).toBeVisible();
    let termination = (await f.json(brandAdmin.context, `${brandCooperationPath}/termination`)).record;
    expect(termination.status).toBe('pending');
    // Repeating the identical proposal is idempotent: same record, same version.
    const repeat = await f.json(brandAdmin.context, `${brandCooperationPath}/termination`, 'POST', {
      base_terms_version: termination.base_terms_version, reason: 'U05F stop with active booking',
    });
    expect([repeat.id, repeat.version]).toEqual([termination.id, termination.version]);
    await terminationPanel.getByRole('button', {name: '确认本方终止', exact: true}).click();
    await brandCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认终止', exact: true}).click();
    await expect(terminationPanel.getByText('已确认', {exact: true}).first()).toBeVisible();
    termination = (await f.json(brandAdmin.context, `${brandCooperationPath}/termination`)).record;
    const brandSignedVersion = termination.version;
    // Applied terms change invalidates the pending termination signatures.
    const shiftTerms = await f.json(brandOwner.context, `${brandCooperationPath}/changes`);
    let shift = await f.json(brandOwner.context, `${brandCooperationPath}/changes`, 'POST', {
      base_terms_version: shiftTerms.terms_version, title: 'U05F due shift', reason: 'One more day for the English page',
      scope: shiftTerms.current_scope, delta_amount_minor: 0, new_due_date: '2028-01-25', deliverables: [],
    });
    shift = await f.json(brandOwner.context, `${brandCooperationPath}/changes/${shift.id}/confirm`, 'POST', {version: shift.version});
    shift = await f.json(creatorOwner.context, `${cooperationPath}/changes/${shift.id}/confirm`, 'POST', {version: shift.version});
    expect(shift.status).toBe('applied');
    const creatorCoopPage = await creatorAdmin.context.newPage();
    await creatorCoopPage.goto(creatorCoopUrl);
    const creatorTerminationPanel = creatorCoopPage.getByRole('region', {name: '合作终止', exact: true});
    await creatorTerminationPanel.getByRole('button', {name: '确认本方终止', exact: true}).click();
    await creatorCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认终止', exact: true}).click();
    await expect(creatorCoopPage.getByRole('alertdialog').getByRole('alert')).toContainText('项目约定版本已更新，请先驳回旧变更，再依据最新约定重新提出。');
    await creatorCoopPage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    // Withdraw on the real page keeps the order alive and resets signatures.
    await creatorTerminationPanel.getByRole('button', {name: '刷新终止记录', exact: true}).click();
    await creatorTerminationPanel.getByRole('button', {name: '撤回终止提议', exact: true}).click();
    await creatorCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认撤回', exact: true}).click();
    await expect(creatorTerminationPanel.getByLabel('终止原因', {exact: true})).toBeVisible();
    const withdrawn = (await f.json(creatorAdmin.context, `${cooperationPath}/termination`)).record;
    expect(withdrawn.status).toBe('withdrawn');
    await expectError(creatorAdmin.context, 'POST', `${cooperationPath}/termination/confirm`, {version: withdrawn.version}, 409, 'termination_withdrawn');
    await expectError(creatorAdmin.context, 'POST', `${cooperationPath}/termination/withdraw`, {version: brandSignedVersion}, 409, 'version_conflict');
    // Re-propose on the real page after withdrawal; old signature versions fail.
    const ownerCoopPage = await creatorOwner.context.newPage();
    await ownerCoopPage.goto(creatorCoopUrl);
    const ownerTerminationPanel = ownerCoopPage.getByRole('region', {name: '合作终止', exact: true});
    await ownerTerminationPanel.getByLabel('终止原因', {exact: true}).fill('U05F renewed bilateral stop');
    await ownerTerminationPanel.getByRole('button', {name: '提出终止合作', exact: true}).click();
    await ownerCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认提出', exact: true}).click();
    await expect(ownerTerminationPanel.getByText('待双方确认终止', {exact: true})).toBeVisible();
    termination = (await f.json(creatorOwner.context, `${cooperationPath}/termination`)).record;
    expect([termination.id, termination.status]).toEqual([withdrawn.id, 'pending']);
    expect(termination.brand_confirmed_at).toBeNull();
    expect(termination.creator_confirmed_at).toBeNull();
    await expectError(creatorAdmin.context, 'POST', `${cooperationPath}/termination/confirm`, {version: brandSignedVersion}, 409, 'version_conflict');
    await creatorCoopPage.reload();
    await creatorTerminationPanel.getByRole('button', {name: '确认本方终止', exact: true}).click();
    await creatorCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认终止', exact: true}).click();
    await expect(creatorTerminationPanel.getByText('已确认', {exact: true}).first()).toBeVisible();
    // Demoting the first signer invalidates the second signature.
    const members = await f.json(creatorOwner.context, `${cp}/members`);
    const adminMembership = members.items.find((row: {user_id: string}) => row.user_id === creatorAdmin.user.id);
    expect((await f.json(creatorOwner.context, `${cp}/members/${adminMembership.id}`, 'PATCH', {role: 'member'})).role).toBe('member');
    await brandCoopPage.reload();
    await terminationPanel.getByRole('button', {name: '确认本方终止', exact: true}).click();
    await brandCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认终止', exact: true}).click();
    await expect(brandCoopPage.getByRole('alertdialog').getByRole('alert')).toContainText('此前确认人的管理权限已失效，请撤回提议并由当前负责人重新确认。');
    await brandCoopPage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    expect((await f.json(brandAdmin.context, `${brandCooperationPath}/termination`)).record.status).toBe('pending');
    await terminationPanel.getByRole('button', {name: '刷新终止记录', exact: true}).click();
    await terminationPanel.getByRole('button', {name: '撤回终止提议', exact: true}).click();
    await brandCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认撤回', exact: true}).click();
    await expect(terminationPanel.getByLabel('终止原因', {exact: true})).toBeVisible();
    // Current managers re-propose and both sign; termination applies.
    await ownerCoopPage.reload();
    await ownerTerminationPanel.getByLabel('终止原因', {exact: true}).fill('U05F final bilateral stop');
    await ownerTerminationPanel.getByRole('button', {name: '提出终止合作', exact: true}).click();
    await ownerCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认提出', exact: true}).click();
    await ownerTerminationPanel.getByRole('button', {name: '确认本方终止', exact: true}).click();
    await ownerCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认终止', exact: true}).click();
    await expect(ownerTerminationPanel.getByText('已确认', {exact: true}).first()).toBeVisible();
    await brandCoopPage.reload();
    await terminationPanel.getByRole('button', {name: '确认本方终止', exact: true}).click();
    await brandCoopPage.getByRole('alertdialog').getByRole('button', {name: '确认终止', exact: true}).click();
    await expect(terminationPanel.getByText('已双边确认终止', {exact: true})).toBeVisible();
    await expect(terminationPanel.getByText('U05F final bilateral stop', {exact: true})).toBeVisible();
    const finalTermination = (await f.json(brandAdmin.context, `${brandCooperationPath}/termination`)).record;
    expect(finalTermination.status).toBe('terminated');
    // The allocation deliverable is the image item (0 accepted): retain 0, release 2.
    expect([finalTermination.retained_quantity, finalTermination.released_quantity]).toEqual([0, 2]);
    const facts = terminationPanel.locator('dl.coop-facts');
    await expect(facts.locator('div').filter({hasText: '保留已验收数量'}).locator('dd')).toHaveText('0');
    await expect(facts.locator('div').filter({hasText: '释放未履行分配'}).locator('dd')).toHaveText('2');

    // ---- U05-03 (part 3): post-termination writes are read-only on pages and API ----
    await arrangePage.goto(`/app/${cw.id}/projects/${projectId}`);
    await expect(arrangePage.getByText('合作已终止，制作区只读', {exact: true})).toBeVisible();
    await expect(arrangePage.getByRole('button', {name: '新建制作任务', exact: true})).toHaveCount(0);
    await expect(arrangePage.getByRole('button', {name: '确认本方收尾', exact: true})).toHaveCount(0);
    const lockedCreatorProject = await f.json(creatorOwner.context, creatorProjectPath);
    expect(lockedCreatorProject.read_only).toBe(true);
    const terminatedTerms = await f.json(creatorOwner.context, `${cooperationPath}/changes`);
    expect(terminatedTerms.locked).toBe(true);
    await expectError(creatorOwner.context, 'POST', `${creatorProjectPath}/tasks`, {
      project_version: lockedCreatorProject.version, title: 'U05F blocked task', due_date: '2028-01-25',
      assignee_id: creatorOwner.user.id, deliverable_id: englishDelivery.id,
    }, 409, 'cooperation_terminated');
    await expectError(creatorOwner.context, 'POST', `${creatorProjectPath}/complete`, {version: lockedCreatorProject.version}, 409, 'cooperation_terminated');
    await expectError(brandOwner.context, 'POST', `${brandProjectPath}/archive`, {version: (await f.json(brandOwner.context, brandProjectPath)).version}, 409, 'cooperation_terminated');
    await expectError(brandOwner.context, 'POST', `${brandCooperationPath}/changes`, {
      base_terms_version: terminatedTerms.terms_version, title: 'U05F blocked change', reason: 'Must be rejected',
      scope: 'post-termination scope', delta_amount_minor: 100, new_due_date: null, deliverables: [],
    }, 409, 'cooperation_terminated');
    const terminatedCoop = await f.json(brandAdmin.context, brandCooperationPath);
    await expectError(brandAdmin.context, 'POST', `${brandCooperationPath}/disputes`, {
      reason: 'U05F post-termination dispute', cooperation_version: terminatedCoop.version, request_id: crypto.randomUUID(),
    }, 409, 'dispute_read_only');
    expect((await f.json(brandAdmin.context, `${brandCooperationPath}/disputes`)).can_write).toBe(false);
    await disputePage.reload();
    await expect(disputePanel.getByText('当前仅可查阅记录', {exact: true})).toBeVisible();
    await expect(disputePanel.getByLabel('争议原因', {exact: true})).toHaveCount(0);
    // Accepted English proof and private ledgers survive termination unchanged.
    const finalProject = await f.json(brandOwner.context, brandProjectPath);
    expect(finalProject.deliverables.find((item: {id: string}) => item.id === englishDelivery.id).accepted_quantity).toBe(1);
    expect((await f.json(brandAdmin.context, brandFinanceProject)).summary.paid_minor).toBe(11000);
    // creatorAdmin was demoted to member earlier, so the owner reads the ledger;
    // the demoted admin must now be denied (backend stays authoritative).
    expect((await f.json(creatorOwner.context, creatorFinanceProject)).summary.received_minor).toBe(1000);
    await expectError(creatorAdmin.context, 'GET', creatorFinanceProject, undefined, 403, 'forbidden');
    await proposePage.close();
    await arrangePage.close();
    await brandCoopPage.close();
    await creatorCoopPage.close();
    await ownerCoopPage.close();
    await disputePage.close();
  } finally {
    await f.close();
  }
});
