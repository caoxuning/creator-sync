import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

test('U05 role pages: member-proposed change, bilateral confirm/reject, dispute and termination on real pages, archived read-only', async ({browser}) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('U05R brand owner');
    const creatorOwner = await f.account('U05R creator owner');
    const bw = await f.json(brandOwner.context, '/workspaces', 'POST', {name: 'U05R brand workspace', kind: 'client'});
    const cw = await f.json(creatorOwner.context, '/workspaces', 'POST', {name: 'U05R creator workspace', kind: 'creator'});
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    async function invite(owner: typeof brandOwner, workspacePath: string, role: 'admin' | 'member' | 'viewer', name: string) {
      const person = await f.account(name);
      const issued = await f.json(owner.context, `${workspacePath}/invitations`, 'POST', {email: person.email, role});
      await f.json(person.context, '/invitations/accept', 'POST', {token: issued.token});
      return person;
    }
    const brandMember = await invite(brandOwner, bp, 'member', 'U05R brand member');
    const brandAdmin = await invite(brandOwner, bp, 'admin', 'U05R brand admin');
    const brandViewer = await invite(brandOwner, bp, 'viewer', 'U05R brand viewer');
    const creatorAdmin = await invite(creatorOwner, cp, 'admin', 'U05R creator admin');
    const creatorMember = await invite(creatorOwner, cp, 'member', 'U05R creator member');
    const creatorViewer = await invite(creatorOwner, cp, 'viewer', 'U05R creator viewer');

    const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', {name: 'U05R brand'});
    const partner = await f.json(brandOwner.context, `${bp}/brand/partners`, 'POST', {name: 'U05R studio', kind: 'team', specialty: '', contact: '', notes: ''});
    let brief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, title: 'U05R role brief', objective: 'U05 role page closure', requirements: 'Initial two-image scope',
      audience: '', channel: 'website', content_type: 'image', quantity: 2, due_date: '2028-01-20', budget_minor: 20000,
    });
    brief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', {version: brief.version, status: 'ready'});
    let cooperation = await f.json(brandOwner.context, `${bp}/cooperations`, 'POST', {
      brief_id: brief.id, partner_id: partner.id, creator_workspace_id: cw.id, brief_version: brief.version,
      share_product_facts: false, shared_media_ids: [],
    });
    const brandCooperationPath = `${bp}/cooperations/${cooperation.id}`;
    const creatorCooperationPath = `${cp}/cooperations/${cooperation.id}`;
    cooperation = await f.json(creatorOwner.context, creatorCooperationPath + '/respond', 'POST', {version: cooperation.version, decision: 'accepted'});
    cooperation = await f.json(creatorOwner.context, creatorCooperationPath + '/quotes', 'POST', {
      version: cooperation.version, quantity: 2, amount_minor: 15000, due_date: '2028-01-19',
      scope: 'U05R initial scope', revision_limit: 2, notes: '',
    });
    cooperation = await f.json(creatorOwner.context, creatorCooperationPath + `/quotes/${cooperation.quotes[0].id}/submit`, 'POST', {version: cooperation.version});
    cooperation = await f.json(brandOwner.context, `${brandCooperationPath}/quotes/${cooperation.quotes[0].id}/confirm`, 'POST', {
      version: cooperation.version, brief_version: brief.version, quote_version: cooperation.quotes[0].version,
    });
    const projectId = cooperation.project_id;
    const brandProjectPath = `${bp}/brand/projects/${projectId}`;
    const creatorProjectPath = `${cp}/production/projects/${projectId}`;
    const brandChangesUrl = `/app/${bw.id}/cooperations/${cooperation.id}/changes`;
    const creatorChangesUrl = `/app/${cw.id}/cooperations/${cooperation.id}/changes`;
    const brandCoopUrl = `/app/${bw.id}/cooperations/${cooperation.id}`;
    const creatorCoopUrl = `/app/${cw.id}/cooperations/${cooperation.id}`;

    // 1. Brand member proposes a change on the real page; no confirm/reject buttons; API confirm stays 403.
    const memberPage = await brandMember.context.newPage();
    await memberPage.goto(brandChangesUrl);
    await expect(memberPage.getByRole('heading', {name: '合作变更', exact: true})).toBeVisible();
    await memberPage.getByRole('button', {name: '提出变更', exact: true}).click();
    await memberPage.getByLabel('变更标题', {exact: true}).fill('U05R 成员改期提议');
    await memberPage.getByLabel('变更原因', {exact: true}).fill('U05R member reschedule reason');
    await memberPage.getByLabel('变更后完整范围', {exact: true}).fill('U05R rescheduled scope');
    await memberPage.getByLabel('变更后交付日', {exact: true}).fill('2028-01-23');
    await memberPage.getByRole('button', {name: '提交变更提议', exact: true}).click();
    await memberPage.getByRole('alertdialog').getByRole('button', {name: '确认提出变更', exact: true}).click();
    await expect(memberPage.getByText('变更提议已登记，等待双方分别确认。', {exact: true})).toBeVisible();
    const memberRow = memberPage.getByRole('article').filter({has: memberPage.getByRole('heading', {name: 'U05R 成员改期提议', exact: true})});
    await expect(memberRow.getByText('待双方确认', {exact: true})).toBeVisible();
    await expect(memberRow.getByRole('button', {name: '确认本方同意', exact: true})).toHaveCount(0);
    await expect(memberRow.getByRole('button', {name: '拒绝变更', exact: true})).toHaveCount(0);
    await expect(memberRow.getByRole('button', {name: '撤回提议', exact: true})).toBeVisible();
    const memberChanges = await f.json(brandMember.context, `${brandCooperationPath}/changes`);
    const memberChange = memberChanges.items.find((row: {title: string}) => row.title === 'U05R 成员改期提议');
    const memberConfirm = await brandMember.context.request.post(f.apiBase + `/api/v1${brandCooperationPath}/changes/${memberChange.id}/confirm`, {headers, data: {version: memberChange.version}});
    expect(memberConfirm.status()).toBe(403);

    // 2. Brand viewer sees the pending proposal read-only.
    const viewerPage = await brandViewer.context.newPage();
    await viewerPage.goto(brandChangesUrl);
    await expect(viewerPage.getByRole('heading', {name: 'U05R 成员改期提议', exact: true})).toBeVisible();
    for (const name of ['提出变更', '确认本方同意', '拒绝变更', '撤回提议']) {
      await expect(viewerPage.getByRole('button', {name, exact: true})).toHaveCount(0);
    }
    await viewerPage.close();

    // 3. A pending change blocks termination on the real page; the error stays visible inside the confirmation dialog.
    const adminPage = await brandAdmin.context.newPage();
    await adminPage.goto(brandCoopUrl);
    const terminationPanel = adminPage.getByRole('region', {name: '合作终止', exact: true});
    await expect(terminationPanel).toBeVisible();
    await terminationPanel.getByLabel('终止原因', {exact: true}).fill('U05R blocked termination reason');
    await terminationPanel.getByRole('button', {name: '提出终止合作', exact: true}).click();
    const terminationDialog = adminPage.getByRole('alertdialog', {name: '提出终止合作', exact: true});
    await terminationDialog.getByRole('button', {name: '确认提出', exact: true}).click();
    await expect(terminationDialog.getByText('请先处理待审提交和未完成的变更，再确认终止合作。', {exact: true})).toBeVisible();
    expect((await f.json(brandOwner.context, `${brandCooperationPath}/termination`)).record).toBeNull();
    await terminationDialog.getByRole('button', {name: '取消', exact: true}).click();

    // 4. Brand admin rejects the member proposal on the real page, with the reason kept in history.
    await adminPage.goto(brandChangesUrl);
    const adminRow = adminPage.getByRole('article').filter({has: adminPage.getByRole('heading', {name: 'U05R 成员改期提议', exact: true})});
    await adminRow.getByRole('button', {name: '拒绝变更', exact: true}).click();
    await adminRow.getByLabel('拒绝原因', {exact: true}).fill('U05R 日期与投放档期冲突');
    await adminRow.getByRole('button', {name: '提交拒绝', exact: true}).click();
    await adminPage.getByRole('alertdialog').getByRole('button', {name: '确认拒绝变更', exact: true}).click();
    await expect(adminRow.getByText('已拒绝', {exact: true})).toBeVisible();
    await expect(adminRow.getByText('拒绝原因：U05R 日期与投放档期冲突', {exact: true})).toBeVisible();
    expect((await f.json(brandOwner.context, brandProjectPath)).amount_minor).toBe(15000);
    await memberPage.reload();
    await expect(memberRow.getByText('已拒绝', {exact: true})).toBeVisible();
    await memberPage.close();

    // 5. Brand admin proposes a real change on the page; both admins confirm separately; terms apply for both sides.
    await adminPage.getByRole('button', {name: '提出变更', exact: true}).click();
    await adminPage.getByLabel('变更标题', {exact: true}).fill('U05R 增项细节图');
    await adminPage.getByLabel('变更原因', {exact: true}).fill('U05R scope extension reason');
    await adminPage.getByLabel('变更后完整范围', {exact: true}).fill('U05R updated scope plus detail image');
    await adminPage.getByLabel('费用差额（元）', {exact: true}).fill('50');
    await adminPage.getByLabel('变更后交付日', {exact: true}).fill('2028-01-22');
    await adminPage.getByRole('button', {name: '添加交付项', exact: true}).click();
    await adminPage.getByLabel('新增项1名称', {exact: true}).fill('U05R 细节图');
    await adminPage.getByLabel('新增项1数量', {exact: true}).fill('1');
    await adminPage.getByRole('button', {name: '提交变更提议', exact: true}).click();
    await adminPage.getByRole('alertdialog').getByRole('button', {name: '确认提出变更', exact: true}).click();
    const appliedRow = adminPage.getByRole('article').filter({has: adminPage.getByRole('heading', {name: 'U05R 增项细节图', exact: true})});
    await expect(appliedRow.getByText('品牌方待确认', {exact: true})).toBeVisible();
    await appliedRow.getByRole('button', {name: '确认本方同意', exact: true}).click();
    await adminPage.getByRole('alertdialog').getByRole('button', {name: '确认本方同意', exact: true}).click();
    await expect(appliedRow.getByText('品牌方已确认', {exact: true})).toBeVisible();
    const brandProject = await f.json(brandOwner.context, brandProjectPath);
    expect([brandProject.amount_minor, brandProject.deliverables.length]).toEqual([15000, 1]);
    expect(brandProject.archive_blockers).toContain('pending_changes');

    const creatorAdminPage = await creatorAdmin.context.newPage();
    await creatorAdminPage.goto(creatorChangesUrl);
    const creatorAppliedRow = creatorAdminPage.getByRole('article').filter({has: creatorAdminPage.getByRole('heading', {name: 'U05R 增项细节图', exact: true})});
    await expect(creatorAppliedRow.getByText('品牌方已确认', {exact: true})).toBeVisible();
    await creatorAppliedRow.getByRole('button', {name: '确认本方同意', exact: true}).click();
    await creatorAdminPage.getByRole('alertdialog').getByRole('button', {name: '确认本方同意', exact: true}).click();
    await expect(creatorAppliedRow.getByText('已生效', {exact: true})).toBeVisible();
    const appliedProject = await f.json(brandOwner.context, brandProjectPath);
    expect([appliedProject.amount_minor, appliedProject.deliverables.length, appliedProject.due_date]).toEqual([20000, 2, '2028-01-22']);
    expect((await f.json(creatorOwner.context, creatorProjectPath)).scope).toBe('U05R updated scope plus detail image');
    await adminPage.reload();
    await expect(appliedRow.getByText('已生效', {exact: true})).toBeVisible();

    // 6. Creator member and viewer read the applied history without any command buttons.
    const creatorMemberPage = await creatorMember.context.newPage();
    await creatorMemberPage.goto(creatorChangesUrl);
    await expect(creatorMemberPage.getByRole('heading', {name: 'U05R 增项细节图', exact: true})).toBeVisible();
    await expect(creatorMemberPage.getByRole('button', {name: '提出变更', exact: true})).toBeVisible();
    await expect(creatorMemberPage.getByRole('button', {name: '确认本方同意', exact: true})).toHaveCount(0);
    await creatorMemberPage.close();
    const creatorViewerPage = await creatorViewer.context.newPage();
    await creatorViewerPage.goto(creatorChangesUrl);
    await expect(creatorViewerPage.getByRole('heading', {name: 'U05R 增项细节图', exact: true})).toBeVisible();
    for (const name of ['提出变更', '确认本方同意', '拒绝变更', '撤回提议']) {
      await expect(creatorViewerPage.getByRole('button', {name, exact: true})).toHaveCount(0);
    }
    await creatorViewerPage.close();

    // 7. Dispute lifecycle on real pages: brand admin opens, creator admin appends, brand admin records resolution;
    //    members on both sides read the history without compose controls.
    await adminPage.goto(brandCoopUrl);
    const disputePanel = adminPage.getByRole('region', {name: '履约争议', exact: true});
    await expect(disputePanel).toBeVisible();
    await disputePanel.getByLabel('争议原因', {exact: true}).fill('U05R 页面争议记录');
    await disputePanel.getByRole('button', {name: '发起争议', exact: true}).click();
    await adminPage.getByRole('alertdialog').getByRole('button', {name: '确认记录', exact: true}).click();
    const disputeRow = disputePanel.getByRole('article').filter({has: adminPage.getByRole('heading', {name: 'U05R 页面争议记录', exact: true})});
    await expect(disputeRow.getByRole('heading', {name: 'U05R 页面争议记录', exact: true})).toBeVisible();
    await expect(disputeRow.locator('.dispute-toolbar [role="status"]', {hasText: '待解决'})).toBeVisible();
    expect((await f.json(brandOwner.context, brandProjectPath)).archive_blockers).toContain('pending_disputes');
    await creatorAdminPage.goto(creatorCoopUrl);
    const creatorDisputePanel = creatorAdminPage.getByRole('region', {name: '履约争议', exact: true});
    const creatorDisputeRow = creatorDisputePanel.getByRole('article').filter({has: creatorAdminPage.getByRole('heading', {name: 'U05R 页面争议记录', exact: true})});
    await creatorDisputeRow.getByLabel('讨论或处理记录', {exact: true}).fill('U05R creator page note');
    await creatorDisputeRow.getByRole('button', {name: '追加讨论', exact: true}).click();
    await creatorAdminPage.getByRole('alertdialog').getByRole('button', {name: '确认记录', exact: true}).click();
    await expect(creatorDisputeRow.getByText('U05R creator page note', {exact: true})).toBeVisible();
    await adminPage.reload();
    await disputeRow.getByLabel('讨论或处理记录', {exact: true}).fill('U05R page resolution record');
    await disputeRow.getByRole('button', {name: '记录解决', exact: true}).click();
    await adminPage.getByRole('alertdialog').getByRole('button', {name: '确认记录', exact: true}).click();
    await expect(disputeRow.locator('.dispute-toolbar [role="status"]', {hasText: '已记录解决'})).toBeVisible();
    expect((await f.json(brandOwner.context, brandProjectPath)).archive_blockers).not.toContain('pending_disputes');
    for (const [person, url] of [[brandMember, brandCoopUrl], [creatorMember, creatorCoopUrl]] as const) {
      const page = await person.context.newPage();
      await page.goto(url);
      const panel = page.getByRole('region', {name: '履约争议', exact: true});
      await expect(panel.getByText('当前仅可查阅记录', {exact: true})).toBeVisible();
      await expect(panel.getByText('U05R creator page note', {exact: true})).toBeVisible();
      await expect(panel.locator('.dispute-toolbar [role="status"]', {hasText: '已记录解决'})).toBeVisible();
      await expect(panel.getByLabel('争议原因', {exact: true})).toHaveCount(0);
      await expect(panel.getByRole('button', {name: '发起争议', exact: true})).toHaveCount(0);
      await expect(panel.getByRole('button', {name: '追加讨论', exact: true})).toHaveCount(0);
      await expect(panel.getByRole('button', {name: '记录解决', exact: true})).toHaveCount(0);
      await page.close();
    }

    // 8. Termination on real pages: member/viewer have no form; brand admin proposes and confirms, creator admin confirms.
    for (const person of [brandMember, brandViewer]) {
      const page = await person.context.newPage();
      await page.goto(brandCoopUrl);
      const panel = page.getByRole('region', {name: '合作终止', exact: true});
      await expect(panel.getByText('暂无终止记录', {exact: true})).toBeVisible();
      await expect(panel.getByLabel('终止原因', {exact: true})).toHaveCount(0);
      await expect(panel.getByRole('button', {name: '提出终止合作', exact: true})).toHaveCount(0);
      await page.close();
    }
    await adminPage.reload();
    await terminationPanel.getByLabel('终止原因', {exact: true}).fill('U05R 双边页面终止');
    await terminationPanel.getByRole('button', {name: '提出终止合作', exact: true}).click();
    await terminationDialog.getByRole('button', {name: '确认提出', exact: true}).click();
    await expect(terminationPanel.locator('[role="status"]', {hasText: '待双方确认终止'})).toBeVisible();
    await terminationPanel.getByRole('button', {name: '确认本方终止', exact: true}).click();
    const confirmTerminationDialog = adminPage.getByRole('alertdialog', {name: '确认本方终止', exact: true});
    await confirmTerminationDialog.getByRole('button', {name: '确认终止', exact: true}).click();
    await expect(confirmTerminationDialog).toHaveCount(0);
    const pendingFacts = terminationPanel.locator('.coop-facts');
    await expect(pendingFacts.getByText('已确认', {exact: true})).toHaveCount(1);
    await expect(pendingFacts.getByText('待确认', {exact: true})).toHaveCount(1);
    await creatorAdminPage.goto(creatorCoopUrl);
    const creatorTerminationPanel = creatorAdminPage.getByRole('region', {name: '合作终止', exact: true});
    await expect(creatorTerminationPanel.locator('[role="status"]', {hasText: '待双方确认终止'})).toBeVisible();
    await creatorTerminationPanel.getByRole('button', {name: '确认本方终止', exact: true}).click();
    await creatorAdminPage.getByRole('alertdialog', {name: '确认本方终止', exact: true}).getByRole('button', {name: '确认终止', exact: true}).click();
    await expect(creatorTerminationPanel.locator('[role="status"]', {hasText: '已双边确认终止'})).toBeVisible();
    await expect(creatorTerminationPanel.getByText('U05R 双边页面终止', {exact: true})).toBeVisible();
    await adminPage.reload();
    await expect(terminationPanel.locator('[role="status"]', {hasText: '已双边确认终止'})).toBeVisible();
    await expect(terminationPanel.getByRole('button', {name: '确认本方终止', exact: true})).toHaveCount(0);
    await expect(disputePanel.getByText('当前仅可查阅记录', {exact: true})).toBeVisible();
    await expect(disputePanel.getByRole('button', {name: '发起争议', exact: true})).toHaveCount(0);

    // 9. Terminated cooperation locks the change pages for managers on both sides.
    await adminPage.goto(brandChangesUrl);
    await expect(adminPage.getByText('项目已归档或创作者已收尾，当前仅可查看变更历史。', {exact: true})).toBeVisible();
    await expect(adminPage.getByRole('button', {name: '提出变更', exact: true})).toHaveCount(0);
    await creatorAdminPage.goto(creatorChangesUrl);
    await expect(creatorAdminPage.getByText('项目已归档或创作者已收尾，当前仅可查看变更历史。', {exact: true})).toBeVisible();
    await expect(creatorAdminPage.getByRole('button', {name: '提出变更', exact: true})).toHaveCount(0);
    await adminPage.close();
    await creatorAdminPage.close();

    // 10. Second confirmed cooperation: creator completes on the real page; after bilateral archive the brand admin
    //     reads the archived project, locked change history and read-only dispute records on real pages.
    let closeBrief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, title: 'U05R closeout brief', objective: 'U05R archived read-only pages',
      requirements: 'Accept one image before archive', audience: '', channel: 'website', content_type: 'image',
      quantity: 1, due_date: '2028-01-20', budget_minor: 10000,
    });
    closeBrief = await f.json(brandOwner.context, `${bp}/brand/briefs/${closeBrief.id}`, 'PATCH', {version: closeBrief.version, status: 'ready'});
    let closeCoop = await f.json(brandOwner.context, `${bp}/cooperations`, 'POST', {
      brief_id: closeBrief.id, partner_id: partner.id, creator_workspace_id: cw.id, brief_version: closeBrief.version,
      share_product_facts: false, shared_media_ids: [],
    });
    const closeBrandCoopPath = `${bp}/cooperations/${closeCoop.id}`;
    const closeCreatorCoopPath = `${cp}/cooperations/${closeCoop.id}`;
    closeCoop = await f.json(creatorOwner.context, closeCreatorCoopPath + '/respond', 'POST', {version: closeCoop.version, decision: 'accepted'});
    closeCoop = await f.json(creatorOwner.context, closeCreatorCoopPath + '/quotes', 'POST', {
      version: closeCoop.version, quantity: 1, amount_minor: 10000, due_date: '2028-01-19',
      scope: 'U05R closeout scope', revision_limit: 1, notes: '',
    });
    closeCoop = await f.json(creatorOwner.context, `${closeCreatorCoopPath}/quotes/${closeCoop.quotes[0].id}/submit`, 'POST', {version: closeCoop.version});
    closeCoop = await f.json(brandOwner.context, `${closeBrandCoopPath}/quotes/${closeCoop.quotes[0].id}/confirm`, 'POST', {
      version: closeCoop.version, brief_version: closeBrief.version, quote_version: closeCoop.quotes[0].version,
    });
    const closeProjectId = closeCoop.project_id;
    const closeBrandProjectPath = `${bp}/brand/projects/${closeProjectId}`;
    const closeCreatorProjectPath = `${cp}/production/projects/${closeProjectId}`;
    const closeCreatorProject = await f.json(creatorOwner.context, closeCreatorProjectPath);
    const closeTask = await f.json(creatorAdmin.context, `${closeCreatorProjectPath}/tasks`, 'POST', {
      project_version: closeCreatorProject.version, title: 'U05R closeout task', specification: 'Accept one image then archive',
      assignee_id: creatorOwner.user.id, due_date: '2028-01-19', deliverable_id: closeCreatorProject.deliverables[0].id,
    });
    const closeUpload = await creatorAdmin.context.request.post(f.apiBase + `/api/v1${closeCreatorProjectPath}/uploads`, {
      headers,
      multipart: {file: {name: 'u05r-closeout.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/mountain.jpg')}},
    });
    expect(closeUpload.status()).toBe(201);
    const closeImage = await closeUpload.json();
    const closeDraft = await f.json(creatorAdmin.context, `${closeCreatorProjectPath}/tasks/${closeTask.id}/draft`, 'POST', {
      version: closeTask.version, note: 'U05R closeout proof', declared_quantity: 1, media_ids: [closeImage.id],
    });
    const closeSubmitted = await f.json(creatorAdmin.context, `${closeCreatorProjectPath}/tasks/${closeTask.id}/submit`, 'POST', {version: closeDraft.version});
    const closeBrandTasks = await f.json(brandAdmin.context, `${closeBrandProjectPath}/tasks`);
    const closeBrandTask = closeBrandTasks.items.find((row: {id: string}) => row.id === closeSubmitted.brand_task_id);
    await f.json(brandAdmin.context, `${closeBrandProjectPath}/tasks/${closeBrandTask.id}/submissions/${closeSubmitted.submissions.at(-1).id}/review`, 'POST', {
      version: closeBrandTask.version, decision: 'accepted', comment: 'U05R accepted',
    });
    const creatorClosePage = await creatorAdmin.context.newPage();
    await creatorClosePage.goto(`/app/${cw.id}/projects/${closeProjectId}`);
    await creatorClosePage.getByRole('button', {name: '确认本方收尾', exact: true}).click();
    await creatorClosePage.getByRole('alertdialog').getByRole('button', {name: '确认本方已完成', exact: true}).click();
    await expect(creatorClosePage.getByText('本方已确认收尾', {exact: true})).toBeVisible();
    expect((await f.json(creatorOwner.context, closeCreatorProjectPath)).read_only).toBe(true);

    const archivedPage = await brandAdmin.context.newPage();
    await archivedPage.goto(`/app/${bw.id}/projects/${closeProjectId}`);
    await archivedPage.getByRole('button', {name: '归档项目', exact: true}).click();
    await archivedPage.getByRole('dialog', {name: '归档项目', exact: true}).getByRole('button', {name: '归档项目', exact: true}).click();
    await expect(archivedPage.getByRole('dialog', {name: '归档项目', exact: true})).toHaveCount(0);
    expect((await f.json(brandOwner.context, closeBrandProjectPath)).status).toBe('archived');
    await archivedPage.reload();
    await expect(archivedPage.locator('.bw-status', {hasText: '已归档'}).first()).toBeVisible();
    await expect(archivedPage.getByRole('button', {name: '归档项目', exact: true})).toHaveCount(0);
    await expect(archivedPage.getByRole('button', {name: '新建任务', exact: true})).toHaveCount(0);

    await archivedPage.goto(`/app/${bw.id}/cooperations/${closeCoop.id}/changes`);
    await expect(archivedPage.getByRole('heading', {name: '合作变更', exact: true})).toBeVisible();
    await expect(archivedPage.getByText('项目已归档或创作者已收尾，当前仅可查看变更历史。', {exact: true})).toBeVisible();
    await expect(archivedPage.getByRole('button', {name: '提出变更', exact: true})).toHaveCount(0);
    await archivedPage.goto(`/app/${bw.id}/cooperations/${closeCoop.id}`);
    await expect(archivedPage.getByRole('region', {name: '合作终止', exact: true})).toHaveCount(0);
    const archivedDisputes = archivedPage.getByRole('region', {name: '履约争议', exact: true});
    await expect(archivedDisputes.getByText('当前仅可查阅记录', {exact: true})).toBeVisible();
    await expect(archivedDisputes.getByRole('button', {name: '发起争议', exact: true})).toHaveCount(0);
    await creatorClosePage.reload();
    await expect(creatorClosePage.getByText('合作已归档', {exact: true})).toBeVisible();
    await expect(creatorClosePage.getByRole('button', {name: '新建制作任务', exact: true})).toHaveCount(0);
    await creatorClosePage.close();
    await archivedPage.close();
  } finally {
    await f.close();
  }
});