// Spec 0.6.0 blk-14 on a phone: the blocs screen — the three slots, the empire (ladder, peoples, dominion audience),
// founding a pact and running it, every bloc with the filter, and who comes to a war.
// Usage: BASE_URL=… node e2e/blocs-060.mjs [outDir]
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

async function start(state) {
  const page = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '?svg');
  await page.waitForSelector('.start-sheet', { timeout: 60000 });
  await page.selectOption('.state-pick select', state);
  await page.click('.start-actions .btn.primary');
  await page.waitForSelector('.country-strip', { timeout: 30000 });
  if (await page.$('.tutorial')) await page.click('.tutorial .link');
  await page.click('.country-strip .cs-open');
  await page.waitForSelector('.sheet', { timeout: 10000 });
  await page.click('[role="tab"][aria-label^="Diplomacia"]');
  return page;
}
const text = async (page, sel) => ((await page.textContent(sel)) ?? '').replace(/\s+/g, ' ').trim();
const overflow = async (page, where) => {
  const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
  if (w.doc > w.vw) errors.push(`horizontal overflow at ${where} ${JSON.stringify(w)}`);
};

// ---- Spain: slots, empire, pact
const page = await start('ESP');
await page.click('.diplo-view button:has-text("Blocos")');
await page.waitForSelector('.bk-slots', { timeout: 10000 });
expect('three slots', (await page.$$('.bk-slot')).length === 3);
expect('slots say what is empty', /nenhum pacto/.test(await text(page, '.bk-slots')), await text(page, '.bk-slots'));
expect('one row of tabs only (no sub-tabs in Blocos)', (await page.$$('.blocs [role="tablist"]')).length === 0);
await page.screenshot({ path: `${out}/blocos-seu-lugar.png` });
await overflow(page, 'seu lugar');

await page.click('.bk-slot.go:has-text("Império")');
await page.waitForSelector('.bk-ladder', { timeout: 10000 });
const ladder = await text(page, '.bk-ladder');
expect('ladder with rungs and rights', /domínio/.test(ladder) && /tributo \d+%/.test(ladder), ladder.slice(0, 200));
expect('the Philippines among the peoples', /Filipinas · 19 províncias/.test(await text(page, '.blocs')));
// spec 0.6.1 imp-3: the ways in, the sphere struck out for Spain
const ways = await text(page, '.bk-ways');
expect('ways in: offer, dominion, war, union; sphere struck', /Propor entrada no império/.test(ways) && /só grande potência/.test(ways), ways.slice(0, 300));
await page.$eval('.bk-ways', (e) => e.scrollIntoView({ block: 'center' }));
await page.screenshot({ path: `${out}/blocos-caminhos.png` });
await page.click('.bk-form:has-text("Filipinas") button:has-text("Negociar")');
await page.waitForSelector('.bk-audience .vk-gauge', { timeout: 10000 });
const aud = await text(page, '.bk-audience');
expect('audience shows chance, gains and losses', /chance de aceitarem hoje/.test(aud) && /ganha/.test(aud) && /perde/.test(aud) && /19 províncias/.test(aud), aud.slice(0, 300));
expect('no sphere for Spain', !(await page.$('.bk-audience [role="radio"]:has-text("esfera")')));
await page.$eval('.bk-audience', (e) => e.scrollIntoView({ block: 'center' }));
await page.screenshot({ path: `${out}/blocos-audiencia.png` });
await overflow(page, 'audiência');

await page.click('.bk-crumb button');
await page.click('.bk-slot.go:has-text("Pacto")');
await page.waitForSelector('.bk-ids', { timeout: 10000 });
await page.click('.bk-id:has-text("Ideológico")');
const fnd = await text(page, '.blocs');
expect('found: requirements, identities, names', /grande potência ou prestígio/.test(fnd) && /exige: mesmo regime/.test(fnd), fnd.slice(0, 300));
await page.screenshot({ path: `${out}/blocos-fundar.png` });
await page.fill('input[aria-label="Nome do pacto"]', 'Liga Constitucional');
await page.click('.blocs button:has-text("Fundar Liga Constitucional")');
await page.waitForSelector('.blocs .bloc-box:has-text("Liga Constitucional")', { timeout: 10000 });
const card = await text(page, '.blocs .bloc-box');
expect('pact card: cohesion and its parts, gains, members, invites', /coesão\s*\d+/.test(card) && /prestígio do líder/.test(card) && /legitimidade/.test(card) && /Espanha · líder/.test(card) && /Convidar/.test(card), card.slice(0, 300));
await page.screenshot({ path: `${out}/blocos-pacto.png` });
await page.click('.bk-crumb button');
expect('slot shows the new pact', /Liga Constitucional/.test(await text(page, '.bk-slots')));

await page.click('.bk-filter button:has-text("pactos")');
await page.$eval('.bk-allhead', (e) => e.scrollIntoView({ block: 'start' }));
const pacts = (await page.$$eval('.bk-row', (xs) => xs.map((x) => x.textContent))).join(' | ').replace(/\s+/g, ' ');
expect('all blocs filtered to pacts', /Liga Constitucional/.test(pacts) && /Confederação/.test(pacts) && !/Zollverein/.test(pacts), pacts.slice(0, 300));
await page.screenshot({ path: `${out}/blocos-todos.png` });
await overflow(page, 'todos');

// ---- spec 0.6.4 blk-15: a bloc opens its page; back keeps the filter
await page.click('.bk-row .bk-name:has-text("Confederação Germânica")');
await page.waitForSelector('.bk-page', { timeout: 10000 });
const conf = await text(page, '.bk-page');
expect('bloc page: kind, strength, cohesion, members, how to enter', /confederação · só defesa/.test(conf) && /força · \d+º de \d+ blocos/.test(conf) && /coesão/.test(conf) && /lealdade/.test(conf) && /por convite de/.test(conf), conf.slice(0, 300));
await page.screenshot({ path: `${out}/bloco-pagina.png` });
await overflow(page, 'página do bloco');
await page.click('.bk-crumb button');
expect('back keeps the filter', (await page.textContent('.bk-filter button.on')) === 'pactos');
await page.click('.bk-filter button:has-text("impérios")');
await page.click('.bk-row .bk-name:has-text("Império Britânico")');
await page.waitForSelector('.bk-page', { timeout: 10000 });
const emp = await text(page, '.bk-page');
expect('empire page: subjects by rung, no cohesion', /soberano/.test(emp) && /os súditos, pelo degrau/.test(emp) && !/coesão/.test(emp), emp.slice(0, 300));
await page.screenshot({ path: `${out}/bloco-imperio.png`, fullPage: true });
await overflow(page, 'página do império');
const member = ((await page.textContent('.bk-page .bk-member >> nth=1 >> b')) ?? '').trim();
await page.click('.bk-page .bk-member >> nth=1');
await page.waitForTimeout(800);
const opened = await text(page, '.sheet');
expect('a member opens its state', opened.includes(member) && !(await page.$('.bk-page')), `${member} | ${opened.slice(0, 200)}`);
await page.screenshot({ path: `${out}/bloco-membro.png` });
// back to the blocs screen
await page.click('.country-strip .cs-open');
await page.waitForSelector('.sheet', { timeout: 10000 });
await page.click('[role="tab"][aria-label^="Diplomacia"]');
await page.click('.diplo-view button:has-text("Blocos")');
await page.waitForSelector('.bk-slots', { timeout: 10000 });
await page.click('.bk-row .bk-name:has-text("Liga Constitucional")');
await page.waitForSelector('.bk-page', { timeout: 10000 });
expect('own pact: você and Gerir', /você/.test(await text(page, '.bk-page')) && !!(await page.$('.bk-you button:has-text("Gerir")')));
await page.click('.bk-you button:has-text("Gerir")');
await page.waitForSelector('.blocs .bloc-box:has-text("Liga Constitucional")', { timeout: 10000 });
expect('Gerir opens the management page', !!(await page.$('.blocs button:has-text("Convidar"), .blocs :text("Convidar")')));

// ---- spec 0.6.1 imp-2: Spain proposes to New Granada to enter its empire
await page.click('.bk-crumb button').catch(() => {});
await page.click('.diplo-view button:has-text("Estados")');
await page.click('.diplo-filter button:has-text("Todos")');
await page.click('.diplo-list .diplo-row:has-text("Nova Granada")');
await page.waitForSelector('.bk-subjection', { timeout: 10000 });
const sub = await text(page, '.bk-subjection');
expect('offer: rungs, tribute, reasons with the independence', /Propor entrada no império/.test(sub) && /domínio/.test(sub) && /tributo \d+%/.test(sub) && /independência de vocês há \d+ anos/.test(sub) && /soberania/.test(sub) && /Pedir audiência/.test(sub) && /Só se negocia em audiência/.test(sub), sub.slice(0, 300));
await page.$eval('.bk-subjection', (e) => e.scrollIntoView({ block: 'center' }));
await page.screenshot({ path: `${out}/blocos-propor-imperio.png` });
await overflow(page, 'propor império');

// ---- the United Kingdom: who comes to its war
const gb = await start('GBR');
await gb.click('.diplo-view button:has-text("Estados")');
await gb.click('.diplo-filter button:has-text("Todos")');
await gb.click('.diplo-list .diplo-row:has-text("França")');
await gb.waitForSelector('.bk-call', { timeout: 10000 });
const calls = await text(gb, '.bk-call');
expect('war calls: who comes and why', /Quem vem para a guerra/.test(calls) && /vassalagem/.test(calls) && /vem/.test(calls), calls.slice(0, 300));
await gb.$eval('.bk-call', (e) => e.scrollIntoView({ block: 'center' }));
await gb.screenshot({ path: `${out}/blocos-guerra.png` });

console.log(JSON.stringify({ ...r, errors }, null, 1));
await browser.close();
if (errors.length) process.exit(1);
