// Concert and research panels on a phone, as Brazil (docs/DECISIONS "Congressos"; docs/11 § 8): the Americas first
// among the cohesion areas, open issues as cards; research by branch with tech cards and "Pesquisar a seguir".
// Usage: BASE_URL=… node e2e/concert-research.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const r = {};
const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: 'dark' });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base);
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.selectOption('.state-pick select', 'BRA');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.topbar', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
// a year and a half on, so there are wars and colonies
for (let i = 0; i < 3; i++) {
  await page.click('button:has-text("12 meses")').catch(() => {});
  await page.waitForTimeout(2500);
  while (await page.$('.event-modal .choice, .event .choice')) {
    await page.click('.event-modal .choice >> nth=0, .event .choice >> nth=0').catch(() => {});
    await page.waitForTimeout(400);
  }
}
await page.click('.tb-state');
await page.click('[role="tab"][aria-label^="Diplomacia"]');
await page.waitForSelector('.concert-box', { timeout: 10000 });
r.firstArea = (await page.textContent('.cohesion-tab >> nth=0')).trim();
r.issues = await page.$$eval('.concert-box .issue-card', (els) => els.map((e) => e.textContent.slice(0, 90)));
await page.$eval('.concert-box', (e) => e.scrollIntoView());
await page.screenshot({ path: `${out}/concert-phone.png` });
await page.click('.cohesion-tab >> nth=1');
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/concert-phone-europe.png` });
await page.click('[role="tab"][aria-label^="Pesquisa"]');
await page.waitForSelector('.tech-card', { timeout: 10000 });
await page.click('.tech-list .tech-card >> nth=1 >> button');
await page.waitForTimeout(500);
r.queued = await page.textContent('.tech-next');
await page.screenshot({ path: `${out}/research-phone.png`, fullPage: false });
console.log(JSON.stringify({ r, errors }, null, 1));
await browser.close();
if (errors.length) process.exit(1);
