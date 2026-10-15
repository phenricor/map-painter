// Spec 0.15.0 ali-1..ali-5: the call to arms. A treaty partner (alliance, defensive pact, guarantee, confederation,
// a bloc's military pact) no longer enters a war on its own: a member of the side calls it, and it weighs the call
// — the obligation, the relation, the enemy, the odds, the reach, the fear of a strong neighbour, the weariness, the
// favours, the people, the worth of the alliance and a promise. The sum against a threshold decides, with no dice:
// the forecast on the screen is the decision. A refusal in the caller's defensive war ends the treaty; in its
// offensive war only the relation cools. Vassals, overlords and dominions keep coming as before (war.ts).
import { pacifistGovernment } from './government';
import type { StateId, War, WarCall } from '@mp/shared';
import type { Ctx } from '../ctx';
import { blocById, blocName, pactCallers } from './blocs';
import { addGrievance } from './grievance';
import { commitmentAct } from './commitments';
import { effectiveOpinion } from './opinion';
import { interestsOf, regionOf } from './regions';
import { militaryStrength } from './rank';
import { commonRivals } from './rivals';
import { autonomyOf } from './spheres';
import { pushSystemEvent } from './events';
import { joinWar, sideOf } from './war';
import { joinWarLock } from './lawbook';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export type CallTreaty = 'alliance' | 'defensive_pact' | 'guarantee' | 'neutrality_guarantee' | 'confederation' | 'pact';
export const CALL_TREATY_PT: Record<CallTreaty, string> = {
  alliance: 'aliança',
  defensive_pact: 'pacto defensivo',
  guarantee: 'garantia',
  neutrality_guarantee: 'garantia de neutralidade',
  confederation: 'confederação',
  pact: 'pacto',
};

export interface CallCandidate {
  id: StateId;
  treaty: CallTreaty;
  /** pt-BR: the treaty, or the bloc's name */
  why: string;
  bloc?: string;
}

export interface CallWill {
  S: number;
  T: number;
  parts: Record<string, number>;
  /** pt-BR, a line per part that is not zero */
  notes: Record<string, string>;
  joins: boolean;
  /** refusing ends the treaty (the caller's defensive war) */
  breaks: boolean;
}

/** ali-1: the treaty partners `caller` may call against `enemy` on `side` (not those already in the war) */
export function callCandidates(ctx: Ctx, caller: StateId, enemy: StateId, side: 'att' | 'def', exclude: StateId[] = []): CallCandidate[] {
  const out: CallCandidate[] = [];
  const push = (id: StateId, treaty: CallTreaty, why = CALL_TREATY_PT[treaty], bloc?: string) => {
    if (!out.some((c) => c.id === id)) out.push({ id, treaty, why, ...(bloc ? { bloc } : {}) });
  };
  for (const t of ctx.s.diplomacy.treaties) {
    if (!t.members.includes(caller)) continue;
    const others = t.members.filter((m) => m !== caller);
    if (t.type === 'alliance') others.forEach((o) => push(o, 'alliance'));
    if (side !== 'def') continue;
    if (t.type === 'defensive_pact') others.forEach((o) => push(o, 'defensive_pact'));
    if (t.type === 'confederation' && !t.members.includes(enemy)) others.forEach((o) => push(o, 'confederation', t.name ?? 'confederação'));
    if (t.type === 'guarantee' && t.members[1] === caller && t.members[0] !== enemy) push(t.members[0], 'guarantee');
    if (t.type === 'neutrality_guarantee' && t.members[0] === caller) others.forEach((o) => push(o, 'neutrality_guarantee'));
  }
  for (const p of pactCallers(ctx, caller, enemy)) push(p.id, 'pact', blocName(ctx, p.bloc), p.bloc.id);
  return out.filter((c) => {
    if (c.id === caller || c.id === enemy || exclude.includes(c.id) || !ctx.exists(c.id)) return false;
    // spec 0.19.0 tre-1: a truce with the enemy keeps it out of the call
    if (ctx.hasTreaty(c.id, enemy, 'truce')) return false;
    const st = ctx.s.states[c.id];
    // a vassal is called only by its overlord (vas-1); a dominion keeps its own pacts (blk-3)
    if (st.overlord && !(c.bloc && autonomyOf(ctx, c.id) === 'dominion')) return false;
    // it will not fight its own ally or overlord
    if (ctx.allies(c.id).includes(enemy) || ctx.s.states[enemy]?.overlord === c.id || st.overlord === enemy) return false;
    return true;
  });
}

/** the members of each side, as the war has them (or as a forecast puts them) */
export interface Sides {
  mine: StateId[];
  theirs: StateId[];
}

/** a promise of `ally` to `caller` to enter against `enemy` (ali-5): an active refuse_call clause */
export function promiseOf(ctx: Ctx, ally: StateId, caller: StateId, enemy: StateId): boolean {
  return (ctx.s.diplomacy.commitments ?? []).some(
    (c) => c.status === 'active' && c.bound === ally && c.party === caller && ctx.turn <= c.until && c.clauses.some((cl) => cl.on === 'refuse_call' && (cl.target === undefined || cl.target === enemy || cl.target === caller)),
  );
}

/** ali-3: how much `ally` wants to answer `caller`'s call against `enemy`, part by part */
export function callWill(ctx: Ctx, ally: StateId, caller: StateId, enemy: StateId, side: 'att' | 'def', treaty: CallTreaty, sides: Sides): CallWill {
  const A = ctx.bal.allies;
  const st = ctx.s.states[ally];
  const parts: Record<string, number> = {};
  const notes: Record<string, string> = {};
  const set = (k: string, v: number, note: string) => {
    if (!v) return;
    parts[k] = Math.round(v);
    notes[k] = note;
  };
  const duty = side === 'def' ? A.dutyDefensive[treaty] ?? 0 : A.dutyOffensive[treaty] ?? 0;
  set('obrigacao', duty, `${CALL_TREATY_PT[treaty]}, numa guerra ${side === 'def' ? 'defensiva' : 'ofensiva'}`);
  const rel = ctx.relation(ally, caller);
  set('relacao', clamp(Math.round(rel / A.relationDiv), -15, 15), `relação ${rel > 0 ? '+' : ''}${Math.round(rel)} com ${ctx.stateName(caller)}`);
  // the enemy: its relation, a rival, a state to contain, an interest where it lies
  const relE = ctx.relation(ally, enemy);
  const rival = (st?.rivals ?? []).includes(enemy) || (st?.strategy?.contain ?? []).includes(enemy);
  const interest = ctx.exists(enemy) && interestsOf(ctx, ally).has(regionOf(ctx, ctx.s.states[enemy].capital));
  const enemyPart = clamp(Math.round(-relE / 10), -10, 10) + (rival ? A.rival : 0) + (interest ? A.interestInEnemy : 0);
  set('inimigo', enemyPart, [rival ? `${ctx.stateName(enemy)} é rival` : `relação ${relE > 0 ? '+' : ''}${Math.round(relE)} com ${ctx.stateName(enemy)}`, interest ? 'interesse no continente' : ''].filter(Boolean).join('; '));
  // the odds: our side with it against theirs
  const power = (xs: StateId[]) => xs.reduce((t, x) => t + (ctx.exists(x) ? militaryStrength(ctx, x) : 0), 0);
  const mine = power(sides.mine.filter((x) => x !== ally));
  const sA = militaryStrength(ctx, ally);
  const theirs = Math.max(1e-6, power(sides.theirs));
  const ratio = (mine + sA) / theirs;
  set('chances', clamp(Math.round((ratio - 1) * A.oddsK), A.oddsMin, A.oddsMax), `com ele, o lado fica ${Math.round(mine + sA)} × ${Math.round(theirs)}`);
  // the reach: no border with any enemy and no fleet that gets there
  const near = sides.theirs.some((x) => ctx.neighbors(ally).includes(x));
  if (!near && !sides.theirs.some((x) => ctx.exists(x) && ctx.reachable(ally, x))) set('alcance', -A.noReach, 'sem fronteira nem esquadra que alcance o inimigo');
  // fear: a much stronger enemy next door
  const sE = ctx.exists(enemy) ? militaryStrength(ctx, enemy) : 0;
  const fearRatio = sE / Math.max(1e-6, sA);
  if (ctx.neighbors(ally).includes(enemy) && fearRatio >= A.fearRatio) set('medo', -Math.min(A.fearMax, Math.round(A.fearK * fearRatio)), `${ctx.stateName(enemy)} é ${Math.round(fearRatio)}× mais forte e vizinho`);
  // weariness: at war already, or a war not long ago
  if (ctx.atWar(ally)) set('cansaco', -A.atWar, 'já está em guerra');
  else {
    const last = st?.flags.last_war_turn;
    const months = typeof last === 'number' ? ctx.turn - last : Infinity;
    if (months < A.wearyMonths) set('cansaco', -Math.round(A.weary * (1 - months / A.wearyMonths)), `última guerra há ${months < 24 ? `${months} meses` : `${Math.round(months / 12)} anos`}`);
  }
  // favours: owed to the caller, or owed by the caller
  const owe = ctx.s.diplomacy.favors[`${ally}>${caller}`] ?? 0;
  const due = ctx.s.diplomacy.favors[`${caller}>${ally}`] ?? 0;
  const fav = Math.min(A.favorOwedMax, owe) - Math.min(A.favorDueMax, due);
  set('favores', fav, owe > due ? `deve favores a ${ctx.stateName(caller)}` : `${ctx.stateName(caller)} lhe deve favores`);
  // the people: belligerent or pacifist
  const op = effectiveOpinion(ctx, ally);
  set('povo', clamp(Math.round(op / A.opinionDiv), -10, 10), `opinião ${op >= 0 ? 'belicosa' : 'pacifista'} (${op > 0 ? '+' : ''}${Math.round(op)})`);
  // the worth of the alliance, when refusing would end it
  const breaks = side === 'def' && (treaty === 'alliance' || treaty === 'defensive_pact' || treaty === 'guarantee' || treaty === 'neutrality_guarantee');
  if (breaks) {
    const sC = militaryStrength(ctx, caller);
    const k = sC / Math.max(1e-6, sA);
    const worth = clamp(Math.round(A.breakK * Math.log2(Math.max(1, k))) + 5 * commonRivals(ctx, ally, caller).length, 0, A.breakMax);
    set('romper', worth, `recusar desfaz a ${CALL_TREATY_PT[treaty]} com ${k >= 1.5 ? `um protetor ${Math.round(k)}× mais forte` : ctx.stateName(caller)}`);
  }
  if (promiseOf(ctx, ally, caller, enemy)) set('promessa', A.promise, `prometeu entrar contra ${ctx.stateName(enemy)}`);
  // spec 0.17.0 gov-1: a pacifist government answers the call with half the will
  const S0 = Object.values(parts).reduce((t, v) => t + v, 0);
  if (S0 > 0 && pacifistGovernment(ctx, ally)) set('pacifista', -Math.round(S0 / 2), 'governo pacifista: metade da vontade');
  const S = Object.values(parts).reduce((t, v) => t + v, 0);
  return { S, T: A.joinThreshold, parts, notes, joins: S >= A.joinThreshold, breaks };
}

/** the side of `caller` in `w`, its enemy leader and both member lists */
function frame(w: War, caller: StateId): { side: 'att' | 'def'; enemy: StateId; sides: Sides } | null {
  const side = sideOf(w, caller);
  if (!side) return null;
  return side === 'att' ? { side, enemy: w.leaders[1], sides: { mine: w.attackers, theirs: w.defenders } } : { side, enemy: w.leaders[0], sides: { mine: w.defenders, theirs: w.attackers } };
}

/** the months left before `ally` may be called again in `w` (0: it may) */
export function retryLeft(ctx: Ctx, w: War, ally: StateId): number {
  const last = [...(w.calls ?? [])].reverse().find((c) => c.ally === ally);
  if (!last) return 0;
  if (last.result === 'pending' || last.result === 'joined') return Infinity;
  return Math.max(0, last.turn + ctx.bal.allies.callRetryMonths - ctx.turn);
}

export interface CallRow extends CallCandidate {
  will: CallWill;
  player: boolean;
  /** 'open' to call, 'pending' (the player has the event), 'refused' with the months left */
  state: 'open' | 'pending' | 'refused';
  retry?: number;
}

/** ali-2: the partners `caller` can still call in `w`, with their will and where each stands */
export function callRows(ctx: Ctx, w: War, caller: StateId): CallRow[] {
  const f = frame(w, caller);
  if (!f || w.civil) return [];
  // spec 0.17.0 leg-5: a partner whose law keeps it out of foreign wars is not called
  const cands = callCandidates(ctx, caller, f.enemy, f.side, [...w.attackers, ...w.defenders]).filter((c) => !joinWarLock(ctx, c.id, f.sides.mine, f.side));
  return cands.map((c) => {
    const will = callWill(ctx, c.id, caller, f.enemy, f.side, c.treaty, f.sides);
    const last = [...(w.calls ?? [])].reverse().find((x) => x.ally === c.id);
    const left = retryLeft(ctx, w, c.id);
    const state = last?.result === 'pending' ? 'pending' : left > 0 ? 'refused' : 'open';
    return { ...c, will, player: ctx.isPlayer(c.id) && !ctx.s.meta.observer, state, ...(state === 'refused' ? { retry: left } : {}) };
  });
}

function record(w: War, call: WarCall): void {
  (w.calls ??= []).push(call);
}

/** ali-4: what a refusal costs, and the promise it breaks */
export function refuseCall(ctx: Ctx, w: War, caller: StateId, ally: StateId, c: CallCandidate, breaks: boolean): void {
  const A = ctx.bal.allies;
  const f = frame(w, caller);
  const enemy = f?.enemy ?? w.leaders[0];
  if (c.bloc && blocById(ctx, c.bloc)) {
    const b = blocById(ctx, c.bloc)!;
    b.cohesion = Math.max(0, (b.cohesion ?? 50) - ctx.bal.blocs.refuseCallCohesion);
    ctx.chronicle('treaty', [ally, caller], `${ctx.stateName(ally)} recusa o chamado de ${ctx.stateName(caller)} em ${blocName(ctx, b)}.`, { bloc: b.id, war: w.id }, 2);
  } else if (breaks) {
    ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter((t) => !(t.members.includes(ally) && t.members.includes(caller) && (t.type === 'alliance' || t.type === 'defensive_pact' || t.type === 'guarantee' || t.type === 'neutrality_guarantee')));
    ctx.s.states[ally].prestige -= A.refusePrestige;
    ctx.addRelation(caller, ally, -A.refuseRelation);
    addGrievance(ctx, caller, ally, A.refuseGrievance, `Recusou o chamado às armas em ${ctx.date.year}`, A.refuseGrievanceMonths);
    ctx.chronicle('treaty', [ally, caller], `${ctx.stateName(ally)} recusa o chamado de ${ctx.stateName(caller)} na ${w.name.toLowerCase()}; a ${c.why} se desfaz.`, { war: w.id }, 2);
  } else {
    ctx.addRelation(caller, ally, -A.refuseRelationOffensive);
    ctx.chronicle('treaty', [ally, caller], `${ctx.stateName(ally)} não entra na ${w.name.toLowerCase()} ao lado de ${ctx.stateName(caller)}.`, { war: w.id }, 1);
  }
  // a promise to enter is broken (against this enemy, or any)
  commitmentAct(ctx, ally, 'refuse_call', enemy);
  if (enemy !== caller) commitmentAct(ctx, ally, 'refuse_call', caller);
  if (ctx.isPlayer(caller) && !ctx.s.meta.observer) ctx.ticker(`${ctx.stateName(ally)} recusa o chamado às armas${breaks && !c.bloc ? `: a ${c.why} se desfaz` : ''}.`, { kind: 'war', id: w.id }, 2, true);
}

/** ali-2: `caller` calls `ally` into `w`. The AI answers at once; the player gets the event. */
export function callAlly(ctx: Ctx, w: War, caller: StateId, ally: StateId): { ok: boolean; joined?: boolean; text: string } {
  const row = callRows(ctx, w, caller).find((r) => r.id === ally);
  if (!row) return { ok: false, text: `${ctx.stateName(ally)} não pode ser chamado nesta guerra.` };
  if (row.state === 'pending') return { ok: false, text: `${ctx.stateName(ally)} ainda não respondeu.` };
  if (row.state === 'refused') return { ok: false, text: `${ctx.stateName(ally)} recusou há pouco; pode ser chamado de novo em ${row.retry} meses.` };
  const f = frame(w, caller)!;
  if (row.player) {
    record(w, { by: caller, ally, turn: ctx.turn, result: 'pending' });
    pushSystemEvent(
      ctx,
      ally,
      {
        id: 'system.call_to_arms',
        kind: 'crisis',
        title: `Chamado às armas: ${ctx.stateName(caller)}`,
        text: `${ctx.stateName(caller)} invoca a ${row.why} e pede que ${ctx.stateName(ally)} entre na ${w.name.toLowerCase()} contra ${ctx.stateName(f.enemy)}. ${row.will.breaks ? `É uma guerra defensiva: recusar desfaz a ${row.why}.` : 'É uma guerra ofensiva deles: recusar não desfaz o tratado, mas esfria a relação.'} Se o prazo vencer sem resposta, conta como recusa.`,
        image: 'battle',
        choices: [
          { id: 'honor', label: 'Honrar o compromisso', effects: [['state.prestige', 3]], fx: `entra na guerra ao lado de ${ctx.stateName(caller)}` },
          { id: 'decline', label: row.will.breaks && !row.bloc ? `Recusar (a ${row.why} se desfaz)` : 'Recusar', effects: [], default: true, fx: row.will.breaks && !row.bloc ? `${row.why} encerrada · prestígio −${ctx.bal.allies.refusePrestige} · se o prazo vencer, conta como recusa` : 'relação esfria · se o prazo vencer, conta como recusa' },
        ],
        anchors: row.bloc ? [w.id, caller, row.bloc] : [w.id, caller],
      },
      { $THIS: ally, $FROM: caller, $TARGET: w.id } as never,
    );
    return { ok: true, text: `${ctx.stateName(caller)} chama ${ctx.stateName(ally)} às armas.` };
  }
  if (row.will.joins) {
    joinWar(ctx, w.id, ally, f.side, row.why);
    record(w, { by: caller, ally, turn: ctx.turn, result: 'joined' });
    return { ok: true, joined: true, text: `${ctx.stateName(ally)} atende ao chamado e entra na guerra (${row.why}).` };
  }
  record(w, { by: caller, ally, turn: ctx.turn, result: 'refused' });
  refuseCall(ctx, w, caller, ally, row, row.will.breaks);
  return { ok: true, joined: false, text: `${ctx.stateName(ally)} recusa o chamado${row.will.breaks && !row.bloc ? `; a ${row.why} se desfaz` : ''}.` };
}

/** the player's answer to a call (hooks.ts) */
export function answerCall(ctx: Ctx, w: War, caller: StateId, ally: StateId, honour: boolean, bloc?: string): void {
  const call = [...(w.calls ?? [])].reverse().find((c) => c.ally === ally && c.by === caller && c.result === 'pending');
  const side = sideOf(w, caller);
  // a law passed since the call keeps it out: honouring is no longer possible (spec 0.17.0 leg-5)
  if (honour && side && !joinWarLock(ctx, ally, side === 'att' ? w.attackers : w.defenders, side)) {
    joinWar(ctx, w.id, ally, side);
    if (call) call.result = 'joined';
    return;
  }
  if (call) call.result = 'refused';
  else record(w, { by: caller, ally, turn: ctx.turn, result: 'refused' });
  const f = frame(w, caller);
  const treaty = callCandidates(ctx, caller, f?.enemy ?? w.leaders[0], side ?? 'def').find((c) => c.id === ally);
  const breaks = side === 'def' && !!treaty && treaty.treaty !== 'confederation' && treaty.treaty !== 'pact';
  refuseCall(ctx, w, caller, ally, treaty ?? { id: ally, treaty: 'alliance', why: 'aliança', ...(bloc ? { bloc } : {}) }, breaks);
}

/** ali-2: the AI's rule — at the start and each month, each side's AI leader calls the partners that would come:
 *  all of them in a defensive war; in an offensive one only when not clearly stronger, or when losing */
export function aiCalls(ctx: Ctx, w: War): void {
  if (w.civil) return;
  const A = ctx.bal.allies;
  for (const side of ['def', 'att'] as const) {
    const leader = side === 'att' ? w.leaders[0] : w.leaders[1];
    if (!ctx.exists(leader) || (ctx.isPlayer(leader) && !ctx.s.meta.observer && !ctx.s.meta.autopilot)) continue;
    const f = frame(w, leader);
    if (!f) continue;
    if (side === 'att') {
      const power = (xs: StateId[]) => xs.reduce((t, x) => t + (ctx.exists(x) ? militaryStrength(ctx, x) : 0), 0);
      const ours = power(f.sides.mine);
      const theirs = power(f.sides.theirs);
      const losing = w.warScore < -A.callScoreBelow;
      if (ours >= A.callAboveRatio * theirs && !losing) continue;
    }
    for (const r of callRows(ctx, w, leader)) if (r.state === 'open' && r.will.joins) callAlly(ctx, w, leader, r.id);
  }
}
