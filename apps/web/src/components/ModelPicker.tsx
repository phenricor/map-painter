// Model choice per LLM function, from the settings or in the middle of a conversation, and a gentle way out
// when an answer takes too long (cancel, or retry with a faster model).
import { useEffect, useRef, useState } from 'react';
import type { Settings } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';

export type ModelFn = keyof Settings['models'];

export const MODELS: { id: string; label: string; note: string }[] = [
  { id: 'claude-opus-5-5', label: 'Opus', note: 'o mais capaz, mais lento' },
  { id: 'claude-sonnet-5-5', label: 'Sonnet', note: 'equilíbrio' },
  { id: 'claude-haiku-4-5', label: 'Haiku', note: 'o mais rápido' },
];
const FASTER: Record<string, string | undefined> = { 'claude-opus-5-5': 'claude-sonnet-5-5', 'claude-sonnet-5-5': 'claude-haiku-4-5' };

export function modelLabel(id: string): string {
  return MODELS.find((m) => m.id === id)?.label ?? id;
}
export function fasterModel(id: string): string | undefined {
  return FASTER[id];
}

/** The model currently set for a function (never 'off' while the AI is online). */
export function useModel(fn: ModelFn, fallback = 'claude-opus-5-5'): string {
  const g = useGame();
  const settings = useView((e) => e.settings(), [g.rev]);
  const m = settings?.models[fn] ?? (fn === 'advisor' ? settings?.models.director : undefined);
  return m && m !== 'off' ? m : fallback;
}

/** Writes the model of one function into the game settings (a logged action, like any setting). */
export function useSetModel() {
  const g = useGame();
  return async (fn: ModelFn, model: string) => {
    const s = await g.engine.settings();
    await g.act({ type: 'settings.set', settings: { models: { ...s.models, [fn]: model } } }, { quiet: true });
  };
}

/** Compact selector shown inside a conversation. */
export function ModelPicker({ fn, disabled }: { fn: ModelFn; disabled?: boolean }) {
  const g = useGame();
  const model = useModel(fn);
  const setModel = useSetModel();
  if (!g.llm.online || g.llm.mode === 'fake') return null;
  return (
    <label className="model-picker small">
      <span className="quiet">Modelo</span>
      <select value={model} disabled={disabled} onChange={(e) => void setModel(fn, e.target.value)} aria-label="Modelo de IA desta conversa">
        {MODELS.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label} — {m.note}
          </option>
        ))}
      </select>
    </label>
  );
}

/** One in-flight LLM request at a time: abort signal, elapsed seconds, cancel. */
export function useLlmRequest() {
  const ctl = useRef<AbortController | null>(null);
  const [since, setSince] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (since === null) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  useEffect(() => () => ctl.current?.abort(), []);
  return {
    start(): AbortSignal {
      ctl.current?.abort();
      ctl.current = new AbortController();
      const t = Date.now();
      setSince(t);
      setNow(t);
      return ctl.current.signal;
    },
    done() {
      setSince(null);
    },
    cancel() {
      ctl.current?.abort();
      setSince(null);
    },
    elapsed: since === null ? 0 : Math.max(0, Math.floor((now - since) / 1000)),
    busy: since !== null,
  };
}

export const isAbort = (e: unknown) => (e as { name?: string })?.name === 'AbortError';

/** After a while, offers to cancel or retry with a faster model. */
export function SlowNotice(props: { elapsed: number; model: string; onCancel: () => void; onFaster: (model: string) => void; after?: number }) {
  const after = props.after ?? 15;
  if (props.elapsed < 5) return null;
  const faster = fasterModel(props.model);
  return (
    <div className="slow-notice small" role="status">
      <span className="quiet">
        {modelLabel(props.model)} pensando… {props.elapsed}s
      </span>
      {props.elapsed >= after && (
        <>
          <span> Está demorando.</span>
          {faster && (
            <button className="btn tiny" onClick={() => props.onFaster(faster)}>
              Tentar com {modelLabel(faster)}
            </button>
          )}
          <button className="btn tiny ghost" onClick={props.onCancel}>
            Cancelar
          </button>
        </>
      )}
    </div>
  );
}
