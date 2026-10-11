// Spec 0.10.0 pib-1..pib-4: the GDP. Each province divides its workers among four sectors (farming, extraction,
// industry and services); each sector has its productivity; the GDP is the sum of the value added. It grows from the
// same roots as the production of 0.9.2 (people, development, industry, infrastructure, railways) and adds land, mines
// and the inputs industry needs. The state's taxes come from it (pib-4), less the subsistence farming no tax reaches.
import type { ProvinceId, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { mineFactor } from './concessions';
import { carryingCapacity } from './population';
import { railBonus } from './economy';
import { hasTech } from './research';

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
export function sectorShares(ctx: Ctx, pid: ProvinceId): Record<Sector, number> {
  const g = ctx.bal.gdp;
  const p = ctx.s.provinces[pid];
  const ind = Math.min(g.industryCap, g.industryPerLevel * Math.pow(Math.max(0, p.industry), g.industryExp));
  let ext = 0;
  for (const t of resourceTags(ctx, pid)) if (EXTRACTION_TAGS.includes(t) && (t !== 'rubber' || ctx.date.year >= 1880)) ext += g.extractionPerTag[t] ?? 0.04;
  const serv = g.servicesBase + g.servicesPerDev * p.development;
  const agri = Math.max(g.agriFloor, 1 - ind - ext - serv);
  const tot = agri + ext + ind + serv;
  return { agri: agri / tot, ext: ext / tot, ind: ind / tot, serv: serv / tot };
}

/** the technologies that lift a sector's productivity, as a bonus (0 = none) */
function techLift(ctx: Ctx, id: StateId, sector: Sector): number {
  const g = ctx.bal.gdp.tech[sector] ?? {};
  let v = 0;
  for (const [t, b] of Object.entries(g)) if (hasTech(ctx, id, t)) v += b;
  return v;
}

/** pib-1/pib-2/pib-3: the value added of a province, by sector */
export function provinceGdp(ctx: Ctx, pid: ProvinceId, inputs = 1): ProvinceGdp {
  const g = ctx.bal.gdp;
  const p = ctx.s.provinces[pid];
  const id = p.owner;
  const workers = p.population * g.activity;
  const shares = sectorShares(ctx, pid);
  const net = ctx.railNet(id);
  const rail = net.has(pid) ? 1 + railBonus(ctx, net.size) : 1;
  const occupied = p.controller !== p.owner ? 0.4 : 1;
  const b = ctx.bal.population;
  const poor = 1 - b.productionPerPoverty * Math.max(0, (p.poverty ?? 0) - b.povertyEffectFrom);
  const drag = occupied * (1 - p.unrest / 250) * poor;
  // land: a sparse frontier feeds its farmers well; a crowded valley less (the capacity of 0.9.0)
  const density = p.population / Math.max(1, areaOf(ctx, pid));
  const land = Math.max(g.landMin, Math.min(g.landMax, Math.pow(carryingCapacity(ctx, pid) / Math.max(1e-6, density), g.landExp)));
  const tags = resourceTags(ctx, pid);
  const crop = tags.some((t) => CROP_TAGS.includes(t) || t === 'grain') ? g.cropBonus : 1;
  // development carries every sector's productivity (skills, tools, markets), more than linearly
  const devF = Math.pow(Math.max(0.5, p.development) / 10, g.devExp);
  const agriP = g.prod.agri * devF * land * crop * (1 + techLift(ctx, id, 'agri'));
  const extP = g.prod.ext * Math.sqrt(devF) * (1 + techLift(ctx, id, 'ext')) * mineFactor(ctx, pid);
  const indP = g.prod.ind * Math.sqrt(devF) * (1 + techLift(ctx, id, 'ind')) * (1 + 0.1 * p.infrastructure) * rail * inputs;
  const servP = g.prod.serv * devF * (1 + 0.05 * p.infrastructure) * rail;
  const va: Record<Sector, number> = {
    agri: workers * shares.agri * agriP * drag,
    ext: workers * shares.ext * extP * drag,
    ind: workers * shares.ind * indP * drag,
    serv: workers * shares.serv * servP * drag,
  };
  const total = va.agri + va.ext + va.ind + va.serv;
  // subsistence: farming outside the market — larger with serfdom and without roads
  const serfs = (ctx.s.states[id]?.reforms.serfdom_abolition ?? 3) === 0 ? g.subsistenceSerfdom : 0;
  const sub = va.agri * Math.min(0.9, Math.max(0, g.subsistenceBase + serfs - g.subsistencePerInfra * p.infrastructure - g.subsistencePerDev * p.development));
  return { workers, shares, va, total, subsistence: sub };
}

export interface StateGdp {
  total: number;
  perHead: number;
  sectors: Record<Sector, number>;
  taxable: number;
  /** workers by sector, thousands */
  employment: Record<Sector, number>;
}

const stateCache = new WeakMap<Ctx, Map<StateId, StateGdp>>();
/** pib-3: the state's GDP this month (per Ctx), with its sectors and the base the taxes reach */
export function stateGdp(ctx: Ctx, id: StateId): StateGdp {
  let m = stateCache.get(ctx);
  if (!m) stateCache.set(ctx, (m = new Map()));
  const hit = m.get(id);
  if (hit) return hit;
  const inputs = ctx.s.states[id]?.economy?.inputs ?? 1;
  const out: StateGdp = { total: 0, perHead: 0, sectors: { agri: 0, ext: 0, ind: 0, serv: 0 }, taxable: 0, employment: { agri: 0, ext: 0, ind: 0, serv: 0 } };
  let pop = 0;
  for (const pid of ctx.provincesOf(id)) {
    const g = provinceGdp(ctx, pid, inputs);
    out.total += g.total;
    out.taxable += g.total - g.subsistence;
    for (const s of ['agri', 'ext', 'ind', 'serv'] as Sector[]) {
      out.sectors[s] += g.va[s];
      out.employment[s] += g.workers * g.shares[s];
    }
    pop += ctx.s.provinces[pid].population;
  }
  out.perHead = pop > 0 ? out.total / pop : 0;
  m.set(id, out);
  return out;
}

/** forget this Ctx's numbers (after a province changes hands mid-month) */
export function gdpChanged(ctx: Ctx): void {
  stateCache.delete(ctx);
}
