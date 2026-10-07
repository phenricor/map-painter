// Peace as a coalition member: "Pela coalizão" needs the leader's consent, "Paz separada" lets only the member leave.
// Usage: BASE_URL=… node e2e/coalition-peace.mjs <save.json> [outDir]  (save: Sardinia inside France's war on Austria)
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const save = process.argv[2];
const out = process.argv[3] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base);
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.setInputFiles('.start-sheet input[type=file]', save);
await page.waitForSelector('.topbar', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.click('.war-chip');
await page.waitForSelector('.peace');
const intro = (await page.textContent('.peace'))?.replace(/\s+/g, ' ').slice(0, 300);
console.log('coalition:', intro);
if (!(await page.$('.peace-mode'))) errors.push('no mode switch for a member');
// coalition: Milan for us only → France refuses
await page.click('.peace .term:has-text("Milão") input');
await page.waitForTimeout(500);
const v1 = (await page.textContent('.peace-verdict'))?.replace(/\s+/g, ' ');
console.log('verdict (Milan for us):', v1);
if (!/exige uma parte maior/.test(v1 ?? '')) errors.push('the leader should refuse');
await page.screenshot({ path: `${out}/peace-coalition.png` });
// separate peace
await page.click('.peace-mode button:has-text("Paz separada")');
await page.waitForTimeout(300);
const sep = (await page.textContent('.peace'))?.replace(/\s+/g, ' ');
console.log('separate:', sep?.slice(0, 260));
if (/Humilhação|Vassalização|Imposições/.test(sep ?? '')) errors.push('coalition-only terms shown in a separate peace');
await page.screenshot({ path: `${out}/peace-separate.png` });
await page.click('.peace button:has-text("Sair com paz branca")');
await page.waitForTimeout(800);
const chip = await page.$('.war-chip');
console.log('still at war after separate peace:', !!chip);
if (chip) errors.push('war chip should disappear');
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
if (errors.length) process.exit(1);
