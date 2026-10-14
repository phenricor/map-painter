// Headless scenarios (docs/09 § 4): anti-frustration invariants (docs/06 § 3.1) and system invariants (docs/03).
import { describe, expect, it } from 'vitest';
import type { EditorOp, GameState, StateId } from '@mp/shared';
import {
  Ctx,
  GameHost,
  stepInPlace,
  startWar,
  revolutionSucceeds,
  transferProvince,
  canFormNation,
  formNation,
  nationCores,
  annexState,
  pushSystemEvent,
  politicsMonthly,
  compileCondition,
  worldIndex,
  applyEffect,
  hashState,
  applyAudience,
  promisesMonthly,
  MIN_EXPIRY,
} from '../src/index';
import { fresh, run, integrity, playerAmbition } from './helpers';

const yieldToRunner = () => new Promise<void>((r) => setImmediate(r));

function netIncome(s: GameState, id: StateId): number {
  return s.states[id].income - s.states[id].expenses;
}

// ------------------------------------------------------------------ economy: no death spiral (A5)
describe('debt at the limit, no war (A5)', () => {
  for (const [id, player] of [
    ['ESP', 'PRU'],
    ['SWE', 'SWE'],
  ] as const) {
    it(`${id}${id === player ? ' (player)' : ' (AI)'}: restructuring ≤ 12 months, positive net income ≤ 36, stability ≥ −50 by 10 years`, { timeout: 60_000 }, async () => {
      const s = fresh(`debt-${id}`, player);
      const st = s.states[id];
      expect(new Ctx(s).atWar(id)).toBe(false);
      st.treasury = 0;
      st.debt = Math.round(st.income * 12 * new Ctx(s).bal.economy.debtLimitYears);
      let restructuredAt = -1;
      let positiveAt = -1;
      for (let m = 1; m <= 120; m++) {
        stepInPlace(s);
        if (restructuredAt < 0 && s.states[id].flags.restructuring !== undefined) restructuredAt = m;
        if (positiveAt < 0 && netIncome(s, id) > 0) positiveAt = m;
        if (m % 40 === 0) await yieldToRunner();
      }
      expect(restructuredAt, 'restructuring').toBeGreaterThan(0);
      expect(restructuredAt).toBeLessThanOrEqual(12);
      expect(positiveAt, 'positive net income').toBeGreaterThan(0);
      expect(positiveAt).toBeLessThanOrEqual(36);
      expect(s.states[id].stability).toBeGreaterThanOrEqual(-50);
      expect(s.states[id].debt).toBeLessThan(s.states[id].income * 12 * 5);
    });
  }
});

// ------------------------------------------------------------------ stability recovery (+2/month invariant)
describe('stability −100 at peace', () => {
  it('politicsMonthly: every state at peace with negative stability recovers ≥ +2 in a month', () => {
    const s = fresh('stab-all');
    const ctx = new Ctx(s);
    const before: Record<string, number> = {};
    for (const id of ctx.liveStates()) {
      s.states[id].stability = -100 + (id.charCodeAt(0) % 90);
      before[id] = s.states[id].stability;
    }
    politicsMonthly(ctx);
    let checked = 0;
    for (const id of ctx.liveStates()) {
      if (ctx.atWar(id) || s.states[id].tier === 'insurgent') continue;
      checked++;
      expect(s.states[id].stability, id).toBeGreaterThanOrEqual(before[id] + 2 - 1e-9);
    }
    expect(checked).toBeGreaterThan(30);
  });

  it('a state at −100 and at peace reaches ≥ −50 within 25 months', () => {
    for (const id of ['POR', 'DEN'] as StateId[]) {
      const s = fresh(`stab-${id}`, 'GBR');
      s.states[id].stability = -100;
      // keep the scenario's "at peace" premise: no movement strong enough to rise in arms
      for (const mid of s.states[id].movements) s.movements[mid].strength = 0;
      let peace = true;
      for (let m = 0; m < 25; m++) {
        stepInPlace(s);
        if (new Ctx(s).atWar(id)) peace = false;
      }
      expect(peace).toBe(true);
      expect(s.states[id].stability, id).toBeGreaterThanOrEqual(-50);
    }
  });
});

// ------------------------------------------------------------------ 72-month exhaustion peace
function forceStalemate(s: GameState, warId: string): void {
  const w = s.wars[warId];
  if (!w) return;
  const all = [...w.attackers, ...w.defenders];
  for (const p of Object.values(s.provinces)) if (all.includes(p.owner) && p.controller !== p.owner && all.includes(p.controller)) p.controller = p.owner;
  w.warScore = 0;
  w.battlesWon = [0, 0];
  w.monthsAdvantage = [0, 0];
  for (const k of Object.keys(w.exhaustion)) w.exhaustion[k] = 0;
  // no mediation congress either: the war must reach the 72-month backstop
  s.diplomacy.concert.active = false;
  s.diplomacy.congresses = s.diplomacy.congresses.filter((c) => c.warId !== warId);
  for (const k of Object.keys(s.worldFlags)) if (k.startsWith(`occ:${warId}:`)) delete s.worldFlags[k];
}

describe('GP × GP war that never ends', () => {
  it('AI-only war: concluded by white peace at month 72', { timeout: 60_000 }, async () => {
    const s = fresh('war72-ai', 'POR');
    const ctx = new Ctx(s);
    const w = startWar(ctx, 'FRA', 'AUS', { kind: 'humiliate', by: 'FRA', target: 'AUS' }, 'none', false);
    const start = s.meta.turn;
    expect(ctx.bal.war.maxMonths).toBe(72);
    for (let m = 0; m < 72; m++) {
      forceStalemate(s, w.id);
      stepInPlace(s);
      expect(s.wars[w.id], `war ended early at month ${m + 1}`).toBeDefined();
      if (m % 24 === 0) await yieldToRunner();
    }
    expect(s.meta.turn - start).toBe(72);
    forceStalemate(s, w.id);
    stepInPlace(s);
    expect(s.wars[w.id]).toBeUndefined();
    // spec 0.18.0 paz-11: allies without contact leave on their own first; the war's end is the one peace with a side
    const peace = s.chronicle.filter((c) => c.kind === 'war.peace' && (c.data as { war?: string }).war === w.id && (c.data as { winnerSide?: string }).winnerSide);
    expect(peace.length).toBe(1);
    expect((peace[0].data as { winnerSide: string }).winnerSide).toBe('none');
  });

  it('player war: the "Paz branca por exaustão" event appears at month 72 and its default ends the war', { timeout: 60_000 }, async () => {
    const s = fresh('war72-player', 'FRA');
    const ctx = new Ctx(s);
    const w = startWar(ctx, 'FRA', 'AUS', { kind: 'humiliate', by: 'FRA', target: 'AUS' }, 'none', false);
    const hasEvent = () => s.pendingEvents.some((p) => p.event.id === 'system.exhaustion_peace');
    for (let m = 0; m < 72; m++) {
      forceStalemate(s, w.id);
      // the player never accepts peace offers
      s.diplomacy.incoming = s.diplomacy.incoming.filter((x) => x.action !== 'propose_peace');
      stepInPlace(s);
      expect(s.wars[w.id], `war ended early at month ${m + 1}`).toBeDefined();
      expect(hasEvent()).toBe(false);
      if (m % 24 === 0) await yieldToRunner();
    }
    forceStalemate(s, w.id);
    stepInPlace(s);
    expect(hasEvent()).toBe(true);
    const pe = s.pendingEvents.find((p) => p.event.id === 'system.exhaustion_peace')!;
    expect(pe.event.choices.length).toBeGreaterThanOrEqual(2);
    expect(pe.event.choices.find((c) => c.default)?.id).toBe('accept');
    expect(pe.expiresTurn - pe.firedTurn).toBeGreaterThanOrEqual(MIN_EXPIRY);
    // nobody answers → default applies → peace
    for (let i = 0; i < 6 && s.wars[w.id]; i++) stepInPlace(s);
    expect(s.wars[w.id]).toBeUndefined();
  });
});

// ------------------------------------------------------------------ revolutionary contagion
describe('victorious revolution in FRA', () => {
  it('same-kind movements in neighbouring states get +contagion (15 at volatility 50) in the same year', () => {
    const s = fresh('contagion', 'GBR');
    const ctx = new Ctx(s);
    const neighbours = ctx.neighbors('FRA');
    for (const n of ['BEL', 'PRU', 'SAR', 'ESP']) expect(neighbours).toContain(n);
    applyEffect(['movement.spawn', 'FRA', 'liberal', null, 'republic', 70], ctx, 'FRA', {}, { source: 'editor' });
    const m = Object.values(s.movements).find((x) => x.state === 'FRA' && x.kind === 'liberal' && !x.dead)!;
    expect(m).toBeDefined();
    const before = new Map<string, number>();
    for (const n of neighbours) for (const mid of s.states[n].movements) if (s.movements[mid].kind === 'liberal' && !s.movements[mid].dead) before.set(mid, s.movements[mid].strength);
    const nonLiberal = new Map<string, number>();
    for (const n of neighbours) for (const mid of s.states[n].movements) if (s.movements[mid].kind !== 'liberal') nonLiberal.set(mid, s.movements[mid].strength);
    expect(before.size).toBeGreaterThanOrEqual(5);
    const year = s.meta.date.year;
    revolutionSucceeds(ctx, 'FRA', m);
    expect(s.meta.date.year).toBe(year);
    expect(s.states.FRA.government).toBe('republic');
    for (const [mid, v] of before) expect(s.movements[mid].strength, mid).toBe(Math.min(100, v + 15));
    for (const [mid, v] of nonLiberal) expect(s.movements[mid].strength, mid).toBe(v);
    expect(s.stats.revolutionsByYear[String(year)]).toContain('FRA');
  });
});

// ------------------------------------------------------------------ nation formation
describe('PRU forms Germany', () => {
  it('formation becomes available; DEU exists, PRU dead, characters kept, provinces and cores move to DEU', () => {
    const s = fresh('germany', 'GBR');
    const ctx = new Ctx(s);
    expect(canFormNation(ctx, 'PRU', 'germany').ok).toBe(false);
    const cores = nationCores(ctx, 'germany');
    expect(cores.length).toBeGreaterThan(10);
    for (const p of cores) transferProvince(ctx, p, 'PRU');
    const r = canFormNation(ctx, 'PRU', 'germany');
    expect(r.reason).toBe('');
    expect(r.ok).toBe(true);
    const pruChars = Object.values(s.characters).filter((c) => c.state === 'PRU').map((c) => c.id);
    const pruRuler = s.states.PRU.ruler;
    expect(pruChars.length).toBeGreaterThan(0);
    const newId = formNation(ctx, 'PRU', 'germany');
    expect(newId).toBe('DEU');
    expect(ctx.exists('DEU')).toBe(true);
    expect(ctx.exists('PRU')).toBe(false);
    expect(s.states.PRU.dead).toBe(true);
    expect(s.states.DEU.ruler).toBe(pruRuler);
    expect(s.states.DEU.formedNation).toBe('germany');
    for (const c of pruChars) expect(s.characters[c].state).toBe('DEU');
    for (const p of cores) {
      expect(s.provinces[p].owner).toBe('DEU');
      expect(s.provinces[p].cores).toContain('DEU');
      expect(s.provinces[p].cores).not.toContain('PRU');
    }
    expect(Object.values(s.provinces).some((p) => p.owner === 'PRU' || p.controller === 'PRU')).toBe(false);
    expect(integrity(s)).toEqual([]);
    expect(canFormNation(ctx, 'DEU', 'germany').ok).toBe(false);
    // the world keeps running
    run(s, 3);
    expect(integrity(s)).toEqual([]);
  });

  it('as the player: nation.form action renames the player state', () => {
    const host = new GameHost();
    host.newGame({ seed: 'germany-player', playerState: 'PRU' });
    const ctx = new Ctx(host.state);
    for (const p of nationCores(ctx, 'germany')) transferProvince(ctx, p, 'PRU');
    expect(host.act({ type: 'nation.form', nation: 'germany' }).ok).toBe(true);
    expect(host.state.meta.playerState).toBe('DEU');
    host.advance(2);
    expect(integrity(host.state)).toEqual([]);
  });
});

// ------------------------------------------------------------------ player loses everything
describe('player loses all territory', () => {
  it('no crash; integrity holds; the game keeps stepping 12 turns', () => {
    const s = fresh('lost-all', 'SAX');
    const ctx = new Ctx(s);
    annexState(ctx, 'SAX', 'PRU');
    expect(ctx.exists('SAX')).toBe(false);
    expect(s.states.SAX.dead).toBe(true);
    expect(s.director.pendingTriggers.some((t) => t.kind === 'player_lost_state')).toBe(true);
    expect(integrity(s)).toEqual([]);
    for (let i = 0; i < 12; i++) {
      expect(() => stepInPlace(s)).not.toThrow();
      expect(integrity(s)).toEqual([]);
    }
    expect(s.meta.turn).toBe(12);
  });
});

// ------------------------------------------------------------------ event expiry
describe('events with choices', () => {
  it('never expire before 3 turns; at expiry the default choice is applied', () => {
    const s = fresh('expiry', 'BEL');
    const ctx = new Ctx(s);
    const prestige0 = s.states.BEL.prestige;
    pushSystemEvent(ctx, 'BEL', {
      id: 'test.choice',
      kind: 'crisis',
      title: 'Teste',
      text: 'Teste de expiração.',
      expiresInTurns: 1, // asks for less than the invariant allows
      choices: [
        { id: 'bold', label: 'Ousar', effects: [['state.prestige', 10]] },
        { id: 'calm', label: 'Esperar', effects: [['state.prestige', -1]], default: true },
      ],
    });
    const pe = s.pendingEvents.find((p) => p.event.id === 'test.choice')!;
    expect(pe).toBeDefined();
    expect(pe.event.expiresInTurns).toBeGreaterThanOrEqual(3);
    expect(pe.expiresTurn - pe.firedTurn).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < 3; i++) {
      stepInPlace(s);
      expect(s.pendingEvents.some((p) => p.uid === pe.uid), `expired after ${i + 1} turn(s)`).toBe(true);
    }
    const before = s.states.BEL.prestige;
    stepInPlace(s);
    expect(s.pendingEvents.some((p) => p.uid === pe.uid)).toBe(false);
    const entry = s.chronicle.find((c) => (c.data as { event?: string }).event === 'test.choice');
    expect((entry?.data as { choice?: string })?.choice).toBe('calm');
    void prestige0;
    void before;
  });

  it('every pending event created over 60 turns of play respects the 3-turn minimum', () => {
    const host = new GameHost();
    host.newGame({ seed: 'expiry-play', playerState: 'OTT' });
    host.act({ type: 'ambition.set', ambition: playerAmbition(host.state, 'OTT') });
    let seen = 0;
    for (let i = 0; i < 60; i++) {
      host.advance(1);
      for (const pe of host.state.pendingEvents) {
        if (pe.event.choices.length > 1) {
          seen++;
          expect(pe.expiresTurn - pe.firedTurn, pe.event.id).toBeGreaterThanOrEqual(3);
          expect(pe.event.choices.filter((c) => c.default).length, pe.event.id).toBe(1);
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});

// ------------------------------------------------------------------ infamy congress, no automatic war
describe('infamy 80', () => {
  for (const seed of ['inf-1', 'inf-2', 'inf-3', 'inf-4', 'inf-5', 'inf-6']) {
    it(`a congress is convoked within ≤ 6 months and no war is started against the infamous state (${seed})`, () => {
      const s = fresh(seed, 'GBR');
      const target: StateId = 'SAR';
      s.states[target].infamy = 80;
      const warsBefore = new Set(Object.keys(s.wars));
      let convokedAt = -1;
      for (let m = 1; m <= 6; m++) {
        stepInPlace(s);
        if (convokedAt < 0 && s.diplomacy.congresses.some((c) => c.kind === 'infamy' && c.subject === target)) convokedAt = m;
        for (const [wid, w] of Object.entries(s.wars)) {
          if (warsBefore.has(wid) || w.civil) continue;
          if (w.attackers.includes(target) || w.defenders.includes(target)) expect(w.attackers[0], `war ${w.name}`).toBe(target);
        }
      }
      expect(convokedAt, 'infamy congress').toBeGreaterThan(0);
      expect(convokedAt).toBeLessThanOrEqual(6);
    });
  }
});

// ------------------------------------------------------------------ editor
describe('editor: every operation applies or is refused with a reason; integrity holds', () => {
  const host = new GameHost();
  host.newGame({ seed: 'editor', playerState: 'SAR' });
  const s0 = host.state;
  const anyWar = Object.keys(s0.wars)[0];
  const aChar = s0.states.FRA.ruler;
  const aMovement = s0.states.FRA.movements[0];
  const treatyId = s0.diplomacy.treaties[0].id;
  const fraProv = Object.values(s0.provinces).find((p) => p.owner === 'FRA' && !p.capitalOf)!.id;
  const eventId = new Ctx(s0).content.events.find((e) => e.target === '$ANY' || e.target === 'SAR')!.id;
  const valid: EditorOp[] = [
    { op: 'transfer_province', province: fraProv, to: 'SAR' },
    { op: 'state_religion', state: 'SAR', religion: 'protestant' },
    { op: 'province_religion', province: fraProv, religion: 'protestant', share: 0.5 },
    { op: 'province_culture', province: fraProv, culture: 'north_italian', share: 0.5 },
    { op: 'government', state: 'SAR', government: 'republic' },
    { op: 'ideology', state: 'SAR', ideology: 'radical' },
    { op: 'set_ruler', state: 'SAR', name: 'Giuseppe Mazzini II' },
    { op: 'set_ruler', state: 'FRA', character: s0.states.FRA.heir ?? aChar },
    { op: 'create_state', id: 'ZZZ', name: 'Nova Terra', color: '#123456', provinces: [Object.values(s0.provinces).find((p) => p.owner === 'AUS' && !p.capitalOf)!.id], culture: 'north_italian', religion: 'catholic', government: 'republic', rulerName: 'Fulano' },
    { op: 'dissolve_state', state: 'LUC', to: 'TUS' },
    { op: 'treaty_add', type: 'alliance', members: ['SAR', 'FRA'] },
    { op: 'treaty_remove', id: treatyId },
    { op: 'numbers', state: 'SAR', field: 'treasury', value: 999 },
    { op: 'numbers', state: 'SAR', field: 'stability', value: 500 },
    { op: 'kill_character', character: aChar },
    { op: 'character_trait', character: s0.states.AUS.ruler, trait: 'proud', add: true },
    { op: 'force_peace', war: anyWar },
    { op: 'concert_cohesion', area: 'europe', value: 60 },
    { op: 'force_event', eventId },
    { op: 'advance_era', area: 'industry' },
    { op: 'advance_era' },
    { op: 'reform', state: 'SAR', reform: 'suffrage', level: 2 },
    { op: 'movement_strength', movement: aMovement, strength: 77 },
    { op: 'movement_create', state: 'SAR', kind: 'socialist', goal: 'republic', strength: 30 },
  ];
  const invalid: EditorOp[] = [
    { op: 'transfer_province', province: 'PROV_NOWHERE', to: 'SAR' },
    { op: 'transfer_province', province: fraProv, to: 'XXX' },
    { op: 'state_religion', state: 'XXX', religion: 'protestant' },
    { op: 'state_religion', state: 'SAR', religion: 'pastafarian' },
    { op: 'province_religion', province: 'PROV_NOWHERE', religion: 'protestant', share: 0.5 },
    { op: 'province_culture', province: fraProv, culture: 'klingon', share: 0.5 },
    { op: 'government', state: 'XXX', government: 'republic' },
    { op: 'government', state: 'SAR', government: 'anarchy' as never },
    { op: 'ideology', state: 'XXX', ideology: 'radical' },
    { op: 'ideology', state: 'SAR', ideology: 'nihilist' as never },
    { op: 'set_ruler', state: 'SAR', character: 'CHAR_NAPOLEON_IV' },
    { op: 'set_ruler', state: 'SAR' },
    { op: 'create_state', id: 'FRA', name: 'Dup', color: '#000000', provinces: [fraProv], culture: 'french', religion: 'catholic', government: 'republic', rulerName: 'X' },
    { op: 'create_state', id: 'QQQ', name: 'Nada', color: '#000000', provinces: ['PROV_NOWHERE'], culture: 'french', religion: 'catholic', government: 'republic', rulerName: 'X' },
    { op: 'create_state', id: 'QQR', name: 'Nada', color: '#000000', provinces: [fraProv], culture: 'klingon', religion: 'catholic', government: 'republic', rulerName: 'X' },
    { op: 'dissolve_state', state: 'XXX', to: 'TUS' },
    { op: 'dissolve_state', state: 'TUS', to: 'TUS' },
    { op: 'treaty_add', type: 'alliance', members: ['SAR', 'XXX'] },
    { op: 'treaty_add', type: 'alliance', members: ['SAR'] },
    { op: 'treaty_add', type: 'friendship_forever' as never, members: ['SAR', 'FRA'] },
    { op: 'treaty_remove', id: 'TR_NOPE' },
    { op: 'numbers', state: 'XXX', field: 'treasury', value: 1 },
    { op: 'numbers', state: 'SAR', field: 'treasury', value: Number.NaN },
    { op: 'kill_character', character: 'CHAR_NOPE' },
    { op: 'character_trait', character: 'CHAR_NOPE', trait: 'proud', add: true },
    { op: 'character_trait', character: aChar, trait: 'invisible' as never, add: true },
    { op: 'force_peace', war: 'war_nope' },
    { op: 'concert_cohesion', area: 'atlantis', value: 50 },
    { op: 'concert_cohesion', area: 'europe', value: 140 },
    { op: 'force_event', eventId: 'scripted.nope' },
    { op: 'advance_era', area: 'magic' as never },
    { op: 'reform', state: 'XXX', reform: 'suffrage', level: 1 },
    { op: 'reform', state: 'SAR', reform: 'free_beer' as never, level: 1 },
    { op: 'movement_strength', movement: 'MOV_NOPE', strength: 10 },
    { op: 'movement_create', state: 'XXX', kind: 'liberal', goal: 'reform', strength: 10 },
    { op: 'movement_create', state: 'SAR', kind: 'luddite' as never, goal: 'reform', strength: 10 },
    { op: 'movement_create', state: 'SAR', kind: 'liberal', goal: 'chaos' as never, strength: 10 },
    { op: 'teleport' } as never,
  ];

  it('covers every EditorOp kind with valid and invalid cases', () => {
    const kinds = new Set(valid.map((o) => o.op));
    for (const k of ['transfer_province', 'state_religion', 'province_religion', 'province_culture', 'government', 'ideology', 'set_ruler', 'create_state', 'dissolve_state', 'treaty_add', 'treaty_remove', 'numbers', 'kill_character', 'character_trait', 'force_peace', 'concert_cohesion', 'force_event', 'advance_era', 'reform', 'movement_strength', 'movement_create'])
      expect(kinds.has(k as EditorOp['op']), k).toBe(true);
  });

  it('invalid operations are refused with a reason and leave the state untouched', () => {
    for (const op of invalid) {
      const before = hashState(host.state);
      const err = host.editor(op);
      expect(typeof err === 'string' && err.length > 0, `${JSON.stringify(op)} should be refused`).toBe(true);
      expect(hashState(host.state), `${op.op} changed state`).toBe(before);
    }
  });

  it('valid operations apply, are logged for replay and keep integrity', () => {
    for (const op of valid) {
      const logLen = host.state.log.length;
      const err = host.editor(op);
      expect(err, `${JSON.stringify(op)}`).toBeNull();
      expect(host.state.log.length).toBe(logLen + 1);
      expect(host.state.log.at(-1)).toMatchObject({ kind: 'editor', op });
      expect(integrity(host.state), op.op).toEqual([]);
    }
    const s = host.state;
    expect(s.provinces[fraProv].owner).toBe('SAR');
    expect(s.states.SAR.government).toBe('republic');
    expect(s.states.SAR.stability).toBe(100);
    expect(s.states.ZZZ && !s.states.ZZZ.dead).toBe(true);
    expect(new Ctx(s).exists('LUC')).toBe(false);
    expect(s.characters[aChar].died).toBeTruthy();
    expect(s.wars[anyWar]).toBeUndefined();
    expect(s.movements[aMovement].strength).toBe(77);
    // undo restores the snapshot before the last intervention
    expect(host.undoEditor()).toBe(true);
    // and the world keeps running
    host.advance(2);
    expect(integrity(host.state)).toEqual([]);
  });
});

// ------------------------------------------------------------------ broken promise
describe('broken promise', () => {
  it('condition false at the deadline → relations −20, opinion −30, a betrayal memory', () => {
    const s = fresh('promise', 'SAR');
    const ctx = new Ctx(s);
    const ch = s.states.FRA.foreignMinister ?? s.states.FRA.ruler;
    const res = applyAudience(ctx, {
      type: 'audience.apply',
      target: 'FRA',
      topic: 'alliance',
      delta: 0,
      argumentTags: ['t1'],
      characterId: ch,
      promise: { summary: 'Sardenha declarará guerra à Áustria', condition: ['atWarWith', '$THIS', 'AUS'] },
    });
    expect(res.ok).toBe(true);
    const promise = s.characters[ch].memory.find((m) => m.kind === 'promise')!;
    expect(promise).toBeDefined();
    expect(promise.deadline).toBeDefined();
    // before the deadline nothing happens
    const rel0 = ctx.relation('SAR', 'FRA');
    promisesMonthly(ctx);
    expect(promise.resolved).toBeFalsy();
    expect(ctx.relation('SAR', 'FRA')).toBe(rel0);
    // at the deadline the condition is still false
    s.meta.date = { ...promise.deadline! };
    const op0 = s.characters[ch].opinionOf.SAR ?? 0;
    promisesMonthly(ctx);
    expect(promise.resolved).toBe(true);
    expect(ctx.relation('SAR', 'FRA')).toBeCloseTo(Math.max(-100, rel0 - 20), 5);
    expect(s.characters[ch].opinionOf.SAR).toBe(Math.max(-100, op0 - 30));
    const betrayal = s.characters[ch].memory.find((m) => m.kind === 'betrayal');
    expect(betrayal).toBeDefined();
    expect(betrayal!.withState).toBe('SAR');
    expect(betrayal!.sentiment).toBe(-2);
    // only once
    promisesMonthly(ctx);
    expect(s.characters[ch].memory.filter((m) => m.kind === 'betrayal').length).toBe(1);
  });

  it('a kept promise is resolved without penalty', () => {
    const s = fresh('promise-kept', 'SAR');
    const ctx = new Ctx(s);
    const ch = s.states.FRA.ruler;
    applyAudience(ctx, { type: 'audience.apply', target: 'FRA', topic: 'alliance', delta: 0, argumentTags: ['t1'], characterId: ch, promise: { summary: 'Sardenha manterá a paz', condition: ['atPeace', '$THIS'] } });
    const rel0 = ctx.relation('SAR', 'FRA');
    // spec 0.7.0 cmp-1: a promise is judged at its deadline (a promise not to do something held from the start)
    const promise = s.characters[ch].memory.find((m) => m.kind === 'promise')!;
    promisesMonthly(ctx);
    expect(promise.resolved).toBeFalsy();
    s.meta.date = { ...promise.deadline! };
    promisesMonthly(ctx);
    expect(promise.resolved).toBe(true);
    expect(ctx.relation('SAR', 'FRA')).toBe(rel0);
    expect(s.characters[ch].memory.some((m) => m.kind === 'betrayal')).toBe(false);
  });
});

// ------------------------------------------------------------------ battle noise ±20%
describe('battle noise', () => {
  it('Rng.noise(war.noise): 10 000 draws within [0.8, 1.2], spanning most of the range', () => {
    const s = fresh('noise');
    const ctx = new Ctx(s);
    expect(ctx.bal.war.noise).toBeLessThanOrEqual(0.2);
    let lo = Infinity;
    let hi = -Infinity;
    for (let t = 0; t < 10_000; t++) {
      const n = ctx.rng(`war-noise-${t}`).noise(ctx.bal.war.noise);
      lo = Math.min(lo, n);
      hi = Math.max(hi, n);
    }
    expect(lo).toBeGreaterThanOrEqual(0.8);
    expect(hi).toBeLessThanOrEqual(1.2);
    expect(lo).toBeLessThan(0.82);
    expect(hi).toBeGreaterThan(1.18);
  });

  it('front resolutions in running wars: outcome/expected-force ratio (recorded noise) always within ±20%', { timeout: 60_000 }, async () => {
    const s = fresh('noise-wars', 'POR');
    // a broken concert: no congress ends these wars early (this test samples battles, not diplomacy)
    s.diplomacy.concert.cohesion = 10;
    const ctx = new Ctx(s);
    startWar(ctx, 'PRU', 'AUS', { kind: 'humiliate', by: 'PRU', target: 'AUS' }, 'none', false);
    startWar(ctx, 'RUS', 'OTT', { kind: 'humiliate', by: 'RUS', target: 'OTT' }, 'none', false);
    let resolutions = 0;
    for (let m = 0; m < 240; m++) {
      stepInPlace(s);
      for (const w of Object.values(s.wars))
        for (const f of w.theaters) {
          if (!f.last) continue;
          resolutions++;
          expect(f.last.noise).toBeGreaterThanOrEqual(0.8);
          expect(f.last.noise).toBeLessThanOrEqual(1.2);
        }
      if (m % 10 === 0) await yieldToRunner();
    }
    // enough samples (fewer AI wars since a government may veto aggression: docs/03 § 3.7.4)
    expect(resolutions).toBeGreaterThan(200);
  });
});

// ------------------------------------------------------------------ milestones cannot use random
describe('milestone with random', () => {
  it('compileCondition(..., { forbidRandom: true }) throws; scripted events may use it', () => {
    const s = fresh('random');
    const idx = worldIndex(new Ctx(s));
    expect(() => compileCondition(['random', 0.5], idx, { forbidRandom: true })).toThrow(/random/);
    expect(() => compileCondition(['and', ['owns', 'SAR', Object.values(s.provinces).find((p) => p.owner === 'SAR')!.id], ['random', 0.1]], idx, { forbidRandom: true })).toThrow(/random/);
    expect(() => compileCondition(['random', 0.5], idx, {})).not.toThrow();
    const host = new GameHost();
    host.newGame({ seed: 'random-amb', playerState: 'SAR' });
    const amb = playerAmbition(host.state, 'SAR');
    amb.milestones[0] = { ...amb.milestones[0], condition: ['random', 0.5] as never };
    const v = host.validateAmbition(amb);
    expect(v.ok).toBe(false);
    expect(v.errors.join(' ')).toMatch(/random/);
  });
});

// ------------------------------------------------------------------ expired ambition
describe('ambition with an expired deadline', () => {
  it('status failed, a reflection event, the game continues', () => {
    const host = new GameHost();
    host.newGame({ seed: 'deadline', playerState: 'SAR' });
    const amb = playerAmbition(host.state, 'SAR');
    amb.deadline = { year: 1839, month: 12 };
    expect(host.act({ type: 'ambition.set', ambition: amb }).ok).toBe(true);
    host.advance(1);
    const a = host.state.ambitions.player.find((x) => x.id === amb.id)!;
    expect(a.status).toBe('failed');
    const ev = host.state.pendingEvents.find((p) => p.event.id === 'system.ambition_failed' && p.event.anchors[0] === amb.id);
    expect(ev).toBeDefined();
    // spec 0.5.0 evt-10: insist, revenge or a new ambition (the default)
    expect(ev!.event.choices.map((c) => c.id)).toEqual(['extend', 'revenge', 'declare']);
    expect(host.state.chronicle.some((c) => (c.data as { failed?: boolean }).failed === true)).toBe(true);
    for (let i = 0; i < 12; i++) host.advance(1);
    expect(host.state.meta.turn).toBe(13);
    expect(integrity(host.state)).toEqual([]);
    expect(host.state.ambitions.player.find((x) => x.id === amb.id)!.status).toBe('failed');
  });
});
