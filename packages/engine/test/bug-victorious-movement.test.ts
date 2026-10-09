// spec 0.5.0 bug-1: a movement that wins its revolution leaves the underground (it is in power), its base groups get
// the victory humor, and the Editor's strength 0 disperses a movement at once.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, applyEditorOp, revolutionSucceeds, stateView } from '../src/index';

describe('a victorious movement (spec 0.5.0 bug-1)', () => {
  it('a winning restoration: absolute monarchy, the movement dissolved the same month and gone from the tab', () => {
    const h = new GameHost();
    h.newGame({ seed: 'bug1-restoration', playerState: 'ESP' });
    const ctx = new Ctx(h.state);
    const m = h.state.movements['ESP.carlists'];
    expect(m.goal).toBe('restoration');
    revolutionSucceeds(ctx, 'ESP', m);
    expect(h.state.states.ESP.government).toBe('absolute_monarchy');
    expect(m.dead).toBe(true);
    expect(m.dissolvedAt).toBe(ctx.turn);
    expect(stateView(h.state, 'ESP')!.movements.some((x) => x.id === 'ESP.carlists')).toBe(false);
    // the base groups (landed, military: reactionary) are in power
    const mods = h.state.states.ESP.politics!.mods ?? [];
    const groups = h.state.states.ESP.politics!.groups.filter((g) => g.type === 'landed' || g.type === 'military');
    expect(groups.length).toBeGreaterThan(0);
    for (const g of groups) expect(mods.some((x) => x.group === g.id && x.value === ctx.bal.politics.victoryMood)).toBe(true);
    // a month later it is still gone
    h.advance(1);
    expect(h.state.movements['ESP.carlists'].dead).toBe(true);
  });

  it('a save from before the fix (the winner still underground) is repaired the next month', () => {
    const h = new GameHost();
    h.newGame({ seed: 'bug1-old-save', playerState: 'ESP' });
    const ctx = new Ctx(h.state);
    const m = h.state.movements['ESP.carlists'];
    revolutionSucceeds(ctx, 'ESP', m);
    // what 0.4.2 left behind: alive at strength 10
    m.dead = false;
    m.dissolvedAt = undefined;
    m.strength = 10;
    h.advance(1);
    expect(h.state.movements['ESP.carlists'].dead).toBe(true);
  });

  it('the Editor with strength 0 disperses a movement at once', () => {
    const h = new GameHost();
    h.newGame({ seed: 'bug1-editor', playerState: 'ESP' });
    const ctx = new Ctx(h.state);
    const err = applyEditorOp(ctx, { op: 'movement_strength', movement: 'ESP.carlists', strength: 0 });
    expect(err).toBeNull();
    expect(h.state.movements['ESP.carlists'].dead).toBe(true);
    expect(stateView(h.state, 'ESP')!.movements.some((x) => x.id === 'ESP.carlists')).toBe(false);
  });
});
