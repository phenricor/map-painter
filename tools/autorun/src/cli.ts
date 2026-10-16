// pnpm autorun --runs 20 --seed-base 1000 --until 1914 --player none|heuristic:SAR:<ambition> --resistance 50 [--world synthetic] [--plausibility] [--check]
// --plausibility: the W-P gates (docs/09 § 5.1), until 1910 unless --until is given
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cpus } from 'node:os';
import type { RunOptions, RunResult } from './simulate';
import { TECH_TARGETS } from './simulate';
import { AMBITION_FIXTURES } from './fixtures';
import { plausibilityTable } from './plausibility';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const args = process.argv.slice(2);
const arg = (k: string, d?: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const plausibility = args.includes('--plausibility');
const runs = Number(arg('runs', '20'));
const seedBase = Number(arg('seed-base', '1000'));
const until = Number(arg('until', plausibility ? '1910' : '1914'));
const resistance = Number(arg('resistance', '50'));
const fidelity = Number(arg('fidelity', '60'));
const volatility = Number(arg('volatility', '50'));
const playerArg = arg('player', 'none')!;
const check = args.includes('--check');
const label = arg('label', '');
const balanceOverride = arg('balance');
const world = arg('world') as RunOptions['world'];

let player: RunOptions['player'];
if (playerArg.startsWith('heuristic:')) {
  const [, state, amb] = playerArg.split(':');
  player = { state, ambition: AMBITION_FIXTURES[amb] ?? amb };
}

const jobs: RunOptions[] = [];
for (let i = 0; i < runs; i++) jobs.push({ seed: `autorun-${seedBase + i}`, until, settings: { resistance, historicalFidelity: fidelity, volatility }, player, world, balance: balanceOverride ? JSON.parse(balanceOverride) : undefined });

const threads = Math.max(1, Math.min(cpus().length, runs));
const chunks: RunOptions[][] = Array.from({ length: threads }, () => []);
jobs.forEach((j, i) => chunks[i % threads].push(j));
const results: RunResult[] = [];
const t0 = Date.now();
await Promise.all(
  chunks.map(
    (chunk) =>
      new Promise<void>((resolve, reject) => {
        const file = join(tmpdir(), `autorun-${process.pid}-${chunks.indexOf(chunk)}.json`);
        writeFileSync(file, JSON.stringify(chunk));
        const w = spawn(process.execPath, ['--import', 'tsx', join(here, 'worker.ts'), file], { stdio: ['ignore', 'pipe', 'inherit'] });
        let buf = '';
        w.stdout.on('data', (d: Buffer) => {
          buf += d.toString();
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i);
            buf = buf.slice(i + 1);
            if (line.trim()) onResult(JSON.parse(line) as RunResult);
          }
        });
        const onResult = (r: RunResult) => {
          results.push(r);
          process.stderr.write(`  ${r.seed}: wars ${r.wars}, waves ${r.revolutionWaves}, uni/dis ${r.unifications}/${r.dissolutions}, regimes ${r.regimeChanges}, max ${(r.maxShare * 100).toFixed(1)}% ${r.maxShareState}, changed ${(r.changedOwnerShare * 100).toFixed(0)}%, ${r.msPerTurnAvg} ms/turn${r.ambitionAchieved !== undefined ? `, ambition ${r.ambitionAchieved ? 'OK ' + r.ambitionAchievedYear : 'no'} (${r.milestonesAchieved})` : ''}\n`);
        };
        w.on('error', reject);
        w.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`worker exit ${code}`))));
      }),
  ),
);
results.sort((a, b) => (a.seed < b.seed ? -1 : 1));
const elapsed = (Date.now() - t0) / 1000;

const A2 = results.every((r) => r.wars >= 6 && r.revolutionWaves >= 3 && r.unifications + r.dissolutions >= 1 && r.regimeChanges >= 2);
const A3 = results.every((r) => r.maxShare <= 0.45);
const A4 = results.every((r) => !r.identicalMap) && results.filter((r) => r.changedOwnerShare >= 0.25).length >= Math.ceil(results.length * 0.8);
// docs/11 § 4.1: the world budget is tighter (the engine runs on phones)
// the real map is the whole world since W5: the world budget always applies. Runs here share the cores (one worker
// per CPU), so spikes are contention and each worker's first run pays the warm-up: the mean over the runs is judged
// here, the worst turn and year by bench:world, one process at a time
const A9 = results.reduce((t, r) => t + r.msPerTurnAvg, 0) / Math.max(1, results.length) <= 40;
// docs/11 § 12 (W3): plays mostly end without war; a sphere protects; the AI conquers only inside its interests
const sum = (f: (r: RunResult) => number) => results.reduce((t, r) => t + f(r), 0);
const playsTotal = sum((r) => r.plays);
const peacefulShare = playsTotal ? sum((r) => r.playsPeaceful) / playsTotal : 1;
const WA4 = peacefulShare >= 0.6;
const rateProtected = sum((r) => r.attacksOnProtected) / Math.max(1, sum((r) => r.monthsProtected));
const rateFree = sum((r) => r.attacksOnFree) / Math.max(1, sum((r) => r.monthsFree));
const WA8 = rateFree > 0 ? rateProtected <= rateFree * 0.5 : true;
const WA2 = !player && results.every((r) => r.outOfInterestConquests === 0);
// W4 (docs/11 § 13): doctrine and steam reach the great powers within ±5 years of history (average per milestone)
const techAvg: Record<string, number> = {};
for (const k of Object.keys(TECH_TARGETS)) {
  const ys = results.flatMap((r) => Object.values(r.techDates ?? {}).map((d) => d[k]).filter((y): y is number => typeof y === 'number'));
  techAvg[k] = ys.length ? Math.round((ys.reduce((a, b) => a + b, 0) / ys.length) * 10) / 10 : NaN;
}
const W4 = Object.entries(TECH_TARGETS).every(([k, y]) => Math.abs(techAvg[k] - y) <= 5);
// W5–W7 (docs/11 § 12): the world map
const full = until >= 1914;
const WA5 = !full || results.every((r) => (r.unchecked ?? []).length === 0);
const WA6 = !full || (results.filter((r) => r.techParity.states.length > 0).length >= results.length * 0.5 && results.every((r) => r.techParity.closed.length === 0));
const WA7 = !full || results.filter((r) => r.equatorialColonized.y1870 < 0.2 && r.equatorialColonized.y1900 > 0.5).length >= results.length * 0.8;
// spec 0.9.0 § 7.1: the 1914 population targets (millions, the 1840 states' provinces) and their tolerance
const POP_TARGETS: [string, number, number][] = [['CHN', 430, 0.15], ['FRA', 40, 0.15], ['USA', 99, 0.15], ['BRA', 24, 0.2], ['ARG', 8, 0.25]];
const popAvg = (f: (r: RunResult) => number) => Math.round((results.reduce((t, r) => t + f(r), 0) / Math.max(1, results.length)) * 10) / 10;
const POP = !full || (Math.abs(popAvg((r) => r.population.world) / 1800 - 1) <= 0.1 && POP_TARGETS.every(([id, t, tol]) => Math.abs(popAvg((r) => r.population.states[id] ?? 0) / t - 1) <= tol));
const ambitionRate = player ? results.filter((r) => r.ambitionAchieved).length / results.length : undefined;
const avg = (f: (r: RunResult) => number) => Math.round((results.reduce((t, r) => t + f(r), 0) / Math.max(1, results.length)) * 10) / 10;
const date = new Date().toISOString().slice(0, 10);
const plaus = plausibility ? plausibilityTable(results) : undefined;
const md = [
  `# Autorun ${date}${label ? ` — ${label}` : ''}`,
  '',
  `Runs: ${results.length} · seeds ${seedBase}..${seedBase + runs - 1} · até ${until} · resistência ${resistance} · fidelidade ${fidelity} · volatilidade ${volatility} · jogador ${playerArg}${world ? ` · mundo ${world}` : ''} · ${elapsed.toFixed(0)} s`,
  '',
  '| Critério | Resultado |',
  '|---|---|',
  `| A2 dinamismo (≥6 guerras, ≥3 ondas, ≥1 unificação/dissolução, ≥2 mudanças de regime em TODAS) | ${A2 ? 'OK' : 'FALHA'} |`,
  `| A3 sem bola de neve (≤45% das províncias) | ${A3 ? 'OK' : 'FALHA'} (máx ${(Math.max(...results.map((r) => r.maxShare)) * 100).toFixed(1)}%) |`,
  `| A4 sem estagnação (mapa muda; ≥25% trocam de dono em ≥80%) | ${A4 ? 'OK' : 'FALHA'} |`,
  `| A9/W-A1 desempenho (média ≤40 ms; pior turno e ano em bench:world) | ${A9 ? 'OK' : 'FALHA'} (média ${avg((r) => r.msPerTurnAvg)} ms, máx turno ${Math.max(...results.map((r) => r.msPerTurnMax))} ms, ano ${Math.max(...results.map((r) => r.msPerYearMax))} ms) |`,
  `| W-A2 conquistas só em regiões de interesse | ${player ? '— (com jogador)' : WA2 ? 'OK' : 'FALHA'} (${sum((r) => r.outOfInterestConquests)} fora) |`,
  `| W-A4 ≥60% das jogadas sem guerra | ${WA4 ? 'OK' : 'FALHA'} (${(peacefulShare * 100).toFixed(0)}% de ${playsTotal}) |`,
  `| W-A8 protegidos sofrem ≥50% menos exigências | ${WA8 ? 'OK' : 'FALHA'} (${(rateProtected * 1200).toFixed(2)} vs ${(rateFree * 1200).toFixed(2)} por 100 Estados-ano; ${avg((r) => r.sphereMembers)} protegidos no fim) |`,
  `| W-A5 nenhum Estado não europeu engole >25% de uma região (+10 pontos desde 1840) sem grande potência que o contenha | ${!full ? '— (até 1914)' : WA5 ? 'OK' : 'FALHA'} (${results.flatMap((r) => r.unchecked ?? []).join(' ') || 'nenhum'}) |`,
  `| W-A6 um não europeu na era das potências até 1900 em ≥50%, nunca fechado | ${!full ? '— (até 1914)' : WA6 ? 'OK' : 'FALHA'} (${results.map((r) => r.techParity.states.join('+') || '—').join(', ')}) |`,
  `| W-A7 África equatorial <20% colonizada em 1870 e >50% em 1900 em ≥80% | ${!full ? '— (até 1914)' : WA7 ? 'OK' : 'FALHA'} (${results.map((r) => `${Math.round(r.equatorialColonized.y1870 * 100)}→${Math.round(r.equatorialColonized.y1900 * 100)}%`).join(', ')}) |`,
  `| W4 doutrina e vapor nas datas (±5 anos: raiada 1851, retrocarga 1866, moderna 1886, vapor 1855) | ${W4 ? 'OK' : 'FALHA'} (${Object.entries(techAvg).map(([k, v]) => `${k} ${v}`).join(', ')}) |`,
  `| 0.9.0 população em 1914 (mundo 1,8 bi ±10%; China, França, EUA ±15%; Brasil ±20%; Argentina ±25%) | ${!full ? '— (até 1914)' : POP ? 'OK' : 'FALHA'} (mundo ${String(popAvg((r) => r.population.world / 1000)).replace('.', ',')} bi; ${POP_TARGETS.map(([id]) => `${id} ${popAvg((r) => r.population.states[id] ?? 0)}`).join(', ')}; Europa→Novo Mundo ${popAvg((r) => r.population.europeToNewWorld)} mi) |`,
  ambitionRate !== undefined ? `| Ambição do jogador-heurístico atingida | ${(ambitionRate * 100).toFixed(0)}% |` : '',
  '',
  ...(plaus ? [`## Portões de plausibilidade (1840→${until})`, '', plaus.md, ''] : []),
  '## Médias',
  '',
  `Guerras ${avg((r) => r.wars)} (duração média ${avg((r) => (r.warDurations.length ? r.warDurations.reduce((a, b) => a + b, 0) / r.warDurations.length : 0))} meses) · revoluções ${avg((r) => r.revolutions)} · ondas ${avg((r) => r.revolutionWaves)} · unificações ${avg((r) => r.unifications)} · dissoluções ${avg((r) => r.dissolutions)} · mudanças de regime ${avg((r) => r.regimeChanges)} · congressos ${avg((r) => r.congresses)} (bem-sucedidos ${avg((r) => r.congressesSucceeded)}; mediações ${avg((r) => r.mediations)}, guerras encerradas por congresso ${avg((r) => r.congressPeace)}) · guerras começadas na Europa ${avg((r) => r.europeWars)} · partidos fundados ${avg((r) => r.partiesFounded)} e dissolvidos ${avg((r) => r.partiesDissolved)} · golpes ${avg((r) => r.coups)} · falências ${avg((r) => r.bankruptcies)} · províncias que trocaram de dono ${avg((r) => r.changedOwnerShare * 100)}% · ${avg((r) => r.msPerTurnAvg)} ms/turno`,
  '',
  '## Por execução',
  '',
  '| seed | guerras | ondas | revoluções | unif./dissol. | regimes | maior Estado | trocaram | nações formadas | top prestígio |',
  '|---|---|---|---|---|---|---|---|---|---|',
  ...results.map((r) => `| ${r.seed} | ${r.wars} | ${r.revolutionWaves} | ${r.revolutions} | ${r.unifications}/${r.dissolutions} | ${r.regimeChanges} | ${r.maxShareState} ${(r.maxShare * 100).toFixed(1)}% | ${(r.changedOwnerShare * 100).toFixed(0)}% | ${r.formedNations.join(', ') || '—'} | ${r.topPrestige.join(' ')} |`),
  '',
  '## Maior Estado por década (primeira execução)',
  '',
  ...(results[0]?.decades.map((d) => `- ${d.year}: ${d.largest.id} ${(d.largest.share * 100).toFixed(1)}% · ${d.states} Estados`) ?? []),
  '',
  '## Crônica resumida (primeira execução, importância 3)',
  '',
  ...(results[0]?.chronicleSample.slice(0, 120).map((l) => `- ${l}`) ?? []),
].join('\n');
mkdirSync(join(root, 'reports'), { recursive: true });
writeFileSync(join(root, 'reports', `autorun-${date}${label ? '-' + label : ''}.json`), JSON.stringify({ args, results }, null, 1));
writeFileSync(join(root, 'reports', label ? `latest-${label}.md` : 'latest.md'), md + '\n');
console.log(md.split('\n').slice(0, 20).join('\n'));
if (plaus) console.log(`\n## Portões de plausibilidade (1840→${until})\n\n${plaus.md}\n\nFalhas: ${plaus.failed.join(', ') || 'nenhuma'}`);
if (check && !(A2 && A3 && A4 && A9 && WA4 && WA8 && W4 && (WA2 || !!player) && (world === 'synthetic' || (WA5 && WA6 && WA7)) && !plaus?.failed.length)) process.exit(1);
