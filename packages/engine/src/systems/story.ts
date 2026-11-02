// Spec 0.15.0 cro-4/cro-5/cro-7/cro-8: the engine side of the Crônica. A proposal is tested on a copy of the world
// (which items the engine takes, the numbers before → after of every state it touches) and priced: whoever gains pays —
// conquest's infamy and the loser's revanchism for land, the cold of the powers with a stake in the continent, a
// coalition past a share of its own size, and lost stability or legitimacy for windfalls and decrees. The price comes
// from the result alone, never from the request or the model, and is applied by the engine with the proposal.
// Snapshots and recaps tell a session what changed since; suggestions open a new one. All pure but `applyPrice`.
import { rivalsOf } from './rivals';
import type { GameState, StateId } from '@mp/shared';
import { formatDatePt, sortedIds } from '@mp/shared';
import { Ctx } from '../ctx';
import { applyEditorOp } from './editor';
import { applyEffects } from '../rules/effects';
import { previewIntervention, type InterventionBundle } from './intervention';
import { provinceInfamy, termCost } from './war';
import { interestsOf, regionOf } from './regions';
import { addGrievance } from './grievance';
import { grantCb, provincePrice } from './diplomacy';
import { CONTINENT_PT, type Continent } from '@mp/shared';

const r1 = (n: number) => Math.round(n * 10) / 10;

// ------------------------------------------------------------------ indicators
export interface StoryIndicators {
  provinces: number;
  population: number;
  treasury: number;
  army: number;
  ships: number;
  prestige: number;
  infamy: number;
  stability: number;
  legitimacy: number;
  tech: number;
}
export const INDICATOR_PT: Record<keyof StoryIndicators, string> = {
  provinces: 'Províncias',
  population: 'População (mil)',
  treasury: 'Tesouro',
  army: 'Exército (mil)',
  ships: 'Navios',
  prestige: 'Prestígio',
  infamy: 'Infâmia',
  stability: 'Estabilidade',
  legitimacy: 'Legitimidade',
  tech: 'Tecnologia',
};
const KEYS = Object.keys(INDICATOR_PT) as (keyof StoryIndicators)[];

export function indicatorsOf(ctx: Ctx, id: StateId): StoryIndicators | null {
  const st = ctx.s.states[id];
  if (!st || st.dead) return null;
  return {
    provinces: ctx.provincesOf(id).length,
    population: Math.round(ctx.population(id)),
    treasury: Math.round(st.treasury),
    army: Math.round(st.army.size),
    ships: st.navy.ships,
    prestige: Math.round(st.prestige),
    infamy: r1(st.infamy),
    stability: Math.round(st.stability),
    legitimacy: Math.round(st.legitimacy),
    tech: st.tech.industry + st.tech.military + st.tech.naval + st.tech.admin,
  };
}

export interface StateDiff {
  id: StateId;
  name: string;
  rows: { key: keyof StoryIndicators; label: string; before: number; after: number }[];
  /** gone from the map */
  gone?: boolean;
}
function diffOf(id: StateId, name: string, a: StoryIndicators | null, b: StoryIndicators | null): StateDiff | null {
  if (!a && !b) return null;
  if (a && !b) return { id, name, rows: [], gone: true };
  const rows = KEYS.filter((k) => (a?.[k] ?? 0) !== b![k]).map((k) => ({ key: k, label: INDICATOR_PT[k], before: a?.[k] ?? 0, after: b![k] }));
  return rows.length ? { id, name, rows } : null;
}

// ------------------------------------------------------------------ price
export type PriceItem = { text: string; flags: StateId[] } & (
  | { kind: 'infamy'; state: StateId; value: number }
  | { kind: 'grievance'; from: StateId; to: StateId; value: number }
  | { kind: 'relations'; a: StateId; b: StateId; value: number }
  | { kind: 'cb'; by: StateId; against: StateId }
  | { kind: 'stability'; state: StateId; value: number }
  | { kind: 'legitimacy'; state: StateId; value: number }
);

const REGIME_OPS = new Set(['government', 'ideology', 'law', 'reform', 'set_ruler', 'state_religion']);
const REGIME_EFFECTS = new Set(['state.government', 'state.law', 'state.reform', 'state.rulingIdeology', 'state.religion', 'state.setRuler']);

/** cro-5: the price of going from `before` to `after` — who gained, and what that costs them */
export function priceOf(before: Ctx, after: Ctx, b: InterventionBundle): PriceItem[] {
  const P = before.bal.story;
  const out: PriceItem[] = [];
  const name = (id: StateId) => before.stateName(id);
  // land: who gained which province from whom
  const gained = new Map<StateId, { pid: string; from: StateId }[]>();
  for (const pid of sortedIds(before.s.provinces)) {
    const o0 = before.s.provinces[pid].owner;
    const o1 = after.s.provinces[pid]?.owner;
    if (!o1 || o1 === o0) continue;
    if (!gained.has(o1)) gained.set(o1, []);
    gained.get(o1)!.push({ pid, from: o0 });
  }
  const gps = before.s.diplomacy.concert.members.filter((g) => before.exists(g));
  // a purchase is not a conquest: what the gainer pays the loser (op payment) against the land's price
  // (provincePrice, as in a negotiated cession) takes that share off the infamy and the revanchism
  const paidShare = (g: StateId, from: StateId, list: { pid: string; from: StateId }[]) => {
    const paid = (b.ops ?? []).reduce((t, op) => t + (op.op === 'payment' && op.from === g && op.to === from ? Math.max(0, op.amount) : 0), 0);
    if (paid <= 0) return 0;
    const fair = list.filter((x) => x.from === from).reduce((t, x) => t + provincePrice(before, x.pid), 0);
    return fair > 0 ? Math.min(1, paid / fair) : 1;
  };
  for (const [g, list] of [...gained.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    if (!after.exists(g)) continue;
    let infamy = 0;
    const lost = new Map<StateId, number>();
    const continents = new Set<string>();
    const share = new Map<StateId, number>();
    for (const { pid, from } of list) {
      const p = before.s.provinces[pid];
      if (!share.has(from)) share.set(from, paidShare(g, from, list));
      const unpaid = 1 - share.get(from)!;
      continents.add(regionOf(before, pid));
      infamy += unpaid * provinceInfamy(before, p, g, before.s.states[from]?.primaryCulture, !interestsOf(before, g).has(regionOf(before, pid)));
      if (before.exists(from) && from !== g) lost.set(from, (lost.get(from) ?? 0) + unpaid * termCost(before, { kind: 'province', province: pid, to: g } as never));
    }
    if (infamy <= 0 && [...lost.values()].every((v) => v <= 0)) continue;
    infamy = r1(infamy * P.priceInfamyMult);
    if (infamy > 0) out.push({ kind: 'infamy', state: g, value: infamy, text: `Infâmia de ${name(g)} +${String(infamy).replace('.', ',')}`, flags: [g] });
    for (const [from, cost] of [...lost.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
      const v = Math.round(cost * before.bal.grievance.peacePerCost * P.priceGrievance);
      if (v > 0 && after.exists(from)) out.push({ kind: 'grievance', from, to: g, value: v, text: `${name(from)}: revanchismo contra ${name(g)} +${v}`, flags: [from, g] });
    }
    // the powers with a stake in the continent
    const watchers = gps.filter((x) => x !== g && !lost.has(x) && [...continents].some((c) => interestsOf(before, x).has(c)) && !before.allies(x).includes(g));
    for (const x of watchers) out.push({ kind: 'relations', a: x, b: g, value: -P.priceRelations, text: `${name(x)} esfria com ${name(g)} (−${P.priceRelations})`, flags: [x, g] });
    // a coalition past a share of its own size, or with the infamy over the line
    const size = Math.max(1, before.population(g));
    const popGained = list.reduce((t, x) => t + before.s.provinces[x.pid].population, 0);
    const infamyAfter = (before.s.states[g]?.infamy ?? 0) + infamy;
    if (watchers.length && (popGained / size > P.coalitionShare || infamyAfter >= before.bal.war.balanceInfamy)) {
      const where = [...continents].map((c) => CONTINENT_PT[c as Continent] ?? c).join(', ');
      for (const x of watchers) out.push({ kind: 'cb', by: x, against: g, text: `Coalizão: ${name(x)} ganha motivo de guerra contra ${name(g)} (${where})`, flags: [x, g] });
    }
  }
  // windfalls: treasury, army, fleet, prestige, technology out of nowhere
  for (const id of before.liveStates()) {
    const a = indicatorsOf(before, id);
    const z = indicatorsOf(after, id);
    if (!a || !z) continue;
    const st = before.s.states[id];
    // money paid by another state (op payment) is a price, not a fortune from nowhere
    const received = (b.ops ?? []).reduce((t, op) => t + (op.op === 'payment' && op.to === id ? Math.max(0, op.amount) : 0), 0);
    const g =
      Math.max(0, z.treasury - a.treasury - received) / Math.max(1, Math.abs(st.income) * 12) +
      Math.max(0, z.army - a.army) / Math.max(1, a.army) +
      Math.max(0, z.ships - a.ships) / Math.max(5, a.ships) +
      Math.max(0, z.prestige - a.prestige) / 50 +
      Math.max(0, z.tech - a.tech) / 4;
    if (g > 0.1) {
      const v = Math.min(P.stabilityMax, P.priceStability * Math.ceil(g / P.stabilityStep));
      out.push({ kind: 'stability', state: id, value: -v, text: `Estabilidade de ${name(id)} −${v}: a fortuna caída do céu desorganiza a corte`, flags: [id] });
    }
  }
  // a regime or the laws changed by decree
  const touched = new Set<StateId>();
  for (const op of b.ops ?? []) if (REGIME_OPS.has(op.op) && typeof (op as { state?: string }).state === 'string') touched.add((op as { state: string }).state);
  for (const e of b.effects ?? []) {
    const x = Array.isArray(e) && e[0] === 'as' ? [e[2], e[1]] : [e, null];
    const eff = x[0] as unknown[];
    if (Array.isArray(eff) && REGIME_EFFECTS.has(String(eff[0]))) touched.add((x[1] as string) ?? before.player);
  }
  for (const id of sortedIds(Object.fromEntries([...touched].map((t) => [t, 1])))) if (after.exists(id)) out.push({ kind: 'legitimacy', state: id, value: -P.priceLegitimacy, text: `Legitimidade de ${name(id)} −${P.priceLegitimacy}: mudou por decreto`, flags: [id] });
  return out;
}

/** cro-5: the engine applies the price with the proposal (the player cannot leave it out) */
export function applyPrice(ctx: Ctx, items: PriceItem[]): void {
  const P = ctx.bal.story;
  for (const it of items) {
    switch (it.kind) {
      case 'infamy':
        if (ctx.exists(it.state)) ctx.s.states[it.state].infamy = Math.min(100, ctx.s.states[it.state].infamy + it.value);
        break;
      case 'grievance':
        if (ctx.exists(it.from) && ctx.exists(it.to)) addGrievance(ctx, it.from, it.to, it.value, `Crônica de ${ctx.date.year}`, P.priceGrievanceMonths);
        break;
      case 'relations':
        if (ctx.exists(it.a) && ctx.exists(it.b)) ctx.addRelation(it.a, it.b, it.value);
        break;
      case 'cb':
        if (ctx.exists(it.by) && ctx.exists(it.against)) grantCb(ctx, it.by, it.against, 'humiliation', P.coalitionCbMonths);
        break;
      case 'stability':
        if (ctx.exists(it.state)) ctx.s.states[it.state].stability = Math.max(-100, ctx.s.states[it.state].stability + it.value);
        break;
      case 'legitimacy':
        if (ctx.exists(it.state)) ctx.s.states[it.state].legitimacy = Math.max(0, ctx.s.states[it.state].legitimacy + it.value);
        break;
    }
  }
  if (items.length) ctx.chronicle('news', [...new Set(items.flatMap((x) => x.flags))].filter((x) => ctx.s.states[x]).slice(0, 6), `O preço: ${items.map((x) => x.text).join('; ')}.`, { price: items.length }, 1);
}

// ------------------------------------------------------------------ test
export interface ProposalTest {
  ok: boolean;
  items: { index: number; kind: 'op' | 'effect' | 'harsher' | 'consequence'; label: string; invalid?: string }[];
  diffs: StateDiff[];
  price: PriceItem[];
}

/** cro-4: what the engine takes of a proposal, the numbers it moves, and its price — on a copy, nothing applied */
export function testProposal(s: GameState, b: InterventionBundle): ProposalTest {
  const pv = previewIntervention(s, b);
  const items: ProposalTest['items'] = [
    ...pv.ops.map((x) => ({ index: x.index, kind: 'op' as const, label: x.label, ...(x.invalid ? { invalid: x.invalid } : {}) })),
    ...pv.effects.map((x) => ({ index: x.index, kind: 'effect' as const, label: x.label, ...(x.invalid ? { invalid: x.invalid } : {}) })),
    ...pv.harsher.map((x) => ({ index: x.index, kind: 'harsher' as const, label: x.label, ...(x.invalid ? { invalid: x.invalid } : {}) })),
    ...pv.consequences.map((x) => ({ index: x.index, kind: 'consequence' as const, label: x.label, ...(x.invalid ? { invalid: x.invalid } : {}) })),
  ];
  const okOps = (b.ops ?? []).filter((_, i) => !pv.ops[i]?.invalid);
  const okEffects = (b.effects ?? []).filter((_, i) => !pv.effects[i]?.invalid);
  const okHarsher = (b.harsher ?? []).filter((_, i) => !pv.harsher[i]?.invalid);
  const kept: InterventionBundle = { ...b, ops: okOps, effects: okEffects, harsher: okHarsher };
  const before = new Ctx(s);
  const after = new Ctx(structuredClone(s));
  applyBundle(after, kept);
  const diffs: StateDiff[] = [];
  const touched = new Set<StateId>();
  for (const id of sortedIds(s.states)) {
    const d = diffOf(id, before.stateName(id), indicatorsOf(before, id), indicatorsOf(after, id));
    if (d) (diffs.push(d), touched.add(id));
  }
  return { ok: !items.some((x) => x.invalid), items, diffs, price: priceOf(before, after, kept) };
}

/** the ops and effects of a bundle, on `ctx` (no checks: the preview already took the invalid ones out) */
export function applyBundle(ctx: Ctx, b: InterventionBundle): void {
  const player = ctx.player;
  for (const op of b.mode === 'decree' ? b.ops ?? [] : []) {
    try {
      applyEditorOp(ctx, op);
    } catch {
      /* a refused op changes nothing */
    }
    ctx.invalidate();
  }
  const effects = [...(b.mode === 'nudge' ? b.effects ?? [] : []), ...(b.harsher ?? [])];
  if (effects.length) {
    try {
      applyEffects(effects, ctx, player, { $THIS: player, $PLAYER: player }, { source: 'editor', label: 'Crônica' });
    } catch {
      /* the preview refuses what would throw */
    }
    ctx.invalidate();
  }
}

// ------------------------------------------------------------------ snapshot and recap (cro-7)
export interface StorySnapshot {
  turn: number;
  date: string;
  states: Record<StateId, StoryIndicators>;
  relations: Record<string, number>;
}
export function storySnapshot(s: GameState, ids: StateId[]): StorySnapshot {
  const ctx = new Ctx(s);
  const live = [...new Set(ids)].filter((x) => ctx.exists(x)).sort();
  const states: Record<StateId, StoryIndicators> = {};
  for (const id of live) states[id] = indicatorsOf(ctx, id)!;
  const relations: Record<string, number> = {};
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) relations[`${live[i]}|${live[j]}`] = Math.round(ctx.relation(live[i], live[j]));
  return { turn: s.meta.turn, date: formatDatePt(s.meta.date), states, relations };
}

export interface StoryRecap {
  since: string;
  months: number;
  changes: StateDiff[];
  relations: { a: StateId; b: StateId; aName: string; bName: string; before: number; after: number }[];
  programs: { id: string; title: string; done: number; months: number; paused?: string }[];
}
export function storyRecap(s: GameState, snap: StorySnapshot, programIds: string[] = []): StoryRecap {
  const ctx = new Ctx(s);
  const changes: StateDiff[] = [];
  for (const id of sortedIds(snap.states)) {
    const d = diffOf(id, ctx.stateName(id), snap.states[id], indicatorsOf(ctx, id));
    if (d) changes.push(d);
  }
  const relations: StoryRecap['relations'] = [];
  for (const k of sortedIds(snap.relations)) {
    const [a, b] = k.split('|');
    if (!ctx.exists(a) || !ctx.exists(b)) continue;
    const now = Math.round(ctx.relation(a, b));
    if (Math.abs(now - snap.relations[k]) >= 3) relations.push({ a, b, aName: ctx.stateName(a), bName: ctx.stateName(b), before: snap.relations[k], after: now });
  }
  const mine = s.states[s.meta.playerState]?.programs ?? [];
  const programs = mine.filter((p) => programIds.includes(p.id)).map((p) => ({ id: p.id, title: p.title, done: p.done, months: p.months, ...(p.paused ? { paused: p.paused } : {}) }));
  return { since: snap.date, months: s.meta.turn - snap.turn, changes, relations, programs };
}

// ------------------------------------------------------------------ suggestions (cro-8)
/** three requests from the moment of the game, for a new session (no AI) */
export function storySuggestions(s: GameState): string[] {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const out: string[] = [];
  const myWar = Object.values(s.wars).find((w) => w.attackers.includes(me) || w.defenders.includes(me));
  if (myWar) out.push(`Um armistício honroso na ${myWar.name.toLowerCase()}`);
  else {
    const big = Object.values(s.wars).sort((a, b) => b.attackers.length + b.defenders.length - (a.attackers.length + a.defenders.length) || (a.id < b.id ? -1 : 1))[0];
    if (big) out.push(`Como a ${big.name.toLowerCase()} pode virar?`);
  }
  const crisis = (s.diplomacy.plays ?? []).find((p) => p.status === 'open');
  if (crisis) out.push(`E se ${ctx.stateName(crisis.target)} cedesse a ${ctx.stateName(crisis.by)}?`);
  const rival = rivalsOf(ctx, me)[0];
  if (rival) out.push(`Um escândalo na corte de ${ctx.stateName(rival)}`);
  if ((s.states[me]?.stability ?? 0) < 30) {
    const worst = ctx.provincesOf(me).sort((a, b) => s.provinces[b].unrest - s.provinces[a].unrest || (a < b ? -1 : 1))[0];
    if (worst) out.push(`Acalmar ${ctx.provinceName(worst)} antes que exploda`);
  }
  const near = ctx.neighbors(me).filter((x) => ctx.exists(x) && s.states[x].tier !== 'insurgent').sort((a, b) => ctx.relation(me, b) - ctx.relation(me, a) || (a < b ? -1 : 1))[0];
  if (near) out.push(`Um casamento com a casa reinante de ${ctx.stateName(near)}`);
  out.push(`Um inventor que muda a indústria de ${ctx.stateName(me)}`);
  return out.slice(0, 3);
}
