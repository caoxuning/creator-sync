import test from 'node:test';
import assert from 'node:assert/strict';
import { api, ApiError, errorMessage } from '../src/lib/api.ts';

const codes = [
  'database_unavailable','unauthenticated','invalid_credentials','email_exists',
  'forbidden','origin_forbidden','owner_cannot_leave','workspace_not_found','member_not_found',
  'invitation_not_found','already_member','invitation_exists','invitation_accepted',
  'invitation_expired','invitation_revoked','invitation_email_mismatch','inviter_permission_changed',
  'invalid_input','not_found','http_error','internal_error',
];

test('procurement conflicts distinguish capacity, frozen demand and unavailable group',async t=>{
  for(const [code,expected] of [['allocation_capacity_exceeded',/剩余.*数量/],['brief_allocated',/已分配/],['plan_item_brief_linked',/关联.*需求/],['engagement_not_found',/总体项目/]]) {
    t.mock.method(globalThis,'fetch',async()=>Response.json({error:{code,message:'private allocator detail'}},{status:409}));
    await assert.rejects(api('/workspaces/test/brand/engagements'),error=>expected.test(error.message)&&!error.message.includes('private'));
    t.mock.restoreAll();
  }
});

test('cooperation conflicts explain the specific recovery instead of raw server details',async t=>{
  for(const [code,expected] of [['brief_version_conflict',/撤销.*重新邀请/],['quote_immutable',/正式提交/],['partner_creator_conflict',/已关联/],['external_cooperation_required',/合作邀请/]]) {
    t.mock.method(globalThis,'fetch',async()=>Response.json({error:{code,message:'private server detail'}},{status:409}));
    await assert.rejects(api('/workspaces/test/cooperations'),error=>expected.test(error.message)&&!error.message.includes('private'));
    t.mock.restoreAll();
  }
});

test('production errors describe the publication and completion boundary without raw details',async t=>{
  for(const [code,expected] of [['external_task_read_only',/创作者/],['external_project_read_only',/创作者/],['project_locked',/收尾/],['delivery_media_required',/图片/],['production_not_found',/制作/]]) {
    t.mock.method(globalThis,'fetch',async()=>Response.json({error:{code,message:'private production details'}},{status:409}));
    await assert.rejects(api('/workspaces/test/production/projects'),error=>expected.test(error.message)&&!error.message.includes('private'));
    t.mock.restoreAll();
  }
});

test('known backend error codes are translated to Chinese without exposing raw messages', async t => {
  for (const code of codes) {
    t.mock.method(globalThis,'fetch',async () => Response.json({error:{code,message:'ENGLISH RAW SERVER MESSAGE'}},{status:400}));
    await assert.rejects(api('/auth/login'), error => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code,code);
      assert.match(error.message,/[\u4e00-\u9fff]/);
      assert.equal(error.message.includes('ENGLISH'),false);
      return true;
    });
    t.mock.restoreAll();
  }
});

test('unknown backend errors and non-JSON proxy failures have Chinese fallbacks', async t => {
  t.mock.method(globalThis,'fetch',async () => Response.json({error:{code:'future_code',message:'Untranslated response'}},{status:409}));
  await assert.rejects(api('/auth/login'), error => error.status === 409 && /[\u4e00-\u9fff]/.test(error.message) && !error.message.includes('Untranslated'));
  t.mock.restoreAll();
  t.mock.method(globalThis,'fetch',async () => new Response('Bad Gateway',{status:502}));
  await assert.rejects(api('/auth/login'), error => error.status === 502 && /[\u4e00-\u9fff]/.test(error.message));
});

test('client uses same-origin cookies and invitation token stays in the request body', async t => {
  let received;
  t.mock.method(globalThis,'fetch',async (url,options) => {received={url,options};return Response.json({status:'pending'});});
  await api('/invitations/preview',{method:'POST',body:{token:'test-only-token'}});
  assert.equal(received.url,'/api/v1/invitations/preview');
  assert.equal(received.options.credentials,'same-origin');
  assert.equal(received.options.cache,'no-store');
  assert.deepEqual(received.options.headers,{'Content-Type':'application/json'});
  assert.equal(JSON.parse(received.options.body).token,'test-only-token');
});

test('network errors are actionable Chinese errors; caller cancellation stays cancellation', async t => {
  t.mock.method(globalThis,'fetch',async () => {throw new TypeError('network failure');});
  await assert.rejects(api('/auth/me'), error => error.code === 'network_error' && /重试/.test(error.message));
  t.mock.restoreAll();
  t.mock.method(globalThis,'fetch',async () => {throw new DOMException('canceled','AbortError');});
  await assert.rejects(api('/auth/me'), error => error.name === 'AbortError');
  assert.match(errorMessage(new Error('raw internal details')),/[\u4e00-\u9fff]/);
});

test('expired session during account save notifies the protected route boundary', async t => {
  const previous = globalThis.window;
  const events = new EventTarget();
  globalThis.window = events;
  t.after(() => { if (previous === undefined) delete globalThis.window; else globalThis.window = previous; });
  let expired = false;
  events.addEventListener('bcp:unauthenticated', () => {expired = true;});
  t.mock.method(globalThis,'fetch',async () => Response.json({error:{code:'unauthenticated',message:'Authentication required'}},{status:401}));
  await assert.rejects(api('/auth/me',{method:'PATCH',body:{name:'New name'}}));
  assert.equal(expired,true);
});

test('image upload preserves FormData and lets the browser supply the multipart boundary', async t => {
  const body = new FormData();
  body.set('brand_id', 'brand-test');
  body.set('file', new Blob(['image'], {type:'image/png'}), 'sample.png');
  let received;
  t.mock.method(globalThis, 'fetch', async (_url, options) => { received = options; return Response.json({id:'media-test'}); });
  await api('/workspaces/test/catalog/media', {method:'POST', body});
  assert.equal(received.body, body);
  assert.equal(received.headers, undefined);
  assert.equal(received.credentials, 'same-origin');
});
