import { defineConfig } from '/Users/xuannanche/Projects/creator-sync/node_modules/@playwright/test';
export default defineConfig({
  testDir: '/Users/xuannanche/Projects/creator-sync/tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  expect: { timeout: 10000 },
  use: {
    baseURL: 'http://127.0.0.1:3000',
    browserName: 'chromium',
    executablePath: '/Users/xuannanche/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell',
    trace: 'off',
    screenshot: 'only-on-failure'
  },
  reporter: [['list']]
});
