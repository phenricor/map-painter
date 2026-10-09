// Congresses with ceremony (docs/DECISIONS "Congressos"): seats, cohesion, votes in the corridors, ten-year
// guarantees and the coalition against whoever breaks them.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, addCohesion, cohesionOf, concertDeterrence, congressMembers, congressMonthly, convokeCongress, declareWar, guaranteesAgainst, lobbyVote, requestCongress, startWar, stepInPlace } from '../src/index';
import { acceptRuling } from '../src/systems/rulings';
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

describe('the concert keeps the peace', () => {
  it('a cohesive concert makes war cost the AI more, above all without a casus belli; a broken one, nothing', () => {
    const s = fresh('cg-deter', 'PRU');
    const ctx = new Ctx(s);
    const high = concertDeterrence(ctx, 'MOD', false);
    expect(high).toBeGreaterThan(concertDeterrence(ctx, 'MOD', true));
    expect(high).toBeGreaterThan(20);
    addCohesion(ctx, 'europe', -100);
    expect(concertDeterrence(ctx, 'MOD', false)).toBe(0);
  });

  it('a war in a cohesive area draws a peace congress from a neutral power within a couple of months', () => {
    let mediated = 0;
    for (const seed of ['cg-med-1', 'cg-med-2', 'cg-med-3', 'cg-med-4', 'cg-med-5']) {
      const s = fresh(seed, 'POR');
      s.meta.observer = true;
      const ctx = new Ctx(s);
      addCohesion(ctx, 'europe', 100);
      const w = startWar(ctx, 'SAR', 'MOD', { kind: 'conquer', by: 'SAR', target: 'MOD' }, 'none', false);
      for (let i = 0; i < 3; i++) stepInPlace(s);
      const c = s.diplomacy.congresses.find((x) => x.warId === w.id);
      if (c) {
        mediated++;
        expect(['SAR', 'MOD']).not.toContain(c.convokedBy);
      }
    }
    expect(mediated).toBeGreaterThanOrEqual(3);
  });

  it('with the concert broken, nobody mediates', () => {
    const s = fresh('cg-med-broken', 'POR');
    s.meta.observer = true;
    const ctx = new Ctx(s);
    addCohesion(ctx, 'europe', -100);
    const w = startWar(ctx, 'SAR', 'MOD', { kind: 'conquer', by: 'SAR', target: 'MOD' }, 'none', false);
    for (let i = 0; i < 3; i++) stepInPlace(s);
    expect(s.diplomacy.congresses.some((x) => x.warId === w.id)).toBe(false);
  });

  it('a just settlement knits the concert; one that rewards the aggressor unravels it', () => {
    for (const just of [true, false]) {
      const s = fresh(`cg-just-${just}`, 'POR');
      s.meta.observer = true;
      s.meta.turn = 5; // congresses do not close on the very first turn
      const ctx = new Ctx(s);
      const c = convokeCongress(ctx, { topic: 'teste', members: ['GBR', 'FRA', 'AUS', 'PRU', 'RUS'], convokedBy: 'GBR', kind: 'generic', area: 'europe' })!;
      c.proposals = [{ id: 'p1', by: 'GBR', description: just ? 'paz justa' : 'prêmio ao agressor', effects: [], votes: {}, just }];
      c.round = c.rounds;
      const before = cohesionOf(ctx, 'europe');
      // everyone votes yes: the proposal's own author always does; force the rest
      for (const m of c.members) c.pledged = { ...(c.pledged ?? {}), [`${m}/p1`]: 'GBR' } as never;
      for (const m of c.members) c.proposals[0].votes[m] = 'yes';
      congressMonthly(ctx);
      expect(c.status).toBe('succeeded');
      if (just) expect(cohesionOf(ctx, 'europe')).toBeGreaterThan(before);
      else expect(cohesionOf(ctx, 'europe')).toBeLessThan(before);
    }
  });

  it('a revision congress is one question; bought votes follow the player; a decision always closes the question', () => {
    const host = new GameHost();
    host.newGame({ seed: 'cg-revision', playerState: 'GBR' });
    const s = host.state;
    const ctx = new Ctx(s);
    // Russia took a province from the Ottomans
    const pid = Object.keys(s.provinces).sort().find((k) => s.provinces[k].owner === 'OTT' && s.provinces[k].cores.includes('OTT'))!;
    s.provinces[pid].owner = 'RUS';
    s.provinces[pid].controller = 'RUS';
    s.worldFlags[`acq:${pid}`] = `${s.meta.turn}:OTT:RUS`;
    ctx.invalidate();
    expect(requestCongress(ctx, 'GBR', { subject: 'RUS' }).ok).toBe(true);
    const c = s.diplomacy.congresses.find((x) => x.status === 'open' && x.subject === 'RUS')!;
    expect(c.proposals.length).toBe(1);
    const motion = c.proposals[0];
    expect(motion.motion).toBe(true);
    expect(motion.by).toBe('GBR');
    expect(motion.description).toMatch(/^Rever o tratado/);
    // the player votes to uphold; a delegation bought in the corridors votes the same way
    host.act({ type: 'congress.vote', congressId: c.id, proposalId: motion.id, vote: 'no' });
    s.states.GBR.treasury = 100_000;
    const target = c.members.find((m) => m !== 'GBR' && m !== 'RUS' && m !== 'OTT' && motion.votes[m] !== 'no')!;
    const r = host.act({ type: 'congress.lobby', congressId: c.id, proposalId: motion.id, target, offer: 'subsidy' });
    if (r.ok) expect(motion.votes[target]).toBe('no');
    s.meta.turn = 1; // the opening month does not vote
    const before = cohesionOf(ctx, c.area ?? 'europe');
    for (let i = 0; i < 6 && c.status === 'open'; i++) congressMonthly(ctx);
    expect(c.status).toBe('succeeded');
    if (r.ok) expect(motion.votes[target]).toBe('no');
    // returned or upheld, the question leaves the table and the concert is not weakened
    expect(requestCongress(ctx, 'GBR', { subject: 'RUS' }).ok).toBe(false);
    expect(cohesionOf(ctx, c.area ?? 'europe')).toBeGreaterThanOrEqual(before);
  });

  it('land moved by a congress decision is not an open conquest afterwards', () => {
    const host = new GameHost();
    host.newGame({ seed: 'cg-oriental', playerState: 'GBR' });
    const s = host.state;
    const ctx = new Ctx(s);
    const c = convokeCongress(ctx, { topic: 'A Questão Oriental', members: ['OTT', 'EGY'], convokedBy: 'GBR', kind: 'oriental_crisis' })!;
    const brit = c.proposals.find((p) => p.by === 'GBR')!;
    for (const m of c.members) brit.votes[m] = 'yes';
    for (const p of c.proposals) if (p !== brit) for (const m of c.members) p.votes[m] = 'no';
    for (const m of c.members) (c.pledged ??= {})[`${m}/${brit.id}`] = 'GBR';
    s.meta.turn = 1;
    for (let i = 0; i < 6 && c.status === 'open'; i++) congressMonthly(ctx);
    // spec 0.6.2: Egypt gives up the provinces, so it answers; it accepts
    expect(c.status).toBe('awaiting');
    expect(c.ruling!.obligated).toBe('EGY');
    acceptRuling(ctx, c);
    expect(c.status).toBe('succeeded');
    const moved = brit.effects.filter((e) => e[0] === 'province.transfer').map((e) => String(e[1]));
    expect(moved.length).toBeGreaterThan(0);
    for (const pid of moved) expect(s.worldFlags[`acq:${pid}`]).toBeUndefined();
    expect(requestCongress(ctx, 'FRA', { subject: 'OTT' }).ok).toBe(false);
  });
});

