// Spec 0.17.0 (screens redone in 0.17.1 as in the prototype) on a phone: Política › Governo (cabinet, program, agenda),
// Grupos (approval and grudge, subgroups bar, the group's face and sheet with the ladder), Partidos (cohesion, inside
// the party), Leis (pillar sub-tabs, rows with faces; the options modal with effects: pick one, the footer opens the
// bill), and the Interior's policy for the subgroups in the Cabinet. No screen scrolls sideways and no page error.
// Usage: BASE_URL=… node e2e/politics-0170.mjs [outDir]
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
const shot = (n) => (process.env.SHOTS ? page.screenshot({ path: `${out}/pol17-${n}.png` }).catch(() => {}) : undefined);

const ALLOWED = ['tabs', 'hscroll', 'k-subtabs', 'pol-tabs'];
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
    for (const e of document.querySelectorAll('.sheet *, .modal *, .modal')) {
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
    await page.screenshot({ path: `${out}/pol17-hscroll-${where.replace(/\W+/g, '-')}.png` });
  }
}
const openAll = () => page.$$eval('.sheet details, .modal details', (ds) => ds.forEach((d) => (d.open = true)));
const closeModals = async () => {
  for (let k = 0; k < 5 && (await page.$('.modal')); k++) {
    if (await page.$('.modal.event')) await page.click('.modal.event .choice >> nth=0').catch(() => {});
    else await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
};
const sheet = async () => {
  if (!(await page.$('.sheet .tabs [role="tab"]'))) {
    await closeModals();
    await page.click('.country-strip .cs-open');
    await page.waitForSelector('.sheet .tabs [role="tab"]', { timeout: 10000 });
  }
};
const tab = async (label) => {
  await closeModals();
  await sheet();
  await page.click(`.sheet .tabs [role="tab"][aria-label^="${label}"]`);
  await page.waitForTimeout(250);
};
const pol = async (label) => {
  await tab('Política');
  await page.click(`.pol-tabs button:has-text("${label}")`);
  await page.waitForTimeout(250);
};
const expect = (what, ok, detail = '') => {
  if (!ok) errors.push(`${what}${detail ? `: ${detail}` : ''}`);
  else notes.push(`ok ${what}`);
};

try {
  await page.goto(base + '?svg');
  await page.waitForSelector('.start-sheet', { timeout: 60000 });
  await page.selectOption('.state-pick select', process.env.STATE ?? 'GBR');
  await page.click('.start-actions .btn.primary');
  await page.waitForSelector('.country-strip', { timeout: 30000 });
  if (await page.$('.tutorial')) await page.click('.tutorial .link');

  // ui-3: Governo
  await pol('Governo');
  await openAll();
  const gov = (await page.textContent('.politics').catch(() => '')) ?? '';
  expect('Governo: the agenda', /Agenda do governo/.test(gov), gov.slice(0, 200));
  expect('Governo: the program', /Programa de/.test(gov), gov.slice(0, 200));
  await check('Governo');
  await shot('governo');

  // ui-2: Grupos — grudge meter, subgroups bar, a face; the sheet with the leader card and the subgroups
  await pol('Grupos');
  expect('Grupos: grudge meters', (await page.$$('.pol-group .pl-meter')).length >= 4);
  expect('Grupos: a subgroups bar', (await page.$$('.pol-group .pl-fbar')).length >= 1);
  await check('Grupos');
  await shot('grupos');
  await page.click('.pol-group >> nth=0');
  await page.waitForTimeout(400);
  await openAll();
  const gs = (await page.textContent('.politics').catch(() => '')) ?? '';
  expect('Grupo: leader card', !!(await page.$('.pl-leader')), gs.slice(0, 200));
  expect('Grupo: rancor, subgroups and the ladder', /rancor/i.test(gs) && /Subgrupos/.test(gs) && /A escada/.test(gs), gs.slice(0, 200));
  await check('Grupo');
  await shot('grupo');
  // v-acordo: the will against what is needed
  if (await page.$('.politics .pl-acts .btn.primary')) {
    await page.click('.politics .pl-acts .btn.primary');
    await page.waitForSelector('.internal-audience', { timeout: 10000 });
    await page.click('.internal-audience .ia-opts input[type="radio"] >> nth=0');
    await page.waitForTimeout(600);
    expect('Acordo: will against needed', !!(await page.$('.internal-audience .pl-deal')));
    await check('acordo');
    await shot('acordo');
    await closeModals();
  }

  // ui-1: Partidos — cohesion in the party row; inside the party
  await pol('Partidos');
  await openAll();
  expect('Partidos: cohesion meters', (await page.$$('.pl-party .pl-meter')).length >= 2);
  await check('Partidos');
  await page.click('.pl-party >> nth=0');
  await page.waitForTimeout(400);
  await openAll();
  const ps = (await page.textContent('.politics').catch(() => '')) ?? '';
  expect('Partido: inside', /Alas/.test(ps) && /disciplina/.test(ps) && /Guerra e países/.test(ps), ps.slice(0, 200));
  await check('Partido');
  await shot('partido');

  // leg-3: Leis — the options modal; picking an option enables the footer
  await pol('Leis');
  await check('Leis');
  expect('Leis: pillar sub-tabs', (await page.$$('.politics .k-subtabs button')).length === 3);
  expect('Leis: faces for and against', (await page.$$('.pl-lawrow .pl-fchip')).length >= 4);
  await shot('leis');
  await page.click('.pl-lawrow >> nth=0');
  await page.waitForSelector('.modal.law-options .pl-opt', { timeout: 15000 });
  await openAll();
  await check('opções da lei');
  const n = (await page.$$('.modal.law-options .pl-opt')).length;
  expect('Leis: every option listed', n >= 3, String(n));
  expect('Leis: options with effects', (await page.$$('.modal.law-options .pl-eff')).length >= 2);
  const pick = await page.$('.modal.law-options .pl-opt:not(.now):not(.off)');
  if (pick) {
    await pick.click();
    const foot = await page.$('.modal.law-options .modal-foot .btn.primary');
    expect('Leis: the footer opens the bill', !!foot && !(await foot.isDisabled()));
  }
  await shot('lei-opcoes');
  await closeModals();

  // sub-5: the Interior's policy for the subgroups
  await tab('Administração');
  const cards = await page.$$('.cabinet .cab-card');
  let found = false;
  for (let i = 0; i < cards.length && !found; i++) {
    if (!(await page.$('.cabinet .cab-card'))) await tab('Administração');
    await page.click(`.cabinet .cab-card >> nth=${i}`);
    await page.waitForSelector('.modal', { timeout: 10000 });
    if (await page.$('.modal .cab-gp')) {
      found = true;
      await check('ficha do Interior');
      await page.click('.modal .cab-gp >> nth=0');
      await page.waitForTimeout(400);
      const t = (await page.textContent('.modal .pl-options').catch(() => '')) ?? '';
      expect('Interior: Equilíbrio first', /Equilíbrio/.test(t), t.slice(0, 160));
      await check('escolher a quem favorecer');
      await shot('interior');
    }
    await closeModals();
  }
  expect('Interior: the policy for the groups', found);

} catch (e) {
  errors.push(`flow: ${e.message}`);
  await page.screenshot({ path: `${out}/pol17-error.png` }).catch(() => {});
}

await browser.close();
for (const n of notes) console.log(n);
if (errors.length) {
  console.error(`FAIL (${errors.length})\n${errors.join('\n')}`);
  process.exit(1);
}
console.log('politics-0170: ok');
