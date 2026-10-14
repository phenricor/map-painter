// Power projection (docs/11 § 6): naval reach over a graph of sea zones, sea control per zone, transport capacity
// for landings and tropical attrition. `ctx.reachable` delegates here.
import { treatyPortsOf } from './colonial';
import type { StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { hasTech, techBonus } from './research';
import { peaceWorksOf } from './economy';
import { subregionOf } from './regions';
import { provinceDef } from './colonize';

const R = 6371;
function haversine(a: [number, number], b: [number, number]): number {
  const toR = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toR;
  const dLon = (b[0] - a[0]) * toR;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toR) * Math.cos(b[1] * toR) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

interface SeaGraph {
  zones: string[];
  /** zone → [neighbour, km] */
  edges: Map<string, [string, number][]>;
}
const graphCache = new WeakMap<object, SeaGraph>();
/** sea zones with distances between neighbours (centroids of their coastal provinces; 800 km when unknown) */
export function seaGraph(ctx: Ctx): SeaGraph {
  let g = graphCache.get(ctx.content);
  if (g) return g;
  const sz = ctx.content.seaZones;
  const lonlat = new Map(ctx.content.provinces.filter((p) => p.lonlat).map((p) => [p.id, p.lonlat!]));
  const centre = new Map<string, [number, number] | undefined>();
  for (const z of Object.keys(sz).sort()) {
    const pts = sz[z].provinces.map((p) => lonlat.get(p)).filter((x): x is [number, number] => !!x);
    centre.set(z, pts.length ? [pts.reduce((t, p) => t + p[0], 0) / pts.length, pts.reduce((t, p) => t + p[1], 0) / pts.length] : undefined);
  }
  const edges = new Map<string, [string, number][]>();
  for (const z of Object.keys(sz).sort()) {
    const list: [string, number][] = [];
    for (const n of [...(sz[z].neighbors ?? [])].sort()) {
      const a = centre.get(z);
      const b = centre.get(n);
      list.push([n, a && b ? Math.max(200, Math.round(haversine(a, b))) : 800]);
    }
    edges.set(z, list);
  }
  g = { zones: Object.keys(sz).sort(), edges };
  graphCache.set(ctx.content, g);
  return g;
}

/** how far from a friendly base a fleet operates (docs/11 § 6.1) */
export function reachKm(ctx: Ctx, id: StateId): number {
  // without a fleet worth the name, nothing sails beyond its own (and its friends') waters
  const ships = ctx.s.states[id]?.navy.ships ?? 0;
  if (ships < ctx.bal.naval.minShips) return 0;
  // a small navy stays coastal whatever its ships can do: projection needs a fleet (docs/11 § 6.1)
  const b = ctx.bal.naval;
  if (ships < b.oceanShips) return b.coastalKm;
  // the range the ships allow grows with the fleet: full at `fullShips` (a few frigates do not make a world power)
  const tech = Math.max(b.coastalKm, techBonus(ctx, id, 'reachKm'));
  return Math.round(b.coastalKm + (tech - b.coastalKm) * Math.min(1, (ships - b.oceanShips) / (b.fullShips - b.oceanShips)));
}

/** friendly bases: own coast, dependencies and protected states, allies with military access */
const sphereCache = new WeakMap<Ctx, Map<StateId, StateId[]>>();
function protectedBy(ctx: Ctx, gp: StateId): StateId[] {
  let m = sphereCache.get(ctx);
  if (!m) {
    m = new Map();
    for (const x of ctx.liveStates()) {
      const g = ctx.s.states[x].sphereOf;
      if (g) m.set(g, [...(m.get(g) ?? []), x]);
    }
    sphereCache.set(ctx, m);
  }
  return m.get(gp) ?? [];
}

export function baseZones(ctx: Ctx, id: StateId): Set<string> {
  const out = new Set(ctx.seaZonesOf(id));
  const st = ctx.s.states[id];
  const friends = new Set<StateId>(st?.vassals ?? []);
  for (const x of protectedBy(ctx, id)) friends.add(x);
  for (const t of ctx.treatiesOf(id)) if (t.type === 'military_access' || t.type === 'alliance') for (const m of t.members) if (m !== id) friends.add(m);
  if (st?.overlord) friends.add(st.overlord);
  for (const f of friends) for (const z of ctx.seaZonesOf(f)) out.add(z);
  // spec 0.10.0 col-1: a treaty port is a coaling station
  for (const pid of treatyPortsOf(ctx, id)) {
    const z = ctx.s.provinces[pid]?.seaZone;
    if (z) out.add(z);
  }
  return out;
}

/** spec 0.18.0 mar-6: the straits barred to `id` this month — an enemy in one of its wars dominates them on Barrar
 *  (read from the wars' seas of the month before, so the search stays pure) */
const closedCache = new WeakMap<Ctx, Map<StateId, string[]>>();
export function closedStraits(ctx: Ctx, id: StateId): string[] {
  let m = closedCache.get(ctx);
  if (!m) closedCache.set(ctx, (m = new Map()));
  const hit = m.get(id);
  if (hit) return hit;
  const out = new Set<string>();
  for (const w of Object.values(ctx.s.wars)) {
    const side = w.attackers.includes(id) ? 'att' : w.defenders.includes(id) ? 'def' : null;
    if (!side) continue;
    for (const z of w.seas ?? []) if (z.strait && z.dominance && z.dominance !== side && z.squadrons.some((q) => q.side === z.dominance && q.mission === 'bar')) out.add(z.zone);
  }
  const list = [...out].sort();
  m.set(id, list);
  return list;
}

const reachCache = new WeakMap<Ctx, Map<StateId, Map<string, number>>>();
/** the search depends only on the bases and the range: memoised across turns (pure, so determinism holds) */
const searchMemo = new WeakMap<object, Map<string, Map<string, number>>>();
/**
 * Zones a state's fleet reaches, with the distance sailed since the last friendly base (0 at a base).
 * Dijkstra where entering a base zone resets the distance; a zone is reached when the distance fits the range.
 */
export function reachZones(ctx: Ctx, id: StateId): Map<string, number> {
  let m = reachCache.get(ctx);
  if (!m) reachCache.set(ctx, (m = new Map()));
  const hit = m.get(id);
  if (hit) return hit;
  const g = seaGraph(ctx);
  const bases = baseZones(ctx, id);
  const range = reachKm(ctx, id);
  // mar-6: a barred strait cuts its passage (between two zones) or closes its zone
  const closed = closedStraits(ctx, id);
  const cutEdge = new Set<string>();
  const cutZone = new Set<string>();
  for (const sid of closed) {
    const d = ctx.content.straits.find((x) => x.id === sid) ?? ctx.content.straits.find((x) => x.zone === sid);
    if (d?.between) (cutEdge.add(`${d.between[0]}|${d.between[1]}`), cutEdge.add(`${d.between[1]}|${d.between[0]}`));
    else if (d?.zone && !bases.has(d.zone)) cutZone.add(d.zone);
  }
  const key = `${range}|${[...bases].sort().join(',')}|${closed.join(',')}`;
  let memo = searchMemo.get(ctx.content);
  if (!memo) searchMemo.set(ctx.content, (memo = new Map()));
  const known = memo.get(key);
  if (known) {
    m.set(id, known);
    return known;
  }
  if (memo.size > 4000) memo.clear();
  const dist = new Map<string, number>();
  const queue: [string, number][] = [];
  for (const z of [...bases].sort()) {
    dist.set(z, 0);
    queue.push([z, 0]);
  }
  while (queue.length) {
    // tiny graphs (16 zones in Europe, a few hundred in the world): a linear pick is enough
    let bi = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i][1] < queue[bi][1] || (queue[i][1] === queue[bi][1] && queue[i][0] < queue[bi][0])) bi = i;
    const [z, d] = queue.splice(bi, 1)[0];
    if (d > (dist.get(z) ?? Infinity)) continue;
    for (const [n, km] of g.edges.get(z) ?? []) {
      if (cutZone.has(n) || cutEdge.has(`${z}|${n}`)) continue;
      const nd = bases.has(n) ? 0 : d + km;
      if (nd > range) continue;
      if (nd < (dist.get(n) ?? Infinity)) {
        dist.set(n, nd);
        queue.push([n, nd]);
      }
    }
  }
  m.set(id, dist);
  memo.set(key, dist);
  return dist;
}

/** `a` reaches `b` by land or by sea (docs/11 § 6.1) */
export function navalReach(ctx: Ctx, a: StateId, b: StateId): boolean {
  const zones = reachZones(ctx, a);
  if (!zones.size) return false;
  for (const z of ctx.seaZonesOf(b)) if (zones.has(z)) return true;
  return false;
}

/** fleet strength: ships × quality × hulls (steam, armour, steel, dreadnoughts) */
export function navalStrength(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  if (!st) return 0;
  return st.navy.ships * (st.navy.quality / 50) * (1 + techBonus(ctx, id, 'seaPower'));
}

const coalCache = new WeakMap<Ctx, Map<StateId, Set<string>>>();
/** spec 0.10.0 pib-12: the zones within `coalHops` of a coaling station (own ports and naval bases, colonies,
 *  dependencies, allies and treaty ports: the friendly bases) */
export function coaledZones(ctx: Ctx, id: StateId): Set<string> {
  let m = coalCache.get(ctx);
  if (!m) coalCache.set(ctx, (m = new Map()));
  const hit = m.get(id);
  if (hit) return hit;
  const g = seaGraph(ctx);
  const out = new Set(baseZones(ctx, id));
  let frontier = [...out];
  for (let hop = 0; hop < ctx.bal.naval.coalHops; hop++) {
    const next: string[] = [];
    for (const z of frontier) for (const [n] of g.edges.get(z) ?? []) if (!out.has(n)) (out.add(n), next.push(n));
    frontier = next;
  }
  m.set(id, out);
  return out;
}

/** pib-12: a steam fleet without a coaling station near the zone loses 30% of its strength there */
export function coalingMult(ctx: Ctx, id: StateId, zone: string): number {
  const st = ctx.s.states[id];
  if (!ctx.bal.features.markets || !st?.navy.steam) return 1;
  return coaledZones(ctx, id).has(zone) ? 1 : 1 - ctx.bal.naval.coalPenalty;
}

/** presence of a state's fleet in a zone: full at its bases, less the farther it sails (docs/11 § 6.2) */
export function zonePresence(ctx: Ctx, id: StateId, zone: string): number {
  const d = reachZones(ctx, id).get(zone);
  if (d === undefined) return 0;
  const base = d === 0;
  const coast = base && ctx.seaZonesOf(id).has(zone) ? 1 + techBonus(ctx, id, 'coastDefense') : 1;
  return navalStrength(ctx, id) * (base ? coast : ctx.bal.naval.reachPresence * Math.max(0.3, 1 - d / reachKm(ctx, id)) * coalingMult(ctx, id, zone));
}

/** can the attacking side land on a zone? It must reach it and not be outgunned there (docs/11 § 6.2) */
export function landingPossible(ctx: Ctx, attackers: StateId[], defenders: StateId[], zone: string): boolean {
  const att = attackers.reduce((t, x) => t + zonePresence(ctx, x, zone), 0);
  if (att <= 0) return false;
  const def = defenders.reduce((t, x) => t + zonePresence(ctx, x, zone), 0);
  return att >= Math.max(3, def * ctx.bal.naval.landingSuperiority);
}

/** thousands of men a fleet can carry and supply overseas (docs/11 § 6.1) */
export function transportCapacity(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  if (!st) return 0;
  // spec 0.8.0 paz-1: naval bases carry more troops
  return st.navy.ships * ctx.bal.naval.transportPerShip * Math.max(1, techBonus(ctx, id, 'transport')) * (1 + peaceWorksOf(ctx, id).navalBases * ctx.bal.peaceWorks.navalBaseTransport);
}

/**
 * Tropical attrition for an army fighting in a tropical region it does not come from (docs/11 § 6.3): monthly share of
 * the force lost to disease, cut by quinine and tropical medicine.
 */
export function tropicalAttrition(ctx: Ctx, id: StateId, provinces: string[]): number {
  if (!provinces.length) return 0;
  const there = provinces.filter((p) => provinceDef(ctx, p).tropical);
  if (!there.length) return 0;
  // spec 0.14.0: an army raised in the tropics, or fighting in a region where its state holds land, is used to it
  const cap = ctx.s.states[id]?.capital;
  if (cap && provinceDef(ctx, cap).tropical) return 0;
  const home = new Set(ctx.provincesOf(id).map((p) => subregionOf(ctx, p)));
  if (there.every((p) => home.has(subregionOf(ctx, p)))) return 0;
  const cut = Math.min(0.95, techBonus(ctx, id, 'tropical') + techBonus(ctx, id, 'attrition'));
  return ctx.bal.naval.tropicalAttrition * (there.length / provinces.length) * (1 - cut);
}

/** a fleet that can go up rivers (river steamers) */
export function hasRiverSteamers(ctx: Ctx, id: StateId): boolean {
  return hasTech(ctx, id, 'river_steamer');
}
