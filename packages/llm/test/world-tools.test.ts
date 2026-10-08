// Map lookup tools for audiences (docs/05): answers from the engine's facts, the API tool loop, and the MCP server
// the claude -p backend starts — all offline.
import { describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { WorldFacts } from '@mp/shared';
import { AnthropicBackend, WORLD_TOOLS, runWorldTool } from '../src';
import { worldMcp } from '../src/node/world-mcp';
import { runStructured } from '../src/functions';
import { AudienceReplySchema } from '../src/schemas';

const WORLD: WorldFacts = {
  date: 'março de 1871',
  states: [
    { id: 'GBR', name: 'Reino Unido', tier: 'great_power', government: 'monarquia parlamentar', ruler: 'Vitória', capital: 'Londres', provinces: 30, allies: [], atWarWith: [] },
    { id: 'IRL', name: 'Irlanda', tier: 'minor', government: 'república', capital: 'Dublin', provinces: 4, allies: ['FRA'], atWarWith: [] },
    { id: 'FRA', name: 'França', tier: 'great_power', government: 'república', capital: 'Paris', provinces: 40, allies: ['IRL'], atWarWith: [] },
  ],
  provinces: [
    ['PROV_DUBLIN', 'Dublin', 'Leinster, Irlanda', 'IRL', '', 'irish'],
    ['PROV_LONDON', 'Londres', 'Grande Londres', 'GBR', '', 'english'],
  ],
  gone: { SAR: 'Sardenha' },
};

describe('world tools', () => {
  it('a state: sovereignty, allies and provinces from the facts, not from memory', () => {
    const t = runWorldTool(WORLD, 'consultar_estado', { estado: 'Irlanda' });
    expect(t).toMatch(/independente/);
    expect(t).toMatch(/França/);
    expect(runWorldTool(WORLD, 'consultar_estado', { estado: 'IRL' })).toMatch(/Irlanda \[IRL\]/);
    expect(runWorldTool(WORLD, 'consultar_estado', { estado: 'Sardenha' })).toMatch(/não existe mais/);
    expect(runWorldTool(WORLD, 'consultar_provincia', { provincia: 'dublin' })).toMatch(/pertence a Irlanda/);
  });

  it('API backend: the model calls a tool, gets the answer, then replies', async () => {
    const bodies: Record<string, unknown>[] = [];
    const reply = { reply: 'A Irlanda é um Estado soberano, senhor.', delta: 1, reason: 'fato', asks: [], mood: 'neutral', argumentTags: [] };
    const answers = [
      { content: [{ type: 'tool_use', id: 'tu1', name: 'consultar_estado', input: { estado: 'Irlanda' } }], stop_reason: 'tool_use' },
      { content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn' },
    ];
    const f = (async (_u: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      const a = answers[bodies.length - 1];
      return new Response(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 }, ...a }), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    const be = new AnthropicBackend({ apiKey: 'test', fetch: f });
    const prompt = { fn: 'audience', promptVersion: 't', system: [{ type: 'text' as const, text: 'x' }], messages: [{ role: 'user' as const, content: 'A Irlanda é sua?' }] };
    const r = await runStructured(be, 'audience', prompt, AudienceReplySchema, 'claude-sonnet-5-5', {}, 0, { defs: WORLD_TOOLS, run: (n, i) => runWorldTool(WORLD, n, i) });
    expect(r.value.delta).toBe(1);
    expect(bodies).toHaveLength(2);
    expect((bodies[0].tools as { name: string }[]).map((t) => t.name)).toContain('consultar_estado');
    const second = bodies[1].messages as { role: string; content: unknown }[];
    const result = (second[second.length - 1].content as { type: string; content: string }[])[0];
    expect(result.type).toBe('tool_result');
    expect(result.content).toMatch(/independente/);
  });

  it('claude -p: the MCP server lists the tools and answers a call over stdio', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mp-mcp-test-'));
    const m = await worldMcp({ defs: WORLD_TOOLS, run: (n, i) => runWorldTool(WORLD, n, i) }, join(dir, 'mapa-mcp.cjs'), (p, t) => writeFileSync(p, t, 'utf8'));
    const cfg = JSON.parse(m.config).mcpServers.mapa as { command: string; args: string[] };
    expect(m.allowed).toEqual(['mcp__mapa__consultar_estado', 'mcp__mapa__consultar_provincia']);
    const child = spawn(cfg.command, cfg.args, { stdio: 'pipe' });
    const lines: Record<string, unknown>[] = [];
    let buf = '';
    child.stdout.on('data', (d: Buffer) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        lines.push(JSON.parse(buf.slice(0, i)));
        buf = buf.slice(i + 1);
      }
    });
    const send = (o: unknown) => child.stdin.write(JSON.stringify(o) + '\n');
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'consultar_provincia', arguments: { provincia: 'Dublin' } } });
    for (let t = 0; t < 100 && lines.length < 3; t++) await new Promise((r) => setTimeout(r, 30));
    child.kill();
    m.release();
    const byId = (id: number) => lines.find((l) => l.id === id) as { result: Record<string, unknown> };
    expect((byId(1).result.serverInfo as { name: string }).name).toBe('mapa');
    expect((byId(2).result.tools as unknown[]).length).toBe(2);
    expect(((byId(3).result.content as { text: string }[])[0]).text).toMatch(/pertence a Irlanda/);
  });
});
