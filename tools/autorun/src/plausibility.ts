// The plausibility gates W-P1..W-P6 (docs/09 § 5.1): the historical arcs of 1840–1910 measured over several seeds.
// They judge the world as a whole, not one rule: a failure is a report for calibration, never a reason to script history.
import type { RunResult } from './simulate';

/** [AJUSTÁVEL] the gate ranges (calibrated with the autorun; see docs/DECISIONS.md) */
export const PLAUSIBILITY = {
  /** W-P1/W-P2: share of runs where the nation is unified by the end (history: both; alternative history: some) */
  unifiedRuns: { germany: [0.5, 0.9], italy: [0.5, 0.9] } as Record<string, [number, number]>,
  /** W-P3: great powers alive at every January sample, and the most runs that may leave the band */
  gpBand: [4, 7] as [number, number],
  gpOutMax: 0.2,
  /** W-P4: median duration of the wars that ended (months), pooled over the runs */
  warMedianMax: 30,
  /** W-P5: share of the 1840 great powers annexed or destroyed by the end */
  gpDestroyedMax: 0.1,
  /** W-P6: median share of the world's provinces with another owner than in 1840 (renames followed back) */
  changedOwner: [0.25, 0.55] as [number, number],
};
/** the historical years shown next to the medians */
const HISTORY: Record<string, number> = { germany: 1871, italy: 1861 };
const NAMES: Record<string, string> = { germany: 'alemã', italy: 'italiana' };
const HOW: Record<string, string> = { formed: 'formada', dominant: 'dominante', formable: 'formável' };

const median = (v: number[]) => {
  if (!v.length) return NaN;
  const a = [...v].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const quantile = (v: number[], q: number) => {
  if (!v.length) return NaN;
  const a = [...v].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.ceil(q * a.length) - 1)];
};
const pct = (x: number) => `${Math.round(x * 100)}%`;
const num = (x: number) => (Number.isNaN(x) ? '—' : String(Math.round(x * 10) / 10).replace('.', ','));
const ok = (b: boolean) => (b ? 'OK' : 'FALHA');

export function plausibilityTable(results: RunResult[]): { md: string; failed: string[] } {
  const P = PLAUSIBILITY;
  const runs = results.filter((r) => r.plausibility);
  const n = Math.max(1, runs.length);
  const failed: string[] = [];
  const rows: string[] = [];
  const row = (id: string, name: string, measure: string, band: string, pass: boolean) => {
    if (!pass) failed.push(id);
    rows.push(`| ${id} ${name} | ${measure} | ${band} | ${ok(pass)} |`);
  };
  ['germany', 'italy'].forEach((nat, i) => {
    const hits = runs.map((r) => r.plausibility.unification[nat]).filter((u) => !!u);
    const share = hits.length / n;
    const [lo, hi] = P.unifiedRuns[nat];
    const how = Object.entries(HOW).map(([k, v]) => [v, hits.filter((u) => u.how === k).length] as const).filter(([, c]) => c).map(([v, c]) => `${c} ${v}`).join(', ');
    row(`W-P${i + 1}`, `Unificação ${NAMES[nat]}`, `${hits.length}/${runs.length} (${pct(share)}) · ano mediano ${num(median(hits.map((u) => u.year)))} (hist. ${HISTORY[nat]})${how ? ` · ${how}` : ''}`, `${pct(lo)}–${pct(hi)} das execuções`, share >= lo && share <= hi);
  });
  const [gLo, gHi] = P.gpBand;
  const out = runs.filter((r) => r.plausibility.greatPowers.some((g) => g < gLo || g > gHi)).length;
  const all = runs.flatMap((r) => r.plausibility.greatPowers);
  row('W-P3', `Grandes potências entre ${gLo} e ${gHi}`, `${out}/${runs.length} saem da faixa (${pct(out / n)}) · mín ${all.length ? Math.min(...all) : '—'}, máx ${all.length ? Math.max(...all) : '—'}, mediana ${num(median(all))}`, `≤ ${pct(P.gpOutMax)} das execuções fora`, out / n <= P.gpOutMax);
  const wars = runs.flatMap((r) => r.warDurations);
  const wm = median(wars);
  row('W-P4', 'Duração das guerras', `mediana ${num(wm)} meses · p90 ${num(quantile(wars, 0.9))} · ${wars.length} guerras encerradas`, `mediana < ${P.warMedianMax} meses`, !(wm >= P.warMedianMax));
  const gps = runs.reduce((t, r) => t + r.plausibility.gp1840.length, 0);
  const gone = runs.flatMap((r) => r.plausibility.gpDestroyed);
  const goneShare = gone.length / Math.max(1, gps);
  const goneBy = [...new Set(gone)].sort().map((g) => `${g} ${gone.filter((x) => x === g).length}`).join(', ');
  row('W-P5', 'Potências de 1840 anexadas ou destruídas', `${gone.length}/${gps} (${pct(goneShare)})${goneBy ? ` · ${goneBy}` : ''}`, `≤ ${pct(P.gpDestroyedMax)}`, goneShare <= P.gpDestroyedMax);
  const [cLo, cHi] = P.changedOwner;
  const ch = runs.map((r) => r.plausibility.netChangedOwner);
  const cm = median(ch);
  row('W-P6', 'Províncias com outro dono no fim', `mediana ${pct(cm)} (${ch.length ? `${pct(Math.min(...ch))}–${pct(Math.max(...ch))}` : '—'})`, `${pct(cLo)}–${pct(cHi)}`, cm >= cLo && cm <= cHi);
  const perRun = runs.map((r) => {
    const p = r.plausibility;
    const u = (nat: string) => {
      const x = p.unification[nat];
      return x ? `${x.year} ${x.by} (${HOW[x.how]})` : '—';
    };
    const g = p.greatPowers;
    return `| ${r.seed} | ${u('germany')} | ${u('italy')} | ${g.length ? `${Math.min(...g)}/${Math.max(...g)}/${num(median(g))}` : '—'} | ${num(median(r.warDurations))}/${num(quantile(r.warDurations, 0.9))} | ${p.gpDestroyed.join(' ') || '—'} | ${pct(p.netChangedOwner)} |`;
  });
  const md = [
    '| Portão | Medida | Faixa | Resultado |',
    '|---|---|---|---|',
    ...rows,
    '',
    '| seed | Alemanha | Itália | potências mín/máx/mediana | guerras mediana/p90 (meses) | potências de 1840 perdidas | outro dono |',
    '|---|---|---|---|---|---|---|',
    ...perRun,
  ].join('\n');
  return { md, failed };
}
