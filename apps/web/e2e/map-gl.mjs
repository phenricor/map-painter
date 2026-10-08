// WebGL map smoke + CPU cost (docs/11 § 10.2): starts a game with the WebGL map forced (?gl — the headless browser has
// only a software renderer, where the game would pick SVG), checks the canvas is in use, picks provinces, opens a
// province by click, switches every map mode, and measures the main-thread cost of a pan step and of a recolour on a
// desktop viewport and on a phone with a 4× slower CPU. GPU time is not measurable here (software GL).
// Usage: BASE_URL=… node e2e/map-gl.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const report = {};

async function run(name, ctxOpts, throttle) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'warning' && /WebGL|fallback/i.test(m.text()) && errors.push(m.text()));
  await page.goto(base + (base.includes('?') ? '&gl' : '?gl'));
  await page.waitForSelector('.start-sheet, .start', { timeout: 60000 });
  if (await page.$('.state-pick select')) await page.selectOption('.state-pick select', 'SAR');
  const start = (await page.$('.start-actions .btn.primary')) ?? (await page.$('.btn.primary'));
  await start.click();
  await page.waitForSelector('.map-wrap', { timeout: 30000 });
  if (await page.$('.tutorial')) await page.click('.tutorial .link');
  await page.waitForTimeout(1500);
  const r = { errors };
  r.webgl = !!(await page.$('.map-gl canvas.map-canvas'));
  r.svgFallback = !!(await page.$('svg.map'));
  await page.screenshot({ path: `${out}/gl-${name}-01.png` });
  if (throttle) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  }
  // pick: the centre of the screen should be a province (Europe fills the view)
  r.pick = await page.evaluate(() => {
    const el = document.querySelector('.map-wrap').getBoundingClientRect();
    return window.__mapgl?.pick(el.width / 2, el.height / 2) ?? null;
  });
  // pan timing: 20 pointer moves, time per frame
  const box = await page.$eval('.map-wrap', (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
  r.pan = await page.evaluate(async ({ box }) => {
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.releasePointerCapture = () => {};
    const wrap = document.querySelector('.map-wrap');
    const frame = () => new Promise((res) => requestAnimationFrame(() => res()));
    const ev = (type, x, y) => wrap.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'mouse', button: 0, buttons: 1 }));
    let x = box.x + box.w / 2;
    const y = box.y + box.h / 2;
    ev('pointerdown', x, y);
    const times = [];
    for (let i = 0; i < 20; i++) {
      x += 12;
      const t = performance.now();
      ev('pointermove', x, y);
      const handler = performance.now() - t;
      await frame();
      await frame();
      const st = window.__mapgl.stats() ?? { draw: 0, overlay: 0 };
      times.push(handler + st.draw + st.overlay);
    }
    ev('pointerup', x, y);
    times.sort((a, b) => a - b);
    return { cpuMedianMs: +times[10].toFixed(1), cpuP90Ms: +times[18].toFixed(1) };
  }, { box });
  // recolour timing: switch modes through the toolbar
  r.modes = {};
  const modes = await page.$$eval('.map-modes button, .map-modes option', (els) => els.map((e) => e.textContent.trim()));
  if (await page.$('.map-modes select')) {
    const values = await page.$$eval('.map-modes option', (els) => els.map((e) => e.value));
    for (const v of values) {
      const t = await page.evaluate(async (v) => {
        const sel = document.querySelector('.map-modes select');
        const t0 = performance.now();
        sel.value = v;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((res) => setTimeout(res, 50));
        return window.__mapgl.stats().recolor;
      }, v);
      r.modes[v] = +t.toFixed(1);
    }
  } else {
    const n = (await page.$$('.map-modes button')).length;
    for (let i = 0; i < n; i++) {
      const t = await page.evaluate(async (i) => {
        const b = document.querySelectorAll('.map-modes button')[i];
        const t0 = performance.now();
        b.click();
        await new Promise((res) => setTimeout(res, 50));
        return window.__mapgl.stats().recolor;
      }, i);
      r.modes[modes[i]] = +t.toFixed(1);
      await page.screenshot({ path: `${out}/gl-${name}-mode-${i}.png` });
    }
  }
  // tap a province → province panel (re-frame first: the pan test moved the map)
  await page.click('.map-zoom button[aria-label^="Enquadrar"]');
  await page.waitForTimeout(300);
  const at = await page.evaluate(() => window.__mapgl.screenOf('PROV_TURIN') ?? window.__mapgl.screenOf('PROV_PIEDMONT'));
  if (at) await page.mouse.click(at.x, at.y);
  else await page.mouse.click(box.x + box.w / 2, box.y + box.h / 2);
  await page.waitForTimeout(500);
  r.panelOpened = !!(await page.$('.sheet, .right.panel'));
  await page.screenshot({ path: `${out}/gl-${name}-02-click.png` });
  report[name] = r;
  await ctx.close();
}

await run('desktop', { viewport: { width: 1440, height: 900 } }, 0);
await run('phone', { ...devices['iPhone 13'] }, 4);
await browser.close();
writeFileSync(`${out}/map-gl.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
