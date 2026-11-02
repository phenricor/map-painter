// Spec 0.30.0 — structures of power: the invariants of docs/specs/poder/02-regras.md (P-2, P-3, LIG-3, CON-4) and the
// hooks that make the levers real (economy, stability). Few tests, each on a rule that must never break.
import { describe, expect, it } from 'vitest';
import { EFFECTS } from '@mp/shared';
import { Ctx, GameHost, applyPowerAction, leagueYearly, vitalVeto } from '../src/index';
import { stepInPlace } from '../src/tick';
import { fresh, giveAmbition } from './helpers';

describe('P-2: effects touch inputs, never computed results', () => {
  it('no DSL effect writes ambition progress, trade shares, league score or rivalry', () => {
    const forbidden = /^(ambition\.(progress|achieve)|trade\.(share|income)|league\.|rivalry\.)/;
    expect(Object.keys(EFFECTS).filter((k) => forbidden.test(k))).toEqual([]);
  });
});

describe('P-3: one door for player, minister and AI', () => {
  it('the same action gets the same answer from the player and from an AI', () => {
    const h = new GameHost();
    h.newGame({ seed: 'p3', playerState: 'GBR' });
    const action = { type: 'ambition.declare', field: 'ascent', area: { scale: 'league', id: 'world' } } as const;
    const player = h.act(action);
    const ai = applyPowerAction(new Ctx(structuredClone(h.state)), 'FRA', action);
    expect(player.ok).toBe(false);
    expect(ai?.ok).toBe(false);
    expect(ai?.text).toBe(player.text);
  });
});

describe('LIG-3: two Januaries below the keep cut and a member falls', () => {
  it('a world member under heavy penalties is relegated on the second January, not the first', () => {
    const s = fresh('lig3', 'SAR');
    const ctx = new Ctx(s);
    const gp = ctx.liveStates().find((x) => s.states[x].tier === 'great_power' && x !== 'GBR')!;
    s.power.standing[gp] = { below: 0, domainYears: 0, penalties: [{ pts: 1000, until: s.meta.turn + 999, why: 'teste' }], achieved: [], failures: [] };
    s.meta.date = { year: 1841, month: 1 };
    leagueYearly(new Ctx(s));
    expect(s.states[gp].tier).toBe('great_power');
    s.meta.date = { year: 1842, month: 1 };
    s.meta.turn += 12;
    leagueYearly(new Ctx(s));
    expect(s.states[gp].tier).not.toBe('great_power');
  });
});

describe('CON-4: the vital veto', () => {
  it('the judged party never vetoes; a world member vetoes only what harms its ambition there', () => {
    const s = fresh('con4', 'SAR');
    const ctx = new Ctx(s);
    const area = { scale: 'continent', id: 'africa' } as const;
    giveAmbition(s, 'GBR', 'colonial', area);
    giveAmbition(s, 'FRA', 'colonial', area);
    const c = { id: 'cg_t', topic: 't', city: 'Viena', convokedBy: 'GBR', members: ['GBR', 'FRA', 'RUS'], round: 1, rounds: 2, started: { ...s.meta.date }, status: 'open', kind: 'spheres', subject: 'FRA', sphere: area, region: 'africa', proposals: [] } as never;
    const p = { id: 'p1', by: 'GBR', description: 'neutralizar', effects: [['ambition.neutralize', 'continent', 'africa']], votes: {} } as never;
    expect(vitalVeto(ctx, c, p, 'FRA')).toBe(false);
    expect(vitalVeto(ctx, c, p, 'GBR')).toBe(true);
    expect(vitalVeto(ctx, c, p, 'RUS')).toBe(false);
  });
});

describe('the levers reach the budget', () => {
  it('public works cost money every month and show in the expenses; trade income shows in the income', () => {
    const h = new GameHost();
    h.newGame({ seed: 'levers', playerState: 'FRA' });
    for (let i = 0; i < 3; i++) stepInPlace(h.state);
    const region = new Ctx(h.state).provincesOf('FRA').map((p) => h.regionOfProvince(p))[0];
    const r = h.act({ type: 'region.works', region, on: true });
    expect(r.ok, r.text).toBe(true);
    stepInPlace(h.state);
    const st = h.state.states.FRA;
    expect(st.expenseBreakdown?.programas_regionais).toBeGreaterThan(0);
    expect(st.incomeBreakdown?.comercio ?? 0).toBeGreaterThan(0);
  });
});
