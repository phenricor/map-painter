/// <reference lib="webworker" />
// The engine runs here so the UI never blocks while turns advance (docs/01 § 3).
import { GameHost } from '@mp/engine';

const host = new GameHost();

type Req = { id: number; method: string; args: unknown[] };

self.onmessage = (e: MessageEvent<Req>) => {
  const { id, method, args } = e.data;
  try {
    const fn = (host as unknown as Record<string, (...a: unknown[]) => unknown>)[method];
    if (typeof fn !== 'function') throw new Error(`Método desconhecido: ${method}`);
    const result = fn.apply(host, args);
    (self as unknown as Worker).postMessage({ id, ok: true, result });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: (err as Error).message ?? String(err) });
  }
};
