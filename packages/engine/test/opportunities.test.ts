// Private investment offers (docs/03 § 2.6): sized to what the country can pay, expiring by the projected net,
// more or less frequent by the investment climate, and binding contracts once signed.
import { describe, expect, it } from 'vitest';
import { ensureFiscal } from '../src/systems/economy';
import type { GameState, InvestOffer } from '@mp/shared';
import { Ctx, GameHost, Rng, acceptance, acceptOffer, computeEconomy, contractPayments, drawOffer, investmentAllowed, investmentClimate, investmentGain, offerPayback, opportunitiesMonthly, stepInPlace } from '../src/index';
import { fresh, run, runAsync } from './helpers';
// long synchronous loops yield, so the vitest worker answers its runner (RPC timeout on CI)
const yieldToRunner = () => new Promise<void>((r) => setImmediate(r));

const P = 'SAR';

/** Monthly net with every expense: what computeEconomy would book. */
function netOf(ctx: Ctx, id: string): number {
  computeEconomy(ctx, true);
  return ctx.s.states[id].income - ctx.s.states[id].expenses;
}

function draws(s: GameState, id: string, n: number): InvestOffer[] {
  const ctx = new Ctx(s);
  const out: InvestOffer[] = [];
  for (let i = 0; i < n; i++) {
    const o = drawOffer(ctx, id, new Rng(`draw/${i}`));
    if (o) out.push(o);
  }
  return out;
}

describe('investment offers', () => {
  it('the projected gain is exactly what the economy books once the works are done', () => {
    const s = fresh('opp-gain', P);
    const ctx = new Ctx(s);
    // the tax rate on the GDP is fixed at the first tick (spec 0.10.0 pib-4)
    ensureFiscal(ctx);
    for (const kind of ['railway', 'industry', 'port'] as const) {
      const pid = ctx.provincesOf(P).find((p) => !investmentAllowed(ctx, P, kind, p));
      if (!pid) continue;
      const gain = investmentGain(ctx, P, kind, pid);
      const before = netOf(ctx, P) + s.states[P].expenseBreakdown!.exercito + s.states[P].expenseBreakdown!.marinha + s.states[P].expenseBreakdown!.juros;
      const p = s.provinces[pid];
      const saved = { ...p };
      if (kind === 'railway') p.infrastructure++;
      if (kind === 'industry') p.industry++;
      if (kind === 'port') p.development++;
      // the works are booked the next month, in a new context (spec 0.10.0: the month's GDP is read once per context)
      const after = netOf(new Ctx(s), P) + s.states[P].expenseBreakdown!.exercito + s.states[P].expenseBreakdown!.marinha + s.states[P].expenseBreakdown!.juros;
      Object.assign(p, saved);
      expect(gain).toBeGreaterThan(0);
      // income and expenses are booked to the cent; a railway also lends the state's capacity its reach, which the
      // estimate leaves out (docs/DECISIONS "Ganho de uma ferrovia")
      expect(Math.abs(after - before - gain)).toBeLessThan(kind === 'railway' ? 0.03 + 0.15 * gain : 0.03);
    }
  });

  it('[INVARIANTE] an offer never asks more than the country can raise before it expires', async () => {
    for (const [seed, id] of [
      ['opp-a', 'SAR'],
      ['opp-b', 'BAV'],
      ['opp-c', 'GBR'],
      ['opp-d', 'POR'],
      ['opp-e', 'TUS'],
    ] as const) {
      const s = await runAsync(fresh(seed, id), 14);
      const st = s.states[id];
      st.netTrend = Math.max(0.5, st.netTrend ?? 1);
      const b = new Ctx(s).bal.opportunities;
      const offers = draws(s, id, 40);
      expect(offers.length, `${id} gets offers`).toBeGreaterThan(0);
      for (const o of offers) {
        const net = st.netTrend!;
        expect(o.share).toBeLessThanOrEqual(st.treasury + net * b.maxExpiry + 0.5);
        const lifetime = o.expires - o.created - 1;
        if (o.concession) {
          // spec 0.5.0 eco-6: a concession is not works; it still never asks more than can be raised in time, and what
          // it owes is paid out of what it yields (mines) or fits the projected net
          expect(lifetime).toBe(o.share > 0 ? Math.max(b.minExpiry, Math.min(b.maxExpiry, Math.ceil(o.share / net))) : b.minExpiry + 2);
          if (o.obligation) expect(o.obligation.perMonth).toBeLessThanOrEqual(o.concession === 'mining' ? o.gain : net * b.obligationCap + 0.01);
          continue;
        }
        // the user's rule: income 30/month and a share of 90 → 3 months
        expect(lifetime).toBe(Math.max(b.minExpiry, Math.min(b.maxExpiry, Math.ceil(o.share / net))));
        if (o.obligation) expect(o.obligation.perMonth).toBeLessThanOrEqual(net * b.obligationCap + 0.01);
        const pb = offerPayback(o).paybackMonths;
        expect(pb).not.toBeNull();
        expect(pb!).toBeLessThanOrEqual(b.maxPaybackYears * 12);
        expect(o.share).toBeLessThan(o.total);
        expect(o.provinces.length).toBeLessThanOrEqual(b.maxProvinces[o.origin]);
      }
    }
  });

  it('the bigger the economy, the bigger the project', () => {
    const small = run(fresh('opp-size', 'TUS'), 14);
    const big = run(fresh('opp-size', 'GBR'), 14);
    const avg = (os: InvestOffer[]) => os.reduce((a, o) => a + o.share, 0) / Math.max(1, os.length);
    expect(avg(draws(big, 'GBR', 40))).toBeGreaterThan(avg(draws(small, 'TUS', 40)) * 2);
  });

  it('a 30/month net and a share of 90 give 3 months; nothing is offered with a deficit', () => {
    const s = fresh('opp-rule', P);
    const ctx = new Ctx(s);
    const st = s.states[P];
    st.treasury = 0;
    st.netTrend = 30;
    const o = drawOffer(ctx, P, new Rng('rule'))!;
    expect(o).toBeTruthy();
    expect(o.expires - o.created - 1).toBe(Math.max(3, Math.min(12, Math.ceil(o.share / 30))));
    st.netTrend = -1;
    expect(investmentClimate(ctx, P).chance).toBe(0);
    expect(investmentClimate(ctx, P).blocked).toMatch(/negativo/);
    expect(drawOffer(ctx, P, new Rng('rule'))).toBeNull();
  });

  it('war, crisis, debt and turned-down offers make them rarer; institutions and stability, more frequent', () => {
    const s = fresh('opp-climate', P);
    const ctx = new Ctx(s);
    const st = s.states[P];
    st.netTrend = 5;
    const base = investmentClimate(ctx, P).chance;
    s.worldFlags.crisis_active = 99;
    expect(investmentClimate(ctx, P).chance).toBeLessThan(base * 0.5);
    delete s.worldFlags.crisis_active;
    st.debt = st.income * 12 * 5;
    expect(investmentClimate(ctx, P).chance).toBeLessThan(base);
    st.debt = 0;
    st.flags.invest_snub = 3;
    st.flags.invest_snub_turn = s.meta.turn;
    expect(investmentClimate(ctx, P).chance).toBeLessThan(base);
    expect(investmentClimate(ctx, P).factors.some((f) => /recusadas/.test(f.label))).toBe(true);
    delete st.flags.invest_snub;
    st.stability = 80;
    st.reforms.constitution = 3;
    expect(investmentClimate(ctx, P).chance).toBeGreaterThan(base);
  });

  it('signing pays the share, starts the works in every province and the obligation once they are done', () => {
    const s = run(fresh('opp-sign', P), 14);
    const ctx = new Ctx(s);
    const st = s.states[P];
    st.netTrend = 6;
    st.treasury = 500;
    const o = draws(s, P, 60).find((x) => x.obligation && x.provinces.length > 1) ?? draws(s, P, 60).find((x) => x.obligation)!;
    expect(o).toBeTruthy();
    st.offers = [o];
    const t0 = st.treasury;
    expect(acceptOffer(ctx, P, o)).toBeNull();
    expect(st.treasury).toBeCloseTo(t0 - o.share, 5);
    expect(st.investments.filter((i) => i.offer === o.id).map((i) => i.province).sort()).toEqual(o.provinces.slice().sort());
    expect(st.offers).toEqual([]);
    const c = st.contracts!.find((x) => x.offer === o.id)!;
    expect(c.startsIn).toBe(o.months);
    expect(contractPayments(ctx, P)[c.kind]).toBe(0);
    run(s, o.months);
    const key = c.kind === 'guarantee' ? 'garantias' : 'remessas';
    stepInPlace(s);
    if (!(o.investorState && new Ctx(s).atWarWith(P, o.investorState))) expect(s.states[P].expenseBreakdown![key]).toBeCloseTo(c.perMonth, 2);
    for (const pid of o.provinces) expect(s.states[P].investments.some((i) => i.province === pid && i.offer === o.id)).toBe(false);
  });

  it('foreign capital brings the lender closer: relations and weight in a sphere of influence', () => {
    const s = fresh('opp-sphere', 'TUS');
    const ctx = new Ctx(s);
    const before = acceptance(ctx, 'AUS', 'TUS', 'sphere');
    s.states.TUS.contracts = [{ id: 'c1', offer: 'o1', name: 'Ferrovia', investor: 'Creditanstalt', investorState: 'AUS', kind: 'remit', perMonth: 0.1, startsIn: 0, monthsLeft: 100, provinces: [] }];
    const after = acceptance(ctx, 'AUS', 'TUS', 'sphere');
    expect(after.parts.capital).toBeGreaterThan(0);
    expect(after.S).toBeGreaterThan(before.S);
  });

  it('the player decides through actions; unanswered offers lapse and cool the investors', () => {
    const h = new GameHost();
    h.newGame({ seed: 'opp-host', playerState: P });
    const s = h.state;
    const st = s.states[P];
    st.netTrend = 6;
    st.treasury = 400;
    const [a, b] = draws(s, P, 40).filter((o, i, all) => all.findIndex((x) => x.kind === o.kind && x.provinces[0] === o.provinces[0]) === i);
    st.offers = [a, b];
    expect(h.act({ type: 'offer.decline', id: b.id }).ok).toBe(true);
    expect(Number(st.flags.invest_snub)).toBe(1);
    expect(h.act({ type: 'offer.accept', id: a.id }).ok).toBe(true);
    expect(h.act({ type: 'offer.accept', id: a.id }).ok).toBe(false);
    // an offer left alone lapses at its deadline
    const c = draws(h.state, P, 40).find((o) => o.kind !== a.kind || !a.provinces.includes(o.provinces[0]))!;
    h.state.states[P].offers = [{ ...c, expires: h.state.meta.turn }];
    h.state.states[P].flags.invest_snub = 0;
    opportunitiesMonthly(new Ctx(h.state));
    expect(h.state.states[P].offers!.some((o) => o.id === c.id)).toBe(false);
    expect(Number(h.state.states[P].flags.invest_snub)).toBe(1);
    expect(h.opportunities().climate?.factors.some((f) => /recusadas/.test(f.label))).toBe(true);
  });

  it('over a decade the player is offered works and the AI signs some', async () => {
    const s = await runAsync(fresh('opp-decade', P), 120);
    const ctx = new Ctx(s);
    const signed = ctx.liveStates().filter((id) => id !== P && ((s.states[id].contracts?.length ?? 0) > 0 || s.states[id].investments.some((i) => i.offer)));
    expect(signed.length).toBeGreaterThan(3);
  });
});

describe('investment offers and savings', () => {
  it('a treasury with years of income saved draws bigger projects than an ordinary one', async () => {
    const { Ctx, Rng, drawOffer } = await import('../src/index');
    const { fresh } = await import('./helpers');
    const avg = async (rich: boolean) => {
      let total = 0;
      let n = 0;
      for (let i = 0; i < 40; i++) {
        await yieldToRunner();
        const s = fresh('offers-rich', 'GBR');
        const st = s.states.GBR;
        st.netTrend = Math.max(5, st.income * 0.3);
        st.treasury = rich ? st.income * 60 : st.income * 3;
        const o = drawOffer(new Ctx(s), 'GBR', new Rng(`offer-${i}`));
        if (o) {
          total += o.total;
          n++;
        }
      }
      return n ? total / n : 0;
    };
    expect(await avg(true)).toBeGreaterThan((await avg(false)) * 1.3);
  });
});
