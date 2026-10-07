// Integration agenda (levels, terms, reasons) and the open agenda (framed package → confirm → negotiate).
// Server: MP_FAKE_LLM=1. Usage: BASE_URL=… node e2e/integration.mjs [outDir]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base);
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.click('#st-SAR');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.topbar', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.waitForTimeout(800);

async function openAudience() {
  await page.click('.topbar .tb-state');
  await page.click('.state .tabs button[aria-label="Diplomacia"]');
  await page.click('.diplo-filter button:has-text("Todos")');
  await page.click('.diplo-list button:has-text("Toscana")');
  await page.waitForSelector('.diplo-target');
  await page.click('.diplo-target button:has-text("Ver Estado")');
  await page.click('.panel-foot button:has-text("Audiência")');
  await page.waitForSelector('.audience');
}
const pauta = '.aud-side label.field:has-text("Pauta") select';

// ---- integration levels
await openAudience();
await page.selectOption(pauta, 'integrate');
await page.waitForSelector('.aud-side label.field:has-text("Forma") select');
const levels = await page.$$eval('.aud-side label.field:has-text("Forma") option', (os) => os.map((o) => `${o.textContent}${o.disabled ? ' [off]' : ''}`));
console.log('levels:', levels.join(' | '));
if (!levels.some((l) => /Confederação/.test(l) && !/\[off\]/.test(l))) errors.push('confederation should be open with Tuscany');
if (!levels.some((l) => /Anexação/.test(l) && /\[off\]/.test(l))) errors.push('annexation should need a prior bond');
const bar = (await page.textContent('.aud-side')) ?? '';
console.log('side:', bar.replace(/\s+/g, ' ').slice(0, 300));
await page.screenshot({ path: `${out}/integration-levels.png` });

// ---- open agenda: framed package, refused, reformulated, negotiated
await page.selectOption(pauta, 'open_agenda');
await page.fill('.aud-chat textarea', 'Creio que somos uma nação só, a nação italiana. Precisamos nos unir em um só país.');
await page.click('.aud-chat button:has-text("Montar a pauta")');
await page.waitForSelector('.agenda-card', { timeout: 30000 });
const card1 = (await page.textContent('.agenda-card'))?.replace(/\s+/g, ' ');
console.log('card 1:', card1);
if (!(await page.isDisabled('.agenda-card button:has-text("Negociar esta pauta")'))) errors.push('an impossible package should not be negotiable');
await page.screenshot({ path: `${out}/agenda-refused.png` });
await page.click('.agenda-card button:has-text("Reformular")');
await page.fill('.aud-chat textarea', 'Proponho uma liga italiana: alfândegas comuns e uma defesa em comum contra a Áustria.');
await page.click('.aud-chat button:has-text("Montar a pauta")');
await page.waitForSelector('.agenda-card', { timeout: 30000 });
const card2 = (await page.textContent('.agenda-card'))?.replace(/\s+/g, ' ');
console.log('card 2:', card2);
if (await page.isDisabled('.agenda-card button:has-text("Negociar esta pauta")')) errors.push('the league package should be negotiable');
await page.click('.agenda-card button:has-text("Negociar esta pauta")');
await page.waitForSelector('.msg.them:not(.quiet)', { timeout: 30000 });
await page.waitForTimeout(600);
const side = (await page.textContent('.aud-side'))?.replace(/\s+/g, ' ');
console.log('after reply:', side?.slice(0, 400));
if (/open_agenda|integrate|customs_union/.test(side ?? '')) errors.push('raw id on screen');
await page.screenshot({ path: `${out}/agenda-negotiating.png` });

console.log('errors:', errors.length ? errors : 'none');
await browser.close();
if (errors.length) process.exit(1);
