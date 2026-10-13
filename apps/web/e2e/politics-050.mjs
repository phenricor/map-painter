// Internal politics of spec 0.5.0 § 4 on a phone: Austria's national movements with a way out and the revolt rule,
// the autonomy law opened from the card, legitimacy with its target, the regime tab with its checks, the court's
// moves; France's chamber with official candidates and the preferred party, and an audience whose button says how
// much is missing. Usage: BASE_URL=… node e2e/politics-050.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8794/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const r = {};
const need = (label, ok) => {
  r[label] = !!ok;
  if (!ok) errors.push(`missing: ${label}`);
};

async function start(state) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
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
async function wide(page, label) {
  const w = await page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll('.sheet *, .modal *')) {
      if (el.closest('.hscroll') || el.closest('.tabs')) continue;
      const b = el.getBoundingClientRect();
      if (b.width && b.right > window.innerWidth + 1) bad.push(`${el.tagName}.${el.className}`);
    }
    return { doc: document.documentElement.scrollWidth, vw: window.innerWidth, bad: bad.slice(0, 5) };
  });
  if (w.doc > w.vw || w.bad.length) errors.push(`horizontal overflow in ${label}: ${JSON.stringify(w)}`);
}
const text = async (page, sel) => ((await page.textContent(sel).catch(() => '')) ?? '').replace(/\s+/g, ' ');

// ------------------------------------------------------------------ Austria: movements, legitimacy, regime, court
{
  const page = await start('AUS');
  await page.click('[role="tab"][aria-label^="Movimentos"]');
  await page.waitForSelector('.mov-list', { timeout: 10000 });
  const mov = await text(page, '.mov-list');
  need('movement: recognize the culture', mov.includes('Reconhecer a cultura'));
  need('movement: revolt rule', mov.includes('Quando se revolta') && mov.includes('estabilidade abaixo de 10') && mov.includes('Chance por mês'));
  need('movement: no rising during a war', mov.includes('Não se levanta enquanto houver guerra'));
  need('movement: autonomy law as root', mov.includes('Autonomia regional (lei)'));
  need('movement: gauge with the revolt mark', await page.$('.mov-list .vk-gauge .vk-bar i[data-l^="revolta"]'));
  need('movement: parts of the target', mov.includes('concentração regional') || mov.includes('peso no país'));
  await page.$eval('.mov-list > li', (e) => e.scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: `${out}/p050-1-movement.png` });
  await wide(page, 'movements');
  const before = (await page.$$('.p050-way button:has-text("Reconhecer a cultura")')).length;
  await page.click('.p050-way button:has-text("Reconhecer a cultura")');
  await page.waitForTimeout(900);
  const after = (await page.$$('.p050-way button:has-text("Reconhecer a cultura")')).length;
  need('recognizing removes that way out', after === before - 1);
  await page.click('.p050-way button:has-text("Autonomia regional")');
  await page.waitForSelector('.politics .sheet-head h3', { timeout: 10000 });
  need('autonomy opens the law', (await text(page, '.politics .sheet-head h3')).includes('Autonomia regional'));
  await page.screenshot({ path: `${out}/p050-2-autonomy-law.png` });
  await page.click('.pol-tabs button:has-text("Governo")');
  await page.waitForSelector('.p050-leg', { timeout: 10000 });
  const leg = await text(page, '.p050-leg');
  need('legitimacy: target and parts', leg.includes('tende a') && leg.includes('alvo') && leg.includes('base'));
  await page.screenshot({ path: `${out}/p050-3-legitimacy.png` });
  await wide(page, 'summary');
  await page.click('.pol-tabs button:has-text("Governo")');
  await page.click('.pol-regime summary');
  await page.waitForSelector('.p050-regime', { timeout: 10000 });
  const reg = await text(page, '.politics .pol-body');
  need('regime: proclaim the republic with checks', reg.includes('Proclamar a república') && (await page.$$('.p050-regime .vk-req')).length >= 3);
  need('regime: blocked button says why', reg.includes('Falta:'));
  need('regime: ideology at court with "tende a"', reg.includes('Ideologia do governo') && reg.includes('legitimidade tende a'));
  await page.screenshot({ path: `${out}/p050-4-regime.png` });
  await page.$eval('.p050-ideo', (e) => e.scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: `${out}/p050-5-ideology.png` });
  await wide(page, 'regime');
  await page.click('.pol-tabs button:has-text("Grupos")');
  await page.screenshot({ path: `${out}/p050-6-groups.png` });
  await wide(page, 'groups');
  await page.click('[role="tab"][aria-label^="Personagens"]');
  await page.waitForSelector('.p050-court', { timeout: 10000 });
  const court = await text(page, '.p050-court');
  need('court: head of government', court.includes('Chefe de governo') && court.includes('Nomear'));
  need('court: heir', court.includes('Herdeiro'));
  need('court: abdicate with gains and losses', court.includes('Abdicar') && court.includes('Abdicar em favor de'));
  await page.screenshot({ path: `${out}/p050-7-court.png` });
  await wide(page, 'court');
  await page.selectOption('.p050-court select[aria-label="Novo chefe de governo"]', { index: 1 });
  await page.click('.p050-court button:has-text("Nomear")');
  await page.waitForTimeout(800);
  r.hog = await text(page, '.p050-court .pol-box:has-text("Chefe de governo") .row.between');
  await page.context().close();
}

// ------------------------------------------------------------------ France: chamber, candidates, preferred, audience
{
  const page = await start('FRA');
  await page.click('[role="tab"][aria-label^="Política interna"]');
  await page.waitForSelector('.politics .pol-tabs', { timeout: 10000 });
  r.tabs = await page.$$eval('.pol-tabs button', (e) => e.map((x) => x.textContent.trim()));
  await page.click('.pol-tabs button:has-text("Partidos")');
  await page.waitForSelector('.pl-party', { timeout: 10000 });
  need('chamber: preferred rule', (await text(page, '.p050-pref')).includes('escolha padrão'));
  need('chamber: official candidates block', await page.$('.p050-back .seg button'));
  await page.click('.p050-back .seg button:nth-child(2)');
  const back = await text(page, '.p050-back');
  need('official candidates: gains and losses', back.includes('ganha') && back.includes('×1,25') && back.includes('perde') && back.includes('legitimidade'));
  await page.$eval('.p050-back', (e) => e.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `${out}/p050-8-candidates.png` });
  await wide(page, 'chamber');
  await page.click('.pol-tabs button:has-text("Governo")');
  await page.click('.pol-regime summary');
  await page.waitForSelector('.p050-regime', { timeout: 10000 });
  need('regime: self-coup', (await text(page, '.politics .pol-body')).includes('Autogolpe'));
  await page.screenshot({ path: `${out}/p050-9-selfcoup.png` });
  await page.click('.pol-tabs button:has-text("Partidos")');
  await page.click('.pl-party >> nth=0');
  await page.waitForSelector('.internal-audience', { timeout: 10000 });
  await page.click('.internal-audience .ia-opts input[type="radio"]');
  await page.waitForTimeout(700);
  const btn = page.locator('.ia-foot .btn.primary');
  r.dealButton = (await btn.textContent())?.trim();
  need('deal: button disabled with how much is missing', (await btn.isDisabled()) && /Faltam \d+ para fechar/.test(r.dealButton ?? ''));
  need('deal: initiative only when it closes', (await text(page, '.internal-audience')).includes('só é gasta quando o acordo fecha'));
  await page.screenshot({ path: `${out}/p050-10-audience.png` });
  await wide(page, 'audience');
  await page.context().close();
}

console.log(JSON.stringify({ r, errors }, null, 1));
await browser.close();
process.exit(errors.length ? 1 : 0);
