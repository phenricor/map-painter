// spec 0.18.0 rnk-6 and dep-1..dep-4: commanded dependencies count in their overlord's Power; an overlord that fails
// to defend a dependency pays for it in its satisfaction
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, joinWar, startWar } from '../src/index';
import { computeRanks } from '../src/systems/rankings';
import { protectionNote, protectionTarget } from '../src/systems/spheres';

function game(): GameHost {
  const h = new GameHost();
  h.newGame({ seed: 'dep0180', playerState: 'SAR' });
  h.state.wars = {};
  return h;
}
function subject(h: GameHost, overlord: string, x: string, level: 'vassal' | 'dominion') {
  const X = h.state.states[x];
  X.overlord = overlord;
  X.autonomy = level;
  X.sphereOf = undefined;
  if (!h.state.states[overlord].vassals.includes(x)) h.state.states[overlord].vassals.push(x);
}

describe('rnk-6 commanded dependencies in the overlord Power', () => {
  it('a vassal adds its army, navy and output; a dominion does not', () => {
    const base = computeRanks(new Ctx(game().state)).ranks.get('AUS')!.power;
    const h = game();
    subject(h, 'AUS', 'BAV', 'vassal');
    const r = computeRanks(new Ctx(h.state)).ranks.get('AUS')!;
    expect(r.subjects).toEqual(['BAV']);
    expect(r.power).toBeGreaterThan(base);
    expect(r.ownPower!).toBeLessThan(r.power);
    const d = game();
    subject(d, 'AUS', 'BAV', 'dominion');
    const rd = computeRanks(new Ctx(d.state)).ranks.get('AUS')!;
    expect(rd.subjects).toBeUndefined();
    expect(Math.abs(rd.power - base) / base).toBeLessThan(0.02); // only the influence of a dependency
  });
});

describe('dep-1..dep-4 the duty to protect', () => {
  it('an occupied dependency loses satisfaction during the war and remembers being abandoned after it', () => {
    const h = game();
    subject(h, 'AUS', 'BAV', 'vassal');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'FRA', 'AUS', { kind: 'conquer', by: 'FRA', target: 'AUS' }, 'core', true);
    joinWar(ctx, w.id, 'BAV', 'def');
    expect(protectionTarget(ctx, 'BAV')).toBe(0);
    for (const p of ctx.provincesOf('BAV')) h.state.provinces[p].controller = 'FRA';
    const during = protectionTarget(ctx, 'BAV');
    expect(during).toBeLessThanOrEqual(-ctx.bal.spheres.protection.occupied + 0.01);
    expect(protectionNote(ctx, 'BAV')?.tone).toBe('bad');
    for (const p of ctx.provincesOf('BAV')) h.state.provinces[p].controller = 'BAV';
    delete h.state.wars[w.id];
    const after = protectionTarget(new Ctx(h.state), 'BAV');
    expect(h.state.states.BAV.flags.abandoned).toBeTypeOf('number');
    expect(after).toBeLessThan(-ctx.bal.spheres.protection.memory + 1);
    expect(h.state.chronicle.some((e) => e.text.includes('não veio em defesa'))).toBe(true);
  });

  it('a dependency that comes through a war unharmed is grateful', () => {
    const h = game();
    subject(h, 'AUS', 'BAV', 'vassal');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'FRA', 'AUS', { kind: 'conquer', by: 'FRA', target: 'AUS' }, 'core', true);
    joinWar(ctx, w.id, 'BAV', 'def');
    protectionTarget(ctx, 'BAV');
    h.state.meta.turn += 6;
    delete h.state.wars[w.id];
    const c2 = new Ctx(h.state);
    expect(protectionTarget(c2, 'BAV')).toBeGreaterThan(0);
    expect(protectionNote(c2, 'BAV')?.tone).toBe('good');
  });
});
