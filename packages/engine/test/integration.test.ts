// Negotiated integration (confederation, personal union, consented annexation), the great powers' reaction
// and the open audience agenda (a package of ordinary asks judged as a whole).
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, addTreaty, applyAudience } from '../src/index';
import { acceptance } from '../src/systems/diplomacy';
import { audienceTopics, concludeTopic } from '../src/systems/audience';
import { abdicationCost, powerConcerns } from '../src/systems/integration';
import { packageAcceptance } from '../src/systems/agenda';
import { fresh } from './helpers';

const P = 'SAR';
const setup = (seed = 'integration') => {
  const s = fresh(seed, P);
  return { s, ctx: new Ctx(s) };
};

describe('integration agenda', () => {
  it('is offered in audiences next to the open agenda', () => {
    const { ctx } = setup();
    const t = audienceTopics(ctx, 'TUS');
    expect(t.find((x) => x.id === 'integrate')?.ok).toBe(true);
    expect(t.find((x) => x.id === 'open_agenda')?.ok).toBe(true);
  });

  it('annexation needs a ladder: customs union, confederation or a strong national movement first', () => {
    const { ctx } = setup();
    const before = acceptance(ctx, P, 'TUS', 'integrate', { level: 'annex', terms: 'plebiscite' });
    expect(before.impossible).toBe(true);
    expect(before.reason).toMatch(/laço prévio/);
    addTreaty(ctx, 'customs_union', [P, 'TUS'], undefined, 'Lega doganale', P);
    const after = acceptance(ctx, P, 'TUS', 'integrate', { level: 'annex', terms: 'plebiscite' });
    expect(after.impossible).toBeFalsy();
    expect(after.T).toBe(85);
    expect(after.parts.uniao_aduaneira).toBeGreaterThan(0);
  });

  it('the Pope does not abdicate, a great power never integrates, and a house with an heir needs a marriage', () => {
    const { s, ctx } = setup();
    expect(acceptance(ctx, P, 'PAP', 'integrate', { level: 'annex' }).reason).toMatch(/pontífice/);
    expect(acceptance(ctx, P, 'AUS', 'integrate', { level: 'confederation' }).reason).toMatch(/grande potência/);
    const pu = acceptance(ctx, P, 'TUS', 'integrate', { level: 'personal_union' });
    expect(pu.reason).toMatch(/herdeiro/);
    s.diplomacy.cooldowns = { ...(s.diplomacy.cooldowns ?? {}), [`dynastic_marriage:${P}:TUS`]: ctx.turn + 60 };
    const wed = acceptance(ctx, P, 'TUS', 'integrate', { level: 'personal_union' });
    expect(wed.impossible).toBeFalsy();
    expect(wed.parts.casamento).toBe(15);
  });

  it('a confederation is a named treaty led by the proposer; others join the same one', () => {
    const { s, ctx } = setup();
    concludeTopic(ctx, 'TUS', 'integrate', { level: 'confederation' });
    const conf = s.diplomacy.treaties.find((t) => t.type === 'confederation' && t.members.includes('TUS'))!;
    expect(conf.leader).toBe(P);
    expect(conf.name).toBe('Confederação da Itália');
    concludeTopic(ctx, 'LUC', 'integrate', { level: 'confederation' });
    expect(conf.members).toEqual(expect.arrayContaining([P, 'TUS', 'LUC']));
    expect(acceptance(ctx, P, 'TUS', 'integrate', { level: 'confederation' }).reason).toMatch(/mesma confederação/);
  });

  it('annexation with abdication: the ruler is paid, the state joins, a guarantor resents it with a casus belli', () => {
    const { s, ctx } = setup();
    addTreaty(ctx, 'guarantee', ['AUS', 'TUS']);
    expect(powerConcerns(ctx, P, 'TUS').find((c) => c.gp === 'AUS')?.kind).toBe('strong');
    const cost = abdicationCost(ctx, 'TUS');
    s.states[P].treasury = cost + 50;
    const provs = ctx.provincesOf('TUS').length;
    const relBefore = ctx.relation('AUS', P);
    const before = ctx.provincesOf(P).length;
    const text = concludeTopic(ctx, 'TUS', 'integrate', { level: 'annex', terms: 'title' });
    expect(text).toMatch(/abdica/);
    expect(ctx.exists('TUS')).toBe(false);
    expect(ctx.provincesOf(P).length).toBe(before + provs);
    expect(s.states[P].treasury).toBe(50);
    expect(ctx.relation('AUS', P)).toBeLessThan(relBefore - 20);
    expect(s.diplomacy.casusBelli.some((c) => c.from === 'AUS' && c.to === P && c.type === 'treaty_violation')).toBe(true);
    expect(text).toMatch(/Reação/);
  });

  it('a plebiscite is decided by the engine (seeded), and a rejected one keeps the state and cools relations', () => {
    const outcomes = new Set<boolean>();
    for (const seed of ['pleb-a', 'pleb-b', 'pleb-c', 'pleb-d', 'pleb-e', 'pleb-f']) {
      const { ctx } = setup(seed);
      addTreaty(ctx, 'customs_union', [P, 'TUS'], undefined, 'Lega', P);
      const rel = ctx.relation(P, 'TUS');
      const text = concludeTopic(ctx, 'TUS', 'integrate', { level: 'annex', terms: 'plebiscite' });
      const joined = !ctx.exists('TUS');
      outcomes.add(joined);
      if (!joined) {
        expect(text).toMatch(/rejeita/);
        expect(ctx.relation(P, 'TUS')).toBeLessThan(rel);
        expect(acceptance(ctx, P, 'TUS', 'integrate', { level: 'confederation' }).reason).toMatch(/plebiscito acaba de rejeitar/);
      }
      // same seed, same answer
      const again = setup(seed);
      addTreaty(again.ctx, 'customs_union', [P, 'TUS'], undefined, 'Lega', P);
      concludeTopic(again.ctx, 'TUS', 'integrate', { level: 'annex', terms: 'plebiscite' });
      expect(!again.ctx.exists('TUS')).toBe(joined);
    }
    expect(outcomes.size).toBe(2); // these seeds cover both a yes and a no
  });
});

describe('open agenda (package)', () => {
  it('an impossible ask makes the package impossible, named in Portuguese', () => {
    const { ctx } = setup();
    const r = packageAcceptance(ctx, P, 'TUS', { package: { asks: [{ action: 'non_aggression' }, { action: 'integrate', params: { level: 'annex' } }] } });
    expect(r.impossible).toBe(true);
    expect(r.reason).toMatch(/^Anexação consentida/);
  });

  it('extra asks cost, unknown actions and duplicates are dropped, at most three asks', () => {
    const { ctx } = setup();
    const one = packageAcceptance(ctx, P, 'TUS', { package: { asks: [{ action: 'non_aggression' }] } });
    const two = packageAcceptance(ctx, P, 'TUS', { package: { asks: [{ action: 'non_aggression' }, { action: 'military_access' }, { action: 'declare_war' }, { action: 'non_aggression' }] } });
    expect(two.S).toBeLessThan(one.S);
    expect(packageAcceptance(ctx, P, 'TUS', { package: { asks: [] } }).impossible).toBe(true);
  });

  it('closing an agreed package in an audience executes every ask', () => {
    const h = new GameHost();
    h.newGame({ seed: 'package-close', playerState: P });
    const ctx = new Ctx(h.state);
    h.state.audiences.sOffsets[`${P}:TUS:open_agenda`] = 60;
    const params = { package: { asks: [{ action: 'non_aggression' }, { action: 'military_access' }] } };
    const r = applyAudience(ctx, { type: 'audience.apply', target: 'TUS', topic: 'open_agenda', delta: 0, argumentTags: [], params, conclude: true, characterId: h.state.states.TUS.ruler });
    expect(r.ok).toBe(true);
    expect(ctx.hasTreaty(P, 'TUS', 'non_aggression')).toBe(true);
    expect(ctx.hasTreaty(P, 'TUS', 'military_access')).toBe(true);
  });
});
