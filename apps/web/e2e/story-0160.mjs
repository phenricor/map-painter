// Crônica fixes (0.16.0): a session opened and left without a message is not kept; after a reply, the next month shows
// no "novo" (nothing new from the chronicler); "Apagar" deletes the session for good.
// Usage: BASE_URL=… node e2e/story-0160.mjs [outDir]  (server with MP_FAKE_LLM=1)
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const rows = () => page.$$eval('.story .story-row', (xs) => xs.length);
const openStory = async () => {
  await page.click('.bottombar [aria-label^="Crônica"]');
  await page.waitForSelector('.story', { timeout: 10000 });
};
const badge = () => page.$eval('.bottombar [aria-label^="Crônica"]', (b) => b.getAttribute('aria-label'));

try {
  await page.goto(base + '?svg');
  await page.waitForSelector('.start-sheet', { timeout: 60000 });
  await page.selectOption('.state-pick select', 'FRA');
  await page.click('.start-actions .btn.primary');
  await page.waitForSelector('.country-strip', { timeout: 30000 });
  if (await page.$('.tutorial')) await page.click('.tutorial .link');

  // 3. an empty session is not kept
  await openStory();
  await page.click('.story-new');
  await page.waitForSelector('.story-composer');
  await page.click('.story-top [aria-label="Voltar às sessões"]');
  await page.waitForTimeout(600);
  if ((await rows()) !== 0) errors.push(`empty session kept (${await rows()} rows)`);

  // a session with a message and the chronicler's reply
  await page.click('.story-new');
  await page.fill('.story-composer textarea', 'Uma cena na corte');
  await page.click('.story-composer button.btn.primary');
  await page.waitForSelector('.story-ai .serif', { timeout: 60000 }).catch(() => errors.push('no reply'));
  // the case of the report: a proposal applied, then the next month
  await page.waitForTimeout(500);
  const apply = await page.$('.story button:has-text("Aplicar")');
  if (apply) {
    await apply.click();
    await page.waitForTimeout(1200);
    for (let k = 0; k < 3 && (await page.$('.modal button:has-text("Aplicar")')); k++) await page.click('.modal button:has-text("Aplicar")').catch(() => {});
  } else errors.push('the recorded reply has no proposal to apply');
  const applied = await page.$$eval('.story-note', (xs) => xs.some((x) => /Aplicada/.test(x.textContent ?? '')));
  if (!applied) errors.push('the proposal was not applied');
  await page.click('.story-top [aria-label="Voltar às sessões"]');
  await page.waitForTimeout(600);
  if ((await rows()) !== 1) errors.push(`after a message: ${await rows()} rows`);

  // 1. the next month: no "novo"
  await page.keyboard.press('Escape');
  await page.click('.bb-turn');
  await page.waitForFunction(() => !document.querySelector('.bb-play.working'), null, { timeout: 90000 });
  await page.waitForTimeout(800);
  for (let k = 0; k < 6 && (await page.$('.modal.event')); k++) await page.click('.modal.event .choice >> nth=0').catch(() => {});
  if (/\(\d+\)/.test((await badge()) ?? '')) errors.push(`badge after a month: ${await badge()}`);
  await openStory();
  if (await page.$('.story-row .k-badge')) errors.push('row says "novo" after a month');

  // 2. delete
  await page.click('.story-row >> nth=0');
  await page.waitForSelector('.story-composer');
  await page.click('.story-top button:has-text("Apagar")');
  await page.waitForTimeout(800);
  if ((await rows()) !== 0) errors.push(`deleted session still listed (${await rows()})`);
  // and it stays deleted after leaving and coming back
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await openStory();
  await page.waitForTimeout(500);
  if ((await rows()) !== 0) errors.push(`deleted session came back (${await rows()})`);
  await page.screenshot({ path: `${out}/story-after.png` });
} catch (e) {
  errors.push(`aborted: ${String(e.message).split('\n')[0]}`);
  await page.screenshot({ path: `${out}/story-abort.png` });
}
console.log(JSON.stringify({ errors }, null, 1));
await browser.close();
if (errors.length) process.exit(1);
