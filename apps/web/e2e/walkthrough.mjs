// Visual walkthrough: plays a short game as Sardinia-Piedmont and screenshots each screen.
// Usage: (dev server on :5173) PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node e2e/walkthrough.mjs [outDir]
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
const base = process.env.BASE_URL ?? 'http://localhost:5173/';
const theme = process.env.THEME ?? 'light';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: theme });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
const shot = async (name) => {
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log('shot', name);
};
/** a screen point where the province path itself is the top element */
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
const t0 = Date.now();
await page.goto(base);
await page.waitForSelector('.start-sheet', { timeout: 60000 });
console.log('start screen in', Date.now() - t0, 'ms');
await page.click('#st-SAR');
await shot('01-start');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.topbar', { timeout: 30000 });
await page.waitForTimeout(800);
await shot('02-game');
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.waitForSelector('.amb-choice');
await shot('03-declare-ambition');
await page.click('.amb-choice >> nth=0');
await page.waitForSelector('.amb-title');
await shot('04-ambition');

let eventShots = 0;
for (let i = 0; i < 12; i++) {
  await endTurn(page);
  await page.waitForFunction(() => !document.querySelector('.tb-actions .btn.primary[disabled]'), null, { timeout: 30000 });
  await page.waitForTimeout(150);
  for (let k = 0; k < 4 && (await page.$('.modal.event')); k++) {
    if (eventShots < 2) await shot(`05-event-${++eventShots}`);
    await page.click('.modal.event .choice >> nth=0');
    await page.waitForTimeout(300);
  }
}
const date = await page.textContent('.tb-date');
console.log('date after 12 turns:', date);
await shot('06-after-12-turns');

// province panel (Turin)
const box = await pointOn('PROV_TURIN');
if (box) await page.mouse.click(box.x, box.y);
await page.waitForSelector('.province');
await shot('07-province');

// state panel tabs
await page.click('.tb-state');
await page.waitForSelector('.state .tabs');
const tabs = await page.$$eval('.state .tabs button', (b) => b.map((x) => x.textContent));
for (let i = 0; i < tabs.length; i++) {
  await page.click(`.state .tabs button >> nth=${i}`);
  await page.waitForTimeout(250);
  await shot(`08-state-${i}-${tabs[i].toLowerCase().replace(/[^a-z]+/g, '-')}`);
}
// diplomacy target
await page.click('.state .tabs button[aria-label="Diplomacia"]');
await page.waitForSelector('.diplo-row');
await page.click('.diplo-row:has-text("França")');
await page.waitForSelector('.diplo-opts');
await shot('09-diplomacy-france');
await page.keyboard.press('Escape');

// map modes
for (const k of ['1', '2', '3', '4', '5', '6', '7']) {
  await page.keyboard.press(k);
  await page.waitForTimeout(200);
  await shot(`10-mode-${k}`);
}
await page.keyboard.press('1');
// zoom into Italy
const it = await page.evaluate(() => {
  const r = document.getElementById('p-PROV_FLORENCE')?.getBoundingClientRect();
  return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
});
if (it) {
  await page.mouse.move(it.x, it.y);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, -240);
    await page.waitForTimeout(60);
  }
}
await page.mouse.move(it ? it.x + 40 : 700, it ? it.y + 30 : 450);
await shot('11-zoomed-italy');
// right click on a foreign province
const vie = await pointOn('PROV_MILAN');
if (vie) {
  await page.mouse.click(vie.x, vie.y, { button: 'right' });
  await shot('12-context-menu');
  await page.keyboard.press('Escape');
}
// diary / settings / editor / advance a year
await page.click('.dock button[aria-label="Diário"]');
await page.waitForSelector('.diary');
await shot('13-diary');
await page.click('.diary .tabs button:has-text("Linha do tempo")');
await shot('14-timeline');
await page.keyboard.press('Escape');
await page.click('.dock button[aria-label="Configurações"]');
await shot('15-settings');
await page.keyboard.press('Escape');
await page.click('.dock button[aria-label="Intervenção"]');
await shot('16-editor');
await page.keyboard.press('Escape');
await page.click('.tb-actions .btn:has-text("Avançar 12 meses")');
await page.waitForFunction(() => !document.querySelector('.tb-actions .btn.primary[disabled]'), null, { timeout: 60000 });
await shot('17-advance-year');

// tooltip with breakdown
for (let k = 0; k < 3 && (await page.$('.modal.event')); k++) {
  await page.click('.modal.event .choice >> nth=0');
  await page.waitForTimeout(300);
}
await page.hover('.tb-stats .stat >> nth=0');
await shot('18-tooltip-treasury');
// war against Modena: declare, advance, inspect
await page.keyboard.press('Home');
await page.click('.dock button[aria-label="Salvar"]').catch(() => {});
await page.click('.tb-state');
await page.click('.state .tabs button[aria-label="Diplomacia"]');
await page.click('.diplo-row:has-text("Modena")');
await page.click('.declare-war .btn.danger');
await page.click('.declare-war .btn.danger:has-text("Confirmar")');
await page.waitForTimeout(400);
for (let i = 0; i < 4; i++) {
  await endTurn(page);
  await page.waitForFunction(() => !document.querySelector('.tb-actions .btn.primary[disabled]'), null, { timeout: 30000 });
  for (let k = 0; k < 4 && (await page.$('.modal.event')); k++) {
    await page.click('.modal.event .choice >> nth=0');
    await page.waitForTimeout(300);
  }
}
for (let k = 0; k < 4 && (await page.$('.modal.event')); k++) await page.click('.modal.event .choice >> nth=0').catch(() => {});
const warAlert = await page.$('.alert.war .link');
if (warAlert) {
  await warAlert.click();
  await page.waitForTimeout(300);
  await shot('19-war-panel');
  const f = await page.$('.front .force');
  if (f) {
    await f.hover();
    await shot('20-front-breakdown');
  }
}
// occupation hatch close-up
await page.keyboard.press('Escape');
const occ = await page.$$eval('.occupation use', (u) => u.map((x) => x.getAttribute('href')));
console.log('occupied provinces:', occ.length);
if (occ.length) {
  const id = occ[0].slice(3);
  const p = await pointOn(id);
  if (p) {
    await page.mouse.move(p.x, p.y);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(300);
    await shot('21-occupation');
  }
}
console.log('--- console errors/warnings ---');
console.log(errors.length ? errors.join('\n') : '(none)');
await browser.close();
