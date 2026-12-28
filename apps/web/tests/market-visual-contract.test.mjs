// Contract for the independent marketplace visual system and the single public-demand entry.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const read = p => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8');

test('marketplace owns a scoped Apple Store day/night token layer without changing the shell F tokens', () => {
  const css = read('src/components/marketplace/marketplace.css');
  const globals = read('src/app/globals.css');
  const tokens = ['--market-canvas', '--market-surface', '--market-surface-soft', '--market-ink', '--market-muted', '--market-accent', '--market-accent-ink', '--market-link', '--market-card-border', '--market-shadow', '--market-orn-blue', '--market-nav-bg', '--market-segment-bg', '--market-wash-blue'];
  for (const token of tokens)
    assert.match(css, new RegExp(`${token}:`), `market day token missing: ${token}`);
  const night = css.match(/\[data-theme="night"\]\s*:is\([^)]*\)[\s\S]*?\{[^}]*\}/)?.[0] ?? '';
  assert.ok(night, 'market night token override block missing');
  for (const token of tokens)
    assert.ok(night.includes(token), `night must override ${token}`);
  // 苹果商店式白底、Apple 蓝主操作与蓝色链接；夜间切到深色画布与浅蓝链接。
  assert.match(css, /--market-canvas:\s*#FFFFFF/);
  assert.match(css, /--market-accent:\s*#0071E3/);
  assert.match(css, /--market-link:\s*#0066CC/);
  assert.match(night, /--market-canvas:\s*#0C1420/);
  assert.match(night, /--market-accent:\s*#0A6CD6/);
  assert.match(night, /--market-link:\s*#6CB6FF/);
  // 已否决的深松绿/奶油「鲜作市场」方向不应残留。
  assert.ok(!css.includes('--market-hero'), 'rejected dark-green hero token must be removed');
  assert.ok(!css.includes('鲜作市场'), 'rejected concept copy must be removed');
  // Adopted F tokens stay untouched for existing pixel assertions.
  assert.match(globals, /:root\s*\{[\s\S]*?--paper:\s*#FBFBF8/);
  assert.match(globals, /:root\s*\{[\s\S]*?--lime:\s*#D8EE52/);
  assert.match(globals, /\[data-theme="night"\]\s*\{[\s\S]*?--lime:\s*#5EEAD4/);
});

test('market opens with a centered store masthead, direct search deck and store-style work tiles', () => {
  const home = read('src/components/marketplace/market-home.tsx');
  const shell = read('src/components/marketplace/workspace-marketplace.tsx');
  const css = read('src/components/marketplace/marketplace.css');
  assert.match(shell, /MarketHome/);
  assert.match(home, /MarketMasthead|market-masthead/, 'market home must render the standalone masthead');
  assert.match(home, /market-search-deck/, 'search must sit in its own deck beneath the masthead');
  assert.match(home, /market-search-tabs/, 'scope tabs must live inside the search deck');
  assert.match(home, /market-work-grid/, 'works must use the featured work grid');
  assert.match(home, /mosaic/, 'mosaic treatment must be conditional on enough works');
  assert.match(css, /\.market-masthead\s*\{[^}]*text-align:\s*center/, 'masthead must be centered like Apple Store hero copy');
  assert.match(css, /font-size:\s*clamp\(50px,\s*6vw,\s*78px\)/, 'masthead needs the large store headline scale');
  assert.match(css, /border-radius:\s*980px/, 'primary CTAs must be Apple-style pills');
  assert.match(css, /\.market-page\.market-page\s*\{[^}]*background:\s*var\(--market-canvas\)/, 'market must paint a clean full-bleed canvas instead of a tinted card');
  assert.match(css, /\.market-empty[^{]*\{[^}]*background:\s*var\(--market-surface-soft\)/, 'empty states must use a quiet store tile');
  assert.ok(!/\.market-empty[^{]*\{[^}]*dashed/.test(css), 'empty states must not use dashed boxes');
  // Static ornaments only: no animation on ornament nodes, decorative and non-interactive.
  assert.match(shell, /MarketBackdrop/, 'workspace market must render the static backdrop');
  assert.match(read('src/components/marketplace/discover.tsx'), /MarketBackdrop/, 'public discovery must share the static backdrop');
  const backdrop = read('src/components/marketplace/market-backdrop.tsx');
  assert.match(backdrop, /className="market-backdrop" aria-hidden="true"/);
  assert.match(backdrop, /market-orn/);
  const ornamentBlocks = css.match(/\.market-orn[^{]*\{[^}]*\}/g) ?? [];
  assert.ok(ornamentBlocks.length > 0, 'ornament styles missing');
  assert.ok(ornamentBlocks.every(block => !/animation\s*:|transition\s*:/.test(block)), 'ornaments must stay static without animation or transition');
  assert.match(css, /\.market-backdrop\s*\{[^}]*pointer-events:\s*none/, 'backdrop must not intercept pointer events');
  // 滚动反馈：背景点缀跟随滚动做轻微视差，但节点本身仍然没有动画/过渡。
  assert.match(css, /\.market-orn[^{]*\{[^}]*var\(--market-scroll-y/, 'ornaments must use the scroll-linked CSS variable');
  assert.match(css, /\.market-masthead-copy\s*\{[^}]*var\(--market-scroll-y/, 'hero copy must drift subtly with scroll');
  // The existing content order and accessible labels are preserved.
  const search = home.indexOf('搜索作品、服务或公开需求');
  const works = home.indexOf('<h2>优质作品</h2>');
  const invites = home.indexOf('<h2>创作者协作邀请</h2>');
  const demands = home.indexOf('<h2>公开需求</h2>');
  assert.ok(search >= 0 && works > search && invites > works && demands > invites);
  assert.ok(home.includes('还没有公开作品'), 'works empty state must use the calm store copy');
  assert.ok(!home.includes('展位还空着'), 'rejected booth copy must be removed');
});

test('market scroll feedback is wrapped in the market page and respects reduced motion', () => {
  const effects = read('src/components/marketplace/market-scroll-effects.tsx');
  const shell = read('src/components/marketplace/workspace-marketplace.tsx');
  const discover = read('src/components/marketplace/discover.tsx');
  const css = read('src/components/marketplace/marketplace.css');
  assert.match(shell, /MarketScrollEffects/, 'workspace market must mount scroll feedback');
  assert.match(discover, /MarketScrollEffects/, 'public discovery must share scroll feedback');
  assert.match(shell, /market-scroll-progress/, 'sticky tabs must include the progress line');
  assert.match(effects, /--market-scroll-progress/);
  assert.match(effects, /--market-scroll-y/);
  assert.match(effects, /prefers-reduced-motion: reduce/);
  assert.match(effects, /requestAnimationFrame/);
  assert.match(effects, /market-to-top/);
  assert.match(effects, /回到顶部/);
  assert.match(effects, /behavior:reduced\?'auto':'smooth'/);
  assert.match(effects, /removeEventListener\('scroll'/);
  assert.match(effects, /removeEventListener\?\.\('change'/, 'reduced-motion change listener must be cleaned up');
  assert.match(effects, /ResizeObserver/, 'topbar/range changes must be observed without window.resize');
  assert.match(effects, /focusContent\(/, 'back-to-top must relocate focus instead of hiding a focused control');
  assert.match(effects, /preventScroll:true/, 'focus relocation must not fight the scroll-to-top animation');
  assert.match(shell, /className="market-tabs-scroll"/, 'tab links need an inner scroller so the progress line stays fixed');
  assert.ok(!/<nav className="market-tabs"[^>]*>\{tabs\.map/.test(shell), 'progress line must not scroll horizontally with overflowing tab links');
  assert.match(css, /\.market-home > \.market-tabs, \.market-page-sub > \.market-tabs \{[^}]*position:\s*sticky/, 'tabs should stick during scroll');
  assert.match(css, /\.market-home > \.market-tabs, \.market-page-sub > \.market-tabs \{[^}]*top:\s*var\(--market-topbar-height\)/, 'sticky tabs must use the measured topbar height so the progress line is not covered');
  assert.match(css, /--market-topbar-height:\s*61px/, 'sticky offset needs a first-paint fallback');
  assert.match(effects, /measureTopbar/, 'scroll effects must measure the actual topbar height');
  assert.match(effects, /removeEventListener\('resize'/, 'topbar measurement listener must be cleaned up');
  assert.match(css, /\.market-tabs-scroll\s*\{[^}]*display:\s*flex/, 'tab links live in the inner flex scroller');
  assert.match(css, /\.market-tabs-scroll a\s*\{[^}]*transition:\s*color/, 'tab link styles must target the inner scroller');
  assert.match(css, /\.market-scroll-progress\s*\{[^}]*var\(--market-scroll-progress/, 'progress line must follow scroll progress');
  assert.match(css, /\.market-scroll-progress\s*\{[^}]*pointer-events:\s*none/, 'progress line is decorative and non-interactive');
  assert.match(css, /@media \(max-width: 680px\) \{[\s\S]*?\.market-tabs-scroll\s*\{[^}]*overflow-x:\s*auto/, 'mobile horizontal scrolling belongs to the inner tab scroller');
  assert.match(css, /@media \(max-width: 680px\) \{[\s\S]*?\.market-page\.market-scrolled \.market-home > \.market-tabs,[\s\S]*?background:\s*var\(--market-nav-bg\)/, 'mobile sticky tabs must paint their own frosted surface because horizontal scrolling clips the pseudo-element');
  assert.match(css, /\.market-to-top\.is-visible/, 'back-to-top button needs a visible state');
  // Desktop frosted surface fades in only after scrolling starts.
  assert.match(css, /\.market-home > \.market-tabs::before, \.market-page-sub > \.market-tabs::before \{[^}]*backdrop-filter:\s*blur\(20px\)[^}]*opacity:\s*0/, 'desktop sticky tabs start transparent and frosted');
  assert.match(css, /\.market-page\.market-scrolled \.market-home > \.market-tabs::before,\s*\.market-page\.market-scrolled\.market-page-sub > \.market-tabs::before \{opacity:\s*1;\}/, 'desktop frosted tabs become opaque once scrolled');
  const reduced = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /\.market-home > \.market-tabs::before, \.market-page-sub > \.market-tabs::before \{transition:\s*none;\}/, 'reduced motion must suppress the frosted tabs transition');
  assert.match(reduced, /\.market-to-top \{transition:\s*none; transform:\s*none;\}/, 'reduced motion must suppress back-to-top transitions and offset');
  assert.match(reduced, /\.market-to-top\.is-visible \{transform:\s*none;\}/, 'reduced motion must keep the visible back-to-top static');
  assert.ok(!read('src/components/marketplace/market-home.tsx').includes('whileInView'), 'do not add entrance animations that hide cards on scroll');
});

test('public-demand creation is not repeated on the market home', () => {
  const home = read('src/components/marketplace/market-home.tsx');
  const demands = read('src/components/marketplace/brand-demands.tsx');
  assert.ok(!home.includes('去发布公开需求'), 'home must not repeat the publish-demand shortcut');
  assert.ok(!home.includes('新建公开需求'), 'home must not add a second new-demand button');
  assert.ok(!home.includes('?tab=demands'), 'the existing public-demand tab is the single publish-demand entry');
  assert.ok(demands.includes('新建公开需求'), 'the demand tab keeps its one creation entry');
  assert.match(demands, /setEditing\('new'\)/);
});

test('search scope can browse works, services and demands directly from the search deck', () => {
  const home = read('src/components/marketplace/market-home.tsx');
  assert.match(home, /searchKind!=='all'/, 'a non-default scope must enter listing mode without a keyword');
  assert.match(home, /listingMode/);
  assert.match(home, /返回市场首页/);
  for (const [value, label] of [['all', '全部'], ['work', '作品'], ['service', '服务'], ['demand', '需求']])
    assert.ok(home.includes(`['${value}','${label}']`), `search scope missing: ${label}`);
  assert.ok(home.includes('{tabs}'), 'market home must render the shared page tabs');
});

test('public discover detail keeps the service CTA inside its card across browser widths', () => {
  const css = read('src/components/marketplace/marketplace.css');
  const discover = read('src/components/marketplace/discover.tsx');
  // 右侧栏加宽到 340–400px，窄桌面（≤1120px）收到 300–360px，避免 344px 窄栏把长套餐按钮挤出卡片。
  assert.match(css, /\.market-public \.market-detail-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(340px,\s*400px\)/, 'desktop detail side column should be 340–400px');
  assert.match(css, /@media \(max-width: 1120px\) \{[\s\S]*?\.market-public \.market-detail-grid\s*\{[^}]*minmax\(300px,\s*360px\)/, 'narrow-desktop detail side column must shrink gracefully');
  assert.match(css, /@media \(min-width: 861px\) \{[\s\S]*?\.market-public \.market-detail-side \.market-service-picks article \.cat-button\s*\{[^}]*width:\s*100%/, 'two-column detail CTA fills the side card width');
  // 按钮允许换行并限制在卡片内；尾部“发起定制需求 + 箭头”作为整体换行，不把箭头单独留在下一行。
  const buttonRule = css.match(/\.market-public \.market-service-picks article \.cat-button\s*\{[^}]*\}/)?.[0] ?? '';
  assert.match(buttonRule, /max-width:\s*100%/, 'service CTA must not exceed its card');
  assert.match(buttonRule, /white-space:\s*normal/, 'service CTA text must be able to wrap');
  assert.match(buttonRule, /overflow-wrap:\s*anywhere/);
  assert.match(css, /\.market-cta-tail\s*\{[^}]*white-space:\s*nowrap/, 'CTA tail and arrow must wrap together');
  assert.match(discover, /用“\{service\.payload\.title\}”<span className="market-cta-tail">发起定制需求<ArrowUpRight/, 'discover CTA must group the trailing label and arrow');
});

test('public discover search input stays borderless inside the store search shell', () => {
  const css = read('src/components/marketplace/marketplace.css');
  const generic = css.indexOf('.market-public :is(input:not([type="checkbox"]):not([type="radio"]), select, textarea) {');
  const override = css.indexOf('.market-public .market-filters .market-search input {');
  assert.ok(generic >= 0 && override > generic, 'search override must come after the generic field rule and outrank it');
  const rule = css.slice(override, css.indexOf('}', override) + 1);
  assert.match(rule, /border:\s*0/, 'search input must not draw a second border inside the pill');
  assert.match(rule, /background:\s*transparent/, 'search input must share the shell background');
  assert.match(css, /\.market-public \.market-filters \.market-search input:hover,\s*\.market-public \.market-filters \.market-search input:focus\s*\{[^}]*box-shadow:\s*none/, 'hover/focus must not paint an inner field ring');
});
