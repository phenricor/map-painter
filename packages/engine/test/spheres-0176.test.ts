// 0.17.6: a sphere treaty and the protected state's sphereOf never disagree (a Cronista treaty used to leave the
// record without the bond: the protector's panel said "in your sphere", the protected state's said "in no sphere").
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost } from '../src/index';
import { reconcileSpheres } from '../src/systems/spheres';

function game(): GameHost {
  const h = new GameHost();
  h.newGame({ seed: 'sph176', playerState: 'JAP' });
  h.state.states.JAP.tier = 'great_power';
  return h;
}
const minor = (h: GameHost) => Object.values(h.state.states).find((x) => x.id !== 'JAP' && x.tier !== 'great_power' && x.tier !== 'insurgent' && !x.overlord && !x.sphereOf)!.id;

describe('rev-13 — a sphere is a bond, not only a record', () => {
  it('the Cronista’s sphere treaty puts the state in the sphere; removing it takes the state out', () => {
    const h = game();
    const x = minor(h);
    expect(h.editor({ op: 'treaty_add', type: 'sphere', members: ['JAP', x] })).toBeNull();
    expect(h.state.states[x].sphereOf).toBe('JAP');
    const t = h.state.diplomacy.treaties.find((y) => y.type === 'sphere' && y.members[1] === x)!;
    expect(h.editor({ op: 'treaty_remove', id: t.id })).toBeNull();
    expect(h.state.states[x].sphereOf).toBeUndefined();
  });

  it('an old save with the record and no bond is repaired: the bond when legal, else the record goes', () => {
    const h = game();
    const x = minor(h);
    h.state.diplomacy.treaties.push({ id: 'tr_old', type: 'sphere', members: ['JAP', x], started: { year: 1880, month: 1 } });
    reconcileSpheres(new Ctx(h.state));
    expect(h.state.states[x].sphereOf).toBe('JAP');
    const y = minor(h);
    h.state.states[y].sphereOf = 'GBR';
    h.state.diplomacy.treaties = h.state.diplomacy.treaties.filter((t) => !(t.type === 'sphere' && t.members[1] === y));
    h.state.diplomacy.treaties.push({ id: 'tr_bad', type: 'sphere', members: ['JAP', y], started: { year: 1880, month: 1 } });
    reconcileSpheres(new Ctx(h.state));
    expect(h.state.diplomacy.treaties.some((t) => t.id === 'tr_bad')).toBe(false);
    expect(h.state.states[y].sphereOf).toBe('GBR');
    expect(h.state.diplomacy.treaties.some((t) => t.type === 'sphere' && t.members[0] === 'GBR' && t.members[1] === y)).toBe(true);
  });

  it('a fresh game is already consistent (nothing to repair)', () => {
    const h = new GameHost();
    h.newGame({ seed: 'sph176b', playerState: 'GBR' });
    const before = JSON.stringify(h.state.diplomacy.treaties);
    reconcileSpheres(new Ctx(h.state));
    expect(JSON.stringify(h.state.diplomacy.treaties)).toBe(before);
  });
});
