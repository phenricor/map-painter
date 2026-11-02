// Spec 0.30.0 PRV-1..PRV-9 (docs/specs/poder/02-regras.md): the classes of each province, their baskets and how
// satisfied they are, the status of cultures and religions, the elite's tax exemption and the trust of the levies.
// Deterministic; the composition walks in January, the rest are pure reads.
import type { ClassId, CultureStatus, Province, StateId } from '@mp/shared';
import { CLASS_ESTATE, CLASS_GROUPS, CLASS_IDS } from '@mp/shared';
import type { Ctx } from '../ctx';
import { electorateShare } from './factions';
import { regionPrograms } from './relief';
import { subregionOf } from './regions';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r4 = (v: number) => Math.round(v * 10000) / 10000;

/** PRV-2: the share of the countryside that is bonded under the owner's laws (0 when free) */
function bondedRural(ctx: Ctx, owner: StateId): number {
  const st = ctx.s.states[owner];
  if (!st) return 0;
  const slavery = st.reforms.slavery ?? 3;
  const bySlavery = slavery >= 3 ? 0 : slavery === 2 ? 0.5 : slavery === 1 ? 0.8 : 1;
  const serf = (st.reforms.serfdom_abolition ?? 1) === 0 ? 1 : 0;
  return ctx.bal.power.classes.bondedRural * Math.max(bySlavery * 0.5, serf);
}

/** PRV-2: the composition a province tends to, from its industry, literacy and the owner's laws */
export function targetClasses(ctx: Ctx, p: Province): Record<ClassId, number> {
  const c = ctx.bal.power.classes;
  const ind = clamp(p.industry / 10, 0, 1);
  const elite = c.eliteBase + c.eliteIndustry * ind;
  const middle = c.middleBase + c.middleLiteracy * p.literacy + c.middleIndustry * ind;
  const workers = Math.min(c.workersMax, c.workersPerIndustry * p.industry);
  const rural = Math.max(0, 1 - elite - middle - workers);
  const bonded = rural * bondedRural(ctx, p.owner);
  const peasants = Math.max(0, rural - bonded);
  const clergyShare = 0.25;
  return {
    aristocracy: elite * (0.55 - 0.25 * ind),
    clergy: elite * clergyShare,
    bourgeoisie: elite * (0.2 + 0.25 * ind),
    professionals: middle * (0.25 + 0.2 * p.literacy),
    officials: middle * 0.25,
    petty: middle * (0.5 - 0.2 * p.literacy),
    peasants,
    workers,
    bonded,
  };
}

function normalize(x: Record<ClassId, number>): Record<ClassId, number> {
  const t = CLASS_IDS.reduce((a, k) => a + Math.max(0, x[k]), 0) || 1;
  return Object.fromEntries(CLASS_IDS.map((k) => [k, r4(Math.max(0, x[k]) / t)])) as Record<ClassId, number>;
}

/** the classes of a province (the target when never set) */
export function classesOf(ctx: Ctx, pid: string): Record<ClassId, number> {
  const p = ctx.s.provinces[pid];
  const c = p.classes;
  // stored complete (initClasses, classesYearly): read as is, without a copy
  if (c && c.peasants !== undefined) return c as Record<ClassId, number>;
  return normalize(targetClasses(ctx, p));
}

/** ADM-6: the force and voice of a province's unsatisfied, as last read (the live basket when never read) */
export function unhappyOf(ctx: Ctx, pid: string): { force: number; voice: number } {
  const u = ctx.s.provinces[pid]?.unhappy;
  if (u) return u;
  const b = basketOf(ctx, pid);
  return { force: b.force, voice: b.voice };
}
/** monthly: a third of the provinces read their baskets again (by index), so each one is read every three months */
export function unhappyMonthly(ctx: Ctx): void {
  const ids = ctx.provinceIds();
  for (let i = ctx.turn % 3; i < ids.length; i += 3) {
    const p = ctx.s.provinces[ids[i]];
    if (!ctx.exists(p.owner)) continue;
    const b = basketOf(ctx, ids[i]);
    p.unhappy = { force: Math.round(b.force * 1000) / 1000, voice: Math.round(b.voice * 1000) / 1000 };
  }
}

/** PRV-2: every province gets its starting composition */
export function initClasses(ctx: Ctx): void {
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    p.classes = normalize(targetClasses(ctx, p));
  }
}

/** PRV-3: in January the composition walks toward its target; an abolition frees most of the bonded at once */
export function classesYearly(ctx: Ctx): void {
  const c = ctx.bal.power.classes;
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    if (!ctx.exists(p.owner)) continue;
    const cur = classesOf(ctx, pid);
    const tgt = normalize(targetClasses(ctx, p));
    const next = {} as Record<ClassId, number>;
    for (const k of CLASS_IDS) next[k] = cur[k] + (tgt[k] - cur[k]) * c.walk;
    if (tgt.bonded === 0 && cur.bonded > 0) {
      const freed = cur.bonded * c.abolitionFirst;
      next.bonded = cur.bonded - freed < 0.01 ? 0 : cur.bonded - freed;
      next.peasants = cur.peasants + (cur.bonded - next.bonded);
    }
    p.classes = normalize(next);
  }
}

// ---------------------------------------------------------------- PRV-7: status of cultures and religions
/** PRV-7: how the state treats a culture */
export function cultureStatus(ctx: Ctx, id: StateId, culture: string): CultureStatus {
  const st = ctx.s.states[id];
  if (!st) return 'tolerated';
  if (culture === st.primaryCulture) return 'dominant';
  if (st.acceptedCultures.includes(culture)) return 'accepted';
  const cit = st.reforms.citizenship ?? 1;
  return cit >= 3 ? 'accepted' : cit === 0 ? 'discriminated' : 'tolerated';
}
/** PRV-7: how the state treats a religion */
export function religionStatus(ctx: Ctx, id: StateId, religion: string): CultureStatus {
  const st = ctx.s.states[id];
  if (!st) return 'tolerated';
  if (religion === st.stateReligion) return 'dominant';
  const tol = st.reforms.religious_tolerance ?? 1;
  return tol >= 2 ? 'accepted' : tol === 0 && st.tolerance < 30 ? 'discriminated' : 'tolerated';
}

/** PRV-7: the province's people weighed by status — the voice factor, the levies' trust, the tension (unrest) */
const mixMemo = new WeakMap<Ctx, Map<string, { voice: number; trust: number; tension: number }>>();
/** memoized per Ctx (one month, one answer): politics, the baskets and the screens read it for every province */
export function statusMix(ctx: Ctx, pid: string): { voice: number; trust: number; tension: number } {
  let m = mixMemo.get(ctx);
  if (!m) mixMemo.set(ctx, (m = new Map()));
  const hit = m.get(pid);
  if (hit) return hit;
  const v = computeMix(ctx, pid);
  m.set(pid, v);
  return v;
}
function computeMix(ctx: Ctx, pid: string): { voice: number; trust: number; tension: number } {
  const p = ctx.s.provinces[pid];
  const b = ctx.bal.power.classes;
  let voice = 0;
  let trust = 0;
  let tension = 0;
  let w = 0;
  for (const c of Object.keys(p.cultures).sort()) {
    const share = p.cultures[c];
    const s = cultureStatus(ctx, p.owner, c);
    voice += share * b.voice[s];
    trust += share * b.trust[s];
    tension += share * b.tension[s];
    w += share;
  }
  let rel = 0;
  for (const r of Object.keys(p.religions).sort()) rel += p.religions[r] * b.tension[religionStatus(ctx, p.owner, r)];
  w = w || 1;
  return { voice: voice / w, trust: trust / w, tension: tension / w + rel * 0.6 };
}

// ---------------------------------------------------------------- PRV-4/PRV-5: baskets
const BASKET: Record<'basic' | 'daily' | 'luxury', string[]> = {
  basic: ['grain', 'textiles'],
  daily: ['manufactures', 'coal', 'colonial'],
  luxury: ['manufactures', 'colonial'],
};
/** PRV-4: the levels a class asks for, with their weight in its satisfaction */
function levelsOf(k: ClassId): Partial<Record<'basic' | 'daily' | 'luxury', number>> {
  const e = CLASS_ESTATE[k];
  if (e === 'elite') return { basic: 1, daily: 1, luxury: 1 };
  if (e === 'middle') return { basic: 1, daily: 1 };
  if (k === 'workers') return { basic: 1, daily: 0.5 };
  return { basic: 1 };
}

export interface BasketView {
  /** availability of each level in the country (0..1) */
  levels: { basic: number; daily: number; luxury: number };
  /** satisfaction of each class (0..1) */
  classes: Record<ClassId, number>;
  /** satisfaction per class per level, for the screen */
  grid: Record<ClassId, { basic?: number; daily?: number; luxury?: number }>;
  /** PRV-6: 0..100 */
  qualityOfLife: number;
  /** ADM-6 */
  force: number;
  voice: number;
}

function availability(ctx: Ctx, id: StateId, level: 'basic' | 'daily' | 'luxury'): number {
  const av = ctx.s.states[id]?.economy?.avail;
  if (!av) return 1;
  const g = BASKET[level];
  return g.reduce((t, x) => t + (av[x] ?? 1), 0) / g.length;
}

/** PRV-5, ADM-6: the baskets of a province, the satisfaction of each class, the force and the voice of the unsatisfied */
const basketMemo = new WeakMap<Ctx, Map<string, BasketView>>();
/** memoized per Ctx (deterministic: the same month, the same answer): unrest, voice and the region screens read the
 *  same province several times */
export function basketOf(ctx: Ctx, pid: string): BasketView {
  let m = basketMemo.get(ctx);
  if (!m) basketMemo.set(ctx, (m = new Map()));
  const hit = m.get(pid);
  if (hit) return hit;
  const v = computeBasket(ctx, pid);
  m.set(pid, v);
  return v;
}
function computeBasket(ctx: Ctx, pid: string): BasketView {
  const p = ctx.s.provinces[pid];
  const st = ctx.s.states[p.owner];
  const b = ctx.bal.power.classes;
  const cls = classesOf(ctx, pid);
  const levels = { basic: availability(ctx, p.owner, 'basic'), daily: availability(ctx, p.owner, 'daily'), luxury: availability(ctx, p.owner, 'luxury') };
  const prog = regionPrograms(ctx, p.owner, subregionOf(ctx, pid));
  const reliefOn = !!prog?.relief || !!st?.poorRelief;
  const buying = 1 - clamp((p.poverty ?? 0) / 100, 0, 1);
  const mix = statusMix(ctx, pid);
  const suffrage = st?.reforms.suffrage ?? 0;
  const out = {} as Record<ClassId, number>;
  const grid = {} as BasketView['grid'];
  let force = 0;
  let voice = 0;
  let wsat = 0;
  for (const k of CLASS_IDS) {
    const asks = levelsOf(k);
    const lower = CLASS_ESTATE[k] === 'lower';
    let num = 0;
    let den = 0;
    const row: BasketView['grid'][ClassId] = {};
    for (const lv of ['basic', 'daily', 'luxury'] as const) {
      const share = asks[lv];
      if (!share) continue;
      let sat = levels[lv] * (lower ? buying : 1);
      if (lv === 'basic' && reliefOn) sat = Math.max(sat, ctx.bal.power.relief.reliefBasic);
      row[lv] = Math.round(sat * 100) / 100;
      num += b.levelWeight[lv] * share * sat;
      den += b.levelWeight[lv] * share;
    }
    const sat = den > 0 ? num / den : 1;
    out[k] = Math.round(sat * 1000) / 1000;
    grid[k] = row;
    const unsat = (1 - sat) * cls[k];
    force += unsat;
    let el = 0;
    for (const [g, w] of Object.entries(CLASS_GROUPS[k])) el += (w ?? 0) * electorateShare(suffrage, g as never, p.literacy);
    voice += unsat * el * mix.voice;
    wsat += sat * cls[k];
  }
  return {
    levels: { basic: Math.round(levels.basic * 100) / 100, daily: Math.round(levels.daily * 100) / 100, luxury: Math.round(levels.luxury * 100) / 100 },
    classes: out,
    grid,
    qualityOfLife: Math.round(clamp(100 * wsat - (p.poverty ?? 0), 0, 100)),
    force: Math.round(force * 1000) / 1000,
    voice: Math.round(voice * 1000) / 1000,
  };
}

/** PRV-8: the share of a province's taxable base the elite keeps out of the treasury */
export function eliteExemption(ctx: Ctx, pid: string): number {
  const p = ctx.s.provinces[pid];
  const st = ctx.s.states[p.owner];
  if (!st) return 0;
  const cls = classesOf(ctx, pid);
  const elite = cls.aristocracy + cls.clergy + cls.bourgeoisie;
  return ctx.bal.power.classes.exemption * elite * (1 - clamp(st.reforms.taxation ?? 1, 0, 3) / 3);
}

const relCache = new WeakMap<Ctx, Map<StateId, number>>();
/** PRV-9: how much of the manpower answers — the levies' trust and the weight of peasants and workers */
export function levyReliability(ctx: Ctx, id: StateId): number {
  let m = relCache.get(ctx);
  if (!m) relCache.set(ctx, (m = new Map()));
  const hit = m.get(id);
  if (hit !== undefined) return hit;
  let w = 0;
  let trust = 0;
  let labor = 0;
  for (const pid of ctx.provincesOf(id)) {
    const p = ctx.s.provinces[pid];
    const cls = classesOf(ctx, pid);
    w += p.population;
    trust += p.population * statusMix(ctx, pid).trust;
    labor += p.population * (cls.peasants + cls.workers);
  }
  const v = w > 0 ? clamp((trust / w) * Math.min(1.15, labor / w / ctx.bal.power.classes.laborRef), 0.2, 1.15) : 1;
  m.set(id, v);
  return v;
}
