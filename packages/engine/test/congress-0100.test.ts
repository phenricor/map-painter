// spec 0.10.0 con-1..con-6: interest in four levels; seats only for the powers with interest in the region (no China
// in a South American congress); staying home for a priority; the lobby of a power with a stake; the cost of voting
// against it; the cost of leaving a friend without your vote.
import { describe, expect, it } from 'vitest';
import type { Congress } from '@mp/shared';
import { Ctx, GameHost, congressMembers, draftCongress } from '../src/index';
import { absenceCost, attendanceWill, disputeRegion } from '../src/systems/congress';
import { interestIn, levelRank } from '../src/systems/regions';

function game(player = 'SAR', seed = 'cg0100') {
  const h = new GameHost();
  h.newGame({ seed: `${seed}-${player}`, playerState: player });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}

describe('con-1 interest in levels', () => {
  it('a capital is critical; China has no interest in the Americas; Britain has a stake where it holds colonies', () => {
    const { ctx } = game();
    expect(interestIn(ctx, 'FRA', 'west_europe').level).toBe('critical');
    for (const r of ['plata', 'andes', 'brazil', 'north_america']) expect(levelRank(interestIn(ctx, 'CHN', r).level), r).toBeLessThanOrEqual(1);
    expect(levelRank(interestIn(ctx, 'GBR', 'plata').level)).toBeGreaterThanOrEqual(2);
    const parts = interestIn(ctx, 'GBR', 'plata').parts;
    expect(Object.keys(parts).length).toBeGreaterThan(0);
  });
});

describe('con-2 seats by interest', () => {
  it('Argentina against Chile: the parties and powers with a stake, never China or Russia', () => {
    const { ctx } = game();
    const region = disputeRegion(ctx, ['CHL']);
    const m = congressMembers(ctx, 'americas', ['ARG', 'CHL'], region);
    expect(m).toEqual(expect.arrayContaining(['ARG', 'CHL']));
    expect(m).not.toContain('CHN');
    expect(m).not.toContain('RUS');
  });

  it('in Europe the European great powers keep their seats', () => {
    const { ctx } = game();
    const m = congressMembers(ctx, 'europe', ['SAR', 'MOD'], disputeRegion(ctx, ['MOD']));
    for (const g of ['GBR', 'FRA', 'AUS', 'PRU', 'RUS']) expect(m).toContain(g);
  });

  it('without the switch, the 0.9.2 seats come back', () => {
    const { ctx } = game();
    (ctx.bal.features as { congressInterest: boolean }).congressInterest = false;
    try {
      const m = congressMembers(ctx, 'americas', ['ARG', 'CHL'], disputeRegion(ctx, ['CHL']));
      for (const g of ctx.s.diplomacy.concert.members) expect(m).toContain(g);
    } finally {
      (ctx.bal.features as { congressInterest: boolean }).congressInterest = true;
    }
  });
});

describe('con-3 going or not', () => {
  it('a power at war over a distant medium stake stays home, with the reason', () => {
    const { s, ctx } = game();
    const c = { region: 'italy', parties: ['SAR', 'MOD'] } as Pick<Congress, 'region' | 'parties' | 'subject'>;
    const calm = attendanceWill(ctx, 'AUS', c);
    expect(calm.reason).toBeUndefined();
    // make Russia busy: an open war of its own
    s.wars.wx = { id: 'wx', name: 'Guerra de teste', attackers: ['RUS'], defenders: ['OTT'], leaders: ['RUS', 'OTT'], startTurn: 0, started: { ...s.meta.date }, warScore: 0 } as never;
    ctx.warsChanged();
    const busy = attendanceWill(ctx, 'RUS', c);
    expect(busy.reason).toBe('guerra própria');
  });
});

describe('con-6 leaving costs', () => {
  it('withdrawing costs prestige and relations with an allied party; not going costs half', () => {
    const { s, ctx } = game();
    s.diplomacy.treaties.push({ id: 'ta', type: 'alliance', members: ['SAR', 'MOD'], started: { ...s.meta.date } });
    ctx.treatiesChanged();
    ctx.setRelation('SAR', 'MOD', 80);
    const c = draftCongress(ctx, { topic: 't', members: ['SAR', 'MOD', 'TUS'], convokedBy: 'GBR', kind: 'war', parties: ['MOD', 'TUS'] }, 'x')!;
    const w = absenceCost(ctx, c, 'SAR', 'withdraw');
    const b = absenceCost(ctx, c, 'SAR', 'boycott');
    expect(w.prestige).toBeGreaterThan(0);
    const mod = w.relations.find((r) => r.id === 'MOD')!;
    expect(mod.delta).toBeLessThan(0);
    expect(Math.abs(b.relations.find((r) => r.id === 'MOD')!.delta - mod.delta / 2)).toBeLessThanOrEqual(1);
  });
});
