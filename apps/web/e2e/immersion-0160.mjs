// Spec 0.16.0 on a phone: the Corte tab (esteem modal, a marriage when there is one), a war declared in the third month
// opens its scene (Esc or Continuar closes it), a year later the New Year edition is in the Diário (Jornal, a paper
// switch, the facts), the Cartas (a petition modal when one came) and the Vidas (a life's modal); the edition and the
// petitions are in the alerts. No screen scrolls sideways and no page error.
// Usage: BASE_URL=… node e2e/immersion-0160.mjs [outDir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'test-results';
const base = process.env.BASE_URL ?? 'http://localhost:8787/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
const errors = [];
const notes = [];
page.on('pageerror', (e) => errors.push(e.message));
const shot = (n) => (process.env.SHOTS ? page.screenshot({ path: `${out}/imm-${n}.png` }).catch(() => {}) : undefined);

// the same rule as no-hscroll.mjs, over the scene too
const ALLOWED = ['tabs', 'hscroll', 'k-subtabs', 'paperpick'];
async function check(where) {
  await page.waitForTimeout(250);
  const bad = await page.evaluate((ALLOWED) => {
    const vw = window.innerWidth;
    const inAllowed = (e) => {
      for (let x = e; x; x = x.parentElement) if (ALLOWED.some((c) => x.classList?.contains(c))) return true;
      return false;
    };
    const out = [];
    if (document.documentElement.scrollWidth > vw + 1) out.push(`document ${document.documentElement.scrollWidth} > ${vw}`);
    for (const e of document.querySelectorAll('.sheet *, .modal *, .modal, .scene-overlay *')) {
      if (inAllowed(e) || e.closest('svg')) continue;
      const cs = getComputedStyle(e);
      if (/(auto|scroll|hidden)/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth >= 40 && !/ellipsis/.test(cs.textOverflow)) out.push(`scroller ${e.tagName}.${String(e.className).slice(0, 40)} ${e.scrollWidth}>${e.clientWidth}`);
      const r = e.getBoundingClientRect();
      if (r.width > 0 && r.right > vw + 1 && cs.position !== 'fixed') out.push(`past the screen ${e.tagName}.${String(e.className).slice(0, 40)} right ${Math.round(r.right)}`);
    }
    return [...new Set(out)].slice(0, 6);
  }, ALLOWED);
  if (bad.length) {
    errors.push(`${where}: ${bad.join(' | ')}`);
    await page.screenshot({ path: `${out}/imm-hscroll-${where.replace(/\W+/g, '-')}.png` });
  }
}
const closeEvents = async () => {
  for (let k = 0; k < 8 && (await page.$('.modal.event')); k++) await page.click('.modal.event .choice >> nth=0', { timeout: 3000 }).catch(() => {});
};
const closeModals = async () => {
  for (let k = 0; k < 6 && (await page.$('.modal, .scene-overlay')); k++) {
    if (await page.$('.scene-overlay')) await page.click('.scene-go .btn').catch(() => {});
    else if (await page.$('.modal.minutes .modal-head button')) await page.click('.modal.minutes .modal-head button').catch(() => {});
    else if (await page.$('.modal.event')) await closeEvents();
    else await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
};
const idle = async () => {
  await page.waitForFunction(() => !document.querySelector('.bb-play.working'), null, { timeout: 90000 });
  await page.waitForTimeout(300);
};
let scene = null;
/** a month; a scene that opens is checked once and closed */
const date = async () => ((await page.textContent('.tb-date').catch(() => '')) ?? '').trim();
const month = async () => {
  await closeModals();
  const d0 = await date();
  await page.click('.bb-turn');
  await page.waitForTimeout(300);
  await idle();
  // an event that asks for a decision holds the month: answer it and tap again
  for (let k = 0; k < 4 && (await date()) === d0; k++) {
    await closeModals();
    await page.click('.bb-turn');
    await page.waitForTimeout(300);
    await idle();
  }
  if ((await date()) === d0) errors.push(`month: stuck at ${d0}`);
  await page.waitForTimeout(400);
  if (await page.$('.scene-overlay')) {
    if (!scene) {
      scene = { date: await date(), title: (await page.textContent('.scene-overlay h2'))?.trim(), facts: (await page.textContent('.scene-overlay .scene-facts'))?.trim(), text: (await page.textContent('.scene-overlay .scene-txt'))?.length ?? 0 };
      await check('cena');
      await shot('scene');
      // Esc closes it, and nothing under it
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
      if (await page.$('.scene-overlay')) errors.push('scene: Esc did not close it');
    } else await page.click('.scene-go .btn').catch(() => {});
  }
  await closeEvents();
};
const sheetTab = async (label) => {
  await closeModals();
  if (!(await page.$('.sheet .tabs [role="tab"]'))) {
    await page.click('.country-strip .cs-open');
    await page.waitForSelector('.sheet .tabs [role="tab"]', { timeout: 10000 });
  }
  await page.click(`.sheet .tabs [role="tab"][aria-label^="${label}"]`);
  await page.waitForTimeout(300);
};
const diary = async (label) => {
  await closeModals();
  await page.click('.bottombar [aria-label="Diário"]');
  await page.waitForSelector('.modal.diary', { timeout: 10000 });
  await page.click(`.modal.diary .tabs [role="tab"]:has-text("${label}")`);
  await page.waitForTimeout(400);
};

try {
  await page.goto(base + '?svg');
  await page.waitForSelector('.start-sheet', { timeout: 60000 });
  await page.selectOption('.state-pick select', 'ESP');
  await page.click('.start-actions .btn.primary');
  await page.waitForSelector('.country-strip', { timeout: 30000 });
  if (await page.$('.tutorial')) await page.click('.tutorial .link');

  // est-1 / fam-1: the Corte tab — the ruler, the esteem (its modal with the parts), the family
  await sheetTab('Corte');
  await page.waitForSelector('.court-tab .court-person', { timeout: 10000 }).catch(() => errors.push('court: the tab did not render its family'));
  if (!(await page.$('.court-tab .court-ruler'))) errors.push('court: no ruler');
  if ((await page.$$('.court-tab .court-person')).length < 2) errors.push('court: fewer than 2 people in the family');
  await check('Corte');
  await shot('court');
  await page.click('.court-tab .court-esteem');
  await page.waitForSelector('.modal .parts', { timeout: 10000 }).catch(() => errors.push('court: the esteem modal did not show its parts'));
  await check('Corte › estima');
  await closeModals();
  if (await page.$('.court-tab .court-wed')) {
    await page.click('.court-tab .court-wed >> nth=0');
    await page.waitForSelector('.modal', { timeout: 10000 });
    await check('Corte › casamento');
    await shot('marriage');
    await closeModals();
  } else notes.push('court: nobody of age to marry');

  // cen-1: two quiet months (no scene at the start), then a war on Portugal: the month opens its scene
  await month();
  await month();
  await sheetTab('Diplomacia');
  await page.click('.diplo-view button:has-text("Estados")').catch(() => {});
  await page.click('.diplo-filter button:has-text("Todos")').catch(() => {});
  await page.click('.diplo-list .diplo-row:has-text("Portugal")');
  await page.click('.diplo-target .k-subtabs button:has-text("Guerra")');
  await page.click('.declare-war .btn.danger');
  await page.click('.declare-war .btn.danger:has-text("Confirmar")');
  await page.waitForTimeout(500);
  await closeModals();
  await month();
  if (!scene) errors.push('scene: the declaration of war opened no scene');
  else if (!scene.title || scene.text < 60 || !/declara guerra/.test(scene.facts ?? '')) errors.push(`scene: not the declaration's (${JSON.stringify(scene)})`);

  // jor-5: past the next January, when the edition comes out
  for (let k = 0; k < 16 && !/fevereiro de 1841/.test(await date()); k++) await month();
  if (!/fevereiro de 1841/.test(await date())) errors.push(`month: did not reach February 1841 (${await date()})`);
  await closeModals();

  // the alerts list the edition (and any petition)
  await page.click('.bottombar [data-item="alerts"]').catch(() => {});
  await page.waitForTimeout(400);
  const alerts = await page.$$eval('.alert', (xs) => xs.map((x) => x.textContent ?? ''));
  if (!alerts.some((t) => /edi[çc][ãa]o|jornal/i.test(t))) errors.push(`alerts: the edition is not there (${alerts.length} alerts)`);
  await closeModals();

  // pov-1 / jor-5: the Diário opens on the Jornal; the edition, another paper, the facts
  await closeModals();
  await page.click('.bottombar [aria-label="Diário"]');
  await page.waitForSelector('.modal.diary', { timeout: 10000 });
  await page.waitForTimeout(400);
  if (!(await page.$('.modal.diary .tabs [role="tab"][aria-selected="true"]:has-text("Jornal")'))) errors.push('press: the Diário does not open on the Jornal');
  if (!(await page.$('.press-page .news-head'))) errors.push('press: no headline');
  const papers = (await page.$$('.press-page .paperpick button')).length;
  if (papers < 2) errors.push(`press: ${papers} paper(s)`);
  await check('Diário › Jornal');
  await shot('press');
  if (papers > 1) {
    const h1 = await page.textContent('.press-page .news-name');
    await page.click('.press-page .paperpick button >> nth=1');
    await page.waitForTimeout(300);
    if ((await page.textContent('.press-page .news-name')) === h1) errors.push('press: switching papers did not change the masthead');
    await check('Diário › Jornal › outro');
  }
  const factBtn = await page.$('.press-page button:has-text("fatos"), .press-page button:has-text("Fatos")');
  if (factBtn) {
    await factBtn.click();
    await page.waitForTimeout(300);
    await check('Diário › Jornal › fatos');
  }

  // let-1 / pet-1: the Cartas; a petition opens its modal
  await diary('Cartas');
  if (!(await page.$('.letters-page'))) errors.push('letters: the page did not render');
  await check('Diário › Cartas');
  await shot('letters');
  if (await page.$('.letters-page .petition-row')) {
    await page.click('.letters-page .petition-row >> nth=0');
    await page.waitForSelector('.modal .purpose-opts', { timeout: 10000 }).catch(() => errors.push('petition: the modal has no answers'));
    await check('Diário › Cartas › petição');
    await shot('petition');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
  } else notes.push('letters: no petition came this year');

  // vid-1: the Vidas, three people, a life's modal
  await diary('Vidas');
  const lives = (await page.$$('.lives-page .life-row')).length;
  if (lives < 3) errors.push(`lives: ${lives} lives listed`);
  await check('Diário › Vidas');
  await shot('lives');
  if (lives) {
    await page.click('.lives-page .life-row >> nth=0');
    await page.waitForTimeout(400);
    await check('Diário › Vidas › vida');
    await shot('life');
  }
} catch (e) {
  errors.push(`aborted: ${String(e.message).split('\n')[0]}`);
  await page.screenshot({ path: `${out}/imm-abort.png` });
}
console.log(JSON.stringify({ scene, notes, errors }, null, 1));
await browser.close();
if (errors.length) process.exit(1);
