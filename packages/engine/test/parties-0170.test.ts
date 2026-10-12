// Spec 0.17.0 Parte A (par-1..par-6): parties with a kept platform, wings, cohesion, leaders and real discipline.
import { afterEach, describe, expect, it } from 'vitest';
import type { Bill, Party, StateId } from '@mp/shared';
import { Ctx, GameHost, setBalanceOverride } from '../src/index';
import { billVoters, openBill, startLean } from '../src/systems/bills';
import { lawLevel, legalParties, partyById } from '../src/systems/factions';
import { breakChance, changeLeader, disciplineOf, ensureParty, partiesMonthly, platformFromBase, platformValue, ruptureRisk, splitParty, wingSeats } from '../src/systems/parties';
import { LAW_IDS } from '@mp/shared';

afterEach(() => setBalanceOverride({}));

function game(seed: string, player: StateId): GameHost {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  return h;
}
function cabinetParty(h: GameHost, id: StateId): Party {
  const st = h.state.states[id];
  return partyById(new Ctx(h.state), st.parliament!.cabinet[0])!;
}

describe('par-1 — a kept platform', () => {
  it('every party has a platform, wings, cohesion and a leader; the same seed gives the same platform', () => {
    const a = game('par1', 'GBR');
    const b = game('par1', 'GBR');
    for (const p of a.state.states.GBR.politics!.parties) {
      expect(p.platform, p.id).toBeDefined();
      expect(p.cohesion).toBe(70);
      expect(p.hard).toBeGreaterThanOrEqual(0.1);
      expect(p.loyalty).toBeGreaterThanOrEqual(0);
      expect(Object.keys(p.platform!.affinity).length).toBeLessThanOrEqual(4);
      expect(b.state.states.GBR.politics!.parties.find((x) => x.id === p.id)!.platform).toEqual(p.platform);
    }
  });

  it('the platform does not move when a group’s mood moves', () => {
    const h = game('par1b', 'FRA');
    const ctx = new Ctx(h.state);
    const p = cabinetParty(h, 'FRA');
    const law = LAW_IDS.find((l) => p.platform!.laws[l]) ?? 'press_freedom';
    const from = lawLevel(ctx, 'FRA', law);
    const before = platformValue(ctx, 'FRA', p, law, from, from + 1 > 3 ? from - 1 : from + 1);
    for (const g of h.state.states.FRA.politics!.groups) g.approval = -90;
    expect(platformValue(ctx, 'FRA', p, law, from, from + 1 > 3 ? from - 1 : from + 1)).toBe(before);
  });
});

describe('par-2 — the platform moves with the circumstances', () => {
  it('a lost war turns the cabinet’s parties from war, a level a law at most', () => {
    const h = game('par2', 'FRA');
    const p = cabinetParty(h, 'FRA');
    const war0 = p.platform!.war;
    const laws0 = structuredClone(p.platform!.laws);
    h.state.states.FRA.flags.lost_war = h.state.meta.turn;
    h.state.worldFlags.crisis_active = h.state.meta.turn + 12;
    while (h.state.meta.date.month !== 12) h.advance(1);
    h.advance(1);
    expect(p.platform!.war).toBe(Math.max(-2, war0 - 1));
    for (const [law, e] of Object.entries(p.platform!.laws)) if (laws0[law as never]) expect(Math.abs(e![0] - laws0[law as never]![0]), law).toBeLessThanOrEqual(1);
  });
});

describe('par-3 — the leader', () => {
  it('a disloyal leader gives the government’s bill a negative term; two defeats change the leader', () => {
    const h = game('par3', 'GBR');
    const ctx = new Ctx(h.state);
    const p = cabinetParty(h, 'GBR');
    p.loyalty = 10;
    const r = openBill(ctx, 'GBR', { law: 'public_education', dir: 1, origin: 'player' });
    expect(r.ok, r.text).toBe(true);
    const v = billVoters(ctx, 'GBR').find((x) => x.party?.id === p.id && !x.wing)!;
    expect(startLean(ctx, 'GBR', r.bill!, v).parts['líder']).toBe(-12);
    const before = JSON.stringify(p.platform!.laws);
    p.loyalty = 10;
    changeLeader(ctx, 'GBR', p, 'duas derrotas seguidas');
    expect(p.history?.at(-1)?.text).toMatch(/troca de líder/);
    expect(JSON.stringify(p.platform!.laws)).not.toBe(before);
  });
});

describe('par-4 — wings, cohesion, splits and mergers', () => {
  it('under the line the hard wing leaves with its seats', () => {
    setBalanceOverride({ parties: { split: { chance: 1 } } });
    const h = game('par4', 'GBR');
    const st = h.state.states.GBR;
    const p = cabinetParty(h, 'GBR');
    const seats = st.parliament!.seats[p.id]!;
    const w = wingSeats(p, seats);
    p.cohesion = 20;
    const n = st.politics!.parties.length;
    // spec 0.17.0 evi-3: the player's government party announces its split first; the rule itself is what this tests
    h.state.settings.autoPolitics = true;
    partiesMonthly(new Ctx(h.state));
    expect(st.politics!.parties.length).toBe(n + 1);
    const np = st.politics!.parties.find((x) => x.splitFrom === p.id)!;
    expect(st.parliament!.seats[np.id]).toBe(w.hard);
    expect(st.parliament!.seats[p.id]).toBe(w.moderate);
    expect(p.cohesion).toBe(60);
    expect(p.hard).toBe(0.15);
  });

  it('two small parties of one family merge', () => {
    setBalanceOverride({ parties: { merge: { chance: 1 } } });
    const h = game('par4m', 'GBR');
    const ctx = new Ctx(h.state);
    const st = h.state.states.GBR;
    const p = legalParties(ctx, 'GBR').sort((a, b) => (st.parliament!.seats[a.id] ?? 0) - (st.parliament!.seats[b.id] ?? 0))[0];
    const np = splitParty(ctx, 'GBR', p.id)!;
    st.parliament!.seats[p.id] = 10;
    st.parliament!.seats[np.id] = 8;
    while (h.state.meta.date.month !== 1) h.advance(1);
    partiesMonthly(new Ctx(h.state));
    expect(st.politics!.parties.some((x) => x.id === np.id) && st.politics!.parties.some((x) => x.id === p.id)).toBe(false);
  });
});

describe('par-5 — real discipline', () => {
  it('discipline is 40 × cohesion; a hard wing against the government’s bill votes no from the cabinet', () => {
    const h = game('par5', 'GBR');
    const ctx = new Ctx(h.state);
    const p = cabinetParty(h, 'GBR');
    p.cohesion = 30;
    expect(disciplineOf(ctx, p)).toBe(12);
    // a law the party hates: the hard wing's platform value, × the lean, beats the discipline
    let found: { law: (typeof LAW_IDS)[number]; to: number } | undefined;
    for (const law of LAW_IDS) {
      const from = lawLevel(ctx, 'GBR', law);
      for (const to of [from + 1, from - 1]) {
        if (to < 0 || to > 3) continue;
        if (platformValue(ctx, 'GBR', p, law, from, to, true) <= -0.6 && openBill(new Ctx(structuredClone(h.state)), 'GBR', { law, dir: to > from ? 1 : -1, origin: 'player' }).ok) found ??= { law, to };
      }
    }
    expect(found).toBeDefined();
    const from = lawLevel(ctx, 'GBR', found!.law);
    const r = openBill(ctx, 'GBR', { law: found!.law, dir: found!.to > from ? 1 : -1, origin: 'player' });
    const hard = billVoters(ctx, 'GBR').find((v) => v.party?.id === p.id && v.wing === 'hard');
    if (hard) expect(startLean(ctx, 'GBR', r.bill!, hard).value).toBeLessThan(0);
  });
});

describe('par-6 — the player’s party can say no', () => {
  it('a bill against the preferred party shows the break chance; forced to 1, the party leaves the cabinet; forcing the vote costs trust and cohesion', () => {
    const h = game('par6', 'GBR');
    const ctx = new Ctx(h.state);
    const st = h.state.states.GBR;
    const p = cabinetParty(h, 'GBR');
    st.politics!.preferred = p.id;
    let pick: { law: (typeof LAW_IDS)[number]; to: number } | undefined;
    for (const law of LAW_IDS) {
      const from = lawLevel(ctx, 'GBR', law);
      for (const to of [from + 1, from - 1]) if (to >= 0 && to <= 3 && !pick && ruptureRisk(ctx, 'GBR', law, to) && openBill(new Ctx(structuredClone(h.state)), 'GBR', { law, dir: to > from ? 1 : -1, origin: 'player' }).ok) pick = { law, to };
    }
    expect(pick).toBeDefined();
    p.loyalty = 0;
    p.trust = 0;
    expect(breakChance(ctx, p, -3)).toBe(1);
    // the forced vote
    const h2 = game('par6', 'GBR');
    const p2 = cabinetParty(h2, 'GBR');
    h2.state.states.GBR.politics!.preferred = p2.id;
    const from = lawLevel(new Ctx(h2.state), 'GBR', pick!.law);
    const r2 = h2.act({ type: 'reform.propose', reform: pick!.law, direction: pick!.to > from ? 1 : -1 });
    expect(r2.ok, r2.text).toBe(true);
    const b2 = h2.state.states.GBR.politics!.bills!.at(-1) as Bill;
    const t0 = p2.trust;
    const c0 = p2.cohesion!;
    expect(h2.act({ type: 'bill.campaign', bill: b2.id, kind: 'force' }).ok).toBe(true);
    expect(p2.trust).toBe(Math.max(0, t0 - 15));
    expect(p2.cohesion).toBe(c0 - 8);
    while (!b2.result) h2.advance(1);
    expect(b2.answer?.choice).toBe('follow');
    // the break, with the chance at 1
    setBalanceOverride({ parties: { breakFactor: 1000 } });
    const h3 = game('par6', 'GBR');
    const p3 = cabinetParty(h3, 'GBR');
    h3.state.states.GBR.politics!.preferred = p3.id;
    p3.loyalty = 0;
    p3.trust = 0;
    h3.act({ type: 'reform.propose', reform: pick!.law, direction: pick!.to > from ? 1 : -1 });
    const b3 = h3.state.states.GBR.politics!.bills!.at(-1) as Bill;
    while (!b3.result) h3.advance(1);
    expect(b3.answer?.choice).toBe('break');
    expect(h3.state.states.GBR.parliament!.cabinet).not.toContain(p3.id);
  });
});

describe('ai-1 — the AI plays the same parties', () => {
  it('every chamber’s parties carry platform and cohesion', () => {
    const h = game('ai1', 'GBR');
    const ctx = new Ctx(h.state);
    for (const id of ctx.liveStates()) for (const p of h.state.states[id].parliament ? legalParties(ctx, id) : []) {
      ensureParty(ctx, id, p);
      expect(p.platform, p.id).toBeDefined();
      expect(platformFromBase(ctx, id, p.base).war).toBeGreaterThanOrEqual(-2);
    }
  });
});
