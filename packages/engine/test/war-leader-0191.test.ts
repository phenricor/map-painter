// Spec 0.19.1 lid-1/lid-2: who leads a side signs its general peace. A dependent hands a defensive war to its
// overlord as soon as it joins (an offensive war of its own stays its own); the leader can hand the side to an ally.
import { describe, expect, it } from 'vitest';
import { GameHost } from '../src/host';
import { Ctx } from '../src/ctx';
import { joinWar, sideLeader, startWar } from '../src/systems/war';

const game = (p = 'SAR') => {
  const h = new GameHost();
  h.newGame({ seed: 'lid', playerState: p });
  return h;
};
const makeVassal = (h: GameHost, overlord: string, v: string) => {
  h.state.states[v].overlord = overlord;
  if (!h.state.states[overlord].vassals.includes(v)) h.state.states[overlord].vassals.push(v);
};

describe('lid-1 a dependent does not lead its overlord', () => {
  it('attacked, the dependent hands the defence to the overlord that joins', () => {
    const h = game();
    makeVassal(h, 'AUS', 'TUS');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'SAR', 'TUS', { kind: 'humiliate', by: 'SAR', target: 'TUS' }, 'core', true);
    if (!w.defenders.includes('AUS')) joinWar(ctx, w.id, 'AUS', 'def');
    expect(sideLeader(w, 'def')).toBe('AUS');
  });
  it('a war the dependent started stays its own', () => {
    const h = game();
    makeVassal(h, 'AUS', 'TUS');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'TUS', 'SAR', { kind: 'humiliate', by: 'TUS', target: 'SAR' }, 'core', true);
    if (!w.attackers.includes('AUS')) joinWar(ctx, w.id, 'AUS', 'att');
    expect(sideLeader(w, 'att')).toBe('TUS');
  });
});

describe('lid-2 the leader hands the side to an ally', () => {
  it('the ally leads and makes the general peace; the old leader no longer can', () => {
    const h = game('SAR');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'SAR', 'AUS', { kind: 'humiliate', by: 'SAR', target: 'AUS' }, 'core', true);
    joinWar(ctx, w.id, 'FRA', 'att');
    const r = h.act({ type: 'war.leader', warId: w.id, to: 'FRA' });
    expect(r.ok, r.text).toBe(true);
    expect(sideLeader(h.state.wars[w.id], 'att')).toBe('FRA');
    const g = h.act({ type: 'peace.general', warId: w.id, deals: [{ enemy: 'AUS', terms: [{ kind: 'white_peace' }] }] });
    expect(g.ok).toBe(false);
    // not to someone outside the side
    expect(h.act({ type: 'war.leader', warId: w.id, to: 'RUS' }).ok).toBe(false);
  });
});
