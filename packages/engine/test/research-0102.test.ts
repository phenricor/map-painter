// Spec 0.10.2 pes-1..pes-3: what a technology does in the player's country, measured on a copy of the game.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost } from '../src/index';
import { availableTechs } from '../src/systems/research';

describe('pes-1 the tech in numbers', () => {
  const h = new GameHost();
  h.newGame({ seed: 'pes', playerState: 'GBR' });
  const ctx = new Ctx(h.state);

  it('an available industry tech changes at least one number of the country, and the game is untouched', () => {
    const hash = h.hash();
    const opts = availableTechs(ctx, 'GBR', 'production');
    expect(opts.length).toBeGreaterThan(0);
    const views = opts.map((t) => h.techImpact(t.id)!);
    expect(views.some((v) => v.changes.length > 0)).toBe(true);
    expect(h.hash()).toBe(hash);
  });

  it('a known tech says so', () => {
    const known = h.state.states.GBR.research!.known[0];
    expect(h.techImpact(known)!.known).toBe(true);
  });

  it('the railway network names what it changes for Britain (a railway costs less)', () => {
    const v = h.techImpact('railway_network')!;
    if (!v.known) expect(v.changes.map((c) => c.label).join(' ')).toMatch(/ferrovia/);
  });

  it('is quick enough on a tap', () => {
    const t0 = performance.now();
    h.techImpact('bessemer_steel');
    expect(performance.now() - t0).toBeLessThan(1500);
  });
});
