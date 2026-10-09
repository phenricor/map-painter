// Debt on a phone (docs/specs/0.4.2 § 2): the Dívida block in Economia with rate, interest and limit, paying part of
// it with the saving shown first. Usage: BASE_URL=… node e2e/debt.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
const errors = [];
const r = {};
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base + '?svg');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.selectOption('.state-pick select', 'ESP');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.country-strip', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.click('.country-strip .cs-open');
await page.waitForSelector('.sheet', { timeout: 10000 });
await page.click('[role="tab"][aria-label^="Economia"]');
await page.waitForSelector('.debt-box', { timeout: 10000 });
r.before = (await page.textContent('.debt-box .three')).replace(/\s+/g, ' ').trim();
r.options = await page.$$eval('.debt-box .debt-opts > li', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ').trim().slice(0, 140)));
await page.$eval('.debt-box', (e) => e.scrollIntoView({ block: 'start' }));
await page.screenshot({ path: `${out}/debt.png` });
const pay = await page.$('.debt-box .debt-opts .btn:has-text("Pagar"):not([disabled])');
if (pay) {
  await pay.click();
  await page.waitForTimeout(800);
  r.after = (await page.textContent('.debt-box .three')).replace(/\s+/g, ' ').trim();
  if (r.after === r.before) errors.push('debt did not change after paying');
}
const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
if (w.doc > w.vw) errors.push(`horizontal overflow ${JSON.stringify(w)}`);
console.log(JSON.stringify({ ...r, errors }, null, 1));
await browser.close();
process.exit(errors.length ? 1 : 0);
