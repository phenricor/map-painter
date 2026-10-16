// Spec 0.19.3 gen-1..gen-4: the army raises generals, each theater has its own, the player can choose him, and the
// screen shows what the force is made of and what attacking would take.
import { describe, expect, it } from 'vitest';
import { GameHost } from '../src/host';
import { Ctx } from '../src/ctx';
import { startWar } from '../src/systems/war';
import { landAllocations, livingGenerals, theaterGenerals } from '../src/systems/theaters';
import { warsView } from '../src/views';

const living = (h: GameHost) => Object.values(h.state.characters).filter((c) => !c.died && c.role === 'general' && h.state.states[c.state]?.army.generals.includes(c.id)).length;

describe('gen-1 new generals', () => {
  it('states short of generals get new ones over the years', () => {
    const h = new GameHost();
    h.newGame({ seed: 'gen1', playerState: 'SAR' });
    const before = living(h);
    h.advance(25);
    const fresh = Object.values(h.state.characters).filter((c) => c.role === 'general' && !c.historical);
    expect(fresh.length).toBeGreaterThan(0);
    expect(living(h)).toBeGreaterThan(before);
    for (const c of fresh) expect(c.competence.mil).toBeGreaterThanOrEqual(1), expect(c.competence.mil).toBeLessThanOrEqual(6);
  });
});

describe('gen-3/gen-4 a general per theater', () => {
  it('the player puts a general at the head of its men; one general, one theater; the screen explains the force', () => {
    const h = new GameHost();
    h.newGame({ seed: 'gen3', playerState: 'AUS' });
    const w = startWar(new Ctx(h.state), 'RUS', 'AUS', { kind: 'humiliate', by: 'RUS', target: 'AUS' }, 'core', true);
    h.advance(1);
    let ctx = new Ctx(h.state);
    const gens = theaterGenerals(ctx, 'AUS', landAllocations(ctx));
    // the War minister never puts one general in two theaters
    expect(new Set(gens.values()).size).toBe(gens.size);
    const v = warsView(h.state).find((x) => x.id === w.id)!.war!.theaters.theaters.find((t) => t.myTroops > 0)!;
    expect(v.general).toBeDefined();
    expect(v.factors?.ours.general).toBeDefined();
    expect(v.attack?.need).toBeGreaterThan(0);
    // choose the weakest general for that theater
    const weakest = livingGenerals(ctx, 'AUS').at(-1)!;
    const r = h.act({ type: 'war.general', warId: w.id, theater: v.id, general: weakest });
    expect(r.ok).toBe(true);
    ctx = new Ctx(h.state);
    expect(theaterGenerals(ctx, 'AUS', landAllocations(ctx)).get(`${w.id}/${v.id}`)).toBe(weakest);
    const v2 = warsView(h.state).find((x) => x.id === w.id)!.war!.theaters.theaters.find((t) => t.id === v.id)!;
    expect(v2.general?.id).toBe(weakest);
    expect(v2.general?.chosen).toBe(true);
    // back to the minister
    expect(h.act({ type: 'war.general', warId: w.id, theater: v.id, general: null }).ok).toBe(true);
    expect(h.state.states.AUS.theaterGenerals?.[`${w.id}/${v.id}`]).toBeUndefined();
    // a foreign general is refused
    const foreign = livingGenerals(ctx, 'RUS')[0];
    if (foreign) expect(h.act({ type: 'war.general', warId: w.id, theater: v.id, general: foreign }).ok).toBe(false);
  });
});
