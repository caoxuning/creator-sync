import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {readFileSync,readdirSync,unlinkSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

test('U06 accepted library: registration, policy, reuse approval, controlled download, revocation and target link', async ({browser}) => {
  test.setTimeout(180000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('U06 brand owner');
    const creatorOwner = await f.account('U06 creator owner');
    const bw = await f.json(brandOwner.context, '/workspaces', 'POST', {name: 'U06 brand workspace', kind: 'client'});
    const cw = await f.json(creatorOwner.context, '/workspaces', 'POST', {name: 'U06 creator workspace', kind: 'creator'});
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    async function invite(role: 'admin' | 'member' | 'viewer', name: string) {
      const person = await f.account(name);
      const issued = await f.json(brandOwner.context, `${bp}/invitations`, 'POST', {email: person.email, role});
      await f.json(person.context, '/invitations/accept', 'POST', {token: issued.token});
      return person;
    }
    async function inviteCreator(role: 'admin' | 'member' | 'viewer', name: string) {
      const person = await f.account(name);
      const issued = await f.json(creatorOwner.context, `${cp}/invitations`, 'POST', {email: person.email, role});
      await f.json(person.context, '/invitations/accept', 'POST', {token: issued.token});
      return person;
    }
    async function expectError(context: typeof brandOwner.context, method: string, path: string, data: unknown, status: number, code: string) {
      const response = await context.request.fetch(f.apiBase + `/api/v1${path}`, {method, headers, data});
      expect(response.status(), `${method} ${path}`).toBe(status);
      expect((await response.json()).error.code).toBe(code);
    }
    const brandMember = await invite('member', 'U06 brand member');
    const brandViewer = await invite('viewer', 'U06 brand viewer');
    const brandAdmin = await invite('admin', 'U06 brand admin');
    const creatorAdmin = await inviteCreator('admin', 'U06 creator admin');
    const creatorMember = await inviteCreator('member', 'U06 creator member');
    const creatorViewer = await inviteCreator('viewer', 'U06 creator viewer');

    const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', {name: 'U06 brand'});
    const product = await f.json(brandOwner.context, `${bp}/catalog/products`, 'POST', {
      brand_id: brandRow.id, name: 'U06 source product', description: 'U06 synthetic product',
    });
    const partner = await f.json(brandOwner.context, `${bp}/brand/partners`, 'POST', {name: 'U06 studio', kind: 'team', specialty: '', contact: '', notes: ''});
    let brief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, product_id: product.id, title: 'U06 accepted source brief', objective: 'U06 accepted source',
      requirements: 'Single accepted image', audience: '', channel: 'website', content_type: 'image', quantity: 1,
      due_date: '2028-01-20', budget_minor: 10000,
    });
    brief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', {version: brief.version, status: 'ready'});
    let cooperation = await f.json(brandOwner.context, `${bp}/cooperations`, 'POST', {
      brief_id: brief.id, partner_id: partner.id, creator_workspace_id: cw.id, brief_version: brief.version,
      share_product_facts: false, shared_media_ids: [],
    });
    const cooperationPath = `${cp}/cooperations/${cooperation.id}`;
    cooperation = await f.json(creatorOwner.context, cooperationPath + '/respond', 'POST', {version: cooperation.version, decision: 'accepted'});
    cooperation = await f.json(creatorOwner.context, cooperationPath + '/quotes', 'POST', {
      version: cooperation.version, quantity: 1, amount_minor: 10000, due_date: '2028-01-19',
      scope: 'U06 accepted image', revision_limit: 1, notes: '',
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
      project_version: project.version, title: 'U06 accepted image task', specification: 'U06 image delivery',
      assignee_id: creatorOwner.user.id, due_date: '2028-01-18', deliverable_id: project.deliverables[0].id,
    });
    const storageRoot = resolve('.runtime/platform-browser', f.schema);
    const uploaded = await creatorOwner.context.request.post(f.apiBase + `/api/v1${projectPath}/uploads`, {
      headers, multipart: {file: {name: 'u06-accepted.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/forest.jpg')}},
    });
    expect(uploaded.status()).toBe(201);
    const image = await uploaded.json();
    let taskState = await f.json(creatorOwner.context, projectPath + `/tasks/${task.id}/draft`, 'POST', {
      version: task.version, note: 'U06 formal proof', declared_quantity: 1, media_ids: [image.id],
    });
    const mediaBeforePublish = new Set(readdirSync(storageRoot));
    taskState = await f.json(creatorOwner.context, projectPath + `/tasks/${task.id}/submit`, 'POST', {version: taskState.version});
    const newMedia = readdirSync(storageRoot).filter(name => !mediaBeforePublish.has(name) && /^[0-9a-f]{32}\.(jpg|png|webp)$/.test(name));
    expect(newMedia, 'U06 formal submit should publish exactly one new catalog media file').toHaveLength(1);
    const sourceMediaKey = newMedia[0];
    const brandTaskId = taskState.brand_task_id;
    const submissionId = taskState.submissions[taskState.submissions.length - 1].id;
    let brandTasks = await f.json(brandOwner.context, brandProjectPath + '/tasks');
    let brandTask = brandTasks.items.find((row: {id: string}) => row.id === brandTaskId);
    await f.json(brandOwner.context, `${brandProjectPath}/tasks/${brandTaskId}/submissions/${submissionId}/review`, 'POST', {
      version: brandTask.version, decision: 'accepted', comment: 'U06 accepted source',
    });

    const brandLibrary = `${bp}/library`;
    const creatorLibrary = `${cp}/library`;
    const sourceBody = {
      request_id: crypto.randomUUID(), submission_id: submissionId, title: 'U06 accepted image', category: 'photography',
      tags: ['U06'], usage_scope: 'Only U06 website use', allowed_channels: ['website'], rights_confirmed: true,
    };
    for (const person of [brandMember, brandViewer]) {
      await expectError(person.context, 'POST', brandLibrary + '/assets', sourceBody, 403, 'forbidden');
    }
    let asset = await f.json(brandAdmin.context, brandLibrary + '/assets', 'POST', sourceBody);
    const replayAsset = await f.json(brandAdmin.context, brandLibrary + '/assets', 'POST', sourceBody);
    expect(replayAsset.id).toBe(asset.id);
    expect(asset.resource_count).toBe(1);
    const preview = await brandViewer.context.request.get(f.apiBase + asset.preview_url, {headers});
    expect(preview.status()).toBe(200);
    expect((await preview.body()).length).toBeGreaterThan(100);
    expect((await f.json(brandViewer.context, brandLibrary + '/assets/' + asset.id)).id).toBe(asset.id);
    await expectError(creatorOwner.context, 'GET', brandLibrary + '/assets/' + asset.id, undefined, 404, 'workspace_not_found');
    for (const person of [creatorMember, creatorViewer]) {
      await expectError(person.context, 'POST', creatorLibrary + '/assets', sourceBody, 403, 'forbidden');
    }
    const creatorAsset = await f.json(creatorAdmin.context, creatorLibrary + '/assets', 'POST', sourceBody);
    expect(creatorAsset.id).not.toBe(asset.id);
    for (const person of [creatorMember, creatorViewer]) {
      expect((await f.json(person.context, creatorLibrary + '/assets/' + creatorAsset.id)).id).toBe(creatorAsset.id);
    }
    const creatorTargets = await f.json(creatorAdmin.context, creatorLibrary + '/targets?kind=project');
    const creatorTarget = creatorTargets.items.find((row: {id: string}) => row.id === projectId);
    expect(creatorTarget).toBeDefined();
    const creatorReuseBody = {
      request_id: crypto.randomUUID(), asset_id: creatorAsset.id, asset_version: creatorAsset.version, target_kind: 'project',
      target_id: projectId, target_version: creatorTarget.version, channel: 'website', purpose: 'U06 creator project reuse',
    };
    await expectError(creatorViewer.context, 'POST', creatorLibrary + '/reuses', creatorReuseBody, 403, 'forbidden');
    let creatorReuse = await f.json(creatorMember.context, creatorLibrary + '/reuses', 'POST', creatorReuseBody);
    await expectError(creatorMember.context, 'POST', `${creatorLibrary}/reuses/${creatorReuse.id}/decision`, {
      version: creatorReuse.version, asset_version: creatorAsset.version, decision: 'approved', reason: 'U06 member check', scope_confirmed: true,
    }, 403, 'forbidden');
    creatorReuse = await f.json(creatorAdmin.context, `${creatorLibrary}/reuses/${creatorReuse.id}/decision`, 'POST', {
      version: creatorReuse.version, asset_version: creatorAsset.version, decision: 'approved', reason: 'U06 creator approve', scope_confirmed: true,
    });
    expect(creatorReuse.can_download).toBe(true);
    expect(creatorReuse.target_href).toBe(`/app/${cw.id}/projects/${projectId}`);
    const creatorDownload = await creatorAdmin.context.request.get(f.apiBase + `/api/v1${creatorLibrary}/reuses/${creatorReuse.id}/download`, {headers});
    expect(creatorDownload.status()).toBe(200);
    expect(creatorDownload.headers()['content-disposition']).toContain('accepted-assets.zip');
    const creatorLibraryPage = await creatorAdmin.context.newPage();
    await creatorLibraryPage.goto(`/app/${cw.id}/library`);
    await expect(creatorLibraryPage.getByRole('heading', {name: '成果资产', exact: true})).toBeVisible();
    await creatorLibraryPage.getByRole('tab', {name: '复用记录', exact: true}).click();
    await expect(creatorLibraryPage.getByText('U06 creator project reuse', {exact: true})).toBeVisible();
    await creatorLibraryPage.getByRole('button', {name: /^查看用途/}).click();
    const creatorReuseDetail = creatorLibraryPage.getByRole('region', {name: '复用完整详情', exact: true});
    await expect(creatorReuseDetail).toContainText('已批准');
    await expect(creatorReuseDetail).toContainText('U06 creator project reuse');
    await expect(creatorReuseDetail.getByRole('button', {name: '下载用途包', exact: true})).toBeVisible();
    await creatorLibraryPage.close();
    const libraryPage = await brandAdmin.context.newPage();
    await libraryPage.goto(`/app/${bw.id}/library`);
    await expect(libraryPage.getByRole('button', {name: '登记成果', exact: true})).toBeVisible();
    await expect(libraryPage.getByRole('button', {name: '查看 U06 accepted image', exact: true})).toBeVisible();

    let plan = await f.json(brandOwner.context, `${bp}/content-plans`, 'POST', {
      brand_id: brandRow.id, name: 'U06 reuse target plan', start_date: '2028-01-01', end_date: '2028-01-31',
    });
    const item = await f.json(brandOwner.context, `${bp}/content-plans/${plan.id}/items`, 'POST', {
      title: 'U06 target plan item', product_id: product.id, channel: 'website', content_type: 'image', quantity: 1,
      due_date: '2028-01-21', specification: 'U06 target', purpose: 'U06 reuse target',
    });
    const targets = await f.json(brandOwner.context, brandLibrary + '/targets?kind=plan_item');
    const target = targets.items.find((row: {id: string}) => row.id === item.id);
    expect(target.href).toBe(`/app/${bw.id}/plans?plan=${plan.id}&item=${item.id}`);
    const reuseBody = {
      request_id: crypto.randomUUID(), asset_id: asset.id, asset_version: asset.version, target_kind: 'plan_item',
      target_id: item.id, target_version: target.version, channel: 'website', purpose: 'U06 website reuse',
    };
    await expectError(brandViewer.context, 'POST', brandLibrary + '/reuses', reuseBody, 403, 'forbidden');
    let reuse = await f.json(brandMember.context, brandLibrary + '/reuses', 'POST', reuseBody);
    expect(reuse.status).toBe('pending');
    await expectError(brandMember.context, 'POST', brandLibrary + '/reuses', {
      ...reuseBody, request_id: crypto.randomUUID(),
    }, 409, 'library_duplicate');
    await expectError(brandMember.context, 'GET', `${brandLibrary}/reuses/${reuse.id}/download`, undefined, 409, 'library_locked');
    await expectError(brandMember.context, 'POST', `${brandLibrary}/reuses/${reuse.id}/decision`, {
      version: reuse.version, asset_version: asset.version, decision: 'approved', reason: 'U06 member check', scope_confirmed: true,
    }, 403, 'forbidden');
    reuse = await f.json(brandAdmin.context, `${brandLibrary}/reuses/${reuse.id}/decision`, 'POST', {
      version: reuse.version, asset_version: asset.version, decision: 'approved', reason: 'U06 owner check', scope_confirmed: true,
    });
    expect(reuse.can_download).toBe(true);
    let download = await brandOwner.context.request.get(f.apiBase + `/api/v1${brandLibrary}/reuses/${reuse.id}/download`, {headers});
    expect(download.status()).toBe(200);
    expect(download.headers()['content-disposition']).toContain('accepted-assets.zip');
    const zipBytes = await download.body();
    expect(zipBytes.subarray(0, 2).toString()).toBe('PK');
    expect(zipBytes.includes(Buffer.from('usage.json'))).toBe(true);
    expect(zipBytes.includes(Buffer.from('manifest.json'))).toBe(true);

    const rejectedItem = await f.json(brandOwner.context, `${bp}/content-plans/${plan.id}/items`, 'POST', {
      title: 'U06 rejected reuse target', product_id: product.id, channel: 'website', content_type: 'image', quantity: 1,
      due_date: '2028-01-22', specification: 'U06 rejected target', purpose: 'U06 rejected reuse target',
    });
    const rejectedTargets = await f.json(brandOwner.context, brandLibrary + '/targets?kind=plan_item');
    const rejectedTarget = rejectedTargets.items.find((row: {id: string}) => row.id === rejectedItem.id);
    const rejectedBody = {
      request_id: crypto.randomUUID(), asset_id: asset.id, asset_version: asset.version, target_kind: 'plan_item',
      target_id: rejectedItem.id, target_version: rejectedTarget.version, channel: 'website', purpose: 'U06 rejected reuse',
    };
    let rejected = await f.json(brandMember.context, brandLibrary + '/reuses', 'POST', rejectedBody);
    rejected = await f.json(brandAdmin.context, `${brandLibrary}/reuses/${rejected.id}/decision`, 'POST', {
      version: rejected.version, asset_version: asset.version, decision: 'rejected', reason: 'U06 reject scope',
    });
    expect(rejected.status).toBe('rejected');
    expect(rejected.can_download).toBe(false);
    await expectError(brandOwner.context, 'GET', `${brandLibrary}/reuses/${rejected.id}/download`, undefined, 409, 'library_locked');
    let cancelled = await f.json(brandMember.context, brandLibrary + '/reuses', 'POST', {
      ...rejectedBody, request_id: crypto.randomUUID(), purpose: 'U06 cancelled reuse',
    });
    await expectError(brandViewer.context, 'POST', `${brandLibrary}/reuses/${cancelled.id}/cancel`, {
      version: cancelled.version, reason: 'U06 viewer cancel',
    }, 403, 'forbidden');
    cancelled = await f.json(brandMember.context, `${brandLibrary}/reuses/${cancelled.id}/cancel`, 'POST', {
      version: cancelled.version, reason: 'U06 requester cancel',
    });
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.can_download).toBe(false);
    await expectError(brandOwner.context, 'GET', `${brandLibrary}/reuses/${cancelled.id}/download`, undefined, 409, 'library_locked');

    asset = await f.json(brandOwner.context, `${brandLibrary}/assets/${asset.id}`, 'PATCH', {
      version: asset.version, title: 'U06 renamed metadata only',
    });
    expect((await brandOwner.context.request.get(f.apiBase + `/api/v1${brandLibrary}/reuses/${reuse.id}/download`, {headers})).status()).toBe(200);
    asset = await f.json(brandOwner.context, `${brandLibrary}/assets/${asset.id}`, 'PATCH', {
      version: asset.version, usage_scope: 'U06 narrowed policy', rights_confirmed: true,
    });
    await expectError(brandOwner.context, 'GET', `${brandLibrary}/reuses/${reuse.id}/download`, undefined, 409, 'library_scope_conflict');
    expect((await f.json(brandOwner.context, `${brandLibrary}/reuses/${reuse.id}`)).scope_current).toBe(false);
    const finalProject = await f.json(creatorOwner.context, projectPath);
    expect(finalProject.deliverables[0].accepted_quantity).toBe(1);
    expect(finalProject.tasks).toHaveLength(1);

    const projectTargets = await f.json(brandOwner.context, brandLibrary + '/targets?kind=project');
    const projectTarget = projectTargets.items.find((row: {id: string}) => row.id === projectId);
    expect(projectTarget).toBeDefined();
    let projectReuse = await f.json(brandMember.context, brandLibrary + '/reuses', 'POST', {
      request_id: crypto.randomUUID(), asset_id: asset.id, asset_version: asset.version, target_kind: 'project',
      target_id: projectId, target_version: projectTarget.version, channel: 'website', purpose: 'U06 project reuse',
    });
    projectReuse = await f.json(brandAdmin.context, `${brandLibrary}/reuses/${projectReuse.id}/decision`, 'POST', {
      version: projectReuse.version, asset_version: asset.version, decision: 'approved', reason: 'U06 project target check', scope_confirmed: true,
    });
    expect(projectReuse.target_kind).toBe('project');
    expect(projectReuse.can_download).toBe(true);
    expect(projectReuse.target_href).toBe(`/app/${bw.id}/projects/${projectId}`);
    await expectError(brandMember.context, 'POST', brandLibrary + '/reuses', {
      request_id: crypto.randomUUID(), asset_id: asset.id, asset_version: asset.version, target_kind: 'project',
      target_id: projectId, target_version: projectTarget.version, channel: 'xiaohongshu', purpose: 'U06 cross-scope reuse',
    }, 409, 'library_scope_conflict');
    await f.json(brandOwner.context, `${bp}/content-plans/${plan.id}/items/${rejectedItem.id}`, 'PATCH', {
      version: rejectedItem.version, title: 'U06 stale target renamed',
    });
    await expectError(brandMember.context, 'POST', brandLibrary + '/reuses', {
      request_id: crypto.randomUUID(), asset_id: asset.id, asset_version: asset.version, target_kind: 'plan_item',
      target_id: rejectedItem.id, target_version: rejectedTarget.version, channel: 'website', purpose: 'U06 stale target reuse',
    }, 409, 'library_version_conflict');

    await expectError(brandViewer.context, 'PATCH', `${brandLibrary}/assets/${asset.id}`, {
      version: asset.version, archived: true,
    }, 403, 'forbidden');
    const archivedAsset = await f.json(brandAdmin.context, `${brandLibrary}/assets/${asset.id}`, 'PATCH', {
      version: asset.version, archived: true,
    });
    expect(archivedAsset.archived).toBe(true);
    expect((await f.json(brandAdmin.context, brandLibrary + '/assets')).items.some((row: {id: string}) => row.id === asset.id)).toBe(false);
    expect((await f.json(brandAdmin.context, brandLibrary + '/assets?archived=true')).items.some((row: {id: string}) => row.id === asset.id)).toBe(true);
    await expectError(brandMember.context, 'POST', brandLibrary + '/reuses', {
      request_id: crypto.randomUUID(), asset_id: asset.id, asset_version: archivedAsset.version, target_kind: 'project',
      target_id: projectId, target_version: projectTarget.version, channel: 'website', purpose: 'U06 archived reuse',
    }, 409, 'library_locked');
    const archivedApprovedDownload = await brandOwner.context.request.get(f.apiBase + `/api/v1${brandLibrary}/reuses/${projectReuse.id}/download`, {headers});
    expect(archivedApprovedDownload.status()).toBe(200);
    await libraryPage.goto(`/app/${bw.id}/library`);
    await expect(libraryPage.getByRole('button', {name: '查看 U06 renamed metadata only', exact: true})).toHaveCount(0);
    await libraryPage.getByLabel('已归档', {exact: true}).check();
    await expect(libraryPage.getByRole('button', {name: '查看 U06 renamed metadata only', exact: true})).toBeVisible();
    await libraryPage.getByRole('tab', {name: '复用记录', exact: true}).click();
    await expect(libraryPage.getByText('U06 project reuse', {exact: true})).toBeVisible();

    const brandMembers = await f.json(brandOwner.context, `${bp}/members`);
    const brandMemberRow = brandMembers.items.find((row: {user_id: string}) => row.user_id === brandMember.user.id);
    expect((await brandOwner.context.request.delete(f.apiBase + `/api/v1${bp}/members/${brandMemberRow.id}`, {headers})).ok()).toBeTruthy();
    await expectError(brandMember.context, 'GET', `${brandLibrary}/assets/${asset.id}`, undefined, 404, 'workspace_not_found');
    await expectError(brandMember.context, 'GET', `${brandLibrary}/reuses/${reuse.id}`, undefined, 404, 'workspace_not_found');
    expect((await f.json(brandViewer.context, `${brandLibrary}/assets/${asset.id}`)).id).toBe(asset.id);

    const creatorMembers = await f.json(creatorOwner.context, `${cp}/members`);
    const creatorMemberRow = creatorMembers.items.find((row: {user_id: string}) => row.user_id === creatorMember.user.id);
    expect((await creatorOwner.context.request.delete(f.apiBase + `/api/v1${cp}/members/${creatorMemberRow.id}`, {headers})).ok()).toBeTruthy();
    await expectError(creatorMember.context, 'GET', `${creatorLibrary}/assets/${creatorAsset.id}`, undefined, 404, 'workspace_not_found');
    expect((await f.json(creatorViewer.context, `${creatorLibrary}/assets/${creatorAsset.id}`)).id).toBe(creatorAsset.id);

    const pendingItem = await f.json(brandOwner.context, `${bp}/content-plans/${plan.id}/items`, 'POST', {
      title: 'U06 pending reuse target', product_id: product.id, channel: 'website', content_type: 'image', quantity: 1,
      due_date: '2028-01-23', specification: 'U06 target', purpose: 'U06 pending reuse target',
    });
    const availableItem = await f.json(brandOwner.context, `${bp}/content-plans/${plan.id}/items`, 'POST', {
      title: 'U06 new reuse after loss target', product_id: product.id, channel: 'website', content_type: 'image', quantity: 1,
      due_date: '2028-01-24', specification: 'U06 target', purpose: 'U06 new reuse after loss target',
    });
    const newTargets = await f.json(brandOwner.context, brandLibrary + '/targets?kind=plan_item&limit=100');
    const pendingTarget = newTargets.items.find((row: {id: string}) => row.id === pendingItem.id);
    const availableTarget = newTargets.items.find((row: {id: string}) => row.id === availableItem.id);
    expect(pendingTarget).toBeTruthy();
    expect(availableTarget).toBeTruthy();
    const restoredAsset = await f.json(brandOwner.context, `${brandLibrary}/assets/${asset.id}`, 'PATCH', {
      version: archivedAsset.version, archived: false,
    });
    expect(restoredAsset.archived).toBe(false);
    const pendingBeforeLoss = await f.json(brandOwner.context, brandLibrary + '/reuses', 'POST', {
      request_id: crypto.randomUUID(), asset_id: asset.id, asset_version: restoredAsset.version, target_kind: 'plan_item',
      target_id: pendingItem.id, target_version: pendingTarget.version, channel: 'website', purpose: 'U06 pending reuse target',
    });
    expect(pendingBeforeLoss.status).toBe('pending');

    // ---- U06-04: corrupted source bytes (same size, wrong content) are a REAL 409 ----
    // The library reads the original formal media file on every preview/reuse/approval;
    // a byte-corrupt file fails the size/PIL/manifest checks with resource_invalid,
    // distinct from the 503 storage_unavailable of a missing file below.
    const sourceMediaPath = resolve(storageRoot, sourceMediaKey);
    const originalBytes = readFileSync(sourceMediaPath);
    writeFileSync(sourceMediaPath, Buffer.alloc(originalBytes.length, 0));
    const corruptPreview = await brandViewer.context.request.get(f.apiBase + asset.preview_url, {headers});
    expect(corruptPreview.status()).toBe(409);
    expect((await corruptPreview.json()).error.code).toBe('library_resource_invalid');
    // A brand-new reuse against the corrupt source is refused with no record.
    const corruptItem = await f.json(brandOwner.context, `${bp}/content-plans/${plan.id}/items`, 'POST', {
      title: 'U06 corrupt source target', product_id: product.id, channel: 'website', content_type: 'image', quantity: 1,
      due_date: '2028-01-25', specification: 'U06 target', purpose: 'U06 corrupt source target',
    });
    const corruptTargets = await f.json(brandOwner.context, brandLibrary + '/targets?kind=plan_item&limit=100');
    const corruptTarget = corruptTargets.items.find((row: {id: string}) => row.id === corruptItem.id);
    // brandMember was removed from the workspace above; the owner requests new reuses.
    await expectError(brandOwner.context, 'POST', brandLibrary + '/reuses', {
      request_id: crypto.randomUUID(), asset_id: asset.id, asset_version: restoredAsset.version, target_kind: 'plan_item',
      target_id: corruptItem.id, target_version: corruptTarget.version, channel: 'website', purpose: 'U06 corrupt source reuse',
    }, 409, 'library_resource_invalid');
    expect((await f.json(brandOwner.context, `${brandLibrary}/reuses?asset_id=${asset.id}`)).items.some((row: {purpose: string}) => row.purpose === 'U06 corrupt source reuse')).toBe(false);
    // Approving the pending reuse against the corrupt source is refused; the record stays pending.
    await expectError(brandAdmin.context, 'POST', `${brandLibrary}/reuses/${pendingBeforeLoss.id}/decision`, {
      version: pendingBeforeLoss.version, asset_version: restoredAsset.version, decision: 'approved', reason: 'U06 corrupt approve', scope_confirmed: true,
    }, 409, 'library_resource_invalid');
    expect((await f.json(brandOwner.context, `${brandLibrary}/reuses/${pendingBeforeLoss.id}`)).status).toBe('pending');
    // The approved old download is refused too while the bytes are corrupt.
    const corruptDownload = await brandOwner.context.request.get(f.apiBase + `/api/v1${brandLibrary}/reuses/${projectReuse.id}/download`, {headers});
    expect(corruptDownload.status()).toBe(409);
    expect((await corruptDownload.json()).error.code).toBe('library_resource_invalid');
    // Restore the true bytes: the same approval that just failed now succeeds,
    // proving the 409 came from the bytes and not from a state change.
    writeFileSync(sourceMediaPath, originalBytes);
    const approvedAfterRestore = await f.json(brandAdmin.context, `${brandLibrary}/reuses/${pendingBeforeLoss.id}/decision`, 'POST', {
      version: pendingBeforeLoss.version, asset_version: restoredAsset.version, decision: 'approved', reason: 'U06 restored approve', scope_confirmed: true,
    });
    expect(approvedAfterRestore.can_download).toBe(true);
    expect((await brandOwner.context.request.get(f.apiBase + `/api/v1${brandLibrary}/reuses/${pendingBeforeLoss.id}/download`, {headers})).status()).toBe(200);
    // Decision replays: the pre-decision version now conflicts; the current version is locked.
    await expectError(brandAdmin.context, 'POST', `${brandLibrary}/reuses/${pendingBeforeLoss.id}/decision`, {
      version: pendingBeforeLoss.version, asset_version: restoredAsset.version, decision: 'approved', reason: 'U06 stale replay', scope_confirmed: true,
    }, 409, 'library_version_conflict');
    await expectError(brandAdmin.context, 'POST', `${brandLibrary}/reuses/${pendingBeforeLoss.id}/decision`, {
      version: approvedAfterRestore.version, asset_version: restoredAsset.version, decision: 'rejected', reason: 'U06 decided replay',
    }, 409, 'library_locked');
    // An archived asset refuses new approvals even with intact bytes.
    const secondPending = await f.json(brandOwner.context, brandLibrary + '/reuses', 'POST', {
      request_id: crypto.randomUUID(), asset_id: asset.id, asset_version: restoredAsset.version, target_kind: 'plan_item',
      target_id: availableItem.id, target_version: availableTarget.version, channel: 'website', purpose: 'U06 archived approve target',
    });
    const reArchived = await f.json(brandAdmin.context, `${brandLibrary}/assets/${asset.id}`, 'PATCH', {
      version: restoredAsset.version, archived: true,
    });
    await expectError(brandAdmin.context, 'POST', `${brandLibrary}/reuses/${secondPending.id}/decision`, {
      version: secondPending.version, asset_version: reArchived.version, decision: 'approved', reason: 'U06 archived approve', scope_confirmed: true,
    }, 409, 'library_locked');
    const reRestored = await f.json(brandAdmin.context, `${brandLibrary}/assets/${asset.id}`, 'PATCH', {
      version: reArchived.version, archived: false,
    });
    expect(reRestored.archived).toBe(false);
    // Keep secondPending PENDING: the loss section below proves a missing file
    // refuses approval with 503 and the requester can still cancel it.
    // The loss section re-reads the asset version through this variable.
    Object.assign(restoredAsset, reRestored);

    unlinkSync(resolve(storageRoot, sourceMediaKey));
    const lostBrandPreview = await brandViewer.context.request.get(f.apiBase + asset.preview_url, {headers});
    expect(lostBrandPreview.status()).toBe(503);
    expect((await lostBrandPreview.json()).error.code).toBe('library_storage_unavailable');
    const lostCreatorPreview = await creatorAdmin.context.request.get(f.apiBase + creatorAsset.preview_url, {headers});
    expect(lostCreatorPreview.status()).toBe(503);
    expect((await lostCreatorPreview.json()).error.code).toBe('library_storage_unavailable');
    const lostBrandDownload = await brandViewer.context.request.get(f.apiBase + `/api/v1${brandLibrary}/reuses/${projectReuse.id}/download`, {headers});
    expect(lostBrandDownload.status()).toBe(503);
    expect((await lostBrandDownload.json()).error.code).toBe('library_storage_unavailable');
    const lostCreatorDownload = await creatorAdmin.context.request.get(f.apiBase + `/api/v1${creatorLibrary}/reuses/${creatorReuse.id}/download`, {headers});
    expect(lostCreatorDownload.status()).toBe(503);
    expect((await lostCreatorDownload.json()).error.code).toBe('library_storage_unavailable');
    const pendingApproval = await brandOwner.context.request.post(f.apiBase + `/api/v1${brandLibrary}/reuses/${secondPending.id}/decision`, {
      headers, data: {version: secondPending.version, asset_version: restoredAsset.version, decision: 'approved', reason: 'U06 source unavailable', scope_confirmed: true},
    });
    expect(pendingApproval.status()).toBe(503);
    expect((await pendingApproval.json()).error.code).toBe('library_storage_unavailable');
    // The approved-before-loss reuse also loses its download once the file is gone.
    const lostApprovedDownload = await brandOwner.context.request.get(f.apiBase + `/api/v1${brandLibrary}/reuses/${pendingBeforeLoss.id}/download`, {headers});
    expect(lostApprovedDownload.status()).toBe(503);
    expect((await lostApprovedDownload.json()).error.code).toBe('library_storage_unavailable');
    const newAfterLossItem = await f.json(brandOwner.context, `${bp}/content-plans/${plan.id}/items`, 'POST', {
      title: 'U06 fresh after-loss target', product_id: product.id, channel: 'website', content_type: 'image', quantity: 1,
      due_date: '2028-01-26', specification: 'U06 target', purpose: 'U06 fresh after-loss target',
    });
    const freshTargets = await f.json(brandOwner.context, brandLibrary + '/targets?kind=plan_item&limit=100');
    const freshTarget = freshTargets.items.find((row: {id: string}) => row.id === newAfterLossItem.id);
    const newAfterLoss = await brandOwner.context.request.post(f.apiBase + `/api/v1${brandLibrary}/reuses`, {
      headers, data: {
        request_id: crypto.randomUUID(), asset_id: asset.id, asset_version: restoredAsset.version, target_kind: 'plan_item',
        target_id: newAfterLossItem.id, target_version: freshTarget.version, channel: 'website', purpose: 'U06 new reuse after source loss',
      },
    });
    expect(newAfterLoss.status()).toBe(503);
    expect((await newAfterLoss.json()).error.code).toBe('library_storage_unavailable');
    const cancelledPending = await f.json(brandOwner.context, `${brandLibrary}/reuses/${secondPending.id}/cancel`, 'POST', {
      version: secondPending.version, reason: 'U06 source unavailable',
    });
    expect(cancelledPending.status).toBe('cancelled');
    const lostLibraryPage = await creatorAdmin.context.newPage();
    await lostLibraryPage.goto(`/app/${cw.id}/library`);
    await expect(lostLibraryPage.getByText('预览不可用', {exact: true})).toBeVisible();
    await lostLibraryPage.getByRole('tab', {name: '复用记录', exact: true}).click();
    await lostLibraryPage.getByRole('button', {name: /^查看用途/}).click();
    const lostReuseDetail = lostLibraryPage.getByRole('region', {name: '复用完整详情', exact: true});
    await expect(lostReuseDetail).toContainText('U06 creator project reuse');
    const failedUiDownload = lostLibraryPage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/download'));
    await lostReuseDetail.getByRole('button', {name: '下载用途包', exact: true}).click();
    expect((await failedUiDownload).status()).toBe(503);
    await expect(lostLibraryPage.getByText('操作未完成：library_storage_unavailable', {exact: true})).toBeVisible();
    await lostLibraryPage.close();

    const reRegBrief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, title: 'U06 re-registration source brief', objective: 'U06 accepted source without registration',
      requirements: 'One accepted image source for source-loss registration check', audience: '', channel: 'website',
      content_type: 'image', quantity: 1, due_date: '2028-01-20', budget_minor: 10000,
    });
    let reRegReady = await f.json(brandOwner.context, `${bp}/brand/briefs/${reRegBrief.id}`, 'PATCH', {
      version: reRegBrief.version, status: 'ready',
    });
    const reRegProposal = await f.json(brandOwner.context, `${bp}/brand/briefs/${reRegReady.id}/proposals`, 'POST', {
      partner_id: partner.id, amount_minor: 10000, due_date: '2028-01-20', notes: '',
    });
    reRegReady = await f.json(brandOwner.context, `${bp}/brand/briefs/${reRegReady.id}`);
    const reRegProject = await f.json(brandOwner.context, `${bp}/brand/briefs/${reRegReady.id}/start-project`, 'POST', {
      version: reRegReady.version, proposal_id: reRegProposal.id, proposal_version: reRegProposal.version,
    });
    const reRegProjectPath = `${bp}/brand/projects/${reRegProject.id}`;
    const reRegTask = await f.json(brandOwner.context, `${reRegProjectPath}/tasks`, 'POST', {
      title: 'U06 re-registration source task', specification: 'Accepted source without registration', due_date: '2028-01-19',
      assignee_id: brandOwner.user.id, deliverable_id: reRegProject.deliverables[0].id,
    });
    const mediaBeforeReReg = new Set(readdirSync(storageRoot));
    const reRegUpload = await brandOwner.context.request.post(f.apiBase + `/api/v1${bp}/catalog/media`, {
      headers,
      multipart: {brand_id: brandRow.id, file: {name: 'u06-rereg-source.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/mountain.jpg')}},
    });
    expect(reRegUpload.status()).toBe(201);
    const reRegMedia = await reRegUpload.json();
    const reRegNewMedia = readdirSync(storageRoot).filter(name => !mediaBeforeReReg.has(name) && /^[0-9a-f]{32}\.(jpg|png|webp)$/.test(name));
    expect(reRegNewMedia, 'U06 re-registration source upload should create exactly one new catalog media file').toHaveLength(1);
    const reRegSubmission = await f.json(brandOwner.context, `${reRegProjectPath}/tasks/${reRegTask.id}/submissions`, 'POST', {
      version: reRegTask.version, note: 'U06 re-registration source', media_ids: [reRegMedia.id], declared_quantity: 1,
    });
    const reRegTaskState = (await f.json(brandOwner.context, `${reRegProjectPath}/tasks`)).items.find((row: {id: string}) => row.id === reRegTask.id);
    await f.json(brandOwner.context, `${reRegProjectPath}/tasks/${reRegTask.id}/submissions/${reRegSubmission.id}/review`, 'POST', {
      version: reRegTaskState.version, decision: 'accepted', comment: 'U06 accepted source without registration',
    });
    unlinkSync(resolve(storageRoot, reRegNewMedia[0]));
    const reRegAfterLoss = await brandOwner.context.request.post(f.apiBase + `/api/v1${brandLibrary}/assets`, {
      headers, data: {
        request_id: crypto.randomUUID(), submission_id: reRegSubmission.id, title: 'U06 registration after source loss',
        category: 'photography', tags: ['U06'], usage_scope: 'Only U06 website use', allowed_channels: ['website'], rights_confirmed: true,
      },
    });
    expect(reRegAfterLoss.status()).toBe(503);
    expect((await reRegAfterLoss.json()).error.code).toBe('library_storage_unavailable');
    const reRegAssets = await f.json(brandOwner.context, brandLibrary + '/assets');
    expect(reRegAssets.items.some((row: {title: string}) => row.title === 'U06 registration after source loss')).toBe(false);
  } finally {
    await f.close();
  }
});
