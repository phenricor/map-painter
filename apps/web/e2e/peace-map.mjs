// Peace table on the map (docs/DECISIONS "Paz no mapa"): declare war on Parma, fight, open the table on the map,
// tap a province, demand it, see it in the chips and the score; then the same on a phone.
// Usage: BASE_URL=… node e2e/peace-map.mjs [outDir]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// end of turn that tolerates an event landing at any moment (the Director answers in the background)
async function endTurn(page) {
  for (let a = 0; a < 6; a++) {
    for (let k = 0; k < 4 && (await page.$('.modal.event')); k++) await page.click('.modal.event .choice >> nth=0', { timeout: 3000 }).catch(() => {});
    try {
      await page.click('.tb-actions .btn.primary', { timeout: 3000 });
      return;
    } catch {
      await page.waitForTimeout(300);
    }
  }
  throw new Error('end of turn kept being blocked');
}

const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const pointOn = (id) => page.evaluate((id) => window.__mapgl?.screenOf(id), id);
await page.goto(base + '?gl=force');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.click('#st-SAR');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.topbar', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.click('.amb-choice >> nth=0');
await page.waitForTimeout(1500);
const box = await pointOn('PROV_PARMA');
await page.mouse.click(box.x, box.y, { button: 'right' });
await page.click('[role="menuitem"]:has-text("Diplomacia (tratados")');
await page.click('.declare-war .btn.danger');
await page.click('.declare-war .btn.danger:has-text("Confirmar")');
for (let i = 0; i < 6; i++) {
  await endTurn(page);
  await page.waitForFunction(() => !document.querySelector('.tb-actions .btn.primary[disabled]'), null, { timeout: 30000 });
  for (let k = 0; k < 4 && (await page.$('.modal.event')); k++) await page.click('.modal.event .choice:not([disabled]) >> nth=0', { timeout: 5000 }).catch(() => page.keyboard.press('Escape'));
}
await page.click('.alert.war .link');
await page.waitForSelector('.peace');
await page.click('.peace-map-btn');
await page.waitForSelector('.peace-dock');
await page.waitForTimeout(600);
const r = {};
const target = 'PROV_PARMA';
const at = await pointOn(target);
await page.mouse.click(at.x, at.y);
await page.waitForTimeout(400);
await page.waitForSelector('.pd-card .btn');
r.card = (await page.textContent('.pd-card')).slice(0, 120);
await page.click('.pd-card .btn');
await page.waitForTimeout(500);
r.chips = await page.$$eval('.pd-chips .chip.on', (els) => els.map((e) => e.textContent));
r.score = await page.textContent('.pd-score');
r.picked = await page.evaluate(([x, y]) => window.__mapgl?.pick(x, y), [at.x, at.y]);
r.verdict = await page.textContent('.peace-verdict').catch(() => null);
await page.screenshot({ path: `${out}/peace-map-desktop.png` });
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(600);
// reopen on the phone size, as a phone would: the map frames the provinces above the dock
await page.click('.pd-back');
await page.click('.peace-map-btn');
await page.waitForSelector('.peace-dock');
await page.waitForTimeout(800);
const onPhone = await pointOn(target);
r.framed = !!onPhone && onPhone.x > 0 && onPhone.x < 390 && onPhone.y > 40 && onPhone.y < 844 * 0.54;
await page.mouse.click(onPhone.x, onPhone.y);
await page.waitForSelector('.pd-card');
await page.screenshot({ path: `${out}/peace-map-phone.png` });
r.dockFits = await page.evaluate(() => document.querySelector('.peace-dock').getBoundingClientRect().right <= window.innerWidth + 1);
await page.click('.pd-back');
await page.waitForSelector('.peace');
r.backToList = await page.$$eval('.peace .term.on', (els) => els.map((e) => e.textContent.slice(0, 40)));
console.log(JSON.stringify({ r, errors }, null, 1));
await browser.close();
if (errors.length || !r.chips.length || !r.dockFits || !r.framed) process.exit(1);
