// Economy flows on a phone (docs/specs/0.5.0 § 3): the Debt with where the rate comes from and the automatic
// amortization as an option (eco-1/3), taxes and tariff with gains and losses before the click and the tariff going to
// the chamber one level at a time (eco-7), the mode line (eco-12), and in a province what works deliver, what is missing
// in the treasury with the loan shortcut, and works in progress with "Cancelar" (eco-5/6/9).
// Usage: BASE_URL=… node e2e/eco-050.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
const errors = [];
const r = {};
const txt = async (sel) => ((await page.textContent(sel)) ?? '').replace(/\s+/g, ' ').trim();
const overflow = async (where) => {
  const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
  if (w.doc > w.vw) errors.push(`${where}: horizontal overflow ${JSON.stringify(w)}`);
};
const economyTab = async () => {
  await page.click('.country-strip .cs-open');
  await page.waitForSelector('.sheet', { timeout: 10000 });
  await page.click('[role="tab"][aria-label^="Economia"]');
  await page.waitForSelector('.debt-box', { timeout: 10000 });
};
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base + '?svg');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.selectOption('.state-pick select', 'ESP');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.country-strip', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await economyTab();

// eco-1 / eco-3: the Debt
await page.click('.eco-rate summary');
r.rate = await txt('.eco-rate');
if (!/De onde vem a taxa( de|:) [\d,]+%/.test(r.rate) || !/base pela estabilidade/.test(r.rate)) errors.push('debt: no rate breakdown');
r.autoRepay = await txt('.eco-check');
if (!/Amortizar sozinho quando o tesouro passar de 12 meses de receita/.test(r.autoRepay)) errors.push('debt: no autoRepay option');
if (await page.isChecked('.eco-check input')) errors.push('debt: autoRepay should be off by default');
r.borrow = await page.$$eval('.debt-box .debt-opts > li', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ').trim().slice(0, 160)));
if (!r.borrow.some((x) => /fica lá até você usar ou pagar/.test(x))) errors.push('debt: the loan preview does not say it stays');
if (!r.borrow.some((x) => /Comissão de credores/.test(x))) errors.push('debt: no creditor commission option');
await page.$eval('.debt-box', (e) => e.scrollIntoView({ block: 'start' }));
await page.screenshot({ path: `${out}/eco-debt.png` });
await overflow('debt');

// eco-7 / eco-12: taxes, tariff and the mode line
await page.waitForSelector('.eco-tax', { timeout: 10000 });
await page.$eval('.eco-tax', (e) => e.scrollIntoView({ block: 'center' }));
r.tax = await txt('.eco-tax');
if (!/ganha/.test(r.tax) || !/perde/.test(r.tax)) errors.push('taxes: no gain/loss preview');
r.tariffButtons = await page.$$eval('.eco-tax [aria-label="Tarifa"] button', (b) => b.map((x) => ({ t: x.textContent.trim(), on: x.classList.contains('on'), disabled: x.disabled })));
if (!r.tariffButtons.some((b) => /^Propor: /.test(b.t))) errors.push('tariff: no "Propor:" button');
const cur = r.tariffButtons.findIndex((b) => b.on);
if (cur === 0 && !r.tariffButtons[2].disabled) errors.push('tariff: a level two steps away is clickable');
r.mode = await txt('.eco-mode');
if (!/Modo (simples|completo)/.test(r.mode)) errors.push('no economy mode line');
await page.screenshot({ path: `${out}/eco-taxes.png` });
await overflow('taxes');
await page.click('.eco-mode .link');
await page.waitForFunction((m) => document.querySelector('.eco-mode')?.textContent.replace(/\s+/g, ' ').trim() !== m, r.mode, { timeout: 15000 }).catch(() => undefined);
r.modeAfter = await txt('.eco-mode');
if (r.modeAfter === r.mode) errors.push('mode switch did nothing');

// empty the treasury: pay the debt with what there is
const payAll = await page.$('.debt-box .debt-opts .btn:has-text("Pagar o que der"):not([disabled])');
if (payAll) {
  await payAll.click();
  await page.waitForTimeout(800);
}

// eco-5 / eco-6 / eco-9: a province of the player
await page.$eval('.railnet', (e) => e.scrollIntoView({ block: 'center' }));
await page.click('.railnet .rail-outside button.link');
await page.waitForSelector('.eco-pworks', { timeout: 10000 });
r.works = await page.$$eval('.eco-pworks > li', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ').trim().slice(0, 170)));
if (!r.works.some((x) => /Escolas/.test(x) && /(alfabetização \d+% → \d+%|Alfabetização máxima|35%)/.test(x))) errors.push('province: schools do not say what they deliver');
if (!r.works.some((x) => /Fortaleza/.test(x) && /(nível \d → \d|fronteira|máxima)/.test(x))) errors.push('province: fortress does not say what it delivers');
const short = r.works.find((x) => /Faltam \d+ no tesouro/.test(x));
r.short = short;
await page.$eval('.eco-pworks', (e) => e.scrollIntoView({ block: 'start' }));
await page.screenshot({ path: `${out}/eco-province.png` });
await overflow('province');
const loan = await page.$('.eco-pworks .link:has-text("emprestado e investir")');
if (loan) {
  await loan.click();
  await page.waitForSelector('.eco-works .vk-ring', { timeout: 10000 });
} else {
  if (!short) errors.push('province: nothing short of money after paying the debt (no "Faltam X")');
  const inv = await page.$('.eco-pworks .btn:has-text("Investir"):not([disabled])');
  if (inv) {
    await inv.click();
    await page.waitForSelector('.eco-works .vk-ring', { timeout: 10000 });
  }
}
if (await page.$('.eco-works .vk-ring')) {
  await page.click('.eco-works .btn:has-text("Cancelar")');
  r.cancel = await txt('.eco-works');
  if (!/ganha/.test(r.cancel) || !/de volta/.test(r.cancel) || !/perde/.test(r.cancel)) errors.push('cancel: no gain/loss before the click');
  await page.$eval('.eco-works', (e) => e.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `${out}/eco-cancel.png` });
  await page.click('.eco-works .btn:has-text("Cancelar a obra")');
  await page.waitForSelector('.eco-works .vk-ring', { state: 'detached', timeout: 15000 }).catch(() => errors.push('cancel: the works are still listed'));
} else errors.push('province: no works in progress to cancel');
await overflow('province after cancel');

console.log(JSON.stringify({ ...r, errors }, null, 1));
await browser.close();
process.exit(errors.length ? 1 : 0);
