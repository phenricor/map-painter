// spec 0.5.0 bug-6 on a phone: a peace congress with alternatives says "Só uma passa" and lists the margins side by
// side. Usage: BASE_URL=… node e2e/alternatives-050.mjs [outDir]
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
await page.selectOption('.state-pick select', 'GBR');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.country-strip', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.click('.country-strip .cs-open');
await page.waitForSelector('.sheet', { timeout: 10000 });
await page.click('[role="tab"][aria-label^="Diplomacia"]');
await page.waitForSelector('.concert-box', { timeout: 10000 });
await page.click('.concert-box .issue-card button:has-text("Convocar congresso de paz")');
await page.waitForSelector('.concert-box .issue-card.open button:has-text("Acompanhar")', { timeout: 10000 });
// the opening event may cover the screen
for (let k = 0; k < 3 && (await page.$('.modal.event')); k++) await page.click('.modal.event .choice >> nth=0').catch(() => {});
await page.click('.concert-box .issue-card.open button:has-text("Acompanhar")');
await page.waitForSelector('.congress', { timeout: 10000 });
r.standings = (await page.$('.cg-standings')) ? (await page.textContent('.cg-standings')).replace(/\s+/g, ' ').trim() : '';
r.ok = /Só uma passa/.test(r.standings) && (await page.$$('.cg-standings li')).length >= 2;
if (await page.$('.cg-standings')) {
  await page.$eval('.cg-standings', (e) => e.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `${out}/alternatives.png` });
}
r.errors = errors;
console.log(JSON.stringify(r, null, 1));
await browser.close();
if (!r.ok || errors.length) process.exit(1);
