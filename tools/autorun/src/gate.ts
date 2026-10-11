// Spec 0.10.0 § 9.2: compare an autorun report with the 0.9.2 baseline, measure by measure, against the gate ranges.
// Usage: npx tsx src/gate.ts <baseline.json> <run.json> [<ablation.json>...]  → a markdown table on stdout.
import { readFileSync } from 'node:fs';

interface Run {
  wars: number;
  plays?: number;
  playsPeaceful?: number;
  congresses: number;
  bankruptcies: number;
  msPerTurnAvg: number;
  sphereMembers?: number;
  population?: { world: number };
  gate?: { alliances1880: number; alliances1914: number; prestigeWorld: number; incomeWorld: number; blocs: number; longDebt: number; colonies: number; spheres1880: number };
}
interface Report {
  args?: Record<string, unknown>;
  results: Run[];
}

const load = (p: string): Report => JSON.parse(readFileSync(p, 'utf8')) as Report;
const avg = (r: Report, f: (x: Run) => number | undefined) => {
  const v = r.results.map(f).filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
};

type Check = { name: string; f: (x: Run) => number | undefined; rel?: number; abs?: number; maxUp?: number };
export const CHECKS: Check[] = [
  { name: 'Guerras', f: (x) => x.wars, rel: 0.2 },
  { name: 'Alianças em 1880', f: (x) => x.gate?.alliances1880, rel: 0.25 },
  { name: 'Alianças em 1914', f: (x) => x.gate?.alliances1914, rel: 0.25 },
  { name: 'Blocos', f: (x) => x.gate?.blocs, abs: 1 },
  { name: 'População de 1914 (mi)', f: (x) => x.population?.world, rel: 0.03 },
  { name: 'Prestígio do mundo', f: (x) => x.gate?.prestigeWorld, rel: 0.15 },
  { name: 'Renda do mundo', f: (x) => x.gate?.incomeWorld, rel: 0.1 },
  { name: 'Falências', f: (x) => x.bankruptcies, abs: 1 },
  { name: 'Endividados > 5 anos (10× a renda)', f: (x) => x.gate?.longDebt },
  { name: 'Tempo por turno (ms)', f: (x) => x.msPerTurnAvg, maxUp: 0.08 },
  { name: 'Congressos', f: (x) => x.congresses, rel: 0.3 },
  { name: 'Esferas em 1880', f: (x) => x.gate?.spheres1880, rel: 0.25 },
  { name: 'Jogadas e crises', f: (x) => x.plays },
  { name: 'Parcela sem guerra', f: (x) => (x.plays ? (x.playsPeaceful ?? 0) / x.plays : undefined) },
];

const fmt = (n: number) => (Number.isNaN(n) ? '—' : Math.abs(n) >= 100 ? String(Math.round(n)) : String(Math.round(n * 100) / 100)).replace('.', ',');

export function gateTable(base: Report, run: Report): { md: string; failed: string[] } {
  const failed: string[] = [];
  const rows = CHECKS.map((c) => {
    const b = avg(base, c.f);
    const v = avg(run, c.f);
    let verdict = '—';
    if (!Number.isNaN(b) && !Number.isNaN(v)) {
      const d = b ? (v - b) / b : 0;
      const ok = c.rel !== undefined ? Math.abs(d) <= c.rel : c.abs !== undefined ? Math.abs(v - b) <= c.abs : c.maxUp !== undefined ? d <= c.maxUp : true;
      const band = c.rel !== undefined ? `±${Math.round(c.rel * 100)}%` : c.abs !== undefined ? `±${c.abs}` : c.maxUp !== undefined ? `≤ +${Math.round(c.maxUp * 100)}%` : 'medida';
      verdict = `${band}: ${c.rel !== undefined || c.abs !== undefined || c.maxUp !== undefined ? (ok ? 'OK' : 'FALHA') : 'registro'}`;
      if (!ok) failed.push(c.name);
      return `| ${c.name} | ${fmt(b)} | ${fmt(v)} | ${b ? `${d >= 0 ? '+' : ''}${Math.round(d * 100)}%` : '—'} | ${verdict} |`;
    }
    return `| ${c.name} | ${fmt(b)} | ${fmt(v)} | — | ${verdict} |`;
  });
  return { md: ['| Medida | 0.9.2 | agora | Δ | faixa |', '|---|---|---|---|---|', ...rows].join('\n'), failed };
}

if (process.argv[1]?.endsWith('gate.ts')) {
  const [basePath, runPath, ...abl] = process.argv.slice(2);
  const base = load(basePath);
  const run = load(runPath);
  const t = gateTable(base, run);
  console.log(t.md);
  console.log(`\nFalhas: ${t.failed.length ? t.failed.join(', ') : 'nenhuma'}`);
  if (abl.length) {
    console.log('\n| Ablação (sem o sistema) | Guerras | Alianças 1914 | Congressos | Jogadas | ms/turno |\n|---|---|---|---|---|---|');
    for (const p of abl) {
      const r = load(p);
      const label = String(p.split('/').pop()).replace(/^autorun-[\d-]+-/, '').replace(/\.json$/, '');
      console.log(`| ${label} | ${fmt(avg(r, (x) => x.wars))} | ${fmt(avg(r, (x) => x.gate?.alliances1914))} | ${fmt(avg(r, (x) => x.congresses))} | ${fmt(avg(r, (x) => x.plays))} | ${fmt(avg(r, (x) => x.msPerTurnAvg))} |`);
    }
  }
}
