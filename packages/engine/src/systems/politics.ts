// Internal politics (docs/03 § 3): stability, legitimacy, unrest, movements, revolts, reforms, regimes.
import { renameForRegime } from './identity';
import type { Government, Ideology, Movement, ReformId, StateId } from '@mp/shared';
import { sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { startCivilWar } from './war';
import { annexState } from './territory';
import { reformName } from '../rules/effects';
import { GOVERNMENT_PT } from '../rules/describe';
import { parliamentStability, reformVote, represented } from './parliament';
import { groupPressure, lawMoved, peasantPressure } from './factions';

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
  const rng = ctx.rng('politics');
  const crisis = ctx.s.worldFlags.crisis_active !== undefined;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent') continue;
    const atWar = ctx.atWar(id);
    // unrest per province
    const accepted = new Set([st.primaryCulture, ...st.acceptedCultures]);
    const rail = ctx.railNet(id);
    const peasants = peasantPressure(ctx, id);
    for (const pid of ctx.provincesOf(id)) {
      const p = ctx.s.provinces[pid];
      let foreign = 0;
      for (const [c, sh] of Object.entries(p.cultures)) if (!accepted.has(c)) foreign += sh;
      const otherRel = 1 - (p.religions[st.stateReligion] ?? 0);
      let target = foreign * Math.max(5, 35 - 8 * (st.reforms.regional_autonomy ?? 0)) + otherRel * Math.max(0, 25 * (1 - st.tolerance / 100) - 5 * (st.reforms.religious_tolerance ?? 0));
      if (st.taxLevel === 'high' && st.highTaxMonths > ctx.bal.economy.highTaxUnrestMonths && p.development < 8) target += 10;
      target += st.warExhaustion * 0.15 + (crisis ? 6 * Math.min(1, p.industry / 3) : 0);
      if (p.controller !== p.owner) target += 15;
      if (st.reforms.serfdom_abolition === 0 && p.development < 7) target += 4;
      if (rail.has(pid)) target += ctx.bal.railways.unrest;
      if (peasants && p.development < 9) target += peasants;
      p.unrest = Math.round(clamp(p.unrest + (target - p.unrest) * 0.08 + rng.range(-0.5, 0.5), 0, 100) * 10) / 10;
    }
    // legitimacy
    const ruler = ctx.s.characters[st.ruler];
    const comp = ruler && !ruler.died ? (ruler.competence.admin + ruler.competence.diplo) / 2 : 2;
    const legTarget = clamp(50 + coherence(st.government, st.rulingIdeology) * 20 + (comp - 3) * 4 + (st.flags.lost_war !== undefined ? -10 : 0) + Math.min(10, st.prestige / 14), 0, 100);
    st.legitimacy = clamp(st.legitimacy + clamp((legTarget - st.legitimacy) * 0.05, -1, 1), 0, 100);
    // stability (INVARIANT: +2/month recovery when negative and at peace)
    const unrest = avgUnrest(ctx, id);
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
      agitacao: -unrest * 0.6,
      impostos: st.taxLevel === 'high' ? -8 : st.taxLevel === 'low' ? 4 : 0,
      crise: crisis ? -12 : 0,
      guerra: atWar ? -5 : 0,
      divida: st.debt > st.income * 36 ? -6 : 0,
      parlamento: parliamentStability(ctx, id),
      neutralidade: st.politics && (st.reforms.foreign_policy ?? 1) === 0 ? ctx.bal.factions.neutralStability : 0,
    };
    const target = Object.values(breakdown).reduce((a, b) => a + b, 0);
    let delta = clamp((target - st.stability) * 0.06, -3, 3);
    if (st.stability < 0 && !atWar) delta = Math.max(delta, ctx.bal.politics.stabilityRecovery);
    st.stability = Math.round(clamp(st.stability + delta, -100, 100) * 10) / 10;
    st.stabilityBreakdown = Object.fromEntries(Object.entries(breakdown).map(([k, v]) => [k, Math.round(v * 10) / 10]));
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
  } else parts['condições do país'] = movementTarget(ctx, id, m);
  const press = groupPressure(ctx, id, m.kind);
  if (press) parts['grupos furiosos'] = press;
  if (represented(st, m.kind, m.goal)) parts['representado no gabinete'] = -ctx.bal.parliament.representation;
  const mods = (m.mods ?? []).filter((x) => x.until > ctx.turn).reduce((t, x) => t + x.value, 0);
  if (mods) parts['concessões e golpes recentes'] = mods;
  for (const k of Object.keys(parts)) parts[k] = Math.round(parts[k] * 10) / 10;
  const sum = Object.values(parts).reduce((a, b) => a + b, 0);
  const target = clamp(sum, 0, 95);
  return { parts, target, clamped: target !== sum };
}

function movementTarget(ctx: Ctx, id: StateId, m: Movement): number {
  const st = ctx.s.states[id];
  const lit = ctx.avgLiteracy(id);
  const provs = ctx.provincesOf(id);
  const indAvg = provs.length ? ctx.industryTotal(id) / provs.length : 0;
  const libReforms = LIBERAL_REFORMS.reduce((t, r) => t + (st.reforms[r] ?? 0), 0);
  const year = ctx.date.year;
  switch (m.kind) {
    case 'liberal': {
      let t = 12 + 55 * lit + 6 * indAvg - 3.5 * libReforms + (st.government === 'absolute_monarchy' ? 10 : 0);
      if (m.goal === 'republic') t += st.government === 'republic' ? -40 : 5;
      return t;
    }
    case 'nationalist':
    case 'separatist': {
      if (!m.culture) return 15 + 20 * lit;
      let pop = 0;
      let cpop = 0;
      for (const pid of provs) {
        const p = ctx.s.provinces[pid];
        pop += p.population;
        cpop += p.population * (p.cultures[m.culture] ?? 0);
      }
      const share = pop ? cpop / pop : 0;
      if (m.culture === st.primaryCulture || st.acceptedCultures.includes(m.culture)) {
        // unification nationalism inside a nation-state (e.g. German nationalists in Baden); the state that
        // champions the national cause (Prussia, Piedmont pursuing unification) channels it instead of facing it
        const champion = ctx.content.nations.some((n) => n.formable && n.formableBy.includes(id) && n.cultures.includes(m.culture!)) && (ctx.s.ambitions.ai[id]?.themes.includes('unification') || ctx.isPlayer(id));
        return 18 + 50 * lit - (st.formedNation ? 25 : 0) - (champion ? 30 : 0);
      }
      // regional concentration matters more than the share of the whole empire (Greeks in the Morea, Serbs in Belgrade)
      let rpop = 0;
      let rcpop = 0;
      for (const pid of provs) {
        const p = ctx.s.provinces[pid];
        const sh = p.cultures[m.culture] ?? 0;
        if (sh < 0.3) continue;
        rpop += p.population;
        rcpop += p.population * sh;
      }
      const conc = rpop ? rcpop / rpop : 0;
      const era = Math.min(12, Math.max(0, (year - 1840) / 5));
      const regional = conc * 55 * (0.4 + lit) + era;
      return Math.min(90, Math.max(share * 150 * (0.5 + lit), regional) + 10 - 7 * (st.reforms.regional_autonomy ?? 0));
    }
    case 'socialist':
      return year < 1845 ? 2 : 4 + 9 * indAvg + 25 * lit - 9 * (st.reforms.labor_laws ?? 0) + (year > 1880 ? 8 : 0);
    case 'reactionary':
      return 10 + 4 * libReforms - (st.government === 'absolute_monarchy' ? 8 : 0) + (m.goal === 'restoration' && st.government === 'republic' ? 15 : 0);
    case 'clerical':
      return 12 + (100 - st.tolerance) * 0.05 + (st.stateReligion !== ctx.s.provinces[st.capital]?.religion ? 25 : 0) + (st.flags.kulturkampf !== undefined ? 25 : 0);
    case 'pan_national':
      return 12 + 25 * lit;
  }
}

/** A dispersed movement comes back, weak, when its causes are strong again after a long quiet (docs/specs/0.4.2 § 4). */
function movementRevival(ctx: Ctx, id: StateId, m: Movement): void {
  const b = ctx.bal.politics;
  if (m.dissolvedAt === undefined || ctx.turn - m.dissolvedAt < b.movementReviveAfter) return;
  if (movementTargetParts(ctx, id, m).target < b.movementReviveTarget) return;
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
    m.dead = true;
    m.dissolvedAt = ctx.turn;
    m.mods = [];
    ctx.chronicle('revolt', [id], `${m.name}: o movimento se dispersa em ${st.name}.`, { movement: m.id }, 2);
    if (ctx.isPlayer(id)) ctx.ticker(`${m.name}: o movimento se dispersa.`, undefined, 2);
    return;
  }
  if (m.cooldown && m.cooldown > 0) {
    m.cooldown--;
    return;
  }
  // a movement whose goal the regime already meets has nothing to rise for (no restoration of a monarchy that rules)
  if (goalMet(st, m)) return;
  const inCrisisNow = ctx.s.worldFlags.crisis_active !== undefined;
  const revoltCond = (m.strength > (inCrisisNow ? b.revoltStrength - 10 : b.revoltStrength) && st.stability < 10) || m.strength > b.revoltStrengthAbsolute;
  if (!revoltCond || ctx.atWar(id)) return;
  const vol = ctx.s.settings.volatility / 100;
  const p = b.revoltChancePerMonth * (0.5 + m.radicalism / 100) * (0.6 + 0.8 * vol) * (inCrisisNow ? 2.2 : 1);
  if (!rng.chance(p)) return;
  // a parliamentary/constitutional regime may concede peacefully to reformist movements
  const parliamentary = ['constitutional_monarchy', 'parliamentary_monarchy', 'republic', 'confederation'].includes(st.government);
  if (m.goal === 'reform' && parliamentary && rng.chance(0.6)) {
    concede(ctx, id, m);
    return;
  }
  startCivilWar(ctx, id, m.id);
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
  if (r) st.reforms[r] = Math.min(3, (st.reforms[r] ?? 0) + 1);
  m.strength = Math.max(0, m.strength - 30);
  m.radicalism = Math.max(0, m.radicalism - 20);
  m.cooldown = 36;
  st.stability = clamp(st.stability + 5, -100, 100);
  ctx.chronicle('reform', [id], `Sob pressão de ${m.name.toLowerCase()}, ${st.name} concede: ${r ? reformName(r).toLowerCase() : 'reformas'}.`, { movement: m.id, reform: r }, 2);
}

function pickReformFor(m: Movement, reforms: Record<ReformId, number>): ReformId | undefined {
  const order: ReformId[] =
    m.kind === 'socialist' ? ['labor_laws', 'suffrage', 'association'] : m.kind === 'nationalist' || m.kind === 'separatist' ? ['regional_autonomy', 'press_freedom'] : m.kind === 'clerical' ? ['religious_tolerance'] : ['constitution', 'press_freedom', 'suffrage', 'association'];
  return order.find((r) => (reforms[r] ?? 0) < 3);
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
      for (const r of ['constitution', 'press_freedom', 'suffrage'] as ReformId[]) st.reforms[r] = Math.min(3, (st.reforms[r] ?? 0) + 1);
      st.rulingIdeology = m.kind === 'socialist' ? 'socialist' : 'liberal';
      break;
    case 'restoration':
      setGovernment(ctx, stateId, 'absolute_monarchy', 'restauração');
      st.rulingIdeology = 'reactionary';
      break;
    case 'autonomy':
      st.reforms.regional_autonomy = Math.min(3, (st.reforms.regional_autonomy ?? 0) + 2);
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
      st.reforms.constitution = Math.min(3, (st.reforms.constitution ?? 0) + 1);
      st.reforms.press_freedom = Math.min(3, (st.reforms.press_freedom ?? 0) + 1);
      st.rulingIdeology = 'nationalist';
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
export function applyReformChange(ctx: Ctx, id: StateId, reform: ReformId, dir: 1 | -1, how?: string): void {
  const st = ctx.s.states[id];
  const cur = st.reforms[reform] ?? 0;
  if ((dir > 0 && cur >= 3) || (dir < 0 && cur <= 0)) return;
  {
    st.reforms[reform] = cur + dir;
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
    ctx.chronicle('reform', [id], `${st.name}: ${reformName(reform)} ${dir > 0 ? 'aprovada' : 'revogada'} (nível ${st.reforms[reform]}${how ? `, ${how}` : ''}).`, { reform, level: st.reforms[reform] }, ctx.isPlayer(id) ? 2 : 1);
  }
  lawMoved(ctx, id, reform, cur, st.reforms[reform]);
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
  st.stability = clamp(st.stability - 5, -100, 100);
  st.legitimacy = clamp(st.legitimacy - 3, 0, 100);
  if (rng.chance(0.65 - m.radicalism / 300)) {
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
