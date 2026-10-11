// Spec 0.5.0 § 3 (economy flows): eco-1 … eco-9, eco-12. Each test names the acceptance criterion it checks.
import { describe, expect, it } from 'vitest';
import type { InvestOffer } from '@mp/shared';
import {
  Ctx,
  GameHost,
  Rng,
  computeEconomy,
  concessionBonus,
  debtLimit,
  debtView,
  drawConcession,
  interestParts,
  investmentCost,
  mineFactor,
  provinceProduction,
  provinceView,
  researchPoints,
  schoolsAfter,
  schoolsToReach,
  taxPreview,
  verifyReplay,
} from '../src/index';
import { ensureFiscal, fiscalOf } from '../src/systems/economy';
import { provinceVa } from '../src/systems/gdp';
const yieldToRunner = () => new Promise<void>((r) => setImmediate(r));

const host = (seed: string, player = 'SAR', settings: Record<string, unknown> = {}) => {
  const h = new GameHost();
  h.newGame({ seed, playerState: player, settings: { economyDetail: 'full', ...settings } });
  return h;
};
/** a province of the player where `kind` may be built, with the most people */
const provinceFor = (h: GameHost, kind: 'railway' | 'schools' | 'fortress' | 'university' | 'industry' | 'port') => {
  const me = h.state.meta.playerState;
  return new Ctx(h.state)
    .provincesOf(me)
    .map((p) => provinceView(h.state, p)!)
    .filter((v) => v.investments.find((i) => i.kind === kind && (!i.blocked || /Faltam/.test(i.blocked))))
    .sort((a, b) => b.population - a.population)[0]!;
};
/** restructure on the next month (debt above the limit) */
const forceRestructuring = (h: GameHost) => {
  const st = h.state.states[h.state.meta.playerState];
  st.debt = debtLimit(new Ctx(h.state), st.id) * 1.2 + 50;
  h.advance(1);
  const pe = h.state.pendingEvents.find((p) => p.event.id === 'system.restructuring')!;
  expect(pe).toBeDefined();
  return pe;
};

describe('eco-1 — the loan stays in the treasury', () => {
  it('borrowing up to the limit: next month the treasury keeps it (less the month’s net); with autoRepay, the old amortization', () => {
    for (const autoRepay of [false, true]) {
      const h = host('eco1', 'SAR', { autoRepay });
      const st = h.state.states.SAR;
      st.debt = 0;
      h.advance(1);
      const v = debtView(new Ctx(h.state), 'SAR');
      const top = v.borrow.find((o) => o.label === 'Tomar até o teto')!;
      expect(top.gains.join(' ')).toMatch(autoRepay ? /no tesouro/ : /fica lá até você usar ou pagar/);
      if (autoRepay) expect(top.losses.join(' ')).toMatch(/amortização automática devolve/);
      expect(h.act({ type: 'debt.borrow', amount: top.amount }).ok).toBe(true);
      const before = st.treasury;
      const debt = st.debt;
      h.advance(1);
      const net = st.income - st.expenses;
      if (!autoRepay) {
        expect(st.treasury).toBeCloseTo(before + net, 0);
        expect(st.debt).toBeCloseTo(debt, 5);
      } else {
        // the old behaviour: back to 6 months of income, the rest pays the debt
        expect(st.debt).toBeLessThan(debt - 1);
        expect(st.treasury).toBeCloseTo(st.income * 6, 0);
      }
    }
  });

  it('the AI keeps amortizing', () => {
    const h = host('eco1-ai');
    const ai = h.state.states.AUS;
    ai.debt = 100;
    ai.treasury = Math.max(10, ai.income * 30) + 200;
    h.advance(1);
    expect(ai.debt).toBeLessThan(100);
  });
});

describe('eco-2 — restructuring with the effects in view', () => {
  it('both choices list the real effects, and they match what resolveRestructuring applies', () => {
    const h = host('eco2');
    const pe = forceRestructuring(h);
    expect(pe.event.text).toMatch(/acima do que os banqueiros emprestam \([\d.]+\)/);
    const com = pe.event.choices.find((c) => c.id === 'commission')!;
    const rep = pe.event.choices.find((c) => c.id === 'repudiate')!;
    expect(com.tooltipEffects).toMatch(/alfândegas rendem metade por 10 anos/);
    expect(rep.tooltipEffects).toMatch(/dívida → 0/);
    expect(rep.tooltipEffects).toMatch(/juros ×1,4 por 20 anos/);
    expect(rep.tooltipEffects).toMatch(/sem empréstimos por 5 anos/);
    expect(rep.tooltipEffects).toMatch(/relações com .* −30/);
    const shown = Number(com.tooltipEffects!.match(/dívida [\d.]+ → ([\d.]+)/)![1].replace(/\./g, ''));
    // the commission: the debt the card shows
    const twin = host('eco2');
    const pe2 = forceRestructuring(twin);
    expect(h.act({ type: 'event.choose', uid: pe.uid, choiceId: 'commission' }).ok).toBe(true);
    expect(Math.round(h.state.states.SAR.debt)).toBe(shown);
    // repudiation: debt 0, the defaulter's mark, relations with the bankers −30
    const relBefore = new Ctx(twin.state).relation('SAR', 'GBR');
    expect(twin.act({ type: 'event.choose', uid: pe2.uid, choiceId: 'repudiate' }).ok).toBe(true);
    expect(twin.state.states.SAR.debt).toBe(0);
    expect(twin.state.states.SAR.defaulted).toBe(true);
    expect(new Ctx(twin.state).relation('SAR', 'GBR')).toBeLessThanOrEqual(relBefore - 29);
  });
});

describe('eco-3 — after the default', () => {
  it('repudiate, then borrow next month: refused with the date', () => {
    const h = host('eco3');
    const pe = forceRestructuring(h);
    h.act({ type: 'event.choose', uid: pe.uid, choiceId: 'repudiate' });
    h.advance(1);
    const r = h.act({ type: 'debt.borrow', amount: 5 });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/calote há menos de 5 anos: de novo em \p{L}+ de \d{4}/u);
    expect(debtView(new Ctx(h.state), 'SAR').borrowBlocked).toMatch(/de novo em/);
    // the Debt shows where the rate comes from
    expect(debtView(new Ctx(h.state), 'SAR').rateParts.some((p) => /marca de calote/.test(p.label))).toBe(true);
  });

  it('241 months later, the rate comes back without the ×1,4', () => {
    const h = host('eco3-late');
    const st = h.state.states.SAR;
    st.defaulted = true;
    st.flags.repudiated = h.state.meta.turn - 1;
    h.advance(1);
    const marked = interestParts(new Ctx(h.state), 'SAR');
    expect(marked.defaulted).toBeGreaterThan(0);
    st.flags.repudiated = h.state.meta.turn - 241;
    h.advance(1);
    expect(st.defaulted).toBeUndefined();
    const p = interestParts(new Ctx(h.state), 'SAR');
    expect(p.defaulted).toBe(0);
    // the month's rate (stability moved after the economy ran) carries no default mark
    expect(Math.abs(st.interestRate - p.total)).toBeLessThan(0.002);
    expect(h.act({ type: 'debt.borrow', amount: 5 }).ok).toBe(true);
  });
});

describe('eco-4 — one commission at a time', () => {
  it('after the forced commission, the voluntary one shows blocked with the end date', () => {
    const h = host('eco4');
    const pe = forceRestructuring(h);
    h.act({ type: 'event.choose', uid: pe.uid, choiceId: 'commission' });
    h.state.states.SAR.debt = Math.max(h.state.states.SAR.debt, 10);
    const v = debtView(new Ctx(h.state), 'SAR');
    const com = v.renegotiate.options.find((o) => o.id === 'commission')!;
    expect(com.blocked).toMatch(/As alfândegas já estão sob comissão até \p{L}+ de \d{4}/u);
    const end = h.state.meta.date.year + 10;
    expect(com.blocked).toMatch(new RegExp(`${end - 1}|${end}`));
    // the restructuring counts as a renegotiation: the term cannot be extended right away either
    expect(v.renegotiate.options.find((o) => o.id === 'extend')!.blocked).toMatch(/Renegociada há pouco/);
    expect(h.act({ type: 'debt.renegotiate', option: 'commission' }).ok).toBe(false);
  });
});

describe('eco-5 — cancel works; lost works warn', () => {
  it('cancelling with 11 of 18 months left gives back 0,5 × cost × 11/18', () => {
    const h = host('eco5');
    const st = h.state.states.SAR;
    st.treasury = 500;
    const pv = provinceFor(h, 'railway');
    expect(h.act({ type: 'invest', kind: 'railway', province: pv.id }).ok).toBe(true);
    const inv = st.investments.find((i) => i.province === pv.id && i.kind === 'railway')!;
    expect(inv.months).toBe(18);
    h.advance(7);
    expect(inv.monthsLeft).toBe(11);
    const before = st.treasury;
    const r = h.act({ type: 'invest.cancel', id: inv.id });
    expect(r.ok).toBe(true);
    expect(st.treasury - before).toBeCloseTo(0.5 * inv.cost * (11 / 18), 1);
    expect(st.investments.some((i) => i.id === inv.id)).toBe(false);
    expect(h.act({ type: 'invest.cancel', id: inv.id }).ok).toBe(false);
  });

  it('losing the province removes the works and warns', () => {
    const h = host('eco5-lost');
    const st = h.state.states.SAR;
    st.treasury = 500;
    const pv = provinceFor(h, 'schools');
    expect(h.act({ type: 'invest', kind: 'schools', province: pv.id }).ok).toBe(true);
    const p = h.state.provinces[pv.id];
    p.owner = 'AUS';
    p.controller = 'AUS';
    const r = h.advance(1);
    expect(st.investments.some((i) => i.province === pv.id)).toBe(false);
    expect(r.ticker.some((t) => /^Obra perdida: escolas de .+ ficou com .+ junto com a província\./.test(t.text))).toBe(true);
  });
});

describe('eco-6 — investing without money; offers worth having', () => {
  it('the button says what is missing, and the shortcut borrows it and invests', () => {
    const h = host('eco6');
    const st = h.state.states.SAR;
    st.debt = 0;
    const pv0 = provinceFor(h, 'railway');
    const cost = pv0.investments.find((i) => i.kind === 'railway')!.cost;
    st.treasury = cost - 12.4;
    const i = provinceView(h.state, pv0.id)!.investments.find((x) => x.kind === 'railway')!;
    expect(i.blocked).toBe('Faltam 13 no tesouro.');
    expect(i.borrow).toBe(13);
    const plain = h.act({ type: 'invest', kind: 'railway', province: pv0.id });
    expect(plain.ok).toBe(false);
    expect(plain.text).toBe('Faltam 13 no tesouro.');
    const r = h.act({ type: 'invest', kind: 'railway', province: pv0.id, borrow: true });
    expect(r.ok).toBe(true);
    expect(st.debt).toBeGreaterThan(12.4);
    expect(st.debt).toBeLessThan(13.5);
    expect(st.investments.some((x) => x.province === pv0.id && x.kind === 'railway')).toBe(true);
  });

  it('in 120 simulated months of a state with a good climate, an offer of a new kind comes; signing applies its effect', { timeout: 120_000 }, async () => {
    const h = host('eco6-climate');
    const st = h.state.states.SAR;
    let found: InvestOffer | undefined;
    for (let m = 0; m < 120 && !found; m++) {
      if (m % 12 === 0) await yieldToRunner();
      st.stability = 80;
      st.debt = Math.max(st.debt, 50);
      st.treasury = Math.max(st.treasury, st.income * 8);
      h.advance(1);
      found = st.offers?.find((o) => o.concession);
      // keep the slots open for new proposals
      if (!found) st.offers = [];
    }
    expect(found, 'a concession offer within 120 months').toBeDefined();
    st.treasury = Math.max(st.treasury, found!.share + 10);
    expect(h.act({ type: 'offer.accept', id: found!.id }).ok).toBe(true);
    expect(st.concessions?.some((c) => c.offer === found!.id)).toBe(true);
    expect(st.offers?.some((o) => o.id === found!.id) ?? false).toBe(false);
  });

  it('each new kind has its own effect and political price', () => {
    const h = host('eco6-kinds', 'SAR');
    const s = h.state;
    const st = s.states.SAR;
    st.debt = 200;
    st.treasury = 1000;
    st.netTrend = 30;
    const ctx = new Ctx(s);
    // the tax rate on the GDP is fixed at the first tick (pib-4)
    ensureFiscal(ctx);
    // mining (foreign capital): extraction +40% (spec 0.10.0 pib-2), a remittance, the investor's influence
    const mine = drawConcession(ctx, 'SAR', new Rng('m'), 'foreign', 'GBR', 30, 'mining')!;
    expect(mine).toBeTruthy();
    const pid = mine.provinces[0];
    const prod = provinceProduction(ctx, pid);
    const va = provinceVa(ctx, pid);
    const ext = va.base.va.ext * va.drag * fiscalOf(ctx, 'SAR');
    expect(ext).toBeGreaterThan(0);
    const inf = st.influence?.GBR ?? 0;
    st.offers = [mine];
    expect(h.act({ type: 'offer.accept', id: mine.id }).ok).toBe(true);
    expect(mineFactor(new Ctx(s), pid)).toBeCloseTo(1.4, 6);
    expect(provinceProduction(new Ctx(s), pid)).toBeCloseTo(prod + 0.4 * ext, 4);
    expect(st.contracts!.some((c) => c.offer === mine.id && c.kind === 'remit' && c.perMonth > 0)).toBe(true);
    expect(st.influence!.GBR).toBeCloseTo(inf + 10, 5);
    // national bank: interest −0,5 point
    const before = interestParts(new Ctx(s), 'SAR').total;
    const bank = drawConcession(new Ctx(s), 'SAR', new Rng('b'), 'national', undefined, 30, 'bank')!;
    st.offers = [bank];
    expect(h.act({ type: 'offer.accept', id: bank.id }).ok).toBe(true);
    expect(interestParts(new Ctx(s), 'SAR').bank).toBeCloseTo(-0.005, 6);
    expect(interestParts(new Ctx(s), 'SAR').total).toBeCloseTo(before - 0.005, 6);
    // telegraph: research and front supply once the line is up
    // the telegraph comes from 1846 on
    s.meta.date = { ...s.meta.date, year: 1850 };
    const tel = drawConcession(new Ctx(s), 'SAR', new Rng('t'), 'national', undefined, 30, 'telegraph')!;
    st.offers = [tel];
    const rp = researchPoints(new Ctx(s), 'SAR');
    expect(h.act({ type: 'offer.accept', id: tel.id }).ok).toBe(true);
    expect(concessionBonus(new Ctx(s), 'SAR', 'research')).toBe(0);
    s.meta.turn += tel.months;
    expect(concessionBonus(new Ctx(s), 'SAR', 'research')).toBeCloseTo(0.06, 6);
    expect(concessionBonus(new Ctx(s), 'SAR', 'supply')).toBeCloseTo(0.04, 6);
    expect(researchPoints(new Ctx(s), 'SAR')).toBeGreaterThan(rp);
    s.meta.turn -= tel.months;
  });

  it('a shipping company raises the customs (and colonial trade)', () => {
    const h = host('eco6-ship', 'POR');
    const s = h.state;
    const st = s.states.POR;
    h.advance(1);
    expect(st.incomeBreakdown!.tarifas).toBeGreaterThan(0);
    st.treasury = 1000;
    const ship = drawConcession(new Ctx(s), 'POR', new Rng('s'), 'national', undefined, 30, 'shipping')!;
    expect(ship).toBeTruthy();
    st.offers = [ship];
    const tar = st.incomeBreakdown!.tarifas;
    expect(h.act({ type: 'offer.accept', id: ship.id }).ok).toBe(true);
    computeEconomy(new Ctx(s), true, 'POR');
    expect(st.incomeBreakdown!.tarifas / tar).toBeGreaterThan(1.12);
    expect(st.incomeBreakdown!.tarifas / tar).toBeLessThan(1.18);
    expect(st.contracts!.some((c) => c.offer === ship.id && c.kind === 'guarantee')).toBe(true);
  });
});

describe('eco-7 — taxes and tariff with a preview', () => {
  it('the high-tax preview shows the revenue computed dry, matching the next month (±0,1)', { timeout: 60_000 }, () => {
    const a = host('eco7');
    const b = host('eco7');
    a.advance(1);
    b.advance(1);
    const pv = taxPreview(a.state)!;
    const high = pv.tax.find((t) => t.level === 'high')!;
    expect(high.current).toBe(false);
    const line = high.gains.find((g) => /\/mês$/.test(g))!;
    const shown = Number(line.match(/([+−])([\d,]+)\/mês/)![2].replace(',', '.')) * (line.startsWith('−') ? -1 : 1);
    expect(high.losses.join(' ')).toMatch(/após 24 meses: agitação \+10/);
    a.act({ type: 'tax.set', level: 'high' });
    a.advance(1);
    b.advance(1);
    const na = a.state.states.SAR.income - a.state.states.SAR.expenses;
    const nb = b.state.states.SAR.income - b.state.states.SAR.expenses;
    expect(Math.abs(na - nb - shown)).toBeLessThanOrEqual(0.1);
  });

  it('a tariff level that is not the neighbour is disabled; the neighbour goes to the chamber', () => {
    const h = host('eco7-tariff');
    const st = h.state.states.SAR;
    expect(st.politics).toBeDefined();
    st.tariffLevel = 'low';
    const pv = taxPreview(h.state)!;
    expect(pv.tariff[2].blocked).toMatch(/Um nível por vez/);
    // spec 0.11.0: the step opens a bill (at court for an absolute monarchy)
    expect(pv.tariff[1].label).toBe('Abrir pauta: média');
    expect(pv.tariff[1].chamber).toMatch(/pauta|veta/);
  });
});

describe('eco-8 — tribute among the expenses', () => {
  it('a vassal: income − expenses shown = the real change of the treasury (±0,1)', () => {
    const h = host('eco8');
    const s = h.state;
    const st = s.states.SAR;
    st.overlord = 'AUS';
    if (!s.states.AUS.vassals.includes('SAR')) s.states.AUS.vassals.push('SAR');
    st.debt = 0;
    st.treasury = 50;
    h.advance(1);
    const t0 = st.treasury;
    h.advance(1);
    expect(st.expenseBreakdown!.tributo).toBeGreaterThan(0);
    expect(Math.abs(st.treasury - t0 - (st.income - st.expenses))).toBeLessThanOrEqual(0.1);
  });
});

describe('eco-9 — works say what they deliver', () => {
  it('schools, university and fortress show numbers computed by the engine', () => {
    const h = host('eco9');
    const s = h.state;
    const ctx = new Ctx(s);
    const pid = provinceFor(h, 'schools').id;
    const p = s.provinces[pid];
    p.literacy = 0.24;
    const sc = provinceView(s, pid)!.investments.find((i) => i.kind === 'schools')!;
    const after = schoolsAfter(p);
    expect(sc.effect).toContain(`alfabetização 24% → ${Math.round(after * 100)}% em 12 meses`);
    expect(sc.effect).toContain(`faltam ~${schoolsToReach(p, 0.3)} programa`);
    const uni = provinceView(s, pid)!.investments.find((i) => i.kind === 'university')!;
    const s2 = { ...s, provinces: { ...s.provinces, [pid]: { ...p, university: (p.university ?? 0) + 1 } } };
    const d = researchPoints(new Ctx(s2), 'SAR') - researchPoints(ctx, 'SAR');
    expect(uni.effect).toBe(`+${String(Math.round(d * 10) / 10).replace('.', ',')} de pesquisa por mês`);
    const fort = provinceView(s, pid)!.investments.find((i) => i.kind === 'fortress')!;
    expect(fort.effect).toMatch(new RegExp(`^nível ${p.fortLevel} → ${p.fortLevel + 1}`));
  });
});

describe('eco-12 — priorities with cost and effect', () => {
  it('full mode with infrastructure High: the railway costs 15% less and finishes sooner; the allotment is an expense', () => {
    const h = host('eco12');
    const st = h.state.states.SAR;
    st.treasury = 500;
    const pid = provinceFor(h, 'railway').id;
    const normal = investmentCost(new Ctx(h.state), 'SAR', 'railway', pid);
    h.act({ type: 'budget.set', priorities: { ...st.budgetPriorities, infrastructure: 2 } });
    const cheap = investmentCost(new Ctx(h.state), 'SAR', 'railway', pid);
    expect(cheap).toBeLessThanOrEqual(Math.round(normal * 0.85) + 1);
    expect(cheap).toBeGreaterThanOrEqual(Math.round(normal * 0.85) - 1);
    expect(h.act({ type: 'invest', kind: 'railway', province: pid }).ok).toBe(true);
    const inv = st.investments.find((i) => i.province === pid)!;
    expect(inv.monthsLeft).toBeLessThan(18);
    h.advance(1);
    expect(st.expenseBreakdown!.obras).toBeCloseTo(2, 5);
  });

  it('simple mode: starting works on its own, the government warns', { timeout: 60_000 }, () => {
    // spec 0.8.0 gab-5: with a cabinet the works are the Finance minister's, in the council; without one (autopilot),
    // the government starts them as before and says so
    const h = host('eco12-simple', 'SAR', { economyDetail: 'simple' });
    h.state.meta.autopilot = true;
    const st = h.state.states.SAR;
    let warned = false;
    for (let m = 0; m < 24 && !warned; m++) {
      st.treasury = Math.max(st.treasury, st.income * 30);
      const r = h.advance(1);
      warned = r.ticker.some((t) => /^O governo iniciou: .+ em .+ \(custo \d+\)\.$/.test(t.text));
    }
    expect(warned).toBe(true);
    expect(st.investments.some((i) => i.auto)).toBe(true);
  });

  it('simple mode with a cabinet: the council starts the works, never the old autoInvest too', { timeout: 60_000 }, () => {
    const h = host('eco12-cabinet', 'SAR', { economyDetail: 'simple' });
    const st = h.state.states.SAR;
    const seen = new Set<string>();
    for (let m = 0; m < 12; m++) {
      st.treasury = Math.max(st.treasury, st.income * 30);
      const r = h.advance(1);
      expect(r.ticker.some((t) => /^O governo iniciou/.test(t.text))).toBe(false);
      for (const i of st.investments) seen.add(i.id);
    }
    expect(seen.size).toBeGreaterThan(0);
  });
});

describe('spec 0.5.0 § 3 — new actions are logged and replay', () => {
  it('invest with a loan and invest.cancel replay to the same game', { timeout: 60_000 }, () => {
    const h = host('eco-replay');
    const st = h.state.states.SAR;
    const pid = provinceFor(h, 'railway').id;
    h.advance(1);
    expect(h.act({ type: 'invest', kind: 'railway', province: pid, borrow: true }).ok).toBe(true);
    h.advance(2);
    const inv = st.investments.find((i) => i.province === pid && i.kind === 'railway')!;
    expect(h.act({ type: 'invest.cancel', id: inv.id }).ok).toBe(true);
    h.act({ type: 'settings.set', settings: { autoRepay: true } });
    h.advance(2);
    expect(verifyReplay(h.state).ok).toBe(true);
  });
});
