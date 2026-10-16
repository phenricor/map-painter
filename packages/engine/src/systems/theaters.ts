// Theaters (spec 0.18.0 § 1): one contact line per region between the two sides of a war, every state of both sides
// that touches it, a commander on each side, troops split by each state's War minister (or the player's orders),
// landings from a dominated sea for either side, and the month's fight per theater.
import type { LandingOp, StateId, Theater, TheaterContingent, TheaterPosture, TheaterResolution, War } from '@mp/shared';
import { sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { subregionName, subregionOf } from './regions';
import { dominanceIn, isCoastal } from './seas';
import { reachZones, transportCapacity, tropicalAttrition } from './naval';
import { techBonus } from './research';
import { DOCTRINE } from './rank';
import { canHold } from './war';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;
export const TERRAIN_DEF: Record<string, number> = { mountains: 1.35, hills: 1.2, forest: 1.15, marsh: 1.2, desert: 1.05, plains: 1, coast: 1.05 };

type Side = 'att' | 'def';
const other = (s: Side): Side => (s === 'att' ? 'def' : 'att');
export function warSide(w: War, id: StateId): Side | null {
  return w.attackers.includes(id) ? 'att' : w.defenders.includes(id) ? 'def' : null;
}
const members = (w: War, s: Side) => (s === 'att' ? w.attackers : w.defenders);
const leaderOf = (w: War, s: Side) => (s === 'att' ? w.leaders[0] : w.leaders[1]);
export const theaterKey = (w: War, t: Theater) => `${w.id}/${t.id}`;
/** old postures read as Atacar (saves before 0.18.0) */
export function normPosture(p: string | undefined): TheaterPosture {
  return p === 'hold' || p === 'support' ? p : 'attack';
}

// ------------------------------------------------------------------ building the theaters (tea-1, tea-2)

interface Draft {
  key: string;
  att: Set<string>;
  def: Set<string>;
  landing?: Theater['landing'];
}

/** tea-1: the region of a contact pair — the occupied one's, else the defenders' side */
function pairRegion(ctx: Ctx, w: War, a: string, d: string): string {
  const occ = (pid: string) => {
    const p = ctx.s.provinces[pid];
    return warSide(w, p.owner) !== warSide(w, p.controller);
  };
  if (occ(a)) return subregionOf(ctx, a);
  if (occ(d)) return subregionOf(ctx, d);
  return subregionOf(ctx, d);
}

/** the theaters of a war this month; returns the ones that opened and closed (tea-7) */
export function rebuildTheaters(ctx: Ctx, w: War): { opened: Theater[]; closed: Theater[] } {
  const A = new Set(w.attackers);
  const D = new Set(w.defenders);
  const drafts = new Map<string, Draft>();
  const draft = (key: string) => {
    let d = drafts.get(key);
    if (!d) drafts.set(key, (d = { key, att: new Set(), def: new Set() }));
    return d;
  };
  // land contact: one pass over the attackers' provinces
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    if (!A.has(p.controller)) continue;
    for (const n of ctx.adjacency(pid)) {
      const np = ctx.s.provinces[n];
      if (!np || !D.has(np.controller)) continue;
      const d = draft(pairRegion(ctx, w, pid, n));
      d.att.add(pid);
      d.def.add(n);
    }
  }
  // military access across a third state (spec 0.5.0 dip-7)
  transit(ctx, w, draft);
  // tea-2: landings under way, while their side dominates the zone
  for (const op of w.landings ?? []) {
    if (dominanceIn(w, op.zone) !== op.side) continue;
    const port = ctx.s.provinces[op.port];
    if (!port || !members(w, other(op.side)).includes(port.controller)) continue;
    const region = subregionOf(ctx, op.port);
    const targets = [op.port, ...(ctx.content.seaZones[op.zone]?.provinces ?? []).filter((p) => p !== op.port && isCoastal(ctx, p) && subregionOf(ctx, p) === region && members(w, other(op.side)).includes(ctx.s.provinces[p].controller)).sort()].slice(0, ctx.bal.war.landingTargets);
    const d = draft(`landing:${op.port}`);
    d.landing = { side: op.side, zone: op.zone, by: op.by };
    for (const p of targets) (op.side === 'att' ? d.def : d.att).add(p);
  }
  mergeSmall(ctx, drafts);
  const old = new Map(w.theaters.map((t) => [t.id, t]));
  const out: Theater[] = [];
  const opened: Theater[] = [];
  for (const d of [...drafts.values()].sort((x, y) => (x.key < y.key ? -1 : 1))) {
    const prev = old.get(d.key);
    const t: Theater = {
      id: d.key,
      name: prev?.name ?? theaterName(ctx, w, d),
      region: d.landing ? subregionOf(ctx, [...(d.landing.side === 'att' ? d.def : d.att)][0]) : d.key,
      attProvinces: [...d.att].sort(),
      defProvinces: [...d.def].sort(),
      command: prev?.command ?? { att: firstCommander(ctx, w, 'att', d), def: firstCommander(ctx, w, 'def', d) },
      posture: prev?.posture ?? { att: 'attack', def: 'hold' },
      landing: d.landing,
      opened: prev?.opened ?? ctx.turn,
      last: prev?.last,
    };
    out.push(t);
    if (!prev && ctx.turn > w.startTurn) opened.push(t);
  }
  // tea-7: a theater without a line lingers theaterCloseMonths before it closes
  const closed: Theater[] = [];
  for (const t of w.theaters) {
    if (drafts.has(t.id)) continue;
    const idle = (t.idle ?? 0) + 1;
    if (idle >= ctx.bal.war.theaterCloseMonths || t.landing) closed.push(t);
    else out.push({ ...t, idle, attProvinces: [], defProvinces: [] });
  }
  out.sort((x, y) => (x.id < y.id ? -1 : 1));
  w.theaters = out;
  return { opened, closed };
}

function transit(ctx: Ctx, w: War, draft: (k: string) => Draft): void {
  const sides = new Set([...w.attackers, ...w.defenders]);
  const grantors = (who: StateId) => ctx.s.diplomacy.treaties.filter((t) => t.type === 'military_access' && t.members[0] === who && !sides.has(t.members[1]) && ctx.exists(t.members[1])).map((t) => t.members[1]);
  for (const [mine, theirs, side] of [[w.attackers, w.defenders, 'att'], [w.defenders, w.attackers, 'def']] as const) {
    for (const a of mine) {
      const gs = grantors(a);
      if (!gs.length) continue;
      for (const x of gs.sort()) {
        const via = new Set(ctx.provincesOf(x));
        const touchMine = ctx.provincesOf(a).filter((p) => ctx.s.provinces[p].controller === a && ctx.adjacency(p).some((n) => via.has(n)));
        if (!touchMine.length) continue;
        for (const d of theirs) {
          const touchTheirs = ctx.provincesOf(d).filter((p) => ctx.s.provinces[p].controller === d && ctx.adjacency(p).some((n) => via.has(n)));
          if (!touchTheirs.length) continue;
          const dr = draft(subregionOf(ctx, touchTheirs[0]));
          for (const p of touchMine) (side === 'att' ? dr.att : dr.def).add(p);
          for (const p of touchTheirs) (side === 'att' ? dr.def : dr.att).add(p);
        }
      }
    }
  }
}

/** tea-1: a theater with too short a line joins its biggest neighbour (a landing never merges) */
function mergeSmall(ctx: Ctx, drafts: Map<string, Draft>): void {
  const min = ctx.bal.war.theaterMinProvinces;
  const size = (d: Draft) => d.att.size + d.def.size;
  for (let pass = 0; pass < 8; pass++) {
    const small = [...drafts.values()].filter((d) => !d.landing && size(d) < min).sort((x, y) => size(x) - size(y) || (x.key < y.key ? -1 : 1));
    let merged = false;
    for (const s of small) {
      if (!drafts.has(s.key)) continue;
      const mine = new Set([...s.att, ...s.def]);
      let best: Draft | undefined;
      for (const d of drafts.values()) {
        if (d === s || d.landing) continue;
        const touches = [...d.att, ...d.def].some((p) => mine.has(p) || ctx.adjacency(p).some((n) => mine.has(n)));
        if (touches && (!best || size(d) > size(best) || (size(d) === size(best) && d.key < best.key))) best = d;
      }
      if (!best) continue;
      for (const p of s.att) best.att.add(p);
      for (const p of s.def) best.def.add(p);
      drafts.delete(s.key);
      merged = true;
    }
    if (!merged) break;
  }
}

function theaterName(ctx: Ctx, w: War, d: Draft): string {
  if (d.landing) return `Desembarque em ${ctx.provinceName([...(d.landing.side === 'att' ? d.def : d.att)][0])}`;
  // a historical name when the theater is the only one of its two main states (fronts.json)
  const top = (set: Set<string>) => {
    const n = new Map<string, number>();
    for (const p of set) n.set(ctx.s.provinces[p].controller, (n.get(ctx.s.provinces[p].controller) ?? 0) + 1);
    return [...n.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0]?.[0];
  };
  const a = top(d.att);
  const b = top(d.def);
  const pair = a && b ? (a < b ? `${a}:${b}` : `${b}:${a}`) : '';
  const named = ctx.content.fronts[pair];
  const others = w.theaters.filter((t) => t.id !== d.key && !t.landing).length;
  if (named && others === 0) return named;
  return subregionName(ctx, d.key);
}

function firstCommander(ctx: Ctx, w: War, side: Side, d: Draft): StateId {
  const line = side === 'att' ? d.att : d.def;
  if (d.landing && d.landing.side === side) return d.landing.by;
  const L = leaderOf(w, side);
  const holders = new Map<StateId, number>();
  for (const p of line) holders.set(ctx.s.provinces[p].controller, (holders.get(ctx.s.provinces[p].controller) ?? 0) + 1);
  if (holders.has(L)) return L;
  return [...holders.keys()].sort((x, y) => (ctx.s.states[y]?.army.size ?? 0) - (ctx.s.states[x]?.army.size ?? 0) || (x < y ? -1 : 1))[0] ?? L;
}

// ------------------------------------------------------------------ who reaches a theater (tea-3)

export interface TheaterRef {
  w: War;
  t: Theater;
  side: Side;
  key: string;
  /** route (0.19.1): by land through the territory its side holds, from its own provinces to the line */
  how: 'line' | 'land' | 'route' | 'sea' | 'landing';
}

const refsMemo = new WeakMap<Ctx, Map<StateId, TheaterRef[]>>();
/** every theater each belligerent reaches this month, in war and theater order */
export function theatersByState(ctx: Ctx): Map<StateId, TheaterRef[]> {
  const hit = refsMemo.get(ctx);
  if (hit) return hit;
  const out = new Map<StateId, TheaterRef[]>();
  const push = (s: StateId, r: TheaterRef) => {
    if (!out.has(s)) out.set(s, []);
    out.get(s)!.push(r);
  };
  for (const wid of sortedIds(ctx.s.wars)) {
    const w = ctx.s.wars[wid];
    for (const t of w.theaters) {
      if (!t.attProvinces.length && !t.defProvinces.length) continue;
      for (const side of ['att', 'def'] as const) {
        const line = side === 'att' ? t.attProvinces : t.defProvinces;
        const lineSet = new Set(line);
        const holders = new Set(line.map((p) => ctx.s.provinces[p].controller));
        // 0.19.1 rot-1: who reaches the line by land through the territory the side holds (an ally's country is a
        // road), within landRouteHops provinces; computed once per side of a theater, when someone needs it
        let route: Set<StateId> | undefined;
        const routeReach = () => {
          if (route) return route;
          const friends = new Set(members(w, side));
          route = new Set<StateId>();
          let frontier = line.slice();
          const seen = new Set(line);
          for (let hop = 0; hop < ctx.bal.war.landRouteHops && frontier.length; hop++) {
            const next: string[] = [];
            for (const p of frontier)
              for (const n of ctx.adjacency(p)) {
                if (seen.has(n)) continue;
                seen.add(n);
                const c = ctx.s.provinces[n]?.controller;
                if (!c || !friends.has(c)) continue;
                route.add(c);
                next.push(n);
              }
            frontier = next;
          }
          return route;
        };
        for (const x of members(w, side)) {
          if (!ctx.exists(x)) continue;
          const key = theaterKey(w, t);
          if (t.landing) {
            if (t.landing.side === side && t.landing.by === x) push(x, { w, t, side, key, how: 'landing' });
            continue;
          }
          if (holders.has(x)) {
            push(x, { w, t, side, key, how: 'line' });
            continue;
          }
          // by land: a province of its own in the region, or next to the line of its side
          const near = ctx.provincesOf(x).some((p) => ctx.s.provinces[p].controller === x && (subregionOf(ctx, p) === t.region || ctx.adjacency(p).some((n) => lineSet.has(n))));
          if (near) {
            push(x, { w, t, side, key, how: 'land' });
            continue;
          }
          if (routeReach().has(x)) {
            push(x, { w, t, side, key, how: 'route' });
            continue;
          }
          // by sea: a friendly port of the region in a zone it reaches and the enemy does not dominate
          if ((ctx.s.states[x]?.navy.ships ?? 0) < ctx.bal.naval.minShips) continue;
          const reach = reachZones(ctx, x);
          const friends = new Set(members(w, side));
          const port = ctx.content.subregions.length
            ? line.concat([...holders].flatMap((h) => ctx.provincesOf(h))).find((p) => {
                const pp = ctx.s.provinces[p];
                return pp.port && pp.seaZone && friends.has(pp.controller) && subregionOf(ctx, p) === t.region && reach.has(pp.seaZone) && dominanceIn(w, pp.seaZone) !== other(side);
              })
            : undefined;
          if (port) push(x, { w, t, side, key, how: 'sea' });
        }
      }
    }
  }
  refsMemo.set(ctx, out);
  return out;
}
export function resetTheaterMemo(ctx: Ctx): void {
  refsMemo.delete(ctx);
  allocMemo.delete(ctx);
}

/** tet-1 (0.12.1): thousands a side of a theater holds — the line's provinces, more with the commander's rails */
export function theaterCapacity(ctx: Ctx, t: Theater, side: Side): number {
  const n = t.attProvinces.length + t.defProvinces.length;
  const lead = t.command[side];
  const provs = side === 'att' ? t.attProvinces : t.defProvinces;
  const net = ctx.railNet(lead);
  const rail = provs.length ? provs.filter((p) => net.has(p)).length / provs.length : 0;
  return Math.max(1, n) * ctx.bal.war.frontPerProvince * (1 + ctx.bal.war.frontRailBonus * rail);
}

/** what the sea lets a state carry to a theater: the fleet's lift, never more than landingArmyShare of the army */
export function seaCap(ctx: Ctx, s: StateId, how: TheaterRef['how']): number {
  const army = ctx.s.states[s]?.army.size ?? 0;
  if (how !== 'sea' && how !== 'landing') return Infinity;
  const lift = transportCapacity(ctx, s) * (how === 'sea' ? ctx.bal.war.allySeaLift : 1);
  return army * Math.min(ctx.bal.war.landingArmyShare, lift / Math.max(1, army));
}

// ------------------------------------------------------------------ force (tea-6)

/** no general at the head of the men: a colonel's worth */
export const NO_GENERAL = { name: '', mil: 2 };

function bestGeneral(ctx: Ctx, id: StateId): { name: string; mil: number } {
  const st = ctx.s.states[id];
  let best = NO_GENERAL;
  for (const g of st.army.generals) {
    const c = ctx.s.characters[g];
    if (c && !c.died && c.competence.mil > best.mil) best = { name: c.name, mil: c.competence.mil };
  }
  return best;
}

/** the force factor of a general (docs/03 § 2.7): 0.85 + 0.05 × military competence */
export const generalFactor = (mil: number) => 0.85 + 0.05 * mil;

/** a state's living generals, best first */
export function livingGenerals(ctx: Ctx, s: StateId): string[] {
  const st = ctx.s.states[s];
  if (!st) return [];
  const mil = (g: string) => ctx.s.characters[g].competence.mil;
  return st.army.generals.filter((g, i, a) => a.indexOf(g) === i && ctx.s.characters[g] && !ctx.s.characters[g].died).sort((a, b) => mil(b) - mil(a) || (a < b ? -1 : 1));
}

const genMemo = new WeakMap<Map<StateId, Map<string, number>>, Map<StateId, Map<string, string>>>();
/** spec 0.19.3 gen-3: the general at the head of a state's men in each theater where it has men this month. The
 *  player's choices first; the War minister puts the best of the rest where the most men are. One general, one
 *  theater: a theater left without one fights with a colonel's worth (NO_GENERAL). */
export function theaterGenerals(ctx: Ctx, s: StateId, alloc: Map<StateId, Map<string, number>>): Map<string, string> {
  let m = genMemo.get(alloc);
  if (!m) genMemo.set(alloc, (m = new Map()));
  const hit = m.get(s);
  if (hit) return hit;
  const out = new Map<string, string>();
  m.set(s, out);
  const alive = livingGenerals(ctx, s);
  const keys = [...(alloc.get(s)?.entries() ?? [])]
    .filter(([, v]) => v > 0.05)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([k]) => k);
  const used = new Set<string>();
  const chosen = ctx.s.states[s]?.theaterGenerals ?? {};
  for (const k of Object.keys(chosen).sort()) {
    const g = chosen[k];
    if (keys.includes(k) && alive.includes(g) && !used.has(g)) {
      out.set(k, g);
      used.add(g);
    }
  }
  const free = alive.filter((g) => !used.has(g));
  for (const k of keys) if (!out.has(k) && free.length) out.set(k, free.shift()!);
  return out;
}

function generalAt(ctx: Ctx, s: StateId, key: string, alloc: Map<StateId, Map<string, number>>): { id: string | null; name: string; mil: number } {
  const id = theaterGenerals(ctx, s, alloc).get(key);
  const c = id ? ctx.s.characters[id] : undefined;
  return c ? { id: c.id, name: c.name, mil: c.competence.mil } : { id: null, ...NO_GENERAL };
}

export function contingentForce(ctx: Ctx, w: War, s: StateId, troops: number, ownProvs: string[], defending: boolean, posture: TheaterPosture, enemyProvs: string[], general?: { name: string; mil: number }): { force: number; breakdown: Record<string, number> } {
  const st = ctx.s.states[s];
  const gen = general ?? bestGeneral(ctx, s);
  const genF = generalFactor(gen.mil);
  const qual = st.army.quality / 50;
  const doctrine = DOCTRINE[st.army.doctrine] ?? 1;
  const own = ownProvs.filter((p) => ctx.s.provinces[p]);
  const infra = own.length ? own.reduce((t, p) => t + ctx.s.provinces[p].infrastructure, 0) / own.length : 0;
  // rails bring men and shells to the front (docs/03 § 2.7)
  const net = ctx.railNet(s);
  const supply = 0.75 + 0.08 * infra + (own.some((p) => net.has(p)) ? ctx.bal.railways.supply : 0) + techBonus(ctx, s, 'supply');
  const exh = w.exhaustion[s] ?? 0;
  const morale = clamp(1 - exh / 200 + st.stability / 400, 0.5, 1.2) * (1 + techBonus(ctx, s, 'morale'));
  let terrain = 1;
  let fort = 1;
  if (defending) {
    const tset = own.length ? own : enemyProvs;
    terrain = tset.reduce((t, p) => t + (TERRAIN_DEF[ctx.s.provinces[p].terrain] ?? 1), 0) / Math.max(1, tset.length);
    const maxFort = Math.max(0, ...own.map((p) => ctx.s.provinces[p].fortLevel));
    fort = (1 + 0.12 * maxFort) * (1 + techBonus(ctx, s, 'defense'));
  }
  const postureF = posture === 'attack' ? 1 : posture === 'hold' ? (defending ? 1.15 : 0.8) : ctx.bal.war.supportForce;
  if (defending && st.tier === 'insurgent') fort *= 1.8; // guerrilla in mountains and desert
  const force = troops * qual * doctrine * genF * supply * morale * terrain * fort * postureF;
  return {
    force,
    breakdown: {
      tropas: Math.round(troops),
      qualidade: round2(qual * doctrine),
      general: round2(genF),
      suprimento: round2(supply),
      moral: round2(morale),
      terreno: round2(terrain),
      fortaleza: round2(fort),
      postura: round2(postureF),
    },
  };
}

/** the force of a thousand of `s`'s men in a theater (the ministers' yardstick) */
export function perThousand(ctx: Ctx, w: War, s: StateId, t: Theater, side: Side): number {
  const own = side === 'att' ? t.attProvinces : t.defProvinces;
  const enemy = side === 'att' ? t.defProvinces : t.attProvinces;
  return contingentForce(ctx, w, s, 1, own, false, 'attack', enemy).force;
}

/** the enemy force a theater is expected to hold this month: last month's, or the enemy armies spread over their
 *  theaters */
export function expectedFoe(ctx: Ctx, w: War, t: Theater, side: Side): number {
  const i = side === 'att' ? 1 : 0;
  if (t.last && t.last.force[i] > 0) return t.last.force[i];
  const foes = members(w, other(side));
  let f = 0;
  for (const e of foes) {
    const list = theatersByState(ctx).get(e) ?? [];
    if (!list.some((r) => r.t.id === t.id && r.w.id === w.id)) continue;
    const E = ctx.s.states[e];
    f += ((E.army.size * (E.army.quality / 50)) / Math.max(1, list.length)) * 0.9;
  }
  return f;
}
function alliedForce(t: Theater, side: Side, s: StateId): number {
  const list = t.last ? (side === 'att' ? t.last.att : t.last.def) : [];
  return list.filter((c) => c.id !== s).reduce((a, c) => a + c.force, 0);
}

// ------------------------------------------------------------------ the War minister (min-1)

/** is the theater's line on this side's own land (its provinces, held by it)? */
function onOwnLand(ctx: Ctx, w: War, t: Theater, side: Side, s: StateId): boolean {
  const line = side === 'att' ? t.attProvinces : t.defProvinces;
  return line.some((p) => ctx.s.provinces[p].owner === s) || ctx.provincesOf(s).some((p) => subregionOf(ctx, p) === t.region);
}
/** the theater where the war's goal or the enemy capital lies */
function isObjective(ctx: Ctx, w: War, t: Theater, side: Side): boolean {
  const g = w.goals.find((x) => members(w, side).includes(x.by));
  const foeCaps = members(w, other(side)).map((e) => ctx.s.states[e]?.capital).filter(Boolean) as string[];
  if (foeCaps.some((c) => subregionOf(ctx, c) === t.region)) return true;
  return !!g?.provinces?.some((p) => ctx.s.provinces[p] && subregionOf(ctx, p) === t.region);
}

/**
 * min-1: troops per theater for one state. Own land under threat first (to 0.9× the enemy), then the goal (to 1.3×),
 * then the rest (to 0.9×); what is left goes by the enemy's weight, within each line's room; `reserveShare` stays back.
 */
export function armyMinister(ctx: Ctx, s: StateId, refs: TheaterRef[]): Map<string, number> {
  const out = new Map<string, number>();
  const st = ctx.s.states[s];
  if (!st || !refs.length) return out;
  const army = st.army.size;
  let left = army * (1 - ctx.bal.war.reserveShare);
  const cap = new Map<string, number>();
  for (const r of refs) cap.set(r.key, Math.min(theaterCapacity(ctx, r.t, r.side), seaCap(ctx, s, r.how)));
  const give = (r: TheaterRef, k: number) => {
    const room = (cap.get(r.key) ?? 0) - (out.get(r.key) ?? 0);
    const g = Math.max(0, Math.min(left, k, room));
    if (g <= 0) return;
    out.set(r.key, (out.get(r.key) ?? 0) + g);
    left -= g;
  };
  // the player's overseas expeditions setting (an ally's war reached by sea), as before
  const allowed = refs.filter((r) => !(ctx.isPlayer(s) && r.how === 'sea' && !ctx.s.settings.overseasExpeditions && leaderOf(r.w, r.side) !== s));
  // landings planned by this state come first (tea-2)
  for (const r of allowed.filter((x) => x.how === 'landing')) {
    const op = r.w.landings?.find((o) => `landing:${o.port}` === r.t.id && o.by === s);
    give(r, op?.troops ?? 0);
  }
  const ov = st.overlord;
  const rows = allowed
    .filter((r) => r.how !== 'landing')
    .map((r) => {
      const foe = expectedFoe(ctx, r.w, r.t, r.side);
      const k = Math.max(0.05, perThousand(ctx, r.w, s, r.t, r.side));
      const ally = alliedForce(r.t, r.side, s);
      const own = onOwnLand(ctx, r.w, r.t, r.side, s);
      const goal = isObjective(ctx, r.w, r.t, r.side);
      const threatened = own && foe >= 0.9 * ally;
      // a dependency goes where its overlord fights
      const withOverlord = !!ov && r.t.command[r.side] === ov;
      const prio = threatened ? 0 : goal ? 1 : withOverlord ? 2 : r.how === 'line' ? 3 : 4;
      const target = threatened ? 0.9 : goal ? 1.3 : 0.9;
      const need = foe > 0 ? Math.max(0, (target * foe - ally) / k) : Math.min(10, army * 0.1);
      return { r, foe, need, prio };
    })
    .sort((a, b) => a.prio - b.prio || b.foe - a.foe || (a.r.key < b.r.key ? -1 : 1));
  for (const x of rows) give(x.r, x.need);
  // what is left: by the enemy's weight (or evenly)
  for (let pass = 0; pass < 3 && left > 0.5; pass++) {
    const open = rows.filter((x) => (cap.get(x.r.key) ?? 0) - (out.get(x.r.key) ?? 0) > 0.5);
    if (!open.length) break;
    const tw = open.reduce((t, x) => t + Math.max(1, x.foe), 0);
    const pot = left;
    for (const x of open) give(x.r, (pot * Math.max(1, x.foe)) / tw);
  }
  for (const [k, v] of out) out.set(k, round1(v));
  return out;
}

/** the troops a state sends to each theater this month: its orders (the player), or its minister's */
const allocMemo = new WeakMap<Ctx, Map<StateId, Map<string, number>>>();
export function landAllocations(ctx: Ctx): Map<StateId, Map<string, number>> {
  const hit = allocMemo.get(ctx);
  if (hit) return hit;
  const out = new Map<StateId, Map<string, number>>();
  for (const [s, refs] of [...theatersByState(ctx).entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) out.set(s, stateAllocation(ctx, s, refs));
  allocMemo.set(ctx, out);
  return out;
}

export function stateAllocation(ctx: Ctx, s: StateId, refs: TheaterRef[]): Map<string, number> {
  const st = ctx.s.states[s];
  const minister = armyMinister(ctx, s, refs);
  const manual = ctx.isPlayer(s) && !ctx.s.settings.autoWar && !ctx.s.meta.observer;
  if (!manual || !st) return minister;
  // pla-3: the plan's troops where it names the theater; a theater it does not name gets the minister's share from the
  // reserve; never more than the army, the line's room or the sea's lift
  const orders = st.warOrders?.land ?? {};
  const out = new Map<string, number>();
  let used = 0;
  for (const r of refs) {
    const o = orders[r.key];
    const want = o ? Math.max(0, o.troops) : undefined;
    if (want === undefined) continue;
    const v = Math.min(want, theaterCapacity(ctx, r.t, r.side), seaCap(ctx, s, r.how));
    out.set(r.key, v);
    used += v;
  }
  const army = st.army.size;
  if (used > army && used > 0) for (const [k, v] of out) out.set(k, round1((v * army) / used));
  let reserve = Math.max(0, army - Math.min(used, army));
  for (const r of refs) {
    if (out.has(r.key)) continue;
    const v = Math.min(reserve, minister.get(r.key) ?? 0);
    out.set(r.key, round1(v));
    reserve -= v;
  }
  return out;
}

// ------------------------------------------------------------------ command (tea-4)

/** does `x` fight under the commander `c` here: its dependency, its overlord's call, or by choice */
export function underCommand(ctx: Ctx, w: War, t: Theater, side: Side, x: StateId, troopsX: number, troopsC: number): boolean {
  const c = t.command[side];
  if (x === c) return true;
  const X = ctx.s.states[x];
  if (!X) return false;
  if (X.overlord === c) return true;
  if (ctx.isPlayer(x) && !ctx.s.meta.observer) return ctx.s.states[x].warOrders?.land?.[theaterKey(w, t)]?.own === false;
  const C = ctx.s.states[c];
  return (C?.tier === 'great_power' && ctx.relation(x, c) >= ctx.bal.war.commandRelation) || troopsX * 3 < troopsC;
}

/** tea-4: the commander stays while it fights here; otherwise the side leader, or whoever brings most */
function settleCommand(ctx: Ctx, w: War, t: Theater, side: Side, troops: Map<StateId, number>): void {
  const c = t.command[side];
  if (members(w, side).includes(c) && (troops.get(c) ?? 0) > 0) return;
  const L = leaderOf(w, side);
  if ((troops.get(L) ?? 0) > 0) {
    t.command[side] = L;
    return;
  }
  const best = [...troops.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
  if (best) t.command[side] = best[0];
}

/** tea-4: "Pedir o comando" — granted when the asker brings more troops here and the commander likes it enough */
export function askCommand(ctx: Ctx, w: War, t: Theater, me: StateId): { ok: boolean; text: string } {
  const side = warSide(w, me);
  if (!side) return { ok: false, text: 'Você não está nesta guerra.' };
  const c = t.command[side];
  if (c === me) return { ok: false, text: 'Você já comanda este teatro.' };
  const flag = `cmdask:${w.id}:${t.id}`;
  const last = ctx.s.worldFlags[flag] as number | undefined;
  if (last !== undefined && ctx.turn - last < 6) return { ok: false, text: `Pedido recusado há pouco; tente de novo em ${6 - (ctx.turn - last)} meses.` };
  ctx.s.worldFlags[flag] = ctx.turn;
  const list = side === 'att' ? t.last?.att ?? [] : t.last?.def ?? [];
  const mine = list.find((x) => x.id === me)?.troops ?? 0;
  const theirs = list.find((x) => x.id === c)?.troops ?? 0;
  const rel = ctx.relation(c, me);
  if (mine > theirs && rel >= ctx.bal.war.commandRelation) {
    t.command[side] = me;
    return { ok: true, text: `${ctx.stateName(c)} entrega o comando de ${t.name}.` };
  }
  return { ok: false, text: `${ctx.stateName(c)} recusa: ${mine <= theirs ? `você tem ${Math.round(mine)} mil ali, ele ${Math.round(theirs)} mil` : `relação ${Math.round(rel)}, precisa de ${ctx.bal.war.commandRelation}`}.` };
}

// ------------------------------------------------------------------ the month's fight (tea-6)

function aiPosture(mine: number, theirs: number, goal: boolean): TheaterPosture {
  if (theirs <= 0) return 'attack';
  if (mine > theirs * 1.3) return 'attack';
  if (goal && mine > theirs * 0.95) return 'attack';
  return 'hold';
}

export function resolveTheater(ctx: Ctx, w: War, t: Theater, alloc: Map<StateId, Map<string, number>>, rng: ReturnType<Ctx['rng']>): void {
  if (!t.attProvinces.length && !t.defProvinces.length) return;
  const key = theaterKey(w, t);
  const bal = ctx.bal.war;
  const team = (side: Side) => {
    const list = members(w, side)
      .map((id) => ({ id, troops: alloc.get(id)?.get(key) ?? 0 }))
      .filter((c) => c.troops > 0.05);
    const cap = theaterCapacity(ctx, t, side);
    const total = list.reduce((a, c) => a + c.troops, 0);
    if (total > cap) for (const c of list) c.troops *= cap / total;
    return { list, total: Math.min(total, cap), cap };
  };
  const A = team('att');
  const D = team('def');
  settleCommand(ctx, w, t, 'att', new Map(A.list.map((c) => [c.id, c.troops])));
  settleCommand(ctx, w, t, 'def', new Map(D.list.map((c) => [c.id, c.troops])));
  // the commanders' postures: the player's order, or the minister's rule
  const goalOf = (side: Side) => isObjective(ctx, w, t, side);
  const rough = (tm: typeof A, side: Side) => tm.list.reduce((a, c) => a + c.troops * perThousand(ctx, w, c.id, t, side), 0);
  const rA = rough(A, 'att');
  const rD = rough(D, 'def');
  for (const side of ['att', 'def'] as const) {
    const c = t.command[side];
    const manual = ctx.isPlayer(c) && !ctx.s.settings.autoWar && !ctx.s.meta.observer;
    const o = manual ? ctx.s.states[c]?.warOrders?.land?.[key]?.posture : undefined;
    t.posture[side] = o ?? (manual ? normPosture(t.posture[side]) : aiPosture(side === 'att' ? rA : rD, side === 'att' ? rD : rA, goalOf(side)));
  }
  // `as`: the commander's posture to price instead of the real one (gen-4: what "Atacar" would bring)
  const build = (tm: typeof A, side: Side, as?: TheaterPosture): { list: TheaterContingent[]; force: number; breakdown: Record<string, number>; unified: boolean } => {
    const own = side === 'att' ? t.attProvinces : t.defProvinces;
    const enemy = side === 'att' ? t.defProvinces : t.attProvinces;
    const c = t.command[side];
    const troopsC = tm.list.find((x) => x.id === c)?.troops ?? 0;
    const cmdPost = as ?? t.posture[side];
    let force = 0;
    let breakdown: Record<string, number> = {};
    const list: TheaterContingent[] = [];
    for (const x of tm.list) {
      const under = underCommand(ctx, w, t, side, x.id, x.troops, troopsC);
      let post: TheaterPosture = cmdPost;
      if (!under) {
        const manual = ctx.isPlayer(x.id) && !ctx.s.settings.autoWar && !ctx.s.meta.observer;
        post = manual ? normPosture(ctx.s.states[x.id]?.warOrders?.land?.[key]?.posture ?? 'hold') : cmdPost === 'attack' ? 'support' : 'hold';
      }
      const defending = post !== 'attack';
      const f = contingentForce(ctx, w, x.id, x.troops, own, defending, post, enemy, generalAt(ctx, x.id, key, alloc));
      force += f.force;
      if (x.id === c || !Object.keys(breakdown).length) breakdown = f.breakdown;
      list.push({ id: x.id, troops: round1(x.troops), force: Math.round(f.force), quality: Math.round(ctx.s.states[x.id].army.quality), under, posture: post });
    }
    const unified = list.length > 0 && list.every((x) => x.under);
    if (unified && list.length > 1) force *= 1 + bal.unifiedCommand;
    // machine guns against an army without them (docs/11 § 8.2), by the commander
    return { list, force, breakdown: { ...breakdown, tropas: Math.round(tm.total) }, unified };
  };
  const a = build(A, 'att');
  const d = build(D, 'def');
  const fpA = techBonus(ctx, t.command.att, 'firepower');
  const fpD = techBonus(ctx, t.command.def, 'firepower');
  const fire = (fa: number, fd: number): [number, number] => (fpA > fpD ? [fa * (1 + fpA - fpD), fd] : fpD > fpA ? [fa, fd * (1 + fpD - fpA)] : [fa, fd]);
  [a.force, d.force] = fire(a.force, d.force);
  // gen-4: each side's force had its commander attacked, against the other's real force (the screen's "para avançar")
  const attack: [number, number] = [fire(build(A, 'att', 'attack').force, d.force)[0], fire(a.force, build(D, 'def', 'attack').force)[1]];
  const noise = rng.noise(bal.noise); // INVARIANT: ±20% max
  const res: TheaterResolution = {
    att: a.list,
    def: d.list,
    force: [Math.round(a.force), Math.round(d.force)],
    breakdown: [a.breakdown, d.breakdown],
    unified: [a.unified, d.unified],
    cap: [Math.round(A.cap), Math.round(D.cap)],
    noise: round2(noise),
    winner: 'none',
    occupied: [],
    casualties: [0, 0],
    attack: [Math.round(attack[0]), Math.round(attack[1])],
    generals: [generalAt(ctx, t.command.att, key, alloc).id, generalAt(ctx, t.command.def, key, alloc).id],
  };
  t.last = res;
  // contact (paz-11): both sides have men on the line
  if (A.list.length && D.list.length) for (const c of [...A.list, ...D.list]) (w.contact ??= {})[c.id] = ctx.turn;
  // an empty side: the other walks in if it attacks
  const pA = t.posture.att;
  const pD = t.posture.def;
  if (pA !== 'attack' && pD !== 'attack') return;
  const ratio = (a.force * noise) / Math.max(1, d.force);
  const casA = (rate: number) => A.total * rate;
  const casD = (rate: number) => D.total * rate;
  let cas: [number, number];
  if (ratio > 1.12) {
    res.winner = 'att';
    cas = [casA(bal.casualtyWinner), casD(bal.casualtyLoser)];
    if (pA === 'attack') res.occupied = advance(ctx, w, t, 'att', ratio - 1.12, A.list);
    if (A.total + D.total > 8) w.battlesWon[0]++;
    if (A.total + D.total > 8) for (const l of D.list) ((w.defeats ??= {})[l.id] ??= []).push(ctx.turn);
  } else if (ratio < 1 / 1.12) {
    res.winner = 'def';
    cas = [casA(bal.casualtyLoser), casD(bal.casualtyWinner)];
    const ownBack = t.defProvinces.length && t.attProvinces.some((p) => w.defenders.includes(ctx.s.provinces[p].owner));
    if (pD === 'attack' || ownBack) res.occupied = advance(ctx, w, t, 'def', 1 / ratio - 1.12, D.list);
    if (A.total + D.total > 8) w.battlesWon[1]++;
    if (A.total + D.total > 8) for (const l of A.list) ((w.defeats ??= {})[l.id] ??= []).push(ctx.turn);
  } else cas = [casA(0.012), casD(0.012)];
  // field medicine, disease far from one's tropics (docs/11 § 6.3); losses split by what each sent; Apoiar bleeds less
  const lineProvs = [...t.attProvinces, ...t.defProvinces];
  const bleed = (tm: typeof A, list: TheaterContingent[], base: number) => {
    let sum = 0;
    for (const c of tm.list) {
      const share = tm.total > 0 ? c.troops / tm.total : 0;
      const post = list.find((x) => x.id === c.id)?.posture;
      const k = base * share * (post === 'support' ? bal.supportLosses : 1) * (1 - Math.min(0.5, techBonus(ctx, c.id, 'attrition'))) + c.troops * tropicalAttrition(ctx, c.id, lineProvs);
      applyCasualties(ctx, c.id, k);
      sum += k;
    }
    return sum;
  };
  res.casualties = [round1(bleed(A, a.list, cas[0])), round1(bleed(D, d.list, cas[1]))];
  // gen-2: a victory teaches the winning commander's general (its own stream: the month's draws stay as they were)
  if (res.winner !== 'none' && A.total + D.total > 40) {
    const g = res.generals?.[res.winner === 'att' ? 0 : 1];
    const c = g ? ctx.s.characters[g] : undefined;
    if (c && c.competence.mil < 6 && ctx.rng(`general/${key}`).chance(ctx.bal.war.generals.battleGain)) c.competence.mil++;
  }
  const big = A.total + D.total > 120 && res.winner !== 'none' && rng.chance(0.25);
  if (big) {
    const place = ctx.provinceName(res.occupied[0] ?? lineProvs[0]);
    const winner = res.winner === 'att' ? t.command.att : t.command.def;
    const loser = res.winner === 'att' ? t.command.def : t.command.att;
    ctx.chronicle('battle', [winner, loser], `Batalha de ${place}: ${ctx.stateName(winner)} derrota ${ctx.stateName(loser)} (${t.name}).`, { war: w.id, theater: t.id }, 1);
  }
}

export function applyCasualties(ctx: Ctx, id: StateId, k: number): void {
  const st = ctx.s.states[id];
  if (!st) return;
  st.army.size = Math.max(1, Math.round((st.army.size - k) * 10) / 10);
}

/** occupy the loser's line provinces (own land first, weak forts first); progress accumulates; forts take sieges.
 *  The province goes to the winning contingent next to it, or to the commander when that one cannot hold it. */
function advance(ctx: Ctx, w: War, t: Theater, side: Side, margin: number, team: { id: StateId; troops: number }[]): string[] {
  const out: string[] = [];
  const winners = new Set(members(w, side));
  const losers = new Set(members(w, other(side)));
  const cmd = t.command[side];
  const pkey = `occ:${w.id}:${t.id}:${side}`;
  let inc = Math.min(1.6, 0.35 + margin * 1.2);
  if ([...losers].every((l) => ctx.s.states[l]?.tier === 'insurgent')) inc *= 0.3; // guerrilla war drags on
  let prog = ((ctx.s.worldFlags[pkey] as number) ?? 0) + inc;
  const line = (side === 'att' ? t.defProvinces : t.attProvinces).filter((p) => losers.has(ctx.s.provinces[p].controller));
  const back = line.filter((p) => winners.has(ctx.s.provinces[p].owner));
  const pool = back.length ? back : line;
  const sorted = pool.slice().sort((a, b) => ctx.s.provinces[a].fortLevel - ctx.s.provinces[b].fortLevel || ctx.s.provinces[b].development - ctx.s.provinces[a].development || (a < b ? -1 : 1));
  const by = [...team].sort((a, b) => b.troops - a.troops || (a.id < b.id ? -1 : 1));
  for (const pid of sorted) {
    if (prog < 1) break;
    const p = ctx.s.provinces[pid];
    if (p.fortLevel > 0 && !winners.has(p.owner)) {
      const k = `siege:${w.id}:${pid}`;
      const sp = ((ctx.s.worldFlags[k] as number) ?? 0) + 1;
      if (sp < p.fortLevel + 1) {
        ctx.s.worldFlags[k] = sp;
        prog = Math.min(prog, 1);
        break;
      }
      delete ctx.s.worldFlags[k];
    }
    prog -= 1;
    let to: StateId = cmd;
    if (winners.has(p.owner)) to = p.owner;
    else {
      const near = by.find((c) => ctx.adjacency(pid).some((n) => ctx.s.provinces[n]?.controller === c.id));
      if (near && canHold(ctx, pid, near.id)) to = near.id;
    }
    p.controller = to;
    p.occupiedSince = p.owner === to ? undefined : ctx.turn;
    out.push(pid);
  }
  ctx.s.worldFlags[pkey] = Math.round(Math.min(prog, 1.5) * 100) / 100;
  if (out.length && [...winners, ...losers].includes(ctx.player)) {
    const to = ctx.s.provinces[out[0]].controller;
    ctx.ticker(`${t.name}: ${ctx.stateName(to)} ${ctx.provincesOf(to).includes(out[0]) ? 'retoma' : 'ocupa'} ${out.map((p) => ctx.provinceName(p)).join(', ')}.`, { kind: 'war', id: w.id }, 2);
  }
  if (out.length) ctx.invalidate();
  return out;
}

// ------------------------------------------------------------------ landings (tea-2, min-3)

/** min-3: a great power or a side leader lands where its side dominates a zone with enemy ports, with the reserve for
 *  it, when it has no line of its own or the enemy's capital or its goal lie there. One landing per state and war, two
 *  per side; a monthly chance keeps them rare. */
export function aiLandings(ctx: Ctx, w: War): void {
  const alloc = landAllocations(ctx);
  for (const side of ['att', 'def'] as const) {
    if ((w.landings ?? []).filter((o) => o.side === side).length >= 2) continue;
    for (const s of members(w, side)) {
      if (!ctx.exists(s) || (ctx.isPlayer(s) && !ctx.s.settings.autoWar && !ctx.s.meta.observer)) continue;
      if ((w.landings ?? []).some((o) => o.by === s)) continue;
      const st = ctx.s.states[s];
      if (st.navy.ships < ctx.bal.naval.minShips || st.tier === 'insurgent') continue;
      if (st.tier !== 'great_power' && leaderOf(w, side) !== s) continue;
      if (!ctx.rng(`landing/${w.id}/${s}/${ctx.turn}`).chance(0.3)) continue;
      const used = [...(alloc.get(s)?.values() ?? [])].reduce((a, v) => a + v, 0);
      const reserve = st.army.size - used;
      const lift = Math.min(transportCapacity(ctx, s), st.army.size * ctx.bal.war.landingArmyShare);
      if (reserve < 5 || lift < 5) continue;
      const foes = new Set(members(w, other(side)));
      const stalled = !w.theaters.some((t) => !t.landing && (side === 'att' ? t.attProvinces : t.defProvinces).some((p) => ctx.s.provinces[p].controller === s));
      const goal = w.goals.find((g) => g.by === s);
      const cands: { port: string; zone: string; score: number }[] = [];
      for (const z of w.seas ?? []) {
        if (z.dominance !== side || z.strait) continue;
        for (const pid of ctx.content.seaZones[z.zone]?.provinces ?? []) {
          const p = ctx.s.provinces[pid];
          if (!p || !isCoastal(ctx, pid) || !foes.has(p.controller) || !foes.has(p.owner)) continue;
          const region = subregionOf(ctx, pid);
          const O = ctx.s.states[p.owner];
          const capital = !!O?.capital && subregionOf(ctx, O.capital) === region;
          // the region's defenders: enemy troops in theaters there, and the owner's reserve near its capital
          let held = 0;
          for (const t of w.theaters) if (t.region === region) for (const c of side === 'att' ? t.last?.def ?? [] : t.last?.att ?? []) held += c.troops;
          const ownerUsed = [...(alloc.get(p.owner)?.values() ?? [])].reduce((a, v) => a + v, 0);
          held += Math.max(0, (O?.army.size ?? 0) - ownerUsed) * (capital ? 0.6 : 0.2);
          if (reserve < ctx.bal.war.landingReserve * held) continue;
          const isGoal = !!goal?.provinces?.some((g) => subregionOf(ctx, g) === region);
          if (!stalled && !isGoal && !capital) continue;
          cands.push({ port: pid, zone: z.zone, score: (capital ? 30 : 0) + (isGoal ? 20 : 0) + p.development - held / 10 });
        }
      }
      cands.sort((a, b) => b.score - a.score || (a.port < b.port ? -1 : 1));
      const c = cands[0];
      if (!c) continue;
      startLanding(ctx, w, { side, by: s, zone: c.zone, port: c.port, troops: Math.round(Math.min(lift, reserve * 0.8)) });
      break;
    }
  }
}

export function startLanding(ctx: Ctx, w: War, o: { side: Side; by: StateId; zone: string; port: string; troops: number; until?: number }): LandingOp {
  const op: LandingOp = { id: ctx.uid('land'), side: o.side, by: o.by, zone: o.zone, port: o.port, troops: o.troops, since: ctx.turn, waiting: dominanceIn(w, o.zone) !== o.side || undefined, until: o.until };
  (w.landings ??= []).push(op);
  const involved = [...w.attackers, ...w.defenders].includes(ctx.player);
  if (!op.waiting) ctx.chronicle('battle', [o.by, ctx.s.provinces[o.port]?.owner ?? ''], `${ctx.stateName(o.by)} desembarca ${o.troops} mil homens em ${ctx.provinceName(o.port)}.`, { war: w.id, landing: op.id }, involved ? 2 : 1);
  return op;
}

/** tea-2/pla-5: landings finish when the port falls, wait for their sea, or fail when the sea is lost */
export function updateLandings(ctx: Ctx, w: War): void {
  if (!w.landings?.length) return;
  const keep: LandingOp[] = [];
  for (const op of w.landings) {
    const port = ctx.s.provinces[op.port];
    const foes = members(w, other(op.side));
    if (!port || !ctx.exists(op.by) || !members(w, op.side).includes(op.by)) continue;
    if (!foes.includes(port.controller)) continue; // taken: a land theater now
    const dom = dominanceIn(w, op.zone) === op.side;
    if (op.waiting) {
      if (dom) {
        delete op.waiting;
        op.since = ctx.turn;
        ctx.chronicle('battle', [op.by, port.owner], `${ctx.stateName(op.by)} desembarca ${op.troops} mil homens em ${ctx.provinceName(op.port)}.`, { war: w.id, landing: op.id }, 2);
        keep.push(op);
      } else if (op.until === undefined || ctx.turn <= op.until) keep.push(op);
      else ctx.chronicle('news', [op.by], `O desembarque de ${ctx.stateName(op.by)} em ${ctx.provinceName(op.port)} é cancelado: o mar não foi dominado a tempo.`, { war: w.id }, 1);
      continue;
    }
    if (dom) {
      keep.push(op);
      continue;
    }
    // the sea is lost before the port falls: the men re-embark under fire
    const sent = landAllocations(ctx).get(op.by)?.get(`${w.id}/landing:${op.port}`) ?? 0;
    applyCasualties(ctx, op.by, sent * ctx.bal.war.landingFailLoss);
    ctx.chronicle('battle', [op.by, port.owner], `O desembarque de ${ctx.stateName(op.by)} em ${ctx.provinceName(op.port)} fracassa: perdido o mar, as tropas reembarcam sob fogo.`, { war: w.id }, 2);
  }
  w.landings = keep.length ? keep : undefined;
}
