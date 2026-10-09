// Spheres, interests and diplomatic plays in the interface (docs/11 §§ 5 and 7), desktop and phone:
// Great Britain declares an interest, looks at Portugal (in its sphere), switches to the Spheres and Interests map
// modes, and makes a demand on Greece that shows up in the demands list.
// Usage: BASE_URL=… node e2e/spheres.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const report = {};
for (const [name, opts] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['phone', { ...devices['iPhone 13'] }]]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(base);
  await page.waitForSelector('.start-sheet', { timeout: 60000 });
  await ((await page.$('#st-GBR')) ? page.click('#st-GBR') : page.selectOption('.state-pick select', 'GBR'));
  await page.click('.start-actions .btn.primary');
  await page.waitForSelector('.topbar', { timeout: 30000 });
  if (await page.$('.tutorial')) await page.click('.tutorial .link');
  const r = {};
  // own state → Diplomacy: interests box, declare one
  await page.click('.tb-state');
  await page.click('[role="tab"][aria-label^="Diplomacia"]');
  await page.waitForSelector('.interests-box', { timeout: 10000 });
  await page.selectOption('.interests-box select', 'japan_korea');
  await page.click('.interests-box button:has-text("Declarar")');
  await page.waitForTimeout(500);
  r.interestPending = (await page.textContent('.interests-box')).includes('em curso');
  await page.screenshot({ path: `${out}/spheres-${name}-01-interests.png` });
  // Greece: make a demand
  await page.click('.diplo-filter button:has-text("Todos")');
  await page.click('.diplo-list button:has-text("Grécia")');
  await page.waitForSelector('.declare-war', { timeout: 10000 });
  await page.$eval('.declare-war', (e) => e.scrollIntoView());
  await page.selectOption('.declare-war select', 'humiliate');
  await page.click('.declare-war button:has-text("Exigir de")');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/spheres-${name}-02-demand.png` });
  await page.click('.diplo-target .link:has-text("Todos os Estados")');
  await page.waitForTimeout(300);
  r.playListed = !!(await page.$('.plays-box li.mine'));
  // Portugal: sphere box
  await page.click('.diplo-list button:has-text("Portugal")');
  await page.click('.diplo-target button:has-text("Ver Estado")');
  await page.click('[role="tab"][aria-label^="Diplomacia"]');
  await page.waitForSelector('.sphere-box', { timeout: 10000 });
  r.sphereText = (await page.textContent('.sphere-box')).replace(/\s+/g, ' ').slice(0, 160);
  await page.screenshot({ path: `${out}/spheres-${name}-03-portugal.png` });
  // map modes by keyboard (desktop) or toolbar
  if (await page.$('.sheet .sheet-close, .right.panel .close')) await page.click('.sheet .sheet-close, .right.panel .close').catch(() => {});
  await page.keyboard.press('Escape');
  for (const [mode, label] of [['spheres', 'Esferas'], ['interests', 'Interesses']]) {
    const sel = await page.$('.map-modes select');
    if (sel) await page.selectOption('.map-modes select', mode);
    else await page.click(`.map-modes button:has-text("${label}")`);
    await page.waitForTimeout(400);
    r[mode] = !!(await page.$(`.map-wrap.mode-${mode}, .map-gl, .legend`));
    await page.screenshot({ path: `${out}/spheres-${name}-04-${mode}.png` });
  }
  report[name] = r;
  await ctx.close();
}
console.log(JSON.stringify(report, null, 1));
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
if (errors.length) process.exit(1);
