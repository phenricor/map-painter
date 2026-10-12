// Spec 0.10.0 dip-1..dip-5: an action of rapprochement needs a real reason between the two states — a link — and the
// distance between them weighs on the answer, less as the century shrinks the world. Without a link only the gestures
// of contact remain. The AI goes through the same rules (acceptance).
import type { Bloc, DiploActionKind, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { interestMap, levelRank } from './regions';
import { blocMembers } from './blocs';
import { hasTech } from './research';

export type LinkKind = 'border' | 'rival' | 'region' | 'bloc' | 'dynasty' | 'metropole' | 'treaty';
export const LINK_PT: Record<LinkKind, string> = {
  border: 'Fronteira',
  rival: 'Rival comum',
  region: 'Região de interesse',
  bloc: 'Bloco',
  dynasty: 'Casa reinante',
  metropole: 'Antiga metrópole',
  treaty: 'Tratado vigente',
};

/** the actions that need a link (dip-1); the gestures of contact never do */
export const LINKED_ACTIONS: DiploActionKind[] = ['alliance', 'defensive_pact', 'guarantee', 'sphere', 'customs_union', 'dynastic_marriage', 'military_access', 'request_guarantee', 'request_sphere', 'join_union'];
/** the treaties an isolated country refuses (dip-4) */
export const ISOLATION_BLOCKS: DiploActionKind[] = ['alliance', 'defensive_pact', 'guarantee', 'customs_union', 'military_access', 'dynastic_marriage', 'sphere', 'join_union', 'request_guarantee', 'request_sphere'];
/** crowns that do not marry into European houses before the year in balance.links.asianMarriageFrom (dip-3) */
export const ASIAN_CROWNS = new Set(['JAP', 'CHN', 'OTT', 'PER', 'KOR', 'SIA']);

const dynKey = (a: StateId, b: StateId) => (a < b ? `dyn:${a}:${b}` : `dyn:${b}:${a}`);

/** a dynastic marriage binds the two houses for `dynastyYears` (dip-3) */
export function recordMarriage(ctx: Ctx, a: StateId, b: StateId): void {
  ctx.s.worldFlags[dynKey(a, b)] = ctx.turn;
}

function sharedContain(ctx: Ctx, a: StateId, b: StateId): StateId | undefined {
  const ca = new Set(ctx.s.states[a]?.strategy?.contain ?? []);
  const declaredA = new Set(ctx.s.states[a]?.rivals ?? []);
  for (const x of [...(ctx.s.states[b]?.rivals ?? []), ...(ctx.s.states[b]?.strategy?.contain ?? [])]) if ((ca.has(x) || declaredA.has(x)) && ctx.exists(x) && x !== a && x !== b) return x;
  return undefined;
}

/** every link between two states, with a short description for the screen */
export function linksBetween(ctx: Ctx, a: StateId, b: StateId): { kind: LinkKind; label: string }[] {
  const out: { kind: LinkKind; label: string }[] = [];
  const A = ctx.s.states[a];
  const B = ctx.s.states[b];
  if (!A || !B || a === b) return out;
  if (ctx.neighbors(a).includes(b)) out.push({ kind: 'border', label: LINK_PT.border });
  const r = sharedContain(ctx, a, b);
  if (r) out.push({ kind: 'rival', label: `${LINK_PT.rival}: ${ctx.stateName(r)}` });
  const ma = interestMap(ctx, a);
  const mb = interestMap(ctx, b);
  for (const [reg, ia] of ma) {
    const ib = mb.get(reg);
    if (ib && levelRank(ia.level) >= 2 && levelRank(ib.level) >= 2) {
      out.push({ kind: 'region', label: `${LINK_PT.region}: ${ctx.content.regions.find((x) => x.id === reg)?.name ?? reg}` });
      break;
    }
  }
  const ba = blocIndex(ctx).get(a);
  const bb = blocIndex(ctx).get(b);
  const shared = ba && bb ? [...ba].find((x) => bb.has(x)) : undefined;
  if (shared) out.push({ kind: 'bloc', label: `${LINK_PT.bloc}: ${shared.name ?? ''}`.replace(/: $/, '') });
  if (ctx.s.diplomacy.treaties.some((t) => t.type === 'customs_union' && t.members.includes(a) && t.members.includes(b))) out.push({ kind: 'bloc', label: 'União aduaneira' });
  const d = ctx.s.worldFlags[dynKey(a, b)];
  if (typeof d === 'number' && ctx.turn - d < ctx.bal.links.dynastyYears * 12) out.push({ kind: 'dynasty', label: LINK_PT.dynasty });
  if (A.flags.metropole === b || B.flags.metropole === a || A.overlord === b || B.overlord === a) out.push({ kind: 'metropole', label: LINK_PT.metropole });
  if (ctx.s.diplomacy.treaties.some((t) => ['alliance', 'defensive_pact', 'guarantee', 'sphere'].includes(t.type) && t.members.includes(a) && t.members.includes(b))) out.push({ kind: 'treaty', label: LINK_PT.treaty });
  return out;
}

/** the same answer as `linksBetween(...).length > 0`, cheapest checks first (the AI asks this often) */
const blocCache = new WeakMap<Ctx, Map<StateId, Set<Bloc>>>();
/** the blocs each state belongs to (leader or member), once per Ctx */
function blocIndex(ctx: Ctx): Map<StateId, Set<Bloc>> {
  const hit = blocCache.get(ctx);
  if (hit) return hit;
  const m = new Map<StateId, Set<Bloc>>();
  const add = (x: StateId, bl: Bloc) => {
    let set = m.get(x);
    if (!set) m.set(x, (set = new Set()));
    set.add(bl);
  };
  for (const bl of ctx.s.diplomacy.blocs ?? []) {
    add(bl.leader, bl);
    for (const x of blocMembers(ctx, bl)) add(x, bl);
  }
  blocCache.set(ctx, m);
  return m;
}

export function hasLink(ctx: Ctx, a: StateId, b: StateId): boolean {
  const A = ctx.s.states[a];
  const B = ctx.s.states[b];
  if (!A || !B || a === b) return false;
  if (ctx.neighbors(a).includes(b)) return true;
  if (A.flags.metropole === b || B.flags.metropole === a || A.overlord === b || B.overlord === a) return true;
  const d = ctx.s.worldFlags[dynKey(a, b)];
  if (typeof d === 'number' && ctx.turn - d < ctx.bal.links.dynastyYears * 12) return true;
  if (ctx.treatiesOf(a).some((t) => ['alliance', 'defensive_pact', 'guarantee', 'sphere', 'customs_union'].includes(t.type) && t.members.includes(b))) return true;
  if (sharedContain(ctx, a, b)) return true;
  return linksBetween(ctx, a, b).length > 0;
}

const coordCache = new WeakMap<object, Map<string, [number, number]>>();
function lonlat(ctx: Ctx, pid: string): [number, number] | undefined {
  let m = coordCache.get(ctx.content);
  if (!m) {
    m = new Map();
    for (const p of ctx.content.provinces) if (p.lonlat) m.set(p.id, p.lonlat);
    coordCache.set(ctx.content, m);
  }
  return m.get(pid);
}

/** great-circle distance between the two capitals, km */
export function capitalKm(ctx: Ctx, a: StateId, b: StateId): number {
  const pa = lonlat(ctx, ctx.s.states[a]?.capital ?? '');
  const pb = lonlat(ctx, ctx.s.states[b]?.capital ?? '');
  if (!pa || !pb) return 0;
  const rad = Math.PI / 180;
  const dlat = (pb[1] - pa[1]) * rad;
  const dlon = (pb[0] - pa[0]) * rad;
  const h = Math.sin(dlat / 2) ** 2 + Math.cos(pa[1] * rad) * Math.cos(pb[1] * rad) * Math.sin(dlon / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h))));
}

/** dip-2: the distance part of an answer — full in 1840, 40% in 1900, less with the submarine telegraph */
export function distancePenalty(ctx: Ctx, a: StateId, b: StateId): { km: number; era: number; value: number } {
  const L = ctx.bal.links;
  const km = capitalKm(ctx, a, b);
  let era = 1 - (1 - L.eraFloor) * Math.min(1, Math.max(0, (ctx.date.year - 1840) / (L.eraFullYear - 1840)));
  if (hasTech(ctx, a, 'submarine_telegraph') || hasTech(ctx, b, 'submarine_telegraph')) era = Math.max(0.1, era - L.telegraph);
  return { km, era: Math.round(era * 100) / 100, value: -Math.round(L.penaltyMax * Math.min(1, km / L.reachKm) * era) };
}

/** dip-5: can `a` bring an army to `b` (a border, a neighbour that gives access, or a fleet on its coast)? */
export function canReach(ctx: Ctx, a: StateId, b: StateId): boolean {
  if (ctx.neighbors(a).includes(b)) return true;
  for (const n of ctx.neighbors(b)) if (n !== a && (ctx.hasTreaty(a, n, 'military_access') || ctx.allies(a).includes(n))) return true;
  return ctx.reachable(a, b);
}

/** dip-5: a customs union needs a border or a short sea route between them */
export function closeEnoughForUnion(ctx: Ctx, a: StateId, b: StateId): boolean {
  if (ctx.neighbors(a).includes(b)) return true;
  const za = ctx.seaZonesOf(a);
  for (const z of ctx.seaZonesOf(b)) if (za.has(z)) return true;
  return false;
}

/**
 * The rules of dip-1..dip-5 for one action: why it is impossible (or undefined), and the parts it adds to the answer.
 * Used by `acceptance` (player and AI alike).
 */
export function linkRules(ctx: Ctx, from: StateId, to: StateId, action: DiploActionKind): { block?: string; parts: Record<string, number> } {
  const parts: Record<string, number> = {};
  if (!ctx.bal.features.links) return { parts };
  const A = ctx.s.states[from];
  const B = ctx.s.states[to];
  if (!A || !B) return { parts };
  const L = ctx.bal.links;
  // dip-4: a closed country signs nothing
  if (ISOLATION_BLOCKS.includes(action)) {
    if (B.flags.isolated !== undefined) return { block: `${B.name} está fechado ao estrangeiro.`, parts };
    if (A.flags.isolated !== undefined) return { block: `${A.name} está fechado ao estrangeiro.`, parts };
  }
  // dip-3: the marriage of crowns
  if (action === 'dynastic_marriage') {
    const asian = ASIAN_CROWNS.has(from) !== ASIAN_CROWNS.has(to);
    if (asian && ctx.date.year < L.asianMarriageFrom) return { block: `As casas reinantes da Ásia não casam com as europeias antes de ${L.asianMarriageFrom}.`, parts };
    if (asian) parts.casas_distantes = -L.asianMarriagePenalty;
    const sameFaithAndContinent = A.stateReligion === B.stateReligion && areaOf(ctx, from) === areaOf(ctx, to);
    if (!sameFaithAndContinent && !hasLink(ctx, from, to)) return { block: 'Sem interesse comum: nem vínculo, nem a mesma fé no mesmo continente.', parts };
  }
  // dip-5: geography
  if (action === 'military_access' && !canReach(ctx, from, to)) return { block: `${A.name} não tem como levar tropas até ${B.name}.`, parts };
  if (action === 'customs_union' || action === 'join_union') {
    if (!closeEnoughForUnion(ctx, from, to)) return { block: 'Uma união aduaneira pede fronteira ou rota marítima curta.', parts };
    const lv = { low: 0, medium: 1, high: 2, closed: 3 } as const;
    if (Math.abs(lv[A.tariffLevel] - lv[B.tariffLevel]) > 1) return { block: 'As tarifas dos dois estão longe demais (mais de um nível).', parts };
  }
  // dip-1: a reason between them
  if (LINKED_ACTIONS.includes(action) && action !== 'dynastic_marriage' && !hasLink(ctx, from, to)) return { block: 'Sem interesse comum: nenhuma fronteira, rival, região, bloco ou laço entre os dois.', parts };
  // dip-2: the distance, for the treaties
  if (LINKED_ACTIONS.includes(action)) {
    const d = distancePenalty(ctx, from, to);
    if (d.value) parts.distancia = d.value;
  }
  return { parts };
}

function areaOf(ctx: Ctx, id: StateId): string {
  const cap = ctx.s.states[id]?.capital;
  const reg = cap ? ctx.content.provinces.find((p) => p.id === cap)?.region : undefined;
  return ctx.content.regions.find((r) => r.id === reg)?.area ?? 'europe';
}
