// 0.19.7 the rankings over the years: "atualiza todo janeiro" on the screen, and each of the ten categories with its
// chart once two Januaries have passed.
// Usage: BASE_URL=… node e2e/rankings-0197.mjs [outDir]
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
await page.waitForSelector('.topbar.is-mobile', { timeout: 90000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
const closeEvents = async () => {
  for (let k = 0; k < 8 && (await page.$('.modal.event')); k++) {
    await page.tap('.modal.event .choice >> nth=0').catch(() => {});
    await page.waitForTimeout(300);
  }
  // 0.20.0: the January review opens by itself
  if (await page.$('.modal.minutes')) await page.click('.modal.minutes .x').catch(() => {});
  if (await page.$('.rv-modal')) await page.click('.rv-modal .x').catch(() => {});
};
for (let y = 0; y < 2; y++) {
  await page.tap('.sbar-item[data-item="more"]');
  await page.waitForSelector('.more-sheet');
  await page.tap('.more-sheet button:has-text("Avançar 12 meses")');
  for (let t = 0; t < 120; t++) {
    await closeEvents();
    if (!(await page.$('.bb-turn')) || !(await page.textContent('.bb-turn'))?.includes('Parar')) break;
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(800);
  await closeEvents();
}
await page.tap('.sbar-item[data-item="more"]');
await page.click('[role="menuitem"]:has-text("Potências")');
await page.waitForSelector('.power-row', { timeout: 10000 });
r.head = (await page.textContent('.powers h2')).trim();
await page.screenshot({ path: `${out}/rk-01-list.png` });
await page.click('.power-row.mine');
await page.waitForSelector('.place-cats', { timeout: 10000 });
await page.click('.place-cats button:has-text("Exército")');
await page.waitForTimeout(300);
await page.$eval('.place-cats', (e) => e.scrollIntoView());
r.lines = await page.$$eval('.place-detail .vk-lines', (e) => e.length);
r.since = await page.$$eval('.place-detail .vk-sec + .small', (e) => e.map((x) => x.textContent));
r.hscroll = await page.evaluate(() => [...document.querySelectorAll('.modal *')].some((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible' && e.clientWidth > 0));
await page.screenshot({ path: `${out}/rk-02-detail.png` });
await page.$eval('.place-detail .vk-lines >> nth=2', (e) => e.scrollIntoView({ block: 'center' })).catch(() => {});
await page.evaluate(() => document.querySelectorAll('.place-detail .vk-lines')[2]?.scrollIntoView({ block: 'center' }));
await page.screenshot({ path: `${out}/rk-03-chart.png` });
console.log(JSON.stringify({ r, errors }, null, 1));
await browser.close();
if (errors.length) process.exit(1);
