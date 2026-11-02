// One headless simulation 1840→until with no player (observer) or a heuristic player.
import { createInitialState, stepInPlace, hashState, setBalanceOverride, Ctx, homeArea, regionOf, knownTechs, gdpMoney, nationCores, nationDef, canFormNation, containList } from '@mp/engine';
import type { GameState, Settings, StateId } from '@mp/shared';
import { heuristicPlayerActions, type HeuristicSpec } from './heuristic-player';
import { injectSyntheticWorld } from './synthetic-world';

export interface RunOptions {
  /** balance override for calibration sweeps (merged over packages/content/balance.json) */
  balance?: unknown;
  seed: string;
  until: number;
  settings?: Partial<Settings>;
  player?: HeuristicSpec;
  /** 'synthetic': add the synthetic world outside Europe (load test, docs/11 § 4.1) */
  world?: 'synthetic';
}

/** the 1840 great powers whose doctrine and steam dates are checked (W4) */
export const TECH_GPS = ['GBR', 'FRA', 'PRU', 'AUS', 'RUS'];
/** historical years (±5 accepted): Minié 1851, breech-loaders 1866, smokeless/magazine 1886, ocean steam 1855 */
export const TECH_TARGETS: Record<string, number> = { rifled: 1851, breech: 1866, modern: 1886, steam: 1855 };

export interface DecadeSnapshot {
  year: number;
  largest: { id: StateId; share: number };
  states: number;
}

export interface RunResult {
  seed: string;
  wars: number;
  warDurations: number[];
  revolutions: number;
  revolutionWaves: number;
  unifications: number;
  dissolutions: number;
  regimeChanges: number;
  congresses: number;
  congressesSucceeded: number;
  bankruptcies: number;
  changedOwnerShare: number;
  identicalMap: boolean;
  maxShare: number;
  maxShareState: string;
  decades: DecadeSnapshot[];
  msPerTurnAvg: number;
  msPerTurnMax: number;
  msPerYearMax: number;
  finalHash: string;
  formedNations: string[];
  topPrestige: string[];
  ambitionProgress?: number;
  ambitionAchieved?: boolean;
  ambitionAchievedYear?: number;
  chronicleSample: string[];
  /** docs/11 § 12: plays and spheres */
  plays: number;
  playsPeaceful: number;
  attacksOnProtected: number;
  attacksOnFree: number;
  monthsProtected: number;
  monthsFree: number;
  outOfInterestConquests: number;
  sphereMembers: number;
  /** docs/11 § 13 (W4): year each 1840 great power adopted rifled/breech/modern doctrine and ocean steam */
  techDates: Record<string, Record<string, number>>;
  /** congresses called to mediate a war, and wars they ended */
  mediations: number;
  congressPeace: number;
  /** internal politics (docs/03 § 3.7) */
  partiesFounded: number;
  /** spec 0.11.0: laws moved (any road) and bills opened / made law */
  lawChanges: number;
  billsOpened: number;
  billsPassed: number;
  partiesDissolved: number;
  coups: number;
  /** wars between sovereign states that started in Europe (the old continent's peace under the concert) */
  europeWars: number;
  /** W-A7: share of equatorial Africa held by powers from outside Africa, in 1870 and 1900 */
  equatorialColonized: { y1870: number; y1900: number };
  /** W-A6: non-European states at the great powers' technology level in 1900 (and those of them still closed) */
  techParity: { states: StateId[]; closed: StateId[] };
  /** W-A5: non-European states holding > 25% of their region without a great power protecting or rivalling them */
  unchecked: StateId[];
  /** spec 0.9.0 § 7.1: population (millions) at the end, by area (of the 1840 owner; * natives) and by 1840 state, and the
   *  cumulative emigration from Europe to the Americas and Oceania */
  population: { world: number; areas: Record<string, number>; states: Record<string, number>; europeToNewWorld: number };
  /** spec 0.10.0 § 9.2: the gate measures (alliances in 1880 and 1914, world prestige and income in 1914, blocs, states
   *  deep in debt for more than 5 years, colonies and spheres) */
  gate: { alliances1880: number; alliances1914: number; prestigeWorld: number; incomeWorld: number; blocs: number; longDebt: number; colonies: number; spheres1880: number };
  /** spec 0.10.0 § 9.3 (gates B and C): GDP and GDP per head against Britain's in 1870 and 1913, the overtakes, coal
   *  and rubber prices in 1880 and 1910, trade against GDP of the European great powers in 1880, the Power top 8 */
  econ?: {
    gdp: Record<string, Record<string, number>>;
    perHead: Record<string, Record<string, number>>;
    overtake: { gerOverGbr?: number; usaFirst?: number };
    prices: Record<string, Record<string, number>>;
    trade1880: number;
    powerTop8: string[];
    /** spec 0.10.0 § 9.5: the report's charts — every 10 years (and 1913) */
    series?: { year: number; gdp: Record<string, number>; pop: Record<string, number>; prices: Record<string, number>; crises: number; wars: number }[];
  };
  /** the plausibility gates (W-P, docs/09 § 5.1), sampled each January */
  plausibility: Plausibility;
}

export interface Plausibility {
  /** first year Germany / Italy was formed, held (one state ≥ UNIFIED_SHARE of the cores) or formable, and how */
  unification: Record<string, { year: number; by: StateId; how: 'formed' | 'dominant' | 'formable' } | undefined>;
  /** great powers alive each January from 1841 */
  greatPowers: number[];
  /** the 1840 great powers, and those of them gone by the end (annexed or destroyed; a rename is not an end) */
  gp1840: StateId[];
  gpDestroyed: StateId[];
  /** share of the provinces whose owner at the end is not the 1840 owner (renames followed back) */
  netChangedOwner: number;
}

/** the arcs W-P1 and W-P2 follow: the nation measured, and the nations whose formation counts */
export const UNIFICATIONS: Record<string, string[]> = { germany: ['germany', 'greater_germany'], italy: ['italy'] };
/** [AJUSTÁVEL] one state holding this share of the nation's cores counts as unified (the formation threshold, 60%) */
export const UNIFIED_SHARE = 0.6;

function unificationOf(ctx: Ctx, nation: string): Plausibility['unification'][string] {
  const forms = UNIFICATIONS[nation];
  for (const id of ctx.liveStates()) if (forms.includes(ctx.s.states[id].formedNation ?? '')) return { year: ctx.date.year, by: id, how: 'formed' };
  const cores = nationCores(ctx, nation);
  const held: Record<string, number> = {};
  for (const p of cores) held[ctx.s.provinces[p].owner] = (held[ctx.s.provinces[p].owner] ?? 0) + 1;
  for (const [id, n] of Object.entries(held).sort()) if (n / Math.max(1, cores.length) >= UNIFIED_SHARE) return { year: ctx.date.year, by: id, how: 'dominant' };
  for (const n of forms) {
    const def = nationDef(ctx, n);
    if (!def) continue;
    for (const id of ctx.liveStates()) {
      const X = ctx.s.states[id];
      if (X.tier === 'insurgent' || X.flags.rebel || !(def.formableBy.includes(id) || def.cultures.includes(X.primaryCulture))) continue;
      if (canFormNation(ctx, id, n).ok) return { year: ctx.date.year, by: id, how: 'formable' };
    }
  }
  return undefined;
}

/** the state an id became (renames followed forward), and the 1840 state an id came from (followed back) */
function successor(s: GameState, id: StateId): StateId {
  for (let i = 0; i < 20 && typeof s.states[id]?.flags.renamed_to === 'string'; i++) id = s.states[id].flags.renamed_to as StateId;
  return id;
}
function origin(s: GameState, id: StateId): StateId {
  for (let i = 0; i < 20 && typeof s.states[id]?.flags.renamed_from === 'string'; i++) id = s.states[id].flags.renamed_from as StateId;
  return id;
}

/** spec 0.9.0 § 7.1: the 1840 states the targets name */
const POP_STATES = ['CHN', 'FRA', 'USA', 'BRA', 'ARG', 'GBR', 'PRU', 'AUS', 'RUS', 'ESP', 'OTT', 'EIC', 'JAP'];
function populationMetrics(s: GameState, owner1840: Record<string, StateId>): RunResult['population'] {
  const ctx = new Ctx(s);
  const m = (k: number) => Math.round(k / 100) / 10;
  const areas: Record<string, number> = {};
  const states: Record<string, number> = {};
  let world = 0;
  for (const [pid, p] of Object.entries(s.provinces)) {
    const o = owner1840[pid];
    const k = homeArea(ctx, o) + (s.states[o]?.flags.native !== undefined ? '*' : '');
    areas[k] = (areas[k] ?? 0) + p.population;
    if (POP_STATES.includes(o)) states[o] = (states[o] ?? 0) + p.population;
    world += p.population;
  }
  const newWorld = new Set(Object.keys(s.states).filter((id) => ['americas', 'oceania'].includes(homeArea(ctx, id))));
  let flow = 0;
  for (const st of Object.values(s.states)) if (homeArea(ctx, st.id) === 'europe') for (const r of st.demography ?? []) for (const [x, v] of r.dest) if (newWorld.has(x)) flow += v;
  for (const k of Object.keys(areas)) areas[k] = m(areas[k]);
  for (const k of Object.keys(states)) states[k] = m(states[k]);
  return { world: m(world), areas, states, europeToNewWorld: m(flow) };
}

/** share of the provinces in equatorial regions held by states from outside Africa */
function equatorialShare(s: GameState): number {
  const ctx = new Ctx(s);
  const eq = new Set(ctx.content.regions.filter((r) => r.equatorial).map((r) => r.id));
  // Africa's own states (Egypt and the Maghreb included) do not count as colonizers
  const africa = new Set(ctx.content.regions.filter((r) => r.area === 'africa' || r.id === 'egypt' || r.id === 'maghreb').map((r) => r.id));
  let all = 0;
  let col = 0;
  for (const pid in s.provinces) {
    if (!eq.has(regionOf(ctx, pid))) continue;
    all++;
    const o = s.provinces[pid].owner;
    if (s.states[o] && s.states[o].flags.native === undefined && !africa.has(regionOf(ctx, s.states[o].capital))) col++;
  }
  return all ? Math.round((col / all) * 1000) / 1000 : 0;
}

function techParity(s: GameState): { states: StateId[]; closed: StateId[] } {
  const ctx = new Ctx(s);
  const gps = ctx.liveStates().filter((x) => s.states[x].tier === 'great_power' && homeArea(ctx, x) === 'europe');
  if (!gps.length) return { states: [], closed: [] };
  // the era of the great powers: the median European great power's count
  const counts = gps.map((g) => knownTechs(ctx, g).size).sort((a, b) => a - b);
  const floor = counts[Math.floor(counts.length / 2)];
  const states = ctx.liveStates().filter((x) => {
    const X = s.states[x];
    return homeArea(ctx, x) !== 'europe' && X.tier !== 'insurgent' && !X.flags.rebel && X.research && knownTechs(ctx, x).size >= floor;
  });
  return { states, closed: states.filter((x) => s.states[x].flags.isolated !== undefined) };
}

type Holdings = Map<StateId, Map<string, number>>;
function holdings(s: GameState): Holdings {
  const ctx = new Ctx(s);
  const out: Holdings = new Map();
  for (const pid in s.provinces) {
    const o = s.provinces[pid].owner;
    if (!out.has(o)) out.set(o, new Map());
    const m = out.get(o)!;
    const r = regionOf(ctx, pid);
    m.set(r, (m.get(r) ?? 0) + 1);
  }
  return out;
}

/** W-A5: a state that swallowed a region (> 25% of it, at least 10 points more than in 1840) unchecked by a great power */
function unchecked(s: GameState, start: Holdings): StateId[] {
  const ctx = new Ctx(s);
  const size = new Map<string, number>();
  for (const pid in s.provinces) size.set(regionOf(ctx, pid), (size.get(regionOf(ctx, pid)) ?? 0) + 1);
  const gps = ctx.liveStates().filter((x) => s.states[x].tier === 'great_power');
  const out: StateId[] = [];
  for (const id of ctx.liveStates()) {
    const X = s.states[id];
    if (homeArea(ctx, id) === 'europe' || X.tier === 'insurgent' || X.tier === 'great_power') continue;
    const held = new Map<string, number>();
    for (const pid of ctx.provincesOf(id)) held.set(regionOf(ctx, pid), (held.get(regionOf(ctx, pid)) ?? 0) + 1);
    const big = [...held].some(([r, n]) => n / (size.get(r) ?? 1) > 0.25 && (n - (start.get(id)?.get(r) ?? 0)) / (size.get(r) ?? 1) >= 0.1);
    if (!big) continue;
    const checked = (X.sphereOf && gps.includes(X.sphereOf)) || (X.overlord && gps.includes(X.overlord)) ||
      gps.some((g) => containList(ctx, g).includes(id) || (s.diplomacy.rivalries[g] ?? []).includes(id) || (s.diplomacy.rivalries[id] ?? []).includes(g));
    if (!checked) out.push(id);
  }
  return out;
}

function largest(s: GameState): { id: StateId; share: number } {
  const counts: Record<string, number> = {};
  const total = Object.keys(s.provinces).length;
  for (const p of Object.values(s.provinces)) counts[p.owner] = (counts[p.owner] ?? 0) + 1;
  let best = { id: '', share: 0 };
  for (const [id, n] of Object.entries(counts)) if (n / total > best.share) best = { id, share: n / total };
  return best;
}

export function simulate(opts: RunOptions): RunResult {
  if (opts.balance) setBalanceOverride(opts.balance);
  if (opts.world === 'synthetic') injectSyntheticWorld();
  const playerState = opts.player?.state ?? 'LUX';
  const s = createInitialState({ seed: opts.seed, playerState, settings: { ...opts.settings, models: { director: 'off', audience: 'off', routine: 'off' } }, observer: !opts.player });
  const startHoldings = holdings(s);
  const owner1840: Record<string, StateId> = Object.fromEntries(Object.entries(s.provinces).map(([pid, p]) => [pid, p.owner]));
  const plaus: Plausibility = { unification: {}, greatPowers: [], gp1840: Object.values(s.states).filter((x) => !x.dead && x.tier === 'great_power').map((x) => x.id).sort(), gpDestroyed: [], netChangedOwner: 0 };
  const initialOwners = Object.fromEntries(Object.values(s.provinces).map((p) => [p.id, p.owner]));
  const decades: DecadeSnapshot[] = [];
  const warStart: Record<string, number> = {};
  const durations: number[] = [];
  let totalMs = 0;
  let turns = 0;
  let maxTurn = 0;
  let yearMs = 0;
  let maxYear = 0;
  let maxShare = 0;
  let maxShareState = '';
  let ambitionAchievedYear: number | undefined;
  if (opts.player) heuristicPlayerActions(s, opts.player, true);
  const techDates: Record<string, Record<string, number>> = {};
  const equatorial = { y1870: 0, y1900: 0 };
  let europeWars = 0;
  let parity: { states: StateId[]; closed: StateId[] } = { states: [], closed: [] };
  const initialSteam = new Set(TECH_GPS.filter((g) => s.states[g]?.navy.steam));
  const gate = { alliances1880: 0, alliances1914: 0, prestigeWorld: 0, incomeWorld: 0, blocs: 0, longDebt: 0, colonies: 0, spheres1880: 0 };
  const debtMonths: Record<string, number> = {};
  const longDebt = new Set<string>();
  const alliances = () => s.diplomacy.treaties.filter((t) => t.type === 'alliance').length;
  // § 9.3: the Maddison groups (Germany: the German empire, or Prussia and the north; Italy: Italy, or Sardinia)
  const GROUPS: Record<string, string[]> = { GBR: ['GBR'], USA: ['USA'], FRA: ['FRA'], GER: ['DEU', 'NGC', 'PRU'], RUS: ['RUS'], ITA: ['ITA', 'SAR'], JAP: ['JAP'], CHN: ['CHN'] };
  const econ: NonNullable<RunResult['econ']> = { gdp: {}, perHead: {}, overtake: {}, prices: {}, trade1880: 0, powerTop8: [], series: [] };
  const seriesMark = { plays: 0, wars: 0 };
  const groupGdp = (ctx: Ctx, g: string) => {
    const ids = GROUPS[g].filter((x) => ctx.exists(x));
    const pick = g === 'GER' || g === 'ITA' ? ids.slice(0, ids.includes('DEU') || ids.includes('ITA') ? 1 : ids.length) : ids;
    let gdp = 0;
    let pop = 0;
    for (const x of pick) {
      gdp += gdpMoney(ctx, x);
      pop += ctx.population(x);
    }
    return { gdp, pop };
  };
  const econYear = (label: string) => {
    const ctx = new Ctx(s);
    const uk = groupGdp(ctx, 'GBR');
    const gd: Record<string, number> = {};
    const ph: Record<string, number> = {};
    for (const g of Object.keys(GROUPS)) {
      const v = groupGdp(ctx, g);
      gd[g] = Math.round((v.gdp / Math.max(1e-9, uk.gdp)) * 100) / 100;
      ph[g] = Math.round((v.gdp / Math.max(1, v.pop) / Math.max(1e-9, uk.gdp / Math.max(1, uk.pop))) * 100) / 100;
    }
    econ.gdp[label] = gd;
    econ.perHead[label] = ph;
  };
  while (s.meta.date.year < opts.until || (s.meta.date.year === opts.until && s.meta.date.month < 12)) {
    const actions = opts.player ? heuristicPlayerActions(s, opts.player, false) : [];
    const t0 = performance.now();
    stepInPlace(s, actions);
    const dt = performance.now() - t0;
    totalMs += dt;
    turns++;
    yearMs += dt;
    maxTurn = Math.max(maxTurn, dt);
    for (const g of TECH_GPS) {
      const st = s.states[g];
      if (!st || st.dead) continue;
      const d = (techDates[g] ??= {});
      if (st.army.doctrine !== 'linear' && d[st.army.doctrine] === undefined) d[st.army.doctrine] = s.meta.date.year;
      if (st.navy.steam && d.steam === undefined && !initialSteam.has(g)) d.steam = s.meta.date.year;
    }
    for (const id of Object.keys(s.wars)) if (warStart[id] === undefined) {
      warStart[id] = s.meta.turn;
      const w = s.wars[id];
      const L = s.states[w.leaders[1]];
      if (!w.civil && L && L.tier !== 'insurgent' && L.flags.native === undefined && !L.flags.rebel && homeArea(new Ctx(s), w.leaders[1]) === 'europe') europeWars++;
    }
    for (const id of Object.keys(warStart)) if (!s.wars[id]) {
      durations.push(s.meta.turn - warStart[id]);
      delete warStart[id];
    }
    for (const st of Object.values(s.states)) {
      if (st.dead) continue;
      debtMonths[st.id] = st.debt > 10 * Math.max(1, st.income) ? (debtMonths[st.id] ?? 0) + 1 : 0;
      if (debtMonths[st.id] > 60) longDebt.add(st.id);
    }
    if (s.meta.date.month === 1) {
      const y = s.meta.date.year;
      if (y % 10 === 0 || y === 1913) {
        const ctx = new Ctx(s);
        const gdp: Record<string, number> = {};
        const pop: Record<string, number> = {};
        for (const g of Object.keys(GROUPS)) {
          const v = groupGdp(ctx, g);
          gdp[g] = Math.round(v.gdp * 10) / 10;
          pop[g] = Math.round(v.pop);
        }
        const prices = Object.fromEntries(Object.entries(s.markets?.prices ?? {}).map(([k, v]) => [k, Math.round(Number(v) * 1000) / 1000]));
        econ.series!.push({ year: y, gdp, pop, prices, crises: (s.stats.plays ?? 0) - seriesMark.plays, wars: s.stats.wars - seriesMark.wars });
        seriesMark.plays = s.stats.plays ?? 0;
        seriesMark.wars = s.stats.wars;
      }
      if (y === 1870) econYear('1870');
      if (y === 1913) econYear('1913');
      if (y === 1880 || y === 1910) {
        const p = s.markets?.prices ?? {};
        econ.prices[String(y)] = { coal: Number(p.coal ?? 1), rubber: Number(p.rubber ?? 1), cotton: Number(p.cotton ?? 1), grain: Number(p.grain ?? 1) };
      }
      if (y === 1880) {
        const ctx = new Ctx(s);
        const eu = ['GBR', 'FRA', 'PRU', 'DEU', 'AUS', 'RUS'].filter((x) => ctx.exists(x));
        const shares = eu.map((x) => {
          const st = s.states[x];
          const tr = st.economy?.trade;
          const monthly = (st.economy?.perHead ?? 0) * ctx.population(x);
          return tr && monthly > 0 ? (tr.exports + tr.imports) / monthly : 0;
        });
        econ.trade1880 = Math.round((shares.reduce((t, v) => t + v, 0) / Math.max(1, shares.length)) * 1000) / 1000;
      }
      if (y >= 1850 && (econ.overtake.gerOverGbr === undefined || econ.overtake.usaFirst === undefined)) {
        const ctx = new Ctx(s);
        const all = Object.fromEntries(Object.keys(GROUPS).map((g) => [g, groupGdp(ctx, g).gdp]));
        if (econ.overtake.gerOverGbr === undefined && all.GER > all.GBR) econ.overtake.gerOverGbr = y;
        if (econ.overtake.usaFirst === undefined && Object.entries(all).every(([g, v]) => g === 'USA' || all.USA > v)) econ.overtake.usaFirst = y;
      }
      if (s.meta.date.year === 1880) {
        gate.alliances1880 = alliances();
        gate.spheres1880 = Object.values(s.states).filter((x) => !x.dead && x.sphereOf).length;
      }
      maxYear = Math.max(maxYear, yearMs);
      yearMs = 0;
      const l = largest(s);
      if (l.share > maxShare) {
        maxShare = l.share;
        maxShareState = l.id;
      }
      if (s.meta.date.year === 1870) equatorial.y1870 = equatorialShare(s);
      if (s.meta.date.year === 1901) {
        equatorial.y1900 = equatorialShare(s);
        parity = techParity(s);
      }
      {
        const ctx = new Ctx(s);
        plaus.greatPowers.push(ctx.liveStates().filter((x) => s.states[x].tier === 'great_power').length);
        for (const n of Object.keys(UNIFICATIONS)) if (!plaus.unification[n]) plaus.unification[n] = unificationOf(ctx, n);
      }
      if (s.meta.date.year % 10 === 0) decades.push({ year: s.meta.date.year, largest: l, states: new Set(Object.values(s.provinces).map((p) => p.owner)).size });
    }
    if (opts.player && ambitionAchievedYear === undefined && s.power.ambitions.some((a) => a.owner === s.meta.playerState && a.status === 'achieved')) ambitionAchievedYear = s.meta.date.year;
  }
  const live = Object.values(s.states).filter((x) => !x.dead);
  gate.alliances1914 = alliances();
  econ.powerTop8 = Object.values(s.states)
    .filter((x) => !x.dead && x.ranks?.pos.power !== undefined)
    .sort((a, b) => a.ranks!.pos.power - b.ranks!.pos.power)
    .slice(0, 8)
    .map((x) => x.id);
  gate.prestigeWorld = Math.round(live.reduce((t, x) => t + x.prestige, 0));
  gate.incomeWorld = Math.round(live.reduce((t, x) => t + x.income, 0));
  gate.blocs = ((s.diplomacy as { blocs?: unknown[] }).blocs ?? []).length;
  gate.longDebt = longDebt.size;
  gate.colonies = Object.values(s.exterior?.colonies ?? {}).length + Object.values(s.provinces).filter((p) => s.states[p.owner]?.flags.colonial !== undefined).length;
  const changed = s.stats.provincesChangedOwner.length / Object.keys(s.provinces).length;
  const identical = Object.values(s.provinces).every((p) => initialOwners[p.id] === p.owner);
  const amb = s.power.ambitions.find((a) => a.owner === s.meta.playerState);
  {
    const ctx = new Ctx(s);
    plaus.gpDestroyed = plaus.gp1840.filter((g) => !ctx.exists(successor(s, g)));
    const pids = Object.keys(s.provinces);
    plaus.netChangedOwner = Math.round((pids.filter((p) => origin(s, s.provinces[p].owner) !== owner1840[p]).length / Math.max(1, pids.length)) * 1000) / 1000;
  }
  return {
    seed: opts.seed,
    wars: s.stats.wars,
    warDurations: durations,
    revolutions: s.stats.revolutions,
    revolutionWaves: s.stats.revolutionWaves,
    unifications: s.stats.unifications,
    dissolutions: s.stats.dissolutions,
    regimeChanges: s.stats.regimeChanges,
    congresses: s.stats.congresses,
    congressesSucceeded: s.stats.congressesSucceeded,
    bankruptcies: s.stats.bankruptcies,
    changedOwnerShare: Math.round(changed * 1000) / 1000,
    identicalMap: identical,
    maxShare: Math.round(maxShare * 1000) / 1000,
    maxShareState,
    decades,
    msPerTurnAvg: Math.round((totalMs / Math.max(1, turns)) * 10) / 10,
    msPerTurnMax: Math.round(maxTurn),
    msPerYearMax: Math.round(maxYear),
    finalHash: hashState(s),
    formedNations: Object.values(s.states).filter((x) => x.formedNation && !x.dead).map((x) => `${x.formedNation}:${x.id}`),
    topPrestige: Object.values(s.states).filter((x) => !x.dead && Object.values(s.provinces).some((p) => p.owner === x.id)).sort((a, b) => b.prestige - a.prestige).slice(0, 6).map((x) => x.id),
    ambitionProgress: amb ? Math.round(amb.progress * 100) / 100 : undefined,
    ambitionAchieved: amb ? amb.status === 'achieved' : undefined,
    ambitionAchievedYear,
    chronicleSample: s.chronicle.filter((e) => e.importance >= 3).map((e) => `${e.date.year}: ${e.text}`),
    plays: s.stats.plays ?? 0,
    playsPeaceful: s.stats.playsPeaceful ?? 0,
    attacksOnProtected: s.stats.attacksOnProtected ?? 0,
    attacksOnFree: s.stats.attacksOnFree ?? 0,
    monthsProtected: s.stats.monthsProtected ?? 0,
    monthsFree: s.stats.monthsFree ?? 0,
    outOfInterestConquests: s.stats.outOfInterestConquests ?? 0,
    sphereMembers: Object.values(s.states).filter((x) => !x.dead && x.sphereOf).length,
    techDates,
    mediations: s.stats.mediations ?? 0,
    congressPeace: s.stats.congressPeace ?? 0,
    partiesFounded: s.stats.partiesFounded ?? 0,
    lawChanges: s.stats.lawChanges ?? 0,
    billsOpened: s.stats.billsOpened ?? 0,
    billsPassed: s.stats.billsPassed ?? 0,
    partiesDissolved: s.stats.partiesDissolved ?? 0,
    coups: s.stats.coups ?? 0,
    europeWars,
    equatorialColonized: equatorial,
    techParity: parity,
    population: populationMetrics(s, owner1840),
    unchecked: s.meta.date.year >= 1900 ? unchecked(s, startHoldings) : [],
    gate,
    econ,
    plausibility: plaus,
  };
}
