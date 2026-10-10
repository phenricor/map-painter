// spec 0.8.0 lei-1: the law detail comes from the engine's rules; the permissions are the same checks the actions run.
import { describe, expect, it } from 'vitest';
import { LAW_IDS } from '@mp/shared';
import { Ctx, GameHost } from '../src/index';
import { lawDetail } from '../src/systems/laws';
import { investmentAllowed } from '../src/systems/economy';
import { warBlocked } from '../src/systems/factions';

function game(player = 'GBR') {
  const h = new GameHost();
  h.newGame({ seed: `law080-${player}`, playerState: player });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}

describe('lei-1 law detail', () => {
  it('every level of every law says something, association and constitution included', () => {
    const { ctx } = game();
    for (const law of LAW_IDS) {
      const d = lawDetail(ctx, 'GBR', law);
      expect(d.length, law).toBeGreaterThan(1);
      for (const lv of d) expect(lv.lines.length, `${law} ${lv.level}`).toBeGreaterThan(0);
      expect(d.filter((x) => x.current)).toHaveLength(1);
    }
  });

  it('suffrage: who votes and the chamber at each level; the groups move; the vote one step away', () => {
    const { ctx } = game();
    const d = lawDetail(ctx, 'GBR', 'suffrage');
    expect(d.every((x) => x.electorate && x.electorate.length === 8)).toBe(true);
    expect(d.some((x) => x.seats && Object.keys(x.seats).length > 0)).toBe(true);
    const next = d.find((x) => x.steps === 1);
    expect(next?.vote).toBeDefined();
    expect(d.some((x) => !x.current && x.groups.length > 0)).toBe(true);
  });

  it('the neutrality permission is the check war.declare runs', () => {
    const { h, s, ctx } = game();
    const neutral = lawDetail(ctx, 'GBR', 'foreign_policy').find((x) => x.level === 0)!;
    expect(neutral.lines.some((l) => l.kind === 'forbid' && /guerra/.test(l.text))).toBe(true);
    s.states.GBR.reforms.foreign_policy = 0;
    expect(warBlocked(ctx, 'GBR')).toMatch(/neutralidade/);
    const r = h.act({ type: 'war.declare', target: 'FRA', cb: 'none', goal: { kind: 'humiliate' } } as never);
    expect(r.ok).toBe(false);
  });

  it('the schools permission is the check investment runs', () => {
    const { s, ctx } = game();
    const pid = ctx.provincesOf('GBR')[0];
    s.provinces[pid].literacy = 0.5;
    s.states.GBR.reforms.public_education = 0;
    const d = lawDetail(ctx, 'GBR', 'public_education');
    expect(d.find((x) => x.level === 0)!.lines.some((l) => l.kind === 'forbid')).toBe(true);
    expect(investmentAllowed(ctx, 'GBR', 'schools', pid)).toMatch(/educação pública/);
    s.states.GBR.reforms.public_education = 1;
    expect(investmentAllowed(ctx, 'GBR', 'schools', pid)).toBeNull();
  });
});
