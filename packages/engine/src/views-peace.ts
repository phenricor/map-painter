// The Paz tab of spec 0.18.0 (paz-5..paz-10, ui-5): each enemy with its will and what it cedes, the terms that make
// sense against it with their price, the allies' asks, the offer received and the Foreign minister's line. The screen
// sums the prices; the engine decides on "Enviar" with the same functions.
import type { PeaceTerm, StateId, War } from '@mp/shared';
import { MONTHS_PT, addMonths } from '@mp/shared';
import type { Ctx } from './ctx';
import { allyAsks, blocIn, cedes, enemyHeads, giveValue, occupiedBetween, priceOf, scoreAgainst, willOf, willWord } from './systems/peace';
import { canHold, debtTransferAmount, desiredTerms, isGoalTerm, sideLeader, sideOf, termInvalid } from './systems/war';
import { subregionName, subregionOf } from './systems/regions';
import { blockadedShare } from './systems/seas';

type Side = 'att' | 'def';
const money = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export interface PeaceItem {
  key: string;
  term: PeaceTerm;
  label: string;
  detail: string;
  price: number;
  group: 'goal' | 'occupied' | 'near' | 'money' | 'treaty' | 'give';
  to?: StateId;
  suggested?: boolean;
}

function termKey(t: PeaceTerm): string {
  return t.kind === 'province' ? `p:${t.province}` : t.kind === 'indemnity' ? `ind:${t.years ?? 1}` : t.kind === 'limit_army' ? `la:${t.share}:${t.years}` : t.kind === 'limit_navy' || t.kind === 'demilitarize' || t.kind === 'reparations' ? `${t.kind}:${t.years}` : t.kind === 'liberate' ? `lib:${t.nation}` : t.kind === 'reform' ? `ref:${t.reform}` : t.kind;
}

export function peaceView(ctx: Ctx, w: War, me: StateId) {
  const side = sideOf(w, me) as Side | null;
  if (!side || w.civil) return undefined;
  const foeSide: Side = side === 'att' ? 'def' : 'att';
  const leader = sideLeader(w, side) === me;
  const enemyLeader = sideLeader(w, foeSide);
  const plan = ctx.s.states[me]?.warPlan;
  const delta = plan ? plan.forecast.score[1] - plan.forecast.score[0] : 0;
  const futWhen = MONTHS_PT[addMonths(ctx.date, 6).month - 1];
  const nc = ctx.bal.peace.noContactMonths;
  const enemies = enemyHeads(ctx, w, side).map((x) => {
    const bloc = blocIn(ctx, w, x);
    const last = Math.max(w.startTurn, ...bloc.map((y) => w.contact?.[y] ?? w.startTurn));
    const contact = ctx.turn - last < 2 || occupiedBetween(ctx, w, bloc);
    const c = cedes(ctx, w, side, x);
    return {
      id: x,
      bloc,
      isLeader: x === enemyLeader,
      will: willOf(w, x),
      word: willWord(willOf(w, x)),
      cedes: c,
      fut: Math.round(c + delta),
      score: scoreAgainst(ctx, w, side, x),
      contact,
      leavesIn: contact ? undefined : Math.max(0, nc - (ctx.turn - last)),
      negotiable: leader || x === enemyLeader,
    };
  });
  const view = (x: StateId) => enemyTerms(ctx, w, me, side, x);
  const offers = ctx.s.diplomacy.incoming
    .filter((m) => m.action === 'propose_peace' && m.params?.war === w.id && m.params?.perEnemy)
    .map((m) => ({ id: m.id, from: m.from, enemy: String(m.params?.enemy ?? m.from), offer: !!m.params?.offer, text: m.text, terms: (m.params?.terms ?? []) as PeaceTerm[], expiresIn: m.expiresTurn - ctx.turn }));
  // spec 0.19.2 paz-15: the general peace, as the minister would draft it — the enemy leader signs for the side and
  // weighs what all are asked against what all would cede (paz-14), so the terms are filled from the pooled budget,
  // the enemy leader first (it holds the war goal), then the others
  const general = (() => {
    if (!leader || enemies.length < 2) return undefined;
    const pooled = enemies.reduce((t, e) => t + e.cedes, 0);
    const picks: Record<string, string[]> = {};
    let left = pooled;
    for (const e of [...enemies].sort((a, b) => (a.isLeader === b.isLeader ? (a.id < b.id ? -1 : 1) : a.isLeader ? -1 : 1))) {
      if (left <= 0) break;
      const price = (t: PeaceTerm) => priceOf(ctx, w, side, e.id, t);
      const fit = desiredTerms(ctx, w, side, left, e.bloc, price);
      if (!fit.length) continue;
      picks[e.id] = fit.map(termKey);
      left -= fit.reduce((t, x) => t + price(x), 0);
    }
    return { budget: Math.round(pooled), picks };
  })();
  return {
    leader,
    enemyLeader,
    general,
    futWhen,
    hasPlan: !!plan,
    enemies: enemies.filter((e) => e.contact || e.isLeader),
    noContact: enemies.filter((e) => !e.contact && !e.isLeader),
    terms: Object.fromEntries(enemies.filter((e) => e.negotiable).map((e) => [e.id, view(e.id)])),
    deps: (ctx.s.states[me]?.vassals ?? []).filter((v) => (side === 'att' ? w.attackers : w.defenders).includes(v)),
    offers,
    minister: ministerName(ctx, me),
  };
}

function ministerName(ctx: Ctx, me: StateId): string {
  const id = ctx.s.states[me]?.cabinet?.ministers.foreign;
  return (id && ctx.s.characters[id]?.name) || 'O ministro do Estado';
}

/** paz-8: the terms against one enemy: suggested, by group, and what the player can give; paz-7 the allies' asks */
function enemyTerms(ctx: Ctx, w: War, me: StateId, side: Side, x: StateId) {
  const leader = sideLeader(w, side) === me;
  const bloc = blocIn(ctx, w, x);
  const blocSet = new Set(bloc);
  const ourSide = new Set(side === 'att' ? w.attackers : w.defenders);
  const myBloc = new Set(blocIn(ctx, w, me));
  const items: PeaceItem[] = [];
  const add = (term: PeaceTerm, group: PeaceItem['group'], label: string, detail: string, to?: StateId) => {
    const price = group === 'give' ? giveValue(ctx, w, side, x, term, me) : priceOf(ctx, w, side, x, term);
    const key = (group === 'give' ? 'give:' : '') + termKey(term);
    if (items.some((i) => i.key === key)) return;
    items.push({ key, term, label, detail, price, group, to });
  };
  // who holds a province after the peace: me, else an ally of the side that can hold it (paz-8 "vai para")
  const recipient = (pid: string): StateId | undefined => {
    if (canHold(ctx, pid, me)) return me;
    const c = ctx.s.provinces[pid].controller;
    if (leader && ourSide.has(c) && canHold(ctx, pid, c)) return c;
    if (!leader) return undefined;
    return [...ourSide].sort().find((y) => canHold(ctx, pid, y));
  };
  const provDetail = (pid: string, to: StateId) => {
    const p = ctx.s.provinces[pid];
    const occ = ourSide.has(p.controller);
    return `${occ ? (p.controller === me ? 'ocupada por você' : `ocupada por ${ctx.stateName(p.controller)}`) : 'não ocupada (×1,5)'}${p.capitalOf ? ' · capital (×2)' : ''}${to !== me ? ` · vai para: ${ctx.stateName(to)}` : ''}`;
  };
  // the goal (paz-8 "Seu objetivo")
  const goal = w.goals.find((g) => ourSide.has(g.by) && blocSet.has(g.target));
  if (goal) {
    for (const pid of goal.provinces ?? []) {
      if (!blocSet.has(ctx.s.provinces[pid]?.owner)) continue;
      const to = recipient(pid);
      if (to && (leader || myBloc.has(ctx.s.provinces[pid].controller))) add({ kind: 'province', province: pid, to }, 'goal', ctx.provinceName(pid), `objetivo · ${provDetail(pid, to)}`, to);
    }
    if (leader && goal.kind === 'humiliate') add({ kind: 'humiliate' }, 'goal', 'Humilhação', 'objetivo · prestígio dele para você · ele renuncia às ambições rivais das suas');
    if (leader && goal.kind === 'vassalize' && !termInvalid(ctx, w, side, me, { kind: 'vassalize' })) add({ kind: 'vassalize' }, 'goal', 'Vassalização', 'objetivo · passa a seguir sua política externa');
  }
  // occupied by the side
  for (const b of bloc)
    for (const pid of ctx.provincesOf(b)) {
      const p = ctx.s.provinces[pid];
      if (!ourSide.has(p.controller)) continue;
      if (!leader && !myBloc.has(p.controller)) continue;
      const to = recipient(pid);
      if (to) add({ kind: 'province', province: pid, to }, 'occupied', p.name, provDetail(pid, to), to);
    }
  // near the theaters: the enemy's land in the regions where the war is, or next to the side's land
  if (leader) {
    const regions = new Set(w.theaters.map((t) => t.region));
    const near = bloc
      .flatMap((b) => ctx.provincesOf(b))
      .filter((pid) => !ourSide.has(ctx.s.provinces[pid].controller) && (regions.has(subregionOf(ctx, pid)) || ctx.adjacency(pid).some((n) => ourSide.has(ctx.s.provinces[n]?.controller))))
      .sort((a, b) => ctx.s.provinces[b].development - ctx.s.provinces[a].development || (a < b ? -1 : 1))
      .slice(0, 12);
    for (const pid of near) {
      const to = recipient(pid);
      if (to) add({ kind: 'province', province: pid, to }, 'near', ctx.provinceName(pid), `${subregionName(ctx, subregionOf(ctx, pid))} · ${provDetail(pid, to)}`, to);
    }
  }
  // money and prestige
  const X = ctx.s.states[x];
  if (X) {
    for (const y of [0.5, 1, 2, 3]) add({ kind: 'indemnity', years: y }, 'money', `Indenização de ${money(Math.max(5, X.income * 12 * y))}`, `${y === 0.5 ? 'meio ano' : y === 1 ? 'um ano' : `${y} anos`} da renda de ${ctx.stateName(x)}`);
    if (leader) add({ kind: 'humiliate' }, 'money', 'Humilhação', `+${Math.round(Math.min(20, X.prestige * 0.2))} de prestígio · renúncia às ambições rivais`);
    if (leader && debtTransferAmount(ctx, me, x) > 0) add({ kind: 'debt_transfer' }, 'money', 'Assumir sua dívida', `≈ ${money(debtTransferAmount(ctx, me, x))}`);
  }
  // treaties and limits (the leader only)
  if (leader && X) {
    const leaders = w.leaders.slice() as [StateId, StateId];
    w.leaders[side === 'att' ? 1 : 0] = x;
    const ok = (t: PeaceTerm) => !termInvalid(ctx, w, side, me, t) && isFinite(priceOf(ctx, w, side, x, t));
    if (X.tier !== 'great_power' && !X.overlord && ok({ kind: 'vassalize' })) add({ kind: 'vassalize' }, 'treaty', 'Vassalização', 'passa a seguir sua política externa');
    if (ok({ kind: 'limit_army', share: 0.5, years: 10 })) {
      add({ kind: 'limit_army', share: 0.5, years: 15 }, 'treaty', 'Limite de exército', `metade dos ${Math.round(X.army.size)} mil, por 15 anos`);
      add({ kind: 'limit_navy', years: 15 }, 'treaty', 'Limite de marinha', `até ${Math.max(1, Math.round(X.navy.ships * ctx.bal.limits.navyShare))} navios, por 15 anos`);
      add({ kind: 'demilitarize', years: 15 }, 'treaty', 'Desmilitarizar a fronteira', 'sem fortaleza nem tropas junto à sua fronteira, 15 anos');
    }
    if (ok({ kind: 'unequal', ports: 1 })) add({ kind: 'unequal', ports: 1, tariffCap: true }, 'treaty', 'Porto de tratado', 'comércio com tarifa baixa');
    w.leaders = leaders;
  }
  // what the player can give (paz-8 "Você cede")
  const me0 = ctx.s.states[me];
  for (const pid of ctx.provincesOf(me)) {
    const p = ctx.s.provinces[pid];
    if (!blocSet.has(p.controller) || p.capitalOf) continue;
    if (!canHold(ctx, pid, p.controller)) continue;
    add({ kind: 'province', province: pid, to: p.controller }, 'give', `Você cede: ${p.name}`, `ocupada por ${ctx.stateName(p.controller)}`, p.controller);
  }
  if (me0) for (const y of [0.5, 1]) add({ kind: 'indemnity', years: y }, 'give', `Você paga ${money(Math.max(5, me0.income * 12 * y))}`, `${y === 0.5 ? 'meio ano' : 'um ano'} da sua renda`);
  // the minister's suggestion: what fits now (paz-9)
  const c = cedes(ctx, w, side, x);
  const fit = c > 0 ? desiredTerms(ctx, w, side, c, bloc, (t) => priceOf(ctx, w, side, x, t)) : [];
  const keys = new Set(fit.map(termKey));
  for (const i of items) if (i.group !== 'give' && keys.has(termKey(i.term))) i.suggested = true;
  // the goal first, even when it does not fit yet
  const asks = leader ? allyAsks(ctx, w, me, x).map((a) => ({ ally: a.ally, label: a.label, price: a.price })) : [];
  const now = items.filter((i) => i.suggested);
  const later = items.filter((i) => i.group === 'goal' && !i.suggested);
  const names = (l: PeaceItem[]) => l.map((i) => i.label.replace(/^Indenização de .*/, 'a indenização')).slice(0, 3).join(' e ');
  const line = c <= 0
    ? `${ctx.stateName(x)} ainda não cede nada${c < 0 ? `: quer ${-c} para sair` : ''}.`
    : `hoje ${ctx.stateName(x)} assina ${now.length ? names(now) : 'a paz branca'}.${later.length ? ` ${names(later)} só depois de vencer onde ele resiste.` : ''}`;
  const info = `${ctx.stateName(x)} cede até ${c} hoje: placar ${scoreAgainst(ctx, w, side, x)} contra ele, vontade ${willOf(w, x)} (${willWord(willOf(w, x))})${blockadedShare(ctx, x) > 0 ? `, ${Math.round(blockadedShare(ctx, x) * 100)}% dos portos bloqueados` : ''}.`;
  return { items, asks, line, info };
}
