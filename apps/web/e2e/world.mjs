// The world map (docs/11 §§ 9–10): Japan opens framed on Japan, the map wraps across the Pacific, and a native
// province offers "Estabelecer colônia". Desktop and phone.
// Usage: BASE_URL=… node e2e/world.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const report = {};
for (const [name, opts] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['phone', { ...devices['iPhone 13'] }]]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(base + '?gl=force');
  await page.waitForSelector('.start-sheet', { timeout: 60000 });
  await page.screenshot({ path: `${out}/world-${name}-00-start.png` });
  await ((await page.$('#st-GBR')) ? page.click('#st-GBR') : page.selectOption('.state-pick select', 'GBR'));
  await page.click('.start-actions .btn.primary');
  await page.waitForSelector('.topbar', { timeout: 30000 });
  if (await page.$('.tutorial')) await page.click('.tutorial .link');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/world-${name}-01-home.png` });
  const r = {};
  const box = await page.$eval('.map-wrap', (e) => { const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  // drag the map east until New Zealand (native land in 1840) is in the middle: the map wraps across the Pacific
  const drag = async (dx, dy) => {
    await page.mouse.move(box.x, box.y);
    await page.mouse.down();
    await page.mouse.move(box.x + dx / 2, box.y + dy / 2, { steps: 4 });
    await page.mouse.move(box.x + dx, box.y + dy, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(900);
  };
  for (let i = 0; i < 6; i++) {
    const at = await page.evaluate(() => window.__mapgl?.screenOf('PROV_AUCKLAND'));
    if (!at) break;
    const dx = Math.max(-500, Math.min(500, box.x - at.x));
    const dy = Math.max(-500, Math.min(500, box.y - at.y));
    if (Math.abs(dx) < 20 && Math.abs(dy) < 20) break;
    await drag(dx, dy);
  }
  await page.screenshot({ path: `${out}/world-${name}-02-pacific.png` });
  const at = await page.evaluate(() => window.__mapgl?.screenOf('PROV_AUCKLAND'));

  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(800);
  r.colony = !!(await page.$('.colony'));
  r.colonyText = r.colony ? (await page.textContent('.colony')).slice(0, 120) : null;
  await page.screenshot({ path: `${out}/world-${name}-03-colony.png` });
  report[name] = r;
  await ctx.close();
}
console.log(JSON.stringify({ report, errors }, null, 1));
await browser.close();
if (errors.length) process.exit(1);
