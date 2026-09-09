import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';

const EXEC = '/root/.cache/ms-playwright/chromium-1148/chrome-linux/chrome';
const BASE = 'https://test.iwiki.ssemarket.cn';

const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, ignoreHTTPSErrors: true });
const page = await ctx.newPage();

const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 200));
});
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message.slice(0, 200)));

// 用临时 token 直接注入登录态
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => localStorage.setItem('iwiki-token', 'user-oauth-561'));
await page.goto(BASE + '/admin', { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);

console.log('url:', page.url());
console.log('title:', await page.title());

const hasEnvHint = await page.locator('text=/来自 \\.env|环境变量/').count();
console.log('env-hint count:', hasEnvHint);

const aiText = await page.locator('.admin-section').filter({ hasText: 'AI 问答' }).first().innerText().catch(() => '');
console.log('--- AI section ---');
console.log(aiText.split('\n').filter(Boolean).slice(0, 24).join(' | '));

await page.screenshot({ path: '/tmp/admin-ai.png', fullPage: false });
console.log('errors:', errors.slice(0, 5));

await browser.close();
