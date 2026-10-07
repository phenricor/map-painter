// Fixture-backed backend (MP_FAKE_LLM=1 and tests). Answers deterministically by fn, cycling through the
// fixtures marked valid, and still goes through the same zod validation pipeline as live calls.
import { LlmCallError, type CallSpec, type LlmBackend, type RawResult } from './client';
import type { UsageRecord } from './pricing';

export interface Fixture {
  fn: string;
  name: string;
  request: unknown;
  response: unknown;
  model: string;
  recordedAt: string;
  note?: string;
  /** 'valid' (default) | 'schema' (must fail zod) | an engine RejectCode | 'clamp' … */
  expect?: string;
  description?: string;
}

const PLAYER_RE = [/Estado do jogador: [^[\n]*\[([A-Z]{3})\]/, /governando [^[\n]*\[([A-Z]{3})\]/, /de [^[\n]*\[([A-Z]{3})\], em /];

/** The player (or audience target) state a prompt or a fixture request is about. */
export function promptState(text: string): string | undefined {
  for (const re of PLAYER_RE) {
    const m = re.exec(text);
    if (m) return m[1];
  }
  return undefined;
}

function fixtureState(f: Fixture): string | undefined {
  const r = f.request as { context?: { state?: string; target?: string }; payload?: { state?: string; briefing?: { dynamic?: string } } } | undefined;
  return r?.context?.state ?? r?.context?.target ?? (r?.payload?.briefing?.dynamic ? promptState(r.payload.briefing.dynamic) : undefined);
}

/** Simulated latency for UI tests: MP_FAKE_LLM_DELAY="director.propose:8000,audience:500" (ms per fn). */
async function fakeDelay(fn: string): Promise<void> {
  const spec = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.MP_FAKE_LLM_DELAY;
  if (!spec) return;
  for (const part of spec.split(',')) {
    const [f, ms] = part.split(':');
    if (f?.trim() === fn && Number(ms) > 0) await new Promise((r) => setTimeout(r, Number(ms)));
  }
}

export class FakeBackend implements LlmBackend {
  readonly kind = 'fake' as const;
  private counters = new Map<string, number>();
  constructor(
    private fixtures: Fixture[],
    private onUsage?: (u: UsageRecord) => void,
  ) {}

  /** Valid fixtures for fn, sorted by name (deterministic). */
  candidates(fn: string): Fixture[] {
    return this.fixtures.filter((f) => f.fn === fn && (f.expect ?? 'valid') === 'valid').sort((a, b) => a.name.localeCompare(b.name));
  }

  async call(spec: CallSpec): Promise<RawResult> {
    await fakeDelay(spec.fn);
    const all = this.candidates(spec.fn);
    if (!all.length) throw new LlmCallError('no_fixture', `nenhuma fixture válida para ${spec.fn}`);
    // audiences name the interlocutor's state in the system block ("… de Império Russo [RUS], em …")
    const sys = spec.fn === 'audience' ? (spec.prompt.system ?? []).map((b) => (typeof b === 'string' ? b : b.text)) : [];
    const text = [...sys, ...spec.prompt.messages.map((m) => m.content)].join('\n');
    // prefer fixtures recorded for the same state (e.g. compile "governando … [OTT]")
    // audiences: the interlocutor's state, named where the character is introduced (memory notes may name others)
    const who = spec.fn === 'audience' ? /Você interpreta [^\n]*?\[([A-Z]{3})\], em /.exec(text)?.[1] : undefined;
    const want = who ?? promptState(text);
    const same = want ? all.filter((f) => fixtureState(f) === want) : [];
    const pool = same.length ? same : all;
    const key = `${spec.fn}|${same.length ? 'same' : 'all'}`;
    const n = this.counters.get(key) ?? 0;
    this.counters.set(key, n + 1);
    const f = pool[n % pool.length];
    const usage: UsageRecord = { ts: new Date().toISOString(), fn: spec.fn, model: 'fake', input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, usd: 0, game: spec.meta?.game, turn: spec.meta?.turn };
    this.onUsage?.(usage);
    return { output: structuredClone(f.response), model: `fake:${f.name}`, usage };
  }
}
