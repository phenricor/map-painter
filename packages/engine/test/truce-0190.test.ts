// Spec 0.19.0 tre-1: a peace signed holds. A truce partner does not come back into the war (an ally's call, a
// congress coalition, a play); the Director does not break it; whoever declares across it pays dearly.
import { describe, expect, it } from 'vitest';
import { GameHost } from '../src/host';
import { Ctx } from '../src/ctx';
import { addTreaty } from '../src/systems/diplomacy';
import { declareWar, joinWar, startWar } from '../src/systems/war';
import { startPlay } from '../src/systems/plays';
import { addMonths } from '@mp/shared';

const game = () => {
  const h = new GameHost();
  h.newGame({ seed: 'truce', playerState: 'SAR' });
  return h;
};

describe('tre-1 the truce holds', () => {
  it('a truce partner does not join a war against the one it made peace with', () => {
    const h = game();
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'FRA', 'SAR', { kind: 'conquer', by: 'FRA', target: 'SAR' }, 'core', true);
    addTreaty(ctx, 'truce', ['AUS', 'SAR'], addMonths(ctx.date, 60));
    joinWar(ctx, w.id, 'AUS', 'att', 'coalizão');
    expect(w.attackers).not.toContain('AUS');
    // only by choosing to break it, and then at a price
    const inf = h.state.states.AUS.infamy;
    joinWar(ctx, w.id, 'AUS', 'att', 'coalizão', { breakTruce: true });
    expect(w.attackers).toContain('AUS');
    expect(h.state.states.AUS.infamy).toBeGreaterThan(inf);
    expect(ctx.hasTreaty('AUS', 'SAR', 'truce')).toBe(false);
  });

  it('declaring across a truce costs infamy, stability, prestige and the relation; the Director and AI plays do not', () => {
    const h = game();
    const ctx = new Ctx(h.state);
    addTreaty(ctx, 'truce', ['AUS', 'SAR'], addMonths(ctx.date, 60));
    expect(declareWar(ctx, 'AUS', 'SAR', { kind: 'humiliate', by: 'AUS', target: 'SAR' }, 'director')).toBeUndefined();
    expect(startPlay(ctx, 'AUS', 'SAR', { kind: 'humiliate', by: 'AUS', target: 'SAR' })).toBeNull();
    const A = h.state.states.AUS;
    const before = { inf: A.infamy, stab: A.stability, pres: A.prestige, rel: ctx.relation('AUS', 'SAR') };
    expect(declareWar(ctx, 'AUS', 'SAR', { kind: 'humiliate', by: 'AUS', target: 'SAR' })).toBeTruthy();
    const T = ctx.bal.diplomacy.truceBreak;
    expect(A.infamy - before.inf).toBeGreaterThanOrEqual(T.infamy);
    expect(before.stab - A.stability).toBeGreaterThanOrEqual(T.stability);
    expect(before.pres - A.prestige).toBeGreaterThanOrEqual(T.prestige - 0.01);
    expect(ctx.relation('AUS', 'SAR')).toBeLessThan(before.rel);
  });
});
