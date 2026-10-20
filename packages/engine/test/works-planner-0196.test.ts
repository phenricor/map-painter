// 0.19.6 "Onde investir": every work the player can start, with the province panel's numbers; investing from a row
// starts it and takes it off the list.
import { describe, expect, it } from 'vitest';
import { GameHost } from '../src/host';
import { Ctx } from '../src/ctx';
import { investmentAllowed, investmentCost, investmentGain } from '../src/systems/economy';

describe('works planner', () => {
  it('lists only works that can start, with cost and gain as the province panel shows them', () => {
    const h = new GameHost();
    h.newGame({ seed: 'wp', playerState: 'SAR' });
    const v = h.worksPlanner()!;
    expect(v.rows.length).toBeGreaterThan(10);
    const ctx = new Ctx(h.state);
    for (const r of v.rows) {
      expect(investmentAllowed(ctx, 'SAR', r.kind, r.province)).toBeNull();
      expect(r.cost).toBe(investmentCost(ctx, 'SAR', r.kind, r.province));
      if (r.gain !== undefined) expect(r.gain).toBeCloseTo(investmentGain(ctx, 'SAR', r.kind, r.province), 2);
      else expect(r.effect).toBeTruthy();
    }
    expect(v.rows.some((r) => r.kind === 'railway' && (r.gain ?? 0) > 0)).toBe(true);
  });
  it('investing from a row starts the works and drops the row', () => {
    const h = new GameHost();
    h.newGame({ seed: 'wp2', playerState: 'SAR' });
    h.state.states.SAR.treasury = 5000;
    const row = h.worksPlanner()!.rows.find((r) => r.kind === 'railway')!;
    expect(h.act({ type: 'invest', kind: row.kind, province: row.province }).ok).toBe(true);
    expect(h.worksPlanner()!.rows.some((r) => r.kind === row.kind && r.province === row.province)).toBe(false);
  });
});
