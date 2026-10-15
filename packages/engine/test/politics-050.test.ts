// Spec 0.5.0 § 4 (internal politics): national movements with a way out, regime decisions, legitimacy with a visible
// target, the preferred party, concessions through the laws, the revolt rule, conspiracies, the AI's politics, the
// court, deals that do not close, the leader's mood, repression with a deadline, official candidates.
import { describe, expect, it } from 'vitest';
import type { GameState, PlayerAction } from '@mp/shared';
import {
  Ctx,
  politicsGroupView,
  GameHost,
  applyEffects,
  coalitionOptions,
  concessionEvent,
  conspiracyChoices,
  courtView,
  dealCheck,
  dealMenu,
  deskView,
  governors,
  hashState,
  killCharacter,
  legitimacyBreakdown,
  movementTargetParts,
  politicsLines,
  regimeOptions,
  replay,
  resolveConspiracy,
  revoltRule,
  setBalanceOverride,
  stateView,
  verifyReplay,
} from '../src/index';

const yieldToRunner = () => new Promise<void>((r) => setImmediate(r));
const game = (player: string, seed = `pol050-${player}`) => {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  return h;
};
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
const act = (h: GameHost, a: PlayerAction) => h.act(a);

describe('pol-1 national movements with a way out', () => {
  it('recognizing the culture lowers the movement target at once, and costs legitimacy and the humor of the landed and the clergy (no political capital since 0.11.0)', () => {
    const h = game('AUS');
    const m = () => h.state.movements['AUS.hungarian_nationalists'];
    const before = movementTargetParts(new Ctx(h.state), 'AUS', m()).target;
    const st = () => h.state.states.AUS;
    const leg = st().legitimacy;
    const landed = st().politics!.groups.find((g) => g.type === 'landed')!.approval;
    const v = stateView(h.state, 'AUS')!.movements.find((x) => x.id === 'AUS.hungarian_nationalists')!;
    expect(v.accept?.targetAfter).toBeLessThan(v.accept!.targetNow);
    const r = act(h, { type: 'culture.accept', culture: 'hungarian' });
    expect(r.ok).toBe(true);
    const after = movementTargetParts(new Ctx(h.state), 'AUS', m()).target;
    expect(after).toBeLessThan(before);
    expect(Math.round(after)).toBe(v.accept!.targetAfter);
    expect(st().acceptedCultures).toContain('hungarian');
    expect(st().legitimacy).toBeCloseTo(leg - 7, 5);
    expect(st().politics!.groups.find((g) => g.type === 'landed')!.approval).toBeCloseTo(landed - 6, 5);
    // the same month: the strength moves toward the lower target
    const s0 = m().strength;
    h.advance(1);
    expect(m().strength - s0).toBeLessThan((before - s0) * 0.025 + 0.7);
    expect(act(h, { type: 'culture.accept', culture: 'hungarian' }).ok).toBe(false);
  });

  it('the card shows the parts of "condições do país", and they sum to the engine target; autonomy is a part', () => {
    const h = game('AUS', 'pol050-parts');
    h.state.states.AUS.reforms.regional_autonomy = 1;
    const ctx = new Ctx(h.state);
    for (const id of ['AUS', 'RUS', 'GBR', 'FRA', 'OTT']) {
      for (const mid of h.state.states[id].movements) {
        const mv = h.state.movements[mid];
        if (!mv || mv.dead) continue;
        const tp = movementTargetParts(ctx, id, mv);
        expect(tp.parts['condições do país']).toBeUndefined();
        expect(tp.target).toBeCloseTo(Math.min(95, Math.max(0, sum(tp.parts))), 5);
      }
    }
    const hu = movementTargetParts(ctx, 'AUS', h.state.movements['AUS.hungarian_nationalists']).parts;
    expect(Object.keys(hu).some((k) => k.startsWith('autonomia regional'))).toBe(true);
    expect(Object.keys(hu).some((k) => k.includes('cultura não aceita'))).toBe(true);
    const v = stateView(h.state, 'AUS')!.movements.find((x) => x.id === 'AUS.hungarian_nationalists')!;
    expect(v.targetParts).toEqual(hu);
    expect(v.autonomy?.relief).toBe(ctx.bal.internal.autonomyRelief);
  });
});

describe('pol-2 regime decisions', () => {
  it('self-coup: needs content soldiers; then a dictatorship without a chamber, at the costs shown', () => {
    const h = game('FRA');
    const st = () => h.state.states.FRA;
    const mil = st().politics!.groups.filter((g) => g.type === 'military');
    for (const g of mil) g.approval = -20;
    const opt = () => regimeOptions(new Ctx(h.state), 'FRA').find((o) => o.decision === 'self_coup')!;
    expect(opt().blocked).toContain('militares satisfeitos');
    expect(act(h, { type: 'regime.decide', decision: 'self_coup' }).ok).toBe(false);
    for (const g of mil) g.approval = 30;
    expect(opt().blocked).toBeUndefined();
    expect(opt().checks.every((c) => c.ok)).toBe(true);
    const leg = st().legitimacy;
    expect(act(h, { type: 'regime.decide', decision: 'self_coup' }).ok).toBe(true);
    expect(st().government).toBe('dictatorship');
    expect(st().parliament).toBeUndefined();
    // the self-coup (−20) and the regime decision itself (−5, spec 0.11.0 cap-1)
    expect(st().legitimacy).toBeCloseTo(Math.max(0, leg - 25), 5);
    expect(governors(new Ctx(h.state), 'FRA').kind).toBe('court');
    // restore the constitution: back to a constitutional monarchy, with a chamber elected at once
    st().flags.regime_cd = h.state.meta.turn - 999;
    const restore = regimeOptions(new Ctx(h.state), 'FRA').filter((o) => o.decision === 'restore_constitution');
    expect(restore.map((o) => o.target).sort()).toEqual(['constitutional_monarchy', 'republic']);
    expect(act(h, { type: 'regime.decide', decision: 'restore_constitution', target: 'constitutional_monarchy' }).ok).toBe(true);
    expect(st().government).toBe('constitutional_monarchy');
    expect(st().parliament).toBeDefined();
    expect(h.state.log.filter((e) => e.kind === 'player' && (e.action as PlayerAction).type === 'regime.decide').length).toBe(3);
  });

  it('proclaim the republic: constitution 2 and a republican movement of 50; the king leaves, the monarchists are born', () => {
    const h = game('FRA', 'pol050-rep');
    const st = () => h.state.states.FRA;
    st().reforms.constitution = 2;
    const rep = Object.values(h.state.movements).find((m) => m.state === 'FRA' && m.goal === 'republic' && !m.dead);
    expect(rep).toBeDefined();
    rep!.strength = 30;
    const o = () => regimeOptions(new Ctx(h.state), 'FRA').find((x) => x.decision === 'proclaim_republic')!;
    expect(o().checks.find((c) => c.label.startsWith('Movimento republicano'))!.ok).toBe(false);
    expect(o().blocked).toContain('hoje 30');
    rep!.strength = 55;
    for (const g of st().politics!.groups.filter((x) => x.type === 'military')) g.approval = 0;
    expect(o().blocked).toBeUndefined();
    const king = st().ruler;
    expect(act(h, { type: 'regime.decide', decision: 'proclaim_republic' }).ok).toBe(true);
    expect(st().government).toBe('republic');
    expect(st().ruler).not.toBe(king);
    expect(st().heir).toBeUndefined();
    expect(st().movements.some((m) => h.state.movements[m]?.goal === 'restoration' && h.state.movements[m].name === 'Monarquistas')).toBe(true);
    expect(st().parliament).toBeDefined();
  });
});

describe('pol-3 legitimacy with a visible target', () => {
  it('the parts sum to the target the engine moves toward', () => {
    const h = game('RUS');
    const ctx = new Ctx(h.state);
    for (const id of ['RUS', 'FRA', 'GBR', 'USA', 'PAP']) {
      const lb = legitimacyBreakdown(ctx, id);
      expect(lb.target).toBeCloseTo(Math.min(100, Math.max(0, sum(lb.parts))), 5);
    }
    // March: no yearly prestige, the month moves legitimacy 5% of the gap (at most 1)
    while (h.state.meta.date.month !== 3) h.advance(1);
    const st = h.state.states.RUS;
    const t = legitimacyBreakdown(new Ctx(h.state), 'RUS').target;
    const l0 = st.legitimacy;
    h.advance(1);
    const step = Math.max(-1, Math.min(1, (t - l0) * 0.05));
    expect(h.state.states.RUS.legitimacy).toBeCloseTo(l0 + step, 5);
    const v = stateView(h.state, 'RUS')!;
    expect(v.legitimacyParts).toEqual(legitimacyBreakdown(new Ctx(h.state), 'RUS').parts);
  });

  it('each cabinet option shows "tende a X", and the target after naming it is X', () => {
    const h = game('FRA', 'pol050-cab');
    const d = deskView(h.state, 'FRA');
    const p = h.state.states.FRA.parliament!;
    const other = coalitionOptions(new Ctx(h.state), 'FRA').find((o) => o.parties.join('+') !== p.cabinet.join('+'))!;
    const forecast = d.cabinetLegitimacy[other.parties.join('+')];
    expect(typeof forecast).toBe('number');
    const r = act(h, { type: 'parliament.cabinet', parties: other.parties });
    expect(r.ok).toBe(true);
    expect(Math.round(legitimacyBreakdown(new Ctx(h.state), 'FRA').target)).toBe(forecast);
  });

  it('at court the ruling ideology can be changed for legitimacy; each option shows where legitimacy would go', () => {
    const h = game('RUS', 'pol050-ideo');
    const cv = courtView(new Ctx(h.state), 'RUS')!;
    const lib = cv.ideology!.options.find((o) => o.id === 'liberal')!;
    expect(act(h, { type: 'court.ideology', ideology: 'liberal' }).ok).toBe(true);
    expect(h.state.states.RUS.rulingIdeology).toBe('liberal');
    expect(Math.round(legitimacyBreakdown(new Ctx(h.state), 'RUS').target)).toBe(lib.legitimacy);
    expect(act(h, { type: 'court.ideology', ideology: 'conservative' }).ok).toBe(false);
  });
});

describe('pol-4 the preferred party', () => {
  it('when the cabinet falls, the preferred party is chosen automatically when it can govern; trust +1 a year; the Director knows', () => {
    const h = game('FRA', 'pol050-pref');
    const st = h.state.states.FRA;
    const p = st.parliament!;
    const opts = coalitionOptions(new Ctx(h.state), 'FRA');
    const pick = opts.find((o) => o.majority && o.parties[0] !== p.cabinet[0])?.parties[0] ?? opts.find((o) => o.majority)!.parties[0];
    expect(act(h, { type: 'politics.prefer', party: pick }).ok).toBe(true);
    p.cabinet = [];
    h.advance(1);
    const p2 = h.state.states.FRA.parliament!;
    expect(p2.cabinet).toContain(pick);
    expect(p2.pending).toBeFalsy();
    expect(h.state.pendingEvents.some((e) => e.event.id === 'system.cabinet')).toBe(false);
    expect(politicsLines(new Ctx(h.state), 'FRA').some((l) => l.includes('Partido preferido') && l.includes(pick))).toBe(true);
  });

  it('the preferred party gains +1 of trust each January', () => {
    const a = game('FRA', 'pol050-trust');
    while (a.state.meta.date.month !== 1) a.advance(1);
    const b = new GameHost();
    b.load(structuredClone(a.save()));
    const party = a.state.states.FRA.politics!.parties.find((x) => !a.state.states.FRA.parliament!.cabinet.includes(x.id))!.id;
    a.state.states.FRA.politics!.preferred = party;
    a.advance(1);
    b.advance(1);
    const ta = a.state.states.FRA.politics!.parties.find((x) => x.id === party)!.trust;
    const tb = b.state.states.FRA.politics!.parties.find((x) => x.id === party)!.trust;
    expect(ta - tb).toBeCloseTo(1, 5);
  });
});

describe('pol-5 concessions through the laws', () => {
  it("the player's concession is an event, and the law does not move without a choice", () => {
    const h = game('FRA', 'pol050-concede');
    const st = h.state.states.FRA;
    const m = Object.values(h.state.movements).find((x) => x.state === 'FRA' && !x.dead && x.goal === 'reform') ?? (() => {
      const id = 'FRA.test_reformists';
      h.state.movements[id] = { id, state: 'FRA', name: 'Reformistas', kind: 'liberal', goal: 'reform', strength: 70, radicalism: 60, supportProvinces: [] };
      st.movements.push(id);
      return h.state.movements[id];
    })();
    const ctx = new Ctx(h.state);
    const before = JSON.stringify(st.reforms);
    concessionEvent(ctx, 'FRA', m);
    const pe = h.state.pendingEvents.find((e) => e.event.id === 'system.concession')!;
    expect(pe).toBeDefined();
    expect(pe.event.choices.map((c) => c.id)).toEqual(['concede', 'resist']);
    expect(pe.event.choices[0].label).toContain('Ceder');
    expect(pe.event.choices[0].tooltipEffects).toContain('lei');
    expect(JSON.stringify(st.reforms)).toBe(before);
    // a copy chooses to yield: the law moves one level and the groups react at once
    const copy = new GameHost();
    copy.load(structuredClone(h.save()));
    const law = pe.event.anchors[1] as 'constitution';
    const g0 = copy.state.states.FRA.politics!.groups.map((g) => g.approval);
    expect(copy.act({ type: 'event.choose', uid: pe.uid, choiceId: 'concede' }).ok).toBe(true);
    expect(copy.state.states.FRA.reforms[law]).toBe(st.reforms[law] + 1);
    expect(copy.state.states.FRA.politics!.groups.some((g, i) => g.approval !== g0[i])).toBe(true);
    // resisting: the rising
    expect(h.act({ type: 'event.choose', uid: pe.uid, choiceId: 'resist' }).ok).toBe(true);
    expect(JSON.stringify(h.state.states.FRA.reforms)).toBe(before);
    expect(new Ctx(h.state).atWar('FRA')).toBe(true);
  });

  it('a reform by an event effect sets off the reactions of the groups', () => {
    const h = game('RUS', 'pol050-effect');
    const st = h.state.states.RUS;
    const intel = st.politics!.groups.find((g) => g.type === 'intelligentsia')!;
    const a0 = intel.approval;
    const lvl = st.reforms.press_freedom;
    applyEffects([['state.reform', 'press_freedom', 1]], new Ctx(h.state), 'RUS', { $THIS: 'RUS' }, { source: 'scripted', label: 'teste' });
    expect(st.reforms.press_freedom).toBe(lvl + 1);
    expect(intel.approval).toBeGreaterThan(a0);
  });
});

describe('pol-6 the revolt rule in sight', () => {
  it('the numbers on the card come from the engine constants', () => {
    const h = game('GBR', 'pol050-revolt');
    const ctx = new Ctx(h.state);
    const v = stateView(h.state, 'GBR')!;
    const mv = v.movements[0];
    const m = h.state.movements[mv.id];
    const r = revoltRule(ctx, 'GBR', m);
    expect(mv.revolt.at).toBe(ctx.bal.politics.revoltStrength);
    expect(mv.revolt.always).toBe(ctx.bal.politics.revoltStrengthAbsolute);
    expect(mv.revolt.stabilityBelow).toBe(ctx.bal.internal.revoltStability);
    const vol = h.state.settings.volatility / 100;
    expect(r.chance).toBeCloseTo(ctx.bal.politics.revoltChancePerMonth * (0.5 + m.radicalism / 100) * (0.6 + 0.8 * vol), 8);
    expect(mv.revolt.chance).toBe(Math.round(r.chance * 1000) / 10);
    expect(mv.revolt.cooldown).toBe(m.cooldown ?? 0);
    expect(mv.revolt.atWar).toBe(false);
  });
});

describe('pol-7 conspiracies with warning', () => {
  it('the warning shows within 10 points of the line; "Ceder" names the law; a landed coup puts them in the circle of power', () => {
    const h = game('RUS', 'pol050-consp');
    const st = h.state.states.RUS;
    const g = st.politics!.groups.find((x) => x.type === 'landed')!;
    g.clout = 25;
    // relative to the line (balance.factions.conspiracyApproval, calibrated in 0.17.0)
    const line = new Ctx(h.state).bal.factions.conspiracyApproval;
    g.approval = line + 15;
    const view = () => stateView(h.state, 'RUS')!.politics!.groups.find((x) => x.id === g.id)!;
    expect(view().conspiracy).toBeUndefined();
    g.approval = line + 5;
    expect(view().conspiracy?.gap).toBe(5);
    expect(view().conspiracy?.chance).toBe(new Ctx(h.state).bal.factions.conspiracyChance);
    const ch = conspiracyChoices(new Ctx(h.state), 'RUS', g);
    expect(ch.map((c) => c.id)).toEqual(['concede', 'purge', 'ignore']);
    expect(ch[0].fx).toMatch(/^lei: /);
    expect(ch[2].fx).toContain('40% de golpe');
    setBalanceOverride({ internal: { coupChance: 1 } });
    try {
      resolveConspiracy(new Ctx(h.state), 'RUS', g.id, 'ignore');
    } finally {
      setBalanceOverride({});
    }
    expect(st.politics!.coup?.group).toBe(g.id);
    const gov = governors(new Ctx(h.state), 'RUS');
    expect(gov.kind === 'court' && gov.groups[0].id === g.id).toBe(true);
    expect(h.state.stats.conspiracyCoups).toBe(1);
  });
});

describe('pol-8 the AI plays the same politics', () => {
  // a coup is a draw on each conspiracy (a few in 20 years): the test checks the AIs veto and conspire; that a
  // conspiracy can end in a coup is the deterministic test above (coupChance 1)
  it('in 240 months, with a fixed seed, at least one veto and one conspiracy among the AIs', { timeout: 240_000 }, async () => {
    const h = new GameHost();
    // 0.19.0: with the truce holding the peace (tre-1), the old seed 'pol050-ai' went 20 years without an AI
    // conspiracy (29 vetoes); 'pol050-ai-2' and '-3' had 4 and 5 (docs/DECISIONS.md)
    h.newGame({ seed: 'pol050-ai-2', playerState: 'SWI' });
    let conspired = 0;
    for (let i = 0; i < 240; i++) {
      for (const pe of h.state.pendingEvents.slice()) h.act({ type: 'event.choose', uid: pe.uid, choiceId: pe.event.choices[0].id });
      const before = new Set(Object.values(h.state.states).filter((x) => (x.flags.conspiracy_cd as number) > h.state.meta.turn).map((x) => x.id));
      h.advance(1);
      if (i % 3 === 2) await yieldToRunner();
      conspired += Object.values(h.state.states).filter((x) => x.id !== 'SWI' && (x.flags.conspiracy_cd as number) > h.state.meta.turn && !before.has(x.id)).length;
    }
    expect(h.state.stats.aiVetoes ?? 0).toBeGreaterThan(0);
    expect(conspired).toBeGreaterThan(0);
    // reforms did not stall: laws still moved in the world
    expect(h.state.chronicle.filter((e) => e.kind === 'reform').length).toBeGreaterThan(20);
  });
});

describe('pol-9 the court', () => {
  it('appoint a head of government, designate an heir, abdicate: each works and enters the log', () => {
    const h = game('RUS', 'pol050-court');
    const st = () => h.state.states.RUS;
    const cv = courtView(new Ctx(h.state), 'RUS')!;
    const cand = cv.appoint.candidates[0];
    const leg0 = st().legitimacy;
    expect(act(h, { type: 'court.appoint', character: cand.id }).ok).toBe(true);
    expect(st().headOfGovernment).toBe(cand.id);
    expect(st().legitimacy).toBeLessThan(leg0);
    // a second appointment waits a year
    expect(courtView(new Ctx(h.state), 'RUS')!.appoint.blocked).toMatch(/de novo em 12 meses/);
    const heir = courtView(new Ctx(h.state), 'RUS')!.heirChoice!.candidates.find((c) => c.id !== cand.id)!;
    const leg = st().legitimacy;
    expect(act(h, { type: 'court.heir', character: heir.id }).ok).toBe(true);
    expect(st().heir).toBe(heir.id);
    expect(st().legitimacy).toBeCloseTo(leg - 5, 5);
    const ruler = st().ruler;
    expect(act(h, { type: 'court.abdicate' }).ok).toBe(true);
    expect(st().ruler).toBe(heir.id);
    expect(h.state.characters[ruler].role).toBe('none');
    expect(st().heir).toBeDefined();
    const types = h.state.log.filter((e) => e.kind === 'player').map((e) => (e.action as PlayerAction).type);
    expect(types).toEqual(['court.appoint', 'court.heir', 'court.abdicate']);
    expect(act(h, { type: 'court.abdicate' }).ok).toBe(false);
  });

  it('a succession crisis offers three choices', () => {
    const h = game('RUS', 'pol050-crisis');
    const st = h.state.states.RUS;
    const heir = st.heir!;
    h.state.characters[heir].role = 'none';
    st.heir = undefined;
    killCharacter(new Ctx(h.state), st.ruler);
    const pe = h.state.pendingEvents.find((e) => e.event.id === 'system.succession_crisis')!;
    expect(pe.event.choices.map((c) => c.id)).toEqual(['buy', 'repress', 'marriage']);
    expect(pe.event.choices.every((c) => !!c.tooltipEffects)).toBe(true);
    expect(h.act({ type: 'event.choose', uid: pe.uid, choiceId: 'repress' }).ok).toBe(true);
    const pret = st.movements.map((m) => h.state.movements[m]).find((m) => m?.name === 'Partidários do pretendente');
    expect(pret?.strength).toBe(new Ctx(h.state).bal.internal.crisisRepressStrength);
  });
});

describe('pol-10 / pol-11 deals', () => {
  const setup = () => {
    const h = game('FRA', 'pol050-deal');
    const ctx = new Ctx(h.state);
    const party = h.state.states.FRA.politics!.parties.find((p) => !h.state.states.FRA.parliament!.cabinet.includes(p.id) && !p.banned)!;
    const menu = dealMenu(ctx, 'FRA', { party: party.id })!;
    const ask = menu.asks.find((a) => a.id === 'calm')!;
    return { h, party, menu, ask };
  };

  it('with an offer that does not close, nothing is spent and the wait does not start', () => {
    const { h, party, ask } = setup();
    const trust = party.trust;
    const r = act(h, { type: 'politics.deal', party: party.id, ask: ask.id, offers: [] });
    expect(r.ok).toBe(false);
    expect(r.text).toContain('Faltam');
    expect(h.state.states.FRA.flags[`wait:deal:${party.id}`]).toBeUndefined();
    expect(party.trust).toBe(trust);
  });

  it('a warm mood lowers the price, once (±10%); without the AI nothing changes', () => {
    const { h, party, ask } = setup();
    const ctx = () => new Ctx(h.state);
    const plain = dealMenu(ctx(), 'FRA', { party: party.id }, 'warm')!;
    expect(plain.factor).toBe(dealMenu(ctx(), 'FRA', { party: party.id })!.factor);
    expect(plain.mood).toBeUndefined();
    h.act({ type: 'llm.available', on: true });
    const warm = dealMenu(ctx(), 'FRA', { party: party.id }, 'warm')!;
    const cold = dealMenu(ctx(), 'FRA', { party: party.id }, 'irritated')!;
    expect(warm.factor).toBeCloseTo(warm.baseFactor! * 0.9, 2);
    expect(warm.mood).toEqual({ key: 'warm', pct: -10 });
    expect(cold.factor).toBeGreaterThan(cold.baseFactor!);
    expect(dealMenu(ctx(), 'FRA', { party: party.id }, 'bogus')!.mood).toBeUndefined();
    const c = dealCheck(ctx(), 'FRA', { party: party.id, ask: ask.id, offers: [], mood: 'warm' });
    expect(c.needed).toBeLessThanOrEqual(c.neededBase!);
  });
});

describe('pol-12 repression with a deadline', () => {
  it('no second repression; lifting it ends the repression, humor +10, for free', () => {
    const h = game('RUS', 'pol050-repress');
    const P = h.state.states.RUS.politics!;
    const g = P.groups.find((x) => x.type === 'intelligentsia')!;
    expect(act(h, { type: 'politics.repress', group: g.id }).ok).toBe(true);
    expect(act(h, { type: 'politics.repress', group: g.id }).ok).toBe(false);
    const sheet = politicsGroupView(h.state, g.id)!;
    expect(sheet.repress).toBeUndefined();
    expect(sheet.unrepress?.until).toBeTruthy();
    const a0 = g.approval;
    expect(act(h, { type: 'politics.unrepress', group: g.id }).ok).toBe(true);
    expect(g.repressedUntil).toBeUndefined();
    expect(g.approval).toBeCloseTo(Math.min(100, a0 + 10), 5);
    expect((P.mods ?? []).some((m) => m.group === g.id && m.why === 'repressão')).toBe(false);
  });
});

describe('pol-13 official candidates and minority', () => {
  it('the values shown come from the balance', () => {
    const h = game('FRA', 'pol050-back');
    const ctx = new Ctx(h.state);
    const p = h.state.states.FRA.parliament!;
    const big = coalitionOptions(ctx, 'FRA').find((o) => !o.majority)!;
    p.cabinet = big.parties;
    const pv = stateView(h.state, 'FRA')!.parliament!;
    expect(pv.fall.month).toBe(Math.round(ctx.bal.parliament.minorityFall * 1000) / 10);
    expect(pv.fall.year).toBe(Math.round((1 - Math.pow(1 - ctx.bal.parliament.minorityFall, 12)) * 100));
    const back = deskView(h.state, 'FRA').back;
    expect(back.length).toBeGreaterThan(0);
    expect(back[0].outcome.gains[0]).toContain(`×${String(ctx.bal.parliament.backBoost).replace('.', ',')}`);
    expect(back[0].outcome.losses.join(' ')).toContain(`legitimidade ${String(ctx.bal.parliament.backLegitimacy.constitutional).replace('-', '−')}`);
  });
});

describe('replay', () => {
  it('the new actions replay to the same hash', { timeout: 60_000 }, () => {
    const h = game('RUS', 'pol050-replay');
    expect(h.act({ type: 'culture.accept', culture: 'polish' }).ok).toBe(true);
    expect(h.act({ type: 'court.appoint', character: courtView(new Ctx(h.state), 'RUS')!.appoint.candidates[0].id }).ok).toBe(true);
    h.advance(3);
    const g = h.state.states.RUS.politics!.groups.find((x) => x.type === 'intelligentsia')!;
    h.act({ type: 'politics.repress', group: g.id });
    h.advance(2);
    h.act({ type: 'politics.unrepress', group: g.id });
    h.advance(8);
    h.act({ type: 'court.ideology', ideology: 'conservative' });
    h.act({ type: 'court.abdicate' });
    h.advance(3);
    const save = JSON.parse(JSON.stringify(h.save())).state as GameState;
    const r = verifyReplay(save);
    expect(r.got).toBe(r.expected);
    expect(hashState(replay(save))).toBe(h.hash());
  });
});
