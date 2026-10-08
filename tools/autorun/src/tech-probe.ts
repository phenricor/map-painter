// Tech calibration probe (docs/11 § 13, W4): years at which the 1840 great powers adopt each doctrine and ocean
// steam, and their research points. Usage: node --import tsx tools/autorun/src/tech-probe.ts [seed] [until]
import { createInitialState, stepInPlace, Ctx, researchPoints } from '@mp/engine';
const seed = process.argv[2] ?? 'autorun-1000';
const until = Number(process.argv[3] ?? 1914);
const s = createInitialState({ seed, playerState: 'PRU', settings: { resistance: 50, historicalFidelity: 60, volatility: 50 } });
s.meta.observer = true;
s.meta.autopilot = true;
const GPS = ['GBR', 'FRA', 'PRU', 'AUS', 'RUS', 'OTT', 'ESP', 'SAR'];
const dates: Record<string, Record<string, number>> = {};
for (const g of GPS) dates[g] = {};
const ctx0 = new Ctx(s);
console.log('1840 points', GPS.map((g) => `${g} ${researchPoints(ctx0, g)} known ${s.states[g].research?.known.length}`).join(' | '));
while (s.meta.date.year < until) {
  stepInPlace(s);
  for (const g of GPS) {
    const st = s.states[g];
    if (!st || st.dead) continue;
    if (!dates[g][st.army.doctrine]) dates[g][st.army.doctrine] = s.meta.date.year;
    if (st.navy.steam && !dates[g].steam) dates[g].steam = s.meta.date.year;
  }
  if (s.meta.date.month === 1 && s.meta.date.year % 10 === 0) {
    const ctx = new Ctx(s);
    console.log(s.meta.date.year, GPS.filter((g) => s.states[g] && !s.states[g].dead).map((g) => `${g} pts ${researchPoints(ctx, g).toFixed(1)} lv ${Object.values(s.states[g].tech).map((v) => v.toFixed(1)).join('/')}`).join(' | '));
  }
}
console.log(JSON.stringify(dates));
