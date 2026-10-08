// Saves go to the server's SQLite database: autosave every 6 game months (or 2 minutes, or when the page hides), "Salvar" adds an entry, the start screen
// lists them and loads one back. Usage: BASE_URL=… node e2e/saves.mjs [outDir]  (server with a fresh MP_HOME)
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
for (let i = 0; i < 7; i++) {
  for (let k = 0; k < 6 && (await page.$('.modal.event')); k++) await page.click('.modal.event .choice >> nth=0', { timeout: 4000 }).catch(() => undefined);
  await page.click('.tb-actions .btn.primary');
  await page.waitForTimeout(700);
}
for (let k = 0; k < 6 && (await page.$('.modal.event')); k++) await page.click('.modal.event .choice >> nth=0', { timeout: 4000 }).catch(() => undefined);
const date = (await page.textContent('.tb-date'))?.trim();
await page.click('.dock button[aria-label="Salvar"]');
await page.waitForSelector('.toast:has-text("Partida salva")', { timeout: 5000 }).catch(() => errors.push('no "Partida salva" toast'));
const list = await (await page.request.get(`${base}api/saves`)).json();
console.log('saves:', list.map((s) => `${s.id} ${s.kind} ${s.stateName} ${s.date}`).join(' | '));
if (list.filter((s) => s.kind === 'auto').length !== 1) errors.push('expected exactly one autosave');
if (!list.some((s) => s.kind === 'manual')) errors.push('manual save missing');

// back to the menu, the list is there; continue the most recent
await page.click('.dock button[aria-label="Configurações"]');
await page.click('.modal button:has-text("Voltar ao menu")');
await page.waitForSelector('.saved-games', { timeout: 30000 });
await page.screenshot({ path: `${out}/saves-start.png` });
const rows = await page.$$eval('.saved-games li', (ls) => ls.map((l) => l.textContent?.replace(/\s+/g, ' ').trim()));
console.log('start list:', rows.join(' || '));
await page.click('.saved-games li >> nth=0 >> button:has-text("Continuar")');
await page.waitForSelector('.topbar', { timeout: 30000 });
const back = (await page.textContent('.tb-date'))?.trim();
console.log('saved at', date, '→ loaded at', back);
if (back !== date) errors.push(`loaded date ${back} ≠ ${date}`);
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
if (errors.length) process.exit(1);
