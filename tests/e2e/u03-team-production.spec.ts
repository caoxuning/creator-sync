import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

test('U03 team production: creative confirmation, task link, resource conflict, reschedule and member removal', async ({browser}) => {
  test.setTimeout(180000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('U03 brand owner');
    const creatorOwner = await f.account('U03 creator owner');
    const bw = await f.json(brandOwner.context, '/workspaces', 'POST', {name: 'U03 brand workspace', kind: 'client'});
    const cw = await f.json(creatorOwner.context, '/workspaces', 'POST', {name: 'U03 creator workspace', kind: 'creator'});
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
    const creatorMember = await inviteRole('member', 'U03 creator member');
    const creatorViewer = await inviteRole('viewer', 'U03 creator viewer');
    const creatorAdmin = await inviteRole('admin', 'U03 creator admin');
    const brandAdmin = await inviteBrandRole('admin', 'U03 brand admin');
    const brandMember = await inviteBrandRole('member', 'U03 brand member');
    const brandViewer = await inviteBrandRole('viewer', 'U03 brand viewer');

    const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', {name: 'U03 brand'});
    const product = await f.json(brandOwner.context, `${bp}/catalog/products`, 'POST', {
      brand_id: brandRow.id, name: 'U03 product', description: 'U03 synthetic product',
    });
    const uploaded = await brandOwner.context.request.post(f.apiBase + `/api/v1${bp}/catalog/media`, {
      headers,
      multipart: {
        brand_id: brandRow.id, product_id: product.id,
        file: {name: 'u03-reference.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/mountain.jpg')},
      },
    });
    expect(uploaded.status()).toBe(201);
    const image = await uploaded.json();
    const partner = await f.json(brandOwner.context, `${bp}/brand/partners`, 'POST', {name: 'U03 studio', kind: 'team', specialty: '', contact: '', notes: ''});
    let brief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, product_id: product.id, reference_media_ids: [image.id], title: 'U03 production brief',
      objective: 'U03 manual production', requirements: 'Keep real product appearance', audience: '',
      channel: 'website', content_type: 'image', quantity: 2, due_date: '2028-01-20', budget_minor: 20000,
    });
    brief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', {version: brief.version, status: 'ready'});
    let cooperation = await f.json(brandOwner.context, `${bp}/cooperations`, 'POST', {
      brief_id: brief.id, partner_id: partner.id, creator_workspace_id: cw.id, brief_version: brief.version,
      share_product_facts: false, shared_media_ids: [image.id],
    });
    const cooperationPath = `${cp}/cooperations/${cooperation.id}`;
    cooperation = await f.json(creatorOwner.context, cooperationPath + '/respond', 'POST', {version: cooperation.version, decision: 'accepted'});
    cooperation = await f.json(creatorOwner.context, cooperationPath + '/quotes', 'POST', {
      version: cooperation.version, quantity: 2, amount_minor: 15000, due_date: '2028-01-19',
      scope: 'U03 two image production', revision_limit: 2, notes: '',
    });
    cooperation = await f.json(creatorOwner.context, cooperationPath + `/quotes/${cooperation.quotes[0].id}/submit`, 'POST', {version: cooperation.version});
    const quote = cooperation.quotes[0];
    cooperation = await f.json(brandOwner.context, `${bp}/cooperations/${cooperation.id}/quotes/${quote.id}/confirm`, 'POST', {
      version: cooperation.version, brief_version: brief.version, quote_version: quote.version,
    });
    const projectId = cooperation.project_id;
    const projectPath = `${cp}/production/projects/${projectId}`;
    const brandProjectPath = `${bp}/brand/projects/${projectId}`;
    const creativePath = projectPath + '/creative';
    const brandCreativePath = brandProjectPath + '/creative';

    const sectionId = crypto.randomUUID();
    const shotId = crypto.randomUUID();
    const content = {
      title: 'U03 manual plan', concept: 'U03 manual storyboard for real product',
      sections: [{id: sectionId, title: 'Opening', copy: 'Show the product in context', voiceover: 'U03 voiceover'}],
      shots: [{id: shotId, title: 'Hero shot', visual: 'Keep the real product appearance', voiceover: '', duration_seconds: 5, section_id: sectionId, media_ids: [image.id]}],
    };
    let creative = await f.json(creatorMember.context, creativePath);
    const foreignContent = structuredClone(content);
    foreignContent.shots[0].media_ids = [crypto.randomUUID()];
    await expectError(creatorMember.context, 'POST', creativePath + '/draft', {
      version: creative.version, project_version: creative.project_version, source_version: creative.source_version, content: foreignContent,
    }, 409, 'creative_reference_invalid');
    await expectError(creatorViewer.context, 'POST', creativePath + '/draft', {
      version: creative.version, project_version: creative.project_version, source_version: creative.source_version, content,
    }, 403, 'forbidden');
    creative = await f.json(creatorMember.context, creativePath + '/draft', 'POST', {
      version: creative.version, project_version: creative.project_version, source_version: creative.source_version, content,
    });
    for (const person of [creatorMember, creatorViewer]) {
      await expectError(person.context, 'POST', creativePath + '/submit', {
        version: creative.version, project_version: creative.project_version, source_version: creative.source_version,
        request_id: crypto.randomUUID(),
      }, 403, 'forbidden');
    }
    creative = await f.json(creatorAdmin.context, creativePath + '/submit', 'POST', {
      version: creative.version, project_version: creative.project_version, source_version: creative.source_version,
      request_id: crypto.randomUUID(),
    });
    let revision = creative.revisions[0];
    expect((await f.json(brandMember.context, brandCreativePath)).can_review).toBe(false);
    expect((await f.json(brandViewer.context, brandCreativePath)).can_review).toBe(false);
    let brandCreative = await f.json(brandAdmin.context, brandCreativePath);
    const returnBody = {
      version: brandCreative.version, project_version: brandCreative.project_version, decision: 'changes_requested', note: 'U03 revise the storyboard',
    };
    for (const person of [brandMember, brandViewer]) {
      await expectError(person.context, 'POST', brandCreativePath + `/revisions/${revision.id}/review`, returnBody, 403, 'forbidden');
    }
    brandCreative = await f.json(brandAdmin.context, brandCreativePath + `/revisions/${revision.id}/review`, 'POST', returnBody);
    expect(brandCreative.confirmed_revision_id).toBeNull();
    creative = await f.json(creatorMember.context, creativePath);
    const changed = structuredClone(content);
    changed.shots[0].visual = 'Show the product and creator proportions while keeping the real appearance';
    creative = await f.json(creatorMember.context, creativePath + '/draft', 'POST', {
      version: creative.version, project_version: creative.project_version, source_version: creative.source_version, content: changed,
    });
    creative = await f.json(creatorAdmin.context, creativePath + '/submit', 'POST', {
      version: creative.version, project_version: creative.project_version, source_version: creative.source_version,
      request_id: crypto.randomUUID(),
    });
    revision = creative.revisions[0];
    brandCreative = await f.json(brandAdmin.context, brandCreativePath);
    const reviewBody = {
      version: brandCreative.version, project_version: brandCreative.project_version, decision: 'confirmed', note: 'U03 confirmed after revision',
    };
    for (const person of [brandMember, brandViewer]) {
      await expectError(person.context, 'POST', brandCreativePath + `/revisions/${revision.id}/review`, reviewBody, 403, 'forbidden');
    }
    brandCreative = await f.json(brandAdmin.context, brandCreativePath + `/revisions/${revision.id}/review`, 'POST', reviewBody);
    expect(brandCreative.confirmed_revision_id).toBe(revision.id);
    expect((await f.json(creatorOwner.context, creativePath)).confirmed_revision_id).toBe(revision.id);

    let project = await f.json(creatorOwner.context, projectPath);
    const task = await f.json(creatorOwner.context, projectPath + '/tasks', 'POST', {
      project_version: project.version, title: 'U03 production task', specification: 'Follow the confirmed U03 storyboard',
      assignee_id: creatorMember.user.id, due_date: '2028-01-18', deliverable_id: project.deliverables[0].id,
    });
    creative = await f.json(creatorOwner.context, creativePath);
    creative = await f.json(creatorOwner.context, creativePath + '/links', 'POST', {
      version: creative.version, project_version: creative.project_version, revision_id: revision.id,
      item_id: shotId, task_id: task.id,
    });
    expect(creative.task_links).toEqual([{revision_id: revision.id, item_id: shotId, task_id: task.id}]);
    expect((await f.json(creatorOwner.context, projectPath)).tasks.find((row: {id: string}) => row.id === task.id).assignee_id).toBe(creatorMember.user.id);
    const creativePage = await brandAdmin.context.newPage();
    await creativePage.goto(`/app/${bw.id}/projects/${projectId}/creative`);
    await expect(creativePage.getByRole('heading', {name: '策划与分镜', exact: true})).toBeVisible();

    const resourcePath = `${cp}/resources`;
    await expectError(creatorViewer.context, 'POST', resourcePath, {
      request_id: crypto.randomUUID(), kind: 'equipment', name: 'U03 viewer camera', user_id: null, skills: [], notes: '',
    }, 403, 'forbidden');
    const person = await f.json(creatorOwner.context, resourcePath, 'POST', {
      request_id: crypto.randomUUID(), kind: 'person', name: 'U03 photographer', user_id: creatorMember.user.id, skills: ['摄影'], notes: '',
    });
    const camera = await f.json(creatorOwner.context, resourcePath, 'POST', {
      request_id: crypto.randomUUID(), kind: 'equipment', name: 'U03 camera', user_id: null, skills: [], notes: '',
    });
    const venue = await f.json(creatorOwner.context, resourcePath, 'POST', {
      request_id: crypto.randomUUID(), kind: 'venue', name: 'U03 venue', user_id: null, skills: [], notes: '',
    });
    const day = '2028-01-16';
    const at = (hour: number) => `${day}T${String(hour).padStart(2, '0')}:00:00+08:00`;
    const unavailability = await f.json(creatorMember.context, `${resourcePath}/${person.id}/unavailability`, 'POST', {
      request_id: crypto.randomUUID(), resource_version: person.version,
      starts_at: at(9), ends_at: at(10), reason: 'U03 personal unavailability',
    });
    async function resourceRefs() {
      const refs = [];
      for (const resource of [person, camera, venue]) {
        const current = await f.json(creatorOwner.context, `${resourcePath}/${resource.id}`);
        refs.push({id: current.id, version: current.version});
      }
      return refs;
    }
    project = await f.json(creatorOwner.context, projectPath);
    const currentTask = project.tasks.find((row: {id: string}) => row.id === task.id);
    const bookingBody = {
      request_id: crypto.randomUUID(), title: 'U03 resource booking', resources: await resourceRefs(),
      starts_at: at(11), ends_at: at(13), notes: 'U03 three resource booking',
      project_id: projectId, task_id: task.id, project_version: project.version, task_version: currentTask.version,
    };
    await expectError(creatorViewer.context, 'POST', `${cp}/resource-bookings`, bookingBody, 403, 'forbidden');
    let booking = await f.json(creatorOwner.context, `${cp}/resource-bookings`, 'POST', bookingBody);
    expect(booking.state).toBe('confirmed');
    expect(booking.task.id).toBe(task.id);
    expect(booking.resources).toHaveLength(3);
    const overlap = await f.json(creatorOwner.context, `${cp}/resource-bookings/check`, 'POST', {
      resources: await resourceRefs(), starts_at: at(10), ends_at: at(12), exclude_booking_id: null,
    });
    expect(overlap.available).toBe(false);
    await expectError(creatorOwner.context, 'POST', `${cp}/resource-bookings`, {
      ...bookingBody, request_id: crypto.randomUUID(), starts_at: at(10), ends_at: at(12),
    }, 409, 'schedule_conflict');
    const blockedMove = await creatorOwner.context.request.post(f.apiBase + `/api/v1${cp}/resource-bookings/${booking.id}/reschedule`, {
      headers,
      data: {
        version: booking.version, title: booking.title, resources: await resourceRefs(),
        starts_at: at(9), ends_at: at(11), notes: booking.notes, reason: 'U03 move into unavailable time',
        project_version: project.version, task_version: currentTask.version,
      },
    });
    expect(blockedMove.status()).toBe(409);
    expect((await blockedMove.json()).error.code).toBe('schedule_conflict');
    expect((await f.json(creatorOwner.context, `${cp}/resource-bookings/${booking.id}`)).version).toBe(1);

    const currentPerson = await f.json(creatorMember.context, `${resourcePath}/${person.id}`);
    await f.json(creatorMember.context, `${resourcePath}/${person.id}/unavailability/${unavailability.id}/cancel`, 'POST', {
      version: unavailability.version, resource_version: currentPerson.version,
    });
    booking = await f.json(creatorOwner.context, `${cp}/resource-bookings/${booking.id}/reschedule`, 'POST', {
      version: booking.version, title: booking.title, resources: await resourceRefs(),
      starts_at: at(9), ends_at: at(11), notes: booking.notes, reason: 'U03 move after member availability change',
      project_version: project.version, task_version: currentTask.version,
    });
    expect(booking.state).toBe('confirmed');
    expect(booking.events).toHaveLength(1);
    expect(booking.events[0].action).toBe('rescheduled');
    expect(booking.task.id).toBe(task.id);
    booking = await f.json(creatorOwner.context, `${cp}/resource-bookings/${booking.id}/cancel`, 'POST', {
      version: booking.version, reason: 'U03 release resources without cancelling the task',
    });
    expect(booking.state).toBe('cancelled');
    const released = await f.json(creatorOwner.context, `${cp}/resource-bookings/check`, 'POST', {
      resources: await resourceRefs(), starts_at: at(9), ends_at: at(11), exclude_booking_id: null,
    });
    expect(released.available).toBe(true);
    expect((await f.json(creatorOwner.context, projectPath)).tasks.find((row: {id: string}) => row.id === task.id).status).toBe('todo');

    const deliveryUpload = await creatorMember.context.request.post(f.apiBase + `/api/v1${projectPath}/uploads`, {
      headers,
      multipart: {file: {name: 'u03-delivery.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/mountain.jpg')}},
    });
    expect(deliveryUpload.status()).toBe(201);
    const deliveredImage = await deliveryUpload.json();
    project = await f.json(creatorOwner.context, projectPath);
    const currentDeliveryTask = project.tasks.find((row: {id: string}) => row.id === task.id);
    let deliveredTask = await f.json(creatorMember.context, projectPath + `/tasks/${task.id}/draft`, 'POST', {
      version: currentDeliveryTask.version, note: 'U03 formal image delivery', declared_quantity: 1, media_ids: [deliveredImage.id],
    });
    await expectError(creatorMember.context, 'POST', projectPath + `/tasks/${task.id}/submit`, {version: deliveredTask.version}, 403, 'forbidden');
    deliveredTask = await f.json(creatorAdmin.context, projectPath + `/tasks/${task.id}/submit`, 'POST', {version: deliveredTask.version});
    const deliveryBrandTasks = await f.json(brandOwner.context, `${brandProjectPath}/tasks`);
    const deliveryBrandTask = deliveryBrandTasks.items.find((row: {id: string}) => row.id === deliveredTask.brand_task_id);
    expect(deliveryBrandTask).toBeTruthy();
    const deliverySubmissionId = deliveredTask.submissions[deliveredTask.submissions.length - 1].id;
    const deliveryReview = {version: deliveryBrandTask.version, decision: 'accepted', comment: 'U03 accepted delivery'};
    for (const person of [brandMember, brandViewer]) {
      await expectError(person.context, 'POST', `${brandProjectPath}/tasks/${deliveryBrandTask.id}/submissions/${deliverySubmissionId}/review`, deliveryReview, 403, 'forbidden');
    }
    await f.json(brandAdmin.context, `${brandProjectPath}/tasks/${deliveryBrandTask.id}/submissions/${deliverySubmissionId}/review`, 'POST', deliveryReview);
    const acceptedProject = await f.json(creatorOwner.context, projectPath);
    expect(acceptedProject.deliverables[0].accepted_quantity).toBe(1);
    expect(acceptedProject.tasks.find((row: {id: string}) => row.id === task.id).status).toBe('accepted');

    const members = await f.json(creatorOwner.context, `${cp}/members`);
    const memberRow = members.items.find((row: {user_id: string}) => row.user_id === creatorMember.user.id);
    const removed = await creatorOwner.context.request.delete(f.apiBase + `/api/v1${cp}/members/${memberRow.id}`, {headers});
    expect(removed.ok()).toBeTruthy();
    await expectError(creatorMember.context, 'GET', projectPath, undefined, 404, 'workspace_not_found');
    await expectError(creatorMember.context, 'GET', creativePath, undefined, 404, 'workspace_not_found');
    expect((await f.json(creatorViewer.context, projectPath)).tasks.find((row: {id: string}) => row.id === task.id)).toBeTruthy();
    expect((await f.json(creatorOwner.context, `${resourcePath}/${camera.id}`)).archived).toBe(false);
  } finally {
    await f.close();
  }
});
