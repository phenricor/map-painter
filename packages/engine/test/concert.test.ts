// A divided concert can be rebuilt (docs/specs/0.4.2 § 3): recovery toward the floor without great-power wars,
// "Reafirmar o concerto" below the floor, the Director's effect and the Intervention's operation for cohesion.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, addCohesion, declareWar, applyEditorOp, cohesionForecast, cohesionOf, compileEffects, concertView, worldIndex } from '../src/index';

/** months until the open "Reafirmar o concerto" congress closes; returns its status */
function runCongress(h: GameHost): string {
  const c = () => h.state.diplomacy.congresses.find((x) => x.refound)!;
  for (let i = 0; i < 8 && c().status === 'open'; i++) {
    for (const pe of h.state.pendingEvents.slice()) h.act({ type: 'event.choose', uid: pe.uid, choiceId: pe.event.choices[0].id });
    h.advance(1);
  }
  return c().status;
}

describe('concert cohesion (spec 0.4.2 § 3)', () => {
  it('out of the dead-lock: from 2, with one small war a year and no great-power war, above 25 within 8 years', () => {
    const h = new GameHost();
    h.newGame({ seed: 'coh-floor', playerState: 'SAR' });
    const s = h.state;
    s.wars = {};
    s.diplomacy.concert.cohesion = 2;
    // a small war between two minor states of Europe
    const ctx = new Ctx(s);
    const minors = ctx.liveStates().filter((x) => s.states[x].tier === 'minor' && !s.states[x].overlord && !s.states[x].flags.native);
    const [a, b] = minors.filter((x) => ctx.neighbors(x).some((n) => minors.includes(n) && n !== x)).slice(0, 1).flatMap((x) => [x, ctx.neighbors(x).find((n) => minors.includes(n))!]);
    s.wars.w_test = { id: 'w_test', name: 'Guerra de teste', attackers: [a], defenders: [b], leaders: [a, b], warScore: 0, startTurn: s.meta.turn, goal: { kind: 'humiliate' } } as never;
    const f = cohesionForecast(new Ctx(s), 'europe');
    expect(f.gpWars).toBe(0);
    let years = 0;
    while (cohesionOf(new Ctx(s), 'europe') <= 25 && years < 20) {
      addCohesion(new Ctx(s), 'europe', cohesionForecast(new Ctx(s), 'europe').delta);
      years++;
    }
    expect(years).toBeLessThanOrEqual(8);
  });

  it('a war between great powers still unravels it', () => {
    const h = new GameHost();
    h.newGame({ seed: 'coh-gp', playerState: 'SAR' });
    const s = h.state;
    s.wars = { w_gp: { id: 'w_gp', name: 'Guerra das potências', attackers: ['FRA'], defenders: ['AUS'], leaders: ['FRA', 'AUS'], warScore: 0, startTurn: 0, goal: { kind: 'humiliate' } } as never };
    expect(cohesionForecast(new Ctx(s), 'europe').delta).toBeLessThan(0);
  });

  it('"Reafirmar o concerto" can be called at cohesion 2, costs what it says, waits 24 months, and never lowers cohesion', () => {
    const h = new GameHost();
    h.newGame({ seed: 'coh-convene', playerState: 'GBR' });
    const s = h.state;
    s.wars = {};
    s.diplomacy.concert.cohesion = 2;
    const st = s.states.GBR;
    const prestige = st.prestige;
    const treasury = st.treasury;
    const r = h.act({ type: 'concert.convene', area: 'europe' });
    expect(r.ok, r.text).toBe(true);
    const c = s.diplomacy.congresses.find((x) => x.refound)!;
    expect(c.status).toBe('open');
    expect(c.proposals).toHaveLength(1);
    expect(c.proposals[0].motion).toBe(true);
    expect(st.prestige).toBeCloseTo(prestige - 5, 5);
    expect(st.treasury).toBeCloseTo(treasury - 10, 5);
    expect(h.act({ type: 'concert.convene', area: 'europe' }).ok).toBe(false);
    const before = cohesionOf(new Ctx(s), 'europe');
    const status = runCongress(h);
    const after = cohesionOf(new Ctx(s), 'europe');
    if (status === 'succeeded') expect(after).toBeGreaterThanOrEqual(before + 15 - 0.01 - 4);
    else expect(after).toBeGreaterThanOrEqual(before - 4); // only December's own change, never the congress
    const v = concertView(s).areas.find((a) => a.id === 'europe')!;
    expect(v.convene.blocked).toMatch(/de novo em/);
  });

  it('a concert at peace adopts it in most seeds (≥ 6 of 10), but not automatically', () => {
    let adopted = 0;
    for (let i = 0; i < 10; i++) {
      const h = new GameHost();
      h.newGame({ seed: `coh-vote-${i}`, playerState: 'GBR' });
      h.state.wars = {};
      h.state.diplomacy.concert.cohesion = 2;
      expect(h.act({ type: 'concert.convene', area: 'europe' }).ok).toBe(true);
      if (runCongress(h) === 'succeeded') adopted++;
    }
    expect(adopted).toBeGreaterThanOrEqual(6);
  });

  it('not automatic: a convener at war with the other powers is turned down', () => {
    let adopted = 0;
    for (let i = 0; i < 5; i++) {
      const h = new GameHost();
      h.newGame({ seed: `coh-war-${i}`, playerState: 'GBR' });
      h.state.wars = {};
      const ctx = new Ctx(h.state);
      expect(declareWar(ctx, 'GBR', 'FRA', { kind: 'humiliate' } as never)).toBeTruthy();
      for (const g of ['FRA', 'RUS', 'AUS', 'PRU']) ctx.addRelation(g, 'GBR', -200);
      h.state.diplomacy.concert.cohesion = 2;
      expect(h.act({ type: 'concert.convene', area: 'europe' }).ok).toBe(true);
      // the author's own vote counts (spec 0.5.0 con-2): the convener has to be at odds with the whole table
      for (const m of h.state.diplomacy.congresses.find((x) => x.refound)!.members) if (m !== 'GBR') ctx.addRelation(m, 'GBR', -200);
      if (runCongress(h) === 'succeeded') adopted++;
    }
    expect(adopted).toBe(0);
  });

  it('only great powers (or prestigious secondary powers) of the area may call it', () => {
    const h = new GameHost();
    h.newGame({ seed: 'coh-who', playerState: 'LUC' });
    const r = h.act({ type: 'concert.convene', area: 'europe' });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/grande potência/);
  });

  it('Director effect diplo.cohesion: validated, capped, area checked, described', () => {
    const h = new GameHost();
    h.newGame({ seed: 'coh-dsl', playerState: 'SAR' });
    const idx = worldIndex(new Ctx(h.state));
    expect(() => compileEffects([['diplo.cohesion', 'europe', 5]], idx, { director: true, enforceCaps: true })).not.toThrow();
    expect(() => compileEffects([['diplo.cohesion', 'europe', 40]], idx, { director: true, enforceCaps: true })).toThrow(/cap/);
    expect(() => compileEffects([['diplo.cohesion', 'atlantis', 5]], idx, { director: true, enforceCaps: true })).toThrow();
  });

  it('Intervention: concert_cohesion sets the value and wakes the concert', () => {
    const h = new GameHost();
    h.newGame({ seed: 'coh-edit', playerState: 'SAR' });
    h.state.diplomacy.concert.cohesion = 2;
    h.state.diplomacy.concert.active = false;
    expect(applyEditorOp(new Ctx(h.state), { op: 'concert_cohesion', area: 'europe', value: 60 })).toBeNull();
    expect(h.state.diplomacy.concert.cohesion).toBe(60);
    expect(h.state.diplomacy.concert.active).toBe(true);
    expect(applyEditorOp(new Ctx(h.state), { op: 'concert_cohesion', area: 'atlantis', value: 50 })).toMatch(/Área/);
  });
});
