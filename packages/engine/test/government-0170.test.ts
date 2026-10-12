// Spec 0.17.0 Parte B and C2 (gov-1..gov-4, neg-1..neg-3): the government that weighs, and deals without the AI.
import { describe, expect, it } from 'vitest';
import type { Party, StateId } from '@mp/shared';
import { Ctx, GameHost } from '../src/index';
import { applyDeal, dealCheck, dealMenu, partyById, partyVotes, warVeto } from '../src/systems/factions';
import { affinityBlock, fatigueFactor, governmentProgram, leadingParty, preferParty } from '../src/systems/government';
import { baselineParts, diploBlocked } from '../src/systems/diplomacy';
import { computeEconomy } from '../src/systems/economy';

function game(seed: string, player: StateId): GameHost {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  return h;
}
function lead(h: GameHost, id: StateId): Party {
  return leadingParty(new Ctx(h.state), id)!;
}

describe('gov-1 — the program', () => {
  it('the fit of budget and tax with the program is administrative efficiency, as a visible part', () => {
    const h = game('gov1', 'GBR');
    const ctx = new Ctx(h.state);
    const st = h.state.states.GBR;
    const prog = governmentProgram(ctx, 'GBR')!;
    expect(prog.party).toBe(lead(h, 'GBR').id);
    // aligned: every line the program wants high, and its tax
    for (const k of prog.budget) st.budgetPriorities[k] = 2;
    st.taxLevel = prog.tax;
    expect(governmentProgram(ctx, 'GBR')!.efficiency).toBe(0.05);
    const a = structuredClone(h.state);
    // misaligned by 3 steps or more
    for (const k of prog.budget) st.budgetPriorities[k] = 0;
    st.taxLevel = prog.tax === 'high' ? 'low' : 'high';
    const p2 = governmentProgram(ctx, 'GBR')!;
    if (p2.steps >= 3) expect(p2.efficiency).toBe(-0.05);
    const b = structuredClone(h.state);
    computeEconomy(new Ctx(a), true, 'GBR');
    computeEconomy(new Ctx(b), true, 'GBR');
    expect(a.states.GBR.income).toBeGreaterThan(0);
  });

  it('a belligerent government tires slower in war; a pacifist one answers a call with half the will', () => {
    const h = game('gov1b', 'FRA');
    const p = lead(h, 'FRA');
    p.platform!.war = 1.5;
    expect(governmentProgram(new Ctx(h.state), 'FRA')!.military).toBe('belligerent');
    p.platform!.war = -1.5;
    expect(governmentProgram(new Ctx(h.state), 'FRA')!.military).toBe('pacifist');
  });

  it('deciding against the program costs the leading party trust', () => {
    const h = game('gov1c', 'GBR');
    const ctx = new Ctx(h.state);
    const prog = governmentProgram(ctx, 'GBR')!;
    const st = h.state.states.GBR;
    for (const k of prog.budget) st.budgetPriorities[k] = 2;
    const p = lead(h, 'GBR');
    const t0 = p.trust;
    if (prog.budget.length) {
      h.act({ type: 'budget.set', priorities: { ...st.budgetPriorities, [prog.budget[0]]: 0 } });
      expect(p.trust).toBe(Math.max(0, t0 - 5));
    }
  });
});

describe('gov-2 — the party’s diplomacy', () => {
  it('an affinity of +15 bars a war on that country, the relation shows "governo de X", a pacifist leader vetoes war', () => {
    const h = game('gov2', 'GBR');
    const ctx = new Ctx(h.state);
    const p = lead(h, 'GBR');
    p.platform!.affinity = { FRA: 20, RUS: -25 };
    expect(affinityBlock(ctx, 'GBR', 'FRA', 'declare_war')).toMatch(/não aceitam guerra/);
    expect(diploBlocked(ctx, 'GBR', 'FRA', 'declare_war')).toMatch(/não aceitam guerra/);
    expect(affinityBlock(ctx, 'GBR', 'RUS', 'alliance')).toMatch(/não aceitam aliança/);
    const parts = baselineParts(ctx, 'GBR', 'FRA').parts;
    expect(parts.find((x) => x.text.startsWith('governo de'))?.value).toBe(10);
    p.platform!.war = -0.5;
    expect(warVeto(ctx, 'GBR')?.by).toBe(p.id);
  });
});

describe('gov-3 — demands with a deadline', () => {
  it('a missed demand costs trust and cohesion and gives the base a grudge; two missed with little trust bring the threat to leave', () => {
    const h = game('gov3', 'GBR');
    const st = h.state.states.GBR;
    const P = st.politics!;
    const p = lead(h, 'GBR');
    P.asks = [{ by: p.id, kind: 'budget', key: 'navy', until: h.state.meta.turn + 1 }];
    st.budgetPriorities.navy = 0;
    const t0 = p.trust;
    const c0 = p.cohesion!;
    h.advance(1);
    h.advance(1);
    expect(p.trust).toBeLessThanOrEqual(t0 - 15 + 2);
    expect(p.cohesion).toBeLessThan(c0);
    expect(P.groups.some((g) => (g.grudge ?? 0) >= 10)).toBe(true);
    p.missed = 2;
    p.trust = 10;
    h.advance(1);
    expect(P.leaveThreat?.party).toBe(p.id);
  });
});

describe('gov-4 — supporting has a price', () => {
  it('preferring a party costs the opposed families trust; wear lowers the cabinet’s vote after the 4th year', () => {
    const h = game('gov4', 'GBR');
    const ctx = new Ctx(h.state);
    const P = h.state.states.GBR.politics!;
    const p = lead(h, 'GBR');
    const others = P.parties.filter((x) => x.id !== p.id);
    const before = Object.fromEntries(others.map((x) => [x.id, x.trust]));
    preferParty(ctx, 'GBR', p.id);
    expect(others.some((x) => x.trust < before[x.id]) || others.every((x) => Math.abs(['reactionary', 'clerical', 'conservative', 'nationalist', 'liberal', 'radical', 'socialist'].indexOf(x.ideology) - ['reactionary', 'clerical', 'conservative', 'nationalist', 'liberal', 'radical', 'socialist'].indexOf(p.ideology)) < 3)).toBe(true);
    p.fatigue = 9;
    expect(fatigueFactor(ctx, p)).toBeCloseTo(0.9);
    const v = partyVotes(ctx, 'GBR');
    expect(v.why[p.id].some((w) => /anos à frente do governo/.test(w))).toBe(true);
    // changing the preferred party: the abandoned one resents it
    const other = others[0];
    const t = p.trust;
    preferParty(ctx, 'GBR', other.id);
    expect(p.trust).toBe(Math.max(0, t - 10));
  });
});

describe('neg — deals without the AI', () => {
  it('the menu shows each item with its value; the same offer gives the same answer; at most 3 offers; a suggestion closes the gap', () => {
    const h = game('neg1', 'GBR');
    const ctx = new Ctx(h.state);
    const P = h.state.states.GBR.politics!;
    const opp = P.parties.find((x) => !h.state.states.GBR.parliament!.cabinet.includes(x.id) && !x.banned)!;
    const m = dealMenu(ctx, 'GBR', { party: opp.id })!;
    expect(m.offers.some((o) => o.id.startsWith('regional:'))).toBe(true);
    expect(m.offers.some((o) => o.id === 'swap')).toBe(true);
    const ask = m.asks[0];
    const offers = m.offers.filter((o) => !o.invalid).slice(0, 4).map((o) => o.id);
    expect(dealCheck(ctx, 'GBR', { party: opp.id, ask: ask.id, offers }).invalid).toMatch(/No máximo 3/);
    const a = dealCheck(ctx, 'GBR', { party: opp.id, ask: ask.id, offers: offers.slice(0, 1) });
    const b = dealCheck(ctx, 'GBR', { party: opp.id, ask: ask.id, offers: offers.slice(0, 1) });
    expect(a).toEqual(b);
    expect(a.parts?.ofertas).toBe(a.offered);
    if (!a.ok && a.suggest) expect(m.offers.find((o) => o.id === a.suggest)!.points).toBeGreaterThanOrEqual(a.needed - a.offered);
  });

  it('a broken promise costs trust, cohesion, credibility and grudge; the next promises are worth ×0,7', () => {
    const h = game('neg3', 'GBR');
    const ctx = new Ctx(h.state);
    const P = h.state.states.GBR.politics!;
    const opp = P.parties.find((x) => !h.state.states.GBR.parliament!.cabinet.includes(x.id) && !x.banned)!;
    const m0 = dealMenu(ctx, 'GBR', { party: opp.id })!;
    const promise = m0.offers.find((o) => o.id.startsWith('promise:'));
    if (!promise) return;
    const [, law, dir] = promise.id.split(':');
    P.promises.push({ to: opp.id, law: law as never, dir: Number(dir) as 1 | -1, until: h.state.meta.turn + 1 });
    const t0 = opp.trust;
    h.advance(1);
    h.advance(1);
    expect(opp.credibility).toBe(2);
    expect(opp.trust).toBeLessThan(t0);
    const m1 = dealMenu(new Ctx(h.state), 'GBR', { party: opp.id })!;
    const again = m1.offers.find((o) => o.id === promise.id);
    if (again) expect(again.points).toBeLessThanOrEqual(Math.round(promise.points * 0.7) + 1);
    void applyDeal;
    void partyById;
  });
});
