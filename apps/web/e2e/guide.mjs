// Ambition guide ("Como avançar"), icons and the guarantee rule — desktop and phone screenshots.
// Usage: BASE_URL=… node e2e/guide.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
async function start(page) {
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base);
  await page.waitForSelector('.start-sheet', { timeout: 60000 });
  await (await page.$('#st-SAR') ? page.click('#st-SAR') : page.selectOption('.state-pick select', 'SAR'));
  await page.click('.start-actions .btn.primary');
  await page.waitForSelector('.topbar', { timeout: 30000 });
  if (await page.$('.tutorial')) await page.click('.tutorial .link');
  await page.waitForTimeout(1000);
}
// desktop
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await start(page);
await page.click('.ambition .btn, .amb-choice button >> nth=0').catch(() => undefined);
const hist = await page.$('button:has-text("A Itália sob a Casa de Saboia")');
if (hist) await hist.click();
await page.waitForTimeout(400);
const confirm = await page.$('button:has-text("Declarar"), button:has-text("Assumir")');
if (confirm) await confirm.click();
await page.waitForSelector('.guide-box', { timeout: 15000 });
const guide = await page.$$eval('.guide-box li', (xs) => xs.map((x) => x.textContent?.replace(/\s+/g, ' ').trim()));
await page.screenshot({ path: `${out}/guide-desktop.png` });
// guarantee France: refused with a reason
await page.click('.topbar .tb-state');
await page.click('.state .tabs button[aria-label="Diplomacia"]');
await page.click('.diplo-filter button:has-text("Todos")');
  await page.click('.diplo-list button:has-text("França")');
await page.waitForSelector('.diplo-target');
const guarantee = await page.textContent('.diplo-opts li:has-text("Garantir independência")');
await page.screenshot({ path: `${out}/diplo-icons.png` });
// phone
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const phone = await ctx.newPage();
await start(phone);
await phone.screenshot({ path: `${out}/phone-topbar.png` });
console.log('guide:', guide);
console.log('guarantee:', guarantee?.replace(/\s+/g, ' '));
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
if (errors.length || !guide.length) process.exit(1);
