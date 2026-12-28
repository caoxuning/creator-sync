// Regression contract for the 2026-12-25 marketplace landing revision:
// search first, quality works before public demands, heat/budget visible, and creator-to-creator invitations.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const read = p => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8');

test('market module opens on the market home instead of the old discover button', () => {
  const src = read('src/components/marketplace/workspace-marketplace.tsx');
  assert.match(src, /MarketHome/, 'market home component must be wired');
  assert.match(src, /CreatorInvitations/, 'creator invitation tab must be wired');
  assert.ok(!src.includes('发现作品与需求'), 'old header discover button must be removed');
  for (const hook of ['市场发现', '作品管理', '服务套餐', '协作邀请', '公开需求', '服务咨询', '公开资料'])
    assert.ok(src.includes(hook), `market tab missing: ${hook}`);
  assert.match(src, /params\.get\('tab'\)[^\n]*\|\|[^\n]*home|tab[^\n]*'home'/, 'home must be the default tab');
});

test('market home puts direct search, quality works and public demands in that order', () => {
  const src = read('src/components/marketplace/market-home.tsx');
  const search = src.indexOf('搜索作品、服务或公开需求');
  const works = src.indexOf('<h2>优质作品</h2>');
  const invites = src.indexOf('<h2>创作者协作邀请</h2>');
  const demands = src.indexOf('<h2>公开需求</h2>');
  assert.ok(search >= 0 && works > search, 'search box must appear before quality works');
  assert.ok(invites > works && demands > invites, 'quality works must precede demands; creator invitations sit between');
  for (const hook of ['sort=featured', '热度', '预算', '与创作者合作', '向创作者发起邀请', '份申请', '查看全部作品', '查看全部需求'])
    assert.ok(src.includes(hook), `market home hook missing: ${hook}`);
  assert.match(src, /\/marketplace\/listings\?kind=demand&sort=featured/, 'demands must use featured heat ordering');
  assert.match(src, /\/marketplace\/listings\?kind=work&sort=featured/, 'works must use featured heat ordering');
  assert.match(src, /creator-invitations\?direction=received/, 'creator home must read received invitations');
  assert.match(src, /q=\$\{encodeURIComponent\(debounced\)\}/, 'search must query public listings directly');
});

test('creator invitation tab confirms every state change and links accepted invitations to messaging', () => {
  const src = read('src/components/marketplace/creator-invitations.tsx');
  for (const hook of ['ConfirmDialog', '接受邀请', '拒绝邀请', '撤回邀请', '收到的邀请', '我发出的邀请', '打开站内会话', '只有团队所有者或管理员可以处理协作邀请。', '不会自动成立项目'])
    assert.ok(src.includes(hook), `creator invitation hook missing: ${hook}`);
  assert.match(src, /`\$\{base\}\/\$\{target\.row\.id\}\/\$\{target\.action\}`/, 'actions must post to the invitation endpoint');
  assert.match(src, /messages\?conversation=\$\{row\.conversation_id\}/, 'accepted invitations must deep-link the conversation');
});

test('public work detail offers brand cooperation through services and creator-to-creator invitations', () => {
  const src = read('src/components/marketplace/discover.tsx');
  for (const hook of ['与创作者合作', '创作者之间发起邀请', '向创作者发起邀请', '核对并发送邀请', '确认发送协作邀请', 'invitationInput', '/marketplace/creator-invitations', 'sort=featured'])
    assert.ok(src.includes(hook), `work cooperation hook missing: ${hook}`);
  assert.match(src, /service=\$\{service\.id\}&revision=\$\{service\.version\}/, 'brand cooperation must reuse the service demand flow');
  assert.match(src, /item\.kind==='work'/, 'work branch must be handled explicitly');
  assert.match(src, /<dt>预算<\/dt>/, 'demand detail must show budget');
  assert.match(src, /<dt>热度<\/dt>/, 'detail must show heat');
});

test('messaging accepts creator invitation sources alongside cooperation and consultation', () => {
  const types = read('src/components/messaging/types.ts');
  const workbench = read('src/components/messaging/workbench.tsx');
  assert.match(types, /creator_invitation/);
  assert.match(workbench, /'creator_invitation'/);
  assert.match(workbench, /<option value="creator_invitation">协作邀请<\/option>/);
});
