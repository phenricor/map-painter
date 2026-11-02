// Shared helpers for the engine test suite (not a test file itself).
import type { GameState, Settings, StateId } from '@mp/shared';
import { createInitialState, stepInPlace, Ctx, Rng, integrityCheck, declareAmbition, leadAmbition } from '../src/index';
import { loadContent } from '@mp/content';

export function fresh(seed: string, player: StateId = 'PRU', settings?: Partial<Settings>): GameState {
  return createInitialState({ seed, playerState: player, settings });
}

export function run(s: GameState, turns: number): GameState {
  for (let i = 0; i < turns; i++) stepInPlace(s);
  return s;
}

/** run for long stretches: yields to the runner every few turns, or a block of more than a minute starves the worker
 *  RPC on CI ("Timeout calling onTaskUpdate") */
export async function runAsync(s: GameState, turns: number): Promise<GameState> {
  for (let i = 0; i < turns; i++) {
    if (i % 6 === 0) await new Promise<void>((r) => setImmediate(r));
    stepInPlace(s);
  }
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
/** spec 0.30.0: the state's lead ambition, declaring one of its content ambitions when it has none */
export function playerAmbition(s: GameState, state: StateId) {
  const ctx = new Ctx(s);
  const have = leadAmbition(ctx, state);
  if (have) return have;
  for (const def of loadContent().ambitions.filter((a) => a.state === state)) {
    const r = declareAmbition(ctx, state, def.field, def.area as never, def.variant, { title: def.title, quiet: true });
    if (r.ok) return r.ambition!;
  }
  throw new Error(`no ambition for ${state}`);
}

/** spec 0.30.0: puts an active ambition straight into the state (tests that need rivals or interests set up) */
export function giveAmbition(s: GameState, owner: StateId, field: import('@mp/shared').AmbitionField, area: import('@mp/shared').AreaRef, progress = 0.5) {
  const P = s.power;
  const a: import('@mp/shared').PowerAmbition = { id: `test.${++P.ambSeq}`, owner, field, area, variant: 'gain', title: `${field} ${area.id}`, status: 'active', since: s.meta.turn, progress, history: [], okYears: 0, lostYears: 0 };
  P.ambitions.push(a);
  return a;
}
/** two states rival on an area (same field, same area) */
export function makeRivals(s: GameState, a: StateId, b: StateId, area: import('@mp/shared').AreaRef = { scale: 'continent', id: 'europe' }) {
  giveAmbition(s, a, 'influence', area, 0.5);
  giveAmbition(s, b, 'influence', area, 0.5);
}
