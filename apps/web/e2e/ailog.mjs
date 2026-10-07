// Counter-offer in an audience (Russia offers a non-aggression pact instead of the alliance) and the AI log:
// Director waits/skips and conversations are recorded, shown in Diário → Registro da IA and kept in the save.
// Server: MP_FAKE_LLM=1 MP_FAKE_LLM_DELAY="director.propose:8000" with a fresh MP_HOME.
// Usage: BASE_URL=… node e2e/ailog.mjs [outDir]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
async function resolveEvents() {
  for (let k = 0; k < 6 && (await page.$('.modal.event')); k++) {
    await page.click('.modal.event .choice >> nth=0', { timeout: 4000 }).catch(() => undefined);
    await page.waitForTimeout(400);
  }
}
await page.goto(base);
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.click('#st-SAR');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.topbar', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.waitForSelector('.amb-choice');
await page.click('.amb-choice >> nth=0');
await page.waitForSelector('.amb-title');

// a few quick turns: the Director is slow (8 s), so one wait happens and is skipped
for (let i = 0; i < 6; i++) {
  await resolveEvents();
  const before = await page.textContent('.tb-date');
  await page.click('.tb-actions .btn.primary');
  for (let t = 0; t < 200; t++) {
    await page.waitForTimeout(100);
    if (await page.$('.llm-wait')) await page.click('.llm-wait button').catch(() => undefined);
    if ((await page.textContent('.tb-date')) !== before && !(await page.isDisabled('.tb-actions .btn.primary'))) break;
  }
}
await page.waitForTimeout(9000);
await resolveEvents();

// ---- audience with Russia: counter-offer
await page.click('.topbar .tb-state');
await page.click('.state .tabs button[aria-label="Diplomacia"]');
await page.click('.diplo-filter button:has-text("Todos")');
  await page.click('.diplo-list button:has-text("Império Russo")');
await page.waitForSelector('.diplo-target');
await page.click('.diplo-target button:has-text("Ver Estado")');
await page.click('.panel-foot button:has-text("Audiência")');
await page.waitForSelector('.audience');
await page.fill('.aud-chat textarea', 'A Galícia é formada por eslavos que a Rússia tem por direito.');
await page.click('.aud-chat button:has-text("Enviar")');
await page.waitForSelector('.msg.them:not(.quiet)', { timeout: 30000 });
await page.waitForSelector('.counter-card', { timeout: 5000 }).catch(() => errors.push('no counter-offer card'));
await page.screenshot({ path: `${out}/counter-offer.png` });
if (!(await page.$('.counter-card'))) {
  console.log('side:', (await page.textContent('.aud-side'))?.replace(/\s+/g, ' '), '| chat:', (await page.textContent('.msgs'))?.slice(0, 200));
  console.log('errors:', errors);
  process.exit(1);
}
console.log('counter:', (await page.textContent('.counter-card'))?.replace(/\s+/g, ' '));
const asksText = (await page.$('.asks')) ? await page.textContent('.asks') : '';
if (/não agressão/.test(asksText ?? '')) errors.push('the counter-offer also shows up as an ask');
await page.screenshot({ path: `${out}/counter-offer.png` });
await page.click('.counter-card button:has-text("Aceitar contraproposta")');
await page.waitForTimeout(500);
const topic = await page.$eval('.aud-side label.field:has-text("Pauta") select', (s) => s.value);
console.log('topic after accepting:', topic, '|', (await page.textContent('.aud-side'))?.replace(/\s+/g, ' ').slice(-220));
if (topic !== 'non_aggression') errors.push(`topic should switch to non_aggression, got ${topic}`);
const canClose = !(await page.isDisabled('.aud-chat button:has-text("Fechar acordo")'));
console.log('can close:', canClose);
if (canClose) await page.click('.aud-chat button:has-text("Fechar acordo")');
else await page.click('.aud-chat button:has-text("Encerrar sem acordo")');
await page.waitForTimeout(800);

// ---- the log
await page.click('.dock button[aria-label="Salvar"]');
await page.waitForTimeout(800);
await page.click('.dock button[aria-label="Diário"]');
await page.click('.diary .tabs button:has-text("Registro da IA")');
await page.waitForSelector('.ailog-sum');
const rows = await page.$$eval('.ailog-sum tbody tr', (rs) => rs.map((r) => r.textContent?.replace(/\s+/g, ' ')));
console.log('summary:', rows.join(' || '));
console.log('director:', (await page.textContent('.ailog > p:nth-of-type(2)'))?.replace(/\s+/g, ' '));
if (!rows.some((r) => /Diretor \(eventos\)/.test(r))) errors.push('no Director row');
if (!rows.some((r) => /^Audiência\d/.test(r ?? ''))) errors.push('no audience row');
await page.click('.ailog-list li:has-text("Audiência") >> nth=0 >> button');
await page.screenshot({ path: `${out}/ailog.png` });
const count = (await page.$$('.ailog-list li')).length;

// ---- persisted: back to the menu and load the save
await page.click('.modal .close, .modal button[aria-label="Fechar"]').catch(() => page.keyboard.press('Escape'));
await page.click('.dock button[aria-label="Configurações"]');
await page.click('.modal button:has-text("Voltar ao menu")');
await page.waitForSelector('.saved-games', { timeout: 30000 });
await page.click('.saved-games li >> nth=0 >> button:has-text("Continuar")');
await page.waitForSelector('.topbar', { timeout: 30000 });
await page.click('.dock button[aria-label="Diário"]');
await page.click('.diary .tabs button:has-text("Registro da IA")');
await page.waitForSelector('.ailog-sum');
const after = (await page.$$('.ailog-list li')).length;
console.log('entries before/after reload:', count, after);
if (after < count) errors.push('log lost on reload');

console.log('errors:', errors.length ? errors : 'none');
await browser.close();
if (errors.length) process.exit(1);
