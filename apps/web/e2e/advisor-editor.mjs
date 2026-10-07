// Advisor chat and narrated editor intervention against a fake-LLM server. Usage: BASE_URL=… node e2e/advisor-editor.mjs [outDir]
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
await page.waitForTimeout(1500);
// advisor
await page.click('.dock button[aria-label="Conselheiro"]');
await page.waitForSelector('.advisor .advisor-qs');
await page.click('.advisor-qs button >> nth=0');
await page.waitForSelector('.advisor-chat li.advisor p', { timeout: 30000 });
const answer = await page.textContent('.advisor-chat li.advisor p');
const estimate = await page.textContent('.advisor .row .small').catch(() => '');
await page.screenshot({ path: `${out}/advisor.png` });
// editor: narrated government change
await page.click('.dock button[aria-label="Intervenção"]');
await page.waitForSelector('.editor');
await page.click('.editor .tabs button:has-text("Manual")');
await page.selectOption('.editor select >> nth=0', 'government');
await page.click('.editor .btn:has-text("Revisar intervenção")');
await page.waitForSelector('#editor-narrated');
await page.click('.editor .btn:has-text("Confirmar intervenção")');
await page.waitForSelector('.toast:has-text("Crônica registrou"), .toast:has-text("não narrou")', { timeout: 30000 });
const toast = await page.textContent('.toast >> nth=-1');
await page.screenshot({ path: `${out}/editor-retcon.png` });
await page.click('.dock button[aria-label="Diário"]');
await page.waitForSelector('.diary');
await page.click('.diary button:has-text("Linha do tempo")');
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/timeline-after-retcon.png` });
console.log('advisor:', answer?.slice(0, 120));
console.log('estimate:', estimate);
console.log('editor toast:', toast);
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
if (!answer || errors.length || !/Crônica registrou/.test(toast ?? '')) process.exit(1);
