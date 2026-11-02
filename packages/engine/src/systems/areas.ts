// Spec 0.30.0 AMB-2: the areas an ambition (or a congress, or an accord) is about — a region inside a country, a
// nation's cores, a named historical area, a continent, a trade region or its sea. Pure reads, memoized.
import type { AreaRef, StateId } from '@mp/shared';
import { CONTINENT_PT } from '@mp/shared';
import type { Ctx } from '../ctx';
import { regionOf, subregionName, subregionOf, subregionProvinces } from './regions';
import { nationCores, nationDef } from './nations';

const zoneTradeCache = new WeakMap<object, Map<string, string>>();
/** COM-1: the trade region of a sea zone */
export function zoneTrade(ctx: Ctx, zone: string): string | undefined {
  let m = zoneTradeCache.get(ctx.content);
  if (!m) {
    m = new Map();
    for (const r of ctx.content.tradeRegions) for (const z of r.zones) m.set(z, r.id);
    zoneTradeCache.set(ctx.content, m);
  }
  return m.get(zone);
}
export function tradeRegionName(ctx: Ctx, id: string): string {
  return ctx.content.tradeRegions.find((r) => r.id === id)?.name ?? id;
}
export function tradeRegionZones(ctx: Ctx, id: string): string[] {
  return ctx.content.tradeRegions.find((r) => r.id === id)?.zones ?? [];
}

const namedCache = new WeakMap<object, Map<string, string[]>>();
function named(ctx: Ctx): Map<string, string[]> {
  let m = namedCache.get(ctx.content);
  if (!m) {
    m = new Map(ctx.content.areas.map((a) => [a.id, a.provinces.map((p) => ctx.resolveProvince(p)).filter((p) => !!ctx.s.provinces[p])]));
    namedCache.set(ctx.content, m);
  }
  return m;
}
const continentCache = new WeakMap<object, Map<string, string[]>>();
const tradeGroups = new WeakMap<object, Map<string, string[]>>();

/** the provinces of an area (land areas; a trade region or a sea: the provinces that trade there) */
export function areaProvinces(ctx: Ctx, a: AreaRef): string[] {
  switch (a.scale) {
    case 'subregion':
      return subregionProvinces(ctx, a.id);
    case 'nation':
      return nationCores(ctx, a.id);
    case 'area':
      return named(ctx).get(a.id) ?? ctx.s.power?.customAreas?.[a.id]?.provinces ?? [];
    case 'continent': {
      let m = continentCache.get(ctx.content);
      if (!m) {
        m = new Map();
        for (const p of ctx.content.provinces) {
          const r = regionOf(ctx, p.id);
          if (!m.has(r)) m.set(r, []);
          m.get(r)!.push(p.id);
        }
        continentCache.set(ctx.content, m);
      }
      return m.get(a.id) ?? [];
    }
    case 'trade':
    case 'sea': {
      // grouped once per assignment (the map is replaced when the railways move a province to another region)
      const of = ctx.s.power?.trade.regionOf ?? {};
      let g = tradeGroups.get(of);
      if (!g) {
        g = new Map();
        for (const p of Object.keys(of).sort()) (g.get(of[p]) ?? g.set(of[p], []).get(of[p])!).push(p);
        tradeGroups.set(of, g);
      }
      return g.get(a.id) ?? [];
    }
    case 'league':
      return [];
  }
}

export function areaName(ctx: Ctx, a: AreaRef): string {
  switch (a.scale) {
    case 'subregion':
      return subregionName(ctx, a.id);
    case 'nation':
      return nationDef(ctx, a.id)?.name ?? a.id;
    case 'area':
      return ctx.content.areas.find((x) => x.id === a.id)?.name ?? ctx.s.power?.customAreas?.[a.id]?.name ?? a.id;
    case 'continent':
      return CONTINENT_PT[a.id as keyof typeof CONTINENT_PT] ?? a.id;
    case 'trade':
    case 'sea':
      return tradeRegionName(ctx, a.id);
    case 'league':
      return a.id === 'next' ? 'a liga acima' : a.id === 'world' ? 'a liga mundial' : `a liga regional (${CONTINENT_PT[a.id as keyof typeof CONTINENT_PT] ?? a.id})`;
  }
}

export function sameArea(a: AreaRef, b: AreaRef): boolean {
  return a.scale === b.scale && a.id === b.id;
}

/** AMB-4: two areas overlap when they are the same, or (land areas) when they share a province; a trade region and
 *  its sea are the same water */
export function areasOverlap(ctx: Ctx, a: AreaRef, b: AreaRef): boolean {
  if (sameArea(a, b)) return true;
  const water = (x: AreaRef) => x.scale === 'trade' || x.scale === 'sea';
  if (water(a) || water(b)) return water(a) && water(b) && a.id === b.id;
  if (a.scale === 'league' || b.scale === 'league') return a.scale === b.scale;
  // land areas never change their provinces (custom zones are created once): the answer is kept per game
  let ka = areaKeyOf(a);
  let kb = areaKeyOf(b);
  if (kb < ka) [ka, kb] = [kb, ka];
  const holder = (ctx.s.power ?? ctx.content) as object;
  let m = overlapCache.get(holder);
  if (!m) overlapCache.set(holder, (m = new Map()));
  let row = m.get(ka);
  if (!row) m.set(ka, (row = new Map()));
  const hit = row.get(kb);
  if (hit !== undefined) return hit;
  const sa = new Set(areaProvinces(ctx, a));
  let v = false;
  for (const p of areaProvinces(ctx, b))
    if (sa.has(p)) {
      v = true;
      break;
    }
  row.set(kb, v);
  return v;
}
const overlapCache = new WeakMap<object, Map<string, Map<string, boolean>>>();
const areaKeys = new WeakMap<AreaRef, string>();
function areaKeyOf(a: AreaRef): string {
  let k = areaKeys.get(a);
  if (k === undefined) areaKeys.set(a, (k = `${a.scale}:${a.id}`));
  return k;
}

/** the live states that hold land in an area, in id order */
export function areaOwners(ctx: Ctx, a: AreaRef): StateId[] {
  const out = new Set<StateId>();
  for (const p of areaProvinces(ctx, a)) {
    const o = ctx.s.provinces[p]?.owner;
    if (o && ctx.exists(o)) out.add(o);
  }
  return [...out].sort();
}

/** the continent of an area (by most of its provinces; a league or water: the region's first province) */
export function areaContinent(ctx: Ctx, a: AreaRef): string {
  if (a.scale === 'continent') return a.id;
  if (a.scale === 'league') return a.id === 'world' || a.id === 'next' ? 'world' : a.id;
  // the provinces of a land area never change, nor the continent of a trade region: kept per game
  const holder = (ctx.s.power ?? ctx.content) as object;
  let m = continentOfArea.get(holder);
  if (!m) continentOfArea.set(holder, (m = new Map()));
  const key = `${a.scale}:${a.id}`;
  const hit = m.get(key);
  if (hit) return hit;
  const n = new Map<string, number>();
  for (const p of areaProvinces(ctx, a)) {
    const r = regionOf(ctx, p);
    n.set(r, (n.get(r) ?? 0) + 1);
  }
  const v = [...n.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0]?.[0] ?? 'other';
  m.set(key, v);
  return v;
}
const continentOfArea = new WeakMap<object, Map<string, string>>();

/** the subregions (inside countries) an area touches */
export function areaSubregions(ctx: Ctx, a: AreaRef): Set<string> {
  return new Set(areaProvinces(ctx, a).map((p) => subregionOf(ctx, p)));
}

/** the continent of a state (its capital's) — LIG-1 */
export function continentOf(ctx: Ctx, id: StateId): string {
  const cap = ctx.s.states[id]?.capital;
  return cap ? regionOf(ctx, cap) : 'europe';
}
