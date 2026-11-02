// Capitals: a lost capital moves at once (with a price); moving it by decision is slow, expensive and contested.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, capitalMoveBlocked, createStateFromProvinces, stepInPlace, transferProvince } from '../src/index';
import { fresh, run } from './helpers';
const yieldToRunner = () => new Promise<void>((r) => setImmediate(r));

describe('capitals', () => {
  it('losing the capital moves the government to the best remaining province, at a cost', () => {
    const s = fresh('capital-loss', 'PRU');
    const ctx = new Ctx(s);
    const cap = s.states.SAR.capital;
    const stab = s.states.SAR.stability;
    transferProvince(ctx, cap, 'AUS');
    expect(s.states.SAR.capital).not.toBe(cap);
    expect(s.provinces[s.states.SAR.capital].owner).toBe('SAR');
    expect(s.provinces[s.states.SAR.capital].capitalOf).toBe('SAR');
    expect(s.states.SAR.stability).toBeLessThan(stab);
  });

  it('a new state carved from several owners leaves each of them with a capital', () => {
    const s = fresh('capital-carve', 'PRU');
    const ctx = new Ctx(s);
    const provs = [s.states.TUS.capital, s.states.MOD.capital];
    createStateFromProvinces(ctx, { id: 'ITX', name: 'Itália Central', adjective: 'centro-italiano', color: '#888888', provinces: provs, culture: 'north_italian', government: 'constitutional_monarchy', ideology: 'liberal', from: 'TUS' });
    for (const id of ['TUS', 'MOD']) {
      const st = s.states[id];
      if (ctx.exists(id)) expect(s.provinces[st.capital].owner).toBe(id);
    }
  });

  it('[INVARIANTE] after decades of play every live state owns its capital', { timeout: 300_000 }, async () => {
    const s = fresh('capital-invariant', 'PRU');
    for (let y = 0; y < 20; y++) {
      run(s, 12);
      await yieldToRunner();
    }
    const ctx = new Ctx(s);
    for (const id of ctx.liveStates()) expect(s.provinces[s.states[id].capital]?.owner, id).toBe(id);
  });

  it('moving the capital: refused without money; accepted, it takes 24 months and costs legitimacy', () => {
    const host = new GameHost();
    host.newGame({ seed: 'capital-move', playerState: 'SAR' });
    const s = host.state;
    const target = new Ctx(s).provincesOf('SAR').find((p) => p !== s.states.SAR.capital && s.provinces[p].culture === s.states.SAR.primaryCulture)!;
    s.states.SAR.treasury = 0;
    expect(host.act({ type: 'capital.move', province: target }).ok).toBe(false);
    s.states.SAR.treasury = 10_000;
    const leg = s.states.SAR.legitimacy;
    expect(capitalMoveBlocked(new Ctx(s), 'SAR', target)).toBeNull();
    expect(host.act({ type: 'capital.move', province: target }).ok).toBe(true);
    expect(s.states.SAR.legitimacy).toBeLessThan(leg);
    for (let i = 0; i < 13; i++) stepInPlace(s);
    expect(s.states.SAR.capital).not.toBe(target);
    expect(s.pendingEvents.some((p) => p.event.id === 'system.capital_move')).toBe(true);
    for (let i = 0; i < 14; i++) stepInPlace(s);
    expect(s.states.SAR.capital).toBe(target);
    expect(host.act({ type: 'capital.move', province: new Ctx(s).provincesOf('SAR')[0] }).ok).toBe(false);
  });
});
