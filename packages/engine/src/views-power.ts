// Spec 0.30.0 views (docs/specs/poder/prototipo-0.30.0): the ambitions with their thermometers, the table of where to
// aim, the sphere accord, the championship, a region's government and people, the local-government and trade lenses
// and a trade region. Pure reads.
import type { AmbitionField, AreaRef, ClassId, GameState, PowerAmbition, StateId } from '@mp/shared';
import { CLASS_ESTATE, CLASS_IDS, CLASS_PT, CULTURE_STATUS_PT, ESTATE_PT, FIELD_PT, LOCALGOV_MODE_PT, PRETEXT_PT, formatDatePt } from '@mp/shared';
import { Ctx } from './ctx';
import { flagOf } from './systems/identity';
import { ambitionById, ambitionCost, ambitionTable, ambitionsOf, bandOf, freeCapacity, inReach, rivalAmbitions, rivalryOf, rivalsOf, targetOf } from './systems/ambitions';
import { areaName, tradeRegionName } from './systems/areas';
import { evaluateAccord, type AccordForm } from './systems/accords';
import { continentShare, latestTables, leagueName, leagueScore, nextLeague, proofValid, promotionCut, keepCut, worldShare, standingOf } from './systems/league';
import { aligned, dealCost, efficiency, governingLoyalties, localGovOf, loyaltiesOf, loyaltyColor, loyaltyName, regionEfficiency, regionPopularity, regionStability, visitCost } from './systems/localgov';
import { basketOf, classesOf, cultureStatus } from './systems/classes';
import { ownedIn, popShare, regionPrograms, revenueOf } from './systems/relief';
import { subregionName, subregionOf } from './systems/regions';
import { charterCost, dominantIn, regionForces, tradeIncome, tradeMargin } from './systems/trade';
import { provinceVa } from './systems/gdp';

const r2 = (v: number) => Math.round(v * 100) / 100;
const pct = (v: number) => Math.round(v * 100);
const yearOf = (turn: number) => 1840 + Math.floor(turn / 12);

function card(ctx: Ctx, id: StateId) {
  return { id, name: ctx.stateName(id), flag: flagOf(ctx, id) };
}

// ---------------------------------------------------------------- ambitions
function ambitionRow(ctx: Ctx, a: PowerAmbition, over: Map<string, number>) {
  return {
    id: a.id,
    title: a.title,
    field: a.field,
    fieldName: FIELD_PT[a.field],
    area: a.area,
    areaName: areaName(ctx, a.area),
    variant: a.variant,
    pretext: a.pretext ? PRETEXT_PT[a.pretext] : undefined,
    status: a.status,
    progress: a.progress,
    band: a.status === 'active' ? bandOf(ctx, a) : undefined,
    delta: a.history.length ? r2(a.progress - a.history[a.history.length - 1]) : 0,
    rivals: rivalAmbitions(ctx, a)
      .map((r) => ({ ...card(ctx, r.owner), progress: r.progress, achieved: r.progress >= 1 }))
      .sort((x, y) => y.progress - x.progress),
    mult: over.get(a.id),
    free: a.freeUntil !== undefined && a.freeUntil > ctx.turn,
    reach: inReach(ctx, a.owner, a.area),
    since: yearOf(a.since),
    ended: a.ended !== undefined ? yearOf(a.ended) : undefined,
    historical: !!a.historical,
    text: a.text,
  };
}

/** AMB views: the player's ambitions, capacity, rivalries and the table (Ambição sheet) */
export function ambitionsView(s: GameState) {
  const ctx = new Ctx(s);
  const me = ctx.player;
  const cost = ambitionCost(ctx, me);
  const over = new Map(cost.lines.map((l) => [l.id, l.mult]));
  const active = ambitionsOf(ctx, me);
  const ended = ambitionsOf(ctx, me, true)
    .filter((a) => a.status !== 'active')
    .slice(-8)
    .reverse();
  const rivals = rivalsOf(ctx, me).map((x) => ({
    ...card(ctx, x),
    intensity: rivalryOf(ctx, me, x),
    fields: [...new Set(active.filter((a) => rivalAmbitions(ctx, a).some((r) => r.owner === x)).map((a) => FIELD_PT[a.field]))],
  }));
  const table = ambitionTable(ctx, me).slice(0, ctx.bal.power.ambition.tableSize);
  return {
    capacity: { free: freeCapacity(ctx, me), active: active.length, over: cost.over, money: cost.money, stability: cost.stability, nextMult: 2 ** cost.over },
    list: active.map((a) => ambitionRow(ctx, a, over)),
    ended: ended.map((a) => ambitionRow(ctx, a, over)),
    rivals,
    table: table.map((r) => ({ field: r.field, fieldName: FIELD_PT[r.field], area: r.area, variant: r.variant, name: r.name, utility: Math.max(0, Math.min(100, r.utility)), reach: r.reach, occupants: r.occupants.map((o) => card(ctx, o)), why: r.why })),
  };
}

const FIELD_LEVERS: Record<AmbitionField, { label: string; kind: 'quick' | 'slow'; screen: string }[]> = {
  territorial: [
    { label: 'Jogada diplomática ou guerra pela área', kind: 'quick', screen: 'diplomacy' },
    { label: 'Exército e reivindicações', kind: 'slow', screen: 'military' },
  ],
  influence: [
    { label: 'Aliança, garantia ou esfera com os países da área', kind: 'quick', screen: 'diplomacy' },
    { label: 'Relações e favores ao longo dos anos', kind: 'slow', screen: 'diplomacy' },
  ],
  commercial: [
    { label: 'Subsidiar linha, prêmio de exportação, empréstimo', kind: 'quick', screen: 'trade' },
    { label: 'Portos, indústria e companhia com carta régia', kind: 'slow', screen: 'trade' },
  ],
  colonial: [
    { label: 'Colonizar ou tomar terras na área', kind: 'quick', screen: 'colonies' },
    { label: 'Frota, medicina tropical, estações de carvão', kind: 'slow', screen: 'military' },
  ],
  naval: [
    { label: 'Prioridade da Marinha no orçamento', kind: 'quick', screen: 'military' },
    { label: 'Leis navais, bases e tecnologia naval', kind: 'slow', screen: 'research' },
  ],
  ascent: [
    { label: 'Estabilidade e comércio (as notas mais baratas de subir)', kind: 'quick', screen: 'economy' },
    { label: 'Economia e força militar', kind: 'slow', screen: 'economy' },
  ],
};

/** AMB-4/AMB-11: one ambition in detail — the thermometer, why it moved, the levers, the price of failure */
export function ambitionDetailView(s: GameState, aid: string) {
  const ctx = new Ctx(s);
  const a = ambitionById(ctx, aid);
  if (!a) return null;
  const k = ctx.bal.power.ambition;
  const cost = ambitionCost(ctx, a.owner);
  const over = new Map(cost.lines.map((l) => [l.id, l.mult]));
  const mult = 1 + cost.over;
  return {
    ...ambitionRow(ctx, a, over),
    target: targetOf(ctx, a),
    history: a.history.map((v, i) => ({ year: ctx.date.year - a.history.length + i, value: v })),
    lostYears: a.lostYears,
    lostLimit: k.lostYears,
    okYears: a.okYears,
    levers: FIELD_LEVERS[a.field],
    failure: { stability: k.failStability * mult, league: k.failLeague * mult, prestige: k.failPrestige * mult, blockYears: k.failBlockYears, stretched: cost.over > 0 },
    abandonPrestige: k.abandonPrestige,
    accordWith: rivalAmbitions(ctx, a).map((r) => ({ ...card(ctx, r.owner), ambition: r.id, title: r.title, progress: r.progress })),
  };
}

/** AMB-13: the accord screen — what each side can give, and the other side's answer today */
export function accordPreview(s: GameState, target: StateId, form: AccordForm, mine?: string, theirs?: string, pay?: number) {
  const ctx = new Ctx(s);
  const me = ctx.player;
  const ev = evaluateAccord(ctx, { from: me, to: target, form, mine, theirs, pay });
  const myOptions = ambitionsOf(ctx, me)
    .filter((a) => rivalAmbitions(ctx, a).some((r) => r.owner === target))
    .map((a) => ({ id: a.id, title: a.title, progress: a.progress }));
  const theirOptions = ambitionsOf(ctx, target)
    .filter((a) => rivalAmbitions(ctx, a).some((r) => r.owner === me))
    .map((a) => ({ id: a.id, title: a.title, progress: a.progress }));
  return { target: card(ctx, target), form, ok: ev.ok, reason: ev.reason, S: ev.S, T: ev.T, parts: ev.parts, missing: Math.max(0, ev.T - ev.S), myOptions, theirOptions, relation: Math.round(ctx.relation(me, target)), intensity: rivalryOf(ctx, me, target), accordRelation: ctx.bal.power.ambition.accordRelation, blockYears: ctx.bal.power.ambition.accordBlockYears };
}

// ---------------------------------------------------------------- leagues
const CONT_PT: Record<string, string> = { europe: 'Europa', asia: 'Ásia', africa: 'África', north_america: 'América do Norte', south_america: 'América do Sul', oceania: 'Oceania' };
/** LIG-7: the championship tables, with the player's position */
export function leagueView(s: GameState) {
  const ctx = new Ctx(s);
  const me = ctx.player;
  const tables = latestTables(ctx).map((t) => ({
    kind: t.kind,
    continent: t.continent,
    name: t.kind === 'world' ? 'Mundial' : CONT_PT[t.continent ?? ''] ?? t.continent,
    up: t.up,
    keep: t.keep,
    rows: t.rows.map((r, i) => ({ ...r, ...card(ctx, r.id), pos: i + 1, me: r.id === me, member: ctx.s.states[r.id]?.tier === (t.kind === 'world' ? 'great_power' : 'secondary') })),
  }));
  const st = ctx.s.states[me];
  const sc = leagueScore(ctx, me);
  const dims = sc.dims;
  const weakest = (Object.keys(dims) as (keyof typeof dims)[]).sort((a, b) => dims[a] - dims[b])[0];
  const share = st?.tier === 'great_power' || st?.tier === 'secondary' ? (st.tier === 'great_power' ? worldShare(ctx, me) : continentShare(ctx, me)) : continentShare(ctx, me);
  return {
    year: ctx.s.power.leagues.at(-1)?.year ?? ctx.date.year,
    tables,
    me: {
      league: leagueName(ctx, me),
      tier: st?.tier,
      score: sc.score,
      share,
      keep: st?.tier === 'minor' ? undefined : keepCut(ctx, me),
      up: st?.tier === 'great_power' ? undefined : promotionCut(ctx, me),
      below: standingOf(ctx, me).below,
      weakest,
      proof: proofValid(ctx, me) ? standingOf(ctx, me).proof : undefined,
    },
  };
}

const DIM_PT: Record<string, string> = { economy: 'Economia', trade: 'Comércio', military: 'Força militar', influence: 'Influência', ambitions: 'Ambições cumpridas', stability: 'Estabilidade' };
/** LIG-2/LIG-4: one country in the championship */
export function leagueCountryView(s: GameState, id: StateId) {
  const ctx = new Ctx(s);
  const st = ctx.s.states[id];
  if (!st) return null;
  const sc = leagueScore(ctx, id);
  const S = standingOf(ctx, id);
  const b = ctx.bal.power.league;
  return {
    ...card(ctx, id),
    league: leagueName(ctx, id),
    tier: st.tier,
    score: sc.score,
    penalty: sc.penalty,
    worldShare: worldShare(ctx, id),
    continentShare: continentShare(ctx, id),
    up: st.tier === 'great_power' ? undefined : promotionCut(ctx, id),
    keep: st.tier === 'minor' ? undefined : keepCut(ctx, id),
    next: st.tier === 'great_power' ? undefined : nextLeague(ctx, id),
    dims: (Object.keys(sc.dims) as (keyof typeof sc.dims)[]).map((k) => ({ key: k, name: DIM_PT[k], value: sc.dims[k] })),
    proof: {
      valid: proofValid(ctx, id),
      kind: S.proof?.kind,
      year: S.proof?.year,
      with: S.proof?.with ? ctx.stateName(S.proof.with) : undefined,
      domainYears: S.domainYears,
      domainNeed: b.domainYears,
      years: b.proofYears,
    },
    below: S.below,
  };
}

// ---------------------------------------------------------------- a region (Administração + Província)
/** PRV/ADM: a region of a state — its local government, stability and causes, metrics, classes, baskets, levers */
export function regionView(s: GameState, region: string, owner?: StateId) {
  const ctx = new Ctx(s);
  const pids = ctx.provinceIds().filter((p) => subregionOf(ctx, p) === region);
  const own = owner ?? (pids.length ? s.provinces[pids[0]].owner : ctx.player);
  const mine = ownedIn(ctx, own, region);
  if (!mine.length) return null;
  const lg = localGovOf(ctx, own, region);
  const b = ctx.bal.power;
  let pop = 0;
  let unrest = 0;
  let infra = 0;
  let poverty = 0;
  let literacy = 0;
  let qol = 0;
  let production = 0;
  const cls: Record<string, number> = {};
  const grid: Record<string, { basic: number; daily: number; luxury: number; w: number }> = {};
  let force = 0;
  let voice = 0;
  for (const pid of mine) {
    const p = s.provinces[pid];
    const w = p.population;
    pop += w;
    unrest += p.unrest * w;
    infra += p.infrastructure * w;
    poverty += (p.poverty ?? 0) * w;
    literacy += p.literacy * w;
    const bk = basketOf(ctx, pid);
    qol += bk.qualityOfLife * w;
    force += bk.force * w;
    voice += bk.voice * w;
    const v = provinceVa(ctx, pid);
    production += v.base.total * v.drag;
    const c = classesOf(ctx, pid);
    for (const k of CLASS_IDS) {
      cls[k] = (cls[k] ?? 0) + c[k] * w;
      const g = (grid[k] ??= { basic: 0, daily: 0, luxury: 0, w: 0 });
      g.basic += (bk.grid[k].basic ?? -1) * w;
      g.daily += (bk.grid[k].daily ?? -1) * w;
      g.luxury += (bk.grid[k].luxury ?? -1) * w;
      g.w += w;
    }
  }
  const avg = (x: number) => (pop > 0 ? x / pop : 0);
  const classes = CLASS_IDS.map((k) => ({ id: k, name: CLASS_PT[k], estate: CLASS_ESTATE[k], share: r2(avg(cls[k] ?? 0)), basket: { basic: grid[k].basic < 0 ? undefined : r2(grid[k].basic / grid[k].w), daily: grid[k].daily < 0 ? undefined : r2(grid[k].daily / grid[k].w), luxury: grid[k].luxury < 0 ? undefined : r2(grid[k].luxury / grid[k].w) } })).filter((c) => c.share > 0.004);
  const estates = (['elite', 'middle', 'lower'] as const).map((e) => ({ id: e, name: ESTATE_PT[e], share: r2(classes.filter((c) => c.estate === e).reduce((t, c) => t + c.share, 0)) }));
  const stab = regionStability(ctx, own, region);
  const L = b.localgov;
  const avgUnrest = avg(unrest);
  const causes = [
    { label: 'Agitação', value: Math.round(-L.regionUnrest * avgUnrest) },
    { label: 'Relação com a população', value: lg ? Math.round(lg.relPop * L.regionRelPop) : 0 },
    { label: lg && aligned(ctx, lg) ? 'Alinhada ao governo' : 'Desalinhada do governo', value: lg ? (aligned(ctx, lg) ? L.regionAligned : -L.regionAligned) : 0 },
    { label: 'Insatisfação das classes (força)', value: -Math.round(L.forceUnrest * avg(force) * L.regionUnrest / 2) },
  ].filter((c) => c.value !== 0);
  const cultures = new Map<string, number>();
  for (const pid of mine) for (const [c, sh] of Object.entries(s.provinces[pid].cultures)) cultures.set(c, (cultures.get(c) ?? 0) + sh * s.provinces[pid].population);
  const prog = regionPrograms(ctx, own, region);
  const rev = revenueOf(ctx, own);
  const sh = popShare(ctx, own, region);
  const pop0 = regionPopularity(ctx, own, region);
  const isMine = own === ctx.player;
  return {
    region,
    name: subregionName(ctx, region),
    owner: card(ctx, own),
    mine: isMine,
    provinces: mine.length,
    population: Math.round(pop),
    localGov: lg
      ? {
          loyalty: lg.loyalty,
          loyaltyName: loyaltyName(ctx, own, lg.loyalty),
          color: loyaltyColor(ctx, own, lg.loyalty),
          mode: lg.mode,
          modeName: LOCALGOV_MODE_PT[lg.mode],
          relCenter: Math.round(lg.relCenter),
          relPop: Math.round(lg.relPop),
          aligned: aligned(ctx, lg),
          efficiency: regionEfficiency(ctx, own, region),
          next: lg.next < Number.MAX_SAFE_INTEGER / 2 ? yearOf(lg.next) : undefined,
          popular: Object.entries(pop0)
            .sort((x, y) => y[1] - x[1])
            .slice(0, 3)
            .map(([k, v]) => ({ id: k, name: loyaltyName(ctx, own, k), color: loyaltyColor(ctx, own, k), share: v })),
        }
      : undefined,
    stability: stab,
    causes,
    metrics: { infrastructure: r2(avg(infra)), production: Math.round(production), poverty: Math.round(avg(poverty)), literacy: pct(avg(literacy)), qualityOfLife: Math.round(avg(qol)) },
    estates,
    classes,
    cultures: [...cultures.entries()]
      .sort((x, y) => y[1] - x[1])
      .slice(0, 4)
      .map(([c, w]) => ({ id: c, name: ctx.content.cultures.find((x) => x.id === c)?.name ?? c, share: r2(w / Math.max(1, pop)), status: CULTURE_STATUS_PT[cultureStatus(ctx, own, c)] })),
    force: r2(avg(force)),
    voice: r2(avg(voice)),
    programs: {
      works: prog?.works !== undefined,
      worksMonths: prog?.works !== undefined ? ctx.turn - prog.works : 0,
      relief: prog?.relief !== undefined,
      concession: prog?.concession !== undefined,
      siege: prog?.siegeUntil !== undefined && prog.siegeUntil > ctx.turn,
      deal: prog?.dealUntil !== undefined && prog.dealUntil > ctx.turn,
      visitWait: prog?.lastVisit !== undefined ? Math.max(0, 12 * L.visitEveryYears - (ctx.turn - prog.lastVisit)) : 0,
    },
    costs: isMine
      ? {
          works: r2(rev * sh * b.relief.worksCost),
          relief: r2(rev * sh * b.relief.reliefCost),
          deal: dealCost(ctx, own, region),
          visit: visitCost(ctx, own, region),
        }
      : undefined,
    loyalties: isMine ? loyaltiesOf(ctx, own).map((l) => ({ id: l, name: loyaltyName(ctx, own, l), governing: governingLoyalties(ctx, own).has(l) })) : [],
    fx: b.localgov,
    relief: b.relief,
    army: s.states[own]?.army.size ?? 0,
  };
}

/** ADM: the local-government lens — each province by the loyalty of its region's government, and whether aligned */
export function localGovLens(s: GameState) {
  const ctx = new Ctx(s);
  const out: Record<string, [string, number]> = {};
  const legend = new Map<string, { name: string; color: string }>();
  for (const pid of ctx.provinceIds()) {
    const p = s.provinces[pid];
    if (!ctx.exists(p.owner)) continue;
    const lg = localGovOf(ctx, p.owner, subregionOf(ctx, pid));
    if (!lg) continue;
    const color = loyaltyColor(ctx, p.owner, lg.loyalty);
    out[pid] = [color, aligned(ctx, lg) ? 1 : 0];
    if (p.owner === ctx.player) legend.set(lg.loyalty, { name: loyaltyName(ctx, p.owner, lg.loyalty), color });
  }
  return { provinces: out, legend: [...legend.values()] };
}

// ---------------------------------------------------------------- trade
/** COM: the trade lens — each region's dominant trader and the player's share, and the provinces of each region */
export function tradeLens(s: GameState) {
  const ctx = new Ctx(s);
  const me = ctx.player;
  const T = s.power.trade;
  const regions = ctx.content.tradeRegions.map((r) => {
    const sh = T.shares[r.id] ?? {};
    const top = Object.entries(sh).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    const dom = dominantIn(ctx, r.id);
    return { id: r.id, name: r.name, dominant: dom ? card(ctx, dom) : undefined, top: top[0] ? { ...card(ctx, top[0][0]), share: top[0][1] } : undefined, second: top[1] ? { ...card(ctx, top[1][0]), share: top[1][1] } : undefined, mine: sh[me] ?? 0, volume: T.volume[r.id] ?? 0, color: dom ? s.states[dom]?.color : undefined };
  });
  return { regions, regionOf: T.regionOf };
}

/** COM: one trade region — volume, shares, the player's force by part, levers and their cost */
export function tradeRegionView(s: GameState, region: string) {
  const ctx = new Ctx(s);
  const me = ctx.player;
  const T = s.power.trade;
  const sh = T.shares[region];
  if (!sh) return null;
  const forces = regionForces(ctx, region);
  const mine = forces.get(me);
  const rev = revenueOf(ctx, me);
  const b = ctx.bal.power.trade;
  const dom = dominantIn(ctx, region);
  const levers = T.levers.filter((l) => l.by === me && (l.region === region || l.kind === 'loan'));
  return {
    id: region,
    name: tradeRegionName(ctx, region),
    volume: T.volume[region] ?? 0,
    margin: r2(tradeMargin(ctx) * 100),
    shares: Object.entries(sh)
      .sort((a, c) => c[1] - a[1] || (a[0] < c[0] ? -1 : 1))
      .slice(0, 8)
      .map(([id, v]) => ({ ...card(ctx, id), share: v, me: id === me, color: s.states[id]?.color })),
    dominant: dom ? card(ctx, dom) : undefined,
    mine: { share: sh[me] ?? 0, income: r2((sh[me] ?? 0) * (T.volume[region] ?? 0) * tradeMargin(ctx)), parts: mine ?? null, total: tradeIncome(ctx, me) },
    rivalry: dom && dom !== me ? rivalryOf(ctx, me, dom) : 0,
    levers: {
      subsidy: { on: levers.some((l) => l.kind === 'subsidy'), cost: r2(rev * b.subsidyCost), force: b.subsidy },
      bounty: { on: levers.some((l) => l.kind === 'bounty'), cost: r2(rev * b.bountyCost), force: b.bounty, retaliation: pct(b.bountyRetaliation) },
      charter: { on: levers.some((l) => l.kind === 'charter'), cost: charterCost(ctx, me), from: b.charterStart, max: b.charterMax, years: b.charterYears, fail: pct(b.charterFail) },
      loans: levers.filter((l) => l.kind === 'loan').map((l) => ({ to: l.to ? card(ctx, l.to) : undefined, amount: l.amount, rate: l.rate })),
    },
    owners: Object.keys(sh).filter((id) => ctx.provincesOf(id).some((p) => T.regionOf[p] === region) && id !== me).map((id) => card(ctx, id)),
    tariffWars: T.tariffWars.filter((w) => w.a === me || w.b === me).map((w) => card(ctx, w.a === me ? w.b : w.a)),
    since: formatDatePt(ctx.date),
  };
}

/** the region of a province, for the province panel's link */
export function regionOfProvince(s: GameState, pid: string): string {
  return subregionOf(new Ctx(s), pid);
}

export type { AreaRef, ClassId };
void efficiency;
