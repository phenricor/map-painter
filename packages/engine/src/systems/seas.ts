// Seas in war (spec 0.18.0 § 2): each belligerent splits its fleet over sea zones (orders for the player, the Navy
// minister for the AI), the force of a squadron counts its quality, a side dominates a zone with `dominance` times the
// other's force, squadrons seek battle, blockade ports one by one, bar straits. Peace-time presence stays in naval.ts.
import type { SeaMission, StateId, War, WarSea } from '@mp/shared';
import { sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { coalingMult, reachKm, reachZones } from './naval';
import { techBonus } from './research';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
type Orders = Record<string, { ships: number; mission: SeaMission }>;

const coastMemo = new WeakMap<object, Set<string>>();
/** a port open to the sea (map/coastal.json): river and lake ports can be neither blockaded nor landed on */
export function isCoastal(ctx: Ctx, pid: string): boolean {
  let s = coastMemo.get(ctx.content);
  if (!s) coastMemo.set(ctx.content, (s = new Set(ctx.content.coastal)));
  return !!ctx.s.provinces[pid]?.port && (s.size === 0 || s.has(pid));
}

/** a strait by id (edge straits) or by its zone (zone straits) */
export function straitOf(ctx: Ctx, id: string) {
  return ctx.content.straits.find((x) => x.id === id) ?? ctx.content.straits.find((x) => x.zone === id);
}
export function isStraitId(ctx: Ctx, id: string): boolean {
  return !!straitOf(ctx, id);
}
export function seaName(ctx: Ctx, id: string): string {
  const st = ctx.content.straits.find((x) => x.id === id);
  if (st) return st.name;
  return ctx.content.seaZones[id]?.name ?? id;
}
/** the zones a sea id touches (a strait between two zones touches both) */
export function zonesOfSea(ctx: Ctx, id: string): string[] {
  const st = ctx.content.straits.find((x) => x.id === id);
  return st?.between ? [...st.between] : [id];
}

/** the distance sailed from a friendly base to a sea id (a strait: the nearer of its zones); undefined: out of reach */
export function seaDistance(ctx: Ctx, s: StateId, id: string): number | undefined {
  const reach = reachZones(ctx, s);
  let best: number | undefined;
  for (const z of zonesOfSea(ctx, id)) {
    const d = reach.get(z);
    if (d !== undefined && (best === undefined || d < best)) best = d;
  }
  return best;
}

/** mar-2: the force of `ships` of state `s` at a sea id: ships × quality × naval tech × range × coal (× coast) */
export function squadronForce(ctx: Ctx, s: StateId, id: string, ships: number, mission: SeaMission): number {
  const st = ctx.s.states[s];
  if (!st || ships <= 0) return 0;
  const d = seaDistance(ctx, s, id);
  if (d === undefined) return 0;
  const b = ctx.bal.naval;
  const per = (st.navy.quality / 50) * (1 + techBonus(ctx, s, 'seaPower'));
  const zone = zonesOfSea(ctx, id)[0];
  const range = Math.max(1, reachKm(ctx, s));
  const pres = d === 0 ? 1 : b.reachPresence * Math.max(0.3, 1 - d / range) * coalingMult(ctx, s, zone);
  const own = zonesOfSea(ctx, id).some((z) => ctx.seaZonesOf(s).has(z));
  const coast = mission === 'coast' && own ? 1 + b.coastDefense + techBonus(ctx, s, 'coastDefense') : 1;
  return ships * per * pres * coast;
}

/** mar-7: the odds of `a` against `b` in a battle */
export function battleOdds(ctx: Ctx, a: number, b: number): number {
  if (a <= 0) return 0;
  if (b <= 0) return 1;
  return clamp(0.5 + ((a - b) / (a + b)) * ctx.bal.naval.battleSpread, 0.05, 0.95);
}

/** the sides a state fights on, by war */
function enemiesOf(ctx: Ctx, s: StateId): Set<StateId> {
  const out = new Set<StateId>();
  for (const w of ctx.warsOf(s)) for (const x of w.attackers.includes(s) ? w.defenders : w.attackers) if (ctx.exists(x)) out.add(x);
  return out;
}
function friendsOf(ctx: Ctx, s: StateId): Set<StateId> {
  const out = new Set<StateId>();
  for (const w of ctx.warsOf(s)) for (const x of w.attackers.includes(s) ? w.attackers : w.defenders) if (x !== s && ctx.exists(x)) out.add(x);
  return out;
}

/** what a state's squadrons were last month at a sea id, in its wars (observed force) */
function observed(ctx: Ctx, s: StateId, id: string): number | undefined {
  let f: number | undefined;
  for (const w of ctx.warsOf(s)) {
    const z = w.seas?.find((x) => x.zone === id);
    const q = z?.squadrons.find((x) => x.id === s);
    if (q) f = Math.max(f ?? 0, q.force);
  }
  return f;
}

/** min-2: the enemy force expected at a sea id — what was seen there, or the fleet spread over its own coast */
export function expectedEnemy(ctx: Ctx, s: StateId, id: string): number {
  let t = 0;
  for (const e of enemiesOf(ctx, s)) {
    const seen = observed(ctx, e, id);
    if (seen !== undefined) {
      t += seen;
      continue;
    }
    const E = ctx.s.states[e];
    if (!E || E.navy.ships <= 0 || seaDistance(ctx, e, id) === undefined) continue;
    const spread = Math.max(1, ctx.seaZonesOf(e).size);
    t += squadronForce(ctx, e, id, E.navy.ships, 'battle') / spread;
  }
  return t;
}
function alliedForce(ctx: Ctx, s: StateId, id: string): number {
  let t = 0;
  for (const f of friendsOf(ctx, s)) t += observed(ctx, f, id) ?? 0;
  return t;
}

/** the enemy ports a state's side could blockade from each zone it reaches (zone → ports) */
function enemyPortsByZone(ctx: Ctx, s: StateId): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const enemies = enemiesOf(ctx, s);
  const reach = reachZones(ctx, s);
  for (const e of [...enemies].sort())
    for (const pid of ctx.provincesOf(e)) {
      const p = ctx.s.provinces[pid];
      if (!isCoastal(ctx, pid) || !p.seaZone || !reach.has(p.seaZone) || !enemies.has(p.controller)) continue;
      const arr = out.get(p.seaZone) ?? [];
      arr.push(pid);
      out.set(p.seaZone, arr);
    }
  return out;
}

/**
 * min-2: the Navy minister's split of the fleet. In order: the threatened zones of one's own coast (and the
 * dependencies'), the zones the war needs (landings, blockade of the enemy's coast), the allies' threatened ports, and
 * far zones only with ships to spare. `portShare` stays in port.
 */
export function navyMinister(ctx: Ctx, s: StateId): Orders {
  const st = ctx.s.states[s];
  const out: Orders = {};
  if (!st || !ctx.atWar(s) || st.navy.ships < 1) return out;
  const b = ctx.bal.naval;
  const reach = reachZones(ctx, s);
  if (!reach.size) return out;
  let left = Math.floor(st.navy.ships * (1 - b.portShare));
  const per = (id: string) => squadronForce(ctx, s, id, 1, 'battle');
  const need = (id: string, target: number) => {
    const p = per(id);
    return p > 0 ? Math.ceil(Math.max(0, target) / p) : 0;
  };
  const give = (id: string, n: number) => {
    const k = Math.min(left, Math.max(0, n));
    if (k <= 0) return;
    out[id] = { ships: (out[id]?.ships ?? 0) + k, mission: 'coast' };
    left -= k;
  };
  const home = new Set<string>([...ctx.seaZonesOf(s), ...(st.vassals ?? []).flatMap((v) => [...ctx.seaZonesOf(v)])]);
  // 1. own coast under threat
  const coast = [...home].filter((z) => reach.has(z)).map((z) => ({ z, e: expectedEnemy(ctx, s, z), a: alliedForce(ctx, s, z) })).filter((x) => x.e > 0 && x.e >= 0.7 * x.a);
  coast.sort((x, y) => Number(y.z === ctx.s.provinces[st.capital]?.seaZone) - Number(x.z === ctx.s.provinces[st.capital]?.seaZone) || y.e - x.e || (x.z < y.z ? -1 : 1));
  for (const c of coast) give(c.z, need(c.z, b.dominance * c.e - c.a));
  // 2. what the war needs: the landings of this side, then the enemy's coast (blockade, the way to its ports)
  for (const w of ctx.warsOf(s)) for (const op of w.landings ?? []) if (op.by === s && reach.has(op.zone)) give(op.zone, need(op.zone, b.dominance * expectedEnemy(ctx, s, op.zone) - alliedForce(ctx, s, op.zone) + 1));
  const ports = enemyPortsByZone(ctx, s);
  const targets = [...ports.entries()]
    .map(([z, ps]) => ({ z, ps, e: expectedEnemy(ctx, s, z), a: alliedForce(ctx, s, z), d: reach.get(z) ?? 0, dev: ps.reduce((t, p) => t + ctx.s.provinces[p].development * (ctx.s.provinces[p].capitalOf ? 3 : 1), 0) }))
    .filter((x) => x.a < b.dominance * x.e || x.e === 0)
    .sort((x, y) => y.dev / (1 + y.d / 1000) - x.dev / (1 + x.d / 1000) || (x.z < y.z ? -1 : 1));
  for (const t of targets.slice(0, 3)) {
    const n = need(t.z, b.dominance * t.e - t.a + per(t.z));
    if (n <= left) give(t.z, n);
  }
  // 3. the allies' coast under threat
  const allyZones = new Set<string>();
  for (const f of friendsOf(ctx, s)) for (const z of ctx.seaZonesOf(f)) if (reach.has(z) && !home.has(z)) allyZones.add(z);
  for (const z of [...allyZones].sort()) {
    const e = expectedEnemy(ctx, s, z);
    const a = alliedForce(ctx, s, z);
    if (e > 0 && e >= 0.7 * a) give(z, need(z, b.dominance * e - a));
  }
  // 4. far zones (enemy squadrons beyond the coast) with what is left, where coal lets the fleet fight
  if (left > 0) {
    const far = [...reach.keys()].filter((z) => !out[z] && !home.has(z) && coalingMult(ctx, s, z) >= 1 && expectedEnemy(ctx, s, z) > 0).sort();
    for (const z of far) give(z, Math.min(left, need(z, b.dominance * expectedEnemy(ctx, s, z) - alliedForce(ctx, s, z))));
  }
  // what is still free joins the strongest squadron (concentration), or the capital's waters
  if (left > 0) {
    const top = Object.keys(out).sort((x, y) => out[y].ships - out[x].ships || (x < y ? -1 : 1))[0] ?? ctx.s.provinces[st.capital]?.seaZone;
    if (top && reach.has(top)) give(top, left);
  }
  // the straits on the way: an own-shore strait is barred when the fleet there could hold it
  for (const d of ctx.content.straits) {
    const id = d.between ? d.id : d.zone!;
    if (!d.shore.some((p) => ctx.s.provinces[p]?.controller === s)) continue;
    if (seaDistance(ctx, s, id) === undefined) continue;
    const e = expectedEnemy(ctx, s, id);
    if (e <= 0) continue;
    const n = need(id, b.dominance * e - straitShoreForce(ctx, [s], d.shore));
    const from = Object.keys(out).sort((x, y) => out[y].ships - out[x].ships || (x < y ? -1 : 1))[0];
    if (from && n > 0 && n < out[from].ships) {
      out[from].ships -= n;
      out[id] = { ships: (out[id]?.ships ?? 0) + n, mission: 'bar' };
    }
  }
  // missions (mar-3)
  for (const [id, o] of Object.entries(out)) {
    if (o.ships <= 0) {
      delete out[id];
      continue;
    }
    if (isStraitId(ctx, id)) {
      o.mission = 'bar';
      continue;
    }
    const mine = squadronForce(ctx, s, id, o.ships, 'battle') + alliedForce(ctx, s, id);
    const e = expectedEnemy(ctx, s, id);
    const odds = battleOdds(ctx, mine, e);
    if (e > 0 && mine >= b.dominance * e && ports.has(id)) o.mission = 'block';
    else if (e === 0 && ports.has(id)) o.mission = 'block';
    else if (e > 0 && odds >= b.seekBattleOdds) o.mission = 'battle';
    else if (home.has(id)) o.mission = 'coast';
    else o.mission = 'escort';
  }
  return out;
}

/** mar-6: the shore's forts in force, for the side holding them */
export function straitShoreForce(ctx: Ctx, side: StateId[], shore: string[]): number {
  const set = new Set(side);
  return shore.filter((p) => set.has(ctx.s.provinces[p]?.controller)).length * 10 * ctx.bal.naval.straitShore;
}

/** the orders in force for a state's fleet: the player's (clipped to the ships it has and the zones it reaches), or the
 *  minister's (the AI, and the player whose war portfolio runs alone) */
export function fleetOrders(ctx: Ctx, s: StateId): Orders {
  const st = ctx.s.states[s];
  if (!st) return {};
  const manual = ctx.isPlayer(s) && !ctx.s.settings.autoWar && !ctx.s.meta.observer;
  if (!manual) return navyMinister(ctx, s);
  const out: Orders = {};
  let left = st.navy.ships;
  for (const id of Object.keys(st.warOrders?.sea ?? {}).sort()) {
    const o = st.warOrders!.sea[id];
    if (!o || o.ships <= 0 || seaDistance(ctx, s, id) === undefined) continue;
    const k = Math.min(left, Math.floor(o.ships));
    if (k <= 0) continue;
    out[id] = { ships: k, mission: isStraitId(ctx, id) && o.mission !== 'battle' ? 'bar' : o.mission };
    left -= k;
  }
  return out;
}

/** mar-4/mar-5/mar-7: one war's seas this month — squadrons, forces, dominance, battles, blockaded ports */
export function resolveSeas(ctx: Ctx, w: War, orders: Map<StateId, Orders>, rng: ReturnType<Ctx['rng']>): void {
  const b = ctx.bal.naval;
  const byId = new Map<string, WarSea>();
  const sideOfX = (x: StateId): 'att' | 'def' => (w.attackers.includes(x) ? 'att' : 'def');
  for (const x of [...w.attackers, ...w.defenders]) {
    const o = orders.get(x);
    if (!o) continue;
    for (const id of Object.keys(o).sort()) {
      const { ships, mission } = o[id];
      const force = squadronForce(ctx, x, id, ships, mission);
      if (force <= 0) continue;
      let z = byId.get(id);
      if (!z) byId.set(id, (z = { zone: id, strait: isStraitId(ctx, id) || undefined, squadrons: [], force: [0, 0], dominance: null, blockaded: [] }));
      z.squadrons.push({ id: x, side: sideOfX(x), ships, quality: Math.round(ctx.s.states[x].navy.quality), force: Math.round(force * 10) / 10, mission });
    }
  }
  // straits with a fortified shore count even with no squadron there
  for (const d of ctx.content.straits) {
    const id = d.between ? d.id : d.zone!;
    const a = straitShoreForce(ctx, w.attackers, d.shore);
    const df = straitShoreForce(ctx, w.defenders, d.shore);
    if ((a > 0 || df > 0) && byId.has(id)) byId.get(id)!.strait = true;
  }
  const tally = (z: WarSea) => {
    const f: [number, number] = [0, 0];
    for (const q of z.squadrons) f[q.side === 'att' ? 0 : 1] += q.force;
    const d = z.strait ? straitOf(ctx, z.zone) : undefined;
    if (d) {
      f[0] += straitShoreForce(ctx, w.attackers, d.shore);
      f[1] += straitShoreForce(ctx, w.defenders, d.shore);
    }
    z.force = [Math.round(f[0] * 10) / 10, Math.round(f[1] * 10) / 10];
    const hasA = z.squadrons.some((q) => q.side === 'att');
    const hasD = z.squadrons.some((q) => q.side === 'def');
    z.dominance = hasA && f[0] > 0 && f[0] >= b.dominance * f[1] ? 'att' : hasD && f[1] > 0 && f[1] >= b.dominance * f[0] ? 'def' : null;
  };
  for (const id of [...byId.keys()].sort()) {
    const z = byId.get(id)!;
    tally(z);
    // mar-7: a battle where both sides have squadrons and one seeks it
    const seekA = z.squadrons.some((q) => q.side === 'att' && q.mission === 'battle');
    const seekD = z.squadrons.some((q) => q.side === 'def' && q.mission === 'battle');
    const hasA = z.squadrons.some((q) => q.side === 'att');
    const hasD = z.squadrons.some((q) => q.side === 'def');
    if (hasA && hasD && (seekA || seekD) && rng.chance(seekA && seekD ? 1 : b.battleChance)) navalBattle(ctx, w, z, seekA ? 'att' : 'def', rng);
    tally(z);
    // mar-5: the dominating side blockades the enemy ports of the zone it holds on Bloquear
    const dom = z.dominance;
    if (dom && !z.strait && z.squadrons.some((q) => q.side === dom && q.mission === 'block')) {
      const enemies = new Set(dom === 'att' ? w.defenders : w.attackers);
      z.blockaded = (ctx.content.seaZones[id]?.provinces ?? []).filter((p) => isCoastal(ctx, p) && enemies.has(ctx.s.provinces[p].owner) && enemies.has(ctx.s.provinces[p].controller)).sort();
    }
  }
  w.seas = [...byId.values()].sort((x, y) => (x.zone < y.zone ? -1 : 1));
}

function navalBattle(ctx: Ctx, w: War, z: WarSea, seeker: 'att' | 'def', rng: ReturnType<Ctx['rng']>): void {
  const b = ctx.bal.naval;
  const [fa, fd] = [z.squadrons.filter((q) => q.side === 'att').reduce((t, q) => t + q.force, 0), z.squadrons.filter((q) => q.side === 'def').reduce((t, q) => t + q.force, 0)];
  const odds = seeker === 'att' ? battleOdds(ctx, fa, fd) : battleOdds(ctx, fd, fa);
  const seekerWins = rng.chance(odds);
  const winner: 'att' | 'def' = seekerWins ? seeker : seeker === 'att' ? 'def' : 'att';
  const lost: [number, number] = [0, 0];
  for (const q of z.squadrons) {
    const won = q.side === winner;
    const k = Math.min(q.ships, Math.max(won ? 0 : 1, Math.round(q.ships * (won ? b.navalLossWinner : b.navalLossLoser))));
    const st = ctx.s.states[q.id];
    if (!st) continue;
    st.navy.ships = Math.max(0, st.navy.ships - k);
    if (!won) st.navy.quality = Math.max(1, st.navy.quality - b.navalQualityLoss);
    lost[q.side === 'att' ? 0 : 1] += k;
    q.ships -= k;
    // the player's squadron: the losses come off the orders; beaten, it goes back to port
    const o = st.warOrders?.sea?.[z.zone];
    if (o && ctx.isPlayer(q.id)) o.ships = won ? Math.max(0, o.ships - k) : 0;
  }
  // the beaten squadrons leave the zone (back to port)
  z.squadrons = z.squadrons.filter((q) => q.side === winner && q.ships > 0).map((q) => ({ ...q, force: Math.round(squadronForce(ctx, q.id, z.zone, q.ships, q.mission) * 10) / 10 }));
  z.battle = { winner, lost, odds: Math.round((seeker === winner ? odds : 1 - odds) * 100) / 100 };
  if (winner === 'att') w.battlesWon[0]++;
  else w.battlesWon[1]++;
  const losers = winner === 'att' ? w.defenders : w.attackers;
  for (const l of losers) ((w.defeats ??= {})[l] ??= []).push(ctx.turn);
  const name = seaName(ctx, z.zone);
  const wl = winner === 'att' ? w.leaders[0] : w.leaders[1];
  const ll = winner === 'att' ? w.leaders[1] : w.leaders[0];
  const involved = [...w.attackers, ...w.defenders].includes(ctx.player);
  ctx.chronicle('battle', [wl, ll], `Batalha ${name.startsWith('Mar') ? 'do' : 'de'} ${name}: a esquadra de ${ctx.stateName(wl)} vence a de ${ctx.stateName(ll)} (${lost[winner === 'att' ? 1 : 0]} navios afundados, ${lost[winner === 'att' ? 0 : 1]} perdidos).`, { war: w.id, sea: z.zone }, involved ? 2 : 1);
  if (involved) ctx.ticker(`Batalha naval em ${name}: ${ctx.stateName(wl)} vence.`, { kind: 'war', id: w.id }, 2);
}

/** mar-5: every port blockaded this month, from all wars */
const portsMemo = new WeakMap<Ctx, Set<string>>();
export function blockadedPorts(ctx: Ctx): Set<string> {
  let s = portsMemo.get(ctx);
  if (s) return s;
  s = new Set();
  for (const wid of sortedIds(ctx.s.wars)) for (const z of ctx.s.wars[wid].seas ?? []) for (const p of z.blockaded) s.add(p);
  portsMemo.set(ctx, s);
  return s;
}
export function resetBlockadeMemo(ctx: Ctx): void {
  portsMemo.delete(ctx);
}

/** mar-5: the share of a state's ports that are blockaded */
export function blockadedShare(ctx: Ctx, s: StateId): number {
  const ports = ctx.provincesOf(s).filter((p) => isCoastal(ctx, p));
  if (!ports.length) return 0;
  const set = blockadedPorts(ctx);
  return ports.filter((p) => set.has(p)).length / ports.length;
}

/** mar-4: who dominates a sea id in a war this month */
export function dominanceIn(w: War, id: string): 'att' | 'def' | null {
  return w.seas?.find((z) => z.zone === id)?.dominance ?? null;
}

/** all belligerents' fleet orders for this month (once per tick) */
export function allFleetOrders(ctx: Ctx): Map<StateId, Orders> {
  const out = new Map<StateId, Orders>();
  const seen = new Set<StateId>();
  for (const wid of sortedIds(ctx.s.wars)) for (const x of [...ctx.s.wars[wid].attackers, ...ctx.s.wars[wid].defenders]) seen.add(x);
  for (const x of [...seen].sort()) if (ctx.exists(x)) out.set(x, fleetOrders(ctx, x));
  return out;
}
