// Spec 0.10.1 map-4: the technology map is relative — the leader at the top of the scale, the laggard at the bottom.
import { describe, expect, it } from 'vitest';
import { GameHost } from '@mp/engine';
import { techScale, techShare } from '../src/lib/techScale';

describe('map-4 relative technology', () => {
  it('in 1840 the leader is at 1 and at least one state at 0; the rest in between', () => {
    const h = new GameHost();
    h.newGame({ seed: 'tech-map', playerState: 'SAR' });
    const d = h.mapData();
    const t = techScale(d);
    expect(t.max).toBeGreaterThan(t.min);
    expect(techShare(d, t.leader)).toBe(1);
    const shares = [...new Set(Object.values(d.owner))].map((o) => techShare(d, o)).filter((x): x is number => x !== undefined);
    expect(Math.min(...shares)).toBe(0);
    expect(shares.every((x) => x >= 0 && x <= 1)).toBe(true);
    expect(shares.filter((x) => x > 0.2 && x < 0.95).length).toBeGreaterThan(5);
  });
});
