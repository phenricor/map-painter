// pnpm autorun --runs 20 --seed-base 1000 --until 1914 --player none|heuristic:SAR:<ambition> --resistance 50 [--world synthetic] [--check]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cpus } from 'node:os';
import type { RunOptions, RunResult } from './simulate';
import { TECH_TARGETS } from './simulate';
import { AMBITION_FIXTURES } from './fixtures';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const args = process.argv.slice(2);
const arg = (k: string, d?: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const runs = Number(arg('runs', '20'));
const seedBase = Number(arg('seed-base', '1000'));
const until = Number(arg('until', '1914'));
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
const A9 = world ? results.every((r) => r.msPerTurnAvg <= 40 && r.msPerTurnMax <= 150 && r.msPerYearMax <= 1500) : results.every((r) => r.msPerTurnMax < 150 && r.msPerYearMax < 3000);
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
const ambitionRate = player ? results.filter((r) => r.ambitionAchieved).length / results.length : undefined;
const avg = (f: (r: RunResult) => number) => Math.round((results.reduce((t, r) => t + f(r), 0) / Math.max(1, results.length)) * 10) / 10;
const date = new Date().toISOString().slice(0, 10);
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
  `| A9 desempenho (${world ? 'mundo: média ≤40 ms, turno ≤150 ms, ano ≤1,5 s' : 'turno <150 ms, ano <3 s'}) | ${A9 ? 'OK' : 'FALHA'} (média ${avg((r) => r.msPerTurnAvg)} ms, máx turno ${Math.max(...results.map((r) => r.msPerTurnMax))} ms, ano ${Math.max(...results.map((r) => r.msPerYearMax))} ms) |`,
  `| W-A2 conquistas só em regiões de interesse | ${player ? '— (com jogador)' : WA2 ? 'OK' : 'FALHA'} (${sum((r) => r.outOfInterestConquests)} fora) |`,
  `| W-A4 ≥60% das jogadas sem guerra | ${WA4 ? 'OK' : 'FALHA'} (${(peacefulShare * 100).toFixed(0)}% de ${playsTotal}) |`,
  `| W-A8 protegidos sofrem ≥50% menos exigências | ${WA8 ? 'OK' : 'FALHA'} (${(rateProtected * 1200).toFixed(2)} vs ${(rateFree * 1200).toFixed(2)} por 100 Estados-ano; ${avg((r) => r.sphereMembers)} protegidos no fim) |`,
  `| W4 doutrina e vapor nas datas (±5 anos: raiada 1851, retrocarga 1866, moderna 1886, vapor 1855) | ${W4 ? 'OK' : 'FALHA'} (${Object.entries(techAvg).map(([k, v]) => `${k} ${v}`).join(', ')}) |`,
  ambitionRate !== undefined ? `| Ambição do jogador-heurístico atingida | ${(ambitionRate * 100).toFixed(0)}% |` : '',
  '',
  '## Médias',
  '',
  `Guerras ${avg((r) => r.wars)} (duração média ${avg((r) => (r.warDurations.length ? r.warDurations.reduce((a, b) => a + b, 0) / r.warDurations.length : 0))} meses) · revoluções ${avg((r) => r.revolutions)} · ondas ${avg((r) => r.revolutionWaves)} · unificações ${avg((r) => r.unifications)} · dissoluções ${avg((r) => r.dissolutions)} · mudanças de regime ${avg((r) => r.regimeChanges)} · congressos ${avg((r) => r.congresses)} (bem-sucedidos ${avg((r) => r.congressesSucceeded)}) · falências ${avg((r) => r.bankruptcies)} · províncias que trocaram de dono ${avg((r) => r.changedOwnerShare * 100)}% · ${avg((r) => r.msPerTurnAvg)} ms/turno`,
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
if (check && !(A2 && A3 && A4 && A9 && WA4 && WA8 && W4 && (WA2 || !!player))) process.exit(1);
