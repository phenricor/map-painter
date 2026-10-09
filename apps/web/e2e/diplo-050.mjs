// Spec 0.5.0 § 2 (diplomacy and vassals) on a phone: the Blocs view (your place, all blocs), a state's options with
// their cost line and the subsidy amount, the protection asks of a smaller state, and the powers ranking counting
// vassals. Usage: BASE_URL=… node e2e/diplo-050.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8792/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
const errors = [];
const r = {};
page.on('pageerror', (e) => errors.push(e.message));
const text = async (sel) => ((await page.textContent(sel)) ?? '').replace(/\s+/g, ' ').trim();
const expect = (name, ok, detail = '') => {
  r[name] = !!ok;
  if (!ok) errors.push(`${name}: ${detail}`.slice(0, 300));
};
await page.goto(base + '?svg');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.selectOption('.state-pick select', 'ESP');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.country-strip', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.click('.country-strip .cs-open');
await page.waitForSelector('.sheet', { timeout: 10000 });
await page.click('[role="tab"][aria-label^="Diplomacia"]');
// dip-8: the Blocs view
await page.click('.diplo-view button:has-text("Blocos")');
await page.waitForSelector('.blocs', { timeout: 10000 });
expect('your place', (await text('.blocs')).length > 20, await text('.blocs'));
await page.screenshot({ path: `${out}/diplo-blocos-seu-lugar.png` });
await page.$eval('.bk-allhead', (e) => e.scrollIntoView({ block: 'start' }));
const all = await text('.blocs');
expect('all blocs with strength', /Zollverein|Confedera/.test(all) && /esfera/i.test(all), all.slice(0, 200));
await page.screenshot({ path: `${out}/diplo-blocos-todos.png` });
// dip-5 / dip-9: a great power's options as seen by Spain
await page.click('.diplo-view button:has-text("Estados")');
await page.click('.diplo-filter button:has-text("Todos")');
await page.click('.diplo-list .diplo-row:has-text("Reino Unido")');
await page.waitForSelector('.diplo-opts', { timeout: 10000 });
const opts = await text('.diplo-opts');
expect('no bare "ação unilateral"', !/ação unilateral/.test(opts), opts.slice(0, 200));
expect('insult says it gives a casus belli', /casus belli/.test(opts), opts.slice(0, 300));
expect('ask for protection', /Pedir garantia|garantia/.test(opts) && /esfera|proteção/i.test(opts), opts.slice(0, 300));
expect('subsidy amount field', !!(await page.$('input[aria-label="Valor do subsídio"]')));
await page.$eval('.diplo-opts', (e) => e.scrollIntoView());
await page.screenshot({ path: `${out}/diplo-alvo.png` });
// vas-3: the ranking counts vassals
await page.click('.sheet-x').catch(() => {});
await page.click('button:has-text("Mais")');
await page.click('[role="menuitem"]:has-text("Potências")');
await page.waitForSelector('.powers', { timeout: 10000 });
const pw = await text('.powers');
expect('vassals counted in the ranking', /vassalos \+/.test(pw), pw.slice(0, 200));
await page.screenshot({ path: `${out}/diplo-potencias.png` });
const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
if (w.doc > w.vw) errors.push(`horizontal overflow ${JSON.stringify(w)}`);
console.log(JSON.stringify({ ...r, errors }, null, 1));
await browser.close();
process.exit(errors.length ? 1 : 0);
