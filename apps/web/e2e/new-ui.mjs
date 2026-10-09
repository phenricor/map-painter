// The new phone UI (docs/DECISIONS "Novas interfaces"): the country strip at the bottom, the powers ranking, the
// research era tree, the concert of every area, province names from 12× and the organic borders outside Europe.
// Usage: BASE_URL=… node e2e/new-ui.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const r = {};
const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: 'dark' });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base + '?gl=force');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.selectOption('.state-pick select', 'BRA');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.country-strip', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.waitForTimeout(1500);
r.strip = (await page.textContent('.country-strip')).trim();
r.stripBottom = await page.evaluate(() => window.innerHeight - document.querySelector('.country-strip').getBoundingClientRect().bottom);
await page.screenshot({ path: `${out}/ui-01-strip.png` });
// organic borders and the 12× names, over the Brazilian north-east
for (let i = 0; i < 4; i++) {
  await page.click('[aria-label="Aproximar"]');
  await page.waitForTimeout(250);
}
r.zoom = (await page.textContent('.map-zoom, .zoom-level').catch(() => '')) || null;
await page.screenshot({ path: `${out}/ui-02-zoom.png` });
await page.click('.country-strip .cs-open');
await page.waitForSelector('.sheet', { timeout: 10000 });
await page.click('[role="tab"][aria-label^="Pesquisa"]');
await page.waitForSelector('.tech-tree', { timeout: 10000 });
await page.waitForTimeout(400);
r.treeNodes = await page.$$eval('.tech-tree [class*="tt-node"]', (e) => e.length);
await page.screenshot({ path: `${out}/ui-03-tree.png` });
await page.click('[role="tab"][aria-label^="Diplomacia"]');
await page.waitForSelector('.concert-box', { timeout: 10000 });
await page.$eval('.concert-box', (e) => e.scrollIntoView());
r.firstArea = (await page.textContent('.cohesion-tab >> nth=0')).trim();
r.concertText = (await page.textContent('.concert-box p.small')).slice(0, 80);
await page.screenshot({ path: `${out}/ui-04-concert.png` });
await page.click('.sheet-x');
await page.click('.bottombar button:has-text("Mais")').catch(() => {});
await page.click('[role="menuitem"]:has-text("Potências")');
await page.waitForSelector('.power-row', { timeout: 10000 });
r.powers = await page.$$eval('.powers-list >> nth=0 >> .power-row', (e) => e.map((x) => x.textContent.slice(0, 30))).catch(async () => page.$$eval('.power-row', (e) => e.slice(0, 5).map((x) => x.textContent.slice(0, 30))));
await page.screenshot({ path: `${out}/ui-05-powers.png` });
console.log(JSON.stringify({ r, errors }, null, 1));
await browser.close();
if (errors.length) process.exit(1);
