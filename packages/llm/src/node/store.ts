// Server-side (Node only): usage log and fixture loading. Kept out of src/index.ts so the package stays DOM/Node-free.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { UsageRecord } from '../pricing';
import type { Fixture } from '../fake';

/** ~/.map-painter (override with MP_HOME, e.g. in tests). */
export function dataDir(): string {
  return process.env.MP_HOME || join(homedir(), '.map-painter');
}
export function usagePath(): string {
  return join(dataDir(), 'usage.jsonl');
}

/** Feature requests filed from in-game conversations, one JSON per line, for the developer (or a coding agent). */
export function featureRequestsPath(): string {
  return process.env.MP_FEATURE_REQUESTS || join(dataDir(), 'feature-requests.jsonl');
}
export interface FeatureRequestRecord {
  ts: string;
  source: string;
  summary: string;
  detail: string;
  playerText?: string;
  game?: { state?: string; date?: string; turn?: number; version?: string };
}
export function appendFeatureRequest(rec: FeatureRequestRecord): void {
  mkdirSync(dirname(featureRequestsPath()), { recursive: true });
  appendFileSync(featureRequestsPath(), `${JSON.stringify(rec)}\n`);
}
export function readFeatureRequests(): FeatureRequestRecord[] {
  if (!existsSync(featureRequestsPath())) return [];
  return readFileSync(featureRequestsPath(), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l) as FeatureRequestRecord;
      } catch {
        return null;
      }
    })
    .filter((x): x is FeatureRequestRecord => !!x);
}

export function appendUsage(rec: UsageRecord): void {
  try {
    mkdirSync(dataDir(), { recursive: true });
    appendFileSync(usagePath(), `${JSON.stringify(rec)}\n`);
  } catch (e) {
    console.warn('[usage] falha ao gravar:', (e as Error).message);
  }
}

export interface UsageSummary {
  totalUsd: number;
  calls: number;
  byFn: Record<string, { calls: number; usd: number; input_tokens: number; output_tokens: number; cache_read_input_tokens: number }>;
}

export function readUsage(game?: string): UsageSummary {
  const out: UsageSummary = { totalUsd: 0, calls: 0, byFn: {} };
  if (!existsSync(usagePath())) return out;
  for (const line of readFileSync(usagePath(), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let r: UsageRecord;
    try {
      r = JSON.parse(line);
    } catch {
      continue;
    }
    if (game && r.game !== game) continue;
    out.calls++;
    out.totalUsd += r.usd || 0;
    const b = (out.byFn[r.fn] ??= { calls: 0, usd: 0, input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0 });
    b.calls++;
    b.usd += r.usd || 0;
    b.input_tokens += r.input_tokens || 0;
    b.output_tokens += r.output_tokens || 0;
    b.cache_read_input_tokens += r.cache_read_input_tokens || 0;
  }
  out.totalUsd = Math.round(out.totalUsd * 1e6) / 1e6;
  for (const b of Object.values(out.byFn)) b.usd = Math.round(b.usd * 1e6) / 1e6;
  return out;
}

/** packages/llm/fixtures */
export function fixturesDir(): string {
  return process.env.MP_FIXTURES_DIR || resolve(dirname(fileURLToPath(import.meta.url)), '../../fixtures');
}

export function loadFixtures(dir = fixturesDir()): Fixture[] {
  const out: Fixture[] = [];
  if (!existsSync(dir)) return out;
  for (const fn of readdirSync(dir).sort()) {
    const sub = join(dir, fn);
    let files: string[];
    try {
      files = readdirSync(sub).filter((f) => f.endsWith('.json')).sort();
    } catch {
      continue;
    }
    for (const file of files) {
      const j = JSON.parse(readFileSync(join(sub, file), 'utf8'));
      out.push({ ...j, fn, name: file.replace(/\.json$/, '') });
    }
  }
  return out;
}

export function writeFixture(fn: string, name: string, data: Omit<Fixture, 'fn' | 'name'>, dir = fixturesDir()): string {
  const sub = join(dir, fn);
  mkdirSync(sub, { recursive: true });
  const path = join(sub, `${name}.json`);
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
  return path;
}
export * from './claude-cli';
