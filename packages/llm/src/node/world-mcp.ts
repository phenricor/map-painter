// Lookup tools for `claude -p` as a real MCP server (docs/05, world-tools.ts). The CLI starts a tiny stdio MCP
// server per call (plain JS written next to the call's system prompt); the server forwards each tool call over
// HTTP to an in-process endpoint of the game server, which answers from the facts that came with the request.
// So the facts live in one place (this process) and the MCP script carries no game logic.
import { createServer, type Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import type { CallTools } from '../client';

const pending = new Map<string, CallTools>();
let server: Server | undefined;
let port = 0;

/** starts (once) the loopback endpoint that runs tool calls for the MCP scripts */
async function ensureServer(): Promise<number> {
  if (server && port) return port;
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (d: Buffer) => (body += d.toString('utf8')));
    req.on('end', () => {
      try {
        const { call, name, input } = JSON.parse(body) as { call: string; name: string; input: Record<string, unknown> };
        const tools = pending.get(call);
        const text = tools ? tools.run(name, input ?? {}) : 'Conversa encerrada.';
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ text }));
      } catch (e) {
        res.writeHead(400);
        res.end(JSON.stringify({ text: `Erro: ${(e as Error).message}` }));
      }
    });
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
  server.unref();
  const addr = server.address();
  port = typeof addr === 'object' && addr ? addr.port : 0;
  return port;
}

/** MCP stdio server: newline-delimited JSON-RPC (initialize, tools/list, tools/call), no dependencies */
const SCRIPT = `
const http = require('node:http');
const [port, call, toolsJson] = process.argv.slice(2);
const tools = JSON.parse(toolsJson);
const send = (m) => process.stdout.write(JSON.stringify(m) + '\\n');
function ask(name, input) {
  return new Promise((resolve) => {
    const body = JSON.stringify({ call, name, input });
    const req = http.request({ host: '127.0.0.1', port: Number(port), method: 'POST', path: '/', headers: { 'content-type': 'application/json' } }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => { try { resolve(JSON.parse(d).text); } catch { resolve('Erro ao consultar o mapa.'); } });
    });
    req.on('error', () => resolve('Mapa indisponível.'));
    req.end(body);
  });
}
let buf = '';
process.stdin.on('data', async (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    if (m.id === undefined) continue;
    if (m.method === 'initialize') send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: (m.params && m.params.protocolVersion) || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'mapa', version: '1.0.0' } } });
    else if (m.method === 'tools/list') send({ jsonrpc: '2.0', id: m.id, result: { tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema })) } });
    else if (m.method === 'tools/call') {
      const text = await ask(m.params.name, m.params.arguments || {});
      send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: String(text) }] } });
    } else if (m.method === 'ping') send({ jsonrpc: '2.0', id: m.id, result: {} });
    else send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'method not found' } });
  }
});
`;

export const MCP_SERVER_NAME = 'mapa';

/**
 * Registers the tools of one call and returns the MCP config (JSON) and the allowed tool names for the CLI.
 * `release()` must be called when the call ends.
 */
export async function worldMcp(tools: CallTools, scriptPath: string, writeFile: (p: string, s: string) => void): Promise<{ config: string; allowed: string[]; release: () => void }> {
  const p = await ensureServer();
  const call = randomUUID();
  pending.set(call, tools);
  writeFile(scriptPath, SCRIPT);
  const config = JSON.stringify({ mcpServers: { [MCP_SERVER_NAME]: { command: process.execPath, args: [scriptPath, String(p), call, JSON.stringify(tools.defs)] } } });
  return { config, allowed: tools.defs.map((t) => `mcp__${MCP_SERVER_NAME}__${t.name}`), release: () => pending.delete(call) };
}
