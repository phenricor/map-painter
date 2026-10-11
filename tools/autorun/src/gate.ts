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
  econ?: { gdp: Record<string, Record<string, number>>; perHead: Record<string, Record<string, number>>; overtake: { gerOverGbr?: number; usaFirst?: number }; prices: Record<string, Record<string, number>>; trade1880: number; powerTop8: string[] };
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

/** spec 0.10.0 § 9.3: the Maddison ratios (Britain = 1), ±30% */
export const MADDISON: Record<string, { gdp1870: number; gdp1913: number; ph1870: number; ph1913: number }> = {
  USA: { gdp1870: 0.98, gdp1913: 2.3, ph1870: 0.77, ph1913: 1.08 },
  FRA: { gdp1870: 0.72, gdp1913: 0.64, ph1870: 0.59, ph1913: 0.71 },
  GER: { gdp1870: 0.72, gdp1913: 1.06, ph1870: 0.58, ph1913: 0.74 },
  RUS: { gdp1870: 0.83, gdp1913: 1.03, ph1870: 0.3, ph1913: 0.3 },
  ITA: { gdp1870: 0.42, gdp1913: 0.43, ph1870: 0.47, ph1913: 0.52 },
  JAP: { gdp1870: 0.25, gdp1913: 0.32, ph1870: 0.23, ph1913: 0.28 },
  CHN: { gdp1870: 1.89, gdp1913: 1.07, ph1870: 0.17, ph1913: 0.11 },
};
const HIST_TOP8 = ['GBR', 'DEU', 'FRA', 'RUS', 'AUS', 'ITA', 'USA', 'JAP'];

export function econTable(run: Report): { md: string; met: number; total: number } {
  const rows: string[] = ['| Estado | PIB 1870 | PIB 1913 | por hab. 1870 | por hab. 1913 |', '|---|---|---|---|---|'];
  let met = 0;
  let total = 0;
  const cell = (v: number, t: number) => {
    total++;
    const ok = Number.isFinite(v) && Math.abs(v / t - 1) <= 0.3;
    if (ok) met++;
    return `${fmt(v)} (${fmt(t)}) ${ok ? '✓' : '✗'}`;
  };
  for (const [g, t] of Object.entries(MADDISON)) {
    const a = (f: (e: NonNullable<Run['econ']>) => number | undefined) => avg(run, (x) => (x.econ ? f(x.econ) : undefined));
    rows.push(`| ${g} | ${cell(a((e) => e.gdp['1870']?.[g]), t.gdp1870)} | ${cell(a((e) => e.gdp['1913']?.[g]), t.gdp1913)} | ${cell(a((e) => e.perHead['1870']?.[g]), t.ph1870)} | ${cell(a((e) => e.perHead['1913']?.[g]), t.ph1913)} |`);
  }
  const seeds = run.results.length;
  const ger = run.results.filter((x) => (x.econ?.overtake.gerOverGbr ?? 9999) < 1914).length;
  const usa = run.results.filter((x) => (x.econ?.overtake.usaFirst ?? 9999) < 1900).length;
  const coal = run.results.filter((x) => (x.econ?.prices['1910']?.coal ?? 1) < (x.econ?.prices['1880']?.coal ?? 1)).length;
  const rubber = run.results.filter((x) => (x.econ?.prices['1910']?.rubber ?? 1) > (x.econ?.prices['1880']?.rubber ?? 1)).length;
  const trade = avg(run, (x) => x.econ?.trade1880);
  const top8 = run.results.filter((x) => (x.econ?.powerTop8 ?? []).filter((id) => HIST_TOP8.includes(id) || (id === 'PRU' && !x.econ?.powerTop8.includes('DEU'))).length >= 6).length;
  rows.push('', `- Alemanha passa o Reino Unido antes de 1914: ${ger} de ${seeds} sementes (meta 2 de 3)`, `- EUA passam todos antes de 1900: ${usa} de ${seeds} (meta 2 de 3)`, `- Carvão cai de 1880 a 1910: ${coal} de ${seeds}; borracha sobe: ${rubber} de ${seeds}`, `- Comércio / PIB das grandes potências europeias em 1880: ${fmt(trade * 100)}% (meta 5–20%)`, `- Top 8 de Poder em 1914 com 6 das históricas: ${top8} de ${seeds} (meta 2 de 3)`);
  return { md: rows.join('\n'), met, total };
}

if (process.argv[1]?.endsWith('gate.ts')) {
  const [basePath, runPath, ...abl] = process.argv.slice(2);
  const base = load(basePath);
  const run = load(runPath);
  const t = gateTable(base, run);
  console.log(t.md);
  console.log(`\nFalhas: ${t.failed.length ? t.failed.join(', ') : 'nenhuma'}`);
  if (run.results.some((x) => x.econ)) {
    const e = econTable(run);
    console.log(`\n### Metas históricas (§ 9.3): ${e.met} de ${e.total} razões na faixa\n\n${e.md}`);
  }
  if (abl.length) {
    console.log('\n| Ablação (sem o sistema) | Guerras | Alianças 1914 | Congressos | Jogadas | ms/turno |\n|---|---|---|---|---|---|');
    for (const p of abl) {
      const r = load(p);
      const label = String(p.split('/').pop()).replace(/^autorun-[\d-]+-/, '').replace(/\.json$/, '');
      console.log(`| ${label} | ${fmt(avg(r, (x) => x.wars))} | ${fmt(avg(r, (x) => x.gate?.alliances1914))} | ${fmt(avg(r, (x) => x.congresses))} | ${fmt(avg(r, (x) => x.plays))} | ${fmt(avg(r, (x) => x.msPerTurnAvg))} |`);
    }
  }
}
