// 0.20.0 the Balanço: twelve months on a phone, the review opens by itself in January; its five tabs, a decision and a
// ranking; the Diário › Balanços list; the rankings' evolution by category (0.19.7). No horizontal scroll.
// Usage: MP_DB=<empty file> server, then BASE_URL=… node e2e/review-0200.mjs [outDir]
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
// a new game asks for an ambition first (as in e2e/mobile.mjs)
if (!(await page.$('.amb-choice'))) await page.click('.amb-chip').catch(() => {});
await page.waitForSelector('.amb-choice', { timeout: 10000 });
await page.click('.amb-choice >> nth=0');
await page.waitForSelector('.amb-title');
await page.click('.sheet-x');
await page.waitForTimeout(400);
await page.click('.sbar-item[data-item="more"]');
await page.waitForSelector('.more-sheet');
await page.click('.more-sheet button:has-text("Avançar 12 meses")', { noWaitAfter: true });
// the advance stops on congresses, crises and events: answer and press ▶ again, until January's review opens
for (let t = 0; t < 600 && !(await page.$('.rv-modal')); t++) {
  await closeEvents();
  // January's council minutes come first; the review waits for them
  if (await page.$('.modal.minutes')) {
    r.minutesFirst = true;
    await page.click('.modal.minutes .x').catch(() => {});
  }
  if (await page.$('.modal.end-confirm')) await page.click('.modal.end-confirm .btn.primary').catch(() => {});
  for (const m of await page.$$('.modal:not(.rv-modal):not(.event):not(.minutes):not(.end-confirm) .x')) await m.click().catch(() => {});
  if (await page.$('.sheet-x')) await page.click('.sheet-x').catch(() => {});
  const turn = (await page.textContent('.bb-turn').catch(() => '')) ?? '';
  if (t % 25 === 0) console.log(t, (await page.textContent('.topbar').catch(() => '')).slice(0, 20), JSON.stringify(turn), await page.$$eval('.modal, .sheet', (e) => e.map((x) => x.className).join(' + ')));
  if (!turn.includes('Parar') && !(await page.$('.rv-modal'))) await page.click('.bb-turn').catch(() => {});
  await page.waitForTimeout(600);
}
r.opened = !!(await page.$('.rv-modal'));
r.date = await page.textContent('.topbar').catch(() => '');
if (!r.opened) {
  await page.screenshot({ path: `${out}/rv-00-not-opened.png` });
  console.log(JSON.stringify(r));
  process.exit(1);
}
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
// the Diário › Balanços list, then the rankings' evolution by category (0.19.7)
await page.click('.rv-detail .x').catch(() => {});
await page.click('.rv-modal .x').catch(() => {});
await page.waitForTimeout(300);
await page.click('.sbar-item[data-item="more"]');
await page.waitForSelector('.more-sheet');
await page.click('.more-sheet button:has-text("Rankings")');
await page.waitForSelector('.power-row', { timeout: 10000 });
r.rankHead = (await page.textContent('.powers h2')).trim();
await page.click('.power-row.mine');
await page.waitForSelector('.place-cats', { timeout: 10000 });
await page.click('.place-cats button:has-text("Exército")');
await page.waitForTimeout(300);
r.placeCharts = await page.$$eval('.place-detail .vk-lines', (e) => e.length);
r.h.place = await hscroll();
await page.$eval('.place-cats', (e) => e.scrollIntoView());
await page.screenshot({ path: `${out}/rv-08-place.png` });
console.log(JSON.stringify({ r, errors }, null, 1));
await browser.close();
if (errors.length || !r.opened) process.exit(1);
