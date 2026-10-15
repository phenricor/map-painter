// Diplomatic plays (docs/11 § 5.3): before an offensive war between sovereign states, the aggressor makes a demand
// with a three-month deadline. The target, its protector and the powers with interest in the region take a side at
// once (docs/11 § 4.3: nobody waits for its turn to react to a direct threat). At the deadline the weaker side usually
// yields — the aggressor backs down or the target concedes — and only a standoff becomes a war, with the sides formed.
import { concedeColonial } from './colonial';
import { moveOpinion, rivalGained } from './opinion';
import { annexConsent, crisisMonth, openCrisis, openingCosts, supportLean } from './crises';
import { supportersAgainst } from './treaties';
import { demandInfamyMult, victoryMult } from './rivals';
import { onAggression } from './congress';
import { addPressure } from './tech';
import type { DiploPlay, StateId, WarGoal } from '@mp/shared';
import { addMonths } from '@mp/shared';
import type { Ctx } from '../ctx';
import { stateGdp } from './gdp';
import { collectReach } from './economy';
import { declareWar, declarationInfamy, joinWar, canHold, isRebel, provinceInfamy, termCost, vassalizeInfamy } from './war';
import { addGrievance } from './grievance';
import { commitmentAct } from './commitments';
import { warBlocked } from './factions';
import { addTreaty } from './diplomacy';
import { transferProvince } from './territory';
import { pushSystemEvent } from './events';
import { subregionName, subregionOf } from './regions';
import { defensiveCoalition, offensiveCoalition, power } from '../ai/ai';
import { hasInterestIn, interestsOf, neighbourhoodShare, regionOf } from './regions';
import { credibilityOf, leaveSphere, protectorShield } from './spheres';
import { nationCores } from './nations';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function openPlays(ctx: Ctx): DiploPlay[] {
  return (ctx.s.diplomacy.plays ?? []).filter((p) => p.status === 'open');
}

export function playOf(ctx: Ctx, a: StateId, b: StateId): DiploPlay | undefined {
  return openPlays(ctx).find((p) => (p.by === a && p.target === b) || (p.by === b && p.target === a));
}

/** provinces a play for conquest asks for: named ones, or the target's provinces the aggressor has cores on or wants,
 * that it could hold (border or coast), at most three */
export function demandedProvinces(ctx: Ctx, by: StateId, target: StateId, goal: WarGoal): string[] {
  // spec 0.10.0 cri-1b: the whole state, or any selection (the weight prices it); before, at most three
  if (goal.annex) return ctx.provincesOf(target);
  const cap = ctx.bal.features.crises ? Infinity : 3;
  // provinces the demander chose: only the target's, only what it could hold (a selection holds as a block)
  if (goal.provinces?.length) {
    const chosen = new Set(goal.provinces.filter((p) => ctx.s.provinces[p]?.owner === target));
    return [...chosen].filter((p) => canHold(ctx, p, by, chosen)).slice(0, cap);
  }
  const wanted = wantedBy(ctx, by);
  if (goal.nation) for (const p of nationCores(ctx, goal.nation)) wanted.add(p);
  const own = ctx.provincesOf(target);
  const pick = own.filter((p) => (ctx.s.provinces[p].cores.includes(by) || wanted.has(p)) && canHold(ctx, p, by));
  return pick
    .sort((a, b) => ctx.s.provinces[b].development - ctx.s.provinces[a].development || (a < b ? -1 : 1))
    .slice(0, 3);
}

/** provinces a state's ambition names (the AI's, or the player's active ones) */
function wantedBy(ctx: Ctx, by: StateId): Set<string> {
  const ids = ctx.isPlayer(by) ? ctx.s.ambitions.player.filter((a) => a.status === 'active').map((a) => a.id) : ctx.s.ambitions.ai[by] ? [ctx.s.ambitions.ai[by].id] : [];
  const out = new Set<string>();
  for (const id of ids) for (const p of ctx.content.ambitions.find((a) => a.id === id)?.targets ?? []) out.add(ctx.resolveProvince(p));
  return out;
}

/** indemnity the target pays when a demand falls back to money (`months` of its income, up to its treasury) */
function indemnityAmount(ctx: Ctx, target: StateId, months: number): number {
  const T = ctx.s.states[target];
  return Math.max(0, Math.round(Math.min(Math.max(0, T.treasury), Math.max(1, T.income) * months)));
}

/**
 * What a demand would ask, before it is made (docs/specs/0.4.2, "Exigir o quê?"): the text the target and the powers
 * will read, the provinces the demander could ask for (pre-picked: its cores and its ambition's targets), and what
 * yielding or resisting brings.
 */
export function playPreview(ctx: Ctx, by: StateId, target: StateId, goal: WarGoal) {
  const T = ctx.s.states[target];
  const wanted = wantedBy(ctx, by);
  const picked = new Set(demandedProvinces(ctx, by, target, goal));
  const holdable = ctx
    .provincesOf(target)
    .filter((p) => canHold(ctx, p, by))
    .map((p) => {
      const pr = ctx.s.provinces[p];
      return { id: p, name: pr.name, core: pr.cores.includes(by), wanted: wanted.has(p), development: Math.round(pr.development * 10) / 10, selected: picked.has(p), region: subregionOf(ctx, p) };
    })
    .sort((a, b) => Number(b.selected) - Number(a.selected) || Number(b.core) - Number(a.core) || Number(b.wanted) - Number(a.wanted) || b.development - a.development || (a.id < b.id ? -1 : 1));
  const max = ctx.bal.features.crises ? holdable.length : 3;
  // 0.17.2: a region at once — the target's provinces there that the demander can hold (a real region, with 2 or more)
  const byRegion = new Map<string, string[]>();
  for (const c of holdable) if (!c.region.startsWith('p:')) byRegion.set(c.region, [...(byRegion.get(c.region) ?? []), c.id]);
  const regions = [...byRegion.entries()]
    .filter(([, ids]) => ids.length >= 2 && ids.length <= max)
    .map(([rid, ids]) => ({ id: rid, name: subregionName(ctx, rid), provinces: ids, held: ctx.provincesOf(target).filter((p) => subregionOf(ctx, p) === rid).length, selected: ids.every((x) => picked.has(x)) }))
    .sort((a, b) => b.provinces.length - a.provinces.length || (a.id < b.id ? -1 : 1));
  const candidates = holdable.slice(0, ctx.bal.features.crises ? 60 : 12);
  const yields: string[] = [];
  let note: string | undefined;
  switch (goal.kind) {
    case 'conquer': {
      const ps = [...picked];
      if (ps.length) yields.push(`${ctx.stateName(target)} cede ${ps.map((p) => ctx.provinceName(p)).join(', ')}`);
      else {
        yields.push(`indenização de ${indemnityAmount(ctx, target, 8)}`);
        note = candidates.length
          ? 'Nenhuma província escolhida: a exigência vira indenização.'
          : `Você não consegue segurar nenhuma província de ${ctx.stateName(target)} (é preciso fronteira ou alcance pelo mar): a exigência vira indenização.`;
      }
      break;
    }
    case 'vassalize':
      yields.push(`${ctx.stateName(target)} vira seu protetorado`);
      break;
    default:
      yields.push(`indenização de ${indemnityAmount(ctx, target, 6)}`, 'desculpas públicas');
  }
  yields.push(`prestígio +${Math.round(ctx.bal.plays.yieldPrestige * 0.7)}`, 'trégua de 5 anos');
  // spec 0.10.0 cri-1b: what the selection weighs, costs and how likely the target is to yield
  let crisis: undefined | { weight: number; infamy: number; tension: number; opinion: number; odds: number; yields: string; annex: { block: string | null; infamy: number; kin: boolean; threat: string | null } } = undefined;
  if (ctx.bal.features.crises && T) {
    const c = openingCosts(ctx, by, target, goal);
    const att = offensiveCoalition(ctx, by, target);
    const def = defensiveCoalition(ctx, target, by);
    const odds = att / Math.max(1e-6, att + def);
    const C = ctx.bal.crises;
    const need = c.weight >= 1 ? C.annexYield : c.weight > C.heavyWeight ? C.heavyYield : C.yieldAbove;
    const yieldsTxt = odds > need ? 'provável' : odds > need - 0.15 ? 'possível' : c.weight > C.heavyWeight ? 'quase impossível' : 'improvável';
    const a = openingCosts(ctx, by, target, { ...goal, kind: 'conquer', annex: true });
    crisis = { weight: Math.round(c.weight * 100), infamy: c.infamy, tension: c.tension, opinion: c.opinion, odds: Math.round(odds * 100), yields: yieldsTxt, annex: { block: a.annexBlock, infamy: a.infamy, ...annexPreview(ctx, by, target) } };
  }
  return {
    crisis,
    demand: demandText(ctx, by, target, goal),
    candidates,
    regions,
    max,
    yields,
    resists: ctx.bal.features.crises ? `abre uma crise: Nota, Ultimato (${ctx.bal.crises.ultimatumMonths} meses), Mobilização e Guerra. A cada mês cada lado sobe, mantém, recua ou propõe compromisso; recuar custa mais a cada degrau, e sem decisão a crise se esvazia em ${ctx.bal.crises.expireMonths} meses.` : `em ${ctx.bal.plays.months} meses: ${T?.name ?? target} cede se as suas forças passarem de ${ratioPt(ctx.bal.plays.yieldRatio)} : 1; abaixo de ${ratioPt(ctx.bal.plays.backDownRatio)} : 1 você recua; entre os dois, você decide no prazo: recuar ou ir à guerra, com os lados já formados.`,
    note,
    targetName: T?.name ?? target,
  };
}

const ratioPt = (r: number) => String(Math.round(r * 100) / 100).replace('.', ',');

/** What yielding to a demand costs its target, in words (spec 0.5.0 war-4: shown before "Ceder agora"). */
export function concedeLosses(ctx: Ctx, play: DiploPlay): string[] {
  const out: string[] = [];
  switch (play.goal.kind) {
    case 'conquer': {
      const ps = demandedProvinces(ctx, play.by, play.target, play.goal);
      out.push(ps.length ? ps.map((p) => ctx.provinceName(p)).join(', ') : `indenização de ${indemnityAmount(ctx, play.target, 8)}`);
      break;
    }
    case 'vassalize':
      out.push(`vira protetorado de ${ctx.stateName(play.by)}`);
      break;
    default:
      out.push(`indenização de ${indemnityAmount(ctx, play.target, 6)}`, 'desculpas públicas');
  }
  out.push(`prestígio −${ctx.bal.plays.yieldPrestige}`);
  return out;
}

/** The meio-termo the target can offer: an indemnity of four months of income (spec 0.5.0 war-4). */
export function compromiseOffer(ctx: Ctx, play: DiploPlay): { amount: number; ok: boolean; ratio: number; threshold: number; reason: string | null } {
  const amount = indemnityAmount(ctx, play.target, 4);
  const ratio = sidePower(ctx, play).ratio;
  const threshold = ctx.bal.warFlow.compromiseRatio;
  const name = ctx.stateName(play.by);
  const reason = amount <= 0 ? 'Sem dinheiro no tesouro para oferecer.' : ratio >= threshold ? `${name} só aceita um meio-termo com forças abaixo de ${ratioPt(threshold)} : 1 (hoje ${ratioPt(ratio)} : 1).` : null;
  return { amount, ok: !reason, ratio: Math.round(ratio * 100) / 100, threshold, reason };
}

/** The player, target of a demand, yields now or offers the indemnity instead — even after resisting. */
export function playerConcede(ctx: Ctx, me: StateId, playId: string, partial: boolean): { ok: boolean; text: string } {
  const play = openPlays(ctx).find((p) => p.id === playId && p.target === me);
  if (!play) return { ok: false, text: 'Exigência inexistente.' };
  if (partial) {
    const o = compromiseOffer(ctx, play);
    if (!o.ok) return { ok: false, text: o.reason! };
  }
  ctx.s.pendingEvents = ctx.s.pendingEvents.filter((pe) => !(pe.event.id === 'system.play_demand' && pe.event.anchors[0] === play.id));
  concedePlay(ctx, play, partial);
  return { ok: true, text: partial ? `${ctx.stateName(play.by)} aceita a indenização; não haverá guerra.` : `Cedemos a ${ctx.stateName(play.by)}; não haverá guerra.` };
}

/** spec 0.5.0 war-3: the player's demand reaches its deadline without an answer: the player decides. */
function askPlayer(ctx: Ctx, play: DiploPlay, ratio: number): void {
  play.awaiting = true;
  const T = ctx.stateName(play.target);
  const foes = play.def.filter((x) => ctx.exists(x));
  const cost = declarationInfamy(ctx, play.by, play.target, false);
  pushSystemEvent(ctx, play.by, {
    id: 'system.play_deadline',
    kind: 'crisis',
    title: `O prazo a ${T} vence`,
    text: `${T} não cedeu: ${play.demand}. Nossas forças estão ${ratioPt(ratio)} vez${ratio >= 2 ? 'es' : ''} as deles${foes.length > 1 ? `, e ${foes.slice(1).map((x) => ctx.stateName(x)).join(', ')} ${foes.length > 2 ? 'estão' : 'está'} do lado deles` : ''}. Ir à guerra ou recuar: se não decidirmos, recuamos.`,
    image: 'palace',
    choices: [
      { id: 'war', label: 'Ir à guerra', effects: [], fx: `guerra contra ${foes.map((x) => ctx.stateName(x)).join(', ')}${cost.before ? ` · infâmia +${cost.before}` : ''}` },
      { id: 'back', label: 'Recuar', effects: [], default: true, fx: `prestígio −${ctx.bal.plays.backDownPrestige} · se o prazo vencer, esta é a escolha` },
    ],
    anchors: [play.id, play.target],
    expiresInTurns: 3,
  });
}

/** The answer to the deadline event (or its default when it expired). */
export function resolvePlayDecision(ctx: Ctx, play: DiploPlay, choice: string): void {
  if (play.status !== 'open') return;
  play.awaiting = false;
  if (choice === 'war') {
    const blocked = warBlocked(ctx, play.by);
    if (blocked) return backDown(ctx, play, `a exigência cai: ${blocked}`);
    return toWar(ctx, play);
  }
  backDown(ctx, play, play.answered ? undefined : 'decidido por omissão');
}

function demandText(ctx: Ctx, by: StateId, target: StateId, goal: WarGoal): string {
  const T = ctx.stateName(target);
  switch (goal.kind) {
    case 'conquer': {
      if (goal.annex) return `a anexação de ${T} inteiro`;
      const ps = demandedProvinces(ctx, by, target, goal);
      return ps.length ? `a cessão de ${ps.map((p) => ctx.provinceName(p)).join(', ')}` : `uma indenização de ${indemnityAmount(ctx, target, 8)}`;
    }
    case 'vassalize':
      return `que ${T} aceite a proteção de ${ctx.stateName(by)}, como protetorado`;
    case 'liberate':
      return `a libertação de uma nação sob ${T}`;
    case 'independence':
      return `o reconhecimento da independência de ${ctx.stateName(by)}`;
    default:
      return 'reparações e um pedido público de desculpas';
  }
}

/** Starts a play. Returns it, or null (with no side effect) when it cannot be made. */
export function startPlay(ctx: Ctx, by: StateId, target: StateId, goal: WarGoal, opts: { scripted?: boolean } = {}): DiploPlay | null {
  if (!ctx.exists(by) || !ctx.exists(target) || by === target || ctx.atWarWith(by, target) || playOf(ctx, by, target)) return null;
  const T = ctx.s.states[target];
  if (T.tier === 'insurgent' || isRebel(ctx, target)) return null;
  // spec 0.19.0 tre-1: the AI keeps a truce; only the player may push a crisis that ends in breaking one
  // (a scripted crisis — a treaty violated, a rearmament found out — has its own cause and opens anyway)
  if (!opts.scripted && !ctx.isPlayer(by) && ctx.hasTreaty(by, target, 'truce')) return null;
  const play: DiploPlay = {
    id: ctx.uid('play'),
    by,
    target,
    goal,
    demand: demandText(ctx, by, target, goal),
    startTurn: ctx.turn,
    deadlineTurn: ctx.turn + ctx.bal.plays.months,
    att: [by],
    def: [target],
    decided: [],
    status: 'open',
  };
  (ctx.s.diplomacy.plays ??= []).push(play);
  const stats = ctx.s.stats;
  stats.plays = (stats.plays ?? 0) + 1;
  if (T.tier !== 'great_power') {
    if (T.sphereOf) stats.attacksOnProtected = (stats.attacksOnProtected ?? 0) + 1;
    else if (!T.overlord) stats.attacksOnFree = (stats.attacksOnFree ?? 0) + 1;
  }
  ctx.s.states[by].flags.last_play_turn = ctx.turn;
  ctx.chronicle('news', [by, target], `${ctx.stateName(by)} exige de ${T.name} ${play.demand}, com prazo de ${ctx.bal.plays.months} meses.`, { play: play.id }, 3);
  // spec 0.10.0 opi-2: a demand suffered inflames the target's people
  moveOpinion(ctx, target, ctx.bal.opinion.demanded, `exigência de ${ctx.stateName(by)}`);
  // spec 0.10.0 cri-1: the demand opens a crisis (the note), with its weight's costs
  openCrisis(ctx, play);
  // spec 0.7.0 cmp-2
  commitmentAct(ctx, by, 'demand', target);
  ctx.ticker(`Jogada diplomática: ${ctx.stateName(by)} exige de ${T.name} ${play.demand}.`, { kind: 'state', id: target }, 2, ctx.isPlayer(by) || ctx.isPlayer(target));
  // a congress guarantee covers the target: the guarantors take its side (docs/DECISIONS "Congressos")
  onAggression(ctx, by, target, undefined, play);
  // immediate reactions (docs/11 § 4.3)
  protectorReacts(ctx, play);
  // spec 0.10.0 tra-2: a support clause against this target brings the co-signatory to the challenger's side
  for (const x of supportersAgainst(ctx, by, target)) if (!play.att.includes(x) && !play.def.includes(x)) takeSide(ctx, play, x, 'att');
  thirdPartiesReact(ctx, play);
  targetReacts(ctx, play);
  return play;
}

// ------------------------------------------------------------------ reactions
/** pib-15: the yearly GDP the state reaches, in army points (0 without the GDP) */
export function warChest(ctx: Ctx, id: StateId): number {
  if (!ctx.bal.features.gdp || !ctx.exists(id)) return 0;
  return stateGdp(ctx, id).total * 12 * collectReach(ctx, id) * ctx.bal.crises.warChest;
}

export function sidePower(ctx: Ctx, play: DiploPlay): { att: number; def: number; ratio: number } {
  let att = offensiveCoalition(ctx, play.by, play.target);
  let def = defensiveCoalition(ctx, play.target, play.by);
  const counted = new Set([play.by, play.target, ...ctx.allies(play.by), ...ctx.allies(play.target)]);
  for (const x of play.att) if (!counted.has(x)) (att += power(ctx, x) * 0.8), counted.add(x);
  for (const x of play.def) if (!counted.has(x)) (def += power(ctx, x) * 0.8), counted.add(x);
  if (play.protector?.choice === 'intervene' && !counted.has(play.protector.id)) def += power(ctx, play.protector.id) * 0.9;
  // spec 0.10.0 pib-15: the means to sustain a war, the two principals'
  att += warChest(ctx, play.by);
  def += warChest(ctx, play.target);
  return { att, def, ratio: att / Math.max(1, def) };
}

function protectorReacts(ctx: Ctx, play: DiploPlay): void {
  const T = ctx.s.states[play.target];
  const g = T.sphereOf;
  if (!g || g === play.by || !ctx.exists(g)) return;
  play.protector = { id: g, choice: 'pending' };
  if (ctx.isPlayer(g) && !ctx.s.meta.observer) {
    pushSystemEvent(ctx, g, {
      id: 'system.play_protector',
      kind: 'crisis',
      title: `${ctx.stateName(play.by)} ameaça ${T.name}`,
      text: `${ctx.stateName(play.by)} exige de ${T.name}, que está na nossa esfera, ${play.demand}. O prazo é de ${ctx.bal.plays.months} meses. A nossa resposta mostra quanto vale a nossa proteção.`,
      image: 'palace',
      choices: [
        { id: 'intervene', label: 'Intervir: defenderemos o protegido', effects: [] },
        { id: 'mediate', label: 'Mediar um acordo', effects: [] },
        { id: 'support', label: 'Mandar dinheiro e armas', effects: [] },
        { id: 'abandon', label: 'Não arriscar nada por eles', effects: [], default: true },
      ],
      anchors: [play.id, play.target, play.by],
      expiresInTurns: ctx.bal.plays.months,
    });
    return;
  }
  applyProtectorChoice(ctx, play, aiProtectorChoice(ctx, play, g));
}

function aiProtectorChoice(ctx: Ctx, play: DiploPlay, g: StateId): 'intervene' | 'mediate' | 'support' | 'abandon' {
  const G = ctx.s.states[g];
  if (ctx.allies(g).includes(play.by)) return 'mediate';
  const busy = ctx.warsOf(g).length > 0 || G.warExhaustion > 30;
  const theirs = offensiveCoalition(ctx, play.by, play.target);
  const ours = power(ctx, g) + power(ctx, play.target);
  if (!busy && ours >= theirs * 0.7) return 'intervene';
  if (ctx.s.diplomacy.concert.members.includes(g) && ctx.s.states[play.by]?.tier === 'great_power') return 'mediate';
  if (ctx.relation(g, play.target) > 20 && G.treasury > G.income * 4) return 'support';
  return busy ? 'support' : 'abandon';
}

export function applyProtectorChoice(ctx: Ctx, play: DiploPlay, choice: 'intervene' | 'mediate' | 'support' | 'abandon'): void {
  const g = play.protector?.id ?? ctx.s.states[play.target]?.sphereOf;
  if (!g || play.status !== 'open') return;
  const G = ctx.s.states[g];
  const b = ctx.bal.spheres;
  play.protector = { id: g, choice };
  if (!play.decided.includes(g)) play.decided.push(g);
  const name = ctx.stateName(g);
  const T = ctx.stateName(play.target);
  switch (choice) {
    case 'intervene':
      if (!play.def.includes(g)) play.def.push(g);
      G.credibility = clamp(credibilityOf(ctx, g) + b.credibilityIntervene, 0, 100);
      ctx.chronicle('news', [g, play.target, play.by], `${name} anuncia que defenderá ${T} contra ${ctx.stateName(play.by)}.`, { play: play.id }, 2);
      break;
    case 'mediate':
      G.prestige += 2;
      ctx.chronicle('news', [g, play.target, play.by], `${name} oferece mediação entre ${ctx.stateName(play.by)} e ${T}.`, { play: play.id }, 2);
      break;
    case 'support': {
      const T0 = ctx.s.states[play.target];
      const amount = Math.max(5, Math.round(G.income * 3));
      G.treasury -= amount;
      T0.treasury += amount;
      T0.army.quality = clamp(T0.army.quality + 5, 0, 100);
      ctx.chronicle('news', [g, play.target], `${name} envia dinheiro e armas a ${T}, sem entrar na disputa.`, { play: play.id }, 1);
      break;
    }
    case 'abandon': {
      G.credibility = clamp(credibilityOf(ctx, g) - b.credibilityAbandon, 0, 100);
      G.prestige = Math.max(0, G.prestige - 15);
      // the other protected states doubt the protection too
      for (const x of ctx.liveStates()) {
        const X = ctx.s.states[x];
        if (x !== play.target && X.sphereOf === g && X.influence?.[g] !== undefined) X.influence[g] = Math.max(0, X.influence[g] - 10);
      }
      leaveSphere(ctx, play.target, 'abandoned');
      break;
    }
  }
}

function thirdPartiesReact(ctx: Ctx, play: DiploPlay): void {
  for (const g of ctx.liveStates()) {
    const G = ctx.s.states[g];
    if (G.tier !== 'great_power' || g === play.by || g === play.target || g === play.protector?.id || G.flags.rebel) continue;
    if (!hasInterestIn(ctx, g, play.target) && !hasInterestIn(ctx, g, play.by)) continue;
    if (ctx.isPlayer(g) && !ctx.s.meta.observer) {
      pushSystemEvent(ctx, g, {
        id: 'system.play_side',
        kind: 'crisis',
        title: `${ctx.stateName(play.by)} contra ${ctx.stateName(play.target)}`,
        text: `${ctx.stateName(play.by)} exige de ${ctx.stateName(play.target)} ${play.demand}. Temos interesse na região: podemos apoiar um dos lados — se a disputa virar guerra, entraremos nela — ou ficar de fora.`,
        image: 'palace',
        choices: [
          { id: 'att', label: `Apoiar ${ctx.stateName(play.by)}`.slice(0, 60), effects: [] },
          { id: 'def', label: `Apoiar ${ctx.stateName(play.target)}`.slice(0, 60), effects: [] },
          { id: 'none', label: 'Ficar de fora', effects: [], default: true },
        ],
        anchors: [play.id, play.by, play.target],
        expiresInTurns: ctx.bal.plays.months,
      });
      continue;
    }
    const side = aiSide(ctx, g, play);
    if (side !== 'none') takeSide(ctx, play, g, side);
  }
}

function aiSide(ctx: Ctx, g: StateId, play: DiploPlay): 'att' | 'def' | 'none' {
  const G = ctx.s.states[g];
  if (ctx.warsOf(g).length > 0) return 'none';
  const contain = G.strategy?.contain ?? [];
  const align = G.strategy?.align ?? [];
  const rb = ctx.relation(g, play.by);
  const rt = ctx.relation(g, play.target);
  let att = (contain.includes(play.target) ? 30 : 0) + (align.includes(play.by) ? 20 : 0) + rb / 2;
  let def = (contain.includes(play.by) ? 30 : 0) + (align.includes(play.target) ? 20 : 0) + rt / 2 + (ctx.hasTreaty(g, play.target, 'guarantee') ? 40 : 0);
  // balance of power: an aggressor that already holds much of the region is checked (docs/11 § 5.5)
  if (neighbourhoodShare(ctx, play.by, ctx.s.states[play.target].capital) > ctx.bal.plays.counterweightShare) def += 25;
  // spec 0.10.0 cri-4: the heavier the demand, the more a power with a high stake leans to the target
  def += supportLean(ctx, g, play);
  att -= 25;
  def -= 25;
  if (Math.max(att, def) < 15) return 'none';
  return att > def ? 'att' : 'def';
}

export function takeSide(ctx: Ctx, play: DiploPlay, g: StateId, side: 'att' | 'def' | 'none'): void {
  if (!play.decided.includes(g)) play.decided.push(g);
  if (side === 'none' || play.status !== 'open') return;
  const list = side === 'att' ? play.att : play.def;
  if (!list.includes(g)) list.push(g);
  const leader = side === 'att' ? play.by : play.target;
  ctx.addRelation(g, leader, 5);
  ctx.chronicle('news', [g, play.by, play.target], `${ctx.stateName(g)} apoia ${ctx.stateName(leader)} na disputa entre ${ctx.stateName(play.by)} e ${ctx.stateName(play.target)}.`, { play: play.id }, 2);
}

function targetReacts(ctx: Ctx, play: DiploPlay): void {
  if (ctx.isPlayer(play.target) && !ctx.s.meta.observer) {
    pushSystemEvent(ctx, play.target, {
      id: 'system.play_demand',
      kind: 'crisis',
      title: `Exigência de ${ctx.stateName(play.by)}`,
      text: `${ctx.stateName(play.by)} exige ${play.demand}. Temos ${ctx.bal.plays.months} meses. Se cedermos, não haverá guerra; se resistirmos, o lado mais fraco terá de recuar no prazo — ou será a guerra.`,
      image: 'palace',
      choices: [
        { id: 'yield', label: 'Ceder à exigência', effects: [] },
        { id: 'resist', label: 'Resistir', effects: [], default: true },
      ],
      anchors: [play.id, play.by],
      expiresInTurns: ctx.bal.plays.months,
    });
    return;
  }
  // an AI target with no backing and hopeless odds yields at once
  const { ratio } = sidePower(ctx, play);
  const backed = play.def.length > 1 || play.protector?.choice === 'intervene';
  // a heavy demand (cri-1b) is never yielded at once
  const heavy = ctx.bal.features.crises && (play.weight ?? 0) > ctx.bal.crises.heavyWeight;
  if (!backed && !heavy && ratio >= ctx.bal.plays.yieldAtOnceRatio) concedePlay(ctx, play);
}

// ------------------------------------------------------------------ outcomes
function endPlay(ctx: Ctx, play: DiploPlay, status: DiploPlay['status']): void {
  play.status = status;
  if (status !== 'war') ctx.s.stats.playsPeaceful = (ctx.s.stats.playsPeaceful ?? 0) + 1;
  ctx.s.states[play.by].flags.last_play_turn = ctx.turn;
}

export function backDown(ctx: Ctx, play: DiploPlay, note?: string, prestige = ctx.bal.plays.backDownPrestige): void {
  if (play.status !== 'open') return;
  const A = ctx.s.states[play.by];
  A.prestige = Math.max(0, A.prestige - prestige);
  ctx.s.states[play.target].prestige += 3;
  play.awaiting = undefined;
  endPlay(ctx, play, 'backed_down');
  ctx.chronicle('news', [play.by, play.target], `${A.name} recua da exigência a ${ctx.stateName(play.target)}${note ? ` (${note})` : ''}.`, { play: play.id }, 2);
}

/** spec 0.14.1 anx-1: the two conditions of a peaceful annexation, for the demand box */
function annexPreview(ctx: Ctx, by: StateId, target: StateId): { kin: boolean; threat: string | null } {
  const c = annexConsent(ctx, by, target);
  return { kin: c.kin, threat: c.threat ? ctx.stateName(c.threat) : null };
}

/** the target gives what was asked */
export function concedePlay(ctx: Ctx, play: DiploPlay, partial = false): void {
  if (play.status !== 'open') return;
  const A = ctx.s.states[play.by];
  const T = ctx.s.states[play.target];
  const what: string[] = [];
  const indemnity = (months: number) => {
    const amount = indemnityAmount(ctx, play.target, months);
    T.treasury -= amount;
    A.treasury += amount;
    if (amount) what.push(`indenização de ${amount}`);
  };
  const crises = ctx.bal.features.crises;
  // spec 0.10.0 cri-5: a compromise over land gives half the provinces asked (the lesser half)
  const landHalf = crises && partial && play.goal.kind === 'conquer' ? demandedProvinces(ctx, play.by, play.target, play.goal) : [];
  const half = landHalf.length >= 2 ? landHalf.slice(Math.ceil(landHalf.length / 2)) : null;
  // spec 0.10.0 col-1: a compromise in an unequal-treaty crisis opens one port
  if (partial && !half && concedeColonial(ctx, play.origin, play.by, play.target, what, true)) void 0;
  else if (partial && !half) indemnity(4);
  else
    switch (play.goal.kind) {
      case 'conquer': {
        const ps = half ?? demandedProvinces(ctx, play.by, play.target, play.goal);
        // spec 0.7.0 rel-5: land yielded to a threat costs the demander as the peace would, by a share
        const g = ctx.bal.grievance;
        let infamy = 0;
        let griev = 0;
        for (const p of ps) {
          const pr = ctx.s.provinces[p];
          infamy += provinceInfamy(ctx, pr, play.by, T.primaryCulture, !interestsOf(ctx, play.by).has(regionOf(ctx, p)));
          griev += termCost(ctx, { kind: 'province', province: p, to: play.by });
        }
        // with crises the infamy was charged when the demand was made (cri-1b)
        if (!crises) A.infamy = Math.min(100, A.infamy + infamy * g.demandShare * demandInfamyMult(ctx, play.by, play.target));
        addGrievance(ctx, play.target, play.by, griev * g.peacePerCost * g.demandShare, `Exigência de ${ctx.date.year}: ${ps.map((p) => ctx.provinceName(p)).join(', ')}`, g.peaceMonths);
        for (const p of ps) transferProvince(ctx, p, play.by);
        if (ps.length) commitmentAct(ctx, play.by, 'take_province', play.target);
        if (ps.length) what.push(`cede ${ps.map((p) => ctx.provinceName(p)).join(', ')}`);
        else indemnity(8);
        break;
      }
      case 'vassalize':
        if (ctx.exists(play.target) && !T.overlord) {
          // spec 0.7.0 rel-4/rel-5: a protectorate yielded to a threat: infamy by its size, a grievance, a coerced subject
          const g = ctx.bal.grievance;
          if (!crises) A.infamy = Math.min(100, A.infamy + vassalizeInfamy(ctx, play.target) * g.demandShare * demandInfamyMult(ctx, play.by, play.target));
          addGrievance(ctx, play.target, play.by, termCost(ctx, { kind: 'vassalize' }) * g.peacePerCost * g.demandShare, `Exigência de ${ctx.date.year}: protetorado imposto`, g.peaceMonths);
          T.flags.coerced = ctx.turn;
          T.overlord = play.by;
          T.autonomy = 'protectorate';
          if (!A.vassals.includes(play.target)) A.vassals.push(play.target);
          if (T.sphereOf) leaveSphere(ctx, play.target, 'switch');
          addTreaty(ctx, 'vassalage', [play.by, play.target]);
          what.push('aceita ser protetorado');
        }
        break;
      default:
        // spec 0.10.0 col-1/col-2: an unequal treaty, or its revision
        if (concedeColonial(ctx, play.origin, play.by, play.target, what)) break;
        indemnity(6);
        what.push('desculpas públicas');
    }
  if (A.tier === 'great_power' && T.tier !== 'great_power') addPressure(ctx, play.target, 30);
  const pres = ctx.bal.plays.yieldPrestige;
  T.prestige = Math.max(0, T.prestige - pres);
  // spec 0.10.0 riv-2: winning a crisis over a declared rival is worth half again
  A.prestige += Math.round(pres * 0.7 * victoryMult(ctx, play.by, [play.target]));
  if (ctx.exists(play.target)) addTreaty(ctx, 'truce', [play.by, play.target], addMonths(ctx.date, 60));
  if (!partial) rivalGained(ctx, play.by, 'vence uma crise');
  endPlay(ctx, play, partial ? 'compromise' : 'conceded');
  ctx.chronicle('treaty', [play.by, play.target], `${partial ? 'Acordo mediado' : 'Sem guerra'}: ${T.name} ${what.join(' e ') || 'cede'} a ${A.name}.`, { play: play.id }, 3);
}

export function toWar(ctx: Ctx, play: DiploPlay): void {
  // spec 0.5.0 war-3: a veto or a neutrality law that came up during the deadline stops the war
  if (ctx.isPlayer(play.by) && !ctx.s.meta.observer) {
    const blocked = warBlocked(ctx, play.by);
    if (blocked) return backDown(ctx, play, `a exigência cai: ${blocked}`);
  }
  // the provinces demanded become the war goal (they weigh at the peace table, spec 0.5.0 war-9)
  const goal = play.goal.kind === 'conquer' && !play.goal.provinces?.length ? { ...play.goal, provinces: demandedProvinces(ctx, play.by, play.target, play.goal) } : play.goal;
  const w = declareWar(ctx, play.by, play.target, goal);
  if (!w) {
    endPlay(ctx, play, 'backed_down');
    return;
  }
  play.warId = w.id;
  for (const x of play.att) if (x !== play.by && !w.attackers.includes(x) && !w.defenders.includes(x) && ctx.exists(x)) joinWar(ctx, w.id, x, 'att', 'jogada diplomática');
  for (const x of play.def) if (x !== play.target && !w.attackers.includes(x) && !w.defenders.includes(x) && ctx.exists(x)) joinWar(ctx, w.id, x, 'def', 'jogada diplomática');
  endPlay(ctx, play, 'war');
}

/** monthly: deadlines; resolved plays are kept for two years (UI history), then dropped */
export function playsMonthly(ctx: Ctx): void {
  const plays = ctx.s.diplomacy.plays;
  if (!plays?.length) return;
  for (const play of plays) {
    if (play.status !== 'open') continue;
    if (!ctx.exists(play.by) || !ctx.exists(play.target) || ctx.atWarWith(play.by, play.target)) {
      play.status = 'backed_down';
      continue;
    }
    // spec 0.10.0 cri-2: the ladder replaces the single deadline
    if (ctx.bal.features.crises) {
      if (play.protector?.choice === 'pending' && ctx.turn >= play.startTurn + ctx.bal.plays.months) applyProtectorChoice(ctx, play, 'abandon');
      crisisMonth(ctx, play);
      continue;
    }
    if (ctx.turn < play.deadlineTurn) continue;
    // the player's demand waits for its deadline event (spec 0.5.0 war-3)
    if (play.awaiting) {
      if (!ctx.s.pendingEvents.some((pe) => pe.event.id === 'system.play_deadline' && pe.event.anchors[0] === play.id)) resolvePlayDecision(ctx, play, 'back');
      continue;
    }
    // undecided player choices count as their default (the events expired)
    if (play.protector?.choice === 'pending') applyProtectorChoice(ctx, play, 'abandon');
    const { ratio } = sidePower(ctx, play);
    const aiBy = !ctx.isPlayer(play.by) || ctx.s.meta.observer;
    const aiTarget = !ctx.isPlayer(play.target) || ctx.s.meta.observer;
    if (ratio < ctx.bal.plays.backDownRatio) backDown(ctx, play);
    // spec 0.14.1 anx-1: a whole state yields only to a kin power, under a threat from someone else
    else if (aiTarget && ratio > ctx.bal.plays.yieldRatio && (!play.goal.annex || annexConsent(ctx, play.by, play.target).ok)) concedePlay(ctx, play);
    // a protector's mediation settles it whoever demands, the player included (spec 0.5.0 war-3)
    else if (play.protector?.choice === 'mediate' && ratio < 1.8) concedePlay(ctx, play, true);
    else if (!aiBy) askPlayer(ctx, play, ratio);
    else toWar(ctx, play);
  }
  ctx.s.diplomacy.plays = plays.filter((p) => p.status === 'open' || ctx.turn - p.deadlineTurn < 24);
}

/** deterrence used by the AI's war estimate (re-exported for ai.ts without a cycle at load) */
export { protectorShield };
