// Parliament (Política interna tab), rail network (Economia tab, province panel, map mode) and the audience reach hint.
// Desktop and phone. Server: MP_FAKE_LLM=1. Usage: BASE_URL=… node e2e/politics.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];

async function play(kind) {
  const ctx = kind === 'phone' ? await browser.newContext({ ...devices['iPhone 13'] }) : await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${kind}: ${e.message}`));
  const overflow = async (sel) => page.evaluate((s) => [...document.querySelectorAll(`${s}, ${s} *`)].filter((el) => !(el instanceof SVGElement) && !el.closest('.hscroll') && el.getBoundingClientRect().right > document.documentElement.clientWidth + 1).length, sel);
  await page.goto(base);
  await page.waitForSelector('.start-sheet', { timeout: 60000 });
  if (kind === 'phone') await page.selectOption('.start-sheet select', 'BEL');
  else await page.click('#st-BEL');
  await page.click('.start-actions .btn.primary');
  await page.waitForSelector('.topbar', { timeout: 30000 });
  if (await page.$('.tutorial')) await page.click('.tutorial .link');
  if (await page.$('.amb-choice')) await page.click('.amb-choice >> nth=0');
  await page.waitForTimeout(500);
  for (let k = 0; k < 6 && (await page.$('.modal.event')); k++) await page.click('.modal.event .choice >> nth=0', { timeout: 4000 }).catch(() => undefined);

  // ---- parliament
  await page.click(kind === 'phone' ? '.country-strip .cs-open' : '.topbar .tb-state');
  await page.click('.state .tabs button[aria-label^="Política"]');
  await page.waitForSelector('.politics .pol-tabs', { timeout: 5000 }).catch(() => errors.push(`${kind}: no politics for Belgium`));
  await page.click('.pol-tabs button:has-text("Partidos")').catch(() => errors.push(`${kind}: no chamber tab for Belgium`));
  await page.waitForSelector('.politics .pl-party', { timeout: 5000 }).catch(() => undefined);
  const parl = (await page.textContent('.politics .pol-body'))?.replace(/\s+/g, ' ') ?? '';
  console.log(kind, 'parliament:', parl.slice(0, 260));
  if (!/Gabinete/.test(parl) || !/Próxima eleição/.test(parl)) errors.push(`${kind}: parliament text incomplete`);
  await page.click('.forecast-votes summary');
  await page.screenshot({ path: `${out}/parliament-${kind}.png`, fullPage: false });
  if (await overflow('.politics')) errors.push(`${kind}: parliament overflows`);
  // autopilot switch is wired to the settings
  await page.click('.politics label.check input');
  await page.waitForTimeout(1200);
  if (!(await page.isChecked('.politics label.check input'))) errors.push(`${kind}: autopilot switch did not stick`);
  // the laws with their vote forecast (docs/03 § 3.7)
  await page.click('.pol-tabs button:has-text("Leis")');
  if (!(await page.$('.politics .law .next .btn'))) errors.push(`${kind}: laws without actions`);

  // ---- rail network
  await page.click('.state .tabs button[aria-label^="Economia"]');
  await page.waitForSelector('.railnet');
  const rail = (await page.textContent('.railnet'))?.replace(/\s+/g, ' ') ?? '';
  console.log(kind, 'rail:', rail.slice(0, 220));
  if (!/províncias ligadas|A rede começa/.test(rail)) errors.push(`${kind}: rail summary missing`);
  await page.locator('.railnet').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/railnet-${kind}.png` });
  if (await overflow('.railnet')) errors.push(`${kind}: rail section overflows`);
  await page.click('.railnet button:has-text("Ver no mapa")');
  await page.waitForTimeout(400);
  if (kind === 'desktop') {
    const on = await page.textContent('.map-modes button.on');
    if (!/Ferrovias/.test(on ?? '')) errors.push('map mode not switched to Ferrovias');
  } else {
    const v = await page.$eval('.map-mode-select select', (s) => s.value);
    if (v !== 'rail') errors.push('phone map mode not switched to rail');
  }
  await page.screenshot({ path: `${out}/railmap-${kind}.png` });
  await ctx.close();
}

await play('desktop');
await play('phone');
await browser.close();
console.log('errors:', errors.length ? errors : 'none');
if (errors.length) process.exit(1);
