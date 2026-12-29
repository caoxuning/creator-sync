import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

test('U04 detail page: draft version conflict, versioned export, submit, feedback, return, revise and acceptance', async ({browser}) => {
  test.setTimeout(180000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('U04 brand owner');
    const creatorOwner = await f.account('U04 creator owner');
    const bw = await f.json(brandOwner.context, '/workspaces', 'POST', {name: 'U04 brand workspace', kind: 'client'});
    const cw = await f.json(creatorOwner.context, '/workspaces', 'POST', {name: 'U04 creator workspace', kind: 'creator'});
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
    const brandMember = await invite(brandOwner, bp, 'member', 'U04 brand member');
    const brandViewer = await invite(brandOwner, bp, 'viewer', 'U04 brand viewer');
    const brandAdmin = await invite(brandOwner, bp, 'admin', 'U04 brand admin');
    const creatorMember = await invite(creatorOwner, cp, 'member', 'U04 creator member');
    const creatorViewer = await invite(creatorOwner, cp, 'viewer', 'U04 creator viewer');
    const creatorAdmin = await invite(creatorOwner, cp, 'admin', 'U04 creator admin');

    const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', {name: 'U04 brand'});
    const product = await f.json(brandOwner.context, `${bp}/catalog/products`, 'POST', {
      brand_id: brandRow.id, name: 'U04 product', description: 'U04 synthetic product',
    });
    const uploaded = await brandOwner.context.request.post(f.apiBase + `/api/v1${bp}/catalog/media`, {
      headers,
      multipart: {
        brand_id: brandRow.id, product_id: product.id,
        file: {name: 'u04-reference.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/mountain.jpg')},
      },
    });
    expect(uploaded.status()).toBe(201);
    const image = await uploaded.json();
    const partner = await f.json(brandOwner.context, `${bp}/brand/partners`, 'POST', {name: 'U04 studio', kind: 'team', specialty: '', contact: '', notes: ''});
    let brief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, product_id: product.id, reference_media_ids: [image.id], title: 'U04 detail page brief',
      objective: 'U04 detail page production', requirements: 'Use the shared source only', audience: '',
      channel: 'website', content_type: 'detail_page', quantity: 1, due_date: '2028-01-20', budget_minor: 20000,
    });
    brief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', {version: brief.version, status: 'ready'});
    let cooperation = await f.json(brandOwner.context, `${bp}/cooperations`, 'POST', {
      brief_id: brief.id, partner_id: partner.id, creator_workspace_id: cw.id, brief_version: brief.version,
      share_product_facts: false, shared_media_ids: [image.id],
    });
    const cooperationPath = `${cp}/cooperations/${cooperation.id}`;
    cooperation = await f.json(creatorOwner.context, cooperationPath + '/respond', 'POST', {version: cooperation.version, decision: 'accepted'});
    cooperation = await f.json(creatorOwner.context, cooperationPath + '/quotes', 'POST', {
      version: cooperation.version, quantity: 1, amount_minor: 12000, due_date: '2028-01-19',
      scope: 'U04 detail page', revision_limit: 2, notes: '',
    });
    cooperation = await f.json(creatorOwner.context, cooperationPath + `/quotes/${cooperation.quotes[0].id}/submit`, 'POST', {version: cooperation.version});
    const quote = cooperation.quotes[0];
    cooperation = await f.json(brandOwner.context, `${bp}/cooperations/${cooperation.id}/quotes/${quote.id}/confirm`, 'POST', {
      version: cooperation.version, brief_version: brief.version, quote_version: quote.version,
    });
    const projectId = cooperation.project_id;
    const projectPath = `${cp}/production/projects/${projectId}`;
    const brandProjectPath = `${bp}/brand/projects/${projectId}`;
    const project = await f.json(creatorOwner.context, projectPath);
    const task = await f.json(creatorOwner.context, projectPath + '/tasks', 'POST', {
      project_version: project.version, title: 'U04 detail page task', specification: 'Use shared U04 sources',
      assignee_id: creatorMember.user.id, due_date: '2028-01-18', deliverable_id: project.deliverables[0].id,
    });
    const pagePath = `${projectPath}/tasks/${task.id}/page`;
    const pageContent = (title: string, text: string) => ({
      title,
      blocks: [
        {id: crypto.randomUUID(), type: 'heading', text: 'U04 heading', level: 2},
        {id: crypto.randomUUID(), type: 'text', text},
        {id: crypto.randomUUID(), type: 'image', kind: 'shared', media_id: image.id, alt: 'U04 shared source', caption: 'U04 caption'},
        {id: crypto.randomUUID(), type: 'parameters', rows: [{key: '材质', value: 'U04 source only', unit: ''}]},
      ],
    });
    const command = (state: any) => ({
      version: state.version, task_version: state.task_version, project_version: state.project_version, source_version: state.source_version,
    });
    let pageState = await f.json(creatorMember.context, pagePath);
    const taskEvidence = await f.json(creatorMember.context, pagePath + '/evidence');
    expect(taskEvidence.mode).toBe('lexical_baseline');
    expect(taskEvidence.source_version).toBe(pageState.source_version);
    expect((await brandOwner.context.request.get(f.apiBase + `/api/v1${pagePath}/evidence`)).status()).not.toBe(200);
    const brandProject = await f.json(brandOwner.context, brandProjectPath);
    await expectError(brandOwner.context, 'POST', brandProjectPath + '/sources', {
      version: brandProject.version, product_id: product.id, sku_id: null, reference_media_ids: [image.id],
      reason: 'U04 source snapshot changed',
    }, 409, 'bilateral_change_required');
    const internalProduct = await f.json(brandOwner.context, `${bp}/catalog/products`, 'POST', {
      brand_id: brandRow.id, name: 'U04 internal product', description: 'U04 internal source product',
    });
    let internalBrief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, product_id: product.id, reference_media_ids: [image.id], title: 'U04 internal detail brief',
      objective: 'U04 internal source correction', requirements: 'Preserve the original brief snapshot', audience: '',
      channel: 'website', content_type: 'detail_page', quantity: 1, due_date: '2028-01-20', budget_minor: 10000,
    });
    internalBrief = await f.json(brandOwner.context, `${bp}/brand/briefs/${internalBrief.id}`, 'PATCH', {
      version: internalBrief.version, status: 'ready',
    });
    const internalProposal = await f.json(brandOwner.context, `${bp}/brand/briefs/${internalBrief.id}/proposals`, 'POST', {
      partner_id: partner.id, amount_minor: 10000, due_date: '2028-01-20', notes: '',
    });
    internalBrief = await f.json(brandOwner.context, `${bp}/brand/briefs/${internalBrief.id}`);
    let internalProject = await f.json(brandOwner.context, `${bp}/brand/briefs/${internalBrief.id}/start-project`, 'POST', {
      version: internalBrief.version, proposal_id: internalProposal.id, proposal_version: internalProposal.version,
    });
    expect(internalProject.source_version).toBe(1);
    expect(internalProject.current_source_snapshot.product.id).toBe(product.id);
    const internalScopeSnapshot = internalProject.scope_snapshot;
    internalProject = await f.json(brandOwner.context, `${bp}/brand/projects/${internalProject.id}/sources`, 'POST', {
      version: internalProject.version, product_id: internalProduct.id, sku_id: null, reference_media_ids: [],
      reason: 'U04 internal source correction',
    });
    expect(internalProject.source_version).toBe(2);
    expect(internalProject.current_source_snapshot.product.id).toBe(internalProduct.id);
    expect(internalProject.scope_snapshot).toEqual(internalScopeSnapshot);
    await expectError(creatorMember.context, 'POST', pagePath + '/draft', {
      ...command(pageState), source_version: pageState.source_version + 1,
      content: pageContent('U04 stale source', 'U04 stale source'),
    }, 409, 'page_source_conflict');
    let saved = await f.json(creatorMember.context, pagePath + '/draft', 'POST', {
      ...command(pageState), content: pageContent('U04 detail page v1', 'U04 original text'),
    });
    const staleCommand = command(saved);
    pageState = await f.json(creatorMember.context, pagePath);
    saved = await f.json(creatorMember.context, pagePath + '/draft', 'POST', {
      ...command(pageState), content: pageContent('U04 detail page v1', 'U04 revised draft before snapshot'),
    });
    await expectError(creatorMember.context, 'POST', pagePath + '/versions', {...staleCommand, request_id: crypto.randomUUID()}, 409, 'page_version_conflict');
    let versioned = await f.json(creatorMember.context, pagePath + '/versions', 'POST', {
      ...command(saved), request_id: crypto.randomUUID(),
    });
    const versionId = versioned.versions[0].id;
    expect(versioned.versions[0].content.title).toBe('U04 detail page v1');
    const html = await creatorViewer.context.request.get(f.apiBase + `/api/v1${pagePath}/versions/${versionId}/export/html`, {headers});
    const zip = await creatorViewer.context.request.get(f.apiBase + `/api/v1${pagePath}/versions/${versionId}/export/zip`, {headers});
    expect(html.status()).toBe(200);
    expect(zip.status()).toBe(200);
    expect(html.headers()['content-disposition']).toContain('attachment');
    expect(zip.headers()['content-disposition']).toContain('attachment');
    expect(await html.text()).toContain('U04 detail page v1');

    pageState = await f.json(creatorMember.context, pagePath);
    const submitPayload = {...command(pageState), request_id: crypto.randomUUID(), note: 'U04 formal page'};
    for (const person of [creatorMember, creatorViewer]) {
      await expectError(person.context, 'POST', `${pagePath}/versions/${versionId}/submit`, submitPayload, 403, 'forbidden');
    }
    const submitPage = await creatorAdmin.context.newPage();
    await submitPage.goto(`/app/${cw.id}/projects/${projectId}/pages/${task.id}`);
    await submitPage.getByLabel('查看版本', {exact: true}).selectOption(versionId);
    const submitReply = submitPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/versions/${versionId}/submit`));
    await submitPage.getByRole('button', {name: '正式提交详情页', exact: true}).click();
    await submitPage.getByRole('alertdialog').getByRole('button', {name: '确认正式提交', exact: true}).click();
    expect((await submitReply).ok()).toBeTruthy();
    await expect(submitPage.getByRole('alertdialog')).toHaveCount(0);
    await submitPage.close();
    const submittedProject = await f.json(creatorAdmin.context, projectPath);
    const submittedTask = submittedProject.tasks.find((row: {id: string}) => row.id === task.id);
    const brandTaskId = submittedTask.brand_task_id;
    const submissionId = submittedTask.submissions[submittedTask.submissions.length - 1].id;
    const brandFeedbackPath = `${brandProjectPath}/tasks/${brandTaskId}/submissions/${submissionId}/feedback`;
    const creatorFeedbackPath = `${projectPath}/tasks/${task.id}/submissions/${submissionId}/feedback`;
    const brandFeedback = await f.json(brandMember.context, brandFeedbackPath);
    const feedbackBody = {
      task_version: brandFeedback.task_version, project_version: brandFeedback.project_version,
      request_id: crypto.randomUUID(), target: {kind: 'block', block_id: brandFeedback.blocks[0].id}, comment: 'U04 brand member feedback',
    };
    await expectError(brandViewer.context, 'POST', brandFeedbackPath, feedbackBody, 403, 'forbidden');
    const feedbackPage = await brandMember.context.newPage();
    await feedbackPage.goto(`/app/${bw.id}/projects/${projectId}?task=${brandTaskId}`);
    await feedbackPage.getByRole('button', {name: '批注与处理', exact: true}).click();
    await feedbackPage.getByLabel('批注目标', {exact: true}).selectOption('block');
    await feedbackPage.getByLabel('批注区块', {exact: true}).selectOption(brandFeedback.blocks[0].id);
    await feedbackPage.getByLabel('批注意见', {exact: true}).fill('U04 brand member feedback');
    const feedbackPosted = feedbackPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/feedback'));
    await feedbackPage.getByRole('button', {name: '添加批注', exact: true}).click();
    await feedbackPage.getByRole('alertdialog').getByRole('button', {name: '确认添加批注', exact: true}).click();
    const feedbackResponse = await feedbackPosted;
    expect(feedbackResponse.ok()).toBeTruthy();
    await feedbackResponse.finished();
    await expect(feedbackPage.getByText('U04 brand member feedback', {exact: true})).toBeVisible();
    await feedbackPage.close();
    const creatorFeedbackPage = await creatorMember.context.newPage();
    await creatorFeedbackPage.goto(`/app/${cw.id}/projects/${projectId}?task=${task.id}`);
    await creatorFeedbackPage.getByRole('button', {name: '批注与处理', exact: true}).click();
    const creatorFeedbackPanel = creatorFeedbackPage.getByRole('region', {name: '交付版本批注', exact: true});
    await creatorFeedbackPanel.getByLabel('处理说明', {exact: true}).fill('U04 addressed by creator member');
    const addressedReply = creatorFeedbackPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/status'));
    await creatorFeedbackPanel.getByRole('button', {name: '标记已处理', exact: true}).click();
    await creatorFeedbackPage.getByRole('alertdialog').getByRole('button', {name: '确认标记已处理', exact: true}).click();
    expect((await addressedReply).ok()).toBeTruthy();
    await creatorFeedbackPanel.getByText('处理记录（1）', {exact: true}).click();
    await expect(creatorFeedbackPanel.getByText('U04 addressed by creator member', {exact: true})).toBeVisible();
    await creatorFeedbackPage.close();
    expect((await f.json(creatorMember.context, creatorFeedbackPath)).items[0].status).toBe('addressed');
    const viewerFeedbackPage = await creatorViewer.context.newPage();
    await viewerFeedbackPage.goto(`/app/${cw.id}/projects/${projectId}?task=${task.id}`);
    await viewerFeedbackPage.getByRole('button', {name: '批注与处理', exact: true}).click();
    const viewerFeedbackPanel = viewerFeedbackPage.getByRole('region', {name: '交付版本批注', exact: true});
    await expect(viewerFeedbackPanel).toContainText('U04 brand member feedback');
    await expect(viewerFeedbackPanel.getByRole('button', {name: '标记已处理', exact: true})).toHaveCount(0);
    await expect(viewerFeedbackPage.getByRole('button', {name: '添加批注', exact: true})).toHaveCount(0);
    await viewerFeedbackPage.close();
    const viewerFeedback = await f.json(creatorViewer.context, creatorFeedbackPath);
    expect(viewerFeedback.items[0].can_address).toBe(false);
    await expectError(creatorViewer.context, 'POST', `${creatorFeedbackPath}/${viewerFeedback.items[0].id}/status`, {
      task_version: viewerFeedback.task_version, project_version: viewerFeedback.project_version,
      version: viewerFeedback.items[0].version, status: 'addressed', note: 'viewer should not write',
    }, 403, 'forbidden');
    const resolvedFeedbackPage = await brandMember.context.newPage();
    await resolvedFeedbackPage.goto(`/app/${bw.id}/projects/${projectId}?task=${brandTaskId}`);
    await resolvedFeedbackPage.getByRole('button', {name: '批注与处理', exact: true}).click();
    const resolvedFeedbackPanel = resolvedFeedbackPage.getByRole('region', {name: '交付版本批注', exact: true});
    const resolvedReply = resolvedFeedbackPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/status'));
    await resolvedFeedbackPanel.getByRole('button', {name: '解决批注', exact: true}).click();
    await resolvedFeedbackPage.getByRole('alertdialog').getByRole('button', {name: '确认解决批注', exact: true}).click();
    expect((await resolvedReply).ok()).toBeTruthy();
    await expect(resolvedFeedbackPage.getByRole('alertdialog')).toHaveCount(0);
    const reopenReply = resolvedFeedbackPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/status'));
    await resolvedFeedbackPanel.getByRole('button', {name: '重新打开', exact: true}).click();
    await resolvedFeedbackPage.getByRole('alertdialog').getByRole('button', {name: '确认重新打开', exact: true}).click();
    expect((await reopenReply).ok()).toBeTruthy();
    await expect(resolvedFeedbackPage.getByRole('alertdialog')).toHaveCount(0);
    expect((await f.json(brandOwner.context, brandFeedbackPath)).items[0].status).toBe('open');
    const resolveAgainReply = resolvedFeedbackPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/status'));
    await resolvedFeedbackPanel.getByRole('button', {name: '解决批注', exact: true}).click();
    await resolvedFeedbackPage.getByRole('alertdialog').getByRole('button', {name: '确认解决批注', exact: true}).click();
    expect((await resolveAgainReply).ok()).toBeTruthy();
    await expect(resolvedFeedbackPage.getByRole('alertdialog')).toHaveCount(0);
    await resolvedFeedbackPage.close();
    const finalFeedback = await f.json(brandOwner.context, brandFeedbackPath);
    expect(finalFeedback.items[0].status).toBe('resolved');
    expect(finalFeedback.items[0].events.map((event: {to_status: string}) => event.to_status)).toEqual(['addressed', 'resolved', 'open', 'resolved']);
    // Creator member raises block feedback through the real page; the brand side addresses it.
    const creatorCreatePage = await creatorMember.context.newPage();
    await creatorCreatePage.goto(`/app/${cw.id}/projects/${projectId}?task=${task.id}`);
    await creatorCreatePage.getByRole('button', {name: '批注与处理', exact: true}).click();
    const creatorCreatePanel = creatorCreatePage.getByRole('region', {name: '交付版本批注', exact: true});
    await creatorCreatePanel.getByLabel('批注目标', {exact: true}).selectOption('block');
    await creatorCreatePanel.getByLabel('批注区块', {exact: true}).selectOption(brandFeedback.blocks[1].id);
    await creatorCreatePanel.getByLabel('批注意见', {exact: true}).fill('U04 creator block feedback');
    const creatorFeedbackPosted = creatorCreatePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/feedback'));
    await creatorCreatePanel.getByRole('button', {name: '添加批注', exact: true}).click();
    await creatorCreatePage.getByRole('alertdialog').getByRole('button', {name: '确认添加批注', exact: true}).click();
    const creatorFeedbackResponse = await creatorFeedbackPosted;
    expect(creatorFeedbackResponse.ok()).toBeTruthy();
    await creatorFeedbackResponse.finished();
    await expect(creatorCreatePanel.getByText('U04 creator block feedback', {exact: true})).toBeVisible();
    await creatorCreatePage.close();
    const afterCreatorFeedback = await f.json(creatorMember.context, creatorFeedbackPath);
    const creatorFeedbackItem = afterCreatorFeedback.items.find((row: {comment: string}) => row.comment === 'U04 creator block feedback');
    expect(creatorFeedbackItem).toMatchObject({author_side: 'creator', status: 'open', version: 1, target: {kind: 'block', block_id: brandFeedback.blocks[1].id}});
    expect(creatorFeedbackItem.events).toEqual([]);
    const brandViewerFeedbackPage = await brandViewer.context.newPage();
    await brandViewerFeedbackPage.goto(`/app/${bw.id}/projects/${projectId}?task=${brandTaskId}`);
    await brandViewerFeedbackPage.getByRole('button', {name: '批注与处理', exact: true}).click();
    const brandViewerFeedbackPanel = brandViewerFeedbackPage.getByRole('region', {name: '交付版本批注', exact: true});
    await expect(brandViewerFeedbackPanel.getByText('U04 creator block feedback', {exact: true})).toBeVisible();
    await expect(brandViewerFeedbackPanel.getByText('此版本只读', {exact: true})).toBeVisible();
    await expect(brandViewerFeedbackPanel.getByRole('button', {name: '标记已处理', exact: true})).toHaveCount(0);
    await expect(brandViewerFeedbackPage.getByRole('button', {name: '添加批注', exact: true})).toHaveCount(0);
    await brandViewerFeedbackPage.close();
    // Two real pages hold the same feedback: the first addresses it, the second keeps stale state and confirms a stale action.
    const addressPage = await brandMember.context.newPage();
    const stalePage = await brandAdmin.context.newPage();
    for (const page of [addressPage, stalePage]) {
      await page.goto(`/app/${bw.id}/projects/${projectId}?task=${brandTaskId}`);
      await page.getByRole('button', {name: '批注与处理', exact: true}).click();
      const panel = page.getByRole('region', {name: '交付版本批注', exact: true});
      await expect(panel.getByText('U04 creator block feedback', {exact: true})).toBeVisible();
      await expect(panel.getByRole('button', {name: '标记已处理', exact: true})).toBeVisible();
    }
    const addressPanel = addressPage.getByRole('region', {name: '交付版本批注', exact: true});
    const stalePanel = stalePage.getByRole('region', {name: '交付版本批注', exact: true});
    await addressPanel.getByLabel('处理说明', {exact: true}).fill('U04 brand addressed creator feedback');
    const creatorAddressReply = addressPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/status'));
    await addressPanel.getByRole('button', {name: '标记已处理', exact: true}).click();
    await addressPage.getByRole('alertdialog').getByRole('button', {name: '确认标记已处理', exact: true}).click();
    expect((await creatorAddressReply).ok()).toBeTruthy();
    await expect(addressPage.getByRole('alertdialog')).toHaveCount(0);
    await expect(addressPanel.locator('li.sf-item', {hasText: 'U04 creator block feedback'})).toContainText('已处理');
    // The second page still exposes the old action because it has not refreshed after the first page's write.
    await expect(stalePanel.getByRole('button', {name: '标记已处理', exact: true})).toBeVisible();
    await stalePanel.getByLabel('处理说明', {exact: true}).fill('U04 stale brand action');
    const staleReply = stalePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/status'));
    await stalePanel.getByRole('button', {name: '标记已处理', exact: true}).click();
    const staleDialog = stalePage.getByRole('alertdialog');
    await expect(staleDialog).toBeVisible();
    await staleDialog.getByRole('button', {name: '确认标记已处理', exact: true}).click();
    const staleResponse = await staleReply;
    expect(staleResponse.status()).toBe(409);
    expect((await staleResponse.json()).error.code).toBe('feedback_version_conflict');
    await expect(staleDialog.getByRole('alert')).toContainText('任务、项目或批注版本已变化');
    await expect(staleDialog.getByRole('alert')).toContainText('本次确认已停用，输入保留，正在刷新');
    await expect(staleDialog.getByRole('button', {name: '确认标记已处理', exact: true})).toBeDisabled();
    await expect(stalePage.getByLabel('处理说明', {exact: true})).toHaveValue('U04 stale brand action');
    await staleDialog.getByRole('button', {name: '取消', exact: true}).click();
    await expect(staleDialog).toHaveCount(0);
    await expect(stalePanel.getByRole('button', {name: '标记已处理', exact: true})).toHaveCount(0);
    await expect(stalePanel.locator('li.sf-item', {hasText: 'U04 creator block feedback'})).toContainText('已处理');
    await expect(stalePage.getByLabel('处理说明', {exact: true})).toHaveValue('U04 stale brand action');
    await addressPage.close();
    await stalePage.close();
    const afterStale = await f.json(brandOwner.context, brandFeedbackPath);
    const addressedFeedback = afterStale.items.find((row: {comment: string}) => row.comment === 'U04 creator block feedback');
    expect(addressedFeedback.status).toBe('addressed');
    expect(addressedFeedback.version).toBe(2);
    expect(addressedFeedback.events.map((event: {to_status: string}) => event.to_status)).toEqual(['addressed']);
    expect(addressedFeedback.events[0].note).toBe('U04 brand addressed creator feedback');
    // The creator member closes the loop by resolving the feedback it raised.
    const creatorResolvePage = await creatorMember.context.newPage();
    await creatorResolvePage.goto(`/app/${cw.id}/projects/${projectId}?task=${task.id}`);
    await creatorResolvePage.getByRole('button', {name: '批注与处理', exact: true}).click();
    const creatorResolvePanel = creatorResolvePage.getByRole('region', {name: '交付版本批注', exact: true});
    const creatorResolveItem = creatorResolvePanel.locator('li.sf-item', {hasText: 'U04 creator block feedback'});
    await expect(creatorResolveItem).toContainText('已处理');
    const creatorResolveReply = creatorResolvePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/status'));
    await creatorResolveItem.getByRole('button', {name: '解决批注', exact: true}).click();
    await creatorResolvePage.getByRole('alertdialog').getByRole('button', {name: '确认解决批注', exact: true}).click();
    expect((await creatorResolveReply).ok()).toBeTruthy();
    await expect(creatorResolvePage.getByRole('alertdialog')).toHaveCount(0);
    await expect(creatorResolveItem).toContainText('已解决');
    await creatorResolvePage.close();
    const resolvedCreatorFeedback = await f.json(creatorMember.context, creatorFeedbackPath);
    const resolvedCreatorItem = resolvedCreatorFeedback.items.find((row: {comment: string}) => row.comment === 'U04 creator block feedback');
    expect(resolvedCreatorItem.status).toBe('resolved');
    expect(resolvedCreatorItem.events.map((event: {side: string; to_status: string}) => [event.side, event.to_status])).toEqual([['brand', 'addressed'], ['creator', 'resolved']]);
    // U04-03: the same formal submission also carries an image-region annotation with pointer selection,
    // keyboard percentages, explicit confirmation, opposite-party handling and drift-free reloads.
    const regionBrandPage = await brandAdmin.context.newPage();
    await regionBrandPage.setViewportSize({width: 1440, height: 900});
    await regionBrandPage.goto(`/app/${bw.id}/projects/${projectId}?task=${brandTaskId}`);
    await regionBrandPage.getByRole('button', {name: '批注与处理', exact: true}).click();
    const regionBrandPanel = regionBrandPage.getByRole('region', {name: '交付版本批注', exact: true});
    const regionWorkspace = await f.json(brandAdmin.context, brandFeedbackPath);
    expect(regionWorkspace.images).toHaveLength(1);
    await regionBrandPanel.getByLabel('批注目标', {exact: true}).selectOption('image');
    await regionBrandPanel.getByLabel('批注图片', {exact: true}).selectOption(regionWorkspace.images[0].id);
    const regionFrame = regionBrandPanel.getByTestId('feedback-image-frame');
    const regionImg = regionFrame.locator('img');
    await expect.poll(() => regionImg.evaluate(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)).toBe(true);
    await regionFrame.scrollIntoViewIfNeeded();
    const regionBounds = await regionFrame.boundingBox();
    expect(regionBounds).not.toBeNull();
    const regionNatural = await regionImg.evaluate(image => ({width: (image as HTMLImageElement).naturalWidth, height: (image as HTMLImageElement).naturalHeight}));
    const regionScale = Math.min(regionBounds!.width / regionNatural.width, regionBounds!.height / regionNatural.height);
    const regionWidth = regionNatural.width * regionScale, regionHeight = regionNatural.height * regionScale;
    const regionLeft = regionBounds!.x + (regionBounds!.width - regionWidth) / 2, regionTop = regionBounds!.y + (regionBounds!.height - regionHeight) / 2;
    await regionBrandPage.mouse.move(regionLeft + regionWidth * 0.2, regionTop + regionHeight * 0.15);
    await regionBrandPage.mouse.down();
    await regionBrandPage.mouse.move(regionLeft + regionWidth * 0.55, regionTop + regionHeight * 0.55, {steps: 8});
    await regionBrandPage.mouse.up();
    await expect(regionBrandPanel.getByTestId('feedback-selected-region')).toBeVisible();
    expect(Number(await regionBrandPanel.getByLabel('区域 X (%)', {exact: true}).inputValue())).toBeCloseTo(20, 0);
    expect(Number(await regionBrandPanel.getByLabel('区域宽度 (%)', {exact: true}).inputValue())).toBeCloseTo(35, 0);
    for (const [label, value] of [['区域 X (%)', '20'], ['区域 Y (%)', '15'], ['区域宽度 (%)', '35'], ['区域高度 (%)', '40']] as const) {
      await regionBrandPanel.getByLabel(label, {exact: true}).fill(value);
    }
    await regionBrandPanel.getByLabel('批注意见', {exact: true}).fill('U04 image region feedback');
    await regionBrandPanel.getByRole('button', {name: '添加批注', exact: true}).click();
    await regionBrandPage.getByRole('alertdialog').getByRole('button', {name: '取消', exact: true}).click();
    expect((await f.json(brandAdmin.context, brandFeedbackPath)).items.some((row: {comment: string}) => row.comment === 'U04 image region feedback')).toBe(false);
    const regionCreateReply = regionBrandPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/feedback'));
    await regionBrandPanel.getByRole('button', {name: '添加批注', exact: true}).click();
    await regionBrandPage.getByRole('alertdialog').getByRole('button', {name: '确认添加批注', exact: true}).click();
    expect((await regionCreateReply).ok()).toBeTruthy();
    await expect(regionBrandPage.getByRole('alertdialog')).toHaveCount(0);
    const regionSaved = await f.json(brandAdmin.context, brandFeedbackPath);
    const regionItem = regionSaved.items.find((row: {comment: string}) => row.comment === 'U04 image region feedback');
    expect(regionItem.target).toMatchObject({kind: 'image', resource_id: regionWorkspace.images[0].id, x: 0.2, y: 0.15, width: 0.35, height: 0.4});
    const regionBrandItem = regionBrandPanel.locator('li.sf-item', {hasText: 'U04 image region feedback'});
    await expect(regionBrandItem).toContainText('图片区域');
    // The creator member sees the identical region on the same submission and addresses it on the real page.
    const regionCreatorPage = await creatorMember.context.newPage();
    await regionCreatorPage.goto(`/app/${cw.id}/projects/${projectId}?task=${task.id}`);
    await regionCreatorPage.getByRole('button', {name: '批注与处理', exact: true}).click();
    const regionCreatorPanel = regionCreatorPage.getByRole('region', {name: '交付版本批注', exact: true});
    const regionCreatorItem = regionCreatorPanel.locator('li.sf-item', {hasText: 'U04 image region feedback'});
    await expect(regionCreatorItem).toContainText('图片区域');
    const regionCreatorState = await f.json(creatorMember.context, creatorFeedbackPath);
    expect(regionCreatorState.items.find((row: {id: string}) => row.id === regionItem.id).target).toEqual(regionItem.target);
    await regionCreatorPanel.getByLabel('批注图片', {exact: true}).selectOption(regionWorkspace.images[0].id);
    await expect(regionCreatorPanel.getByTestId('feedback-image-frame').locator('img')).toBeVisible();
    await regionCreatorPanel.getByLabel('处理说明', {exact: true}).fill('U04 region addressed by creator');
    const regionAddressReply = regionCreatorPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/status'));
    await regionCreatorItem.getByRole('button', {name: '标记已处理', exact: true}).click();
    await regionCreatorPage.getByRole('alertdialog').getByRole('button', {name: '确认标记已处理', exact: true}).click();
    expect((await regionAddressReply).ok()).toBeTruthy();
    await expect(regionCreatorItem).toContainText('已处理');
    // The creator viewer reads the same region without any write controls.
    const regionViewerPage = await creatorViewer.context.newPage();
    await regionViewerPage.goto(`/app/${cw.id}/projects/${projectId}?task=${task.id}`);
    await regionViewerPage.getByRole('button', {name: '批注与处理', exact: true}).click();
    const regionViewerPanel = regionViewerPage.getByRole('region', {name: '交付版本批注', exact: true});
    await expect(regionViewerPanel.locator('li.sf-item', {hasText: 'U04 image region feedback'})).toContainText('已处理');
    await expect(regionViewerPanel.getByText('此版本只读', {exact: true})).toBeVisible();
    await expect(regionViewerPanel.getByRole('button', {name: '解决批注', exact: true})).toHaveCount(0);
    await expect(regionViewerPage.getByRole('button', {name: '添加批注', exact: true})).toHaveCount(0);
    await regionViewerPage.close();
    await regionCreatorPage.close();
    // The brand side resolves the region feedback; a full reload keeps the exact stored percentages.
    // Refresh first: the creator's addressing bumped the item version, so a stale resolve would 409.
    await regionBrandPanel.getByRole('button', {name: '刷新批注', exact: true}).click();
    await expect(regionBrandItem).toContainText('已处理');
    const regionResolveReply = regionBrandPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/status'));
    await regionBrandItem.getByRole('button', {name: '解决批注', exact: true}).click();
    await regionBrandPage.getByRole('alertdialog').getByRole('button', {name: '确认解决批注', exact: true}).click();
    expect((await regionResolveReply).ok()).toBeTruthy();
    await expect(regionBrandItem).toContainText('已解决');
    await regionBrandPage.reload();
    await regionBrandPage.getByRole('button', {name: '批注与处理', exact: true}).click();
    const regionReloadPanel = regionBrandPage.getByRole('region', {name: '交付版本批注', exact: true});
    await expect(regionReloadPanel.locator('li.sf-item', {hasText: 'U04 image region feedback'})).toContainText('已解决');
    const regionFinal = await f.json(brandAdmin.context, brandFeedbackPath);
    const regionFinalItem = regionFinal.items.find((row: {comment: string}) => row.comment === 'U04 image region feedback');
    expect(regionFinalItem.status).toBe('resolved');
    expect(regionFinalItem.target).toMatchObject({x: 0.2, y: 0.15, width: 0.35, height: 0.4});
    expect(regionFinalItem.events.map((event: {side: string; to_status: string}) => [event.side, event.to_status])).toEqual([['creator', 'addressed'], ['brand', 'resolved']]);
    expect((await f.json(creatorOwner.context, projectPath)).deliverables[0].accepted_quantity).toBe(0);
    await regionBrandPage.close();
    const returnPage = await brandAdmin.context.newPage();
    await returnPage.goto(`/app/${bw.id}/projects/${projectId}?task=${brandTaskId}`);
    await expect(returnPage.getByText('U04 detail page v1', {exact: true}).first()).toBeVisible();
    const returnReply = returnPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/review'));
    await returnPage.getByRole('button', {name: '退回修改', exact: true}).click();
    const returnDialog = returnPage.getByRole('dialog', {name: '退回修改', exact: true});
    await returnDialog.getByLabel('审核意见', {exact: true}).fill('U04 revise detail page via UI');
    await returnDialog.getByRole('button', {name: '确认退回', exact: true}).click();
    expect((await returnReply).ok()).toBeTruthy();
    await expect(returnPage.getByRole('dialog', {name: '退回修改', exact: true})).toHaveCount(0);
    await returnPage.close();

    pageState = await f.json(creatorMember.context, pagePath);
    saved = await f.json(creatorMember.context, pagePath + '/draft', 'POST', {
      ...command(pageState), content: pageContent('U04 detail page v2', 'U04 revised text'),
    });
    versioned = await f.json(creatorMember.context, pagePath + '/versions', 'POST', {
      ...command(saved), request_id: crypto.randomUUID(),
    });
    const versionId2 = versioned.versions[0].id;
    expect(versioned.versions.map((row: {id: string}) => row.id)).toContain(versionId);
    expect(versioned.versions.map((row: {content: {title: string}}) => row.content.title)).toEqual(expect.arrayContaining(['U04 detail page v1', 'U04 detail page v2']));
    const historyBaseline = await f.json(creatorMember.context, pagePath);
    const historyPage = await creatorMember.context.newPage();
    await historyPage.goto(`/app/${cw.id}/projects/${projectId}/pages/${task.id}`);
    await expect(historyPage.getByRole('heading', {name: '详情页编辑', exact: true})).toBeVisible();
    await historyPage.getByRole('button', {name: '任务资料检索', exact: true}).click();
    await expect(historyPage.getByText('文字与文件名检索', {exact: true})).toBeVisible();
    await historyPage.getByRole('searchbox', {name: '检索任务资料', exact: true}).fill('shared');
    await historyPage.getByRole('button', {name: '搜索资料', exact: true}).click();
    await expect(historyPage.locator('.te-status')).toHaveText(/来源 v1 · 共 [1-9]\d* 条/);
    await expect(historyPage.getByText('Use shared U04 sources', {exact: true})).toBeVisible();
    await expect(historyPage.getByText('Use the shared source only', {exact: true})).toBeVisible();
    await historyPage.getByLabel('查看版本', {exact: true}).selectOption(versionId2);
    await historyPage.getByLabel('比较版本', {exact: true}).selectOption(versionId);
    const comparison = historyPage.getByRole('region', {name: '版本比较', exact: true});
    await expect(comparison).toContainText('U04 detail page v1');
    await expect(comparison).toContainText('U04 detail page v2');
    await historyPage.getByLabel('查看版本', {exact: true}).selectOption(versionId);
    const htmlDownloadEvent = historyPage.waitForEvent('download');
    await historyPage.getByRole('button', {name: '导出 HTML', exact: true}).click();
    const htmlDownload = await htmlDownloadEvent;
    expect(htmlDownload.suggestedFilename()).toBe(`detail-page-${versionId}.html`);
    const htmlPath = await htmlDownload.path();
    expect(htmlPath).toBeTruthy();
    expect(await readFile(htmlPath!, 'utf8')).toContain('U04 detail page v1');
    const zipDownloadEvent = historyPage.waitForEvent('download');
    await historyPage.getByRole('button', {name: '导出 ZIP', exact: true}).click();
    const zipDownload = await zipDownloadEvent;
    expect(zipDownload.suggestedFilename()).toBe(`detail-page-${versionId}.zip`);
    const zipPath = await zipDownload.path();
    expect(zipPath).toBeTruthy();
    const zipBytes = await readFile(zipPath!);
    expect(zipBytes.subarray(0, 2).toString('utf8')).toBe('PK');
    expect(zipBytes.length).toBeGreaterThan(100);
    await historyPage.getByRole('button', {name: '载入此版', exact: true}).click();
    await historyPage.getByRole('alertdialog').getByRole('button', {name: '确认载入本地', exact: true}).click();
    await expect(historyPage.getByLabel('页面标题', {exact: true})).toHaveValue('U04 detail page v1');
    expect((await f.json(creatorMember.context, pagePath)).version).toBe(historyBaseline.version);
    await historyPage.getByLabel('页面标题', {exact: true}).fill('U04 detail page v2 via UI');
    await historyPage.getByRole('button', {name: '保存草稿', exact: true}).click();
    await historyPage.getByRole('alertdialog').getByRole('button', {name: '确认保存', exact: true}).click();
    await expect(historyPage.getByRole('alertdialog')).toHaveCount(0);
    const uiSaved = await f.json(creatorMember.context, pagePath);
    expect(uiSaved.version).toBeGreaterThan(historyBaseline.version);
    expect(uiSaved.draft.title).toBe('U04 detail page v2 via UI');
    await historyPage.close();
    const submitPage2 = await creatorAdmin.context.newPage();
    await submitPage2.goto(`/app/${cw.id}/projects/${projectId}/pages/${task.id}`);
    await submitPage2.getByLabel('查看版本', {exact: true}).selectOption(versionId2);
    const submitReply2 = submitPage2.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/versions/${versionId2}/submit`));
    await submitPage2.getByRole('button', {name: '正式提交详情页', exact: true}).click();
    await submitPage2.getByRole('alertdialog').getByRole('button', {name: '确认正式提交', exact: true}).click();
    expect((await submitReply2).ok()).toBeTruthy();
    await expect(submitPage2.getByRole('alertdialog')).toHaveCount(0);
    await submitPage2.close();
    const submittedProject2 = await f.json(creatorAdmin.context, projectPath);
    const submittedTask2 = submittedProject2.tasks.find((row: {id: string}) => row.id === task.id);
    const submissionId2 = submittedTask2.submissions[submittedTask2.submissions.length - 1].id;
    const acceptPage = await brandOwner.context.newPage();
    await acceptPage.goto(`/app/${bw.id}/projects/${projectId}?task=${brandTaskId}`);
    await expect(acceptPage.getByText('U04 detail page v2', {exact: true}).first()).toBeVisible();
    await acceptPage.getByRole('button', {name: '验收通过', exact: true}).click();
    await acceptPage.getByRole('dialog', {name: '验收通过', exact: true}).getByRole('button', {name: '确认验收', exact: true}).click();
    await expect(acceptPage.getByRole('dialog', {name: '验收通过', exact: true})).toHaveCount(0);
    await acceptPage.close();
    const finalProject = await f.json(creatorOwner.context, projectPath);
    expect(finalProject.deliverables[0].accepted_quantity).toBe(1);
    expect(finalProject.tasks.find((row: {id: string}) => row.id === task.id).status).toBe('accepted');
    expect((await f.json(creatorOwner.context, `${projectPath}/tasks/${task.id}/submissions/${submissionId}/feedback`)).can_write).toBe(false);
    expect((await f.json(brandOwner.context, `${brandProjectPath}/tasks/${brandTaskId}/submissions/${submissionId2}/feedback`)).items).toEqual([]);
    const detailPage = await creatorViewer.context.newPage();
    await detailPage.goto(`/app/${cw.id}/projects/${projectId}/pages/${task.id}`);
    await expect(detailPage.getByRole('heading', {name: '详情页编辑', exact: true})).toBeVisible();
  } finally {
    await f.close();
  }
});
