// An overlord can help its vassal against rebels (docs/specs/0.4.2 § 1): the call at the outbreak (automatic for the
// AI, an event for the player), the yearly second look, war.join for anyone with an obligation, and the reasons.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, applyEffect, sideOf, startCivilWar, verifyReplay, warsView } from '../src/index';
import type { War } from '@mp/shared';

/** a rising in `state`: a strong liberal movement holding `k` provinces (default half the country), then its civil war */
const yieldToRunner = () => new Promise<void>((r) => setImmediate(r));
function rising(h: GameHost, state: string, k?: number): War {
  const ctx = new Ctx(h.state);
  applyEffect(['movement.spawn', state, 'liberal', null, 'republic', 70], ctx, state, { $THIS: state }, { source: 'event' } as never);
  const mid = h.state.states[state].movements.at(-1)!;
  const provs = ctx.provincesOf(state).filter((p) => p !== h.state.states[state].capital);
  h.state.movements[mid].supportProvinces = provs.slice(0, k ?? Math.ceil(provs.length / 2));
  const w = startCivilWar(new Ctx(h.state), state, mid);
  expect(w).toBeTruthy();
  return w!;
}

describe('vassals and rebels (spec 0.4.2 § 1)', () => {
  it('an AI overlord comes to its vassal the month the rising starts', () => {
    const h = new GameHost();
    h.newGame({ seed: 'vas-ai', playerState: 'SAR' });
    expect(h.state.states.NOR.overlord).toBe('SWE');
    const w = rising(h, 'NOR');
    expect(w.defenders).toContain('SWE');
    expect(h.state.chronicle.some((e) => e.text.includes('socorrer') && e.actors.includes('SWE'))).toBe(true);
  });

  it('…but not if it can hardly stand its vassal (relation ≤ −20)', () => {
    const h = new GameHost();
    h.newGame({ seed: 'vas-ai-cold', playerState: 'SAR' });
    new Ctx(h.state).addRelation('SWE', 'NOR', -200);
    const w = rising(h, 'NOR');
    expect(w.defenders).not.toContain('SWE');
  });

  it('the player overlord is asked; honouring puts them beside the vassal', () => {
    const h = new GameHost();
    h.newGame({ seed: 'vas-pl-honor', playerState: 'SWE' });
    const w = rising(h, 'NOR');
    const pe = h.state.pendingEvents.find((x) => x.event.id === 'system.call_to_arms')!;
    expect(pe).toBeTruthy();
    expect(pe.event.title).toContain('vassalo');
    expect(h.act({ type: 'event.choose', uid: pe.uid, choiceId: 'honor' }).ok).toBe(true);
    expect(sideOf(h.state.wars[w.id], 'SWE')).toBe('def');
  });

  it('declining costs relations, keeps the vassalage, and the player can still join later', () => {
    const h = new GameHost();
    h.newGame({ seed: 'vas-pl-decline', playerState: 'SWE' });
    const w = rising(h, 'NOR');
    const rel = new Ctx(h.state).relation('NOR', 'SWE');
    const treaties = h.state.diplomacy.treaties.length;
    const pe = h.state.pendingEvents.find((x) => x.event.id === 'system.call_to_arms')!;
    h.act({ type: 'event.choose', uid: pe.uid, choiceId: 'decline' });
    expect(new Ctx(h.state).relation('NOR', 'SWE')).toBeLessThan(rel);
    expect(h.state.states.NOR.overlord).toBe('SWE');
    expect(h.state.diplomacy.treaties.length).toBe(treaties);
    // the war card offers the way in, and the action works
    const v = warsView(h.state).find((x) => x.id === w.id)!;
    expect(v.join?.blocked).toBeNull();
    expect(v.join?.why).toBe('vassalagem');
    expect(v.myVassal).toBe('NOR');
    const r = h.act({ type: 'war.join', war: w.id, side: 'def' });
    expect(r.ok, r.text).toBe(true);
    expect(sideOf(h.state.wars[w.id], 'SWE')).toBe('def');
  });

  it('without an obligation the way in is closed, with the reason', () => {
    const h = new GameHost();
    h.newGame({ seed: 'vas-none', playerState: 'SAR' });
    const w = rising(h, 'NOR');
    const v = warsView(h.state).find((x) => x.id === w.id)!;
    expect(v.join?.blocked).toMatch(/aliança, garantia nem vassalagem/);
    const r = h.act({ type: 'war.join', war: w.id, side: 'def' });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/aliança, garantia nem vassalagem/);
  });

  // the overlord's weight is measured on wins and on how long a losing government holds out: with five risings the
  // count of wins alone sits on a knife-edge (spec 0.7.0 moved one by state capacity), the resistance does not
  it('the overlord weighs on the war: against regional risings, the government wins more often with it, and falls later', { timeout: 120_000 }, async () => {
    let helped = 0;
    let alone = 0;
    let heldHelped = 0;
    let heldAlone = 0;
    let lostHelped = 0;
    let lostAlone = 0;
    let wonHelped = 0;
    let wonAlone = 0;
    let scoreHelped = 0;
    let scoreAlone = 0;
    // two seeds: one alone sits on the edge whenever the engine's random streams shift (0.8.0: 1,36× on 'vas-weight')
    for (const seed of ['vas-weight', 'vas-w2'])
    for (let k = 4; k <= 8; k++) {
      for (const help of [true, false]) {
        const h = new GameHost();
        h.newGame({ seed, playerState: 'SAR' });
        if (!help) new Ctx(h.state).addRelation('SWE', 'NOR', -200);
        const w = rising(h, 'NOR', k);
        let m = 0;
        let score = 0;
        for (; m < 36 && h.state.wars[w.id]; m++) {
          h.advance(1);
          score = h.state.wars[w.id]?.warScore ?? score;
        }
        // a long synchronous test starves the runner's RPC on CI ("Timeout calling onTaskUpdate")
        await yieldToRunner();
        // the government wins when the war ends without the rebels' republic (a reform passed after the rising was
        // crushed changes the regime too, and is not a defeat: spec 0.12.1 made the overlord's help win fast enough
        // for that to happen inside the 36 months)
        const govWon = !h.state.wars[w.id] && h.state.states.NOR.government !== 'republic';
        if (govWon) {
          if (help) {
            helped++;
            wonHelped += m;
            scoreHelped += score;
          } else {
            alone++;
            wonAlone += m;
            scoreAlone += score;
          }
        }
        else if (help) {
          heldHelped += m;
          lostHelped++;
        } else {
          heldAlone += m;
          lostAlone++;
        }
      }
    }
    // spec 0.12.1 fra-1: the overlord fights on its vassal's front, so its help wins more often than the government alone
    // 0.18.0 theaters: when the government alone wins every rising too (the rebels lose a province a month either
    // way), the help shows in a faster win or in a better score against the rebels (who attack: lower is better)
    if (helped === alone) expect(wonHelped < wonAlone || scoreHelped < scoreAlone).toBe(true);
    else expect(helped).toBeGreaterThan(alone);
    // and when it still loses, it holds out longer on average
    if (lostHelped > 0 && lostAlone > 0) expect(heldHelped / lostHelped).toBeGreaterThan((heldAlone / lostAlone) * 1.5);
  });

  it('war.join is a logged action: the replay reproduces the game', { timeout: 60_000 }, () => {
    const h = new GameHost();
    h.newGame({ seed: 'vas-replay', playerState: 'SAR' });
    const w = Object.values(h.state.wars).find((x) => x.attackers.includes('FRA') || x.defenders.includes('FRA'))!;
    expect(w).toBeTruthy();
    expect(h.editor({ op: 'treaty_add', type: 'alliance', members: ['SAR', 'FRA'] })).toBeNull();
    const side = sideOf(w, 'FRA')!;
    expect(h.act({ type: 'war.join', war: w.id, side }).ok).toBe(true);
    for (let m = 0; m < 3; m++) h.advance(1);
    expect(verifyReplay(h.state).ok).toBe(true);
  });
});
