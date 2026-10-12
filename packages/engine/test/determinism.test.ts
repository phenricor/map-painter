// Determinism and replay (docs/09 § 2, criterion A1).
import { describe, expect, it } from 'vitest';
import type { GameState } from '@mp/shared';
import { GameHost, hashState, serialize, deserialize, replay, verifyReplay, Rng, turnRng, investmentAllowed, Ctx } from '../src/index';
import { fresh, run, reorderDeep, reversed, shuffledBy, playerAmbition } from './helpers';

const LONG_TURNS = 1000;
/** long synchronous loops starve the vitest worker RPC; yield now and then */
const yieldToRunner = () => new Promise<void>((r) => setImmediate(r));

describe('determinism: same seed → same state', () => {
  it(`${LONG_TURNS} turns, 2 executions, identical hashes (checkpoints every 100 turns)`, { timeout: 600_000 }, async () => {
    const runs: string[][] = [];
    // two runs prove it: a third almost never finds what the second did not (docs/DECISIONS "CI mais rápido")
    for (let r = 0; r < 2; r++) {
      const s = fresh('det-long');
      const checkpoints: string[] = [];
      for (let t = 1; t <= LONG_TURNS; t++) {
        run(s, 1);
        if (t % 100 === 0) {
          checkpoints.push(hashState(s));
          await yieldToRunner();
        }
      }
      runs.push(checkpoints);
    }
    expect(runs[0]).toHaveLength(LONG_TURNS / 100);
    expect(runs[1]).toEqual(runs[0]);
  });

  it('different seeds diverge (sanity: the hash is sensitive)', () => {
    const a = run(fresh('seed-a'), 12);
    const b = run(fresh('seed-b'), 12);
    expect(hashState(a)).not.toBe(hashState(b));
  });

  it('step() is pure: the input state is not mutated', async () => {
    const { step } = await import('../src/index');
    const s = fresh('pure');
    const before = hashState(s);
    const r = step(s, []);
    expect(hashState(s)).toBe(before);
    expect(r.state.meta.turn).toBe(1);
  });
});

describe('save / load', () => {
  it('save → JSON → load → 120 turns ≡ 120 turns without save', { timeout: 120_000 }, async () => {
    const base = run(fresh('save-load', 'FRA'), 60);
    await yieldToRunner();
    const direct = structuredClone(base);
    const file = JSON.parse(JSON.stringify(serialize(base)));
    const loaded = deserialize(file);
    expect(hashState(loaded)).toBe(hashState(base));
    for (const x of [direct, loaded])
      for (let k = 0; k < 4; k++) {
        run(x, 30);
        await yieldToRunner();
      }
    expect(hashState(loaded)).toBe(hashState(direct));
  });

  it('a v0 save migrates (v0→v1→v2→v3→v4) and opens', () => {
    const s = fresh('migrate');
    const old = JSON.parse(JSON.stringify(s)) as Record<string, unknown>;
    delete old.audiences;
    delete old.memory;
    (old.meta as { version: number }).version = 0;
    const loaded = deserialize({ format: 'map-painter-save', version: 0, state: old });
    expect(loaded.audiences).toEqual({ used: {}, yearlyDelta: {}, lastTurn: {}, sOffsets: {} });
    expect(loaded.memory).toEqual({ notes: [], seq: 0 });
    expect(loaded.meta.version).toBe(6);
    expect(() => deserialize(null)).toThrow();
    expect(() => deserialize({})).toThrow();
  });
});

describe('replay from seed + log', () => {
  it('replay(save) reproduces the final hash of a game with player actions, a recorded LLM response and an editor op', { timeout: 60_000 }, () => {
    const host = new GameHost();
    host.newGame({ seed: 'replay-1', playerState: 'SAR' });
    const amb = playerAmbition(host.state, 'SAR');
    expect(host.act({ type: 'ambition.set', ambition: amb }).ok).toBe(true);
    expect(host.act({ type: 'budget.set', priorities: { army: 2, navy: 0, education: 2, infrastructure: 1, industry: 1 } }).ok).toBe(true);
    expect(host.act({ type: 'tax.set', level: 'high' }).ok).toBe(true);
    let invested = false;
    let choices = 0;
    let diplo = false;
    let editorDone = false;
    let llm = false;
    for (let m = 0; m < 48; m++) {
      const s = host.state;
      const ctx = new Ctx(s);
      if (!invested) {
        // seed the treasury once so an investment is affordable
        if (m === 2) {
          expect(host.editor({ op: 'numbers', state: 'SAR', field: 'treasury', value: 2000 })).toBeNull();
          editorDone = true;
        } else if (m > 2) {
          const pid = ctx.provincesOf('SAR').find((p) => !investmentAllowed(ctx, 'SAR', 'schools', p));
          if (pid) invested = host.act({ type: 'invest', kind: 'schools', province: pid }).ok;
        }
      }
      if (m === 5) {
        host.act({ type: 'diplo', action: 'improve_relations', target: 'FRA' });
        diplo = true;
      }
      if (m === 7) {
        const p = ctx.provincesOf('SAR')[0];
        host.act({
          type: 'director.proposal',
          requestId: 'dir_test',
          proposal: {
            opportunities: [
              {
                title: 'Um banqueiro genovês',
                text: 'Um banqueiro de Gênova oferece crédito para obras públicas em troca de concessões alfandegárias.',
                anchors: ['SAR', p],
                theme: 'industrialization',
                expiresInTurns: 4,
                choices: [
                  { id: 'accept', label: 'Aceitar', effects: [['province.infrastructure', p, 1], ['state.treasury', -10]] },
                  { id: 'refuse', label: 'Recusar', effects: [] },
                ],
              },
            ],
          },
        });
        llm = true;
      }
      for (const pe of host.state.pendingEvents.slice()) {
        const c = pe.event.choices.find((x) => !x.default) ?? pe.event.choices[0];
        if (host.act({ type: 'event.choose', uid: pe.uid, choiceId: c.id }).ok) choices++;
      }
      host.advance(1);
    }
    expect(invested && diplo && editorDone && llm).toBe(true);
    expect(choices).toBeGreaterThan(0);
    expect(host.state.log.some((e) => e.kind === 'editor')).toBe(true);
    const save = JSON.parse(JSON.stringify(host.save())).state as GameState;
    const r = verifyReplay(save);
    expect(r.got).toBe(r.expected);
    expect(hashState(replay(save))).toBe(host.hash());
  });
});

describe('RNG forks', () => {
  it('extra draws on one fork do not change another fork', () => {
    const root = new Rng('fork-root');
    const a1 = root.fork('economy');
    const b1 = root.fork('war');
    const seqB1 = Array.from({ length: 50 }, () => b1.next());
    const root2 = new Rng('fork-root');
    const a2 = root2.fork('economy');
    for (let i = 0; i < 1234; i++) a2.next(); // many more economy draws
    const b2 = root2.fork('war');
    const seqB2 = Array.from({ length: 50 }, () => b2.next());
    expect(seqB2).toEqual(seqB1);
    void a1;
  });

  it("turnRng(seed, turn, 'economy') is independent of 'war'", () => {
    const war1 = turnRng('s', 10, 'war');
    const ref = Array.from({ length: 20 }, () => war1.next());
    const eco = turnRng('s', 10, 'economy');
    for (let i = 0; i < 500; i++) eco.next();
    const war2 = turnRng('s', 10, 'war');
    expect(Array.from({ length: 20 }, () => war2.next())).toEqual(ref);
    const econSeq = Array.from({ length: 20 }, () => turnRng('s', 10, 'economy').next());
    expect(econSeq[0]).not.toBe(ref[0]);
    // different turns → different streams
    expect(turnRng('s', 11, 'war').next()).not.toBe(ref[0]);
  });

  it('ranges: next ∈ [0,1), int ∈ [0,n), noise(0.2) ∈ [0.8, 1.2]', () => {
    const r = new Rng('ranges');
    for (let i = 0; i < 10_000; i++) {
      const x = r.next();
      expect(x >= 0 && x < 1).toBe(true);
      const n = r.int(7);
      expect(Number.isInteger(n) && n >= 0 && n < 7).toBe(true);
      const z = r.noise(0.2);
      expect(z >= 0.8 && z <= 1.2).toBe(true);
    }
  });
});

describe('ordered iteration: insertion order of Records does not matter', () => {
  it('reversed and shuffled key order of the initial state → identical hash after 100 turns', { timeout: 90_000 }, async () => {
    const normal = fresh('order-test');
    const rev = reorderDeep(structuredClone(normal), reversed);
    const shuf = reorderDeep(structuredClone(normal), shuffledBy('order-shuffle'));
    // the rebuild really changed insertion order
    expect(Object.keys(rev.provinces)[0]).toBe(Object.keys(normal.provinces).at(-1));
    expect(Object.keys(rev.states)).not.toEqual(Object.keys(normal.states));
    expect(Object.keys(shuf.states)).not.toEqual(Object.keys(normal.states));
    expect(hashState(rev)).toBe(hashState(normal));
    for (const x of [normal, rev, shuf])
      for (let k = 0; k < 10; k++) {
        run(x, 10);
        await yieldToRunner();
      }
    expect(hashState(rev)).toBe(hashState(normal));
    expect(hashState(shuf)).toBe(hashState(normal));
  });
});
