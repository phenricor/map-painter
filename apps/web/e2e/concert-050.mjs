// Spec 0.5.0 § 6 on a phone (iPhone 13): the Colonies tab (Britain: mini-map, targets, a colony started and the
// abandon that shows the loss), the union by plebiscite on the Rise tab (Sardinia: conditions per kin state) and
// modernization with its threshold and cost/gain/loss (Ottoman Empire). No horizontal overflow on any screen.
// Usage: BASE_URL=… node e2e/concert-050.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8797/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const r = {};

async function start(state) {
  const page = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
  page.on('pageerror', (e) => errors.push(`${state}: ${e.message}`));
  await page.goto(base + '?svg');
  await page.waitForSelector('.start-sheet', { timeout: 60000 });
  await page.selectOption('.state-pick select', state);
  await page.click('.start-actions .btn.primary');
  await page.waitForSelector('.country-strip', { timeout: 30000 });
  if (await page.$('.tutorial')) await page.click('.tutorial .link');
  await page.click('.country-strip .cs-open');
  await page.waitForSelector('.sheet', { timeout: 10000 });
  return page;
}
async function overflow(page, where) {
  const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
  if (w.doc > w.vw) errors.push(`${where}: horizontal overflow ${JSON.stringify(w)}`);
}
const text = async (page, sel) => ((await page.$(sel)) ? (await page.textContent(sel)).replace(/\s+/g, ' ').trim() : '');

// ---- Colonies (con-10/11)
{
  const page = await start('GBR');
  await page.click('[role="tab"][aria-label^="Colônias"]');
  await page.waitForSelector('.colonies-tab', { timeout: 10000 });
  await page.waitForSelector('.colonies-tab svg.vk-map', { timeout: 15000 }).catch(() => errors.push('colonies: no mini-map'));
  const t = await text(page, '.colonies-tab');
  r.colonies = { tiles: (await page.$$('.colonies-tab .vk-tile')).length, sections: await page.$$eval('.colonies-tab .vk-sec', (els) => els.map((e) => e.textContent.trim())) };
  if (!/Ao alcance da marinha/.test(t)) errors.push('colonies: no targets section');
  if (!/Além do mapa/.test(t)) errors.push('colonies: no beyond-the-map section');
  await page.screenshot({ path: `${out}/colonies-targets.png` });
  await overflow(page, 'colonies');
  const go = await page.$('.colonies-tab .vk-tile:not(.off) .btn:has-text("Colonizar")');
  if (!go) errors.push('colonies: no target open to colonize');
  else {
    await go.click();
    await page.waitForSelector('.colonies-tab .col-going', { timeout: 10000 });
    const g = await text(page, '.colonies-tab .col-going');
    r.colonizing = g.slice(0, 200);
    if (!/de \d+/.test(g) || !/gastos/.test(g)) errors.push('colonies: ring or spent chip missing');
    if (!/perde os \d+ gastos e prestígio −2/.test(g)) errors.push('colonies: abandon loss not shown');
    if (!(await page.$('.colonies-tab .col-going .vk-pips'))) errors.push('colonies: no risk pips');
    await page.click('.colonies-tab .col-going .vk-iconbtn');
    await page.waitForSelector('.colonies-tab .col-confirm', { timeout: 5000 });
    await page.$eval('.colonies-tab .col-going', (e) => e.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: `${out}/colonies-going.png` });
    await overflow(page, 'colonies (going)');
  }
  await page.context().close();
}

// ---- Union by plebiscite (con-7)
{
  const page = await start('SAR');
  await page.click('[role="tab"][aria-label^="Ascensão"]');
  await page.waitForSelector('.rise', { timeout: 10000 });
  const has = await page.$('.kin-union');
  if (!has) errors.push('rise: no plebiscite section');
  else {
    await page.$eval('.kin-union', (e) => e.scrollIntoView({ block: 'start' }));
    const k = await text(page, '.kin-union');
    r.kin = { boxes: (await page.$$('.kin-union .kin-boxes > li')).length, reqs: (await page.$$('.kin-union .vk-req')).length, text: k.slice(0, 260) };
    if (r.kin.reqs === 0) errors.push('rise: no Req rows');
    if (!/a partir de 1848/.test(k)) errors.push('rise: the unifier conditions (1848) are not shown');
    if (!/sentimento nacional/.test(k) || !/relações/.test(k)) errors.push('rise: numeric conditions missing');
    // "pronto" only where every condition holds
    const wrong = await page.$$eval('.kin-union .kin-boxes > li', (els) => els.filter((e) => e.querySelector('.small.pos') && e.querySelector('.vk-req .no')).length);
    if (wrong) errors.push(`rise: ${wrong} kin state(s) marked "pronto" with a condition missing`);
    if (!(await page.$('.kin-union .btn:has-text("Abrir audiência de integração")'))) errors.push('rise: no integration audience button');
    await page.screenshot({ path: `${out}/rise-plebiscite.png` });
    await overflow(page, 'rise');
  }
  await page.context().close();
}

// ---- Modernization (con-8/9)
{
  const page = await start('OTT');
  await page.click('[role="tab"][aria-label^="Pesquisa"]');
  await page.waitForSelector('.modernize', { timeout: 15000 });
  await page.$eval('.modernize', (e) => e.scrollIntoView({ block: 'start' }));
  const m = await text(page, '.modernize');
  r.modernize = m.slice(0, 300);
  if (!(await page.$('.modernize .vk-gauge'))) errors.push('modernize: no gauge');
  if (!/de 30/.test(m)) errors.push('modernize: threshold 30 not shown');
  if (!/Comprar navios e fuzis/.test(m)) errors.push('modernize: "Comprar navios e fuzis" not available below 30');
  if (!/perde.*dívida/.test(m) || !/ganha/.test(m)) errors.push('modernize: cost/gain/loss missing');
  if (!/dobrado/.test(m)) errors.push('modernize: the doubled price is not said');
  await page.screenshot({ path: `${out}/modernize.png` });
  await overflow(page, 'modernize');
  await page.context().close();
}

console.log(JSON.stringify({ ...r, errors }, null, 1));
await browser.close();
process.exit(errors.length ? 1 : 0);
