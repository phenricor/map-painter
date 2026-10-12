// Spec 0.9.0: population — births and deaths (pop-1), poverty (pop-2), emigration and immigration (pop-3, pop-4),
// assimilation of the immigrant share (pop-4), the rural exodus (pop-5) and the yearly record (pop-8).
// Yearly, in January, deterministic: flows are sums, not draws per person; the only noise is the per-province natality
// noise kept from the old growth rule. Every weight lives in balance.population [AJUSTÁVEL].
import { lawFxOf } from './lawbook';
import { cornLaws, opiumLoad } from './markets';
import { provinceTaxable, provinceWages, stateWageGap, wageIndex, worldPerHead } from './gdp';
import type { CultureId, DemographyYear, ImmigrationPurpose, Province, ReligionId, StateId, Treaty } from '@mp/shared';
import { sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { techBonus } from './research';
import { interestParts } from './economy';
import { homeArea, provinceDef, regionDef } from './colonize';
import { isSubregion, regionOf, subregionName, subregionOf, subregionProvinces } from './regions';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (n: number) => Math.round(n * 10) / 10;

export interface Parts {
  value: number;
  parts: Record<string, number>;
}

function density(p: Province): number {
  return p.population / Math.max(1, p.area);
}

/** the continents settled from overseas in the period: frontier land, open immigration laws at the start */
const NEW_WORLD = new Set(['north_america', 'south_america', 'oceania']);
function newWorld(ctx: Ctx, pid: string): boolean {
  const a = provinceDef(ctx, pid).area;
  return NEW_WORLD.has(a);
}

// ---------------------------------------------------------------------------------------------- pop-2 poverty

const baseCache = new WeakMap<object, Map<string, { dens: number; lat: number | undefined }>>();
/** the province as the content has it in 1840: its density then, and its latitude */
function base(ctx: Ctx, pid: string): { dens: number; lat: number | undefined } | undefined {
  let m = baseCache.get(ctx.content);
  if (!m) baseCache.set(ctx.content, (m = new Map(ctx.content.provinces.map((x) => [x.id, { dens: x.population / Math.max(1, x.area), lat: x.lonlat?.[1] }]))));
  return m.get(pid);
}

/** people per area the land feeds: what it fed in 1840 (a little more), or what its development feeds, whichever is
 *  more. Bengal's rice and the Yangtze fed dense peoples before any factory; development raises the ceiling. */
export function carryingCapacity(ctx: Ctx, pid: string): number {
  const b = ctx.bal.population;
  const p = ctx.s.provinces[pid];
  return Math.max(b.densityPerDev * Math.max(1, p.development), (base(ctx, pid)?.dens ?? 0) * b.capacityAt1840);
}

/** Pure: the poverty a province drifts toward, with its parts (pt-BR keys, as the tooltip shows them). */
export function povertyTarget(ctx: Ctx, pid: string): Parts {
  const b = ctx.bal.population;
  const p = ctx.s.provinces[pid];
  const st = ctx.s.states[p.owner];
  const parts: Record<string, number> = { base: b.povertyBase };
  const cap = carryingCapacity(ctx, pid);
  const landless = clamp(density(p) / cap - 1, 0, b.povertyLandlessCap) * b.povertyLandless;
  if (landless) parts['campo sem terra'] = landless;
  if (st) {
    const tax = b.povertyTax[st.taxLevel] ?? 0;
    if (tax) parts['impostos'] = tax;
    if (ctx.atWar(p.owner)) parts['guerra'] = b.povertyWar;
    if (st.debt > 0 && st.income > 0 && (st.debt * interestParts(ctx, p.owner).total) / 12 > b.povertyDebtShare * st.income) parts['dívida'] = b.povertyDebt;
    const labor = st.reforms.labor_laws ?? 0;
    if (labor) parts['leis trabalhistas'] = -labor * b.povertyLabor;
    if (st.poorRelief && (p.poverty ?? 0) > b.povertyReliefFrom) parts['socorro aos pobres'] = -b.povertyRelief;
    if (ctx.railNet(p.owner).has(pid)) parts['ferrovia'] = -b.povertyRail;
    // spec 0.17.0 leg-1: the welfare and health laws
    const lp = lawFxOf(ctx, p.owner, 'poverty');
    if (lp) parts['leis'] = lp;
  }
  if (p.controller !== p.owner) parts['ocupação'] = b.povertyOccupied;
  // spec 0.10.0 pib-11: behind the Corn Laws, bread is dear in the towns
  if (st && p.industry >= 1 && cornLaws(ctx, p.owner)) parts['Leis do Trigo'] = ctx.bal.markets.cornPoverty;
  // pib-14: the opium China buys
  const opium = st ? opiumLoad(ctx, p.owner) : 0;
  if (opium >= 0.1) parts['ópio'] = Math.round(ctx.bal.markets.opiumPoverty * opium * 10) / 10;
  const ind = Math.min(b.povertyIndustryCap, p.industry * b.povertyIndustry);
  if (ind) parts['indústria'] = -ind;
  // spec 0.10.0 pib-9: income against the world's: below it, poverty; above it, less
  if (ctx.bal.features.gdp && st) {
    const g = ctx.bal.gdp;
    const idx = provinceWages(ctx, pid).perHead / Math.max(1e-9, worldPerHead(ctx));
    const inc = clamp((1 - idx) * g.povertyIncome, -g.povertyIncomeCap, g.povertyIncomeCap);
    if (Math.abs(inc) >= 0.5) parts['renda'] = Math.round(inc * 10) / 10;
  }
  const value = clamp(Object.values(parts).reduce((t, v) => t + v, 0), 0, 100);
  return { value, parts };
}

/** the part of a province's poverty that harms (above povertyEffectFrom), 0..60 */
export function povertyExcess(ctx: Ctx, p: Province): number {
  return Math.max(0, (p.poverty ?? 0) - ctx.bal.population.povertyEffectFrom);
}

// ---------------------------------------------------------------------------------------------- pop-1 births and deaths

/** Pure: yearly natality and mortality of a province, with their parts. */
const sumParts = (o: Record<string, number>) => sortedIds(o).reduce((t, k) => t + o[k], 0);

/** spec 0.15.0 pur-3: the share of a province's people under a labour contract */
export function contractShare(p: Province): number {
  return p.contract && p.population > 0 ? Math.min(1, p.contract.n / p.population) : 0;
}

/** spec 0.15.0 pur-1..pur-4: the share of immigrants as it weighs on the tension (imi-4): the contracted weigh more */
export function tensionShare(ctx: Ctx, p: Province): number {
  return Math.min(1, immigrantShare(p) + contractShare(p) * (ctx.bal.population.purpose.laborTension - 1));
}

/** spec 0.15.0 pur-1: the world's median value per head (taxable output ÷ people), once per Ctx */
const medianMemo = new WeakMap<Ctx, number>();
function medianPerHead(ctx: Ctx): number {
  let m = medianMemo.get(ctx);
  if (m === undefined) {
    const xs: number[] = [];
    for (const pid of ctx.provinceIds()) {
      const p = ctx.s.provinces[pid];
      if (p.population > 1) xs.push(provinceTaxable(ctx, pid) / p.population);
    }
    xs.sort((a, b) => a - b);
    m = xs.length ? xs[Math.floor(xs.length / 2)] : 1;
    medianMemo.set(ctx, m);
  }
  return m;
}
/** spec 0.15.0 pur-1: the labour shortage of a province, 0..laborMax — rich work for few hands */
export function laborShortage(ctx: Ctx, pid: string): number {
  const p = ctx.s.provinces[pid];
  if (!p || p.population <= 0) return 0;
  const P = ctx.bal.population.purpose;
  const vpc = provinceTaxable(ctx, pid) / Math.max(0.1, p.population);
  const med = Math.max(1e-9, medianPerHead(ctx));
  return clamp(P.laborK * Math.log2(Math.max(1e-9, vpc / med)), 0, P.laborMax);
}

/** spec 0.15.0 pur-2: the purpose of a state's focus region (settle if none set) */
export function regionPurpose(ctx: Ctx, id: StateId, region: string): ImmigrationPurpose {
  return ctx.s.states[id]?.immigrationPolicy?.purpose?.[region] ?? 'settle';
}
/** the purpose arrivals in a province follow: a treaty's, or the focus region's (null: spontaneous) */
function arrivalPurpose(ctx: Ctx, pid: string, focus: Set<string>, override?: ImmigrationPurpose): ImmigrationPurpose | null {
  if (override) return override;
  if (!focus.has(pid)) return null;
  return regionPurpose(ctx, ctx.s.provinces[pid].owner, subregionOf(ctx, pid));
}

export function vitalRates(ctx: Ctx, pid: string): { birth: Parts; death: Parts } {
  const b = ctx.bal.population;
  const p = ctx.s.provinces[pid];
  const st = ctx.s.states[p.owner];
  const bp: Record<string, number> = { base: b.birthBase };
  bp['alfabetização'] = -b.birthLiteracy * p.literacy;
  if (p.industry) bp['indústria'] = -b.birthIndustry * p.industry;
  // the settler natality of the New World's open land (the Old World's empty steppe and bush did not boom)
  const frontier = newWorld(ctx, pid) ? Math.max(0, 1 - density(p) / b.frontierDensity) * (tropical(ctx, pid) ? b.frontierTropical : 1) : 0;
  if (frontier > 0) bp['fronteira'] = b.birthFrontier * frontier;
  if (st?.taxLevel === 'low') bp['imposto baixo'] = b.birthLowTax;
  const cult = b.birthCulture[p.culture];
  if (cult) bp['costumes'] = cult;
  // spec 0.15.0 pur-3: contract workers (single men, mostly) have fewer children
  const contracted = contractShare(p);
  if (contracted > 0) bp['contratados'] = -sumParts(bp) * contracted * (1 - b.purpose.laborBirth);
  const dp: Record<string, number> = { base: b.deathBase };
  dp['desenvolvimento'] = -b.deathPerDev * Math.min(b.deathDevCap, p.development);
  const health = st ? techBonus(ctx, p.owner, 'population') * b.healthTech : 0;
  if (health) dp['saúde pública'] = -health;
  if (st && ctx.atWar(p.owner)) dp['guerra'] = b.deathWar;
  if (p.controller !== p.owner) dp['ocupação'] = b.deathOccupied;
  // spec 0.10.0 gue-1: a year of hunger and disease after the land is laid waste
  if (p.devastatedAt !== undefined && ctx.turn - p.devastatedAt < 12) dp['devastação'] = ctx.bal.devastation.mortality;
  const pov = Math.max(0, (p.poverty ?? 0) - 20) / 80;
  if (pov > 0) dp['pobreza'] = b.deathPoverty * pov;
  const sum = (o: Record<string, number>) => Object.values(o).reduce((t, v) => t + v, 0);
  // the floor of mortality: even the healthiest country of 1914 buried more than 1% a year (an old population dies)
  return { birth: { value: Math.max(0.005, sum(bp)), parts: bp }, death: { value: Math.max(b.deathFloor, sum(dp)), parts: dp } };
}

/** spec 0.9.0 pop-7: a share of a province dies now (an epidemic, a famine); the deaths go to the next yearly record */
export function killShare(ctx: Ctx, pid: string, share: number): void {
  const p = ctx.s.provinces[pid];
  if (!p || share <= 0) return;
  const dead = p.population * share;
  p.population = r1(Math.max(0.1, p.population - dead));
  const st = ctx.s.states[p.owner];
  if (st) st.shockDeaths = r1((st.shockDeaths ?? 0) + dead);
}

// ---------------------------------------------------------------------------------------------- pop-3/4 migration

/** the share of a province that is a persecuted minority (another faith without tolerance, a culture not accepted) */
function persecutedShare(ctx: Ctx, p: Province): number {
  const st = ctx.s.states[p.owner];
  if (!st) return 0;
  const relTol = st.reforms.religious_tolerance ?? 0;
  const otherRel = 1 - (p.religions[st.stateReligion] ?? 0);
  const relPersecution = otherRel * (1 - st.tolerance / 100) * (relTol >= 2 ? 0.3 : 1);
  // in units of 1/10000 (shares keep 4 decimals) the sum is exact, whatever the key order
  let unaccepted = 0;
  for (const c in p.cultures) if (c !== st.primaryCulture && !st.acceptedCultures.includes(c)) unaccepted += Math.round(p.cultures[c] * 10000);
  return clamp(relPersecution + (unaccepted / 10000) * 0.3, 0, 1);
}

/** Pure: the yearly emigration share of a province, with its parts. */
export function emigrationRate(ctx: Ctx, pid: string): Parts {
  const b = ctx.bal.population;
  const p = ctx.s.provinces[pid];
  const st = ctx.s.states[p.owner];
  const parts: Record<string, number> = {};
  const pov = clamp(((p.poverty ?? 0) - b.emigrationPovertyFrom) / b.emigrationPovertySpan, 0, 1);
  if (pov > 0) parts['pobreza'] = b.emigrationMax * pov ** 1.5;
  if (p.unrest > 40) parts['agitação'] = b.emigrationUnrest;
  const pers = persecutedShare(ctx, p);
  if (pers > 0.02) parts['minorias perseguidas'] = b.emigrationPersecuted * pers;
  // spec 0.13.0 imi-5: letters from those who left and cheap passages — a literate people learns where the work is
  const info = clamp((p.literacy - b.policy.networkLiteracyFrom) / (1 - b.policy.networkLiteracyFrom), 0, 1);
  if (info > 0) parts['rede e passagens'] = b.policy.networkEmigration * info;
  // spec 0.14.0 imi-8: an immigration treaty pays the passages of the poor
  if (st && (p.poverty ?? 0) > b.policy.treatyPovertyFrom && treatyIndex(ctx).origins.has(p.owner)) parts['tratado de imigração'] = b.policy.treatyEmigration;
  let value = Object.values(parts).reduce((t, v) => t + v, 0);
  const [e0, eYear] = b.emigrationEra;
  value *= clamp(e0 + ((1 - e0) * (ctx.date.year - 1840)) / Math.max(1, eYear - 1840), e0, 1);
  if (st && (st.reforms.emigration ?? 1) === 0) value *= b.emigrationRestricted;
  return { value, parts };
}

export interface StateAgg {
  id: StateId;
  pop: number;
  dev: number;
  ind: number;
  area: number;
  lit: number;
  /** the share of the people living outside the tropics */
  temperate: number;
  /** the factors that depend on the destination alone (cached) */
  fixed?: { wage: number; land: number; size: number; tolerance: number };
  capital: [number, number];
  mult: number;
  /** spec 0.13.0 imi-2: the destination holds one of the state's focus provinces */
  focus?: boolean;
}

/** between the tropics: by the province's latitude, or the map's y where the content has none */
function tropical(ctx: Ctx, pid: string): boolean {
  const lat = base(ctx, pid)?.lat;
  if (lat !== undefined) return Math.abs(lat) < 23.5;
  const b = ctx.bal.population;
  return Math.abs((ctx.s.provinces[pid]?.centroid[1] ?? b.equatorY) - b.equatorY) < b.tropicY;
}

function aggregate(ctx: Ctx, id: StateId, provs: string[]): StateAgg | null {
  let pop = 0;
  let dev = 0;
  let ind = 0;
  let area = 0;
  let lit = 0;
  let temperate = 0;
  let mult = 1;
  for (const pid of provs) {
    const p = ctx.s.provinces[pid];
    pop += p.population;
    dev += p.development * p.population;
    ind += p.industry * p.population;
    lit += p.literacy * p.population;
    if (!tropical(ctx, pid)) temperate += p.population;
    area += p.area;
    if (p.attract && p.attract.until >= ctx.date.year) mult = Math.max(mult, p.attract.mult);
  }
  if (pop <= 0) return null;
  const cap = ctx.s.provinces[ctx.s.states[id]?.capital ?? provs[0]] ?? ctx.s.provinces[provs[0]];
  const focus = immigrationFocus(ctx, id);
  const inFocus = provs.filter((p) => focus.has(p));
  // spec 0.13.0 imi-2: arrivals go to the focus provinces, so their climate is the one the emigrant weighs
  const fPop = inFocus.reduce((t, p) => t + ctx.s.provinces[p].population, 0);
  const fTemp = inFocus.filter((p) => !tropical(ctx, p)).reduce((t, p) => t + ctx.s.provinces[p].population, 0);
  const temp = fPop > 0 ? Math.max(temperate / pop, fTemp / fPop) : temperate / pop;
  return { id, pop, dev: dev / pop, ind: ind / pop, lit: lit / pop, temperate: temp, area, capital: cap.centroid, mult, focus: inFocus.length > 0 };
}

/** the settler lands of a state: its provinces outside its home area with room to spare */
function overseas(ctx: Ctx, id: StateId): string[] {
  const home = homeArea(ctx, id);
  const b = ctx.bal.population;
  return ctx.provincesOf(id).filter((pid) => density(ctx.s.provinces[pid]) < b.frontierDensity && provinceDef(ctx, pid).area !== home);
}

const groupCache = new WeakMap<object, Map<string, string>>();
export function groupOf(ctx: Ctx, c: CultureId): string | undefined {
  let m = groupCache.get(ctx.content);
  if (!m) groupCache.set(ctx.content, (m = new Map(ctx.content.cultures.map((x) => [x.id, ctx.bal.population.groupAlias[x.group] ?? x.group]))));
  return m.get(c);
}

/** spec 0.14.0 imi-6: open, or a list of preferred countries of origin. No rule names a country, a people or a
 *  continent: a state that never chose has the list its ties give it (defaultPreferList) where its law of immigration
 *  starts open, and no list elsewhere. */
export function immigrationPrefer(ctx: Ctx, id: StateId): 'open' | 'list' {
  return preferList(ctx, id).length ? 'list' : 'open';
}
const listCache = new WeakMap<Ctx, Map<StateId, StateId[]>>();
/** the preferred countries of origin of a state, live ones only (empty: open) */
export function preferList(ctx: Ctx, id: StateId): StateId[] {
  let m = listCache.get(ctx);
  if (!m) listCache.set(ctx, (m = new Map()));
  const hit = m.get(id);
  if (hit) return hit;
  const st = ctx.s.states[id];
  const pol = st?.immigrationPolicy;
  let out: StateId[];
  if (!st) out = [];
  else if (pol?.prefer === 'open') out = [];
  else if (pol?.prefer === 'list') out = (pol.from ?? []).filter((x) => x !== id && ctx.exists(x));
  // a 0.13.0 save ('european', 'kin') and a state that never chose: by its ties, where immigration is open
  else out = pol || (st.reforms.immigration ?? 1) >= 2 ? defaultPreferList(ctx, id) : [];
  m.set(id, out);
  return out;
}
/** imi-6: the countries a state is tied to — the same language group, the same faith, the old metropole — weighted by the
 *  square root of their people, the first preferMax with at least one tie */
export function defaultPreferList(ctx: Ctx, id: StateId): StateId[] {
  const b = ctx.bal.population.policy;
  const D = ctx.s.states[id];
  if (!D) return [];
  const g = groupOf(ctx, D.primaryCulture);
  const scored: { x: StateId; v: number }[] = [];
  for (const x of ctx.liveStates()) {
    const S = ctx.s.states[x];
    if (x === id || S.flags.native !== undefined || S.tier === 'insurgent' || S.flags.rebel) continue;
    let tie = 1;
    if (g && groupOf(ctx, S.primaryCulture) === g) tie *= b.tieGroup;
    if (S.stateReligion === D.stateReligion) tie *= b.tieReligion;
    if (D.flags.metropole === x || D.overlord === x) tie *= b.tieMetropole;
    if (tie <= 1) continue;
    scored.push({ x, v: Math.sqrt(Math.max(0, ctx.population(x))) * tie });
  }
  return scored.sort((a, c) => c.v - a.v || (a.x < c.x ? -1 : 1)).slice(0, b.preferMax).map((e) => e.x);
}
/** imi-6/imi-8: the factor of a destination's preference on the people of a source (an immigration treaty counts as
 *  preferred, and pulls more) */
export function preferFactor(ctx: Ctx, dest: StateId, src: StateId): number {
  const b = ctx.bal.population.policy;
  if (immigrationTreaty(ctx, dest, src)) return b.preferBonus * b.treatyPull;
  const list = preferList(ctx, dest);
  if (!list.length) return 1;
  return list.includes(src) ? b.preferBonus : b.preferOthers;
}

const treatyCache = new WeakMap<Ctx, { pair: Map<string, Treaty>; origins: Set<StateId> }>();
function treatyIndex(ctx: Ctx) {
  let x = treatyCache.get(ctx);
  if (!x) {
    x = { pair: new Map(), origins: new Set() };
    for (const t of ctx.s.diplomacy.treaties)
      if (t.type === 'immigration' && t.immigration && ctx.exists(t.members[0]) && ctx.exists(t.members[1])) {
        x.pair.set(`${t.members[0]}>${t.members[1]}`, t);
        x.origins.add(t.members[1]);
      }
    treatyCache.set(ctx, x);
  }
  return x;
}
/** imi-8: the immigration treaty by which `dest` receives the people of `src` */
export function immigrationTreaty(ctx: Ctx, dest: StateId, src: StateId): Treaty | undefined {
  return treatyIndex(ctx).pair.get(`${dest}>${src}`);
}

/** imi-7: the provinces a state holds in its focus regions (a 0.13.0 save's focus provinces count as their regions) */
export function immigrationFocus(ctx: Ctx, id: StateId): Set<string> {
  const out = new Set<string>();
  for (const r of focusRegions(ctx, id)) for (const pid of subregionProvinces(ctx, r)) if (ctx.s.provinces[pid]?.owner === id) out.add(pid);
  return out;
}
/** imi-7: the focus regions of a state where it still holds land */
export function focusRegions(ctx: Ctx, id: StateId): string[] {
  const mine = new Set(ctx.provincesOf(id).map((p) => subregionOf(ctx, p)));
  const out: string[] = [];
  for (const f of ctx.s.states[id]?.immigrationPolicy?.focus ?? []) {
    const r = ctx.s.provinces[f] ? subregionOf(ctx, f) : f;
    if (mine.has(r) && !out.includes(r)) out.push(r);
  }
  return out;
}
/** imi-4: the share of a province's people who came from abroad */
export function immigrantShare(p: Province): number {
  // in key order: a float sum must not depend on the order the cultures were inserted
  let s = 0;
  if (p.immigrant) for (const c of sortedIds(p.immigrant)) s += p.immigrant[c];
  return Math.min(1, s);
}

/** Pure: how much a destination pulls people from a source (0 = closed, at war, too small) */
export function attraction(ctx: Ctx, src: StateId, dest: StateAgg, overseasOf?: StateId): number {
  return pull(ctx, src, dest, overseasOf, false).value;
}

/** Pure: the pull and its factors (pt-BR keys; a product, 1 = neutral), for the "why" of a destination */
export function attractionParts(ctx: Ctx, src: StateId, dest: StateAgg, overseasOf?: StateId): Parts {
  return pull(ctx, src, dest, overseasOf, true);
}

function destFixed(ctx: Ctx, dest: StateAgg, D: { tolerance: number }): NonNullable<StateAgg['fixed']> {
  const b = ctx.bal.population;
  // the wage: development, industry and schooling (the literate New World paid more than the plantation)
  let base = (dest.dev / 8) * (1 + 0.15 * dest.ind) * (0.5 + dest.lit);
  // spec 0.10.0 pib-9: the income per head of the destination enters the wage (blended with the 0.9.0 proxy)
  if (ctx.bal.features.gdp) {
    const g = ctx.bal.gdp;
    base = Math.pow(base, 1 - g.migrationBlend) * Math.pow(Math.max(0.05, wageIndex(ctx, dest.id) * g.migrationScale), g.migrationBlend);
  }
  const wage = base ** b.wageExp;
  const dens = dest.pop / Math.max(1, dest.area);
  const land = (1 + b.landWeight * Math.max(0, 1 - dens / 0.03)) / (1 + dens / b.crowdDensity);
  // a large country takes more people than a small one with the same wage
  const size = clamp((dest.pop / 1000) ** b.destSizeExp, 0.5, b.destSizeCap);
  const tolerance = 0.6 + (D.tolerance / 100) * 0.8;
  return { wage, land, size, tolerance };
}

function pull(ctx: Ctx, src: StateId, dest: StateAgg, overseasOf: StateId | undefined, withParts: boolean): Parts {
  const b = ctx.bal.population;
  const S = ctx.s.states[src];
  const D = ctx.s.states[dest.id];
  if (!S || !D) return { value: 0, parts: {} };
  const own = overseasOf === src;
  if (!own && (dest.pop < b.minDestination || D.flags.native !== undefined || D.tier === 'insurgent' || ctx.atWarWith(src, dest.id))) return { value: 0, parts: {} };
  // what depends on the destination alone, once per aggregate (a year's destinations are built once)
  const st = (dest.fixed ??= destFixed(ctx, dest, D));
  const { wage, land, size, tolerance } = st;
  const lvl = D.reforms.immigration ?? 1;
  let law = b.immigrationLaw[lvl] ?? 0.5;
  if (lvl === 1 && D.stateReligion !== S.stateReligion) law = b.immigrationLaw[0];
  if (own) law = 1;
  const sg = groupOf(ctx, S.primaryCulture);
  const sameGroup = sg && sg === groupOf(ctx, D.primaryCulture) ? b.sameGroup : 1;
  const sameRel = S.stateReligion === D.stateReligion ? b.sameReligion : 1;
  const realm = own || D.overlord === src || S.overlord === dest.id || (D.overlord && D.overlord === S.overlord) ? b.sameRealm : 1;
  const sc = ctx.s.provinces[S.capital]?.centroid ?? dest.capital;
  const d = Math.hypot(sc[0] - dest.capital[0], sc[1] - dest.capital[1]);
  const [d0, d1] = b.distance;
  const span = d0 + ((d1 - d0) * clamp(ctx.date.year - 1840, 0, 40)) / 40;
  const near = 1 / (1 + d / span);
  // people from the temperate lands went to the temperate lands (the United States, the Plata, the Dominions)
  const climate = !tropical(ctx, S.capital) ? b.tropicalPull + (1 - b.tropicalPull) * dest.temperate : 1;
  // spec 0.13.0 imi-1/imi-2: whom the destination prefers, and the passage it pays to its focus provinces
  const prefer = own ? 1 : preferFactor(ctx, dest.id, src);
  const focus = dest.focus ? ctx.bal.population.policy.focusPull : 1;
  // spec 0.16.0 let-1: last year's letters home from this destination
  const letters = own ? 1 : (ctx.s.chain?.[`${dest.id}|${src}`] ?? 1);
  const value = wage * land * size * climate * tolerance * law * sameGroup * sameRel * realm * near * dest.mult * prefer * focus * letters;
  if (!withParts) return { value, parts: {} };
  const parts: Record<string, number> = { salário: wage, terra: land, tamanho: size, clima: climate, tolerância: tolerance, 'lei de imigração': law, língua: sameGroup, fé: sameRel, laços: realm, distância: near, 'corrida do ouro': dest.mult, preferência: prefer, 'foco de imigração': focus, cartas: letters };
  for (const k of Object.keys(parts)) parts[k] = Math.round(parts[k] * 100) / 100;
  return { value, parts };
}

export interface Destination {
  id: StateId;
  agg: StateAgg;
  provs: string[];
  overseas: boolean;
}

/** every destination of the year: each state's home (its provinces in its home area) and its settler lands overseas, apart
 *  (Canada and Australia pull as empty land, Britain as Britain) */
export function destinations(ctx: Ctx): Destination[] {
  const out: Destination[] = [];
  for (const id of ctx.liveStates()) {
    const home = homeArea(ctx, id);
    const all = ctx.provincesOf(id);
    const mine = all.filter((pid) => provinceDef(ctx, pid).area === home);
    const a = aggregate(ctx, id, mine.length ? mine : all);
    if (a) out.push({ id, agg: a, provs: mine.length ? mine : all, overseas: false });
    const far = overseas(ctx, id);
    const o = far.length ? aggregate(ctx, id, far) : null;
    if (o) out.push({ id, agg: o, provs: far, overseas: true });
  }
  return out;
}

/** the top destinations of a source's emigrants, with their pull */
export function topDestinations(ctx: Ctx, src: StateId, dests: Destination[] = destinations(ctx), withParts = true): { id: StateId; a: number; provs: string[]; overseas: boolean; parts: Record<string, number> }[] {
  const cands = [];
  for (const d of dests) {
    if (d.id === src && !d.overseas) continue;
    const r = pull(ctx, src, d.agg, d.overseas ? d.id : undefined, withParts);
    if (r.value > 0) cands.push({ id: d.id, a: r.value, provs: d.provs, overseas: d.overseas, parts: r.parts });
  }
  cands.sort((x, y) => y.a - x.a || (x.id < y.id ? -1 : x.id > y.id ? 1 : x.provs[0] < y.provs[0] ? -1 : 1));
  const top = cands.slice(0, ctx.bal.population.destinations);
  // spec 0.14.0 imi-8: a destination bound by an immigration treaty is always among them
  if (treatyIndex(ctx).origins.has(src))
    for (const c of cands.slice(top.length)) if (!c.overseas && immigrationTreaty(ctx, c.id, src)) top.push(c);
  return top;
}

// ---------------------------------------------------------------------------------------------- moving people

type Mix = Record<string, number>;
function addMix(into: Mix, from: Record<string, number>, k: number): void {
  for (const c in from) into[c] = (into[c] ?? 0) + from[c] * k;
}
/** a sum of counts that does not depend on the key order of the mix (floating sums do; a save's order must not count) */
function mixTotal(m: Mix): number {
  let t = 0;
  for (const k of Object.keys(m).sort()) t += m[k];
  return t;
}

/** removes `amount` (thousands) carrying the culture mix `cult` and religion mix `rel` (counts) */
function removePeople(p: Province, cult: Mix, rel: Mix): void {
  const total = mixTotal(cult);
  if (total <= 0) return;
  const old = p.population;
  const now = Math.max(0.1, old - total);
  reshare(p.cultures, old, now, cult, -1);
  reshare(p.religions, old, now, rel, -1);
  if (p.immigrant) reshare(p.immigrant, old, now, {}, -1, true);
  p.population = r1(now);
}

/** adds people with their culture and religion; `immig`: the part of them come from abroad (they assimilate) */
function addPeople(p: Province, cult: Mix, rel: Mix, immig: Mix | null): void {
  const total = mixTotal(cult);
  if (total <= 0) return;
  const old = p.population;
  const now = old + total;
  reshare(p.cultures, old, now, cult, 1);
  reshare(p.religions, old, now, rel, 1);
  if (immig) {
    p.immigrant ??= {};
    reshare(p.immigrant, old, now, immig, 1, true);
  } else if (p.immigrant) reshare(p.immigrant, old, now, NONE, 1, true);
  if (p.immigrant) for (const c in p.immigrant) if (!(c in p.cultures)) delete p.immigrant[c];
  p.population = r1(now);
}
const NONE: Mix = {};
/** the smallest culture or religion share a province keeps */
const MIN_SHARE = 0.002;

/** shares of `old` people become shares of `now`, plus (sign 1) or minus (sign −1) the counts in `delta` */
function reshare(shares: Record<string, number>, old: number, now: number, delta: Mix, sign: 1 | -1, partial = false): void {
  // hot (every move of people, every year): no temporary sets, arrays or closures
  for (const k in shares) {
    const v = Math.round((Math.max(0, shares[k] * old + sign * (delta[k] ?? 0)) / now) * 10000) / 10000;
    if (v > 0) shares[k] = v;
    else delete shares[k];
  }
  for (const k in delta) {
    if (k in shares) continue;
    const v = Math.round((Math.max(0, sign * delta[k]) / now) * 10000) / 10000;
    if (v > 0) shares[k] = v;
  }
  if (partial) return;
  // a share under minShare is folded away (dozens of crumbs of every culture in every port slowed every monthly loop)
  const min = MIN_SHARE;
  for (const k in shares) if (shares[k] < min) delete shares[k];
  // in units of 1/10000 the sum is exact, whatever the key order
  let sum = 0;
  for (const k in shares) sum += Math.round(shares[k] * 10000);
  if (sum > 0 && sum !== 10000) for (const k in shares) shares[k] = Math.round((shares[k] * 10000 * 10000) / sum) / 10000;
}

function majority(shares: Record<string, number>, fallback: string): string {
  let best = fallback;
  let v = -1;
  // the largest share; on a tie, the first id in order (no sort: this runs for every province every year)
  for (const k in shares) {
    const x = shares[k];
    if (x > v || (x === v && k < best)) {
      best = k;
      v = x;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------- the year

interface Ledger {
  births: number;
  deaths: number;
  emig: number;
  immig: number;
  internal: number;
  shock: number;
  dest: Record<StateId, number>;
  orig: Record<StateId, number>;
}

/** spec 0.9.0: the demographic year, run in January (replaces the old growth rule) */
export function populationYearly(ctx: Ctx): void {
  const b = ctx.bal.population;
  const rng = ctx.rng('population');
  const ledger: Record<StateId, Ledger> = {};
  const L = (id: StateId) => (ledger[id] ??= { births: 0, deaths: 0, emig: 0, immig: 0, internal: 0, shock: 0, dest: {}, orig: {} });
  // pop-7: the shocks since the last record
  for (const id of sortedIds(ctx.s.states)) {
    const st = ctx.s.states[id];
    if (st.shockDeaths) {
      L(id).deaths += st.shockDeaths;
      L(id).shock += st.shockDeaths;
      delete st.shockDeaths;
    }
  }

  // pop-2 and pop-1: poverty drifts, then births and deaths
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    const target = povertyTarget(ctx, pid).value;
    p.poverty = r1((p.poverty ?? target) + (target - (p.poverty ?? target)) * b.povertyDrift);
    const v = vitalRates(ctx, pid);
    const births = p.population * v.birth.value * rng.noise(b.noise);
    const deaths = p.population * v.death.value;
    p.population = r1(Math.max(0.1, p.population + births - deaths));
    const l = L(p.owner);
    l.births += births;
    l.deaths += deaths;
  }

  // pop-3/pop-4: each state's emigrants, by province, carrying the province's culture and religion mix
  const live = ctx.liveStates();
  const dests = destinations(ctx);
  // the arrival provinces of each destination, once a year (they do not depend on where people come from)
  const arrivalCache = new Map<string, { pid: string; w: number }[]>();
  const focusCache = new Map<StateId, Set<string>>();
  const focusOf = (id: StateId) => {
    let f = focusCache.get(id);
    if (!f) focusCache.set(id, (f = immigrationFocus(ctx, id)));
    return f;
  };
  // spec 0.15.0 pur-3/pur-4: contracts that end (some go home), technicians who blend in
  contractsYearly(ctx);
  const pending: Pending = {};
  for (const src of live) {
    const provs = ctx.provincesOf(src);
    const cult: Mix = {};
    const rel: Mix = {};
    let total = 0;
    for (const pid of provs) {
      const p = ctx.s.provinces[pid];
      const rate = emigrationRate(ctx, pid).value;
      if (rate <= 0) continue;
      const n = p.population * rate;
      // fewer than ten people: not worth moving (and the hot path stays light)
      if (n < 0.01) continue;
      const c: Mix = {};
      const r: Mix = {};
      addMix(c, p.cultures, n);
      addMix(r, p.religions, n);
      removePeople(p, c, r);
      addMix(cult, c, 1);
      addMix(rel, r, 1);
      total += n;
    }
    if (total <= 0) continue;
    // the destinations: the most attractive states, and the state's own settler lands overseas
    const top = topDestinations(ctx, src, dests, false);
    const sum = top.reduce((t, x) => t + x.a, 0);
    if (sum <= 0) {
      // nowhere to go: the people stay (put back in the capital)
      const cap = ctx.s.provinces[ctx.s.states[src].capital];
      if (cap) addPeople(cap, cult, rel, null);
      continue;
    }
    L(src).emig += total;
    for (const t of top) {
      const k = t.a / sum;
      // spec 0.14.0 imi-8: the people of a treaty go to its region, all of its provinces the destination holds
      const treaty = t.id !== src && !t.overseas ? immigrationTreaty(ctx, t.id, src) : undefined;
      const key = treaty ? `${t.id}:treaty:${treaty.id}` : `${t.id}:${t.provs[0]}`;
      let arrivals = arrivalCache.get(key);
      if (!arrivals) arrivalCache.set(key, (arrivals = treaty ? treatyArrivals(ctx, t.id, treaty) ?? arrivalProvinces(ctx, t.id, t.provs) : arrivalProvinces(ctx, t.id, t.provs)));
      if (treaty?.immigration) treaty.immigration.arrived = Math.round((treaty.immigration.arrived + total * k) * 1000) / 1000;
      const wsum = arrivals.reduce((s2, x) => s2 + x.w, 0);
      for (const ar of arrivals) {
        // gathered, then added once per province after every state has sent its people (all leave at the same time)
        const q = (pending[ar.pid] ??= { cult: {}, rel: {}, imm: null });
        addMix(q.cult, cult, (k * ar.w) / wsum);
        addMix(q.rel, rel, (k * ar.w) / wsum);
        if (t.id !== src) {
          addMix((q.imm ??= {}), cult, (k * ar.w) / wsum);
          // spec 0.15.0 pur-3/pur-4: the purpose of the focus region, or of the treaty, they came by
          const pur = treaty ? treaty.immigration?.purpose ?? 'settle' : arrivalPurpose(ctx, ar.pid, focusOf(t.id));
          const n = (total * k * ar.w) / wsum;
          if (pur === 'labor') (q.labor ??= {})[src] = (q.labor[src] ?? 0) + n;
          else if (pur === 'tech') q.tech = (q.tech ?? 0) + n;
        }
      }
      if (t.id !== src) {
        L(src).dest[t.id] = (L(src).dest[t.id] ?? 0) + total * k;
        L(t.id).immig += total * k;
        L(t.id).orig[src] = (L(t.id).orig[src] ?? 0) + total * k;
      } else L(src).internal += total * k;
    }
  }

  // spec 0.13.0 imi-3: a province takes at most intakeCap of its people a year; the rest goes on to the state's other
  // provinces with room (by arrival weight), and what fits nowhere goes by population
  spreadArrivals(ctx, pending);
  // imi-4: who had a majority of immigrants before the year's arrivals (for the notice)
  const wasEnclave = new Set(ctx.provincesOf(ctx.player).filter((pid) => immigrantShare(ctx.s.provinces[pid]) > 0.5));
  for (const pid of Object.keys(pending).sort()) {
    const p = ctx.s.provinces[pid];
    const q = pending[pid];
    addPeople(p, q.cult, q.rel, q.imm);
    // spec 0.15.0 pur-3: the contract workers, by origin; pur-4: the technicians join the state's stock
    if (q.labor)
      for (const o of sortedIds(q.labor)) {
        if (q.labor[o] < 1e-4) continue;
        const c = (p.contract ??= { n: 0, from: {} });
        c.from[o] = Math.round(((c.from[o] ?? 0) + q.labor[o]) * 1000) / 1000;
        c.n = Math.round((c.n + q.labor[o]) * 1000) / 1000;
      }
    if (q.tech && q.tech > 1e-4) {
      const st = ctx.s.states[p.owner];
      st.technicians = Math.round(((st.technicians ?? 0) + q.tech) * 1000) / 1000;
    }
  }
  remittancesYearly(ctx);

  // pop-5: the rural exodus, inside each state
  for (const id of live) L(id).internal += ruralExodus(ctx, id);

  // pop-4: the immigrant share assimilates into the state's culture
  for (const pid of ctx.provinceIds()) assimilate(ctx, pid);

  // majorities follow the shares
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    p.culture = majority(p.cultures, p.culture);
    p.religion = majority(p.religions, p.religion) as ReligionId;
  }
  // imi-4: a province of the player where the immigrants became the majority
  for (const pid of ctx.provincesOf(ctx.player))
    if (!wasEnclave.has(pid) && immigrantShare(ctx.s.provinces[pid]) > 0.5) ctx.ticker(`Tensão nativista em ${ctx.provinceName(pid)}: os imigrantes já são maioria.`, { kind: 'province', id: pid }, 2);

  // pop-8: the record
  for (const id of live) {
    const st = ctx.s.states[id];
    const l = L(id);
    const provs = ctx.provincesOf(id);
    const pop = provs.reduce((t, pid) => t + ctx.s.provinces[pid].population, 0);
    const pov = pop > 0 ? provs.reduce((t, pid) => t + (ctx.s.provinces[pid].poverty ?? 0) * ctx.s.provinces[pid].population, 0) / pop : 0;
    const top5 = (o: Record<StateId, number>): [StateId, number][] =>
      Object.entries(o)
        .sort((a, c) => c[1] - a[1] || (a[0] < c[0] ? -1 : 1))
        .slice(0, 5)
        .map(([k, v]) => [k, Math.round(v)]);
    const row: DemographyYear = { year: ctx.date.year, pop: Math.round(pop), births: Math.round(l.births), deaths: Math.round(l.deaths), emig: Math.round(l.emig), immig: Math.round(l.immig), internal: Math.round(l.internal), poverty: Math.round(pov), dest: top5(l.dest), orig: top5(l.orig), ...(l.shock >= 1 ? { shock: Math.round(l.shock) } : {}) };
    const hist = (st.demography ??= []);
    if (hist.at(-1)?.year === row.year) hist[hist.length - 1] = row;
    else hist.push(row);
    if (hist.length > b.historyYears) hist.splice(0, hist.length - b.historyYears);
  }
}

/** spec 0.9.0 pop-5: the poor agrarian provinces send people to the industrial ones of the same state (the state's
 *  population does not change); returns how many moved */
/** pib-9: the industry wage over the farm wage in a state, as a factor on the exodus (1 at a ratio of 2) */
function wageGap(ctx: Ctx, id: StateId): number {
  return clamp(stateWageGap(ctx, id) / 2, 0.5, 1.5);
}

export function ruralExodus(ctx: Ctx, id: StateId): number {
  const b = ctx.bal.population;
  const provs = ctx.provincesOf(id);
  const recv = provs.filter((pid) => ctx.s.provinces[pid].industry >= b.internalIndustry);
  if (!recv.length) return 0;
  const rw = recv.map((pid) => ctx.s.provinces[pid].industry * ctx.s.provinces[pid].development);
  const rsum = rw.reduce((t, v) => t + v, 0);
  const cult: Mix = {};
  const rel: Mix = {};
  let moved = 0;
  for (const pid of provs) {
    const p = ctx.s.provinces[pid];
    if (p.industry >= b.internalIndustry) continue;
    // spec 0.10.0 pib-9: the farm leaves for the factory as far as the wage there is higher
    const gap = ctx.bal.features.gdp ? wageGap(ctx, id) : 1;
    const k = clamp(((p.poverty ?? 0) - b.internalPovertyFrom) / 40, 0, 1) * b.internalMax * gap;
    if (k <= 0) continue;
    const n = p.population * k;
    const c: Mix = {};
    const r: Mix = {};
    addMix(c, p.cultures, n);
    addMix(r, p.religions, n);
    removePeople(p, c, r);
    addMix(cult, c, 1);
    addMix(rel, r, 1);
    moved += n;
  }
  if (moved <= 0) return 0;
  recv.forEach((pid, i) => {
    const c: Mix = {};
    const r: Mix = {};
    addMix(c, cult, rw[i] / rsum);
    addMix(r, rel, rw[i] / rsum);
    addPeople(ctx.s.provinces[pid], c, r, null);
  });
  return moved;
}

/** the provinces of a destination that take the arrivals: the most developed with room, gold rushes first */
export function arrivalWeight(ctx: Ctx, pid: string, focus: Set<string>, purpose?: ImmigrationPurpose): number {
  const p = ctx.s.provinces[pid];
  const room = 1 + 2 * Math.max(0, 1 - density(p) / 0.03);
  const gold = p.attract && p.attract.until >= ctx.date.year ? p.attract.mult : 1;
  // spec 0.13.0 imi-2: the focus provinces take the arrivals first
  let f = focus.has(pid) || purpose ? ctx.bal.population.policy.focusArrival : 1;
  // spec 0.15.0 pur-2: labour goes where hands are short; technicians, few, where there is industry
  const P = ctx.bal.population.purpose;
  const pur = arrivalPurpose(ctx, pid, focus, purpose);
  if (pur === 'labor') f *= 1 + P.laborPull * laborShortage(ctx, pid);
  else if (pur === 'tech') f *= P.techArrivals * (1 + p.industry);
  return Math.max(0.1, p.development) * room * gold * f * (p.controller === p.owner ? 1 : 0.1);
}
function arrivalProvinces(ctx: Ctx, id: StateId, provs: string[]): { pid: string; w: number }[] {
  const b = ctx.bal.population;
  const focus = immigrationFocus(ctx, id);
  return provs
    .map((pid) => ({ pid, w: arrivalWeight(ctx, pid, focus) }))
    .sort((a, c) => c.w - a.w || (a.pid < c.pid ? -1 : 1))
    .slice(0, b.arrivalProvinces);
}

/** imi-8: the provinces of a treaty's region the destination holds, weighted as focus provinces (null: none left) */
function treatyArrivals(ctx: Ctx, id: StateId, t: Treaty): { pid: string; w: number }[] | null {
  const all = new Set([...immigrationFocus(ctx, id), ...subregionProvinces(ctx, t.immigration!.region)]);
  const list = subregionProvinces(ctx, t.immigration!.region)
    .filter((pid) => ctx.s.provinces[pid]?.owner === id)
    .map((pid) => ({ pid, w: arrivalWeight(ctx, pid, all, t.immigration!.purpose ?? 'settle') }));
  return list.length ? list : null;
}

export type Pending = Record<string, { cult: Mix; rel: Mix; imm: Mix | null; labor?: Mix; tech?: number }>;
/** spec 0.13.0 imi-3: the year's arrivals over a province's cap move on to the owner's other provinces */
export function spreadArrivals(ctx: Ctx, pending: Pending): void {
  const capShare = ctx.bal.population.policy.intakeCap;
  const total = (m: Mix) => sortedIds(m).reduce((t, k) => t + m[k], 0);
  const byOwner = new Map<StateId, string[]>();
  for (const pid of Object.keys(pending).sort()) {
    const o = ctx.s.provinces[pid].owner;
    if (!byOwner.has(o)) byOwner.set(o, []);
    byOwner.get(o)!.push(pid);
  }
  for (const [owner, pids] of byOwner) {
    // the overflow of each province, as a pooled mix
    const pool = { cult: {} as Mix, rel: {} as Mix, imm: {} as Mix };
    let over = 0;
    for (const pid of pids) {
      const q = pending[pid];
      const n = total(q.cult);
      const imm = q.imm ? total(q.imm) : 0;
      const cap = ctx.s.provinces[pid].population * capShare;
      if (imm <= cap || imm <= 0) continue;
      const k = (imm - cap) / imm;
      // spec 0.15.0 pur-3/pur-4: those who move on lose their contract (they go where nobody hired them)
      if (q.labor) for (const o of sortedIds(q.labor)) q.labor[o] *= 1 - k;
      if (q.tech) q.tech *= 1 - k;
      // only the immigrants are capped; the state's own people moving overseas are not
      const kc = (k * imm) / Math.max(1e-9, n);
      for (const c of sortedIds(q.cult)) {
        pool.cult[c] = (pool.cult[c] ?? 0) + q.cult[c] * kc;
        q.cult[c] *= 1 - kc;
      }
      for (const r of sortedIds(q.rel)) {
        pool.rel[r] = (pool.rel[r] ?? 0) + q.rel[r] * kc;
        q.rel[r] *= 1 - kc;
      }
      for (const c of sortedIds(q.imm!)) {
        pool.imm[c] = (pool.imm[c] ?? 0) + q.imm![c] * k;
        q.imm![c] *= 1 - k;
      }
      over += imm - cap;
    }
    if (over <= 0) continue;
    const focus = immigrationFocus(ctx, owner);
    const all = ctx.provincesOf(owner);
    const room = all
      .map((pid) => {
        const already = pending[pid]?.imm ? total(pending[pid].imm!) : 0;
        return { pid, room: Math.max(0, ctx.s.provinces[pid].population * capShare - already), w: arrivalWeight(ctx, pid, focus) };
      })
      .filter((x) => x.room > 0);
    const give = (pid: string, k: number) => {
      const q = (pending[pid] ??= { cult: {}, rel: {}, imm: null });
      addMix(q.cult, pool.cult, k);
      addMix(q.rel, pool.rel, k);
      addMix((q.imm ??= {}), pool.imm, k);
    };
    let left = over;
    // by weight, each up to its room
    const wsum = room.reduce((t, x) => t + x.w, 0);
    for (const x of room) {
      if (left <= 0) break;
      const want = Math.min(x.room, (over * x.w) / Math.max(1e-9, wsum));
      if (want <= 0) continue;
      give(x.pid, want / over);
      left -= want;
    }
    // what fits nowhere: by population over the whole state
    if (left > 1e-6) {
      const pop = all.reduce((t, pid) => t + ctx.s.provinces[pid].population, 0);
      for (const pid of all) give(pid, ((left / over) * ctx.s.provinces[pid].population) / Math.max(1e-9, pop));
    }
  }
}

/** Pure: the yearly assimilation rate of the immigrant share in a province, with its parts */
export function assimilationRate(ctx: Ctx, pid: string, culture: CultureId): Parts {
  const b = ctx.bal.population;
  const p = ctx.s.provinces[pid];
  const st = ctx.s.states[p.owner];
  const parts: Record<string, number> = { tempo: b.assimilateBase };
  if (st) {
    const edu = st.reforms.public_education ?? 0;
    if (edu) parts['escola'] = (b.assimilateEducation * edu) / 3;
    const tol = st.reforms.religious_tolerance ?? 0;
    if (tol) parts['tolerância'] = (b.assimilateTolerance * tol) / 3;
    if (st.acceptedCultures.includes(culture)) parts['cultura aceita'] = b.assimilateAccepted;
    // spec 0.17.0 leg-1: the citizenship law speeds or slows it
    const la = lawFxOf(ctx, p.owner, 'assimilation');
    if (la) parts['lei de cidadania'] = (Object.values(parts).reduce((t, v) => t + v, 0) * la) / 100;
  }
  let value = Object.values(parts).reduce((t, v) => t + v, 0);
  // spec 0.13.0 imi-4: where the immigrants are the majority, they live among their own (an enclave)
  const share = immigrantShare(p);
  if (share > 0.5) {
    const k = Math.max(b.policy.enclaveMin, 1 - 2 * (share - 0.5));
    parts['enclave'] = -value * (1 - k);
    value *= k;
  }
  return { value, parts };
}

function assimilate(ctx: Ctx, pid: string): void {
  const p = ctx.s.provinces[pid];
  const st = ctx.s.states[p.owner];
  if (!p.immigrant || !st) return;
  const primary = st.primaryCulture;
  for (const c of sortedIds(p.immigrant)) {
    if (c === primary) {
      delete p.immigrant[c];
      continue;
    }
    const share = Math.min(p.immigrant[c], p.cultures[c] ?? 0);
    const x = Math.round(share * assimilationRate(ctx, pid, c).value * 10000) / 10000;
    if (x <= 0) continue;
    p.immigrant[c] = Math.round((p.immigrant[c] - x) * 10000) / 10000;
    p.cultures[c] = Math.round(((p.cultures[c] ?? 0) - x) * 10000) / 10000;
    p.cultures[primary] = Math.round(((p.cultures[primary] ?? 0) + x) * 10000) / 10000;
    if (p.cultures[c] <= 0) delete p.cultures[c];
    if (p.immigrant[c] <= 0.0005) delete p.immigrant[c];
  }
  if (p.immigrant && !Object.keys(p.immigrant).length) delete p.immigrant;
}

/** spec 0.9.0 pop-6: the starting levels of the two laws, by where the state is (content may override) */
export function defaultPopulationLaws(ctx: Ctx): void {
  for (const id of sortedIds(ctx.s.states)) {
    const st = ctx.s.states[id];
    if (!st || st.dead) continue;
    const area = homeArea(ctx, id);
    st.reforms.immigration ??= NEW_WORLD.has(area) ? 2 : 1;
    st.reforms.emigration ??= ctx.bal.population.closedEmigration.includes(id) ? 0 : 1;
  }
}

/** spec 0.9.0: a save without poverty starts each province at its target */
export function seedPoverty(ctx: Ctx): void {
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    if (p.poverty === undefined) p.poverty = r1(povertyTarget(ctx, pid).value);
  }
}

// ---------------------------------------------------------------------------------------------- spec 0.12.0 dsl-2

/**
 * Settlement: up to `thousands` people of `from`'s primary culture and state religion leave its core provinces (in
 * proportion to how many of them live in each) and settle in `to`. Settlers are not immigrants: they keep their
 * culture (a colony of settlers, not a share that assimilates). Nobody is created: what arrives is what left.
 * Returns the thousands moved.
 */
export function settlePeople(ctx: Ctx, from: StateId, to: string, thousands: number): number {
  const st = ctx.s.states[from];
  const dest = ctx.s.provinces[to];
  if (!st || !dest || !(thousands > 0)) return 0;
  const culture = st.primaryCulture;
  const religion = st.stateReligion;
  const sources = ctx
    .provincesOf(from)
    .filter((pid) => pid !== to && ctx.s.provinces[pid].cores.includes(from))
    .map((pid) => ({ p: ctx.s.provinces[pid], n: ctx.s.provinces[pid].population * (ctx.s.provinces[pid].cultures[culture] ?? 0) }))
    .filter((x) => x.n > 1);
  const pool = sources.reduce((t, x) => t + x.n, 0);
  if (pool <= 0) return 0;
  // never more than a twentieth of the people of that culture in one go
  const want = Math.min(thousands, pool * 0.05);
  let moved = 0;
  for (const x of sources) {
    const k = Math.round(((want * x.n) / pool) * 10) / 10;
    if (k <= 0) continue;
    removePeople(x.p, { [culture]: k }, { [religion]: k });
    moved += k;
  }
  if (moved > 0) addPeople(dest, { [culture]: moved }, { [religion]: moved }, null);
  return Math.round(moved * 10) / 10;
}

// ---------------------------------------------------------------------------------------------- spec 0.13.0 imi-1/imi-2

export const PREFER_PT: Record<'open' | 'list', string> = { open: 'Aberta', list: 'Lista de países' };

/** imi-6: a new preference (open, or up to preferMax countries), at most once every preferWaitMonths */
export function setImmigrationPrefer(ctx: Ctx, id: StateId, prefer: 'open' | 'list', from: StateId[] = []): { ok: boolean; text: string } {
  const st = ctx.s.states[id];
  const b = ctx.bal.population.policy;
  if (!st || !PREFER_PT[prefer]) return { ok: false, text: 'Preferência inválida.' };
  const list = prefer === 'list' ? [...new Set(from)] : [];
  if (prefer === 'list') {
    if (!list.length) return { ok: false, text: 'Escolha ao menos um país.' };
    if (list.length > b.preferMax) return { ok: false, text: `No máximo ${b.preferMax} países.` };
    const bad = list.find((x) => x === id || !ctx.exists(x));
    if (bad) return { ok: false, text: bad === id ? 'O próprio país não entra na lista.' : 'País inexistente na lista.' };
  }
  const cur = preferList(ctx, id);
  if (immigrationPrefer(ctx, id) === prefer && cur.length === list.length && cur.every((x) => list.includes(x))) return { ok: false, text: 'Essa já é a preferência.' };
  const wait = preferWaitLeft(ctx, id);
  if (wait > 0) return { ok: false, text: `A preferência mudou há pouco: espere ${wait} ${wait === 1 ? 'mês' : 'meses'}.` };
  st.immigrationPolicy = { prefer, ...(prefer === 'list' ? { from: list } : {}), focus: focusRegions(ctx, id), changed: ctx.turn };
  listCache.get(ctx)?.delete(id);
  const names = list.map((x) => ctx.stateName(x)).join(', ');
  ctx.chronicle('reform', [id], prefer === 'list' ? `${st.name} passa a preferir imigrantes de ${names}.` : `${st.name} abre a imigração a todos os povos.`, { prefer }, 1);
  return { ok: true, text: prefer === 'list' ? `Preferência: ${names}. Vale a partir dos fluxos de janeiro.` : 'Imigração aberta a todos. Vale a partir dos fluxos de janeiro.' };
}
export function preferWaitLeft(ctx: Ctx, id: StateId): number {
  const changed = ctx.s.states[id]?.immigrationPolicy?.changed;
  return changed === undefined ? 0 : Math.max(0, changed + ctx.bal.population.policy.preferWaitMonths - ctx.turn);
}

/** imi-7: a focus region on or off (a province stands for its region; at most maxFocus, where the state holds land) */
/** spec 0.15.0 pur-3/pur-4: a year of contracts — a share goes home, a share stays for good; the technicians' stock
 *  thins as they blend in */
function contractsYearly(ctx: Ctx): void {
  const P = ctx.bal.population.purpose;
  const back = P.contractReturn / P.contractYears;
  const settle = (1 - P.contractReturn) / P.contractYears;
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    if (!p.contract) continue;
    for (const o of sortedIds(p.contract.from)) {
      const n = p.contract.from[o];
      const home = n * back;
      const leave = home + n * settle;
      const dest = ctx.s.states[o];
      if (home > 0.001 && dest && ctx.exists(o) && o !== p.owner && p.population > home) {
        // they leave with the province's immigrant mix, and arrive home as their own people
        const imm = p.immigrant ?? {};
        const sum = sortedIds(imm).reduce((t, c) => t + imm[c], 0);
        if (sum > 0) {
          const c: Mix = {};
          for (const k of sortedIds(imm)) c[k] = (home * imm[k]) / sum;
          const r: Mix = {};
          addMix(r, p.religions, home);
          removePeople(p, c, r);
          const cap = ctx.s.provinces[dest.capital];
          if (cap) addPeople(cap, { [dest.primaryCulture]: home }, { [dest.stateReligion]: home }, null);
        }
      }
      const left = Math.max(0, n - leave);
      if (left < 0.001) delete p.contract.from[o];
      else p.contract.from[o] = Math.round(left * 1000) / 1000;
    }
    p.contract.n = Math.round(sortedIds(p.contract.from).reduce((t, o) => t + p.contract!.from[o], 0) * 1000) / 1000;
    if (p.contract.n <= 0) delete p.contract;
  }
  for (const id of sortedIds(ctx.s.states)) {
    const st = ctx.s.states[id];
    if (st.technicians) {
      st.technicians = Math.round(st.technicians * (1 - P.techDecay) * 1000) / 1000;
      if (st.technicians < 0.01) delete st.technicians;
    }
  }
}

/** spec 0.15.0 pur-3: what each state's contract workers abroad send home, a month (set yearly) */
function remittancesYearly(ctx: Ctx): void {
  const abroad: Record<StateId, number> = {};
  for (const pid of ctx.provinceIds()) {
    const c = ctx.s.provinces[pid].contract;
    if (c) for (const o of sortedIds(c.from)) abroad[o] = (abroad[o] ?? 0) + c.from[o];
  }
  for (const id of sortedIds(ctx.s.states)) {
    const st = ctx.s.states[id];
    const v = Math.round((abroad[id] ?? 0) * ctx.bal.population.purpose.remittance * 100) / 100;
    if (v > 0) st.remittances = v;
    else delete st.remittances;
  }
}

/** spec 0.15.0 pur-4: the share of research and industry the technicians add (0..max) */
export function technicianBonus(ctx: Ctx, id: StateId): { research: number; industry: number } {
  const st = ctx.s.states[id];
  if (!st?.technicians) return { research: 0, industry: 0 };
  const P = ctx.bal.population.purpose;
  const perM = st.technicians / Math.max(0.1, ctx.population(id) / 1000);
  const k = Math.min(1, perM / P.techFull);
  return { research: P.techResearchMax * k, industry: P.techIndustryMax * k };
}

export const PURPOSE_PT: Record<ImmigrationPurpose, string> = { settle: 'Povoamento', labor: 'Mão de obra', tech: 'Técnicos' };

/** spec 0.15.0 pur-2: the purpose of a focus region */
export function setImmigrationPurpose(ctx: Ctx, id: StateId, region: string, purpose: ImmigrationPurpose): { ok: boolean; text: string } {
  const st = ctx.s.states[id];
  if (!st) return { ok: false, text: 'Estado inválido.' };
  if (!focusRegions(ctx, id).includes(region)) return { ok: false, text: 'Essa região não é foco de imigração.' };
  if (!PURPOSE_PT[purpose]) return { ok: false, text: 'Propósito inválido.' };
  const pol = st.immigrationPolicy!;
  pol.purpose = { ...(pol.purpose ?? {}), [region]: purpose };
  return { ok: true, text: `${subregionName(ctx, region)}: imigração para ${PURPOSE_PT[purpose].toLowerCase()}.` };
}

export function setImmigrationFocus(ctx: Ctx, id: StateId, target: string, on: boolean): { ok: boolean; text: string } {
  const st = ctx.s.states[id];
  if (!st) return { ok: false, text: 'Estado inválido.' };
  const region = ctx.s.provinces[target] ? subregionOf(ctx, target) : target;
  if (!isSubregion(ctx, region)) return { ok: false, text: 'Região inexistente.' };
  const name = subregionName(ctx, region);
  const focus = focusRegions(ctx, id);
  const max = ctx.bal.population.policy.maxFocus;
  if (on) {
    if (!subregionProvinces(ctx, region).some((p) => ctx.s.provinces[p]?.owner === id)) return { ok: false, text: `Você não tem terra em ${name}.` };
    if (focus.includes(region)) return { ok: false, text: `${name} já é foco de imigração.` };
    if (focus.length >= max) return { ok: false, text: `No máximo ${max} regiões-foco: tire uma antes.` };
    focus.push(region);
  } else if (!focus.includes(region)) return { ok: false, text: `${name} não é foco de imigração.` };
  const pol = st.immigrationPolicy;
  const keep = Object.fromEntries(Object.entries(pol?.purpose ?? {}).filter(([r]) => (on ? focus : focus.filter((x) => x !== region)).includes(r)));
  st.immigrationPolicy = { ...(pol?.prefer ? { prefer: pol.prefer } : {}), ...(pol?.from ? { from: pol.from } : {}), focus: on ? focus : focus.filter((x) => x !== region), ...(pol?.changed !== undefined ? { changed: pol.changed } : {}), ...(Object.keys(keep).length ? { purpose: keep } : {}) };
  return { ok: true, text: on ? `${name} é agora foco de imigração.` : `${name} deixa de ser foco de imigração.` };
}
