// Spec 0.10.1 ia-2: an LLM call that survives the phone switching apps. The system cuts the page's connection when
// it goes to the background; the server keeps writing the answer and stores it under the call's id (x-mp-req). A
// network failure while the page is hidden, or right after it comes back, is repeated with the same id once the page
// is visible again, and the stored answer arrives. A cancel by the player (AbortError) is never repeated.

export interface ResumableEnv {
  fetch: typeof fetch;
  /** true while the page is hidden */
  hidden: () => boolean;
  /** when the page was last hidden (ms), 0 if never */
  lastHidden: () => number;
  /** resolves when the page is visible */
  visible: () => Promise<void>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

export interface ResumableResult {
  res: Response;
  text: string;
  /** the call was repeated after the page was hidden */
  resumed: boolean;
}

/** a failure counts as "the page went away" if it happened hidden or within this long of coming back */
export const HIDDEN_GRACE_MS = 20_000;
const MAX_TRIES = 4;
const MAX_MS = 180_000;

let seq = 0;
/** an id for one call (not crypto.randomUUID: it is missing on a phone reaching the game over plain http) */
export function requestId(): string {
  seq = (seq + 1) % 1e6;
  return `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}-${seq}`;
}

const isAbort = (e: unknown) => (e as { name?: string })?.name === 'AbortError';

export function browserEnv(): ResumableEnv {
  return {
    fetch: (...a) => fetch(...a),
    hidden: () => document.visibilityState === 'hidden',
    lastHidden: () => lastHiddenAt,
    visible: () =>
      document.visibilityState === 'visible'
        ? Promise.resolve()
        : new Promise((r) => {
            const on = () => {
              if (document.visibilityState !== 'visible') return;
              document.removeEventListener('visibilitychange', on);
              r();
            };
            document.addEventListener('visibilitychange', on);
          }),
    now: () => Date.now(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  };
}

let lastHiddenAt = 0;
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') lastHiddenAt = Date.now();
  });
  window.addEventListener('pagehide', () => (lastHiddenAt = Date.now()));
}

/** POSTs `init` to `url` under the id `id`, repeating a call the page's hiding cut off; reads the body inside the
 *  retry (the cut can come while the answer is arriving). `onResume` runs once, when the first repeat waits. */
export async function postResumable(url: string, init: RequestInit, id: string, env: ResumableEnv, onResume?: () => void): Promise<ResumableResult> {
  const t0 = env.now();
  let resumed = false;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await env.fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), 'x-mp-req': id } });
      const text = await res.text();
      return { res, text, resumed };
    } catch (e) {
      if (isAbort(e) || init.signal?.aborted) throw e;
      const away = env.hidden() || (env.lastHidden() > 0 && env.now() - env.lastHidden() < HIDDEN_GRACE_MS);
      if (!away || attempt >= MAX_TRIES || env.now() - t0 > MAX_MS) {
        if (resumed || away) (e as { pageAway?: boolean }).pageAway = true;
        throw e;
      }
      if (!resumed) onResume?.();
      resumed = true;
      await env.visible();
      await env.sleep(400 * attempt);
    }
  }
}
