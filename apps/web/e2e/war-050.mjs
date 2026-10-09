// Spec 0.5.0 § 1 (war and peace) on a phone: the ultimatum, the peace letter and the table (offer and demand), fronts
// with their real share, exhaustion and mobilization, the rebels' table, the demand boxes, the forecast's cost and the
// intervention in someone else's war. Builds its save with e2e/war-050-save.ts (or takes one as the 2nd argument).
// Usage: BASE_URL=… node e2e/war-050.mjs [outDir] [save.json]
import { chromium, devices } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8791/';
mkdirSync(out, { recursive: true });
const webDir = fileURLToPath(new URL('..', import.meta.url));
let save = process.argv[3];
if (!save) {
  save = `${out}/war-050-save.json`;
  execFileSync('npx', ['tsx', 'e2e/war-050-save.ts', save], { cwd: webDir, stdio: 'inherit' });
}
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
const errors = [];
const r = {};
page.on('pageerror', (e) => errors.push(e.message));
const text = async (sel) => ((await page.textContent(sel)) ?? '').replace(/\s+/g, ' ').trim();
const expect = (name, cond, detail = '') => {
  r[name] = !!cond;
  if (!cond) errors.push(`${name}${detail ? `: ${detail}` : ''}`);
};
const overflow = async (where) => {
  const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
  if (w.doc > w.vw) errors.push(`horizontal overflow at ${where} ${JSON.stringify(w)}`);
};
const shot = async (name, sel) => {
  if (sel) await page.$eval(sel, (e) => e.scrollIntoView({ block: 'start' })).catch(() => {});
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/${name}.png` });
  await overflow(name);
};
const closeSheets = async () => {
  for (let i = 0; i < 3 && (await page.$('.sheet-x')); i++) await page.click('.sheet-x').catch(() => {});
};

await page.goto(base + '?svg');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.setInputFiles('.start-sheet input[type=file]', save);
await page.waitForSelector('.country-strip', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');

// war-6: the ultimatum arrives as an event
await page.waitForSelector('.modal.event', { timeout: 4000 }).catch(() => {});
// a loaded game does not pop pending events by itself: open it from its alert
if (!(await page.$('.modal.event'))) {
  await page.click('.sbar-item[data-item="alerts"]').catch(() => {});
  await page.click('.alert.event .link', { timeout: 5000 }).catch(() => {});
  await page.waitForSelector('.modal.event', { timeout: 4000 }).catch(() => {});
}
const ev = (await page.$('.modal.event')) ? await text('.modal.event') : '';
expect('ultimatum event', /exige o fim da guerra/.test(ev) && /se o prazo vencer/.test(ev), ev.slice(0, 200));
await shot('war-ultimato');
if (await page.$('.modal.event')) await page.click('.modal.event button:has-text("Decidir depois")');

// war-7: the peace letter in the alerts
if (!(await page.$('.alerts'))) await page.click('.sbar-item[data-item="alerts"]');
await page.waitForSelector('.alerts', { timeout: 10000 });
const letter = (await page.$('.wf-letter')) ? await text('.wf-letter') : '';
expect('letter with gains, losses and refusal cost', /Abrir na mesa de paz/.test(letter) && /estabilidade −3/.test(letter) && /perde/.test(letter), letter.slice(0, 200));
expect('ultimatum alert', /Ultimato de/.test(await text('.alerts')));
await shot('war-carta', '.wf-letter');

// usr-2: the letter opens the table in "Oferecer"
await page.click('.wf-letter button:has-text("Abrir na mesa de paz")');
await page.waitForSelector('.peace', { timeout: 10000 });
expect('table opens on Oferecer', /Oferecer/.test(await text('.wf-dir button.on')));
await page.click('.peace button:has-text("Perguntar o que ele aceitaria")');
await page.waitForTimeout(400);
const offer = await text('.peace');
expect('offer table', /O que você cede/.test(offer) && /Resposta de/.test(offer) && /capital: não se oferece/.test(offer), offer.slice(0, 200));
await shot('war-mesa-oferecer', '.peace');
await page.click('.wf-dir button:has-text("Exigir")');
await page.waitForTimeout(300);
expect('white peace verdict before the click', /Paz branca: (aceita|recusada)/.test(await text('.peace')));
await shot('war-mesa-exigir', '.peace');

// war-1, war-10, war-11, war-12: the fronts, exhaustion, mobilization
const card = await text('.war-card');
expect('exhaustion by name', /Exaustão de guerra/.test(card) && /Paz por exaustão em/.test(card));
expect('mobilize lever', /Mobilizar o exército/.test(card) && /desmobiliza sozinho na paz/.test(card));
expect('front weight and share', /Peso desta frente/.test(card) && /Recebe \d+% do exército/.test(card), card.slice(0, 300));
expect('postures explained', /O que cada postura faz/.test(card));
expect('ultimatum banner', /Ultimato de/.test(card));
await shot('war-frentes', '.war-card');
await closeSheets();

// war-5: the rebels' table
await page.click('.sbar-item[data-item="alerts"]');
await page.waitForSelector('.alerts', { timeout: 10000 });
await page.click('.alert button:has-text("Revolução")');
await page.waitForSelector('.wf-civil', { timeout: 10000 });
const civil = await text('.war-card');
expect('rebels table', /Negociar com os rebeldes/.test(civil) && /Anistia/.test(civil) && /Só para movimentos separatistas/.test(civil) && /30 meses/.test(civil), civil.slice(0, 300));
await shot('war-civil', '.war-card');
await closeSheets();

// war-3 / war-4: the demand boxes
await page.click('.country-strip .cs-open');
await page.waitForSelector('.sheet', { timeout: 10000 });
await page.click('[role="tab"][aria-label^="Diplomacia"]');
await page.waitForSelector('.plays-box', { timeout: 10000 });
const plays = await text('.plays-box');
expect('own demand thresholds', /você decide no prazo/.test(plays), plays.slice(0, 300));
expect('target can yield later', /Ceder agora/.test(plays) && /Oferecer indenização/.test(plays) && /meio-termo/.test(plays));
await shot('war-exigencias', '.plays-box');

// war-2: the forecast's cost
await page.click('.diplo-filter button:has-text("Todos")');
await page.click('.diplo-list .diplo-row:has-text("Marrocos")');
await page.waitForSelector('.wf-cost', { timeout: 10000 });
const cost = await text('.declare-war');
expect('forecast cost', /Atacar sem aviso/.test(cost) && /Exigir/.test(cost) && /Quanto custa/.test(cost), cost.slice(0, 300));
await shot('war-previsao', '.declare-war');

// war-6: someone else's war, from Austria's military tab
await page.click('.diplo-target button:has-text("Todos os Estados")');
await page.click('.diplo-filter button:has-text("Todos")');
await page.click('.diplo-list .diplo-row:has-text("Império Austríaco")');
await page.click('.diplo-target button:has-text("Ver Estado")');
await page.click('[role="tab"][aria-label^="Militar"]');
await page.waitForSelector('.wf-intervene', { timeout: 10000 });
expect('intervene', /Intervir ao lado de/.test(await text('.wf-intervene')));
await shot('war-intervir', '.wf-intervene');

console.log(JSON.stringify({ ...r, errors }, null, 1));
await browser.close();
process.exit(errors.length ? 1 : 0);
