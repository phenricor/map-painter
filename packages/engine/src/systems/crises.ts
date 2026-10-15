// Spec 0.10.0 cri-1..cri-7: the diplomatic plays become crises with a ladder. A demand is a note; it can rise to an
// ultimatum (3 months), to mobilization and to war. Each month each side raises, holds, backs down or offers a
// compromise; backing down costs more at each step and with a belligerent people; the tension can set off a war on its
// own; and a crisis with no decision ends in 12 months. The weight of a demand (the share of the target asked, up to
// the whole state) sets its infamy, its tension and how hard the target resists. No parallel system: `plays.ts` keeps
// the sides, the protector and the outcomes; this file is the ladder.
import type { CrisisChoice, DiploPlay, GameState, StateId, WarGoal } from '@mp/shared';
import { Ctx as CtxClass, type Ctx } from '../ctx';
import { provinceProduction } from './economy';
import { effectiveOpinion, moveOpinion, retreatMult } from './opinion';
import { demandInfamyMult, isRival } from './rivals';
import { interestIn, levelRank, regionOf } from './regions';
import { backDown, concedePlay, demandedProvinces, sidePower, startPlay, toWar } from './plays';
import { mobilize } from './war';
import { groupOf } from './population';
import { militaryStrength } from './rank';
import { pushSystemEvent } from './events';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const STEP_PT = ['', 'Nota', 'Ultimato', 'Mobilização', 'Guerra'] as const;
export const crisesOn = (ctx: Ctx) => !!ctx.bal.features.crises;

/** cri-1b: the share of the target a demand asks (population and output, the capital counting double), 0..1 */
export function demandWeight(ctx: Ctx, by: StateId, target: StateId, goal: WarGoal): number {
  if (goal.annex) return 1;
  if (goal.kind === 'vassalize') return 0.5;
  if (goal.kind !== 'conquer' && goal.kind !== 'liberate' && goal.kind !== 'unify') return 0.05;
  const ps = demandedProvinces(ctx, by, target, goal);
  if (!ps.length) return 0.05;
  let pop = 0;
  let out = 0;
  let popAll = 0;
  let outAll = 0;
  for (const pid of ctx.provincesOf(target)) {
    const p = ctx.s.provinces[pid];
    const k = p.capitalOf === target ? 2 : 1;
    const o = provinceProduction(ctx, pid);
    popAll += p.population * k;
    outAll += o * k;
    if (ps.includes(pid)) {
      pop += p.population * k;
      out += o * k;
    }
  }
  return Math.round(clamp((pop / Math.max(1, popAll) + out / Math.max(1e-6, outAll)) / 2, 0, 1) * 100) / 100;
}

/** cri-1b: the opening cost of a demand, before it is made (for the preview and for `openCrisis`) */
export function openingCosts(ctx: Ctx, by: StateId, target: StateId, goal: WarGoal) {
  const C = ctx.bal.crises;
  const w = demandWeight(ctx, by, target, goal);
  const territorial = goal.kind === 'conquer' || goal.kind === 'vassalize' || !!goal.annex;
  let infamy = territorial ? C.infamyBase + C.infamyWeight * w : 0;
  if (territorial && goal.kind === 'conquer') {
    const ps = demandedProvinces(ctx, by, target, goal);
    const own = ps.length ? ps.filter((p) => ctx.s.provinces[p].cores.includes(by)).length / ps.length : 0;
    infamy *= 1 - (1 - C.ownCores) * own;
  }
  infamy *= demandInfamyMult(ctx, by, target);
  return {
    weight: w,
    infamy: Math.round(infamy * 10) / 10,
    tension: Math.round(C.tensionBase + C.tensionWeight * w),
    opinion: Math.round(C.opinionBase + C.opinionWeight * w),
    annexBlock: goal.annex ? annexDemandBlock(ctx, by, target) : null,
  };
}

/** cri-1b: full annexation needs the rule, and never the player's state */
export function annexDemandBlock(ctx: Ctx, by: StateId, target: StateId): string | null {
  if (!ctx.s.settings.totalAnnexation) return 'A anexação total está desligada nas configurações da partida.';
  if (ctx.isPlayer(target) && !ctx.s.meta.observer) return 'O Estado do jogador não pode ser anexado.';
  if (by === target) return 'Alvo inválido.';
  return null;
}

/** spec 0.14.1 anx-1: a state gives itself up whole only to a power of a close culture, and only when someone else
 *  threatens it (a war, or a hostile and stronger neighbour). The demander's own strength is never the threat. */
export function annexConsent(ctx: Ctx, by: StateId, target: StateId): { kin: boolean; threat: StateId | null; ok: boolean } {
  const A = ctx.s.states[by];
  const T = ctx.s.states[target];
  if (!A || !T) return { kin: false, threat: null, ok: false };
  const g = groupOf(ctx, T.primaryCulture);
  const kin = A.primaryCulture === T.primaryCulture || A.acceptedCultures.includes(T.primaryCulture) || (!!g && g === groupOf(ctx, A.primaryCulture));
  const C = ctx.bal.crises;
  const friends = new Set([by, ...ctx.allies(by), ...(A.vassals ?? [])]);
  if (A.overlord) friends.add(A.overlord);
  const third = (x: StateId) => !friends.has(x) && x !== target && ctx.s.states[x]?.overlord !== by;
  let threat: StateId | null = null;
  for (const w of ctx.warsOf(target)) {
    const foes = w.attackers.includes(target) ? w.defenders : w.attackers;
    threat = foes.slice().sort().find(third) ?? null;
    if (threat) break;
  }
  if (!threat) {
    const mine = militaryStrength(ctx, target);
    threat =
      ctx
        .liveStates()
        .slice()
        .sort()
        .find((x) => third(x) && ctx.relation(x, target) <= C.annexThreatRelation && militaryStrength(ctx, x) >= C.annexThreatRatio * mine && (ctx.neighbors(target).includes(x) || ctx.reachable(x, target))) ?? null;
  }
  return { kin, threat, ok: kin && !!threat };
}

/** called by `startPlay` once the play exists: the ladder starts at the note, with the opening costs */
export function openCrisis(ctx: Ctx, play: DiploPlay): void {
  if (!crisesOn(ctx)) return;
  const c = openingCosts(ctx, play.by, play.target, play.goal);
  const A = ctx.s.states[play.by];
  play.step = 1;
  play.stepTurn = ctx.turn;
  play.weight = c.weight;
  play.tension = c.tension;
  play.expiresTurn = ctx.turn + ctx.bal.crises.expireMonths;
  play.deadlineTurn = ctx.turn + ctx.bal.crises.expireMonths;
  if (c.infamy) A.infamy = clamp(A.infamy + c.infamy, 0, 100);
  moveOpinion(ctx, play.target, c.opinion - ctx.bal.opinion.demanded, `exigência de ${A.name}`);
}

/** cri-3: what backing down costs `who` now (prestige, legitimacy) */
export function retreatCost(ctx: Ctx, play: DiploPlay, who: StateId): { prestige: number; legitimacy: number } {
  const C = ctx.bal.crises;
  const i = (play.step ?? 1) - 1;
  const other = who === play.by ? play.target : play.by;
  const m = retreatMult(ctx, who) * (isRival(ctx, who, other) ? C.retreatRival : 1);
  return { prestige: Math.round(C.retreatPrestige[i] * m), legitimacy: Math.round(C.retreatLegitimacy[i] * m) };
}

/** the challenger's share of the power on both sides (0..1) */
export function oddsOf(ctx: Ctx, play: DiploPlay): number {
  const { att, def } = sidePower(ctx, play);
  return att / Math.max(1e-6, att + def);
}

/** cri-2: one step up the ladder (4 is war) */
export function raiseStep(ctx: Ctx, play: DiploPlay): void {
  if (play.status !== 'open') return;
  const C = ctx.bal.crises;
  const step = (play.step ?? 1) + 1;
  if (step >= 4) return toWar(ctx, play);
  play.step = step as 2 | 3;
  play.stepTurn = ctx.turn;
  play.tension = clamp((play.tension ?? 0) + 10, 0, 100);
  const A = ctx.stateName(play.by);
  const T = ctx.stateName(play.target);
  if (step === 2) {
    for (const n of ctx.neighbors(play.target)) if (n !== play.by && ctx.exists(n)) ctx.addRelation(play.by, n, C.ultimatumRelations);
    ctx.chronicle('news', [play.by, play.target], `${A} dá um ultimato a ${T}: ${play.demand}, em ${C.ultimatumMonths} meses.`, { play: play.id }, 2);
  } else {
    mobilize(ctx, play.by, true);
    ctx.chronicle('news', [play.by, play.target], `${A} mobiliza o exército contra ${T}.`, { play: play.id }, 3);
  }
  ctx.ticker(`Crise: ${A} × ${T} — ${STEP_PT[step]}.`, { kind: 'state', id: play.target }, 2, ctx.isPlayer(play.by) || ctx.isPlayer(play.target));
}

/** cri-3: the challenger backs down at the step's price */
export function crisisBackDown(ctx: Ctx, play: DiploPlay, note?: string): void {
  if (play.status !== 'open') return;
  const c = retreatCost(ctx, play, play.by);
  const A = ctx.s.states[play.by];
  A.legitimacy = clamp(A.legitimacy - c.legitimacy, 0, 100);
  backDown(ctx, play, note, c.prestige);
  demobilize(ctx, play);
}

/** cri-5: no decision in 12 months: both stand down, with no price */
export function expireCrisis(ctx: Ctx, play: DiploPlay): void {
  if (play.status !== 'open') return;
  play.status = 'expired';
  ctx.s.states[play.by].flags.last_play_turn = ctx.turn;
  ctx.s.stats.playsPeaceful = (ctx.s.stats.playsPeaceful ?? 0) + 1;
  demobilize(ctx, play);
  ctx.chronicle('news', [play.by, play.target], `A crise entre ${ctx.stateName(play.by)} e ${ctx.stateName(play.target)} se esvazia sem acordo.`, { play: play.id }, 1);
}

function demobilize(ctx: Ctx, play: DiploPlay): void {
  for (const x of [play.by, play.target]) if (ctx.exists(x) && !ctx.atWar(x) && ctx.s.states[x].army.mobilized) mobilize(ctx, x, false);
}

/** cri-5: the compromise: half the demand (half the provinces, or an indemnity), with no price for either side */
function compromise(ctx: Ctx, play: DiploPlay): void {
  concedePlay(ctx, play, true);
  demobilize(ctx, play);
}

/** does the side that did not propose accept a compromise? (AI rule: the weaker side takes it) */
function acceptsCompromise(ctx: Ctx, play: DiploPlay, who: StateId): boolean {
  const p = oddsOf(ctx, play);
  return who === play.by ? p < ctx.bal.crises.raiseAbove : p >= 1 - ctx.bal.crises.raiseAbove;
}

/** cri-6: the challenger's move by the AI rule (also the Foreign minister's, with the portfolio autonomous) */
export function challengerMove(ctx: Ctx, play: DiploPlay): CrisisChoice {
  const C = ctx.bal.crises;
  const p = oddsOf(ctx, play);
  const months = ctx.turn - (play.stepTurn ?? play.startTurn);
  const step = play.step ?? 1;
  if (p < C.backBelow) return 'back';
  const peopleWilling = effectiveOpinion(ctx, play.by) > -30;
  if (p > C.raiseAbove && peopleWilling) {
    // the note stands a month, the ultimatum its deadline, the mobilization two months
    if (step === 1 && months >= 1) return 'raise';
    if (step === 2 && months >= C.ultimatumMonths) return 'raise';
    if (step === 3 && months >= 2) return 'raise';
    return 'hold';
  }
  if (months >= 2 && !(play.refused ?? []).includes(play.by)) return 'compromise';
  if (step >= 2 && months >= C.ultimatumMonths) return p >= 0.5 && peopleWilling ? 'raise' : 'back';
  return 'hold';
}

/** cri-6: the target's move by the AI rule */
export function targetMove(ctx: Ctx, play: DiploPlay): CrisisChoice {
  const C = ctx.bal.crises;
  const p = oddsOf(ctx, play);
  const w = play.weight ?? 0.05;
  let need = w >= 1 ? C.annexYield : w > C.heavyWeight ? C.heavyYield : C.yieldAbove;
  // spec 0.10.0 col-1: an unequal treaty is yielded more easily (the gunboat), and again more easily by a state that
  // already gave one (most favoured nation: a shorter crisis, a high acceptance)
  const colonial = play.origin === 'unequal_treaty' || play.origin === 'opium';
  if (colonial) need *= ctx.s.diplomacy.treaties.some((t) => t.type === 'unequal' && t.members[1] === play.target) ? ctx.bal.colonial.mfnYield : ctx.bal.colonial.unequalYield;
  if (colonial && p > need) return 'concede';
  if (play.goal.annex) {
    const T = ctx.s.states[play.target];
    const small = T.tier === 'minor' && (!!T.overlord || ctx.allies(play.target).length === 0);
    if (!small || !annexConsent(ctx, play.by, play.target).ok) return 'hold';
  }
  if (p > need && (play.step ?? 1) >= 2) return 'concede';
  if (p > need && w <= C.heavyWeight && (play.step ?? 1) >= 1 && (play.def.length === 1 && play.protector?.choice !== 'intervene')) return 'concede';
  if ((play.step ?? 1) === 3 && p > C.raiseAbove && !(play.refused ?? []).includes(play.target)) return 'compromise';
  return 'hold';
}

/** whether a side moves by the AI rule this month (the AI, the observer, or the player's autonomous Foreign minister) */
function byRule(ctx: Ctx, id: StateId): boolean {
  if (!ctx.isPlayer(id) || ctx.s.meta.observer || ctx.s.meta.autopilot) return true;
  return ctx.s.states[id]?.cabinet?.portfolios['foreign.crises'] === 'auto';
}

/** apply one side's choice; returns true when the crisis ended */
export function applyCrisisChoice(ctx: Ctx, play: DiploPlay, who: StateId, choice: CrisisChoice): boolean {
  if (play.status !== 'open') return true;
  const challenger = who === play.by;
  switch (choice) {
    case 'back':
      if (challenger) crisisBackDown(ctx, play);
      else concedeAsTarget(ctx, play);
      return true;
    case 'concede':
      if (challenger) crisisBackDown(ctx, play);
      else concedeAsTarget(ctx, play);
      return true;
    case 'raise':
      if (challenger) raiseStep(ctx, play);
      else {
        // the target answers in kind: it mobilizes, and the tension rises
        mobilize(ctx, play.target, true);
        play.tension = clamp((play.tension ?? 0) + 10, 0, 100);
      }
      return play.status !== 'open';
    case 'compromise': {
      const other = challenger ? play.target : play.by;
      const accepts = byRule(ctx, other) ? acceptsCompromise(ctx, play, other) : false;
      if (accepts) {
        compromise(ctx, play);
        return true;
      }
      (play.refused ??= []).push(who);
      return false;
    }
    default:
      return false;
  }
}

function concedeAsTarget(ctx: Ctx, play: DiploPlay): void {
  ctx.s.pendingEvents = ctx.s.pendingEvents.filter((pe) => !(pe.event.id === 'system.play_demand' && pe.event.anchors[0] === play.id));
  concedePlay(ctx, play);
  demobilize(ctx, play);
}

/** cri-2..cri-6: one month of a crisis */
export function crisisMonth(ctx: Ctx, play: DiploPlay): void {
  const C = ctx.bal.crises;
  if (play.step === undefined) {
    play.step = 1;
    play.stepTurn = play.startTurn;
    play.tension = play.tension ?? C.tensionBase;
    play.expiresTurn = play.expiresTurn ?? play.startTurn + C.expireMonths;
  }
  if (ctx.turn >= (play.expiresTurn ?? Infinity)) return expireCrisis(ctx, play);
  const backers = play.att.length + play.def.length - 2;
  play.tension = clamp((play.tension ?? 0) + C.tensionPerStep * (play.step - 1) + C.tensionPerBacker * backers - C.tensionDecay, 0, 100);
  // an incident sets off the war on its own
  if ((play.tension ?? 0) > C.incidentAbove && ctx.rng(`crisis:${play.id}`).chance(((play.tension ?? 0) - C.incidentAbove) / 100)) {
    ctx.chronicle('news', [play.by, play.target], `Um incidente na fronteira entre ${ctx.stateName(play.by)} e ${ctx.stateName(play.target)} acende a guerra.`, { play: play.id }, 3);
    return toWar(ctx, play);
  }
  // the target first (it may yield), then the challenger
  if (byRule(ctx, play.target) && applyCrisisChoice(ctx, play, play.target, targetMove(ctx, play))) return;
  if (byRule(ctx, play.by)) applyCrisisChoice(ctx, play, play.by, challengerMove(ctx, play));
  // min-2 foreign.crises "com permissão": the minister's move becomes a decision due by the end of the month
  const me = ctx.player;
  if (play.status === 'open' && (play.by === me || play.target === me) && !byRule(ctx, me) && ctx.s.states[me]?.cabinet?.portfolios['foreign.crises'] === 'ask') askMove(ctx, play);
}

export const CHOICE_PT: Record<CrisisChoice, string> = { raise: 'Subir', hold: 'Manter', back: 'Recuar', compromise: 'Propor compromisso', concede: 'Ceder' };

/** min-4: the Foreign minister's one-line advice */
export function ministerAdvice(ctx: Ctx, play: DiploPlay): { choice: CrisisChoice; text: string } {
  const me = ctx.player;
  const challenger = play.by === me;
  let choice = challenger ? challengerMove(ctx, play) : targetMove(ctx, play);
  const p = Math.round((challenger ? oddsOf(ctx, play) : 1 - oddsOf(ctx, play)) * 100);
  // spec 0.10.0 min-3: the ruler's standing orders to the Foreign minister
  const dirs = ctx.s.states[me]?.cabinet?.directives ?? [];
  const step = play.step ?? 1;
  if (dirs.some((d) => d.kind === 'avoid_war') && choice === 'raise' && step >= 2) choice = (play.refused ?? []).includes(me) ? (challenger ? 'back' : 'concede') : 'compromise';
  if (dirs.some((d) => d.kind === 'never_yield') && (choice === 'back' || choice === 'concede' || choice === 'compromise') && p >= ctx.bal.crises.neverYieldBelow) choice = 'hold';
  const why = choice === 'raise' ? `temos ${p}% da força: podemos subir` : choice === 'back' ? `só ${p}% da força: melhor recuar agora` : choice === 'concede' ? `só ${p}% da força: ceder sai mais barato que a guerra` : choice === 'compromise' ? `com ${p}% da força, um meio-termo salva a face` : `${p}% da força: manter e esperar`;
  return { choice, text: `${CHOICE_PT[choice]}: ${why}.` };
}

function askMove(ctx: Ctx, play: DiploPlay): void {
  const me = ctx.player;
  if (ctx.s.pendingEvents.some((pe) => pe.event.id === 'system.crisis_move' && pe.event.anchors[0] === play.id)) return;
  const other = ctx.stateName(play.by === me ? play.target : play.by);
  const adv = ministerAdvice(ctx, play);
  const challenger = play.by === me;
  const cost = retreatCost(ctx, play, me);
  const ids: CrisisChoice[] = challenger ? ['raise', 'hold', 'compromise', 'back'] : ['concede', 'hold', 'compromise', 'raise'];
  pushSystemEvent(ctx, me, {
    id: 'system.crisis_move',
    kind: 'crisis',
    title: `Crise com ${other}: ${STEP_PT[play.step ?? 1]}`,
    text: `O ministro do Exterior pede a decisão deste mês. Parecer: ${adv.text}`,
    image: 'palace',
    choices: ids.map((c) => ({
      id: c,
      label: c === 'raise' && !challenger ? 'Mobilizar em resposta' : c === 'raise' && (play.step ?? 1) === 3 ? 'Ir à guerra' : CHOICE_PT[c],
      effects: [],
      default: c === 'hold',
      fx: c === 'back' && challenger ? `prestígio −${cost.prestige}${cost.legitimacy ? ` · legitimidade −${cost.legitimacy}` : ''}` : c === adv.choice ? 'o que o ministro aconselha' : undefined,
    })),
    anchors: [play.id],
    expiresInTurns: 1,
  });
}

/** the player's move in a crisis it is a party to */
export function playerCrisisAct(ctx: Ctx, playId: string, choice: CrisisChoice): { ok: boolean; text: string } {
  const me = ctx.player;
  const play = (ctx.s.diplomacy.plays ?? []).find((p) => p.id === playId && p.status === 'open' && (p.by === me || p.target === me));
  if (!play) return { ok: false, text: 'Crise inexistente.' };
  if (choice === 'raise' && play.by === me && (play.step ?? 1) === 3) {
    const st = ctx.s.states[me];
    if (st.army.size <= 0) return { ok: false, text: 'Sem exército para a guerra.' };
  }
  const before = play.step;
  const ended = applyCrisisChoice(ctx, play, me, choice);
  if (choice === 'compromise' && !ended) return { ok: false, text: `${ctx.stateName(me === play.by ? play.target : play.by)} recusa o compromisso.` };
  if (ended) return { ok: true, text: play.status === 'war' ? 'A crise vira guerra.' : 'A crise terminou.' };
  return { ok: true, text: choice === 'raise' && play.by === me ? `Crise: ${STEP_PT[play.step ?? 1]}.` : choice === 'raise' ? 'Mobilizamos em resposta.' : before === play.step ? 'Mantemos a posição.' : 'Feito.' };
}

/** cri-4: a power with a high stake in the region leans toward the target as the demand grows */
export function supportLean(ctx: Ctx, g: StateId, play: DiploPlay): number {
  if (!crisesOn(ctx)) return 0;
  const lv = interestIn(ctx, g, regionOf(ctx, ctx.s.states[play.target].capital)).level;
  return levelRank(lv) >= 3 ? ctx.bal.crises.supportWeight * (play.weight ?? 0) : 0;
}

/** cri-7: a crisis opened by an event or the Director (an incident, a succession, a colonial clash, the oriental one) */
export function openScriptedCrisis(ctx: Ctx, origin: NonNullable<DiploPlay['origin']>, by: StateId | undefined, target: StateId | undefined): DiploPlay | null {
  if (!crisesOn(ctx) || !by || !target || !ctx.exists(by) || !ctx.exists(target)) return null;
  const play = startPlay(ctx, by, target, { kind: 'humiliate', by, target }, { scripted: true });
  if (play) play.origin = origin;
  return play;
}

// ------------------------------------------------------------------ spec 0.19.0 crs-1: what each way out changes
/**
 * Before the player answers a crisis: what ceding and what the compromise would actually do, side by side — the
 * provinces, the money, the prestige, the treaties — measured by running them on a copy of the world. Pure.
 */
export function crisisOutcomes(s: GameState, playId: string, player: StateId): { concede: string[]; compromise: { lines: string[]; accepts: boolean } } | null {
  const ctx0 = new CtxClass(s);
  const play0 = s.diplomacy.plays?.find((p) => p.id === playId);
  if (!play0 || play0.status !== 'open') return null;
  const other = player === play0.by ? play0.target : play0.by;
  const run = (partial: boolean): string[] => {
    const copy = structuredClone(s);
    const ctx = new CtxClass(copy);
    const play = copy.diplomacy.plays!.find((p) => p.id === playId)!;
    concedePlay(ctx, play, partial);
    const out: string[] = [];
    const name = (id: StateId) => ctx0.stateName(id);
    // land, by who loses it
    const moved = Object.keys(s.provinces)
      .sort()
      .filter((p) => copy.provinces[p]?.owner !== s.provinces[p].owner);
    if (moved.length) out.push(`${name(s.provinces[moved[0]].owner)} cede ${moved.map((p) => ctx0.provinceName(p)).join(', ')} a ${name(copy.provinces[moved[0]].owner)}`);
    for (const id of [play0.target, play0.by]) {
      const a = s.states[id];
      const b = copy.states[id];
      if (!a || !b) continue;
      const dt = Math.round(b.treasury - a.treasury);
      if (dt) out.push(`${name(id)}: tesouro ${dt > 0 ? '+' : '−'}${Math.abs(dt)}`);
      const dp = Math.round(b.prestige - a.prestige);
      if (dp) out.push(`${name(id)}: prestígio ${dp > 0 ? '+' : '−'}${Math.abs(dp)}`);
      if (b.overlord && b.overlord !== a.overlord) out.push(`${name(id)} vira protetorado de ${name(b.overlord)}`);
    }
    const before = new Set(s.diplomacy.treaties.map((t) => t.id));
    for (const t of copy.diplomacy.treaties) if (!before.has(t.id) && t.members.includes(play0.by) && t.members.includes(play0.target)) out.push(t.type === 'truce' ? 'trégua de 5 anos entre os dois' : t.type === 'unequal' ? 'tratado desigual (portos de tratado)' : `tratado: ${t.type}`);
    // the grudge the loser keeps
    const grudge = (x: GameState) => (x.diplomacy.grievances ?? []).reduce((t, g) => t + (g.from === play0.target && g.to === play0.by ? g.value : 0), 0);
    const g0 = grudge(s);
    const g1 = grudge(copy);
    if (g1 - g0 >= 1) out.push(`${name(play0.target)} guarda rancor de ${name(play0.by)} (+${Math.round(g1 - g0)})`);
    return out;
  };
  return { concede: player === play0.target ? run(false) : [], compromise: { lines: run(true), accepts: acceptsCompromise(ctx0, play0, other) } };
}
