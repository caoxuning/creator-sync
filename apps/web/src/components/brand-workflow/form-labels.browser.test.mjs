import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

test('workflow form labels resolve to unique controls in full-page workflow dialogs', { timeout: 60000 }, async () => {
  const origin = process.env.WEB_BASE_URL ?? 'http://127.0.0.1:3000';
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? 'msedge', headless: true });
  const context = await browser.newContext({ baseURL: origin });
  async function post(path, data) {
    const response = await context.request.post(`/api/v1${path}`, { headers: { Origin: origin }, data });
    assert.ok(response.ok(), `${path}: HTTP ${response.status()}`);
    return response.json();
  }
  async function assertLabels(dialog) {
    const controls = await dialog.locator('label').evaluateAll(labels => labels.map(label => ({
      label: label.textContent,
      control: label.control?.tagName ?? null,
      references: Array.from(document.querySelectorAll('[id]')).filter(element => element.id === label.htmlFor).length,
    })));
    assert.ok(controls.length > 0);
    for (const control of controls) {
      assert.ok(['INPUT', 'SELECT', 'TEXTAREA'].includes(control.control), `${control.label} must label a form control`);
      assert.equal(control.references, 1, `${control.label} must have a document-unique target`);
    }
  }
  try {
    await post('/auth/register', { email: `workflow-labels-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`, name: '工作流标签验证', password: 'Local-test-pass-284!' });
    const workspace = await post('/workspaces', { name: '工作流标签验证', kind: 'client', description: '' });
    const base = `/workspaces/${workspace.id}`;
    const brand = await post(`${base}/catalog/brands`, { name: '标签验证品牌', description: '', guidelines: '' });
    const brief = await post(`${base}/brand/briefs`, { brand_id: brand.id, title: '标签验证简报', objective: '标签验证', requirements: '真实接口验证', audience: '', channel: 'xiaohongshu', content_type: 'image', quantity: 1, due_date: '2026-12-31', budget_minor: 0 });
    const page = await context.newPage();
    await page.goto(`/app/${workspace.id}/briefs?new=1`);
    const creating = page.getByRole('dialog', { name: '新建简报', exact: true });
    await creating.waitFor();
    await assertLabels(creating);
    await creating.getByLabel('简报标题', { exact: true }).fill('可访问的新建标题');
    await page.keyboard.press('Escape');
    await creating.waitFor({ state: 'detached' });
    await page.goto(`/app/${workspace.id}/briefs?id=${brief.id}`);
    await page.getByRole('button', { name: '编辑简报', exact: true }).click();
    const editing = page.getByRole('dialog', { name: '编辑简报', exact: true });
    await editing.waitFor();
    await assertLabels(editing);
    await editing.getByLabel('简报标题', { exact: true }).fill('可访问的编辑标题');
    assert.equal(await editing.getByLabel('简报标题', { exact: true }).inputValue(), '可访问的编辑标题');
  } finally {
    await context.close();
    await browser.close();
  }
});
