// Internal politics (docs/03 § 3): stability, legitimacy, unrest, movements, revolts, reforms, regimes.
import { religionStatus, statusMix } from './classes';
import { adminUnrest, regionsStabilityTerm, voicePressure } from './localgov';
import { programUnrest } from './relief';
import { ambitionStabilityTerm } from './ambitions';
import { ambitionsOf } from './ambitions';
import { noteDrift } from './review';
import { hegemonyFxOf, hegemonyParts } from './subgroups';
import { grudgeActions, grudgeFx, grudgeFxOf } from './grudge';
import { programRuralCalm } from './government';
import { colonialUnrestShift, extraterritorialityPenalty } from './colonial';
import { blocName, ideologicalPact, religiousPact } from './blocs';
import { renameForRegime } from './identity';
import type { Government, Ideology, LawId, Movement, ReformId, StateId } from '@mp/shared';
import { lawDef, lawFxOf, stateFx, lawFxParts, lawMax, lawMin, lawOptionName, levelOf, missingRequirement } from './lawbook';
import { sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { startCivilWar } from './war';
import { annexState } from './territory';
import { cultureName, reformName } from '../rules/effects';
import { GOVERNMENT_PT, IDEOLOGY_PT } from '../rules/describe';
import { parliamentStability, reformVote, represented } from './parliament';
import { PRESSES, groupPressure, lawLevelName, lawMoved, lawName, peasantPressure, setLaw } from './factions';
import { deliverEvent, instantiate } from './events';
import { povertyExcess, tensionShare } from './population';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const LIBERAL_REFORMS: ReformId[] = ['suffrage', 'press_freedom', 'association', 'constitution', 'religious_tolerance', 'serfdom_abolition'];

export function coherence(gov: Government, ideo: Ideology): number {
  const ok: Record<Government, Ideology[]> = {
    absolute_monarchy: ['reactionary', 'conservative', 'clerical'],
    constitutional_monarchy: ['conservative', 'liberal', 'clerical', 'nationalist'],
    parliamentary_monarchy: ['liberal', 'conservative', 'radical', 'nationalist'],
    republic: ['liberal', 'radical', 'socialist', 'nationalist'],
    dictatorship: ['nationalist', 'conservative', 'reactionary'],
    theocracy: ['clerical', 'reactionary'],
    confederation: ['liberal', 'conservative', 'radical', 'clerical'],
  };
  return ok[gov].includes(ideo) ? 1 : -1;
}

export function setGovernment(ctx: Ctx, id: StateId, gov: Government, reason: string): void {
  const st = ctx.s.states[id];
  if (!st || st.government === gov) return;
  const old = st.government;
  // spec 0.6.3: the regime deposed is remembered, so a counter-revolution can restore it
  st.flags.deposed_government = old;
  st.flags.deposed_ideology = st.rulingIdeology;
  st.flags.deposed_turn = ctx.turn;
  st.government = gov;
  ctx.s.stats.regimeChanges++;
  if (gov === 'republic' && !['liberal', 'radical', 'socialist', 'nationalist'].includes(st.rulingIdeology)) st.rulingIdeology = 'liberal';
  if (gov === 'absolute_monarchy' && !['reactionary', 'conservative', 'clerical'].includes(st.rulingIdeology)) st.rulingIdeology = 'conservative';
  if (gov === 'constitutional_monarchy' || gov === 'parliamentary_monarchy') st.reforms.constitution = Math.max(st.reforms.constitution ?? 0, gov === 'parliamentary_monarchy' ? 2 : 1);
  if (gov === 'republic') st.reforms.constitution = Math.max(st.reforms.constitution ?? 0, 2);
  const oldName = st.name;
  renameForRegime(ctx, id);
  ctx.chronicle('regime.change', [id], `${oldName}: o regime muda de ${GOVERNMENT_PT[old]} para ${GOVERNMENT_PT[gov]} (${reason}).`, { from: old, to: gov }, 3);
  if (ctx.isPlayer(id)) ctx.s.director.pendingTriggers.push({ kind: 'regime_change', turn: ctx.turn, detail: gov });
}

function avgUnrest(ctx: Ctx, id: StateId): number {
  let w = 0;
  let t = 0;
  for (const pid of ctx.provincesOf(id)) {
    const p = ctx.s.provinces[pid];
    w += p.population;
    t += p.population * p.unrest;
  }
  return w > 0 ? t / w : 0;
}

export function politicsMonthly(ctx: Ctx): void {
  const CB = ctx.bal.power.classes;
  const rng = ctx.rng('politics');
  const crisis = ctx.s.worldFlags.crisis_active !== undefined;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent') continue;
    const atWar = ctx.atWar(id);
    // unrest per province
    const accepted = new Set([st.primaryCulture, ...st.acceptedCultures]);
    // spec 0.6.0 blk-5: a religious pact calms religious unrest
    const relUnrest = religiousPact(ctx, id) ? 1 - ctx.bal.blocs.religiousUnrest : 1;
    const rail = ctx.railNet(id);
    const peasants = peasantPressure(ctx, id);
    // spec 0.17.0 leg-1: the laws' unrest (all, and the minorities')
    const lfx = stateFx(ctx, id);
    // spec 0.17.0 gov-1: an agrarian government calms the poor countryside
    const rural = programRuralCalm(ctx, id);
    // spec 0.17.0 ran-2: strikes in the towns, revolt in the fields
    const gfx = grudgeFx(ctx, id);
    for (const pid of ctx.provincesOf(id)) {
      const p = ctx.s.provinces[pid];
      // in units of 1/10000 the sum is exact, whatever the key order
      let foreign = 0;
      for (const c in p.cultures) if (!accepted.has(c)) foreign += Math.round(p.cultures[c] * 10000);
      foreign /= 10000;
      // spec 0.30.0 PRV-7/ADM-11: the tension of culture and religion follows the status the state gives each one
      const mix = statusMix(ctx, pid);
      let faith = 0;
      for (const r of Object.keys(p.religions).sort()) faith += p.religions[r] * CB.faith[religionStatus(ctx, id, r)];
      let target = mix.tension * Math.max(0.15, 1 - 0.23 * (st.reforms.regional_autonomy ?? 0)) + faith * Math.max(0, 25 * (1 - st.tolerance / 100) - 5 * (st.reforms.religious_tolerance ?? 0)) * relUnrest;
      // spec 0.30.0 ADM-6/ADM-11, PRV-10/11, ADM-13: the classes' force, the local government, the regional programs
      target += adminUnrest(ctx, pid) + programUnrest(ctx, pid);
      if (st.taxLevel === 'high' && st.highTaxMonths > ctx.bal.economy.highTaxUnrestMonths && p.development < 8) target += 10;
      target += st.warExhaustion * 0.15 + (crisis ? 6 * Math.min(1, p.industry / 3) : 0);
      if (p.controller !== p.owner) target += 15;
      if (st.reforms.serfdom_abolition === 0 && p.development < 7) target += 4;
      target += (lfx.unrest ?? 0) + foreign * (lfx.minorityUnrest ?? 0) - (p.development < 8 ? rural : 0) + (p.development < 7 ? gfx.ruralUnrest ?? 0 : 0) + (p.industry >= 2 || pid === st.capital ? gfx.urbanUnrest ?? 0 : 0);
      if (rail.has(pid)) target += ctx.bal.railways.unrest;
      if (peasants && p.development < 9) target += peasants;
      // spec 0.8.0 paz-1: a garrison and the Guarda Civil keep order
      target -= (p.barracks ?? 0) * ctx.bal.peaceWorks.barracksUnrest + (p.police ? ctx.bal.peaceWorks.policeUnrest : 0);
      // spec 0.9.0 pop-2: misery above the threshold; restricted emigration bottles it up
      target += povertyExcess(ctx, p) * ctx.bal.population.unrestPerPoverty;
      // spec 0.13.0 imi-4: past a share of immigrants, the old and the new people clash
      // spec 0.15.0 pur-3: the contracted weigh more
      const imm = tensionShare(ctx, p);
      if (imm > ctx.bal.population.policy.tensionFrom) target += (imm - ctx.bal.population.policy.tensionFrom) * ctx.bal.population.policy.tensionUnrest;
      if (st.reforms.emigration === 0 && (p.poverty ?? 0) > ctx.bal.population.emigrationPovertyFrom) target += ctx.bal.population.restrictedUnrest * Math.min(1, ((p.poverty ?? 0) - ctx.bal.population.emigrationPovertyFrom) / ctx.bal.population.emigrationPovertySpan);
      // spec 0.10.0 col-3/col-4: the regime and the extraction of a colonial holding
      if (st.colonialRule) target += colonialUnrestShift(ctx, id, pid);
      p.unrest = Math.round(clamp(p.unrest + (target - p.unrest) * 0.08 + rng.range(-0.5, 0.5), 0, 100) * 10) / 10;
    }
    // legitimacy (its parts: legitimacyBreakdown, spec 0.5.0 pol-3)
    const leg = legitimacyBreakdown(ctx, id);
    const legBefore = st.legitimacy;
    st.legitimacy = clamp(st.legitimacy + clamp((leg.target - st.legitimacy) * 0.05, -1, 1), 0, 100);
    if (ctx.isPlayer(id)) noteDrift(ctx, 'legitimacy', st.legitimacy - legBefore, leg.parts);
    // stability (INVARIANT: +2/month recovery when negative and at peace)
    let movementPressure = 0;
    for (const mid of st.movements) {
      const m = ctx.s.movements[mid];
      if (m && !m.dead) movementPressure = Math.max(movementPressure, m.strength * (0.3 + m.radicalism / 100) * 0.3);
    }
    const breakdown: Record<string, number> = {
      legitimidade: (st.legitimacy - 50) * 0.6,
      movimentos: -movementPressure,
      base: 15,
      exaustao: -st.warExhaustion * 0.5,
      // spec 0.30.0 ADM-12: the regions (their stability, weighed by people) replace the raw unrest; failed ambitions
      regioes: regionsStabilityTerm(ctx, id),
      ambicoes: ambitionStabilityTerm(ctx, id),
      impostos: st.taxLevel === 'high' ? -8 : st.taxLevel === 'low' ? 4 : 0,
      crise: crisis ? -12 : 0,
      guerra: atWar ? -5 : 0,
      divida: st.debt > st.income * 36 ? -6 : 0,
      parlamento: parliamentStability(ctx, id),
      neutralidade: st.politics && (st.reforms.foreign_policy ?? 1) === 0 ? ctx.bal.factions.neutralStability : 0,
      leis: st.politics ? lawFxOf(ctx, id, 'stability') : 0,
      'grupos em revolta': st.politics ? grudgeFxOf(ctx, id, 'stability') : 0,
      hegemonia: st.politics ? hegemonyFxOf(ctx, id, 'stability') : 0,
      pacto: religiousPact(ctx, id) ? ctx.bal.blocs.religiousStability : 0,
    };
    const target = Object.values(breakdown).reduce((a, b) => a + b, 0);
    let delta = clamp((target - st.stability) * 0.06, -3, 3);
    if (st.stability < 0 && !atWar) delta = Math.max(delta, ctx.bal.politics.stabilityRecovery);
    const stabBefore = st.stability;
    st.stability = Math.round(clamp(st.stability + delta, -100, 100) * 10) / 10;
    st.stabilityBreakdown = Object.fromEntries(Object.entries(breakdown).map(([k, v]) => [k, Math.round(v * 10) / 10]));
    if (ctx.isPlayer(id)) noteDrift(ctx, 'stability', st.stability - stabBefore, st.stabilityBreakdown);
    if (!atWar) st.warExhaustion = Math.max(0, st.warExhaustion - 1.5);
    // movements
    for (const mid of st.movements.slice()) {
      const m = ctx.s.movements[mid];
      if (!m) continue;
      if (m.dead) {
        movementRevival(ctx, id, m);
        continue;
      }
      movementMonthly(ctx, id, m, rng);
    }
  }
}

const COMPETENCE_PT = ['nula', 'baixa', 'baixa', 'mediana', 'alta', 'alta'];
/**
 * Where legitimacy is heading and why (spec 0.5.0 pol-3), like stabilityBreakdown: regime × ruling ideology, the
 * ruler's and the head of government's competence, a lost war, a regency, prestige. The parts sum to the target the
 * engine moves toward (1 point a month at most). `over` asks "what if": another ruling ideology or regime.
 */
export function legitimacyBreakdown(ctx: Ctx, id: StateId, over: { ideology?: Ideology; government?: Government; ruler?: string; regency?: boolean } = {}): { parts: Record<string, number>; target: number } {
  const st = ctx.s.states[id];
  const b = ctx.bal.internal;
  const gov = over.government ?? st.government;
  const ideo = over.ideology ?? st.rulingIdeology;
  const parts: Record<string, number> = { base: 50 };
  const coh = coherence(gov, ideo);
  parts[`${GOVERNMENT_PT[gov]} × governo ${IDEOLOGY_PT[ideo] ?? ideo}: ${coh > 0 ? 'coerente' : 'incoerente'}`] = coh * b.legitimacyCoherence;
  const ruler = ctx.s.characters[over.ruler ?? st.ruler];
  const comp = ruler && !ruler.died ? (ruler.competence.admin + ruler.competence.diplo) / 2 : 2;
  if (comp !== 3) parts[`${ruler && !ruler.died ? ruler.name : 'sem governante'}: competência ${COMPETENCE_PT[Math.round(comp)] ?? ''}`.trim()] = (comp - 3) * b.legitimacyRuler;
  const hog = st.headOfGovernment && st.headOfGovernment !== st.ruler ? ctx.s.characters[st.headOfGovernment] : undefined;
  if (hog && !hog.died) {
    const hc = (hog.competence.admin + hog.competence.diplo) / 2;
    if (hc !== 3) parts[`chefe de governo ${hog.name}: competência ${COMPETENCE_PT[Math.round(hc)] ?? ''}`] = (hc - 3) * b.legitimacyHog;
  }
  if (st.flags.lost_war !== undefined) parts['derrota recente'] = b.legitimacyDefeat;
  if (over.regency ?? Number(st.flags.regency_until ?? 0) > ctx.turn) parts['regência'] = b.legitimacyRegency;
  const pr = Math.min(10, st.prestige / 14);
  if (pr) parts[`prestígio ${Math.round(st.prestige)}`] = pr;
  // spec 0.6.0 blk-5: an ideological pact lends its members legitimacy
  const ip = ideologicalPact(ctx, id);
  if (ip) parts[`pacto ideológico (${blocName(ctx, ip)})`] = ctx.bal.blocs.ideologicalLegitimacy;
  // spec 0.9.0 pop-6
  if (st.poorRelief) parts['socorro aos pobres'] = ctx.bal.population.reliefLegitimacy;
  // spec 0.17.0 sub-2: a hegemonic clergy of the state religion lends legitimacy; of another, takes it
  for (const h of hegemonyParts(ctx, id)) if (h.key === 'legitimacy') parts[h.text] = h.value;
  // spec 0.10.0 col-1: foreigners above the country's law
  const ext = extraterritorialityPenalty(ctx, id);
  if (ext) parts['extraterritorialidade'] = -ext;
  // spec 0.17.0 leg-1: the laws in force (data)
  for (const x of lawFxParts(ctx, id, 'legitimacy')) parts[x.name] = x.value;
  // spec 0.17.0 ran-2: the clergy's sermons and interdict
  for (const x of grudgeActions(ctx, id)) if (x.fx.legitimacy) parts[x.name] = x.fx.legitimacy;
  // spec 0.16.0 est-1: the public esteem of the Crown (or of the president) — a part, so the target says it
  const esteem = st.court?.esteem;
  const cb = ctx.bal.court;
  if (esteem !== undefined && esteem >= cb.esteemHigh) parts['estima pública alta'] = cb.legitHigh;
  else if (esteem !== undefined && esteem <= cb.esteemLow) parts['estima pública baixa'] = -cb.legitLow;
  // spec 0.30.0 ADM-6: the voice of the unsatisfied who can vote weighs on legitimacy
  if (ctx.s.power) {
    const voice = voicePressure(ctx, id);
    if (voice > 0.005) parts['voz dos insatisfeitos'] = -ctx.bal.power.localgov.voiceLegitimacy * voice;
  }
  for (const k of Object.keys(parts)) parts[k] = Math.round(parts[k] * 10) / 10;
  return { parts, target: clamp(Object.values(parts).reduce((a, v) => a + v, 0), 0, 100) };
}

/** The rule of a revolt, from the engine's own constants (spec 0.5.0 pol-6): when it may rise and the monthly chance. */
export function revoltRule(ctx: Ctx, id: StateId, m: Movement) {
  const st = ctx.s.states[id];
  const b = ctx.bal.politics;
  const bi = ctx.bal.internal;
  const crisis = ctx.s.worldFlags.crisis_active !== undefined;
  const at = crisis ? b.revoltStrength - bi.crisisRevoltDrop : b.revoltStrength;
  const vol = ctx.s.settings.volatility / 100;
  const chance = b.revoltChancePerMonth * (0.5 + m.radicalism / 100) * (0.6 + 0.8 * vol) * (crisis ? bi.crisisRevoltFactor : 1);
  const unstable = st.stability < bi.revoltStability;
  return {
    /** above this strength with the country unstable */
    at,
    /** above this, in any case */
    always: b.revoltStrengthAbsolute,
    stabilityBelow: bi.revoltStability,
    stability: Math.round(st.stability),
    unstable,
    crisis,
    crisisFactor: bi.crisisRevoltFactor,
    /** chance per month once the condition holds */
    chance,
    cooldown: m.cooldown ?? 0,
    atWar: ctx.atWar(id),
    goalMet: goalMet(st, m),
    /** the condition holds now */
    can: !goalMet(st, m) && !ctx.atWar(id) && !(m.cooldown && m.cooldown > 0) && ((m.strength > at && unstable) || m.strength > b.revoltStrengthAbsolute),
  };
}

/**
 * The strength a movement tends to, with its named parts: the UI shows exactly the sum the engine uses
 * (docs/specs/0.4.2 § 4). Parts are rounded to one decimal; `target` is their clamped sum.
 */
export function movementTargetParts(ctx: Ctx, id: StateId, m: Movement): { parts: Record<string, number>; target: number; clamped: boolean } {
  const st = ctx.s.states[id];
  const parts: Record<string, number> = {};
  if (m.kind === 'reactionary') {
    const libReforms = LIBERAL_REFORMS.reduce((t, r) => t + (st.reforms[r] ?? 0), 0);
    parts['base'] = 10;
    parts['reformas liberais'] = 4 * libReforms;
    if (st.government === 'absolute_monarchy') parts['monarquia absoluta'] = -8;
    if (m.goal === 'restoration' && st.government === 'republic') parts['república'] = 15;
  } else Object.assign(parts, movementConditionParts(ctx, id, m));
  const press = groupPressure(ctx, id, m.kind);
  if (press) parts['grupos furiosos'] = press;
  if (represented(st, m.kind, m.goal)) parts['representado no gabinete'] = -ctx.bal.parliament.representation;
  const mods = (m.mods ?? []).filter((x) => x.until > ctx.turn).reduce((t, x) => t + x.value, 0);
  if (mods) parts['concessões e golpes recentes'] = mods;
  // spec 0.17.0 leg-1: the policing and welfare laws
  const lfx = stateFx(ctx, id);
  const laws = (lfx.movements ?? 0) + (m.kind === 'socialist' ? lfx.movementSocialist ?? 0 : 0);
  if (laws) parts['leis'] = laws;
  // spec 0.17.0 ran-2: a group in revolt feeds the movement
  const gr = grudgeFxOf(ctx, id, `movement_${m.kind}`);
  if (gr) parts['grupos em revolta'] = gr;
  // spec 0.6.0 blk-5: an ideological pact weighs on the movements against the regime it shares
  const ip = ideologicalPact(ctx, id);
  const against = m.kind === 'liberal' ? st.government !== 'republic' : m.kind === 'reactionary' ? st.government === 'republic' : false;
  if (ip && against) {
    const pos = Object.values(parts).reduce((a, v) => a + v, 0);
    if (pos > 0) parts[`pacto ideológico (${blocName(ctx, ip)})`] = -Math.round(pos * ctx.bal.blocs.ideologicalMovements * 10) / 10;
  }
  for (const k of Object.keys(parts)) parts[k] = Math.round(parts[k] * 10) / 10;
  const sum = Object.values(parts).reduce((a, b) => a + b, 0);
  const target = clamp(sum, 0, 95);
  return { parts, target, clamped: target !== sum };
}

const excessCache = new WeakMap<object, { turn: number; by: Map<StateId, number> }>();
/** the population-weighted poverty above the threshold (it moves once a year; cached per turn) */
function averageExcess(ctx: Ctx, id: StateId): number {
  let c = excessCache.get(ctx.s);
  if (!c || c.turn !== ctx.turn) excessCache.set(ctx.s, (c = { turn: ctx.turn, by: new Map() }));
  const hit = c.by.get(id);
  if (hit !== undefined) return hit;
  let pop = 0;
  let ex = 0;
  for (const pid of ctx.provincesOf(id)) {
    const pr = ctx.s.provinces[pid];
    pop += pr.population;
    ex += povertyExcess(ctx, pr) * pr.population;
  }
  const v = pop ? ex / pop : 0;
  c.by.set(id, v);
  return v;
}

/** The country's conditions behind a movement, decomposed into named parts that sum to what the engine uses
 *  (spec 0.5.0 pol-1: "condições do país" opens into regional concentration, literacy, era, autonomy…). */
export function movementConditionParts(ctx: Ctx, id: StateId, m: Movement): Record<string, number> {
  const st = ctx.s.states[id];
  const lit = ctx.avgLiteracy(id);
  const provs = ctx.provincesOf(id);
  const indAvg = provs.length ? ctx.industryTotal(id) / provs.length : 0;
  const libReforms = LIBERAL_REFORMS.reduce((t, r) => t + (st.reforms[r] ?? 0), 0);
  const year = ctx.date.year;
  const litPt = `alfabetização ${Math.round(lit * 100)}%`;
  const p: Record<string, number> = {};
  switch (m.kind) {
    case 'liberal': {
      p['base'] = 12;
      p[litPt] = 55 * lit;
      if (indAvg) p['indústria'] = 6 * indAvg;
      if (libReforms) p['reformas liberais'] = -3.5 * libReforms;
      if (st.government === 'absolute_monarchy') p['monarquia absoluta'] = 10;
      if (m.goal === 'republic') p[st.government === 'republic' ? 'já é república' : 'quer a república'] = st.government === 'republic' ? -40 : 5;
      return p;
    }
    case 'nationalist':
    case 'separatist': {
      if (!m.culture) {
        p['base'] = 15;
        p[litPt] = 20 * lit;
        return p;
      }
      if (m.culture === st.primaryCulture) {
        // unification nationalism inside a nation-state (e.g. German nationalists in Baden); the state that
        // champions the national cause (Prussia, Piedmont pursuing unification) channels it instead of facing it
        const champion = ctx.content.nations.some((n) => n.formable && n.formableBy.includes(id) && n.cultures.includes(m.culture!)) && (ambitionsOf(ctx, id).some((a) => a.field === 'territorial' && a.area.scale === 'nation') || ctx.isPlayer(id));
        p['base'] = 18;
        p[litPt] = 50 * lit;
        if (st.formedNation) p['nação já formada'] = -25;
        if (champion) p['o Estado encampa a causa'] = -30;
        return p;
      }
      const b = ctx.bal.internal;
      const cname = cultureName(ctx, m.culture);
      const accepted = st.acceptedCultures.includes(m.culture);
      // regional concentration matters more than the share of the whole empire (Greeks in the Morea, Serbs in Belgrade)
      let pop = 0;
      let cpop = 0;
      let rpop = 0;
      let rcpop = 0;
      for (const pid of provs) {
        const pr = ctx.s.provinces[pid];
        const sh = pr.cultures[m.culture] ?? 0;
        pop += pr.population;
        cpop += pr.population * sh;
        if (sh < 0.3) continue;
        rpop += pr.population;
        rcpop += pr.population * sh;
      }
      const share = pop ? cpop / pop : 0;
      const conc = rpop ? rcpop / rpop : 0;
      const era = Math.min(12, Math.max(0, (year - 1840) / 5));
      if (conc * 55 * (0.4 + lit) + era >= share * 150 * (0.5 + lit)) {
        p['concentração regional'] = conc * 55 * 0.4;
        p[litPt] = conc * 55 * lit;
        if (era) p['era do nacionalismo'] = era;
      } else {
        p['peso no país'] = share * 150 * 0.5;
        p[litPt] = share * 150 * lit;
      }
      if (!accepted) p[`${cname}: cultura não aceita`] = 10;
      const aut = st.reforms.regional_autonomy ?? 0;
      if (aut) p[`autonomia regional: ${AUTONOMY_LEVELS_PT[aut] ?? aut}`] = -b.autonomyRelief * aut;
      const sum = Object.values(p).reduce((t, v) => t + v, 0);
      if (sum > 90) p['teto'] = 90 - sum;
      // a recognized minority loses most of its grievance (pol-1)
      if (accepted) p[`${cname}: cultura reconhecida`] = -b.acceptedRelief;
      return p;
    }
    case 'socialist':
      if (year < 1845) {
        p['base'] = 2;
        return p;
      }
      p['base'] = 4;
      if (indAvg) p['indústria'] = 9 * indAvg;
      p[litPt] = 25 * lit;
      if (st.reforms.labor_laws) p['leis trabalhistas'] = -9 * (st.reforms.labor_laws ?? 0);
      if (year > 1880) p['era industrial'] = 8;
      {
        // spec 0.9.0 pop-2: the poor, weighted by population
        const v = averageExcess(ctx, id) * ctx.bal.population.socialistPerPoverty;
        if (v >= 0.5) p['pobreza'] = Math.round(v * 10) / 10;
      }
      return p;
    case 'reactionary':
      p['base'] = 10;
      if (libReforms) p['reformas liberais'] = 4 * libReforms;
      if (st.government === 'absolute_monarchy') p['monarquia absoluta'] = -8;
      if (m.goal === 'restoration' && st.government === 'republic') p['república'] = 15;
      return p;
    case 'clerical':
      p['base'] = 12;
      p['intolerância'] = (100 - st.tolerance) * 0.05;
      if (st.stateReligion !== ctx.s.provinces[st.capital]?.religion) p['religião de Estado estrangeira'] = 25;
      if (st.flags.kulturkampf !== undefined) p['Kulturkampf'] = 25;
      return p;
    case 'pan_national':
      p['base'] = 12;
      p[litPt] = 25 * lit;
      return p;
  }
  return p;
}
const AUTONOMY_LEVELS_PT = ['centralizado', 'conselhos provinciais', 'autonomia', 'federação'];

/** A dispersed movement comes back, weak, when its causes are strong again after a long quiet (docs/specs/0.4.2 § 4). */
function movementRevival(ctx: Ctx, id: StateId, m: Movement): void {
  const b = ctx.bal.politics;
  if (m.dissolvedAt === undefined || ctx.turn - m.dissolvedAt < b.movementReviveAfter) return;
  if (movementTargetParts(ctx, id, m).target < b.movementReviveTarget) return;
  // a movement in power has nothing to come back for until its goal stops holding (spec 0.5.0 bug-1)
  if (goalMet(ctx.s.states[id], m)) return;
  m.dead = false;
  m.dissolvedAt = undefined;
  m.lowMonths = 0;
  m.strength = b.movementDissolveBelow;
  ctx.chronicle('revolt', [id], `${m.name}: o movimento ressurge em ${ctx.s.states[id].name}.`, { movement: m.id }, 2);
  if (ctx.isPlayer(id)) ctx.ticker(`${m.name}: o movimento ressurge.`, undefined, 2);
}

function movementMonthly(ctx: Ctx, id: StateId, m: Movement, rng: ReturnType<Ctx['rng']>): void {
  const st = ctx.s.states[id];
  const b = ctx.bal.politics;
  // saves from before spec 0.5.0 bug-1: a movement that already won its revolution and holds power still lingers
  // underground; it leaves it now
  if (m.goal !== 'independence' && m.goal !== 'unification' && goalMet(st, m) && ctx.s.chronicle.some((e) => e.kind === 'revolt' && e.data.movement === m.id && e.text.startsWith('Revolução vitoriosa'))) {
    dissolveMovement(ctx, m, `${m.name} deixam a clandestinidade: estão no poder em ${st.name}.`);
    return;
  }
  // a movement whose party sits in the cabinet is channelled into politics (docs/03 § 3.6)
  if (m.mods?.length) m.mods = m.mods.filter((x) => x.until > ctx.turn);
  const target = movementTargetParts(ctx, id, m).target;
  const inCrisis = ctx.s.worldFlags.crisis_active !== undefined;
  const crisis = inCrisis && (m.kind === 'socialist' || m.kind === 'liberal' || m.kind === 'nationalist') ? 0.5 : 0;
  m.strength = clamp(m.strength + (target - m.strength) * 0.025 + rng.range(-b.movementDrift, b.movementDrift) + crisis, 0, 100);
  const radTarget = clamp(m.strength * 0.45 + (inCrisis ? 18 : 0) + (st.stability < 0 ? 15 : 0) + (st.government === 'absolute_monarchy' && m.kind !== 'reactionary' ? 8 : 0) - 4 * (st.reforms.press_freedom ?? 0), 0, 100);
  m.radicalism = clamp(m.radicalism + (radTarget - m.radicalism) * 0.04, 0, 100);
  m.strength = Math.round(m.strength * 10) / 10;
  m.radicalism = Math.round(m.radicalism * 10) / 10;
  // too weak for long enough, it disperses (a movement can be beaten, not only contained)
  m.lowMonths = m.strength < b.movementDissolveBelow ? (m.lowMonths ?? 0) + 1 : 0;
  if (m.lowMonths >= b.movementDissolveMonths) {
    dissolveMovement(ctx, m, `${m.name}: o movimento se dispersa em ${st.name}.`);
    return;
  }
  if (m.cooldown && m.cooldown > 0) {
    m.cooldown--;
    return;
  }
  // a movement whose goal the regime already meets has nothing to rise for (no restoration of a monarchy that rules)
  // the rule shown on the card (pol-6) is this one
  const rule = revoltRule(ctx, id, m);
  if (!rule.can) return;
  if (!rng.chance(rule.chance)) return;
  // a parliamentary/constitutional regime may concede peacefully to reformist movements
  const parliamentary = ['constitutional_monarchy', 'parliamentary_monarchy', 'republic', 'confederation'].includes(st.government);
  if (m.goal === 'reform' && parliamentary && rng.chance(ctx.bal.internal.concedeChance)) {
    // the player decides: yield the law, or resist and face the rising (spec 0.5.0 pol-5)
    if (ctx.isPlayer(id) && !ctx.s.meta.autopilot && pickReformFor(m, st.reforms)) {
      concessionEvent(ctx, id, m);
      return;
    }
    concede(ctx, id, m);
    return;
  }
  startCivilWar(ctx, id, m.id);
}

/** "Ceder ou resistir" (spec 0.5.0 pol-5): the player's movement forces the question; the law moves only by choice. */
export function concessionEvent(ctx: Ctx, id: StateId, m: Movement): void {
  const st = ctx.s.states[id];
  const r = pickReformFor(m, st.reforms)!;
  const cur = st.reforms[r] ?? 0;
  const expires = 3;
  // the movement waits for the answer
  m.cooldown = Math.max(m.cooldown ?? 0, expires + 1);
  const ev = instantiate(
    ctx,
    {
      id: 'system.concession',
      kind: 'crisis',
      title: `${m.name} exigem: ${reformName(r).toLowerCase()}`,
      text: `${m.name} (força ${Math.round(m.strength)}, radicalismo ${Math.round(m.radicalism)}) enchem as ruas. Ceder abre a lei um nível e acalma o movimento por ${ctx.bal.internal.concedeCooldown} meses; resistir é aceitar a revolta.`,
      image: 'street',
      anchors: [m.id, r],
      expiresInTurns: expires,
      choices: [
        { id: 'concede', label: `Ceder: ${lawName(r).toLowerCase()} → ${lawLevelName(r, cur + 1)}`, effects: [] },
        { id: 'resist', label: 'Resistir', effects: [], default: true },
      ],
    } as never,
    id,
    'system',
  );
  ev.choices[0].tooltipEffects = `lei: ${lawName(r).toLowerCase()} sobe para ${lawLevelName(r, cur + 1)} · ${m.name.toLowerCase()}: força −30, radicalismo −20 · estabilidade +5 · trégua de ${ctx.bal.internal.concedeCooldown} meses · os grupos reagem à lei`;
  ev.choices[1].tooltipEffects = `${m.name.toLowerCase()} se levantam: guerra civil · nenhuma lei muda`;
  deliverEvent(ctx, ev);
}

/** The answer to "Ceder ou resistir". */
export function resolveConcession(ctx: Ctx, id: StateId, mid: string, choice: string): void {
  const m = ctx.s.movements[mid];
  if (!m || m.dead || m.state !== id) return;
  m.cooldown = 0;
  if (choice === 'concede') concede(ctx, id, m);
  else if (!ctx.atWar(id)) startCivilWar(ctx, id, m.id);
}

/** The movement's goal is already the state of things. */
export function goalMet(st: { government: string; reforms: Partial<Record<ReformId, number>>; acceptedCultures: string[] }, m: Movement): boolean {
  switch (m.goal) {
    case 'restoration':
      return st.government === 'absolute_monarchy';
    case 'republic':
      return st.government === 'republic';
    case 'reform':
      return (st.reforms.constitution ?? 0) >= 2 && (st.reforms.press_freedom ?? 0) >= 2 && (st.reforms.suffrage ?? 0) >= 2;
    case 'autonomy':
      return (st.reforms.regional_autonomy ?? 0) >= 2 || (!!m.culture && st.acceptedCultures.includes(m.culture));
    default:
      return false;
  }
}

/** After a civil war the whole country is spent: no movement rises again for a while (docs/03 § 3.4). */
export function civilWarAftermath(ctx: Ctx, stateId: StateId): void {
  const st = ctx.s.states[stateId];
  if (!st) return;
  for (const mid of st.movements) {
    const om = ctx.s.movements[mid];
    if (om && !om.dead) om.cooldown = Math.max(om.cooldown ?? 0, ctx.bal.politics.aftermathMonths);
  }
}

/** Peaceful concession: reforms granted, movement deflated. */
export function concede(ctx: Ctx, id: StateId, m: Movement): void {
  const st = ctx.s.states[id];
  const r = pickReformFor(m, st.reforms);
  // through the law system (spec 0.5.0 pol-5): groups react, demands and promises settle, the regime may change
  if (r) setLaw(ctx, id, r, (st.reforms[r] ?? 0) + 1, `concessão a ${m.name.toLowerCase()}`);
  m.strength = Math.max(0, m.strength - 30);
  m.radicalism = Math.max(0, m.radicalism - 20);
  m.cooldown = ctx.bal.internal.concedeCooldown;
  st.stability = clamp(st.stability + 5, -100, 100);
  ctx.chronicle('reform', [id], `Sob pressão de ${m.name.toLowerCase()}, ${st.name} concede: ${r ? reformName(r).toLowerCase() : 'reformas'}.`, { movement: m.id, reform: r }, 2);
  if (ctx.isPlayer(id)) ctx.ticker(`Concessão a ${m.name.toLowerCase()}: ${r ? reformName(r).toLowerCase() : 'reformas'}.`, { kind: 'state', id }, 2);
}

function pickReformFor(m: Movement, reforms: Record<ReformId, number>): ReformId | undefined {
  const order: ReformId[] =
    m.kind === 'socialist' ? ['labor_laws', 'suffrage', 'association'] : m.kind === 'nationalist' || m.kind === 'separatist' ? ['regional_autonomy', 'press_freedom'] : m.kind === 'clerical' ? ['religious_tolerance'] : ['constitution', 'press_freedom', 'suffrage', 'association'];
  return order.find((r) => (reforms[r] ?? 0) < 3);
}

/** A victorious revolution pushes a law up to `steps` levels, never down, within its range and its requirements;
 *  through setLaw, so the groups, the grudges and the demands react (lawMoved). */
function revolutionPush(ctx: Ctx, id: StateId, law: ReformId, steps: number): void {
  let to = levelOf(ctx, id, law);
  for (let k = 0; k < steps && to < lawMax(law) && !missingRequirement(ctx, id, law, to + 1); k++) to++;
  setLaw(ctx, id, law, to, 'revolução');
}

/** Outcome of a victorious revolution (docs/03 § 3.4). Called by war when the movement wins. */
export function revolutionSucceeds(ctx: Ctx, stateId: StateId, m: Movement, independenceState?: StateId): void {
  const st = ctx.s.states[stateId];
  ctx.s.stats.revolutions++;
  const y = String(ctx.date.year);
  const list = (ctx.s.stats.revolutionsByYear[y] ??= []);
  if (!list.includes(stateId)) list.push(stateId);
  // a separatist victory creates a new state; the old one keeps its regime
  switch (independenceState ? 'independence' : m.goal) {
    case 'republic':
      setGovernment(ctx, stateId, 'republic', 'revolução');
      st.rulingIdeology = m.kind === 'socialist' ? 'socialist' : 'radical';
      break;
    case 'reform':
      if (st.government === 'absolute_monarchy') setGovernment(ctx, stateId, 'constitutional_monarchy', 'revolução');
      st.rulingIdeology = m.kind === 'socialist' ? 'socialist' : 'liberal';
      for (const r of ['constitution', 'press_freedom', 'suffrage'] as ReformId[]) revolutionPush(ctx, stateId, r, 1);
      break;
    case 'restoration':
      setGovernment(ctx, stateId, 'absolute_monarchy', 'restauração');
      st.rulingIdeology = 'reactionary';
      break;
    case 'autonomy':
      revolutionPush(ctx, stateId, 'regional_autonomy', 2);
      if (m.culture && !st.acceptedCultures.includes(m.culture)) st.acceptedCultures.push(m.culture);
      break;
    case 'unification': {
      // a victorious national revolution in a fragment of a divided nation hands it to the national champion
      if (st.tier === 'minor' && !independenceState && !ctx.isPlayer(stateId)) {
        const champ = ctx.content.nations
          .filter((n) => n.formable && n.cultures.includes(st.primaryCulture) && !n.formableBy.includes(stateId))
          .flatMap((n) => n.formableBy)
          .find((c) => ctx.exists(c) && !ctx.atWar(c) && !ctx.isPlayer(c) && (ctx.neighbors(c).includes(stateId) || ctx.reachable(c, stateId)) && ctx.s.states[c].primaryCulture && ctx.relation(c, stateId) > -20);
        if (champ) {
          const name = st.name;
          ctx.chronicle('nation.formed', [champ, stateId], `Os revolucionários de ${name} proclamam a união com ${ctx.stateName(champ)}.`, { by: champ, joined: stateId }, 3);
          annexState(ctx, stateId, champ);
          ctx.s.stats.unifications++;
          m.dead = true;
          return;
        }
      }
      // the national-liberal revolutions of 1848: constitution and a push toward national union
      if (st.government === 'absolute_monarchy') setGovernment(ctx, stateId, 'constitutional_monarchy', 'revolução nacional');
      st.rulingIdeology = 'nationalist';
      revolutionPush(ctx, stateId, 'constitution', 1);
      revolutionPush(ctx, stateId, 'press_freedom', 1);
      break;
    }
    default:
      break;
  }
  civilWarAftermath(ctx, stateId);
  m.strength = 10;
  m.radicalism = 20;
  m.cooldown = ctx.bal.politics.movementCooldownMonths;
  if (independenceState || m.goal === 'independence' || m.goal === 'unification') m.dead = true;
  else if (m.goal === 'republic' || m.goal === 'reform' || m.goal === 'restoration' || m.goal === 'autonomy') {
    // the goal is met: the movement leaves the underground and its base groups are in power (spec 0.5.0 bug-1); it
    // comes back only through the revival rule, if its causes push it again and the goal stops holding
    dissolveMovement(ctx, m, `${m.name} deixam a clandestinidade: estão no poder em ${st.name}.`);
    const b = ctx.bal.politics;
    const P = st.politics;
    if (P) for (const g of P.groups) if (PRESSES[g.type] === m.kind) (P.mods ??= []).push({ group: g.id, value: b.victoryMood, until: ctx.turn + b.victoryMoodMonths, why: `no poder com a vitória dos ${m.name.toLowerCase()}` });
  }
  // contagion (INVARIANT docs/03 § 3.3)
  const vol = ctx.s.settings.volatility / 100;
  const bonus = (ctx.bal.politics.contagion * (2 + 2 * vol)) / 3; // +10..+20 by volatility (docs/06 § 4)
  for (const n of ctx.neighbors(stateId)) {
    const ns = ctx.s.states[n];
    if (!ns) continue;
    for (const mid of ns.movements) {
      const om = ctx.s.movements[mid];
      if (om && !om.dead && om.kind === m.kind) om.strength = clamp(om.strength + bonus, 0, 100);
    }
  }
  ctx.chronicle('revolt', [stateId, ...ctx.neighbors(stateId)], `Revolução vitoriosa em ${st.name}: ${m.name.toLowerCase()} impõem sua vontade${independenceState ? ` e ${ctx.stateName(independenceState)} se torna independente` : ''}. A notícia corre as fronteiras.`, { movement: m.id }, 3);
}

/** A movement disperses now (too weak for long, its goal met, or the Editor): out of the Movements tab, back only
 * through the revival rule. */
export function dissolveMovement(ctx: Ctx, m: Movement, text: string): void {
  m.dead = true;
  m.dissolvedAt = ctx.turn;
  m.lowMonths = 0;
  m.mods = [];
  ctx.chronicle('revolt', [m.state], text, { movement: m.id }, 2);
  if (ctx.isPlayer(m.state)) ctx.ticker(text, undefined, 2);
}

/** Revolt crushed. */
export function revolutionFails(ctx: Ctx, stateId: StateId, m: Movement): void {
  civilWarAftermath(ctx, stateId);
  m.strength = Math.max(0, m.strength - 40);
  m.radicalism = Math.max(0, m.radicalism - 20);
  m.cooldown = ctx.bal.politics.movementCooldownMonths;
  ctx.chronicle('revolt', [stateId], `A revolta de ${m.name.toLowerCase()} é esmagada em ${ctx.stateName(stateId)}.`, { movement: m.id }, 2);
}

/** Reform proposal: absolute regimes decide; parliamentary ones vote (docs/03 § 3.1). */
/** A reform bill goes to the chamber (or the king's desk) once a year: months left before it can be proposed again. */
export const REFORM_COOLDOWN = 12;
export function reformCooldown(ctx: Ctx, id: StateId, reform: ReformId): number {
  const last = ctx.s.states[id]?.flags[`reform_cd:${reform}`] as number | undefined;
  return last === undefined ? 0 : Math.max(0, REFORM_COOLDOWN - (ctx.turn - last));
}
export const REPRESS_COOLDOWN = 6;
export function repressCooldown(ctx: Ctx, mid: string): number {
  const m = ctx.s.movements[mid];
  const last = m ? (ctx.s.states[m.state]?.flags[`repress_cd:${mid}`] as number | undefined) : undefined;
  return last === undefined ? 0 : Math.max(0, REPRESS_COOLDOWN - (ctx.turn - last));
}

export function proposeReform(ctx: Ctx, id: StateId, reform: ReformId, dir: 1 | -1): { passed: boolean; chance: number; wait?: number } {
  const st = ctx.s.states[id];
  const cur = st.reforms[reform] ?? 0;
  if ((dir > 0 && cur >= 3) || (dir < 0 && cur <= 0)) return { passed: false, chance: 0 };
  const wait = reformCooldown(ctx, id, reform);
  if (wait > 0) return { passed: false, chance: 0, wait };
  st.flags[`reform_cd:${reform}`] = ctx.turn;
  const chance = reformChance(ctx, id, reform, dir);
  const rng = ctx.rng(`reform/${id}/${reform}`);
  const passed = rng.chance(chance);
  if (passed) applyReformChange(ctx, id, reform, dir);
  else if (ctx.isPlayer(id)) {
    ctx.ticker(`A proposta de ${reformName(reform).toLowerCase()} foi rejeitada.`, undefined, 2, false);
    st.stability = clamp(st.stability - 2, -100, 100);
  }
  return { passed, chance };
}

/** A reform moves one level (passed, decreed, granted): movements react, the regime may change, the chronicle records it. */
export function applyReformChange(ctx: Ctx, id: StateId, reform: Exclude<LawId, 'tariff'>, dir: 1 | -1, how?: string): void {
  const st = ctx.s.states[id];
  const cur = levelOf(ctx, id, reform);
  if ((dir > 0 && cur >= lawMax(reform)) || (dir < 0 && cur <= lawMin(reform))) return;
  {
    (st.reforms as Record<string, number>)[reform] = cur + dir;
    const liberalDir = dir > 0;
    for (const mid of st.movements) {
      const m = ctx.s.movements[mid];
      if (!m || m.dead) continue;
      if (m.kind === 'liberal' || (m.kind === 'socialist' && reform === 'labor_laws') || ((m.kind === 'nationalist' || m.kind === 'separatist') && reform === 'regional_autonomy'))
        m.strength = clamp(m.strength + (liberalDir ? -8 : 8), 0, 100);
      if (m.kind === 'reactionary' || (m.kind === 'clerical' && reform === 'religious_tolerance')) m.strength = clamp(m.strength + (liberalDir ? 5 : -5), 0, 100);
    }
    // the constitution reform is also the road between monarchies (the Statuto of 1848 was a granted charter)
    if (reform === 'constitution' || reform === 'suffrage') {
      const lvl = st.reforms.constitution ?? 0;
      if (reform === 'constitution' && dir > 0 && lvl >= 1 && st.government === 'absolute_monarchy') setGovernment(ctx, id, 'constitutional_monarchy', 'carta constitucional');
      else if (dir > 0 && lvl >= 3 && (st.reforms.suffrage ?? 0) >= 2 && st.government === 'constitutional_monarchy') setGovernment(ctx, id, 'parliamentary_monarchy', 'governo parlamentar');
      else if (reform === 'constitution' && dir < 0 && lvl === 0 && (st.government === 'constitutional_monarchy' || st.government === 'parliamentary_monarchy')) setGovernment(ctx, id, 'absolute_monarchy', 'constituição revogada');
    }
    const fits = ['liberal', 'radical', 'socialist'].includes(st.rulingIdeology) === liberalDir;
    st.legitimacy = clamp(st.legitimacy + (fits ? 3 : -3), 0, 100);
    st.stability = clamp(st.stability + (fits ? 2 : -4), -100, 100);
    const now = cur + dir;
    ctx.chronicle('reform', [id], `${st.name}: ${lawDef(reform).name.toLowerCase()} → ${lawOptionName(reform, now)}${how ? ` (${how})` : ''}.`, { reform, level: now }, ctx.isPlayer(id) ? 2 : 1);
  }
  lawMoved(ctx, id, reform, cur, cur + dir);
}

export function reformChance(ctx: Ctx, id: StateId, reform: ReformId, dir: 1 | -1): number {
  const st = ctx.s.states[id];
  if (['absolute_monarchy', 'dictatorship', 'theocracy'].includes(st.government)) return 0.95;
  // with an elected chamber, the votes decide (docs/03 § 3.6)
  const vote = reformVote(ctx, id, reform, dir);
  if (vote) return vote.chance;
  let lib = 0;
  let reac = 0;
  for (const mid of st.movements) {
    const m = ctx.s.movements[mid];
    if (!m || m.dead) continue;
    if (m.kind === 'liberal' || m.kind === 'socialist') lib = Math.max(lib, m.strength);
    if (m.kind === 'reactionary' || m.kind === 'clerical') reac = Math.max(reac, m.strength);
  }
  const ideo = ['liberal', 'radical', 'socialist'].includes(st.rulingIdeology) ? 0.15 : st.rulingIdeology === 'conservative' ? -0.05 : -0.15;
  const p = ctx.bal.politics.reformVote + (dir > 0 ? 1 : -1) * ((lib - reac) / 200 + ideo) + st.stability / 400 - 0.08 * (st.reforms[reform] ?? 0) * (dir > 0 ? 1 : 0);
  return clamp(p, 0.05, 0.95);
}

/** Repression (player or AI): costs stability/legitimacy, may backfire. */
export function repressMovement(ctx: Ctx, mid: string): boolean {
  const m = ctx.s.movements[mid];
  if (!m || m.dead || repressCooldown(ctx, mid) > 0) return false;
  const st = ctx.s.states[m.state];
  st.flags[`repress_cd:${mid}`] = ctx.turn;
  const rng = ctx.rng(`repress/${mid}`);
  // spec 0.8.0 paz-1: where the Guarda Civil holds most of the movement's support, repression costs less and works more
  const pw = ctx.bal.peaceWorks;
  const sp = m.supportProvinces.filter((p) => ctx.s.provinces[p]?.owner === m.state);
  const policed = sp.length > 0 && sp.filter((p) => ctx.s.provinces[p].police).length / sp.length >= pw.policeShare;
  st.stability = clamp(st.stability - 5, -100, 100);
  st.legitimacy = clamp(st.legitimacy - 3 * (policed ? pw.policeRepressLegitimacy : 1), 0, 100);
  // spec 0.17.0 ran-2: an army that refuses to repress
  if (grudgeFxOf(ctx, m.state, 'noRepression') > 0) {
    m.radicalism = clamp(m.radicalism + 20, 0, 100);
    ctx.chronicle('revolt', [m.state], `Em ${st.name}, as tropas se recusam a reprimir ${m.name.toLowerCase()}.`, { movement: mid }, 1);
    return false;
  }
  if (rng.chance(0.65 - m.radicalism / 300 + (policed ? pw.policeRepressChance : 0) + (0.5 * lawFxOf(ctx, m.state, 'repression')) / 100)) {
    m.strength = clamp(m.strength - 15, 0, 100);
    m.radicalism = clamp(m.radicalism + 10, 0, 100);
    (m.mods ??= []).push({ value: ctx.bal.politics.repressTargetShift, until: ctx.turn + ctx.bal.politics.repressTargetMonths, why: 'repressão' });
    if (ctx.isPlayer(m.state)) ctx.ticker(`A repressão contra ${m.name.toLowerCase()} surte efeito.`, undefined, 1);
    return true;
  }
  m.radicalism = clamp(m.radicalism + 20, 0, 100);
  m.strength = clamp(m.strength + 5, 0, 100);
  ctx.chronicle('revolt', [m.state], `A repressão contra ${m.name.toLowerCase()} em ${st.name} sai pela culatra.`, { movement: mid }, 1);
  return false;
}

void sortedIds;

/** spec 0.6.3: a regime deposed in the last twenty years (by a coup or a revolution) that a peace could restore */
export function deposedRegime(ctx: Ctx, id: StateId): { government: Government; ideology?: string; years: number } | null {
  const st = ctx.s.states[id];
  const turn = st?.flags.deposed_turn;
  if (!st || typeof turn !== 'number' || ctx.turn - turn > 240) return null;
  const gov = st.flags.deposed_government as Government | undefined;
  const coup = !!st.politics?.coup && st.politics.coup.until > ctx.turn;
  if ((!gov || gov === st.government) && !coup) return null;
  return { government: gov ?? st.government, ideology: st.flags.deposed_ideology as string | undefined, years: Math.max(0, Math.floor((ctx.turn - turn) / 12)) };
}

/** the peace restores the deposed regime: its form of government and ruling line come back, the plotters lose power */
export function restoreRegime(ctx: Ctx, id: StateId, by: StateId): string | null {
  const st = ctx.s.states[id];
  const d = deposedRegime(ctx, id);
  if (!st || !d) return null;
  const turn = st.flags.deposed_turn;
  if (d.government !== st.government) setGovernment(ctx, id, d.government, `restaurado pela paz com ${ctx.stateName(by)}`);
  if (d.ideology) st.rulingIdeology = d.ideology as never;
  if (st.politics) st.politics.coup = undefined;
  delete st.flags.deposed_government;
  delete st.flags.deposed_ideology;
  delete st.flags.deposed_turn;
  st.stability = Math.max(-100, st.stability - 10);
  ctx.chronicle('regime.change', [id, by], `A paz com ${ctx.stateName(by)} restaura em ${st.name} o governo deposto${typeof turn === 'number' ? ` há ${d.years} ano(s)` : ''}.`, { restore: true }, 3);
  return `restauração do governo de ${st.name}`;
}
