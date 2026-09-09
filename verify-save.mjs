import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';

const EXEC = '/root/.cache/ms-playwright/chromium-1148/chrome-linux/chrome';
const BASE = 'https://test.iwiki.ssemarket.cn';
const REAL_KEY = 'sk-7180e16c39b847b0894aa7b525b4ad67';

const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, ignoreHTTPSErrors: true });
const page = await ctx.newPage();

const requests = [];
page.on('request', (r) => {
  if (r.url().includes('/admin/settings/ai') && r.method() === 'PUT') {
    requests.push(r.postData() || '');
  }
});
const errors = [];
page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));

await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => localStorage.setItem('iwiki-token', 'user-oauth-561'));
await page.goto(BASE + '/admin', { waitUntil: 'networkidle' });
await page.waitForTimeout(2000);

await page.locator('button, a').filter({ hasText: /^AI 问答$/ }).first().click();
await page.waitForTimeout(600);

const card = page.locator('.admin-section').filter({ hasText: 'AI 问答' }).first();
const input = card.locator('input[placeholder*="DeepSeek API Key"]');
await input.fill(REAL_KEY);
await input.locator('xpath=ancestor::form').locator('button[type=submit]').click();
await page.waitForTimeout(3500);

console.log('PUT payload:', requests.length ? requests[requests.length - 1] : '(none)');
console.log('payload is ciphertext:', requests.length ? /^[0-9a-f]{200,}$/.test(JSON.parse(requests[requests.length - 1]).apiKey) : false);
console.log('leaked plaintext in request:', requests.some((p) => p.includes(REAL_KEY)));

const status = await card.innerText();
console.log('card status:', status.split('\n').filter(Boolean).slice(0, 6).join(' | '));
console.log('errors:', errors.slice(0, 3));

await browser.close();
