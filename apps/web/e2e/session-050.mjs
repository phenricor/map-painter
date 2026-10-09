// Spec 0.5.0 § 7 on a phone (iPhone 13): the start screen's ambition, touch tutorial, the new bottom bar, alerts in
// their own sheet, Buscar Estado and "Voltar", month-long audiences (leave, resume, reload, end of month), the
// advances and where they stop, AI reconnect, saves (failure notice, three autosaves, "Recarregar o último",
// "Voltar ao menu?"), the 1914 screen and the exile.
// Server: MP_FAKE_LLM=1. Usage: BASE_URL=… node e2e/session-050.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8798/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errors = [];
const r = {};
const fail = (m) => errors.push(m);
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
const text = async (sel) => ((await page.textContent(sel).catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
const overflow = async (where) => {
  const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
  if (w.doc > w.vw) fail(`horizontal overflow at ${where}: ${JSON.stringify(w)}`);
};
const date = () => text('.tb-date');
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const monthsOf = (d) => {
  const m = /(\S+) de (\d{4})/.exec(d);
  return m ? Number(m[2]) * 12 + MONTHS.indexOf(m[1]) : NaN;
};
async function resolveEvents() {
  for (let k = 0; k < 8 && (await page.$('.modal.event')); k++) {
    await page.click('.modal.event .choice >> nth=0', { timeout: 4000 }).catch(() => undefined);
    await page.waitForTimeout(300);
  }
}
async function closeSheets() {
  for (let k = 0; k < 4 && (await page.$('.sheet .sheet-x')); k++) await page.click('.sheet .sheet-x').catch(() => undefined);
}
/** waits until no advance is running (the ▶ is back) */
async function idle(timeout = 90000) {
  await page.waitForFunction(() => !document.querySelector('.bb-play.working'), null, { timeout });
  await page.waitForTimeout(300);
}
async function tapPlay() {
  await page.click('.bb-play');
  await page.waitForTimeout(300);
  await idle();
}
async function hold(label) {
  const b = await page.$('.bb-play');
  const box = await b.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // until the menu shows (a busy main thread can delay the long-press timer)
  await page.waitForSelector('.adv-pop', { timeout: 3000 }).catch(() => undefined);
  await page.mouse.up();
  await page.waitForSelector('.adv-pop', { timeout: 8000 }).catch(async (e) => {
    await shot('fail-hold');
    throw e;
  });
  await shot('20-hold');
  await page.click(`.adv-pop button:has-text("${label}")`);
  await page.waitForTimeout(300);
  await idle();
}
const api = (path, init) => fetch(new URL(path, base), init).then((x) => x.json());

// ---------------------------------------------------------------- start: ambition on the start screen (ui-11)
await page.goto(base + '?svg');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.selectOption('.state-pick select', 'ESP');
await page.waitForSelector('.start-amb .amb-choice');
const ambTitle = (await text('.start-amb .amb-choice >> nth=0 >> .amb-choice-title')).replace(' ✓', '');
await page.click('.start-amb .amb-choice >> nth=0');
await page.$eval('.start-amb', (e) => e.scrollIntoView({ block: 'center' }));
await shot('01-start-ambition');
if (!(await page.$('.start-amb .amb-choice.on'))) fail('ambition choice not marked');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.country-strip', { timeout: 60000 });

// ---------------------------------------------------------------- touch tutorial (ui-11)
if (await page.$('.tutorial')) {
  const cards = [];
  for (let i = 0; i < 5; i++) {
    cards.push(await text('.tutorial'));
    if (i === 2) await shot('02-tutorial-3');
    await page.click('.tutorial .btn.primary');
  }
  r.tutorial = cards.map((c) => c.slice(0, 60));
  if (cards.some((c) => /espaço|enter\b|\besc\b|clique|mouse|teclado|botão direito/i.test(c))) fail('touch tutorial mentions keyboard or mouse');
  if (!cards.some((c) => /Segure/.test(c))) fail('tutorial does not teach holding ▶');
} else fail('no tutorial on a fresh browser');

// ambition active at turn 0, chip without a count (ui-alertas 1, ui-11 2)
r.chip = await text('.amb-chip');
if (!r.chip.includes(ambTitle)) fail(`ambition from the start screen not active: chip "${r.chip}" vs "${ambTitle}"`);
if (await page.$('.amb-chip .count')) fail('ambition chip still shows a count');
r.date0 = await date();

// ---------------------------------------------------------------- the bar (ui-barra)
const playBox = async () => {
  const b = await (await page.$('.bb-play')).boundingBox();
  return { x: Math.round(b.x), w: Math.round(b.width) };
};
const vw = page.viewportSize().width;
r.play = await playBox();
if (r.play.x + r.play.w < vw - 12 || r.play.w < vw / 5 - 16 || r.play.w > vw / 5 + 4) fail(`advance button not the right fifth: ${JSON.stringify(r.play)}`);
r.items = await page.$$eval('.sbar-scroll .sbar-item', (bs) => bs.map((b) => b.getAttribute('data-item')));
if (r.items[0] !== 'alerts' || r.items[1] !== 'advisor') fail(`bar does not start with Alertas, Conselheiro: ${r.items}`);
if (r.items.slice(-3).join() !== 'diplomacy,diary,more') fail(`bar does not end with Diplomacia, Diário, Mais: ${r.items}`);
if ((await text('.bb-play')).includes('Diário') || !(await page.$('.sbar-scroll [data-item="diary"]'))) fail('Diário in the fixed part');
await shot('03-map-bar');
await overflow('map');

// ---------------------------------------------------------------- alerts sheet (ui-alertas 2)
await page.click('[data-item="alerts"]');
await page.waitForSelector('.alerts-sheet');
r.alertGroups = await page.$$eval('.alerts-sheet .mini-h', (hs) => hs.map((h) => h.textContent));
if (r.alertGroups.join() !== 'Decidir,Guerra,Avisos') fail(`alert groups: ${r.alertGroups}`);
await shot('04-alerts');
const dismiss = await page.$('.alerts-sheet .alert-dismiss');
if (dismiss) {
  const n0 = (await page.$$('.alerts-sheet .alert')).length;
  await dismiss.click();
  await page.waitForTimeout(300);
  if ((await page.$$('.alerts-sheet .alert')).length !== n0 - 1) fail('dismissing a notice did not remove it');
}
await closeSheets();

// ---------------------------------------------------------------- Voltar à Ambição (ui-12 1)
await page.click('.amb-chip');
await page.waitForSelector('.left-sheet');
const antag = await page.$('.left-sheet .antag');
if (antag) await antag.click();
else await page.click('.left-sheet button:has-text("Falar com o Conselheiro")');
await page.waitForSelector('.back-link');
r.back = await text('.back-link');
await shot('05-back-to-ambition');
if (!/Voltar à Ambição/.test(r.back)) fail(`back link: ${r.back}`);
await page.click('.back-link');
await page.waitForSelector('.left-sheet', { timeout: 5000 }).catch(() => fail('Voltar did not reopen the Ambition'));
await closeSheets();

// ---------------------------------------------------------------- Mais: search Marrocos (ui-12 2), advance notes (ui-5)
await page.click('[data-item="more"]');
await page.waitForSelector('.more-sheet');
r.more = await text('.more-menu');
if (!/Para em evento com escolha, guerra contra você, morte do governante e proposta nova/.test(r.more)) fail('Mais does not say where 12 meses stops');
if (!/Eventos que você adiou não contam/.test(r.more)) fail('Mais does not say postponed events do not stop');
await shot('06-more');
await page.fill('.more-sheet .ss-field input', 'Marrocos');
await page.waitForSelector('.ss-hits button');
await page.keyboard.press('Enter');
await page.waitForSelector('.sheet.kind-state', { timeout: 10000 });
r.search = await text('.sheet.kind-state h2');
if (!/Marrocos/.test(r.search)) fail(`search opened ${r.search}`);
await shot('07-search-marrocos');

// ---------------------------------------------------------------- audience with Morocco: leave and resume (ui-audiencias 1)
await page.click('.panel-foot button:has-text("Audiência")');
await page.waitForSelector('.audience');
await page.waitForTimeout(800);
await shot('08a-audience-open');
if (!(await page.$('.aud-chat textarea'))) console.log('audience:', await text('.audience'));
await page.fill('.aud-chat textarea', 'Tânger fica em paz se Madri e o sultão se entenderem sobre o comércio.');
await page.click('.aud-chat button:has-text("Enviar")');
await page.waitForSelector('.msg.them:not(.quiet)', { timeout: 30000 });
const said = await page.$$eval('.aud-chat .msg', (ms) => ms.map((m) => m.textContent));
r.audience = said.length;
await page.click('summary:has-text("Consultar")').catch(async () => {
  await page.click('.aud-summary');
  await page.click('summary:has-text("Consultar")');
});
await page.waitForSelector('.consult-body .kv');
r.consult = await text('.consult-body');
if (!/Relações/.test(r.consult) || !/Forças/.test(r.consult) || !/Tratados/.test(r.consult) || !/O que ele quer/.test(r.consult) || !/Chance/.test(r.consult)) fail(`Consultar incomplete: ${r.consult}`);
await shot('08-audience-consult');
await page.click('.aud-leave');
await page.waitForSelector('.audience', { state: 'detached' });
await closeSheets();
if (!(await page.$('[data-item="audiences"]'))) fail('no Audiências item in the bar with an open audience');
await page.click('[data-item="audiences"]');
await page.waitForSelector('.audiences-list');
r.audList = await text('.audiences-list');
await shot('09-audiences-month');
if (!/Audiências de janeiro/.test(r.audList) || !/aguarda sua réplica/.test(r.audList)) fail(`audiences list: ${r.audList}`);
await page.click('.audiences-list button:has-text("Retomar")');
await page.waitForSelector('.audience');
const again = await page.$$eval('.aud-chat .msg', (ms) => ms.map((m) => m.textContent));
if (again.join('|') !== said.join('|')) fail(`resumed audience lost messages: ${again.length} vs ${said.length}`);
await page.click('.aud-leave');

// ---------------------------------------------------------------- save, "Voltar ao menu?" and reload with the AI down (ui-10, ui-9, ui-audiencias 2)
await page.click('[data-item="more"]');
await page.click('.more-menu button:has-text("Salvar")');
await page.waitForTimeout(1500);
await page.click('.more-menu button:has-text("Voltar ao menu")');
await page.waitForSelector('.exit-confirm');
r.exit = await text('.exit-confirm');
await shot('10-exit-confirm');
if (!/Nada se perde/.test(r.exit)) fail('exit confirmation text');
await page.route('**/api/health', (route) => route.abort());
await page.click('.exit-confirm .btn.primary');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.waitForSelector('.saved-games .btn.primary', { timeout: 20000 });
await page.click('.saved-games .btn.primary');
await page.waitForSelector('.country-strip', { timeout: 60000 });
await page.waitForSelector('.reconnect-chip', { timeout: 15000 }).catch(() => fail('no "Reconectar" with the AI down'));
await shot('11-ai-offline');
await page.unroute('**/api/health');
await page.click('.reconnect-chip');
await page.waitForSelector('.reconnect-chip', { state: 'detached', timeout: 15000 }).catch(() => fail('"Reconectar" did not bring the AI back'));
r.reconnected = !(await page.$('.reconnect-chip'));
await page.click('[data-item="audiences"]');
await page.waitForSelector('.audiences-list');
if (!/aguarda/.test(await text('.audiences-list'))) fail('audience lost after reloading the save');
await page.click('.audiences-list button:has-text("Retomar")');
await page.waitForSelector('.audience');
const reloaded = await page.$$eval('.aud-chat .msg', (ms) => ms.map((m) => m.textContent));
if (reloaded.join('|') !== said.join('|')) fail(`audience after reload: ${reloaded.length} vs ${said.length} messages`);
await page.click('.aud-leave');
await closeSheets();

// ---------------------------------------------------------------- end of turn with an open audience (ui-audiencias 3)
await resolveEvents();
await page.click('.bb-play');
await page.waitForSelector('.end-confirm', { timeout: 10000 }).catch(() => fail('no confirmation with an open audience'));
r.confirm = await text('.end-confirm');
await shot('12-end-confirm');
await page.click('.end-confirm .btn.primary');
await page.waitForTimeout(400);
await idle();
r.date1 = await date();
if (monthsOf(r.date1) !== monthsOf(r.date0) + 1) fail(`end of turn went ${r.date0} → ${r.date1}`);
await resolveEvents();
if (await page.$('[data-item="audiences"]')) fail('the ended audience is still open in the bar');
await page.click('[data-item="diary"]');
await page.click('.diary [role="tab"]:has-text("Audiências")');
await page.waitForSelector('.aud-past');
r.diary = await text('.aud-diary');
await page.click('.aud-past .link');
await shot('13-diary-audiences');
if (!/terminou sem acordo/.test(r.diary)) fail(`diary audiences: ${r.diary}`);
await page.click('.diary .x');

// ---------------------------------------------------------------- autosave failure notice (ui-10 2)
const hide = () =>
  page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  });
await page.route('**/api/saves', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
await page.evaluate(() => {
  window.__setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function () {
    throw new DOMException('QuotaExceededError', 'QuotaExceededError');
  };
});
await hide();
await page.waitForSelector('.toast.bad:has-text("Não foi possível salvar")', { timeout: 15000 }).catch(() => fail('no notice when the autosave fails'));
await shot('14-save-failed');
await page.click('[data-item="more"]');
await page.waitForSelector('.save-line .box.warn', { timeout: 5000 }).catch(() => fail('Mais does not show the failed save'));
await closeSheets();
await page.unroute('**/api/saves');
await page.evaluate(() => (Storage.prototype.setItem = window.__setItem));

// ---------------------------------------------------------------- three rotating autosaves and "Recarregar o último" (ui-10 1)
for (let i = 0; i < 3; i++) {
  await resolveEvents();
  await tapPlay();
  await resolveEvents();
  await hide();
  await page.waitForTimeout(2500);
}
const saves = await api('/api/saves');
const mine = saves.filter((s) => s.stateName === 'Espanha' && s.kind === 'auto');
r.autosaves = mine.map((s) => s.date);
if (mine.length < 3 || new Set(mine.map((s) => s.id)).size < 3) fail(`autosaves: ${r.autosaves}`);
await page.click('[data-item="more"]');
await page.waitForSelector('.save-line');
r.saveLine = await text('.save-line');
if (!/Salvo /.test(r.saveLine) || !/Salvamentos automáticos/.test(r.saveLine)) fail(`save line: ${r.saveLine}`);
await shot('15-more-saves');
const before = await date();
await page.click('.save-line button:has-text("Recarregar o último")');
await page.click('.save-line .box .btn.primary');
await page.waitForSelector('.country-strip', { timeout: 60000 });
await page.waitForTimeout(1500);
r.reloadedAt = await date();
if (monthsOf(r.reloadedAt) !== monthsOf(before)) fail(`"Recarregar o último" opened ${r.reloadedAt}, expected ${before}`);
await overflow('after reload');

// ---------------------------------------------------------------- put off an event, then "até algo acontecer" (ui-4)
let postponed = null;
for (let i = 0; i < 14 && !postponed; i++) {
  if (await page.$('.modal.event')) {
    postponed = await text('.modal.event h2');
    // put off every event open this month (the queue opens the next one)
    // (the Director's proposals can land a moment later and open on top)
    for (let k = 0; k < 8; k++) {
      if (await page.$('.modal.event')) await page.click('.modal.event button:has-text("Decidir depois")');
      await page.waitForTimeout(700);
      if (!(await page.$('.modal.event'))) {
        await page.waitForTimeout(1500);
        if (!(await page.$('.modal.event'))) break;
      }
    }
    break;
  }
  await closeSheets();
  await tapPlay();
}
if (postponed) {
  await page.waitForTimeout(300);
  const a = monthsOf(await date());
  await hold('Até algo acontecer');
  const b = monthsOf(await date());
  const now = (await page.$('.modal.event')) ? await text('.modal.event h2') : null;
  r.until = { postponed, months: b - a, opened: now };
  if (b - a <= 1 && now === postponed) fail('a postponed event stopped "até algo acontecer" again');
  await resolveEvents();
} else r.until = 'no event in 14 months';

// ---------------------------------------------------------------- 1914 and the exile, from edited saves (ui-7, ui-8)
const latest = (await api('/api/saves')).filter((s) => s.stateName === 'Espanha')[0];
const file = await api(`/api/saves/${latest.id}`);
const late = structuredClone(file);
late.state.meta.date = { year: 1914, month: 11 };
late.state.pendingEvents = [];
delete late.ui;
writeFileSync(`${out}/late.json`, JSON.stringify(late));
await page.click('[data-item="more"]');
await page.click('.more-menu button:has-text("Voltar ao menu")');
await page.click('.exit-confirm .btn.primary');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.setInputFiles('.start-sheet input[type=file]', `${out}/late.json`);
await page.waitForSelector('.country-strip', { timeout: 60000 });
await resolveEvents();
await tapPlay();
await page.waitForSelector('.end-screen', { timeout: 20000 }).catch(() => fail('no end screen in December 1914'));
r.end = await text('.end-screen');
await page.waitForTimeout(1200);
await shot('16-end-1914');
if (!/dezembro de 1914/.test(r.end) || !/Continuar jogando/.test(r.end) || !/Exportar/.test(r.end)) fail(`end screen: ${r.end.slice(0, 200)}`);
await page.click('.end-screen button:has-text("Continuar jogando")');
await resolveEvents();
await tapPlay();
await resolveEvents();
r.after1914 = await date();
if (!/1915/.test(r.after1914)) fail(`"Continuar" did not go on: ${r.after1914}`);
if (await page.$('.end-screen')) fail('the end screen opened again');

const exile = structuredClone(file);
for (const p of Object.values(exile.state.provinces)) {
  if (p.owner === 'ESP') p.owner = 'POR';
  if (p.controller === 'ESP') p.controller = 'POR';
}
exile.state.meta.observer = true;
exile.state.pendingEvents = [];
exile.state.meta.date = { year: 1850, month: 1 };
delete exile.ui;
writeFileSync(`${out}/exile.json`, JSON.stringify(exile));
await page.click('[data-item="more"]');
await page.click('.more-menu button:has-text("Voltar ao menu")');
await page.click('.exit-confirm .btn.primary');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.setInputFiles('.start-sheet input[type=file]', `${out}/exile.json`);
await page.waitForSelector('.country-strip', { timeout: 60000 });
await page.waitForSelector('.lost-box', { timeout: 10000 }).catch(() => fail('no lost-state box in exile'));
r.lost = await text('.lost-box');
await shot('17-exile');
if (!/Assumir outro Estado/.test(r.lost) || !/Voltar ao menu/.test(r.lost)) fail(`lost box: ${r.lost}`);
const e0 = monthsOf(await date());
await hold('12 meses');
const e1 = monthsOf(await date());
r.exileMonths = e1 - e0;
if (e1 - e0 !== 12) fail(`in exile "12 meses" advanced ${e1 - e0}`);
await page.click('.lost-box button:has-text("Assumir outro Estado")');
await page.fill('.lost-box .ss-field input', 'Portugal');
await page.keyboard.press('Enter');
await page.waitForTimeout(1200);
r.switched = await text('.country-strip .cs-name');
if (!/Portugal/.test(r.switched)) fail(`did not take Portugal: ${r.switched}`);
if (await page.$('.lost-box')) fail('lost box still shown after taking another state');
await shot('18-switched');
await overflow('end');

console.log(JSON.stringify({ ...r, errors }, null, 1));
await browser.close();
process.exit(errors.length ? 1 : 0);
