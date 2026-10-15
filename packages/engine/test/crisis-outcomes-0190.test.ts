// Spec 0.19.0 crs-1: before answering a crisis the player sees what ceding and the compromise change — the same
// provinces, money and treaties the engine then applies.
import { describe, expect, it } from 'vitest';
import { GameHost } from '../src/host';
import { Ctx } from '../src/ctx';
import { startPlay } from '../src/systems/plays';
import { crisisOutcomes } from '../src/systems/crises';

describe('crs-1 the outcomes of a crisis, before the answer', () => {
  it('lists what the compromise changes, and nothing in the world moves', () => {
    const h = new GameHost();
    h.newGame({ seed: 'crs', playerState: 'SAR' });
    const ctx = new Ctx(h.state);
    const p = startPlay(ctx, 'AUS', 'SAR', { kind: 'humiliate', by: 'AUS', target: 'SAR' });
    expect(p).toBeTruthy();
    const before = JSON.stringify(h.state.states.SAR);
    const o = crisisOutcomes(h.state, p!.id, 'SAR')!;
    expect(o.concede.length).toBeGreaterThan(0);
    expect(o.compromise.lines.length).toBeGreaterThan(0);
    expect(o.concede.join(' ')).toMatch(/trégua|prestígio|tesouro/);
    expect(JSON.stringify(h.state.states.SAR)).toBe(before);
  });
});
