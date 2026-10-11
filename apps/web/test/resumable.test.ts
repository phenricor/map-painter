// Spec 0.10.1 ia-2: an LLM call cut off by the page going to the background is repeated with the same id.
import { describe, expect, it } from 'vitest';
import { postResumable, type ResumableEnv } from '../src/lib/resumable';

function env(o: { hidden: boolean; fails: (Error | null)[] }) {
  const seen: string[] = [];
  let i = 0;
  let hidden = o.hidden;
  const e: ResumableEnv = {
    fetch: (async (_u: string, init: RequestInit) => {
      seen.push((init.headers as Record<string, string>)['x-mp-req']);
      const f = o.fails[i++];
      if (f) throw f;
      return new Response('{"ok":true}', { status: 200 });
    }) as unknown as typeof fetch,
    hidden: () => hidden,
    lastHidden: () => (o.hidden ? Date.now() : 0),
    visible: async () => {
      hidden = false;
    },
    now: () => Date.now(),
    sleep: async () => {},
  };
  return { e, seen };
}

describe('ia-2 the client resumes', () => {
  it('a network failure while hidden is repeated with the same id when the page is back', async () => {
    const { e, seen } = env({ hidden: true, fails: [new TypeError('Load failed')] });
    let told = 0;
    const r = await postResumable('/api/llm/audience', { method: 'POST' }, 'abc', e, () => told++);
    expect(r.text).toBe('{"ok":true}');
    expect(r.resumed).toBe(true);
    expect(seen).toEqual(['abc', 'abc']);
    expect(told).toBe(1);
  });

  it('a cancel by the player is not repeated', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    const { e, seen } = env({ hidden: true, fails: [abort] });
    await expect(postResumable('/x', { method: 'POST' }, 'abc', e)).rejects.toThrow('aborted');
    expect(seen).toHaveLength(1);
  });

  it('a failure with the page in view is an error at once (no repeat)', async () => {
    const { e, seen } = env({ hidden: false, fails: [new TypeError('Failed to fetch')] });
    await expect(postResumable('/x', { method: 'POST' }, 'abc', e)).rejects.toThrow('Failed to fetch');
    expect(seen).toHaveLength(1);
  });

  it('gives up after 4 tries and marks the error as the page being away (ia-3: it does not count as "IA caiu")', async () => {
    const f = () => new TypeError('Load failed');
    const { e, seen } = env({ hidden: true, fails: [f(), f(), f(), f(), f()] });
    const err = await postResumable('/x', { method: 'POST' }, 'abc', e).catch((x) => x);
    expect(seen).toHaveLength(4);
    expect((err as { pageAway?: boolean }).pageAway).toBe(true);
  });
});
