// Save format and replay (docs/01 § 3, § 5). Saves are plain JSON { state }. Spec 0.30.0: the structures of power
// changed the foundations of the state (classes, local governments, trade, ambitions, leagues); a save from an
// earlier version does not open (docs/specs/poder/01-visao.md, Sessão 7 D) — the player is told plainly.
import type { GameState } from '@mp/shared';
import { createInitialState, SAVE_VERSION } from './create';
import { stepInPlace } from '../tick';
import { applyEditorOp } from '../systems/editor';
import { Ctx } from '../ctx';
import { hashState } from './hash';
import { dedupeNames } from '../systems/characters';

export interface SaveFile {
  format: 'map-painter-save';
  version: number;
  savedAt?: string; // set by the host, never by the engine
  state: GameState;
}

/** the message a save from before 0.30 gets */
export const OLD_SAVE_TEXT = 'Este jogo foi salvo numa versão anterior à 0.30. As estruturas de poder (ambições, ligas, comércio, governo local) mudaram a base do jogo, e saves antigos não abrem. Comece um novo jogo.';

export function serialize(state: GameState): SaveFile {
  return { format: 'map-painter-save', version: SAVE_VERSION, state };
}

export function deserialize(file: unknown): GameState {
  const f = file as Partial<SaveFile> & { state?: Record<string, unknown> };
  if (!f || typeof f !== 'object' || !f.state) throw new Error('Arquivo de save inválido');
  const v = Number((f.state.meta as { version?: number })?.version ?? 0);
  if (v < SAVE_VERSION || !(f.state as { power?: unknown }).power) throw new Error(OLD_SAVE_TEXT);
  if (v > SAVE_VERSION) throw new Error('Este jogo foi salvo numa versão mais nova do jogo.');
  const g = f.state as unknown as GameState;
  // 0.8.1: two living people with one name (a generated name equal to another's) — the generated one is renamed
  dedupeNames(new Ctx(g));
  return g;
}

/** Rebuilds a game from seed + log (docs/01 § 3 Replay) and returns the reconstructed state. */
export function replay(save: GameState): GameState {
  const s = createInitialState({
    seed: save.meta.seed,
    playerState: save.meta.log0Player ?? save.meta.playerState,
    settings: save.meta.createSettings,
    observer: save.meta.observer,
    gameName: save.meta.gameName,
    ambition: save.meta.createAmbition,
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
