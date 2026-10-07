// Audience agendas/asks make sense, and the month advances while the Director writes in the background.
// Server: MP_FAKE_LLM=1 MP_FAKE_LLM_DELAY="director.propose:12000". Usage: BASE_URL=… node e2e/audience-turn.mjs [outDir]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
const fail = (m) => errors.push(m);
async function resolveEvents() {
  for (let k = 0; k < 6 && (await page.$('.modal.event')); k++) {
    await page.click('.modal.event .choice >> nth=0', { timeout: 4000 }).catch(() => undefined);
    await page.waitForTimeout(400);
  }
}
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base);
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.click('#st-SAR');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.topbar', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.waitForSelector('.amb-choice');
await page.click('.amb-choice >> nth=0');
await page.waitForSelector('.amb-title');
await page.waitForTimeout(800);

// ---- turns do not wait for the Director
const dateOf = () => page.textContent('.tb-date');
const times = [];
let sawChip = false;
let sawWait = false;
for (let i = 0; i < 7; i++) {
  await resolveEvents();
  const before = await dateOf();
  const t0 = Date.now();
  await page.click('.tb-actions .btn.primary');
  for (;;) {
    await page.waitForTimeout(150);
    if (await page.$('.chip.llm-busy')) sawChip = true;
    if (await page.$('.llm-wait')) {
      sawWait = true;
      await page.screenshot({ path: `${out}/director-wait.png` });
      await page.click('.llm-wait button');
    }
    if ((await dateOf()) !== before && !(await page.isDisabled('.tb-actions .btn.primary'))) break;
    if (Date.now() - t0 > 30000) break;
  }
  times.push(Date.now() - t0);
  await page.waitForTimeout(300);
}
console.log('turn times (ms):', times.join(', '), '| chip:', sawChip, '| wait notice:', sawWait);
if (times.slice(0, 4).some((t) => t > 5000)) fail('a turn waited for the Director although it had time left');
if (!sawWait) fail('never waited for a Director answer about to expire');
if (!sawChip) fail('no background activity chip');

// ---- audience with Tuscany
await page.waitForTimeout(13000); // let the last Director answer land
await resolveEvents();
await page.click('.topbar .tb-state');
await page.click('.state .tabs button[aria-label="Diplomacia"]');
await page.click('.diplo-filter button:has-text("Todos")');
  await page.click('.diplo-list button:has-text("Toscana")');
await page.waitForSelector('.diplo-target');
await page.click('.diplo-target button:has-text("Ver Estado")');
await page.click('.panel-foot button:has-text("Audiência")');
await page.waitForSelector('.audience');
const opts = await page.$$eval('.audience select >> nth=1', () => []);
void opts;
const topicTexts = await page.$$eval('.aud-side label.field:has-text("Pauta") option', (os) => os.map((o) => `${o.textContent}${o.disabled ? ' [off]' : ''}`));
console.log('agendas:', topicTexts.join(' | '));
if (topicTexts.some((t) => /independência/.test(t) && !/Garantia/.test(t))) fail('independence offered to a non-vassal');
await page.fill('.aud-chat textarea', 'Nossos povos falam a mesma língua; unamos as alfândegas e as ferrovias.');
await page.click('.aud-chat button:has-text("Enviar")');
await page.waitForSelector('.msg.them:not(.quiet)', { timeout: 30000 });
await page.waitForTimeout(600);
const side = (await page.textContent('.aud-side')) ?? '';
console.log('side:', side.replace(/\s+/g, ' ').slice(0, 400));
if (/customs_union|non_aggression|defensive_pact|military_access/.test(side)) fail('raw id on the audience screen');
await page.screenshot({ path: `${out}/audience-tuscany.png` });

console.log('errors:', errors.length ? errors : 'none');
await browser.close();
if (errors.length) process.exit(1);
