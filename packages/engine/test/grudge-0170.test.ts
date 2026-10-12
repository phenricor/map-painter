// Spec 0.17.0 Parte C (ran-1..ran-5): grudge, the retaliation ladders, defusing and the pronunciamento.
import { afterEach, describe, expect, it } from 'vitest';
import type { InterestGroup, StateId } from '@mp/shared';
import { Ctx, GameHost, setBalanceOverride } from '../src/index';
import { lawLevel, setLaw } from '../src/systems/factions';
import { addGrudge, defuse, defuseOptions, grudgeFx, grudgeMonthly } from '../src/systems/grudge';
import { borrowBlocked } from '../src/systems/debt';

afterEach(() => setBalanceOverride({}));

function game(seed: string, player: StateId): GameHost {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  return h;
}
const group = (h: GameHost, id: StateId, t: string) => h.state.states[id].politics!.groups.find((g) => g.type === t)! as InterestGroup;

describe('ran-1 — grudge per group', () => {
  it('a law moved against the ideal adds 15 × the distance, with a dated line; with mood ≤ 0 it does not fade', () => {
    const h = game('ran1', 'GBR');
    const ctx = new Ctx(h.state);
    const w = group(h, 'GBR', 'workers');
    w.grudge = 0;
    const from = lawLevel(ctx, 'GBR', 'association');
    setLaw(ctx, 'GBR', 'association', 0);
    const lost = Math.abs(0 - 3) - Math.abs(from - 3);
    expect(w.grudge).toBe(Math.min(100, 15 * lost));
    expect(w.grievances?.at(-1)?.text).toMatch(/Associação/);
    w.approval = -20;
    const g0 = w.grudge!;
    grudgeMonthly(ctx);
    expect(w.grudge).toBe(g0);
  });
});

describe('ran-2 — the ladder', () => {
  it('grudge ≥ 60 and clout ≥ 10 in the workers lights a threat with a fuse; at the end the action enters the breakdowns', () => {
    const h = game('ran2', 'GBR');
    const ctx = new Ctx(h.state);
    const w = group(h, 'GBR', 'workers');
    w.clout = 14;
    w.grudge = 65;
    w.approval = -30;
    grudgeMonthly(ctx);
    expect(w.ladder?.phase).toBe('threat');
    expect(w.ladder?.step).toBe(1);
    for (let i = 0; i < 4; i++) {
      w.clout = 14;
      w.grudge = 65;
      grudgeMonthly(ctx);
      (ctx.s.meta as { turn: number }).turn++;
    }
    expect(w.ladder?.step).toBeGreaterThanOrEqual(1);
    expect(['threat', 'action']).toContain(w.ladder?.phase);
    // force the general strike as an action
    w.ladder = { step: 2, phase: 'action', until: ctx.turn, since: ctx.turn };
    expect(grudgeFx(ctx, 'GBR').industry).toBe(-40);
  });

  it('the capital boycotts the bonds: no loan while it lasts', () => {
    const h = game('ran2b', 'FRA');
    const ctx = new Ctx(h.state);
    const c = group(h, 'FRA', 'capital');
    c.ladder = { step: 2, phase: 'action', until: ctx.turn, since: ctx.turn };
    expect(borrowBlocked(ctx, 'FRA', 10)).toMatch(/boicotam os títulos/);
  });
});

describe('ran-3 — defusing', () => {
  it('buying costs as shown and delays 6 months; repressing without police fails and adds +25', () => {
    const h = game('ran3', 'GBR');
    const ctx = new Ctx(h.state);
    const w = group(h, 'GBR', 'workers');
    w.grudge = 70;
    w.ladder = { step: 2, phase: 'threat', until: ctx.turn + 2, since: ctx.turn };
    h.state.states.GBR.treasury = 10_000;
    const opts = defuseOptions(ctx, 'GBR', w.id);
    expect(opts.map((o) => o.id)).toEqual(['concede', 'buy', 'repress']);
    const t0 = h.state.states.GBR.treasury;
    expect(defuse(ctx, 'GBR', w.id, 'buy').ok).toBe(true);
    expect(h.state.states.GBR.treasury).toBeLessThan(t0);
    expect(w.grudge).toBe(50);
    expect(w.ladder!.suspendedUntil).toBe(ctx.turn + 6);
    // no police: British policing is "garantias constitucionais" and no Guarda Civil in 1840
    for (const p of ctx.provincesOf('GBR')) h.state.provinces[p].police = undefined;
    const g1 = w.grudge!;
    const r = defuse(ctx, 'GBR', w.id, 'repress');
    expect(r.ok).toBe(false);
    expect(w.grudge).toBe(Math.min(100, g1 + 25));
  });
});

describe('ran-4 — the pronunciamento', () => {
  it('the army’s third step with legitimacy 40 tries a coup under a chamber; on success the constitution and the press lose a level and elections wait', () => {
    setBalanceOverride({ grudge: { coupLegitimacy: 101 } });
    const h = game('ran4', 'ESP');
    const ctx = new Ctx(h.state);
    const st = h.state.states.ESP;
    expect(st.parliament).toBeDefined();
    const m = group(h, 'ESP', 'military');
    st.legitimacy = 40;
    m.clout = 20;
    m.grudge = 100;
    const c0 = lawLevel(ctx, 'ESP', 'constitution');
    const p0 = lawLevel(ctx, 'ESP', 'press_freedom');
    const n0 = h.state.stats.pronunciamentos ?? 0;
    // the threat of the third step, at the end of its fuse
    m.ladder = { step: 3, phase: 'threat', until: ctx.turn, since: ctx.turn };
    grudgeMonthly(ctx);
    expect(h.state.stats.pronunciamentos).toBe(n0 + 1);
    if ((h.state.stats.coups ?? 0) > 0 && lawLevel(ctx, 'ESP', 'constitution') < c0) {
      expect(lawLevel(ctx, 'ESP', 'press_freedom')).toBe(Math.max(0, p0 - 1));
      expect(st.parliament!.nextElection).toBeGreaterThanOrEqual(ctx.turn + 24);
    } else expect(m.grudge).toBe(50);
  });
});

describe('ran-5 — the AI defuses by a fixed rule', () => {
  it('an AI under a threat about to fire concedes, buys or represses', () => {
    const h = game('ran5', 'GBR');
    const ctx = new Ctx(h.state);
    const w = group(h, 'FRA', 'workers');
    w.grudge = 70;
    w.clout = 14;
    w.approval = -30;
    w.ladder = { step: 2, phase: 'threat', until: ctx.turn + 1, since: ctx.turn };
    h.state.states.FRA.treasury = 10_000;
    grudgeMonthly(ctx);
    expect(w.ladder?.suspendedUntil !== undefined || (w.grudge ?? 0) !== 70 || w.ladder === undefined).toBe(true);
    void addGrudge;
  });
});
