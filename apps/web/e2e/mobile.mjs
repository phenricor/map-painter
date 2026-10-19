// Phone walkthrough with touch emulation: top bar, ambition chip, sheets, bottom bar, gestures, tooltips,
// full-screen modals, peace table. Usage: BASE_URL=… node e2e/mobile.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const shot = (n) => page.screenshot({ path: `${out}/m-${n}.png` });
const cdp = await ctx.newCDPSession(page);
const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], i) => ({ x, y, id: i })) });
// 0.19.4: the zoom level shows when the magnifier is open
const zoomText = async () => {
  if (!(await page.$('.zoom-pill'))) await page.tap('.map-zoom-fab .fab');
  return page.textContent('.zoom-pill .z');
};

await page.goto(base);
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.selectOption('.state-pick select', 'SAR');
await shot('01-start');
await page.tap('.start-actions .btn.primary');
await page.waitForSelector('.topbar.is-mobile', { timeout: 30000 });
if (await page.$('.tutorial')) await page.tap('.tutorial .link');
await page.waitForTimeout(600);
await shot('02-game');
const checks = {};
checks.bottombar = !!(await page.$('.bottombar .bb-turn'));
checks.chip = !!(await page.$('.amb-chip'));
checks.noHorizontalScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

// ambition chip → sheet → declare
await page.tap('.amb-chip');
await page.waitForSelector('.sheet.left-sheet');
await shot('03-ambition-sheet');
await page.tap('.amb-choice >> nth=0');
await page.waitForSelector('.amb-title');
await page.tap('.sheet-x');

// gestures: pinch zoom out→in, double tap, long press
const box = await page.$eval('.map-wrap', (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
const z0 = await zoomText();
await touch('touchStart', [[cx - 40, cy], [cx + 40, cy]]);
for (let i = 1; i <= 8; i++) await touch('touchMove', [[cx - 40 - i * 15, cy], [cx + 40 + i * 15, cy]]);
await touch('touchEnd', []);
await page.waitForTimeout(200);
const z1 = await zoomText();
checks.pinch = `${z0} → ${z1}`;
// double tap
await page.touchscreen.tap(cx, cy - 60);
await page.waitForTimeout(80);
await page.touchscreen.tap(cx, cy - 60);
await page.waitForTimeout(250);
checks.doubleTap = `${z1} → ${await zoomText()}`;
await shot('04-zoomed');
// long press on a foreign province (Austria, east of the centre after zoom)
const target = await page.evaluate(() => {
  const els = [...document.querySelectorAll('path[data-id]')];
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width < 30 || r.height < 30 || r.top < 120 || r.bottom > window.innerHeight - 140 || r.left < 10 || r.right > window.innerWidth - 10) continue;
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (document.elementFromPoint(x, y) === el) return { x, y, id: el.getAttribute('data-id') };
  }
  return null;
});
if (target) {
  await touch('touchStart', [[target.x, target.y]]);
  await page.waitForTimeout(650);
  await touch('touchEnd', []);
  await page.waitForTimeout(300);
}
checks.longPress = !!(await page.$('.ctx-menu')) || !!(await page.$('.sheet.kind-province'));
await shot('05-longpress');
await page.evaluate(() => document.querySelector('.ctx-menu') && document.querySelector('.stage')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
if (await page.$('.sheet-x')) await page.tap('.sheet-x');

// tooltip by tap on the treasury
await page.tap('.topbar .stat >> nth=0');
await page.waitForTimeout(200);
checks.tapTooltip = !!(await page.$('.tip-pop'));
await shot('06-tooltip');
await page.touchscreen.tap(cx, cy + 100);

// turn button, hold menu, diary full screen
await page.tap('.bb-turn');
await page.waitForTimeout(800);
for (let k = 0; k < 3 && (await page.$('.modal.event')); k++) {
  await shot('07-event');
  await page.tap('.modal.event .choice >> nth=0').catch(() => {});
  await page.waitForTimeout(300);
}
await page.tap('.sbar-item[data-item="more"]');
await page.waitForSelector('.more-sheet');
await shot('08-more-menu');
await page.tap('.more-sheet button:has-text("Avançar 12 meses")');
await page.waitForFunction(() => !!document.querySelector('.bb-turn') && !document.querySelector('.bb-turn')?.textContent?.includes('Parar'), null, { timeout: 60000 }).catch(() => {});
for (let k = 0; k < 4 && (await page.$('.modal.event')); k++) {
  await page.tap('.modal.event .choice >> nth=0').catch(() => {});
  await page.waitForTimeout(300);
}
await page.tap('.bottombar [aria-label="Diário"]');
await page.waitForSelector('.diary');
await shot('09-diary');
await page.tap('.diary .x');
// spec 0.12.0 ses-1: Administração, then the Session (fake LLM)
await page.tap('.bottombar [aria-label="Administração"]');
await page.waitForSelector('.sheet .session-entry');
await page.tap('.session-entry .btn');
await page.waitForSelector('.modal.session');
await page.tap('.modal.session .advisor-qs button >> nth=0');
await page.waitForSelector('.advisor-chat li.advisor p', { timeout: 30000 }).catch(() => {});
await shot('10-session');
await page.tap('.modal.session .x');
checks.sheetFull = await page.$eval('.sheet', (e) => e.getBoundingClientRect().height);
await page.tap('.sheet-handle');
await page.waitForTimeout(300);
checks.sheetAfterTap = await page.$eval('.sheet', (e) => e.getBoundingClientRect().height);
await shot('11-sheet-full');
checks.noHorizontalScrollEnd = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
console.log(JSON.stringify(checks, null, 1));
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
