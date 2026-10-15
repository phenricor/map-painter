// LLM backend that runs each call through the local Claude Code CLI (`claude -p`), so a Claude subscription
// can power the game instead of an API key (docs/DECISIONS.md "Backend claude -p").
//
// Every call is stateless and self-contained, like the API backend: the full harness (our system prompt,
// replacing Claude Code's own), the engine-built context and the campaign memory travel in the call itself.
// Nothing is read from or written to a Claude Code session:
//   --system-prompt-file   replaces the default coding-assistant prompt with the game's prompt
//   --no-session-persistence, isolated empty cwd   no transcript, no CLAUDE.md, no project settings
//   --tools "" / --disallowedTools mcp__* / --strict-mcp-config   no tools, no MCP servers
//   --json-schema + --output-format stream-json --verbose   structured output (validated again with zod upstream);
//      the stream's events (thoughts, tool calls and results, each timed on arrival) feed the audit (0.19.0 aud-1)
// Flags an older CLI does not know are dropped once (feature detection by rejection) and the call retried.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { LlmCallError, clipStep, stepsOfContent, supportsAdaptiveThinking, supportsEffort, type CallSpec, type LlmBackend, type LlmStep, type RawResult } from '../client';
import { toOutputSchema } from '../json-schema';
import type { UsageRecord } from '../pricing';
import type { ChatMessage } from '../prompts/types';
import { worldMcp } from './world-mcp';

export interface ClaudeCliOptions {
  /** executable (MP_CLAUDE_BIN), default `claude` */
  bin?: string;
  /** working directory for the child; an empty directory so no CLAUDE.md or project settings load */
  cwd?: string;
  /** per call, default 180 s (the CLI starts a process per call) */
  timeoutMs?: number;
  onUsage?: (u: UsageRecord) => void;
  /** model id → CLI --model value; default passes the id through */
  modelFor?: (model: string) => string;
  /** extra args appended to every call (MP_CLAUDE_ARGS, space-separated) */
  extraArgs?: string[];
  /** keep ANTHROPIC_API_KEY in the child env (off by default so the subscription login is used) */
  keepApiKey?: boolean;
  /** test hook */
  spawnImpl?: (cmd: string, args: string[], opts: { cwd: string; env: NodeJS.ProcessEnv }) => ChildProcessWithoutNullStreams;
}

/** Flags that are optional for correctness; dropped if the installed CLI rejects them. */
const OPTIONAL_FLAGS = ['--permission-prompts', '--disable-slash-commands', '--strict-mcp-config', '--mcp-config', '--effort', '--tools', '--disallowedTools', '--allowedTools', '--max-turns'];

/** What the CLI prints with --output-format json (fields we use). */
interface CliResult {
  type?: string;
  subtype?: string;
  is_error?: boolean;
  result?: string;
  structured_output?: unknown;
  total_cost_usd?: number;
  usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
  modelUsage?: Record<string, unknown>;
}

/**
 * One user turn from a multi-message prompt. With no session to resume, earlier turns (audience dialogue)
 * are replayed as a transcript inside the single prompt.
 */
export function flattenMessages(messages: ChatMessage[]): string {
  if (messages.length === 1) return messages[0].content;
  const earlier = messages.slice(0, -1).map((m) => `${m.role === 'user' ? '[INTERLOCUTOR]' : '[VOCÊ RESPONDEU]'}\n${m.content}`);
  const last = messages[messages.length - 1];
  return `[CONVERSA ATÉ AGORA]\n${earlier.join('\n\n')}\n\n[MENSAGEM ATUAL — responda a esta]\n${last.content}`;
}

const OUTPUT_RULE = `\n\n[SAÍDA]\nResponda somente com o objeto JSON pedido, que siga exatamente o schema fornecido. Nada antes nem depois do objeto.`;

/** First balanced JSON object in a text (the CLI's free-text `result` when structured output is absent). */
export function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(t);
  } catch {
    /* fall through */
  }
  const start = t.indexOf('{');
  if (start < 0) throw new Error('sem objeto JSON');
  let depth = 0;
  let inStr = false;
  for (let i = start; i < t.length; i++) {
    const ch = t[i];
    if (inStr) {
      if (ch === '\\') i++;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return JSON.parse(t.slice(start, i + 1));
  }
  throw new Error('JSON incompleto');
}

/**
 * The system text for the CLI. The blocks marked for the cache (the stable harness and world summary) come first;
 * the CLI's dynamic boundary after the last of them lets it cache that part apart from what changes per call.
 */
export function systemText(spec: Pick<CallSpec, 'prompt'>): string {
  const blocks = spec.prompt.system;
  const last = blocks.map((b) => !!b.cache_control).lastIndexOf(true);
  if (last < 0 || last === blocks.length - 1) return blocks.map((b) => b.text).join('\n\n');
  return [...blocks.slice(0, last + 1).map((b) => b.text), DYNAMIC_BOUNDARY, ...blocks.slice(last + 1).map((b) => b.text)].join('\n\n');
}
const DYNAMIC_BOUNDARY = '__SYSTEM_PROMPT_DYNAMIC_BOUNDARY__';

export class ClaudeCliBackend implements LlmBackend {
  readonly kind = 'claude-cli' as const;
  private bin: string;
  private cwd: string;
  private timeoutMs: number;
  /** flags this CLI rejected once; not sent again in this process */
  private dropped = new Set<string>();

  constructor(private opts: ClaudeCliOptions = {}) {
    this.bin = opts.bin ?? process.env.MP_CLAUDE_BIN ?? 'claude';
    this.cwd = opts.cwd ?? join(process.env.MP_HOME ?? join(homedir(), '.map-painter'), 'claude-cwd');
    mkdirSync(this.cwd, { recursive: true });
    this.timeoutMs = opts.timeoutMs ?? 180_000;
  }

  /** argv for one call (exported shape for tests). */
  buildArgs(spec: CallSpec, systemFile: string, mcp?: { config: string; allowed: string[] }): string[] {
    const model = this.opts.modelFor ? this.opts.modelFor(spec.model) : spec.model;
    const args: [string, ...string[]][] = [
      ['-p'],
      ['--output-format', 'stream-json'],
      ['--verbose'],
      ['--json-schema', JSON.stringify(toOutputSchema(spec.schema))],
      ['--system-prompt-file', systemFile],
      ['--model', model],
      ['--no-session-persistence'],
      // no tools: the call only writes. MP_CLAUDE_TOOLS overrides ("-" omits the flag) if a CLI version
      // needs a tool for structured output
      ...(this.toolsFlag() === undefined ? [] : [['--tools', this.toolsFlag()!] as [string, string]]),
      // map lookups (audiences): only our MCP server, only its tools
      ...(mcp ? [['--allowedTools', ...mcp.allowed] as [string, ...string[]]] : [['--disallowedTools', 'mcp__*'] as [string, string]]),
      ['--strict-mcp-config'],
      ['--mcp-config', mcp?.config ?? '{"mcpServers":{}}'],
      ['--disable-slash-commands'],
      ['--permission-prompts', 'none'],
      ['--max-turns', mcp ? '10' : '4'],
    ];
    // as in the API backend: effort only where the model takes it (not Haiku 4.5)
    if (spec.effort && supportsEffort(spec.model)) args.push(['--effort', spec.effort]);
    const out: string[] = [];
    for (const a of args) if (!this.dropped.has(a[0])) out.push(...a);
    out.push(...(this.opts.extraArgs ?? (process.env.MP_CLAUDE_ARGS ? process.env.MP_CLAUDE_ARGS.split(/\s+/).filter(Boolean) : [])));
    return out;
  }

  private toolsFlag(): string | undefined {
    const v = process.env.MP_CLAUDE_TOOLS;
    if (v === '-') return undefined;
    return v ?? '';
  }

  private env(spec?: CallSpec): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = {
      // 0.17.3 latency: no update checks, telemetry or feature-flag fetches on every process start
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1',
      // a structured output that misses the schema is retried here (zod retries once more upstream); the CLI's
      // default of 5 rounds made one slow call last minutes
      MAX_STRUCTURED_OUTPUT_RETRIES: '2',
      ...process.env,
    };
    if (spec) {
      // as in the API backend: thinking only for the calls that ask for it, on models that think adaptively;
      // the CLI thinks by default otherwise (Haiku included), which is most of a "fast" call's wait
      if (!spec.thinking || !supportsAdaptiveThinking(spec.model)) env.MAX_THINKING_TOKENS = '0';
      if (spec.maxTokens) env.CLAUDE_CODE_MAX_OUTPUT_TOKENS = String(spec.maxTokens);
    }
    // with an API key in the environment the CLI would bill the API instead of the subscription
    if (!this.opts.keepApiKey && process.env.MP_CLAUDE_KEEP_KEY !== '1') delete env.ANTHROPIC_API_KEY;
    delete env.ANTHROPIC_BASE_URL;
    return env;
  }

  private run(args: string[], stdin: string, spec?: CallSpec): Promise<{ code: number | null; stdout: string; stderr: string; lines: { t: number; line: string }[] }> {
    return new Promise((resolvePromise, reject) => {
      let child: ChildProcessWithoutNullStreams;
      try {
        child = this.opts.spawnImpl ? this.opts.spawnImpl(this.bin, args, { cwd: this.cwd, env: this.env(spec) }) : spawn(this.bin, args, { cwd: this.cwd, env: this.env(spec), stdio: 'pipe' });
      } catch (e) {
        reject(new LlmCallError('api', `não foi possível iniciar "${this.bin}": ${(e as Error).message}`, 503));
        return;
      }
      let stdout = '';
      let stderr = '';
      let done = false;
      // aud-1: each stream event with the time it arrived
      const t0 = Date.now();
      const lines: { t: number; line: string }[] = [];
      let partial = '';
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        child.kill('SIGINT');
        setTimeout(() => child.kill('SIGTERM'), 2000).unref?.();
        reject(new LlmCallError('timeout', `claude -p não respondeu em ${Math.round(this.timeoutMs / 1000)} s`));
      }, this.timeoutMs);
      child.stdout.on('data', (d: Buffer) => {
        const text = d.toString('utf8');
        stdout += text;
        const parts = (partial + text).split('\n');
        partial = parts.pop() ?? '';
        for (const l of parts) if (l.trim()) lines.push({ t: Date.now() - t0, line: l });
      });
      child.stderr.on('data', (d: Buffer) => (stderr += d.toString('utf8')));
      child.on('error', (e: NodeJS.ErrnoException) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(new LlmCallError('api', e.code === 'ENOENT' ? `"${this.bin}" não encontrado; instale o Claude Code ou defina MP_CLAUDE_BIN` : e.message, 503));
      });
      child.on('close', (code) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (partial.trim()) lines.push({ t: Date.now() - t0, line: partial });
        resolvePromise({ code, stdout, stderr, lines });
      });
      child.stdin.on('error', () => undefined);
      child.stdin.end(stdin);
    });
  }

  async call(spec: CallSpec): Promise<RawResult> {
    const dir = mkdtempSync(join(tmpdir(), 'mp-claude-'));
    const systemFile = join(dir, 'system.txt');
    writeFileSync(systemFile, systemText(spec) + OUTPUT_RULE, 'utf8');
    const stdin = flattenMessages(spec.prompt.messages);
    const mcp = spec.tools ? await worldMcp(spec.tools, join(dir, 'mapa-mcp.cjs'), (p, t) => writeFileSync(p, t, 'utf8')) : undefined;
    try {
      for (let attempt = 0; attempt <= OPTIONAL_FLAGS.length; attempt++) {
        const args = this.buildArgs(spec, systemFile, mcp);
        const t0 = Date.now();
        const r = await this.run(args, stdin, spec);
        const unknown = /unknown option '([^']+)'|unknown option "([^"]+)"|Unknown option:? ['"]?(--[\w-]+)/i.exec(r.stderr + r.stdout);
        const flag = unknown ? unknown[1] ?? unknown[2] ?? unknown[3] : undefined;
        if (r.code !== 0 && flag && OPTIONAL_FLAGS.includes(flag) && !this.dropped.has(flag)) {
          this.dropped.add(flag);
          continue;
        }
        return this.parse(spec, r, Date.now() - t0);
      }
      throw new LlmCallError('api', 'claude -p recusou os parâmetros');
    } finally {
      mcp?.release();
      rmSync(dir, { recursive: true, force: true });
    }
  }

  /** aud-1: the stream's events as audit steps — a model turn timed from the event before it, a tool from its call */
  private traceOf(lines: { t: number; line: string }[]): LlmStep[] {
    const out: LlmStep[] = [];
    let prev = 0;
    const calls = new Map<string, { name: string; t: number }>();
    for (const { t, line } of lines) {
      let ev: { type?: string; message?: { content?: unknown; usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number }; model?: string } };
      try {
        ev = JSON.parse(line);
      } catch {
        continue;
      }
      const content = Array.isArray(ev.message?.content) ? (ev.message!.content as { type: string; [k: string]: unknown }[]) : [];
      if (ev.type === 'system' && !out.length) out.push({ kind: 'note', t: 0, ms: t, name: 'claude -p iniciado' });
      else if (ev.type === 'assistant') {
        const u = ev.message?.usage;
        out.push({ kind: 'model', t: prev, ms: t - prev, name: ev.message?.model, ...(u ? { tokens: { in: u.input_tokens ?? 0, out: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0 } } : {}) });
        out.push(...stepsOfContent(content, t));
        for (const b of content) if (b.type === 'tool_use') calls.set(String(b.id), { name: String(b.name), t });
      } else if (ev.type === 'user') {
        for (const b of content) {
          if (b.type !== 'tool_result') continue;
          const c = calls.get(String(b.tool_use_id));
          const text = typeof b.content === 'string' ? b.content : Array.isArray(b.content) ? (b.content as { text?: string }[]).map((x) => x.text ?? '').join('') : JSON.stringify(b.content ?? '');
          out.push({ kind: 'tool_result', t: c?.t ?? t, ms: c ? t - c.t : undefined, name: c?.name, chars: text.length, text: clipStep(text) });
        }
      }
      prev = t;
    }
    return out;
  }

  private parse(spec: CallSpec, r: { code: number | null; stdout: string; stderr: string; lines?: { t: number; line: string }[] }, ms?: number): RawResult {
    let res: CliResult;
    try {
      // the stream's last "result" event (with --output-format json, the only line)
      const all = r.stdout.trim().split('\n').filter(Boolean);
      const last = [...all].reverse().find((l) => /"type"\s*:\s*"result"/.test(l)) ?? all.pop() ?? '';
      res = JSON.parse(last) as CliResult;
    } catch {
      const why = (r.stderr || r.stdout).trim().split('\n').slice(-3).join(' ').slice(0, 400);
      throw new LlmCallError('api', `claude -p saiu com código ${r.code}: ${why || 'sem saída'}`);
    }
    const usage = this.recordUsage(spec, res, ms);
    if (res.is_error || (res.subtype && res.subtype !== 'success')) {
      const msg = String(res.result ?? res.subtype ?? 'erro');
      if (/max.?turns/i.test(res.subtype ?? '')) throw new LlmCallError('no_output', 'claude -p esgotou os turnos sem resposta');
      if (/log ?in|auth|credential|401/i.test(msg)) throw new LlmCallError('no_key', `claude -p sem login: ${msg.slice(0, 200)} (rode \`claude\` uma vez e entre com sua conta)`, 503);
      throw new LlmCallError('api', `claude -p: ${msg.slice(0, 300)}`);
    }
    const model = Object.keys(res.modelUsage ?? {})[0] ?? spec.model;
    const trace = this.traceOf(r.lines ?? []);
    if (res.structured_output !== undefined && res.structured_output !== null) return { output: res.structured_output, model, usage, trace };
    if (typeof res.result === 'string' && res.result.trim()) {
      try {
        return { output: extractJson(res.result), model, usage, trace };
      } catch {
        return { output: res.result, unparsed: true, model, usage, trace };
      }
    }
    throw new LlmCallError('no_output', 'claude -p respondeu sem conteúdo');
  }

  private recordUsage(spec: CallSpec, res: CliResult, ms?: number): UsageRecord {
    const u = res.usage ?? {};
    const rec: UsageRecord = {
      ts: new Date().toISOString(),
      fn: spec.fn,
      model: spec.model,
      input_tokens: u.input_tokens ?? 0,
      output_tokens: u.output_tokens ?? 0,
      cache_read_input_tokens: u.cache_read_input_tokens ?? 0,
      cache_creation_input_tokens: u.cache_creation_input_tokens ?? 0,
      // covered by the subscription: nothing is billed per call; keep the CLI's estimate for reference
      usd: 0,
      estimatedUsd: typeof res.total_cost_usd === 'number' ? res.total_cost_usd : undefined,
      backend: 'claude-cli',
      ms,
      game: spec.meta?.game,
      turn: spec.meta?.turn,
    };
    this.opts.onUsage?.(rec);
    return rec;
  }
}
