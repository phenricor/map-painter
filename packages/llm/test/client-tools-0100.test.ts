// spec 0.10.0 llm-3: the client-side tool loop. The call pauses when the model asks for a tool, with the calls and
// an opaque transcript; it resumes with the results; after the last round the model must answer (tool_choice none).
import { describe, expect, it } from 'vitest';
import { AnthropicBackend, MAX_CLIENT_HOPS } from '../src/client';
import { runStructured } from '../src/functions';
import { AudienceReplySchema } from '../src/schemas';

const DEFS = [{ name: 'estado', description: 'situação de um Estado', input_schema: { type: 'object' as const, properties: { estado: { type: 'string' } }, required: ['estado'] } }];
const reply = { reply: 'A Irlanda é soberana, senhor.', delta: 1, reason: 'fato', asks: [], mood: 'neutral', argumentTags: [] };
const prompt = { fn: 'audience', promptVersion: 't', system: [{ type: 'text' as const, text: 'x' }], messages: [{ role: 'user' as const, content: 'A Irlanda é sua?' }] };

function mockApi(answers: Record<string, unknown>[]) {
  const bodies: Record<string, unknown>[] = [];
  const f = (async (_url: unknown, init?: { body?: unknown }) => {
    bodies.push(JSON.parse(String(init?.body)));
    const a = answers[Math.min(bodies.length - 1, answers.length - 1)];
    return new Response(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 }, ...a }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { be: new AnthropicBackend({ apiKey: 'test', fetch: f }), bodies };
}

describe('llm-3 client tools', () => {
  it('pauses with the calls, resumes with the results, then answers', async () => {
    const { be, bodies } = mockApi([
      { content: [{ type: 'tool_use', id: 'tu1', name: 'estado', input: { estado: 'IRL' } }], stop_reason: 'tool_use' },
      { content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn' },
    ]);
    const first = await runStructured(be, 'audience', prompt, AudienceReplySchema, 'claude-sonnet-5-5', {}, 0, undefined, { defs: DEFS });
    expect(first.pending?.calls).toEqual([{ id: 'tu1', name: 'estado', input: { estado: 'IRL' } }]);
    expect((bodies[0].tools as { name: string }[]).map((t) => t.name)).toEqual(['estado']);
    const second = await runStructured(be, 'audience', prompt, AudienceReplySchema, 'claude-sonnet-5-5', {}, 0, undefined, { defs: DEFS, transcript: first.pending!.transcript, results: [{ id: 'tu1', content: '{"id":"IRL","existe":true}' }] });
    expect(second.pending).toBeUndefined();
    expect(second.value.delta).toBe(1);
    const msgs = bodies[1].messages as { role: string; content: unknown }[];
    expect(msgs).toHaveLength(3);
    expect((msgs[2].content as { type: string; content: string }[])[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'tu1' });
  });

  it('after the last round the model must answer without tools', async () => {
    const { be, bodies } = mockApi([{ content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn' }]);
    const transcript: unknown[] = [];
    for (let i = 0; i < MAX_CLIENT_HOPS; i++) transcript.push({ role: 'assistant', content: [{ type: 'tool_use', id: `t${i}`, name: 'estado', input: {} }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: `t${i}`, content: '{}' }] });
    const r = await runStructured(be, 'audience', prompt, AudienceReplySchema, 'claude-sonnet-5-5', {}, 0, undefined, { defs: DEFS, transcript });
    expect(r.value.delta).toBe(1);
    expect(bodies[0].tool_choice).toEqual({ type: 'none' });
  });
});
