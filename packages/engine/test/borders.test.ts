// Borders and conquest (docs/03 § 6.4): no enclaves, the heartland costs more, conquerors draw the balance of
// power against them, freed nations remember their liberators; civil wars always end.
import { describe, expect, it } from 'vitest';
import { Ctx, canHold, interestedPowers, markLiberators, resolveCessions, seaReach, stepInPlace, termCost } from '../src/index';
import { fresh } from './helpers';
// long synchronous loops yield, so the vitest worker answers its runner (RPC timeout on CI)
const yieldToRunner = () => new Promise<void>((r) => setImmediate(r));

describe('no border gore', () => {
  it('a province joins its new owner by land, through the treaty, or from its ports', () => {
    const s = fresh('gore', 'SAR');
    const ctx = new Ctx(s);
    expect(canHold(ctx, 'PROV_MILAN', 'SAR')).toBe(true); // borders Turin
    const deep = ctx.provincesOf('AUS').find((p) => !s.provinces[p].port && !ctx.adjacency(p).some((n) => s.provinces[n].owner === 'SAR') && ctx.adjacency(p).includes('PROV_MILAN'));
    if (deep) {
      expect(canHold(ctx, deep, 'SAR')).toBe(false);
      // through Milan in the same treaty it can
      const r = resolveCessions(ctx, [{ pid: deep, to: 'SAR' }, { pid: 'PROV_MILAN', to: 'SAR' }]);
      expect(r.get(deep)).toBe('SAR');
      expect(r.get('PROV_MILAN')).toBe('SAR');
    }
    // nothing links: it stays (null), or goes to a fallback that can hold it
    const far = ctx.provincesOf('RUS').find((p) => !s.provinces[p].port)!;
    expect(resolveCessions(ctx, [{ pid: far, to: 'SAR' }]).get(far)).toBeNull();
  });

  it('a beachhead does not carry the interior with it', () => {
    const s = fresh('gore-sea', 'SAR');
    const ctx = new Ctx(s);
    // an Ottoman port Sardinia reaches by sea, and an inland province behind it
    const port = ctx.provincesOf('OTT').find((p) => seaReach(ctx, p, 'SAR') && ctx.adjacency(p).some((n) => s.provinces[n].owner === 'OTT' && !s.provinces[n].port));
    if (!port) return;
    const inland = ctx.adjacency(port).find((n) => s.provinces[n].owner === 'OTT' && !s.provinces[n].port)!;
    const r = resolveCessions(ctx, [{ pid: port, to: 'SAR' }, { pid: inland, to: 'SAR' }]);
    expect(r.get(port)).toBe('SAR');
    expect(r.get(inland)).toBeNull();
  });

  it("a nation's heartland is dearer to take than a march of another people", () => {
    const s = fresh('heart', 'SAR');
    const ctx = new Ctx(s);
    const aus = s.states.AUS;
    const heart = ctx.provincesOf('AUS').find((p) => s.provinces[p].culture === aus.primaryCulture)!;
    const march = ctx.provincesOf('AUS').find((p) => s.provinces[p].culture !== aus.primaryCulture && s.provinces[p].development === s.provinces[heart].development);
    if (!march) return;
    expect(termCost(ctx, { kind: 'province', province: heart, to: 'SAR' })).toBeGreaterThan(termCost(ctx, { kind: 'province', province: march, to: 'SAR' }));
  });

  it('a conqueror with a record draws the great powers into its victims’ defence', () => {
    const s = fresh('balance', 'SAR');
    const ctx = new Ctx(s);
    const before = interestedPowers(ctx, 'ESP', 'POR').length;
    s.states.ESP.infamy = 40;
    expect(interestedPowers(ctx, 'ESP', 'POR').length).toBeGreaterThanOrEqual(before);
    expect(interestedPowers(ctx, 'ESP', 'POR').length).toBeGreaterThan(0);
  });

  it('a freed nation stays friendly with its liberator', () => {
    const s = fresh('liberator', 'SAR');
    const ctx = new Ctx(s);
    ctx.setRelation('GRE', 'RUS', -10);
    markLiberators(ctx, 'GRE', ['RUS']);
    expect(ctx.relation('GRE', 'RUS')).toBeGreaterThanOrEqual(ctx.bal.diplomacy.liberatorRelation);
    for (let i = 0; i < 36; i++) stepInPlace(s);
    expect(new Ctx(s).relation('GRE', 'RUS')).toBeGreaterThan(30);
  });
});

describe('civil wars end', () => {
  it('insurgents are not swept away as "dead" every January, and stuck occupations are repaired', () => {
    const s = fresh('civil', 'SAR');
    const ctx = new Ctx(s);
    // an occupation by a state that no longer exists is handed back
    const pid = ctx.provincesOf('AUS')[3];
    s.provinces[pid].controller = 'ZZZ';
    // a state wrongly flagged dead while owning land comes back
    s.states.BAV.dead = true;
    stepInPlace(s);
    expect(s.provinces[pid].controller).toBe('AUS');
    expect(s.states.BAV.dead).toBeFalsy();
  });

  it('a foreign backer of a rising is never taken for the rebel (France vanished in 1855 in this seed)', async () => {
    const s = fresh('autorun-1000', 'SAR');
    s.meta.observer = true;
    let longest = 0;
    while (s.meta.date.year < 1858) {
      if (s.meta.turn % 6 === 0) await yieldToRunner();
      stepInPlace(s);
      for (const w of Object.values(s.wars)) if (w.civil) longest = Math.max(longest, s.meta.turn - w.startTurn);
      for (const id of ['FRA', 'GBR', 'RUS', 'AUS', 'PRU']) expect(s.states[id].dead && new Ctx(s).provincesOf(id).length > 0, id).toBeFalsy();
    }
    expect(longest).toBeLessThan(48);
  });
});
