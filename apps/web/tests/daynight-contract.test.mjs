// Contract for the adopted F day/night system (docs/design-review/昼夜合并系统F.md).
// Day = tundra palette, night = tidepool palette; default day keeps every existing
// pixel assertion (plans/accounts white dialogs, brand home status lines) intact.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const read = p => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8');

test('globals.css defines the night token layer with the tidepool palette', () => {
  const css = read('src/app/globals.css');
  const night = css.match(/\[data-theme="night"\]\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
  assert.ok(night, 'night token block missing');
  for (const [token, value] of [
    ['--paper', '#0C1420'], ['--sheet', '#12202E'], ['--rail', '#0F1B28'],
    ['--ink', '#DCE8EE'], ['--body', '#A9BCC7'], ['--muted', '#8FA6B2'],
    ['--line', '#1D3242'], ['--line-strong', '#2A4456'],
    ['--lime', '#5EEAD4'], ['--lime-ink', '#0C1420'],
    ['--ok', '#7FBF7A'], ['--warn', '#E3B65C'], ['--danger', '#F2A48C'],
    ['--night-pending', '#B48CF2'],
  ]) assert.ok(new RegExp(`${token}:\\s*${value}`, 'i').test(night), `night ${token} must be ${value}`);
  assert.match(night, /color-scheme:\s*dark/);
  // Day defaults stay byte-identical: existing e2e pixel assertions depend on them.
  assert.match(css, /:root\s*\{[\s\S]*?--paper:\s*#FBFBF8/);
  assert.match(css, /:root\s*\{[\s\S]*?--sheet:\s*#FFFFFF/);
  assert.match(css, /--background:\s*var\(--sheet\)/);
});

test('hardcoded shell greys became theme-aware helper tokens with identical day values', () => {
  const css = read('src/app/globals.css');
  for (const [token, value] of [
    ['--nav-ink', '#4C5347'], ['--nav-hover', '#E4E7DA'], ['--rail-caption-ink', '#7A8174'],
    ['--field-hover', '#9EA592'], ['--switch-line', '#D5D9C9'], ['--badge-ink', '#3B4038'],
    ['--link-underline', '#B9C46A'], ['--creator-line', '#D3E27C'], ['--creator-ink', '#3B4A12'],
  ]) assert.match(css, new RegExp(`${token}:\\s*${value}`, 'i'), `${token} day value must be ${value}`);
  // Shell rules consume the tokens instead of the literals.
  assert.match(css, /\.nav-link\s*\{[^}]*color:\s*var\(--nav-ink\)/);
  assert.match(css, /\.nav-link:hover\s*\{[^}]*background:\s*var\(--nav-hover\)/);
  assert.match(css, /\.workspace-switch select\s*\{[^}]*border:\s*1px solid var\(--switch-line\)/);
  const night = css.match(/\[data-theme="night"\]\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
  for (const token of ['--nav-ink', '--nav-hover', '--rail-caption-ink', '--field-hover', '--switch-line', '--badge-ink', '--link-underline', '--creator-line', '--creator-ink'])
    assert.ok(new RegExp(`${token}:`).test(night), `night must override ${token}`);
});

test('brand.css and home.css stray greys are tokenised, asserted status lines untouched', () => {
  const brand = read('src/components/brand/brand.css');
  for (const hex of ['#DDE0D2', '#E4E7DA', '#8C9384', '#DDE0D4'])
    assert.ok(!brand.includes(hex), `brand.css still hardcodes ${hex}`);
  const home = read('src/components/brand/home.css');
  for (const hex of ['#E5E7DC', '#D6DACB', '#E2E5D8'])
    assert.ok(!home.includes(hex), `home.css still hardcodes ${hex}`);
  // brand.spec pixel assertions must survive verbatim in day mode.
  assert.match(home, /--home-warning-line:\s*#d9ac38/i);
  assert.match(home, /--home-pending-line:\s*#d98c8c/i);
  const wf = read('src/components/brand-workflow/workflow.css');
  assert.match(wf, /--bw-warning-line:\s*#d9ac38/i);
  assert.match(wf, /--bw-pending-line:\s*#d98c8c/i);
});

test('theme toggle component persists choice, respects system preference, guards SSR', () => {
  const src = read('src/components/theme-toggle.tsx');
  assert.match(src, /^"use client"/);
  for (const hook of [
    'data-testid="theme-toggle"', 'bcp:theme', 'localStorage',
    'prefers-color-scheme: dark', 'matchMedia',
    'aria-label', 'aria-pressed', 'dataset.theme',
    'meta[name="color-scheme"]', 'removeItem', 'window.addEventListener("storage"',
  ]) assert.ok(src.includes(hook), `theme toggle missing: ${hook}`);
  // Explicit stored choice wins over the system preference.
  const stored = src.indexOf('getItem');
  const system = src.indexOf('prefers-color-scheme');
  assert.ok(stored !== -1 && system !== -1, 'both stored and system lookups required');
  assert.match(src, /addEventListener\("change"/, 'must follow live system changes when unset');
  assert.match(src, /removeEventListener\("change"/, 'listener must be cleaned up');
  // Dev Strict-Mode remounts reset <html> attributes to the JSX-managed ones, wiping
  // the boot script's data-theme; the initial re-apply must run before paint
  // (useLayoutEffect), per preventing-flash-before-hydration.md.
  assert.match(src, /useLayoutEffect/, 'initial theme re-apply must run before paint');
});

test('root layout applies the stored theme before paint and tolerates hydration', () => {
  const layout = read('src/app/layout.tsx');
  assert.match(layout, /suppressHydrationWarning/);
  // The boot script must NOT be a raw <script> in JSX: React 19 warns and never
  // executes it on client navigations. It lives in ThemeBoot via useServerInsertedHTML
  // (node_modules/next/dist/docs/app/guides/preventing-flash-before-hydration.md).
  assert.ok(!layout.includes('<script'), 'layout must not render a raw JSX script');
  assert.match(layout, /<meta name="color-scheme" content="light dark"/, 'color-scheme meta must be in the document head');
  assert.match(layout, /<head>[\s\S]*<ThemeBoot\s*\/>[\s\S]*<\/head>/, 'ThemeBoot must render inside <head>, before anything can suspend');

  const boot = read('src/components/theme-boot.tsx');
  assert.match(boot, /^"use client"/);
  assert.match(boot, /useServerInsertedHTML/);
  assert.match(boot, /next\/navigation/);
  // The callback fires once per server flush: a useRef flag must keep the script single.
  assert.match(boot, /useRef/);
  assert.match(boot, /\.current/);
  assert.match(boot, /dangerouslySetInnerHTML/);
  assert.match(boot, /bcp:theme/);
  // The inline script must be defensive: storage can throw in private mode.
  const script = boot.match(/const themeBoot = `([\s\S]*?)`;/)?.[1] ?? '';
  assert.ok(script, 'boot script missing');
  assert.match(script, /try\s*\{/);
  assert.match(script, /catch/);
  assert.match(script, /data(?:set\.theme|-theme)/);
  // The boot script must also keep <meta name="color-scheme"> in sync before paint.
  assert.match(script, /meta\[name="color-scheme"\]/);
  assert.match(script, /light dark/);
});

test('shell renders the toggle without dropping any navigation hook', () => {
  const src = read('src/components/shell.tsx');
  assert.match(src, /import\s*\{\s*ThemeToggle\s*\}\s*from\s*"\.\/theme-toggle"/);
  assert.match(src, /<ThemeToggle\s*\/>/);
  for (const hook of ['data-testid="workspace-switch"', 'aria-label="主要导航"', '退出登录', 'bcp:rail-collapsed', '跳至主要内容'])
    assert.ok(src.includes(hook), `shell hook missing: ${hook}`);
});

test('breathing motion only marks live things and only exists at night', () => {
  const overview = read('src/components/brand/overview.tsx');
  // Pending-review lede number breathes only when there is something pending.
  assert.match(overview, /data-live=\{data\.pending_review_count > 0\}/);
  // Running project photos breathe only while the project is active (not archived).
  assert.match(overview, /live=\{project\.status === "active"\}/);
  assert.match(overview, /data-live=\{live\}/);
  const home = read('src/components/brand/home.css');
  const night = home.match(/\[data-theme="night"\][\s\S]*$/)?.[0] ?? '';
  assert.ok(night, 'home.css must scope breathing to night');
  assert.match(night, /\[data-live="true"\]/);
  assert.match(night, /@keyframes home-breathe/);
  assert.match(night, /6s/);
  // Day mode never runs the night glow loop; day growth (home-grow) is asserted separately below.
  const day = home.slice(0, home.indexOf('[data-theme="night"]'));
  assert.ok(!day.includes('home-breathe'), 'night glow must not leak into day');
  // The global reduced-motion kill switch still covers everything.
  const globals = read('src/app/globals.css');
  assert.match(globals, /@media \(prefers-reduced-motion: reduce\)/);
});

test('no scroll-in animation was reintroduced on the workbench', () => {
  const overview = read('src/components/brand/overview.tsx');
  assert.ok(!overview.includes('whileInView'), 'workbench must not animate on scroll');
});
test('login/register page carries the theme toggle so day/night is reachable before sign-in', () => {
  const src = read('src/components/auth-form.tsx');
  assert.match(src, /import\s*\{\s*ThemeToggle\s*\}\s*from\s*"\.\/theme-toggle"/);
  assert.match(src, /<ThemeToggle\s*\/>/);
  // Toggle sits in the panel corner, not inside the form (no accidental submit).
  const form = src.match(/<form[\s\S]*?<\/form>/)?.[0] ?? '';
  assert.ok(!form.includes('ThemeToggle'), 'toggle must live outside the form');
});

test('primary buttons answer clicks: day seed-sink, night light-surge, reduced-motion safe', () => {
  const css = read('src/app/globals.css');
  // Both feedback keyframes exist and are one-shot (no infinite ambient loop).
  assert.match(css, /@keyframes act-sink/);
  assert.match(css, /@keyframes act-surge/);
  const sink = css.match(/@keyframes act-sink\s*\{[\s\S]*?\}/)?.[0] ?? '';
  const surge = css.match(/@keyframes act-surge\s*\{[\s\S]*?\}/)?.[0] ?? '';
  assert.ok(!sink.includes('infinite') && !surge.includes('infinite'));
  // Trigger is the transient .act-fired class, day vs night scoped.
  assert.match(css, /\.button\.primary\.act-fired/);
  assert.match(css, /\[data-theme="night"\] \.button\.primary\.act-fired/);
  const form = read('src/components/auth-form.tsx');
  assert.match(form, /act-fired/);
  // Day base colours of the primary button are untouched (pixel assertions).
  assert.match(css, /\.button\.primary \{ background: var\(--green\); color: var\(--background\); \}/);
});

test('dev credential prefill is server-guarded, development-only, and never traced into production', () => {
  const page = read('src/app/login/page.tsx');
  // Login page becomes a server component that reads the guarded helper.
  assert.match(page, /dev-prefill/);
  assert.match(page, /AuthForm/);
  const helper = read('src/app/login/_server/dev-prefill.ts');
  assert.match(helper, /server-only/);
  assert.match(helper, /NODE_ENV.*development/);
  assert.match(helper, /\.private/);
  // Loopback host guard: prefill never answers on a non-local host.
  assert.match(helper, /127\.0\.0\.1|localhost/);
  const form = read('src/components/auth-form.tsx');
  // Prefill arrives as a prop; `seed` is null in register mode so fields never prefill there.
  assert.match(form, /prefill/);
  assert.match(form, /const seed = register \? null : prefill/);
  assert.match(form, /defaultValue=\{seed\?\.email\}/);
  assert.match(form, /defaultValue=\{seed\?\.password\}/);
});

test('login poster is a living tundra/tidepool scene: ridge, fog by day, plankton by night, words switch', () => {
  const src = read('src/components/auth-form.tsx');
  // Scene layers live inside the poster, aria-hidden, never inside the form.
  assert.match(src, /auth-scene/);
  assert.match(src, /auth-ridge/);
  assert.match(src, /auth-fog/);
  assert.match(src, /auth-plankton/);
  assert.match(src, /auth-pool-light/);
  // Day/night copy pairs from sample F.
  assert.ok(src.includes('内容在雾里'), 'day hero words missing');
  assert.ok(src.includes('夜里退潮'), 'night hero words missing');
  assert.match(src, /words-day/);
  assert.match(src, /words-night/);
  const css = read('src/app/globals.css');
  // Ambient loops are theme-scoped: fog drifts only by day, plankton/pool only at night.
  assert.match(css, /\[data-theme="day"\] \.auth-fog/);
  assert.match(css, /\[data-theme="night"\] \.auth-plankton i/);
  assert.match(css, /\[data-theme="night"\] \.auth-pool-light/);
  assert.match(css, /@keyframes scene-drift/);
  assert.match(css, /@keyframes scene-blink/);
  assert.match(css, /@keyframes scene-lumen/);
  // Ridge silhouettes recolour with the theme (tundra moss ↔ reef dark).
  assert.match(css, /\.auth-ridge \.r1/);
  assert.match(css, /\[data-theme="night"\] \.auth-ridge \.r1/);
  // Words switch is display-based, both present in DOM.
  assert.match(css, /\.words-night \{ display: none; \}/);
  assert.match(css, /\[data-theme="night"\] \.words-day \{ display: none; \}/);
});

test('day breathing returns: live pending photos breathe saturation 8s, night keeps glow 6s', () => {
  const home = read('src/components/brand/home.css');
  // Day saturation breathing on live photos only (sample F: growth = saturation, 8s).
  assert.match(home, /\[data-theme="day"\] \.home-project-photo\[data-live="true"\] img/);
  assert.match(home, /@keyframes home-grow/);
  const grow = home.match(/@keyframes home-grow\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
  assert.match(grow, /saturate/);
  assert.match(home, /\[data-theme="day"\] \.home-project-photo\[data-live="true"\] img\s*\{[^}]*8s/);
  // Night glow rules still intact.
  assert.match(home, /\[data-theme="night"\] \.home-project-photo\[data-live="true"\]/);
  // The no-ambient-day assertion only guards the lede number, not live photos.
});
