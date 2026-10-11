// Spec 0.10.0 riv-1..riv-4: rivalries in the open. Each state may declare up to 3 rivals (1 for a minor power, 2 for a
// secondary, 3 for a great power), among states of comparable power or with a border or a shared region. A rivalry
// sours the relation, makes a victory over the rival worth more and a demand on it cost less infamy, and two states
// with the same rival find each other. The AI declares from its hidden `contain` weight, reviewed every 5 years.
import type { StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { powerScore } from './rank';
import { interestMap, levelRank } from './regions';

export const rivalsOf = (ctx: Ctx, id: StateId): StateId[] => (ctx.s.states[id]?.rivals ?? []).filter((x) => ctx.exists(x));
export const isRival = (ctx: Ctx, a: StateId, b: StateId): boolean => !!ctx.bal.features.rivals && rivalsOf(ctx, a).includes(b);

export function rivalSlots(ctx: Ctx, id: StateId): number {
  return ctx.bal.rivals.slots[ctx.s.states[id]?.tier ?? 'minor'] ?? 0;
}

/** power of `b` over power of `a` */
export function powerRatio(ctx: Ctx, a: StateId, b: StateId): number {
  return powerScore(ctx, b) / Math.max(1, powerScore(ctx, a));
}

export function comparable(ctx: Ctx, a: StateId, b: StateId): boolean {
  const r = powerRatio(ctx, a, b);
  return r >= ctx.bal.rivals.powerMin && r <= ctx.bal.rivals.powerMax;
}

function sharedRegion(ctx: Ctx, a: StateId, b: StateId): boolean {
  const mb = interestMap(ctx, b);
  for (const [reg, ia] of interestMap(ctx, a)) {
    const ib = mb.get(reg);
    if (ib && levelRank(ia.level) >= 2 && levelRank(ib.level) >= 2) return true;
  }
  return false;
}

const TIER_PT: Record<string, string> = { great_power: 'uma grande potência', secondary: 'uma potência secundária', minor: 'uma potência menor' };

/** riv-1: why `a` cannot declare `b` its rival, or null */
export function declareBlock(ctx: Ctx, a: StateId, b: StateId): string | null {
  if (!ctx.bal.features.rivals) return 'Rivalidades desativadas nesta partida.';
  const A = ctx.s.states[a];
  const B = ctx.s.states[b];
  if (!A || !B || a === b || !ctx.exists(b)) return 'Alvo inválido.';
  if (B.tier === 'insurgent' || B.flags.rebel) return 'Rebeldes não são rivais: são um problema interno.';
  if (rivalsOf(ctx, a).includes(b)) return `${B.name} já é seu rival.`;
  const n = rivalSlots(ctx, a);
  if (rivalsOf(ctx, a).length >= n) return `Limite de ${n} ${n === 1 ? 'rival' : 'rivais'} para ${TIER_PT[A.tier] ?? 'este Estado'}.`;
  if (A.overlord === b || B.overlord === a) return 'Não se declara rival de um suserano ou de um vassalo.';
  if (ctx.allies(a).includes(b)) return `${B.name} é aliado: rompa a aliança antes.`;
  if (!comparable(ctx, a, b) && !ctx.neighbors(a).includes(b) && !sharedRegion(ctx, a, b)) return `Poder muito diferente e nenhuma fronteira ou região de interesse em comum com ${B.name}.`;
  return null;
}

/** riv-1: why `a` cannot drop `b`, or null */
export function removeBlock(ctx: Ctx, a: StateId, b: StateId): string | null {
  const A = ctx.s.states[a];
  if (!A || !(A.rivals ?? []).includes(b)) return 'Não é seu rival.';
  if (!ctx.exists(b)) return null;
  const since = A.rivalsSince?.[b] ?? -Infinity;
  const left = ctx.bal.rivals.removeYears * 12 - (ctx.turn - since);
  if (left > 0) return `Uma rivalidade declarada só se desfaz ${ctx.bal.rivals.removeYears} anos depois (faltam ${left >= 12 ? `${Math.ceil(left / 12)} ano(s)` : `${left} mês(es)`}).`;
  if (A.prestige < ctx.bal.rivals.removePrestige) return `Desfazer custa ${ctx.bal.rivals.removePrestige} de prestígio.`;
  return null;
}

export function declareRival(ctx: Ctx, a: StateId, b: StateId): string | null {
  const why = declareBlock(ctx, a, b);
  if (why) return why;
  const A = ctx.s.states[a];
  A.rivals = [...(A.rivals ?? []).filter((x) => ctx.exists(x)), b];
  A.rivalsSince = { ...(A.rivalsSince ?? {}), [b]: ctx.turn };
  ctx.addRelation(a, b, -10);
  const big = ctx.isPlayer(a) || ctx.isPlayer(b) || A.tier === 'great_power';
  ctx.chronicle('exterior', [a, b], `${A.name} declara ${ctx.stateName(b)} sua rival.`, { rival: b }, big ? 2 : 1);
  return null;
}

export function removeRival(ctx: Ctx, a: StateId, b: StateId): string | null {
  const why = removeBlock(ctx, a, b);
  if (why) return why;
  const A = ctx.s.states[a];
  A.rivals = (A.rivals ?? []).filter((x) => x !== b);
  if (A.rivalsSince) delete A.rivalsSince[b];
  if (ctx.exists(b)) {
    A.prestige = Math.max(0, A.prestige - ctx.bal.rivals.removePrestige);
    ctx.chronicle('exterior', [a, b], `${A.name} deixa de tratar ${ctx.stateName(b)} como rival.`, { rival: b }, 1);
  }
  return null;
}

/** riv-3: the rivals both have declared */
export function commonRivals(ctx: Ctx, a: StateId, b: StateId): StateId[] {
  if (!ctx.bal.features.rivals) return [];
  const ra = new Set(rivalsOf(ctx, a));
  return rivalsOf(ctx, b).filter((x) => ra.has(x) && x !== a && x !== b);
}

/** riv-2: what a victory over `loser` is worth to `winner`, as a multiplier on prestige */
export function victoryMult(ctx: Ctx, winner: StateId, losers: StateId[]): number {
  return losers.some((l) => isRival(ctx, winner, l)) ? ctx.bal.rivals.victoryPrestige : 1;
}

/** riv-2: a demand on a declared rival costs less infamy: the world expects that quarrel */
export function demandInfamyMult(ctx: Ctx, by: StateId, target: StateId): number {
  return isRival(ctx, by, target) ? ctx.bal.rivals.demandInfamy : 1;
}

/** riv-3: who rivals those you rival — your potential friends — with the relation to each */
export function rivalsOfRivals(ctx: Ctx, me: StateId): { id: StateId; against: StateId[] }[] {
  const mine = new Set(rivalsOf(ctx, me));
  if (!mine.size) return [];
  const out: { id: StateId; against: StateId[] }[] = [];
  for (const id of ctx.liveStates()) {
    if (id === me || mine.has(id)) continue;
    const against = rivalsOf(ctx, id).filter((x) => mine.has(x));
    if (against.length) out.push({ id, against });
  }
  return out.sort((a, b) => ctx.relation(me, b.id) - ctx.relation(me, a.id) || (a.id < b.id ? -1 : 1));
}

/** who has declared `me` a rival */
export function rivalledBy(ctx: Ctx, me: StateId): StateId[] {
  return ctx.liveStates().filter((id) => id !== me && rivalsOf(ctx, id).includes(me));
}

/** riv-4: the AI's choice, from its `contain` weight first, then those who contain it, the strongest first */
function aiCandidates(ctx: Ctx, id: StateId): StateId[] {
  const own = (ctx.s.states[id].strategy?.contain ?? []).filter((x) => ctx.exists(x));
  const back = ctx
    .liveStates()
    .filter((x) => x !== id && !own.includes(x) && (ctx.s.states[x].strategy?.contain ?? []).includes(id))
    .sort((a, b) => powerScore(ctx, b) - powerScore(ctx, a) || (a < b ? -1 : 1));
  return [...own, ...back];
}

/** min-2 `foreign.rivals`: the Foreign minister's advice — the rival he would declare, and one he would drop */
export function rivalAdvice(ctx: Ctx, id: StateId): { declare?: StateId; drop?: StateId } {
  if (!ctx.bal.features.rivals || !ctx.s.states[id]) return {};
  const want = aiCandidates(ctx, id);
  const out: { declare?: StateId; drop?: StateId } = {};
  if (rivalsOf(ctx, id).length < rivalSlots(ctx, id)) out.declare = want.find((c) => !declareBlock(ctx, id, c));
  out.drop = rivalsOf(ctx, id).find((r) => !want.includes(r) && !comparable(ctx, id, r) && !removeBlock(ctx, id, r));
  return out;
}

function aiReview(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const want = aiCandidates(ctx, id);
  // drop the rivals the AI no longer wants (when the rule allows it)
  for (const r of [...(st.rivals ?? [])]) if ((!ctx.exists(r) || !want.includes(r)) && !removeBlock(ctx, id, r)) removeRival(ctx, id, r);
  for (const c of want) {
    if (rivalsOf(ctx, id).length >= rivalSlots(ctx, id)) break;
    if (!declareBlock(ctx, id, c)) declareRival(ctx, id, c);
  }
}

/** monthly: the AI declares and reviews (at the start, then every `aiReviewYears`), the dead are pruned, and a
 *  great power draws a little prestige from rivals of its size */
export function rivalsMonthly(ctx: Ctx): void {
  if (!ctx.bal.features.rivals) return;
  const R = ctx.bal.rivals;
  const period = R.aiReviewYears * 12;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.rivals?.some((x) => !ctx.exists(x))) st.rivals = st.rivals.filter((x) => ctx.exists(x));
    const ai = !ctx.isPlayer(id) || ctx.s.meta.autopilot || ctx.s.meta.observer;
    if (ai && st.tier !== 'insurgent' && !st.flags.rebel) {
      const key = `rivrev:${id}`;
      const last = ctx.s.worldFlags[key] as number | undefined;
      if (last === undefined || ctx.turn - last >= period) {
        ctx.s.worldFlags[key] = ctx.turn;
        aiReview(ctx, id);
      }
    }
    if (st.tier === 'great_power' && st.rivals?.length) {
      const n = st.rivals.filter((x) => comparable(ctx, id, x)).length;
      if (n) st.prestige += R.gpPrestige * n;
    }
  }
}
