// Spec 0.19.1 rot-1: a theater is reached by land through the territory the side holds — an ally's country is a road.
import { describe, expect, it } from 'vitest';
import { GameHost } from '../src/host';
import { Ctx } from '../src/ctx';
import { joinWar, startWar } from '../src/systems/war';
import { theatersByState } from '../src/systems/theaters';
import { warsView } from '../src/views';

describe('rot-1 a land route through the allies', () => {
  it('Sardinia, beside Austria against Russia, reaches the Galician front through Austria', () => {
    const h = new GameHost();
    h.newGame({ seed: 'route', playerState: 'SAR' });
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'RUS', 'AUS', { kind: 'humiliate', by: 'RUS', target: 'AUS' }, 'core', true);
    joinWar(ctx, w.id, 'SAR', 'def');
    h.advance(1);
    const route = (theatersByState(new Ctx(h.state)).get('SAR') ?? []).filter((r) => r.w.id === w.id && r.how === 'route');
    expect(route.length).toBeGreaterThan(0);
    // the screen agrees: the theater takes Sardinian troops
    const v = warsView(h.state).find((x) => x.id === w.id)!.war!.theaters.theaters.find((t) => t.id === route[0].t.id)!;
    expect(v.reachable).toBe(true);
  });
});
