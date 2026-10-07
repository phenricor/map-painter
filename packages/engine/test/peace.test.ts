// Player peace table: custom terms, per-term costs, validation (docs/03 § 6.6).
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, peaceOptions, startWar, hashState, replay } from '../src/index';

function warSarAus() {
  const host = new GameHost();
  host.newGame({ seed: 'peace-table', playerState: 'SAR' });
  const ctx = new Ctx(host.state);
  const w = startWar(ctx, 'SAR', 'AUS', { kind: 'conquer', by: 'SAR', target: 'AUS' }, 'core', false);
  // Lombardy occupied, score set as if the campaign went well
  const milan = Object.values(host.state.provinces).find((p) => p.owner === 'AUS' && p.name.includes('Milão'))!;
  milan.controller = 'SAR';
  w.warScore = 40;
  return { host, w, milan };
}

describe('peace table', () => {
  it('lists money, prestige and provinces with costs; occupied land is cheaper than unoccupied', () => {
    const { host, w, milan } = warSarAus();
    const o = peaceOptions(new Ctx(host.state), w, 'SAR')!;
    expect(o.score).toBe(40);
    expect(o.indemnity?.cost).toBeGreaterThan(0);
    expect(o.humiliate?.cost).toBeGreaterThan(0);
    expect(o.vassalize).toBeUndefined(); // Austria is a great power
    const m = o.provinces.find((p) => p.id === milan.id)!;
    expect(m.occupied).toBe(true);
    expect(o.provinces[0].occupied).toBe(true); // occupied first
    const unocc = o.provinces.find((p) => !p.occupied && !p.capital)!;
    expect(unocc.cost / Math.max(3, host.state.provinces[unocc.id].development)).toBeCloseTo(1.5, 0);
  });

  it('accepts terms within the score, refuses beyond it with a reason, and applies money and land', () => {
    const { host, w, milan } = warSarAus();
    const o = peaceOptions(new Ctx(host.state), w, 'SAR')!;
    const all = o.provinces.slice(0, 12).map((p) => ({ kind: 'province' as const, province: p.id, to: 'SAR' }));
    const tooMuch = host.act({ type: 'peace.propose', warId: w.id, terms: all });
    expect(tooMuch.ok).toBe(false);
    expect(tooMuch.text).toMatch(/recusa/);
    const bad = host.act({ type: 'peace.propose', warId: w.id, terms: [{ kind: 'province', province: host.state.states.SAR.capital, to: 'SAR' }] });
    expect(bad.ok).toBe(false);
    const treasury = host.state.states.SAR.treasury;
    const r = host.act({ type: 'peace.propose', warId: w.id, terms: [{ kind: 'province', province: milan.id, to: 'SAR' }, { kind: 'indemnity' }, { kind: 'reform', reform: 'constitution' }] });
    expect(r.ok).toBe(true);
    expect(host.state.provinces[milan.id].owner).toBe('SAR');
    expect(host.state.states.SAR.treasury).toBeGreaterThan(treasury);
    expect(host.state.states.AUS.reforms.constitution).toBeGreaterThanOrEqual(1);
    expect(host.state.wars[w.id]).toBeUndefined();
  });

  it('peace proposals are logged actions and replay', () => {
    const host = new GameHost();
    host.newGame({ seed: 'peace-replay', playerState: 'SAR' });
    host.act({ type: 'war.declare', target: 'PAR', goal: { kind: 'conquer', by: 'SAR', target: 'PAR' } });
    host.advance(10);
    const w = Object.values(host.state.wars).find((x) => x.attackers.includes('SAR') && x.defenders.includes('PAR'));
    if (w) host.act({ type: 'peace.propose', warId: w.id, terms: [{ kind: 'indemnity' }] });
    host.advance(2);
    expect(hashState(replay(host.state))).toBe(hashState(host.state));
  });
});
