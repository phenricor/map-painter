// Anthropic client wrapper (docs/01 § 6.2). Structured outputs via `output_config.format` (JSON Schema derived
// from the zod schemas); fallback to a forced tool call if the API refuses output_config. Never parses JSON out
// of free text: the payload is either the structured-output text block or the forced tool's `input`.
import Anthropic from '@anthropic-ai/sdk';
import type * as z from 'zod/v4';
import { toOutputSchema } from './json-schema';
import { costUsd, type UsageRecord } from './pricing';
import type { BuiltPrompt } from './prompts/types';
import type { ToolDef } from './world-tools';

export type Effort = 'low' | 'medium' | 'high';
export type LlmErrorCode = 'refusal' | 'max_tokens' | 'timeout' | 'api' | 'no_output' | 'schema' | 'no_key' | 'no_fixture' | 'model_off';

/** Typed failure; the server maps it to HTTP 502 and the engine falls back (docs/04 § 10). */
export class LlmCallError extends Error {
  constructor(
    public code: LlmErrorCode,
    message: string,
    public status = 502,
  ) {
    super(message);
    this.name = 'LlmCallError';
  }
}

export interface CallSpec {
  fn: string;
  model: string;
  prompt: BuiltPrompt;
  schema: z.ZodType;
  maxTokens: number;
  effort?: Effort;
  /** spec 0.12.0 ia-4: this call's wait at the API (default: the backend's) */
  timeoutMs?: number;
  /** adaptive thinking (Director family) */
  thinking?: boolean;
  meta?: { game?: string; turn?: number };
  /** lookup tools the model may call before answering (audience map facts, world-tools.ts) */
  tools?: CallTools;
  /** spec 0.10.0 llm-3: tools the client runs against the live engine; the call pauses with `pending` when the
   * model asks for one, and resumes with the transcript and the results */
  clientTools?: ClientTools;
}

export interface ClientTools {
  defs: ToolDef[];
  /** the turns after the prompt so far (assistant tool calls and the user tool results), opaque to the client */
  transcript?: unknown[];
  /** the answers to the last pending calls */
  results?: { id: string; content: string }[];
}

/** how many rounds of client tools before the model must answer */
export const MAX_CLIENT_HOPS = 4;

export interface PendingTools {
  calls: { id: string; name: string; input: Record<string, unknown> }[];
  transcript: unknown[];
  hop: number;
}

export interface CallTools {
  defs: ToolDef[];
  run: (name: string, input: Record<string, unknown>) => string;
}

/** spec 0.19.0 aud-1: one step of a call's process, for the audit (the magnifier): what the model did, how big, how long */
export interface LlmStep {
  kind: 'model' | 'thinking' | 'text' | 'tool_call' | 'tool_result' | 'output' | 'note';
  /** ms since the call started */
  t: number;
  /** how long it took (a model request, a tool run) */
  ms?: number;
  /** size in characters (a tool's input or output, a thought, the answer) */
  chars?: number;
  tokens?: { in: number; out: number; cacheRead?: number };
  name?: string;
  /** the content, clipped */
  text?: string;
}
export const STEP_TEXT_MAX = 4000;
export const clipStep = (s: string) => (s.length > STEP_TEXT_MAX ? `${s.slice(0, STEP_TEXT_MAX)}… [+${s.length - STEP_TEXT_MAX}]` : s);
/** the blocks of one model message as audit steps (thinking, text, tool calls) */
export function stepsOfContent(content: { type: string; [k: string]: unknown }[], t: number): LlmStep[] {
  const out: LlmStep[] = [];
  for (const b of content) {
    if (b.type === 'thinking' && typeof b.thinking === 'string') out.push({ kind: 'thinking', t, chars: b.thinking.length, text: clipStep(b.thinking) });
    else if (b.type === 'redacted_thinking') out.push({ kind: 'thinking', t, text: '[pensamento cifrado]' });
    else if (b.type === 'text' && typeof b.text === 'string') out.push({ kind: 'text', t, chars: b.text.length, text: clipStep(b.text) });
    else if (b.type === 'tool_use') {
      const input = JSON.stringify(b.input ?? {});
      out.push({ kind: 'tool_call', t, name: String(b.name), chars: input.length, text: clipStep(input) });
    }
  }
  return out;
}

export interface RawResult {
  /** the structured payload (object) or, if the structured text was not valid JSON, the raw text */
  output: unknown;
  /** true when `output` is the unparsed text (JSON.parse failed, e.g. truncated) */
  unparsed?: boolean;
  model: string;
  usage: UsageRecord;
  /** the model asked for client tools: run them and call again (llm-3) */
  pending?: PendingTools;
  /** aud-1: the steps of this call */
  trace?: LlmStep[];
}

export interface LlmBackend {
  readonly kind: 'anthropic' | 'fake' | 'claude-cli';
  call(spec: CallSpec): Promise<RawResult>;
}

export interface AnthropicBackendOptions {
  apiKey: string;
  timeoutMs?: number;
  onUsage?: (u: UsageRecord) => void;
  /** 'output_config' (default) or 'tool' (forced tool call) */
  structured?: 'output_config' | 'tool';
  /** custom fetch (tests) */
  fetch?: typeof fetch;
}

/** Models that accept `effort` and adaptive thinking. Haiku does not: we omit the params there. */
export function supportsEffort(model: string): boolean {
  return /^claude-(opus|sonnet)-(4-[5-9]|5)/.test(model);
}
export function supportsAdaptiveThinking(model: string): boolean {
  return /^claude-(opus|sonnet)-(4-[6-9]|5)/.test(model);
}

const TOOL_NAME = 'emit_result';
/** at most this many rounds of lookups before the answer */
const MAX_TOOL_HOPS = 6;

function sumUsage(list: UsageRecord[]): UsageRecord {
  if (list.length === 1) return list[0];
  const out = { ...list[list.length - 1] };
  for (const k of ['input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens', 'usd'] as const) out[k] = list.reduce((t, u) => t + (u[k] ?? 0), 0);
  return out;
}

export class AnthropicBackend implements LlmBackend {
  readonly kind = 'anthropic' as const;
  private client: Anthropic;
  private timeoutMs: number;
  private structured: 'output_config' | 'tool';
  /** features the API rejected once; not sent again in this process */
  private disabled = new Set<string>();

  constructor(private opts: AnthropicBackendOptions) {
    if (!opts.apiKey) throw new LlmCallError('no_key', 'ANTHROPIC_API_KEY ausente', 503);
    this.client = new Anthropic({ apiKey: opts.apiKey, maxRetries: 0, timeout: opts.timeoutMs ?? 60_000, ...(opts.fetch ? { fetch: opts.fetch } : {}) });
    this.timeoutMs = opts.timeoutMs ?? 60_000;
    this.structured = opts.structured ?? 'output_config';
  }

  private buildParams(spec: CallSpec, mode: 'output_config' | 'tool'): Anthropic.MessageCreateParamsNonStreaming {
    const schema = toOutputSchema(spec.schema);
    const params: Anthropic.MessageCreateParamsNonStreaming = {
      model: spec.model,
      max_tokens: spec.maxTokens,
      system: spec.prompt.system.map((b) => ({ type: 'text' as const, text: b.text, ...(b.cache_control ? { cache_control: b.cache_control } : {}) })),
      // a message marked `cache` ends the cached prefix (the tool rounds and retries resend it unchanged)
      messages: spec.prompt.messages.map((m) => ({ role: m.role, content: m.cache ? [{ type: 'text' as const, text: m.content, cache_control: { type: 'ephemeral' as const } }] : m.content })),
    };
    const outputConfig: Anthropic.OutputConfig = {};
    if (spec.effort && supportsEffort(spec.model) && !this.disabled.has('effort')) outputConfig.effort = spec.effort;
    const lookups = [...(spec.tools?.defs ?? []), ...(spec.clientTools?.defs ?? [])].map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema as Anthropic.Tool.InputSchema }));
    if (mode === 'output_config') {
      outputConfig.format = { type: 'json_schema', schema };
      if (spec.thinking && supportsAdaptiveThinking(spec.model) && !this.disabled.has('thinking')) params.thinking = { type: 'adaptive' };
      if (lookups.length) params.tools = lookups;
    } else {
      // forced tool use is incompatible with thinking → no thinking in tool mode; with lookups the model must call
      // some tool each turn (a lookup or the output)
      params.tools = [...lookups, { name: TOOL_NAME, description: 'Entrega o resultado estruturado.', input_schema: schema as Anthropic.Tool.InputSchema }];
      params.tool_choice = lookups.length ? { type: 'any' } : { type: 'tool', name: TOOL_NAME };
    }
    if (Object.keys(outputConfig).length) params.output_config = outputConfig;
    return params;
  }

  async call(spec: CallSpec): Promise<RawResult> {
    let mode = this.disabled.has('output_config') ? 'tool' : this.structured;
    const timeout = spec.timeoutMs ?? this.timeoutMs;
    const t0 = Date.now();
    const trace: LlmStep[] = [];
    const record = (msg: Anthropic.Message) => {
      const ms = this.ms.get(msg);
      const u = msg.usage;
      trace.push({ kind: 'model', t: Date.now() - t0 - (ms ?? 0), ms, name: msg.model, tokens: { in: u.input_tokens ?? 0, out: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0 } });
      trace.push(...stepsOfContent(msg.content as never, Date.now() - t0));
    };
    for (let attempt = 0; attempt < 3; attempt++) {
      const params = this.buildParams(spec, mode);
      let msg!: Anthropic.Message;
      const usages: UsageRecord[] = [];
      try {
        if (spec.clientTools) {
          // llm-3: one step; the client runs the tools next to the engine and calls again
          const ct = spec.clientTools;
          const transcript = [...((ct.transcript ?? []) as Anthropic.MessageParam[])];
          if (ct.results?.length) transcript.push({ role: 'user', content: ct.results.map((r) => ({ type: 'tool_result' as const, tool_use_id: r.id, content: r.content })) });
          const hop = transcript.filter((m) => m.role === 'assistant').length;
          const stepParams = { ...params, messages: [...params.messages, ...transcript] };
          // the last round: no more tools, the model must answer
          if (hop >= MAX_CLIENT_HOPS && stepParams.tools) stepParams.tool_choice = mode === 'tool' ? { type: 'tool', name: TOOL_NAME } : { type: 'none' };
          msg = await this.timed(stepParams, timeout);
          record(msg);
          const uses = msg.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name !== TOOL_NAME);
          if (uses.length && !msg.content.some((b) => b.type === 'tool_use' && b.name === TOOL_NAME)) {
            const usage = this.recordUsage(spec, msg);
            return { output: null, model: msg.model, usage, trace, pending: { calls: uses.map((u) => ({ id: u.id, name: u.name, input: (u.input ?? {}) as Record<string, unknown> })), transcript: [...transcript, { role: 'assistant', content: msg.content }], hop: hop + 1 } };
          }
        }
        // lookup tools (docs/05): run what the model asks, hand the answers back, until it answers
        let messages = params.messages;
        for (let hop = 0; !spec.clientTools; hop++) {
          msg = await this.timed({ ...params, messages }, timeout);
          record(msg);
          const uses = msg.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name !== TOOL_NAME);
          if (!spec.tools || !uses.length || msg.content.some((b) => b.type === 'tool_use' && b.name === TOOL_NAME) || hop >= MAX_TOOL_HOPS) break;
          usages.push(this.recordUsage(spec, msg));
          const results = uses.map((u) => {
            const s0 = Date.now();
            const content = spec.tools!.run(u.name, (u.input ?? {}) as Record<string, unknown>);
            trace.push({ kind: 'tool_result', t: s0 - t0, ms: Date.now() - s0, name: u.name, chars: content.length, text: clipStep(content) });
            return { type: 'tool_result' as const, tool_use_id: u.id, content };
          });
          messages = [...messages, { role: 'assistant', content: msg.content }, { role: 'user', content: results }];
        }
      } catch (e) {
        if (e instanceof Anthropic.APIConnectionTimeoutError) throw new LlmCallError('timeout', `tempo esgotado (${Math.round(timeout / 1000)} s)`);
        if (e instanceof Anthropic.BadRequestError) {
          // feature detection by rejection: drop the offending optional param once and retry
          const text = String(e.message);
          const feature = ['output_config', 'effort', 'thinking'].find((f) => text.includes(f) && !this.disabled.has(f) && (f !== 'output_config' || mode === 'output_config'));
          if (feature) {
            if (feature === 'output_config' && /format/.test(text)) {
              this.disabled.add('output_config');
              mode = 'tool';
            } else this.disabled.add(feature === 'output_config' ? 'effort' : feature);
            continue;
          }
        }
        if (e instanceof Anthropic.APIError) throw new LlmCallError('api', `API ${e.status ?? '?'}: ${e.message}`);
        throw new LlmCallError('api', (e as Error).message);
      }
      const usage = sumUsage([...usages, this.recordUsage(spec, msg)]);
      if (msg.stop_reason === 'refusal') throw new LlmCallError('refusal', 'o modelo recusou a solicitação');
      if (msg.stop_reason === 'max_tokens') throw new LlmCallError('max_tokens', 'resposta truncada (max_tokens)');
      if (mode === 'tool') {
        const tu = msg.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === TOOL_NAME);
        if (!tu) throw new LlmCallError('no_output', 'sem chamada da ferramenta de saída');
        return { output: tu.input, model: msg.model, usage, trace };
      }
      const text = msg.content
        .filter((b): b is Anthropic.TextBlock => b.type === 'text')
        .map((b) => b.text)
        .join('');
      if (!text) throw new LlmCallError('no_output', 'resposta sem bloco de texto estruturado');
      try {
        return { output: JSON.parse(text), model: msg.model, usage, trace };
      } catch {
        return { output: text, unparsed: true, model: msg.model, usage, trace };
      }
    }
    throw new LlmCallError('api', 'parâmetros recusados pela API');
  }

  /** 0.17.5: one request, with its wall time kept for the usage log */
  private async timed(params: Anthropic.MessageCreateParamsNonStreaming, timeout: number): Promise<Anthropic.Message> {
    const t0 = Date.now();
    const msg = await this.client.messages.create(params, { timeout, maxRetries: 0 });
    this.ms.set(msg, Date.now() - t0);
    return msg;
  }
  private ms = new WeakMap<Anthropic.Message, number>();

  private recordUsage(spec: CallSpec, msg: Anthropic.Message): UsageRecord {
    const u = msg.usage;
    const tokens = {
      input_tokens: u.input_tokens ?? 0,
      output_tokens: u.output_tokens ?? 0,
      cache_read_input_tokens: u.cache_read_input_tokens ?? 0,
      cache_creation_input_tokens: u.cache_creation_input_tokens ?? 0,
    };
    const rec: UsageRecord = { ts: new Date().toISOString(), fn: spec.fn, model: spec.model, ...tokens, usd: costUsd(spec.model, tokens), ms: this.ms.get(msg), game: spec.meta?.game, turn: spec.meta?.turn };
    this.opts.onUsage?.(rec);
    return rec;
  }
}
