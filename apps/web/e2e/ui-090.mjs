// Spec 0.9.0 pop-10 on a phone: the População tab after Militar opens, its main action (poor relief) near the top, the
// poverty ⓘ shows the parts, the immigration law opens the law levels modal, relief shows its cost, and a January later
// the change of the year is there; the province shows its poverty.
// Usage: BASE_URL=… node e2e/ui-090.mjs [outDir]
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
const closeModals = async () => {
  for (let k = 0; k < 6 && (await page.$('.modal')); k++) {
    // the council's minutes close by their button; the rest by Escape
    if (await page.$('.modal.minutes .modal-head button')) await page.click('.modal.minutes .modal-head button').catch(() => {});
    else if (await page.$('.modal.event')) await closeEvents();
    else await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
};
const primaryY = () =>
  page.evaluate(() => {
    const el = document.querySelector('.sheet [data-primary]');
    if (!el) return null;
    let sc = el.parentElement;
    while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
    const top = sc ? sc.getBoundingClientRect().top - sc.scrollTop : 0;
    return Math.round(el.getBoundingClientRect().top - top);
  });
const openPop = async () => {
  await closeModals();
  if (!(await page.$('.sheet [role="tab"]'))) {
    await page.click('.country-strip .cs-open');
    await page.waitForSelector('.sheet [role="tab"]', { timeout: 10000 });
  }
  await page.click('.sheet [role="tab"][aria-label^="População"]');
  await page.waitForSelector('.pop-tab', { timeout: 10000 });
};

await page.goto(base + '?svg');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.selectOption('.state-pick select', 'GBR');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.country-strip', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.click('.country-strip .cs-open');
await page.waitForSelector('.sheet', { timeout: 10000 });

// the tab, after Militar
const tabs = await page.$$eval('.sheet [role="tab"]', (xs) => xs.map((x) => x.getAttribute('aria-label') || x.textContent));
const mi = tabs.findIndex((t) => /Militar/.test(t));
expect('População right after Militar', mi >= 0 && /População/.test(tabs[mi + 1] ?? ''), tabs.join(' | '));
await openPop();
expect('the tab opens with the people and the poverty', /mi|mil/.test(await text('.pop-kpi')) && /pobreza/.test(await text('.pop-kpi')), await text('.pop-kpi'));
await shot('pop-resumo');

// the poverty ⓘ shows the parts
await page.click('.pop-tab .ov-eyebrow:has-text("Pobreza") .k-info').catch(() => {});
await page.waitForTimeout(300);
const tip = (await page.$('.tip-pop')) ? await text('.tip-pop') : '';
expect('poverty ⓘ: the parts', /base/.test(tip), tip.slice(0, 160));
await shot('pop-pobreza-tip');
await page.hover('.pop-kpi');

// the list by province in a modal
await page.click('.pop-poverty');
await page.waitForSelector('.modal', { timeout: 5000 });
expect('poverty by province', (await page.$$('.modal .pop-poor-list li')).length > 3, '');
await closeModals();

// policies: relief with its cost, near the top; the immigration law opens the levels
await openPop();
await page.click('.pop-tab .k-subtabs button:has-text("Políticas")');
const y = await primaryY();
expect('main action ≤ 640 px', y !== null && y <= 640, String(y));
expect('relief shows its cost', /\/mês/.test(await text('.pop-relief')), await text('.pop-relief'));
await shot('pop-politicas');
await page.click('.pop-law.law-immigration');
await page.waitForSelector('.modal.law-levels', { timeout: 10000 });
const lv = await text('.modal.law-levels');
expect('immigration law levels', /fechada/i.test(lv) && /aberta/i.test(lv), lv.slice(0, 200));
await shot('pop-lei');
await closeModals();

// create relief, then a January later the change of the year
await openPop();
await page.click('.pop-tab .k-subtabs button:has-text("Políticas")');
await page.click('.pop-relief [data-primary]');
const on = await page.waitForFunction(() => /Encerrar/.test(document.querySelector('.pop-relief')?.textContent ?? ''), null, { timeout: 10000 }).then(() => true, () => false);
expect('relief on', on, await text('.pop-relief'));
await closeModals();
for (let m = 0; m < 13; m++) {
  await closeEvents();
  await closeModals();
  await page.click('.bb-turn', { timeout: 5000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector('.bb-turn.working'), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(250);
}
await closeEvents();
await openPop();
expect('the change of the year', (await page.$$('.pop-change li')).length >= 4, await text('.pop-tab'));
await shot('pop-ano');
await page.click('.pop-tab .k-subtabs button:has-text("Migração")');
await shot('pop-migracao');
await page.click('.pop-tab .k-subtabs button:has-text("Povo")');
await shot('pop-povo');

// the province: poverty in its Resumo
await closeModals();
await page.keyboard.press('Escape').catch(() => {});
await page.evaluate(() => document.getElementById('p-PROV_LONDON')?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
await page.waitForSelector('.province', { timeout: 5000 }).catch(() => {});
expect('province poverty', !!(await page.$('.province .prov-poverty')), '');
await shot('pop-provincia');
const ow = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
expect('no horizontal overflow', ow.doc <= ow.vw, JSON.stringify(ow));

console.log(JSON.stringify({ ...r, errors }, null, 1));
await browser.close();
if (errors.length) process.exit(1);
