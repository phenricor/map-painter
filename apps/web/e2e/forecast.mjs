// War forecast in the declare-war box (desktop and phone). Usage: BASE_URL=… node e2e/forecast.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
for (const [name, opts] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['phone', { ...devices['iPhone 13'] }]]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base);
  await page.waitForSelector('.start-sheet', { timeout: 60000 });
  await (await page.$('#st-SAR') ? page.click('#st-SAR') : page.selectOption('.state-pick select', 'SAR'));
  await page.click('.start-actions .btn.primary');
  await page.waitForSelector('.topbar', { timeout: 30000 });
  if (await page.$('.tutorial')) await page.click('.tutorial .link');
  // own state → Diplomacy → Austria
  await page.click('.tb-state');
  await page.click('[role="tab"][aria-label^="Diplomacia"]');
  await page.click('.diplo-filter button:has-text("Todos")');
  await page.click('.diplo-list button:has-text("Império Austríaco"), li:has-text("Império Austríaco") button >> nth=0').catch(async () => {
    await page.click('text=Império Austríaco >> nth=0');
  });
  await page.waitForSelector('.forecast', { timeout: 10000 });
  await page.$eval('.forecast', (e) => e.scrollIntoView());
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/forecast-${name}.png` });
  console.log(name, await page.textContent('.fc-head'));
  await ctx.close();
}
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
