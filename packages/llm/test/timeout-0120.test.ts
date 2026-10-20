// Spec 0.12.0 ia-4: the long calls wait 180 s at the API; the backend honours the wait of each call.
import { describe, expect, it } from 'vitest';
import * as z from 'zod/v4';
import { AnthropicBackend, FN_CONFIG } from '../src';

describe('ia-4 — a wait per function', () => {
  it('the Director, the war commission, the minutes and the Session wait 180 s; the others keep the default', () => {
    for (const fn of ['director.propose', 'war.commission', 'cabinet.minutes', 'director.advisor'] as const) expect(FN_CONFIG[fn].timeoutMs).toBe(180_000);
    expect(FN_CONFIG.audience.timeoutMs).toBeUndefined();
  });

  it('the backend gives up after the call\'s own wait, and says how long it waited', async () => {
    const hang: typeof fetch = (_u, init) =>
      new Promise((_res, rej) => {
        init?.signal?.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      });
    const be = new AnthropicBackend({ apiKey: 'test', fetch: hang, timeoutMs: 60_000 });
    const spec = { fn: 'x', model: 'claude-haiku-4-5', prompt: { fn: 'x', promptVersion: 'x/v1', system: [], messages: [{ role: 'user' as const, content: 'oi' }] }, schema: z.object({}), maxTokens: 10, timeoutMs: 1500 };
    await expect(be.call(spec)).rejects.toMatchObject({ code: 'timeout', message: expect.stringMatching(/\(2 s\)/) });
  });
});
