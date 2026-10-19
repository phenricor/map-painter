// 0.19.5: the GL frame cost of each map layer, close in on a phone (median ms of 15 redraws with gl.finish).
// Usage: BASE_URL=… node e2e/map-layers-perf.mjs
import { chromium, devices } from '@playwright/test';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
await page.goto(`${base}?gl`);
await page.waitForSelector('.topbar.is-mobile', { timeout: 90000 });
if (await page.$('.tutorial')) await page.tap('.tutorial .link');
await page.waitForTimeout(2000);
await page.tap('.map-zoom-fab .fab');
for (let i = 0; i < 2; i++) await page.tap('.zoom-pill button[aria-label="Aproximar"]');
await page.waitForTimeout(500);
const all = ['fills', 'outlines', 'coast', 'graticule', 'band', 'borders', 'coastline', 'fronts', 'selstate', 'picks', 'selected', 'hover'];
const t = async (hide) => page.evaluate(async (hide) => {
  const g = window.__mapgl; g.hide(hide); g.measure(true);
  const d = []; for (let i = 0; i < 15; i++) { g.redraw(); d.push(g.stats().draw); }
  g.measure(false); g.hide([]);
  return d.sort((a, b) => a - b)[7].toFixed(0);
}, hide);
console.log('all on', await t([]), 'all off', await t(all));
for (const n of all) console.log('only', n, await t(all.filter((x) => x !== n)));
await browser.close();
