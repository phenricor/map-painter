// Spec 0.19.0 ses-1/aud-1: the AI's jobs (a call that runs on the server to the end, whether or not the phone is
// still on the page) and the process of every call (thoughts, tool calls, sizes and times), kept in the saves'
// database so a reload, a closed app or a restart of the page finds them.
import { gunzipSync, gzipSync } from 'node:zlib';
import { openDb, type Db } from './saves';

export type JobStatus = 'pending' | 'running' | 'delivered' | 'failed' | 'seen';
export interface JobInfo {
  id: string;
  game: string;
  kind: string;
  ref: string;
  label: string;
  status: JobStatus;
  created: string;
  updated: string;
  ms: number;
  error?: string;
}
export interface TraceRound {
  /** epoch ms when the round started */
  at: number;
  fn?: string;
  steps: unknown[];
}

const TRACES_KEPT = 500;
const JOBS_KEPT = 300;

let ready: Db | null = null;
function db(): Db {
  const d = openDb();
  if (ready === d) return d;
  d.exec(`
    CREATE TABLE IF NOT EXISTS llm_traces (id TEXT PRIMARY KEY, game TEXT NOT NULL, fn TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL, data BLOB NOT NULL);
    CREATE INDEX IF NOT EXISTS llm_traces_updated ON llm_traces (updated DESC);
    CREATE TABLE IF NOT EXISTS llm_jobs (id TEXT PRIMARY KEY, game TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL, label TEXT NOT NULL, status TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL, ms INTEGER NOT NULL DEFAULT 0, result BLOB, error TEXT);
    CREATE INDEX IF NOT EXISTS llm_jobs_game ON llm_jobs (game, updated DESC);
  `);
  ready = d;
  return d;
}
const gz = (v: unknown) => gzipSync(Buffer.from(JSON.stringify(v)));
const ungz = (b: unknown) => JSON.parse(gunzipSync(Buffer.from(b as Uint8Array)).toString('utf8')) as unknown;
const now = () => new Date().toISOString();

// ------------------------------------------------------------------ traces
/** a call's id without its round suffix ("abc-2" → "abc") */
export const traceIdOf = (req: string) => req.replace(/-\d+$/, '');

export function appendTrace(id: string, game: string, round: TraceRound): void {
  if (!id || id.length > 120) return;
  const d = db();
  const r = d.prepare('SELECT data, fn FROM llm_traces WHERE id = ?').get(id);
  const rounds = r ? (ungz(r.data) as TraceRound[]) : [];
  rounds.push(round);
  const t = now();
  if (r) d.prepare('UPDATE llm_traces SET data = ?, updated = ?, fn = ? WHERE id = ?').run(gz(rounds), t, String(r.fn) || round.fn || '', id);
  else {
    d.prepare('INSERT INTO llm_traces (id, game, fn, created, updated, data) VALUES (?, ?, ?, ?, ?, ?)').run(id, game, round.fn ?? '', t, t, gz(rounds));
    d.prepare(`DELETE FROM llm_traces WHERE id NOT IN (SELECT id FROM llm_traces ORDER BY updated DESC LIMIT ${TRACES_KEPT})`).run();
  }
}

export function readTrace(id: string): { id: string; fn: string; rounds: TraceRound[] } | null {
  const r = db().prepare('SELECT fn, data FROM llm_traces WHERE id = ?').get(id);
  return r ? { id, fn: String(r.fn), rounds: ungz(r.data) as TraceRound[] } : null;
}

// ------------------------------------------------------------------ jobs
const JOB_COLS = 'id, game, kind, ref, label, status, created, updated, ms, error';
function jobInfo(r: Record<string, unknown>): JobInfo {
  return { id: String(r.id), game: String(r.game), kind: String(r.kind), ref: String(r.ref), label: String(r.label), status: r.status as JobStatus, created: String(r.created), updated: String(r.updated), ms: Number(r.ms), ...(r.error ? { error: String(r.error) } : {}) };
}

export function createJob(j: { id: string; game: string; kind: string; ref: string; label: string }): JobInfo {
  const t = now();
  const d = db();
  d.prepare('INSERT INTO llm_jobs (id, game, kind, ref, label, status, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(j.id, j.game, j.kind, j.ref, j.label.slice(0, 120), 'pending', t, t);
  d.prepare(`DELETE FROM llm_jobs WHERE id NOT IN (SELECT id FROM llm_jobs ORDER BY updated DESC LIMIT ${JOBS_KEPT})`).run();
  return jobInfo(d.prepare(`SELECT ${JOB_COLS} FROM llm_jobs WHERE id = ?`).get(j.id)!);
}

export function updateJob(id: string, patch: { status: JobStatus; result?: unknown; error?: string; ms?: number }): void {
  const d = db();
  d.prepare('UPDATE llm_jobs SET status = ?, updated = ?, ms = COALESCE(?, ms), result = COALESCE(?, result), error = ? WHERE id = ?').run(
    patch.status,
    now(),
    patch.ms ?? null,
    patch.result === undefined ? null : gz(patch.result),
    patch.error ?? null,
    id,
  );
}

export function listJobs(game: string, ids?: string[]): JobInfo[] {
  const d = db();
  if (ids?.length) return ids.slice(0, 50).map((id) => d.prepare(`SELECT ${JOB_COLS} FROM llm_jobs WHERE id = ?`).get(id)).filter((r): r is Record<string, unknown> => !!r).map(jobInfo);
  return d.prepare(`SELECT ${JOB_COLS} FROM llm_jobs WHERE game = ? ORDER BY updated DESC LIMIT 50`).all(game).map(jobInfo);
}

export function readJob(id: string): (JobInfo & { result?: unknown }) | null {
  const r = db().prepare(`SELECT ${JOB_COLS}, result FROM llm_jobs WHERE id = ?`).get(id);
  if (!r) return null;
  return { ...jobInfo(r), ...(r.result ? { result: ungz(r.result) } : {}) };
}

/** a server that stopped mid-call: its running jobs will not finish */
export function failInterruptedJobs(): void {
  db().prepare("UPDATE llm_jobs SET status = 'failed', error = 'o servidor reiniciou no meio da resposta', updated = ? WHERE status IN ('pending', 'running')").run(now());
}
