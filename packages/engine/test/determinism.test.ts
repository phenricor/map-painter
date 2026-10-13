// Determinism (docs/09 § 2, criterion A1): the long run, in a CI job of its own; the shorter checks and the replay
// are in determinism-more.test.ts.
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const LONG_TURNS = 1000;

describe('determinism: same seed → same state', () => {
  // the two executions run at the same time, each in its own process (det-run.ts): half the wall time, and a fresh
  // module state for each — a hidden module-level cache would show up as a difference (docs/DECISIONS "CI mais curto")
  it(`${LONG_TURNS} turns, 2 executions, identical hashes (checkpoints every 100 turns)`, { timeout: 900_000 }, async () => {
    const script = fileURLToPath(new URL('./det-run.ts', import.meta.url));
    const one = () =>
      new Promise<string[]>((resolve, reject) =>
        execFile(process.execPath, ['--import', 'tsx', script, 'det-long', String(LONG_TURNS)], { maxBuffer: 1 << 20 }, (err, out) => (err ? reject(err) : resolve(JSON.parse(out) as string[]))),
      );
    const runs = await Promise.all([one(), one()]);
    expect(runs[0]).toHaveLength(LONG_TURNS / 100);
    expect(runs[1]).toEqual(runs[0]);
  });
});
