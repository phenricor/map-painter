// Spec 0.10.0 pib-1..pib-4: the GDP. Each province divides its workers among four sectors (farming, extraction,
// industry and services); each sector has its productivity; the GDP is the sum of the value added. It grows from the
// same roots as the production of 0.9.2 (people, development, industry, infrastructure, railways) and adds land, mines
// and the inputs industry needs. The state's taxes come from it (pib-4), less the subsistence farming no tax reaches.
import { worksBoost } from './relief';
import type { Province, ProvinceId, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { mineFactor } from './concessions';
import { railBonus, stateCapacity } from './economy';
import { technicianBonus } from './population';

export type Sector = 'agri' | 'ext' | 'ind' | 'serv';
export const SECTORS: Sector[] = ['agri', 'ext', 'ind', 'serv'];
export const SECTOR_PT: Record<Sector, string> = { agri: 'agricultura', ext: 'extração', ind: 'indústria', serv: 'serviços' };

export type ResourceTag = 'coal' | 'iron' | 'saltpeter' | 'rubber' | 'cotton' | 'colonial' | 'opium' | 'grain';
export const EXTRACTION_TAGS: ResourceTag[] = ['coal', 'iron', 'saltpeter', 'rubber'];
export const CROP_TAGS: ResourceTag[] = ['cotton', 'colonial', 'opium'];

const tagCache = new WeakMap<object, Map<ProvinceId, ResourceTag[]>>();
/** pib-5: the resource tags of a province (content: resources.json) */
export function resourceTags(ctx: Ctx, pid: ProvinceId): ResourceTag[] {
  let m = tagCache.get(ctx.content);
  if (!m) {
    m = new Map();
    const tags = ctx.content.resources?.tags ?? {};
    for (const [tag, ids] of Object.entries(tags)) for (const id of ids) m.set(id, [...(m.get(id) ?? []), tag as ResourceTag]);
    tagCache.set(ctx.content, m);
  }
  return m.get(pid) ?? [];
}

const areaCache = new WeakMap<object, Map<ProvinceId, number>>();
function areaOf(ctx: Ctx, pid: ProvinceId): number {
  let m = areaCache.get(ctx.content);
  if (!m) areaCache.set(ctx.content, (m = new Map(ctx.content.provinces.map((x) => [x.id, x.area ?? 1000]))));
  return m.get(pid) ?? 1000;
}

export interface ProvinceGdp {
  workers: number;
  shares: Record<Sector, number>;
  va: Record<Sector, number>;
  total: number;
  /** the part of farming that feeds its own farmers, beyond any tax */
  subsistence: number;
}

/** pib-1: the share of the workers in each sector */
export function sectorShares(ctx: Ctx, pid: ProvinceId, prov?: Province): Record<Sector, number> {
  const g = ctx.bal.gdp;
  const p = prov ?? ctx.s.provinces[pid];
  const ind = Math.min(g.industryCap, g.industryPerLevel * Math.pow(Math.max(0, p.industry), g.industryExp));
  let ext = 0;
  for (const t of resourceTags(ctx, pid)) if (EXTRACTION_TAGS.includes(t) && (t !== 'rubber' || ctx.date.year >= 1880)) ext += g.extractionPerTag[t] ?? 0.04;
  const serv = g.servicesBase + g.servicesPerDev * p.development;
  const agri = Math.max(g.agriFloor, 1 - ind - ext - serv);
  const tot = agri + ext + ind + serv;
  return { agri: agri / tot, ext: ext / tot, ind: ind / tot, serv: serv / tot };
}

/** the technologies that lift each sector's productivity, as bonuses; the known list only grows, so it is kept per
 *  state object while its length stays the same */
const liftMemo = new WeakMap<object, { bal: object; len: number; agri: number; ext: number; ind: number }>();
function lifts(ctx: Ctx, id: StateId): { agri: number; ext: number; ind: number } {
  const st = ctx.s.states[id];
  const known = st?.research?.known ?? [];
  const hit = st ? liftMemo.get(st) : undefined;
  if (hit && hit.len === known.length && hit.bal === ctx.bal) return hit;
  const set = new Set(known);
  const sum = (sector: Sector) => Object.entries(ctx.bal.gdp.tech[sector] ?? {}).reduce((t, [k, b]) => t + (set.has(k) ? b : 0), 0);
  const v = { bal: ctx.bal, len: known.length, agri: sum('agri'), ext: sum('ext'), ind: sum('ind') };
  if (st) liftMemo.set(st, v);
  return v;
}

/** what never changes in a province: its area, the extraction share of its tags (before and after rubber), a crop */
interface ProvStatic {
  area: number;
  ext: number;
  extRubber: number;
  crop: boolean;
}
const staticCache = new WeakMap<object, Map<ProvinceId, ProvStatic>>();
function provStatic(ctx: Ctx, pid: ProvinceId): ProvStatic {
  let m = staticCache.get(ctx.content);
  if (!m) staticCache.set(ctx.content, (m = new Map()));
  let v = m.get(pid);
  if (!v) {
    const g = ctx.bal.gdp;
    let ext = 0;
    let rub = 0;
    const tags = resourceTags(ctx, pid);
    for (const t of tags) if (EXTRACTION_TAGS.includes(t)) (t === 'rubber' ? (rub += g.extractionPerTag[t] ?? 0.03) : (ext += g.extractionPerTag[t] ?? 0.04));
    v = { area: areaOf(ctx, pid), ext, extRubber: rub, crop: tags.some((t) => CROP_TAGS.includes(t) || t === 'grain') };
    m.set(pid, v);
  }
  return v;
}

/** what a state lends all its provinces this month: technology, inputs, railways, serfdom */
interface StateK {
  agri: number;
  ext: number;
  ind: number;
  inputs: number;
  net: Set<ProvinceId>;
  railBonus: number;
  serfs: boolean;
  tfp: number;
}
const stateKCache = new WeakMap<Ctx, Map<StateId, StateK>>();
function stateK(ctx: Ctx, id: StateId): StateK {
  let m = stateKCache.get(ctx);
  if (!m) stateKCache.set(ctx, (m = new Map()));
  let k = m.get(id);
  const st = ctx.s.states[id];
  // kept for the Ctx while the network and serfdom stay as they were (the tick and the views change them); the month's
  // inputs (set by the markets) are updated in place: the province memo checks them on their own
  const inputs = st?.economy?.inputs ?? 1;
  if (k && k.inputs !== inputs && k.net === ctx.railNet(id) && k.serfs === ((st?.reforms.serfdom_abolition ?? 3) === 0)) k.inputs = inputs;
  if (!k || k.net !== ctx.railNet(id) || k.serfs !== ((st?.reforms.serfdom_abolition ?? 3) === 0)) {
    const net = ctx.railNet(id);
    const l = lifts(ctx, id);
    // the productivity of institutions: schooled workers and a state that reaches its people (0.7.0 capacity)
    const lit = ctx.avgLiteracy(id);
    // spec 0.15.0 pur-4: technicians from abroad lift the productivity a little
    const tfp = Math.pow(ctx.bal.gdp.tfpBase + (1 - ctx.bal.gdp.tfpBase) * lit, ctx.bal.gdp.tfpLitExp) * Math.pow(stateCapacity(ctx, id), ctx.bal.gdp.tfpCapExp) * (1 + technicianBonus(ctx, id).industry);
    k = { agri: l.agri, ext: l.ext, ind: l.ind, inputs: st?.economy?.inputs ?? 1, net, railBonus: railBonus(ctx, net.size), serfs: (st?.reforms.serfdom_abolition ?? 3) === 0, tfp: Math.round(tfp * 1000) / 1000 };
    m.set(id, k);
  }
  return k;
}

/** the value added before the drags of the month (unrest, occupation, poverty), memoized per province object while its
 *  inputs stay the same: a pure memo (the same numbers with or without it), kept across turns */
interface ProvEntry {
  bal: object;
  owner: StateId;
  development: number;
  industry: number;
  infrastructure: number;
  late: boolean;
  rail: number;
  mine: number;
  kAgri: number;
  kExt: number;
  kInd: number;
  kSerfs: boolean;
  kTfp: number;
  unit: Unit;
  /** the state's factors object it was last checked against (one per Ctx while they hold), and the whole result */
  K: StateK;
  inputs: number;
  population: number;
  full: ProvinceGdp;
}
const memo = new WeakMap<Province, ProvEntry>();

function dragOf(ctx: Ctx, p: Province, pid: ProvinceId): number {
  const b = ctx.bal.population;
  const occupied = p.controller !== p.owner ? 0.4 : 1;
  const poor = 1 - b.productionPerPoverty * Math.max(0, (p.poverty ?? 0) - b.povertyEffectFrom);
  // spec 0.30.0 PRV-10: public works lift the region's output while they last
  return occupied * (1 - p.unrest / 250) * poor * (ctx.s.power ? worksBoost(ctx, pid) : 1);
}

function scaled(g: ProvinceGdp, f: number): ProvinceGdp {
  if (f === 1) return g;
  return { workers: g.workers, shares: g.shares, va: { agri: g.va.agri * f, ext: g.va.ext * f, ind: g.va.ind * f, serv: g.va.serv * f }, total: g.total * f, subsistence: g.subsistence * f };
}

/** pib-1/pib-2/pib-3: the value added of a province, by sector */
export function provinceGdp(ctx: Ctx, pid: ProvinceId, opts: { inputs?: number; prov?: Province; rail?: number } = {}): ProvinceGdp {
  const p = opts.prov ?? ctx.s.provinces[pid];
  if (opts.prov || opts.rail !== undefined || opts.inputs !== undefined) return scaled(baseGdp(ctx, pid, p, opts), dragOf(ctx, p, pid));
  return scaled(provinceGdpBase(ctx, pid), dragOf(ctx, p, pid));
}

/** the memoized value added before the month's drags: what does not hang on the head count is kept per province
 *  object while its inputs stay the same (a pure memo: the same numbers with or without it, kept across turns) */
/** the month's value added before the drags, kept per Ctx while the province's own numbers and the Ctx's indexes hold */
interface MonthEntry {
  g: ProvinceGdp;
  owner: StateId;
  population: number;
  development: number;
  industry: number;
  infrastructure: number;
  rail: number;
  mines: number;
}
const monthBase = new WeakMap<Ctx, Map<ProvinceId, MonthEntry>>();
function provinceGdpBase(ctx: Ctx, pid: ProvinceId): ProvinceGdp {
  let m = monthBase.get(ctx);
  if (!m) monthBase.set(ctx, (m = new Map()));
  const p = ctx.s.provinces[pid];
  const e = m.get(pid);
  const rail = ctx.railEpoch(p.owner);
  if (e && e.owner === p.owner && e.population === p.population && e.development === p.development && e.industry === p.industry && e.infrastructure === p.infrastructure && e.rail === rail && e.mines === (p.mines ?? 0)) return e.g;
  const g = provinceGdpMemo(ctx, pid, p);
  m.set(pid, { g, owner: p.owner, population: p.population, development: p.development, industry: p.industry, infrastructure: p.infrastructure, rail, mines: p.mines ?? 0 });
  return g;
}

function provinceGdpMemo(ctx: Ctx, pid: ProvinceId, p: Province): ProvinceGdp {
  const K = stateK(ctx, p.owner);
  const rail = K.net.has(pid) ? 1 + K.railBonus : 1;
  const mine = mineFactor(ctx, pid, p);
  const late = ctx.date.year >= 1880;
  const e = memo.get(p);
  // the same month and the same state factors: only the province's own numbers can have moved
  if (e && e.K === K && e.inputs === K.inputs && e.population === p.population && e.development === p.development && e.industry === p.industry && e.infrastructure === p.infrastructure && e.mine === mine && e.late === late) return e.full;
  let unit: Unit;
  if (e && e.bal === ctx.bal && e.owner === p.owner && e.development === p.development && e.industry === p.industry && e.infrastructure === p.infrastructure && e.late === late && e.rail === rail && e.mine === mine && e.kAgri === K.agri && e.kExt === K.ext && e.kInd === K.ind && e.kSerfs === K.serfs && e.kTfp === K.tfp) unit = e.unit;
  else {
    unit = unitGdp(ctx, pid, p, {});
  }
  const full = fromUnit(ctx, pid, p, unit, K.inputs);
  memo.set(p, { bal: ctx.bal, owner: p.owner, development: p.development, industry: p.industry, infrastructure: p.infrastructure, late, rail, mine, kAgri: K.agri, kExt: K.ext, kInd: K.ind, kSerfs: K.serfs, kTfp: K.tfp, unit, K, inputs: K.inputs, population: p.population, full });
  return full;
}

/** the value added by sector without building a new object: the memoized base and the month's drag */
export function provinceVa(ctx: Ctx, pid: ProvinceId): { base: ProvinceGdp; drag: number } {
  return { base: provinceGdpBase(ctx, pid), drag: dragOf(ctx, ctx.s.provinces[pid], pid) };
}

/** pib-4: what the taxes reach in a province (value added less subsistence), without building the parts */
export function provinceTaxable(ctx: Ctx, pid: ProvinceId): number {
  const g = provinceGdpBase(ctx, pid);
  return (g.total - g.subsistence) * dragOf(ctx, ctx.s.provinces[pid], pid);
}

function baseGdp(ctx: Ctx, pid: ProvinceId, p: Province, opts: { inputs?: number; rail?: number }): ProvinceGdp {
  return fromUnit(ctx, pid, p, unitGdp(ctx, pid, p, opts), opts.inputs ?? stateK(ctx, p.owner).inputs);
}

/** a province's productivity per worker in each sector, before the land (which hangs on the head count) */
interface Unit {
  shares: Record<Sector, number>;
  agriP: number;
  extP: number;
  indP: number;
  servP: number;
  subsistence: number;
}

function unitGdp(ctx: Ctx, pid: ProvinceId, p: Province, opts: { rail?: number }): Unit {
  const g = ctx.bal.gdp;
  const K = stateK(ctx, p.owner);
  const S = provStatic(ctx, pid);
  // pib-1: the shares of the workers
  const indS = Math.min(g.industryCap, g.industryPerLevel * Math.pow(Math.max(0, p.industry), g.industryExp));
  const extS = S.ext + (ctx.date.year >= 1880 ? S.extRubber : 0);
  const servS = g.servicesBase + g.servicesPerDev * p.development;
  const agriS = Math.max(g.agriFloor, 1 - indS - extS - servS);
  const tot = agriS + extS + indS + servS;
  const shares: Record<Sector, number> = { agri: agriS / tot, ext: extS / tot, ind: indS / tot, serv: servS / tot };
  const rail = opts.rail ?? (K.net.has(pid) ? 1 + K.railBonus : 1);
  // development carries every sector's productivity (skills, tools, markets), more than linearly
  const devF = Math.pow(Math.max(0.5, p.development) / 10, g.devExp) * K.tfp;
  const sq = Math.sqrt(devF);
  return {
    shares,
    agriP: g.prod.agri * devF,
    extP: extS > 0 ? g.prod.ext * sq * (1 + K.ext) * mineFactor(ctx, pid, p) : 0,
    // industry's inputs (pib-6) come in with the month, outside the memo
    indP: g.prod.ind * sq * (1 + K.ind) * (1 + 0.1 * p.infrastructure) * rail,
    servP: g.prod.serv * devF * (1 + 0.05 * p.infrastructure) * rail,
    // subsistence: farming outside the market — larger with serfdom and without roads
    subsistence: Math.min(0.9, Math.max(0, g.subsistenceBase + (K.serfs ? g.subsistenceSerfdom : 0) - g.subsistencePerInfra * p.infrastructure - g.subsistencePerDev * p.development)),
  };
}

function fromUnit(ctx: Ctx, pid: ProvinceId, p: Province, u: Unit, inputs: number): ProvinceGdp {
  const g = ctx.bal.gdp;
  const K = stateK(ctx, p.owner);
  const S = provStatic(ctx, pid);
  const workers = p.population * g.activity;
  // land: a sparse frontier feeds its farmers well; a crowded valley less (people per km² against a reference)
  const density = p.population / Math.max(1, S.area);
  const land = Math.max(g.landMin, Math.min(g.landMax, Math.pow(g.landRefDensity / Math.max(1e-6, density), g.landExp)));
  const crop = S.crop ? g.cropBonus : 1;
  const agriP = u.agriP * land * crop * (1 + K.agri);
  const shares = u.shares;
  const va: Record<Sector, number> = {
    agri: workers * shares.agri * agriP,
    ext: workers * shares.ext * u.extP,
    ind: workers * shares.ind * (u.indP * inputs),
    serv: workers * shares.serv * u.servP,
  };
  const total = va.agri + va.ext + va.ind + va.serv;
  return { workers, shares, va, total, subsistence: va.agri * u.subsistence };
}

/** pib-4 for the railway's gain: a province's taxable value added with another railway factor and nothing else
 *  changed (industry and services carry the factor, linearly) */
export function taxableWithRail(ctx: Ctx, pid: ProvinceId, rail: number): number {
  const p = ctx.s.provinces[pid];
  const K = stateK(ctx, p.owner);
  const r0 = K.net.has(pid) ? 1 + K.railBonus : 1;
  const g = provinceGdpBase(ctx, pid);
  const extra = rail === r0 ? 0 : (g.va.ind + g.va.serv) * (rail / r0 - 1);
  return (g.total - g.subsistence + extra) * dragOf(ctx, p, pid);
}

export interface StateGdp {
  total: number;
  perHead: number;
  sectors: Record<Sector, number>;
  taxable: number;
  /** the part of `taxable` in ports (the customs of 0.9.2 read it) */
  portTaxable: number;
  /** workers by sector, thousands */
  employment: Record<Sector, number>;
}

const stateCache = new WeakMap<Ctx, Map<StateId, { g: StateGdp; rail: number }>>();
/** pib-3: the state's GDP this month (per Ctx), with its sectors and the base the taxes reach */
export function stateGdp(ctx: Ctx, id: StateId): StateGdp {
  let m = stateCache.get(ctx);
  if (!m) stateCache.set(ctx, (m = new Map()));
  const rail = ctx.railEpoch(id);
  const hit = m.get(id);
  if (hit && hit.rail === rail) return hit.g;
  const out: StateGdp = { total: 0, perHead: 0, sectors: { agri: 0, ext: 0, ind: 0, serv: 0 }, taxable: 0, portTaxable: 0, employment: { agri: 0, ext: 0, ind: 0, serv: 0 } };
  let pop = 0;
  for (const pid of ctx.provincesOf(id)) {
    const g = provinceGdpBase(ctx, pid);
    const d = dragOf(ctx, ctx.s.provinces[pid], pid);
    out.total += g.total * d;
    const tx = (g.total - g.subsistence) * d;
    out.taxable += tx;
    if (ctx.s.provinces[pid].port) out.portTaxable += tx;
    out.sectors.agri += g.va.agri * d;
    out.sectors.ext += g.va.ext * d;
    out.sectors.ind += g.va.ind * d;
    out.sectors.serv += g.va.serv * d;
    out.employment.agri += g.workers * g.shares.agri;
    out.employment.ext += g.workers * g.shares.ext;
    out.employment.ind += g.workers * g.shares.ind;
    out.employment.serv += g.workers * g.shares.serv;
    pop += ctx.s.provinces[pid].population;
  }
  out.perHead = pop > 0 ? out.total / pop : 0;
  m.set(id, { g: out, rail });
  return out;
}

/** forget this Ctx's numbers of some states (a province changed hands mid-month), or of all */
export function gdpChanged(ctx: Ctx, ids?: StateId[]): void {
  if (!ids) {
    stateCache.delete(ctx);
    monthBase.delete(ctx);
    stateKCache.delete(ctx);
    return;
  }
  for (const id of ids) {
    stateCache.get(ctx)?.delete(id);
    stateKCache.get(ctx)?.delete(id);
  }
}

/** pib-3: the year's record (January), as the demographic record of 0.9.0; the views compute the month's GDP */
export function gdpMonthly(ctx: Ctx): void {
  if (!ctx.bal.features.gdp) return;
  // the month's GDP per head of each state and of the world: the yardstick of the wages (pib-9)
  let tg = 0;
  let tp = 0;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    const g = stateGdp(ctx, id);
    const e = (st.economy ??= {});
    e.perHead = Math.round(g.perHead * 1e5) / 1e5;
    if (st.tier !== 'insurgent' && st.flags.native === undefined) {
      tg += g.total;
      tp += ctx.population(id);
    }
  }
  (ctx.s.markets ??= { prices: {} }).worldPerHead = tp > 0 ? Math.round((tg / tp) * 1e5) / 1e5 : 1;
  if (ctx.date.month !== 1) return;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    const g = stateGdp(ctx, id);
    const e = (st.economy ??= {});
    e.gdp = Math.round(g.total * 10) / 10;
    {
      const h = (e.history ??= []);
      if (!h.some((x) => x.year === ctx.date.year)) h.push({ year: ctx.date.year, gdp: Math.round(g.total), perHead: Math.round(g.perHead * 1000) / 1000 });
      if (h.length > 80) h.splice(0, h.length - 80);
    }
  }
}

/** pib-3: the year's GDP in the budget's money (the month's value added × 12 × `gdp.money`) */
export function gdpMoney(ctx: Ctx, id: StateId): number {
  return stateGdp(ctx, id).total * 12 * ctx.bal.gdp.money;
}

/** pib-3: the year's GDP per thousand inhabitants, in the budget's money */
export function gdpPerHeadMoney(ctx: Ctx, id: StateId): number {
  return stateGdp(ctx, id).perHead * 12 * ctx.bal.gdp.money;
}

/** pib-3: the growth of the last year, from the record */
export function gdpGrowth(ctx: Ctx, id: StateId): number | undefined {
  const h = ctx.s.states[id]?.economy?.history ?? [];
  if (h.length < 2) return undefined;
  const a = h[h.length - 2].gdp;
  const b = h[h.length - 1].gdp;
  return a > 0 ? Math.round(((b - a) / a) * 1000) / 10 : undefined;
}

const worldCache = new WeakMap<Ctx, number>();
/** the world's GDP per head this month (per Ctx), the yardstick of the wages */
export function worldPerHead(ctx: Ctx): number {
  // the tick stores it each month (gdpMonthly); a state without it (a new game, a view before the first turn) computes it
  if (ctx.s.markets?.worldPerHead !== undefined) return ctx.s.markets.worldPerHead;
  const hit = worldCache.get(ctx);
  if (hit !== undefined) return hit;
  let g = 0;
  let pop = 0;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent' || st.flags.native !== undefined) continue;
    g += stateGdp(ctx, id).total;
    pop += ctx.population(id);
  }
  const v = pop > 0 ? g / pop : 1;
  worldCache.set(ctx, v);
  return v;
}

/** pib-9: a state's wage index against the world (1 = the world's average), from the value added per head */
export function wageIndex(ctx: Ctx, id: StateId): number {
  const stored = ctx.s.states[id]?.economy?.perHead;
  return (stored ?? stateGdp(ctx, id).perHead) / Math.max(1e-9, worldPerHead(ctx));
}

/** pib-9: a province's wages in industry and on the farm (value added per worker × the labour share) */
export function provinceWages(ctx: Ctx, pid: ProvinceId): { ind: number; agri: number; perHead: number } {
  const { base: g, drag } = provinceVa(ctx, pid);
  const ls = ctx.bal.gdp.laborShare;
  const per = (s: Sector) => (g.workers * g.shares[s] > 0 ? ((g.va[s] * drag) / (g.workers * g.shares[s])) * ls : 0);
  const pop = ctx.s.provinces[pid].population;
  return { ind: per('ind'), agri: per('agri'), perHead: pop > 0 ? (g.total * drag) / pop : 0 };
}

/** pib-9: a state's industry wage over its farm wage */
export function stateWageGap(ctx: Ctx, id: StateId): number {
  const g = stateGdp(ctx, id);
  const ind = g.employment.ind > 0 ? g.sectors.ind / g.employment.ind : 0;
  const agri = g.employment.agri > 0 ? g.sectors.agri / g.employment.agri : 0;
  return agri > 0 && ind > 0 ? ind / agri : 1;
}
