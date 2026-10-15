// Registro da IA: every LLM call made by this game (Director, Chronicle, audiences, Advisor, Intervention…), with
// wall-clock time, cost, outcome and the conversation text. It travels inside the save file next to the engine
// state (SaveFile.aiLog) but outside it, so the deterministic replay and the state hash are untouched.

export type AiOutcome = 'ok' | 'error' | 'aborted' | 'skipped' | 'offline';

export interface AiLogEntry {
  id: string;
  /** LLM function ("director.propose", "audience", …) or a game step around it ("audience.close") */
  fn: string;
  turn: number;
  /** in-game date, pt-BR */
  date: string;
  /** real time when the call started (ISO) */
  at: string;
  /** wall-clock time seen by the player, ms */
  ms?: number;
  /** server-side time of the call (all attempts), ms */
  serverMs?: number;
  /** how long the month was held waiting for this answer, ms */
  blockedMs?: number;
  model?: string;
  usd?: number;
  /** subscription backend: the CLI's own estimate (nothing is billed per call) */
  usdEstimate?: number;
  tokensIn?: number;
  tokensOut?: number;
  attempts?: number;
  outcome: AiOutcome;
  error?: string;
  target?: string;
  topic?: string;
  /** what the player said or asked */
  prompt?: string;
  /** what the AI answered (text shown to the player) */
  reply?: string;
  /** what the engine made of it (delta clamped, events accepted, deal closed…) */
  result?: string;
  /** spec 0.10.0 llm-1: rounds of engine tools before the answer, and which tools were called */
  hops?: number;
  toolCalls?: string[];
  /** spec 0.19.0 aud-1: the id of the call's process on the server (the magnifier) */
  trace?: string;
  /** ses-1: a server job still running */
  pending?: boolean;
}

export interface AiLogFile {
  version: 1;
  entries: AiLogEntry[];
}

export const AI_LOG_MAX = 3000;
const TEXT_MAX = 4000;

export function clip(s: unknown): string | undefined {
  if (s === undefined || s === null) return undefined;
  const t = String(s);
  return t.length > TEXT_MAX ? `${t.slice(0, TEXT_MAX)}…` : t;
}

/** Reads the call telemetry the server puts in the response headers. */
export function usageFromHeaders(r: Response): Partial<AiLogEntry> {
  const h = (k: string) => r.headers.get(k);
  const num = (k: string) => (h(k) !== null && h(k) !== '' ? Number(h(k)) : undefined);
  const tok = h('x-mp-tokens')?.split('/').map(Number);
  return {
    model: h('x-mp-model') ?? undefined,
    usd: num('x-mp-usd'),
    usdEstimate: num('x-mp-usd-est'),
    attempts: num('x-mp-attempts'),
    serverMs: num('x-mp-ms'),
    tokensIn: tok?.[0],
    tokensOut: tok?.[1],
  };
}

/** Adds the telemetry of one more round of the same call (tool loop): costs, tokens and server time add up. */
export function sumUsage(a: Partial<AiLogEntry>, b: Partial<AiLogEntry>): Partial<AiLogEntry> {
  const add = (x?: number, y?: number) => (x === undefined && y === undefined ? undefined : (x ?? 0) + (y ?? 0));
  return { ...a, ...b, usd: add(a.usd, b.usd), usdEstimate: add(a.usdEstimate, b.usdEstimate), serverMs: add(a.serverMs, b.serverMs), tokensIn: add(a.tokensIn, b.tokensIn), tokensOut: add(a.tokensOut, b.tokensOut) };
}

export function readAiLog(file: unknown): AiLogEntry[] {
  const l = (file as { aiLog?: AiLogFile } | null)?.aiLog;
  return Array.isArray(l?.entries) ? l.entries.slice(-AI_LOG_MAX) : [];
}

export interface FnSummary {
  fn: string;
  calls: number;
  ok: number;
  failed: number;
  skipped: number;
  avgMs: number;
  /** spec 0.10.0 llm-1: the median, the number compared before and after */
  p50Ms: number;
  p90Ms: number;
  /** average rounds of engine tools per answered call */
  avgHops: number;
  maxMs: number;
  usd: number;
  usdEstimate: number;
}

/** Per-function totals for the log screen. */
export function summarize(entries: AiLogEntry[]): FnSummary[] {
  const by = new Map<string, AiLogEntry[]>();
  for (const e of entries) {
    if (e.fn.endsWith('.close')) continue;
    if (!by.has(e.fn)) by.set(e.fn, []);
    by.get(e.fn)!.push(e);
  }
  return [...by].map(([fn, es]) => {
    const times = es.filter((e) => e.outcome === 'ok' && e.ms !== undefined).map((e) => e.ms!).sort((a, b) => a - b);
    const q = (p: number) => (times.length ? times[Math.min(times.length - 1, Math.floor(p * times.length))] : 0);
    return {
      fn,
      calls: es.length,
      ok: es.filter((e) => e.outcome === 'ok').length,
      failed: es.filter((e) => e.outcome === 'error' || e.outcome === 'offline').length,
      skipped: es.filter((e) => e.outcome === 'skipped' || e.outcome === 'aborted').length,
      avgMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : 0,
      p50Ms: q(0.5),
      p90Ms: q(0.9),
      avgHops: (() => {
        const ok = es.filter((e) => e.outcome === 'ok');
        return ok.length ? Math.round((ok.reduce((a, e) => a + (e.hops ?? 0), 0) / ok.length) * 10) / 10 : 0;
      })(),
      maxMs: times.length ? times[times.length - 1] : 0,
      usd: es.reduce((a, e) => a + (e.usd ?? 0), 0),
      usdEstimate: es.reduce((a, e) => a + (e.usdEstimate ?? 0), 0),
    };
  });
}
