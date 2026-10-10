// Spec 0.7.0 § 1: wrongs remembered in proportion to what was taken. A grievance lowers the pair's relation at once
// and holds its baseline down, fading to nothing by its end; cores held by another weigh while they are held. The
// infamy a state gains reaches, at once, the relations of those who see it (rel-7).
import type { Grievance, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** a state that can hold a grudge or be held to one (not insurgents, not the same state) */
function counts(ctx: Ctx, a: StateId, b: StateId): boolean {
  if (a === b || !ctx.exists(a) || !ctx.exists(b)) return false;
  const A = ctx.s.states[a];
  const B = ctx.s.states[b];
  return A.tier !== 'insurgent' && B.tier !== 'insurgent' && !A.flags.rebel && !B.flags.rebel;
}

/** `from` remembers a wrong by `to`: the relation falls by `value` now, and the baseline stays lower, fading over
 * `months`. A grievance of the same cause in the same month adds to the one already there. */
export function addGrievance(ctx: Ctx, from: StateId, to: StateId, value: number, why: string, months: number): void {
  if (!counts(ctx, from, to) || value <= 0 || months <= 0) return;
  const v = Math.round(value * 10) / 10;
  ctx.addRelation(from, to, -v);
  const list = (ctx.s.diplomacy.grievances ??= []);
  const same = list.find((g) => g.from === from && g.to === to && g.turn === ctx.turn && g.why === why);
  if (same) same.value = Math.round((same.value + v) * 10) / 10;
  else list.push({ from, to, value: v, why, turn: ctx.turn, months });
  pairCache.delete(ctx.s);
}

/** what a grievance still weighs this month */
export function grievanceNow(ctx: Ctx, g: Grievance): number {
  const age = ctx.turn - g.turn;
  return age >= g.months ? 0 : g.value * (1 - age / g.months);
}

// cores held by another, counted once a month: "<core holder of right>|<owner>" → provinces
const coreCache = new WeakMap<object, { turn: number; map: Map<string, number> }>();
function heldCores(ctx: Ctx): Map<string, number> {
  const c = coreCache.get(ctx.s);
  if (c && c.turn === ctx.turn) return c.map;
  const map = new Map<string, number>();
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    for (const core of p.cores) if (core !== p.owner) map.set(`${core}|${p.owner}`, (map.get(`${core}|${p.owner}`) ?? 0) + 1);
  }
  coreCache.set(ctx.s, { turn: ctx.turn, map });
  return map;
}

/** rel-2: `from`'s cores held by `to` (Alsace-Lorraine), and what they weigh */
export function irredenta(ctx: Ctx, from: StateId, to: StateId): { provinces: number; value: number } {
  if (!counts(ctx, from, to)) return { provinces: 0, value: 0 };
  const n = heldCores(ctx).get(`${from}|${to}`) ?? 0;
  const g = ctx.bal.grievance;
  return { provinces: n, value: n ? Math.min(g.irredentaCap, g.irredentaBase + g.irredentaPerProvince * n) : 0 };
}

/** everything that holds a pair's baseline down, with its cause, for the engine and the screen */
export function grievancesBetween(ctx: Ctx, a: StateId, b: StateId): { from: StateId; to: StateId; why: string; value: number; monthsLeft?: number }[] {
  const out: { from: StateId; to: StateId; why: string; value: number; monthsLeft?: number }[] = [];
  for (const g of ctx.s.diplomacy.grievances ?? []) {
    if (!((g.from === a && g.to === b) || (g.from === b && g.to === a))) continue;
    const v = grievanceNow(ctx, g);
    if (v >= 0.5) out.push({ from: g.from, to: g.to, why: g.why, value: Math.round(v), monthsLeft: g.months - (ctx.turn - g.turn) });
  }
  for (const [from, to] of [
    [a, b],
    [b, a],
  ] as const) {
    const ir = irredenta(ctx, from, to);
    if (ir.value) out.push({ from, to, why: `terras irredentas: ${ir.provinces} província${ir.provinces === 1 ? '' : 's'} de ${ctx.stateName(from)} nas mãos de ${ctx.stateName(to)}`, value: ir.value });
  }
  return out.sort((x, y) => y.value - x.value);
}

// the grievances by pair, rebuilt when the month or the list changes
const pairCache = new WeakMap<object, { turn: number; n: number; map: Map<string, number> }>();
function byPair(ctx: Ctx): Map<string, number> {
  const list = ctx.s.diplomacy.grievances ?? [];
  const c = pairCache.get(ctx.s);
  if (c && c.turn === ctx.turn && c.n === list.length) return c.map;
  const map = new Map<string, number>();
  for (const g of list) {
    const k = g.from < g.to ? `${g.from}|${g.to}` : `${g.to}|${g.from}`;
    map.set(k, (map.get(k) ?? 0) + grievanceNow(ctx, g));
  }
  pairCache.set(ctx.s, { turn: ctx.turn, n: list.length, map });
  return map;
}

/** the pair's grievances in one number for the baseline (capped) */
export function grievanceTerm(ctx: Ctx, a: StateId, b: StateId): number {
  const v = (byPair(ctx).get(a < b ? `${a}|${b}` : `${b}|${a}`) ?? 0) + irredenta(ctx, a, b).value + irredenta(ctx, b, a).value;
  return Math.min(ctx.bal.grievance.cap, v);
}

/** Monthly: infamy gained since last month reaches the relations of those who see it (rel-7); spent grievances go. */
export function grievanceMonthly(ctx: Ctx): void {
  const g = ctx.bal.grievance;
  const seen = (ctx.s.diplomacy.infamySeen ??= {});
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent' || st.flags.rebel) continue;
    const before = seen[id];
    seen[id] = Math.round(st.infamy * 10) / 10;
    // the first month only records; a state's infamy that falls costs nothing
    if (before === undefined || st.infamy <= before + 0.5) continue;
    const gained = st.infamy - before;
    for (const o of ctx.horizon(id)) {
      if (o === id || !counts(ctx, o, id)) continue;
      const w = ctx.s.states[o].tier === 'great_power' ? g.infamySpillGreat : g.infamySpill;
      ctx.addRelation(o, id, -clamp(gained * w, 0, 30));
    }
  }
  for (const k of Object.keys(seen)) if (!ctx.exists(k)) delete seen[k];
  if (ctx.date.month === 1 && ctx.s.diplomacy.grievances?.length) ctx.s.diplomacy.grievances = ctx.s.diplomacy.grievances.filter((x) => ctx.turn - x.turn < x.months && ctx.exists(x.from) && ctx.exists(x.to));
}
