// Spec 0.12.0 dsl-1..dsl-5: the DSL ready for government orders — every effect has an orders policy, settlers move
// people (nobody is created), garrisons cost, calm and weigh on the dependency.
import { describe, expect, it } from 'vitest';
import { EFFECT_ORDERS, EFFECTS, type StateId } from '@mp/shared';
import { Ctx, GameHost } from '../src/index';
import { applyEffect } from '../src/rules/effects';
import { computeEconomy } from '../src/systems/economy';

function game(seed: string, player: StateId): GameHost {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  return h;
}
const worldPop = (h: GameHost) => Object.values(h.state.provinces).reduce((t, p) => t + p.population, 0);
/** an overlord and one of its dependencies, at the start */
function pair(ctx: Ctx): { o: StateId; d: StateId } {
  for (const d of ctx.liveStates()) {
    const o = ctx.s.states[d].overlord;
    if (o && ctx.exists(o) && ctx.provincesOf(d).length > 0) return { o, d };
  }
  throw new Error('no dependency at start');
}

describe('dsl-1 — every effect says whether an order may use it', () => {
  it('EFFECT_ORDERS covers EFFECTS exactly', () => {
    const keys = Object.keys(EFFECTS).sort();
    expect(Object.keys(EFFECT_ORDERS).sort()).toEqual(keys);
    for (const k of keys) expect(['any', 'own', 'subject-government', 'never']).toContain(EFFECT_ORDERS[k]);
  });
  it('war, peace and borders are never orders', () => {
    for (const k of Object.keys(EFFECTS).filter((k) => k.startsWith('diplo.'))) expect(EFFECT_ORDERS[k]).toBe('never');
    expect(EFFECT_ORDERS['province.transfer']).toBe('never');
  });
});

describe('dsl-2 — settlers', () => {
  it('moves people of the primary culture into the province, and the world population does not change', () => {
    const h = game('dsl2', 'JAP');
    const ctx = new Ctx(h.state);
    const { o, d } = pair(ctx);
    const pid = ctx.provincesOf(d)[0];
    const culture = h.state.states[o].primaryCulture;
    const before = worldPop(h);
    const share0 = h.state.provinces[pid].cultures[culture] ?? 0;
    const pop0 = h.state.provinces[pid].population;
    applyEffect(['province.settle', o, pid, 20], ctx, o, { $THIS: o }, { source: 'director' });
    const p = h.state.provinces[pid];
    expect(p.population).toBeGreaterThan(pop0);
    expect((p.cultures[culture] ?? 0) * p.population).toBeGreaterThan(share0 * pop0);
    expect(worldPop(h)).toBeCloseTo(before, 0);
  });
});

describe('dsl-3 — garrisons', () => {
  it('only the overlord stations troops; withdrawing to zero removes the garrison', () => {
    const h = game('dsl3a', 'JAP');
    const ctx = new Ctx(h.state);
    const { o, d } = pair(ctx);
    const stranger = ctx.liveStates().find((x) => x !== o && x !== d)!;
    applyEffect(['state.garrison', d, 10], ctx, stranger, { $THIS: stranger }, { source: 'director' });
    expect(h.state.states[d].garrison).toBeUndefined();
    applyEffect(['state.garrison', d, 10], ctx, o, { $THIS: o }, { source: 'director' });
    applyEffect(['state.garrison', d, 5], ctx, o, { $THIS: o }, { source: 'director' });
    expect(h.state.states[d].garrison).toEqual({ by: o, size: 15 });
    applyEffect(['state.garrison', d, -20], ctx, o, { $THIS: o }, { source: 'director' });
    expect(h.state.states[d].garrison).toBeUndefined();
  });

  it('the overlord pays for it', () => {
    const h = game('dsl3b', 'JAP');
    const ctx = new Ctx(h.state);
    const { o, d } = pair(ctx);
    computeEconomy(ctx, true, o);
    const before = h.state.states[o].expenses;
    h.state.states[d].garrison = { by: o, size: 20 };
    computeEconomy(ctx, true, o);
    expect(h.state.states[o].expenses).toBeGreaterThan(before);
    expect(h.state.states[o].expenseBreakdown?.guarnicoes).toBeGreaterThan(0);
  });

  it('weighs on satisfaction and calms the provinces month by month', () => {
    const run = (garrison: boolean) => {
      const h = game('dsl3c', 'JAP');
      const ctx = new Ctx(h.state);
      const { o, d } = pair(ctx);
      for (const pid of ctx.provincesOf(d)) h.state.provinces[pid].unrest = 5;
      if (garrison) h.state.states[d].garrison = { by: o, size: 30 };
      h.advance(1);
      h.advance(1);
      const c = new Ctx(h.state);
      return { sat: h.state.states[d].satisfaction ?? 60, unrest: c.provincesOf(d).reduce((t, pid) => t + h.state.provinces[pid].unrest, 0) };
    };
    const without = run(false);
    const withG = run(true);
    expect(withG.unrest).toBeLessThan(without.unrest);
    expect(withG.sat).toBeLessThanOrEqual(without.sat);
  });
});

describe('dsl-4 — satisfaction of a dependency', () => {
  it('moves the dependency satisfaction, and does nothing to an independent state', () => {
    const h = game('dsl4', 'JAP');
    const ctx = new Ctx(h.state);
    const { o, d } = pair(ctx);
    h.state.states[d].satisfaction = 50;
    applyEffect(['state.satisfaction', d, 10], ctx, o, { $THIS: o }, { source: 'director' });
    expect(h.state.states[d].satisfaction).toBe(60);
    const free = ctx.liveStates().find((x) => !h.state.states[x].overlord)!;
    applyEffect(['state.satisfaction', free, 10], ctx, o, { $THIS: o }, { source: 'director' });
    expect(h.state.states[free].satisfaction).toBeUndefined();
  });
});
