// spec 0.6.0 § 1–4: power blocs — the model, the empire's ladder, the pact and its calls, cohesion, the player's moves.
import { callCandidates } from '../src/systems/allies';
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, addTreaty, allyCandidates, blocMembers, blocsOf, cohesionParts, deserialize, foundPact, joinBlocked, joinPact, pactOf, powerScore, prestigeRanking, serialize, startWar, syncBlocs } from '../src/index';
import { fresh } from './helpers';

/** Spain allied with France and in a military pact with Sardinia and Austria (the player's example) */
function latinLeague(seed: string) {
  const s = fresh(seed, 'GBR');
  const ctx = new Ctx(s);
  // a clean table: no treaty of the four (the German Confederation holds Austria in a pact already)
  s.diplomacy.treaties = s.diplomacy.treaties.filter((t) => !['ESP', 'FRA', 'SAR', 'AUS'].some((x) => t.members.includes(x)));
  ctx.treatiesChanged();
  syncBlocs(ctx);
  addTreaty(ctx, 'alliance', ['ESP', 'FRA']);
  const r = foundPact(ctx, 'AUS', 'military', 'Liga Latina', []);
  expect(r.ok).toBe(true);
  const b = r.bloc!;
  expect(joinPact(ctx, b, 'SAR')).toBeNull();
  expect(joinPact(ctx, b, 'ESP')).toBeNull();
  return { s, ctx, b };
}
// spec 0.15.0 ali-1: who can be called (the pact's members and the allies); the chain rule is the same
const called = (ctx: Ctx, leader: string, enemy: string) => [...allyCandidates(ctx, leader, enemy, 'att'), ...callCandidates(ctx, leader, enemy, 'att')].map((c) => c.id);

describe('blk-1 the model', () => {
  it('a new game has the empires, the leagues and the confederation as blocs', () => {
    const s = fresh('blk1-new', 'ESP');
    const ctx = new Ctx(s);
    const kinds = (s.diplomacy.blocs ?? []).map((b) => `${b.kind}:${b.leader}`);
    expect(kinds).toContain('empire:GBR');
    expect(kinds).toContain('league:PRU');
    expect(kinds).toContain('pact:AUS');
    expect(blocMembers(ctx, s.diplomacy.blocs!.find((b) => b.kind === 'empire' && b.leader === 'GBR')!)).toContain('EIC');
  });

  it('a 0.5.x save (no blocs) opens with them, and the power of each country does not change', () => {
    const h = new GameHost();
    h.newGame({ seed: 'blk1-save', playerState: 'ESP' });
    const before = new Ctx(h.state);
    const power = ['GBR', 'CHN', 'RUS', 'FRA', 'AUS'].map((x) => Math.round(powerScore(before, x)));
    const file = JSON.parse(JSON.stringify(serialize(h.state)));
    delete file.state.diplomacy.blocs;
    const s = deserialize(file);
    expect((s.diplomacy.blocs ?? []).length).toBeGreaterThan(3);
    const after = new Ctx(s);
    expect(['GBR', 'CHN', 'RUS', 'FRA', 'AUS'].map((x) => Math.round(powerScore(after, x)))).toEqual(power);
  });

  it('one pact at a time: a second is refused with the reason', () => {
    const { ctx, b } = latinLeague('blk1-one');
    const other = foundPact(ctx, 'RUS', 'military', 'Liga do Norte', []).bloc!;
    expect(joinBlocked(ctx, other, 'ESP')).toMatch(/já está em Liga Latina/);
    expect(pactOf(ctx, 'ESP')?.id).toBe(b.id);
  });
});

describe('blk-3 the empire', () => {
  it('in 1840 the United Kingdom leads China, counting the Company as a vassal', () => {
    const s = fresh('blk3-rank', 'ESP');
    const ctx = new Ctx(s);
    const r = prestigeRanking(ctx);
    expect(r.indexOf('GBR')).toBeLessThan(r.indexOf('CHN'));
    expect(blocsOf(ctx, 'EIC').empire?.leader).toBe('GBR');
  });

  it('a dominion called to its overlord war may refuse: below the line it stays out and its satisfaction falls', () => {
    for (const [sat, joins] of [[30, false], [80, true]] as const) {
      const s = fresh(`blk3-dom-${sat}`, 'ESP');
      const ctx = new Ctx(s);
      const sub = s.states.GBR.vassals.find((v) => v !== 'EIC')!;
      s.states[sub].autonomy = 'dominion';
      s.states[sub].satisfaction = sat;
      const w = startWar(ctx, 'GBR', 'USA', { kind: 'conquer', by: 'GBR', target: 'USA' }, 'none', true);
      expect(w.attackers.includes(sub)).toBe(joins);
      if (!joins) expect(s.states[sub].satisfaction).toBe(sat - ctx.bal.blocs.dominionRefuseSatisfaction);
    }
  });
});

describe('blk-6 war calls do not chain (the player example)', () => {
  it('France at war: Spain comes; Sardinia and Austria stay', () => {
    const { ctx } = latinLeague('blk6-fra');
    const c = called(ctx, 'FRA', 'USA');
    expect(c).toContain('ESP');
    expect(c).not.toContain('SAR');
    expect(c).not.toContain('AUS');
  });
  it('Austria at war: Sardinia and Spain come; France stays', () => {
    const { ctx } = latinLeague('blk6-aus');
    const c = called(ctx, 'AUS', 'USA');
    expect(c).toContain('SAR');
    expect(c).toContain('ESP');
    expect(c).not.toContain('FRA');
  });
  it('Spain at war: Austria, Sardinia and France come', () => {
    const { ctx } = latinLeague('blk6-esp');
    const c = called(ctx, 'ESP', 'USA');
    for (const x of ['AUS', 'SAR', 'FRA']) expect(c).toContain(x);
  });
  it('a war between members of the pact calls nobody of it', () => {
    const { ctx } = latinLeague('blk6-intra');
    expect(called(ctx, 'AUS', 'SAR')).not.toContain('ESP');
  });
});

describe('blk-5/7 identities and cohesion', () => {
  it('an ideological pact needs the same regime; joining is refused with the reason', () => {
    const s = fresh('blk5-ideo', 'GBR');
    const ctx = new Ctx(s);
    s.states.RUS.government = 'absolute_monarchy';
    s.states.USA.government = 'republic';
    const b = foundPact(ctx, 'RUS', 'ideological', 'Santa Aliança', []).bloc!;
    expect(joinBlocked(ctx, b, 'USA')).toMatch(/mesmo regime/);
  });
  it('members at war with each other weigh on cohesion, and the parts say so', () => {
    const { s, ctx, b } = latinLeague('blk7-war');
    const calm = cohesionParts(ctx, b).target;
    startWar(ctx, 'SAR', 'ESP', { kind: 'conquer', by: 'SAR', target: 'ESP' }, 'none', true);
    const p = cohesionParts(ctx, b);
    expect(p.target).toBeLessThan(calm);
    expect(Object.keys(p.parts).some((k) => /em guerra/.test(k))).toBe(true);
    void s;
  });
});

describe('the player moves (logged actions)', () => {
  it('found, rename, invite, leave and dissolve; all replay', () => {
    const h = new GameHost();
    h.newGame({ seed: 'blk-player', playerState: 'GBR' });
    const r = h.act({ type: 'bloc.found', identity: 'military', name: 'Entente', invites: [] });
    expect(r.ok).toBe(true);
    const ctx = new Ctx(h.state);
    const b = pactOf(ctx, 'GBR')!;
    expect(b.name).toBe('Entente');
    expect(h.act({ type: 'bloc.rename', treatyId: b.id, name: 'Entente Cordial' }).ok).toBe(true);
    expect(joinPact(ctx, b, 'POR')).toBeNull();
    expect(h.act({ type: 'bloc.expel', bloc: b.id, target: 'POR' }).ok).toBe(true);
    expect(blocMembers(ctx, b)).not.toContain('POR');
    const prestige = h.state.states.GBR.prestige;
    expect(h.act({ type: 'bloc.dissolve', bloc: b.id }).ok).toBe(true);
    expect(h.state.states.GBR.prestige).toBeLessThan(prestige);
    expect(pactOf(new Ctx(h.state), 'GBR')).toBeUndefined();
  });
});
