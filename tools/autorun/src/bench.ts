// Engine load benchmark for the world map (docs/11 § 4.1): the synthetic world, one process at a time — a phone runs
// the engine in a single worker — 1840→1914, two seeds. Writes reports/latest-bench.md; exits 1 over budget.
// Usage: pnpm bench:world
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { simulate } from './simulate';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const BUDGET = { avg: 40, turn: 150, year: 1500 };
const rows = ['autorun-1000', 'autorun-1001'].map((seed) => {
  const r = simulate({ seed, until: 1914, world: 'synthetic', settings: { resistance: 50, historicalFidelity: 60, volatility: 50 } });
  process.stderr.write(`  ${seed}: ${r.msPerTurnAvg} ms/turn, max ${r.msPerTurnMax} ms, year ${r.msPerYearMax} ms\n`);
  return r;
});
const ok = rows.every((r) => r.msPerTurnAvg <= BUDGET.avg && r.msPerTurnMax <= BUDGET.turn && r.msPerYearMax <= BUDGET.year);
const md = [
  `# Benchmark do mundo sintético ${new Date().toISOString().slice(0, 10)}`,
  '',
  `Um processo por vez (como o worker do celular), 1840→1914. Meta (docs/11 § 4.1): média ≤ ${BUDGET.avg} ms, pior turno ≤ ${BUDGET.turn} ms, pior ano ≤ ${BUDGET.year} ms. **${ok ? 'OK' : 'FALHA'}**`,
  '',
  '| seed | ms/turno | pior turno | pior ano | guerras |',
  '|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.seed} | ${r.msPerTurnAvg} | ${r.msPerTurnMax} | ${r.msPerYearMax} | ${r.wars} |`),
].join('\n');
mkdirSync(join(root, 'reports'), { recursive: true });
writeFileSync(join(root, 'reports', 'latest-bench.md'), md + '\n');
console.log(md);
if (!ok) process.exit(1);
