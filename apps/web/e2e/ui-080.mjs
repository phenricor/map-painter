// Spec 0.8.0 on a phone: Corte e Gabinete second, the minister's file, the minutes as the month's event, the law
// levels modal, the war page with its sub-tabs (peace one tap away, no fronts in Militar) and the kit-3a screens with
// their main action near the top of the scroll.
// Usage: BASE_URL=… node e2e/ui-080.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const r = {};
const expect = (name, ok, detail = '') => {
  r[name] = !!ok;
  if (!ok) errors.push(`${name}: ${detail}`.slice(0, 300));
};
const page = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
page.on('pageerror', (e) => errors.push(e.message));
const text = async (sel) => ((await page.textContent(sel)) ?? '').replace(/\s+/g, ' ').trim();
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
const closeEvents = async () => {
  for (let k = 0; k < 6 && (await page.$('.modal.event')); k++) await page.click('.modal.event .choice >> nth=0', { timeout: 3000 }).catch(() => {});
};
const endTurn = async () => {
  await closeEvents();
  await page.click('.bb-turn', { timeout: 5000 });
  await page.waitForFunction(() => !document.querySelector('.bb-turn.working'), null, { timeout: 60000 });
  await page.waitForTimeout(400);
  await closeEvents();
};
// the y of the first [data-primary] in the open sheet, from the top of its scroll
const primaryY = () =>
  page.evaluate(() => {
    const el = document.querySelector('.sheet [data-primary], .modal [data-primary]');
    if (!el) return null;
    let sc = el.parentElement;
    while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
    const top = sc ? sc.getBoundingClientRect().top - sc.scrollTop : 0;
    return Math.round(el.getBoundingClientRect().top - top);
  });
const openTab = async (label) => {
  for (let k = 0; k < 3 && (await page.$('.modal')); k++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }
  if (!(await page.$('.sheet [role="tab"]'))) {
    await page.click('.country-strip .cs-open');
    await page.waitForSelector('.sheet [role="tab"]', { timeout: 10000 });
  }
  await page.click(`.sheet [role="tab"][aria-label^="${label}"]`);
  await page.waitForTimeout(300);
};

await page.goto(base + '?svg');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.selectOption('.state-pick select', 'ESP');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.country-strip', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.click('.country-strip .cs-open');
await page.waitForSelector('.sheet', { timeout: 10000 });

// gab-12 and spec 0.10.0 min-1: Administração second, five ministers, the file opens in a modal
const tabs = await page.$$eval('.sheet [role="tab"]', (xs) => xs.map((x) => x.getAttribute('aria-label') || x.textContent));
expect('tab order: Administração second', /Geral|Visão/.test(tabs[0]) && /Administração/.test(tabs[1]), tabs.join(' | '));
await openTab('Administração');
await page.waitForSelector('.cabinet .cab-card', { timeout: 10000 });
expect('five ministers', (await page.$$('.cabinet .cab-card')).length === 5, String((await page.$$('.cabinet .cab-card')).length));
expect('portraits drawn', (await page.$$('.cabinet .portrait img')).length >= 4, '');
await shot('corte');
await page.click('.cabinet .cab-card >> nth=0');
await page.waitForSelector('.modal', { timeout: 5000 });
expect('minister file', /Ministro/.test(await text('.modal')), (await text('.modal')).slice(0, 120));
await shot('ficha');

// gab-9: the minutes as the month's event within 6 taps (a council every 3; the first tap may be taken), or the Ata button
let minutes = false;
for (let m = 0; m < 6 && !minutes; m++) {
  await page.keyboard.press('Escape').catch(() => {});
  await endTurn();
  minutes = !!(await page.$('.modal.minutes'));
}
if (minutes) {
  expect('minutes: the month and the sections', /Ata de/.test(await text('.modal.minutes')), (await text('.modal.minutes')).slice(0, 160));
  await shot('ata');
  await page.click('.modal.minutes .modal-head button').catch(() => page.keyboard.press('Escape'));
} else {
  await openTab('Administração');
  expect('minutes: the Ata button after a council', !!(await page.$('.cab-council button:has-text("Ata")')), 'no minutes and no Ata button');
}

// lei-2: the law levels modal
await openTab('Política');
await page.click('.pol-tabs button:has-text("Leis")');
await page.click('.law-name:has-text("Sufrágio")');
await page.click('.modal.law-options button:has-text("detalhe dos níveis")');
await page.waitForSelector('.modal.law-levels', { timeout: 10000 });
const lv = await text('.modal.law-levels');
expect('law levels: who votes, chamber, groups, vote', /Quem vota/.test(lv) && /Câmara/.test(lv) && /Grupos/.test(lv) && /Votação/.test(lv), lv.slice(0, 300));
await shot('lei');

// kit-3a: the main action near the top
await openTab('Economia');
let y = await primaryY();
expect('Economia: main action ≤ 640 px', y !== null && y <= 640, String(y));
await shot('economia');
await openTab('Política');
await page.click('.pol-tabs button:has-text("Partidos")').catch(() => {});
y = await primaryY();
expect('Câmara: main action ≤ 640 px', y === null || y <= 640, String(y));
await shot('camara');

// kit-2: declare war on Portugal from its page (Guerra sub-tab), then the war page
await openTab('Diplomacia');
await page.click('.diplo-view button:has-text("Estados")').catch(() => {});
await page.click('.diplo-filter button:has-text("Todos")').catch(() => {});
await page.click('.diplo-list .diplo-row:has-text("Portugal")');
await page.waitForSelector('.diplo-target', { timeout: 10000 });
y = await primaryY();
expect('Diplomacia de um Estado: main action ≤ 640 px', y !== null && y <= 640, String(y));
await shot('diplomacia-estado');
await page.click('.diplo-target .k-subtabs button:has-text("Guerra")');
await page.click('.declare-war .btn.danger');
await page.click('.declare-war .btn.danger:has-text("Confirmar")');
await page.waitForTimeout(500);
await page.keyboard.press('Escape').catch(() => {});
await endTurn();
await openTab('Militar');
expect('Militar: a line per war, no fronts', (await page.$$('.war-row')).length > 0 && !(await page.$('.sheet .military .front, .sheet .front')), '');
await shot('militar');
await page.click('.war-row >> nth=0');
await page.waitForSelector('.war-card .k-subtabs', { timeout: 10000 });
const wt = await text('.war-card .k-subtabs');
expect('war page sub-tabs', /Resumo/.test(wt) && /Frentes/.test(wt) && /Paz/.test(wt) && /Lados/.test(wt), wt);
await page.click('.war-card .k-subtabs button:has-text("Paz")');
expect('peace one tap away, in the sticky footer', !!(await page.$('.k-sticky-foot [data-primary]')), '');
await shot('guerra-paz');
await page.click('.war-card .k-subtabs button:has-text("Frentes")');
await shot('guerra-frentes');
const ow = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
expect('no horizontal overflow', ow.doc <= ow.vw, JSON.stringify(ow));

console.log(JSON.stringify({ ...r, errors }, null, 1));
await browser.close();
if (errors.length) process.exit(1);
