// spec 0.5.0 bug-6: one question stays one question; a proposal beaten by another says so; the player can take back
// what it tabled.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, congressesView, requestCongress } from '../src/index';
import { congressTemplates, withdrawProposal } from '../src/systems/congress-floor';

function revision(seed: string) {
  const h = new GameHost();
  h.newGame({ seed, playerState: 'ESP' });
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
  for (const g of ['AUS', 'PRU', 'FRA']) ctx.setRelation(g, 'RUS', 20);
  ctx.invalidate();
  expect(requestCongress(ctx, 'ESP', { subject: 'RUS' }).ok).toBe(true);
  const c = s.diplomacy.congresses.find((x) => x.status === 'open' && x.subject === 'RUS')!;
  return { h, s, ctx, c, pids };
}

describe('bug-6: competing proposals made plain', () => {
  it('a revision congress is one question: every template is blocked with the reason', () => {
    const { ctx, c } = revision('bug6-single');
    const ts = congressTemplates(ctx, c);
    expect(ts.length).toBeGreaterThan(0);
    for (const t of ts) expect(t.blocked).toMatch(/pergunta só/);
  });

  it('beaten by another proposal says so, not "the treaty stands"; withdrawing returns to the single question', () => {
    const { s, ctx, c, pids } = revision('bug6-beaten');
    const motion = c.proposals[0];
    // an old save: the player's one-province alternative, backed by most of the table
    c.proposals.push({ id: `${c.id}_q2`, by: 'ESP', description: 'o Império Russo restitui uma província', effects: [['province.transfer', pids[0], 'OTT']], votes: { ESP: 'yes' }, just: true });
    const mine = c.proposals[1];
    for (const m of c.members) {
      if (m === 'RUS') continue;
      mine.votes[m] = 'yes';
      motion.votes[m] = 'abstain';
      (c.pledged ??= {})[`${m}/${mine.id}`] = 'ESP';
    }
    const v = congressesView(s).find((x) => x.id === c.id)!;
    const pm = v.proposals.find((p) => p.id === motion.id)!;
    expect(pm.forecast!.passes).toBe(false);
    expect(pm.forecast!.label).toMatch(/^superada hoje por /);
    expect(pm.forecast!.label).not.toMatch(/tratado é mantido/);
    expect(v.proposals.find((p) => p.id === mine.id)!.withdrawable).toBe(true);
    expect(pm.withdrawable).toBe(false);
    // the default question cannot be taken back; the player's own can
    expect(withdrawProposal(ctx, c.id, motion.id).ok).toBe(false);
    const r = withdrawProposal(ctx, c.id, mine.id);
    expect(r.ok).toBe(true);
    expect(r.text).toMatch(/pergunta só/);
    expect(c.proposals.map((p) => p.id)).toEqual([motion.id]);
    expect(Object.keys(c.pledged ?? {}).some((k) => k.endsWith(`/${mine.id}`))).toBe(false);
  });
});
