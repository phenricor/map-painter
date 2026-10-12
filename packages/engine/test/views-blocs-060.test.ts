// spec 0.6.0 blk-14: what the blocs screen reads — the slots, every bloc, the ladder, the peoples and the audience,
// founding a pact, and who comes to the player's war.
import { describe, expect, it } from 'vitest';
import { GameHost } from '../src/index';

function spain(): GameHost {
  const h = new GameHost();
  h.newGame({ seed: 'blk14', playerState: 'ESP' });
  return h;
}

describe('blk-14 the screen', () => {
  it('the three slots fill as the player joins blocs; a new league or pact shows this month', () => {
    const h = spain();
    let sc = h.blocScreen()!;
    expect(sc.slots.pact).toBeNull();
    expect(sc.found!.identities.map((i) => i.id)).toEqual(['military', 'ideological', 'religious']);
    expect(h.editor({ op: 'bloc_create', kind: 'pact', identity: 'military', leader: 'ESP', members: ['SAR'], name: 'Liga Latina' })).toBeNull();
    expect(h.editor({ op: 'treaty_add', type: 'alliance', members: ['ESP', 'FRA'] })).toBeNull();
    sc = h.blocScreen()!;
    expect(sc.slots.pact).toMatchObject({ name: 'Liga Latina', lead: true });
    expect(sc.alliances.map((a) => a.id)).toContain('FRA');
    expect(sc.pact!.members.map((m) => m.id)).toEqual(['ESP', 'SAR']);
    expect(sc.found).toBeNull();
    expect(sc.all.find((b) => b.name === 'Liga Latina')).toMatchObject({ kind: 'pact', mine: true, renamable: true });
  });

  it('who comes to the war: the pact and the ally come, the league says why it does not', () => {
    const h = spain();
    h.editor({ op: 'bloc_create', kind: 'pact', identity: 'military', leader: 'ESP', members: ['SAR', 'AUS'], name: 'Liga Latina' });
    h.editor({ op: 'treaty_add', type: 'alliance', members: ['ESP', 'FRA'] });
    h.editor({ op: 'bloc_create', kind: 'league', leader: 'ESP', members: ['POR'], name: 'União Ibérica' });
    const rows = h.warCalls('USA');
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    // spec 0.15.0 ali-3: they come only if called and willing (America is far: the reach weighs); each is listed
    for (const x of ['AUS', 'SAR', 'FRA']) expect(['yes', 'no']).toContain(by[x]?.comes);
    expect(by.AUS.why).toBe('Liga Latina');
    expect(by.FRA.why).toBe('aliança');
    expect(by.POR).toMatchObject({ comes: 'no' });
    expect(by.POR.why).toMatch(/liga comercial não chama/);
  });

  it('the empire tab: the Philippines in the list, the audience with the chance and what it costs; sphere only for a great power', () => {
    const h = spain();
    const sc = h.blocScreen()!;
    const phi = sc.peoples.find((p) => p.nation === 'philippines')!;
    expect(phi.provinces.length).toBe(19);
    expect(sc.grantRungs.map((r) => r.id)).not.toContain('sphere');
    const o = h.releaseOffer('philippines', 'dominion', 0.05);
    expect(o.blocked).toBeNull();
    expect(o.chance).toBeGreaterThan(0);
    expect(o.losses.join(' ')).toMatch(/19 províncias/);
    expect(h.releaseOffer('philippines', 'sphere', 0).blocked).toMatch(/grande potência/);
    const gbr = new GameHost();
    gbr.newGame({ seed: 'blk14-gbr', playerState: 'GBR' });
    const lad = gbr.blocScreen()!.empire!.ladder;
    expect(lad.find((r) => r.rung === 'company')!.subjects.map((x) => x.id)).toContain('EIC');
    expect(lad.find((r) => r.rung === 'sphere')!.subjects.map((x) => x.id)).toContain('POR');
  });

  it('founding from the screen: a pact with no member yet stays for its grace months', () => {
    const h = spain();
    expect(h.act({ type: 'bloc.found', identity: 'religious', name: 'Liga da Fé', invites: [] }).ok).toBe(true);
    expect(h.blocScreen()!.slots.pact?.name).toBe('Liga da Fé');
    h.advance(1);
    expect(h.blocScreen()!.slots.pact?.name).toBe('Liga da Fé');
  });
});
