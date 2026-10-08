// Investment offers: months pass until an offer arrives (notice + top-bar chip + tab badge), the Economy tab shows
// what it costs, yields and when it expires; signing starts the works and lists the contract. Desktop and phone.
// Server: MP_FAKE_LLM=1. Usage: BASE_URL=… node e2e/opportunities.mjs [outDir]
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
  const resolveEvents = async () => {
    for (let k = 0; k < 6 && (await page.$('.modal.event')); k++) {
      await page.click('.modal.event .choice >> nth=0', { timeout: 4000 }).catch(() => undefined);
      await page.waitForTimeout(300);
    }
  };
  await page.goto(base);
  await page.waitForSelector('.start-sheet', { timeout: 60000 });
  if (kind === 'phone') await page.selectOption('.start-sheet select', 'SAR');
  else await page.click('#st-SAR');
  await page.click('.start-actions .btn.primary');
  await page.waitForSelector('.topbar', { timeout: 30000 });
  if (await page.$('.tutorial')) await page.click('.tutorial .link');
  if (await page.$('.amb-choice')) await page.click('.amb-choice >> nth=0');
  await page.waitForTimeout(500);

  // months pass until an offer arrives
  const endTurn = kind === 'phone' ? '.bb-turn' : '.tb-actions .btn.primary';
  let sawToast = false;
  for (let m = 0; m < 48 && !(await page.$('.offer-chip')); m++) {
    await resolveEvents();
    const before = await page.textContent('.tb-date');
    await page.click(endTurn);
    for (let t = 0; t < 100; t++) {
      await page.waitForTimeout(100);
      if ((await page.textContent('.tb-date')) !== before && !(await page.isDisabled(endTurn))) break;
    }
    if (await page.$('.toast:has-text("investimento")')) sawToast = true;
  }
  await resolveEvents();
  if (!(await page.$('.offer-chip'))) {
    errors.push(`${kind}: no offer in 4 years`);
    await ctx.close();
    return;
  }
  console.log(kind, 'offer arrived on', await page.textContent('.tb-date'), '| notice:', sawToast);
  if (!sawToast) errors.push(`${kind}: no notice for the new offer`);
  await page.click('.offer-chip');
  await page.waitForSelector('.offers .offer');
  const badge = await page.$('.state .tabs .tab-badge');
  if (!badge) errors.push(`${kind}: no badge on the Economy tab`);
  const card = (await page.textContent('.offers .offer >> nth=0'))?.replace(/\s+/g, ' ');
  console.log(kind, 'card:', card);
  if (!/expira em|último mês/.test(card ?? '')) errors.push(`${kind}: no expiry on the card`);
  if (!/Rende\s*\+/.test(card ?? '')) errors.push(`${kind}: no return on the card`);
  if (!/Paga-se em/.test(card ?? '')) errors.push(`${kind}: no payback on the card`);
  await page.click('.climate summary');
  await page.screenshot({ path: `${out}/offers-${kind}.png` });
  const climate = (await page.textContent('.climate'))?.replace(/\s+/g, ' ');
  console.log(kind, 'climate:', climate?.slice(0, 260));

  // sign the first offer that the treasury covers
  const signable = await page.$('.offers .offer .btn.primary:not([disabled])');
  if (signable) {
    const name = await page.textContent('.offers .offer:has(.btn.primary:not([disabled])) .offer-name');
    await signable.click();
    await page.waitForTimeout(600);
    const works = (await page.textContent('.state .tab-body'))?.replace(/\s+/g, ' ') ?? '';
    console.log(kind, 'signed:', name, '| contracts:', /Contratos/.test(works));
    if (works.includes(`${name} — `) === false && !/Obras em andamento.*meses/.test(works)) errors.push(`${kind}: works not started after signing`);
    await page.screenshot({ path: `${out}/offers-${kind}-signed.png` });
  } else console.log(kind, 'nothing signable yet');
  // horizontal overflow on the phone
  const over = await page.evaluate(() => [...document.querySelectorAll('.offer, .offer *')].filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1).length);
  if (over) errors.push(`${kind}: ${over} offer elements overflow the screen`);
  await ctx.close();
}

await play('desktop');
await play('phone');
await browser.close();
console.log('errors:', errors.length ? errors : 'none');
if (errors.length) process.exit(1);
