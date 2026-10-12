// Technology tree (docs/11 § 8): research points each month, split equally among three branches; each branch
// researches one technology at a time. The level per area (`st.tech[area]`) is derived from what is known:
// the pre-1840 techs of an area are worth 1 level together, and so is each era's set — so old formulas that read
// `tech.industry` etc. keep working (docs/11 § 8.2, "Migração").
import { lawFxOf } from './lawbook';
import { concessionBonus } from './concessions';
import type { StateId, TechArea, TechBranch, TechDef, TechUnlocks } from '@mp/shared';
import { TECH_AREAS, TECH_BRANCHES } from '@mp/shared';
import type { Ctx } from '../ctx';
import { technicianBonus } from './population';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** era of a tech by its base year: −1 before 1840, then the five eras of `ERAS` */
export function techEra(year: number): number {
  return year < 1840 ? -1 : year < 1850 ? 0 : year < 1865 ? 1 : year < 1880 ? 2 : year < 1895 ? 3 : 4;
}

interface TechIndex {
  byId: Map<string, TechDef>;
  /** weight of each tech in its area's level */
  weight: Map<string, number>;
  byBranch: Map<TechBranch, TechDef[]>;
  byArea: Map<TechArea, TechDef[]>;
}
const indexCache = new WeakMap<object, TechIndex>();
export function techIndex(ctx: Ctx): TechIndex {
  let ix = indexCache.get(ctx.content);
  if (ix) return ix;
  const techs = [...ctx.content.techs].sort((a, b) => a.year - b.year || (a.id < b.id ? -1 : 1));
  const count = new Map<string, number>();
  for (const t of techs) count.set(`${t.area}/${techEra(t.year)}`, (count.get(`${t.area}/${techEra(t.year)}`) ?? 0) + 1);
  ix = {
    byId: new Map(techs.map((t) => [t.id, t])),
    weight: new Map(techs.map((t) => [t.id, 1 / (count.get(`${t.area}/${techEra(t.year)}`) ?? 1)])),
    byBranch: new Map(TECH_BRANCHES.map((b) => [b, techs.filter((t) => t.branch === b)])),
    byArea: new Map(TECH_AREAS.map((a) => [a, techs.filter((t) => t.area === a)])),
  };
  indexCache.set(ctx.content, ix);
  return ix;
}

/** per-turn cache of known sets (a new Ctx each step) */
const knownCache = new WeakMap<Ctx, Map<StateId, Set<string>>>();
export function knownTechs(ctx: Ctx, id: StateId): Set<string> {
  let m = knownCache.get(ctx);
  if (!m) knownCache.set(ctx, (m = new Map()));
  let k = m.get(id);
  if (!k) m.set(id, (k = new Set(ctx.s.states[id]?.research?.known ?? [])));
  return k;
}
export function hasTech(ctx: Ctx, id: StateId, tech: string): boolean {
  return knownTechs(ctx, id).has(tech);
}

/** sum (or max, for reach and transport) of an unlock over the known techs */
const bonusCache = new WeakMap<Ctx, Map<StateId, Partial<Record<keyof TechUnlocks, number>>>>();
export function techBonus(ctx: Ctx, id: StateId, key: keyof TechUnlocks): number {
  let m = bonusCache.get(ctx);
  if (!m) bonusCache.set(ctx, (m = new Map()));
  let row = m.get(id);
  if (!row) m.set(id, (row = {}));
  const hit = row[key];
  if (hit !== undefined) return hit;
  // spec 0.5.0 eco-6: telegraph (research, supply) and shipping company (colonial income) add to the techs
  return (row[key] = computeBonus(ctx, id, key) + concessionBonus(ctx, id, key));
}
function computeBonus(ctx: Ctx, id: StateId, key: keyof TechUnlocks): number {
  const ix = techIndex(ctx);
  let v = 0;
  for (const t of knownTechs(ctx, id)) {
    const u = ix.byId.get(t)?.unlocks?.[key];
    if (typeof u !== 'number') continue;
    if (key === 'reachKm' || key === 'transport') v = Math.max(v, u);
    else if (key === 'railCost' || key === 'investCost') v = (v || 1) * u;
    else v += u;
  }
  return key === 'railCost' || key === 'investCost' ? v || 1 : v;
}

/** the level of an area from what is known */
export function derivedLevel(ctx: Ctx, known: Iterable<string>, area: TechArea): number {
  const ix = techIndex(ctx);
  let l = 0;
  for (const t of known) {
    const d = ix.byId.get(t);
    if (d?.area === area) l += ix.weight.get(t) ?? 0;
  }
  return Math.round(l * 1000) / 1000;
}

function refreshLevels(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const known = st.research?.known ?? [];
  for (const a of TECH_AREAS) st.tech[a] = derivedLevel(ctx, known, a);
}

/**
 * Initial knowledge from the content's 1840 levels: in each area, the techs in order of year until the level is
 * matched (the base techs weigh 1/n each, then the first era's).
 */
export function initialKnown(ctx: Ctx, levels: Record<TechArea, number>): string[] {
  const ix = techIndex(ctx);
  const out: string[] = [];
  for (const a of TECH_AREAS) {
    let l = 0;
    for (const t of ix.byArea.get(a) ?? []) {
      const w = ix.weight.get(t.id) ?? 0;
      if (l + w / 2 > levels[a] + 1e-9) break;
      if (!t.requires.every((r) => out.includes(r))) continue;
      out.push(t.id);
      l += w;
    }
  }
  return out.sort();
}

/** research points per month (docs/11 § 8.1) */
export function researchPoints(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  const b = ctx.bal.research;
  let unis = 0;
  for (const pid of ctx.provincesOf(id)) unis += ctx.s.provinces[pid].university ?? 0;
  // the literate count weighted by the literacy rate: a schooled nation, not a thin elite over a vast illiterate mass;
  // spec 0.7.0 chn-2: above literateFullM millions, more people count only by their square root
  const rate = ctx.avgLiteracy(id);
  const popM = ctx.population(id) / 1000;
  const people = popM <= b.literateFullM ? popM : b.literateFullM * Math.sqrt(popM / b.literateFullM);
  const raw = people * rate * rate * b.literate + ctx.industryTotal(id) * b.industry + unis * b.university + b.base;
  const edu = 1 + 0.1 * st.budgetPriorities.education;
  // spec 0.15.0 pur-4: the technicians who came from abroad
  const gov = 1 + 0.04 * ((st.reforms.press_freedom ?? 0) + (st.reforms.public_education ?? 0)) + lawFxOf(ctx, id, 'research') / 100 + techBonus(ctx, id, 'research') + technicianBonus(ctx, id).research;
  const missions = typeof st.flags.modernize_missions === 'number' && ctx.turn - (st.flags.modernize_missions as number) < 60 ? 1.4 : 1;
  const closed = st.flags.isolated !== undefined ? b.isolatedPoints : 1;
  return Math.round(Math.pow(Math.max(0, raw), b.compress) * edu * gov * missions * closed * b.scale * 100) / 100;
}

/** share of states in contact that already know a tech, weighted by contact (docs/11 § 8.1) */
function diffusion(ctx: Ctx, id: StateId, tech: string): number {
  let w = 0;
  let k = 0;
  const near = new Set(ctx.neighbors(id));
  // a great power's horizon is the whole world: there, its neighbours and the other great powers are enough
  const hz = ctx.horizon(id);
  const pool = hz.length > 40 ? hz.filter((x) => near.has(x) || ctx.s.states[x]?.tier === 'great_power') : hz;
  for (const x of pool) {
    const X = ctx.s.states[x];
    if (!X || X.dead || X.tier === 'insurgent' || X.flags.rebel || !X.research) continue;
    const weight = near.has(x) ? 1 : X.tier === 'great_power' ? ctx.bal.research.distantPower : 0.5;
    w += weight;
    if (hasTech(ctx, x, tech)) k += weight;
  }
  return w ? k / w : 0;
}

export function techCost(ctx: Ctx, id: StateId, tech: TechDef): number {
  const b = ctx.bal.research;
  const st = ctx.s.states[id];
  const base = (tech.cost ?? b.eraCost[techEra(tech.year) + 1]) * (tech.branch === 'military' ? b.militaryBranch : 1);
  const early = (1 + Math.max(0, tech.year - ctx.date.year) / b.earlyYears) ** 2;
  const isolated = st.flags.isolated !== undefined ? 0.2 : 1;
  // absorptive capacity: a society copies foreign techniques as far as its schooling lets it (Japan's literacy
  // made the Meiji leap; Sokoto's scholars could not run a telegraph)
  const absorb = Math.max(b.absorbMin, Math.min(1, ctx.avgLiteracy(id) / b.absorbLiteracy));
  const disc = 1 - b.diffusionDiscount * diffusion(ctx, id, tech.id) * isolated * absorb;
  // advisers from abroad (modernization) make the next techs cheaper
  const advisers = typeof st.flags.modernize_advisors === 'number' && ctx.turn - (st.flags.modernize_advisors as number) < 60 ? 0.7 : 1;
  // learning: without engineers, clerks and schoolteachers every technique costs more to put to work
  // (weapons and warships can be bought abroad: the military branch feels it less)
  const learn = 1 + Math.max(0, b.learnLiteracy - ctx.avgLiteracy(id)) * b.learnPenalty * (tech.branch === 'military' ? b.learnMilitary : 1);
  // old techniques are cheaper to copy: half a century after it spread, the mechanical loom is common knowledge
  const age = ctx.date.year - tech.year;
  const old = clamp(1 - (age - b.oldYears) / b.oldSpan, b.oldMin, 1);
  return Math.round(base * early * disc * advisers * learn * old * 10) / 10;
}

/** techs a state can research now in a branch (prerequisites known), oldest first */
export function availableTechs(ctx: Ctx, id: StateId, branch: TechBranch): TechDef[] {
  const known = knownTechs(ctx, id);
  return (techIndex(ctx).byBranch.get(branch) ?? []).filter((t) => !known.has(t.id) && t.requires.every((r) => known.has(r)));
}

/** automatic choice: the oldest tech; in the military branch, army or navy first by budget priority */
export function autoPick(ctx: Ctx, id: StateId, branch: TechBranch, except?: string): TechDef | undefined {
  const st = ctx.s.states[id];
  const opts = availableTechs(ctx, id, branch).filter((t) => t.id !== except);
  // spec 0.8.0 amb-3: a tech on the ambition's road comes first when it is open (only the order changes, not the pace)
  const amb = ctx.isPlayer(id) ? ctx.s.ambitions.player.filter((a) => a.status === 'active').at(-1) : ctx.s.ambitions.ai[id];
  const road = new Set((amb?.path ?? []).filter((p) => p.kind === 'tech').map((p) => (p as { tech: string }).tech));
  const onRoad = opts.find((t) => road.has(t.id));
  if (onRoad) return onRoad;
  const score = (t: TechDef) =>
    t.year - (t.area === 'naval' ? 4 * st.budgetPriorities.navy : t.area === 'military' ? 4 * st.budgetPriorities.army : 0) - (t.unlocks?.doctrine || t.unlocks?.steam ? ctx.bal.research.milestoneLead : 0);
  return opts.sort((a, b) => score(a) - score(b) || (a.id < b.id ? -1 : 1))[0];
}

function startNext(ctx: Ctx, id: StateId, branch: TechBranch): void {
  const r = ctx.s.states[id].research!;
  const queued = r.queue?.[branch];
  let next: TechDef | undefined;
  if (queued) {
    next = availableTechs(ctx, id, branch).find((t) => t.id === queued);
    if (!next || hasTech(ctx, id, queued)) delete r.queue![branch];
  }
  next ??= autoPick(ctx, id, branch);
  if (next) r.current[branch] = { id: next.id, progress: 0, cost: techCost(ctx, id, next) };
  else delete r.current[branch];
}

/** every idle branch picks its next technology */
export function startResearch(ctx: Ctx, id: StateId): void {
  const r = ctx.s.states[id]?.research;
  if (!r) return;
  for (const b of TECH_BRANCHES) if (!r.current[b]) startNext(ctx, id, b);
}

/** completes a technology and applies its one-time effects */
export function completeTech(ctx: Ctx, id: StateId, techId: string, why: 'research' | 'event' = 'research'): void {
  const st = ctx.s.states[id];
  const t = techIndex(ctx).byId.get(techId);
  if (!st?.research || !t || hasTech(ctx, id, techId)) return;
  st.research.known = [...st.research.known, techId].sort();
  knownTechs(ctx, id).add(techId);
  bonusCache.delete(ctx);
  refreshLevels(ctx, id);
  const u = t.unlocks ?? {};
  const DOCTRINE_RANK = { linear: 0, rifled: 1, breech: 2, modern: 3 } as const;
  if (u.doctrine && DOCTRINE_RANK[u.doctrine] > DOCTRINE_RANK[st.army.doctrine]) {
    st.army.doctrine = u.doctrine;
    st.army.quality = clamp(st.army.quality + 4, 0, 100);
    if (st.tier === 'great_power' || ctx.isPlayer(id)) ctx.chronicle('news', [id], `${st.name} adota nova doutrina militar (${t.name.toLowerCase()}).`, { doctrine: u.doctrine }, 1);
  }
  if (u.steam && !st.navy.steam) {
    st.navy.steam = true;
    st.navy.quality = clamp(st.navy.quality + 5, 0, 100);
  }
  if (u.quality) st.army.quality = clamp(st.army.quality + u.quality, 0, 100);
  if (u.stability) st.stability = clamp(st.stability + u.stability, -100, 100);
  for (const pid of ctx.provincesOf(id)) {
    const p = ctx.s.provinces[pid];
    if (u.literacy) p.literacy = Math.min(0.98, p.literacy + u.literacy);
    if (u.unrest) p.unrest = clamp(p.unrest + u.unrest, 0, 100);
  }
  if (u.radicalism) for (const m of st.movements) if (ctx.s.movements[m] && !ctx.s.movements[m].dead) ctx.s.movements[m].radicalism = clamp(ctx.s.movements[m].radicalism + u.radicalism, 0, 100);
  if (ctx.isPlayer(id) && !ctx.s.meta.observer) ctx.ticker(`${why === 'event' ? 'Nova tecnologia' : 'Pesquisa concluída'}: ${t.name}. ${t.text}`, { kind: 'state', id }, 1, true);
}

/** Director/event effect `state.tech`: n ≈ 0.1 per year of progress in the area's branch (dsl-vocab) */
export function grantResearch(ctx: Ctx, id: StateId, area: TechArea, n: number): void {
  const st = ctx.s.states[id];
  const r = st?.research;
  if (!r) return;
  const branch: TechBranch = area === 'industry' ? 'production' : area === 'admin' ? 'society' : 'military';
  const yearly = (researchPoints(ctx, id) / 3) * 12;
  let pts = (n / 0.1) * yearly;
  if (pts <= 0) return;
  for (let guard = 0; guard < 6 && pts > 0; guard++) {
    if (!r.current[branch]) startNext(ctx, id, branch);
    const c = r.current[branch];
    if (!c) return;
    const take = Math.min(pts, c.cost - c.progress);
    c.progress += take;
    pts -= take;
    if (c.progress >= c.cost - 1e-9) {
      completeTech(ctx, id, c.id, 'event');
      startNext(ctx, id, branch);
    }
  }
}

function stagger(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997;
  return h;
}

/** monthly: points → progress in each branch (3 months of points, each state once a quarter) */
export function researchMonthly(ctx: Ctx): void {
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent' || st.flags.rebel || !st.research) continue;
    // each state advances once a quarter, staggered by id (same progress, a third of the work: docs/11 § 4.1)
    if ((ctx.turn + stagger(id)) % 3 !== 0) continue;
    const r = st.research;
    r.points = researchPoints(ctx, id);
    const share = r.points;
    for (const branch of TECH_BRANCHES) {
      if (!r.current[branch]) startNext(ctx, id, branch);
      const c = r.current[branch];
      if (!c) continue;
      c.progress = Math.round((c.progress + share) * 100) / 100;
      if (c.progress >= c.cost) {
        completeTech(ctx, id, c.id);
        startNext(ctx, id, branch);
      }
    }
  }
}

/** the player picks the next tech of a branch (null = automatic). A tech already started keeps its progress. */
export function chooseResearch(ctx: Ctx, id: StateId, branch: TechBranch, tech: string | null): string | null {
  const r = ctx.s.states[id]?.research;
  if (!r) return 'Sem pesquisa.';
  if (tech === null) {
    if (r.queue) delete r.queue[branch];
    return null;
  }
  const t = techIndex(ctx).byId.get(tech);
  if (!t || t.branch !== branch) return 'Tecnologia inválida para este ramo.';
  if (hasTech(ctx, id, tech)) return 'Já conhecida.';
  if (!t.requires.every((x) => hasTech(ctx, id, x))) return 'Faltam pré-requisitos.';
  const cur = r.current[branch];
  if (cur && cur.progress === 0) delete r.current[branch];
  (r.queue ??= {})[branch] = tech;
  if (!r.current[branch]) startNext(ctx, id, branch);
  return null;
}
