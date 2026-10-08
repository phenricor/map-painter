// One headless simulation 1840→until with no player (observer) or a heuristic player.
import { createInitialState, stepInPlace, hashState, setBalanceOverride } from '@mp/engine';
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
  milestonesAchieved?: number;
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
  const s = createInitialState({ seed: opts.seed, playerState, settings: { ...opts.settings, models: { director: 'off', audience: 'off', chronicle: 'off', routine: 'off' } }, observer: !opts.player });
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
  const initialSteam = new Set(TECH_GPS.filter((g) => s.states[g]?.navy.steam));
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
    for (const id of Object.keys(s.wars)) if (warStart[id] === undefined) warStart[id] = s.meta.turn;
    for (const id of Object.keys(warStart)) if (!s.wars[id]) {
      durations.push(s.meta.turn - warStart[id]);
      delete warStart[id];
    }
    if (s.meta.date.month === 1) {
      maxYear = Math.max(maxYear, yearMs);
      yearMs = 0;
      const l = largest(s);
      if (l.share > maxShare) {
        maxShare = l.share;
        maxShareState = l.id;
      }
      if (s.meta.date.year % 10 === 0) decades.push({ year: s.meta.date.year, largest: l, states: new Set(Object.values(s.provinces).map((p) => p.owner)).size });
    }
    if (opts.player && ambitionAchievedYear === undefined && s.ambitions.player.some((a) => a.status === 'achieved')) ambitionAchievedYear = s.meta.date.year;
  }
  const changed = s.stats.provincesChangedOwner.length / Object.keys(s.provinces).length;
  const identical = Object.values(s.provinces).every((p) => initialOwners[p.id] === p.owner);
  const amb = s.ambitions.player[0];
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
    milestonesAchieved: amb?.milestones.filter((m) => m.achievedOn).length,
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
  };
}
