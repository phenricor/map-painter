// Peace table and mobile top bar: declare war on Parma, fight, pick terms, check a phone viewport.
// Usage: BASE_URL=… node e2e/peace.mjs [outDir]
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
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const pointOn = (id) =>
  page.evaluate((id) => {
    const el = document.getElementById(`p-${id}`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    for (let gy = 0.5; gy < 1; gy += 0.1)
      for (const sgn of [1, -1])
        for (let gx = 0.5; gx < 1; gx += 0.1)
          for (const sx of [1, -1]) {
            const x = r.x + r.width * (0.5 + sx * (gx - 0.5));
            const y = r.y + r.height * (0.5 + sgn * (gy - 0.5));
            if (document.elementFromPoint(x, y) === el) return { x, y };
          }
    return null;
  }, id);
await page.goto(base);
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.click('#st-SAR');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.topbar', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.click('.amb-choice >> nth=0');
const pid = await page.evaluate(() => [...document.querySelectorAll('[id^="p-PROV_PARMA"]')].map((e) => e.id.slice(2))[0]);
const box = await pointOn(pid ?? 'PROV_PARMA');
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
await page.click('.peace .btn:has-text("Usar sugestão")').catch(() => {});
await page.click('.peace .term:has-text("Indenização")');
await page.screenshot({ path: `${out}/peace-desktop.png` });
const meter = await page.textContent('.peace p.small:not(.quiet)');
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/peace-mobile.png` });
const cut = await page.evaluate(() => {
  const b = [...document.querySelectorAll('.tb-actions .btn')].map((x) => x.getBoundingClientRect());
  return b.some((r) => r.right > window.innerWidth + 1);
});
console.log('meter:', meter, '| buttons cut on mobile:', cut, '| errors:', errors.length ? errors : 'none');
await browser.close();
if (cut || errors.length) process.exit(1);
