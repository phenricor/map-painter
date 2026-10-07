// Rising without war: the Ascensão tab, buying a province, an audience that closes a deal with concessions,
// and Advisor suggestions executed with one click. Against a fake-LLM server.
// Usage: BASE_URL=… node e2e/rise.mjs [outDir]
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

// 1. prestige → Ascensão tab
await page.click('.topbar .stat:has-text("Prestígio")');
await page.waitForSelector('.rise', { timeout: 10000 });
const rise = await page.textContent('.rise');
await page.screenshot({ path: `${out}/rise-tab.png` });

// 2. diplomacy with Austria → buy a province
await page.evaluate(() => document.querySelector('.panel-close, .ph .close')?.click());
await page.click('.state .tabs button[aria-label="Diplomacia"]');
await page.waitForSelector('.diplo-list, .diplo-target', { timeout: 10000 });
await page.click('.diplo-filter button:has-text("Todos")');
  await page.click('.diplo-list button:has-text("Império Austríaco")').catch(() => undefined);
await page.waitForSelector('.diplo-target', { timeout: 10000 });
await page.click('.cessions summary');
await page.waitForSelector('.cessions li', { timeout: 10000 });
const cessions = await page.$$eval('.cessions li', (xs) => xs.map((x) => x.textContent?.replace(/\s+/g, ' ').trim()).slice(0, 4));
await page.screenshot({ path: `${out}/cessions.png` });

// 3. audience with France: the fake reply asks for concessions; offer the non-aggression pact and close
await page.click('.diplo-target button:has-text("Todos os Estados")');
await page.click('.diplo-filter button:has-text("Todos")');
  await page.click('.diplo-list button:has-text("França")');
await page.click('.diplo-target button:has-text("Pedir audiência")');
await page.waitForSelector('.audience', { timeout: 10000 });
await page.selectOption('.audience select >> nth=1', 'non_aggression');
await page.fill('.audience textarea', 'Majestade, Turim oferece amizade e portos abertos a Marselha.');
await page.click('.audience .btn:has-text("Enviar")');
await page.waitForSelector('.audience .asks', { timeout: 30000 });
const asks = await page.$$eval('.audience .asks label', (xs) => xs.map((x) => x.textContent?.trim()));
const treatyAsk = await page.$('.audience .asks label:has-text("não agressão") input');
if (treatyAsk) await treatyAsk.check();
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/audience-deal.png` });
const canClose = await page.isEnabled('.audience .btn:has-text("Fechar acordo")');
if (canClose) await page.click('.audience .btn:has-text("Fechar acordo")');
else await page.click('.audience .btn:has-text("Encerrar sem acordo")');
await page.waitForSelector('.toast', { timeout: 10000 });
const dealToast = await page.textContent('.toast >> nth=-1');

// 4. Advisor: suggestions with one-click execution
await page.click('.dock button[aria-label="Conselheiro"]');
await page.waitForSelector('.advisor .advisor-qs');
await page.click('.advisor-qs button >> nth=2');
await page.waitForSelector('.advisor-actions li', { timeout: 30000 });
const actions = await page.$$eval('.advisor-actions li', (xs) => xs.map((x) => x.textContent?.replace(/\s+/g, ' ').trim()));
const exec = await page.$('.advisor-actions button:has-text("Executar")');
if (exec) await exec.click();
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/advisor-actions.png` });
const executed = await page.$$eval('.advisor-actions li .quiet', (xs) => xs.map((x) => x.textContent?.trim()));

console.log('rise:', rise?.slice(0, 160));
console.log('cessions:', cessions);
console.log('asks:', asks, 'canClose:', canClose, 'toast:', dealToast);
console.log('advisor actions:', actions);
console.log('executed:', executed);
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
if (errors.length || !rise || !cessions.length || !actions.length) process.exit(1);
