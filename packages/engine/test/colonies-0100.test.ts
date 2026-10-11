// Spec 0.10.0 col-1..col-6: unequal treaties (most favoured nation, revision) and colonial rule on the map's overseas
// holdings (regime, extraction, revolt, scandal). Each test names the acceptance criterion it checks.
import { describe, expect, it } from 'vitest';
import { Ctx } from '../src/index';
import { colonialHoldings, colonialIncomeAdj, colonialMonthly, colonialUnrestShift, colonialYearly, concedeColonial, imposeUnequal, setColonyExtraction, setColonyRegime, standardUnequal, unequalAgainst, unequalBetween, unequalEligible, unequalMonthly } from '../src/systems/colonial';
import { legitimacyBreakdown } from '../src/systems/politics';
import { baseZones } from '../src/systems/naval';
import { desiredTerms, startWar } from '../src/systems/war';
import { fresh } from './helpers';

/** GBR's largest colonial holding */
function holding(ctx: Ctx, id = 'GBR'): [string, string[]] {
  return [...colonialHoldings(ctx, id).entries()].sort((a, b) => b[1].length - a[1].length)[0];
}

describe('col-1/col-2 — unequal treaties', () => {
  it('a treaty opens ports, ends the isolation, caps the tariff and costs legitimacy while foreigners are above the law', () => {
    const s = fresh('col-1', 'SAR');
    const ctx = new Ctx(s);
    expect(unequalEligible(ctx, 'CHN')).toBe(true);
    expect(s.states.CHN.flags.isolated).toBeDefined();
    imposeUnequal(ctx, 'GBR', 'CHN', { kind: 'unequal', ports: 2, extraterritoriality: true, tariffCap: true, indemnity: true });
    const t = unequalBetween(ctx, 'GBR', 'CHN')!;
    expect(t.unequal!.ports).toHaveLength(2);
    expect(s.states.CHN.flags.isolated).toBeUndefined();
    expect(s.states.CHN.tariffLevel).toBe('low');
    expect(legitimacyBreakdown(new Ctx(s), 'CHN').parts['extraterritorialidade']).toBeLessThan(0);
    // the treaty port is a coaling station for Britain
    const z = s.provinces[t.unequal!.ports[0]].seaZone!;
    expect(baseZones(new Ctx(s), 'GBR').has(z)).toBe(true);
    // the indemnity is paid month by month
    const before = s.states.GBR.treasury;
    unequalMonthly(new Ctx(s));
    expect(s.states.GBR.treasury).toBeGreaterThan(before);
  });

  it('most favoured nation: another power asks the same ports and terms, without the indemnity', () => {
    const s = fresh('col-1b', 'SAR');
    const ctx = new Ctx(s);
    imposeUnequal(ctx, 'GBR', 'CHN', { kind: 'unequal', ports: 3, extraterritoriality: true, tariffCap: true, indemnity: true });
    const t = standardUnequal(ctx, 'FRA', 'CHN');
    expect(t).toMatchObject({ ports: 3, extraterritoriality: true, tariffCap: true });
    expect(t.indemnity).toBeFalsy();
  });

  it('revision removes the terms', () => {
    const s = fresh('col-2', 'SAR');
    const ctx = new Ctx(s);
    imposeUnequal(ctx, 'GBR', 'JAP', { kind: 'unequal', ports: 1, extraterritoriality: true });
    expect(unequalAgainst(ctx, 'JAP')).toHaveLength(1);
    const what: string[] = [];
    expect(concedeColonial(ctx, 'treaty_revision', 'JAP', 'GBR', what)).toBe(true);
    expect(unequalAgainst(ctx, 'JAP')).toHaveLength(0);
    expect(legitimacyBreakdown(new Ctx(s), 'JAP').parts['extraterritorialidade']).toBeUndefined();
  });

  it('a great power that beats China asks for an unequal treaty', () => {
    const s = fresh('col-1c', 'SAR');
    const ctx = new Ctx(s);
    const w = startWar(ctx, 'GBR', 'CHN', { kind: 'humiliate', by: 'GBR', target: 'CHN' }, 'none', true);
    expect(desiredTerms(ctx, w, 'att', 60).some((t) => t.kind === 'unequal')).toBe(true);
  });
});

describe('col-3..col-5 — colonial rule', () => {
  it('indirect rule cuts the income and the unrest by the values on the screen', () => {
    const s = fresh('col-3', 'GBR');
    const ctx = new Ctx(s);
    const [region, pids] = holding(ctx);
    expect(pids.length).toBeGreaterThan(0);
    expect(setColonyRegime(ctx, 'GBR', region, 'indirect')).toBeNull();
    s.states.GBR.colonialRule![region].regimeChange = undefined;
    const tax = 100;
    const adj = colonialIncomeAdj(new Ctx(s), 'GBR', tax);
    expect(adj).toBeLessThan(0);
    expect(colonialUnrestShift(new Ctx(s), 'GBR', pids[0])).toBe(ctx.bal.colonial.indirectUnrest);
    // a province at home is untouched
    expect(colonialUnrestShift(new Ctx(s), 'GBR', s.states.GBR.capital)).toBe(0);
  });

  it('a holding above 70 unrest for 6 months revolts, and its income stops', () => {
    const s = fresh('col-5', 'GBR');
    const ctx = new Ctx(s);
    const [region, pids] = holding(ctx);
    for (const p of pids) s.provinces[p].unrest = 90;
    for (let m = 0; m < 5; m++) colonialMonthly(new Ctx(s));
    expect(s.states.GBR.colonialRule?.[region]?.revolt).toBeUndefined();
    colonialMonthly(new Ctx(s));
    expect(s.states.GBR.colonialRule?.[region]?.revolt).toBeDefined();
    expect(colonialIncomeAdj(new Ctx(s), 'GBR', 100)).toBeLessThan(0);
  });

  it('harsh extraction sets off the humanitarian scandal after 1890, in the year the seed says', () => {
    const s = fresh('col-4', 'GBR');
    let ctx = new Ctx(s);
    const [region] = holding(ctx);
    expect(setColonyExtraction(ctx, 'GBR', region, 'harsh')).toBeNull();
    s.meta.date.year = 1889;
    const p0 = s.states.GBR.prestige;
    colonialYearly(new Ctx(s));
    expect(s.states.GBR.prestige).toBe(p0);
    let predicted: number | undefined;
    for (let y = 1890; y < 1930 && predicted === undefined; y++) {
      // the same keyed draw the engine makes: one draw per harsh holding, in region order (GBR's only harsh one here)
      const r = new Ctx(s).rng(`colonial:GBR:${y}`);
      const holds = [...colonialHoldings(ctx, 'GBR').keys()].sort();
      let hit = false;
      for (const k of holds) if (k === region) hit = r.chance(ctx.bal.colonial.scandalChance);
      void holds;
      if (hit) predicted = y;
    }
    expect(predicted).toBeDefined();
    let found: number | undefined;
    for (let y = 1890; y <= predicted! && found === undefined; y++) {
      s.meta.date.year = y;
      const before = s.states.GBR.prestige;
      ctx = new Ctx(s);
      colonialYearly(ctx);
      if (s.states.GBR.prestige < before) found = y;
    }
    expect(found).toBe(predicted);
  });
});
