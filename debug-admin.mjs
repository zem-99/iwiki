import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs';

const EXEC = '/root/.cache/ms-playwright/chromium-1148/chrome-linux/chrome';
const BASE = 'https://test.iwiki.ssemarket.cn';

const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, ignoreHTTPSErrors: true });
const page = await ctx.newPage();

await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => localStorage.setItem('iwiki-token', 'user-oauth-561'));
await page.goto(BASE + '/admin', { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);

const inputs = await page.locator('input').evaluateAll((els) =>
  els.map((e) => ({ ph: e.getAttribute('placeholder'), type: e.type, visible: !!(e.offsetWidth || e.offsetHeight) }))
);
console.log('inputs:', JSON.stringify(inputs, null, 1));

const navItems = await page.locator('.admin-nav__item, [class*=nav] button, [class*=nav] a').allInnerTexts().catch(() => []);
console.log('nav:', navItems.slice(0, 20));

await browser.close();
