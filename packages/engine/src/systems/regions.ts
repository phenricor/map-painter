// Strategic regions and interests (docs/11 § 5.1). A state always has interest in the regions where it holds land and
// in the regions next to them by land; declared interests add more, within a quota set by its tier and navy.
import type { StateId } from '@mp/shared';
import type { Ctx } from '../ctx';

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

/** region of a province (content: regions.json rules) */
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
  if (st.tier === 'great_power') return Math.min(8, 3 + Math.floor(st.navy.ships / 25));
  if (st.tier === 'secondary') return 1;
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
  for (const r of held) for (const n of regionNeighbours(ctx, r)) out.add(n);
  for (const r of ctx.s.states[id]?.interests ?? []) out.add(r);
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
  if (interestsOf(ctx, id).has(region)) return 'Já há interesse nessa região.';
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
      const held = regionsHeld(ctx, id);
      const near = new Set(held);
      for (const r of held) for (const n of regionNeighbours(ctx, r)) near.add(n);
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
