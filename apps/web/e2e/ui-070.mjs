// Spec 0.7.0 on a phone: the overview with its ties as flags, the tabs in order and scrolling only sideways, no text
// selection, the relation's reasons, and the commitments with a state.
// Usage: BASE_URL=… node e2e/ui-070.mjs [outDir]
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
await page.goto(base + '?svg');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.selectOption('.state-pick select', 'ESP');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.country-strip', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.click('.country-strip .cs-open');
await page.waitForSelector('.sheet', { timeout: 10000 });
const text = async (sel) => ((await page.textContent(sel)) ?? '').replace(/\s+/g, ' ').trim();

// tabs: the most used first, a strip that only scrolls sideways
const tabs = await page.$$eval('.sheet [role="tab"]', (xs) => xs.map((x) => x.getAttribute('aria-label') || x.textContent));
// spec 0.8.0 gab-12: the cabinet second (spec 0.10.0 adm-1: Administração)
expect('tab order', /Geral|Visão/.test(tabs[0]) && /Administração/.test(tabs[1]) && /Diplomacia/.test(tabs[2]) && /Economia/.test(tabs[3]) && /Política/.test(tabs[4]) && /Militar/.test(tabs[5]), tabs.join(' | '));
const strip = await page.$eval('.sheet .tabs-wrap .tabs', (e) => ({ sh: e.scrollHeight, ch: e.clientHeight, oy: getComputedStyle(e).overflowY }));
expect('tab strip does not scroll vertically', strip.oy === 'hidden' && strip.sh <= strip.ch + 1, JSON.stringify(strip));
// no selection on a long press
const sel = await page.evaluate(() => getComputedStyle(document.body).userSelect || getComputedStyle(document.body).webkitUserSelect);
expect('no text selection in the game', sel === 'none', sel);

// overview: the treasury in a line, the ties as flags by kind
const ov = await text('.overview');
expect('overview: ties by kind with flags', (await page.$$('.ties .tie')).length > 0 && (await page.$$('.ties .tie-flag')).length > 0 && /Laços/.test(ov), ov.slice(0, 300));
expect('overview: no treaty list', !(await page.$('.overview ul.plain')), '');
await page.screenshot({ path: `${out}/geral.png`, fullPage: false });
await page.$eval('.ties', (e) => e.scrollIntoView({ block: 'start' }));
await page.screenshot({ path: `${out}/lacos.png` });

// diplomacy with a state: why the relation, and the commitments
await page.click('[role="tab"][aria-label^="Diplomacia"]');
await page.click('.diplo-view button:has-text("Estados")').catch(() => {});
await page.click('.diplo-filter button:has-text("Todos")').catch(() => {});
await page.click('.diplo-list .diplo-row:has-text("Portugal")');
// spec 0.8.0 kit-3a: the reasons and the orders are in the Relação sub-tab
await page.click('.diplo-target .k-subtabs button:has-text("Relação")');
await page.waitForSelector('.rel-why', { timeout: 10000 });
await page.click('.rel-why summary');
const why = await text('.rel-why');
expect('relation: the reasons add up', /tende a/.test(why) && /mesma religião|governos/.test(why), why.slice(0, 200));
await page.screenshot({ path: `${out}/relacao.png` });
const ow = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
expect('no horizontal overflow', ow.doc <= ow.vw, JSON.stringify(ow));

// spec 0.7.0 aut-1: a standing order from the state's page, listed in Diplomacia
await page.click('.order-box summary');
await page.click('.order-box button:has-text("Dar a ordem")');
await page.waitForTimeout(500);
expect('order given and shown', /melhorar relações até 50/i.test(await text('.order-box summary')), await text('.order-box summary'));
await page.$eval('.order-box', (e) => e.scrollIntoView({ block: 'center' }));
await page.screenshot({ path: `${out}/ordem.png` });
await page.click('.diplo-target > button.link');
await page.waitForSelector('.orders-box', { timeout: 10000 });
expect('orders listed in Diplomacia', /Portugal/.test(await text('.orders-box')), await text('.orders-box'));
// spec 0.7.0 aut-2: the automatic budget in Economia
await page.click('[role="tab"][aria-label^="Economia"]');
await page.waitForSelector('.auto-eco', { timeout: 10000 });
await page.click('.auto-eco input[type="checkbox"]');
await page.waitForTimeout(400);
expect('automatic budget switch', await page.$eval('.auto-eco input[type="checkbox"]', (e) => e.checked));
await page.$eval('.auto-eco', (e) => e.scrollIntoView({ block: 'center' }));
await page.screenshot({ path: `${out}/orcamento.png` });

console.log(JSON.stringify({ ...r, errors }, null, 1));
await browser.close();
if (errors.length) process.exit(1);
