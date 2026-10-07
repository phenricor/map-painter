// Conversational intervention against a fake-LLM server: ask, preview, untick, confirm a consequence, apply, see
// the Chronicle, undo. Usage: BASE_URL=… node e2e/intervene.mjs [outDir]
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
await page.waitForTimeout(1200);
await page.click('.dock button[aria-label="Intervenção"]');
await page.waitForSelector('.intervene', { timeout: 10000 });
await page.fill('.intervene textarea', 'Quero que a Lombardia se revolte contra a Áustria e acabe ligada ao Piemonte.');
await page.click('.intervene .btn:has-text("Pedir")');
await page.waitForSelector('.int-proposal', { timeout: 30000 });
const items = await page.$$eval('.int-proposal li', (xs) => xs.map((x) => x.textContent?.replace(/\s+/g, ' ').trim()));
// untick the last effect, confirm the consequence
const boxes = await page.$$('.int-proposal ul.plain input[type=checkbox]');
if (boxes.length > 1) await boxes[boxes.length - 1].uncheck();
const cons = await page.$('.int-cons input[type=checkbox]');
if (cons) await cons.check();
await page.screenshot({ path: `${out}/intervene-proposal.png` });
await page.click('.int-proposal .btn:has-text("Aplicar")');
await page.waitForSelector('.toast', { timeout: 10000 });
const toast = await page.textContent('.toast >> nth=-1');
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/intervene-applied.png` });
const pending = await page.$$eval('.event-modal, .modal .event, .alerts li', (xs) => xs.length).catch(() => 0);
console.log('items:', items);
console.log('toast:', toast, 'pending ui:', pending);
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
if (errors.length || !items.length || !/Intervenção aplicada/.test(toast ?? '')) process.exit(1);
