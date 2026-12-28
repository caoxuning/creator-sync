// 2026-12-24 项目详情页精简契约（docs/design-review/2026-12-24-前端重构审计.md §6）。
// 用户反馈：极简应体现在只展示关键内容，而不是标题、边框、重复事实铺满整页。
// 目标：左侧只保留「交付基线（清单+紧凑进度）→ 分区页签 → 任务 → 变更 → 原始快照」；
// 资料类信息（当前有效资料、立项快照、合作方、参考图）归入右侧「项目资料」；
// 删除与顶部事实条重复的字段，同时保留既有业务区域名与按钮不变。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(new URL(path, `file://${root}`), 'utf8');

test('delivery checklist and compact progress share one baseline panel; tasks stay the main column', () => {
  const projects = read('src/components/brand-workflow/projects.tsx');
  assert.ok(projects.includes('bw-baseline-panel'), 'delivery checklist and progress must share a baseline panel');
  const panel = projects.indexOf('bw-baseline-panel');
  assert.ok(projects.indexOf('<DeliveryChecklist') > panel, 'DeliveryChecklist must live inside the baseline panel');
  assert.ok(projects.indexOf('aria-label="项目交付进度"') > panel, 'progress region must live inside the baseline panel');
  // 任务、变更、快照仍在左侧主列；资料区归入右侧 aside。
  const main = projects.indexOf('bw-workspace-main');
  const aside = projects.indexOf('bw-workspace-aside');
  assert.ok(main > 0 && aside > main, 'main column must precede the aside');
  assert.ok(projects.indexOf('id="bw-project-tasks"') > main && projects.indexOf('id="bw-project-tasks"') < aside);
  assert.ok(projects.indexOf('id="bw-project-changes"') > main && projects.indexOf('id="bw-project-changes"') < aside);
  assert.ok(projects.indexOf('<ProjectSources') > aside, 'current sources belong to the 项目资料 aside');
  assert.ok(projects.indexOf('aria-label="项目资料"') > 0);
  // 锚点导航仍名为「项目详情分区」，三项链接保留。
  for (const hook of ['aria-label="项目详情分区"', '任务与交付', '范围与变更', '原始快照']) assert.ok(projects.includes(hook), `section nav hook missing: ${hook}`);
});

test('current sources become a compact aside block without duplicated headings or empty media title', () => {
  const closure = read('src/components/brand-workflow/project-closure.tsx');
  assert.ok(closure.includes('aria-label="当前有效资料"'));
  assert.ok(closure.includes('bw-source-current'));
  assert.ok(closure.includes('bw-source-heading'));
  assert.ok(!closure.includes('当前有效资料 · 版本'), 'the doubled heading with version must collapse into one title plus a version chip');
  assert.ok(closure.includes('bw-source-version'));
  assert.match(closure, /<BriefSourceSummary[^>]*heading=\{false\}/);
  const summary = read('src/components/brand-workflow/brief-source-summary.tsx');
  assert.match(summary, /heading\?: boolean/);
  const mediaTitle = summary.indexOf('选定参考图片');
  const mediaGuard = summary.lastIndexOf('media.length > 0', mediaTitle);
  assert.ok(mediaGuard > 0 && mediaTitle - mediaGuard < 200, 'empty media heading must be omitted when there are no reference images');
});

test('duplicate facts are removed from changes and the cooperation info aside', () => {
  const projects = read('src/components/brand-workflow/projects.tsx');
  // 顶部事实条已展示截止日期 / 金额；约定清单已展示版本：变更区只保留「当前范围」。
  for (const dup of ['"当前约定版本"', '"当前截止日期"', '"当前约定金额"']) assert.ok(!projects.includes(dup), `duplicated fact still rendered: ${dup}`);
  // 合作信息只保留合作方与最近更新时间（品牌与修订已在工具栏显示）。
  assert.ok(!projects.includes('["修订", String(project.version)]'));
  assert.ok(!projects.includes('["创建时间",'));
  assert.ok(projects.includes('["立项合作方"'));
});

test('project detail typography and surfaces: calm panels, underline section tabs, compact status counts', () => {
  const css = read('src/components/brand-workflow/workbench.css');
  assert.match(css, /\.bw-baseline-panel\s*\{[^}]*border-radius/);
  assert.match(css, /\.bw-baseline-panel\s*\{[^}]*background:/);
  assert.match(css, /\.bw-baseline-panel \.bw-task-state-counts\s*\{[^}]*display:\s*flex/);
  assert.match(css, /\.bw-baseline-panel \.bw-task-state-counts li\s*\{[^}]*flex-direction:\s*row/);
  // 资料区样式只挂在项目详情的专属侧栏 .bw-project-aside 下，避免影响简报详情的共用 aside。
  const projects = read('src/components/brand-workflow/projects.tsx');
  assert.ok(projects.includes('bw-workspace-aside bw-project-aside'));
  assert.match(css, /\.bw-project-aside > section\.bw-source-current/);
  assert.match(css, /\.bw-source-heading h2\s*\{[^}]*font-size:\s*14px/);
  assert.match(css, /\.bw-workspace-main \.bw-section-nav a\s*\{[^}]*border:\s*0/);
  assert.match(css, /\.bw-workspace-main \.bw-section-nav a\s*\{[^}]*border-bottom:\s*2px solid/);
  // 页内分区标题收敛到同一小尺度，不再与页面标题抢层级。
  assert.match(css, /\.bw-detail-page :is\(\.cat-section-heading h2, \.bw-page-section > h2\)\s*\{[^}]*font-size:\s*16px/);
});
