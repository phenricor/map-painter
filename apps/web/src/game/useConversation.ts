// Hooks that keep a conversation component's state in the month-long store (spec 0.5.0 ui-audiencias): leaving the
// screen and coming back, or reloading the game in the same month, restores it. Writes go to the store even after
// the component is gone, so an answer that arrives late still lands in the conversation.
import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';
import { useGame, type ConvApi } from './GameContext';
import type { Conversation } from './conversations';

/** The open conversation of `base` this month (created when missing), registered as on screen while mounted. */
export function useConversation(base: string, meta: Pick<Conversation, 'kind' | 'who' | 'where'> & Partial<Pick<Conversation, 'target' | 'with'>>): { id: string; conv: ConvApi } {
  const g = useGame();
  const conv = g.conv;
  const [id] = useState(() => conv.ensure(base, meta));
  useEffect(() => {
    conv.mount(id, true);
    // coming back clears the "answered while you were away" mark
    if (conv.get(id)?.unread) conv.patch(id, (c) => ({ ...c, unread: false }));
    return () => conv.mount(id, false);
  }, [conv, id]);
  return { id, conv };
}

/** Names arrive with the views (the leader of a party, the chosen envoy): keep the list's line current. */
export function useConvNames(c: { id: string; conv: ConvApi }, who: string | undefined, where: string | undefined): void {
  const { id, conv } = c;
  useEffect(() => {
    const x = conv.get(id);
    if (!x || !who || !where || (x.who === who && x.where === where)) return;
    conv.patch(id, (k) => ({ ...k, who, where }));
  }, [conv, id, who, where]);
}

/** useState backed by one field of the conversation's data. */
export function useConvField<T>(c: { id: string; conv: ConvApi }, field: string, init: T | (() => T)): [T, (v: SetStateAction<T>) => void] {
  const { id, conv } = c;
  const read = (): T | undefined => {
    const x = conv.get(id);
    return x && field in x.data ? (x.data[field] as T) : undefined;
  };
  const [v, setV] = useState<T>(() => {
    const stored = read();
    return stored !== undefined ? stored : typeof init === 'function' ? (init as () => T)() : init;
  });
  const cur = useRef(v);
  const set = useCallback(
    (x: SetStateAction<T>) => {
      const stored = read();
      const prev = stored !== undefined ? stored : cur.current;
      const next = typeof x === 'function' ? (x as (p: T) => T)(prev) : x;
      cur.current = next;
      conv.patch(id, (k) => ({ ...k, data: { ...k.data, [field]: next } }));
      setV(next);
    },
    [conv, id, field],
  );
  return [v, set];
}
