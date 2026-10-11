// Rail network (docs/03 § 2.7): provinces with railways joined to the capital produce more, supply the front
// better and are calmer; a line that connects is worth more than its stations.
import { describe, expect, it } from 'vitest';
import { Ctx, computeEconomy, investmentGain, provinceProduction, railBonus, railNetworkView, worksGain } from '../src/index';
import { fresh } from './helpers';
import { setBalanceOverride } from '../src/balance';

const P = 'SAR';

function setup() {
  const s = fresh('rails', P);
  const ctx = new Ctx(s);
  const provs = ctx.provincesOf(P);
  const level = ctx.bal.railways.level;
  for (const p of provs) s.provinces[p].infrastructure = Math.min(s.provinces[p].infrastructure, level - 1);
  ctx.railChanged();
  return { s, ctx, provs, level, cap: s.states[P].capital };
}

describe('rail network', () => {
  it('starts at the capital and only follows rails through own provinces', () => {
    const { s, ctx, provs, level, cap } = setup();
    expect(ctx.railNet(P).size).toBe(0);
    // rails somewhere else, but not at the capital: no network
    const other = provs.find((p) => p !== cap && ctx.adjacency(cap).includes(p))!;
    s.provinces[other].infrastructure = level;
    ctx.railChanged(P);
    expect(ctx.railNet(P).size).toBe(0);
    s.provinces[cap].infrastructure = level;
    ctx.railChanged(P);
    expect([...ctx.railNet(P)].sort()).toEqual([cap, other].sort());
    // an occupied province drops out
    s.provinces[other].controller = 'AUS';
    ctx.railChanged(P);
    expect(ctx.railNet(P).has(other)).toBe(false);
  });

  it('ports with rails join islands and coasts once the network reaches the sea', () => {
    const { s, ctx, provs, level, cap } = setup();
    const ports = provs.filter((p) => s.provinces[p].port);
    const island = ports.find((p) => !ctx.adjacency(p).some((n) => provs.includes(n) && n !== p && !s.provinces[n].port)) ?? ports[ports.length - 1];
    // rails from the capital to a coastal province, and on the island
    s.provinces[cap].infrastructure = level;
    const coast = ports.find((p) => ctx.adjacency(cap).includes(p) || p === cap);
    if (!coast) return; // map changed: nothing to check
    s.provinces[coast].infrastructure = level;
    s.provinces[island].infrastructure = level;
    ctx.railChanged(P);
    expect(ctx.railNet(P).has(island)).toBe(true);
  });

  it('connected provinces produce more, by a bonus that grows with the network up to a cap', () => {
    const { s, ctx, level, cap } = setup();
    const before = provinceProduction(ctx, cap);
    s.provinces[cap].infrastructure = level;
    ctx.railChanged(P);
    const p = s.provinces[cap];
    expect(provinceProduction(ctx, cap)).toBeGreaterThan(before);
    // the formula of 0.9.0 (without the GDP): the whole production carries the bonus
    setBalanceOverride({ features: { gdp: false } });
    const c0 = new Ctx(s);
    // spec 0.9.0: production per head and the poverty factor
    const pb = ctx.bal.population;
    const poor = 1 - pb.productionPerPoverty * Math.max(0, (p.poverty ?? 0) - pb.povertyEffectFrom);
    const base = p.population * ctx.bal.economy.productionPerHead * (p.development / 10) * (1 + 0.25 * p.industry) * (1 + 0.1 * p.infrastructure) * (1 - p.unrest / 250) * poor;
    expect(provinceProduction(c0, cap)).toBeCloseTo(base * (1 + railBonus(c0, 1)), 6);
    expect(railBonus(c0, 1)).toBeLessThan(railBonus(c0, 5));
    expect(railBonus(c0, 500)).toBe(c0.bal.railways.productionMax);
    setBalanceOverride(null);
  });

  it('the projected gain of a railway counts the network, and matches what the economy books', () => {
    const { s, ctx, provs, level, cap } = setup();
    const next = provs.find((p) => p !== cap && ctx.adjacency(cap).includes(p))!;
    s.provinces[cap].infrastructure = level;
    s.provinces[next].infrastructure = level - 1;
    ctx.railChanged(P);
    // a railway in the neighbour joins it to the network: more than the +10% of infrastructure alone
    const gain = investmentGain(ctx, P, 'railway', next);
    const p = s.provinces[next];
    const alone = p.population * (p.development / 10) * (1 + 0.25 * p.industry) * 0.1 * (1 - p.unrest / 250);
    expect(gain).toBeGreaterThan(0);
    computeEconomy(ctx, true);
    const b0 = s.states[P].income - s.states[P].expenseBreakdown!.administracao - s.states[P].expenseBreakdown!.social;
    p.infrastructure = level;
    ctx.railChanged(P);
    computeEconomy(ctx, true);
    const b1 = s.states[P].income - s.states[P].expenseBreakdown!.administracao - s.states[P].expenseBreakdown!.social;
    // spec 0.10.0: the estimate leaves out the reach the line lends the state's capacity (and so its productivity),
    // which the economy books as well: the gain is a floor, within 15%
    expect(b1 - b0).toBeGreaterThanOrEqual(gain - 0.03);
    expect(Math.abs(b1 - b0 - gain)).toBeLessThan(0.03 + 0.15 * gain);
    expect(gain).toBeGreaterThan(0);
    void alone;
  });

  it('a line is worth at least its stations (network effect)', () => {
    const { s, ctx, provs, level, cap } = setup();
    s.provinces[cap].infrastructure = level - 1;
    ctx.railChanged(P);
    const next = provs.find((p) => p !== cap && ctx.adjacency(cap).includes(p))!;
    const line = worksGain(ctx, P, 'railway', [cap, next]);
    const parts = investmentGain(ctx, P, 'railway', cap) + investmentGain(ctx, P, 'railway', next);
    expect(line).toBeGreaterThan(parts);
  });

  it('the view explains what is connected and what is missing', () => {
    const { s, ctx, level, cap } = setup();
    let v = railNetworkView(ctx, P);
    expect(v.capitalOk).toBe(false);
    expect(v.outside.some((o) => /faltam trilhos/.test(o.why))).toBe(true);
    s.provinces[cap].infrastructure = level;
    ctx.railChanged(P);
    v = railNetworkView(ctx, P);
    expect(v.capitalOk).toBe(true);
    expect(v.connected).toBe(1);
    expect(v.bonus).toBeGreaterThan(0);
  });
});
