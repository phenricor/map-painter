// spec 0.5.0 bug-4: a congress restores the borders taken from a victim, not one province at a time.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, congressMonthly, requestCongress } from '../src/index';
import { congressTemplates, proposeTemplate } from '../src/systems/congress-floor';

function seize(h: GameHost, ctx: Ctx, from: string, to: string, n: number): string[] {
  const s = h.state;
  const pids = Object.keys(s.provinces)
    .sort()
    .filter((k) => s.provinces[k].owner === from && s.provinces[k].cores.includes(from) && k !== s.states[from].capital)
    .slice(0, n);
  for (const pid of pids) {
    s.provinces[pid].owner = to;
    s.provinces[pid].controller = to;
    s.worldFlags[`acq:${pid}`] = `${s.meta.turn}:${from}:${to}`;
  }
  ctx.invalidate();
  return pids;
}

describe('bug-4: restore the borders', () => {
  it('ten provinces taken from one victim come back in one proposal', () => {
    const h = new GameHost();
    h.newGame({ seed: 'bug4-ten', playerState: 'GBR' });
    const s = h.state;
    const ctx = new Ctx(s);
    const taken = seize(h, ctx, 'OTT', 'RUS', 10);
    expect(taken.length).toBe(10);
    expect(requestCongress(ctx, 'GBR', { subject: 'RUS' }).ok).toBe(true);
    const c = s.diplomacy.congresses.find((x) => x.status === 'open' && x.subject === 'RUS')!;
    // the default question already returns everything taken from the parties
    const motion = c.proposals[0];
    expect(motion.effects.filter((e) => e[0] === 'province.transfer').length).toBe(10);
    const t = congressTemplates(ctx, c).find((x) => x.id === 'restore:RUS:OTT')!;
    expect(t.label).toMatch(/Restaurar as fronteiras de .*\(10 províncias\)/);
    expect(t.effects.filter((e) => e[0] === 'province.transfer').length).toBe(10);
    // in a revision congress the question already returns them all, so the template is not tabled there (bug-6)
    expect(t.blocked).toMatch(/pergunta só/);
    expect(proposeTemplate(ctx, c.id, t.id).ok).toBe(false);
    for (const m of c.members) {
      motion.votes[m] = 'yes';
      (c.pledged ??= {})[`${m}/${motion.id}`] = 'GBR';
    }
    s.meta.turn = Math.max(1, s.meta.turn);
    for (let i = 0; i < 6 && c.status === 'open'; i++) congressMonthly(ctx);
    for (const pid of taken) expect(s.provinces[pid].owner).toBe('OTT');
  });

  it('two victims: one template per victim, and one with every province', () => {
    const h = new GameHost();
    h.newGame({ seed: 'bug4-two', playerState: 'GBR' });
    const s = h.state;
    const ctx = new Ctx(s);
    seize(h, ctx, 'OTT', 'RUS', 3);
    seize(h, ctx, 'PER', 'RUS', 2);
    expect(requestCongress(ctx, 'GBR', { subject: 'RUS' }).ok).toBe(true);
    const c = s.diplomacy.congresses.find((x) => x.status === 'open' && x.subject === 'RUS')!;
    const ts = congressTemplates(ctx, c).filter((x) => x.id.startsWith('restore:'));
    expect(ts.map((x) => x.id).sort()).toEqual(['restore:RUS:OTT', 'restore:RUS:PER', 'restore:all']);
    const all = ts.find((x) => x.id === 'restore:all')!;
    expect(all.effects.filter((e) => e[0] === 'province.transfer').length).toBe(5);
    expect(all.label).toMatch(/\(5 províncias\)/);
  });
});
