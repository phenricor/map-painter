// spec 0.5.0 bug-5 on a phone: each open question of the concert shows the chance its congress carries if called now,
// and what a failure costs. Usage: BASE_URL=… node e2e/convene-050.mjs [outDir]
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
const cards = await page.$$eval('.concert-box .issue-card:not(.open)', (xs) => xs.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
r.cards = cards.slice(0, 4);
const withButton = await page.$$eval('.concert-box .issue-card:not(.open)', (xs) => xs.filter((x) => x.querySelector('button')).map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
r.callable = withButton.length;
r.outlookOk = withButton.every((t) => /(Chance de aprovação hoje: \d+%|Previsão: vetada hoje) · se fracassar: prestígio −5/.test(t));
if (withButton.length) {
  await page.$eval('.concert-box .issue-card:not(.open) button', (e) => e.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `${out}/convene-issue.png` });
}
r.errors = errors;
console.log(JSON.stringify(r, null, 1));
await browser.close();
if (!r.outlookOk || errors.length) process.exit(1);
