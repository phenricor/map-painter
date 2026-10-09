// spec 0.6.4 blk-15: every bloc opens a page of its own — members by place, strength and cohesion with their parts,
// what it does, and where the player stands with it.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, addTreaty, syncBlocs } from '../src/index';

function host(player: string, seed = 'b064'): GameHost {
  const h = new GameHost();
  h.newGame({ seed: `${seed}-${player}`, playerState: player });
  return h;
}

describe('blk-15 the page of a bloc', () => {
  it('the British Empire: subjects by rung, "via" for a subject of a subject, the subjects’ share of strength, no cohesion', () => {
    const h = host('ESP');
    const ctx = new Ctx(h.state);
    const v = ['NEP', 'BHU', 'SIK', 'AFG'].find((x) => ctx.exists(x) && !h.state.states[x].overlord)!;
    addTreaty(ctx, 'vassalage', ['EIC', v]);
    syncBlocs(ctx);
    const d = h.blocDetail('emp:GBR')!;
    expect(d.kindLabel).toBe('império');
    expect(d.cohesion).toBeNull();
    expect(d.groups[0].members[0]).toMatchObject({ id: 'GBR', role: 'soberano' });
    const all = d.groups.flatMap((g) => g.members);
    expect(all.find((m) => m.id === 'EIC')).toBeDefined();
    expect(all.find((m) => m.id === v)!.role).toMatch(/via /);
    expect(d.groups.slice(1).every((g) => g.rights.length > 0)).toBe(true);
    // seen from Spain, the rights speak of the British, not of "você"
    expect(d.groups.flatMap((g) => g.rights).join(' ')).not.toMatch(/você|sua política|suas guerras/);
    // a sphere member's loyalty is its relation with the protector
    const sphere = d.groups.find((g) => g.label === 'esfera')?.members[0];
    if (sphere) expect(sphere.loyalty).toBe(Math.round(Math.max(0, Math.min(100, 50 + ctx.relation(sphere.id, 'GBR') / 2))));
    expect(d.strength.parts[1].value).toBeGreaterThan(0);
    expect(d.strength.rank).toBeGreaterThanOrEqual(1);
    expect(d.you.text).toMatch(/não recebe pedidos de entrada/);
    expect(d.you.manage).toBeUndefined();
  });

  it('the German Confederation: defence only, cohesion with its parts, loyal members, and for Spain how one enters', () => {
    const h = host('ESP');
    const id = h.blocScreen()!.all.find((b) => b.name === 'Confederação Germânica')!.id;
    const d = h.blocDetail(id)!;
    expect(d.kindLabel).toBe('confederação · só defesa');
    expect(d.cohesion!.parts.length).toBeGreaterThan(0);
    const members = d.groups[0].members;
    expect(members[0].role).toBe('líder');
    expect(members.slice(1).every((m) => typeof m.loyalty === 'number')).toBe(true);
    expect(d.you.text).toMatch(/por convite de /);
    expect(d.losses).toContain('só chama para defender, nunca para atacar');
  });

  it('a league: the gain in taxes, and for one outside "Pedir adesão" with the position', () => {
    const h = host('ESP');
    const row = h.blocScreen()!.all.find((b) => b.kind === 'league' && !b.mine)!;
    const d = h.blocDetail(row.id)!;
    expect(d.gains.join(' ')).toMatch(/impostos e alfândega/);
    expect(d.you.join).toMatchObject({ target: row.leader });
    expect(typeof d.you.join!.S).toBe('number');
  });

  it('the player’s own pact: "você" and "Gerir"', () => {
    const h = host('ESP');
    h.editor({ op: 'bloc_create', kind: 'pact', identity: 'military', leader: 'ESP', members: ['SAR'], name: 'Liga Latina' });
    const id = h.blocScreen()!.all.find((b) => b.name === 'Liga Latina')!.id;
    const d = h.blocDetail(id)!;
    expect(d.mine).toBe(true);
    expect(d.you).toMatchObject({ manage: 'pact' });
    expect(d.groups[0].members.find((m) => m.id === 'ESP')!.me).toBe(true);
    expect(h.blocDetail('no-such-bloc')).toBeNull();
  });
});
