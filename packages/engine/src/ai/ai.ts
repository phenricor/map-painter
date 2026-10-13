// Heuristic state AI (docs/03 § 10): utility scoring, no LLM.
// score = w.ambition × progress + w.security × threat reduction + w.opportunism × weakness − cost − risk × (1 − riskTolerance)
import { hegemonyFxOf } from '../systems/subgroups';
import { grudgeFxOf } from '../systems/grudge';
import { lawFxOf, lawLock, missingRequirement } from '../systems/lawbook';
import { wouldFire } from '../systems/commitments';
import { agendaRivals } from '../systems/blocs';
import { cohesionOf, areaOfState, concertDeterrence, guaranteeShield, guaranteesAgainst } from '../systems/congress';
import { techBonus } from '../systems/research';
import type { DiploActionKind, LawId, NewLawId, ReformId, StateId, WarGoal } from '@mp/shared';
import { NEW_LAW_IDS, REFORM_IDS, sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { armyCap, navyCap, revanchismOf } from '../systems/punitive';
import { acceptance, cessionBlocked, diploBlocked, executeAction, findCb, grantCb, provincePrice } from '../systems/diplomacy';
import { declareWar, interestedPowers } from '../systems/war';
import { proposeReform, reformCooldown, repressMovement } from '../systems/politics';
import { changeValue, decree, governors, lawLevel, lawMax, lawMin, lawVeto, vetoMode, warVeto } from '../systems/factions';
import { proposeLaw } from '../systems/bills';
import { evaluate } from '../rules/evaluate';
import { pushSystemEvent } from '../systems/events';
import { pathOf } from '../systems/road';
import { barracksManpower, peaceWorksOf, stateCapacity, wageFactor } from '../systems/economy';
import { nationCores, canFormNation } from '../systems/nations';
import { hasInterestAt } from '../systems/regions';
import { autonomyOf, influenceOf, protectorShield, sphereBlock } from '../systems/spheres';
import { openPlays, startPlay } from '../systems/plays';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
import { DOCTRINE } from '../systems/rank';
import { linkRules } from '../systems/links';

function hashIdx(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997;
  return h;
}

export function power(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  if (!st) return 0;
  return st.army.size * (st.army.quality / 50) * (DOCTRINE[st.army.doctrine] ?? 1);
}

/** expected coalition strength if `defender` is attacked by `attacker` */
export function defensiveCoalition(ctx: Ctx, defender: StateId, attacker: StateId): number {
  let s = power(ctx, defender);
  const seen = new Set([defender]);
  for (const t of ctx.treatiesOf(defender)) {
    const others = t.members.filter((m) => m !== defender && m !== attacker);
    const counts =
      t.type === 'alliance' || t.type === 'defensive_pact' || (t.type === 'guarantee' && t.members[1] === defender) || (t.type === 'neutrality_guarantee' && t.members[0] === defender) || (t.type === 'confederation' && !t.members.includes(attacker));
    if (!counts) continue;
    for (const o of others) {
      if (seen.has(o) || !ctx.exists(o) || ctx.allies(o).includes(attacker)) continue;
      seen.add(o);
      s += power(ctx, o) * (t.type === 'confederation' ? 0.35 : 0.7);
    }
  }
  const st = ctx.s.states[defender];
  if (st.overlord && st.overlord !== attacker) s += power(ctx, st.overlord) * 0.6;
  // a sphere deters: the protector's power, weighted by its credibility (docs/11 § 7.3)
  if (st.sphereOf && !seen.has(st.sphereOf)) {
    s += protectorShield(ctx, defender, attacker, (x) => power(ctx, x));
    seen.add(st.sphereOf);
  }
  for (const g of interestedPowers(ctx, attacker, defender)) if (!seen.has(g)) s += power(ctx, g) * 0.45;
  // a congress guarantee: its guarantors, by the concert's cohesion
  s += guaranteeShield(ctx, attacker, defender, (x) => (seen.has(x) ? 0 : power(ctx, x)));
  return s;
}

export function offensiveCoalition(ctx: Ctx, attacker: StateId, target: StateId): number {
  let s = power(ctx, attacker);
  for (const a of ctx.allies(attacker)) if (a !== target && !ctx.allies(a).includes(target) && ctx.relation(a, attacker) > 40) s += power(ctx, a) * 0.5;
  for (const v of ctx.s.states[attacker].vassals) if (ctx.exists(v)) s += power(ctx, v) * 0.8;
  return s;
}

function collectTargets(c: unknown, ctx: Ctx, out: Set<string>): void {
  if (!Array.isArray(c)) {
    if (typeof c === 'string' && c.startsWith('PROV_')) out.add(ctx.resolveProvince(c));
    return;
  }
  if ((c[0] === 'ownsShare' || c[0] === 'formed') && typeof c[c[0] === 'formed' ? 1 : 2] === 'string') {
    const nation = c[0] === 'formed' ? (c[1] as string) : (c[2] as string);
    for (const p of nationCores(ctx, nation)) out.add(p);
  }
  for (const x of c) collectTargets(x, ctx, out);
}

function ambitionTargets(ctx: Ctx, id: StateId): Set<string> {
  const amb = ctx.isPlayer(id) ? ctx.s.ambitions.player.find((a) => a.status === 'active') : ctx.s.ambitions.ai[id];
  const def = amb ? ctx.content.ambitions.find((a) => a.id === amb.id) : undefined;
  const out = new Set((def?.targets ?? []).map((p) => ctx.resolveProvince(p)));
  if (amb) for (const m of amb.milestones) if (!m.achievedOn) collectTargets(m.condition, ctx, out);
  for (const p of [...out]) if (ctx.s.provinces[p]?.owner === id) out.delete(p);
  return out;
}

export function aiMonthly(ctx: Ctx): void {
  const turn = ctx.turn;
  const iv = ctx.bal.diplomacy.aiActionIntervalMonths;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.flags.rebel) continue;
    military(ctx, id);
    if (ctx.isPlayer(id) && !ctx.s.meta.autopilot) continue;
    if (st.tier === 'insurgent') continue;
    if (ctx.date.month === 1) yearlyPolicy(ctx, id);
    if ((turn + hashIdx(id)) % iv === 0) {
      if (!considerWar(ctx, id)) diplomaticAction(ctx, id);
    }
    if (st.tier === 'great_power' && (turn + hashIdx(id)) % 3 === 1) redLines(ctx, id);
  }
}

/** army/navy target by budget priority; applies to the player too (simple mode). */
function military(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const income = Math.max(1, st.income);
  const wage = wageFactor(ctx, id);
  const perK = (ctx.bal.economy.armyCostPerK + ctx.bal.economy.armyCostPerQuality * st.army.quality) * wage;
  const share = [0.18, 0.3, 0.45][st.budgetPriorities.army] + (ctx.atWar(id) ? 0.15 : 0);
  const cap = stateCapacity(ctx, id);
  const cb = ctx.bal.capacity;
  const manpower = ctx.population(id) * ctx.bal.economy.manpowerPerHead * (cb.manpowerBase + (1 - cb.manpowerBase) * cap) * (st.army.mobilized ? 1.5 : 1) * (1 + techBonus(ctx, id, 'armyCap')) * (st.politics ? (ctx.bal.factions.manpowerByConscription[st.reforms.conscription ?? 1] ?? 1) : 1) * (1 + barracksManpower(ctx, id)) * Math.max(0.3, 1 + grudgeFxOf(ctx, id, 'manpower') / 100);
  // spec 0.10.0 gue-4: a treaty's limit caps the army (a secret rearmament ignores it)
  const limit = armyCap(ctx, id);
  const target = Math.min(manpower, (income * share) / Math.max(0.005, perK), limit ?? Infinity);
  const broke = st.expenses > st.income && st.treasury < Math.max(1, st.income) * 2;
  if (st.army.size < target && !broke) st.army.size = Math.min(limit ?? Infinity, Math.round((st.army.size + Math.max(0.2, target * 0.02)) * 10) / 10);
  else if (limit !== undefined && st.army.size > limit) st.army.size = limit;
  else if (st.army.size > target * (broke ? 1 : 1.25) && !ctx.atWar(id)) st.army.size = Math.round((st.army.size - (st.army.size - target) * (broke ? 0.06 : 0.03)) * 10) / 10;
  // AIs stand down at peace; the player's mobilization is the player's decision (costly: ×1.6 army upkeep)
  if (st.army.mobilized && !ctx.atWar(id) && (!ctx.isPlayer(id) || ctx.s.meta.autopilot)) {
    st.army.mobilized = false;
    st.army.size = Math.round(st.army.size / (1 + ctx.bal.war.mobilizeBonus));
  }
  // quality drifts toward a tech/budget target
  // spec 0.7.0 chn-1/chn-3: a state of little capacity drills fewer officers; declining banners lose more
  const works = peaceWorksOf(ctx, id);
  const qTarget = clamp((25 + 18 * st.tech.military + 6 * st.budgetPriorities.army) * (cb.qualityBase + (1 - cb.qualityBase) * cap) - (st.flags.banner_decline !== undefined ? cb.bannerDecline : 0) + (works.arsenal ? ctx.bal.peaceWorks.arsenalQuality : 0), 20, 95);
  // spec 0.17.0 leg-1: the army law (professional or levies)
  // spec 0.17.0 sub-2: the officers' hegemony (nobility or career) moves the doctrine
  const qLaw = clamp(qTarget * (1 + lawFxOf(ctx, id, 'armyQuality') / 100) * (1 + grudgeFxOf(ctx, id, 'armyQuality') / 100) * (1 + hegemonyFxOf(ctx, id, 'armyQuality') / 100), 15, 100);
  st.army.quality = Math.round(clamp(st.army.quality + (qLaw - st.army.quality) * 0.01, 5, 100) * 10) / 10;
  // navy
  const hasCoast = ctx.provincesOf(id).some((p) => ctx.s.provinces[p].port);
  if (hasCoast) {
    const navyShare = [0.03, 0.08, 0.16][st.budgetPriorities.navy];
    const perShip = ctx.bal.economy.navyCostPerShip * (0.5 + st.navy.quality / 100) * wage * (st.navy.steam ? 1.3 : 1);
    const nCap = navyCap(ctx, id);
    const nTarget = Math.min((income * navyShare) / Math.max(0.01, perShip), nCap ?? Infinity);
    if (st.navy.ships < nTarget && ctx.date.month % 3 === 0) st.navy.ships = Math.min(nCap ?? Infinity, Math.round(st.navy.ships + Math.max(1, nTarget * 0.03)));
    else if (nCap !== undefined && st.navy.ships > nCap) st.navy.ships = nCap;
    else if (st.navy.ships > nTarget * 1.3 && (ctx.date.month === 1 || broke)) st.navy.ships = Math.max(0, Math.round(st.navy.ships * 0.94) - (broke ? 1 : 0));
    const nq = clamp(25 + 18 * st.tech.naval + 6 * st.budgetPriorities.navy + works.navalBases * ctx.bal.peaceWorks.navalBaseQuality, 15, 95);
    st.navy.quality = Math.round(clamp(st.navy.quality + (nq - st.navy.quality) * 0.01, 5, 100) * 10) / 10;
  }
}

function yearlyPolicy(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const strat = st.strategy ?? { expand: 0.3, industrialize: 0.5, reform: 0.3, align: [], contain: [], riskTolerance: 0.4 };
  const lvl = (x: number) => (x > 0.6 ? 2 : x > 0.25 ? 1 : 0) as 0 | 1 | 2;
  const coastal = ctx.provincesOf(id).filter((p) => ctx.s.provinces[p].port).length / Math.max(1, ctx.provincesOf(id).length);
  st.budgetPriorities = {
    army: lvl(strat.expand + (st.tier === 'great_power' ? 0.2 : 0)),
    navy: lvl(coastal * 0.8 + (ctx.s.ambitions.ai[id]?.themes.includes('naval') || ctx.s.ambitions.ai[id]?.themes.includes('colonial') ? 0.4 : 0)),
    education: lvl(strat.reform * 0.7 + strat.industrialize * 0.3),
    infrastructure: lvl(strat.industrialize),
    industry: lvl(strat.industrialize),
  };
  // taxes
  if ((st.treasury < st.income * 2 && st.debt > st.income * 12) || st.expenses > st.income * 1.05) st.taxLevel = st.stability > -20 ? 'high' : 'medium';
  else if (st.stability < -20 && st.treasury > st.income * 6) st.taxLevel = 'low';
  else if (st.taxLevel !== 'medium' && st.treasury > st.income * 4 && st.stability > -10) st.taxLevel = 'medium';
  // reforms
  const rng = ctx.rng(`aipolicy/${id}`);
  let libPressure = 0;
  let worst: { id: string; strength: number; radicalism: number } | undefined;
  for (const mid of st.movements) {
    const m = ctx.s.movements[mid];
    if (!m || m.dead) continue;
    if (m.kind === 'liberal' || m.kind === 'socialist') libPressure = Math.max(libPressure, m.strength);
    if (!worst || m.strength * m.radicalism > worst.strength * worst.radicalism) worst = { id: mid, strength: m.strength, radicalism: m.radicalism };
  }
  const reformWill = strat.reform * 0.5 + libPressure / 150 + (['liberal', 'radical', 'socialist'].includes(st.rulingIdeology) ? 0.2 : 0) - (st.rulingIdeology === 'reactionary' ? 0.25 : 0);
  if (rng.chance(clamp(reformWill, 0.02, 0.8))) {
    const order: ReformId[] = libPressure > 40 ? ['constitution', 'press_freedom', 'suffrage', 'association'] : ['public_education', 'serfdom_abolition', 'religious_tolerance', 'press_freedom', 'labor_laws', 'constitution'];
    // spec 0.8.0 amb-3: the law the ambition's road still needs comes first (the same roll: only which law changes).
    // Only among the laws this year's list already holds: a road law from outside it changed whom the AI angers
    // (autorun vs 0.7.0: with conscription, +12% armies and +45% debt; with any road law, conspiracies −95%, vetoes −55%)
    const road = pathOf(ctx, ctx.s.ambitions.ai[id]).find((p) => p.kind === 'law' && order.includes(p.law as ReformId) && (p.atMost ? (st.reforms[p.law as ReformId] ?? 0) > p.level : (st.reforms[p.law as ReformId] ?? 0) < p.level)) as { law: ReformId; level: number; atMost?: boolean } | undefined;
    const r = road?.law ?? order.find((x) => (st.reforms[x] ?? 0) < 3) ?? REFORM_IDS.find((x) => x !== 'foreign_policy' && x !== 'conscription' && x !== 'immigration' && x !== 'emigration' && (st.reforms[x] ?? 0) < 2);
    // the government's veto binds the AI too, in every regime (docs/03 § 3.7.4, spec 0.5.0 pol-8)
    if (r) aiLaw(ctx, id, r, road?.atMost ? -1 : 1);
  } else if (st.rulingIdeology === 'reactionary' && rng.chance(0.15)) {
    const r = (['press_freedom', 'association', 'suffrage'] as ReformId[]).find((x) => (st.reforms[x] ?? 0) > 0);
    if (r) aiLaw(ctx, id, r, -1);
  }
  // spec 0.17.0 leg-4: the law groups of 0.17.0 move by the same rule — the change the government wants most
  if (rng.chance(ctx.bal.politics.aiNewLawChance)) aiNewLaw(ctx, id);
  // repression by authoritarian regimes
  if (worst && worst.strength > 50 && worst.radicalism > 50 && ['absolute_monarchy', 'dictatorship', 'theocracy'].includes(st.government) && rng.chance(0.5)) repressMovement(ctx, worst.id);
}

/**
 * The AI moves a law by the player's road (spec 0.5.0 pol-8, 0.11.0 pau-6): it opens a law bill, the chamber (or the
 * court) debates it for months, and the AI campaigns, sanctions or imposes by the same rules (systems/bills). In the
 * parliamentary regimes the cabinet's veto keeps the bill from the floor. States without organized politics keep the
 * old reform roll.
 */
/** spec 0.17.0 leg-4: among the new law groups, the one step the government (cabinet or circle) values most */
function aiNewLaw(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  if (!st.politics) return;
  const gov = governors(ctx, id);
  let best: { law: NewLawId; dir: 1 | -1; v: number } | undefined;
  for (const law of NEW_LAW_IDS) {
    if (st.flags[`reform_cd:${law}`] !== undefined && ctx.turn - (st.flags[`reform_cd:${law}`] as number) < 36) continue;
    const from = lawLevel(ctx, id, law);
    for (const dir of [1, -1] as const) {
      const to = from + dir;
      if (to < lawMin(law) || to > lawMax(law) || missingRequirement(ctx, id, law, to)) continue;
      const v = gov.kind === 'court' ? changeValue(ctx, id, gov.groups, law, from, to) : gov.parties.length ? Math.min(...gov.parties.map((p) => changeValue(ctx, id, p, law, from, to))) : 0;
      if (v > ctx.bal.politics.aiNewLawMin && (!best || v > best.v)) best = { law, dir, v };
    }
  }
  if (best) aiLaw(ctx, id, best.law, best.dir);
}

export function aiLaw(ctx: Ctx, id: StateId, law: Exclude<LawId, 'tariff'>, dir: 1 | -1): boolean {
  const st = ctx.s.states[id];
  const P = st.politics;
  if (!P) return REFORM_IDS.includes(law as ReformId) ? proposeReform(ctx, id, law as ReformId, dir).passed : false;
  if (REFORM_IDS.includes(law as ReformId) && reformCooldown(ctx, id, law as ReformId) > 0) return false;
  if (vetoMode(st.government) === 'hard' && lawVeto(ctx, id, law, dir)) {
    ctx.s.stats.aiVetoes = (ctx.s.stats.aiVetoes ?? 0) + 1;
    st.flags[`reform_cd:${law}`] = ctx.turn;
    return false;
  }
  const r = proposeLaw(ctx, id, law, dir);
  if (r.ok) st.flags[`reform_cd:${law}`] = ctx.turn;
  return r.ok;
}

// ------------------------------------------------------------------ war decisions
function considerWar(ctx: Ctx, id: StateId): boolean {
  const st = ctx.s.states[id];
  const strat = st.strategy;
  if (!strat) return false;
  // internal politics (docs/03 § 3.7.4): neutrality forbids; a government that vetoes war halves the will
  if (st.politics && lawLock(ctx, id, undefined, 'declare_war')) return false;
  const halfWill = st.politics && warVeto(ctx, id) ? 0.5 : 1;
  if (ctx.warsOf(id).length > 0 || st.warExhaustion > 25 || st.stability < -30 || st.treasury < 0) return false;
  // a dependency does not wage its own wars, except a company inside its overlord's interests (docs/11 § 7.7)
  const company = !!st.overlord && autonomyOf(ctx, id) === 'company';
  // any other vassal acts alone only when the war is worth far more than the usual bar: disloyalty costs dearly
  // (spec 0.5.0 vas-2)
  const disloyal = !!st.overlord && !company ? ctx.bal.bonds.disloyaltyBar : 0;
  // war appetite (docs/11 § 5.4): one play at a time and a pause after the last one
  const lastPlay = st.flags.last_play_turn as number | undefined;
  if (lastPlay !== undefined && ctx.turn - lastPlay < ctx.bal.plays.cooldownMonths) return false;
  if (openPlays(ctx).some((p) => p.by === id)) return false;
  const interestOf = company ? st.overlord! : id;
  const protector = st.sphereOf && ctx.exists(st.sphereOf) ? st.sphereOf : undefined;
  // spec 0.6.0 blk-12: a bloc's "contain" agenda points its members at the rivals
  const blocRivals = agendaRivals(ctx, id);
  const targets = ambitionTargets(ctx, id);
  const rng = ctx.rng(`aiwar/${id}`);
  const resistance = ctx.s.settings.resistance / 100;
  type Cand = { t: StateId; score: number; goal: WarGoal; hasCb: boolean };
  const blockers = new Set<StateId>();
  if (ctx.s.ambitions.ai[id]?.themes.includes('unification'))
    for (const n of ctx.content.nations) if (n.formable && n.formableBy.includes(id)) {
      const r = canFormNation(ctx, id, n.id);
      if (r.rival) blockers.add(r.rival);
    }
  let best: Cand | undefined;
  const myAllies = new Set(ctx.allies(id));
  // ambition targets by current owner (one pass instead of filtering every target's provinces)
  const wantedBy = new Map<StateId, number>();
  for (const p of targets) {
    const o = ctx.s.provinces[p]?.owner;
    if (o) wantedBy.set(o, (wantedBy.get(o) ?? 0) + 1);
  }
  // only states in the horizon (docs/11 § 4.2); it contains every state `reachable` from `id`, so nothing is lost
  for (const t of ctx.horizon(id)) {
    if (t === id || !ctx.exists(t) || ctx.s.states[t].flags.rebel) continue;
    const T = ctx.s.states[t];
    // native lands are colonized, not conquered (docs/11 § 9.2)
    if (T.flags.native !== undefined) continue;
    if (myAllies.has(t) || T.overlord === id || st.overlord === t) continue;
    if (disloyal && (T.overlord === st.overlord || ctx.allies(st.overlord!).includes(t))) continue;
    if (ctx.hasTreaty(id, t, 'truce') || ctx.hasTreaty(id, t, 'non_aggression')) continue;
    // spec 0.7.0 cmp-2: the AI keeps its word — no war that breaks a commitment of its own
    if (wouldFire(ctx, id, 'war', t).some((f) => f.breaks)) continue;
    if (ctx.hasTreaty(id, t, 'confederation') && !strat.contain.includes(t)) continue;
    // [INVARIANTE] docs/11 § 5.1: the AI only considers war inside its regions of interest (medium or more, spec 0.10.0 § 9.7)
    if (!hasInterestAt(ctx, interestOf, t, 'medium')) continue;
    if (!ctx.reachable(id, t)) continue;
    // a protected state needs its protector's leave: only against the protector's enemies and rivals (docs/11 § 7.3)
    if (protector && !ctx.atWarWith(protector, t) && !(ctx.s.states[protector].strategy?.contain ?? []).includes(t)) continue;
    // our own protected states are not attacked; nor company targets that another power protects
    if (T.sphereOf === id || (company && (T.sphereOf || T.overlord))) continue;
    const wanted = wantedBy.get(t) ?? 0;
    const cores = ctx.coreCount(id, t);
    // cheap upper bound first (a casus belli adds at most 15 and costs no infamy; no great power objects): most
    // targets stop here before the casus belli and great-power lookups
    {
      const contain0 = (strat.contain.includes(t) ? 10 : 0) + (blocRivals.has(t) ? ctx.bal.blocs.agendaWar : 0);
      const shielded0 = T.sphereOf && T.sphereOf !== id ? 15 : 0;
      const restless0 = Math.min(12, (ctx.turn - Number(st.flags.last_war_turn ?? 0)) / 12) * strat.expand;
      const diversion0 = ctx.s.worldFlags.crisis_active !== undefined && st.stability < 10 ? 8 : 0;
      const colonial0 = T.tier === 'insurgent' || ctx.s.worldFlags[`scramble:${id}:${t}`] !== undefined ? 25 : 0;
      const upper = (wanted * 10 + cores * 12 + (blockers.has(t) ? 35 : 0) + 15 + contain0) * (0.5 + strat.expand) + strat.expand * 60 + restless0 + diversion0 + colonial0 - shielded0 * (1 - strat.riskTolerance) + 5;
      if (upper < ctx.bal.diplomacy.actionThreshold * 2 + disloyal) continue;
    }
    const cb = findCb(ctx, id, t);
    // the concert of the target's area: the powers would step in (docs/DECISIONS "Congressos que evitam guerras")
    const concert = concertDeterrence(ctx, t, !!cb);
    let ambitionV = wanted * 10 + cores * 12;
    // the rival that blocks our national unification must be fought (the German question)
    if (blockers.has(t)) ambitionV += 35;
    // spec 0.10.0 gue-5: the revanche weighs by the revanchism (revanchism / 4), no longer a fixed +15
    if (cb?.type === 'revanche') ambitionV += ctx.bal.features.punitive ? revanchismOf(ctx, id, t) / 4 : 15;
    const contain = (strat.contain.includes(t) ? 10 : 0) + (blocRivals.has(t) ? ctx.bal.blocs.agendaWar : 0);
    const infamyCost = cb ? 0 : 20 + st.infamy * 0.5;
    // conquest of another power's protected state is the last rung of the ladder (docs/11 § 5.2)
    const shielded = (T.sphereOf && T.sphereOf !== id ? 15 : 0) + (guaranteesAgainst(ctx, id, t).length ? 25 : 0);
    const gpRisk = shielded + ctx.s.diplomacy.concert.members.filter((g) => g !== id && g !== t && (ctx.hasTreaty(g, t, 'guarantee') || ctx.relation(g, t) > 60)).length * 12;
    const lastWar = Number(st.flags.last_war_turn ?? 0);
    const restless = Math.min(12, ((ctx.turn - lastWar) / 12) * 1) * strat.expand;
    const diversion = ctx.s.worldFlags.crisis_active !== undefined && st.stability < 10 ? 8 : 0;
    const scramble = ctx.s.worldFlags[`scramble:${id}:${t}`] !== undefined;
    const colonial = (T.tier === 'insurgent' && cb) || scramble ? 25 : 0;
    // the coalition estimate is the expensive part: skip targets that cannot reach the threshold even at the best
    // possible odds (opportunism ≤ expand × 40 × 1.5) — docs/11 § 4.4
    const ceiling0 = (ambitionV + contain) * (0.5 + strat.expand) + strat.expand * 60 + restless + diversion + colonial - infamyCost - gpRisk * (1 - strat.riskTolerance) - concert + 5;
    const ceiling = ceiling0 > 0 ? ceiling0 * halfWill : ceiling0;
    if (ceiling < ctx.bal.diplomacy.actionThreshold * 2 + disloyal) continue;
    const ratio = offensiveCoalition(ctx, id, t) / Math.max(1, defensiveCoalition(ctx, t, id));
    const weakness = clamp((ratio - 1) * 20, -40, 40);
    let opportunism = strat.expand * weakness;
    if (ctx.isPlayer(t) && ctx.s.ambitions.player.some((a) => a.antagonists.some((x) => x.state === id))) opportunism *= 0.5 + resistance;
    const need = 1.45 - 0.45 * strat.riskTolerance;
    if (ratio < need) continue;
    const score0 = (ambitionV + contain) * (0.5 + strat.expand) + opportunism + restless + diversion + colonial - infamyCost - gpRisk * (1 - strat.riskTolerance) - concert + rng.range(-5, 5);
    const score = score0 > 0 ? score0 * halfWill : score0;
    if (score < ctx.bal.diplomacy.actionThreshold * 2 + disloyal) continue;
    const goal: WarGoal =
      wanted || cores || scramble ? { kind: 'conquer', by: id, target: t } : st.tier === 'great_power' && T.tier === 'minor' && ratio > 3 ? { kind: 'vassalize', by: id, target: t } : { kind: 'humiliate', by: id, target: t };
    if (!best || score > best.score) best = { t, score, goal, hasCb: !!cb };
  }
  if (!best) return false;
  // escalation ladder (docs/11 § 5.2): a great power that only wants a weaker state's obedience tries influence and
  // the sphere first; the demand comes only once those failed
  const B = ctx.s.states[best.t];
  if (best.goal.kind !== 'conquer' && st.tier === 'great_power' && B.tier !== 'great_power' && !B.sphereOf && !B.overlord) {
    const acc = ctx.isPlayer(best.t) || sphereBlock(ctx, id, best.t) ? undefined : acceptance(ctx, id, best.t, 'sphere');
    if (acc && acc.S >= acc.T) {
      executeAction(ctx, id, best.t, 'sphere');
      return true;
    }
    if (influenceOf(ctx, id, best.t) < ctx.bal.spheres.sphereInfluence && st.treasury > st.income * 4 && !diploBlocked(ctx, id, best.t, 'mission')) {
      executeAction(ctx, id, best.t, 'mission');
      return true;
    }
  }
  if (!best.hasCb && (strat.riskTolerance < 0.7 || cohesionOf(ctx, areaOfState(ctx, best.t)) >= 30)) {
    // build a claim first (12 months) unless one is already being fabricated
    const k = `fabricate:${id}:${best.t}`;
    if (ctx.s.worldFlags[k] === undefined) executeAction(ctx, id, best.t, 'fabricate_claim');
    return true;
  }
  // insurgents, rebels and the colonial scramble are fought directly; every sovereign state gets a demand first
  if (B.tier === 'insurgent' || B.flags.rebel || ctx.s.worldFlags[`scramble:${id}:${best.t}`] !== undefined) declareWar(ctx, id, best.t, best.goal);
  else if (!startPlay(ctx, id, best.t, best.goal)) return false;
  return true;
}

// ------------------------------------------------------------------ diplomacy
function diplomaticAction(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const strat = st.strategy;
  if (!strat) return;
  const rng = ctx.rng(`aidiplo/${id}`);
  type Opt = { action: DiploActionKind; to: StateId; score: number; params?: Record<string, unknown> };
  const opts: Opt[] = [];
  const live = ctx.horizon(id).filter((x) => x !== id && ctx.exists(x) && !ctx.s.states[x].flags.rebel && ctx.s.states[x].tier !== 'insurgent');
  const allies = ctx.allies(id);
  for (const t of live) {
    const rel = ctx.relation(id, t);
    const T = ctx.s.states[t];
    const aligned = strat.align.includes(t) || T.strategy?.align.includes(id);
    const rival = strat.contain.includes(t);
    const shared = (T.strategy?.contain ?? []).filter((x) => strat.contain.includes(x)).length;
    const free = !st.overlord && !T.overlord;
    if (free && !allies.includes(t) && !rival && allies.length < (st.tier === 'great_power' ? 3 : 2)) {
      const v = (aligned ? 25 : 0) + shared * 15 + rel / 4 + (T.tier === 'great_power' ? 8 : 0) - 10;
      if (v > 20) opts.push({ action: rel > 50 ? 'alliance' : 'improve_relations', to: t, score: v });
    }
    if (aligned && rel < 50) opts.push({ action: 'improve_relations', to: t, score: 12 + (50 - rel) / 5 });
    if (rival && rel > -60 && rng.chance(0.3)) opts.push({ action: 'insult', to: t, score: 6 + strat.riskTolerance * 10 });
    if (rival && st.treasury > st.income * 6) {
      const mv = T.movements.map((m) => ctx.s.movements[m]).filter((m) => m && !m.dead && (m.kind === 'nationalist' || m.kind === 'separatist' || m.kind === 'liberal') && m.strength > 25).sort((a, b) => b.strength - a.strength)[0];
      if (mv) opts.push({ action: 'support_movement', to: t, score: 14 + strat.riskTolerance * 6, params: { movement: mv.id } });
    }
    if (strat.industrialize > 0.5 && ctx.s.diplomacy.treaties.some((x) => x.type === 'customs_union' && x.leader === id) && T.primaryCulture === st.primaryCulture && !ctx.s.diplomacy.treaties.some((x) => x.type === 'customs_union' && x.members.includes(t)))
      opts.push({ action: 'customs_union', to: t, score: 20 });
    // spheres (docs/11 § 7): missions where influence is contested or growing, the offer once it is enough
    if (st.tier === 'great_power' && T.tier !== 'great_power' && !T.overlord && T.sphereOf !== id && hasInterestAt(ctx, id, t, 'medium')) {
      const inf = influenceOf(ctx, id, t);
      const b = ctx.bal.spheres;
      if (inf >= b.sphereInfluence && !T.sphereOf) opts.push({ action: 'sphere', to: t, score: 18 + (aligned ? 6 : 0) });
      else if (st.treasury > st.income * 6 && inf >= 15 && rel > -10) {
        const rivalHere = Object.entries(T.influence ?? {}).some(([g, v]) => g !== id && strat.contain.includes(g) && v > 20);
        opts.push({ action: 'mission', to: t, score: 8 + inf / 6 + (rivalHere ? 8 : 0) + (ctx.neighbors(id).includes(t) ? 3 : 0) });
      }
    }
  }
  // peaceful expansion: buy a province its ambition names, when the treasury allows (Savoy-Nice, the Ionian Islands)
  if (st.treasury > st.income * 12) {
    for (const pid of [...ambitionTargets(ctx, id)].sort()) {
      const owner = ctx.s.provinces[pid]?.owner;
      // cheap checks first: this runs for every AI with a full treasury
      if (!owner || owner === id || ctx.relation(id, owner) < 10 || strat.contain.includes(owner)) continue;
      const asked = ctx.s.worldFlags[`buyoffer:${id}:${pid}`] as number | undefined;
      if (asked !== undefined && ctx.turn - asked < 36) continue;
      if (!ctx.exists(owner) || cessionBlocked(ctx, id, owner, pid)) continue;
      const price = Math.round(provincePrice(ctx, pid) * 1.2);
      if (price > st.treasury) continue;
      opts.push({ action: 'buy_province', to: owner, score: 16 + (ctx.relation(id, owner) > 40 ? 4 : 0), params: { province: pid, price } });
    }
  }
  // the player can be courted too: send a message instead of auto-executing
  // spec 0.10.0 dip-7: the AI goes through the same rules, links included (the player is courted only where a link exists)
  for (let i = opts.length - 1; i >= 0; i--) if (diploBlocked(ctx, id, opts[i].to, opts[i].action, opts[i].params ?? {}) || linkRules(ctx, id, opts[i].to, opts[i].action).block) opts.splice(i, 1);
  opts.sort((a, b) => b.score - a.score || (a.to < b.to ? -1 : 1));
  const pick = opts[0];
  if (!pick || pick.score < ctx.bal.diplomacy.actionThreshold) return;
  const last = ctx.s.worldFlags[`improve:${id}:${pick.to}`] as number | undefined;
  if (pick.action === 'improve_relations' && last !== undefined && ctx.turn - last < 6) return;
  if (ctx.isPlayer(pick.to) && !ctx.s.meta.observer) {
    if (['alliance', 'defensive_pact', 'customs_union', 'sphere', 'non_aggression', 'buy_province'].includes(pick.action)) {
      if (ctx.s.diplomacy.incoming.some((m) => m.from === id)) return;
      const rivals = (st.strategy?.contain ?? []).filter((x) => ctx.exists(x)).map((x) => ctx.stateName(x));
      const names: Record<string, string> = { alliance: 'uma aliança', defensive_pact: 'um pacto defensivo', customs_union: 'a adesão à sua união aduaneira', sphere: `que entre em sua esfera de influência: proteção, mas sem alianças com os rivais de ${st.name}${rivals.length ? ` (${rivals.join(', ')})` : ''}`, non_aggression: 'um pacto de não agressão' };
      if (pick.action === 'buy_province') ctx.s.worldFlags[`buyoffer:${id}:${pick.params?.province}`] = ctx.turn;
      if (pick.action === 'buy_province') names.buy_province = `comprar ${ctx.provinceName(String(pick.params?.province))} por ${pick.params?.price}`;
      ctx.s.diplomacy.incoming.push({ id: ctx.uid('msg'), from: id, to: pick.to, action: pick.action, turn: ctx.turn, expiresTurn: ctx.turn + 3, text: `${st.name} propõe ${names[pick.action] ?? pick.action}.`, params: pick.params });
      ctx.out.interrupts.push(`Proposta de ${st.name}`);
      return;
    }
    executeAction(ctx, id, pick.to, pick.action, pick.params);
    if (pick.action === 'insult') ctx.out.interrupts.push(`${st.name} insulta ${ctx.stateName(pick.to)}`);
    return;
  }
  const unilateral = ['improve_relations', 'insult', 'subsidy', 'support_movement', 'mission'].includes(pick.action);
  if (unilateral) {
    executeAction(ctx, id, pick.to, pick.action, pick.params);
    return;
  }
  if (pick.action === 'buy_province') ctx.s.worldFlags[`buyoffer:${id}:${pick.params?.province}`] = ctx.turn;
  const acc = acceptance(ctx, id, pick.to, pick.action, pick.params);
  if (acc.S >= acc.T) executeAction(ctx, id, pick.to, pick.action, pick.params);
  else ctx.addRelation(id, pick.to, 1);
}

// ------------------------------------------------------------------ red lines (docs/03 § 6.5)
function redLines(ctx: Ctx, id: StateId): void {
  const amb = ctx.s.ambitions.ai[id];
  if (!amb?.redLines?.length) return;
  for (const [i, rl] of amb.redLines.entries()) {
    if (evaluate(rl.condition, ctx, { $THIS: id })) continue;
    const key = `redline:${id}:${i}`;
    const last = ctx.s.worldFlags[key] as number | undefined;
    if (last !== undefined && ctx.turn - last < 36) continue;
    ctx.s.worldFlags[key] = ctx.turn;
    for (const offender of rl.against ?? []) {
      if (!ctx.exists(offender) || ctx.atWarWith(id, offender)) continue;
      grantCb(ctx, id, offender, 'red_line', 24);
      ctx.addRelation(id, offender, -20);
      ctx.chronicle('news', [id, offender], `${ctx.stateName(id)} adverte ${ctx.stateName(offender)}: "${rl.description}".`, { redLine: rl.description }, 2);
      if (ctx.isPlayer(offender) && !ctx.s.meta.observer) {
        pushSystemEvent(ctx, offender, {
          id: 'system.ultimatum',
          kind: 'crisis',
          title: `Ultimato de ${ctx.stateName(id)}`,
          text: `O embaixador de ${ctx.stateName(id)} entrega uma nota seca: "${rl.description}". ${ctx.stateName(id)} considera ter motivo legítimo para guerra se nada mudar.`,
          image: 'palace',
          anchors: [id],
          choices: [
            { id: 'appease', label: 'Buscar conciliação', effects: [['state.prestige', -8], ['state.relations', id, 15]], default: true },
            { id: 'defy', label: 'Desafiar o ultimato', effects: [['state.prestige', 4], ['state.relations', id, -15]] },
          ],
        });
      }
    }
  }
}

