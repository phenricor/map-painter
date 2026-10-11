// Spec 0.10.0 gue-1..gue-5: devastation, rebuilding, limiting peace terms, secret rearmament and revanchism. Each test
// names the acceptance criterion it checks.
import { describe, expect, it } from 'vitest';
import { Ctx } from '../src/index';
import { startWar, concludePeace, mobilize } from '../src/systems/war';
import { armyCap, devastationMonthly, limitationOf, limitsYearly, mobilizationBlocked, rebuildFactor, revanchismOf, revanchismYearly, setDevastation, setSecretRearm, occupiedBy } from '../src/systems/punitive';
import { gdpMoney } from '../src/systems/gdp';
import { computeRanks } from '../src/systems/rankings';
import { fresh, run } from './helpers';

/** a war FRA against PRU, ended by a peace with `terms` won by France */
function limitedPeace(seed: string, terms: Parameters<typeof concludePeace>[2]) {
  const s = fresh(seed, 'SAR');
  const ctx = new Ctx(s);
  const w = startWar(ctx, 'FRA', 'PRU', { kind: 'humiliate', by: 'FRA', target: 'PRU' }, 'none', true);
  const before = s.states.PRU.army.size;
  concludePeace(ctx, w, terms, 'att');
  return { s, ctx, before };
}

describe('gue-4 — limits', () => {
  it('a 25% army limit keeps the army under the cap and blocks mobilization', () => {
    const { s, before } = limitedPeace('gue-4a', [{ kind: 'limit_army', share: 0.25, years: 10 }]);
    const ctx = new Ctx(s);
    const cap = armyCap(ctx, 'PRU')!;
    expect(cap).toBeCloseTo(before * 0.25, 0);
    expect(mobilizationBlocked(ctx, 'PRU')).toBe(true);
    mobilize(ctx, 'PRU', true);
    expect(s.states.PRU.army.mobilized).toBe(false);
    run(s, 12);
    expect(s.states.PRU.army.size).toBeLessThanOrEqual(cap + 1e-6);
  });

  it('reparations move the share of the GDP every year, and what is missing becomes debt', () => {
    const { s } = limitedPeace('gue-4b', [{ kind: 'reparations', pct: 3, years: 10 }]);
    const ctx = new Ctx(s);
    s.states.PRU.treasury = 0;
    const debt = s.states.PRU.debt;
    const fra = s.states.FRA.treasury;
    const due = Math.round(((gdpMoney(ctx, 'PRU') * 3) / 100) * 10) / 10;
    limitsYearly(ctx);
    expect(s.states.PRU.debt - debt).toBeCloseTo(due, 0);
    expect(s.states.FRA.treasury - fra).toBeCloseTo(due, 0);
  });

  it('a secret rearmament is found out in the year the seed says, and opens the crisis', () => {
    const { s } = limitedPeace('gue-4c', [{ kind: 'limit_army', share: 0.5, years: 20 }]);
    let ctx = new Ctx(s);
    expect(setSecretRearm(ctx, 'PRU', true)).toBeNull();
    // the prediction: the same keyed draw the engine makes each January
    let predicted: number | undefined;
    for (let y = s.meta.date.year; y < s.meta.date.year + 20 && predicted === undefined; y++) {
      const p = ctx.bal.limits.detectBase;
      if (ctx.rng(`rearm:PRU:${y}`).chance(p)) predicted = y;
    }
    expect(predicted).toBeDefined();
    let found: number | undefined;
    for (let y = s.meta.date.year; y <= predicted! && found === undefined; y++) {
      s.meta.date.year = y;
      ctx = new Ctx(s);
      limitsYearly(ctx);
      if (limitationOf(ctx, 'PRU')?.limits?.discovered) found = y;
    }
    expect(found).toBe(predicted);
    expect((s.diplomacy.plays ?? []).some((p) => p.origin === 'treaty_violation' && p.target === 'PRU' && p.status === 'open')).toBe(true);
  });

  it('the limited state falls in the army grade', () => {
    const s0 = fresh('gue-4d', 'SAR');
    const before = computeRanks(new Ctx(s0)).ranks.get('PRU')!.note.army;
    const { s } = limitedPeace('gue-4d', [{ kind: 'limit_army', share: 0.25, years: 10 }]);
    const after = computeRanks(new Ctx(s)).ranks.get('PRU')!.note.army;
    expect(after).toBeLessThan(before);
    expect(s.states.PRU.army.size).toBeLessThan(s0.states.PRU.army.size);
  });
});

describe('gue-5 — revanchism', () => {
  it('rises with the terms and falls with time', () => {
    const { s } = limitedPeace('gue-5', [
      { kind: 'limit_army', share: 0.5, years: 15 },
      { kind: 'reparations', pct: 2, years: 10 },
    ]);
    const ctx = new Ctx(s);
    const r = revanchismOf(ctx, 'PRU', 'FRA');
    expect(r).toBeGreaterThanOrEqual(ctx.bal.limits.revanchism.perLimit + 2 * ctx.bal.limits.revanchism.perReparationPct);
    for (let i = 0; i < 3; i++) revanchismYearly(new Ctx(s));
    expect(revanchismOf(new Ctx(s), 'PRU', 'FRA')).toBeLessThan(r);
  });
});

describe('gue-1..gue-3 — devastation and rebuilding', () => {
  it('devastating occupied land lowers its levels, loots and costs infamy; rebuilding to the peak is cheaper', () => {
    const s = fresh('gue-1', 'SAR');
    const ctx = new Ctx(s);
    const w = startWar(ctx, 'FRA', 'PRU', { kind: 'humiliate', by: 'FRA', target: 'PRU' }, 'none', true);
    const pid = ctx.provincesOf('PRU').filter((p) => p !== s.states.PRU.capital).sort((a, b) => s.provinces[b].infrastructure + s.provinces[b].industry - (s.provinces[a].infrastructure + s.provinces[a].industry))[0];
    s.provinces[pid].controller = 'FRA';
    expect(occupiedBy(ctx, w, 'FRA')).toContain(pid);
    const p0 = { ...s.provinces[pid] };
    const inf0 = s.states.FRA.infamy;
    expect(setDevastation(ctx, 'FRA', w.id, true, false, [pid])).toBeNull();
    for (let m = 0; m < 12; m++) devastationMonthly(new Ctx(s));
    const p = s.provinces[pid];
    expect(p.infrastructure + p.industry + p.development).toBeLessThan(p0.infrastructure + p0.industry + p0.development);
    expect(s.states.FRA.infamy).toBeGreaterThan(inf0);
    expect(p.peak).toBeDefined();
    if (p.industry < p.peak!.industry) expect(rebuildFactor(new Ctx(s), pid, 'industry').cost).toBeLessThan(1);
    if (p.infrastructure < p.peak!.infrastructure) expect(rebuildFactor(new Ctx(s), pid, 'railway').cost).toBeLessThan(1);
  });
});
