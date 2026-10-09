// spec 0.5.0 bug-2: the judged party never vetoes its own revision; a protector does, and the close says why.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, congressMonthly, requestCongress, tallyProposal } from '../src/index';
import { acceptRuling } from '../src/systems/rulings';

function revision(seed: string) {
  const host = new GameHost();
  host.newGame({ seed, playerState: 'GBR' });
  const s = host.state;
  const ctx = new Ctx(s);
  // Russia (a great power) took a province from the Ottomans
  const pid = Object.keys(s.provinces).sort().find((k) => s.provinces[k].owner === 'OTT' && s.provinces[k].cores.includes('OTT'))!;
  s.provinces[pid].owner = 'RUS';
  s.provinces[pid].controller = 'RUS';
  s.worldFlags[`acq:${pid}`] = `${s.meta.turn}:OTT:RUS`;
  ctx.invalidate();
  expect(requestCongress(ctx, 'GBR', { subject: 'RUS' }).ok).toBe(true);
  const c = s.diplomacy.congresses.find((x) => x.status === 'open' && x.subject === 'RUS')!;
  const motion = c.proposals[0];
  // nobody but the test decides: every vote is fixed (pledged), and no great power is close to Russia
  for (const m of c.members) if (m !== 'RUS' && s.states[m].tier === 'great_power') ctx.setRelation(m, 'RUS', 0);
  const cast = (votes: (m: string) => 'yes' | 'no') => {
    for (const m of c.members) {
      motion.votes[m] = votes(m);
      (c.pledged ??= {})[`${m}/${motion.id}`] = votes(m) === 'yes' ? 'GBR' : 'RUS';
    }
  };
  const run = () => {
    s.meta.turn = Math.max(1, s.meta.turn);
    for (let i = 0; i < 6 && c.status === 'open'; i++) congressMonthly(ctx);
  };
  const closing = () => s.pendingEvents.find((p) => p.event.id === 'system.congress_close')?.event.text ?? '';
  return { s, ctx, c, motion, pid, cast, run, closing };
}

describe('bug-2: a revision that wins the vote is adopted', () => {
  it("a great power's treaty is revised by a weighted majority: Russia's own no is not a veto", () => {
    const { s, ctx, c, motion, pid, cast, run } = revision('bug2-pass');
    cast((m) => (m === 'RUS' ? 'no' : 'yes'));
    const t = tallyProposal(ctx, c, motion);
    expect(t.veto).toBe(false);
    expect(t.margin).toBeGreaterThan(0);
    run();
    // spec 0.6.2: adopted, it waits for Russia's answer; Russia accepts
    expect(c.status).toBe('awaiting');
    acceptRuling(ctx, c);
    expect(c.status).toBe('succeeded');
    expect(s.provinces[pid].owner).toBe('OTT');
  });

  it('a great power close to the judged party vetoes, and the close names it', () => {
    const { s, ctx, c, pid, cast, run, closing } = revision('bug2-veto');
    ctx.setRelation('AUS', 'RUS', 80);
    cast((m) => (m === 'RUS' || m === 'AUS' ? 'no' : 'yes'));
    run();
    expect(s.provinces[pid].owner).toBe('RUS');
    expect(closing()).toMatch(/é mantido/);
    expect(closing()).toContain(`Vetado por ${ctx.stateName('AUS')}`);
  });

  it('upheld without a veto, the close shows the count', () => {
    const { s, c, pid, cast, run, closing } = revision('bug2-count');
    cast((m) => (m === 'GBR' ? 'yes' : 'no'));
    run();
    expect(c.status).toBe('succeeded');
    expect(s.provinces[pid].owner).toBe('RUS');
    expect(closing()).toMatch(/\d+ pela revisão × \d+ pelo tratado/);
  });
});
