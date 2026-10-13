// War by fronts (docs/03 § 6): declarations, alliances, fronts, monthly resolution, war score, peace.
import { programExhaustion } from './government';
import { neutralityBars, partitionCessions } from './treaties';
import { declareLegitimacy, exhaustionMult, moveOpinion, rivalGained } from './opinion';
import { victoryMult } from './rivals';
import { enforceRuling, rulingCost, upholdDefiance } from './rulings';
import { deposedRegime, restoreRegime } from './politics';
import { GOVERNMENT_PT } from '../rules/describe';
import { blocName } from './blocs';
import { aiCalls, callCandidates, callWill, type CallWill } from './allies';
import { autonomyOf } from './spheres';
import { guaranteesAgainst, honourChance, injustice, onAggression } from './congress';
import { addPressure } from './tech';
import { landingPossible, reachZones, transportCapacity, tropicalAttrition, zonePresence } from './naval';
import { techBonus } from './research';
import { hasInterestIn, interestsOf, neighbourhoodShare, regionOf, subregionName, subregionOf } from './regions';
import type { CasusBelliType, Front, Movement, FrontPosture, FrontResolution, PeaceTerm, ReformId, StateId, War, WarGoal } from '@mp/shared';
import { addMonths, sortedIds, formatDatePt } from '@mp/shared';
import type { Ctx } from '../ctx';
import { addRevanchism, aiLimitTerms, applyLimitTerms, limitationOf, limitTermCost, mobilizationBlocked, peaceRevanchism } from './punitive';
import { gdpMoney } from './gdp';
import { imposeUnequal, portCandidates, standardUnequal, unequalBetween, unequalEligible, unequalTermCost } from './colonial';
import { transferProvince, createStateFromProvinces } from './territory';
import { releaseNation, nationDef, nationCores, isReleasable } from './nations';
import { reformName } from '../rules/effects';
import { DOCTRINE, militaryStrength } from './rank';
import { addGrievance } from './grievance';
import { commitmentAct } from './commitments';
import { applyReformChange, civilWarAftermath, goalMet, revolutionSucceeds, revolutionFails, setGovernment } from './politics';
import { addTreaty, grantCb, findCb, consumeCb } from './diplomacy';
import { joinWarLock } from './lawbook';
import { pushSystemEvent } from './events';
import { actAlone, warBond } from './loyalty';
import { cultureName } from '../rules/effects';
import { warEsteem } from './court';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const TERRAIN_DEF: Record<string, number> = { mountains: 1.35, hills: 1.2, forest: 1.15, marsh: 1.2, desert: 1.05, plains: 1, coast: 1.05 };

export function sideOf(w: War, id: StateId): 'att' | 'def' | null {
  return w.attackers.includes(id) ? 'att' : w.defenders.includes(id) ? 'def' : null;
}

function warName(ctx: Ctx, a: StateId, d: StateId, civil: boolean): string {
  if (civil) return `Guerra civil em ${ctx.stateName(d)}`;
  const adjA = ctx.s.states[a]?.adjective ?? a;
  const adjD = ctx.s.states[d]?.adjective ?? d;
  return `Guerra ${adjA}-${adjD.toLowerCase()} de ${ctx.date.year}`;
}

export function isRebel(ctx: Ctx, id: StateId): boolean {
  return ctx.s.states[id]?.flags.rebel !== undefined;
}

function participantAlive(ctx: Ctx, id: StateId): boolean {
  const st = ctx.s.states[id];
  if (!st || st.dead) return false;
  if (isRebel(ctx, id)) return ctx.provinceIds().some((p) => ctx.s.provinces[p].controller === id);
  return ctx.exists(id);
}

/**
 * What a declaration costs, part by part (spec 0.5.0 war-2): the same numbers the declaration charges, so the forecast
 * and the engine agree. `surprise`: "Atacar sem aviso" (no demand first). Infamy before the war starts (it decides who
 * intervenes) and the congress guarantees broken, charged right after.
 */
export function declarationInfamy(ctx: Ctx, attacker: StateId, defender: StateId, surprise: boolean): { parts: { label: string; value: number }[]; before: number; total: number; prestige: number; guarantees: { city: string; guarantors: StateId[] }[] } {
  const parts: { label: string; value: number }[] = [];
  const T = ctx.s.states[defender];
  const cb = findCb(ctx, attacker, defender);
  if (!cb) parts.push({ label: 'sem casus belli', value: ctx.bal.diplomacy.infamyNoCb });
  if (ctx.hasTreaty(attacker, defender, 'truce')) parts.push({ label: 'rompe a trégua', value: 10 });
  if (surprise && T && T.tier !== 'insurgent') {
    if (!T.flags.rebel) parts.push({ label: 'ataque surpresa', value: ctx.bal.plays.surpriseInfamy });
    if (!hasInterestIn(ctx, attacker, defender)) parts.push({ label: 'fora dos seus continentes de interesse', value: ctx.bal.diplomacy.infamyNoCb });
  }
  // spec 0.10.0 cri-1: without a crisis first, the infamy of the declaration is half again
  const base = parts.reduce((t, p) => t + p.value, 0);
  if (surprise && ctx.bal.features.crises && base > 0 && T && T.tier !== 'insurgent') parts.push({ label: 'sem crise antes', value: Math.round(base * (ctx.bal.crises.noCrisisInfamy - 1) * 10) / 10 });
  const before = parts.reduce((t, p) => t + p.value, 0);
  const gs = guaranteesAgainst(ctx, attacker, defender);
  for (const g of gs) parts.push({ label: `rompe a garantia do Congresso de ${g.city}`, value: 15 });
  return { parts, before, total: parts.reduce((t, p) => t + p.value, 0), prestige: cb ? 0 : 5, guarantees: gs.map((g) => ({ city: g.city, guarantors: g.guarantors })) };
}

/** Declaration with casus belli handling (docs/03 § 5.3). `extraInfamy`: what the attack itself adds (surprise,
 *  outside the regions of interest), charged before the war starts so the interventions see it. */
export function declareWar(ctx: Ctx, attacker: StateId, defender: StateId, goal: WarGoal, cbHint?: string, extraInfamy = 0): War | undefined {
  if (!ctx.exists(attacker) || !ctx.exists(defender) || attacker === defender || ctx.atWarWith(attacker, defender)) return undefined;
  if (ctx.s.states[defender].flags.native !== undefined || ctx.s.states[attacker].flags.native !== undefined) return undefined;
  const infamy0 = ctx.s.states[attacker].infamy;
  if (extraInfamy) ctx.s.states[attacker].infamy = clamp(ctx.s.states[attacker].infamy + extraInfamy, 0, 100);
  if (ctx.hasTreaty(attacker, defender, 'truce') && cbHint !== 'director') {
    // breaking a truce: heavy infamy
    ctx.s.states[attacker].infamy = clamp(ctx.s.states[attacker].infamy + 10, 0, 100);
  }
  const cb = findCb(ctx, attacker, defender);
  let cbType: CasusBelliType | 'none' = cb ? cb.type : 'none';
  if (!cb && (cbHint === 'director' || cbHint === 'scripted')) cbType = 'director';
  const st = ctx.s.states[attacker];
  if (cbType === 'none') {
    st.infamy = clamp(st.infamy + ctx.bal.diplomacy.infamyNoCb, 0, 100);
    st.prestige = Math.max(0, st.prestige - 5);
  } else if (cb) consumeCb(ctx, cb.id);
  // spec 0.10.0 cri-1: a war declared without a crisis first costs half again in infamy and sours the people
  const D = ctx.s.states[defender];
  const scripted = cbHint === 'director' || cbHint === 'scripted' || goal.kind === 'independence' || D.tier === 'insurgent' || !!D.flags.rebel;
  const crisis = (ctx.s.diplomacy.plays ?? []).some((p) => p.status === 'open' && p.by === attacker && p.target === defender);
  if (ctx.bal.features.crises && !scripted && !crisis) {
    const added = st.infamy - infamy0;
    if (added > 0) st.infamy = clamp(st.infamy + added * (ctx.bal.crises.noCrisisInfamy - 1), 0, 100);
    moveOpinion(ctx, attacker, ctx.bal.crises.noCrisisOpinion, 'guerra sem crise antes');
  }
  // opi-3: a belligerent people backs the declaration; a pacifist one resents it
  if (!scripted) st.legitimacy = clamp(st.legitimacy + declareLegitimacy(ctx, attacker), 0, 100);
  const w = startWar(ctx, attacker, defender, goal, cbType, false);
  // a vassal at war on its own pays for it (spec 0.5.0 vas-2); a war of independence is another matter
  if (goal.kind !== 'independence' && cbHint !== 'director' && cbHint !== 'scripted' && warBond(ctx, attacker, defender)) actAlone(ctx, attacker, { kind: 'war', other: defender, warId: w.id });
  // a congress guarantee broken: the guarantors are summoned (docs/DECISIONS "Congressos")
  onAggression(ctx, attacker, defender, w);
  return w;
}

export function startWar(ctx: Ctx, attacker: StateId, defender: StateId, goal: WarGoal, cb: CasusBelliType | 'none', silent: boolean): War {
  const id = ctx.uid('war');
  const civil = isRebel(ctx, attacker);
  const w: War = {
    id,
    name: warName(ctx, attacker, defender, civil),
    started: { ...ctx.date },
    startTurn: ctx.turn,
    attackers: [attacker],
    defenders: [defender],
    leaders: [attacker, defender],
    goals: [goal],
    fronts: [],
    warScore: 0,
    exhaustion: { [attacker]: 0, [defender]: 0 },
    battlesWon: [0, 0],
    monthsAdvantage: [0, 0],
    cb,
  };
  ctx.s.wars[id] = w;
  ctx.warsChanged();
  for (const s0 of [attacker, defender]) if (ctx.s.states[s0]) ctx.s.states[s0].flags.last_war_turn = ctx.turn;
  // spec 0.7.0 rel-6: the victim's allies and guarantors resent the attack (not in a civil war)
  const friends = civil ? [] : [...new Set([...ctx.allies(defender), ...ctx.s.diplomacy.treaties.filter((t) => t.type === 'guarantee' && t.members[1] === defender).map((t) => t.members[0])])].filter((x) => x !== attacker && ctx.exists(x));
  // break peaceful treaties between belligerents
  ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter(
    (t) => !(t.members.includes(attacker) && t.members.includes(defender) && ['alliance', 'defensive_pact', 'non_aggression', 'truce', 'military_access', 'guarantee'].includes(t.type)),
  );
  // spec 0.7.0 rel-6: a declaration with a cause costs less than one without; the attacked remembers it
  // (the grievance takes its own value from the relation at once: the total is warRelation*)
  const g = ctx.bal.grievance;
  const griev = civil ? 0 : cb === 'none' ? g.warNoCb : g.warCb;
  ctx.addRelation(attacker, defender, -((cb === 'none' ? g.warRelationNoCb : g.warRelationCb) - griev));
  if (!civil) addGrievance(ctx, defender, attacker, griev, `${cb === 'none' ? 'guerra sem motivo' : 'guerra declarada'} em ${ctx.date.year}`, cb === 'none' ? g.warNoCbMonths : g.warCbMonths);
  if (!civil) {
    const joined = [...callAllies(ctx, w, 'def'), ...callAllies(ctx, w, 'att')];
    if (!silent) notifyJoiners(ctx, w, joined);
    // spec 0.15.0 ali-2: the AI leaders call the treaty partners that would come
    aiCalls(ctx, w);
    // the friends' resentment comes after they chose (the forecast shows the choice as it is made)
    for (const f of friends) ctx.addRelation(f, attacker, -g.allyRelation);
    // spec 0.7.0 cmp-2: a promise not to attack is broken here
    commitmentAct(ctx, attacker, 'war', defender);
  }
  for (const s of [...w.attackers, ...w.defenders]) {
    const st = ctx.s.states[s];
    if (!ctx.isPlayer(s) && st && !st.army.mobilized && ctx.atWar(s)) mobilize(ctx, s, true);
  }
  rebuildFronts(ctx, w);
  if (!silent) {
    if (!civil) ctx.s.stats.wars++;
    const allies = (side: StateId[]) => (side.length > 1 ? ` (com ${side.slice(1).map((x) => ctx.stateName(x)).join(', ')})` : '');
    ctx.chronicle(
      'war.declared',
      [...w.attackers, ...w.defenders],
      civil ? `${w.name}: ${ctx.stateName(attacker)} pega em armas.` : `${ctx.stateName(attacker)}${allies(w.attackers)} declara guerra a ${ctx.stateName(defender)}${allies(w.defenders)}.`,
      { war: id, cb },
      3,
    );
    const involvesPlayer = [...w.attackers, ...w.defenders].includes(ctx.player);
    if (involvesPlayer && !ctx.s.meta.observer) {
      ctx.out.interrupts.push(w.name);
      ctx.s.director.pendingTriggers.push({ kind: 'war_declared', turn: ctx.turn, detail: id });
    }
  }
  return w;
}

/** Who may join `leader` against `enemy` (docs/03 § 6.5): treaty partners, vassals, overlord, interested powers.
 * Shared by the real call to arms and by the player's war forecast, so the forecast is faithful. */
export interface AllyCandidate {
  id: StateId;
  why: string;
  obliged: boolean;
  /** called by a pact (spec 0.6.0 blk-6) */
  bloc?: string;
  /** a dominion: it may refuse its overlord's call (blk-3) */
  dominion?: boolean;
  /** probability of joining (1 / 0 for treaty decisions, 0.35–0.75 for interventions) */
  chance: number;
  /** the player decides through an event */
  player: boolean;
}
export function allyCandidates(ctx: Ctx, leader: StateId, enemy: StateId, side: 'att' | 'def', exclude: StateId[] = []): AllyCandidate[] {
  // spec 0.15.0 ali-1: treaty partners (alliance, pacts, guarantees, confederations, a bloc's pact) come only when
  // called (allies.ts); what comes by itself is the vassal, the overlord and the interested great powers
  const candidates: { id: StateId; why: string; obliged: boolean; bloc?: string }[] = [];
  const ls = ctx.s.states[leader];
  for (const v of ls?.vassals ?? []) candidates.push({ id: v, why: 'vassalagem', obliged: true });
  if (side === 'def') for (const g of interestedPowers(ctx, enemy, leader)) candidates.push({ id: g, why: 'intervenção', obliged: false });
  if (ls?.overlord && side === 'def') candidates.push({ id: ls.overlord, why: 'suserania', obliged: true });
  const out: AllyCandidate[] = [];
  const seen = new Set<StateId>();
  for (const c of candidates) {
    if (seen.has(c.id) || c.id === leader || c.id === enemy || exclude.includes(c.id) || !ctx.exists(c.id)) continue;
    seen.add(c.id);
    // a vassal is called only by its own overlord (spec 0.5.0 vas-1); a dominion keeps its own pacts (spec 0.6.0)
    const dominion = !!ctx.s.states[c.id]?.overlord && autonomyOf(ctx, c.id) === 'dominion';
    if (ctx.s.states[c.id]?.overlord && c.why !== 'vassalagem' && !(dominion && c.bloc)) continue;
    // won't fight its own ally/overlord
    if (ctx.allies(c.id).includes(enemy) || ctx.s.states[enemy]?.overlord === c.id || ctx.s.states[c.id].overlord === enemy) continue;
    const isDominionCall = dominion && c.why === 'vassalagem';
    if (ctx.isPlayer(c.id)) {
      out.push({ ...c, chance: 1, player: true, dominion: isDominionCall || undefined });
      continue;
    }
    const rel = ctx.relation(c.id, leader);
    let chance = c.obliged ? (rel > -20 ? 1 : 0) : rel > 20 && ctx.relation(c.id, enemy) < 0 ? 1 : 0;
    // a dominion is called and may refuse: below the line of satisfaction it stays out (spec 0.6.0 blk-3)
    if (isDominionCall) {
      out.push({ ...c, chance: (ctx.s.states[c.id].satisfaction ?? 60) >= ctx.bal.blocs.dominionCallSatisfaction ? 1 : 0, player: false, dominion: true });
      continue;
    }
    if (c.why === 'intervenção') {
      const gs = ctx.s.states[c.id];
      chance = !ctx.atWar(c.id) && ctx.relation(c.id, enemy) < 25 ? 0.35 + 0.4 * (gs.strategy?.riskTolerance ?? 0.4) : 0;
    }
    out.push({ ...c, chance, player: false });
  }
  return out;
}

interface Joined {
  id: StateId;
  why: string;
  side: 'att' | 'def';
}

/** The player always learns who entered a war they fight in (and why), not only through the Chronicle. */
function notifyJoiners(ctx: Ctx, w: War, joined: Joined[]): void {
  const me = ctx.player;
  const mySide = sideOf(w, me);
  if (!mySide || ctx.s.meta.observer || !joined.length) return;
  const enemies = joined.filter((j) => j.side !== mySide);
  const friends = joined.filter((j) => j.side === mySide && j.id !== me);
  const list = (js: Joined[]) => js.map((j) => `${ctx.stateName(j.id)} (${j.why})`).join(', ');
  const parts: string[] = [];
  if (enemies.length) parts.push(`Ao lado do inimigo: ${list(enemies)}.`);
  if (friends.length) parts.push(`Ao nosso lado: ${list(friends)}.`);
  const title = enemies.length
    ? `${enemies.map((j) => ctx.stateName(j.id)).join(', ')} ${enemies.length > 1 ? 'entram' : 'entra'} na guerra contra nós`
    : `${friends.map((j) => ctx.stateName(j.id)).join(', ')} ${friends.length > 1 ? 'entram' : 'entra'} na guerra ao nosso lado`;
  for (const j of joined) ctx.ticker(`${ctx.stateName(j.id)} entra na ${w.name.toLowerCase()} (${j.why}).`, { kind: 'war', id: w.id }, j.side !== mySide ? 3 : 2, false);
  pushSystemEvent(ctx, me, {
    id: `system.war_joined.${w.id}.${ctx.turn}`,
    kind: 'news',
    title,
    text: `${w.name}. ${parts.join(' ')} A relação de forças mudou: reveja as frentes e a mobilização.`,
    image: 'battle',
    choices: [{ id: 'ok', label: 'Entendido', effects: [], default: true }],
    anchors: [w.id, ...joined.map((j) => j.id)],
    expiresInTurns: 2,
  });
}

function callAllies(ctx: Ctx, w: War, side: 'att' | 'def'): Joined[] {
  const joined: Joined[] = [];
  const leader = side === 'att' ? w.attackers[0] : w.defenders[0];
  const enemy = side === 'att' ? w.defenders[0] : w.attackers[0];
  const list = side === 'att' ? w.attackers : w.defenders;
  const enemies = side === 'att' ? w.defenders : w.attackers;
  for (const c of allyCandidates(ctx, leader, enemy, side, [...list, ...enemies])) {
    if (c.player) {
      // spec 0.5.0 war-8: refusing ends the alliance, and the deadline counts as a refusal — said before the click
      const breaks = ctx.s.diplomacy.treaties.some((t) => t.members.includes(c.id) && t.members.includes(leader) && (t.type === 'alliance' || t.type === 'defensive_pact'));
      const pact = !ctx.hasTreaty(c.id, leader, 'alliance');
      pushSystemEvent(ctx, c.id, {
        id: `system.call_to_arms`,
        kind: 'crisis',
        title: `Chamado às armas: ${ctx.stateName(leader)}`,
        text: `${ctx.stateName(leader)} invoca ${c.why} e pede que ${ctx.stateName(c.id)} entre na ${w.name.toLowerCase()} contra ${ctx.stateName(enemy)}. Recusar será lembrado${breaks ? ` e desfaz ${pact ? 'o pacto' : 'a aliança'}` : ''}. Se o prazo vencer sem resposta, conta como recusa.`,
        image: 'battle',
        choices: [
          { id: 'honor', label: 'Honrar o compromisso', effects: [['state.prestige', 3]], fx: `entra na guerra ao lado de ${ctx.stateName(leader)}` },
          { id: 'decline', label: breaks ? `Recusar (${pact ? 'o pacto' : 'a aliança'} com ${ctx.stateName(leader)} se desfaz)` : 'Recusar', effects: [['state.relations', leader, -30], ['state.prestige', -10]], default: true, fx: breaks ? `${pact ? 'pacto defensivo encerrado' : 'aliança e pacto defensivo encerrados'} · se o prazo vencer, conta como recusa` : 'se o prazo vencer, conta como recusa' },
        ],
        anchors: c.bloc ? [w.id, leader, c.bloc] : [w.id, leader],
      }, { $THIS: c.id, $FROM: leader, $TARGET: w.id } as never);
      continue;
    }
    let willing = c.chance >= 1;
    if (c.why === 'intervenção') willing = c.chance > 0 && ctx.rng(`intervene/${w.id}/${c.id}`).chance(c.chance);
    if (!willing && c.dominion) {
      // the dominion refuses: remembered in its satisfaction
      const D = ctx.s.states[c.id];
      D.satisfaction = Math.max(0, (D.satisfaction ?? 60) - ctx.bal.blocs.dominionRefuseSatisfaction);
      ctx.chronicle('treaty', [c.id, leader], `${ctx.stateName(c.id)}, domínio de ${ctx.stateName(leader)}, recusa entrar na ${w.name.toLowerCase()}.`, { war: w.id }, 1);
    }
    if (!willing) continue;
    // spec 0.5.0 war-6: a great power drawn in by interest first sends an ultimatum; it joins only if no peace comes
    if (c.why === 'intervenção' && !w.civil) {
      issueUltimatum(ctx, w, c.id, side);
      continue;
    }
    list.push(c.id);
    ctx.warsChanged();
    w.exhaustion[c.id] = 0;
    joined.push({ id: c.id, why: c.why, side });
  }
  return joined;
}

/** A great power warns the side it would fight: make peace within `ultimatumMonths`, or it joins the war. */
function issueUltimatum(ctx: Ctx, w: War, gp: StateId, side: 'att' | 'def'): void {
  const months = ctx.bal.warFlow.ultimatumMonths;
  (w.ultimatums ??= []).push({ by: gp, side, deadline: ctx.turn + months, issued: ctx.turn });
  const foes = side === 'def' ? w.attackers : w.defenders;
  const foe = foes[0];
  ctx.chronicle('news', [gp, ...w.leaders], `${ctx.stateName(gp)} exige de ${ctx.stateName(foe)} o fim da ${w.name.toLowerCase()} em ${months} meses, ou entrará na guerra ao lado de ${ctx.stateName(side === 'def' ? w.defenders[0] : w.attackers[0])}.`, { war: w.id, ultimatum: gp }, 2);
  if (ctx.s.meta.observer) return;
  const me = ctx.player;
  if (foes.includes(me)) {
    const their = militaryStrength(ctx, gp);
    const mine = militaryStrength(ctx, me);
    pushSystemEvent(ctx, me, {
      id: 'system.war_ultimatum',
      kind: 'crisis',
      title: `${ctx.stateName(gp)} exige o fim da guerra`,
      text: `O embaixador de ${ctx.stateName(gp)} entrega o ultimato: ${ctx.stateName(gp)} exige a paz com ${ctx.stateName(side === 'def' ? w.defenders[0] : w.attackers[0])}. Se não houver paz em ${months} meses, ${ctx.stateName(gp)} entra na guerra contra nós.`,
      image: 'palace',
      choices: [
        { id: 'seek', label: 'Buscar a paz no prazo', effects: [['state.relations', gp, 10]], fx: `a mesa de paz está no cartão da guerra · se o prazo vencer sem paz: ${ctx.stateName(gp)} entra` },
        { id: 'ignore', label: `Ignorar ${ctx.stateName(gp)}`, effects: [['state.relations', gp, -10]], default: true, fx: `em ${months} meses ${ctx.stateName(gp)} entra contra você · força ${Math.round(their)} × ${Math.round(mine)} · se o prazo vencer, esta é a escolha` },
      ],
      anchors: [w.id, gp],
      expiresInTurns: months,
    }, { $THIS: me, $FROM: gp, $TARGET: w.id } as never);
  } else if (sideOf(w, me)) ctx.ticker(`${ctx.stateName(gp)} dá um ultimato a ${ctx.stateName(foe)}: paz em ${months} meses, ou entra na guerra do nosso lado.`, { kind: 'war', id: w.id }, 2, true);
}

/** Monthly: ultimatums that ran out. An AI aggressor weighs the newcomer and makes peace if it would be outmatched;
 *  otherwise (and always against the player) the great power joins. Returns true if the war ended. */
function ultimatumsDue(ctx: Ctx, w: War): boolean {
  if (!w.ultimatums?.length) return false;
  const due = w.ultimatums.filter((u) => ctx.turn >= u.deadline);
  if (!due.length) return false;
  w.ultimatums = w.ultimatums.filter((u) => ctx.turn < u.deadline);
  if (!w.ultimatums.length) delete w.ultimatums;
  for (const u of due) {
    if (!ctx.exists(u.by) || sideOf(w, u.by) || ctx.atWar(u.by)) continue;
    const foes = u.side === 'def' ? w.attackers : w.defenders;
    const foeLeader = u.side === 'def' ? w.leaders[0] : w.leaders[1];
    if (!foes.includes(ctx.player) || ctx.s.meta.observer) {
      // the AI aggressor weighs it (spec 0.5.0 war-6): peace now if the newcomer would tip the balance
      const mineP = foes.reduce((t, x) => t + militaryStrength(ctx, x), 0);
      const theirs = (u.side === 'def' ? w.defenders : w.attackers).reduce((t, x) => t + militaryStrength(ctx, x), 0) + militaryStrength(ctx, u.by);
      if (mineP < theirs * 1.1) {
        const fs = u.side === 'def' ? 'att' : 'def';
        const score = fs === 'att' ? w.warScore : -w.warScore;
        ctx.chronicle('news', [foeLeader, u.by], `${ctx.stateName(foeLeader)} cede ao ultimato de ${ctx.stateName(u.by)} e busca a paz.`, { war: w.id }, 2);
        if (score >= 25) concludePeace(ctx, w, desiredTerms(ctx, w, fs, score), fs);
        else concludePeace(ctx, w, [{ kind: 'white_peace' }], 'none');
        return true;
      }
    }
    joinWar(ctx, w.id, u.by, u.side, 'ultimato');
    ctx.chronicle('war.declared', [u.by, foeLeader], `O prazo do ultimato vence: ${ctx.stateName(u.by)} entra na ${w.name.toLowerCase()} contra ${ctx.stateName(foeLeader)}.`, { war: w.id }, 3);
  }
  return false;
}

/** Great powers with a stake in the defender (docs/03 § 6.5): alignment, containment of the attacker, red lines. */
export function interestedPowers(ctx: Ctx, attacker: StateId, defender: StateId): StateId[] {
  const out: StateId[] = [];
  const D = ctx.s.states[defender];
  // no great power defends insurgents or rebels; colonial and civil wars stay local
  if (!D || D.tier === 'insurgent' || D.flags.rebel || ctx.s.states[attacker]?.flags.rebel) return out;
  // regional counterweight (docs/11 § 5.5): an attacker that already holds much of the region is checked
  const region = regionOf(ctx, D.capital);
  const dominant = neighbourhoodShare(ctx, attacker, D.capital) > ctx.bal.plays.counterweightShare;
  for (const g of ctx.s.diplomacy.concert.members) {
    if (g === attacker || g === defender || !ctx.exists(g)) continue;
    if (ctx.relation(g, defender) < 0) continue;
    const gs = ctx.s.states[g];
    // a vassal has no foreign policy of its own (spec 0.5.0 vas-1)
    if (gs.overlord) continue;
    if (ctx.allies(g).includes(attacker) || ctx.s.states[attacker]?.overlord === g) continue;
    const amb = ctx.s.ambitions.ai[g];
    const redLine = amb?.redLines?.some((r) => (r.against ?? []).includes(attacker)) ?? false;
    const interest =
      (gs.strategy?.align.includes(defender) ? 1 : 0) +
      (gs.strategy?.contain.includes(attacker) ? 1 : 0) +
      (redLine ? 1 : 0) +
      (ctx.s.states[defender]?.tier !== 'great_power' && ctx.s.states[attacker]?.tier === 'great_power' && ctx.relation(g, defender) > 30 ? 1 : 0) +
      // balance of power: a conqueror with a record, or one far stronger than its victim, is checked by the others
      (dominant && interestsOf(ctx, g).has(region) ? 1 : 0) +
      ((ctx.s.states[attacker]?.infamy ?? 0) >= ctx.bal.war.balanceInfamy && ctx.relation(g, attacker) < 30 && (ctx.neighbors(g).includes(attacker) || ctx.neighbors(g).includes(defender) || ctx.reachable(g, defender)) ? 1 : 0);
    if (interest >= 1 && !ctx.isPlayer(g)) out.push(g);
  }
  return out;
}

export function joinWar(ctx: Ctx, warId: string, who: StateId, side: 'att' | 'def', why?: string): void {
  const w = ctx.s.wars[warId];
  if (!w || sideOf(w, who)) return;
  // spec 0.10.0 tra-2: a neutrality clause keeps `who` out of a war against its co-signatory
  if (neutralityBars(ctx, who, side === 'att' ? w.defenders : w.attackers)) return;
  (side === 'att' ? w.attackers : w.defenders).push(who);
  ctx.warsChanged();
  w.exhaustion[who] = 0;
  rebuildFronts(ctx, w);
  ctx.chronicle('war.declared', [who, ...w.leaders], `${ctx.stateName(who)} entra na ${w.name.toLowerCase()}.`, { war: warId }, 2);
  if (!ctx.isPlayer(who)) notifyJoiners(ctx, w, [{ id: who, why: why ?? 'intervenção', side }]);
}

export function mobilize(ctx: Ctx, id: StateId, on: boolean): void {
  const st = ctx.s.states[id];
  if (!st) return;
  // spec 0.10.0 gue-4: no mobilization while an army limit lasts
  if (on && mobilizationBlocked(ctx, id)) return;
  if (on && !st.army.mobilized) {
    st.army.mobilized = true;
    st.army.mobilizedMonths = 0;
    st.army.size = Math.round(st.army.size * (1 + ctx.bal.war.mobilizeBonus));
  } else if (!on && st.army.mobilized) {
    st.army.mobilized = false;
    st.army.size = Math.round(st.army.size / (1 + ctx.bal.war.mobilizeBonus));
  }
}

/** Civil war against a movement (docs/03 § 3.4). */
export function startCivilWar(ctx: Ctx, stateId: StateId, movementId: string): War | undefined {
  const m = ctx.s.movements[movementId];
  const st = ctx.s.states[stateId];
  if (!m || !st) return undefined;
  let provs = m.supportProvinces.filter((p) => ctx.s.provinces[p]?.owner === stateId && ctx.s.provinces[p].controller === stateId);
  // a national rising holds the lands where its people actually live
  if (m.culture && m.culture !== st.primaryCulture) {
    let core = provs.filter((p) => (ctx.s.provinces[p].cultures[m.culture!] ?? 0) >= 0.25);
    // and on the continent where it is most concentrated (the Irish of Ireland, not the Irish settlers of Australia)
    if (core.length) {
      const share = (p: string) => ctx.s.provinces[p].cultures[m.culture!] ?? 0;
      const heart = core.reduce((a, b) => (share(b) > share(a) ? b : a));
      const areaOf = (p: string) => ctx.content.regions.find((r) => r.id === regionOf(ctx, p))?.area ?? 'europe';
      const area = areaOf(heart);
      core = core.filter((p) => areaOf(p) === area);
      provs = core;
    }
  }
  if (!provs.length) return undefined;
  const rebelId = `Q${(ctx.s.meta.nextUid++ % 1296).toString(36).toUpperCase().padStart(2, '0')}`;
  const nation = m.nation ? nationDef(ctx, m.nation) : undefined;
  const label = m.goal === 'independence' && m.culture ? `Insurgentes ${cultureName(ctx, m.culture).toLowerCase()}s` : `Insurgentes (${m.name.toLowerCase()})`;
  ctx.s.states[rebelId] = {
    ...structuredClone(st),
    id: rebelId,
    name: label,
    adjective: 'Insurgente',
    color: nation?.color ?? '#7a1f1f',
    tier: 'insurgent',
    treasury: 0,
    debt: 0,
    movements: [],
    vassals: [],
    overlord: undefined,
    colonies: [],
    investments: [],
    flags: { rebel: movementId, rebelOf: stateId },
    army: { ...st.army, size: Math.round(Math.max(5, st.army.size * (m.strength / 100) * 0.6 + provs.length * 3)), quality: Math.round(st.army.quality * 0.75), generals: [], mobilized: false, mobilizedMonths: 0 },
    navy: { ships: 0, quality: 0, steam: false },
    aiAmbition: undefined,
  };
  ctx.statesAdded();
  for (const p of provs) ctx.s.provinces[p].controller = rebelId;
  // revolutionary waves: ≥ 3 states with uprisings in the same year (docs/00 A2)
  const y = String(ctx.date.year);
  const byYear = (ctx.s.stats.revoltsByYear ??= {});
  const list = (byYear[y] ??= []);
  if (!list.includes(stateId)) {
    list.push(stateId);
    // a wave: ≥ 3 states rising within a rolling two-year window; it counts once until two calm years pass
    const prev = byYear[String(ctx.date.year - 1)] ?? [];
    const affected = new Set([...prev, ...list]);
    const until = (ctx.s.worldFlags.wave_until as number | undefined) ?? 0;
    if (affected.size >= 3 && ctx.date.year > until) {
      ctx.s.stats.revolutionWaves++;
      ctx.s.worldFlags.wave_until = ctx.date.year + 2;
    } else if (affected.size >= 3) ctx.s.worldFlags.wave_until = Math.max(until, ctx.date.year + 1);
  }
  // loyal army loses the defectors
  st.army.size = Math.max(5, Math.round(st.army.size * (1 - m.strength / 400)));
  ctx.chronicle('revolt', [stateId], `Revolta em ${st.name}: ${m.name.toLowerCase()} tomam ${provs.slice(0, 3).map((p) => ctx.provinceName(p)).join(', ')}${provs.length > 3 ? ' e outras províncias' : ''}.`, { movement: movementId }, 3);
  const w = startWar(ctx, rebelId, stateId, { kind: m.goal === 'independence' ? 'independence' : 'regime', by: rebelId, target: stateId }, 'none', true);
  w.civil = { movement: movementId, rebel: rebelId };
  w.name = `Revolução em ${st.name} (${ctx.date.year})`;
  interveneInRevolt(ctx, w, stateId, rebelId, m, provs);
  callOverlord(ctx, w, stateId);
  if (ctx.isPlayer(stateId)) ctx.s.director.pendingTriggers.push({ kind: 'revolution', turn: ctx.turn, detail: movementId });
  return w;
}

/**
 * A vassal facing rebels calls its overlord (spec 0.4.2 § 1): an AI overlord comes if relations allow it; the player
 * is asked (call to arms). Civil wars skip the ordinary call to allies, so this is the overlord's way in.
 */
function callOverlord(ctx: Ctx, w: War, stateId: StateId): void {
  const ov = ctx.s.states[stateId]?.overlord;
  if (!ov || !ctx.exists(ov) || sideOf(w, ov) || ctx.atWarWith(ov, stateId)) return;
  if (ctx.isPlayer(ov)) {
    if (ctx.s.meta.observer) return;
    pushSystemEvent(ctx, ov, {
      id: 'system.call_to_arms',
      kind: 'crisis',
      title: `Seu vassalo pede ajuda: ${ctx.stateName(stateId)}`,
      text: `${w.name}. ${ctx.stateName(stateId)} enfrenta os rebeldes e invoca a suserania: pede que ${ctx.stateName(ov)} mande tropas. Recusar não desfaz a vassalagem, mas será lembrado.`,
      image: 'battle',
      choices: [
        { id: 'honor', label: 'Mandar tropas', effects: [['state.prestige', 3]] },
        { id: 'decline', label: 'Recusar', effects: [['state.relations', stateId, -30], ['state.prestige', -10]], default: true },
      ],
      anchors: [w.id, stateId],
    }, { $THIS: ov, $FROM: stateId, $TARGET: w.id } as never);
    return;
  }
  if (ctx.relation(ov, stateId) <= -20) return;
  joinWar(ctx, w.id, ov, 'def', 'suserania');
  ctx.chronicle('war.declared', [ov, stateId], `${ctx.stateName(ov)} manda tropas para socorrer ${ctx.stateName(stateId)}, seu vassalo, contra os rebeldes.`, { war: w.id }, 2);
}

/** Once a year, an AI overlord not yet in its vassal's civil war comes in if the government is losing. */
function overlordsReconsider(ctx: Ctx): void {
  for (const wid of sortedIds(ctx.s.wars)) {
    const w = ctx.s.wars[wid];
    if (!w?.civil) continue;
    const gov = w.leaders[1];
    const ov = ctx.s.states[gov]?.overlord;
    if (!ov || ctx.isPlayer(ov) || !ctx.exists(ov) || sideOf(w, ov) || ctx.atWarWith(ov, gov) || ctx.relation(ov, gov) <= -20) continue;
    // the score is the attackers' (the rebels'): positive means the government is losing
    if (w.warScore <= 10) continue;
    joinWar(ctx, wid, ov, 'def', 'suserania');
    ctx.chronicle('war.declared', [ov, gov], `${ctx.stateName(ov)} entra na ${w.name.toLowerCase()} para salvar o governo de ${ctx.stateName(gov)}, seu vassalo.`, { war: wid }, 2);
  }
}

/** Why `me` cannot join a running war on `side` (null: it can), and the obligation that lets it (spec 0.4.2 § 1). */
export function joinWarCheck(ctx: Ctx, me: StateId, w: War, side: 'att' | 'def'): { blocked: string | null; why?: string; leader?: StateId } {
  if (sideOf(w, me)) return { blocked: 'Você já está nesta guerra.' };
  const friends = side === 'att' ? w.attackers : w.defenders;
  const enemies = side === 'att' ? w.defenders : w.attackers;
  if (enemies.some((e) => ctx.allies(me).includes(e))) return { blocked: 'Você é aliado de quem está do outro lado.' };
  for (const f of friends) {
    if (isRebel(ctx, f)) continue;
    const F = ctx.s.states[f];
    const ties: string[] = [];
    if (F?.overlord === me) ties.push('vassalagem');
    if (ctx.s.states[me]?.overlord === f) ties.push('suserania');
    for (const t of ctx.s.diplomacy.treaties) {
      if (!t.members.includes(me) || !t.members.includes(f)) continue;
      if (t.type === 'alliance') ties.push('aliança');
      if (t.type === 'defensive_pact' && side === 'def') ties.push('pacto defensivo');
      if (t.type === 'guarantee' && t.members[0] === me && t.members[1] === f && side === 'def') ties.push('garantia');
    }
    if (ties.length) {
      // spec 0.17.0 leg-5: isolation and neutrality keep us out (neutrality: except to defend whoever guarantees us)
      const lock = joinWarLock(ctx, me, friends, side);
      if (lock) return { blocked: lock.text };
      return { blocked: null, why: ties[0], leader: f };
    }
  }
  return { blocked: 'Você não tem aliança, garantia nem vassalagem com ninguém desse lado.' };
}

/** The player enters a running war beside a state it is bound to (vassal, overlord, ally, guarantee). */
export function playerJoinWar(ctx: Ctx, me: StateId, warId: string, side: 'att' | 'def'): { ok: boolean; text: string } {
  const w = ctx.s.wars[warId];
  if (!w) return { ok: false, text: 'Guerra inexistente.' };
  const chk = joinWarCheck(ctx, me, w, side);
  if (chk.blocked) return { ok: false, text: chk.blocked };
  joinWar(ctx, warId, me, side, chk.why);
  return { ok: true, text: `Você entra na ${w.name.toLowerCase()} ao lado de ${ctx.stateName(chk.leader!)} (${chk.why}).` };
}

/** Foreign intervention in revolutions (docs/03 § 5.3): patrons of oppressed nations back independence
 * risings (Russia for the Orthodox Balkans, rivals of the oppressor); conservative great powers may help
 * a fellow monarchy crush a liberal revolution next door. The player is never pulled in. */
function interveneInRevolt(ctx: Ctx, w: War, stateId: StateId, rebelId: StateId, m: Movement, provs: string[]): void {
  const st = ctx.s.states[stateId];
  const rng = ctx.rng(`revolt-intervene/${w.id}`);
  const relCount: Record<string, number> = {};
  for (const p of provs) {
    for (const [r, sh] of Object.entries(ctx.s.provinces[p].religions)) relCount[r] = (relCount[r] ?? 0) + sh;
  }
  const rebelReligion = Object.entries(relCount).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
  let joined = 0;
  for (const g of ctx.s.diplomacy.concert.members) {
    if (joined >= 1 || g === stateId || ctx.isPlayer(g) || !ctx.exists(g) || ctx.atWar(g)) continue;
    const G = ctx.s.states[g];
    if (ctx.allies(g).includes(stateId) || G.overlord) continue;
    if (isSeparatist(m, st)) {
      const amb = ctx.s.ambitions.ai[g];
      const motive =
        (G.strategy?.contain.includes(stateId) ? 1 : 0) +
        (amb?.themes.includes('independence') ? 1 : 0) +
        (rebelReligion && rebelReligion === G.stateReligion && rebelReligion !== st.stateReligion ? 1 : 0);
      if (!motive || ctx.relation(g, stateId) > 20 || !ctx.reachable(g, stateId)) continue;
      if (!rng.chance(0.2 + 0.15 * motive)) continue;
      joinWar(ctx, w.id, g, 'att');
      ctx.chronicle('war.declared', [g, stateId, rebelId], `${G.name} intervém em apoio à revolta em ${st.name}.`, { war: w.id }, 3);
      joined++;
    } else if (m.kind === 'liberal' || m.kind === 'socialist') {
      if (G.government !== 'absolute_monarchy' || !ctx.neighbors(g).includes(stateId) || ctx.relation(g, stateId) < 30) continue;
      if (!rng.chance(0.25)) continue;
      joinWar(ctx, w.id, g, 'def');
      ctx.chronicle('war.declared', [g, stateId, rebelId], `${G.name} envia tropas para esmagar a revolução em ${st.name}.`, { war: w.id }, 3);
      joined++;
    }
  }
}

// ------------------------------------------------------------------ fronts

function controlledBy(ctx: Ctx, side: StateId[]): Set<string> {
  const set = new Set(side);
  const out = new Set<string>();
  for (const pid of ctx.provinceIds()) if (set.has(ctx.s.provinces[pid].controller)) out.add(pid);
  return out;
}

export function rebuildFronts(ctx: Ctx, w: War): void {
  const old = new Map(w.fronts.map((f) => [f.id, f]));
  const fronts: Front[] = [];
  // provinces by controller, in sorted order (docs/11 § 4.4: one pass over the map instead of one per pair)
  const held = new Map<StateId, string[]>();
  const sides = new Set([...w.attackers, ...w.defenders]);
  for (const pid of ctx.provinceIds()) {
    const c = ctx.s.provinces[pid].controller;
    if (!sides.has(c)) continue;
    let arr = held.get(c);
    if (!arr) held.set(c, (arr = []));
    arr.push(pid);
  }
  for (const a of w.attackers) {
    for (const d of w.defenders) {
      const aProv = new Set<string>();
      const dProv = new Set<string>();
      for (const pid of held.get(a) ?? []) {
        for (const n of ctx.adjacency(pid)) {
          const np = ctx.s.provinces[n];
          if (np && np.controller === d) {
            aProv.add(pid);
            dProv.add(n);
          }
        }
      }
      let naval = false;
      // military access: across a third state's land to an enemy that borders it (spec 0.5.0 dip-7)
      if (dProv.size === 0) transitFront(ctx, a, d, held, sides, aProv, dProv);
      if (dProv.size === 0) {
        // amphibious front: the fleet must reach the landing zone and not be outgunned there (docs/11 § 6.2)
        const mine = w.attackers.includes(a) ? w.attackers : w.defenders;
        const theirs = mine === w.attackers ? w.defenders : w.attackers;
        const ok = new Map<string, boolean>();
        const targets = (held.get(d) ?? []).filter((p) => {
          const z = ctx.s.provinces[p].seaZone;
          if (!ctx.s.provinces[p].port || !z) return false;
          if (!ok.has(z)) ok.set(z, reachZones(ctx, a).has(z) && landingPossible(ctx, mine, theirs, z));
          return ok.get(z)!;
        });
        if (targets.length) {
          targets.slice(0, 4).forEach((p) => dProv.add(p));
          naval = true;
        }
      }
      if (dProv.size === 0) continue;
      const id = `${a}>${d}`;
      const prev = old.get(id);
      const key = a < d ? `${a}:${d}` : `${d}:${a}`;
      const name = naval ? `Desembarque em ${ctx.provinceName([...dProv][0])}` : ctx.content.fronts[key] ?? `Frente de ${ctx.provinceName(central([...dProv], ctx))}`;
      fronts.push({
        id,
        name,
        attacker: a,
        defender: d,
        attackerProvinces: [...aProv].sort(),
        defenderProvinces: [...dProv].sort(),
        attackerPosture: prev?.attackerPosture ?? 'attack',
        defenderPosture: prev?.defenderPosture ?? 'hold',
        last: prev?.last,
        naval,
      });
    }
  }
  w.fronts = fronts;
}

/** Land transit (spec 0.5.0 dip-7): a belligerent with military access granted by a state outside the war reaches the
 * enemy across that state's land. Treaty members are [receiver, grantor]. Both directions of the front count. */
function transitFront(ctx: Ctx, a: StateId, d: StateId, held: Map<StateId, string[]>, sides: Set<StateId>, aProv: Set<string>, dProv: Set<string>): void {
  const grantors = (who: StateId) => ctx.s.diplomacy.treaties.filter((t) => t.type === 'military_access' && t.members[0] === who && !sides.has(t.members[1]) && ctx.exists(t.members[1])).map((t) => t.members[1]);
  const tryVia = (x: StateId, mine: StateId, theirs: StateId, myOut: Set<string>, theirOut: Set<string>) => {
    const viaProvs = new Set(ctx.provincesOf(x));
    const touchMine = (held.get(mine) ?? []).filter((p) => ctx.adjacency(p).some((n) => viaProvs.has(n)));
    const touchTheirs = (held.get(theirs) ?? []).filter((p) => ctx.adjacency(p).some((n) => viaProvs.has(n)));
    if (!touchMine.length || !touchTheirs.length) return false;
    touchMine.forEach((p) => myOut.add(p));
    touchTheirs.forEach((p) => theirOut.add(p));
    return true;
  };
  for (const x of grantors(a).sort()) if (tryVia(x, a, d, aProv, dProv)) return;
  for (const x of grantors(d).sort()) if (tryVia(x, d, a, dProv, aProv)) return;
}

function central(pids: string[], ctx: Ctx): string {
  if (pids.length <= 2) return pids[0];
  let cx = 0;
  let cy = 0;
  for (const p of pids) {
    cx += ctx.s.provinces[p].centroid[0];
    cy += ctx.s.provinces[p].centroid[1];
  }
  cx /= pids.length;
  cy /= pids.length;
  return pids.slice().sort((a, b) => {
    const pa = ctx.s.provinces[a].centroid;
    const pb = ctx.s.provinces[b].centroid;
    return Math.hypot(pa[0] - cx, pa[1] - cy) - Math.hypot(pb[0] - cx, pb[1] - cy) || (a < b ? -1 : 1);
  })[0];
}

/** front allocation: thousands of soldiers each state commits to each of its fronts this month */
/** Exposed for tests: troops each state sends to each front this month. */
export function allocationsForTest(ctx: Ctx): Map<StateId, Map<string, number>> {
  return allocations(ctx);
}

type FrontRef = { warId: string; front: Front; enemy: StateId; support?: 'land' | 'sea' };

/** the provinces each state controls, once per Ctx */
const heldMemo = new WeakMap<Ctx, Map<StateId, string[]>>();
function heldBy(ctx: Ctx, id: StateId): string[] {
  let m = heldMemo.get(ctx);
  if (!m) {
    m = new Map();
    for (const pid of ctx.provinceIds()) {
      const c = ctx.s.provinces[pid].controller;
      let arr = m.get(c);
      if (!arr) m.set(c, (arr = []));
      arr.push(pid);
    }
    heldMemo.set(ctx, m);
  }
  return m.get(id) ?? [];
}
const routeMemo = new WeakMap<Ctx, Map<string, 'land' | 'sea' | null>>();
/** spec 0.12.1 fra-1: how `x` reaches its ally `host`'s land — next to it, or by sea to one of its ports */
export function supportRoute(ctx: Ctx, x: StateId, host: StateId): 'land' | 'sea' | null {
  let m = routeMemo.get(ctx);
  if (!m) routeMemo.set(ctx, (m = new Map()));
  const k = `${x}>${host}`;
  if (m.has(k)) return m.get(k)!;
  const hostLand = heldBy(ctx, host);
  let r: 'land' | 'sea' | null = null;
  if (hostLand.some((p) => ctx.adjacency(p).some((n) => ctx.s.provinces[n]?.controller === x))) r = 'land';
  else if ((ctx.s.states[x]?.navy.ships ?? 0) > 0) {
    const reach = reachZones(ctx, x);
    if (hostLand.some((p) => ctx.s.provinces[p].port && ctx.s.provinces[p].seaZone && reach.has(ctx.s.provinces[p].seaZone!))) r = 'sea';
  }
  m.set(k, r);
  return r;
}

/** spec 0.12.1 tet-1: thousands a side of the front holds — the provinces on the line, more with its rails there */
export function frontCapacity(ctx: Ctx, f: Front, side: 'att' | 'def'): number {
  const n = f.attackerProvinces.length + f.defenderProvinces.length;
  const lead = side === 'att' ? f.attacker : f.defender;
  const provs = side === 'att' ? f.attackerProvinces : f.defenderProvinces;
  const net = ctx.railNet(lead);
  const rail = provs.length ? provs.filter((p) => net.has(p)).length / provs.length : 0;
  return Math.max(1, n) * ctx.bal.war.frontPerProvince * (1 + ctx.bal.war.frontRailBonus * rail);
}

function frontsByState(ctx: Ctx): Map<StateId, FrontRef[]> {
  const frontsOf = new Map<StateId, FrontRef[]>();
  for (const wid of sortedIds(ctx.s.wars)) {
    const w = ctx.s.wars[wid];
    for (const f of w.fronts) {
      const push = (s: StateId, enemy: StateId) => {
        if (!frontsOf.has(s)) frontsOf.set(s, []);
        frontsOf.get(s)!.push({ warId: wid, front: f, enemy });
      };
      push(f.attacker, f.defender);
      push(f.defender, f.attacker);
      // spec 0.12.1 fra-1: allies on the same side who reach the front owner's land join its front
      if (f.naval) continue;
      for (const [lead, enemy] of [[f.attacker, f.defender], [f.defender, f.attacker]] as const) {
        const mates = w.attackers.includes(lead) ? w.attackers : w.defenders;
        for (const x of mates) {
          if (x === lead || !ctx.exists(x)) continue;
          const route = supportRoute(ctx, x, lead);
          if (!route) continue;
          if (!frontsOf.has(x)) frontsOf.set(x, []);
          frontsOf.get(x)!.push({ warId: wid, front: f, enemy, support: route });
        }
      }
    }
  }
  return frontsOf;
}

/** One state's split of its army over its fronts: the weight of each (the player's own or the automatic one), the
 *  automatic weight, and the troops (thousands) it gets. Fronts the player gave no weight keep the automatic one
 *  (spec 0.5.0 war-1): touching one front never starves the others. */
function allocateState(ctx: Ctx, s: StateId, list: FrontRef[]): Map<string, { weight: number; auto: number; troops: number; ordered: boolean }> {
  const st = ctx.s.states[s];
  const orders = st.frontOrders ?? {};
  const manual = ctx.isPlayer(s) && !ctx.s.settings.autoWar;
  const autoRaw = list.map((x) => {
    const e = ctx.s.states[x.enemy];
    const landing = (x.front.naval && x.front.attacker === s) || x.support === 'sea';
    // the player chooses whether its armies join allies' expeditions overseas (Settings); in its own war
    // (it leads its side) the landing is the war it chose, and the AI always may
    if (landing && ctx.isPlayer(s) && !ctx.s.settings.overseasExpeditions) {
      const w = ctx.s.wars[x.warId];
      const side = w ? sideOf(w, s) : undefined;
      if (w && side && sideLeader(w, side) !== s) return 0;
    }
    return Math.max(1, (e?.army.size ?? 1) * (e?.army.quality ?? 30)) * (x.front.naval && x.front.attacker === s ? 0.3 : 1) * (x.support ? ctx.bal.war.allySupportWeight : 1);
  });
  // the automatic weight on the slider's scale: the front that needs most is 1
  const top = Math.max(0, ...autoRaw);
  const auto = autoRaw.map((a) => (top > 0 ? Math.round((a / top) * 100) / 100 : 0));
  const weights = list.map((x, i) => {
    const o = manual ? orders[`${x.warId}/${x.front.id}`] : undefined;
    return o?.share !== undefined ? o.share : manual ? auto[i] : autoRaw[i];
  });
  const army = st.army.size;
  // a landing (or an ally's front reached by sea) is limited by the share of the army that can go and by what the
  // fleet can carry (docs/11 § 6.1); spec 0.12.1 tet-1: every front by what its line holds
  const caps = list.map((x) => {
    const bySea = (x.front.naval && x.front.attacker === s) || x.support === 'sea';
    const lift = transportCapacity(ctx, s) * (x.support === 'sea' ? ctx.bal.war.allySeaLift : 1);
    const ship = bySea ? army * Math.min(0.35, lift / Math.max(1, army)) : Infinity;
    const w = ctx.s.wars[x.warId];
    const side: 'att' | 'def' = w && (w.attackers.includes(s) === w.attackers.includes(x.front.attacker)) ? 'att' : 'def';
    return Math.min(ship, frontCapacity(ctx, x.front, side));
  });
  // tet-2: what a front cannot take goes to the others by their weight; what none can take stays in reserve
  const troops = list.map(() => 0);
  let left = army;
  const open = new Set(list.map((_, i) => i).filter((i) => weights[i] > 0));
  for (let pass = 0; pass < 6 && left > 0.05 && open.size; pass++) {
    const tw = [...open].reduce((t, i) => t + weights[i], 0) || 1;
    let used = 0;
    for (const i of [...open]) {
      const give = Math.min(left * (weights[i] / tw), caps[i] - troops[i]);
      troops[i] += give;
      used += give;
      if (troops[i] >= caps[i] - 1e-6) open.delete(i);
    }
    left -= used;
    if (used < 0.05) break;
  }
  const out = new Map<string, { weight: number; auto: number; troops: number; ordered: boolean }>();
  list.forEach((x, i) => {
    const key = `${x.warId}/${x.front.id}`;
    out.set(key, { weight: manual ? weights[i] : auto[i], auto: auto[i], troops: troops[i], ordered: manual && orders[key]?.share !== undefined });
  });
  return out;
}

function allocations(ctx: Ctx): Map<StateId, Map<string, number>> {
  const out = new Map<StateId, Map<string, number>>();
  for (const [s, list] of [...frontsByState(ctx).entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const m = new Map<string, number>();
    for (const [k, v] of allocateState(ctx, s, list)) m.set(k, v.troops);
    out.set(s, m);
  }
  return out;
}

/** Pure (views): how a state splits its army over its fronts this month, by `war/front` key. */
export function frontAllocation(ctx: Ctx, s: StateId): Map<string, { weight: number; auto: number; troops: number; ordered: boolean }> {
  const list = frontsByState(ctx).get(s);
  return list ? allocateState(ctx, s, list) : new Map();
}

function bestGeneral(ctx: Ctx, id: StateId): { name: string; mil: number } {
  const st = ctx.s.states[id];
  let best = { name: '', mil: 2 };
  for (const g of st.army.generals) {
    const c = ctx.s.characters[g];
    if (c && !c.died && c.competence.mil > best.mil) best = { name: c.name, mil: c.competence.mil };
  }
  return best;
}

function sideForce(ctx: Ctx, w: War, s: StateId, alloc: number, ownProvs: string[], defending: boolean, posture: FrontPosture, enemyProvs: string[]): { force: number; breakdown: Record<string, number> } {
  const st = ctx.s.states[s];
  const gen = bestGeneral(ctx, s);
  const genF = 0.85 + 0.05 * gen.mil;
  const qual = st.army.quality / 50;
  const doctrine = DOCTRINE[st.army.doctrine] ?? 1;
  const infra = ownProvs.length ? ownProvs.reduce((t, p) => t + ctx.s.provinces[p].infrastructure, 0) / ownProvs.length : 0;
  // rails bring men and shells to the front (docs/03 § 2.7)
  const net = ctx.railNet(s);
  const supply = 0.75 + 0.08 * infra + (ownProvs.some((p) => net.has(p)) ? ctx.bal.railways.supply : 0) + techBonus(ctx, s, 'supply');
  const exh = w.exhaustion[s] ?? 0;
  const morale = clamp(1 - exh / 200 + st.stability / 400, 0.5, 1.2) * (1 + techBonus(ctx, s, 'morale'));
  let terrain = 1;
  let fort = 1;
  if (defending) {
    const tset = ownProvs.length ? ownProvs : enemyProvs;
    terrain = tset.reduce((t, p) => t + (TERRAIN_DEF[ctx.s.provinces[p].terrain] ?? 1), 0) / Math.max(1, tset.length);
    const maxFort = Math.max(0, ...ownProvs.map((p) => ctx.s.provinces[p].fortLevel));
    fort = (1 + 0.12 * maxFort) * (1 + techBonus(ctx, s, 'defense'));
  }
  const postureF = posture === 'attack' ? 1 : posture === 'hold' ? (defending ? 1.15 : 0.8) : posture === 'siege' ? 0.9 : 0.65;
  if (defending && st.tier === 'insurgent') fort *= 1.8; // guerrilla in mountains and desert
  const force = alloc * qual * doctrine * genF * supply * morale * terrain * fort * postureF;
  return {
    force,
    breakdown: {
      tropas: Math.round(alloc),
      qualidade: round2(qual * doctrine),
      general: round2(genF),
      suprimento: round2(supply),
      moral: round2(morale),
      terreno: round2(terrain),
      fortaleza: round2(fort),
      postura: round2(postureF),
    },
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Exposed for tests (spec 0.12.1): resolve one front with the month's allocations. */
export function resolveFrontForTest(ctx: Ctx, w: War, f: Front): void {
  resolveFront(ctx, w, f, allocations(ctx), ctx.rng(`test:${w.id}:${f.id}`));
}

function resolveFront(ctx: Ctx, w: War, f: Front, alloc: Map<StateId, Map<string, number>>, rng: ReturnType<Ctx['rng']>): void {
  const key = `${w.id}/${f.id}`;
  // spec 0.12.1 fra-3/tet-2: each side is its owner plus the allies who sent troops here, within what the line holds
  const team = (lead: StateId, side: 'att' | 'def') => {
    const mates = w.attackers.includes(lead) ? w.attackers : w.defenders;
    const list = [lead, ...mates.filter((x) => x !== lead)].map((id) => ({ id, t: alloc.get(id)?.get(key) ?? 0 })).filter((c) => c.id === lead || c.t > 0);
    const total = list.reduce((a, c) => a + c.t, 0);
    const cap = frontCapacity(ctx, f, side);
    if (total > cap) for (const c of list) c.t *= cap / total;
    return { list, total: Math.min(total, cap), cap, capped: total > cap + 0.05 };
  };
  const aTeam = team(f.attacker, 'att');
  const dTeam = team(f.defender, 'def');
  const aAlloc = aTeam.total;
  const dAlloc = dTeam.total;
  const aPost = ctx.isPlayer(f.attacker) && !ctx.s.settings.autoWar ? f.attackerPosture : aiPosture(ctx, f, aAlloc, dAlloc, true);
  const dPost = ctx.isPlayer(f.defender) && !ctx.s.settings.autoWar ? f.defenderPosture : aiPosture(ctx, f, dAlloc, aAlloc, false);
  f.attackerPosture = aPost;
  f.defenderPosture = dPost;
  const teamForce = (t: typeof aTeam, defending: boolean, post: FrontPosture, own: string[], enemy: string[]) => {
    const parts = t.list.map((c) => sideForce(ctx, w, c.id, c.t, own, defending, post, enemy));
    const allies = t.list.slice(1).reduce((a, c) => a + c.t, 0);
    const breakdown = { ...parts[0].breakdown, tropas: Math.round(t.list[0].t), ...(allies > 0 ? { aliados: Math.round(allies) } : {}) };
    return { force: parts.reduce((a, p) => a + p.force, 0), breakdown };
  };
  const A = teamForce(aTeam, false, aPost, f.attackerProvinces, f.defenderProvinces);
  const D = teamForce(dTeam, true, dPost, f.defenderProvinces, f.attackerProvinces);
  // machine guns against an army without them (docs/11 § 8.2)
  const fpA = techBonus(ctx, f.attacker, 'firepower');
  const fpD = techBonus(ctx, f.defender, 'firepower');
  if (fpA > fpD) A.force *= 1 + fpA - fpD;
  else if (fpD > fpA) D.force *= 1 + fpD - fpA;
  const noise = rng.noise(ctx.bal.war.noise); // INVARIANT: ±20% max
  const res: FrontResolution = {
    attackerForce: Math.round(A.force),
    defenderForce: Math.round(D.force),
    attackerBreakdown: A.breakdown,
    defenderBreakdown: D.breakdown,
    noise: round2(noise),
    winner: 'none',
    occupied: [],
    casualties: [0, 0],
    allies: { att: aTeam.list.slice(1).map((c) => ({ id: c.id, troops: Math.round(c.t * 10) / 10 })), def: dTeam.list.slice(1).map((c) => ({ id: c.id, troops: Math.round(c.t * 10) / 10 })) },
    cap: { att: Math.round(aTeam.cap), def: Math.round(dTeam.cap), attCapped: aTeam.capped, defCapped: dTeam.capped },
  };
  f.last = res;
  if (aPost === 'hold' && dPost === 'hold') return;
  const ratio = (A.force * noise) / Math.max(1, D.force);
  const wb = ctx.bal.war;
  const atSide = sideOf(w, f.attacker) === 'att';
  if (ratio > 1.12) {
    res.winner = 'attacker';
    res.casualties = [aAlloc * wb.casualtyWinner, dAlloc * wb.casualtyLoser];
    res.occupied = advance(ctx, w, f.attacker, f.defender, f.defenderProvinces, ratio - 1.12, aPost === 'siege', f);
    if (aAlloc + dAlloc > 8) {
      if (atSide) w.battlesWon[0]++;
      else w.battlesWon[1]++;
    }
  } else if (ratio < 1 / 1.12) {
    res.winner = 'defender';
    res.casualties = [aAlloc * wb.casualtyLoser, dAlloc * wb.casualtyWinner];
    if (dPost === 'attack' || hasOccupied(ctx, f.defender, f.attacker))
      res.occupied = advance(ctx, w, f.defender, f.attacker, f.attackerProvinces, 1 / ratio - 1.12, false, f);
    if (aAlloc + dAlloc > 8) {
      if (atSide) w.battlesWon[1]++;
      else w.battlesWon[0]++;
    }
  } else {
    res.casualties = [aAlloc * 0.012, dAlloc * 0.012];
  }
  if (aPost === 'raid') res.casualties[1] *= 1.3;
  // field medicine, and disease for armies far from their tropics (docs/11 § 6.3); spec 0.12.1 fra-3: a side's losses
  // split by what each state sent
  const bleed = (t: typeof aTeam, base: number) => {
    let sum = 0;
    for (const c of t.list) {
      const share = t.total > 0 ? c.t / t.total : c.id === t.list[0].id ? 1 : 0;
      const k = base * share * (1 - Math.min(0.5, techBonus(ctx, c.id, 'attrition'))) + c.t * tropicalAttrition(ctx, c.id, f.defenderProvinces);
      applyCasualties(ctx, c.id, k);
      sum += k;
    }
    return sum;
  };
  res.casualties = [bleed(aTeam, res.casualties[0]), bleed(dTeam, res.casualties[1])];
  const big = aAlloc + dAlloc > 120 && res.winner !== 'none' && rng.chance(0.25);
  if (big) {
    const place = ctx.provinceName(res.occupied[0] ?? f.defenderProvinces[0]);
    const winner = res.winner === 'attacker' ? f.attacker : f.defender;
    const loser = res.winner === 'attacker' ? f.defender : f.attacker;
    ctx.chronicle('battle', [winner, loser], `Batalha de ${place}: ${ctx.stateName(winner)} derrota ${ctx.stateName(loser)} (${f.name}).`, { war: w.id, front: f.id }, 1);
  }
}

function hasOccupied(ctx: Ctx, owner: StateId, occupier: StateId): boolean {
  return ctx.provincesOf(owner).some((p) => ctx.s.provinces[p].controller === occupier);
}

function aiPosture(ctx: Ctx, f: Front, mine: number, theirs: number, attacking: boolean): FrontPosture {
  if (mine > theirs * 1.3) return 'attack';
  if (attacking && mine > theirs * 0.95) return 'attack';
  if (!attacking && mine > theirs * 1.1) return 'attack';
  return 'hold';
}

function applyCasualties(ctx: Ctx, id: StateId, k: number): void {
  const st = ctx.s.states[id];
  if (!st) return;
  st.army.size = Math.max(1, Math.round((st.army.size - k) * 10) / 10);
}

/** occupy provinces of `loser` along the front; progress accumulates so each province takes time;
 * own provinces are liberated first; forts need extra siege months. */
function advance(ctx: Ctx, w: War, winner: StateId, loser: StateId, candidates: string[], margin: number, siege: boolean, f: Front): string[] {
  const out: string[] = [];
  const pkey = `occ:${w.id}:${f.id}:${winner}`;
  let inc = Math.min(1.6, 0.35 + margin * 1.2);
  if (ctx.s.states[loser]?.tier === 'insurgent') inc *= 0.3; // guerrilla war drags on
  let prog = ((ctx.s.worldFlags[pkey] as number) ?? 0) + inc;
  const own = ctx.provincesOf(winner).filter((p) => ctx.s.provinces[p].controller === loser && candidates.includes(p));
  const pool = own.length ? own : candidates.filter((p) => ctx.s.provinces[p].controller === loser);
  const sorted = pool.slice().sort((a, b) => ctx.s.provinces[a].fortLevel - ctx.s.provinces[b].fortLevel || ctx.s.provinces[b].development - ctx.s.provinces[a].development || (a < b ? -1 : 1));
  for (const pid of sorted) {
    if (prog < 1) break;
    const p = ctx.s.provinces[pid];
    if (p.fortLevel > 0 && p.owner !== winner) {
      const key = `siege:${w.id}:${pid}`;
      const sp = ((ctx.s.worldFlags[key] as number) ?? 0) + (siege ? 2 : 1);
      if (sp < p.fortLevel + 1) {
        ctx.s.worldFlags[key] = sp;
        prog = Math.min(prog, 1);
        break;
      }
      delete ctx.s.worldFlags[key];
    }
    prog -= 1;
    p.controller = winner;
    p.occupiedSince = p.owner === winner ? undefined : ctx.turn;
    out.push(pid);
  }
  ctx.s.worldFlags[pkey] = Math.round(Math.min(prog, 1.5) * 100) / 100;
  if (out.length && (ctx.isPlayer(winner) || ctx.isPlayer(loser)))
    ctx.ticker(`${f.name}: ${ctx.stateName(winner)} ${ctx.provincesOf(winner).includes(out[0]) ? 'retoma' : 'ocupa'} ${out.map((p) => ctx.provinceName(p)).join(', ')}.`, { kind: 'war', id: w.id }, 2);
  return out;
}

// ------------------------------------------------------------------ score, exhaustion, peace

function sideDev(ctx: Ctx, side: StateId[]): number {
  let d = 0;
  for (const s of side) for (const p of ctx.provincesOf(s)) d += ctx.s.provinces[p].development;
  return d;
}
function occupiedDev(ctx: Ctx, side: StateId[], by: StateId[]): number {
  const set = new Set(by);
  let d = 0;
  for (const s of side) for (const p of ctx.provincesOf(s)) if (set.has(ctx.s.provinces[p].controller)) d += ctx.s.provinces[p].development * (ctx.s.provinces[p].capitalOf ? 3 : 1);
  return d;
}
/** a movement of a culture that is not the state's own (independence even when its goal says unification) */
export function isSeparatist(m: Movement, st: { primaryCulture: string; acceptedCultures: string[] } | undefined): boolean {
  if (m.goal === 'independence') return true;
  if (!st || !m.culture || (m.kind !== 'nationalist' && m.kind !== 'separatist')) return false;
  return m.culture !== st.primaryCulture && !st.acceptedCultures.includes(m.culture);
}

function rebelHeldDev(ctx: Ctx, rebel: StateId): number {
  let d = 0;
  for (const pid of ctx.provinceIds()) if (ctx.s.provinces[pid].controller === rebel) d += ctx.s.provinces[pid].development;
  return d;
}

function computeWarScore(ctx: Ctx, w: War): void {
  let occ: number;
  if (w.civil) {
    const rebel = w.attackers[0];
    const owner = w.defenders[0];
    const total = Math.max(10, sideDev(ctx, [owner]));
    occ = (100 * rebelHeldDev(ctx, rebel)) / (total * 0.45) - 30;
  } else {
    const occD = (100 * occupiedDev(ctx, w.defenders, w.attackers)) / Math.max(25, sideDev(ctx, w.defenders) * 0.35);
    const occA = (100 * occupiedDev(ctx, w.attackers, w.defenders)) / Math.max(25, sideDev(ctx, w.attackers) * 0.35);
    occ = occD - occA;
  }
  const battles = clamp((w.battlesWon[0] - w.battlesWon[1]) * 1, -25, 25);
  if (occ > 5) w.monthsAdvantage[0]++;
  else if (occ < -5) w.monthsAdvantage[1]++;
  const ticking = clamp((w.monthsAdvantage[0] - w.monthsAdvantage[1]) * 0.6, -25, 25);
  const blockade = ctx.s.states[w.defenders[0]]?.flags.blockaded !== undefined ? 8 : ctx.s.states[w.attackers[0]]?.flags.blockaded !== undefined ? -8 : 0;
  w.warScore = Math.round(clamp(occ * 0.6 + battles + ticking + blockade, -100, 100));
}

function updateExhaustion(ctx: Ctx, w: War): void {
  for (const s of [...w.attackers, ...w.defenders]) {
    const st = ctx.s.states[s];
    if (!st) continue;
    const ownOcc = ctx.provincesOf(s).filter((p) => ctx.s.provinces[p].controller !== s).length / Math.max(1, ctx.provincesOf(s).length);
    // opi-3: a belligerent people tires slower, a pacifist one faster
    const inc = (ctx.bal.war.exhaustionPerMonth + ownOcc * 4 + (st.army.mobilized ? 0.3 : 0)) * exhaustionMult(ctx, s);
    w.exhaustion[s] = clamp((w.exhaustion[s] ?? 0) + inc, 0, 100);
    st.warExhaustion = clamp(st.warExhaustion + inc * 0.8 * (st.politics ? (ctx.bal.factions.exhaustionByForeign[st.reforms.foreign_policy ?? 1] ?? 1) * programExhaustion(ctx, s) : 1), 0, 100);
    if (st.army.mobilized) st.army.mobilizedMonths++;
  }
}

/** blockade per zone (docs/11 § 6.2): a coast is blockaded when the enemy dominates every one of its sea zones */
function blockades(ctx: Ctx, w: War): void {
  const presence = (side: StateId[], z: string) => side.reduce((t, s) => t + zonePresence(ctx, s, z), 0);
  const check = (s: StateId, mine: StateId[], theirs: StateId[]) => {
    const zones = [...ctx.seaZonesOf(s)];
    if (!zones.length) return;
    if (zones.every((z) => { const e = presence(theirs, z); return e > 5 && e > presence(mine, z) * 1.5; })) ctx.s.states[s].flags.blockaded = w.id;
  };
  for (const s of w.defenders) check(s, w.defenders, w.attackers);
  for (const s of w.attackers) check(s, w.attackers, w.defenders);
}

/**
 * Repairs (also for saves made before the fix): a state flagged dead that still owns land is alive; a province held
 * by a state that is gone, or that is no longer at war with its owner, goes back to the owner.
 */
function repairOccupations(ctx: Ctx): void {
  let changed = false;
  for (const id of ctx.stateIds()) {
    const st = ctx.s.states[id];
    if (st.dead && st.flags.renamed_to === undefined && st.tier !== 'insurgent' && st.flags.rebel === undefined && ctx.provincesOf(id).length) {
      st.dead = false;
      changed = true;
    }
  }
  const atWar = (a: StateId, b: StateId) => Object.values(ctx.s.wars).some((w) => (w.attackers.includes(a) && w.defenders.includes(b)) || (w.attackers.includes(b) && w.defenders.includes(a)));
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    if (p.controller === p.owner) continue;
    const c = ctx.s.states[p.controller];
    if (!c || c.dead || !atWar(p.controller, p.owner)) {
      p.controller = p.owner;
      changed = true;
    }
  }
  if (changed) ctx.invalidate();
}

export function warsMonthly(ctx: Ctx): void {
  const rng = ctx.rng('war');
  repairOccupations(ctx);
  if (ctx.date.month === 1) overlordsReconsider(ctx);
  for (const id of ctx.liveStates()) delete ctx.s.states[id].flags.blockaded;
  for (const wid of sortedIds(ctx.s.wars)) {
    const w = ctx.s.wars[wid];
    if (!w) continue;
    w.attackers = w.attackers.filter((s) => participantAlive(ctx, s));
    w.defenders = w.defenders.filter((s) => participantAlive(ctx, s));
    ctx.warsChanged();
    if (!w.attackers.length || !w.defenders.length) {
      endWarByCollapse(ctx, w);
      continue;
    }
    if (!w.attackers.includes(w.leaders[0])) w.leaders[0] = w.attackers[0];
    if (!w.defenders.includes(w.leaders[1])) w.leaders[1] = w.defenders[0];
    rebuildFronts(ctx, w);
    blockades(ctx, w);
  }
  const alloc = allocations(ctx);
  for (const wid of sortedIds(ctx.s.wars)) {
    const w = ctx.s.wars[wid];
    if (!w) continue;
    for (const f of w.fronts) resolveFront(ctx, w, f, alloc, rng);
    computeWarScore(ctx, w);
    updateExhaustion(ctx, w);
  }
  for (const wid of sortedIds(ctx.s.wars)) {
    const w = ctx.s.wars[wid];
    if (!w) continue;
    if (ultimatumsDue(ctx, w)) continue;
    aiCalls(ctx, w);
    const months = ctx.turn - w.startTurn;
    if (months >= ctx.bal.war.maxMonths && !w.exhaustionPeaceOffered) {
      exhaustionPeace(ctx, w);
      continue;
    }
    aiPeace(ctx, w);
  }
}

/** The terms of the exhaustion peace: with a clear score (spec 0.5.0 war-7), the winner gets what the score buys. */
export function exhaustionTerms(ctx: Ctx, w: War): { terms: PeaceTerm[]; winner: 'att' | 'def' | 'none' } {
  if (w.civil || Math.abs(w.warScore) <= ctx.bal.warFlow.exhaustionTermsScore) return { terms: [{ kind: 'white_peace' }], winner: 'none' };
  const winner = w.warScore > 0 ? 'att' : 'def';
  const terms = desiredTerms(ctx, w, winner, Math.abs(w.warScore));
  return terms.every((t) => t.kind === 'white_peace') ? { terms: [{ kind: 'white_peace' }], winner: 'none' } : { terms, winner };
}

/** INVARIANT: no war lasts more than 72 months without the exhaustion-peace event. */
function exhaustionPeace(ctx: Ctx, w: War): void {
  w.exhaustionPeaceOffered = true;
  const playerSide = sideOf(w, ctx.player);
  const { terms, winner } = exhaustionTerms(ctx, w);
  const white = winner === 'none';
  if (playerSide && !ctx.s.meta.observer) {
    w.pendingTerms = { kind: 'exhaustion', terms, winner, turn: ctx.turn };
    const iWin = winner === playerSide;
    const wl = winner === 'att' ? w.leaders[0] : w.leaders[1];
    const mine = playerSide === 'att' ? w.warScore : -w.warScore;
    pushSystemEvent(ctx, ctx.player, {
      id: 'system.exhaustion_peace',
      kind: 'crisis',
      title: white ? 'Paz branca por exaustão' : 'Paz por exaustão, conforme o placar',
      text: white
        ? `Seis anos de ${w.name.toLowerCase()} esgotaram homens, cofres e paciência. Diplomatas neutros propõem restaurar as fronteiras de antes da guerra. Recusar agora será visto como obstinação.`
        : `Seis anos de ${w.name.toLowerCase()} esgotaram homens, cofres e paciência. Diplomatas neutros propõem a paz conforme o placar (${mine > 0 ? '+' : ''}${mine} para nós): ${describeTerms(ctx, terms)}, a favor de ${ctx.stateName(wl)}. Recusar agora será visto como obstinação.`,
      image: 'battle',
      choices: [
        { id: 'accept', label: white ? 'Aceitar a paz branca' : 'Aceitar a paz', effects: [['state.stability', 5]], default: true, fx: white ? 'fronteiras de antes da guerra' : `${iWin ? 'ganhamos' : 'cedemos'}: ${describeTerms(ctx, terms)}` },
        { id: 'refuse', label: 'Lutar até o fim', effects: [['state.stability', -15], ['state.warExhaustion', 20], ['state.prestige', -5]] },
      ],
      anchors: [w.id],
    }, { $THIS: ctx.player, $TARGET: w.id } as never);
    ctx.chronicle('war.peace', [...w.attackers, ...w.defenders], `Seis anos depois, a pressão por ${white ? 'uma paz branca' : 'uma paz conforme o placar'} na ${w.name.toLowerCase()} se torna irresistível.`, { war: w.id }, 2);
    return;
  }
  concludePeace(ctx, w, terms, winner);
}

export function termCost(ctx: Ctx, t: PeaceTerm): number {
  const c = ctx.bal.war.peaceCost;
  switch (t.kind) {
    case 'province': {
      // a nation's heartland (its own culture) is dearer to take than a border march of another people
      const p = ctx.s.provinces[t.province];
      const heart = p && ctx.s.states[p.owner]?.primaryCulture === p.culture && !(t.to && ctx.s.states[t.to]?.primaryCulture === p.culture) ? ctx.bal.war.heartlandCost : 1;
      return Math.max(3, Math.round((p?.development ?? 1) * c.province * heart));
    }
    case 'liberate':
      return c.liberate;
    case 'release':
      return c.liberate;
    case 'vassalize':
      return c.vassalize;
    case 'humiliate':
      return c.humiliate;
    case 'indemnity':
      return c.indemnity;
    case 'debt_transfer':
      return c.debt_transfer;
    case 'reform':
      return c.reform;
    case 'white_peace':
      return 0;
    case 'annex':
      return ANNEX.cost;
    case 'enforce':
      return Math.max(c.humiliate, rulingCost(ctx, t.congress));
    case 'restore':
      return c.humiliate;
    case 'limit_army':
    case 'limit_navy':
    case 'demilitarize':
    case 'reparations':
      return limitTermCost(ctx, t);
    case 'unequal':
      return unequalTermCost(ctx, t);
  }
}

/** The infamy of taking a province: by its development, dearer in a nation's heartland and outside one's regions of
 * interest; none for one's own cores (docs/11 § 5.1). The general peace, a separate peace and a conceded demand use it. */
export function provinceInfamy(ctx: Ctx, p: { development: number; culture: string; cores: StateId[] }, to: StateId, fromCulture: string | undefined, outside: boolean): number {
  if (p.cores.includes(to)) return 0;
  const heart = fromCulture === p.culture && ctx.s.states[to]?.primaryCulture !== p.culture ? ctx.bal.war.heartlandCost : 1;
  return p.development * 0.6 * heart * (outside ? 2 : 1);
}

/** spec 0.7.0 rel-4: the infamy of making a vassal by force, by the vassal's development */
export function vassalizeInfamy(ctx: Ctx, target: StateId): number {
  const g = ctx.bal.grievance;
  const dev = ctx.provincesOf(target).reduce((t, p) => t + ctx.s.provinces[p].development, 0);
  return Math.round(Math.max(g.vassalizeInfamyMin, dev * g.vassalizeInfamyPerDev) * 10) / 10;
}

/** Total annexation (settings.totalAnnexation): conditions and price (docs/DECISIONS.md). */
export const ANNEX = { cost: 90, minOccupied: 0.75, gpRelation: -25, rebelStrength: 45 } as const;

/** Share of a state's development held by `side`, and whether its capital is held. */
function occupation(ctx: Ctx, target: StateId, side: Set<StateId>): { share: number; capital: boolean } {
  let tot = 0;
  let held = 0;
  let capital = false;
  for (const pid of ctx.provincesOf(target)) {
    const p = ctx.s.provinces[pid];
    tot += p.development;
    if (side.has(p.controller)) {
      held += p.development;
      if (p.capitalOf === target) capital = true;
    }
  }
  return { share: tot ? held / tot : 0, capital };
}

function annexBlocked(ctx: Ctx, w: War, side: 'att' | 'def', target: StateId): string | null {
  if (!ctx.s.settings.totalAnnexation) return 'anexação total desligada nas configurações';
  if (!enemySide(w, side).includes(target) || !ctx.exists(target)) return 'esse Estado não é inimigo nesta guerra';
  if (ctx.isPlayer(target)) return 'o Estado do jogador não pode ser anexado';
  const mine = new Set(side === 'att' ? w.attackers : w.defenders);
  const o = occupation(ctx, target, mine);
  if (!o.capital) return 'é preciso ocupar a capital';
  if (o.share < ANNEX.minOccupied) return `é preciso ocupar ${Math.round(ANNEX.minOccupied * 100)}% do território (agora ${Math.round(o.share * 100)}%)`;
  return null;
}

/** Infamy the annexation would cost: heavy, scaled by what is swallowed (lands that were never yours). */
function annexInfamy(ctx: Ctx, target: StateId, by: StateId): number {
  let dev = 0;
  for (const pid of ctx.provincesOf(target)) if (!ctx.s.provinces[pid].cores.includes(by)) dev += ctx.s.provinces[pid].development;
  // spec 0.7.0 rel-4: priced like the land it swallows, taken province by province
  return Math.round(ctx.bal.grievance.annexInfamyBase + dev * ctx.bal.grievance.annexInfamyPerDev);
}

function applyAnnex(ctx: Ctx, target: StateId, by: StateId): string[] {
  const T = ctx.s.states[target];
  const name = T.name;
  const culture = T.primaryCulture;
  const B = ctx.s.states[by];
  B.infamy = clamp(B.infamy + annexInfamy(ctx, target, by), 0, 100);
  const names: string[] = [];
  for (const pid of ctx.provincesOf(target).slice()) {
    names.push(ctx.provinceName(pid));
    transferProvince(ctx, pid, by);
  }
  // the great powers take note
  for (const g of ctx.s.diplomacy.concert.members) if (g !== by && ctx.exists(g)) ctx.addRelation(g, by, ANNEX.gpRelation);
  // the swallowed nation does not disappear from people's minds
  if (culture !== B.primaryCulture && !B.acceptedCultures.includes(culture)) {
    const nat = ctx.content.nations.find((n) => n.formable && n.cultures.includes(culture) && !ctx.exists(n.newStateId));
    const id = `${by}.annexed_${target}_${ctx.turn}`;
    ctx.s.movements[id] = {
      id,
      state: by,
      name: `Resistência ${T.adjective ? T.adjective.toLowerCase() : culture}`,
      kind: 'nationalist',
      culture,
      goal: 'independence',
      nation: nat?.id,
      strength: ANNEX.rebelStrength,
      radicalism: 45,
      supportProvinces: ctx.provincesOf(by).filter((p) => (ctx.s.provinces[p].cultures[culture] ?? 0) >= 0.25).slice(0, 12),
    };
    B.movements.push(id);
  }
  ctx.chronicle('nation.released', [by, target], `${B.name} anexa ${name} inteiro. As cortes da Europa reagem com alarme.`, { annexed: target }, 3);
  return names;
}

/** Terms the winner wants within its war score budget. */
function winnerSet0(w: StateId[]): Set<StateId> {
  return new Set(w);
}

/** A coastal province within one sea zone of the state's ports. */
export function seaReach(ctx: Ctx, pid: string, to: StateId): boolean {
  const p = ctx.s.provinces[pid];
  if (!p?.port || !p.seaZone) return false;
  const zones = ctx.seaZonesOf(to);
  return zones.has(p.seaZone) || (ctx.content.seaZones[p.seaZone]?.neighbors ?? []).some((z) => zones.has(z));
}

/**
 * Can `to` hold this province after the peace (no border gore)? It joins `to`'s land — directly or through other
 * provinces `to` gains in the same treaty (`gaining`) — or it is on the coast within reach of `to`'s ports.
 * A core far inland, with no land link, is not enough: it would be an enclave.
 */
export function canHold(ctx: Ctx, pid: string, to: StateId, gaining?: ReadonlySet<string>): boolean {
  const p = ctx.s.provinces[pid];
  if (!p) return false;
  if (ctx.adjacency(pid).some((n) => ctx.s.provinces[n]?.owner === to || gaining?.has(n))) return true;
  return seaReach(ctx, pid, to);
}

/**
 * Settles a package of cessions so every province joins its new owner by land (through the others in the package)
 * or by sea. What the named state cannot hold goes to `fallback` (the side leader) if it can; otherwise it stays.
 */
export function resolveCessions(ctx: Ctx, items: { pid: string; to: StateId }[], fallback?: StateId): Map<string, StateId | null> {
  const out = new Map<string, StateId | null>();
  const gaining = new Map<StateId, Set<string>>();
  const take = (pid: string, to: StateId) => {
    out.set(pid, to);
    // only land-linked gains extend the chain: a beachhead does not carry the interior with it
    if (!ctx.adjacency(pid).some((n) => ctx.s.provinces[n]?.owner === to || gaining.get(to)?.has(n))) return;
    if (!gaining.has(to)) gaining.set(to, new Set());
    gaining.get(to)!.add(pid);
  };
  let pending = items.slice();
  const pass = (pick: (x: { pid: string; to: StateId }) => StateId | undefined) => {
    let progress = true;
    while (progress) {
      progress = false;
      for (const x of pending.slice()) {
        const to = pick(x);
        if (to && canHold(ctx, x.pid, to, gaining.get(to))) {
          take(x.pid, to);
          pending = pending.filter((y) => y !== x);
          progress = true;
        }
      }
    }
  };
  pass((x) => x.to);
  if (fallback) pass(() => fallback);
  for (const x of pending) out.set(x.pid, null);
  return out;
}

/** Who receives an occupied province: its occupier when that one can hold it, otherwise the side leader. */
function recipient(ctx: Ctx, pid: string, winner: StateId, gaining?: Map<StateId, Set<string>>): StateId {
  const c = ctx.s.provinces[pid]?.controller;
  return c && c !== winner && canHold(ctx, pid, c, gaining?.get(c)) ? c : winner;
}

export function desiredTerms(ctx: Ctx, w: War, winnerSide: 'att' | 'def', budget: number): PeaceTerm[] {
  const winner = winnerSide === 'att' ? w.leaders[0] : w.leaders[1];
  const loserSide = winnerSide === 'att' ? w.defenders : w.attackers;
  const winners = winnerSide === 'att' ? w.attackers : w.defenders;
  const terms: PeaceTerm[] = [];
  let spent = 0;
  if (w.civil) return [{ kind: 'white_peace' }];
  const amb = ctx.s.ambitions.ai[winner];
  const targets = new Set((ctx.content.ambitions.find((a) => a.id === amb?.id)?.targets ?? []).map((p) => ctx.resolveProvince(p)));
  const goal = w.goals.find((g) => winners.includes(g.by));
  // spec 0.6.2 cgr-3: a coalition that wins imposes the congress ruling, nothing more
  if (goal?.kind === 'enforce' && goal.congress) return [{ kind: 'enforce', congress: goal.congress }];
  // spec 0.6.3: a counter-revolution that wins restores the deposed regime first
  if (goal?.kind === 'regime' && loserSide.includes(goal.target) && deposedRegime(ctx, goal.target) && budget >= termCost(ctx, { kind: 'restore', state: goal.target })) {
    terms.push({ kind: 'restore', state: goal.target });
    spent += termCost(ctx, terms[0]);
  }
  if (goal?.kind === 'vassalize' && budget >= termCost(ctx, { kind: 'vassalize' }) && loserSide.length === 1) {
    return [{ kind: 'vassalize' }];
  }
  // spec 0.10.0 col-1: a great power that beats a state not westernized imposes an unequal treaty first
  const lone = loserSide.length === 1 ? loserSide[0] : undefined;
  if (lone && ctx.bal.features.colonies && ctx.s.states[winner]?.tier === 'great_power' && unequalEligible(ctx, lone) && !unequalEligible(ctx, winner) && !ctx.s.states[winner]?.overlord && !unequalBetween(ctx, winner, lone)) {
    // the full terms, or as many as the victory pays for (a port and the tariff at least)
    const full = standardUnequal(ctx, winner, lone);
    const t = [full, { ...full, indemnity: false }, { kind: 'unequal', ports: 2, tariffCap: true } as PeaceTerm, { kind: 'unequal', ports: 1, tariffCap: true } as PeaceTerm, { kind: 'unequal', ports: 1 } as PeaceTerm].find((x) => spent + termCost(ctx, x) <= budget);
    if (t) {
      terms.push(t);
      spent += termCost(ctx, t);
    }
  }
  // colonial/insurgent wars: the winner keeps everything it holds
  if (loserSide.every((l) => ctx.s.states[l]?.tier === 'insurgent')) {
    const held = ctx.provinceIds().filter((p) => loserSide.includes(ctx.s.provinces[p].owner) && winnerSet0(winners).has(ctx.s.provinces[p].controller));
    if (held.length) return held.map((p) => ({ kind: 'province', province: p, to: recipient(ctx, p, winner) }) as PeaceTerm);
  }
  // liberation of oppressed nations by the victor (docs/03 § 5.5): Balkan independence, Polish or Italian causes
  const ws = ctx.s.states[winner];
  for (const l of loserSide) {
    const L = ctx.s.states[l];
    if (!L || L.tier === 'insurgent') continue;
    for (const mid of L.movements) {
      const m = ctx.s.movements[mid];
      if (!m || m.dead || !m.nation || m.strength < 35 || (m.kind !== 'nationalist' && m.kind !== 'separatist')) continue;
      const nd = nationDef(ctx, m.nation);
      if (!nd || !isReleasable(nd) || ctx.exists(nd.newStateId) || nd.cultures.includes(ws.primaryCulture)) continue;
      // a state cannot be "liberated" from its own nation (Piedmont is the Italian cause, not its oppressor)
      if (nd.formableBy.includes(l) || nd.cultures.includes(L.primaryCulture)) continue;
      const cost = termCost(ctx, { kind: 'liberate', nation: m.nation });
      const motive = ws.strategy?.contain.includes(l) || ctx.s.ambitions.ai[winner]?.themes.includes('independence') || ctx.s.ambitions.ai[winner]?.themes.includes('hegemony');
      if (motive && spent + cost <= budget && terms.length < 2) {
        terms.push({ kind: 'liberate', nation: m.nation });
        spent += cost;
      }
    }
  }
  if (goal?.kind === 'liberate' && goal.nation && isReleasable(nationDef(ctx, goal.nation))) {
    terms.push({ kind: 'liberate', nation: goal.nation });
    spent += termCost(ctx, terms[0]);
  }
  const winnerSet = new Set(winners);
  // [INVARIANTE] docs/11 § 5.1 / W-A2: the AI takes land only inside its regions of interest
  const wants = (to: StateId, pid: string) => (ctx.isPlayer(to) && !ctx.s.meta.observer) || interestsOf(ctx, to).has(regionOf(ctx, pid));
  const occupied = ctx.provinceIds()
    .filter((p) => loserSide.includes(ctx.s.provinces[p].owner) && winnerSet.has(ctx.s.provinces[p].controller))
    .map((p) => ctx.s.provinces[p])
    .sort((a, b) => {
      const score = (x: typeof a) => (x.cores.includes(winner) ? 3 : 0) + (targets.has(x.id) ? 2 : 0) + (ctx.adjacency(x.id).some((n) => ctx.s.provinces[n]?.owner === winner) ? 1 : 0);
      return score(b) - score(a) || b.development - a.development || (a.id < b.id ? -1 : 1);
    });
  // a minor whose capital and most of its land are occupied can be annexed outright (Italian and German
  // unification wars): kin culture, cores or the winner's ambition targets
  if (loserSide.length === 1 && !ctx.s.states[winner]?.flags.rebel) {
    const l = loserSide[0];
    const L = ctx.s.states[l];
    const provs = ctx.provincesOf(l);
    const occ = provs.filter((x) => winnerSet.has(ctx.s.provinces[x].controller));
    if (L && L.tier === 'minor' && !ctx.isPlayer(l) && provs.length && winnerSet.has(ctx.s.provinces[L.capital]?.controller) && occ.length * 2 >= provs.length) {
      const kin = L.primaryCulture === ws.primaryCulture || ctx.content.nations.some((n) => n.formable && n.formableBy.includes(winner) && n.cultures.includes(L.primaryCulture));
      const claimed = kin;
      const total = provs.reduce((t, x) => t + termCost(ctx, { kind: 'province', province: x, to: winner }), 0);
      if (claimed && total <= budget + spent && provs.every((x) => wants(winner, x))) return [...terms, ...provs.map((x) => ({ kind: 'province', province: x, to: winner }) as PeaceTerm)];
    }
  }
  const gaining = new Map<StateId, Set<string>>();
  const picked = new Set<string>();
  for (let passNo = 0; passNo < 2 && terms.length < 6; passNo++)
    for (const p of occupied) {
      if (p.capitalOf || picked.has(p.id)) continue;
      const rel = p.cores.includes(winner) || targets.has(p.id) || ctx.adjacency(p.id).some((n) => ctx.s.provinces[n]?.owner === winner) || ctx.s.worldFlags[`scramble:${winner}:${p.owner}`] !== undefined;
      // unrelated provinces only when the war was decisive (they are expensive to hold)
      if (!rel && budget < 40) continue;
      // no enclaves: someone on the winning side must be able to hold it (by land, through this treaty, or by sea)
      const to = recipient(ctx, p.id, winner, gaining);
      if (!canHold(ctx, p.id, to, gaining.get(to)) || !wants(to, p.id)) continue;
      const t: PeaceTerm = { kind: 'province', province: p.id, to };
      const cst = termCost(ctx, t);
      if (spent + cst > budget) continue;
      terms.push(t);
      picked.add(p.id);
      if (ctx.adjacency(p.id).some((n) => ctx.s.provinces[n]?.owner === to || gaining.get(to)?.has(n))) {
        if (!gaining.has(to)) gaining.set(to, new Set());
        gaining.get(to)!.add(p.id);
      }
      spent += cst;
      if (terms.length >= 6) break;
    }
  // a decisive victory can force the cession of border lands that were never occupied (treaty cessions)
  if (!terms.some((t) => t.kind === 'province') && (!goal || goal.kind === 'conquer' || goal.kind === 'humiliate') && loserSide.length === 1 && !ctx.s.states[winner]?.flags.rebel) {
    const l = loserSide[0];
    const adj = (pid: string) => ctx.adjacency(pid).some((n) => ctx.s.provinces[n]?.owner === winner);
    const kin = (pid: string) => ctx.s.provinces[pid].cores.includes(winner) || targets.has(pid) || (ctx.s.provinces[pid].cultures[ws.primaryCulture] ?? 0) >= 0.5;
    const border = ctx
      .provincesOf(l)
      .filter((pid) => !ctx.s.provinces[pid].capitalOf && (adj(pid) || kin(pid)) && wants(winner, pid))
      .map((pid) => ctx.s.provinces[pid])
      .sort((a, b) => {
        const score = (x: typeof a) => (x.cores.includes(winner) ? 3 : 0) + (targets.has(x.id) ? 2 : 0) + (adj(x.id) ? 1 : 0);
        return score(b) - score(a) || a.development - b.development || (a.id < b.id ? -1 : 1);
      });
    for (const p of border) {
      const t: PeaceTerm = { kind: 'province', province: p.id, to: winner };
      const cst = termCost(ctx, t) * (adj(p.id) ? 1.5 : 2);
      if (spent + cst > budget) continue;
      terms.push(t);
      spent += cst;
      if (terms.length >= 2) break;
    }
  }
  // spec 0.10.0 gue-6: limits on a beaten rival or a neighbour that threatens its place
  if (lone && !ctx.isPlayer(winner)) for (const t of aiLimitTerms(ctx, winner, lone, budget - spent)) {
    terms.push(t);
    spent += termCost(ctx, t);
  }
  // an indebted winner makes the loser take over part of its debt (spec 0.4.2 § 2)
  const W = ctx.s.states[winner];
  if (W && W.debt > Math.max(0, W.income) * 24 && budget - spent >= termCost(ctx, { kind: 'debt_transfer' })) {
    terms.push({ kind: 'debt_transfer' });
    spent += termCost(ctx, { kind: 'debt_transfer' });
  }
  if (budget - spent >= termCost(ctx, { kind: 'indemnity' })) {
    terms.push({ kind: 'indemnity' });
    spent += termCost(ctx, { kind: 'indemnity' });
  }
  if (budget - spent >= termCost(ctx, { kind: 'humiliate' })) terms.push({ kind: 'humiliate' });
  return terms.length ? terms : [{ kind: 'white_peace' }];
}

function aiPeace(ctx: Ctx, w: War): void {
  const [al, dl] = w.leaders;
  const aEx = w.exhaustion[al] ?? 0;
  const dEx = w.exhaustion[dl] ?? 0;
  const months = ctx.turn - w.startTurn;
  if (months < 6) return;
  const wb = ctx.bal.war;
  // civil wars resolve on control
  if (w.civil) {
    const reb = w.civil.rebel ?? w.attackers.find((a) => isRebel(ctx, a)) ?? '';
    // the rising is gone (no land held, or its state vanished): the backers' war ends with it
    if (!reb || !w.attackers.includes(reb)) return concludeCivil(ctx, w, false);
    if (w.warScore >= 60 || (w.warScore >= 25 && dEx > wb.aiPeaceExhaustion)) return concludeCivil(ctx, w, true);
    // a national rising that still holds its homeland after years of war wins its independence
    // (Greece 1830, Belgium 1831): faster when a great power backs it
    const cm = ctx.s.movements[w.civil.movement];
    const owner = ctx.s.states[dl];
    if (cm && owner && isSeparatist(cm, owner) && rebelHeldDev(ctx, reb) > 0) {
      const backed = w.attackers.length > 1;
      if ((backed && months > 18 && w.warScore > -15) || (months > 36 && w.warScore > -5)) return concludeCivil(ctx, w, true);
    }
    if (w.warScore <= -45 || (months > 6 && rebelHeldDev(ctx, reb) === 0)) return concludeCivil(ctx, w, false);
    if (months > 30 && w.warScore < 10) return concludeCivil(ctx, w, false);
    return;
  }
  const playerA = ctx.isPlayer(al);
  const playerD = ctx.isPlayer(dl);
  // winner-driven peace
  const score = w.warScore;
  const rng = ctx.rng(`peace/${w.id}`);
  if (score >= 25 && !playerA) {
    const terms = desiredTerms(ctx, w, 'att', score);
    if (playerD) return capitulationDue(ctx, w, 'att', terms) ? capitulate(ctx, w, 'att', terms) : offerPeaceToPlayer(ctx, w, al, terms, 'att');
    if (score >= 40 || dEx > wb.aiPeaceExhaustion || rng.chance(0.25)) return concludePeace(ctx, w, terms, 'att');
  }
  if (score <= -25 && !playerD) {
    const terms = desiredTerms(ctx, w, 'def', -score);
    if (playerA) return capitulationDue(ctx, w, 'def', terms) ? capitulate(ctx, w, 'def', terms) : offerPeaceToPlayer(ctx, w, dl, terms, 'def');
    if (score <= -40 || aEx > wb.aiPeaceExhaustion || rng.chance(0.25)) return concludePeace(ctx, w, terms, 'def');
  }
  // spec 0.5.0 usr-2: an AI losing to the player offers concessions (a letter with terms), not only accepts
  if (score >= 25 && playerA) return offerPeaceToPlayer(ctx, w, dl, desiredTerms(ctx, w, 'att', Math.round(score * ctx.bal.warFlow.offerShare)), 'att');
  if (score <= -25 && playerD) return offerPeaceToPlayer(ctx, w, al, desiredTerms(ctx, w, 'def', Math.round(-score * ctx.bal.warFlow.offerShare)), 'def');
  // stalemate: white peace when both tired (one exhaustion threshold in the engine, spec 0.5.0 war-10)
  if (Math.abs(score) < 25 && months > 18 && aEx > wb.aiPeaceExhaustion && dEx > wb.aiPeaceExhaustion && !playerA && !playerD && rng.chance(0.15)) concludePeace(ctx, w, [{ kind: 'white_peace' }], 'none');
}

/** A letter to the player: the AI winner's demands, or, when the AI is losing, its offer. `winner`: who gains. */
function offerPeaceToPlayer(ctx: Ctx, w: War, from: StateId, terms: PeaceTerm[], winner: 'att' | 'def'): void {
  if (ctx.s.meta.observer) return;
  if (ctx.s.diplomacy.incoming.some((m) => m.action === 'propose_peace' && m.params?.war === w.id)) return;
  if ((ctx.s.worldFlags[`peaceoffer:${w.id}`] as number | undefined) !== undefined && ctx.turn - (ctx.s.worldFlags[`peaceoffer:${w.id}`] as number) < 4) return;
  const offer = sideOf(w, from) !== winner;
  if (offer && terms.every((t) => t.kind === 'white_peace')) return;
  ctx.s.worldFlags[`peaceoffer:${w.id}`] = ctx.turn;
  ctx.s.diplomacy.incoming.push({
    id: ctx.uid('msg'),
    from,
    to: ctx.player,
    action: 'propose_peace',
    turn: ctx.turn,
    expiresTurn: ctx.turn + 3,
    text: offer ? `${ctx.stateName(from)} oferece a paz e cede: ${describeTerms(ctx, terms)}.` : `${ctx.stateName(from)} propõe a paz: ${describeTerms(ctx, terms)}.`,
    params: { war: w.id, terms, winner },
  });
  ctx.out.interrupts.push('Proposta de paz');
}

/** spec 0.5.0 war-7: losing by `capitulationScore` with the capital occupied, the player is asked to capitulate
 *  (and again two months after "fight to the end"). */
function capitulationDue(ctx: Ctx, w: War, winner: 'att' | 'def', terms: PeaceTerm[]): boolean {
  if (ctx.s.meta.observer || terms.every((t) => t.kind === 'white_peace')) return false;
  const loserLeader = winner === 'att' ? w.leaders[1] : w.leaders[0];
  if (!ctx.isPlayer(loserLeader)) return false;
  const score = winner === 'att' ? w.warScore : -w.warScore;
  if (score < ctx.bal.warFlow.capitulationScore) return false;
  const L = ctx.s.states[loserLeader];
  const cap = L ? ctx.s.provinces[L.capital] : undefined;
  if (!cap || !(winner === 'att' ? w.attackers : w.defenders).includes(cap.controller)) return false;
  if (ctx.s.pendingEvents.some((p) => p.event.id === 'system.capitulation' && p.event.anchors[0] === w.id)) return false;
  const last = w.pendingTerms?.kind === 'capitulation' ? w.pendingTerms.turn : undefined;
  // the event lasts its minimum; "fight to the end" brings new terms two months after it is answered
  return last === undefined || ctx.turn - last >= 3 + 2;
}

function capitulate(ctx: Ctx, w: War, winner: 'att' | 'def', terms: PeaceTerm[]): void {
  const me = ctx.player;
  const wl = winner === 'att' ? w.leaders[0] : w.leaders[1];
  const L = ctx.s.states[me];
  w.pendingTerms = { kind: 'capitulation', terms, winner, turn: ctx.turn };
  const f = ctx.bal.warFlow;
  const lost = terms.filter((t): t is Extract<PeaceTerm, { kind: 'province' }> => t.kind === 'province' && ctx.s.provinces[t.province]?.owner === me).map((t) => ctx.provinceName(t.province));
  const money = terms.some((t) => t.kind === 'indemnity') ? Math.round(Math.max(5, L.income * 12)) : 0;
  const rest = terms.filter((t) => t.kind !== 'province' && t.kind !== 'indemnity');
  const fx = [lost.length ? `perde ${lost.join(', ')}` : '', money ? `tesouro −${money}` : '', rest.length ? describeTerms(ctx, rest) : '', 'prestígio −5', 'a guerra acaba'].filter(Boolean).join(' · ');
  pushSystemEvent(ctx, me, {
    id: 'system.capitulation',
    kind: 'crisis',
    title: `${ctx.provinceName(L.capital)} ocupada`,
    text: `As tropas de ${ctx.stateName(wl)} ocupam ${ctx.provinceName(L.capital)}. O governo, refugiado longe da capital, recebe as condições: ${describeTerms(ctx, terms)}.`,
    image: 'battle',
    choices: [
      { id: 'sign', label: 'Assinar as condições', effects: [], default: true, fx: `${fx} · se o prazo vencer, esta é a escolha` },
      { id: 'fight', label: 'Lutar até o fim', effects: [['state.stability', -f.fightStability], ['state.legitimacy', -f.fightLegitimacy]], fx: 'em 2 meses vêm condições maiores' },
    ],
    anchors: [w.id, wl],
    expiresInTurns: 3,
  }, { $THIS: me, $FROM: wl, $TARGET: w.id } as never);
}

/** spec 0.5.0 war-7: refusing a letter while losing badly costs stability and war exhaustion. Returns what it cost. */
export function refusePeaceLetter(ctx: Ctx, w: War, me: StateId): string {
  const side = sideOf(w, me);
  if (!side) return '';
  const score = side === 'att' ? w.warScore : -w.warScore;
  const f = ctx.bal.warFlow;
  if (score > -f.refuseScore) return '';
  const st = ctx.s.states[me];
  st.stability = clamp(st.stability - f.refuseStability, -100, 100);
  st.warExhaustion = clamp(st.warExhaustion + f.refuseExhaustion, 0, 100);
  w.exhaustion[me] = clamp((w.exhaustion[me] ?? 0) + f.refuseExhaustion, 0, 100);
  return ` Recusar perdendo por ${-score} custa estabilidade −${f.refuseStability} e exaustão +${f.refuseExhaustion}.`;
}

export function describeTerms(ctx: Ctx, terms: PeaceTerm[]): string {
  return terms
    .map((t) => {
      switch (t.kind) {
        case 'province':
          return `${ctx.provinceName(t.province)} para ${ctx.stateName(t.to)}`;
        case 'liberate':
          return `independência de ${nationDef(ctx, t.nation)?.name ?? t.nation}`;
        case 'release':
          return `libertação de ${ctx.stateName(t.state)}`;
        case 'vassalize':
          return 'vassalagem';
        case 'humiliate':
          return 'humilhação';
        case 'indemnity':
          return 'indenização de guerra';
        case 'debt_transfer':
          return 'assumir parte da dívida';
        case 'reform':
          return `reforma imposta`;
        case 'white_peace':
          return 'paz branca';
        case 'annex':
          return `anexação total de ${ctx.stateName(t.state)}`;
        case 'enforce':
          return `a decisão do Congresso de ${ctx.s.diplomacy.congresses.find((x) => x.id === t.congress)?.city ?? '?'}`;
        case 'restore':
          return `restauração do governo deposto de ${ctx.stateName(t.state)}`;
      }
    })
    .join('; ');
}

/** Applies a peace. winnerSide: 'att' | 'def' | 'none' (white peace). */
export function concludePeace(ctx: Ctx, w: War, terms: PeaceTerm[], winnerSide: 'att' | 'def' | 'none'): void {
  const winners = winnerSide === 'att' ? w.attackers : winnerSide === 'def' ? w.defenders : [];
  const losers = winnerSide === 'att' ? w.defenders : winnerSide === 'def' ? w.attackers : [];
  const wl = winnerSide === 'att' ? w.leaders[0] : w.leaders[1];
  const ll = winnerSide === 'att' ? w.leaders[1] : w.leaders[0];
  // spec 0.16.0 est-1: a war won or lost stays in the ruler's esteem for three years
  if (!w.civil) warEsteem(ctx, winners, losers, w.name);
  // defeat by a great power is the external shock that pushes toward modernization (docs/11 § 8.3)
  if (winners.some((x) => ctx.s.states[x]?.tier === 'great_power')) for (const l of losers) if (ctx.s.states[l]?.tier !== 'great_power') addPressure(ctx, l, 40);
  let cost = 0;
  let unjust = 0;
  const transferred: string[] = [];
  // every ceded province must join its new owner by land or sea (no border gore); the leader takes what an ally
  // cannot hold, and what nobody on the winning side can hold stays where it is
  const cessions = resolveCessions(
    ctx,
    terms.filter((t): t is Extract<PeaceTerm, { kind: 'province' }> => t.kind === 'province' && losers.includes(ctx.s.provinces[t.province]?.owner)).map((t) => ({ pid: t.province, to: winners.includes(t.to) ? t.to : wl })),
    wl,
  );
  // spec 0.10.0 tra-2: a partition clause shares the land of the named third state with a co-signatory that won too
  partitionCessions(ctx, cessions, winners, (pid) => ctx.s.provinces[pid]?.owner, (pid, to) => canHold(ctx, pid, to));
  // spec 0.7.0 rel-3: what each term takes, remembered by the one who lost it against the one who took it
  const wrongs = new Map<string, { from: StateId; to: StateId; value: number; what: string[] }>();
  const wrong = (from: StateId, to: StateId, t: PeaceTerm, what: string) => {
    if (w.civil || !from || !to || from === to) return;
    const k = `${from}|${to}`;
    const x = wrongs.get(k) ?? { from, to, value: 0, what: [] };
    x.value += termCost(ctx, t) * ctx.bal.grievance.peacePerCost;
    x.what.push(what);
    wrongs.set(k, x);
  };
  // spec 0.10.0 gue-4: the loser's army and navy before the peace, the base of its limits
  const armyBefore = ctx.s.states[ll]?.army.size ?? 0;
  const navyBefore = ctx.s.states[ll]?.navy.ships ?? 0;
  for (const t of terms) {
    cost += termCost(ctx, t);
    switch (t.kind) {
      case 'limit_army':
      case 'limit_navy':
      case 'demilitarize':
      case 'reparations':
        wrong(ll, wl, t, 'limites impostos');
        break;
      case 'unequal':
        wrong(ll, wl, t, 'tratado desigual');
        imposeUnequal(ctx, wl, ll, t);
        break;
      case 'province': {
        const p = ctx.s.provinces[t.province];
        const to = cessions.get(t.province);
        if (p && losers.includes(p.owner) && to) {
          wrong(p.owner, to, t, p.name);
          const fromCulture = ctx.s.states[p.owner]?.primaryCulture;
          // outside the regions of interest: counted (W-A2) and the infamy is doubled (docs/11 § 5.1)
          const outside = !interestsOf(ctx, to).has(regionOf(ctx, t.province)) && ctx.s.states[p.owner]?.tier !== 'insurgent';
          if (outside) ctx.s.stats.outOfInterestConquests = (ctx.s.stats.outOfInterestConquests ?? 0) + 1;
          transferProvince(ctx, t.province, to);
          transferred.push(p.name);
          if (!p.cores.includes(to)) unjust++;
          ctx.s.states[to].infamy = clamp(ctx.s.states[to].infamy + provinceInfamy(ctx, p, to, fromCulture, outside), 0, 100);
        }
        break;
      }
      case 'liberate':
        for (const l of losers) {
          const freed = releaseNation(ctx, l, t.nation);
          if (freed && !winners.includes(freed)) markLiberators(ctx, freed, winners);
        }
        break;
      case 'release':
        break;
      case 'vassalize': {
        const ls = ctx.s.states[ll];
        if (ls && ctx.exists(ll) && !ls.overlord) {
          // spec 0.7.0 rel-4: a vassal taken by force costs infamy by its size, and it remembers
          ctx.s.states[wl].infamy = clamp(ctx.s.states[wl].infamy + vassalizeInfamy(ctx, ll), 0, 100);
          wrong(ll, wl, t, 'vassalagem imposta');
          ls.overlord = wl;
          ctx.s.states[wl].vassals.push(ll);
          addTreaty(ctx, 'vassalage', [wl, ll]);
          ls.flags.coerced = ctx.turn;
        }
        break;
      }
      case 'humiliate': {
        wrong(ll, wl, t, 'humilhação');
        const lp = ctx.s.states[ll];
        const gain = Math.min(20, lp.prestige * 0.2);
        lp.prestige = Math.max(0, lp.prestige - gain);
        ctx.s.states[wl].prestige += gain * victoryMult(ctx, wl, [ll]);
        break;
      }
      case 'debt_transfer': {
        wrong(ll, wl, t, 'dívida imposta');
        const amount = debtTransferAmount(ctx, wl, ll);
        ctx.s.states[wl].debt -= amount;
        ctx.s.states[ll].debt += amount;
        break;
      }
      case 'indemnity': {
        wrong(ll, wl, t, 'indenização');
        const lp = ctx.s.states[ll];
        const amount = Math.max(5, lp.income * 12);
        lp.treasury -= amount;
        if (lp.treasury < 0) {
          lp.debt += -lp.treasury;
          lp.treasury = 0;
        }
        ctx.s.states[wl].treasury += amount;
        break;
      }
      case 'reform': {
        wrong(ll, wl, t, 'reforma imposta');
        // imposed reform: the loser's institutions move one level (Polish constitution, Ottoman Tanzimat)
        const lp = ctx.s.states[ll];
        if (lp && ctx.exists(ll)) lp.reforms[t.reform] = Math.min(3, (lp.reforms[t.reform] ?? 0) + 1);
        break;
      }
      case 'white_peace':
        break;
      case 'annex':
        if (ctx.exists(t.state) && losers.includes(t.state)) {
          commitmentAct(ctx, wl, 'annex', t.state);
          transferred.push(...applyAnnex(ctx, t.state, wl));
        }
        break;
      case 'restore': {
        // spec 0.6.3: a counter-revolution restores the regime the coup or revolution deposed
        if (losers.includes(t.state)) {
          wrong(t.state, wl, t, 'regime restaurado à força');
          const done = restoreRegime(ctx, t.state, wl);
          if (done) transferred.push(done);
        }
        break;
      }
      case 'enforce': {
        // spec 0.6.2 cgr-3: the coalition imposes the congress ruling as adopted
        const enforce = w.goals.find((g) => g.kind === 'enforce' && g.congress === t.congress);
        if (enforce && winners.includes(enforce.by)) {
          wrong(ll, wl, t, 'decisão do congresso imposta');
          const done = enforceRuling(ctx, t.congress);
          if (done) transferred.push(done);
        }
        break;
      }
    }
  }
  // spec 0.10.0 gue-4/gue-5: the limits become a treaty guaranteed by the winners; the loser's revanchism
  if (winnerSide !== 'none' && ll && wl && !w.civil) {
    applyLimitTerms(ctx, terms, winners.filter((x) => ctx.exists(x)), ll, armyBefore, navyBefore);
    const rv = peaceRevanchism(ctx, terms.filter((t) => t.kind !== 'limit_army' && t.kind !== 'limit_navy' && t.kind !== 'demilitarize' && t.kind !== 'reparations'), ll, cost);
    if (rv) addRevanchism(ctx, ll, wl, rv);
  }
  for (const x of wrongs.values()) addGrievance(ctx, x.from, x.to, x.value, `Paz de ${ctx.date.year}: ${x.what.join(', ')}`, ctx.bal.grievance.peaceMonths);
  // spec 0.7.0 cmp-2: what the peace took, checked against what was promised
  for (const x of wrongs.values()) if (x.what.some((n) => transferred.includes(n))) commitmentAct(ctx, x.to, 'take_province', x.from);
  // an enforcement war the coalition did not win: the refuser keeps what it had (cgr-3)
  for (const g of w.goals) if (g.kind === 'enforce' && g.congress && !(winners.includes(g.by) && terms.some((t) => t.kind === 'enforce'))) upholdDefiance(ctx, g.congress);
  // restore control, demobilize, truce, flags
  const all = [...w.attackers, ...w.defenders];
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    if (all.includes(p.owner) && p.controller !== p.owner && all.includes(p.controller)) {
      p.controller = p.owner;
      p.occupiedSince = undefined;
    }
  }
  for (const s of all) {
    const st = ctx.s.states[s];
    if (!st) continue;
    if (!ctx.warsOf(s).some((x) => x.id !== w.id)) mobilize(ctx, s, false);
    delete st.flags.blockaded;
  }
  for (const a of w.attackers) for (const d of w.defenders) if (ctx.exists(a) && ctx.exists(d)) addTreaty(ctx, 'truce', [a, d], addMonths(ctx.date, ctx.bal.diplomacy.truceMonths));
  if (winnerSide !== 'none') {
    for (const l of losers) {
      const st = ctx.s.states[l];
      if (!st) continue;
      st.flags.lost_war = ctx.turn;
      st.prestige = Math.max(0, st.prestige - 5);
      moveOpinion(ctx, l, ctx.bal.opinion.defeat, `derrota: ${w.name}`);
      for (const mid of st.movements) {
        const m = ctx.s.movements[mid];
        if (m && !m.dead && (m.kind === 'liberal' || m.kind === 'nationalist')) m.strength = clamp(m.strength + 6, 0, 100);
      }
    }
    for (const s of winners) {
      const st = ctx.s.states[s];
      // spec 0.10.0 riv-2: a victory over a declared rival is worth half again
      if (st) st.prestige += 6 * victoryMult(ctx, s, losers);
      moveOpinion(ctx, s, ctx.bal.opinion.victory, `vitória: ${w.name}`);
    }
    for (const s of winners) if (ctx.exists(s)) rivalGained(ctx, s, 'vence uma guerra');
    if (cost >= ctx.bal.war.hardPeace) {
      for (const l of losers) {
        // spec 0.10.0 gue-5: the revanche lasts while the revanchism stays above its line (renewed each January)
        grantCb(ctx, l, wl, 'revanche', ctx.bal.features.punitive ? 13 : ctx.bal.war.revancheYears * 12);
        const st = ctx.s.states[l];
        for (const mid of st?.movements ?? []) {
          const m = ctx.s.movements[mid];
          if (m && !m.dead && m.kind === 'nationalist') m.strength = clamp(m.strength + 20, 0, 100);
        }
      }
    }
  }
  if (winnerSide !== 'none' && !w.civil && ll && wl) ctx.s.worldFlags[`beaten:${ll}:${wl}`] = ctx.turn;
  delete ctx.s.wars[w.id];
  ctx.warsChanged();
  for (const k of Object.keys(ctx.s.worldFlags)) if (k.startsWith(`siege:${w.id}:`) || k.startsWith(`occ:${w.id}:`) || k === `peaceoffer:${w.id}`) delete ctx.s.worldFlags[k];
  const text =
    winnerSide === 'none'
      ? `Paz branca encerra a ${w.name.toLowerCase()}.`
      : terms.some((t) => t.kind === 'annex')
        ? `${ctx.stateName(wl)} vence a ${w.name.toLowerCase()} e anexa ${terms.filter((t): t is Extract<PeaceTerm, { kind: 'annex' }> => t.kind === 'annex').map((t) => ctx.stateName(t.state)).join(' e ')} por inteiro.`
        : `${ctx.stateName(wl)} vence a ${w.name.toLowerCase()}${transferred.length ? `; ${ctx.stateName(ll)} cede ${transferred.join(', ')}` : ''}${terms.some((t) => t.kind === 'indemnity') ? (transferred.length ? ' e paga indenização' : `; ${ctx.stateName(ll)} paga indenização`) : ''}.`;
  ctx.chronicle('war.peace', all, text, { war: w.id, terms, winnerSide, winners, losers, name: w.name }, 3);
  // land taken: the concert takes note (unjust gains erode it); a revision congress is the powers' call (spec 0.5.0 bug-5)
  if (transferred.length && !w.civil && winnerSide !== 'none') injustice(ctx, wl, unjust);
  if (all.includes(ctx.player)) {
    ctx.out.interrupts.push('Paz');
    ctx.s.director.pendingTriggers.push({ kind: 'peace', turn: ctx.turn, detail: winnerSide === 'none' ? 'white' : winners.includes(ctx.player) ? 'won' : 'lost' });
  }
  void formatDatePt;
}

/** A freed nation remembers who freed it: warm relations now and a lasting tilt toward them (docs/03 § 5.5). */
export function markLiberators(ctx: Ctx, freed: StateId, liberators: StateId[]): void {
  const st = ctx.s.states[freed];
  if (!st || !liberators.length) return;
  for (const l of liberators) {
    if (!ctx.exists(l)) continue;
    ctx.setRelation(freed, l, Math.max(ctx.relation(freed, l), ctx.bal.diplomacy.liberatorRelation));
    st.flags[`liberated_by:${l}`] = ctx.turn;
  }
  ctx.chronicle('nation.released', [freed, ...liberators], `${st.name} deve a liberdade a ${liberators.map((l) => ctx.stateName(l)).join(' e ')}.`, { liberators }, 1);
}

function concludeCivil(ctx: Ctx, w: War, rebelsWin: boolean, settle?: (m: Movement, owner: StateId) => void): void {
  // the insurgent is never a foreign backer, even when it has left the attackers' list
  const rebel = w.civil?.rebel ?? w.attackers.find((a) => isRebel(ctx, a)) ?? '';
  const owner = w.defenders[0] ?? w.leaders[1];
  if (!rebel) rebelsWin = false;
  const mid = w.civil?.movement ?? '';
  const m = ctx.s.movements[mid];
  const held = ctx.provinceIds().filter((p) => ctx.s.provinces[p].controller === rebel);
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    // everything the rebels or their foreign backers hold in the owner's land goes back to the owner
    if ((rebel && p.controller === rebel) || (p.owner === owner && p.controller !== owner && (w.defenders.includes(p.controller) || w.attackers.includes(p.controller)))) p.controller = p.owner;
  }
  let newState: StateId | undefined;
  if (m) {
    if (rebelsWin) {
      if ((m.goal === 'independence' || isSeparatist(m, ctx.s.states[owner])) && held.length) {
        const nd = m.nation ? nationDef(ctx, m.nation) : undefined;
        const provs = held.filter((p) => ctx.s.provinces[p].owner === owner);
        // the lands of a divided nation go to its champion when one borders them (Lombardy to Piedmont, 1859)
        const champ = nd?.formableBy.find((c) => c !== owner && ctx.exists(c) && nd.cultures.includes(ctx.s.states[c].primaryCulture) && provs.some((p) => ctx.adjacency(p).some((n) => ctx.s.provinces[n]?.owner === c)));
        if (champ && provs.length) {
          for (const p of provs) transferProvince(ctx, p, champ);
          ctx.chronicle('nation.released', [champ, owner], `As províncias sublevadas de ${ctx.stateName(owner)} votam a união com ${ctx.stateName(champ)}.`, { from: owner, to: champ }, 3);
          newState = champ;
        } else if (nd && !ctx.exists(nd.newStateId)) {
          const st = createStateFromProvinces(ctx, { id: nd.newStateId, name: nd.name, adjective: nd.adjective, color: nd.color, provinces: provs, culture: m.culture ?? nd.cultures[0], government: 'constitutional_monarchy', ideology: 'nationalist', from: owner });
          if (st) st.formedNation = nd.id;
          newState = st?.id;
        } else {
          const cn = m.culture ? cultureName(ctx, m.culture) : 'Livre';
          const st = createStateFromProvinces(ctx, { name: `República ${cn.endsWith('o') ? cn.slice(0, -1) + 'a' : cn}`, adjective: cn, color: '#8a5a44', provinces: provs, culture: m.culture ?? ctx.s.states[owner].primaryCulture, government: 'republic', ideology: 'nationalist', from: owner });
          newState = st?.id;
        }
      }
      // the powers that backed the rising are its liberators
      if (newState && newState !== owner) markLiberators(ctx, newState, w.attackers.filter((a) => a !== rebel && !isRebel(ctx, a) && a !== newState));
      if (ctx.exists(owner)) revolutionSucceeds(ctx, owner, m, newState);
      else ctx.s.stats.revolutions++;
    } else if (settle) settle(m, owner);
    else revolutionFails(ctx, owner, m);
  }
  const rs = rebel ? ctx.s.states[rebel] : undefined;
  if (rs && isRebel(ctx, rebel)) rs.dead = true;
  for (const s of w.defenders) if (!ctx.warsOf(s).some((x) => x.id !== w.id)) mobilize(ctx, s, false);
  delete ctx.s.wars[w.id];
  ctx.warsChanged();
  ctx.invalidate();
  if (ctx.isPlayer(owner)) {
    ctx.out.interrupts.push('Fim da revolta');
    ctx.s.director.pendingTriggers.push({ kind: rebelsWin ? 'revolution_won' : 'revolution_crushed', turn: ctx.turn });
  }
}

function endWarByCollapse(ctx: Ctx, w: War): void {
  if (w.civil) return concludeCivil(ctx, w, !w.defenders.length);
  const winnerSide = w.attackers.length ? 'att' : w.defenders.length ? 'def' : 'none';
  concludePeace(ctx, w, [{ kind: 'white_peace' }], winnerSide);
}

/** Player peace proposal: AI leader accepts if terms fit the war score (docs/03 § 6.4). */
/** how much of the winner's debt the loser takes over: up to the winner's debt and two years of the loser's income */
export function debtTransferAmount(ctx: Ctx, winner: StateId, loser: StateId | undefined): number {
  const W = ctx.s.states[winner];
  const L = loser ? ctx.s.states[loser] : undefined;
  if (!W || !L) return 0;
  return Math.max(0, Math.min(W.debt, Math.max(5, Math.max(0, L.income) * 24)));
}

/** What the proposer's side may demand and what each term costs (player term picker, docs/03 § 6.6). */
export interface PeaceOptions {
  /** spec 0.7.0 rel-3 */
  grievancePerCost: number;
  grievanceYears: number;
  /** spec 0.6.3: enemies whose deposed regime the peace can restore */
  restore: { state: StateId; name: string; cost: number; years: number; government: string }[];
  /** score the other side will honour: war score + slack when it is exhausted */
  budget: number;
  score: number;
  enemies: { id: StateId; name: string }[];
  /** holdable: the proposer can keep it (border, core or coast); otherwise only the side leader may take it */
  provinces: { id: string; name: string; owner: StateId; ownerName: string; occupied: boolean; capital: boolean; claim: boolean; border: boolean; holdable: boolean; cost: number; goal?: boolean; base?: number; region: string }[];
  /** spec 0.14.0 geo-2: the enemy's provinces by region (two or more), to ask for a region whole */
  regions: { id: string; name: string; provinces: string[]; cost: number; occupied: number }[];
  /** spec 0.5.0 war-9: the declared goal and the terms that fulfil it (pre-marked, cheaper) */
  goal?: { kind: string; label: string; terms: PeaceTerm[]; discount: number };
  indemnity?: { cost: number; amount: number };
  /** the loser takes over part of the winner's debt (spec 0.4.2 § 2) */
  debtTransfer?: { cost: number; amount: number };
  humiliate?: { cost: number; prestige: number; goal?: boolean; base?: number };
  vassalize?: { cost: number; goal?: boolean; base?: number };
  liberate: { nation: string; name: string; cost: number; provinces: number }[];
  reforms: { reform: ReformId; name: string; cost: number }[];
  /** total annexation candidates (only when the setting is on); `blocked` says what is missing */
  annex: { state: StateId; name: string; cost: number; infamy: number; occupied: number; capital: boolean; blocked: string | null }[];
  /** spec 0.10.0 gue-4: the limiting terms on the enemy leader, priced at each length */
  limits: { kind: 'limit_army' | 'limit_navy' | 'demilitarize' | 'reparations'; label: string; note: string; costs: { years: 10 | 15 | 20; cost: number; harsh?: number }[]; perPct?: number }[];
  /** col-1: an unequal treaty, when the enemy is a state not westernized */
  unequal?: { ports: number; cost: number; full: number; candidates: string[] };
  /** coalition: who leads the proposer's side, and the allies a province can go to */
  isLeader: boolean;
  leader: { id: StateId; name: string };
  side: { id: StateId; name: string }[];
  /** separate peace: the proposer's weight in its coalition and the score it can cash alone */
  share: number;
  separateBudget: number;
}

function enemySide(w: War, side: 'att' | 'def'): StateId[] {
  return side === 'att' ? w.defenders : w.attackers;
}

/** The war goal declared by someone on this side (spec 0.5.0 war-9). */
export function sideGoal(w: War, side: 'att' | 'def'): WarGoal | undefined {
  const members = side === 'att' ? w.attackers : w.defenders;
  return w.goals.find((g) => members.includes(g.by));
}

/** Does this term fulfil the side's declared goal (its provinces, the humiliation, the vassalage, the liberation)? */
export function isGoalTerm(w: War, side: 'att' | 'def', t: PeaceTerm): boolean {
  const g = sideGoal(w, side);
  if (!g) return false;
  switch (t.kind) {
    case 'province':
      return g.kind === 'conquer' && !!g.provinces?.includes(t.province);
    case 'humiliate':
      return g.kind === 'humiliate';
    case 'vassalize':
      return g.kind === 'vassalize';
    case 'liberate':
      return g.kind === 'liberate' && g.nation === t.nation;
    default:
      return false;
  }
}

/** Cost of one term when the proposer chooses it: unoccupied land is dearer (×1.5), a capital doubly so; what the
 *  declared goal asked for costs less (×goalDiscount, spec 0.5.0 war-9). */
export function proposalTermCost(ctx: Ctx, w: War, side: 'att' | 'def', t: PeaceTerm): number {
  const base = termCost(ctx, t);
  const goal = isGoalTerm(w, side, t) ? ctx.bal.warFlow.goalDiscount : 1;
  if (t.kind !== 'province') return goal === 1 ? base : Math.round(base * goal);
  const p = ctx.s.provinces[t.province];
  if (!p) return base;
  const mine = new Set(side === 'att' ? w.attackers : w.defenders);
  const full = Math.round(base * (mine.has(p.controller) ? 1 : 1.5) * (p.capitalOf === p.owner ? 2 : 1));
  return goal === 1 ? full : Math.round(full * goal);
}

/** The first province in a proposal its recipient could not hold (no land link through the treaty, no sea reach). */
function unholdable(ctx: Ctx, terms: PeaceTerm[], proposer: StateId): string | null {
  const items = terms.filter((t): t is Extract<PeaceTerm, { kind: 'province' }> => t.kind === 'province').map((t) => ({ pid: t.province, to: t.to ?? proposer }));
  const res = resolveCessions(ctx, items);
  const bad = items.find((x) => !res.get(x.pid));
  return bad ? `${ctx.provinceName(bad.pid)} ficaria isolada de ${ctx.stateName(bad.to)}: sem ligação por terra (nem pelas outras províncias do tratado) e fora do alcance dos seus portos` : null;
}

/** Is this term something the proposer may ask in this war? Returns the reason when it is not. */
export function termInvalid(ctx: Ctx, w: War, side: 'att' | 'def', proposer: StateId, t: PeaceTerm): string | null {
  const enemies = enemySide(w, side);
  const leader = side === 'att' ? w.leaders[1] : w.leaders[0];
  switch (t.kind) {
    case 'province': {
      const p = ctx.s.provinces[t.province];
      if (!p || !enemies.includes(p.owner)) return `${ctx.provinceName(t.province)} não pertence ao inimigo`;
      if (ctx.s.states[p.owner]?.flags.rebel) return 'rebeldes não cedem terras';
      if (t.to && !(side === 'att' ? w.attackers : w.defenders).includes(t.to)) return `${ctx.stateName(t.to)} não está do seu lado`;
      return null;
    }
    case 'vassalize': {
      const L = ctx.s.states[leader];
      if (enemies.length !== 1 || !L || L.tier === 'great_power' || L.overlord) return 'vassalagem só de um inimigo sozinho, que não seja grande potência';
      return null;
    }
    case 'liberate':
      if (!isReleasable(nationDef(ctx, t.nation))) return 'essa nação só pode ser formada, não libertada';
      return enemies.some((e) => nationCores(ctx, t.nation).some((p) => ctx.s.provinces[p].owner === e)) ? null : 'nação sem terras do inimigo';
    case 'reform':
      return (ctx.s.states[leader]?.reforms[t.reform] ?? 0) >= 3 ? 'reforma já no máximo' : null;
    case 'release':
      return 'termo indisponível';
    case 'annex':
      return annexBlocked(ctx, w, side, t.state);
    case 'limit_army':
    case 'limit_navy':
    case 'demilitarize':
    case 'reparations':
      if (!ctx.bal.features.punitive) return 'a paz punitiva está desligada';
      return limitationOf(ctx, leader) ? `${ctx.stateName(leader)} já vive sob limites de tratado` : null;
    case 'unequal':
      if (!ctx.bal.features.colonies || !unequalEligible(ctx, leader)) return `${ctx.stateName(leader)} não aceita um tratado desigual`;
      return unequalEligible(ctx, proposer) ? 'um Estado não ocidentalizado não impõe tratados desiguais' : null;
    default:
      return null;
  }
}

/** spec 0.10.0 gue-4 and col-1: the limiting and unequal terms the proposer may put on the table */
function punitiveOptions(ctx: Ctx, w: War, side: 'att' | 'def', proposer: StateId): Pick<PeaceOptions, 'limits' | 'unequal'> {
  const leader = side === 'att' ? w.leaders[1] : w.leaders[0];
  const L = ctx.s.states[leader];
  const out: Pick<PeaceOptions, 'limits' | 'unequal'> = { limits: [] };
  if (!L) return out;
  const yearsOf = [10, 15, 20] as const;
  const price = (mk: (y: 10 | 15 | 20) => PeaceTerm) => yearsOf.map((y) => ({ years: y, cost: proposalTermCost(ctx, w, side, mk(y)) }));
  if (!termInvalid(ctx, w, side, proposer, { kind: 'limit_army', share: 0.5, years: 10 })) {
    const army = Math.round(L.army.size);
    out.limits.push({ kind: 'limit_army', label: 'Limite de exército', note: `metade (${Math.round(army * 0.5)} mil) ou um quarto (${Math.round(army * 0.25)} mil) dos ${army} mil de hoje; sem mobilização`, costs: yearsOf.map((y) => ({ years: y, cost: proposalTermCost(ctx, w, side, { kind: 'limit_army', share: 0.5, years: y }), harsh: proposalTermCost(ctx, w, side, { kind: 'limit_army', share: 0.25, years: y }) })) });
    out.limits.push({ kind: 'limit_navy', label: 'Limite de marinha', note: `até ${Math.max(1, Math.round(L.navy.ships * ctx.bal.limits.navyShare))} dos ${L.navy.ships} navios`, costs: price((y) => ({ kind: 'limit_navy', years: y })) });
    out.limits.push({ kind: 'demilitarize', label: 'Desmilitarizar a fronteira', note: 'sem fortaleza, quartel nem tropas junto à sua fronteira', costs: price((y) => ({ kind: 'demilitarize', years: y })) });
    out.limits.push({ kind: 'reparations', label: 'Reparações', note: `1% a 5% do PIB ao ano (1% ≈ ${Math.round(gdpMoney(ctx, leader) / 100)}); a falta vira dívida`, costs: price((y) => ({ kind: 'reparations', pct: 2, years: y })), perPct: ctx.bal.limits.reparationsPerPct });
  }
  if (!termInvalid(ctx, w, side, proposer, { kind: 'unequal', ports: 1 })) {
    const cands = portCandidates(ctx, proposer, leader);
    const ports = Math.min(2, cands.length);
    if (ports)
      out.unequal = {
        ports,
        cost: proposalTermCost(ctx, w, side, { kind: 'unequal', ports, tariffCap: true }),
        full: proposalTermCost(ctx, w, side, { kind: 'unequal', ports, tariffCap: true, extraterritoriality: true, indemnity: true }),
        candidates: cands.slice(0, ports).map((p) => ctx.provinceName(p)),
      };
  }
  return out;
}

export function peaceOptions(ctx: Ctx, w: War, proposer: StateId): PeaceOptions | undefined {
  const side = sideOf(w, proposer);
  if (!side || w.civil) return undefined;
  const score = side === 'att' ? w.warScore : -w.warScore;
  const other = side === 'att' ? w.leaders[1] : w.leaders[0];
  const slack = (w.exhaustion[other] ?? 0) > ctx.bal.war.aiPeaceExhaustion ? 15 : 0;
  const enemies = enemySide(w, side);
  const mine = new Set(side === 'att' ? w.attackers : w.defenders);
  const amb = ctx.s.ambitions.player.find((a) => a.status === 'active');
  const claimed = new Set<string>();
  if (amb) for (const m of amb.milestones) if (!m.achievedOn) JSON.stringify(m.condition).replace(/"(PROV_[A-Z0-9_]+)"/g, (_x, id: string) => (claimed.add(ctx.resolveProvince(id)), ''));
  const provinces: PeaceOptions['provinces'] = [];
  for (const e of enemies) {
    if (ctx.s.states[e]?.flags.rebel) continue;
    for (const pid of ctx.provincesOf(e)) {
      const p = ctx.s.provinces[pid];
      const t: PeaceTerm = { kind: 'province', province: pid, to: proposer };
      provinces.push({
        id: pid,
        name: p.name,
        owner: e,
        ownerName: ctx.stateName(e),
        occupied: mine.has(p.controller),
        capital: p.capitalOf === e,
        claim: p.cores.includes(proposer) || claimed.has(pid),
        border: ctx.adjacency(pid).some((n) => ctx.s.provinces[n]?.owner === proposer),
        holdable: canHold(ctx, pid, proposer),
        cost: proposalTermCost(ctx, w, side, t),
        goal: isGoalTerm(w, side, t) || undefined,
        base: isGoalTerm(w, side, t) ? Math.round(termCost(ctx, t) * (mine.has(p.controller) ? 1 : 1.5) * (p.capitalOf === p.owner ? 2 : 1)) : undefined,
        region: subregionOf(ctx, pid),
      });
    }
  }
  const rank = (x: PeaceOptions['provinces'][number]) => (x.goal ? 8 : 0) + (x.occupied ? 4 : 0) + (x.claim ? 2 : 0) + (x.border ? 1 : 0);
  provinces.sort((a, b) => rank(b) - rank(a) || a.cost - b.cost || (a.id < b.id ? -1 : 1));
  const byRegion = new Map<string, PeaceOptions['provinces']>();
  for (const p of provinces) byRegion.set(p.region, [...(byRegion.get(p.region) ?? []), p]);
  const regions: PeaceOptions['regions'] = [...byRegion.entries()]
    .filter(([, ps]) => ps.length >= 2)
    .map(([r, ps]) => ({ id: r, name: subregionName(ctx, r), provinces: ps.map((p) => p.id), cost: ps.reduce((t, p) => t + p.cost, 0), occupied: ps.filter((p) => p.occupied).length }))
    .sort((a, b) => b.occupied / b.provinces.length - a.occupied / a.provinces.length || a.cost - b.cost || (a.id < b.id ? -1 : 1));
  const L = ctx.s.states[other];
  const liberate: PeaceOptions['liberate'] = [];
  for (const n of ctx.content.nations) {
    if (!isReleasable(n) || ctx.exists(n.newStateId) || n.formableBy.some((x) => enemies.includes(x))) continue;
    const provs = nationCores(ctx, n.id).filter((p) => enemies.includes(ctx.s.provinces[p].owner));
    if (provs.length && provs.length < enemies.reduce((t, e) => t + ctx.provincesOf(e).length, 0))
      liberate.push({ nation: n.id, name: n.name, cost: proposalTermCost(ctx, w, side, { kind: 'liberate', nation: n.id }), provinces: provs.length });
  }
  const reforms = (['constitution', 'press_freedom', 'religious_tolerance', 'serfdom_abolition'] as ReformId[])
    .filter((r) => (L?.reforms[r] ?? 0) < 3)
    .map((r) => ({ reform: r, name: reformName(r), cost: termCost(ctx, { kind: 'reform', reform: r }) }));
  const myLeader = sideLeader(w, side);
  const sh = coalitionShare(ctx, w, proposer);
  return {
    // spec 0.7.0 rel-3: each point of cost leaves this much grievance in the loser, for peaceMonths
    grievancePerCost: ctx.bal.grievance.peacePerCost,
    grievanceYears: Math.round(ctx.bal.grievance.peaceMonths / 12),
    isLeader: myLeader === proposer,
    leader: { id: myLeader, name: ctx.stateName(myLeader) },
    side: [...mine].map((m) => ({ id: m, name: ctx.stateName(m) })),
    share: sh,
    separateBudget: Math.round(Math.max(0, score + slack) * sh),
    budget: score + slack,
    score,
    enemies: enemies.map((e) => ({ id: e, name: ctx.stateName(e) })),
    provinces,
    regions,
    indemnity: L ? { cost: termCost(ctx, { kind: 'indemnity' }), amount: Math.round(Math.max(5, L.income * 12)) } : undefined,
    debtTransfer: L && debtTransferAmount(ctx, myLeader, enemies[0]) > 0 ? { cost: termCost(ctx, { kind: 'debt_transfer' }), amount: Math.round(debtTransferAmount(ctx, myLeader, enemies[0])) } : undefined,
    humiliate: L ? { cost: proposalTermCost(ctx, w, side, { kind: 'humiliate' }), prestige: Math.round(Math.min(20, L.prestige * 0.2)), goal: isGoalTerm(w, side, { kind: 'humiliate' }) || undefined, base: termCost(ctx, { kind: 'humiliate' }) } : undefined,
    restore: enemies
      .filter((e) => ctx.exists(e) && deposedRegime(ctx, e))
      .map((e) => ({ state: e, name: ctx.stateName(e), cost: proposalTermCost(ctx, w, side, { kind: 'restore', state: e }), years: deposedRegime(ctx, e)!.years, government: GOVERNMENT_PT[deposedRegime(ctx, e)!.government] })),
    vassalize: termInvalid(ctx, w, side, proposer, { kind: 'vassalize' }) ? undefined : { cost: proposalTermCost(ctx, w, side, { kind: 'vassalize' }), goal: isGoalTerm(w, side, { kind: 'vassalize' }) || undefined, base: termCost(ctx, { kind: 'vassalize' }) },
    goal: goalOf(ctx, w, side, proposer),
    ...punitiveOptions(ctx, w, side, proposer),
    liberate,
    reforms,
    annex: ctx.s.settings.totalAnnexation
      ? enemies
          .filter((e) => ctx.exists(e) && !ctx.s.states[e].flags.rebel)
          .map((e) => {
            const o = occupation(ctx, e, mine);
            const blocked = annexBlocked(ctx, w, side, e);
            return { state: e, name: ctx.stateName(e), cost: ANNEX.cost, infamy: annexInfamy(ctx, e, proposer), occupied: Math.round(o.share * 100), capital: o.capital, blocked };
          })
      : [],
  };
}

const GOAL_PT: Record<string, string> = { conquer: 'Conquistar', humiliate: 'Humilhar', vassalize: 'Vassalizar', liberate: 'Libertar', regime: 'Restaurar o governo de' };

/** The side's goal as terms the proposer can put on the table now (spec 0.5.0 war-9). */
function goalOf(ctx: Ctx, w: War, side: 'att' | 'def', proposer: StateId): PeaceOptions['goal'] {
  const g = sideGoal(w, side);
  if (!g || !GOAL_PT[g.kind]) return undefined;
  const enemies = enemySide(w, side);
  const terms: PeaceTerm[] = [];
  if (g.kind === 'conquer') for (const pid of g.provinces ?? []) if (enemies.includes(ctx.s.provinces[pid]?.owner) && !ctx.s.states[ctx.s.provinces[pid].owner]?.flags.rebel) terms.push({ kind: 'province', province: pid, to: proposer });
  if (g.kind === 'humiliate') terms.push({ kind: 'humiliate' });
  if (g.kind === 'regime' && enemies.includes(g.target) && deposedRegime(ctx, g.target)) terms.push({ kind: 'restore', state: g.target });
  if (g.kind === 'vassalize' && !termInvalid(ctx, w, side, proposer, { kind: 'vassalize' })) terms.push({ kind: 'vassalize' });
  if (g.kind === 'liberate' && g.nation && !termInvalid(ctx, w, side, proposer, { kind: 'liberate', nation: g.nation })) terms.push({ kind: 'liberate', nation: g.nation });
  const what = g.kind === 'conquer' ? (g.provinces?.length ? g.provinces.map((x) => ctx.provinceName(x)).join(' e ') : 'províncias') : g.kind === 'liberate' && g.nation ? nationDef(ctx, g.nation)?.name ?? g.nation : ctx.stateName(g.target);
  return { kind: g.kind, label: `${GOAL_PT[g.kind]} ${what}`, terms, discount: ctx.bal.warFlow.goalDiscount };
}

/** spec 0.10.0 gue-7: what the envoy's mood may move in a peace audience, in war score either way */
export function clampTalksShift(ctx: Ctx, v: number | undefined): number {
  const m = ctx.bal.warFlow.talksShift;
  return Math.max(-m, Math.min(m, Math.round(Number.isFinite(v) ? (v as number) : 0)));
}

/** `shift`: the disposition the peace audience earned (gue-7), clamped to ±talksShift */
export function evaluatePeaceProposal(ctx: Ctx, w: War, proposer: StateId, terms: PeaceTerm[], shift = 0): { accept: boolean; reason: string; cost: number; budget?: number } {
  const side = sideOf(w, proposer);
  if (!side) return { accept: false, reason: 'Não participa da guerra', cost: 0 };
  if (!terms.length) return { accept: false, reason: 'Escolha ao menos um termo', cost: 0 };
  const myScore = side === 'att' ? w.warScore : -w.warScore;
  const other = side === 'att' ? w.leaders[1] : w.leaders[0];
  const otherEx = w.exhaustion[other] ?? 0;
  const white = terms.every((t) => t.kind === 'white_peace');
  if (white) {
    // one exhaustion threshold (spec 0.5.0 war-10), and the reason with its numbers, before and after the click
    const lim = ctx.bal.war.aiPeaceExhaustion;
    const name = ctx.stateName(other);
    const ok = myScore >= -10 || otherEx > lim;
    const reason = myScore >= -10 ? `${name} aceita a paz branca` : ok ? `${name} aceita a paz branca: está exausto (${Math.round(otherEx)})` : `${name} recusa a paz branca: vence por ${-myScore} e só aceita sem ganhos com o placar dele até 10, ou exausto acima de ${lim} (hoje ${Math.round(otherEx)})`;
    return { accept: ok, reason, cost: 0 };
  }
  const seen = new Set<string>();
  for (const t of terms) {
    const key = JSON.stringify(t);
    if (seen.has(key)) return { accept: false, reason: 'Termo repetido', cost: 0 };
    seen.add(key);
    const bad = termInvalid(ctx, w, side, proposer, t);
    if (bad) return { accept: false, reason: bad, cost: 0 };
  }
  const far = unholdable(ctx, terms, proposer);
  if (far) return { accept: false, reason: far, cost: 0 };
  const annexed = new Set(terms.filter((t): t is Extract<PeaceTerm, { kind: 'annex' }> => t.kind === 'annex').map((t) => t.state));
  if (terms.some((t) => t.kind === 'province' && annexed.has(ctx.s.provinces[t.province]?.owner))) return { accept: false, reason: 'a anexação já inclui todas as províncias desse Estado', cost: 0 };
  const cost = terms.reduce((t, x) => t + proposalTermCost(ctx, w, side, x), 0);
  const slack = (otherEx > ctx.bal.war.aiPeaceExhaustion ? 15 : 0) + clampTalksShift(ctx, shift);
  const ok = cost <= myScore + slack;
  return { accept: ok, reason: ok ? 'Termos aceitos' : `${ctx.stateName(other)} recusa: os termos custam ${cost} e o placar sustenta ${Math.max(0, myScore + slack)}`, cost, budget: Math.max(0, myScore + slack) };
}

// ------------------------------------------------------------------ coalition peace and separate peace (docs/DECISIONS.md)
export function sideLeader(w: War, side: 'att' | 'def'): StateId {
  return side === 'att' ? w.leaders[0] : w.leaders[1];
}

/** Pure: a member's weight in its coalition (military strength share), 5%–100%. */
export function coalitionShare(ctx: Ctx, w: War, member: StateId): number {
  const side = sideOf(w, member);
  if (!side) return 0;
  const mates = side === 'att' ? w.attackers : w.defenders;
  const total = mates.reduce((t, m) => t + militaryStrength(ctx, m), 0);
  if (total <= 0) return 1 / Math.max(1, mates.length);
  return Math.max(0.05, Math.min(1, militaryStrength(ctx, member) / total));
}

/**
 * Pure: does the leader of the proposer's side agree to end the whole war on these terms? A non-leader signs for
 * everyone only with the leader's consent: it wants its share of the spoils (less when friendly or exhausted),
 * and refuses a white peace while it is winning.
 */
export function leaderConsent(ctx: Ctx, w: War, proposer: StateId, terms: PeaceTerm[]): { ok: boolean; reason: string } {
  const side = sideOf(w, proposer);
  if (!side) return { ok: false, reason: 'Não participa da guerra' };
  const L = sideLeader(w, side);
  if (L === proposer) return { ok: true, reason: '' };
  const name = ctx.stateName(L);
  const b = ctx.bal.war;
  const ex = w.exhaustion[L] ?? 0;
  const score = side === 'att' ? w.warScore : -w.warScore;
  if (terms.every((t) => t.kind === 'white_peace')) {
    const ok = score <= 10 || ex > b.aiPeaceExhaustion;
    return { ok, reason: ok ? `${name} concorda com a paz branca` : `${name} está vencendo e não aceita uma paz branca` };
  }
  let total = 0;
  let forLeader = 0;
  for (const t of terms) {
    const c = proposalTermCost(ctx, w, side, t);
    total += c;
    // provinces go to whom they name; everything else (money, prestige, vassals, reforms) goes to the leader
    if (t.kind !== 'province' || t.to === L) forLeader += c;
  }
  if (!total) return { ok: true, reason: '' };
  const need = ex > b.aiPeaceExhaustion ? b.leaderShareExhausted : ctx.relation(L, proposer) > 50 ? b.leaderShareFriendly : b.leaderShare;
  const got = forLeader / total;
  const ok = got >= need;
  return {
    ok,
    reason: ok ? `${name} concorda (${Math.round(got * 100)}% dos ganhos para ele)` : `${name} exige uma parte maior: recebe ${Math.round(got * 100)}% dos ganhos e quer ${Math.round(need * 100)}%`,
  };
}

const SEPARATE_TERMS = new Set<PeaceTerm['kind']>(['white_peace', 'province', 'indemnity', 'debt_transfer']);

/** Pure: would the enemy let the proposer leave the war on these terms? Only its own weight in the coalition counts. */
export function evaluateSeparatePeace(ctx: Ctx, w: War, proposer: StateId, terms: PeaceTerm[]): { accept: boolean; reason: string; cost: number; budget: number } {
  const side = sideOf(w, proposer);
  if (!side) return { accept: false, reason: 'Não participa da guerra', cost: 0, budget: 0 };
  if (sideLeader(w, side) === proposer) return { accept: false, reason: 'Quem lidera o lado assina pela coalizão inteira', cost: 0, budget: 0 };
  if (!terms.length) return { accept: false, reason: 'Escolha ao menos um termo', cost: 0, budget: 0 };
  const score = side === 'att' ? w.warScore : -w.warScore;
  const other = side === 'att' ? w.leaders[1] : w.leaders[0];
  const slack = (w.exhaustion[other] ?? 0) > ctx.bal.war.aiPeaceExhaustion ? 15 : 0;
  const budget = Math.round(Math.max(0, score + slack) * coalitionShare(ctx, w, proposer));
  if (terms.every((t) => t.kind === 'white_peace')) {
    const ok = score >= ctx.bal.war.separateWhiteFloor;
    return { accept: ok, reason: ok ? `${ctx.stateName(other)} deixa ${ctx.stateName(proposer)} sair da guerra` : `${ctx.stateName(other)} está vencendo e quer algo para deixá-lo sair`, cost: 0, budget };
  }
  const seen = new Set<string>();
  let cost = 0;
  for (const t of terms) {
    if (!SEPARATE_TERMS.has(t.kind)) return { accept: false, reason: 'numa paz separada só se pedem províncias, indenização ou paz branca', cost: 0, budget };
    const key = JSON.stringify(t);
    if (seen.has(key)) return { accept: false, reason: 'Termo repetido', cost: 0, budget };
    seen.add(key);
    if (t.kind === 'province' && t.to !== proposer) return { accept: false, reason: 'numa paz separada as províncias ficam com você', cost: 0, budget };
    const bad = termInvalid(ctx, w, side, proposer, t);
    if (bad) return { accept: false, reason: bad, cost: 0, budget };
    const far = unholdable(ctx, [t, ...terms.filter((x) => x !== t)], proposer);
    if (far) return { accept: false, reason: far, cost: 0, budget };
    cost += t.kind === 'indemnity' || t.kind === 'debt_transfer' ? Math.round(proposalTermCost(ctx, w, side, t) * coalitionShare(ctx, w, proposer)) : proposalTermCost(ctx, w, side, t);
  }
  const ok = cost <= budget;
  return { accept: ok, reason: ok ? 'Termos aceitos' : `${ctx.stateName(other)} recusa: os termos custam ${cost} e o seu peso na coalizão sustenta ${budget}`, cost, budget };
}

/** A member leaves a war alone: control back between it and the enemies, truce, demobilization; the leader it
 *  abandoned resents it, the other allies a little. */
function leaveWar(ctx: Ctx, w: War, me: StateId): void {
  const side = sideOf(w, me)!;
  const enemies = [...enemySide(w, side)];
  const mates = (side === 'att' ? w.attackers : w.defenders).filter((m) => m !== me);
  const L = sideLeader(w, side);
  if (side === 'att') w.attackers = w.attackers.filter((m) => m !== me);
  else w.defenders = w.defenders.filter((m) => m !== me);
  ctx.warsChanged();
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    if ((p.owner === me && enemies.includes(p.controller)) || (enemies.includes(p.owner) && p.controller === me)) {
      p.controller = p.owner;
      p.occupiedSince = undefined;
    }
  }
  delete w.exhaustion[me];
  for (const e of enemies) if (ctx.exists(e)) addTreaty(ctx, 'truce', [me, e], addMonths(ctx.date, ctx.bal.diplomacy.truceMonths));
  if (!ctx.warsOf(me).some((x) => x.id !== w.id)) mobilize(ctx, me, false);
  delete ctx.s.states[me].flags.blockaded;
  const r = ctx.bal.war.separateResentment;
  for (const m of mates) ctx.addRelation(m, me, m === L ? -r : -r / 2);
  rebuildFronts(ctx, w);
}

/** The proposer leaves the war alone; the rest keep fighting, and the leader it abandoned resents it. */
export function separatePeace(ctx: Ctx, w: War, me: StateId, terms: PeaceTerm[]): string {
  const side = sideOf(w, me)!;
  const enemies = [...enemySide(w, side)];
  const mates = (side === 'att' ? w.attackers : w.defenders).filter((m) => m !== me);
  const L = sideLeader(w, side);
  const other = side === 'att' ? w.leaders[1] : w.leaders[0];
  const share = coalitionShare(ctx, w, me);
  const got: string[] = [];
  for (const t of terms) {
    if (t.kind === 'province') {
      const p = ctx.s.provinces[t.province];
      if (!p || !enemies.includes(p.owner)) continue;
      // spec 0.7.0 rel-9: a separate peace prices the land as the general peace does
      const fromCulture = ctx.s.states[p.owner]?.primaryCulture;
      const outside = !interestsOf(ctx, me).has(regionOf(ctx, t.province)) && ctx.s.states[p.owner]?.tier !== 'insurgent';
      const from = p.owner;
      ctx.s.states[me].infamy = clamp(ctx.s.states[me].infamy + provinceInfamy(ctx, p, me, fromCulture, outside), 0, 100);
      transferProvince(ctx, t.province, me);
      addGrievance(ctx, from, me, termCost(ctx, t) * ctx.bal.grievance.peacePerCost, `Paz separada de ${ctx.date.year}: ${p.name}`, ctx.bal.grievance.peaceMonths);
      got.push(p.name);
    } else if (t.kind === 'debt_transfer') {
      const amount = Math.round(debtTransferAmount(ctx, me, other) * share);
      ctx.s.states[me].debt -= amount;
      ctx.s.states[other].debt += amount;
      if (amount > 0) got.push(`${other ? ctx.stateName(other) : ''} assume ${amount} da dívida`);
    } else if (t.kind === 'indemnity') {
      const lp = ctx.s.states[other];
      const amount = Math.round(Math.max(5, lp.income * 12) * share);
      lp.treasury -= amount;
      if (lp.treasury < 0) {
        lp.debt += -lp.treasury;
        lp.treasury = 0;
      }
      ctx.s.states[me].treasury += amount;
      got.push(`indenização de ${amount}`);
    }
  }
  leaveWar(ctx, w, me);
  const text = `${ctx.stateName(me)} faz paz separada na ${w.name.toLowerCase()}${got.length ? ` e obtém ${got.join(', ')}` : ''}; ${ctx.stateName(L)} segue em guerra e não esquece o abandono.`;
  ctx.chronicle('war.peace', [me, ...enemies, L], text, { war: w.id, terms, separate: me }, 3);
  if (me === ctx.player) {
    ctx.out.interrupts.push('Paz separada');
    ctx.s.director.pendingTriggers.push({ kind: 'peace', turn: ctx.turn, detail: got.length ? 'won' : 'white' });
  }
  return text;
}

// ------------------------------------------------------------------ the loser's offer (spec 0.5.0 usr-2)
const OFFERABLE = new Set<PeaceTerm['kind']>(['province', 'indemnity', 'humiliate', 'debt_transfer']);

export interface OfferOptions {
  enemy: { id: StateId; name: string };
  /** the enemy's war score (positive: it is winning) */
  enemyScore: number;
  exhausted: boolean;
  /** share of its score the enemy wants in value (offerShare, less when exhausted) */
  share: number;
  /** value the offer must reach */
  need: number;
  /** a member that does not lead its side only leaves alone (a separate peace) */
  separate: boolean;
  weight: number;
  provinces: { id: string; name: string; occupied: boolean; holdable: boolean; value: number; to: StateId; toName: string }[];
  capital: { id: string; name: string };
  indemnity?: { value: number; amount: number };
  humiliate?: { value: number; prestige: number };
  debtTransfer?: { value: number; amount: number };
  /** "Perguntar o que ele aceitaria": the enemy's own demands, put as an offer */
  ask: { terms: PeaceTerm[]; text: string; value: number };
}

function offerBasics(ctx: Ctx, w: War, me: StateId) {
  const side = sideOf(w, me);
  if (!side || w.civil) return undefined;
  const es: 'att' | 'def' = side === 'att' ? 'def' : 'att';
  const enemy = sideLeader(w, es);
  const enemyScore = es === 'att' ? w.warScore : -w.warScore;
  const exhausted = (w.exhaustion[enemy] ?? 0) >= ctx.bal.war.aiPeaceExhaustion;
  const f = ctx.bal.warFlow;
  const share = exhausted ? f.offerShareExhausted : f.offerShare;
  const separate = sideLeader(w, side) !== me;
  const weight = separate ? coalitionShare(ctx, w, me) : 1;
  const need = Math.max(0, Math.round(share * Math.max(0, enemyScore) * weight));
  return { side, es, enemy, enemyScore, exhausted, share, separate, weight, need };
}

/** What a term the player gives is worth to the enemy, by the same ruler as demands (no goal discount). */
function offerValue(ctx: Ctx, w: War, es: 'att' | 'def', t: PeaceTerm): number {
  const base = termCost(ctx, t);
  if (t.kind !== 'province') return base;
  const p = ctx.s.provinces[t.province];
  if (!p) return base;
  const theirs = new Set(es === 'att' ? w.attackers : w.defenders);
  return Math.round(base * (theirs.has(p.controller) ? 1 : 1.5));
}

/** Who on the enemy side takes a province the player gives: its occupier if it can hold it, else the leader. */
function offerRecipient(ctx: Ctx, w: War, es: 'att' | 'def', pid: string): StateId {
  const leader = sideLeader(w, es);
  const c = ctx.s.provinces[pid]?.controller;
  const theirs = es === 'att' ? w.attackers : w.defenders;
  if (c && c !== leader && theirs.includes(c) && canHold(ctx, pid, c)) return c;
  return leader;
}

const sameTerm = (a: PeaceTerm, b: PeaceTerm) => a.kind === b.kind && (a.kind !== 'province' || (b.kind === 'province' && a.province === b.province));

/** "Perguntar o que ele aceitaria" (spec 0.5.0 usr-2): what the enemy would demand, in the terms the player can give,
 *  topped up (money, prestige, land it occupies) to the value it wants. Sending it unchanged is accepted. */
export function offerAsk(ctx: Ctx, w: War, me: StateId): PeaceTerm[] {
  const b = offerBasics(ctx, w, me);
  if (!b) return [];
  const capital = ctx.s.states[me]?.capital;
  const out: PeaceTerm[] = [];
  let value = 0;
  const add = (t: PeaceTerm) => {
    if (out.some((x) => sameTerm(x, t))) return;
    out.push(t);
    value += offerValue(ctx, w, b.es, t);
  };
  const debtOk = debtTransferAmount(ctx, b.enemy, me) > 0;
  const fits = (pid: string) => ctx.s.provinces[pid]?.owner === me && pid !== capital && canHold(ctx, pid, offerRecipient(ctx, w, b.es, pid));
  for (const t of desiredTerms(ctx, w, b.es, Math.max(0, b.enemyScore))) {
    if (t.kind === 'province') {
      if (fits(t.province)) add({ kind: 'province', province: t.province, to: offerRecipient(ctx, w, b.es, t.province) });
    } else if (t.kind === 'indemnity' || t.kind === 'humiliate' || (t.kind === 'debt_transfer' && debtOk)) add(t);
  }
  const extra: PeaceTerm[] = [{ kind: 'indemnity' }, { kind: 'humiliate' }, ...(debtOk ? [{ kind: 'debt_transfer' } as PeaceTerm] : [])];
  const theirs = new Set(b.es === 'att' ? w.attackers : w.defenders);
  const land = ctx
    .provincesOf(me)
    .filter((pid) => fits(pid))
    .sort((x, y) => Number(theirs.has(ctx.s.provinces[y].controller)) - Number(theirs.has(ctx.s.provinces[x].controller)) || ctx.s.provinces[x].development - ctx.s.provinces[y].development || (x < y ? -1 : 1));
  for (const pid of land) extra.push({ kind: 'province', province: pid, to: offerRecipient(ctx, w, b.es, pid) });
  for (const t of extra) {
    if (value >= b.need) break;
    add(t);
  }
  return out;
}

export function offerOptions(ctx: Ctx, w: War, me: StateId): OfferOptions | undefined {
  const b = offerBasics(ctx, w, me);
  if (!b) return undefined;
  const M = ctx.s.states[me];
  const E = ctx.s.states[b.enemy];
  const theirs = new Set(b.es === 'att' ? w.attackers : w.defenders);
  const provinces = ctx
    .provincesOf(me)
    .filter((pid) => pid !== M.capital)
    .map((pid) => {
      const to = offerRecipient(ctx, w, b.es, pid);
      return { id: pid, name: ctx.provinceName(pid), occupied: theirs.has(ctx.s.provinces[pid].controller), holdable: canHold(ctx, pid, to), value: offerValue(ctx, w, b.es, { kind: 'province', province: pid, to }), to, toName: ctx.stateName(to) };
    })
    .sort((x, y) => Number(y.occupied) - Number(x.occupied) || Number(y.holdable) - Number(x.holdable) || x.value - y.value || (x.id < y.id ? -1 : 1));
  const ask = offerAsk(ctx, w, me);
  const debt = debtTransferAmount(ctx, b.enemy, me);
  return {
    enemy: { id: b.enemy, name: ctx.stateName(b.enemy) },
    enemyScore: b.enemyScore,
    exhausted: b.exhausted,
    share: b.share,
    need: b.need,
    separate: b.separate,
    weight: Math.round(b.weight * 100) / 100,
    provinces,
    capital: { id: M.capital, name: ctx.provinceName(M.capital) },
    indemnity: { value: termCost(ctx, { kind: 'indemnity' }), amount: Math.round(Math.max(5, M.income * 12)) },
    humiliate: { value: termCost(ctx, { kind: 'humiliate' }), prestige: Math.round(Math.min(20, M.prestige * 0.2)) },
    debtTransfer: E && debt > 0 ? { value: termCost(ctx, { kind: 'debt_transfer' }), amount: Math.round(debt) } : undefined,
    ask: { terms: ask, text: describeTerms(ctx, ask), value: ask.reduce((t, x) => t + offerValue(ctx, w, b.es, x), 0) },
  };
}

/** Pure: does the enemy take the player's offer? By value against its score, or because it is what it asked for. */
export function evaluateOffer(ctx: Ctx, w: War, me: StateId, terms: PeaceTerm[]): { accept: boolean; reason: string; value: number; need: number } {
  const b = offerBasics(ctx, w, me);
  if (!b) return { accept: false, reason: w.civil ? 'Numa guerra civil, negocie com os rebeldes' : 'Não participa da guerra', value: 0, need: 0 };
  const no = (reason: string) => ({ accept: false, reason, value: 0, need: b.need });
  if (!terms.length) return no('Escolha ao menos um termo');
  const theirs = b.es === 'att' ? w.attackers : w.defenders;
  const seen = new Set<string>();
  for (const t of terms) {
    const key = t.kind === 'province' ? `p:${t.province}` : t.kind;
    if (seen.has(key)) return no('Termo repetido');
    seen.add(key);
    if (!OFFERABLE.has(t.kind)) return no('Só se oferecem províncias suas, indenização, humilhação ou assumir dívida');
    if (t.kind === 'province') {
      const p = ctx.s.provinces[t.province];
      if (!p || p.owner !== me) return no(`${ctx.provinceName(t.province)} não é sua`);
      if (p.capitalOf === me) return no('A capital não se oferece');
      if (!theirs.includes(t.to)) return no(`${ctx.stateName(t.to)} não está do outro lado`);
    }
    if (t.kind === 'debt_transfer' && debtTransferAmount(ctx, b.enemy, me) <= 0) return no(`${ctx.stateName(b.enemy)} não tem dívida a passar`);
  }
  const items = terms.filter((t): t is Extract<PeaceTerm, { kind: 'province' }> => t.kind === 'province').map((t) => ({ pid: t.province, to: t.to }));
  const res = resolveCessions(ctx, items);
  const bad = items.find((x) => !res.get(x.pid));
  if (bad) return no(`${ctx.provinceName(bad.pid)} ficaria isolada de ${ctx.stateName(bad.to)}: sem ligação por terra e fora do alcance dos seus portos`);
  const value = terms.reduce((t, x) => t + offerValue(ctx, w, b.es, x), 0);
  const ask = offerAsk(ctx, w, me);
  const asked = ask.length > 0 && ask.every((a) => terms.some((t) => sameTerm(a, t)));
  const name = ctx.stateName(b.enemy);
  const accept = b.enemyScore <= 0 || value >= b.need || asked;
  const reason = accept
    ? asked && value < b.need
      ? `${name} aceita: é o que ele pediu`
      : `${name} aceita a oferta (vale ${value}; ele queria ${b.need})`
    : `${name} recusa: a oferta vale ${value} e ele quer ao menos ${b.need} (falta ${b.need - value})`;
  return { accept, reason, value, need: b.need };
}

/** The offer accepted: the enemy wins the war on these terms (a leader signs for its side), or the member pays and
 *  leaves alone. */
export function applyOffer(ctx: Ctx, w: War, me: StateId, terms: PeaceTerm[]): string {
  const b = offerBasics(ctx, w, me)!;
  if (!b.separate) {
    concludePeace(ctx, w, terms, b.es);
    return `Paz assinada: ${ctx.stateName(b.enemy)} aceita ${describeTerms(ctx, terms)}.`;
  }
  const M = ctx.s.states[me];
  const E = ctx.s.states[b.enemy];
  const items = terms.filter((t): t is Extract<PeaceTerm, { kind: 'province' }> => t.kind === 'province').map((t) => ({ pid: t.province, to: t.to }));
  const cessions = resolveCessions(ctx, items, b.enemy);
  const given: string[] = [];
  for (const t of terms) {
    if (t.kind === 'province') {
      const to = cessions.get(t.province);
      if (to && ctx.s.provinces[t.province]?.owner === me) {
        given.push(ctx.provinceName(t.province));
        transferProvince(ctx, t.province, to);
      }
    } else if (t.kind === 'indemnity') {
      const amount = Math.max(5, M.income * 12);
      M.treasury -= amount;
      if (M.treasury < 0) {
        M.debt += -M.treasury;
        M.treasury = 0;
      }
      E.treasury += amount;
      given.push(`indenização de ${Math.round(amount)}`);
    } else if (t.kind === 'humiliate') {
      const gain = Math.min(20, M.prestige * 0.2);
      M.prestige = Math.max(0, M.prestige - gain);
      E.prestige += gain * victoryMult(ctx, b.enemy, [me]);
      given.push('humilhação');
    } else if (t.kind === 'debt_transfer') {
      const amount = debtTransferAmount(ctx, b.enemy, me);
      E.debt -= amount;
      M.debt += amount;
      given.push(`assume ${Math.round(amount)} da dívida`);
    }
  }
  M.flags.lost_war = ctx.turn;
  leaveWar(ctx, w, me);
  const text = `${ctx.stateName(me)} sai da ${w.name.toLowerCase()} com uma paz separada e cede a ${ctx.stateName(b.enemy)}: ${given.join(', ') || 'nada'}.`;
  ctx.chronicle('war.peace', [me, b.enemy], text, { war: w.id, terms, separate: me }, 3);
  if (me === ctx.player) {
    ctx.out.interrupts.push('Paz separada');
    ctx.s.director.pendingTriggers.push({ kind: 'peace', turn: ctx.turn, detail: 'lost' });
  }
  return text;
}

// ------------------------------------------------------------------ talks with the rebels (spec 0.5.0 war-5)
const REFORM_GOAL_LAWS: Record<string, ReformId[]> = { reform: ['constitution', 'press_freedom', 'suffrage'], autonomy: ['regional_autonomy'] };
const GOV_GOAL: Record<string, 'absolute_monarchy' | 'republic'> = { restoration: 'absolute_monarchy', republic: 'republic' };
const MOVEMENT_GOAL_PT: Record<string, string> = { reform: 'reformas liberais', autonomy: 'autonomia', restoration: 'restauração', republic: 'república', independence: 'independência', unification: 'unificação' };

/** What conceding the movement's goal changes, by law (or regime), or why it cannot be conceded. */
function concedePlan(ctx: Ctx, me: StateId, m: Movement): { label: string; changes: string[]; laws: ReformId[]; gov?: 'absolute_monarchy' | 'republic' } | { blocked: string } {
  const st = ctx.s.states[me];
  const laws = REFORM_GOAL_LAWS[m.goal];
  if (laws) {
    const need = laws.filter((l) => (st.reforms[l] ?? 0) < 2);
    return { label: m.goal === 'autonomy' ? 'Conceder a autonomia' : 'Conceder as reformas', laws: need, changes: need.map((l) => `${reformName(l).toLowerCase()} sobe a nível 2`) };
  }
  const gov = GOV_GOAL[m.goal];
  if (gov) return { label: gov === 'republic' ? 'Proclamar a república' : 'Conceder a restauração', laws: [], gov, changes: [gov === 'republic' ? 'o regime vira república' : 'o regime vira monarquia absoluta'] };
  return { blocked: isSeparatist(m, st) ? 'Eles querem a independência: só resta reconhecê-la.' : 'O que eles querem não se concede por lei.' };
}

export function civilTalksView(ctx: Ctx, w: War, me: StateId) {
  if (!w.civil) return undefined;
  const gov = w.defenders[0] ?? w.leaders[1];
  if (gov !== me) return undefined;
  const m = ctx.s.movements[w.civil.movement];
  const st = ctx.s.states[me];
  if (!m || !st) return undefined;
  const f = ctx.bal.warFlow;
  const score = w.warScore;
  const months = ctx.turn - w.startTurn;
  const sep = isSeparatist(m, st);
  const plan = concedePlan(ctx, me, m);
  const blocked = score > f.civilTalkScore ? `Os rebeldes estão vencendo (${score > 0 ? '+' : ''}${score}): só negociam com o placar deles até +${f.civilTalkScore}.` : null;
  const rebel = w.civil.rebel ?? w.attackers.find((a) => isRebel(ctx, a));
  const held = rebel ? ctx.provinceIds().filter((p) => ctx.s.provinces[p].controller === rebel) : [];
  const indep = sep ? independenceProvinces(ctx, w, m, me) : [];
  const backed = w.attackers.length > 1;
  const rules = [
    `Se o placar dos rebeldes chegar a +60 (ou a +25 com a sua exaustão acima de ${ctx.bal.war.aiPeaceExhaustion}), eles vencem.`,
    months <= 30 ? `Depois de 30 meses, com o placar deles abaixo de +10, a revolta se desfaz: faltam ${31 - months} meses.` : 'Já passaram 30 meses: com o placar deles abaixo de +10, a revolta se desfaz.',
    sep ? `Separatistas: se aos 36 meses ainda tiverem terra e placar acima de −5, ficam independentes${months <= 36 ? ` (faltam ${37 - months} meses)` : ''}${backed ? '; com apoio estrangeiro, já aos 18 meses com placar acima de −15' : ''}.` : '',
    'Com o placar deles a −45, ou sem nenhuma terra, a revolta é esmagada.',
  ].filter(Boolean);
  return {
    movement: { id: m.id, name: m.name, goal: m.goal, goalText: MOVEMENT_GOAL_PT[m.goal] ?? m.goal, strength: Math.round(m.strength), separatist: sep },
    score,
    limit: f.civilTalkScore,
    blocked,
    months,
    collapseIn: Math.max(0, 31 - months),
    rules,
    held: held.length,
    concede: 'blocked' in plan
      ? { label: 'Conceder', blocked: plan.blocked, gains: [] as string[], losses: [] as string[] }
      : { label: plan.label, blocked: null as string | null, gains: ['a guerra acaba', `${m.name}: força −${f.concedeStrength}, em trégua`], losses: plan.changes },
    amnesty: { gains: ['a guerra acaba', `${m.name}: força −${f.amnestyStrength}`], losses: [`legitimidade −${f.amnestyLegitimacy}`, 'o movimento continua'] },
    independence: sep
      ? { blocked: null as string | null, provinces: indep.map((p) => ctx.provinceName(p)), gains: ['a guerra acaba'], losses: [`${indep.length} ${indep.length === 1 ? 'província vira' : 'províncias viram'} um Estado independente`] }
      : { blocked: 'Só para movimentos separatistas.' as string | null, provinces: [] as string[], gains: [] as string[], losses: [] as string[] },
  };
}

/** The lands a recognized independence takes: those the rising holds, and the movement's own lands of its culture. */
function independenceProvinces(ctx: Ctx, w: War, m: Movement, owner: StateId): string[] {
  const rebel = w.civil?.rebel ?? w.attackers.find((a) => isRebel(ctx, a));
  const out = new Set<string>();
  for (const pid of ctx.provinceIds()) if (rebel && ctx.s.provinces[pid].controller === rebel && ctx.s.provinces[pid].owner === owner) out.add(pid);
  for (const pid of m.supportProvinces) {
    const p = ctx.s.provinces[pid];
    if (!p || p.owner !== owner || p.capitalOf === owner) continue;
    if (m.culture && (p.cultures[m.culture] ?? 0) < 0.25) continue;
    out.add(pid);
  }
  return [...out].sort();
}

/** The government's three ways out of a civil war: concede the goal, amnesty, or recognize the independence. */
export function civilTalks(ctx: Ctx, w: War, me: StateId, option: 'concede' | 'amnesty' | 'independence'): { ok: boolean; text: string } {
  const v = civilTalksView(ctx, w, me);
  if (!v) return { ok: false, text: 'Só o governo negocia com os rebeldes desta guerra.' };
  if (v.blocked) return { ok: false, text: v.blocked };
  const m = ctx.s.movements[w.civil!.movement];
  const st = ctx.s.states[me];
  const f = ctx.bal.warFlow;
  const name = m.name;
  if (option === 'independence') {
    if (v.independence.blocked) return { ok: false, text: v.independence.blocked };
    const rebel = w.civil!.rebel ?? w.attackers.find((a) => isRebel(ctx, a));
    const provs = independenceProvinces(ctx, w, m, me);
    if (!rebel || !provs.length) return { ok: false, text: 'Os rebeldes não têm terras para um Estado.' };
    for (const pid of provs) ctx.s.provinces[pid].controller = rebel;
    ctx.chronicle('revolt', [me], `${st.name} reconhece a independência pedida por ${name.toLowerCase()}.`, { movement: m.id }, 3);
    concludeCivil(ctx, w, true);
    return { ok: true, text: `Independência reconhecida: ${provs.length} ${provs.length === 1 ? 'província deixa' : 'províncias deixam'} ${st.name}.` };
  }
  if (option === 'concede') {
    const plan = concedePlan(ctx, me, m);
    if ('blocked' in plan) return { ok: false, text: plan.blocked };
    for (const law of plan.laws) while ((st.reforms[law] ?? 0) < 2) {
      const before = st.reforms[law] ?? 0;
      applyReformChange(ctx, me, law, 1, 'concessão aos rebeldes');
      if ((st.reforms[law] ?? 0) === before) break;
    }
    if (plan.gov && st.government !== plan.gov) setGovernment(ctx, me, plan.gov, 'concessão aos rebeldes');
    if (!goalMet(st, m)) return { ok: true, text: `${plan.label}: feito, mas não basta para ${name.toLowerCase()}; a guerra continua.` };
    concludeCivil(ctx, w, false, (mv, owner) => {
      civilWarAftermath(ctx, owner);
      mv.strength = Math.max(0, mv.strength - f.concedeStrength);
      mv.radicalism = Math.max(0, mv.radicalism - 10);
      mv.cooldown = ctx.bal.politics.movementCooldownMonths;
      ctx.chronicle('revolt', [owner], `${ctx.stateName(owner)} cede a ${mv.name.toLowerCase()} (${plan.changes.join(', ')}), e a revolta depõe as armas.`, { movement: mv.id }, 3);
    });
    return { ok: true, text: `${plan.label}: a revolta termina e ${name.toLowerCase()} ficam em trégua.` };
  }
  concludeCivil(ctx, w, false, (mv, owner) => {
    civilWarAftermath(ctx, owner);
    mv.strength = Math.max(0, mv.strength - f.amnestyStrength);
    mv.cooldown = ctx.bal.politics.movementCooldownMonths;
    const O = ctx.s.states[owner];
    O.legitimacy = clamp(O.legitimacy - f.amnestyLegitimacy, 0, 100);
    ctx.chronicle('revolt', [owner], `Anistia em ${O.name}: os rebeldes de ${mv.name.toLowerCase()} depõem as armas sem punição.`, { movement: mv.id }, 3);
  });
  return { ok: true, text: `Anistia: a revolta termina; ${name.toLowerCase()} perdem força, e a legitimidade cai ${f.amnestyLegitimacy}.` };
}

// ------------------------------------------------------------------ the player intervenes (spec 0.5.0 war-6)
/** Why the player cannot enter someone else's war on `side` by interest (null: it can). In a civil war, 'att' backs
 *  the rising. */
export function interveneCheck(ctx: Ctx, me: StateId, w: War, side: 'att' | 'def'): { blocked: string | null; leader: StateId; others: StateId[] } {
  const friends = side === 'att' ? w.attackers : w.defenders;
  const enemies = side === 'att' ? w.defenders : w.attackers;
  const leader = w.civil && side === 'att' ? (w.civil.rebel ?? friends[0]) : sideLeader(w, side);
  const others = enemies.filter((e) => !isRebel(ctx, e));
  const r = (blocked: string | null) => ({ blocked, leader, others });
  if (sideOf(w, me)) return r('Você já está nesta guerra.');
  if (w.civil && side === 'def') return r('Para socorrer o governo contra os rebeldes, é preciso um tratado com ele.');
  if (ctx.s.states[me]?.overlord) return r('Um vassalo não entra em guerras por conta própria.');
  const lock = joinWarLock(ctx, me, friends, side);
  if (lock) return r(lock.text);
  if (enemies.some((e) => ctx.allies(me).includes(e) || ctx.s.states[e]?.overlord === me)) return r('Você é aliado de quem está do outro lado.');
  const truce = enemies.find((e) => ctx.hasTreaty(me, e, 'truce'));
  if (truce) return r(`Há trégua com ${ctx.stateName(truce)}.`);
  const target = w.civil ? (w.defenders[0] ?? w.leaders[1]) : sideLeader(w, side === 'att' ? 'def' : 'att');
  if (ctx.s.states[target]?.flags.native !== undefined) return r('Guerra colonial: fica fora do alcance da diplomacia europeia.');
  const regional = [w.leaders[0], w.leaders[1]].some((x) => !isRebel(ctx, x) && ctx.exists(x) && hasInterestIn(ctx, me, x));
  if (!regional && !ctx.neighbors(me).includes(target) && !ctx.reachable(me, target)) return r(`Sem interesse no continente: ${ctx.stateName(target)} fica fora dos seus continentes de interesse, sem fronteira e fora do seu alcance.`);
  return r(null);
}

export function playerIntervene(ctx: Ctx, me: StateId, warId: string, side: 'att' | 'def'): { ok: boolean; text: string } {
  const w = ctx.s.wars[warId];
  if (!w) return { ok: false, text: 'Guerra inexistente.' };
  const chk = interveneCheck(ctx, me, w, side);
  if (chk.blocked) return { ok: false, text: chk.blocked };
  const f = ctx.bal.warFlow;
  const st = ctx.s.states[me];
  ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter((t) => !(t.members.includes(me) && chk.others.some((e) => t.members.includes(e)) && ['non_aggression', 'military_access', 'guarantee', 'defensive_pact'].includes(t.type)));
  joinWar(ctx, warId, me, side, w.civil ? 'apoio à revolta' : 'intervenção');
  st.infamy = clamp(st.infamy + f.interveneInfamy, 0, 100);
  for (const e of chk.others) if (ctx.exists(e)) ctx.addRelation(me, e, -f.interveneRelations);
  const what = w.civil ? `em apoio à revolta em ${ctx.stateName(w.defenders[0] ?? w.leaders[1])}` : `ao lado de ${ctx.stateName(chk.leader)}`;
  ctx.chronicle('war.declared', [me, ...w.leaders], `${st.name} intervém na ${w.name.toLowerCase()} ${what}.`, { war: warId }, 3);
  return { ok: true, text: `Você entra na ${w.name.toLowerCase()} ${what}: infâmia +${f.interveneInfamy}, relações −${f.interveneRelations} com ${chk.others.map((e) => ctx.stateName(e)).join(', ')}.` };
}

// ------------------------------------------------------------------ war forecast (player, before declaring)

export interface ForecastMember {
  id: StateId;
  name: string;
  why: string;
  /** 1 = certain, 0 = will not come, in between = intervention chance */
  chance: number;
  /** expected field strength once at war (AIs mobilize on entry) */
  strength: number;
  army: number;
  ships: number;
  player?: boolean;
  /** spec 0.15.0 ali-3: a treaty partner that comes only when called, and its will to come */
  call?: { treaty: string; will: CallWill };
}
export interface WarForecast {
  attacker: ForecastMember[];
  defender: ForecastMember[];
  /** sums: certain only, and expected (strength × chance) */
  mine: { certain: number; expected: number };
  theirs: { certain: number; expected: number; worst: number };
  ratio: number;
  ratioWorst: number;
  label: string;
  fronts: { land: boolean; naval: boolean; navalOk: boolean; terrain: number; fort: number; provinces: number };
  cb: { has: boolean; type?: string; infamy: number; truce: boolean };
  /** spec 0.5.0 war-2: what each way in costs, part by part (the same numbers the engine charges) */
  cost: {
    /** "Atacar sem aviso" */
    surprise: { total: number; parts: { label: string; value: number }[] };
    /** "Exigir": infamy now, and if the demand becomes a war */
    demand: { now: number; war: number; parts: { label: string; value: number }[] };
    /** prestige lost declaring without a casus belli */
    prestige: number;
    infamyNow: number;
    infamyAfter: number;
    relations?: { target: number; grievance: number; years: number; friends: string[]; friendsValue: number };
  };
  notes: string[];
}

/** Field strength as the front resolution sees it: men × quality × doctrine, mobilized. */
function fieldStrength(ctx: Ctx, id: StateId, assumeMobilized: boolean): number {
  const st = ctx.s.states[id];
  if (!st) return 0;
  const mob = st.army.mobilized || !assumeMobilized ? 1 : 1 + ctx.bal.war.mobilizeBonus;
  return st.army.size * mob * (st.army.quality / 50) * (DOCTRINE[st.army.doctrine] ?? 1);
}

export function warForecast(ctx: Ctx, me: StateId, target: StateId, opts: { mobilize?: boolean } = {}): WarForecast | undefined {
  if (!ctx.exists(me) || !ctx.exists(target) || me === target) return undefined;
  const member = (id: StateId, why: string, chance: number, player = false): ForecastMember => ({
    id,
    name: ctx.stateName(id),
    why,
    chance: Math.round(chance * 100) / 100,
    strength: Math.round(fieldStrength(ctx, id, !(player || ctx.isPlayer(id)) || !!opts.mobilize)),
    army: Math.round(ctx.s.states[id].army.size),
    ships: ctx.s.states[id].navy.ships,
    player: player || ctx.isPlayer(id) || undefined,
  });
  // spec 0.5.0 war-2: who comes is decided with the infamy *after* the declaration (casus belli, truce, surprise,
  // outside the regions of interest), as the real declaration charges it before calling the allies
  const surprise = declarationInfamy(ctx, me, target, true);
  const plain = declarationInfamy(ctx, me, target, false);
  const meSt = ctx.s.states[me];
  const infamyNow = meSt.infamy;
  const before = new Set(allyCandidates(ctx, target, me, 'def', [me]).map((c) => c.id));
  let defC: AllyCandidate[];
  let attC: AllyCandidate[];
  const months = ctx.bal.warFlow.ultimatumMonths;
  const defender: ForecastMember[] = [member(target, 'alvo', 1)];
  try {
    meSt.infamy = clamp(infamyNow + surprise.before, 0, 100);
    // same order as the real declaration: the defender calls first
    defC = allyCandidates(ctx, target, me, 'def', [me]);
    for (const c of defC) {
      let why = c.why;
      if (c.why === 'intervenção') {
        why = `intervenção, depois de um ultimato de ${months} meses`;
        if (!before.has(c.id)) why += ` · entra porque sua infâmia passaria de ${ctx.bal.war.balanceInfamy}: ficaria em ${Math.round(meSt.infamy)}`;
      }
      defender.push(member(c.id, why, c.player ? 1 : c.chance, c.player));
    }
    // spec 0.15.0 ali-2: the AI target calls the treaty partners that would come (a defensive war: all of them), one
    // after the other as the real call does — each one in changes the odds of the next
    const attAuto = [me, ...allyCandidates(ctx, me, target, 'att', [target, ...defender.map((d) => d.id)]).filter((c) => c.chance >= 1).map((c) => c.id)];
    const defIn = defender.filter((d) => d.chance >= 1).map((d) => d.id);
    for (const c of callCandidates(ctx, target, me, 'def', [...defIn, ...attAuto])) {
      const will = callWill(ctx, c.id, target, me, 'def', c.treaty, { mine: defIn, theirs: attAuto });
      if (will.joins) defIn.push(c.id);
      // an interested power that is also a partner: the call comes first (the ultimatum only if it refuses)
      const known = defender.find((d) => d.id === c.id);
      if (known && will.joins) Object.assign(known, { why: c.why, chance: 1, call: { treaty: c.treaty, will } });
      else if (!known) defender.push({ ...member(c.id, c.why, will.joins ? 1 : 0), call: { treaty: c.treaty, will } });
    }
    // congress guarantors are summoned too (docs/DECISIONS "Congressos")
    for (const g of guaranteesAgainst(ctx, me, target))
      for (const x of g.guarantors.slice().sort()) {
        if (x === me || !ctx.exists(x) || ctx.allies(x).includes(me) || ctx.s.states[x].tier === 'insurgent') continue;
        const why = `garante as fronteiras de ${ctx.stateName(target)} pelo Congresso de ${g.city}`;
        const chance = ctx.isPlayer(x) ? 1 : honourChance(ctx, g, x, me, target);
        const known = defender.find((d) => d.id === x);
        if (known) {
          // already coming for another reason: the guarantee is the first one, and the likelier chance counts
          known.why = `${why}; ${known.why}`;
          known.chance = Math.max(known.chance, Math.round(chance * 100) / 100);
        } else defender.push(member(x, why, chance));
      }
    const certainDef = new Set(defender.filter((d) => d.chance >= 1).map((d) => d.id));
    attC = allyCandidates(ctx, me, target, 'att', [target, ...certainDef]);
  } finally {
    meSt.infamy = infamyNow;
  }
  const attacker = [member(me, 'você', 1, true), ...attC.map((c) => member(c.id, c.why, c.chance))];
  // the player's own partners come only if called: the forecast counts those who would answer
  const theirIds = defender.filter((d) => d.chance >= 1).map((d) => d.id);
  for (const c of callCandidates(ctx, me, target, 'att', [target, ...theirIds, ...attacker.map((a) => a.id)])) {
    const will = callWill(ctx, c.id, me, target, 'att', c.treaty, { mine: [me], theirs: theirIds });
    attacker.push({ ...member(c.id, c.why, will.joins ? 1 : 0), call: { treaty: c.treaty, will } });
  }
  const sum = (xs: ForecastMember[], f: (x: ForecastMember) => number) => Math.round(xs.reduce((t, x) => t + f(x), 0));
  const mine = { certain: sum(attacker, (x) => (x.chance >= 1 ? x.strength : 0)), expected: sum(attacker, (x) => x.strength * x.chance) };
  const theirs = {
    certain: sum(defender, (x) => (x.chance >= 1 ? x.strength : 0)),
    expected: sum(defender, (x) => x.strength * x.chance),
    worst: sum(defender, (x) => (x.chance > 0 ? x.strength : 0)),
  };
  const ratio = Math.round((mine.expected / Math.max(1, theirs.expected)) * 100) / 100;
  const ratioWorst = Math.round((mine.certain / Math.max(1, theirs.worst)) * 100) / 100;
  // the land between us: where the fronts would open
  const mySide = new Set(attacker.filter((x) => x.chance >= 1).map((x) => x.id));
  const theirSide = new Set(defender.filter((x) => x.chance > 0).map((x) => x.id));
  const border = new Set<string>();
  for (const a of mySide)
    for (const pid of ctx.provincesOf(a))
      for (const n of ctx.adjacency(pid)) if (theirSide.has(ctx.s.provinces[n]?.owner)) border.add(n);
  const bp = [...border].map((p) => ctx.s.provinces[p]);
  const terrain = bp.length ? bp.reduce((t, p) => t + (TERRAIN_DEF[p.terrain] ?? 1), 0) / bp.length : 1;
  const fort = bp.length ? Math.max(...bp.map((p) => p.fortLevel)) : 0;
  const mySideIds = attacker.filter((x) => x.chance >= 1).map((x) => x.id);
  const theirSideIds = defender.filter((x) => x.chance > 0).map((x) => x.id);
  const navalOk = ctx.provincesOf(target).some((p) => {
    const z = ctx.s.provinces[p].seaZone;
    return !!z && ctx.s.provinces[p].port && reachZones(ctx, me).has(z) && landingPossible(ctx, mySideIds, theirSideIds, z);
  });
  const cb = findCb(ctx, me, target);
  const truce = ctx.hasTreaty(me, target, 'truce');
  const infamy = (cb ? 0 : ctx.bal.diplomacy.infamyNoCb) + (truce ? 10 : 0);
  // terrain and forts favour the defender in every front
  const defEdge = terrain * (1 + 0.12 * fort);
  const eff = ratio / defEdge;
  const label = !bp.length && !navalOk ? 'sem como atacar' : eff >= 1.6 ? 'vantagem clara' : eff >= 1.15 ? 'vantagem' : eff >= 0.9 ? 'equilíbrio' : eff >= 0.65 ? 'em risco' : 'provável derrota';
  const notes: string[] = [];
  if (!bp.length) notes.push(navalOk ? 'Sem fronteira terrestre: a guerra seria um desembarque, com no máximo 35% do exército.' : 'Sem fronteira terrestre e sem superioridade naval: não há como atacar.');
  const maybe = defender.filter((x) => x.chance > 0 && x.chance < 1);
  if (maybe.length) notes.push(`Pode intervir do lado de ${ctx.stateName(target)}: ${maybe.map((x) => `${x.name} (${Math.round(x.chance * 100)}%)`).join(', ')}.`);
  const refusing = [...attacker, ...defender].filter((x) => x.chance === 0);
  if (refusing.length) notes.push(refusing.length <= 4 ? `Têm tratado mas não viriam: ${refusing.map((x) => x.name).join(', ')}.` : `${refusing.length} Estados têm tratado com um dos lados mas não viriam (relações ruins ou laços com o outro lado).`);
  const mePl = ctx.s.states[me];
  if (!mePl.army.mobilized && !opts.mobilize) notes.push('Seu exército não está mobilizado: mobilizar dá +50% de tropas (e custa caro).');
  if (fort > 0) notes.push(`Há fortalezas de nível ${fort} na fronteira: cercos levam meses.`);
  return {
    attacker,
    defender,
    mine,
    theirs,
    ratio,
    ratioWorst,
    label,
    fronts: { land: bp.length > 0, naval: !bp.length, navalOk, terrain: Math.round(terrain * 100) / 100, fort, provinces: bp.length },
    cb: { has: !!cb, type: cb?.type, infamy, truce },
    cost: {
      surprise: { total: surprise.total, parts: surprise.parts },
      demand: {
        now: (hasInterestIn(ctx, me, target) ? 0 : ctx.bal.diplomacy.infamyNoCb / 2) + plain.guarantees.length * 15,
        war: plain.before,
        parts: [
          ...(hasInterestIn(ctx, me, target) ? [] : [{ label: 'fora dos seus continentes de interesse (metade)', value: ctx.bal.diplomacy.infamyNoCb / 2 }]),
          ...plain.parts.filter((x) => x.label.startsWith('rompe a garantia')),
          ...plain.parts.filter((x) => !x.label.startsWith('rompe a garantia')).map((x) => ({ label: `se virar guerra: ${x.label}`, value: x.value })),
        ],
      },
      prestige: surprise.prestige,
      infamyNow: Math.round(infamyNow),
      infamyAfter: Math.round(clamp(infamyNow + surprise.total, 0, 100)),
      // spec 0.7.0 rel-6/rel-10: what the war costs in relations, and what it leaves remembered
      relations: (() => {
        const g = ctx.bal.grievance;
        const friends = [...new Set([...ctx.allies(target), ...ctx.s.diplomacy.treaties.filter((t) => t.type === 'guarantee' && t.members[1] === target).map((t) => t.members[0])])].filter((x) => x !== me && ctx.exists(x));
        return {
          target: cb ? g.warRelationCb : g.warRelationNoCb,
          grievance: cb ? g.warCb : g.warNoCb,
          years: Math.round((cb ? g.warCbMonths : g.warNoCbMonths) / 12),
          friends: friends.map((x) => ctx.stateName(x)),
          friendsValue: g.allyRelation,
        };
      })(),
    },
    notes,
  };
}
