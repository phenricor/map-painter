// Spec 0.8.0 views: the cabinet (gab-12), the minutes (gab-9), the law detail (lei-2) and the ambition's road (amb-5).
// Reads only.
import { factionLeader, favorCost, hegemonOf } from './systems/subgroups';
import type { Character, CouncilMinutes, DirectiveKind, GameState, LawId, Ministry, StateId } from '@mp/shared';
import { LAW_IDS, MINISTRIES } from '@mp/shared';
import { ageAt } from '@mp/shared';
import { Ctx } from './ctx';
import { appointBlocked, appointCost, AUTONOMY_PT, candidatesFor, CONVICTION_PT, convictionOf, MINISTRY_PT, MINISTRY_SKILL, MONTHLY_PORTFOLIOS, partyOf, PORTFOLIO_PT, portfolioMinistry, tradeOf } from './systems/cabinet';
import { directiveText, DIRECTIVE_PT, spendable } from './systems/council';
import { GROUP_TYPE_PT, lawLevel, lawLevelName, lawMax, lawMin, LAW_PT } from './systems/factions';
import { lawDetail } from './systems/laws';
import { evaluatePath, pathOf } from './systems/road';
import { llmEnabled } from './director/director';

const SKILL_PT = { admin: 'administração', diplo: 'política', mil: 'militar' } as const;

/** what the screen needs to draw a person and pick a portrait (the portrait is chosen in the web layer) */
export function personView(ctx: Ctx, c: Character) {
  return { id: c.id, name: c.name, age: ageAt(c.born, ctx.date), culture: c.culture, sex: c.sex ?? 'm', role: c.role, historical: c.historical, title: c.title, traits: c.traits, ideology: c.ideology };
}
export type PersonV = ReturnType<typeof personView>;

function partyV(ctx: Ctx, id: StateId, c: Character) {
  const pid = partyOf(ctx, id, c);
  const p = pid ? ctx.s.states[id].politics?.parties.find((x) => x.id === pid) : undefined;
  return p ? { id: p.id, name: p.name, short: p.short, color: p.color, inCabinet: (ctx.s.states[id].parliament?.cabinet ?? []).includes(p.id) } : undefined;
}

function convictionText(c: Character, m: Ministry): string {
  const base = CONVICTION_PT[convictionOf(c, m)];
  return m === 'finance' ? `${base}, ${tradeOf(c) === 'free' ? 'livre-cambista' : 'protecionista'}` : base;
}

export function minutesView(ctx: Ctx, id: StateId, m: CouncilMinutes) {
  return {
    id: m.id,
    date: { ...ctx.s.meta.date },
    turn: m.turn,
    monthsAgo: ctx.turn - m.turn,
    strategy: m.strategy,
    followed: m.followed,
    source: m.source,
    status: m.status,
    extraordinary: !!m.extraordinary,
    /** the treasury and the reserve at the meeting, for the why of what was deferred */
    budget: m.budget,
    /** spec 0.10.2: something asks the ruler to decide (a cut can be approved but does not ask) */
    needsDecision: m.status === 'open' && m.items.some((i) => (i.mode === 'ask' || i.mode === 'advise' || i.mode === 'dispute') && !i.decided),
    /** gab-13: the word of each minister with no item */
    positions: (m.positions ?? []).map((p) => {
      const c = ctx.s.characters[p.minister];
      return { ministry: p.ministry, ministryLabel: MINISTRY_PT[p.ministry], minister: c ? personView(ctx, c) : undefined, text: p.text };
    }),
    items: m.items.map((i) => {
      const c = ctx.s.characters[i.minister];
      const against = i.against ? ctx.s.characters[i.against] : undefined;
      return {
        id: i.id,
        ministry: i.ministry,
        ministryLabel: MINISTRY_PT[i.ministry],
        portfolio: PORTFOLIO_PT[i.portfolio],
        minister: c ? personView(ctx, c) : undefined,
        against: against ? personView(ctx, against) : undefined,
        mode: i.mode,
        pick: i.pick,
        text: i.text,
        decided: i.decided,
        result: i.result,
        error: !!i.error,
        options: i.options.map((o) => ({ id: o.id, label: o.label, effects: o.effects, cost: o.cost, monthly: o.monthly, bill: o.bill, recommended: o.id === i.pick })),
      };
    }),
  };
}
export type MinutesV = ReturnType<typeof minutesView>;

/** gab-12: the Corte e Gabinete tab */
function groupsPolicy(ctx: Ctx, id: StateId) {
  const P = ctx.s.states[id].politics;
  if (!P) return [];
  return P.groups
    .filter((g) => !g.banned && (g.factions?.length ?? 0) >= 2)
    .map((g) => {
      const heg = hegemonOf(g);
      const fav = P.favor?.[g.id];
      return {
        id: g.id,
        name: g.name,
        favored: fav ? g.factions!.find((f) => f.id === fav)?.name : undefined,
        hegemon: heg?.name,
        shifting: g.factions!.some((f) => f !== heg && f.share > 0.45),
        factions: g.factions!.map((f) => ({
          id: f.id,
          name: f.name,
          share: Math.round(f.share * 100),
          trend: Math.round((f.trend ?? 0) * 100),
          hegemon: f === heg,
          leader: factionLeader(ctx, id, g, f).name,
          wants: (Object.entries(f.ideals ?? {}) as [LawId, number][]).filter(([law, v]) => Math.round(v) !== lawLevel(ctx, id, law)).slice(0, 2).map(([law, v]) => lawLevelName(law, Math.round(v))),
          cost: favorCost(ctx, id, f),
          favored: f.id === fav,
        })),
      };
    });
}

export function cabinetView(s: GameState, id: StateId) {
  const ctx = new Ctx(s);
  const st = s.states[id];
  const cab = st?.cabinet;
  if (!st || !cab) return null;
  const isPlayer = id === ctx.player;
  const ministers = MINISTRIES.map((m) => {
    const c = s.characters[cab.ministers[m]];
    const skill = MINISTRY_SKILL[m];
    const portfolios = (Object.keys(cab.portfolios) as (keyof typeof cab.portfolios)[]).filter((p) => portfolioMinistry(p) === m).map((p) => ({ id: p, label: PORTFOLIO_PT[p], autonomy: cab.portfolios[p], autonomyLabel: AUTONOMY_PT[cab.portfolios[p]], monthly: MONTHLY_PORTFOLIOS.includes(p) }));
    const record = cab.record.filter((r) => r.ministry === m && r.minister === cab.ministers[m]).slice(0, 8).map((r) => ({ text: r.text, error: !!r.error, monthsAgo: ctx.turn - r.turn }));
    const candidates = isPlayer
      ? candidatesFor(ctx, id, m, 3).map((x) => ({ person: personView(ctx, x), skill: x.competence[skill], party: partyV(ctx, id, x), conviction: convictionText(x, m), cost: appointCost(ctx, id, x), blocked: appointBlocked(ctx, id, m, x.id) ?? undefined }))
      : [];
    return {
      ministry: m,
      label: MINISTRY_PT[m],
      person: c ? personView(ctx, c) : undefined,
      skillName: SKILL_PT[skill],
      skill: c?.competence[skill] ?? 0,
      loyalty: Math.round((c?.loyalty ?? ctx.bal.cabinet.loyaltyStart) * 10) / 10,
      conviction: c ? convictionText(c, m) : '',
      party: c ? partyV(ctx, id, c) : undefined,
      portfolios,
      record,
      lastError: record.find((r) => r.error)?.text,
      candidates,
      // spec 0.17.0 sub-5: the Interior's policy for the subgroups, one row per group with two or more
      groups: m === 'interior' ? groupsPolicy(ctx, id) : undefined,
    };
  });
  const ruler = s.characters[st.ruler];
  const next = cab.nextCouncil - ctx.turn;
  const directiveKinds: { kind: DirectiveKind; label: string; needs?: 'state' | 'province' | 'movement' | 'law' }[] = [
    { kind: 'defeat', label: DIRECTIVE_PT.defeat, needs: 'state' },
    { kind: 'pacify', label: DIRECTIVE_PT.pacify, needs: 'province' },
    { kind: 'contain', label: DIRECTIVE_PT.contain, needs: 'movement' },
    { kind: 'balance_budget', label: DIRECTIVE_PT.balance_budget },
    { kind: 'no_tax_rise', label: DIRECTIVE_PT.no_tax_rise },
    { kind: 'expand_fleet', label: DIRECTIVE_PT.expand_fleet },
    { kind: 'industrialize', label: DIRECTIVE_PT.industrialize },
    { kind: 'reform', label: DIRECTIVE_PT.reform, needs: 'law' },
    { kind: 'free_trade', label: DIRECTIVE_PT.free_trade },
    { kind: 'protect_industry', label: DIRECTIVE_PT.protect_industry },
    { kind: 'avoid_war', label: DIRECTIVE_PT.avoid_war },
    { kind: 'never_yield', label: DIRECTIVE_PT.never_yield },
    { kind: 'open_markets', label: DIRECTIVE_PT.open_markets },
  ];
  const enemies = Object.values(s.wars)
    .flatMap((w) => (w.attackers.includes(id) ? w.defenders : w.defenders.includes(id) ? w.attackers : []))
    .concat(ctx.liveStates().filter((x) => x !== id && ctx.relation(id, x) < -30))
    .filter((x, i, a) => a.indexOf(x) === i && ctx.exists(x))
    .slice(0, 10);
  return {
    isPlayer,
    headOfState: ruler ? { person: personView(ctx, ruler), party: partyV(ctx, id, ruler), role: st.flags.regency_until !== undefined ? 'regente' : 'chefe de Estado' } : undefined,
    council: { monthsLeft: Math.max(0, next), every: s.settings.councilEvery ?? 3, mayBorrow: !!s.settings.cabinetMayBorrow, llm: llmEnabled(ctx), spendable: Math.round(spendable(ctx, id)) },
    directives: cab.directives.map((d) => ({ id: d.id, kind: d.kind, text: directiveText(ctx, d) })),
    directiveMenu: isPlayer
      ? {
          kinds: directiveKinds.filter((k) => !cab.directives.some((d) => d.kind === k.kind && !k.needs)),
          max: ctx.bal.cabinet.maxDirectives,
          states: enemies.map((x) => ({ id: x, name: ctx.stateName(x) })),
          provinces: ctx
            .provincesOf(id)
            .map((p) => s.provinces[p])
            .sort((a, b) => b.unrest - a.unrest || (a.id < b.id ? -1 : 1))
            .slice(0, 8)
            .map((p) => ({ id: p.id, name: p.name, unrest: Math.round(p.unrest) })),
          movements: st.movements.map((m) => s.movements[m]).filter((m) => m && !m.dead).map((m) => ({ id: m.id, name: m.name })),
          laws: LAW_IDS.map((l) => ({ id: l, name: LAW_PT[l], current: lawLevel(ctx, id, l), min: lawMin(l), levels: Array.from({ length: lawMax(l) - lawMin(l) + 1 }, (_, i) => lawLevelName(l, lawMin(l) + i)) })),
        }
      : undefined,
    ministers,
    minutes: cab.minutes ? minutesView(ctx, id, cab.minutes) : null,
  };
}
export type CabinetV = NonNullable<ReturnType<typeof cabinetView>>;

/** lei-2: every level of a law, for the player's state */
export function lawDetailView(s: GameState, law: LawId) {
  const ctx = new Ctx(s);
  const id = ctx.player;
  if (!s.states[id]) return null;
  const parties = Object.fromEntries((s.states[id].politics?.parties ?? []).map((p) => [p.id, { name: p.name, short: p.short, color: p.color }]));
  const levels = lawDetail(ctx, id, law).map((l) => ({ ...l, electorate: l.electorate?.map((e) => ({ ...e, label: GROUP_TYPE_PT[e.type] })) }));
  return { law, name: LAW_PT[law], levels, parties };
}

/** amb-5: the road to the player's active ambition */
export function ambitionPathView(s: GameState) {
  const ctx = new Ctx(s);
  const amb = s.ambitions.player.filter((a) => a.status === 'active').at(-1);
  if (!amb) return null;
  const path = pathOf(ctx, amb);
  return { title: amb.title, derived: !amb.path?.length, steps: evaluatePath(ctx, ctx.player, path) };
}
