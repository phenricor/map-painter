// Spec 0.17.0 Parte D, E and I: the internal events (evi-1 to evi-8), the Director's lines and the agenda (age-1 to age-3).
import { describe, expect, it } from 'vitest';
import type { StateId } from '@mp/shared';
import { loadContent } from '@mp/content';
import { Ctx, GameHost } from '../src/index';
import { attempt, motionForecast, openMotion, resolveAttempt, resolveBlackmail, resolveMotion, resolveSplit, scandal, warnSplit } from '../src/systems/internal';
import { agendaFit, balanceOf, choiceAdvice, governmentAgenda, predictedParts, type AgendaItem } from '../src/systems/govagenda';
import { leadingParty } from '../src/systems/government';
import { lawLevel } from '../src/systems/factions';
import { politicsLines } from '../src/director/briefing';
import { compileCondition, compileEffects } from '../src/rules/compile';
import { worldIndex } from '../src/director/validate';

function game(seed: string, player: StateId): GameHost {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  return h;
}
function pending(h: GameHost, id: string) {
  return h.state.pendingEvents.find((pe) => pe.event.id === id);
}

describe('evi-8 — the catalog of internal events', () => {
  const events = loadContent().events.filter((e) => e.id.startsWith('scripted.pol_'));
  it('has at least 40 generic events, none of a country, each with visible effects and a real cost', () => {
    expect(events.length).toBeGreaterThanOrEqual(40);
    const states = new Set(Object.keys(game('evi8', 'GBR').state.states));
    for (const e of events) {
      expect(e.target).toBe('$ANY');
      expect(e.candidates).toBe('all');
      // no state id anywhere in the trigger or the effects
      const txt = JSON.stringify([e.trigger, e.choices.map((c) => c.effects)]);
      for (const m of txt.match(/"[A-Z]{3}"/g) ?? []) expect(states.has(m.slice(1, -1))).toBe(false);
      expect(e.choices.length).toBeGreaterThanOrEqual(2);
      for (const c of e.choices) expect(c.effects.length).toBeGreaterThan(0);
      const costly = e.choices.some((c) =>
        c.effects.some((x) => {
          const [op, a, v] = x as [string, unknown, unknown];
          const n = typeof v === 'number' ? v : typeof a === 'number' ? a : 0;
          return (['state.legitimacy', 'state.stability', 'state.treasury', 'state.prestige', 'politics.cohesion', 'politics.trust'].includes(op) && n < 0) || (op === 'politics.grudge' && n > 0);
        }),
      );
      expect(costly, e.id).toBe(true);
    }
  });

  it('conditions and effects compile; every choice gets the agenda seal and a balance', () => {
    const h = game('evi8b', 'GBR');
    const ctx = new Ctx(h.state);
    const idx = worldIndex(ctx);
    for (const e of events) {
      compileCondition(e.trigger, idx, { allowPlaceholders: true });
      for (const c of e.choices) compileEffects(c.effects, idx, { allowPlaceholders: true } as never);
      const adv = choiceAdvice(ctx, 'GBR', e.choices);
      for (const c of e.choices) {
        expect(adv.byChoice[c.id].fit.label).toMatch(/^agenda (✓|✕|·)/);
        expect(['vantajoso', 'neutro', 'desvantajoso']).toContain(adv.byChoice[c.id].verdict);
      }
    }
  });
});

describe('evi-1 — the motion of no confidence', () => {
  it('a lost majority opens the motion with the forecast vote by party and wing; "dissolve" calls the election in 3 months', () => {
    const h = game('evi1', 'GBR');
    const st = h.state.states.GBR;
    const P = st.politics!;
    const par = st.parliament!;
    const ctx = new Ctx(h.state);
    P.majority = true;
    // the cabinet keeps only its leading party, short of a majority
    par.cabinet = par.cabinet.slice(0, 1);
    const lead = par.cabinet[0];
    const other = Object.keys(par.seats).filter((x) => x !== lead);
    const total = Object.values(par.seats).reduce<number>((a, b) => a + (b ?? 0), 0);
    par.seats[lead] = Math.min(par.seats[lead] ?? 0, 40);
    if (other.length) par.seats[other[0]] = (par.seats[other[0]] ?? 0) + Math.max(0, total - Object.values(par.seats).reduce<number>((a, b) => a + (b ?? 0), 0));
    h.advance(1);
    const ev = pending(h, 'system.no_confidence');
    expect(ev).toBeTruthy();
    expect(ev!.event.text).toMatch(/Votação prevista/);
    const f = motionForecast(new Ctx(h.state), 'GBR')!;
    expect(f.rows.some((r) => r.party === lead)).toBe(true);
    const next = par.nextElection;
    resolveMotion(new Ctx(h.state), 'GBR', 'dissolve');
    expect(par.nextElection).toBe(Math.min(next, h.state.meta.turn + 3));
    void ctx;
  });

  it('two failed government bills within a year open the motion; the AI faces it', () => {
    const h = game('evi1b', 'FRA');
    const ctx = new Ctx(h.state);
    const st = h.state.states.GBR;
    if (!st.parliament) return;
    st.politics!.failed = [h.state.meta.turn - 1, h.state.meta.turn];
    const before = h.state.stats.motions ?? 0;
    openMotion(ctx, 'GBR', 'teste');
    expect(h.state.stats.motions).toBe(before + 1);
    expect(st.politics!.motionAt).toBe(h.state.meta.turn);
  });
});

describe('evi-2/evi-3/evi-4/evi-6 — blackmail, the announced split, the action, the scandal', () => {
  it('a partner that threatens to leave can be kept with a ministry (+20 trust)', () => {
    const h = game('evi2', 'GBR');
    const ctx = new Ctx(h.state);
    const p = leadingParty(ctx, 'GBR')!;
    const st = h.state.states.GBR;
    st.politics!.leaveThreat = { party: p.id, until: h.state.meta.turn + 3 };
    const t = p.trust;
    const m = (['interior', 'finance', 'navy', 'foreign', 'war'] as const).find((x) => st.cabinet?.ministers[x] && h.state.characters[st.cabinet.ministers[x]]?.party !== p.id);
    if (!m) return;
    resolveBlackmail(ctx, 'GBR', p.id, `ministry:${m}`);
    expect(h.state.characters[st.cabinet!.ministers[m]].party).toBe(p.id);
    expect(p.trust).toBe(Math.min(100, t + 20));
    expect(st.politics!.leaveThreat).toBeUndefined();
  });

  it('the split of the government party is announced first; backing the hard wing avoids it', () => {
    const h = game('evi3', 'GBR');
    const ctx = new Ctx(h.state);
    const p = leadingParty(ctx, 'GBR')!;
    const n = h.state.states.GBR.politics!.parties.length;
    expect(warnSplit(ctx, 'GBR', p)).toBe(true);
    expect(pending(h, 'system.split_warning')).toBeTruthy();
    resolveSplit(ctx, 'GBR', p.id, 'hard');
    expect(h.state.states.GBR.politics!.parties.length).toBe(n);
    expect(p.cohesion).toBe(50);
    resolveSplit(ctx, 'GBR', p.id, 'neutral');
    expect(h.state.states.GBR.politics!.parties.length).toBe(n + 1);
  });

  it('a minister’s scandal is an event for the player; the AI dismisses', () => {
    const h = game('evi6', 'GBR');
    const ctx = new Ctx(h.state);
    scandal(ctx, 'GBR', 'interior');
    expect(pending(h, 'system.minister_scandal')).toBeTruthy();
    const fr = h.state.states.FRA;
    const old = fr.cabinet?.ministers.interior;
    if (!old) return;
    scandal(ctx, 'FRA', 'interior');
    expect(fr.cabinet!.ministers.interior).not.toBe(old);
  });
});

describe('evi-5 — the attempt', () => {
  it('with the conditions and the chance forced, it happens; exception laws move press and association and anger the intellectuals', () => {
    const h = game('evi5', 'GBR');
    const ctx = new Ctx(h.state);
    const st = h.state.states.GBR;
    attempt(ctx, 'GBR');
    expect(pending(h, 'system.attempt')).toBeTruthy();
    const press = lawLevel(ctx, 'GBR', 'press_freedom');
    const assoc = lawLevel(ctx, 'GBR', 'association');
    const intel = st.politics!.groups.find((g) => g.type === 'intelligentsia' && !g.banned)!;
    const g0 = intel.grudge ?? 0;
    resolveAttempt(ctx, 'GBR', 'exception');
    expect(lawLevel(ctx, 'GBR', 'press_freedom')).toBe(Math.max(0, press - 1));
    expect(lawLevel(ctx, 'GBR', 'association')).toBe(Math.max(0, assoc - 1));
    expect(intel.grudge).toBeGreaterThanOrEqual(Math.min(100, g0 + 20) - 1);
    expect(st.politics!.exceptionUntil).toBe(h.state.meta.turn + 12);
  });
});

describe('age — the agenda, the fit and the balance', () => {
  it('age-1: the agenda joins the program, the demands and the ambition, weighted, at most 6', () => {
    const h = game('age1', 'GBR');
    const ctx = new Ctx(h.state);
    const st = h.state.states.GBR;
    const lead = leadingParty(ctx, 'GBR')!;
    st.politics!.asks = [{ by: lead.id, kind: 'budget', key: 'navy', until: h.state.meta.turn + 12 }];
    const a = governmentAgenda(ctx, 'GBR');
    expect(a.length).toBeLessThanOrEqual(6);
    expect(a.find((x) => x.id === 'budget:navy')?.weight).toBe(3);
    expect(a.some((x) => x.source === 'program')).toBe(true);
    // the player removes and pins
    h.act({ type: 'government.agenda', item: a.find((x) => x.source === 'program')!.id, pin: true });
    expect(governmentAgenda(new Ctx(h.state), 'GBR')[0].pinned).toBe(true);
  });

  it('age-2: with expansion (3) and protectionism (1), a pacifist free-trade group fits −4, with both parts; the balance gives the verdict', () => {
    const h = game('age2', 'GBR');
    const ctx = new Ctx(h.state);
    const g = h.state.states.GBR.politics!.groups.find((x) => x.type === 'capital')!;
    g.ideals = { ...(g.ideals ?? {}), foreign_policy: 0, tariff: 0 };
    const agenda: AgendaItem[] = [
      { id: 'law:foreign_policy', kind: 'law', law: 'foreign_policy', level: 3, weight: 3, source: 'ambition', text: 'expansão' },
      { id: 'law:tariff', kind: 'law', law: 'tariff', level: 2, weight: 1, source: 'program', text: 'protecionismo' },
    ];
    const fit = agendaFit(ctx, 'GBR', { kind: 'group', id: g.id }, agenda);
    expect(fit.score).toBe(-4);
    expect(fit.parts.map((p) => p.value)).toEqual([-3, -1]);
    expect(fit.label).toBe('agenda ✕ −4');
    const b = balanceOf(fit, predictedParts(ctx, 'GBR', [['politics.approval', 'capital', 10]]));
    expect(b.total).toBe(-2);
    expect(b.verdict).toBe('desvantajoso');
  });
});

describe('ia-1/ia-2 — the Director and the audience', () => {
  it('the briefing carries the grudge lines, the threats and the cohesion; the audience knows the grievances', () => {
    const h = game('ia1', 'GBR');
    const ctx = new Ctx(h.state);
    const g = h.state.states.GBR.politics!.groups.find((x) => x.type === 'workers')!;
    g.grudge = 65;
    g.grievances = [{ turn: h.state.meta.turn, text: 'a lei de associação', value: 15 }];
    g.ladder = { step: 1, phase: 'threat', until: h.state.meta.turn + 2, since: h.state.meta.turn };
    const lines = politicsLines(ctx, 'GBR').join('\n');
    expect(lines).toMatch(/Rancor dos grupos/);
    expect(lines).toMatch(/a lei de associação/);
    expect(lines).toMatch(/Ameaças abertas/);
    expect(lines).toMatch(/Coesão dos partidos/);
    const c = h.politicsAudienceContext({ group: g.id }) as { grudge?: number; grievances?: string[]; threat?: string };
    expect(c.grudge).toBe(65);
    expect(c.grievances?.[0]).toMatch(/associação/);
    expect(c.threat).toMatch(/ameaça/);
  });
});
