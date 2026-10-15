// Spec 0.5.0 § 5 (area E2): events with their default in sight (evt-8 / ui-3), blocked choices (ui-2), the visible
// Director (evt-12), failed ambitions and reconstruction mode (evt-10), impossible milestones (evt-11), switching
// ambitions (ui-1 / evt-9) and the readable congress (con-1 / con-2 / con-3).
import { describe, expect, it } from 'vitest';
import type { GameState, ScriptedEventDef } from '@mp/shared';
import { loadContent } from '@mp/content';
import { Ctx, DEFAULT_SETTINGS, GameHost, congressesView, eventsView, ambitionView, stepInPlace, instantiate, deliverEvent, bindingsFor, materialize, annexState, declareWar, lobbyVote } from '../src/index';
import { acceptRuling } from '../src/systems/rulings';
import { forecastCongress } from '../src/systems/congress-floor';
import { directorMonthly } from '../src/director/director';
import { ambitionFromDef } from '../src/state/create';
import { playerAmbition } from './helpers';

const OFF = { models: { ...DEFAULT_SETTINGS.models, director: 'off' as const } };

function eventDef(id: string): ScriptedEventDef {
  return loadContent().events.find((e) => e.id === id)! as ScriptedEventDef;
}

/** fires a content event at the player now (as the scripted system would) */
function fire(s: GameState, id: string): string {
  const ctx = new Ctx(s);
  const def = eventDef(id);
  const binds = bindingsFor(ctx, s.meta.playerState);
  const ev = instantiate(ctx, def, s.meta.playerState, 'scripted', binds);
  deliverEvent(ctx, ev, binds);
  return s.pendingEvents[s.pendingEvents.length - 1].uid;
}

function stepN(s: GameState, n: number) {
  const ticker: string[] = [];
  for (let i = 0; i < n; i++) ticker.push(...stepInPlace(s).out.ticker.map((t) => t.text));
  return ticker;
}

describe('evt-8 / ui-3: the default in sight, told when it is applied', () => {
  it('the modal marks one default; at expiry the ticker and the chronicle say "decidido por omissão"', () => {
    const h = new GameHost();
    h.newGame({ seed: 'evt8', playerState: 'SAR', settings: OFF });
    h.state.meta.date = { year: 1848, month: 1 };
    const uid = fire(h.state, 'scripted.cholera_1848');
    const v = eventsView(h.state).find((e) => e.uid === uid)!;
    expect(v.choices.filter((c) => c.default)).toHaveLength(1);
    const def = v.choices.find((c) => c.default)!;
    const ticker = stepN(h.state, v.expiresIn + 1);
    expect(h.state.pendingEvents.some((p) => p.uid === uid)).toBe(false);
    expect(ticker.some((t) => t.startsWith('Decidido por omissão:') && t.includes(v.title))).toBe(true);
    expect(h.state.chronicle.some((c) => c.text.includes('decidido por omissão') && c.text.includes(def.label))).toBe(true);
  });

  it('scripted.lucca_to_tuscany does not annex Lucca by default when Lucca is the player', () => {
    const h = new GameHost();
    h.newGame({ seed: 'lucca', playerState: 'LUC', settings: OFF });
    const uid = fire(h.state, 'scripted.lucca_to_tuscany');
    const pe = h.state.pendingEvents.find((p) => p.uid === uid)!;
    expect(pe.event.choices.find((c) => c.default)!.id).toBe('stay');
    stepN(h.state, pe.expiresTurn - h.state.meta.turn + 1);
    expect(h.state.pendingEvents.some((p) => p.uid === uid)).toBe(false);
    expect(new Ctx(h.state).exists('LUC')).toBe(true);
    expect(h.state.meta.playerState).toBe('LUC');
  });

  it('a regime-changing default (a constitution) gives way to the conservative choice for the player', () => {
    const h = new GameHost();
    h.newGame({ seed: 'const', playerState: 'GRE', settings: OFF });
    h.state.states.GRE.government = 'absolute_monarchy';
    const uid = fire(h.state, 'scripted.greek_constitution_1843');
    const pe = h.state.pendingEvents.find((p) => p.uid === uid)!;
    expect(pe.event.choices.find((c) => c.default)!.id).toBe('resist');
  });
});

describe('ui-2: blocked choices with the reason', () => {
  it('the sewers of the cholera of 1848 are disabled "a partir de 1854"', () => {
    const h = new GameHost();
    h.newGame({ seed: 'ui2', playerState: 'SAR', settings: OFF });
    h.state.meta.date = { year: 1848, month: 3 };
    const uid = fire(h.state, 'scripted.cholera_1848');
    const v = eventsView(h.state).find((e) => e.uid === uid)!;
    const sewers = v.choices.find((c) => c.id === 'sewers')!;
    expect(sewers.blocked).toMatch(/a partir de 1854/);
    expect(sewers.default).toBe(false);
    expect(v.choices.find((c) => c.id === 'quarantine')!.blocked).toBeUndefined();
    expect(h.act({ type: 'event.choose', uid, choiceId: 'sewers' }).ok).toBe(false);
  });
});

describe('evt-12: the Director made visible', () => {
  it('a fallback event carries the "gerado sem IA" seal and a "Por que agora" line', () => {
    const h = new GameHost();
    h.newGame({ seed: 'fallback-seal', playerState: 'SAR', settings: OFF });
    expect(h.act({ type: 'ambition.set', ambition: playerAmbition(h.state, 'SAR') }).ok).toBe(true);
    let ev;
    for (let m = 0; m < 24 && !ev; m++) {
      stepInPlace(h.state);
      ev = eventsView(h.state).find((e) => e.source === 'fallback');
    }
    expect(ev).toBeDefined();
    expect(ev!.generatedWithoutAi).toBe(true);
    expect(ev!.why).toMatch(/marco|gatilho|agenda/);
  });

  it('budgetSpent grows with each event in the quarter and resets in the next', () => {
    const h = new GameHost();
    h.newGame({ seed: 'budget-q', playerState: 'SAR', settings: OFF });
    h.act({ type: 'ambition.set', ambition: playerAmbition(h.state, 'SAR') });
    const s = h.state;
    const ctx = new Ctx(s);
    const prov = ctx.provincesOf('SAR').find((p) => !s.provinces[p].capitalOf)!;
    const item = (n: number) => ({ kind: 'opportunity' as const, title: `Oferta ${n}`, text: 'Banqueiros oferecem crédito.', anchors: ['SAR', prov], choices: [{ id: 'a', label: 'Aceitar', effects: [['state.treasury', 10]] }, { id: 'b', label: 'Recusar', effects: [] }] });
    materialize(ctx, [{ item: item(1), weight: 3, anachronisms: [] }], 'fallback');
    expect(s.director.budgetSpent.opportunities).toBe(3);
    materialize(ctx, [{ item: item(2), weight: 4, anachronisms: [] }], 'fallback');
    expect(s.director.budgetSpent.opportunities).toBe(7);
    expect(ambitionView(s).find((a) => a.status === 'active')!.director!.spent).toBe(7);
    // next quarter: the Director's monthly pass starts a fresh budget
    s.meta.date = { year: s.meta.date.year, month: 4 };
    s.director.pendingTriggers = [];
    s.director.nextScheduledTurn = s.meta.turn + 100;
    directorMonthly(new Ctx(s));
    expect(s.director.budgetSpent.opportunities).toBe(0);
  });

  it('the Ambition sheet tells the budget and the resistance in plain words', () => {
    const h = new GameHost();
    h.newGame({ seed: 'words', playerState: 'SAR', settings: OFF });
    h.act({ type: 'ambition.set', ambition: playerAmbition(h.state, 'SAR') });
    const d = ambitionView(h.state).find((a) => a.status === 'active')!.director!;
    expect(d.pace).toMatch(/esperado para 1840/);
    expect(d.resistance).toMatch(/resistência ao seu plano está (baixa|moderada|alta)/);
    expect(d.budget).toBeGreaterThan(0);
  });
});

describe('evt-10: failure with choices; the Director without an ambition', () => {
  const failed = (seed: string) => {
    const h = new GameHost();
    h.newGame({ seed, playerState: 'SAR', settings: OFF });
    const amb = playerAmbition(h.state, 'SAR');
    amb.deadline = { year: 1839, month: 12 };
    h.act({ type: 'ambition.set', ambition: amb });
    stepInPlace(h.state);
    const pe = h.state.pendingEvents.find((p) => p.event.id === 'system.ambition_failed')!;
    return { h, amb, pe };
  };

  it('three choices: insist 5 years (prestige −10), revenge, or a new ambition (the default)', () => {
    const { h, amb, pe } = failed('fail3');
    expect(pe.event.choices.map((c) => c.label)).toEqual(['Insistir por mais 5 anos', 'Mudar de rumo: revanche', 'Declarar outra ambição']);
    expect(pe.event.choices.find((c) => c.default)!.id).toBe('declare');
    const prestige = h.state.states.SAR.prestige;
    expect(h.act({ type: 'event.choose', uid: pe.uid, choiceId: 'extend' }).ok).toBe(true);
    const a = h.state.ambitions.player.find((x) => x.id === amb.id)!;
    expect(a.status).toBe('active');
    expect(a.deadline!.year).toBe(h.state.meta.date.year + 5);
    expect(h.state.states.SAR.prestige).toBeCloseTo(prestige - 10, 5);
  });

  it('revenge declares a new ambition drawn from the open milestones; the failed one stays in the history', () => {
    const { h, amb, pe } = failed('revenge');
    h.act({ type: 'event.choose', uid: pe.uid, choiceId: 'revenge' });
    const act = h.state.ambitions.player.filter((x) => x.status === 'active');
    expect(act).toHaveLength(1);
    expect(act[0].title).toMatch(/^Revanche: /);
    expect(act[0].milestones.length).toBe(amb.milestones.filter((m) => !m.achievedOn).length);
    const v = ambitionView(h.state);
    expect(v.some((x) => x.status === 'failed' && x.id === amb.id && x.endedYear === 1840)).toBe(true);
  });

  it('without an ambition the Director still delivers (fallback, reconstruction mode)', () => {
    const h = new GameHost();
    h.newGame({ seed: 'rebuild', playerState: 'SAR', settings: OFF });
    const amb = playerAmbition(h.state, 'SAR');
    h.act({ type: 'ambition.set', ambition: amb });
    expect(h.act({ type: 'ambition.abandon', id: amb.id }).ok).toBe(true);
    expect(h.state.ambitions.player.some((x) => x.status === 'active')).toBe(false);
    for (let m = 0; m < 24; m++) stepInPlace(h.state);
    const after = h.state.director.proposals.filter((p) => p.source === 'fallback');
    expect(after.length).toBeGreaterThanOrEqual(1);
  });
});

describe('evt-11: impossible milestones', () => {
  it('annexing the Papal States marks the milestone impossible; "Pular" moves the ambition on', () => {
    const h = new GameHost();
    h.newGame({ seed: 'papal', playerState: 'SAR', settings: OFF });
    const def = loadContent().ambitions.find((a) => a.id === 'SAR.alt.kingdom_of_upper_italy')!;
    const amb = ambitionFromDef(def, 'SAR');
    amb.createdOn = { ...h.state.meta.date };
    h.act({ type: 'ambition.set', ambition: amb });
    annexState(new Ctx(h.state), 'PAP', 'SIC');
    const ticker = stepN(h.state, 1);
    const a = h.state.ambitions.player.find((x) => x.status === 'active')!;
    const m = a.milestones.find((x) => x.id === 'papal_blessing')!;
    expect(m.impossible).toMatch(/deixou de existir/);
    expect(ticker.some((t) => t.startsWith('Marco impossível como está'))).toBe(true);
    const view = ambitionView(h.state).find((x) => x.status === 'active')!.milestones.find((x) => x.id === 'papal_blessing')!;
    expect(view.impossible).toBeDefined();
    const progress = a.progress;
    const prestige = h.state.states.SAR.prestige;
    const r = h.act({ type: 'ambition.milestone', ambition: a.id, milestone: 'papal_blessing', op: 'skip' });
    expect(r.ok, r.text).toBe(true);
    expect(m.achievedOn).toBeDefined();
    expect(m.skipped).toBe(true);
    expect(a.progress).toBeGreaterThan(progress);
    expect(h.state.states.SAR.prestige).toBeCloseTo(Math.max(0, prestige - 10), 5);
    // the final milestone (also naming the Pope) cannot be skipped, but can be rewritten
    expect(h.act({ type: 'ambition.milestone', ambition: a.id, milestone: 'upper_italy', op: 'skip' }).ok).toBe(false);
    const rw = h.act({ type: 'ambition.milestone', ambition: a.id, milestone: 'upper_italy', op: 'rewrite' });
    expect(rw.ok, rw.text).toBe(true);
    expect(JSON.stringify(a.milestones.find((x) => x.id === 'upper_italy')!.condition)).not.toContain('"PAP"');
  });
});

describe('ui-1 / evt-9: switching the ambition', () => {
  it('after switching, only one is active, and it is the new one; the screen follows it', () => {
    const h = new GameHost();
    h.newGame({ seed: 'switch', playerState: 'SAR', settings: OFF });
    const defs = loadContent().ambitions.filter((a) => a.state === 'SAR');
    const a1 = ambitionFromDef(defs[0], 'SAR');
    const a2 = ambitionFromDef(defs[1], 'SAR');
    h.act({ type: 'ambition.set', ambition: a1 });
    h.act({ type: 'ambition.set', ambition: a2 });
    const act = h.state.ambitions.player.filter((x) => x.status === 'active');
    expect(act.map((x) => x.id)).toEqual([a2.id]);
    expect(h.state.ambitions.player.find((x) => x.id === a1.id)!.status).toBe('abandoned');
    expect(ambitionView(h.state).find((x) => x.status === 'active')!.id).toBe(a2.id);
    expect(h.state.chronicle.some((c) => c.text.includes('abandona a ambição') && c.text.includes(a1.title))).toBe(true);
  });
});

/** GBR at war with Portugal, a peace congress on it with GBR seated */
function warCongress(seed: string) {
  const h = new GameHost();
  h.newGame({ seed, playerState: 'GBR', settings: OFF });
  h.state.wars = {};
  const ctx = new Ctx(h.state);
  const w = declareWar(ctx, 'GBR', 'POR', { kind: 'humiliate' } as never)!;
  const r = h.act({ type: 'congress.request', warId: w.id });
  expect(r.ok, r.text).toBe(true);
  const c = h.state.diplomacy.congresses.find((x) => x.warId === w.id && x.status === 'open')!;
  return { h, w, c };
}

describe('con-1 / con-2 / con-3: the readable congress', () => {
  it('the forecast (from round 1, the author voting) matches the result when nobody changes their vote', () => {
    for (const seed of ['fc-1', 'fc-2', 'fc-3', 'fc-4', 'fc-5']) {
      const { h, c } = warCongress(seed);
      const v = congressesView(h.state).find((x) => x.id === c.id)!;
      expect(v.proposals.every((p) => p.forecast !== undefined)).toBe(true);
      expect(v.proposals.every((p) => p.ifPass.gains.length + p.ifPass.losses.length > 0)).toBe(true);
      expect(v.ifNone?.title).toBe('Se nenhuma passar');
      // the last round (past the opening month): what the forecast says is what the tally does
      stepInPlace(h.state);
      c.round = c.rounds;
      const f = forecastCongress(new Ctx(h.state), c);
      const winner = f.winner ? c.proposals.find((p) => p.id === f.winner)!.description : undefined;
      // nobody is asked to change their vote: the AI casts the votes the forecast predicted
      stepInPlace(h.state);
      const done = h.state.diplomacy.congresses.find((x) => x.id === c.id)!;
      if (winner) {
        // spec 0.18.3 cgr-5: the adopted decision either applies (everyone it binds voted for it) or waits for consent
        expect(['succeeded', 'awaiting'], seed).toContain(done.status);
        expect(h.state.chronicle.some((e) => e.text.includes(winner))).toBe(true);
      } else expect(done.status, seed).toBe('failed');
    }
  });

  it('a great power close to the subject that votes no is marked as a veto in the forecast', () => {
    const { h, c } = warCongress('veto');
    c.subject = 'POR';
    const gp = c.members.find((m) => m !== 'GBR' && m !== 'POR' && h.state.states[m].tier === 'great_power')!;
    const ctx = new Ctx(h.state);
    ctx.addRelation(gp, 'POR', 200);
    const p = c.proposals[0];
    p.votes[gp] = 'no';
    (c.pledged ??= {})[`${gp}/${p.id}`] = gp;
    const v = congressesView(h.state).find((x) => x.id === c.id)!;
    expect(v.members.find((m) => m.id === gp)!.vetoes).toBeGreaterThan(60);
    const fp = v.proposals.find((x) => x.id === p.id)!;
    expect(fp.forecast!.vetoBy.map((x) => x.id)).toContain(gp);
    expect(fp.forecast!.passes).toBe(false);
  });

  it('a delegation marked "aceitaria" accepts; one marked "recusaria" cannot be clicked and would refuse', () => {
    let accepted = 0;
    let refused = 0;
    for (const seed of ['lb-1', 'lb-2', 'lb-3', 'lb-4']) {
      const { h, c } = warCongress(seed);
      h.state.states.GBR.treasury = 10_000;
      stepInPlace(h.state); // round 1 votes cast
      const v = congressesView(h.state).find((x) => x.id === c.id)!;
      for (const p of v.proposals) {
        for (const d of p.votes) {
          if (!d.offers) continue;
          if (d.offers.subsidy.accepts && accepted < 3) {
            const r = lobbyVote(new Ctx(h.state), c.id, p.id, d.id, 'subsidy', d.side);
            expect(r.ok, `${d.state}: ${r.text}`).toBe(true);
            accepted++;
          } else if (!d.offers.favor.accepts && refused < 3) {
            const r = lobbyVote(new Ctx(h.state), c.id, p.id, d.id, 'favor', d.side);
            expect(r.ok, `${d.state}: ${r.text}`).toBe(false);
            refused++;
          }
        }
      }
    }
    expect(accepted).toBeGreaterThan(0);
    expect(refused).toBeGreaterThan(0);
  });

  it('the player tables an engine template; it enters the table and wins with a majority', () => {
    const { h, c, w } = warCongress('tmpl');
    w.warScore = 40;
    const v = congressesView(h.state).find((x) => x.id === c.id)!;
    expect(v.templates.map((t) => t.id)).toEqual(expect.arrayContaining(['white_peace', 'terms', 'declaration']));
    expect(v.templates.find((t) => t.id === 'white_peace')!.blocked).toBe('Já está na mesa.');
    expect(v.templates.find((t) => t.id === 'declaration')!.blocked).toBeDefined();
    const t = v.templates.find((x) => x.id === 'terms')!;
    expect(t.blocked).toBeUndefined();
    // free-form effects are refused; the template goes through
    expect(h.act({ type: 'congress.propose', congressId: c.id, proposal: { description: 'Tudo para mim', effects: [['state.treasury', 999]] } }).ok).toBe(false);
    const r = h.act({ type: 'congress.template', congressId: c.id, template: 'terms' });
    expect(r.ok, r.text).toBe(true);
    const mine = c.proposals.find((p) => p.by === 'GBR' && p.description === t.description)!;
    expect(mine).toBeDefined();
    expect(mine.votes.GBR).toBe('yes');
    expect(h.act({ type: 'congress.template', congressId: c.id, template: 'terms' }).ok).toBe(false);
    // a majority pledged to it
    for (const m of c.members) {
      if (m === 'GBR' || m === 'POR') continue;
      for (const p of c.proposals) p.votes[m] = p === mine ? 'yes' : 'abstain';
      (c.pledged ??= {})[`${m}/${mine.id}`] = 'GBR';
    }
    const fv = congressesView(h.state).find((x) => x.id === c.id)!.proposals.find((p) => p.id === mine.id)!;
    expect(fv.forecast!.passes).toBe(true);
    for (let i = 0; i < 6 && c.status === 'open'; i++) stepInPlace(h.state);
    // spec 0.6.2: imposed terms wait for the beaten leader's answer; it accepts
    if (c.status === 'awaiting') acceptRuling(new Ctx(h.state), c);
    expect(c.status).toBe('succeeded');
    expect(h.state.chronicle.some((e) => e.text.includes(`chega a um acordo: ${mine.description}`))).toBe(true);
    expect(h.state.wars[w.id]).toBeUndefined();
  });
});
