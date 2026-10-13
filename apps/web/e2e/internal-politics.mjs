// Internal politics on a phone (docs/03 § 3.7, § 3.7.9): the four tabs, putting abolition on the State's agenda, the
// paths with gains and losses (Saquaremas' veto), group and party sheets, and the audience opened with a ready deal.
// Usage: BASE_URL=… node e2e/internal-politics.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const r = {};
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
const wide = async (label) => {
  // no horizontal scroll outside the containers meant for it
  const w = await page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll('.politics *')) {
      if (el.closest('.hscroll')) continue;
      const b = el.getBoundingClientRect();
      if (b.width && b.right > window.innerWidth + 1) bad.push(`${el.tagName}.${el.className}`);
    }
    return { doc: document.documentElement.scrollWidth, vw: window.innerWidth, bad: bad.slice(0, 5) };
  });
  r[`wide:${label}`] = w;
  if (w.doc > w.vw || w.bad.length) errors.push(`horizontal overflow in ${label}: ${JSON.stringify(w)}`);
};
await page.goto(base + '?svg');
await page.waitForSelector('.start-sheet', { timeout: 60000 });
await page.selectOption('.state-pick select', 'BRA');
await page.click('.start-actions .btn.primary');
await page.waitForSelector('.country-strip', { timeout: 30000 });
if (await page.$('.tutorial')) await page.click('.tutorial .link');
await page.click('.country-strip .cs-open');
await page.waitForSelector('.sheet', { timeout: 10000 });
await page.click('[role="tab"][aria-label^="Política interna"]');
await page.waitForSelector('.politics .pol-tabs', { timeout: 10000 });
r.tabs = await page.$$eval('.pol-tabs button', (e) => e.map((x) => x.textContent.trim()));
await page.screenshot({ path: `${out}/politics-1-summary.png` });
await wide('summary');
// put abolition on the agenda
await page.click('.pol-tabs button:has-text("Leis")');
await page.click('.law:has-text("Fim da servidão") .star');
await page.click('.picker .chip-btn:has-text("abolição")');
await page.waitForSelector('.law:has-text("Fim da servidão") .star:not(.off)', { timeout: 10000 });
await page.screenshot({ path: `${out}/politics-2-laws.png` });
await wide('laws');
await page.click('.pol-tabs button:has-text("Governo")');
await page.waitForSelector('.goal', { timeout: 10000 });
r.goal = await page.textContent('.goal');
await page.click('.goal');
await page.waitForSelector('.opt.path-best, .opt.path-fast', { timeout: 10000 });
r.paths = await page.$$eval('.politics .opt', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ').slice(0, 220)));
await page.screenshot({ path: `${out}/politics-3-goal.png`, fullPage: false });
await wide('goal');
// groups and a group sheet
await page.click('.pol-tabs button:has-text("Grupos")');
r.groups = await page.$$eval('.pol-group .pg-name b', (e) => e.map((x) => x.textContent));
await page.screenshot({ path: `${out}/politics-4-groups.png` });
await wide('groups');
await page.click('.pol-group:has-text("Bacharéis")');
await page.waitForSelector('.politics .reasons', { timeout: 10000 });
r.reasons = await page.$$eval('.politics .reasons li', (e) => e.map((x) => x.textContent));
await page.screenshot({ path: `${out}/politics-5-group.png` });
// the chamber with affiliation
await page.click('.pol-tabs button:has-text("Partidos")');
await page.waitForSelector('.pl-party', { timeout: 10000 });
r.voters = await page.$$eval('.pcard .comp', (e) => e.map((x) => x.textContent));
await page.screenshot({ path: `${out}/politics-6-chamber.png` });
await page.$eval('.politics .matrix', (e) => e.scrollIntoView());
await page.screenshot({ path: `${out}/politics-7-matrix.png` });
await wide('chamber');
// the negotiation path opens the audience with the deal already on the table
await page.click('.pol-tabs button:has-text("Governo")');
await page.click('.goal');
await page.click('.opt.path-best .btn');
await page.waitForSelector('.internal-audience', { timeout: 10000 });
await page.waitForTimeout(600);
r.check = await page.textContent('.ia-foot').catch(() => null);
await page.screenshot({ path: `${out}/politics-8-audience.png` });
await page.click('.ia-foot .btn.primary');
await page.waitForTimeout(800);
r.after = (await page.$$eval('.ia-msg.them', (e) => e.map((x) => x.textContent))).pop() ?? null;
console.log(JSON.stringify({ r, errors }, null, 1));
await browser.close();
if (errors.length) process.exit(1);
