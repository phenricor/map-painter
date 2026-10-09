// Spec 0.5.0 § 5 on a phone (area E2): the Ambition sheet (the Director in words, switching with confirmation,
// abandoning, the history), the event modal (the default marked, "Por que agora", blocked choices, the "gerado sem
// IA" seal when it applies) and the readable congress (Se aprovada / Se rejeitada, forecast with vetoes, corridors
// that say "aceitaria / recusaria", "Apresentar proposta"). Usage: BASE_URL=… node e2e/events-050.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
const errors = [];
const r = {};
page.on('pageerror', (e) => errors.push(e.message));
const text = async (sel) => ((await page.textContent(sel)) ?? '').replace(/\s+/g, ' ').trim();
const overflow = async (where) => {
  const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
  if (w.doc > w.vw + 1) errors.push(`${where}: horizontal overflow ${JSON.stringify(w)}`);
};
const dismissEvents = async () => {
  // postpone whatever modal is open (late Director answers may open one after a short delay)
  for (let k = 0, quiet = 0; k < 20 && quiet < 3; k++) {
    if (await page.$('.modal.event')) {
      quiet = 0;
      await page.click('.modal.event .btn.ghost:has-text("Decidir depois")', { timeout: 3000 }).catch(() => {});
    } else quiet++;
    await page.waitForTimeout(400);
  }
};
const closeSheet = async () => {
  if (await page.$('.sheet-x')) await page.tap('.sheet-x');
  await page.waitForTimeout(250);
};

await page.goto(base + '?svg');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.selectOption('.state-pick select', 'GBR');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.country-strip', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');

// ---- Ambition (v-ambicao): declare, the Director box, switch with confirmation, abandon, history
await page.tap('.amb-chip');
await page.waitForSelector('.left-sheet .amb-choice', { timeout: 10000 });
await page.tap('.left-sheet .amb-choice >> nth=0');
await page.waitForSelector('.left-sheet .amb-title', { timeout: 10000 });
r.ambition = await text('.left-sheet .amb-title');
r.director = await text('.left-sheet .amb-director');
if (!/O Diretor/i.test(r.director) || !/resistência/.test(r.director) || !/esperado/.test(r.director)) errors.push('Ambition: the Director box is missing its words');
if (!(await page.$('.left-sheet .amb-director .vk-gauge'))) errors.push('Ambition: the budget gauge is missing');
await page.$eval('.left-sheet .amb-director', (e) => e.scrollIntoView({ block: 'center' }));
await page.screenshot({ path: `${out}/e2-01-ambition.png` });
await page.tap('.left-sheet .amb-actions .btn:has-text("Trocar ambição")');
await page.waitForSelector('.left-sheet .amb-confirm', { timeout: 5000 });
r.switchConfirm = await text('.left-sheet .amb-confirm');
if (!/será abandonada/.test(r.switchConfirm)) errors.push('Switch: the confirmation does not say the current one is abandoned');
await page.$eval('.left-sheet .amb-confirm', (e) => e.scrollIntoView({ block: 'center' }));
await page.screenshot({ path: `${out}/e2-02-switch-confirm.png` });
await page.tap('.left-sheet .amb-confirm .btn.primary');
await page.waitForSelector('.left-sheet .ambition.declare', { timeout: 5000 });
r.replacing = (await page.$('.left-sheet .ambition.declare :text("será abandonada")')) !== null;
const choices = await page.$$('.left-sheet .amb-choice');
await choices[Math.min(1, choices.length - 1)].tap();
await page.waitForSelector('.left-sheet .amb-title', { timeout: 10000 });
r.ambitionAfterSwitch = await text('.left-sheet .amb-title');
if (r.ambitionAfterSwitch === r.ambition && choices.length > 1) errors.push('Switch: the screen still shows the old ambition');
r.history = (await page.$('.left-sheet .amb-history')) ? await text('.left-sheet .amb-history') : '';
if (!/abandonada/.test(r.history)) errors.push('History: the abandoned ambition is not listed');
await overflow('ambition');
await page.tap('.left-sheet .amb-actions .link:has-text("Abandonar")');
await page.waitForSelector('.left-sheet .amb-confirm', { timeout: 5000 });
r.abandonConfirm = await text('.left-sheet .amb-confirm');
await page.tap('.left-sheet .amb-confirm .btn.primary');
await page.waitForSelector('.left-sheet .ambition.declare', { timeout: 5000 });
r.reconstruction = (await page.$('.left-sheet .ambition.declare .amb-director')) ? await text('.left-sheet .ambition.declare .amb-director') : '';
if (!/reconstrução/.test(r.reconstruction)) errors.push('Abandon: no reconstruction-mode note');
await page.screenshot({ path: `${out}/e2-03-abandoned.png` });
// declare again so the Director has a plan while the months pass
await page.tap('.left-sheet .amb-choice >> nth=0');
await page.waitForSelector('.left-sheet .amb-title', { timeout: 10000 });
await closeSheet();

// ---- Event modal (v-evento): the default marked, "Por que agora", blocked choices with the reason
r.events = [];
for (let k = 0; k < 14 && r.events.length < 3; k++) {
  if (!(await page.$('.modal.event'))) {
    await page.tap('.bb-turn', { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(900);
  }
  const ev = await page.$('.modal.event');
  if (!ev) continue;
  const n = (await page.$$('.modal.event .choice')).length;
  const e = {
    title: await text('.modal.event h2'),
    choices: n,
    default: (await page.$('.modal.event .c-default')) ? await text('.modal.event .c-default') : null,
    why: (await page.$('.modal.event .ev-why')) ? await text('.modal.event .ev-why') : null,
    noAi: !!(await page.$('.modal.event .ev-noai')),
    blocked: (await page.$('.modal.event .c-blocked')) ? await text('.modal.event .c-blocked') : null,
  };
  r.events.push(e);
  if (n > 1 && e.default !== 'se o prazo vencer, esta é a escolha') errors.push(`Event "${e.title}": the default is not marked`);
  await overflow(`event ${e.title}`);
  await page.screenshot({ path: `${out}/e2-04-event-${r.events.length}.png` });
  await page.tap('.modal.event .choice:not([disabled]) >> nth=0', { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(400);
}
if (!r.events.some((e) => e.choices > 1)) errors.push('No multi-choice event shown in 14 months');

// ---- Congress (v-congresso): Reunir o concerto, then the readable card
await dismissEvents();
await page.tap('.country-strip .cs-open');
await page.waitForSelector('.sheet', { timeout: 10000 });
await page.click('[role="tab"][aria-label^="Diplomacia"]');
await page.waitForSelector('.concert-box .coh-convene', { timeout: 10000 });
await page.click('.coh-convene .btn:has-text("Reunir o concerto")');
await page.waitForSelector('.concert-box .issue-card.open .btn', { timeout: 10000 });
await page.click('.concert-box .issue-card.open .btn >> nth=0');
await page.waitForSelector('.congress .proposals', { timeout: 10000 });
await dismissEvents();
r.congress = {
  stakes: await page.$$eval('.congress .cg-stakes .gl-title', (e) => e.map((x) => x.textContent)),
  forecast: (await page.$('.congress .cg-forecast')) ? await text('.congress .cg-forecast') : '',
};
if (!r.congress.stakes.some((t) => /Se aprovada/.test(t))) errors.push('Congress: no "Se aprovada"');
if (!r.congress.stakes.some((t) => /Se rejeitada|Se nenhuma passar/.test(t))) errors.push('Congress: no "Se rejeitada"');
if (!/Previsão: \d+ a favor × \d+ contra/.test(r.congress.forecast)) errors.push('Congress: no forecast from round 1');
await page.screenshot({ path: `${out}/e2-05-congress.png` });
await page.click('.congress .cg-lobby summary >> nth=0');
await page.waitForSelector('.congress .cg-lobby-row', { timeout: 5000 });
r.congress.lobby = await page.$$eval('.congress .cg-lobby[open] .cg-lobby-row', (e) => e.slice(0, 6).map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
if (!r.congress.lobby.some((t) => /aceitaria|recusaria|Não muda|já vota|empenhado|parte julgada|autor/.test(t) || !/pedir/.test(t))) errors.push('Corridors: no "aceitaria/recusaria" before the click');
const refusedEnabled = await page.$$eval('.congress .cg-offer', (e) => e.filter((x) => /recusaria/.test(x.textContent) && !x.querySelector('button')?.disabled).length);
if (refusedEnabled) errors.push('Corridors: an offer marked "recusaria" can be clicked');
await page.$eval('.congress .cg-lobby[open]', (e) => e.scrollIntoView({ block: 'start' }));
await page.screenshot({ path: `${out}/e2-06-corridors.png` });
await overflow('congress corridors');
await page.click('.congress .cg-propose .btn');
await page.waitForSelector('.congress .cg-templates', { timeout: 5000 });
r.congress.templates = await page.$$eval('.congress .cg-templates .choice', (e) => e.map((x) => `${x.disabled ? '(bloq) ' : ''}${x.textContent.replace(/\s+/g, ' ').trim()}`));
if (!r.congress.templates.some((t) => /bloq/.test(t))) errors.push('Templates: no blocked template with its reason');
await page.$eval('.congress .cg-templates', (e) => e.scrollIntoView({ block: 'center' }));
await page.screenshot({ path: `${out}/e2-07-templates.png` });
const usable = await page.$('.congress .cg-templates .choice:not([disabled])');
if (usable) {
  await usable.click();
  await page.waitForTimeout(500);
  r.congress.afterPropose = await page.$$eval('.congress .proposals > li', (e) => e.map((x) => x.querySelector('p')?.textContent?.replace(/\s+/g, ' ').trim()));
  if (!r.congress.afterPropose.some((t) => /\(você\)/.test(t ?? ''))) errors.push('Templates: the proposal did not reach the table');
  r.congress.ifNone = (await page.$('.congress > .cg-stakes')) ? await text('.congress > .cg-stakes') : '';
  await page.screenshot({ path: `${out}/e2-08-proposed.png` });
}
await overflow('congress');
console.log(JSON.stringify({ ...r, errors }, null, 1));
await browser.close();
process.exit(errors.length ? 1 : 0);
