// Typed RPC client for the engine worker. Every GameHost method becomes an async call.
import type { GameHost } from '@mp/engine';

type AsyncHost = { [K in keyof GameHost]: GameHost[K] extends (...a: infer A) => infer R ? (...a: A) => Promise<Awaited<R>> : never };

export function createEngine(): AsyncHost {
  const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
  let next = 1;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if (e.data.ok) p.resolve(e.data.result);
    else p.reject(new Error(e.data.error));
  };
  // the engine worker failed (it did not load, or the browser stopped it): every call says so instead of waiting forever
  let dead: string | undefined;
  worker.onerror = (e) => {
    dead = `O motor do jogo parou: ${e.message || 'o navegador encerrou o processo'}.`;
    for (const p of pending.values()) p.reject(new Error(dead));
    pending.clear();
  };
  return new Proxy({} as AsyncHost, {
    get(_t, method: string) {
      return (...args: unknown[]) =>
        new Promise((resolve, reject) => {
          if (dead) return reject(new Error(dead));
          const id = next++;
          pending.set(id, { resolve, reject });
          worker.postMessage({ id, method, args });
        });
    },
  });
}

export type Engine = AsyncHost;
