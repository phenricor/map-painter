// spec 0.18.2 rev-1..rev-4: a signed peace binds; the concert revises only an excessive winner, voting by interest
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost } from '../src/index';
import { convokeCongress, requestCongress, revisableAcquisitions, revisionBlocked, voteUtility } from '../src/systems/congress';
import { transferProvince } from '../src/systems/territory';
import { addTreaty } from '../src/systems/diplomacy';

function setup() {
  const h = new GameHost();
  h.newGame({ seed: 'rev0182', playerState: 'SAR' });
  const s = h.state;
  const ctx = new Ctx(s);
  s.diplomacy.concert.cohesion = 80;
  // France takes an Austrian province of another people
  const pid = ctx.provincesOf('AUS').find((p) => p !== s.states.AUS.capital && s.provinces[p].culture !== s.states.FRA.primaryCulture)!;
  transferProvince(ctx, pid, 'FRA');
  s.states.FRA.infamy = 10;
  return { h, s, ctx, pid };
}

describe('rev-1 a signed peace binds', () => {
  it('the loser and its allies cannot call the revision; after a hard peace or against an infamous winner they can', () => {
    const { s, ctx } = setup();
    expect(revisionBlocked(ctx, 'AUS', 'FRA')).toMatch(/assinou/);
    expect(requestCongress(ctx, 'AUS', { subject: 'FRA' }).ok).toBe(false);
    addTreaty(ctx, 'alliance', ['AUS', 'BAV']);
    expect(revisionBlocked(ctx, 'BAV', 'FRA')).toMatch(/aliado/);
    s.states.FRA.infamy = 50;
    expect(revisionBlocked(ctx, 'AUS', 'FRA')).toBeNull();
    s.states.FRA.infamy = 10;
    (s.states.AUS.revanchism ??= {}).FRA = 40;
    expect(revisionBlocked(ctx, 'AUS', 'FRA')).toBeNull();
  });
});

describe('rev-4 only another people\'s land is revised', () => {
  it('a province of the winner\'s own culture is not revisable', () => {
    const { s, ctx, pid } = setup();
    expect(revisableAcquisitions(ctx, 'FRA').map((a) => a.pid)).toContain(pid);
    s.provinces[pid].culture = s.states.FRA.primaryCulture;
    expect(revisableAcquisitions(ctx, 'FRA')).toEqual([]);
    expect(revisionBlocked(ctx, 'GBR', 'FRA')).toMatch(/Nada a rever/);
  });
});

describe('rev-2 votes by interest', () => {
  it('the winner\'s ally leans against the revision, the loser\'s ally for it', () => {
    const { ctx } = setup();
    addTreaty(ctx, 'alliance', ['FRA', 'SAR']);
    addTreaty(ctx, 'alliance', ['AUS', 'BAV']);
    const c = convokeCongress(ctx, { topic: 'O tratado imposto por França', members: ['FRA', 'AUS', 'SAR', 'BAV', 'GBR', 'RUS', 'PRU'], convokedBy: 'GBR', kind: 'settlement', subject: 'FRA', parties: ['FRA', 'AUS'] })!;
    const rev = c.proposals.find((p) => p.effects.some((e) => e[0] === 'province.transfer'))!;
    expect(rev).toBeTruthy();
    expect(voteUtility(ctx, c, 'SAR', rev)).toBeLessThan(voteUtility(ctx, c, 'BAV', rev));
    expect(voteUtility(ctx, c, 'SAR', rev)).toBeLessThan(-5);
  });
});
