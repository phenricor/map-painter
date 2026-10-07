// Shared helpers for the engine test suite (not a test file itself).
import type { GameState, Settings, StateId } from '@mp/shared';
import { createInitialState, stepInPlace, Ctx, Rng, integrityCheck, ambitionFromDef } from '../src/index';
import { loadContent } from '@mp/content';

export function fresh(seed: string, player: StateId = 'PRU', settings?: Partial<Settings>): GameState {
  return createInitialState({ seed, playerState: player, settings });
}

export function run(s: GameState, turns: number): GameState {
  for (let i = 0; i < turns; i++) stepInPlace(s);
  return s;
}

export function ctxOf(s: GameState): Ctx {
  return new Ctx(s);
}

export function integrity(s: GameState): string[] {
  return integrityCheck(new Ctx(s));
}

/** Deep copy that rebuilds every plain object with its keys inserted in a different order. */
export function reorderDeep<T>(v: T, order: (keys: string[]) => string[]): T {
  if (Array.isArray(v)) return v.map((x) => reorderDeep(x, order)) as T;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of order(Object.keys(o))) out[k] = reorderDeep(o[k], order);
    return out as T;
  }
  return v;
}

export const reversed = (keys: string[]) => keys.slice().reverse();
export function shuffledBy(seed: string) {
  const rng = new Rng(seed);
  return (keys: string[]) => rng.shuffle(keys.slice());
}

/** A content ambition for `state` (first historical one), owned by the player and created now. */
export function playerAmbition(s: GameState, state: StateId) {
  const def = loadContent().ambitions.find((a) => a.state === state && a.historical) ?? loadContent().ambitions.find((a) => a.state === state)!;
  const amb = ambitionFromDef(def, state);
  amb.createdOn = { ...s.meta.date };
  return amb;
}
