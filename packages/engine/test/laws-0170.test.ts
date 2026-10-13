// Spec 0.17.0 Parte J (leg-1..leg-6): law groups with named options, effects and locks from the content, jumps.
import { describe, expect, it } from 'vitest';
import { LAW_IDS, NEW_LAW_IDS, type StateId } from '@mp/shared';
import { loadContent } from '@mp/content';
import { Ctx, GameHost } from '../src/index';
import { billBlocked, openBill, openBills, startLean, billVoters } from '../src/systems/bills';
import { approvalTarget, changeValue, idealOf, lawLevel, setLaw } from '../src/systems/factions';
import { diploBlocked } from '../src/systems/diplomacy';
import { warBlocked } from '../src/systems/factions';
import { computeEconomy } from '../src/systems/economy';
import { LAW_FX, lawDef, lawFxOf, lawLock, lawMax, lawMin, levelOf, missingRequirement } from '../src/systems/lawbook';
import { deserialize, serialize } from '../src/state/save';

function game(seed: string, player: StateId): GameHost {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  return h;
}

describe('leg-1 — options and their effects come from the content', () => {
  it('26 law groups, each option with effects only of the engine vocabulary and locks of known actions', () => {
    const book = loadContent().laws;
    expect(Object.keys(book.laws).length).toBe(26);
    expect(Object.values(book.order).flat().sort()).toEqual(LAW_IDS.slice().sort());
    for (const [id, def] of Object.entries(book.laws)) {
      expect(def.options.length, id).toBeGreaterThanOrEqual(2);
      // the axis: levels in order, one apart
      def.options.forEach((o, i) => expect(o.level, `${id} ${o.name}`).toBe((def.min ?? 0) + i));
      for (const o of def.options) for (const k of Object.keys(o.effects ?? {})) expect(LAW_FX[k], `${id}: ${k}`).toBeDefined();
      for (const t of ['landed', 'clergy', 'military', 'capital', 'industry', 'intelligentsia', 'peasantry', 'workers']) {
        const [lvl, w] = def.ideals[t];
        expect(lvl, `${id} ${t}`).toBeGreaterThanOrEqual(def.min ?? 0);
        expect(lvl, `${id} ${t}`).toBeLessThanOrEqual(lawMax(id as never));
        expect(w).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('a progressive tax raises the revenue and angers the capital, by the content’s numbers', () => {
    const h = game('leg1', 'GBR');
    const s0 = structuredClone(h.state);
    const s1 = structuredClone(h.state);
    const c0 = new Ctx(s0);
    const c1 = new Ctx(s1);
    s0.states.GBR.reforms.taxation = 1;
    s1.states.GBR.reforms.taxation = 3;
    s1.states.GBR.reforms.bureaucracy = 2;
    s0.states.GBR.reforms.bureaucracy = 2;
    expect(lawFxOf(c1, 'GBR', 'revenue') - lawFxOf(c0, 'GBR', 'revenue')).toBe(8);
    computeEconomy(c0, true, 'GBR');
    computeEconomy(c1, true, 'GBR');
    expect(s1.states.GBR.income).toBeGreaterThan(s0.states.GBR.income);
    const cap0 = s0.states.GBR.politics!.groups.find((g) => g.type === 'capital')!;
    const cap1 = s1.states.GBR.politics!.groups.find((g) => g.type === 'capital')!;
    expect(approvalTarget(c1, 'GBR', cap1).value).toBeLessThan(approvalTarget(c0, 'GBR', cap0).value);
  });

  it('a requirement of the era or of another law keeps an option from being asked for', () => {
    const h = game('leg1r', 'FRA');
    const ctx = new Ctx(h.state);
    expect(missingRequirement(ctx, 'FRA', 'taxation', 3)).toMatch(/1860|Burocracia/);
    expect(billBlocked(ctx, 'FRA', { law: 'welfare', dir: 1, to: 3 })).toMatch(/1880/);
  });
});

describe('leg-2 — who wants what comes from the content', () => {
  it('the groups’ ideals are the content’s; once abolished, nobody wants slavery back', () => {
    const h = game('leg2', 'GBR');
    const ctx = new Ctx(h.state);
    const P = h.state.states.GBR.politics!;
    const clergy = P.groups.find((g) => g.type === 'clergy')!;
    // a law no subgroup speaks of is the content's; one they do is their weighted mean (spec 0.17.0 sub-1)
    expect(idealOf(clergy, 'press_freedom')).toBe(lawDef('press_freedom').ideals.clergy[0]);
    expect(idealOf(clergy, 'religious_tolerance')).toBe(clergy.factionIdeals?.religious_tolerance ?? lawDef('religious_tolerance').ideals.clergy[0]);
    const landed = P.groups.find((g) => g.type === 'landed')!;
    expect(levelOf(ctx, 'GBR', 'slavery')).toBe(3);
    expect(idealOf(landed, 'slavery', 3)).toBe(3);
    expect(changeValue(ctx, 'GBR', [landed], 'slavery', 3, 2)).toBeLessThan(0);
  });
});

describe('leg-4 — old saves and starting options', () => {
  it('the new laws start at the state’s historical option, and a save without them gets the same', () => {
    const h = game('leg4', 'BRA');
    const ctx = new Ctx(h.state);
    expect(levelOf(ctx, 'BRA', 'slavery')).toBe(0);
    expect(levelOf(ctx, 'GBR', 'slavery')).toBe(3);
    expect(levelOf(ctx, 'RUS', 'policing')).toBe(0);
    for (const id of ['BRA', 'GBR', 'FRA'] as StateId[]) for (const law of NEW_LAW_IDS) expect(h.state.states[id].reforms[law], `${id} ${law}`).toBeDefined();
    // a save from before 0.17.0: the keys are absent
    const old = structuredClone(h.state);
    for (const st of Object.values(old.states)) for (const law of NEW_LAW_IDS) delete (st.reforms as Record<string, unknown>)[law];
    const back = deserialize(serialize(old));
    for (const law of NEW_LAW_IDS) expect(levelOf(new Ctx(back), 'BRA', law), law).toBe(h.state.states.BRA.reforms[law]);
    const a = new GameHost();
    a.load(serialize(back));
    a.advance(1);
    for (const law of NEW_LAW_IDS) expect(a.state.states.BRA.reforms[law], law).toBe(h.state.states.BRA.reforms[law]);
  });
});

describe('leg-5 — the laws lock diplomatic actions', () => {
  it('isolation forbids an alliance for the player, the AI and the tools; balance frees it', () => {
    const h = game('leg5', 'FRA');
    const ctx = new Ctx(h.state);
    setLaw(ctx, 'FRA', 'foreign_policy', -1);
    expect(lawLevel(ctx, 'FRA', 'foreign_policy')).toBe(-1);
    expect(lawMin('foreign_policy')).toBe(-1);
    expect(diploBlocked(ctx, 'FRA', 'SAR', 'alliance')).toMatch(/Travado por lei: Política externa: isolamento/);
    const r = h.act({ type: 'diplo', action: 'alliance', target: 'SAR' });
    expect(r.ok).toBe(false);
    expect(r.text ?? '').toMatch(/Travado por lei/);
    // the AI's side: another state in isolation cannot be allied either (a treaty needs both)
    setLaw(ctx, 'SAR', 'foreign_policy', -1);
    expect(diploBlocked(ctx, 'AUS', 'SAR', 'alliance')).toMatch(/Travado pela lei de/);
    setLaw(ctx, 'FRA', 'foreign_policy', 1);
    expect(lawLock(ctx, 'FRA', 'ESP', 'alliance')).toBeNull();
  });

  it('neutrality forbids an offensive war; an abolitionist refuses an alliance with a slave state', () => {
    const h = game('leg5b', 'BRA');
    const ctx = new Ctx(h.state);
    expect(levelOf(ctx, 'BRA', 'slavery')).toBe(0);
    const lock = lawLock(ctx, 'BRA', 'SAR', 'alliance');
    expect(lock?.by).toBe('SAR');
    expect(lock?.text).toMatch(/Travado pela lei de .*Escravidão: abolição/);
    expect(lock?.unlockAt).toEqual([0, 1, 2]);
    setLaw(ctx, 'BRA', 'foreign_policy', 0);
    expect(warBlocked(ctx, 'BRA')).toMatch(/Travado por lei/);
  });

  it('without colonies law a state cannot colonize', () => {
    const h = game('leg5c', 'PRU');
    const ctx = new Ctx(h.state);
    setLaw(ctx, 'PRU', 'colonies', 0);
    expect(lawLock(ctx, 'PRU', undefined, 'colonize')?.text).toMatch(/Colônias: sem colônias/);
  });
});

describe('leg-6 — any option, with the jump’s price', () => {
  it('a jump of 3 opens a bill with the losers’ opposition ×3 and 2 more months, and moves the law straight there', () => {
    const h = game('leg6', 'GBR');
    const ctx = new Ctx(h.state);
    // British justice starts at independent courts: back to the lords' courts is a jump of 3
    const LAW = 'justice' as const;
    const from = lawLevel(ctx, 'GBR', LAW);
    expect(from).toBe(3);
    const to = 0;
    const short = openBill(new Ctx(structuredClone(h.state)), 'GBR', { law: LAW, dir: -1, origin: 'player' });
    const long = openBill(ctx, 'GBR', { law: LAW, dir: -1, to, origin: 'player' });
    expect(long.ok, long.text).toBe(true);
    const b = long.bill!;
    expect(b.to).toBe(to);
    expect(b.ends - b.opened).toBe(short.bill!.ends - short.bill!.opened + 2);
    // a voter that loses by the change opposes it ×3 compared with what the platform alone says
    const loser = billVoters(ctx, 'GBR').find((v) => startLean(ctx, 'GBR', b, v).parts['plataforma'] < 0);
    if (loser) {
      const plain = (loser.party ? changeValue(ctx, 'GBR', loser.party, LAW, from, to) : changeValue(ctx, 'GBR', [loser.group!], LAW, from, to)) * ctx.bal.politics.bills.lawLean;
      expect(startLean(ctx, 'GBR', b, loser).parts['plataforma']).toBe(Math.round(plain * 3));
    }
    // decided: the law goes straight to the option
    for (let i = 0; i < b.ends - h.state.meta.turn; i++) h.advance(1);
    const voted = openBills(new Ctx(h.state), 'GBR').find((x) => x.id === b.id);
    if (voted?.result) {
      h.act({ type: 'bill.decide', bill: b.id, choice: voted.result.passed ? 'sanction' : 'impose' });
      expect(lawLevel(new Ctx(h.state), 'GBR', LAW)).toBe(to);
    }
  });
});
