// Kit rule (docs/08-ui.md § 10, 0.8.1): no screen scrolls sideways. On a phone, every tab of the country, each of its
// sub-tabs with every accordion open, the modals (minister, directives, law levels), the province, a foreign state and
// the war page: no scroller may be wider than itself (hidden overflow counts: it clips) and nothing may pass the screen,
// except inside containers made to scroll sideways.
// Usage: BASE_URL=… node e2e/no-hscroll.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let checked = 0;

// the containers made to scroll sideways
const ALLOWED = ['tabs', 'hscroll', 'diplo-filter', 'tech-tree', 'region-chips', 'cs-stats', 'tb-stats', 'sbar-scroll', 'pd-chips', 'ailog', 'matrix', 'k-subtabs', 'tr-tree', 'rank-cats'];

async function check(where) {
  await page.waitForTimeout(250);
  const bad = await page.evaluate((ALLOWED) => {
    const vw = window.innerWidth;
    const inAllowed = (e) => {
      for (let x = e; x; x = x.parentElement) if (ALLOWED.some((c) => x.classList?.contains(c))) return true;
      return false;
    };
    const out = [];
    if (document.documentElement.scrollWidth > vw + 1) out.push(`document ${document.documentElement.scrollWidth} > ${vw}`);
    for (const e of document.querySelectorAll('.sheet *, .modal *, .modal, .panel *')) {
      if (inAllowed(e) || e.closest('svg')) continue;
      const cs = getComputedStyle(e);
      if (/(auto|scroll|hidden)/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth >= 40 && !/ellipsis/.test(cs.textOverflow)) out.push(`scroller ${e.tagName}.${String(e.className).slice(0, 40)} ${e.scrollWidth}>${e.clientWidth}`);
      const r = e.getBoundingClientRect();
      if (r.width > 0 && r.right > vw + 1 && cs.position !== 'fixed') out.push(`past the screen ${e.tagName}.${String(e.className).slice(0, 40)} right ${Math.round(r.right)}`);
    }
    return [...new Set(out)].slice(0, 6);
  }, ALLOWED);
  checked++;
  if (bad.length) {
    errors.push(`${where}: ${bad.join(' | ')}`);
    await page.screenshot({ path: `${out}/hscroll-${checked}.png` });
  }
}
const openAll = () => page.$$eval('.sheet details, .modal details', (ds) => ds.forEach((d) => (d.open = true)));
const closeModals = async () => {
  for (let k = 0; k < 4 && (await page.$('.modal')); k++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
};
const sheet = async () => {
  if (!(await page.$('.sheet .tabs [role="tab"]'))) {
    await closeModals();
    await page.click('.country-strip .cs-open');
    await page.waitForSelector('.sheet .tabs [role="tab"]', { timeout: 10000 });
  }
};
const tab = async (label) => {
  await closeModals();
  await sheet();
  await page.click(`.sheet .tabs [role="tab"][aria-label^="${label}"]`);
  await page.waitForTimeout(200);
};
// a page and each of its sub-tab sets (kit SubTabs and the politics tabs)
async function sweep(where) {
  await openAll();
  await check(where);
  for (const set of ['.k-subtabs', '.pol-tabs']) {
    const n = (await page.$$(`.sheet ${set} button`)).length;
    for (let i = 0; i < n; i++) {
      const b = (await page.$$(`.sheet ${set} button`))[i];
      if (!b) break;
      const label = ((await b.textContent()) ?? '').trim();
      await b.click().catch(() => {});
      await openAll();
      await check(`${where} › ${label}`);
    }
  }
}

try {
await page.goto(base + '?svg');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.selectOption('.state-pick select', 'ESP');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.country-strip', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await sheet();

const tabs = await page.$$eval('.sheet .tabs [role="tab"]', (xs) => xs.map((x) => x.getAttribute('aria-label') || x.textContent));
for (const t of tabs) {
  await sheet();
  await page.click(`.sheet .tabs [role="tab"][aria-label="${t}"]`).catch(() => page.click(`.sheet .tabs [role="tab"]:has-text("${t}")`));
  await sweep(`Espanha › ${t}`);
}

// the modals of the Administração tab (spec 0.10.0 adm-1)
for (let i = 0; i < 4; i++) {
  if (!(await page.$('.cabinet .cab-card'))) await tab('Administração');
  await page.click(`.cabinet .cab-card >> nth=${i}`);
  await page.waitForSelector('.modal');
  await openAll();
  await check(`ficha do ministro ${i + 1}`);
  // 0.9.1: the modal is on top of everything (not under the country strip) and its end can be scrolled into view
  const top = await page.evaluate(() => {
    const b = document.querySelector('.modal-body');
    b.scrollTop = b.scrollHeight;
    const at = (y) => document.elementFromPoint(innerWidth / 2, y)?.closest('.modal') != null;
    return { head: at(30), foot: at(innerHeight - 12) };
  });
  if (!top.head || !top.foot) errors.push(`ficha do ministro ${i + 1}: something covers the modal ${JSON.stringify(top)}`);
  await closeModals();
}
if (!(await page.$('.cabinet'))) await tab('Administração');
await page.click('.cabinet .cab-dirs-row');
await page.waitForSelector('.modal');
await check('diretrizes');
await closeModals();

// the law levels
await tab('Política');
await page.click('.pol-tabs button:has-text("Leis")');
await page.click('.law-name >> nth=0');
await page.click('.modal.law-options button:has-text("detalhe dos níveis")');
await page.waitForSelector('.modal.law-levels');
await openAll();
await check('níveis da lei');
await closeModals();

// spec 0.11.0 ui-pau-1: open a bill from the law levels (the first law whose next step can open), then the Pautas tab
let opened = false;
for (let i = 0; i < 8 && !opened; i++) {
  await tab('Política');
  await page.click('.pol-tabs button:has-text("Leis")');
  const names = await page.$$('.law-name');
  if (!names[i]) break;
  await names[i].click();
  await page.click('.modal.law-options button:has-text("detalhe dos níveis")');
  await page.waitForSelector('.modal.law-levels');
  await openAll();
  const btn = await page.$('.modal.law-levels button:has-text("Abrir pauta")');
  if (btn) {
    // the levels modal opens the law's sheet, with its ways; the first one opens the bill
    await btn.click();
    await page.waitForTimeout(500);
    const way = await page.$('.sheet .opt button:has-text("Abrir pauta")');
    if (way) {
      await way.click();
      await page.waitForTimeout(500);
    }
  }
  await closeModals();
  await tab('Política');
  const pt = await page.$('.pol-tabs button:has-text("Pautas")');
  if (pt) {
    await pt.click();
    opened = !!(await page.$('.bills .bill-block'));
  }
}
if (!opened) errors.push('bills: no law step opened a bill');
await tab('Política');
const pautas = await page.$('.pol-tabs button:has-text("Pautas")');
if (!pautas) errors.push('bills: no Pautas tab');
else {
  await pautas.click();
  await page.waitForSelector('.bills .bill-block', { timeout: 10000 }).catch(() => errors.push('bills: no bill block'));
  await check('Pautas');
  if (process.env.SHOTS) await page.locator('.bills').screenshot({ path: `${out}/shot-pautas.png` }).catch(() => {});
  const tally = await page.$eval('.bill-block .bill-tally', (x) => x.getAttribute('aria-label')).catch(() => '');
  if (!/sim/.test(tally ?? '')) errors.push(`bills: the count is missing (${tally})`);
  const camp = await page.$('.bill-actions button:has-text("Campanha")');
  if (camp && !(await camp.isDisabled())) {
    await camp.click();
    await page.waitForSelector('.modal .bill-camps', { timeout: 10000 });
    await page.waitForSelector('.modal .bill-prev', { timeout: 10000 }).catch(() => errors.push('bills: the campaign preview did not show'));
    await check('campanha da pauta');
    if (process.env.SHOTS) await page.screenshot({ path: `${out}/shot-campanha.png` }).catch(() => {});
    await closeModals();
  } else errors.push('bills: no campaign button');
  if (await page.$('.bill-block .bill-head')) {
    await page.click('.bill-block .bill-head');
    await page.waitForSelector('.modal .bill-voters', { timeout: 10000 });
    await openAll();
    await check('detalhe da pauta');
    if (process.env.SHOTS) await page.screenshot({ path: `${out}/shot-pauta-detalhe.png` }).catch(() => {});
    await closeModals();
  }
}

// spec 0.15.0 cro-1/cro-10: the Crônica in the bottom bar (Administração's place): the list, a new session, the chat
await closeModals();
await page.click('.bottombar [aria-label="Crônica"]');
await page.waitForSelector('.story', { timeout: 10000 }).catch(() => errors.push('crônica: the panel did not open'));
await check('Crônica');
if (await page.$('.story-new')) {
  await page.click('.story-new');
  await page.waitForSelector('.story-composer', { timeout: 10000 }).catch(() => errors.push('crônica: no composer'));
  await page.waitForTimeout(500);
  await check('Crônica · sessão');
  if (process.env.SHOTS) await page.screenshot({ path: `${out}/shot-cronica.png` }).catch(() => {});
}
if (await page.$('.bottombar [aria-label="Administração"]')) errors.push('bar: Administração should have left the bar');

// spec 0.10.0 pib-15 and rnk-5: the GDP line and "Seu lugar" open their modals from the summary
await tab('Visão geral');
if (await page.$('.ov-gdp')) {
  await page.click('.ov-gdp');
  await page.waitForSelector('.modal .gdp-detail', { timeout: 10000 });
  await page.waitForTimeout(300);
  await check('PIB');
  await closeModals();
} else errors.push('summary: no GDP line');
await sheet();
if (await page.$('.ov-place')) {
  await page.click('.ov-place');
  await page.waitForSelector('.modal .place-detail', { timeout: 10000 });
  await page.waitForTimeout(300);
  await check('Seu lugar');
  await closeModals();
} else errors.push('summary: no place line');
// the Rankings from the country strip: the row of categories, the player's place, the first ten, a category change
await closeModals();
await page.click('.cs-stats button[aria-label*="em Poder"]');
await page.waitForSelector('.powers .rank-cats', { timeout: 10000 });
await check('Rankings › Poder');
const firstPower = await page.$eval('.powers .power-row .pr-name', (e) => e.textContent);
await page.click('.rank-cats button:has-text("Marinha")');
await page.waitForTimeout(400);
await check('Rankings › Marinha');
const rk = await page.$$eval('.powers .power-row', (xs) => ({ n: xs.length, mine: xs.some((x) => x.classList.contains('mine')), first: xs[0]?.querySelector('.pr-name')?.textContent }));
if (rk.n < 10) errors.push(`rankings: only ${rk.n} rows`);
if (!rk.mine) errors.push('rankings: the player is not listed');
if (rk.first === firstPower) errors.push('rankings: changing the category did not reorder the list');

// spec 0.10.1 pib-16 and rec-4: Economia › PIB — four numbers, the comparison that changes, a good's modal
await tab('Economia');
await page.click('.sheet .k-subtabs button:has-text("PIB")');
await page.waitForSelector('.sheet .kpis-wrap', { timeout: 10000 }).catch(() => errors.push('PIB: the sub-tab did not open'));
const kpis = await page.$$eval('.sheet .kpis-wrap .big-stat', (xs) => xs.length);
if (kpis !== 4) errors.push(`PIB: ${kpis} numbers on top, 4 expected`);
await check('Economia › PIB');
const cmp = () => page.$$eval('.sheet .gdp-cmp-pick .btn', (xs) => xs.map((x) => x.textContent).join('|'));
const cmp1 = await cmp();
await page.click('.sheet .gdp-cmp button:has-text("Grandes potências")');
await page.waitForTimeout(600);
const cmp2 = await cmp();
if (cmp1 === cmp2) errors.push(`PIB: comparing with the great powers did not change the states (${cmp1})`);
if (process.env.SHOTS) await page.locator('.sheet .gdp-detail').screenshot({ path: `${out}/shot-pib.png` }).catch(() => {});
await page.click('.sheet .gdp-goods .gg-row >> nth=0');
await page.waitForSelector('.modal.good-modal .good-detail', { timeout: 10000 }).catch(() => errors.push('good: the modal did not open'));
await check('Economia › PIB › bem');
if (!(await page.$('.modal.good-modal .good-provs li'))) errors.push("good: none of the player's provinces listed");
if (process.env.SHOTS) await page.locator('.modal.good-modal').screenshot({ path: `${out}/shot-bem.png` }).catch(() => {});
await closeModals();

// spec 0.10.2 pes-1: a tech says what it changes in your country
await tab('Pesquisa');
await page.click('.tech-tree .tt-node.available >> nth=0').catch(() => errors.push('research: no available tech to tap'));
await page.waitForSelector('.tech-card .tech-impact .ov-eyebrow', { timeout: 15000 }).catch(() => errors.push('research: the impact did not show'));
const imp = await page.$$eval('.tech-card .tech-impact .chip, .tech-card .tech-impact .small', (xs) => xs.length).catch(() => 0);
if (!imp) errors.push('research: the impact is empty');
await check('Pesquisa › tecnologia');
if (process.env.SHOTS) await page.locator('.tech-card').screenshot({ path: `${out}/shot-tecnologia.png` }).catch(() => {});

// spec 0.10.0 riv-5: the Rivals view, with the declare picker open
await tab('Diplomacia');
await page.click('.diplo-view button:has-text("Rivais")').catch(() => {});
await page.click('.rivals-head button:has-text("Declarar rival")').catch(() => {});
await page.waitForTimeout(300);
await sweep('Diplomacia › Rivais');

// a foreign state: its page and its diplomacy page with the sub-tabs (the impossible actions unfolded, dip-6)
await tab('Diplomacia');
await page.click('.diplo-view button:has-text("Estados")').catch(() => {});
await page.click('.diplo-filter button:has-text("Todos")').catch(() => {});
await page.click('.diplo-list .diplo-row:has-text("França")');
await page.waitForSelector('.diplo-target');
await page.click('.diplo-others summary').catch(() => {});
await sweep('Diplomacia › França');
await page.click('.diplo-target button:has-text("Ver Estado")');
await page.waitForTimeout(400);
const ftabs = await page.$$eval('.sheet .tabs [role="tab"]', (xs) => xs.map((x) => x.getAttribute('aria-label') || x.textContent));
for (const t of ftabs) {
  await page.click(`.sheet .tabs [role="tab"][aria-label="${t}"]`).catch(() => {});
  await sweep(`França › ${t}`);
}

// the province (Madrid)
const box = await page.evaluate(() => {
  const el = document.getElementById('p-PROV_MADRID');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
if (box) {
  await page.keyboard.press('Escape').catch(() => {});
  await page.evaluate(() => document.getElementById('p-PROV_MADRID')?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await page.waitForSelector('.province', { timeout: 5000 }).then(() => sweep('Província de Madri'), () => errors.push('province: the panel did not open'));
}

// spec 0.10.1 rec-2: the province lists its goods
if (box) {
  await page.click('.province .k-subtabs button:has-text("Resumo")').catch(() => {});
  await page.waitForTimeout(300);
  if (!(await page.$('.province .prov-goods .prov-good'))) errors.push('province: no goods listed');
}
if (process.env.SHOTS && box) await page.locator('.province .prov-goods').screenshot({ path: `${out}/shot-recursos.png` }).catch(() => {});

// spec 0.10.1 map-2/map-3: the culture and diplomacy maps answer a tap (Madrid, then Paris)
const fills = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('path[id^="p-PROV_"]')].map((e) => [e.id, e.getAttribute('fill')])));
const changed = (a, b) => Object.keys(a).filter((k) => a[k] !== b[k]).length;
const tap = async (pid) => {
  await page.evaluate((pid) => document.getElementById(pid)?.dispatchEvent(new MouseEvent('click', { bubbles: true })), pid);
  await page.waitForTimeout(700);
};
await closeModals();
for (const [key, name] of [['2', 'Cultura'], ['6', 'Diplomacia']]) {
  await page.keyboard.press(key);
  await tap('p-PROV_MADRID');
  const a = await fills();
  await tap('p-PROV_PARIS');
  const b = await fills();
  const n = changed(a, b);
  if (n < 5) errors.push(`map ${name}: tapping Paris after Madrid changed ${n} provinces`);
  if (name === 'Diplomacia' && !/Fran/.test((await page.$eval('.legend-focus', (e) => e.textContent).catch(() => '')) ?? '')) errors.push('map Diplomacia: the legend does not say whose map it is');
  if (process.env.SHOTS) await page.screenshot({ path: `${out}/shot-mapa-${name}.png` });
}
// spec 0.10.2 map-5: a minority shows, lighter — Basque is 60% in Bilbao, 30% in Navarre, absent in Madrid
await page.keyboard.press('2');
await tap('p-PROV_BILBAO');
const mf = await fills();
const [bil, nav, mad] = [mf['p-PROV_BILBAO'], mf['p-PROV_NAVARRE'], mf['p-PROV_MADRID']];
if (!bil || nav === mad || nav === bil) errors.push(`map Cultura: the Basque minority of Navarre does not show (${bil} / ${nav} / ${mad})`);
const pick = await page.$('.legend-pick button:not(.on)');
if (!pick) errors.push('map Cultura: no culture to pick in the legend');
else {
  await pick.click();
  await page.waitForTimeout(500);
  if ((await fills())['p-PROV_MADRID'] === mad) errors.push('map Cultura: picking another culture in the legend did not recolour');
}
if (process.env.SHOTS) await page.screenshot({ path: `${out}/shot-mapa-minoria.png` });
await page.keyboard.press('1');

// the war page: declare on Portugal, a month, then each sub-tab
await tab('Diplomacia');
await page.click('.diplo-view button:has-text("Estados")').catch(() => {});
await page.click('.diplo-filter button:has-text("Todos")').catch(() => {});
await page.click('.diplo-list .diplo-row:has-text("Portugal")');
await page.click('.diplo-target .k-subtabs button:has-text("Guerra")');
await page.click('.declare-war .btn.danger');
await page.click('.declare-war .btn.danger:has-text("Confirmar")');
await page.waitForTimeout(500);
await closeModals();
for (let k = 0; k < 6 && (await page.$('.modal.event')); k++) await page.click('.modal.event .choice >> nth=0').catch(() => {});
await page.click('.bb-turn').catch(() => {});
await page.waitForTimeout(2500);
for (let k = 0; k < 6 && (await page.$('.modal.event')); k++) await page.click('.modal.event .choice >> nth=0').catch(() => {});
await closeModals();
await tab('Militar');
await page.click('.war-row >> nth=0');
await page.waitForSelector('.war-card');
await sweep('Guerra com Portugal');
// spec 0.18.0 ui-1..ui-5: the six sub-tabs, Conduta inside Plano, the peace per enemy with its modal and the envoy
const wt = await page.textContent('.war-card .k-subtabs');
for (const t of ['Teatros', 'Mares', 'Plano', 'Comissão', 'Paz', 'Lados']) if (!wt?.includes(t)) errors.push(`war: no ${t} sub-tab`);
await page.click('.war-card .k-subtabs button:has-text("Teatros")');
await page.waitForTimeout(300);
if (!(await page.$('.war-card .vk-donut'))) errors.push('war: Teatros without the army donut');
if (process.env.SHOTS) await page.screenshot({ path: `${out}/shot-teatros.png` });
await page.click('.war-card .k-subtabs button:has-text("Mares")');
await page.waitForTimeout(300);
if (process.env.SHOTS) await page.screenshot({ path: `${out}/shot-mares.png` });
await page.click('.war-card .k-subtabs button:has-text("Plano")');
await page.waitForTimeout(300);
await openAll();
if (!(await page.$('.war-card .conduct'))) errors.push('war: Conduta did not render inside Plano');
await check('Plano › Conduta');
if (process.env.SHOTS) await page.screenshot({ path: `${out}/shot-plano.png` });
await page.click('.war-card .k-subtabs button:has-text("Paz")');
await page.waitForTimeout(300);
if (!(await page.$('.wp-foe'))) errors.push('peace: no enemy to negotiate with');
if (process.env.SHOTS) await page.screenshot({ path: `${out}/shot-paz.png` });
await page.click('.war-card button:has-text("Adicionar termo")').catch(() => errors.push('peace: no Adicionar termo'));
await page.waitForSelector('.modal .wp-pick', { timeout: 5000 }).catch(() => errors.push('peace: the add-term modal has no terms'));
await check('Paz › adicionar termo');
await page.click('.modal .wp-pick:not([disabled]) >> nth=0').catch(() => {});
await page.waitForTimeout(300);
// gue-7: the envoy's audience opens from the footer, with the draft card
await page.click('.k-sticky-foot button:has-text("Falar com o enviado")').catch(() => errors.push('peace: no envoy button'));
await page.waitForSelector('.talks .draft-card', { timeout: 5000 }).catch(() => errors.push('peace audience: no draft card'));
await check('Paz › audiência');
if (process.env.SHOTS) await page.locator('.talks').screenshot({ path: `${out}/shot-audiencia-paz.png` }).catch(() => {});
await closeModals();
// col-7: Spain's colonial holdings on the Colonies tab
await tab('Colônias');
await page.waitForTimeout(300);
if (!(await page.$('.col-hold'))) errors.push('colonies: no colonial holding listed for Spain');
await check('Colônias › posses');
if (process.env.SHOTS) await page.locator('.col-hold >> nth=0').screenshot({ path: `${out}/shot-colonias.png` }).catch(() => {});

} catch (e) {
  errors.push(`aborted: ${String(e.message).split('\n')[0]}`);
  await page.screenshot({ path: `${out}/hscroll-abort.png` });
}
console.log(JSON.stringify({ checked, errors }, null, 1));
await browser.close();
if (errors.length) process.exit(1);
