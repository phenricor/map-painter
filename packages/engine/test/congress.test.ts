// Congresses with ceremony (docs/DECISIONS "Congressos"): seats, cohesion, votes in the corridors, ten-year
// guarantees and the coalition against whoever breaks them.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, addCohesion, cohesionOf, congressMembers, congressMonthly, convokeCongress, declareWar, guaranteesAgainst, lobbyVote, requestCongress } from '../src/index';
import { fresh } from './helpers';

describe('congresses', () => {
  it('seats: the great powers, the secondary powers with land in the area and the parties', () => {
    const s = fresh('cg-seats', 'PRU');
    const ctx = new Ctx(s);
    const m = congressMembers(ctx, 'europe', ['MOD']);
    for (const g of ['GBR', 'FRA', 'AUS', 'PRU', 'RUS']) expect(m).toContain(g);
    expect(m).toContain('SAR'); // secondary with land in Europe
    expect(m).toContain('MOD'); // a party
    expect(m).not.toContain('LUC'); // a minor that is not a party
  });

  it('Europe starts with the cohesion of the Vienna system; a divided concert cannot meet', () => {
    const s = fresh('cg-cohesion', 'PRU');
    const ctx = new Ctx(s);
    expect(cohesionOf(ctx, 'europe')).toBeGreaterThanOrEqual(70);
    const w = declareWar(ctx, 'SAR', 'MOD', { kind: 'conquer', by: 'SAR', target: 'MOD' })!;
    addCohesion(ctx, 'europe', -100);
    expect(requestCongress(ctx, 'PRU', { warId: w.id }).ok).toBe(false);
    addCohesion(ctx, 'europe', 80);
    expect(requestCongress(ctx, 'PRU', { warId: w.id }).ok).toBe(true);
  });

  it('a bought vote is not revised by the AI; the player pays', () => {
    const host = new GameHost();
    host.newGame({ seed: 'cg-lobby', playerState: 'GBR' });
    const s = host.state;
    const ctx = new Ctx(s);
    const c = convokeCongress(ctx, { topic: 'Teste', members: [], convokedBy: 'GBR', kind: 'generic' })!;
    const p = c.proposals[0];
    const target = c.members.find((m) => m !== 'GBR')!;
    s.states.GBR.treasury = 100_000;
    const before = s.states.GBR.treasury;
    const r = lobbyVote(ctx, c.id, p.id, target, 'subsidy');
    if (r.ok) {
      expect(s.states.GBR.treasury).toBeLessThan(before);
      congressMonthly(new Ctx(s));
      expect(p.votes[target]).toBe('yes');
    } else expect(r.text).toMatch(/recusa/);
  });

  it('[INVARIANTE] a congress guarantee broken: the guarantors are summoned, by the cohesion of the concert', () => {
    const s = fresh('cg-guarantee', 'PRU');
    s.meta.observer = true;
    const ctx = new Ctx(s);
    s.diplomacy.guarantees = [{ id: 'gu_t', congress: 'cg_t', city: 'Viena', area: 'europe', parties: ['SAR', 'MOD'], bound: ['SAR', 'MOD'], guarantors: ['GBR', 'FRA', 'RUS', 'AUS', 'PRU'], until: s.meta.turn + 120 }];
    expect(guaranteesAgainst(ctx, 'SAR', 'MOD')).toHaveLength(1);
    addCohesion(ctx, 'europe', 100);
    const w = declareWar(ctx, 'SAR', 'MOD', { kind: 'conquer', by: 'SAR', target: 'MOD' })!;
    const g = s.diplomacy.guarantees[0];
    expect(g.broken?.by).toBe('SAR');
    expect(g.broken!.honored.length).toBeGreaterThanOrEqual(2);
    for (const x of g.broken!.honored) expect(w.defenders).toContain(x);
    expect(s.states.SAR.infamy).toBeGreaterThan(10);
  });

  it('with a broken concert, few come and the cohesion collapses further', () => {
    const s = fresh('cg-guarantee-weak', 'PRU');
    s.meta.observer = true;
    const ctx = new Ctx(s);
    // ten guarantees: each guarantor draws once per guarantee, so the count is a sample, not one coin
    s.diplomacy.guarantees = Array.from({ length: 10 }, (_, i) => ({ id: `gu_w${i}`, congress: `cg_w${i}`, city: 'Viena', area: 'europe', parties: ['SAR', 'MOD'], bound: ['SAR', 'MOD'], guarantors: ['GBR', 'FRA', 'RUS', 'AUS', 'PRU'], until: s.meta.turn + 120 }));
    addCohesion(ctx, 'europe', -100);
    addCohesion(ctx, 'europe', 10);
    const before = cohesionOf(ctx, 'europe');
    declareWar(ctx, 'SAR', 'MOD', { kind: 'conquer', by: 'SAR', target: 'MOD' });
    const honored = s.diplomacy.guarantees.reduce((t, g) => t + (g.broken?.honored.length ?? 0), 0);
    const refused = s.diplomacy.guarantees.reduce((t, g) => t + (g.broken?.refused.length ?? 0), 0);
    expect(honored).toBeLessThan(refused);
    expect(cohesionOf(ctx, 'europe')).toBeLessThan(before);
  });
});
