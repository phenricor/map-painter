// Screenshot tour of every screen, desktop and phone, for the UI consistency review.
// Usage: BASE_URL=… node e2e/ui-tour.mjs <outDir> [desktop|phone|both] [save.json]
// Server: MP_FAKE_LLM=1 (audience/advisor answers). A save with a war (e.g. coalition) shows the war card.
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'test-results/tour';
const which = process.argv[3] ?? 'both';
const save = process.argv[4];
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const report = [];

async function tour(kind) {
  const scheme = process.env.DARK ? 'dark' : 'light';
  const ctx = kind === 'phone' ? await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2, colorScheme: scheme }) : await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => {
    // horizontal overflow is always a bug
    const over = await page.evaluate(() => {
      const w = document.documentElement.clientWidth;
      const bad = [];
      for (const el of document.querySelectorAll('.modal, .modal *, .sheet, .sheet *, .panel, .panel *')) {
        const r = el.getBoundingClientRect();
        // children of a sideways scroller (tabs) may extend past the edge by design
        let p = el.parentElement, scroller = false;
        while (p) { const ox = getComputedStyle(p).overflowX; if (ox === 'auto' || ox === 'scroll' || ox === 'hidden') { scroller = true; break; } p = p.parentElement; }
        if (el instanceof SVGElement) continue;
        if (r.width > 0 && !scroller && (r.right > w + 1 || r.left < -1) && getComputedStyle(el).position !== 'fixed') bad.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ').slice(0, 2).join('.')}`);
      }
      return [...new Set(bad)].slice(0, 6);
    });
    report.push(`${kind}/${name}${over.length ? `  OVERFLOW: ${over.join(', ')}` : ''}`);
    await page.screenshot({ path: `${out}/${kind}-${name}.png` });
  };
  const step = async (name, fn) => {
    try {
      await fn();
      await page.waitForTimeout(350);
      await shot(name);
    } catch (e) {
      report.push(`${kind}/${name}  FAILED: ${String(e.message).split('\n')[0]}`);
    }
  };
  const closeAll = async () => {
    for (let i = 0; i < 3; i++) {
      const x = await page.$('.modal-back .x, .modal .x');
      if (!x) break;
      await x.click().catch(() => {});
      await page.waitForTimeout(150);
    }
  };
  const resolveEvents = async () => {
    for (let k = 0; k < 6 && (await page.$('.modal.event')); k++) await page.click('.modal.event .choice >> nth=0', { timeout: 3000 }).catch(() => {});
  };
  const menu = async (label) => {
    if (kind === 'phone') {
      if (label === 'Diário' || label === 'Conselheiro') return page.click(`.bottombar button:has-text("${label}")`);
      await page.click('.bottombar [aria-label="Mais opções"]');
      await page.click(`.bb-menu button:has-text("${label}")`);
    } else await page.click(`.dock button[aria-label="${label}"]`);
  };

  await page.goto(base);
  await page.waitForSelector('.start-sheet', { timeout: 60000 });
  await step('01-start', async () => {});
  if (save) {
    await page.setInputFiles('.start-sheet input[type=file]', save);
  } else {
    if (kind === 'phone') await page.selectOption('.start-sheet select', 'SAR');
    else await page.click('#st-SAR');
    await page.click('.start-actions .btn.primary');
  }
  await page.waitForSelector('.topbar', { timeout: 30000 });
  if (await page.$('.tutorial')) await page.click('.tutorial .link');
  await page.waitForTimeout(600);
  await step('02-game', async () => {});
  if (await page.$('.amb-choice')) {
    await step('03-ambition-choose', async () => {
      if (kind === 'phone') await page.click('.bottombar button:has-text("Ambição"), .bottombar [aria-label*="mbição"]').catch(() => {});
    });
    await page.click('.amb-choice >> nth=0').catch(() => {});
  }
  await resolveEvents();
  await page.click('.tb-actions .btn.primary, .bb-turn').catch(() => {});
  await page.waitForTimeout(800);
  await resolveEvents();
  await step('04-ambition', async () => {});
  // state panel, every tab
  await page.click('.topbar .tb-state');
  await page.waitForSelector('.state .tabs');
  const tabs = await page.$$eval('.state .tabs button', (bs) => bs.map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim()));
  for (const [i, t] of tabs.entries()) await step(`10-state-${i}-${(t ?? '').replace(/\W+/g, '').slice(0, 12)}`, () => page.click(`.state .tabs button >> nth=${i}`));
  // diplomacy with a target, then its own panel and an audience
  await step('20-diplo-target', async () => {
    await page.click('.state .tabs button[aria-label="Diplomacia"]');
    await page.click('.diplo-filter button:has-text("Todos")').catch(() => {});
    await page.click('.diplo-list button:has-text("Toscana")');
  });
  await step('21-foreign-state', () => page.click('.diplo-target button:has-text("Ver Estado")'));
  await step('22-audience', async () => {
    await page.click('.panel-foot button:has-text("Audiência")');
    await page.waitForSelector('.audience');
  });
  await step('23-audience-reply', async () => {
    await page.fill('.aud-chat textarea', 'Somos vizinhos e falamos a mesma língua; unamos as alfândegas.');
    await page.click('.aud-chat button:has-text("Enviar")');
    await page.waitForSelector('.msg.them:not(.quiet)', { timeout: 20000 });
  });
  await step('24-audience-integration', async () => {
    // on the phone the controls fold into a summary line after the first reply
    if (kind === 'phone' && !(await page.isVisible('.aud-side label.field:has-text("Pauta") select'))) await page.click('.aud-side-wrap > summary');
    await page.selectOption('.aud-side label.field:has-text("Pauta") select', 'integrate');
  });
  await closeAll();
  await step('30-advisor', async () => {
    if (kind === 'phone') await page.click('.bottombar button:has-text("Conselheiro")');
    else await page.click('.dock button[aria-label="Conselheiro"]');
  });
  await step('31-advisor-reply', async () => {
    await page.fill('.advisor textarea, .right textarea', 'Como avanço na minha ambição?');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1500);
  });
  await closeAll();
  if (kind === 'phone') await page.click('.sheet .x, .sheet-close').catch(() => {});
  await step('40-editor-chat', () => menu('Intervenção'));
  await step('41-editor-manual', () => page.click('.tabs button:has-text("Manual")'));
  await closeAll();
  if (kind === 'phone') await page.click('.sheet .x, .sheet-close').catch(() => {});
  await step('50-diary', () => menu('Diário'));
  const dtabs = await page.$$eval('.diary .tabs button', (bs) => bs.length).catch(() => 0);
  for (let i = 1; i < dtabs; i++) await step(`5${i}-diary-tab${i}`, () => page.click(`.diary .tabs button >> nth=${i}`));
  await closeAll();
  await step('60-settings', () => menu('Configurações'));
  await closeAll();
  if (await page.$('.war-chip')) {
    await step('70-war', () => page.click('.war-chip'));
  }
  await step('80-province', async () => {
    const box = await page.$eval('svg.map, .map-wrap svg, .stage svg', (el) => { const r = el.getBoundingClientRect(); return { x: r.x + r.width * 0.42, y: r.y + r.height * 0.55 }; });
    await page.mouse.click(box.x, box.y);
  });
  report.push(`${kind} errors: ${errors.length ? errors.join(' | ') : 'none'}`);
  await ctx.close();
}

if (which === 'desktop' || which === 'both') await tour('desktop');
if (which === 'phone' || which === 'both') await tour('phone');
await browser.close();
console.log(report.join('\n'));
