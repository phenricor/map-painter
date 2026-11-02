// Spec 0.30.0 AMB-1..AMB-16 (docs/specs/poder/02-regras.md): an ambition is a country, a field and an area. Its
// progress is a measure the engine computes the same way for everyone (the thermometer); ambitions in the same field
// on overlapping areas are rivals; success and failure are decided in January; capacity is free up to the league's
// number and costlier after it; a yearly table says where ambition is worth it (the same for the player and the AI).
import { needGovernment } from './parliament';
import { appointHeadOfGovernment } from './statecraft';
import type { AmbitionDef, AmbitionField, AreaRef, PowerAmbition, StateId, Theme } from '@mp/shared';
import { AMBITION_FIELDS, FIELD_PT } from '@mp/shared';
import type { Ctx } from '../ctx';
import { areaContinent, areaName, areaOwners, areaProvinces, areasOverlap, continentOf, sameArea, tradeRegionZones } from './areas';
import { tradeShare, dominantIn } from './trade';
import { baseZones } from './naval';
import { nationDef } from './nations';
import { regionOf, subregionOf, subregionName } from './regions';
import { militaryStrength } from './rank';
import { leagueShare, promotionCut, nextLeague } from './league';
import { revenueOf } from './relief';
import { pushSystemEvent } from './events';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const byOwnerMemo = new WeakMap<Ctx, { n: number; m: Map<StateId, PowerAmbition[]> }>();
export function ambitionsOf(ctx: Ctx, id: StateId, all = false): PowerAmbition[] {
  const list = ctx.s.power?.ambitions ?? [];
  if (all) return list.filter((a) => a.owner === id);
  // the active ones by owner, once per Ctx (rebuilt when the list grows or an ambition ends: invalidateRivalry)
  let e = byOwnerMemo.get(ctx);
  if (!e || e.n !== list.length) {
    const m = new Map<StateId, PowerAmbition[]>();
    for (const a of list) if (a.status === 'active') (m.get(a.owner) ?? m.set(a.owner, []).get(a.owner)!).push(a);
    byOwnerMemo.set(ctx, (e = { n: list.length, m }));
  }
  return (e.m.get(id) ?? []).slice();
}
export function activeAmbitions(ctx: Ctx): PowerAmbition[] {
  return (ctx.s.power?.ambitions ?? []).filter((a) => a.status === 'active');
}
/** the ambition the Director serves: the player's most advanced active one */
export function leadAmbition(ctx: Ctx, id: StateId): PowerAmbition | undefined {
  return ambitionsOf(ctx, id).sort((a, b) => b.progress - a.progress || (a.id < b.id ? -1 : 1))[0];
}
/** the Director's themes for an ambition's field (the reserve templates are tagged by theme) */
export const FIELD_THEMES: Record<AmbitionField, Theme[]> = {
  territorial: ['expansion', 'unification'],
  influence: ['hegemony', 'dynastic'],
  commercial: ['industrialization', 'reform'],
  colonial: ['colonial'],
  naval: ['naval'],
  ascent: ['hegemony', 'reform'],
};
export function ambitionById(ctx: Ctx, aid: string): PowerAmbition | undefined {
  return ctx.s.power?.ambitions.find((a) => a.id === aid);
}

export function ambitionTitle(ctx: Ctx, field: AmbitionField, area: AreaRef, variant: 'gain' | 'keep' = 'gain'): string {
  return `${FIELD_PT[field]}${variant === 'keep' ? ' (manter)' : ''} · ${areaName(ctx, area)}`;
}

// ---------------------------------------------------------------- AMB-7: reach and capacity
/** AMB-7: the league reaches an area — the world league everywhere, the others on their own continent (the minor
 *  only next to their land) */
export function inReach(ctx: Ctx, id: StateId, area: AreaRef): boolean {
  const st = ctx.s.states[id];
  if (!st) return false;
  if (st.tier === 'great_power') return true;
  if (area.scale === 'league') return true;
  const cont = continentOf(ctx, id);
  if (area.scale === 'trade' || area.scale === 'sea') {
    const zones = new Set(tradeRegionZones(ctx, area.id));
    return [...ctx.seaZonesOf(id)].some((z) => zones.has(z)) || areaContinent(ctx, area) === cont;
  }
  if (areaContinent(ctx, area) !== cont) return false;
  if (st.tier === 'secondary') return true;
  const mine = new Set(ctx.provincesOf(id).map((p) => subregionOf(ctx, p)));
  for (const p of areaProvinces(ctx, area)) {
    if (mine.has(subregionOf(ctx, p))) return true;
    for (const n of ctx.adjacency(p)) if (ctx.s.provinces[n]?.owner === id) return true;
  }
  return false;
}

export function freeCapacity(ctx: Ctx, id: StateId): number {
  const t = ctx.s.states[id]?.tier ?? 'minor';
  return ctx.bal.power.ambition.capacity[t] ?? 1;
}

/** AMB-7: the ambitions over the free capacity (out-of-reach ones never use it), and what they cost */
export function ambitionCost(ctx: Ctx, id: StateId): { over: number; money: number; stability: number; lines: { id: string; mult: number }[] } {
  const b = ctx.bal.power.ambition;
  const act = ambitionsOf(ctx, id).filter((a) => !(a.freeUntil !== undefined && a.freeUntil > ctx.turn));
  const free = freeCapacity(ctx, id);
  let used = 0;
  let over = 0;
  const lines: { id: string; mult: number }[] = [];
  for (const a of act) {
    const reach = inReach(ctx, id, a.area);
    if (reach && used < free) {
      used++;
      continue;
    }
    const mult = 2 ** over * (reach ? 1 : b.outOfReach);
    over++;
    lines.push({ id: a.id, mult });
  }
  const rev = revenueOf(ctx, id);
  const money = lines.reduce((t, l) => t + rev * b.overCost * l.mult, 0);
  const stability = lines.reduce((t, l) => t + b.overStability * l.mult, 0);
  return { over, money: Math.round(money * 100) / 100, stability, lines };
}

// ---------------------------------------------------------------- AMB-3: measures
function navalPresence(ctx: Ctx, region: string): Map<StateId, number> {
  const zones = new Set(tradeRegionZones(ctx, region));
  const out = new Map<StateId, number>();
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.navy.ships <= 0) continue;
    for (const z of baseZones(ctx, id))
      if (zones.has(z)) {
        out.set(id, st.navy.ships * (0.5 + st.navy.quality / 100) * (st.navy.steam ? 1.3 : 1));
        break;
      }
  }
  return out;
}

/** AMB-3: the raw measure of an ambition (before the target) */
export function measureOf(ctx: Ctx, a: Pick<PowerAmbition, 'owner' | 'field' | 'area' | 'variant' | 'base'>): number {
  const id = a.owner;
  switch (a.field) {
    case 'territorial': {
      if (a.variant === 'keep') {
        const base = a.base?.length ? a.base : areaProvinces(ctx, a.area).filter((p) => ctx.s.provinces[p]?.owner === id);
        if (!base.length) return 0;
        return base.filter((p) => ctx.s.provinces[p]?.owner === id).length / base.length;
      }
      const ps = areaProvinces(ctx, a.area);
      if (!ps.length) return 0;
      return ps.filter((p) => ctx.s.provinces[p]?.owner === id).length / ps.length;
    }
    case 'influence': {
      const others = areaOwners(ctx, a.area).filter((x) => x !== id);
      if (!others.length) return 0;
      let w = 0;
      let mine = 0;
      for (const x of others) {
        const X = ctx.s.states[x];
        const wt = Math.max(1, militaryStrength(ctx, x));
        w += wt;
        const tied = X.overlord === id || X.sphereOf === id || ctx.hasTreaty(id, x, 'alliance') || ctx.hasTreaty(id, x, 'defensive_pact') || ctx.treatiesOf(id).some((t) => t.type === 'guarantee' && t.members[0] === id && t.members.includes(x));
        if (tied) mine += wt;
      }
      return w > 0 ? mine / w : 0;
    }
    case 'commercial':
      return tradeShare(ctx, id, a.area.id);
    case 'colonial': {
      const ps = areaProvinces(ctx, a.area);
      const cont = areaContinent(ctx, a.area);
      let mine = 0;
      let pool = 0;
      for (const p of ps) {
        const o = ctx.s.provinces[p]?.owner;
        if (!o || !ctx.exists(o)) continue;
        const O = ctx.s.states[o];
        const colonizer = continentOf(ctx, o) !== cont;
        const native = !colonizer && O.tier === 'minor';
        if (o === id && colonizer) mine++;
        if (colonizer || native) pool++;
      }
      return pool > 0 ? mine / pool : 0;
    }
    case 'naval': {
      const pres = navalPresence(ctx, a.area.id);
      const me = pres.get(id) ?? 0;
      let best = 0;
      for (const [x, v] of pres) if (x !== id) best = Math.max(best, v);
      return best > 0 ? me / best : me > 0 ? 1.2 : 0;
    }
    case 'ascent': {
      const cut = promotionCut(ctx, id);
      return cut > 0 ? leagueShare(ctx, id) / cut : 0;
    }
  }
}

export function targetOf(ctx: Ctx, a: Pick<PowerAmbition, 'field' | 'variant'>): number {
  if (a.variant === 'keep') return 1;
  return ctx.bal.power.ambition.target[a.field];
}
export function progressOf(ctx: Ctx, a: Pick<PowerAmbition, 'owner' | 'field' | 'area' | 'variant' | 'base'>): number {
  return r3(Math.min(ctx.bal.power.ambition.cap, measureOf(ctx, a) / Math.max(0.01, targetOf(ctx, a))));
}

// ---------------------------------------------------------------- AMB-4/AMB-9: rivals and rivalry
/** AMB-4: the other active ambitions in the same field on an overlapping area */
const rivalAmbCache = new WeakMap<Ctx, Map<string, PowerAmbition[]>>();
export function rivalAmbitions(ctx: Ctx, a: PowerAmbition): PowerAmbition[] {
  // cached per Ctx (cleared with the rivalry when an ambition is declared or ends); only active ambitions are cached
  let m = rivalAmbCache.get(ctx);
  if (!m) rivalAmbCache.set(ctx, (m = new Map()));
  const hit = a.status === 'active' ? m.get(a.id) : undefined;
  if (hit) return hit;
  const cands = rivalCandidates(ctx, a);
  const out = cands ? cands.filter((b) => b.status === 'active') : activeAmbitions(ctx).filter((b) => b.id !== a.id && b.owner !== a.owner && b.field === a.field && areasOverlap(ctx, a.area, b.area));
  if (a.status === 'active') m.set(a.id, out);
  return out;
}
/** the ambitions (any status) that would rival each one: field, owner and area never change, so the pairs are found
 *  once per game as the list grows (a pure function of the list; a loaded or cloned game starts its own). An ambition
 *  outside the list (a preview) gets undefined and is measured directly. */
const candCache = new WeakMap<object, { arr: PowerAmbition[]; n: number; objs: Set<PowerAmbition>; lists: Map<string, PowerAmbition[]>; byField: Map<AmbitionField, PowerAmbition[]> }>();
function rivalCandidates(ctx: Ctx, a: PowerAmbition): PowerAmbition[] | undefined {
  const P = ctx.s.power;
  if (!P) return [];
  let c = candCache.get(P);
  if (!c || c.arr !== P.ambitions) candCache.set(P, (c = { arr: P.ambitions, n: 0, objs: new Set(), lists: new Map(), byField: new Map() }));
  while (c.n < c.arr.length) {
    const x = c.arr[c.n++];
    c.objs.add(x);
    const mine = c.lists.get(x.id) ?? [];
    c.lists.set(x.id, mine);
    const same = c.byField.get(x.field);
    for (const y of same ?? [])
      if (y.owner !== x.owner && y.id !== x.id && areasOverlap(ctx, x.area, y.area)) {
        mine.push(y);
        c.lists.get(y.id)!.push(x);
      }
    if (same) same.push(x);
    else c.byField.set(x.field, [x]);
  }
  const list = c.lists.get(a.id);
  return list && c.objs.has(a) ? list : undefined;
}

function cultureFamily(ctx: Ctx, culture: string): string {
  return ctx.content.cultures.find((c) => c.id === culture)?.group ?? culture;
}
function shareBorder(ctx: Ctx, a: StateId, b: StateId): boolean {
  return ctx.neighbors(a).includes(b);
}

/** AMB-9: the intensity of the rivalry between two ambitions (0..120) */
export function pairIntensity(ctx: Ctx, a: PowerAmbition, b: PowerAmbition): number {
  const k = ctx.bal.power.ambition;
  let v = 100 * Math.min(a.progress, b.progress);
  if (ctx.relation(a.owner, b.owner) > 50) v *= k.rivalryDamp;
  const A = ctx.s.states[a.owner];
  const B = ctx.s.states[b.owner];
  if (A && B && cultureFamily(ctx, A.primaryCulture) === cultureFamily(ctx, B.primaryCulture)) v *= k.rivalryDamp;
  if (!shareBorder(ctx, a.owner, b.owner)) v *= k.rivalryDamp;
  return Math.round(v);
}

const rivalCache = new WeakMap<Ctx, Map<string, number>>();
/** AMB-9: the rivalry between two countries (their worst pair of ambitions) */
export function rivalryOf(ctx: Ctx, x: StateId, y: StateId): number {
  if (x === y) return 0;
  let m = rivalCache.get(ctx);
  if (!m) rivalCache.set(ctx, (m = new Map()));
  const key = x < y ? `${x}|${y}` : `${y}|${x}`;
  const hit = m.get(key);
  if (hit !== undefined) return hit;
  let best = 0;
  for (const a of ambitionsOf(ctx, x)) for (const b of rivalAmbitions(ctx, a)) if (b.owner === y) best = Math.max(best, pairIntensity(ctx, a, b));
  m.set(key, best);
  return best;
}
export function invalidateRivalry(ctx: Ctx): void {
  rivalCache.delete(ctx);
  rivalAmbCache.delete(ctx);
  rivalsMemo.delete(ctx);
  alignMemo.delete(ctx);
  byOwnerMemo.delete(ctx);
}

/** AMB-9: the area of the worst rivalry between two countries (for a relation's line) */
export function rivalAreaName(ctx: Ctx, x: StateId, y: StateId): string {
  let best: [number, PowerAmbition] | undefined;
  for (const a of ambitionsOf(ctx, x)) for (const b of rivalAmbitions(ctx, a)) if (b.owner === y) { const v = pairIntensity(ctx, a, b); if (!best || v > best[0]) best = [v, a]; }
  return best ? areaName(ctx, best[1].area) : 'ambições';
}

/** AMB-9: a country's rivals (intensity at or above the threshold), worst first */
const rivalsMemo = new WeakMap<Ctx, Map<StateId, StateId[]>>();
export function rivalsOf(ctx: Ctx, id: StateId): StateId[] {
  let m = rivalsMemo.get(ctx);
  if (!m) rivalsMemo.set(ctx, (m = new Map()));
  const hit = m.get(id);
  if (hit) return hit;
  const v = computeRivals(ctx, id);
  m.set(id, v);
  return v;
}
function computeRivals(ctx: Ctx, id: StateId): StateId[] {
  const seen = new Set<StateId>();
  for (const a of ambitionsOf(ctx, id)) for (const b of rivalAmbitions(ctx, a)) seen.add(b.owner);
  return [...seen]
    .filter((x) => ctx.exists(x) && rivalryOf(ctx, id, x) >= ctx.bal.power.ambition.rivalFrom)
    .sort((a, b) => rivalryOf(ctx, id, b) - rivalryOf(ctx, id, a) || (a < b ? -1 : 1));
}

/** AMB-15: `a` wants to contain `b` (they are rivals) */
export function contains(ctx: Ctx, a: StateId, b: StateId): boolean {
  return rivalryOf(ctx, a, b) >= ctx.bal.power.ambition.rivalFrom;
}
/** AMB-15: `a` leans toward `b` — a rival in common, or compatible ambitions on the same area */
const alignMemo = new WeakMap<Ctx, Map<string, boolean>>();
export function aligns(ctx: Ctx, a: StateId, b: StateId): boolean {
  let m = alignMemo.get(ctx);
  if (!m) alignMemo.set(ctx, (m = new Map()));
  const key = `${a}|${b}`;
  const hit = m.get(key);
  if (hit !== undefined) return hit;
  const v = computeAligns(ctx, a, b);
  m.set(key, v);
  return v;
}
function computeAligns(ctx: Ctx, a: StateId, b: StateId): boolean {
  if (a === b || contains(ctx, a, b)) return false;
  const ra = new Set(rivalsOf(ctx, a));
  for (const r of rivalsOf(ctx, b)) if (ra.has(r)) return true;
  const COMPAT: Partial<Record<AmbitionField, AmbitionField[]>> = { commercial: ['influence', 'naval'], influence: ['commercial'], naval: ['commercial'] };
  for (const x of ambitionsOf(ctx, a)) for (const y of ambitionsOf(ctx, b)) if (COMPAT[x.field]?.includes(y.field) && areasOverlap(ctx, x.area, y.area)) return true;
  return false;
}
export function containList(ctx: Ctx, id: StateId): StateId[] {
  return rivalsOf(ctx, id);
}
export function alignList(ctx: Ctx, id: StateId): StateId[] {
  const out: StateId[] = [];
  for (const x of ctx.horizon(id)) if (aligns(ctx, id, x)) out.push(x);
  return out.sort();
}

/** AMB-9: the acceptance malus for asks between rivals */
export function rivalryAcceptance(ctx: Ctx, a: StateId, b: StateId): number {
  return -Math.round(rivalryOf(ctx, a, b) / ctx.bal.power.ambition.rivalryAcceptance);
}

/** AMB-4: the band of an ambition's thermometer */
export function bandOf(ctx: Ctx, a: PowerAmbition): 'advancing' | 'risk' | 'lost' {
  const k = ctx.bal.power.ambition;
  if (a.lostYears > 0) return 'lost';
  const rivals = rivalAmbitions(ctx, a);
  const stalled = a.history.length >= 2 && a.progress <= a.history[a.history.length - 2] + 0.001;
  if (rivals.some((r) => r.progress >= k.riskRival) || stalled) return 'risk';
  return 'advancing';
}

// ---------------------------------------------------------------- AMB-8: declare, abandon, end
export function blockedReason(ctx: Ctx, id: StateId, field: AmbitionField, area: AreaRef): string | null {
  const blk = ctx.s.power.blocks.find((b) => b.owner === id && b.field === field && b.area === `${area.scale}:${area.id}` && b.until > ctx.turn);
  if (blk) return `Bloqueada até ${Math.floor(blk.until / 12) + 1840}: ${blk.why}.`;
  if (ctx.s.power.neutralized.some((n) => n.until > ctx.turn && areasOverlap(ctx, n.area, area))) return 'A área foi neutralizada por um congresso.';
  return null;
}

export function declareAmbition(ctx: Ctx, id: StateId, field: AmbitionField, area: AreaRef, variant: 'gain' | 'keep' = 'gain', opts: { title?: string; text?: string; historical?: boolean; pretext?: PowerAmbition['pretext']; freeUntil?: number; quiet?: boolean } = {}): { ok: boolean; text: string; ambition?: PowerAmbition } {
  if (!AMBITION_FIELDS.includes(field)) return { ok: false, text: 'Campo desconhecido.' };
  const st = ctx.s.states[id];
  if (!st || !ctx.exists(id)) return { ok: false, text: 'País inexistente.' };
  if (field !== 'ascent' && field !== 'commercial' && field !== 'naval' && !areaProvinces(ctx, area).length) return { ok: false, text: 'Área vazia.' };
  if (field === 'ascent' && st.tier === 'great_power') return { ok: false, text: 'Já está na liga mundial.' };
  if (ambitionsOf(ctx, id).some((a) => a.field === field && sameArea(a.area, area))) return { ok: false, text: 'Essa ambição já está ativa.' };
  const blk = blockedReason(ctx, id, field, area);
  if (blk) return { ok: false, text: blk };
  const P = ctx.s.power;
  const a: PowerAmbition = {
    id: `amb${++P.ambSeq}`,
    owner: id,
    field,
    area,
    variant,
    title: opts.title ?? ambitionTitle(ctx, field, area, variant),
    status: 'active',
    since: ctx.turn,
    progress: 0,
    history: [],
    okYears: 0,
    lostYears: 0,
  };
  if (opts.text) a.text = opts.text;
  if (opts.historical) a.historical = true;
  if (opts.pretext) a.pretext = opts.pretext;
  if (opts.freeUntil) a.freeUntil = opts.freeUntil;
  if (variant === 'keep') a.base = areaProvinces(ctx, area).filter((p) => ctx.s.provinces[p]?.owner === id);
  if (field === 'ascent') a.fromTier = st.tier;
  a.progress = progressOf(ctx, a);
  P.ambitions.push(a);
  invalidateRivalry(ctx);
  if (!opts.quiet && (ctx.isPlayer(id) || st.tier === 'great_power')) ctx.chronicle('milestone', [id], `${st.name} declara uma ambição: ${a.title}.`, { ambition: a.id }, ctx.isPlayer(id) ? 3 : 1);
  if (ctx.isPlayer(id)) ctx.s.director.pendingTriggers.push({ kind: 'ambition_set', turn: ctx.turn, detail: a.id });
  return { ok: true, text: `Ambição declarada: ${a.title}.`, ambition: a };
}

function block(ctx: Ctx, a: PowerAmbition, years: number, why: string): void {
  ctx.s.power.blocks.push({ owner: a.owner, field: a.field, area: `${a.area.scale}:${a.area.id}`, until: ctx.turn + 12 * years, why });
}

/** AMB-8: the owner gives it up (prestige, a short block) */
export function abandonAmbition(ctx: Ctx, id: StateId, aid: string): { ok: boolean; text: string } {
  const a = ambitionById(ctx, aid);
  if (!a || a.owner !== id || a.status !== 'active') return { ok: false, text: 'Ambição não encontrada.' };
  const k = ctx.bal.power.ambition;
  a.status = 'abandoned';
  a.ended = ctx.turn;
  const st = ctx.s.states[id];
  st.prestige = Math.max(0, st.prestige - k.abandonPrestige);
  block(ctx, a, k.abandonBlockYears, 'abandonada');
  invalidateRivalry(ctx);
  ctx.chronicle('milestone', [id], `${st.name} abandona a ambição “${a.title}”.`, { ambition: a.id, abandoned: true }, ctx.isPlayer(id) ? 2 : 1);
  return { ok: true, text: `Ambição abandonada (prestígio −${k.abandonPrestige}).` };
}

/** AMB-13/CON-5: an ambition renounced by accord (no failure) or neutralized by a congress */
export function endAmbition(ctx: Ctx, aid: string, status: 'renounced' | 'neutralized', blockYears: number, why: string): void {
  const a = ambitionById(ctx, aid);
  if (!a || a.status !== 'active') return;
  a.status = status;
  a.ended = ctx.turn;
  block(ctx, a, blockYears, why);
  invalidateRivalry(ctx);
}

/** AMB-10/AMB-11: an ambition fails (lost to a rival, the keep broken, or renounced by force) */
export function failAmbition(ctx: Ctx, aid: string, why: string, winner?: StateId): void {
  const a = ambitionById(ctx, aid);
  if (!a || a.status !== 'active') return;
  const k = ctx.bal.power.ambition;
  const id = a.owner;
  const st = ctx.s.states[id];
  const over = ambitionCost(ctx, id).over;
  const mult = 1 + over;
  a.status = 'failed';
  a.ended = ctx.turn;
  const S = (ctx.s.power.standing[id] ??= { below: 0, domainYears: 0, penalties: [], achieved: [], failures: [] });
  S.failures.push({ pts: k.failStability * mult, since: ctx.turn });
  S.penalties.push({ pts: k.failLeague * mult, until: ctx.turn + 12 * k.failLeagueYears, why: `fracasso: ${a.title}` });
  st.prestige = Math.max(0, st.prestige - k.failPrestige * mult);
  if (winner && ctx.s.states[winner]) ctx.s.states[winner].prestige += k.rivalPrestige;
  block(ctx, a, k.failBlockYears, 'fracassada');
  // AMB-11: a territorial ambition lost to someone becomes a revenge (the area tops the table)
  if (a.field === 'territorial') st.flags[`revenge:${a.area.scale}:${a.area.id}`] = ctx.turn + 12 * k.revengeYears;
  // AMB-11: the government may fall
  if (st.stability - k.failStability * mult < k.govFallStability) {
    // parliamentary regime: the cabinet falls and a new one is formed; court regime: the head of government is replaced
    if (st.parliament) needGovernment(ctx, id, `o fracasso de “${a.title}” derruba o gabinete`);
    else if (st.politics) appointHeadOfGovernment(ctx, id);
  }
  invalidateRivalry(ctx);
  ctx.chronicle('milestone', [id, ...(winner ? [winner] : [])], `${st.name} fracassa: ${a.title} (${why}).`, { ambition: a.id, failed: true }, ctx.isPlayer(id) ? 3 : 2);
  if (ctx.isPlayer(id) && !ctx.s.meta.observer) {
    ctx.s.director.pendingTriggers.push({ kind: 'ambition_failed', turn: ctx.turn, detail: a.id });
    pushSystemEvent(ctx, id, {
      id: 'system.ambition_failed',
      kind: 'news',
      title: 'Um sonho perdido',
      text: `“${a.title}” fracassou: ${why}. Estabilidade, prestígio e posição na liga sentem o golpe${over ? ', e com ambições demais o golpe é maior' : ''}.`,
      image: 'court',
      anchors: [a.id],
      why: `a ambição “${a.title}” fracassou.`,
      choices: [{ id: 'ok', label: 'Reconhecer', effects: [], default: true }],
      expiresInTurns: 3,
    });
  }
}

/** AMB-5: an ambition is achieved */
function achieve(ctx: Ctx, a: PowerAmbition): void {
  const k = ctx.bal.power.ambition;
  const id = a.owner;
  const st = ctx.s.states[id];
  a.status = 'achieved';
  a.ended = ctx.turn;
  st.prestige += k.successPrestige;
  const S = (ctx.s.power.standing[id] ??= { below: 0, domainYears: 0, penalties: [], achieved: [], failures: [] });
  S.achieved.push(ctx.date.year);
  invalidateRivalry(ctx);
  ctx.chronicle('milestone', [id], `${st.name} realiza sua ambição: ${a.title}.`, { ambition: a.id, final: true }, ctx.isPlayer(id) ? 3 : st.tier === 'great_power' ? 2 : 1);
  // AMB-5: a territorial success is kept for free for a while
  if (a.field === 'territorial' && a.variant === 'gain') declareAmbition(ctx, id, 'territorial', a.area, 'keep', { freeUntil: ctx.turn + 12 * k.successKeepYears, quiet: true });
  // AMB-6: the lasting bonus is read from the achieved record (achievedBonus)
  if (ctx.isPlayer(id) && !ctx.s.meta.observer) {
    ctx.s.director.pendingTriggers.push({ kind: 'milestone', turn: ctx.turn, detail: a.id });
    pushSystemEvent(ctx, id, {
      id: `milestone.${a.id}`,
      kind: 'milestone',
      title: a.title,
      text: `A ambição se cumpre. ${achievedText(a.field)}`,
      image: 'palace',
      choices: [{ id: 'ok', label: 'Seguir adiante', effects: [], default: true }],
      expiresInTurns: 3,
    });
  }
}
function achievedText(f: AmbitionField): string {
  switch (f) {
    case 'territorial':
      return 'Em dez anos a terra conquistada passa a ser núcleo.';
    case 'influence':
      return 'Os países da área nos ouvem com mais boa vontade.';
    case 'commercial':
      return 'Enquanto dominarmos a região, a renda do comércio ali é maior.';
    case 'colonial':
      return 'As colônias da área rendem mais.';
    case 'naval':
      return 'O mar é nosso: o comércio flui e o bloqueio morde mais.';
    case 'ascent':
      return 'O mundo nos reconhece.';
  }
}

/** AMB-6: the lasting bonus of the ambitions a country achieved on an area (acceptance, trade, colonies) */
export function achievedOn(ctx: Ctx, id: StateId, field: AmbitionField): PowerAmbition[] {
  return (ctx.s.power?.ambitions ?? []).filter((a) => a.owner === id && a.field === field && a.status === 'achieved');
}

// ---------------------------------------------------------------- monthly and yearly
/** monthly: progress refreshed; rivalry sours relations */
export function ambitionsMonthly(ctx: Ctx): void {
  const k = ctx.bal.power.ambition;
  invalidateRivalry(ctx);
  // the thermometers are read every third month, staggered (January reads them all, AMB-5)
  activeAmbitions(ctx).forEach((a, i) => {
    if (!ctx.exists(a.owner)) {
      a.status = 'abandoned';
      a.ended = ctx.turn;
      return;
    }
    if ((i + ctx.turn) % 3 === 0) a.progress = progressOf(ctx, a);
  });
  invalidateRivalry(ctx);
  const done = new Set<string>();
  for (const a of activeAmbitions(ctx))
    for (const b of rivalAmbitions(ctx, a)) {
      const key = a.owner < b.owner ? `${a.owner}|${b.owner}` : `${b.owner}|${a.owner}`;
      if (done.has(key)) continue;
      done.add(key);
      const v = rivalryOf(ctx, a.owner, b.owner);
      if (v > 0) ctx.addRelation(a.owner, b.owner, -v / k.rivalryRelation);
    }
}

/** AMB-5, AMB-8, AMB-10, AMB-11, January: success, failure, and the council's revision */
export function ambitionsYearly(ctx: Ctx): void {
  const k = ctx.bal.power.ambition;
  invalidateRivalry(ctx);
  for (const a of activeAmbitions(ctx)) {
    a.progress = progressOf(ctx, a);
    a.history.push(a.progress);
    if (a.history.length > 12) a.history.shift();
  }
  for (const a of activeAmbitions(ctx).slice()) {
    if (a.status !== 'active') continue;
    if (a.freeUntil !== undefined && a.freeUntil <= ctx.turn && a.variant === 'keep') {
      // a free keep after a success simply ends when its time is up
      a.status = 'achieved';
      a.ended = ctx.turn;
      continue;
    }
    if (a.variant === 'keep' && a.progress < k.keepFail) {
      failAmbition(ctx, a.id, 'a terra se perdeu');
      continue;
    }
    if (a.field === 'ascent') {
      if (rankOfTier(ctx.s.states[a.owner].tier) > rankOfTier(a.fromTier ?? 'minor')) achieve(ctx, a);
      continue;
    }
    if (a.variant === 'gain') {
      a.okYears = a.progress >= 1 ? a.okYears + 1 : 0;
      if (a.okYears >= 2) {
        achieve(ctx, a);
        continue;
      }
      const winner = rivalAmbitions(ctx, a).find((r) => r.progress >= 1 || (ctx.s.power.ambitions.some((x) => x.owner === r.owner && x.status === 'achieved' && x.field === a.field && areasOverlap(ctx, x.area, a.area))));
      a.lostYears = winner && a.progress < k.lostBelow ? a.lostYears + 1 : 0;
      if (a.lostYears >= k.lostYears) failAmbition(ctx, a.id, `${ctx.stateName(winner!.owner)} tomou a posição`, winner!.owner);
    }
  }
  // stability damage decays (AMB-11) and old records go
  for (const id of Object.keys(ctx.s.power.standing)) {
    const S = ctx.s.power.standing[id];
    S.failures = S.failures.filter((f) => ctx.turn - f.since < 12 * k.failStabilityYears);
    S.penalties = S.penalties.filter((p) => p.until > ctx.turn);
    S.achieved = S.achieved.filter((y) => ctx.date.year - y < k.achievedYears);
  }
  ctx.s.power.blocks = ctx.s.power.blocks.filter((b) => b.until > ctx.turn);
  ctx.s.power.neutralized = ctx.s.power.neutralized.filter((n) => n.until > ctx.turn);
  councilRevision(ctx);
}

const rankOfTier = (t: string) => (t === 'great_power' ? 2 : t === 'secondary' ? 1 : 0);

/** AMB-11: the stability the failures still cost */
export function ambitionStabilityTerm(ctx: Ctx, id: StateId): number {
  const k = ctx.bal.power.ambition;
  const S = ctx.s.power?.standing[id];
  let t = 0;
  for (const f of S?.failures ?? []) t += f.pts * Math.max(0, 1 - (ctx.turn - f.since) / (12 * k.failStabilityYears));
  return -Math.round(t * 10) / 10 - ambitionCost(ctx, id).stability / 12;
}

// ---------------------------------------------------------------- AMB-12: the table
export interface TableRow {
  field: AmbitionField;
  area: AreaRef;
  variant: 'gain' | 'keep';
  name: string;
  utility: number;
  reach: boolean;
  /** who already is there (rivals' owners) */
  occupants: StateId[];
  why: string;
}

function weakness(ctx: Ctx, id: StateId, owners: StateId[]): number {
  const me = Math.max(1, militaryStrength(ctx, id));
  const them = owners.reduce((t, o) => t + militaryStrength(ctx, o), 0);
  return clamp(me / Math.max(1, them + me), 0, 1);
}

/** AMB-12: where ambition is worth it for a country (the same table for the player and the AI) */
export function ambitionTable(ctx: Ctx, id: StateId): TableRow[] {
  const st = ctx.s.states[id];
  if (!st || !ctx.exists(id)) return [];
  const rows: TableRow[] = [];
  const have = ambitionsOf(ctx, id);
  const push = (r: Omit<TableRow, 'reach' | 'occupants' | 'name'>) => {
    if (have.some((a) => a.field === r.field && sameArea(a.area, r.area))) return;
    if (blockedReason(ctx, id, r.field, r.area)) return;
    const occ = activeAmbitions(ctx)
      .filter((a) => a.owner !== id && a.field === r.field && areasOverlap(ctx, a.area, r.area))
      .map((a) => a.owner);
    const reach = inReach(ctx, id, r.area);
    const u = r.utility - occ.reduce((t, o) => t + militaryStrength(ctx, o) / Math.max(1, militaryStrength(ctx, id) + militaryStrength(ctx, o)) * 15, 0) - (reach ? 0 : 20);
    rows.push({ ...r, utility: Math.round(u), reach, occupants: [...new Set(occ)].sort(), name: ambitionTitle(ctx, r.field, r.area, r.variant) });
  };
  const myCulture = st.primaryCulture;
  // territorial: neighbouring regions, nations to form, revenges
  const nearRegions = new Set<string>();
  for (const p of ctx.provincesOf(id)) for (const n of ctx.adjacency(p)) if (ctx.s.provinces[n] && ctx.s.provinces[n].owner !== id) nearRegions.add(subregionOf(ctx, n));
  for (const r of [...nearRegions].sort()) {
    const area: AreaRef = { scale: 'subregion', id: r };
    const ps = areaProvinces(ctx, area);
    if (!ps.length) continue;
    const owners = areaOwners(ctx, area).filter((o) => o !== id);
    const cores = ps.filter((p) => ctx.s.provinces[p].cores.includes(id)).length / ps.length;
    const kin = ps.filter((p) => ctx.s.provinces[p].culture === myCulture).length / ps.length;
    const revenge = Number(st.flags[`revenge:subregion:${r}`] ?? 0) > ctx.turn ? 40 : 0;
    const u = 40 * cores + 30 * kin + 25 * weakness(ctx, id, owners) * st.disposition!.expand * 2 + revenge - 10;
    if (u > 10) push({ field: 'territorial', area, variant: 'gain', utility: u, why: cores > 0 ? 'terra que reivindicamos' : kin > 0 ? 'gente da nossa cultura' : 'vizinho fraco' });
  }
  for (const n of ctx.content.nations) {
    if (!n.formable || ctx.exists(n.newStateId) || (!n.formableBy.includes(id) && !n.cultures.includes(myCulture))) continue;
    const area: AreaRef = { scale: 'nation', id: n.id };
    if (!areaProvinces(ctx, area).length) continue;
    push({ field: 'territorial', area, variant: 'gain', utility: 45 + (n.formableBy.includes(id) ? 20 : 0), why: `unificar ${nationDef(ctx, n.id)?.name ?? n.id}` });
  }
  // influence: weaker countries of the continent (their capital's region)
  const cont = continentOf(ctx, id);
  for (const x of ctx.horizon(id)) {
    const X = ctx.s.states[x];
    if (!X || X.tier === 'insurgent' || continentOf(ctx, x) !== cont && st.tier !== 'great_power') continue;
    if (militaryStrength(ctx, x) >= militaryStrength(ctx, id)) continue;
    const area: AreaRef = { scale: 'subregion', id: subregionOf(ctx, X.capital) };
    const kin = X.primaryCulture === myCulture ? 15 : 0;
    const faith = X.stateReligion === st.stateReligion ? 10 : 0;
    const u = 25 + kin + faith + 20 * (1 - militaryStrength(ctx, x) / Math.max(1, militaryStrength(ctx, id))) + (X.sphereOf && X.sphereOf !== id ? -20 : 0);
    if (u > 25) push({ field: 'influence', area, variant: 'gain', utility: u, why: `trazer ${X.name} para a nossa órbita` });
  }
  // commercial and naval: the trade regions
  const T = ctx.s.power.trade;
  const maxVol = Math.max(1, ...Object.values(T.volume));
  const myZones = ctx.seaZonesOf(id);
  for (const r of ctx.content.tradeRegions) {
    const area: AreaRef = { scale: 'trade', id: r.id };
    const sh = tradeShare(ctx, id, r.id);
    const vol = (T.volume[r.id] ?? 0) / maxVol;
    if (sh > 0.05 || (vol > 0.2 && st.navy.ships > 10)) push({ field: 'commercial', area, variant: 'gain', utility: 20 + 60 * vol * Math.min(1, sh * 3 + 0.2) - (dominantIn(ctx, r.id) && dominantIn(ctx, r.id) !== id ? 10 : 0), why: 'mercado ao alcance dos nossos navios' });
    const coast = r.zones.some((z) => myZones.has(z));
    if (coast && st.navy.ships >= 10) push({ field: 'naval', area: { scale: 'sea', id: r.id }, variant: 'gain', utility: 15 + 30 * Math.min(1, st.navy.ships / 60) + 20 * sh, why: 'proteger a nossa costa e o nosso comércio' });
  }
  // colonial: continents with land still free or weakly held
  if (st.navy.ships >= 15)
    for (const c of ['africa', 'asia', 'oceania']) {
      if (c === cont) continue;
      const area: AreaRef = { scale: 'continent', id: c };
      const pool = areaProvinces(ctx, area).filter((p) => {
        const o = ctx.s.provinces[p].owner;
        return ctx.s.states[o]?.tier === 'minor' && continentOf(ctx, o) === c;
      }).length;
      if (pool < 10) continue;
      const med = ctx.date.year >= 1870 ? 1 : 0.5;
      push({ field: 'colonial', area, variant: 'gain', utility: 15 + Math.min(30, pool / 10) * med + 15 * st.disposition!.expand, why: 'terras sem senhor europeu' });
    }
  // ascent: the league above
  if (st.tier !== 'great_power') {
    const cut = promotionCut(ctx, id);
    const sh = leagueShare(ctx, id);
    if (cut > 0) push({ field: 'ascent', area: { scale: 'league', id: nextLeague(ctx, id) }, variant: 'gain', utility: 20 + 50 * Math.min(1, sh / cut), why: 'subir de liga' });
  }
  const cost = ambitionCost(ctx, id);
  const freeLeft = Math.max(0, freeCapacity(ctx, id) - (have.length - cost.over));
  for (const r of rows) if (!freeLeft) r.utility -= 15 * 2 ** cost.over;
  return rows.sort((a, b) => b.utility - a.utility || (a.name < b.name ? -1 : 1));
}

// ---------------------------------------------------------------- AMB-8: the council's yearly revision
/** AMB-8: the Council of ministers (the AI's heuristic) gives up hopeless ambitions and declares the best of the
 *  table while free capacity remains; the player's council only fills an empty slate */
function councilRevision(ctx: Ctx): void {
  const k = ctx.bal.power.ambition;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent' || st.flags.rebel !== undefined || !ctx.provincesOf(id).length) continue;
    const player = ctx.isPlayer(id) && !ctx.s.meta.autopilot;
    const mine = ambitionsOf(ctx, id);
    if (!player)
      for (const a of mine) {
        // hopeless: lost band and far behind for two years
        if (a.lostYears >= 1 && a.progress < 0.3 && a.field !== 'ascent') abandonAmbition(ctx, id, a.id);
      }
    // the player's council only fills an empty slate, and only after the first year (time to choose from the table)
    if (player && (mine.length || ctx.turn < 12)) continue;
    const free = freeCapacity(ctx, id) - ambitionsOf(ctx, id).filter((a) => inReach(ctx, id, a.area) && !(a.freeUntil && a.freeUntil > ctx.turn)).length;
    if (free <= 0) continue;
    const table = ambitionTable(ctx, id).filter((r) => r.reach);
    const best = table[0];
    if (best && best.utility >= 25) {
      const r = declareAmbition(ctx, id, best.field, best.area, best.variant, { quiet: !player });
      if (r.ok && player) ctx.ticker(`O Conselho de ministros adota uma ambição: ${best.name}.`, undefined, 2, false);
    }
    void k;
  }
}

// ---------------------------------------------------------------- AMB-14: the 1840 ambitions
/** AMB-14: the starting ambitions from the content (fidelity picks the historical one or an alternative) */
export function initAmbitions(ctx: Ctx, rng: { chance(p: number): boolean; weighted<T>(xs: T[], w: (x: T) => number): T | undefined }, fidelity: number, picked?: Record<StateId, string>, skip?: StateId): void {
  const byState = new Map<StateId, AmbitionDef[]>();
  for (const d of ctx.content.ambitions) {
    if (!byState.has(d.state)) byState.set(d.state, []);
    byState.get(d.state)!.push(d);
  }
  for (const id of [...byState.keys()].sort()) {
    const st = ctx.s.states[id];
    if (!st || !ctx.exists(id)) continue;
    const defs = byState.get(id)!;
    const hist = defs.filter((d) => d.historical);
    const alts = defs.filter((d) => !d.historical);
    const useHist = rng.chance(fidelity / 100) || !alts.length;
    const chosen = picked?.[id] ? defs.find((d) => d.id === picked[id]) : undefined;
    const def = chosen ?? (useHist && hist.length ? hist[0] : rng.weighted(alts, (d) => d.weight) ?? defs[0]);
    st.disposition = { ...def.disposition };
    // the player without a pick on the start screen declares from the table (the Director waits for it)
    if (id === skip) continue;
    const go = (field: AmbitionField, area: AreaRef, variant: 'gain' | 'keep', title: string) => {
      const a: AreaRef = area.scale === 'league' ? { scale: 'league', id: nextLeague(ctx, id) } : area;
      declareAmbition(ctx, id, field, a, variant, { title, text: def.text, historical: def.historical, pretext: def.pretext, quiet: true });
    };
    go(def.field, def.area as AreaRef, def.variant, def.title);
    for (const x of def.also) go(x.field, x.area as AreaRef, x.variant, x.title);
  }
  // every live state has a temper even without content
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    st.disposition ??= { expand: 0.3, industrialize: 0.3, reform: 0.3, riskTolerance: 0.4 };
  }
}

/** AMB-16: the continents a country's active ambitions reach (its declared interests of old) */
export function ambitionContinents(ctx: Ctx, id: StateId): Set<string> {
  const out = new Set<string>();
  for (const a of ambitionsOf(ctx, id)) {
    if (a.area.scale === 'league') continue;
    if (a.area.scale === 'continent') out.add(a.area.id);
    else for (const p of areaProvinces(ctx, a.area).slice(0, 400)) out.add(regionOf(ctx, p));
  }
  return out;
}

/** AMB-3/IA: the provinces a country's territorial ambitions name (the AI's war targets, not for sale) */
export function territorialTargets(ctx: Ctx, id: StateId): Set<string> {
  const out = new Set<string>();
  for (const a of ambitionsOf(ctx, id)) if (a.field === 'territorial' && a.variant === 'gain') for (const p of areaProvinces(ctx, a.area)) if (ctx.s.provinces[p]?.owner !== id) out.add(p);
  return out;
}
/** an ambition names this province (territorial, either variant) */
export function provinceWanted(ctx: Ctx, owner: StateId, pid: string): boolean {
  return ambitionsOf(ctx, owner).some((a) => a.field === 'territorial' && areaProvinces(ctx, a.area).includes(pid));
}

/** the view's name of an area for a row */
export function areaLabel(ctx: Ctx, a: AreaRef): string {
  return a.scale === 'subregion' ? subregionName(ctx, a.id) : areaName(ctx, a);
}
