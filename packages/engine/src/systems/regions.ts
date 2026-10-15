// Regions of interest and interests (docs/11 § 5.1). Since 0.14.0 (spec con-1) the region of interest is the continent;
// the region inside a country (spec geo-1: Andaluzia, Sul do Brasil) is the `subregion`. A state always has interest in the
// continents where it holds land and in those its land borders; declared interests add more, within a quota set by its
// tier and navy.
import type { StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { reachZones, zonePresence } from './naval';

const adjCache = new WeakMap<object, Map<string, Set<string>>>();
const provRegion = new WeakMap<object, Map<string, string>>();
/** per-turn caches (a new Ctx each step): what a state holds and wants, computed once per turn like the horizon */
const heldCache = new WeakMap<Ctx, Map<StateId, Set<string>>>();
const interestCache = new WeakMap<Ctx, Map<StateId, Set<string>>>();
function turnCache(w: WeakMap<Ctx, Map<StateId, Set<string>>>, ctx: Ctx): Map<StateId, Set<string>> {
  let m = w.get(ctx);
  if (!m) w.set(ctx, (m = new Map()));
  return m;
}

/** the continent of a province: the region of interest (spec 0.14.0 con-1) */
export function regionOf(ctx: Ctx, pid: string): string {
  let m = provRegion.get(ctx.content);
  if (!m) provRegion.set(ctx.content, (m = new Map(ctx.content.provinces.map((p) => [p.id, p.region ?? 'other']))));
  return m.get(pid) ?? 'other';
}

/** regions that touch each other by land */
export function regionNeighbours(ctx: Ctx, region: string): Set<string> {
  let m = adjCache.get(ctx.content);
  if (!m) {
    m = new Map();
    for (const p of ctx.content.provinces) {
      const a = regionOf(ctx, p.id);
      for (const n of ctx.adjacency(p.id)) {
        const b = regionOf(ctx, n);
        if (a === b) continue;
        if (!m.has(a)) m.set(a, new Set());
        if (!m.has(b)) m.set(b, new Set());
        m.get(a)!.add(b);
        m.get(b)!.add(a);
      }
    }
    adjCache.set(ctx.content, m);
  }
  return m.get(region) ?? new Set();
}

export function regionName(ctx: Ctx, region: string): string {
  return ctx.content.regions.find((r) => r.id === region)?.name ?? region;
}

/** regions where the state owns provinces, plus the abstract regions of its colonies */
export function regionsHeld(ctx: Ctx, id: StateId): Set<string> {
  const cache = turnCache(heldCache, ctx);
  const hit = cache.get(id);
  if (hit) return hit;
  const out = new Set<string>();
  cache.set(id, out);
  for (const pid of ctx.provincesOf(id)) out.add(regionOf(ctx, pid));
  for (const cid of ctx.s.states[id]?.colonies ?? []) {
    const c = ctx.s.exterior.colonies[cid];
    if (c?.owner === id) out.add(c.region);
  }
  return out;
}

/** declared-interest quota (docs/11 § 5.1) */
export function interestQuota(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  if (!st) return 0;
  const g = ctx.bal.geography;
  if (st.tier === 'great_power') return Math.min(g.gpQuotaMax, 1 + Math.floor(st.navy.ships / g.gpQuotaShips));
  if (st.tier === 'secondary') return g.secondaryQuota;
  return 0;
}

/** every region the state has interest in: held, land-adjacent to held, declared */
export function interestsOf(ctx: Ctx, id: StateId): Set<string> {
  const cache = turnCache(interestCache, ctx);
  const hit = cache.get(id);
  if (hit) return hit;
  const held = regionsHeld(ctx, id);
  const out = new Set(held);
  cache.set(id, out);
  for (const r of borderRegions(ctx, id)) out.add(r);
  for (const r of ctx.s.states[id]?.interests ?? []) out.add(r);
  return out;
}

/** the continents the state's own land touches by land (a continent is too big for "next to one you hold") */
function borderRegions(ctx: Ctx, id: StateId): Set<string> {
  const out = new Set<string>();
  for (const pid of ctx.provincesOf(id)) {
    const r = regionOf(ctx, pid);
    for (const n of ctx.adjacency(pid)) {
      const rn = regionOf(ctx, n);
      if (rn !== r && rn !== 'other') out.add(rn);
    }
  }
  return out;
}

/** does `a` have interest in a region where `b` holds land? */
export function hasInterestIn(ctx: Ctx, a: StateId, b: StateId): boolean {
  const mine = interestsOf(ctx, a);
  for (const r of regionsHeld(ctx, b)) if (mine.has(r)) return true;
  return false;
}

const regionSize = new WeakMap<object, Map<string, number>>();
/** share of a region's provinces held by a state (the state's own provinces are few: count those) */
export function regionShare(ctx: Ctx, id: StateId, region: string): number {
  let sizes = regionSize.get(ctx.content);
  if (!sizes) {
    sizes = new Map();
    for (const p of ctx.content.provinces) {
      const r = regionOf(ctx, p.id);
      sizes.set(r, (sizes.get(r) ?? 0) + 1);
    }
    regionSize.set(ctx.content, sizes);
  }
  const total = sizes.get(region) ?? 0;
  if (!total) return 0;
  let mine = 0;
  for (const pid of ctx.provincesOf(id)) if (regionOf(ctx, pid) === region) mine++;
  return mine / total;
}

/** share of each region's provinces that is still native land */
function nativeShares(ctx: Ctx): Map<string, number> {
  const n = new Map<string, number>();
  const all = new Map<string, number>();
  for (const pid in ctx.s.provinces) {
    const r = regionOf(ctx, pid);
    all.set(r, (all.get(r) ?? 0) + 1);
    if (ctx.s.states[ctx.s.provinces[pid].owner]?.flags.native !== undefined) n.set(r, (n.get(r) ?? 0) + 1);
  }
  return new Map([...n].map(([r, k]) => [r, k / (all.get(r) ?? 1)]));
}

/** declare an interest: costs prestige, matures in `matureMonths` (docs/11 § 5.1). Returns an error text or null. */
export function declareInterest(ctx: Ctx, id: StateId, region: string): string | null {
  const st = ctx.s.states[id];
  if (!st) return 'Estado inválido.';
  if (!ctx.content.regions.some((r) => r.id === region)) return 'Região inexistente.';
  if (interestsOf(ctx, id).has(region)) return 'Já há interesse nesse continente.';
  if ((st.pendingInterests ?? []).some((p) => p.region === region)) return 'A declaração já está em curso.';
  const used = (st.interests?.length ?? 0) + (st.pendingInterests?.length ?? 0);
  const quota = interestQuota(ctx, id);
  if (used >= quota) return quota === 0 ? 'Só grandes potências e potências secundárias declaram interesses fora da própria vizinhança.' : `Cota de interesses esgotada (${quota}).`;
  const cost = ctx.bal.spheres.interestPrestige;
  if (st.prestige < cost) return `Exige prestígio ${cost}.`;
  st.prestige -= cost;
  (st.pendingInterests ??= []).push({ region, turn: ctx.turn + ctx.bal.spheres.interestMatureMonths });
  interestCache.get(ctx)?.delete(id);
  ctx.chronicle('news', [id], `${st.name} declara interesse em ${regionName(ctx, region)}.`, { region }, 1);
  return null;
}

export function withdrawInterest(ctx: Ctx, id: StateId, region: string): boolean {
  const st = ctx.s.states[id];
  if (!st) return false;
  const before = (st.interests?.length ?? 0) + (st.pendingInterests?.length ?? 0);
  st.interests = (st.interests ?? []).filter((r) => r !== region);
  st.pendingInterests = (st.pendingInterests ?? []).filter((p) => p.region !== region);
  interestCache.get(ctx)?.delete(id);
  return (st.interests.length + st.pendingInterests.length) < before;
}

/**
 * Yearly: pending declarations mature; AI great powers and secondaries declare interests where their ambition,
 * rivals and partners are (score by number of target provinces and strategic partners there).
 */
export function interestsYearly(ctx: Ctx): void {
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.pendingInterests?.length) {
      const ready = st.pendingInterests.filter((p) => p.turn <= ctx.turn);
      st.pendingInterests = st.pendingInterests.filter((p) => p.turn > ctx.turn);
      for (const p of ready) if (!(st.interests ??= []).includes(p.region)) st.interests.push(p.region);
      interestCache.get(ctx)?.delete(id);
    }
    // a declared interest that is now held or adjacent is implicit: free the slot
    if (st.interests?.length) {
      const near = new Set([...regionsHeld(ctx, id), ...borderRegions(ctx, id)]);
      st.interests = st.interests.filter((r) => !near.has(r));
    }
    if (ctx.isPlayer(id) && !ctx.s.meta.autopilot) continue;
    const quota = interestQuota(ctx, id);
    const used = (st.interests?.length ?? 0) + (st.pendingInterests?.length ?? 0);
    if (used >= quota || st.tier === 'insurgent' || st.flags.rebel) continue;
    const mine = interestsOf(ctx, id);
    const score = new Map<string, number>();
    const add = (r: string, v: number) => {
      if (mine.has(r) || r === 'other') return;
      score.set(r, (score.get(r) ?? 0) + v);
    };
    const amb = ctx.s.ambitions.ai[id];
    const def = amb ? ctx.content.ambitions.find((a) => a.id === amb.id) : undefined;
    for (const p of def?.targets ?? []) add(regionOf(ctx, ctx.resolveProvince(p)), 3);
    for (const x of [...(st.strategy?.contain ?? []), ...(st.strategy?.align ?? [])]) if (ctx.exists(x)) for (const r of regionsHeld(ctx, x)) add(r, 2);
    // native lands to colonize (docs/11 § 9.2): the more of the region is still stateless, the stronger the pull
    if (st.tier === 'great_power' && st.navy.ships >= 30) for (const [r, share] of nativeShares(ctx)) add(r, 1 + 2 * share);
    const best = [...score.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
    if (best && best[1] >= 2) declareInterest(ctx, id, best[0]);
  }
}

/**
 * Yearly balance of power outside Europe (docs/11 § 12, W-A5): a state that has grown to more than a quarter of a
 * region (10 points or more above its first-year share) draws the containment of the strongest great power with interest there, unless that power already protects it or is
 * its ally. Containment feeds the AI's war and play choices; it is how a Brazil that swallows South America meets
 * resistance.
 */
export function containmentYearly(ctx: Ctx): void {
  const gps = ctx.liveStates().filter((g) => ctx.s.states[g].tier === 'great_power');
  if (!gps.length) return;
  const europe = new Set(ctx.content.regions.filter((r) => (r.area ?? 'europe') === 'europe').map((r) => r.id));
  for (const id of ctx.liveStates()) {
    const X = ctx.s.states[id];
    if (X.tier === 'great_power' || X.tier === 'insurgent' || X.flags.rebel || X.flags.native !== undefined) continue;
    if (europe.has(regionOf(ctx, X.capital))) continue;
    // only growth counts: the share each state held the first year is remembered
    const big = [...regionsHeld(ctx, id)].filter((r) => {
      const share = regionShare(ctx, id, r);
      const key = `hold0:${id}:${r}`;
      if (ctx.s.worldFlags[key] === undefined) ctx.s.worldFlags[key] = Math.round(share * 100) / 100;
      return share > 0.25 && share - Number(ctx.s.worldFlags[key]) >= 0.1;
    });
    if (!big.length) continue;
    if (gps.some((g) => X.sphereOf === g || X.overlord === g || (ctx.s.states[g].strategy?.contain ?? []).includes(id))) continue;
    const allies = new Set(ctx.allies(id));
    const g = gps
      .filter((x) => !allies.has(x) && !(ctx.isPlayer(x) && !ctx.s.meta.autopilot) && big.some((r) => interestsOf(ctx, x).has(r)))
      .sort((a, b) => ctx.s.states[b].prestige - ctx.s.states[a].prestige || (a < b ? -1 : 1))[0];
    if (!g) continue;
    const G = ctx.s.states[g];
    if (!G.strategy) continue;
    G.strategy.contain = [...G.strategy.contain, id].slice(-6);
    ctx.addRelation(g, id, -10);
    ctx.chronicle('news', [g, id], `${G.name} passa a ver em ${X.name} uma ameaça ao equilíbrio de ${regionName(ctx, big[0])}.`, { region: big[0] }, 1);
  }
}

// ------------------------------------------------------------------ spec 0.10.0 con-1: interest in levels

export type InterestLevel = 'none' | 'low' | 'medium' | 'high' | 'critical';
export const INTEREST_LEVELS: InterestLevel[] = ['none', 'low', 'medium', 'high', 'critical'];
export const INTEREST_PT: Record<InterestLevel, string> = { none: 'nenhum', low: 'pouco', medium: 'médio', high: 'alto', critical: 'crítico' };
export const levelRank = (l: InterestLevel) => INTEREST_LEVELS.indexOf(l);

export interface InterestInfo {
  points: number;
  level: InterestLevel;
  /** the points by source, for the tip (pt-BR keys) */
  parts: Record<string, number>;
}

const levelCache = new WeakMap<Ctx, Map<StateId, Map<string, InterestInfo>>>();
const zoneRegionCache = new WeakMap<object, Map<string, Set<string>>>();
/** the regions whose coast a sea zone washes */
function zoneRegions(ctx: Ctx): Map<string, Set<string>> {
  let m = zoneRegionCache.get(ctx.content);
  if (!m) {
    m = new Map();
    for (const p of ctx.content.provinces) {
      const z = (p as { seaZone?: string }).seaZone;
      if (!z) continue;
      if (!m.has(z)) m.set(z, new Set());
      m.get(z)!.add(regionOf(ctx, p.id));
    }
    zoneRegionCache.set(ctx.content, m);
  }
  return m;
}

function levelOfPoints(ctx: Ctx, p: number): InterestLevel {
  const t = ctx.bal.interests.levels;
  return p >= t.critical ? 'critical' : p >= t.high ? 'high' : p >= t.medium ? 'medium' : p >= t.low ? 'low' : 'none';
}

/** Every region where `id` has some interest, with points and parts (once per turn). */
export function interestMap(ctx: Ctx, id: StateId): Map<string, InterestInfo> {
  let byState = levelCache.get(ctx);
  if (!byState) levelCache.set(ctx, (byState = new Map()));
  const hit = byState.get(id);
  if (hit) return hit;
  const out = new Map<string, InterestInfo>();
  byState.set(id, out);
  // the levels the tick stored for this year and this map (refreshInterests), when still valid
  const stored = ctx.s.interestCache;
  if (stored && stored.epoch === interestEpoch(ctx) && !stored.dirty?.includes(id)) {
    for (const [r, v] of Object.entries(stored.levels[id] ?? {})) out.set(r, { points: v.points, level: levelOfPoints(ctx, v.points), parts: v.parts });
    return out;
  }
  const parts = new Map([...baseParts(ctx, id)].map(([r, p]) => [r, { ...p }]));
  // spec 0.10.0 con-1/riv-1: a declared rival with a high stake in a region draws you there too (from the rival's own
  // stake, without rivals, so two rivals never feed each other)
  const rv = ctx.bal.rivals.interestPoints;
  if (ctx.bal.features.rivals && rv > 0)
    for (const r of ctx.s.states[id]?.rivals ?? []) {
      if (!ctx.exists(r)) continue;
      for (const [reg, p] of baseParts(ctx, r)) {
        if (levelRank(levelOfPoints(ctx, sumParts(p))) < 3) continue;
        const mine = parts.get(reg) ?? {};
        mine['rival'] = rv;
        parts.set(reg, mine);
      }
    }
  for (const [r, p] of parts) {
    const points = sumParts(p);
    out.set(r, { points, level: levelOfPoints(ctx, points), parts: Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Math.round(v)])) });
  }
  return out;
}

const interestEpoch = (ctx: Ctx) => String(ctx.date.year);

/** a change of owner: the two owners and their neighbours are recomputed at the next refresh */
export function markInterestDirty(ctx: Ctx, pid: string, from: StateId, to: StateId): void {
  const c = ctx.s.interestCache;
  if (!c) return;
  const d = new Set(c.dirty ?? []);
  d.add(from);
  d.add(to);
  for (const n of ctx.adjacency(pid)) {
    const o = ctx.s.provinces[n]?.owner;
    if (o) d.add(o);
  }
  c.dirty = [...d].sort();
}

/** con-1 "calculado todo ano e quando o território muda": the tick stores every state's levels at those moments (so the
 *  views and the AI read the same numbers, and a save carries them) */
export function refreshInterests(ctx: Ctx): void {
  if (!ctx.bal.features.congressInterest) return;
  const epoch = interestEpoch(ctx);
  const prev = ctx.s.interestCache;
  if (prev?.epoch === epoch && !prev.dirty?.length) return;
  // the same year with a few states touched by the map: only those; a new year: everyone
  const only = prev?.epoch === epoch ? new Set(prev.dirty) : null;
  delete ctx.s.interestCache;
  levelCache.delete(ctx);
  baseCache.delete(ctx);
  worldCache.delete(ctx);
  atLeastCache.delete(ctx);
  const levels: Record<StateId, Record<string, { points: number; parts: Record<string, number> }>> = only ? { ...prev!.levels } : {};
  for (const id of ctx.liveStates()) {
    if (only && !only.has(id) && levels[id]) continue;
    const m: Record<string, { points: number; parts: Record<string, number> }> = {};
    for (const [r, i] of interestMap(ctx, id)) m[r] = { points: i.points, parts: i.parts };
    levels[id] = m;
  }
  ctx.s.interestCache = { epoch, levels };
}

/** one pass over the world per Ctx: lost cores, spheres, vassals and guarantees by the state that holds them */
interface WorldIndex {
  lostCores: Map<StateId, Set<string>>;
  sphere: Map<StateId, string[]>;
  partners: Map<StateId, string[]>;
}
const worldCache = new WeakMap<Ctx, WorldIndex>();
function worldIndex(ctx: Ctx): WorldIndex {
  const hit = worldCache.get(ctx);
  if (hit) return hit;
  const W: WorldIndex = { lostCores: new Map(), sphere: new Map(), partners: new Map() };
  const push = (m: Map<StateId, string[]>, k: StateId, r: string) => m.set(k, [...(m.get(k) ?? []), r]);
  for (const pid in ctx.s.provinces) {
    const p = ctx.s.provinces[pid];
    for (const c of p.cores) {
      if (c === p.owner) continue;
      let set = W.lostCores.get(c);
      if (!set) W.lostCores.set(c, (set = new Set()));
      set.add(regionOf(ctx, pid));
    }
  }
  for (const x of ctx.liveStates()) {
    const X = ctx.s.states[x];
    const r = regionOf(ctx, X.capital);
    if (X.sphereOf && X.sphereOf !== x) push(W.sphere, X.sphereOf, r);
    if (X.overlord && X.overlord !== x) push(W.partners, X.overlord, r);
  }
  for (const t of ctx.s.diplomacy.treaties) if (t.type === 'guarantee' && ctx.s.states[t.members[1]]) push(W.partners, t.members[0], regionOf(ctx, ctx.s.states[t.members[1]].capital));
  worldCache.set(ctx, W);
  return W;
}

const sumParts = (p: Record<string, number>) => Math.round(Object.values(p).reduce((t, v) => t + v, 0));
const baseCache = new WeakMap<Ctx, Map<StateId, Map<string, Record<string, number>>>>();

/** the points by region and source, before the rivals' part */
function baseParts(ctx: Ctx, id: StateId): Map<string, Record<string, number>> {
  let byState = baseCache.get(ctx);
  if (!byState) baseCache.set(ctx, (byState = new Map()));
  const hit = byState.get(id);
  if (hit) return hit;
  const b = ctx.bal.interests.points;
  const parts = new Map<string, Record<string, number>>();
  byState.set(id, parts);
  const add = (r: string, k: string, v: number, cap?: number) => {
    if (r === 'other' || v <= 0) return;
    const p = parts.get(r) ?? {};
    p[k] = Math.min(cap ?? Infinity, (p[k] ?? 0) + v);
    parts.set(r, p);
  };
  const st = ctx.s.states[id];
  if (!st || !ctx.exists(id)) return parts;
  // land held, by the share of the state's people living there
  const pop = Math.max(1, ctx.population(id));
  const popIn = new Map<string, number>();
  for (const pid of ctx.provincesOf(id)) {
    const r = regionOf(ctx, pid);
    popIn.set(r, (popIn.get(r) ?? 0) + ctx.s.provinces[pid].population);
    for (const n of ctx.adjacency(pid)) {
      const rn = regionOf(ctx, n);
      if (rn !== r) add(rn, 'fronteira', b.border, b.border);
    }
  }
  // a speck counts little, a heartland a lot (by the square root of the share of the state's people)
  const areaOf = (r: string) => ctx.content.regions.find((x) => x.id === r)?.area ?? 'europe';
  const home = areaOf(regionOf(ctx, st.capital));
  for (const [r, v] of popIn) {
    add(r, 'províncias', b.provincesMin + (b.provincesMax - b.provincesMin) * Math.sqrt(Math.min(1, v / pop)), b.provincesMax);
    // land on another continent is a colony: an empire's stake in the region
    if (areaOf(r) !== home) add(r, 'colônias', b.colony, b.colony);
  }
  // the capital: critical; lost cores: high
  add(regionOf(ctx, st.capital), 'capital', b.critical, b.critical);
  const W = worldIndex(ctx);
  for (const r of W.lostCores.get(id) ?? []) add(r, 'núcleos', b.cores, b.cores);
  // colonies (abstract regions), spheres and subjects
  for (const cid of st.colonies ?? []) {
    const c = ctx.s.exterior.colonies[cid];
    if (c?.owner === id) add(c.region, 'colônias', b.colony, b.colony);
  }
  for (const r of W.sphere.get(id) ?? []) add(r, 'esfera', b.colony, b.colony);
  for (const r of W.partners.get(id) ?? []) add(r, 'vassalos e aliados', b.partner, b.partnerCap);
  for (const a of ctx.allies(id)) if (ctx.s.states[a]) add(regionOf(ctx, ctx.s.states[a].capital), 'vassalos e aliados', b.partner, b.partnerCap);
  // declared expansion
  for (const r of st.interests ?? []) add(r, 'expansão declarada', b.declared, b.declared);
  // a squadron that sails there (only a navy worth the name)
  if (st.navy.ships >= ctx.bal.interests.fleetMinShips) {
    const zr = zoneRegions(ctx);
    for (const z of reachZones(ctx, id).keys()) if (zonePresence(ctx, id, z) > ctx.bal.interests.fleetPresence) for (const r of zr.get(z) ?? []) add(r, 'esquadra', b.fleet, b.fleet);
  }
  return parts;
}

/** spec 0.10.0 § 9.7: the regions where `id` has at least `min` interest (the old set when the switch is off) */
const atLeastCache = new WeakMap<Ctx, Map<string, Set<string>>>();
export function interestsAtLeast(ctx: Ctx, id: StateId, min: InterestLevel): Set<string> {
  if (!ctx.bal.features.congressInterest) return interestsOf(ctx, id);
  let m = atLeastCache.get(ctx);
  if (!m) atLeastCache.set(ctx, (m = new Map()));
  const key = `${id}:${min}`;
  const hit = m.get(key);
  if (hit) return hit;
  const k = levelRank(min);
  const out = new Set<string>();
  for (const [r, i] of interestMap(ctx, id)) if (levelRank(i.level) >= k) out.add(r);
  m.set(key, out);
  return out;
}

/** § 9.7: does `a` have at least `min` interest in a region where `b` holds land? */
export function hasInterestAt(ctx: Ctx, a: StateId, b: StateId, min: InterestLevel): boolean {
  if (!ctx.bal.features.congressInterest) return hasInterestIn(ctx, a, b);
  const mine = interestsAtLeast(ctx, a, min);
  for (const r of regionsHeld(ctx, b)) if (mine.has(r)) return true;
  return false;
}

/** con-1: the level of interest of `id` in a region */
export function interestIn(ctx: Ctx, id: StateId, region: string): InterestInfo {
  return interestMap(ctx, id).get(region) ?? { points: 0, level: 'none', parts: {} };
}

// ------------------------------------------------------------------ spec 0.14.0 geo-1: the regions inside the countries

const subIndex = new WeakMap<object, { of: Map<string, string>; members: Map<string, string[]>; name: Map<string, string>; near: Map<string, Set<string>> }>();
function subregions(ctx: Ctx) {
  let x = subIndex.get(ctx.content);
  if (!x) {
    const of = new Map<string, string>();
    const members = new Map<string, string[]>();
    for (const p of ctx.content.provinces) {
      const r = p.subregion ?? `p:${p.id}`;
      of.set(p.id, r);
      if (!members.has(r)) members.set(r, []);
      members.get(r)!.push(p.id);
    }
    for (const list of members.values()) list.sort();
    const near = new Map<string, Set<string>>();
    for (const [r, list] of members) {
      const s = new Set<string>();
      for (const pid of list) for (const n of ctx.adjacency(pid)) if (of.get(n) && of.get(n) !== r) s.add(of.get(n)!);
      near.set(r, s);
    }
    x = { of, members, name: new Map(ctx.content.subregions.map((r) => [r.id, r.name])), near };
    subIndex.set(ctx.content, x);
  }
  return x;
}

const natives = new WeakMap<object, Map<string, string>>();
/** the natives who take a province back when its colony is given up (content: map/province-regions.json) */
export function nativeOf(ctx: Ctx, pid: string): StateId | undefined {
  let m = natives.get(ctx.content);
  if (!m) natives.set(ctx.content, (m = new Map(ctx.content.provinces.filter((p) => p.native).map((p) => [p.id, p.native!]))));
  return m.get(pid);
}
const countries = new WeakMap<object, Map<string, string>>();
/** the modern country of the map a province belongs to (content data: the source unit of the province) */
export function modernCountry(ctx: Ctx, pid: string): string | undefined {
  let m = countries.get(ctx.content);
  if (!m) countries.set(ctx.content, (m = new Map(ctx.content.provinces.filter((p) => p.country).map((p) => [p.id, p.country!]))));
  return m.get(pid);
}

/** the region (inside a country) of a province */
export function subregionOf(ctx: Ctx, pid: string): string {
  return subregions(ctx).of.get(pid) ?? `p:${pid}`;
}
export function subregionName(ctx: Ctx, id: string): string {
  return subregions(ctx).name.get(id) ?? (id.startsWith('p:') ? ctx.provinceName(id.slice(2)) : id);
}
/** every province of a region, in id order */
export function subregionProvinces(ctx: Ctx, id: string): string[] {
  return subregions(ctx).members.get(id) ?? [];
}
export function isSubregion(ctx: Ctx, id: string): boolean {
  return subregions(ctx).name.has(id);
}
/** a region by its id or its name (accents and case ignored) */
export function findSubregion(ctx: Ctx, key: string): string | undefined {
  const t = subregions(ctx);
  if (t.name.has(key)) return key;
  const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const k = norm(key);
  return [...t.name.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).find(([, n]) => norm(n) === k)?.[0];
}
/** the regions a state holds land in, with how many of their provinces it holds */
export function subregionsOf(ctx: Ctx, id: StateId): { id: string; name: string; mine: number; total: number }[] {
  const count = new Map<string, number>();
  for (const pid of ctx.provincesOf(id)) count.set(subregionOf(ctx, pid), (count.get(subregionOf(ctx, pid)) ?? 0) + 1);
  return [...count.entries()]
    .map(([r, mine]) => ({ id: r, name: subregionName(ctx, r), mine, total: subregionProvinces(ctx, r).length }))
    .sort((a, b) => b.mine - a.mine || (a.id < b.id ? -1 : 1));
}

/** docs/11 § 5.5 (spec 0.14.0): the share of a province's neighbourhood — its region and the regions bordering it —
 *  that a state holds. The counterweight checks a state that already dominates there. */
export function neighbourhoodShare(ctx: Ctx, id: StateId, pid: string): number {
  const x = subregions(ctx);
  const r = subregionOf(ctx, pid);
  let total = 0;
  let mine = 0;
  for (const reg of [r, ...(x.near.get(r) ?? [])]) {
    for (const q of x.members.get(reg) ?? []) {
      total++;
      if (ctx.s.provinces[q]?.owner === id) mine++;
    }
  }
  return total ? mine / total : 0;
}
