// "Exigir o quê?" on a phone (docs/specs/0.4.2): Spain against Morocco and Portugal — the demand is shown before the
// click, provinces can be picked, and the button says what is demanded. Usage: BASE_URL=… node e2e/demand.mjs [outDir]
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
await page.click('[role="tab"][aria-label^="Diplomacia"]');
for (const name of ['Marrocos', 'Portugal']) {
  await page.click('.diplo-filter button:has-text("Todos")');
  await page.click(`.diplo-list .diplo-row:has-text("${name}")`);
  await page.click('.k-subtabs button:has-text("Guerra")');
  await page.waitForSelector('.declare-war .demand', { timeout: 10000 });
  r[name] = { button: (await page.textContent('.demand .btn.primary')).trim(), regions: await page.$$eval('.demand .demand-provs:has-text("regiões") .chip-btn', (e) => e.map((x) => x.textContent.trim())), text: (await page.textContent('.demand')).replace(/\s+/g, ' ').trim().slice(0, 300) };
  await page.$eval('.declare-war .demand', (e) => e.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `${out}/demand-${name}.png` });
  if (!/Exigir de .+: /.test(r[name].button)) errors.push(`${name}: button without the demand`);
  // 0.17.2: a region at once, and the provinces on the map
  const reg = await page.$('.demand .demand-provs:has-text("regiões") .chip-btn');
  if (reg) {
    await reg.click();
    await page.waitForTimeout(500);
    r[name].afterRegion = (await page.textContent('.demand .btn.primary')).trim();
  }
  await page.click('.demand .demand-map');
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/demand-${name}-map.png` });
  await page.click('.diplo-target button:has-text("Todos os Estados")');
}
const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
if (w.doc > w.vw) errors.push(`horizontal overflow ${JSON.stringify(w)}`);
console.log(JSON.stringify({ ...r, errors }, null, 1));
await browser.close();
process.exit(errors.length ? 1 : 0);
