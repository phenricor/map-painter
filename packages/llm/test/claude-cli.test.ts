// `claude -p` backend: every call is self-contained (game system prompt, engine context, campaign memory),
// with no session, tools or MCP. Runs against a stand-in `claude` script; no real CLI is invoked.
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { LlmCallError, audienceReply, chronicleChapter, type CallSpec } from '../src';
import { ClaudeCliBackend, extractJson, flattenMessages, systemText } from '../src/node/claude-cli';
import { AudienceReplySchema } from '../src/schemas';
import { newHost } from './helpers';

let dir: string;
let bin: string;
const log = () => JSON.parse(readFileSync(join(dir, 'calls.json'), 'utf8')) as { args: string[]; stdin: string; system: string; env: Record<string, string | undefined>; cwd: string }[];

// The stand-in records argv, stdin, the system prompt file and env, then answers per FAKE_CLAUDE_MODE.
const SCRIPT = `#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
let stdin = '';
process.stdin.on('data', (d) => (stdin += d));
process.stdin.on('end', () => {
  const logFile = path.join(process.env.FAKE_CLAUDE_DIR, 'calls.json');
  const calls = fs.existsSync(logFile) ? JSON.parse(fs.readFileSync(logFile, 'utf8')) : [];
  const sp = args.indexOf('--system-prompt-file');
  calls.push({ args, stdin, system: sp >= 0 ? fs.readFileSync(args[sp + 1], 'utf8') : '', env: { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY }, cwd: process.cwd() });
  fs.writeFileSync(logFile, JSON.stringify(calls));
  const mode = process.env.FAKE_CLAUDE_MODE || 'structured';
  const usage = { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  const reply = { reply: 'Senhor enviado, Paris não esquece quem a ajuda.', delta: 2, reason: 'oferta concreta', asks: [], mood: 'cordial', argumentTags: ['crimea'], memory: [{ scope: 'thread', text: 'O enviado sugeriu tropas para a Crimeia.' }] };
  if (mode === 'old-cli' && args.includes('--permission-prompts')) {
    process.stderr.write("error: unknown option '--permission-prompts'\\n");
    process.exit(1);
  }
  if (mode === 'auth') {
    process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: 'Not logged in · Please run /login' }));
    process.exit(1);
  }
  if (mode === 'text') {
    process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'Aqui está:\\n\`\`\`json\\n' + JSON.stringify({ title: 'O ano das barricadas', prose: 'Texto do capítulo.', memory: [] }) + '\\n\`\`\`', total_cost_usd: 0.02, usage }));
    return;
  }
  process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: '', structured_output: reply, total_cost_usd: 0.031, usage, modelUsage: { 'claude-sonnet-5-5': {} } }));
});
`;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'mp-fake-claude-'));
  bin = join(dir, 'claude');
  writeFileSync(bin, SCRIPT);
  chmodSync(bin, 0o755);
  process.env.FAKE_CLAUDE_DIR = dir;
});
afterEach(() => {
  writeFileSync(join(dir, 'calls.json'), '[]');
  delete process.env.FAKE_CLAUDE_MODE;
});

function backend(usage: unknown[] = []) {
  return new ClaudeCliBackend({ bin, cwd: join(dir, 'cwd'), timeoutMs: 20_000, onUsage: (u) => usage.push(u) });
}

describe('claude -p backend', () => {
  it('sends a self-contained call: game system prompt, transcript on stdin, schema, no session/tools/MCP, no API key', async () => {
    process.env.ANTHROPIC_API_KEY = 'sk-should-not-leak';
    const host = newHost('SAR');
    const ch = Object.values(host.state.characters).find((c) => c.state === 'FRA' && !c.died)!;
    host.act({ type: 'memory.note', notes: [{ scope: 'state:FRA', text: 'Paris espera tropas piemontesas na Crimeia.' }] });
    const context = host.audienceContext('FRA', 'alliance', ch.id);
    const usage: unknown[] = [];
    const r = await audienceReply(backend(usage), { context: context as never, history: [{ who: 'me', text: 'Majestade, o Piemonte deseja sua amizade.' }, { who: 'them', text: 'Amizade custa caro, senhor.' }], message: 'Oferecemos quinze mil homens.' });
    delete process.env.ANTHROPIC_API_KEY;
    expect(r.value.delta).toBe(2);
    expect(r.value.memory?.[0].scope).toBe('thread');
    const [call] = log();
    for (const f of ['-p', '--no-session-persistence', '--strict-mcp-config', '--disable-slash-commands']) expect(call.args).toContain(f);
    expect(call.args[call.args.indexOf('--output-format') + 1]).toBe('stream-json');
    expect(call.args).toContain('--verbose');
    expect(call.args[call.args.indexOf('--tools') + 1]).toBe('');
    expect(JSON.parse(call.args[call.args.indexOf('--json-schema') + 1]).type).toBe('object');
    // the harness travels with the call: system prompt replaced, campaign memory inside it
    expect(call.system).toContain('Você dá voz a estadistas');
    expect(call.system).toContain('Paris espera tropas piemontesas');
    expect(call.system).toContain('[MEMÓRIA]');
    // no session: earlier turns are replayed as a transcript
    expect(call.stdin).toContain('[CONVERSA ATÉ AGORA]');
    expect(call.stdin).toContain('Amizade custa caro');
    expect(call.stdin).toContain('quinze mil homens');
    expect(call.env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(call.cwd).toBe(join(dir, 'cwd'));
    expect(usage).toHaveLength(1);
    expect((usage[0] as { usd: number; estimatedUsd: number }).usd).toBe(0);
    expect((usage[0] as { estimatedUsd: number }).estimatedUsd).toBeCloseTo(0.031);
  });

  it('falls back to the JSON inside the text result when there is no structured output', async () => {
    process.env.FAKE_CLAUDE_MODE = 'text';
    const host = newHost('SAR');
    host.advance(12);
    const r = await chronicleChapter(backend(), { payload: { year: 1840, log: ['jan 1840: algo'], state: 'Sardenha-Piemonte' } });
    expect(r.value.title).toBe('O ano das barricadas');
  });

  it('drops a flag an older CLI rejects and retries once', async () => {
    process.env.FAKE_CLAUDE_MODE = 'old-cli';
    const b = backend();
    const spec: CallSpec = { fn: 'audience', model: 'claude-sonnet-5-5', prompt: { fn: 'audience', promptVersion: 'x', system: [{ type: 'text', text: 's' }], messages: [{ role: 'user', content: 'oi' }] }, schema: AudienceReplySchema, maxTokens: 100 };
    const r = await b.call(spec);
    expect((r.output as { delta: number }).delta).toBe(2);
    const calls = log();
    expect(calls).toHaveLength(2);
    expect(calls[1].args).not.toContain('--permission-prompts');
    await b.call(spec);
    expect(log()).toHaveLength(3);
  });

  it('a missing login becomes a clear no_key error', async () => {
    process.env.FAKE_CLAUDE_MODE = 'auth';
    const spec: CallSpec = { fn: 'audience', model: 'claude-sonnet-5-5', prompt: { fn: 'audience', promptVersion: 'x', system: [{ type: 'text', text: 's' }], messages: [{ role: 'user', content: 'oi' }] }, schema: AudienceReplySchema, maxTokens: 100 };
    await expect(backend().call(spec)).rejects.toMatchObject({ code: 'no_key' });
  });

  it('a missing executable is reported, not thrown raw', async () => {
    const b = new ClaudeCliBackend({ bin: join(dir, 'nope'), cwd: join(dir, 'cwd') });
    const spec: CallSpec = { fn: 'audience', model: 'm', prompt: { fn: 'audience', promptVersion: 'x', system: [], messages: [{ role: 'user', content: 'oi' }] }, schema: AudienceReplySchema, maxTokens: 10 };
    await expect(b.call(spec)).rejects.toBeInstanceOf(LlmCallError);
  });

  it('0.17.3 latency: Haiku gets no effort and no thinking; the stable system part sits before the dynamic boundary', () => {
    const b = new ClaudeCliBackend({ cwd: join(dir, 'cwd') });
    const spec = (model: string, thinking: boolean) =>
      ({ fn: 'director.intervene', model, maxTokens: 14000, effort: 'high', thinking, schema: AudienceReplySchema, prompt: { fn: 'x', system: [{ type: 'text', text: 'ESTÁVEL', cache_control: { type: 'ephemeral' } }, { type: 'text', text: 'DINÂMICO' }], messages: [{ role: 'user', content: 'oi' }] } }) as unknown as CallSpec;
    expect(b.buildArgs(spec('claude-haiku-4-5', true), 's.txt')).not.toContain('--effort');
    expect(b.buildArgs(spec('claude-opus-5-5', true), 's.txt')).toContain('--effort');
    const env = (s: CallSpec) => (b as unknown as { env: (s: CallSpec) => NodeJS.ProcessEnv }).env(s);
    expect(env(spec('claude-haiku-4-5', true)).MAX_THINKING_TOKENS).toBe('0');
    expect(env(spec('claude-opus-5-5', true)).MAX_THINKING_TOKENS).not.toBe('0');
    expect(env(spec('claude-opus-5-5', false)).MAX_THINKING_TOKENS).toBe('0');
    expect(env(spec('claude-opus-5-5', true)).CLAUDE_CODE_MAX_OUTPUT_TOKENS).toBe('14000');
    const text = systemText(spec('claude-haiku-4-5', false));
    expect(text.indexOf('ESTÁVEL')).toBeLessThan(text.indexOf('__SYSTEM_PROMPT_DYNAMIC_BOUNDARY__'));
    expect(text.indexOf('__SYSTEM_PROMPT_DYNAMIC_BOUNDARY__')).toBeLessThan(text.indexOf('DINÂMICO'));
  });

  it('helpers: transcript flattening and JSON extraction', () => {
    expect(flattenMessages([{ role: 'user', content: 'só isto' }])).toBe('só isto');
    expect(extractJson('texto {"a": {"b": "}"}} fim')).toEqual({ a: { b: '}' } });
    expect(() => extractJson('nada aqui')).toThrow();
  });
});
