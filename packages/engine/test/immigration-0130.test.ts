// Spec 0.13.0 imi-1..imi-4: whom a country prefers, its focus provinces, arrivals spread under a cap, and the tension of
// provinces with more immigrants than natives.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost } from '../src/index';
import { arrivalWeight, assimilationRate, destinations, immigrantShare, immigrationFocus, immigrationPrefer, preferFactor, spreadArrivals, attraction, type Pending } from '../src/systems/population';
import { computeEconomy } from '../src/systems/economy';
import { politicsMonthly } from '../src/systems/politics';
import { fresh } from './helpers';

const homeOf = (ctx: Ctx, id: string) => destinations(ctx).find((d) => d.id === id && !d.overseas)!;

describe('imi-1 — the preference', () => {
  it('Brazil, Argentina and the United States start European; China and Britain start open', () => {
    const ctx = new Ctx(fresh('imi1a'));
    for (const id of ['BRA', 'ARG', 'USA']) expect(immigrationPrefer(ctx, id)).toBe('european');
    for (const id of ['CHN', 'GBR']) expect(immigrationPrefer(ctx, id)).toBe('open');
  });

  it('with the European preference, the pull on Chinese falls and the pull on Germans rises', () => {
    const s = fresh('imi1b');
    const ctx = new Ctx(s);
    const b = ctx.bal.population.policy;
    expect(preferFactor(ctx, 'BRA', 'CHN')).toBe(b.preferOthers);
    expect(preferFactor(ctx, 'BRA', 'PRU')).toBe(b.preferBonus);
    const pref = { chn: attraction(ctx, 'CHN', homeOf(ctx, 'BRA').agg), pru: attraction(ctx, 'PRU', homeOf(ctx, 'BRA').agg) };
    s.states.BRA.immigrationPolicy = { prefer: 'open', focus: [] };
    const ctx2 = new Ctx(s);
    const open = { chn: attraction(ctx2, 'CHN', homeOf(ctx2, 'BRA').agg), pru: attraction(ctx2, 'PRU', homeOf(ctx2, 'BRA').agg) };
    expect(pref.chn).toBeLessThan(open.chn);
    expect(pref.pru).toBeGreaterThan(open.pru);
    expect(pref.chn / open.chn).toBeCloseTo(b.preferOthers, 5);
  });

  it('the player changes it once, then waits', () => {
    const h = new GameHost();
    h.newGame({ seed: 'imi1c', playerState: 'BRA' });
    expect(h.act({ type: 'immigration.prefer', prefer: 'open' }).ok).toBe(true);
    expect(immigrationPrefer(new Ctx(h.state), 'BRA')).toBe('open');
    expect(h.act({ type: 'immigration.prefer', prefer: 'kin' }).ok).toBe(false);
  });
});

describe('imi-2 — focus provinces', () => {
  it('a focus province weighs focusArrival times more, pulls a little more and costs', () => {
    const h = new GameHost();
    h.newGame({ seed: 'imi2', playerState: 'BRA' });
    const ctx = new Ctx(h.state);
    const b = ctx.bal.population.policy;
    const pid = ctx.provincesOf('BRA')[0];
    const w0 = arrivalWeight(ctx, pid, new Set());
    const a0 = attraction(ctx, 'PRU', homeOf(ctx, 'BRA').agg);
    computeEconomy(ctx, true, 'BRA');
    const exp0 = h.state.states.BRA.expenses;
    expect(h.act({ type: 'immigration.focus', province: pid, on: true }).ok).toBe(true);
    const ctx2 = new Ctx(h.state);
    expect(immigrationFocus(ctx2, 'BRA').has(pid)).toBe(true);
    expect(arrivalWeight(ctx2, pid, immigrationFocus(ctx2, 'BRA'))).toBeCloseTo(w0 * b.focusArrival, 6);
    expect(attraction(ctx2, 'PRU', homeOf(ctx2, 'BRA').agg)).toBeGreaterThan(a0);
    computeEconomy(ctx2, true, 'BRA');
    expect(h.state.states.BRA.expenseBreakdown?.imigracao).toBeGreaterThan(0);
    expect(h.state.states.BRA.expenses).toBeGreaterThan(exp0);
  });

  it('no more than maxFocus, and only the state\'s own provinces', () => {
    const h = new GameHost();
    h.newGame({ seed: 'imi2b', playerState: 'BRA' });
    const ctx = new Ctx(h.state);
    const mine = ctx.provincesOf('BRA');
    const max = ctx.bal.population.policy.maxFocus;
    for (let i = 0; i < max; i++) expect(h.act({ type: 'immigration.focus', province: mine[i], on: true }).ok).toBe(true);
    expect(h.act({ type: 'immigration.focus', province: mine[max], on: true }).ok).toBe(false);
    expect(h.act({ type: 'immigration.focus', province: ctx.provincesOf('ARG')[0], on: true }).ok).toBe(false);
    expect(h.act({ type: 'immigration.focus', province: mine[0], on: false }).ok).toBe(true);
    expect(immigrationFocus(new Ctx(h.state), 'BRA').size).toBe(max - 1);
  });
});

describe('imi-3 — the intake cap', () => {
  it('a province takes at most intakeCap of its people; the rest goes to the owner\'s other provinces', () => {
    const ctx = new Ctx(fresh('imi3'));
    const cap = ctx.bal.population.policy.intakeCap;
    const provs = ctx.provincesOf('ARG');
    expect(provs.length).toBeGreaterThan(2);
    const pid = provs[0];
    const pop = ctx.s.provinces[pid].population;
    const n = pop * cap * 3;
    const pending: Pending = { [pid]: { cult: { italian: n }, rel: { catholic: n }, imm: { italian: n } } };
    spreadArrivals(ctx, pending);
    const imm = (q?: Pending[string]) => Object.values(q?.imm ?? {}).reduce((t, v) => t + v, 0);
    expect(imm(pending[pid])).toBeLessThanOrEqual(pop * cap + 1e-6);
    // nobody lost: what one could not take, the others did
    const total = Object.values(pending).reduce((t, q) => t + imm(q), 0);
    expect(total).toBeCloseTo(n, 6);
    const cult = Object.values(pending).reduce((t, q) => t + (q.cult.italian ?? 0), 0);
    expect(cult).toBeCloseTo(n, 6);
    for (const p of provs.filter((x) => x !== pid)) expect(imm(pending[p])).toBeLessThanOrEqual(ctx.s.provinces[p].population * cap + 1e-6);
  });
});

describe('imi-4 — tension', () => {
  it('above tensionFrom, the unrest of a province climbs toward a higher target', () => {
    const base = fresh('imi4');
    const pid = new Ctx(base).provincesOf('ARG')[0];
    const run = (share: number) => {
      const s = structuredClone(base);
      const p = s.provinces[pid];
      // only the immigrant mark changes: the same people, counted as come from abroad
      const c = Object.keys(p.cultures)[0];
      p.immigrant = share ? { [c]: share } : undefined;
      p.unrest = 0;
      politicsMonthly(new Ctx(s));
      return s.provinces[pid].unrest;
    };
    const none = run(0);
    const low = run(0.3);
    const high = run(0.8);
    expect(low).toBeCloseTo(none, 5);
    expect(high).toBeGreaterThan(none);
  });

  it('with more immigrants than natives, assimilation slows', () => {
    const s = fresh('imi4b');
    const ctx = new Ctx(s);
    const pid = ctx.provincesOf('ARG')[0];
    const p = s.provinces[pid];
    p.cultures = { ...p.cultures, italian: 0.4 };
    p.immigrant = { italian: 0.4 };
    const at40 = assimilationRate(ctx, pid, 'italian').value;
    p.immigrant = { italian: 0.8 };
    expect(immigrantShare(p)).toBeCloseTo(0.8, 6);
    const at80 = assimilationRate(ctx, pid, 'italian');
    expect(at80.value).toBeLessThan(at40);
    expect(at80.value).toBeCloseTo(at40 * Math.max(ctx.bal.population.policy.enclaveMin, 1 - 2 * 0.3), 6);
    expect(at80.parts.enclave).toBeLessThan(0);
  });
});
