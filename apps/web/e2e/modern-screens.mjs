// The modernized country tabs on a phone: Militar (comparison on land and at sea, levers with gain and cost,
// mobilizing), Ascensão (ladder, paths that open where to act), Personagens, Pesquisa and Movimentos.
// Usage: BASE_URL=… node e2e/modern-screens.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const r = {};
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base + '?svg');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.selectOption('.state-pick select', 'BRA');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.country-strip', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.click('.country-strip .cs-open');
await page.waitForSelector('.sheet', { timeout: 10000 });
await page.click('[role="tab"][aria-label^="Militar"]');
await page.waitForSelector('.mil .mil-cmp li', { timeout: 10000 });
r.rows = await page.$$eval('.mil-cmp li', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
r.levers = await page.$$eval('.mil-lever', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
await page.screenshot({ path: `${out}/military-1.png` });
await page.evaluate(() => document.querySelector('.mil-lever')?.scrollIntoView());
await page.screenshot({ path: `${out}/military-2-levers.png` });
await page.click('.mil-head .seg button:has-text("No mar")');
r.sea = await page.$$eval('.mil-cmp li .num', (e) => e.map((x) => x.textContent));
await page.click('.mil-lever .btn:has-text("Mobilizar")');
await page.waitForSelector('.mil-lever .btn:has-text("Desmobilizar")', { timeout: 10000 });
r.kpi = await page.$eval('.mil-kpi', (e) => e.textContent.replace(/\s+/g, ' '));
// Ascensão: the ring, the ladder with distances, peaceful paths that open where to act
await page.click('[role="tab"][aria-label^="Ascensão"]');
await page.waitForSelector('.rise .ladder li', { timeout: 10000 });
r.ladder = await page.$$eval('.ladder li', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
r.paths = await page.$$eval('.rise-path-main b', (e) => e.map((x) => x.textContent.trim()));
await page.screenshot({ path: `${out}/rise-1.png` });
await page.evaluate(() => document.querySelector('.rise-paths')?.scrollIntoView());
await page.screenshot({ path: `${out}/rise-2-paths.png` });
await page.click('.rise-path:has-text("União aduaneira")');
await page.waitForSelector('.diplo-target', { timeout: 10000 });
r.unionOpens = await page.$eval('.diplo-target', (e) => e.textContent.slice(0, 60).replace(/\s+/g, ' '));
// Personagens, Pesquisa, Movimentos (back on the player's own sheet)
await page.click('.country-strip .cs-open').catch(() => undefined);
for (const [tab, sel, shot] of [['Personagens', '.chars-tab .person', 'chars'], ['Pesquisa', '.rs-now li', 'research'], ['Movimentos', '.mov', 'movements']]) {
  await page.click(`[role="tab"][aria-label^="${tab}"]`);
  await page.waitForSelector(sel, { timeout: 10000 });
  r[shot] = await page.$$eval(sel, (e) => e.slice(0, 3).map((x) => x.textContent.replace(/\s+/g, ' ').trim().slice(0, 220)));
  await page.screenshot({ path: `${out}/${shot}.png` });
}
await page.click('[role="tab"][aria-label^="Personagens"]');
await page.click('.person');
r.personMore = await page.$eval('.person-more', (e) => e.textContent.slice(0, 120));
const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
if (w.doc > w.vw) errors.push(`horizontal overflow ${JSON.stringify(w)}`);
console.log(JSON.stringify({ ...r, errors }, null, 1));
await browser.close();
process.exit(errors.length ? 1 : 0);
