// Spec 0.10.0 col-1..col-6: Asia and the colonies. A power that wins a crisis or a war over a state not westernized
// imposes an unequal treaty: treaty ports (trade and a coaling station for the winner), extraterritoriality, a cap on
// the tariff, an indemnity over five years. Accepting one ends the isolation; after 30 years or a key technology the
// target may ask for revision. Each colony has a regime (indirect or direct) and an extraction level; unrest above
// 70 for six months starts a revolt, which stops the income until the owner sends troops or negotiates.
import { ambitionsOf } from './ambitions';
import { lawFxOf } from './lawbook';
import type { ColonialRule, PeaceTerm, ProvinceId, StateId, Treaty } from '@mp/shared';
import type { Ctx } from '../ctx';
import { addPressure } from './tech';
import { hasTech } from './research';
import { interestsOf, regionName, regionOf } from './regions';
import { homeArea, provinceDef, regionDef } from './colonize';
import { provinceTaxable, resourceTags, stateGdp, type ResourceTag } from './gdp';
import { provinceProduction } from './economy';
import { createStateFromProvinces } from './territory';
import { strengthRatio } from './rank';
import { openScriptedCrisis } from './crises';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
export const coloniesOn = (ctx: Ctx) => !!ctx.bal.features.colonies;

// ------------------------------------------------------------------------------------------------ col-1/col-2

/** a state that can suffer an unequal treaty: on the list and not yet westernized (no key technology) */
export function unequalEligible(ctx: Ctx, id: StateId): boolean {
  const C = ctx.bal.colonial;
  return C.unequalTargets.includes(id) && ctx.exists(id) && !C.revisionTechs.some((t) => hasTech(ctx, id, t));
}

/** the unequal treaties `id` suffers */
export function unequalAgainst(ctx: Ctx, id: StateId): Treaty[] {
  return ctx.s.diplomacy.treaties.filter((t) => t.type === 'unequal' && t.members[1] === id);
}

/** the unequal treaties `id` imposed */
export function unequalImposed(ctx: Ctx, id: StateId): Treaty[] {
  return ctx.s.diplomacy.treaties.filter((t) => t.type === 'unequal' && t.members[0] === id);
}

export function unequalBetween(ctx: Ctx, by: StateId, target: StateId): Treaty | undefined {
  return ctx.s.diplomacy.treaties.find((t) => t.type === 'unequal' && t.members[0] === by && t.members[1] === target);
}

/** the treaty ports of power `by` (where it trades and coals) */
export function treatyPortsOf(ctx: Ctx, by: StateId): ProvinceId[] {
  return unequalImposed(ctx, by).flatMap((t) => t.unequal?.ports ?? []);
}

export function unequalTermCost(ctx: Ctx, t: PeaceTerm): number {
  if (t.kind !== 'unequal') return 0;
  const C = ctx.bal.colonial;
  return clamp(t.ports, 1, 5) * C.portCost + (t.extraterritoriality ? C.extraterritorialityCost : 0) + (t.tariffCap ? C.tariffCapCost : 0) + (t.indemnity ? C.indemnityCost : 0);
}

/** the target's ports the winner would open, richest first (the capital last), not yet open to it */
export function portCandidates(ctx: Ctx, by: StateId, target: StateId): ProvinceId[] {
  const T = ctx.s.states[target];
  const open = new Set(unequalBetween(ctx, by, target)?.unequal?.ports ?? []);
  const ports = ctx
    .provincesOf(target)
    .filter((pid) => ctx.s.provinces[pid].port && !open.has(pid))
    .sort((a, b) => ctx.s.provinces[b].development - ctx.s.provinces[a].development || (a < b ? -1 : 1));
  // the capital only when it is the last port left (Bangkok)
  const rest = ports.filter((pid) => pid !== T?.capital);
  return rest.length ? rest : ports;
}

/** the terms a winner asks: two ports and everything else; "most favoured nation" copies what the target already gave */
export function standardUnequal(ctx: Ctx, by: StateId, target: StateId): Extract<PeaceTerm, { kind: 'unequal' }> {
  const prior = unequalAgainst(ctx, target).find((t) => t.members[0] !== by)?.unequal;
  if (prior) return { kind: 'unequal', ports: Math.max(1, Math.min(prior.ports.length, 3)), extraterritoriality: !!prior.extraterritoriality, tariffCap: !!prior.tariffCap };
  return { kind: 'unequal', ports: 2, extraterritoriality: true, tariffCap: true, indemnity: true };
}

/** col-1/col-2: the treaty takes effect (merged with one already in force between the two) */
export function imposeUnequal(ctx: Ctx, by: StateId, target: StateId, t: PeaceTerm): void {
  if (t.kind !== 'unequal' || !ctx.exists(by) || !ctx.exists(target) || by === target) return;
  const C = ctx.bal.colonial;
  const T = ctx.s.states[target];
  const ports = portCandidates(ctx, by, target).slice(0, clamp(t.ports, 1, 5));
  let tr = unequalBetween(ctx, by, target);
  if (!tr) {
    tr = { id: ctx.uid('trt'), type: 'unequal', members: [by, target], started: { ...ctx.date }, unequal: { ports: [] } };
    ctx.s.diplomacy.treaties.push(tr);
  }
  const u = (tr.unequal ??= { ports: [] });
  u.ports = [...u.ports, ...ports];
  if (t.extraterritoriality) u.extraterritoriality = true;
  if (t.tariffCap) {
    u.tariffCap = true;
    T.tariffLevel = 'low';
  }
  if (t.indemnity) {
    const total = Math.max(0, T.income) * C.indemnityMonths;
    u.indemnity = { perMonth: r1(total / 60), until: ctx.turn + 60 };
  }
  ctx.treatiesChanged();
  // col-2: the country is open, and the shock pushes it to modernize
  if (T.flags.isolated !== undefined) {
    delete T.flags.isolated;
    ctx.chronicle('news', [target, by], `${T.name} abre os portos depois do tratado com ${ctx.stateName(by)}.`, {}, 3);
  }
  addPressure(ctx, target, 40);
  const what = [ports.length ? `portos de tratado em ${ports.map((p) => ctx.provinceName(p)).join(', ')}` : '', t.extraterritoriality ? 'extraterritorialidade' : '', t.tariffCap ? 'teto de tarifa' : '', t.indemnity ? 'indenização em 5 anos' : ''].filter(Boolean);
  ctx.chronicle('news', [by, target], `Tratado desigual: ${T.name} concede a ${ctx.stateName(by)} ${what.join(', ')}.`, { treaty: tr.id }, 3);
}

/** col-2: the treaty may be revised after 30 years or once the target has a key technology */
export function revisionDue(ctx: Ctx, t: Treaty): boolean {
  const C = ctx.bal.colonial;
  const target = t.members[1];
  return ctx.date.year - t.started.year >= C.revisionYears || C.revisionTechs.some((x) => hasTech(ctx, target, x));
}

/** the year revision may first be asked (for the screen) */
export function revisionYear(ctx: Ctx, t: Treaty): number {
  return t.started.year + ctx.bal.colonial.revisionYears;
}

/** col-2: the treaty is undone (a crisis won by the target, a congress) */
export function reviseUnequal(ctx: Ctx, treatyId: string): void {
  const t = ctx.s.diplomacy.treaties.find((x) => x.id === treatyId && x.type === 'unequal');
  if (!t) return;
  ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter((x) => x.id !== treatyId);
  ctx.treatiesChanged();
  ctx.chronicle('news', t.members, `${ctx.stateName(t.members[1])} revê o tratado desigual com ${ctx.stateName(t.members[0])}: os portos e a justiça voltam a ser seus.`, {}, 3);
}

/** the player asks for revision: a crisis against the power that imposed the treaty */
export function askRevision(ctx: Ctx, id: StateId, treatyId: string): string | null {
  const t = ctx.s.diplomacy.treaties.find((x) => x.id === treatyId && x.type === 'unequal');
  if (!t || t.members[1] !== id) return 'Esse tratado não pesa sobre nós.';
  if (!revisionDue(ctx, t)) return `A revisão só pode ser pedida a partir de ${revisionYear(ctx, t)} ou com as reformas.`;
  if ((ctx.s.diplomacy.plays ?? []).some((p) => p.status === 'open' && p.origin === 'treaty_revision' && p.by === id)) return 'Já há um pedido de revisão em curso.';
  const play = openScriptedCrisis(ctx, 'treaty_revision', id, t.members[0]);
  return play ? null : 'Não é possível abrir a crise agora.';
}

/** what a conceded crisis of col-1/col-2 does; true when it handled it */
export function concedeColonial(ctx: Ctx, origin: string | undefined, by: StateId, target: StateId, what: string[], partial = false): boolean {
  if (!coloniesOn(ctx)) return false;
  if ((origin === 'unequal_treaty' || origin === 'opium') && unequalEligible(ctx, target) && !unequalEligible(ctx, by) && !ctx.s.states[by]?.overlord) {
    imposeUnequal(ctx, by, target, partial ? { kind: 'unequal', ports: 1 } : standardUnequal(ctx, by, target));
    what.push(partial ? 'abre um porto de tratado' : 'aceita um tratado desigual');
    return true;
  }
  if (origin === 'treaty_revision' && !partial) {
    const t = unequalBetween(ctx, target, by);
    if (t) reviseUnequal(ctx, t.id);
    what.push('revê o tratado desigual');
    return true;
  }
  return false;
}

/** monthly: the indemnity is paid, the tariff cap holds, the treaty ports trade for the power that holds them */
export function unequalMonthly(ctx: Ctx): void {
  if (!coloniesOn(ctx)) return;
  for (const t of ctx.s.diplomacy.treaties) {
    if (t.type !== 'unequal' || !t.unequal) continue;
    const [by, target] = t.members;
    const A = ctx.s.states[by];
    const T = ctx.s.states[target];
    if (!A || !T || !ctx.exists(by) || !ctx.exists(target)) continue;
    const u = t.unequal;
    if (u.tariffCap && T.tariffLevel !== 'low') T.tariffLevel = 'low';
    if (u.indemnity) {
      if (ctx.turn >= u.indemnity.until) delete u.indemnity;
      else {
        T.treasury = r1(T.treasury - u.indemnity.perMonth);
        A.treasury = r1(A.treasury + u.indemnity.perMonth);
      }
    }
    // the ports that left the target (conquest, secession) are no longer treaty ports
    u.ports = u.ports.filter((p) => ctx.s.provinces[p]?.owner === target);
  }
}

/** January: dead treaties go; the AI asks for revision; the AI forces new treaties where it has a fleet and a stake */
export function unequalYearly(ctx: Ctx): void {
  if (!coloniesOn(ctx)) return;
  const C = ctx.bal.colonial;
  ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter((t) => t.type !== 'unequal' || (ctx.exists(t.members[0]) && ctx.exists(t.members[1])));
  const rng = ctx.rng(`unequal:${ctx.date.year}`);
  // one unequal-treaty or revision crisis per target every few years
  const cdKey = (x: StateId) => `unequal_cd:${x}`;
  const cooled = (x: StateId) => ctx.date.year >= Number(ctx.s.worldFlags[cdKey(x)] ?? 0);
  const cool = (x: StateId) => (ctx.s.worldFlags[cdKey(x)] = ctx.date.year + C.cooldownYears);
  const busy = (x: StateId) => (ctx.s.diplomacy.plays ?? []).some((p) => p.status === 'open' && (p.by === x || p.target === x)) || ctx.atWar(x);
  // col-2: revision, once due, when the target is no weaker than the power
  for (const t of ctx.s.diplomacy.treaties.filter((x) => x.type === 'unequal')) {
    const [by, target] = t.members;
    if (ctx.isPlayer(target) || busy(target) || !revisionDue(ctx, t) || !cooled(target)) continue;
    if (strengthRatio(ctx, target, by) >= C.revisionStrength && rng.chance(C.revisionChance) && openScriptedCrisis(ctx, 'treaty_revision', target, by)) cool(target);
  }
  // col-6: the AI forces a treaty where it has a stake in the region and a fleet
  for (const gp of ctx.liveStates()) {
    const G = ctx.s.states[gp];
    if (ctx.isPlayer(gp) || G.tier !== 'great_power' || G.navy.ships < C.aiShips || busy(gp) || unequalEligible(ctx, gp) || G.overlord) continue;
    const stake = interestsOf(ctx, gp);
    for (const target of C.unequalTargets) {
      if (!unequalEligible(ctx, target) || unequalBetween(ctx, gp, target) || busy(target)) continue;
      const T = ctx.s.states[target];
      if (T.overlord || !stake.has(regionOf(ctx, T.capital)) || strengthRatio(ctx, gp, target) < 1.5) continue;
      // most favoured nation: a target that already gave in once gives in again more easily
      if (!cooled(target)) continue;
      const p = C.aiChance * (unequalAgainst(ctx, target).length ? C.mfnFactor : 1);
      if (rng.chance(p) && openScriptedCrisis(ctx, 'unequal_treaty', gp, target)) {
        cool(target);
        break;
      }
    }
  }
}

/** min-3 "abrir mercados" and the player's demand: the states `id` may ask an unequal treaty of now (a great power
 *  with a fleet and a stake in the region, against a weaker state not westernized and not yet bound to it) */
export function openMarketsTargets(ctx: Ctx, id: StateId): StateId[] {
  const C = ctx.bal.colonial;
  const G = ctx.s.states[id];
  if (!coloniesOn(ctx) || !G || G.tier !== 'great_power' || G.overlord || G.navy.ships < C.aiShips || unequalEligible(ctx, id)) return [];
  const stake = interestsOf(ctx, id);
  return C.unequalTargets.filter((t) => unequalEligible(ctx, t) && !unequalBetween(ctx, id, t) && !ctx.s.states[t].overlord && stake.has(regionOf(ctx, ctx.s.states[t].capital)) && strengthRatio(ctx, id, t) >= 1.5);
}

export function demandUnequal(ctx: Ctx, id: StateId, target: StateId): string | null {
  if (!openMarketsTargets(ctx, id).includes(target)) return `${ctx.stateName(target)} não é alvo de um tratado desigual seu agora (grande potência com frota de ${ctx.bal.colonial.aiShips} navios, interesse na região e força 1,5× maior).`;
  if ((ctx.s.diplomacy.plays ?? []).some((p) => p.status === 'open' && ((p.by === id && p.target === target) || (p.by === target && p.target === id)))) return 'Já há uma crise aberta com esse Estado.';
  return openScriptedCrisis(ctx, 'unequal_treaty', id, target) ? null : 'Não foi possível abrir a crise agora.';
}

/** spec col-1: the legitimacy the target loses while foreigners are above its law */
export function extraterritorialityPenalty(ctx: Ctx, id: StateId): number {
  if (!coloniesOn(ctx)) return 0;
  return unequalAgainst(ctx, id).some((t) => t.unequal?.extraterritoriality) ? ctx.bal.colonial.extraterritorialityLegitimacy : 0;
}

// ------------------------------------------------------------------------------------------------ col-3..col-5
// The world map has no abstract colonies: a colonial holding is the provinces a state holds in one region outside its
// home area whose people are not of an accepted culture (British India, the Dutch East Indies; not Canada's settlers).

export type Regime = ColonialRule['regime'];
export type Extraction = ColonialRule['extraction'];
export const REGIME_PT: Record<Regime, string> = { indirect: 'domínio indireto', direct: 'domínio direto' };
export const EXTRACTION_PT: Record<Extraction, string> = { mild: 'branda', normal: 'normal', harsh: 'dura' };
const BASE: ColonialRule = { regime: 'direct', extraction: 'normal' };

/** is province `pid` part of a colonial holding of its owner `id`? */
export function isColonialProvince(ctx: Ctx, id: StateId, pid: ProvinceId): boolean {
  const st = ctx.s.states[id];
  const p = ctx.s.provinces[pid];
  if (!st || !p || p.owner !== id || st.flags.native !== undefined) return false;
  if (p.culture === st.primaryCulture || st.acceptedCultures.includes(p.culture)) return false;
  return provinceDef(ctx, pid).area !== homeArea(ctx, id);
}

/** the colonial holdings of `id`: region → provinces (in id order) */
export function colonialHoldings(ctx: Ctx, id: StateId): Map<string, ProvinceId[]> {
  const out = new Map<string, ProvinceId[]>();
  const st = ctx.s.states[id];
  if (!st || st.flags.native !== undefined) return out;
  const home = homeArea(ctx, id);
  for (const pid of ctx.provincesOf(id)) {
    const p = ctx.s.provinces[pid];
    if (p.culture === st.primaryCulture || st.acceptedCultures.includes(p.culture)) continue;
    const r = regionOf(ctx, pid);
    if (regionDef(ctx, r).area === home) continue;
    const arr = out.get(r);
    if (arr) arr.push(pid);
    else out.set(r, [pid]);
  }
  return out;
}

export const ruleOf = (ctx: Ctx, id: StateId, region: string): ColonialRule => ctx.s.states[id]?.colonialRule?.[region] ?? BASE;

/** the share of its taxes a holding yields: the regime, the extraction, nothing in revolt */
export function ruleIncomeMult(ctx: Ctx, r: ColonialRule): number {
  if (r.revolt !== undefined) return 0;
  const C = ctx.bal.colonial;
  return (r.regime === 'indirect' ? C.indirectIncome : 1) * (C.extraction[r.extraction]?.income ?? 1);
}

/** the shift of a holding's unrest target, by part (for the screen and the provinces) */
export function ruleUnrestParts(ctx: Ctx, r: ColonialRule): Record<string, number> {
  const C = ctx.bal.colonial;
  const parts: Record<string, number> = {};
  const reg = r.regime === 'indirect' ? C.indirectUnrest : C.directUnrest;
  if (reg) parts[REGIME_PT[r.regime]] = reg;
  const ex = C.extraction[r.extraction]?.unrest ?? 0;
  if (ex) parts[`extração ${EXTRACTION_PT[r.extraction]}`] = ex;
  if (r.regimeChange !== undefined && ctx.turn < r.regimeChange) parts['mudança de regime'] = C.changeUnrest;
  return parts;
}

/** what the politics tick adds to a colonial province's unrest target */
export function colonialUnrestShift(ctx: Ctx, id: StateId, pid: ProvinceId): number {
  if (!coloniesOn(ctx)) return 0;
  const r = ctx.s.states[id]?.colonialRule?.[regionOf(ctx, pid)];
  if (!r || !isColonialProvince(ctx, id, pid)) return 0;
  let t = lawFxOf(ctx, id, 'colonialUnrest');
  for (const v of Object.values(ruleUnrestParts(ctx, r))) t += v;
  return t;
}

function taxableOf(ctx: Ctx, pid: ProvinceId): number {
  return ctx.bal.features.gdp ? provinceTaxable(ctx, pid) : provinceProduction(ctx, pid);
}

/** the share of the state's taxable value in a holding */
function holdingShare(ctx: Ctx, id: StateId, pids: ProvinceId[]): number {
  const total = ctx.bal.features.gdp ? stateGdp(ctx, id).taxable : ctx.provincesOf(id).reduce((t, p) => t + provinceProduction(ctx, p), 0);
  if (total <= 0) return 0;
  return pids.reduce((t, p) => t + taxableOf(ctx, p), 0) / total;
}

/** computeEconomy: what the holdings' rules add to (or take from) the month's taxes `tax` */
export function colonialIncomeAdj(ctx: Ctx, id: StateId, tax: number): number {
  const rules = ctx.s.states[id]?.colonialRule;
  if (!coloniesOn(ctx) || !rules) return 0;
  let adj = 0;
  const hold = colonialHoldings(ctx, id);
  for (const region of Object.keys(rules).sort()) {
    const m = ruleIncomeMult(ctx, rules[region]);
    const pids = hold.get(region);
    // spec 0.17.0 leg-1: the colonies law (exploitation)
    const lm = m * (1 + lawFxOf(ctx, id, 'colonialRevenue') / 100);
    if (lm !== 1 && pids?.length) adj += tax * holdingShare(ctx, id, pids) * (lm - 1);
  }
  return Math.round(adj * 100) / 100;
}

/** a holding's monthly taxes at its current rule (for the troops' cost and the screen) */
export function holdingTax(ctx: Ctx, id: StateId, region: string): number {
  const st = ctx.s.states[id];
  const pids = colonialHoldings(ctx, id).get(region);
  if (!st || !pids?.length) return 0;
  return Math.max(0, (st.incomeBreakdown?.impostos ?? 0) * holdingShare(ctx, id, pids));
}

/** a holding's mean unrest, weighted by population */
export function holdingUnrest(ctx: Ctx, pids: ProvinceId[]): number {
  let w = 0;
  let t = 0;
  for (const pid of pids) {
    const p = ctx.s.provinces[pid];
    w += p.population;
    t += p.population * p.unrest;
  }
  return w > 0 ? t / w : 0;
}

/** col-4: the holding's crop or resource (the commonest tag of its provinces) */
export function holdingCrop(ctx: Ctx, pids: ProvinceId[]): ResourceTag | undefined {
  const n = new Map<ResourceTag, number>();
  for (const pid of pids) for (const t of resourceTags(ctx, pid)) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
}

/** months until a revolt, or undefined when unrest is below the line */
export function revoltRisk(ctx: Ctx, r: ColonialRule, unrest: number): { above: boolean; months?: number } {
  const C = ctx.bal.colonial;
  if (r.revolt !== undefined) return { above: true, months: 0 };
  if (unrest <= C.revoltAbove) return { above: false };
  return { above: true, months: Math.max(0, C.revoltMonths - (r.restless ?? 0)) };
}

function ruleFor(ctx: Ctx, id: StateId, region: string): ColonialRule | null {
  const st = ctx.s.states[id];
  if (!st || !colonialHoldings(ctx, id).has(region)) return null;
  return ((st.colonialRule ??= {})[region] ??= { ...BASE });
}

export function setColonyRegime(ctx: Ctx, id: StateId, region: string, regime: Regime): string | null {
  const r = ruleFor(ctx, id, region);
  if (!r) return 'Você não tem colônia nesse continente.';
  if (r.regime === regime) return `Já está sob ${REGIME_PT[regime]}.`;
  if (r.regimeChange !== undefined && ctx.turn < r.regimeChange) return 'Uma mudança de regime já está em curso.';
  r.regime = regime;
  r.regimeChange = ctx.turn + ctx.bal.colonial.changeMonths;
  return null;
}

export function setColonyExtraction(ctx: Ctx, id: StateId, region: string, level: Extraction): string | null {
  const r = ruleFor(ctx, id, region);
  if (!r) return 'Você não tem colônia nesse continente.';
  if (r.extraction === level) return `A extração já é ${EXTRACTION_PT[level]}.`;
  r.extraction = level;
  return null;
}

/** col-5: what sending troops costs */
export function troopsCost(ctx: Ctx, id: StateId, region: string): number {
  const C = ctx.bal.colonial;
  return Math.max(C.troopsMin, Math.round(holdingTax(ctx, id, region) * C.troopsMonths));
}

const unrestBy = (ctx: Ctx, pids: ProvinceId[], d: number) => {
  for (const pid of pids) ctx.s.provinces[pid].unrest = clamp(ctx.s.provinces[pid].unrest + d, 0, 100);
};

/** col-5: the owner answers a revolt with troops (cost) or by negotiating (indirect rule, milder extraction) */
export function answerRevolt(ctx: Ctx, id: StateId, region: string, answer: 'troops' | 'negotiate'): string | null {
  const C = ctx.bal.colonial;
  const r = ctx.s.states[id]?.colonialRule?.[region];
  const pids = colonialHoldings(ctx, id).get(region) ?? [];
  if (!r || r.revolt === undefined || !pids.length) return 'Não há revolta nesse continente.';
  const st = ctx.s.states[id];
  if (answer === 'troops') {
    const cost = troopsCost(ctx, id, region);
    if (st.treasury < cost) return `Tesouro insuficiente (${cost}).`;
    st.treasury = r1(st.treasury - cost);
    unrestBy(ctx, pids, C.troopsUnrest);
  } else {
    r.regime = 'indirect';
    delete r.regimeChange;
    r.extraction = 'mild';
    unrestBy(ctx, pids, C.negotiateUnrest);
  }
  delete r.revolt;
  r.restless = 0;
  const name = regionName(ctx, region);
  ctx.chronicle('colony', [id], answer === 'troops' ? `Tropas de ${st.name} esmagam a revolta em ${name}.` : `${st.name} negocia com os chefes de ${name}: domínio indireto e extração branda.`, { region }, 2);
  return null;
}

/** monthly: a holding restless for six months revolts; in revolt the army bleeds, the AI answers at once, and two
 *  years of it free the land */
export function colonialMonthly(ctx: Ctx): void {
  if (!coloniesOn(ctx)) return;
  const C = ctx.bal.colonial;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (!st.colonialRule && !hasColonies(ctx, id)) continue;
    const hold = colonialHoldings(ctx, id);
    for (const [region, pids] of [...hold.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      const r = st.colonialRule?.[region];
      if (r?.regimeChange !== undefined && ctx.turn >= r.regimeChange) delete r.regimeChange;
      const u = holdingUnrest(ctx, pids);
      if (r?.revolt === undefined) {
        const restless = u > C.revoltAbove ? (r?.restless ?? 0) + 1 : 0;
        if (!restless && !r) continue;
        const rr = ((st.colonialRule ??= {})[region] ??= { ...BASE });
        rr.restless = restless;
        if (restless >= C.revoltMonths) {
          rr.revolt = ctx.turn;
          ctx.chronicle('colony', [id], `Revolta em ${regionName(ctx, region)} contra ${st.name}: a receita da colônia para.`, { region }, 2);
        }
        continue;
      }
      st.army.size = Math.round(st.army.size * (1 - C.revoltArmyDrain) * 10) / 10;
      if (!ctx.isPlayer(id)) {
        answerRevolt(ctx, id, region, st.treasury >= troopsCost(ctx, id, region) * 2 ? 'troops' : 'negotiate');
        continue;
      }
      if (ctx.turn - r.revolt >= C.revoltLostMonths) loseHolding(ctx, id, region, pids);
    }
    // rules of regions it no longer holds go
    if (st.colonialRule) for (const k of Object.keys(st.colonialRule)) if (!hold.has(k)) delete st.colonialRule[k];
  }
}

const colonialCache = new WeakMap<Ctx, Set<StateId>>();
/** the states with any colonial province (once per Ctx) */
function hasColonies(ctx: Ctx, id: StateId): boolean {
  let set = colonialCache.get(ctx);
  if (!set) {
    set = new Set();
    for (const x of ctx.liveStates()) if (colonialHoldings(ctx, x).size) set.add(x);
    colonialCache.set(ctx, set);
  }
  return set.has(id);
}

function loseHolding(ctx: Ctx, id: StateId, region: string, pids: ProvinceId[]): void {
  const st = ctx.s.states[id];
  const culture = ctx.s.provinces[pids[0]].culture;
  const sorted = [...pids].sort((a, b) => ctx.s.provinces[b].population - ctx.s.provinces[a].population || (a < b ? -1 : 1));
  const name = regionName(ctx, region);
  const ns = createStateFromProvinces(ctx, { name, adjective: name, color: '#8a6d3b', provinces: sorted, culture, government: 'absolute_monarchy', ideology: 'nationalist', from: id });
  delete st.colonialRule?.[region];
  st.prestige = Math.max(0, st.prestige - 10);
  ctx.chronicle('colony', ns ? [id, ns.id] : [id], `${name} se liberta de ${st.name} depois de dois anos de revolta.`, { region }, 3);
}

/** January: the humanitarian scandal of harsh extraction after 1890; the AI picks regime and extraction (col-6) */
export function colonialYearly(ctx: Ctx): void {
  if (!coloniesOn(ctx)) return;
  const C = ctx.bal.colonial;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (!st.colonialRule && !hasColonies(ctx, id)) continue;
    // one keyed draw per state and year: a scandal does not depend on the others' choices
    const rng = ctx.rng(`colonial:${id}:${ctx.date.year}`);
    const hold = colonialHoldings(ctx, id);
    for (const [region, pids] of [...hold.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      const r = ruleOf(ctx, id, region);
      if (r.extraction === 'harsh' && ctx.date.year >= C.scandalFrom && rng.chance(C.scandalChance)) {
        st.prestige = Math.max(0, st.prestige - C.scandalPrestige);
        st.flags.colonial_scandal = ctx.date.year;
        for (const x of ctx.liveStates()) if (x !== id && ctx.s.states[x].tier === 'great_power') ctx.addRelation(x, id, -3);
        ctx.chronicle('colony', [id], `Escândalo humanitário: os relatos sobre a extração em ${regionName(ctx, region)} chocam a Europa. ${st.name} perde ${C.scandalPrestige} de prestígio.`, { region }, 3);
      }
      if (ctx.isPlayer(id) || r.revolt !== undefined) continue;
      aiColonyChoice(ctx, id, region, holdingUnrest(ctx, pids));
    }
  }
}

/** col-6: the AI by its profile. Restless land goes to indirect rule and mild extraction; a calm holding of a
 *  colonial power in need of money is driven harder (a liberal government stops after the scandal years). */
function aiColonyChoice(ctx: Ctx, id: StateId, region: string, unrest: number): void {
  const st = ctx.s.states[id];
  const r = ruleOf(ctx, id, region);
  if (unrest > 50 && r.regime === 'direct' && r.regimeChange === undefined) setColonyRegime(ctx, id, region, 'indirect');
  const colonial = ambitionsOf(ctx, id).some((a) => a.field === 'colonial');
  const poor = st.treasury < Math.max(0, st.income) * 2;
  const liberal = st.rulingIdeology === 'liberal' || st.rulingIdeology === 'radical';
  const ex: Extraction = unrest > 50 ? 'mild' : poor && colonial && unrest < 30 && !(liberal && ctx.date.year >= ctx.bal.colonial.scandalFrom) ? 'harsh' : unrest > 40 ? 'mild' : 'normal';
  if (r.extraction !== ex) setColonyExtraction(ctx, id, region, ex);
}
