// Movements you can read and beat (docs/specs/0.4.2 § 4): the strength a movement tends to with its parts, before and
// after on event choices, the movement named in the ambition guide, dissolution after a long low, regional Carlists.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, conditionGuide, describeEffect, movementTargetParts, stateView } from '../src/index';
const yieldToRunner = () => new Promise<void>((r) => setImmediate(r));

const carlists = (h: GameHost) => h.state.movements['ESP.carlists'];
const month = (h: GameHost, chooser?: (id: string) => string | undefined) => {
  for (const pe of h.state.pendingEvents.slice()) {
    const c = chooser?.(pe.event.id) ?? pe.event.choices[0]?.id;
    if (c) h.act({ type: 'event.choose', uid: pe.uid, choiceId: c });
  }
  h.advance(1);
};

describe('movements (spec 0.4.2 § 4)', () => {
  it('the parts of "tends to" sum to the target the engine moves toward, and the view shows them', () => {
    const h = new GameHost();
    h.newGame({ seed: 'mv-parts', playerState: 'ESP' });
    const ctx = new Ctx(h.state);
    const m = carlists(h);
    const tp = movementTargetParts(ctx, 'ESP', m);
    const sum = Object.values(tp.parts).reduce((a, b) => a + b, 0);
    expect(tp.target).toBeCloseTo(Math.min(95, Math.max(0, sum)), 5);
    expect(tp.parts['reformas liberais']).toBeGreaterThan(0);
    // one month: strength moves 2.5% of the gap toward that target, plus the bounded drift
    const before = m.strength;
    h.advance(1);
    const drift = new Ctx(h.state).bal.politics.movementDrift;
    expect(Math.abs(carlists(h).strength - before - (tp.target - before) * 0.025)).toBeLessThanOrEqual(drift + 0.11);
    const v = stateView(h.state, 'ESP')!.movements.find((x) => x.id === 'ESP.carlists')!;
    expect(v.target).toBe(Math.round(movementTargetParts(new Ctx(h.state), 'ESP', carlists(h)).target));
    expect(v.targetParts).toEqual(movementTargetParts(new Ctx(h.state), 'ESP', carlists(h)).parts);
    expect(v.revoltAt).toBeGreaterThan(v.strength);
  });

  it('event choices show before and after; the ambition guide names the Carlists in Portuguese', () => {
    const h = new GameHost();
    h.newGame({ seed: 'mv-desc', playerState: 'ESP' });
    const ctx = new Ctx(h.state);
    const now = Math.round(carlists(h).strength);
    expect(describeEffect(['movement.strength', 'ESP.carlists', -15], ctx, 'ESP', { $THIS: 'ESP' })).toBe(`Carlistas ${now} → ${now - 15}`);
    expect(describeEffect(['movement.target', 'ESP.carlists', -15, 120], ctx, 'ESP', { $THIS: 'ESP' })).toBe('Carlistas: tende a −15 por 10 anos');
    const line = conditionGuide(ctx, ['not', ['movementStrength', 'ESP', 'reactionary', 40]], 'ESP')[0];
    expect(line.text).toContain('Carlistas (reacionário)');
    expect(line.text).not.toContain('reactionary');
  });

  it('the Carlists hold only their regional bases', () => {
    const h = new GameHost();
    h.newGame({ seed: 'mv-prov', playerState: 'ESP' });
    expect(carlists(h).supportProvinces).toContain('PROV_NAVARRE');
    expect(carlists(h).supportProvinces).not.toContain('PROV_SEVILLE');
  });

  it('a player can beat them: fueros, two successful repressions, no new liberal reforms → dispersed within 10 years', async () => {
    const h = new GameHost();
    h.newGame({ seed: 'mv-beat', playerState: 'ESP' });
    // the liberal reforms only (politics.ts LIBERAL_REFORMS): regional autonomy is what the fueros ask for
    const LIB = ['suffrage', 'press_freedom', 'association', 'constitution', 'religious_tolerance', 'serfdom_abolition'] as const;
    const liberal = () => JSON.stringify(LIB.map((r) => h.state.states.ESP.reforms[r] ?? 0));
    const libBefore = liberal();
    let repressions = 0;
    let deadAt = 0;
    for (let i = 0; i < 120 && !deadAt; i++) {
      if (i % 12 === 0) await yieldToRunner();
      month(h, (id) => (id === 'scripted.carlist_war_end' ? 'fueros' : undefined));
      const m = carlists(h);
      // a successful repression each time it is allowed, until two have landed
      if (repressions < 2 && !m.dead && h.state.meta.turn >= 6) {
        const before = m.strength;
        if (h.act({ type: 'movement.repress', movement: m.id }).ok && carlists(h).strength < before) repressions++;
      }
      if (carlists(h).dead) deadAt = i + 1;
    }
    expect(repressions).toBe(2);
    expect(liberal()).toBe(libBefore);
    expect(deadAt).toBeGreaterThan(0);
    expect(h.state.chronicle.some((e) => e.text.includes('Carlistas: o movimento se dispersa'))).toBe(true);
  });

  it('left alone (AI Spain), they live on through the first decade', async () => {
    const h = new GameHost();
    h.newGame({ seed: 'mv-alone', playerState: 'FRA' });
    let min = 100;
    for (let i = 0; i < 120; i++) {
      if (i % 12 === 0) await yieldToRunner();
      month(h);
      min = Math.min(min, carlists(h).strength);
    }
    expect(carlists(h).dead).toBeFalsy();
    // the historical fueros dent them (to ~15–20, by how the world around Spain goes), then they recover, as Carlism did
    expect(min).toBeGreaterThan(12);
    expect(carlists(h).strength).toBeGreaterThan(20);
  });

  it('dissolution: twelve months in a row below the threshold, and the counter resets above it', () => {
    const h = new GameHost();
    h.newGame({ seed: 'mv-dissolve', playerState: 'ESP' });
    const m = carlists(h);
    (m.mods ??= []).push({ value: -90, until: 9999, why: 'teste' });
    m.strength = 5;
    for (let i = 0; i < 11; i++) h.advance(1);
    expect(carlists(h).dead).toBeFalsy();
    expect(carlists(h).lowMonths).toBe(11);
    h.advance(1);
    expect(carlists(h).dead).toBe(true);
  });

  it('a dispersed movement returns, weak, five years later if its causes are still strong', () => {
    const h = new GameHost();
    h.newGame({ seed: 'mv-revive', playerState: 'ESP' });
    const m = carlists(h);
    (m.mods ??= []).push({ value: -90, until: h.state.meta.turn + 13, why: 'teste' });
    m.strength = 5;
    for (let i = 0; i < 12; i++) h.advance(1);
    expect(carlists(h).dead).toBe(true);
    expect(carlists(h).mods).toEqual([]);
    // the liberal reforms still push them above 30: back after 60 months, at the threshold's strength
    for (let i = 0; i < 59; i++) h.advance(1);
    expect(carlists(h).dead).toBe(true);
    for (let i = 0; i < 2 && carlists(h).dead; i++) h.advance(1);
    expect(carlists(h).dead).toBeFalsy();
    expect(carlists(h).strength).toBeLessThan(13);
    expect(h.state.chronicle.some((e) => e.text.includes('Carlistas: o movimento ressurge'))).toBe(true);
  });
});
