// spec 0.7.0 § 1: wrongs remembered in proportion to what was taken — grievances (rel-1), irredenta (rel-2), the
// peace (rel-3), vassals and annexation (rel-4), conceded demands (rel-5), the attacked's friends (rel-6), infamy seen
// below 50 (rel-7), subjects (rel-8) and the screen that adds it all up (rel-10).
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, concludePeace, startWar } from '../src/index';
import { grievanceMonthly, grievanceTerm, grievancesBetween } from '../src/systems/grievance';
import { provinceInfamy, vassalizeInfamy } from '../src/systems/war';
import { setAutonomy } from '../src/systems/spheres';
import { relationWhy } from '../src/views-diplo';

function game(player = 'SWI', seed = 'r070') {
  const h = new GameHost();
  h.newGame({ seed: `${seed}-${player}`, playerState: player });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}
/** the loser's provinces the winner could take, richest first */
function lands(ctx: Ctx, loser: string, n: number): string[] {
  return ctx
    .provincesOf(loser)
    .filter((p) => p !== ctx.s.states[loser].capital)
    .sort((a, b) => ctx.s.provinces[b].development - ctx.s.provinces[a].development || (a < b ? -1 : 1))
    .slice(0, n);
}

describe('rel-1/rel-3 a peace is remembered by what it took', () => {
  it('ten provinces leave the pair far below a white peace, and still more than 15 points below fifteen years on', () => {
    // the same world twice, the same relation before the peace: only the terms differ
    const big = game('SWI', 'r070-peace');
    const white = game('SWI', 'r070-peace');
    const w = startWar(big.ctx, 'RUS', 'OTT', { kind: 'conquer', by: 'RUS', target: 'OTT' }, 'fabricated', true);
    const w2 = startWar(white.ctx, 'RUS', 'OTT', { kind: 'conquer', by: 'RUS', target: 'OTT' }, 'fabricated', true);
    big.ctx.setRelation('RUS', 'OTT', 0);
    white.ctx.setRelation('RUS', 'OTT', 0);
    const take = lands(big.ctx, 'OTT', 10);
    concludePeace(big.ctx, w, take.map((p) => ({ kind: 'province' as const, province: p, to: 'RUS' })), 'att');
    concludePeace(white.ctx, w2, [{ kind: 'white_peace' }], 'none');
    expect(big.ctx.relation('RUS', 'OTT')).toBeLessThan(white.ctx.relation('RUS', 'OTT') - 15);
    const g = grievancesBetween(big.ctx, 'OTT', 'RUS').find((x) => x.why.startsWith('Paz de'))!;
    expect(g.from).toBe('OTT');
    // what was ceded (a province nobody on the winning side could hold stays where it was)
    expect(take.some((p) => g.why.includes(big.s.provinces[p].name) && big.s.provinces[p].owner === 'RUS')).toBe(true);
    big.s.meta.turn += 180;
    white.s.meta.turn += 180;
    expect(grievanceTerm(big.ctx, 'RUS', 'OTT') - grievanceTerm(white.ctx, 'RUS', 'OTT')).toBeGreaterThan(15);
  });
});

describe('rel-2 terras irredentas', () => {
  it('while one holds another’s cores, the pair stays at least 9 below', () => {
    const { s, ctx } = game();
    expect(grievanceTerm(ctx, 'FRA', 'PRU')).toBe(0);
    const fr = lands(ctx, 'FRA', 3);
    for (const p of fr) {
      s.provinces[p].owner = 'PRU';
      s.provinces[p].controller = 'PRU';
    }
    s.meta.turn++;
    expect(grievanceTerm(ctx, 'FRA', 'PRU')).toBeGreaterThanOrEqual(9);
    expect(grievancesBetween(ctx, 'FRA', 'PRU')[0].why).toMatch(/terras irredentas: 3 províncias de França/);
  });
});

describe('rel-4/rel-5 vassals, annexation and demands', () => {
  it('vassalizing costs infamy by the vassal’s size; a conceded demand costs the demander, AI or not', () => {
    const { s, ctx } = game();
    expect(vassalizeInfamy(ctx, 'OTT')).toBeGreaterThan(vassalizeInfamy(ctx, 'SAX'));
    const w = startWar(ctx, 'AUS', 'SAX', { kind: 'vassalize', by: 'AUS', target: 'SAX' }, 'fabricated', true);
    const before = s.states.AUS.infamy;
    concludePeace(ctx, w, [{ kind: 'vassalize' }], 'att');
    expect(s.states.AUS.infamy - before).toBeCloseTo(Math.min(100 - before, vassalizeInfamy(ctx, 'SAX')), 0);
    expect(s.states.SAX.flags.coerced).toBe(s.meta.turn);
    expect(grievancesBetween(ctx, 'SAX', 'AUS').some((g) => /vassalagem imposta/.test(g.why))).toBe(true);
  });

  it('annexing a state of 50 development costs more than five provinces of 4', () => {
    const { ctx } = game();
    const annex = ctx.bal.grievance.annexInfamyBase + 50 * ctx.bal.grievance.annexInfamyPerDev;
    const five = 5 * provinceInfamy(ctx, { development: 4, culture: 'x', cores: [] }, 'PRU', 'x', false);
    expect(annex).toBeGreaterThan(five);
  });
});

describe('rel-6/rel-7 the others', () => {
  it('attacking a state with allies lowers those allies’ relation with the attacker', () => {
    const { s, ctx } = game();
    s.diplomacy.treaties.push({ id: 't-test', type: 'alliance', members: ['SAR', 'POR'], started: { ...s.meta.date } });
    ctx.treatiesChanged();
    const before = ctx.relation('POR', 'AUS');
    startWar(ctx, 'AUS', 'SAR', { kind: 'conquer', by: 'AUS', target: 'SAR' }, 'none', true);
    expect(ctx.relation('POR', 'AUS')).toBeLessThanOrEqual(before - ctx.bal.grievance.allyRelation);
  });

  it('twenty points of infamy cost relations with the great powers even below 50', () => {
    const { s, ctx } = game();
    grievanceMonthly(ctx);
    const gp = ctx.horizon('PRU').find((x) => s.states[x].tier === 'great_power' && x !== 'PRU')!;
    const before = ctx.relation(gp, 'PRU');
    s.states.PRU.infamy = Math.min(45, s.states.PRU.infamy + 20);
    grievanceMonthly(ctx);
    expect(ctx.relation(gp, 'PRU')).toBeLessThan(before - 10);
  });
});

describe('rel-8/rel-10 subjects, and the screen', () => {
  it('lowering a dominion’s autonomy costs relations and leaves a grievance the screen shows; the parts add up', () => {
    const { s, ctx } = game('GBR');
    const sub = s.states.GBR.vassals.find((v) => ctx.exists(v) && s.states[v].autonomy !== 'vassal')!;
    s.states[sub].autonomy = 'dominion';
    const before = ctx.relation('GBR', sub);
    expect(setAutonomy(ctx, 'GBR', sub, 'protectorate')).toBeNull();
    expect(ctx.relation('GBR', sub)).toBeLessThan(before - 20);
    const why = relationWhy(s, sub)!;
    expect(why.grievances.some((g) => /autonomia reduzida/.test(g.why))).toBe(true);
    const sum = why.parts.reduce((t, p) => t + p.value, 0);
    expect(why.drifts).toBe(Math.max(-60, Math.min(70, sum)));
  });
});
