// Spec 0.10.1 map-3: the map seen from the state tapped — its relations, interests, rivalries and naval reach.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost } from '../src/index';

describe('map-3 the focus view', () => {
  const h = new GameHost();
  h.newGame({ seed: 'focus', playerState: 'SAR' });
  h.advance(1);

  it("France's view carries France's relations, not the player's, and its own interests and reach", () => {
    const f = h.mapFocus('FRA')!;
    const ctx = new Ctx(h.state);
    expect(f.name).toBe(h.state.states.FRA.name);
    expect(f.relations.GBR).toBe(Math.round(ctx.relation('FRA', 'GBR')));
    expect(f.relations.FRA).toBeUndefined();
    expect(Object.keys(f.interests).length).toBeGreaterThan(0);
    expect(f.reachZones.length).toBeGreaterThan(0);
    const md = h.mapData();
    expect(f.reachZones).not.toEqual(md.reachZones);
  });

  it('is quick enough to compute on a tap (under 50 ms on the world map)', () => {
    h.mapFocus('GBR');
    const t0 = performance.now();
    for (const id of ['GBR', 'RUS', 'CHN', 'USA', 'OTT']) h.mapFocus(id);
    expect((performance.now() - t0) / 5).toBeLessThan(50);
  });

  it('a dead or unknown state has no view', () => {
    expect(h.mapFocus('XXX')).toBeUndefined();
  });
});
