// One simulation in-process, for CPU profiling: node --cpu-prof --import tsx tools/autorun/src/profile-run.ts [world] [until]
import { simulate } from './simulate';
const world = process.argv[2] === 'synthetic' ? 'synthetic' : undefined;
const until = Number(process.argv[3] ?? 1860);
const r = simulate({ seed: 'autorun-1000', until, world, settings: { resistance: 50, historicalFidelity: 60, volatility: 50 } });
console.log(JSON.stringify({ msPerTurnAvg: r.msPerTurnAvg, msPerTurnMax: r.msPerTurnMax, msPerYearMax: r.msPerYearMax, wars: r.wars }));
