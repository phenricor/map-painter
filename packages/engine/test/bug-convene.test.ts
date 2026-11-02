// spec 0.5.0 bug-5: the will to convene — motive × hope × availability × personality; the victim may call; a failed
// congress costs its convener prestige (the player too); the player sees the chance before calling.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, congressMonthly, conveneAvailability, conveneCandidates, conveneHope, conveneMotive, conveneWill, requestCongress, topicFor, concertView } from '../src/index';

function conquest(seed: string, player = 'ESP') {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  const s = h.state;
  const ctx = new Ctx(s);
  const pids = Object.keys(s.provinces)
    .sort()
    .filter((k) => s.provinces[k].owner === 'OTT' && s.provinces[k].cores.includes('OTT') && k !== s.states.OTT.capital)
    .slice(0, 3);
  for (const pid of pids) {
    s.provinces[pid].owner = 'RUS';
    s.provinces[pid].controller = 'RUS';
    s.worldFlags[`acq:${pid}`] = `${s.meta.turn}:OTT:RUS`;
  }
  s.diplomacy.concert.cohesion = 70;
  ctx.invalidate();
  // same footing for the powers compared: calm at home, no traits
  for (const g of ['GBR', 'FRA', 'AUS', 'OTT']) {
    s.states[g].stability = 30;
    const r = s.states[g].ruler;
    if (r && s.characters[r]) s.characters[r].traits = [];
  }
  const t = topicFor(ctx, { subject: 'RUS' })!;
  return { h, s, ctx, t, pids };
}

describe('bug-5: the will to convene', () => {
  it('a power hostile to the conqueror wants the revision at least 3× more than a friendly one', () => {
    const { s, ctx, t } = conquest('bug5-hostile');
    // spec 0.18.2 rev-3: the concert revises an excessive winner — here an infamous one
    s.states.RUS.infamy = 45;
    // no protector of Russia at the table, and since spec 0.10.0 con-2 only the powers with interest sit: the great
    // powers cool to Russia make the revision winnable
    for (const g of ['AUS', 'PRU']) ctx.setRelation(g, 'RUS', -45);
    ctx.setRelation('GBR', 'RUS', -40);
    ctx.setRelation('FRA', 'RUS', 70);
    expect(conveneMotive(ctx, 'GBR', t)).toBeGreaterThan(3 * conveneMotive(ctx, 'FRA', t));
    // a friend that would not go as far as a veto
    ctx.setRelation('FRA', 'RUS', 55);
    const hostile = conveneWill(ctx, 'GBR', t);
    const friendly = conveneWill(ctx, 'FRA', t);
    // spec 0.30.0 CON-3: the vote is weighed by the league, so the odds move; the hostile one still wants it more
    expect(hostile.motive).toBeGreaterThanOrEqual(3 * friendly.motive);
    expect(hostile.will).toBeGreaterThanOrEqual(friendly.will);
  });

  it('the victim may call the revision only against an infamous winner (spec 0.18.2 rev-1), then with the strongest motive', () => {
    const { s, ctx, t } = conquest('bug5-victim');
    // a signed peace binds: the loser does not reopen it
    expect(conveneCandidates(ctx, t)).not.toContain('OTT');
    expect(requestCongress(ctx, 'OTT', { subject: 'RUS' }).ok).toBe(false);
    s.states.RUS.infamy = 50;
    expect(conveneCandidates(ctx, t)).toContain('OTT');
    expect(conveneMotive(ctx, 'OTT', t)).toBeGreaterThanOrEqual(1);
    expect(requestCongress(ctx, 'OTT', { subject: 'RUS' }).ok).toBe(true);
  });

  it('a state in crisis (stability −25) has availability 0.1 or less', () => {
    const { s, ctx, t } = conquest('bug5-crisis');
    s.states.AUS.stability = -25;
    expect(conveneAvailability(ctx, 'AUS', t)).toBeLessThanOrEqual(0.1);
  });

  it("spec 0.30.0 CON-4: friendship is no veto — a revision of the subject's conquests is never vetoed by its friends", () => {
    const { ctx, t } = conquest('bug5-veto');
    ctx.setRelation('GBR', 'RUS', -40);
    ctx.setRelation('AUS', 'RUS', 85);
    ctx.setRelation('AUS', 'GBR', -20);
    const h = conveneHope(ctx, 'GBR', t);
    expect(h.veto).toBe(false);
  });

  it("a failed congress costs its convener prestige (the player too); the open question shows the chance and the cost", () => {
    const { s, ctx } = conquest('bug5-fail', 'GBR');
    const issue = concertView(s).areas.flatMap((a) => a.issues).find((i) => i.subject === 'RUS')!;
    expect(issue.outlook).toBeDefined();
    expect(issue.outlook!.failCost).toBe(5);
    expect(issue.outlook!.chance).toBeGreaterThanOrEqual(0);
    expect(issue.outlook!.chance).toBeLessThanOrEqual(100);
    expect(requestCongress(ctx, 'GBR', { subject: 'RUS' }).ok).toBe(true);
    const c = s.diplomacy.congresses.find((x) => x.status === 'open' && x.subject === 'RUS')!;
    const motion = c.proposals[0];
    for (const m of c.members) {
      motion.votes[m] = m === 'GBR' ? 'yes' : 'no';
      (c.pledged ??= {})[`${m}/${motion.id}`] = m === 'GBR' ? 'GBR' : 'RUS';
    }
    const before = s.states.GBR.prestige;
    s.meta.turn = Math.max(1, s.meta.turn);
    for (let i = 0; i < 6 && c.status === 'open'; i++) congressMonthly(ctx);
    expect(c.status).not.toBe('open');
    expect(s.states.GBR.prestige).toBe(Math.max(0, before - 5));
  });
});
