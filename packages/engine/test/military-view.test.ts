// The Military tab's view: forces on one scale against who matters, the ambition's military steps, and what the levers
// gain and cost before the click. It reads only: the state hash does not change.
import { describe, expect, it } from 'vitest';
import { GameHost, militaryView } from '../src/index';

describe('military view', () => {
  it('compares the player with neighbors on one scale and previews mobilization without touching the state', () => {
    const h = new GameHost();
    h.newGame({ seed: 'mil-view', playerState: 'BRA' });
    const before = h.hash();
    const v = militaryView(h.state, 'BRA')!;
    expect(h.hash()).toBe(before);
    expect(v.compare[0].me).toBe(true);
    expect(v.compare.length).toBeGreaterThan(2);
    expect(v.compare.some((r) => r.why === 'vizinho')).toBe(true);
    for (const r of v.compare) expect(Math.max(r.landPct, r.seaPct)).toBeLessThanOrEqual(100);
    expect(v.levers!.mobilize.on).toBe(false);
    expect(v.levers!.mobilize.gains[0]).toMatch(/tropas/);
    expect(v.levers!.mobilize.losses[0]).toMatch(/\/mês/);
    console.log(JSON.stringify({ compare: v.compare.map((r) => [r.name, r.why, r.land, r.landPct, r.sea, r.seaPct]), goals: v.goals, levers: v.levers }));
  });
});
