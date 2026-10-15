// Peace with each enemy (spec 0.18.0 § 6): every belligerent has a will to fight; each side has a score against each
// enemy, in that enemy's own units (100 = all it has); what an enemy cedes is that score plus what its tired will adds;
// a peace is signed between two blocs (a state and its dependencies) and the rest of the war goes on.
import type { PeaceTerm, StateId, War } from '@mp/shared';
import { addMonths, sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { addTreaty } from './diplomacy';
import { moveOpinion } from './opinion';
import { nationCores, nationDef } from './nations';
import { blockadedShare } from './seas';
import { rebuildTheaters, resetTheaterMemo } from './theaters';
import { subregionName, subregionOf } from './regions';
import {
  applyPeaceTerms,
  capitulate,
  canHold,
  coalitionShare,
  concludePeace,
  describeTerms,
  desiredTerms,
  isGoalTerm,
  mobilize,
  resolveCessions,
  sideLeader,
  sideOf,
  termCost,
  termInvalid,
} from './war';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
type Side = 'att' | 'def';
const other = (s: Side): Side => (s === 'att' ? 'def' : 'att');
const members = (w: War, s: Side) => (s === 'att' ? w.attackers : w.defenders);

/** paz-6: a state and its dependencies fighting on the same side of this war */
export function blocIn(ctx: Ctx, w: War, x: StateId): StateId[] {
  const side = sideOf(w, x);
  if (!side) return [];
  const mates = members(w, side);
  return [x, ...(ctx.s.states[x]?.vassals ?? []).filter((v) => mates.includes(v) && ctx.exists(v))];
}
/** the head of a state's bloc in this war (its overlord when that one fights on the same side) */
export function blocHead(ctx: Ctx, w: War, x: StateId): StateId {
  const ov = ctx.s.states[x]?.overlord;
  const side = sideOf(w, x);
  return ov && side && members(w, side).includes(ov) ? ov : x;
}
/** the enemy blocs of a side: each enemy that is not a dependency of another enemy */
export function enemyHeads(ctx: Ctx, w: War, side: Side): StateId[] {
  const foes = members(w, other(side)).filter((x) => ctx.exists(x));
  return foes.filter((x) => blocHead(ctx, w, x) === x);
}

// ------------------------------------------------------------------ will to fight (paz-1)

/** the battles of the last 12 months: the turns a state lost one */
function recentDefeats(ctx: Ctx, w: War, x: StateId): number {
  const list = w.defeats?.[x] ?? [];
  return list.filter((t) => ctx.turn - t < 12).length;
}

function ownOccupied(ctx: Ctx, x: StateId): number {
  let tot = 0;
  let held = 0;
  for (const p of ctx.provincesOf(x)) {
    const P = ctx.s.provinces[p];
    tot += P.development;
    if (P.controller !== x) held += P.development;
  }
  return tot ? held / tot : 0;
}

/** paz-1: monthly, every belligerent's will to fight */
export function updateWill(ctx: Ctx, w: War): void {
  const will = (w.will ??= {});
  for (const k of Object.keys(w.defeats ?? {})) w.defeats![k] = w.defeats![k].filter((t) => ctx.turn - t < 12);
  for (const side of ['att', 'def'] as const) {
    for (const x of members(w, side)) {
      if (!ctx.exists(x)) continue;
      const winning = enemyHeads(ctx, w, side).some((e) => scoreAgainst(ctx, w, side, e) > 20);
      const cap = ctx.s.states[x]?.capital;
      const capLost = !!cap && ctx.s.provinces[cap]?.controller !== x;
      will[x] = Math.round(clamp(100 - (w.exhaustion[x] ?? 0) - 60 * ownOccupied(ctx, x) - (capLost ? 15 : 0) - 15 * blockadedShare(ctx, x) - 2 * recentDefeats(ctx, w, x) + (winning ? 10 : 0), 0, 100));
    }
  }
}
export function willOf(w: War, x: StateId): number {
  return w.will?.[x] ?? 100;
}
export function willWord(v: number): string {
  return v >= 65 ? 'firme' : v >= 40 ? 'vacilando' : v >= 20 ? 'cansado' : 'à beira do colapso';
}

// ------------------------------------------------------------------ score against one enemy (paz-2)

function devOf(ctx: Ctx, ids: StateId[], weighCapital: boolean): number {
  let d = 0;
  for (const x of ids) for (const p of ctx.provincesOf(x)) d += ctx.s.provinces[p].development * (weighCapital && ctx.s.provinces[p].capitalOf ? 3 : 1);
  return d;
}

/** paz-2: a side's score against an enemy bloc, in that bloc's units: what the side holds of it, minus what it holds of
 *  the side (measured on the same ruler), plus the battles against it and its ports blockaded */
export function scoreAgainst(ctx: Ctx, w: War, side: Side, x: StateId): number {
  const bloc = blocIn(ctx, w, x);
  const mine = new Set(members(w, side));
  const theirs = new Set(bloc);
  const total = Math.max(5, devOf(ctx, bloc, true));
  let held = 0;
  for (const b of bloc) for (const p of ctx.provincesOf(b)) if (mine.has(ctx.s.provinces[p].controller)) held += ctx.s.provinces[p].development * (ctx.s.provinces[p].capitalOf ? 3 : 1);
  let lost = 0;
  for (const m of mine) for (const p of ctx.provincesOf(m)) if (theirs.has(ctx.s.provinces[p].controller)) lost += ctx.s.provinces[p].development * (ctx.s.provinces[p].capitalOf ? 3 : 1);
  const battles = clamp(bloc.reduce((a, b) => a + recentDefeats(ctx, w, b), 0) - [...mine].reduce((a, m) => a + (bloc.some((b) => engagedWith(w, b, m)) ? recentDefeats(ctx, w, m) : 0), 0), -20, 20);
  const blockade = 10 * Math.max(...bloc.map((b) => blockadedShare(ctx, b)), 0);
  return Math.round(clamp((100 * (held - lost)) / total + battles + blockade, -100, 100));
}
/** did two states face each other this month (a theater or a sea zone)? */
function engagedWith(w: War, a: StateId, b: StateId): boolean {
  for (const t of w.theaters) {
    const ids = [...(t.last?.att ?? []), ...(t.last?.def ?? [])].map((c) => c.id);
    if (ids.includes(a) && ids.includes(b)) return true;
  }
  for (const z of w.seas ?? []) {
    const ids = z.squadrons.map((q) => q.id);
    if (ids.includes(a) && ids.includes(b)) return true;
  }
  return false;
}

/** paz-3: what an enemy bloc cedes to a side now (negative: what it wants to leave) */
export function cedes(ctx: Ctx, w: War, side: Side, x: StateId, shift = 0): number {
  const b = ctx.bal.peace;
  return Math.round(scoreAgainst(ctx, w, side, x) + Math.max(0, b.willPivot - willOf(w, x)) * b.willWeight + shift);
}

// ------------------------------------------------------------------ prices (paz-4)

/** what the side gives the enemy's bloc for one term, in the enemy's units */
export function priceOf(ctx: Ctx, w: War, side: Side, x: StateId, t: PeaceTerm): number {
  const b = ctx.bal.peace;
  const bloc = blocIn(ctx, w, x);
  const mine = new Set(members(w, side));
  const total = Math.max(5, devOf(ctx, bloc, false));
  const X = ctx.s.states[x];
  const goal = isGoalTerm(w, side, t) ? ctx.bal.warFlow.goalDiscount : 1;
  const provincePrice = (pid: string) => {
    const p = ctx.s.provinces[pid];
    if (!p) return 0;
    const heart = ctx.s.states[p.owner]?.primaryCulture === p.culture ? b.heartlandMult : 1;
    return (100 * p.development) / total * (mine.has(p.controller) ? 1 : b.unoccupiedMult) * (p.capitalOf ? 2 : 1) * heart;
  };
  let v: number;
  switch (t.kind) {
    case 'province':
      v = provincePrice(t.province);
      break;
    case 'indemnity':
      v = (100 * (t.years ?? 1)) / b.indemnityYears;
      break;
    case 'debt_transfer':
      v = 10;
      break;
    case 'humiliate':
      v = b.humiliate;
      break;
    case 'vassalize': {
      let held = 0;
      let all = 0;
      for (const p of ctx.provincesOf(x)) {
        all += ctx.s.provinces[p].development;
        if (mine.has(ctx.s.provinces[p].controller)) held += ctx.s.provinces[p].development;
      }
      v = b.vassalize + b.vassalizeUnoccupied * (all ? 1 - held / all : 1);
      break;
    }
    case 'reform':
      v = b.reform;
      break;
    case 'liberate':
      v = nationCores(ctx, t.nation).filter((p) => bloc.includes(ctx.s.provinces[p]?.owner)).reduce((a, p) => a + provincePrice(p), 0);
      break;
    case 'annex':
      v = ctx.provincesOf(t.state).reduce((a, p) => a + provincePrice(p), 0);
      break;
    case 'white_peace':
      v = 0;
      break;
    case 'limit_army':
    case 'limit_navy':
    case 'demilitarize':
    case 'reparations':
    case 'unequal':
      v = termCost(ctx, t) * sizeFactor(ctx, x);
      break;
    default:
      v = termCost(ctx, t);
  }
  void X;
  return Math.max(t.kind === 'white_peace' ? 0 : 1, Math.round(v * goal));
}
/** paz-4: the enemy's size against the great powers', for the treaty terms (0.5–1.5) */
function sizeFactor(ctx: Ctx, x: StateId): number {
  const gps = ctx.s.diplomacy.concert.members.filter((g) => ctx.exists(g));
  const avg = gps.length ? gps.reduce((a, g) => a + devOf(ctx, [g], false), 0) / gps.length : 100;
  return clamp(devOf(ctx, [x], false) / Math.max(1, avg), 0.5, 1.5);
}

/** what a term the proposer gives is worth to the enemy (paz-8 "Você cede") */
export function giveValue(ctx: Ctx, w: War, side: Side, x: StateId, t: PeaceTerm, me: StateId): number {
  if (t.kind === 'province') {
    const p = ctx.s.provinces[t.province];
    if (!p) return 0;
    const myBloc = blocIn(ctx, w, me);
    const total = Math.max(5, devOf(ctx, blocIn(ctx, w, x), false));
    const theirs = new Set(blocIn(ctx, w, x));
    return Math.max(1, Math.round(((100 * p.development) / total) * (theirs.has(p.controller) ? 1 : ctx.bal.peace.unoccupiedMult) * (p.capitalOf ? 2 : 1) * (myBloc.includes(p.owner) ? 1 : 0)));
  }
  if (t.kind === 'indemnity') {
    // money: the proposer's years of income, in the enemy's units
    const M = ctx.s.states[me];
    const X = ctx.s.states[x];
    const amount = Math.max(5, (M?.income ?? 0) * 12 * (t.years ?? 1));
    return Math.max(1, Math.round((100 * amount) / Math.max(5, (X?.income ?? 1) * 12 * ctx.bal.peace.indemnityYears)));
  }
  if (t.kind === 'humiliate') return ctx.bal.peace.humiliate;
  return 0;
}

// ------------------------------------------------------------------ allies' asks (paz-7)

export interface AllyAsk {
  ally: StateId;
  label: string;
  terms: PeaceTerm[];
  price: number;
}

/** paz-7: what each ally of the proposer's side asks from the enemy bloc: the region it occupies there, or its goal */
export function allyAsks(ctx: Ctx, w: War, me: StateId, x: StateId): AllyAsk[] {
  const side = sideOf(w, me);
  if (!side) return [];
  const mine = new Set(blocIn(ctx, w, me));
  const bloc = blocIn(ctx, w, x);
  const out: AllyAsk[] = [];
  for (const a of members(w, side)) {
    if (mine.has(a) || !ctx.exists(a) || blocHead(ctx, w, a) !== a) continue;
    const goal = w.goals.find((g) => g.by === a && bloc.includes(g.target));
    let provs: string[] = [];
    if (goal?.provinces?.length) provs = goal.provinces.filter((p) => bloc.includes(ctx.s.provinces[p]?.owner));
    if (!provs.length) {
      // the region it holds most of
      const byRegion = new Map<string, string[]>();
      for (const b of bloc) for (const p of ctx.provincesOf(b)) if (ctx.s.provinces[p].controller === a && canHold(ctx, p, a)) byRegion.set(subregionOf(ctx, p), [...(byRegion.get(subregionOf(ctx, p)) ?? []), p]);
      const best = [...byRegion.entries()].sort((m, n) => n[1].length - m[1].length || (m[0] < n[0] ? -1 : 1))[0];
      if (best) provs = best[1];
    }
    if (!provs.length) continue;
    const terms = provs.sort().map((p) => ({ kind: 'province', province: p, to: a }) as PeaceTerm);
    const region = subregionOf(ctx, provs[0]);
    const label = provs.length === 1 ? ctx.provinceName(provs[0]) : subregionName(ctx, region);
    out.push({ ally: a, label, terms, price: terms.reduce((n, t) => n + priceOf(ctx, w, side, x, t), 0) });
  }
  return out;
}

// ------------------------------------------------------------------ the proposal (paz-5..paz-9)

export interface EnemyPeaceResult {
  accept: boolean;
  reason: string;
  price: number;
  budget: number;
  /** the terms cannot be signed at all (not a matter of price) */
  invalid?: boolean;
}

/** paz-9: does enemy `x` sign with `me` on these terms (`terms` it cedes, `give` the proposer cedes, `asks` the allies
 *  whose asks are included)? A member that does not lead its side makes a separate peace with the enemy leader. */
export function evaluateEnemyPeace(ctx: Ctx, w: War, me: StateId, x: StateId, terms: PeaceTerm[], give: PeaceTerm[] = [], asks: StateId[] = [], shift = 0): EnemyPeaceResult {
  const side = sideOf(w, me);
  const no = (reason: string, price?: number, budget?: number): EnemyPeaceResult => ({ accept: false, reason, price: price ?? 0, budget: budget ?? 0, ...(price === undefined ? { invalid: true } : {}) });
  if (!side) return no('Você não está nesta guerra.');
  if (sideOf(w, x) !== other(side)) return no(`${ctx.stateName(x)} não está do outro lado.`);
  if (blocHead(ctx, w, x) !== x) return no(`${ctx.stateName(x)} segue ${ctx.stateName(blocHead(ctx, w, x))}: negocie com ele.`);
  const leader = sideLeader(w, side) === me;
  if (!leader && x !== sideLeader(w, other(side))) return no(`Só o líder do seu lado negocia com ${ctx.stateName(x)}; você só pode sair da guerra com ${ctx.stateName(sideLeader(w, other(side)))}.`);
  const bloc = blocIn(ctx, w, x);
  const myBloc = blocIn(ctx, w, me);
  const seen = new Set<string>();
  for (const t of terms) {
    const k = JSON.stringify(t);
    if (seen.has(k)) return no('Termo repetido.');
    seen.add(k);
    if (t.kind === 'province') {
      const p = ctx.s.provinces[t.province];
      if (!p || !bloc.includes(p.owner)) return no(`${ctx.provinceName(t.province)} não é de ${ctx.stateName(x)}.`);
      if (!leader && !myBloc.includes(p.controller)) return no('Numa paz separada, só a terra que você ocupa.');
    } else if (!leader && t.kind !== 'indemnity' && t.kind !== 'white_peace') return no('Numa paz separada só se pede terra ocupada por você e dinheiro.');
    else if (t.kind !== 'white_peace' && t.kind !== 'indemnity' && t.kind !== 'humiliate') {
      const bad = termInvalidFor(ctx, w, side, me, x, t);
      if (bad) return no(bad);
    }
  }
  for (const t of give) {
    if (t.kind === 'province' && !myBloc.includes(ctx.s.provinces[t.province]?.owner)) return no(`${ctx.provinceName(t.province)} não é sua.`);
    if (t.kind !== 'province' && t.kind !== 'indemnity' && t.kind !== 'humiliate') return no('Só se cede terra, dinheiro ou prestígio.');
  }
  const askTerms = leader ? allyAsks(ctx, w, me, x).filter((a) => asks.includes(a.ally)).flatMap((a) => a.terms) : [];
  const all = [...terms.filter((t) => t.kind !== 'white_peace'), ...askTerms];
  // no enclaves: every province must be held by whom it goes to (paz-8)
  const items = all.filter((t): t is Extract<PeaceTerm, { kind: 'province' }> => t.kind === 'province').map((t) => ({ pid: t.province, to: t.to || me }));
  const res = resolveCessions(ctx, items);
  const far = items.find((i) => !res.get(i.pid));
  if (far) return no(`${ctx.provinceName(far.pid)} ficaria isolada de ${ctx.stateName(far.to)}.`);
  const share = leader ? 1 : coalitionShare(ctx, w, me);
  const price = all.reduce((a, t) => a + priceOf(ctx, w, side, x, t), 0) - give.reduce((a, t) => a + giveValue(ctx, w, side, x, t, me), 0);
  const budget = Math.round(cedes(ctx, w, side, x, shift) * (price > 0 ? share : 1));
  const name = ctx.stateName(x);
  if (price <= budget) return { accept: true, reason: all.length || give.length ? `${name} aceita.` : `${name} aceita a paz branca.`, price, budget };
  return no(budget >= 0 ? `${name} recusa: você pede ${price}, ele cede até ${budget}.` : `${name} recusa: quer receber ${-budget}${price < 0 ? `, você dá ${-price}` : ''}.`, price, budget);
}

/** termInvalid on one enemy bloc (vassalage, reforms and treaties fall on it, not on the enemy leader) */
function termInvalidFor(ctx: Ctx, w: War, side: Side, me: StateId, x: StateId, t: PeaceTerm): string | null {
  const X = ctx.s.states[x];
  switch (t.kind) {
    case 'vassalize':
      return !X || X.tier === 'great_power' || X.overlord ? 'vassalagem só de quem não é grande potência nem vassalo' : null;
    case 'reform':
      return (X?.reforms[t.reform] ?? 0) >= 3 ? 'reforma já no máximo' : null;
    case 'liberate':
      return nationCores(ctx, t.nation).some((p) => blocIn(ctx, w, x).includes(ctx.s.provinces[p]?.owner)) ? (theaterOnCores(ctx, w, t.nation) ? null : `é preciso um teatro ou ocupação nas terras de ${nationDef(ctx, t.nation)?.name ?? t.nation}`) : `nação sem terras de ${ctx.stateName(x)}`;
    default: {
      // the old checks, with the enemy leader replaced by `x`
      const leaders = w.leaders.slice() as [StateId, StateId];
      w.leaders[side === 'att' ? 1 : 0] = x;
      const bad = termInvalid(ctx, w, side, me, t);
      w.leaders = leaders;
      return bad;
    }
  }
}
function theaterOnCores(ctx: Ctx, w: War, nation: string): boolean {
  const cores = new Set(nationCores(ctx, nation));
  return w.theaters.some((t) => [...t.attProvinces, ...t.defProvinces].some((p) => cores.has(p))) || [...cores].some((p) => sideOf(w, ctx.s.provinces[p]?.controller) !== sideOf(w, ctx.s.provinces[p]?.owner));
}

// ------------------------------------------------------------------ signing (paz-6)

/**
 * paz-6: `signer`'s side and the enemy bloc of `x` make peace. A side leader signs for its side (and its allies' asks
 * that it included): `x`'s bloc leaves the war. A member signs alone: its own bloc leaves. The war ends when a side is
 * left empty.
 */
export function concludePeaceWith(ctx: Ctx, w: War, signer: StateId, x: StateId, terms: PeaceTerm[], give: PeaceTerm[] = [], asks: StateId[] = []): string {
  const side = sideOf(w, signer)!;
  const leader = sideLeader(w, side) === signer;
  const theirBloc = blocIn(ctx, w, x);
  const myBloc = blocIn(ctx, w, signer);
  const winners = leader ? members(w, side).slice() : myBloc;
  const allAsks = leader ? allyAsks(ctx, w, signer, x) : [];
  const askTerms = allAsks.filter((a) => asks.includes(a.ally)).flatMap((a) => a.terms);
  const ask = [...terms.filter((t) => t.kind !== 'white_peace'), ...askTerms].map((t) => (t.kind === 'province' && !t.to ? { ...t, to: signer } : t));
  const annexed = ask.filter((t): t is Extract<PeaceTerm, { kind: 'annex' }> => t.kind === 'annex').map((t) => ctx.stateName(t.state));
  const got = ask.length ? applyPeaceTerms(ctx, w, ask, winners, theirBloc, signer, x) : { cost: 0, transferred: [] as string[], unjust: 0 };
  const lost = give.length ? applyPeaceTerms(ctx, w, give, theirBloc, myBloc, x, signer) : { cost: 0, transferred: [] as string[], unjust: 0 };
  // paz-7: an ally whose ask was left out remembers it
  for (const a of allAsks) if (!asks.includes(a.ally)) ctx.addRelation(a.ally, signer, -ctx.bal.peace.askDroppedRelation);
  const net = got.cost - lost.cost;
  if (net > 0) {
    ctx.s.states[signer].prestige += 3;
    for (const l of theirBloc) if (ctx.s.states[l]) (ctx.s.states[l].flags.lost_war = ctx.turn, (ctx.s.states[l].prestige = Math.max(0, ctx.s.states[l].prestige - 3)), moveOpinion(ctx, l, ctx.bal.opinion.defeat / 2, `derrota: ${w.name}`));
  } else if (net < 0) {
    ctx.s.states[x].prestige += 3;
    for (const l of myBloc) if (ctx.s.states[l]) (ctx.s.states[l].flags.lost_war = ctx.turn, (ctx.s.states[l].prestige = Math.max(0, ctx.s.states[l].prestige - 3)));
  }
  const leaving = leader ? theirBloc : myBloc;
  const staying = leader ? members(w, side).slice() : members(w, other(side)).slice();
  const parts = [...got.transferred, ...ask.filter((t) => t.kind === 'indemnity').map(() => 'indenização')];
  const text = annexed.length
    ? `${ctx.stateName(signer)} vence ${ctx.stateName(x)} na ${w.name.toLowerCase()} e anexa ${annexed.join(' e ')} por inteiro.`
    : leader
    ? `${ctx.stateName(signer)} e ${ctx.stateName(x)} fazem a paz na ${w.name.toLowerCase()}${parts.length ? `: ${ctx.stateName(x)} cede ${parts.join(', ')}` : lost.transferred.length ? `: ${ctx.stateName(signer)} cede ${lost.transferred.join(', ')}` : ''}.${members(w, other(side)).length > theirBloc.length ? ' O resto da guerra segue.' : ''}`
    : `${ctx.stateName(signer)} faz paz separada com ${ctx.stateName(x)}${parts.length ? ` e obtém ${parts.join(', ')}` : ''}; o resto da guerra segue.`;
  leaveWarBloc(ctx, w, leaving, staying);
  ctx.chronicle('war.peace', [signer, x], text, { war: w.id, terms: ask, give, enemy: x }, 3);
  if ([...leaving, ...staying].includes(ctx.player) || signer === ctx.player || x === ctx.player) {
    ctx.out.interrupts.push('Paz');
    ctx.s.director.pendingTriggers.push({ kind: 'peace', turn: ctx.turn, detail: net > 0 === (winners.includes(ctx.player)) ? 'won' : net === 0 ? 'white' : 'lost' });
  }
  // the war ends when a side is empty
  if (ctx.s.wars[w.id] && (!w.attackers.length || !w.defenders.length)) concludePeace(ctx, w, [{ kind: 'white_peace' }], 'none', { silent: true });
  return text;
}

/** a bloc leaves a war: control back between it and the rest, truces with those it fought, demobilization */
export function leaveWarBloc(ctx: Ctx, w: War, bloc: StateId[], foes: StateId[]): void {
  const set = new Set(bloc);
  const side = sideOf(w, bloc[0]);
  if (!side) return;
  const rest = new Set([...w.attackers, ...w.defenders].filter((x) => !set.has(x)));
  if (side === 'att') w.attackers = w.attackers.filter((m) => !set.has(m));
  else w.defenders = w.defenders.filter((m) => !set.has(m));
  ctx.warsChanged();
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    if ((set.has(p.owner) && rest.has(p.controller)) || (rest.has(p.owner) && set.has(p.controller))) {
      p.controller = p.owner;
      p.occupiedSince = undefined;
    }
  }
  const enemies = members(w, other(side));
  for (const b of bloc) {
    delete w.exhaustion[b];
    delete w.will?.[b];
    for (const e of enemies) if (ctx.exists(e) && ctx.exists(b) && (foes.includes(e) || engagedWith(w, b, e))) addTreaty(ctx, 'truce', [b, e], addMonths(ctx.date, ctx.bal.diplomacy.truceMonths));
    if (!ctx.warsOf(b).some((x) => x.id !== w.id)) mobilize(ctx, b, false);
    if (ctx.s.states[b]) delete ctx.s.states[b].flags.blockaded;
  }
  w.landings = w.landings?.filter((o) => !set.has(o.by) && !set.has(ctx.s.provinces[o.port]?.owner));
  if (!w.landings?.length) delete w.landings;
  // a new leader for a side that lost its own: the strongest left
  for (const sd of ['att', 'def'] as const) {
    const list = members(w, sd);
    const i = sd === 'att' ? 0 : 1;
    if (list.length && !list.includes(w.leaders[i])) {
      const next = [...list].sort((a, b) => (ctx.s.states[b]?.army.size ?? 0) - (ctx.s.states[a]?.army.size ?? 0) || (a < b ? -1 : 1))[0];
      // spec 0.19.1 lid-1: a dependent does not lead its overlord
      const ov = ctx.s.states[next]?.overlord;
      w.leaders[i] = ov && list.includes(ov) ? ov : next;
    }
  }
  ctx.invalidate();
  if (w.attackers.length && w.defenders.length) {
    rebuildTheaters(ctx, w);
    resetTheaterMemo(ctx);
  }
}

// ------------------------------------------------------------------ the AI (paz-10, paz-11)

/** monthly, after the fight: per-enemy peace by the AI leaders, the losers' offers to the player, the blocs with no
 *  contact, the tired members. Returns true if the war is over. */
export function peaceMonthly(ctx: Ctx, w: War): boolean {
  updateWill(ctx, w);
  const b = ctx.bal.peace;
  const months = ctx.turn - w.startTurn;
  // paz-11: no contact for noContactMonths — that bloc leaves with a white peace
  if (months >= b.noContactMonths) {
    for (const side of ['att', 'def'] as const) {
      for (const x of enemyHeads(ctx, w, other(side))) {
        if (!ctx.s.wars[w.id]) return true;
        const bloc = blocIn(ctx, w, x);
        const last = Math.max(w.startTurn, ...bloc.map((y) => w.contact?.[y] ?? w.startTurn));
        if (ctx.turn - last < b.noContactMonths) continue;
        // land held by one side of the other is contact too (a country overrun has no line left)
        if (occupiedBetween(ctx, w, bloc)) continue;
        const theirSide = members(w, side);
        const isLeader = sideLeader(w, side) === x;
        // a leader without contact stays while its side fights elsewhere
        if (isLeader && theirSide.some((y) => !bloc.includes(y) && ctx.turn - (w.contact?.[y] ?? w.startTurn) < b.noContactMonths)) continue;
        const text = `${ctx.stateName(x)} sai da ${w.name.toLowerCase()} sem combater: há ${ctx.turn - last} meses não alcança o inimigo nem é alcançado.`;
        leaveWarBloc(ctx, w, bloc, []);
        ctx.chronicle('war.peace', [x], text, { war: w.id, noContact: x }, bloc.includes(ctx.player) ? 3 : 1);
        if (bloc.includes(ctx.player)) ctx.out.interrupts.push('Paz');
        if (!w.attackers.length || !w.defenders.length) {
          concludePeace(ctx, w, [{ kind: 'white_peace' }], 'none', { silent: true });
          return true;
        }
      }
    }
  }
  // paz-11: a tired AI member walks out
  for (const side of ['att', 'def'] as const) {
    for (const x of enemyHeads(ctx, w, other(side))) {
      if (!ctx.s.wars[w.id]) return true;
      if (sideLeader(w, side) === x || blocIn(ctx, w, x).includes(ctx.player)) continue;
      if (willOf(w, x) >= b.memberLeaveWill) continue;
      leaveWarBloc(ctx, w, blocIn(ctx, w, x), []);
      ctx.chronicle('war.peace', [x], `${ctx.stateName(x)}, sem forças para continuar, sai da ${w.name.toLowerCase()} com uma paz separada.`, { war: w.id }, 1);
      if (!w.attackers.length || !w.defenders.length) {
        concludePeace(ctx, w, [{ kind: 'white_peace' }], 'none', { silent: true });
        return true;
      }
    }
  }
  // the AI leaders sign with the enemies they beat, one bloc at a time
  for (const side of ['att', 'def'] as const) {
    const L = sideLeader(w, side);
    for (const x of enemyHeads(ctx, w, side)) {
      if (!ctx.s.wars[w.id]) return true;
      const bloc = blocIn(ctx, w, x);
      const budget = cedes(ctx, w, side, x);
      if (budget < 25 || months < 6) continue;
      const terms = desiredTerms(ctx, w, side, budget, bloc, (t) => priceOf(ctx, w, side, x, t));
      if (terms.every((t) => t.kind === 'white_peace')) continue;
      if (ctx.isPlayer(L) && !ctx.s.meta.observer) continue; // the player signs for its side
      if (bloc.includes(ctx.player) && !ctx.s.meta.observer) {
        // spec 0.5.0 war-7 for one bloc: the player's capital taken and the score high — the capitulation
        const cap = ctx.s.states[ctx.player]?.capital;
        const taken = !!cap && members(w, side).includes(ctx.s.provinces[cap]?.controller);
        const pending = ctx.s.pendingEvents.some((p) => p.event.id === 'system.capitulation' && p.event.anchors[0] === w.id);
        const last = w.pendingTerms?.kind === 'capitulation' ? w.pendingTerms.turn : undefined;
        if (x === ctx.player && taken && scoreAgainst(ctx, w, side, x) >= ctx.bal.warFlow.capitulationScore && !pending && (last === undefined || ctx.turn - last >= 5)) capitulate(ctx, w, side, terms, { signer: L, enemy: x });
        else if (!pending) letterToPlayer(ctx, w, L, x, terms, side);
        continue;
      }
      const rng = ctx.rng(`peace/${w.id}/${x}/${ctx.turn}`);
      if (budget >= 40 || willOf(w, x) < 40 || rng.chance(0.25)) {
        const asks = allyAsks(ctx, w, L, x).map((a) => a.ally);
        concludePeaceWith(ctx, w, L, x, terms, [], asks);
        if (!ctx.s.wars[w.id]) return true;
      }
    }
  }
  // paz-10: an AI enemy tired of fighting the player's side offers terms that fit
  offerToPlayer(ctx, w);
  return !ctx.s.wars[w.id];
}

/** paz-11: does the bloc hold enemy land, or the enemy hold its land? */
export function occupiedBetween(ctx: Ctx, w: War, bloc: StateId[]): boolean {
  const side = sideOf(w, bloc[0]);
  if (!side) return false;
  const foes = new Set(members(w, other(side)));
  const set = new Set(bloc);
  for (const b of bloc) for (const p of ctx.provincesOf(b)) if (foes.has(ctx.s.provinces[p].controller)) return true;
  for (const f of foes) for (const p of ctx.provincesOf(f)) if (set.has(ctx.s.provinces[p].controller)) return true;
  return false;
}

/** a letter to the player: the AI leader's demands on the player's bloc (paz-7: the owner signs for its land) */
function letterToPlayer(ctx: Ctx, w: War, from: StateId, x: StateId, terms: PeaceTerm[], side: Side): void {
  if (ctx.s.diplomacy.incoming.some((m) => m.action === 'propose_peace' && m.params?.war === w.id)) return;
  const key = `peaceoffer:${w.id}`;
  const last = ctx.s.worldFlags[key] as number | undefined;
  if (last !== undefined && ctx.turn - last < 4) return;
  ctx.s.worldFlags[key] = ctx.turn;
  ctx.s.diplomacy.incoming.push({
    id: ctx.uid('msg'),
    from,
    to: ctx.player,
    action: 'propose_peace',
    turn: ctx.turn,
    expiresTurn: ctx.turn + 3,
    text: `${ctx.stateName(from)} propõe a paz: ${describeTerms(ctx, terms)}.`,
    params: { war: w.id, terms, winner: side, enemy: x, perEnemy: true },
  });
  ctx.out.interrupts.push('Proposta de paz');
}

/** paz-10: an enemy bloc with low will, in contact with the player's side, offers what it cedes (money, then the land
 *  the player's side already holds) */
function offerToPlayer(ctx: Ctx, w: War): void {
  if (ctx.s.meta.observer) return;
  const me = ctx.player;
  const side = sideOf(w, me);
  if (!side || w.civil) return;
  const leader = sideLeader(w, side) === me;
  const b = ctx.bal.peace;
  for (const x of enemyHeads(ctx, w, side)) {
    if (ctx.isPlayer(x)) continue;
    if (!leader && x !== sideLeader(w, other(side))) continue;
    if (willOf(w, x) >= b.offerWill) continue;
    const key = `peaceask:${w.id}:${x}`;
    const last = ctx.s.worldFlags[key] as number | undefined;
    if (last !== undefined && ctx.turn - last < b.offerCooldown) continue;
    if (ctx.s.diplomacy.incoming.some((m) => m.action === 'propose_peace' && m.params?.war === w.id && m.params?.enemy === x)) continue;
    const budget = cedes(ctx, w, side, x);
    if (budget < 5) continue;
    const terms = offerTerms(ctx, w, side, x, me, Math.round(budget * 0.8));
    if (!terms.length) continue;
    ctx.s.worldFlags[key] = ctx.turn;
    ctx.s.diplomacy.incoming.push({
      id: ctx.uid('msg'),
      from: x,
      to: me,
      action: 'propose_peace',
      turn: ctx.turn,
      expiresTurn: ctx.turn + 2,
      text: `${ctx.stateName(x)} oferece a paz e cede: ${describeTerms(ctx, terms)}.`,
      params: { war: w.id, terms, winner: side, enemy: x, perEnemy: true, offer: true },
    });
    ctx.ticker(`${ctx.stateName(x)} oferece a paz.`, { kind: 'war', id: w.id }, 2);
  }
}

/** what an enemy offers within `budget`: indemnity first (in years), then land the side already holds */
export function offerTerms(ctx: Ctx, w: War, side: Side, x: StateId, me: StateId, budget: number): PeaceTerm[] {
  const out: PeaceTerm[] = [];
  let left = budget;
  const per = priceOf(ctx, w, side, x, { kind: 'indemnity', years: 1 });
  const years = Math.min(3, Math.floor((left / per) * 2) / 2);
  if (years >= 0.5) {
    out.push({ kind: 'indemnity', years });
    left -= priceOf(ctx, w, side, x, { kind: 'indemnity', years });
  }
  const mine = new Set(members(w, side));
  const held = blocIn(ctx, w, x)
    .flatMap((b) => ctx.provincesOf(b))
    .filter((p) => mine.has(ctx.s.provinces[p].controller) && !ctx.s.provinces[p].capitalOf)
    .sort((a, b) => ctx.s.provinces[a].development - ctx.s.provinces[b].development || (a < b ? -1 : 1));
  for (const p of held) {
    const to = ctx.s.provinces[p].controller;
    const t: PeaceTerm = { kind: 'province', province: p, to: canHold(ctx, p, to) ? to : me };
    const c = priceOf(ctx, w, side, x, t);
    if (c > left || !canHold(ctx, p, (t as { to: StateId }).to)) continue;
    out.push(t);
    left -= c;
  }
  return out;
}

/** the enemy blocs of a war in id order, for views */
export function warBlocs(ctx: Ctx, w: War): StateId[] {
  return sortedIds(Object.fromEntries([...w.attackers, ...w.defenders].map((x) => [x, 1]))).filter((x) => blocHead(ctx, w, x) === x);
}
