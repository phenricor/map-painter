// Save format, migrations and replay (docs/01 § 3, § 5). Saves are plain JSON { state }.
import type { GameState } from '@mp/shared';
import { createInitialState, SAVE_VERSION } from './create';
import { stepInPlace } from '../tick';
import { applyEditorOp } from '../systems/editor';
import { Ctx } from '../ctx';
import { hashState } from './hash';

export interface SaveFile {
  format: 'map-painter-save';
  version: number;
  savedAt?: string; // set by the host, never by the engine
  state: GameState;
}

type Migration = (s: Record<string, unknown>) => Record<string, unknown>;
/** migrate_vN_to_vN+1 — a save from an earlier version always opens. */
const MIGRATIONS: Record<number, Migration> = {
  // 0 → 1: pre-release saves without audiences/stats
  0: (s) => ({
    ...s,
    audiences: (s as { audiences?: unknown }).audiences ?? { used: {}, yearlyDelta: {}, lastTurn: {}, sOffsets: {} },
    meta: { ...(s.meta as object), version: 1 },
  }),
  // 1 → 2: campaign memory
  1: (s) => ({
    ...s,
    memory: (s as { memory?: unknown }).memory ?? { notes: [], seq: 0 },
    meta: { ...(s.meta as object), version: 2 },
  }),
};

export function serialize(state: GameState): SaveFile {
  return { format: 'map-painter-save', version: SAVE_VERSION, state };
}

export function deserialize(file: unknown): GameState {
  const f = file as Partial<SaveFile> & { state?: Record<string, unknown> };
  if (!f || typeof f !== 'object' || !f.state) throw new Error('Arquivo de save inválido');
  let s = f.state as Record<string, unknown>;
  let v = Number((s.meta as { version?: number })?.version ?? 0);
  while (v < SAVE_VERSION) {
    const m = MIGRATIONS[v];
    if (!m) throw new Error(`Sem migração da versão ${v}`);
    s = m(s);
    v++;
  }
  return s as unknown as GameState;
}

/** Rebuilds a game from seed + log (docs/01 § 3 Replay) and returns the reconstructed state. */
export function replay(save: GameState): GameState {
  const s = createInitialState({
    seed: save.meta.seed,
    playerState: save.meta.log0Player ?? save.meta.playerState,
    settings: save.meta.createSettings,
    observer: save.meta.observer,
    gameName: save.meta.gameName,
  });
  const byTurn = new Map<number, GameState['log']>();
  for (const e of save.log) {
    if (!byTurn.has(e.turn)) byTurn.set(e.turn, []);
    byTurn.get(e.turn)!.push(e);
  }
  while (s.meta.turn < save.meta.turn) {
    const entries = byTurn.get(s.meta.turn) ?? [];
    for (const e of entries.filter((x) => x.kind === 'editor')) {
      if (e.kind === 'editor') {
        applyEditorOp(new Ctx(s), e.op);
        s.log.push(e);
      }
    }
    const actions = entries.filter((x) => x.kind === 'player').map((x) => (x.kind === 'player' ? x.action : (null as never)));
    stepInPlace(s, actions);
  }
  return s;
}

export function verifyReplay(save: GameState): { ok: boolean; expected: string; got: string } {
  const r = replay(save);
  const expected = hashState(save);
  const got = hashState(r);
  return { ok: expected === got, expected, got };
}
