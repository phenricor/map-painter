// Research tab and the Tecnologia / Alcance naval map modes (docs/11 §§ 8 and 10.2), desktop.
// Usage: BASE_URL=… node e2e/research.mjs [outDir]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base);
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await ((await page.$('#st-GBR')) ? page.click('#st-GBR') : page.selectOption('.state-pick select', 'GBR'));
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.topbar', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.click('.stat:has-text("Pesquisa")');
await page.waitForSelector('.research-branch', { timeout: 10000 });
const sel = await page.$('.research-branch select');
const opt = await sel.$$eval('option', (os) => os.map((o) => o.value).filter(Boolean)[0]);
await sel.selectOption(opt);
await page.waitForTimeout(400);
const r = { branches: (await page.$$('.research-branch')).length, chosen: await page.$eval('.research-branch select', (e) => e.value) };
await page.screenshot({ path: `${out}/research-01.png` });
await page.keyboard.press('Escape');
for (const [mode, label] of [['tech', 'Tecnologia'], ['reach', 'Alcance naval']]) {
  await page.click('.map-fabs-left .map-fab-row .fab');
  await page.click(`.layer-item:has-text("${label}")`);
  await page.waitForTimeout(400);
  r[mode] = (await page.textContent('.legend').catch(() => '')).trim().slice(0, 60);
  await page.screenshot({ path: `${out}/research-${mode}.png` });
}
console.log(JSON.stringify(r), 'errors:', errors.length ? errors : 'none');
await browser.close();
if (errors.length) process.exit(1);
