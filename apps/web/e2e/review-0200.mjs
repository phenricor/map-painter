// 0.20.0 the Balanço: twelve months on a phone, the review opens by itself in January; its five tabs, a decision and a
// ranking; the Diário › Balanços list; the rankings' evolution by category (0.19.7). No horizontal scroll.
// Usage: MP_DB=<empty file> server, then BASE_URL=… node e2e/review-0200.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const r = {};
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base);
// a fresh server (MP_DB empty) opens on the title: a new game; one with a save resumes it, and is refused here
await page.waitForSelector('.title-item, .start-sheet, .topbar.is-mobile', { timeout: 90000 });
if (await page.$('.topbar.is-mobile')) throw new Error('the server resumed a saved game: run it with an empty MP_DB');
if (await page.$('.title-item')) await page.click('.title-item >> nth=0');
await page.waitForSelector('.start-sheet', { timeout: 30000 });
await page.click('#st-SAR').catch(() => {});
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.topbar.is-mobile', { timeout: 90000 });
await page.waitForTimeout(2000);
if (await page.$('.tutorial')) await page.click('.tutorial .link');
const hscroll = () => page.evaluate(() => [...document.querySelectorAll('.modal *')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible' && e.clientWidth > 0).map((e) => e.className).slice(0, 3));
const closeEvents = async () => {
  for (let k = 0; k < 8 && (await page.$('.modal.event')); k++) {
    await page.tap('.modal.event .choice >> nth=0').catch(() => {});
    await page.waitForTimeout(300);
  }
};
// twelve months: the January review opens by itself
await page.click('.sbar-item[data-item="more"]');
await page.waitForSelector('.more-sheet');
await page.click('.more-sheet button:has-text("Avançar 12 meses")', { noWaitAfter: true });
for (let t = 0; t < 240 && !(await page.$('.rv-modal')); t++) {
  await closeEvents();
  // January's council minutes come first; the review waits for them
  if (await page.$('.modal.minutes')) {
    r.minutesFirst = true;
    await page.click('.modal.minutes .x').catch(() => {});
  }
  await page.waitForTimeout(500);
}
r.opened = !!(await page.$('.rv-modal'));
await page.waitForTimeout(500);
r.title = (await page.textContent('.rv-modal h2').catch(() => ''))?.trim();
r.stacked = await page.$$eval('.modal', (e) => e.length);
r.verdict = (await page.textContent('.rv-verdict').catch(() => ''))?.slice(0, 120);
r.kpis = await page.$$eval('.rv-kpi', (e) => e.length);
r.h = { summary: await hscroll() };
await page.screenshot({ path: `${out}/rv-01-summary.png` });
for (const [i, name] of ['decisions', 'ranks', 'authors', 'numbers'].entries()) {
  await page.click(`.rv-tabs button >> nth=${i + 1}`);
  await page.waitForTimeout(250);
  r.h[name] = await hscroll();
  await page.screenshot({ path: `${out}/rv-0${i + 2}-${name}.png` });
}
r.decisions = await page.evaluate(() => document.querySelectorAll('.rv-row').length);
await page.click('.rv-tabs button >> nth=1');
await page.waitForTimeout(200);
r.rows = await page.$$eval('.rv-row b', (e) => e.slice(0, 6).map((x) => x.textContent));
if (await page.$('.rv-row')) {
  await page.click('.rv-row >> nth=0');
  await page.waitForSelector('.rv-detail');
  r.h.detail = await hscroll();
  await page.screenshot({ path: `${out}/rv-06-decision.png` });
  await page.click('.rv-detail .x');
  await page.waitForTimeout(200);
}
await page.click('.rv-tabs button >> nth=2');
await page.click('.rv-rank >> nth=0');
await page.waitForSelector('.rv-detail');
await page.screenshot({ path: `${out}/rv-07-rank.png` });
console.log(JSON.stringify({ r, errors }, null, 1));
await browser.close();
if (errors.length || !r.opened) process.exit(1);
