// spec 0.9.0 pop-1..pop-8: births and deaths with their parts, the health techs, the poverty target, emigration and its
// destinations, a closed border against an open one, assimilation in order, the historical minority untouched, the
// conservative rural exodus, the laws and ideals, poor relief, the yearly record, an old save, and the replay.
import { describe, expect, it } from 'vitest';
import type { GameState } from '@mp/shared';
import { Ctx, GameHost, applyEffects, deserialize, serialize, stepInPlace, verifyReplay } from '../src/index';
import { assimilationRate, attraction, destinations, emigrationRate, killShare, populationYearly, povertyTarget, ruralExodus, topDestinations, vitalRates } from '../src/systems/population';
import { techBonus } from '../src/systems/research';
import { lawDetail } from '../src/systems/laws';
import { lawIdeal } from '../src/systems/factions';
import { poorReliefCost } from '../src/systems/economy';
import { populationView } from '../src/populationViews';
import { fresh } from './helpers';
import { regionDef } from '../src/systems/colonize';
import { regionOf } from '../src/systems/regions';

const yieldToRunner = () => new Promise<void>((r) => setImmediate(r));
const sum = (o: Record<string, number>) => Object.values(o).reduce((t, v) => t + v, 0);
const statePop = (s: GameState, id: string) => new Ctx(s).provincesOf(id).reduce((t, p) => t + s.provinces[p].population, 0);

describe('pop-1 births and deaths', () => {
  it('each rate is the sum of its parts; Europe grows in 1840 and the crowded Old World barely does', () => {
    const s = fresh('pop090-1');
    const ctx = new Ctx(s);
    let eu = 0;
    let euW = 0;
    let now = 0;
    let w = 0;
    for (const pid of ctx.provinceIds()) {
      const p = s.provinces[pid];
      const v = vitalRates(ctx, pid);
      expect(v.birth.value).toBeCloseTo(Math.max(0.005, sum(v.birth.parts)), 10);
      expect(v.death.value).toBeCloseTo(Math.max(ctx.bal.population.deathFloor, sum(v.death.parts)), 10);
      const g = p.population * (v.birth.value - v.death.value);
      now += g;
      w += p.population;
      if (regionDef(ctx, regionOf(ctx, pid)).area === 'europe') {
        eu += g;
        euW += p.population;
      }
    }
    // DECISIONS 0.9.0: the old ±0.1 point of the 0.8.2 rule gave way to the historical path (the player's decision)
    expect(eu / euW).toBeGreaterThan(0.002);
    expect(eu / euW).toBeLessThan(0.012);
    expect(now / w).toBeGreaterThan(-0.005);
    expect(now / w).toBeLessThan(0.008);
  });

  it('the health techs lower mortality by what the screen shows', () => {
    const s = fresh('pop090-2', 'GBR');
    const ctx = new Ctx(s);
    const pid = s.states.GBR.capital;
    const before = vitalRates(ctx, pid).death;
    const health = ctx.content.techs.filter((t) => typeof t.unlocks?.population === 'number');
    expect(health.length).toBeGreaterThanOrEqual(4);
    for (const t of health) if (!s.states.GBR.research!.known.includes(t.id)) s.states.GBR.research!.known.push(t.id);
    const c2 = new Ctx(s);
    const after = vitalRates(c2, pid).death;
    const shown = after.parts['saúde pública'] ?? 0;
    expect(shown).toBeCloseTo(-techBonus(c2, 'GBR', 'population') * c2.bal.population.healthTech, 10);
    expect(after.value).toBeLessThanOrEqual(before.value);
  });

  it('war and occupation raise deaths, and the parts say how much', () => {
    const s = fresh('pop090-3', 'FRA');
    const pid = s.states.FRA.capital;
    s.provinces[pid].controller = 'GBR';
    const v = vitalRates(new Ctx(s), pid).death.parts;
    expect(v['ocupação']).toBe(new Ctx(s).bal.population.deathOccupied);
  });
});

describe('pop-2 poverty', () => {
  it('the target is the exact sum of its parts, and industry keeps provinces below their state', () => {
    const s = fresh('pop090-4');
    const ctx = new Ctx(s);
    let tot = 0;
    let w = 0;
    for (const pid of ctx.provinceIds()) {
      const t = povertyTarget(ctx, pid);
      expect(t.value).toBeCloseTo(Math.min(100, Math.max(0, sum(t.parts))), 10);
      tot += (s.provinces[pid].poverty ?? 0) * s.provinces[pid].population;
      w += s.provinces[pid].population;
    }
    const avg = tot / w;
    expect(avg).toBeGreaterThanOrEqual(25);
    expect(avg).toBeLessThanOrEqual(45);
    const gbr = ctx.provincesOf('GBR');
    const gAvg = gbr.reduce((t, p) => t + (s.provinces[p].poverty ?? 0) * s.provinces[p].population, 0) / gbr.reduce((t, p) => t + s.provinces[p].population, 0);
    const ind = gbr.filter((p) => s.provinces[p].industry >= 3);
    expect(ind.length).toBeGreaterThan(0);
    const iAvg = ind.reduce((t, p) => t + s.provinces[p].poverty! * s.provinces[p].population, 0) / ind.reduce((t, p) => t + s.provinces[p].population, 0);
    expect(iAvg).toBeLessThan(gAvg);
  });

  it('it takes at least 3 years from 20 to 60 without a shock', () => {
    const s = fresh('pop090-5');
    const ctx = new Ctx(s);
    const b = ctx.bal.population;
    let p = 20;
    for (let y = 0; y < 3; y++) p += (60 - p) * b.povertyDrift;
    expect(p).toBeLessThan(60);
  });
});

describe('pop-3/pop-4 migration', () => {
  it('a rich, calm province without minorities emigrates only through the network; poverty 70 emigrates more than 30', () => {
    const s = fresh('pop090-6', 'GBR');
    const pid = s.states.GBR.capital;
    const p = s.provinces[pid];
    p.poverty = 10;
    p.unrest = 0;
    p.cultures = { [p.culture]: 1 };
    p.religions = { [s.states.GBR.stateReligion]: 1 };
    // spec 0.13.0 imi-5: letters home and cheap passages are the only push left
    const calm = emigrationRate(new Ctx(s), pid);
    expect(Object.keys(calm.parts).filter((k) => calm.parts[k] > 0)).toEqual(['rede e passagens']);
    expect(calm.value).toBeLessThanOrEqual(new Ctx(s).bal.population.policy.networkEmigration);
    p.poverty = 30;
    const r30 = emigrationRate(new Ctx(s), pid).value;
    p.poverty = 70;
    const r70 = emigrationRate(new Ctx(s), pid).value;
    expect(r70).toBeGreaterThan(r30);
  });

  it('a closed destination gets at most 10% of what it would get open', () => {
    const s = fresh('pop090-7', 'GBR');
    const ctx = new Ctx(s);
    const usa = destinations(ctx).find((d) => d.id === 'USA' && !d.overseas)!;
    s.states.USA.reforms.immigration = 2;
    const open = attraction(new Ctx(s), 'GBR', usa.agg);
    s.states.USA.reforms.immigration = 0;
    const closed = attraction(new Ctx(s), 'GBR', usa.agg);
    expect(open).toBeGreaterThan(0);
    expect(closed).toBeLessThanOrEqual(open * 0.1 + 1e-12);
  });

  it('the Irish leave above all for the United States (and Britain\'s own lands)', () => {
    const s = fresh('pop090-8', 'GBR');
    s.meta.date = { year: 1847, month: 1 };
    const top = topDestinations(new Ctx(s), 'GBR');
    expect(top.slice(0, 2).some((x) => x.id === 'USA')).toBe(true);
  });

  it('assimilation is faster with schools, tolerance and an accepted culture, in strict order', () => {
    const s = fresh('pop090-9', 'USA');
    const pid = s.states.USA.capital;
    s.provinces[pid].immigrant = { irish: 0.1 };
    s.provinces[pid].cultures = { ...s.provinces[pid].cultures, irish: 0.1 };
    const st = s.states.USA;
    st.reforms.public_education = 0;
    st.reforms.religious_tolerance = 0;
    st.acceptedCultures = st.acceptedCultures.filter((c) => c !== 'irish');
    const r0 = assimilationRate(new Ctx(s), pid, 'irish').value;
    st.reforms.public_education = 2;
    const r1 = assimilationRate(new Ctx(s), pid, 'irish').value;
    st.reforms.religious_tolerance = 2;
    const r2 = assimilationRate(new Ctx(s), pid, 'irish').value;
    st.acceptedCultures.push('irish');
    const r3 = assimilationRate(new Ctx(s), pid, 'irish').value;
    expect(r0).toBeLessThan(r1);
    expect(r1).toBeLessThan(r2);
    expect(r2).toBeLessThan(r3);
  });

  it('a historical minority keeps its share, and every province still sums to 1', () => {
    const s = fresh('pop090-10', 'ESP');
    const ctx = new Ctx(s);
    const cat = ctx.provincesOf('ESP').find((p) => (s.provinces[p].cultures.catalan ?? 0) > 0.3)!;
    expect(cat).toBeTruthy();
    const before = s.provinces[cat].cultures.catalan;
    populationYearly(ctx);
    expect(Math.abs(s.provinces[cat].cultures.catalan - before)).toBeLessThan(0.01);
    for (const pid of ctx.provinceIds()) {
      const p = s.provinces[pid];
      expect(sum(p.cultures)).toBeCloseTo(1, 2);
      expect(sum(p.religions)).toBeCloseTo(1, 2);
    }
  });
});

describe('pop-5 rural exodus', () => {
  it('the state keeps its population, and the most industrial province gains', () => {
    const s = fresh('pop090-11', 'GBR');
    const ctx = new Ctx(s);
    const provs = ctx.provincesOf('GBR');
    for (const p of provs) if (s.provinces[p].industry < 2) s.provinces[p].poverty = 70;
    const top = provs.slice().sort((a, b) => s.provinces[b].industry * s.provinces[b].development - s.provinces[a].industry * s.provinces[a].development)[0];
    const before = statePop(s, 'GBR');
    const topBefore = s.provinces[top].population;
    const moved = ruralExodus(ctx, 'GBR');
    expect(moved).toBeGreaterThan(0);
    expect(Math.abs(statePop(s, 'GBR') - before)).toBeLessThan(2);
    expect(s.provinces[top].population).toBeGreaterThan(topBefore);
  });
});

describe('pop-6 laws and poor relief', () => {
  it('the two laws have levels, a detail and ideals', () => {
    const s = fresh('pop090-12', 'GBR');
    const ctx = new Ctx(s);
    expect(lawDetail(ctx, 'GBR', 'immigration')).toHaveLength(3);
    expect(lawDetail(ctx, 'GBR', 'emigration')).toHaveLength(2);
    const g = s.states.GBR.politics!.groups;
    const cap = g.find((x) => x.type === 'capital')!;
    const wrk = g.find((x) => x.type === 'workers')!;
    expect(lawIdeal(cap, 'immigration')).toBe(2);
    expect(lawIdeal(wrk, 'immigration')).toBe(0);
    expect(s.states.USA.reforms.immigration).toBe(2);
    expect(s.states.RUS.reforms.emigration).toBe(0);
  });

  it('relief costs what the preview shows, and poverty falls in time', () => {
    const h = new GameHost();
    h.newGame({ seed: 'pop090-13', playerState: 'GBR' });
    const s = h.state;
    const ctx = new Ctx(s);
    const pid = ctx.provincesOf('GBR').find((p) => (s.provinces[p].poverty ?? 0) > ctx.bal.population.povertyReliefFrom)!;
    expect(pid).toBeTruthy();
    const without = povertyTarget(ctx, pid).value;
    const preview = populationView(s, 'GBR')!.policies.relief.cost;
    expect(h.act({ type: 'poorRelief.set', on: true }).ok).toBe(true);
    expect(preview).toBeCloseTo(poorReliefCost(new Ctx(h.state), 'GBR'), 5);
    stepInPlace(h.state, []);
    expect(h.state.states.GBR.expenseBreakdown?.socorro).toBeGreaterThan(0);
    expect(povertyTarget(new Ctx(h.state), pid).value).toBeLessThan(without);
  });
});

describe('pop-7 shocks', () => {
  it('province.mortality kills the share and goes to the record', () => {
    const s = fresh('pop090-14', 'GBR');
    const ctx = new Ctx(s);
    const ire = ['PROV_CORK', 'PROV_DUBLIN'];
    const before = ire.reduce((t, p) => t + s.provinces[p].population, 0);
    applyEffects([['province.mortality', ire, 0.12], ['province.poverty', ire, 30]], ctx, 'GBR', { $THIS: 'GBR' }, { source: 'scripted' });
    const after = ire.reduce((t, p) => t + s.provinces[p].population, 0);
    expect(after / before).toBeCloseTo(0.88, 2);
    expect(s.states.GBR.shockDeaths).toBeGreaterThan(0);
    killShare(ctx, 'PROV_CORK', 0);
  });

  it('a gold rush makes California pull more', () => {
    const s = fresh('pop090-15', 'GBR');
    s.meta.date = { year: 1850, month: 1 };
    const ctx = new Ctx(s);
    const cal = 'PROV_SAN_FRANCISCO';
    const owner = s.provinces[cal].owner;
    const a0 = destinations(ctx).filter((d) => d.id === owner && d.provs.includes(cal)).map((d) => attraction(ctx, 'GBR', d.agg, d.overseas ? d.id : undefined))[0] ?? 0;
    applyEffects([['province.attract', [cal], 3, 6]], ctx, owner, { $THIS: owner }, { source: 'scripted' });
    const c2 = new Ctx(s);
    const a1 = destinations(c2).filter((d) => d.id === owner && d.provs.includes(cal)).map((d) => attraction(c2, 'GBR', d.agg, d.overseas ? d.id : undefined))[0] ?? 0;
    expect(a1).toBeGreaterThan(a0);
  });
});

describe('pop-8 the record, an old save, the replay', () => {
  it('the record adds up to the change of the year', async () => {
    const s = fresh('pop090-16', 'SWE');
    while (s.meta.date.month !== 1 || s.meta.date.year < 1841) stepInPlace(s, []);
    for (let i = 0; i < 12; i++) {
      stepInPlace(s, []);
      await yieldToRunner();
    }
    const h = s.states.SWE.demography!;
    expect(h.length).toBeGreaterThanOrEqual(2);
    const [a, b] = h.slice(-2);
    const delta = b.pop - a.pop;
    const flows = b.births - b.deaths - b.emig + b.immig;
    expect(Math.abs(delta - flows)).toBeLessThanOrEqual(Math.max(5, a.pop * 0.002));
  });

  it('a save without the population laws and poverty opens with them', () => {
    const s = fresh('pop090-17', 'GBR');
    for (const st of Object.values(s.states)) {
      const r = st.reforms as Partial<typeof st.reforms>;
      delete r.immigration;
      delete r.emigration;
    }
    for (const p of Object.values(s.provinces)) delete p.poverty;
    const back = deserialize(JSON.parse(JSON.stringify(serialize(s))));
    expect(back.states.USA.reforms.immigration).toBe(2);
    expect(back.states.RUS.reforms.emigration).toBe(0);
    expect(Object.values(back.provinces).every((p) => typeof p.poverty === 'number')).toBe(true);
  });

  it('replays to the same state across a January', async () => {
    const h = new GameHost();
    h.newGame({ seed: 'pop090-18', playerState: 'GBR' });
    for (let i = 0; i < 13; i++) {
      h.advance(1);
      await yieldToRunner();
    }
    expect(verifyReplay(h.state).ok).toBe(true);
  });
});
