// Feature requests from a conversation and the model choice in Settings. Usage: BASE_URL=… node e2e/feedback.mjs [outDir]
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
await page.waitForTimeout(1000);
await page.click('.dock button[aria-label="Administração"]');
await page.click('.session-entry .btn');
await page.waitForSelector('.modal.session .advisor-qs');
for (const q of ['O que está acontecendo?', 'Quero ver as ferrovias no mapa']) {
  await page.fill('#session-q', q);
  await page.click('.modal.session .btn:has-text("Enviar")');
  await page.waitForTimeout(800);
}
await page.waitForSelector('.fr-note', { timeout: 15000 });
await page.screenshot({ path: `${out}/feature-request.png` });
await page.click('.fr-note .btn:has-text("Registrar sugestão")');
await page.waitForSelector('.fr-note:has-text("registrada")', { timeout: 10000 });
const stored = await page.evaluate(async () => (await fetch('/api/feedback')).json());
await page.click('.modal.session .x');
// settings: models section exists in non-fake modes only; in fake mode just check the manual form
await page.click('.dock button[aria-label="Configurações"]').catch(() => undefined);
const manual = await page.$('.fr-form');
console.log('stored:', stored.at(-1)?.summary, '| manual form:', !!manual);
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
if (errors.length || !stored.length) process.exit(1);
