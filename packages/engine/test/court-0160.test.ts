// Spec 0.16.0 est-1..esc-1: the court — public esteem, the family, ties, the public agenda, marriages and scandals.
import { afterEach, describe, expect, it } from 'vitest';
import { Ctx, killCharacter, setBalanceOverride } from '../src/index';
import { baselineParts } from '../src/systems/diplomacy';
import { celebrateMarriage, courtOf, doAgenda, esteemParts, courtFamily, relationLabel, resolveScandal, seedCourts, setMatch, spouseOf, suitorsFor, tieBetween } from '../src/systems/court';
import { legitimacyBreakdown } from '../src/systems/politics';
import { fresh, run } from './helpers';

afterEach(() => setBalanceOverride({}));

describe('est-1 — the public esteem', () => {
  it('moves one point a month toward a target that is the sum of its parts; above the line, legitimacy rises', () => {
    const s = fresh('court-est', 'BRA');
    run(s, 1);
    const ctx = new Ctx(s);
    const { parts, target } = esteemParts(ctx, 'BRA');
    expect(parts.reduce((t, p) => t + p.value, 0)).toBeCloseTo(target, 0);
    const c = courtOf(ctx, 'BRA');
    c.esteem = 20;
    run(s, 1);
    expect(s.states.BRA.court!.esteem).toBeCloseTo(21, 5);
    // high esteem: a part of the legitimacy target
    s.states.BRA.court!.esteem = 90;
    s.states.BRA.court!.mods.push({ key: 'x', text: 'teste', value: 40, turn: s.meta.turn, until: s.meta.turn + 24 });
    s.states.BRA.legitimacy = 50;
    run(s, 1);
    expect(s.states.BRA.legitimacy).toBeGreaterThan(50);
    expect(legitimacyBreakdown(new Ctx(s), 'BRA').parts['estima pública alta']).toBeGreaterThan(0);
  });

  it('a monarchy whose heir is not the ruler\'s child has the part "sem herdeiro direto"', () => {
    const s = fresh('court-heir', 'BRA');
    run(s, 1);
    const ctx = new Ctx(s);
    // Austria 1840: Ferdinand I has no children; the heir is his brother
    expect(esteemParts(ctx, 'AUS').parts.find((p) => p.key === 'herdeiro')?.value).toBeLessThan(0);
    expect(esteemParts(ctx, 'FRA').parts.find((p) => p.key === 'herdeiro')).toBeUndefined();
  });
});

describe('est-2 — the public agenda', () => {
  it('an action costs the treasury, adds to the esteem and blocks another in the same quarter', () => {
    const s = fresh('court-agenda', 'BRA');
    run(s, 1);
    const ctx = new Ctx(s);
    s.states.BRA.treasury = 1000;
    const before = s.states.BRA.treasury;
    expect(doAgenda(ctx, 'BRA', 'alms')).toBeNull();
    expect(s.states.BRA.treasury).toBeLessThan(before);
    expect(s.states.BRA.court!.mods.some((m) => m.key === 'agenda:alms' && m.value > 0)).toBe(true);
    expect(doAgenda(ctx, 'BRA', 'gala')).toMatch(/trimestre/);
    // visiting the sick needs an epidemic
    s.states.BRA.court!.agendaTurn = -99;
    s.states.BRA.shockDeaths = 0;
    expect(doAgenda(ctx, 'BRA', 'hospitals')).toMatch(/epidemia/);
  });
});

describe('fam-1 — the family', () => {
  it('a reigning family comes from the content where known and from the seed elsewhere, the same for the same seed', () => {
    const a = fresh('court-fam', 'BRA');
    const b = fresh('court-fam', 'BRA');
    run(a, 1);
    run(b, 1);
    const ca = new Ctx(a);
    // France 1840: Maria Amélia and the Orléans princes
    const fra = courtFamily(ca, 'FRA');
    expect(fra.some((c) => c.name === 'Maria Amélia' && relationLabel(ca, 'FRA', c) === 'Consorte')).toBe(true);
    expect(fra.filter((c) => relationLabel(ca, 'FRA', c).startsWith('Filh')).length).toBeGreaterThanOrEqual(5);
    // a generated court is the same in two games with the same seed
    const names = (s: typeof a) => courtFamily(new Ctx(s), 'BAV').map((c) => `${c.name}/${c.born.year}`);
    expect(names(a)).toEqual(names(b));
  });

  it('a son born to the ruling couple becomes the heir and the part "sem herdeiro direto" goes away', () => {
    setBalanceOverride({ court: { birthChance: 1, fertileAge: 99, childMortality: 0 } });
    const s = fresh('court-birth', 'BRA');
    run(s, 1);
    // Austria: no children in 1840; run Januaries until a son is born
    let son = false;
    for (let y = 0; y < 8 && !son; y++) {
      run(s, 12);
      const ctx = new Ctx(s);
      const heir = s.characters[s.states.AUS.heir!];
      son = !!heir && heir.parent === s.states.AUS.ruler;
      if (son) expect(esteemParts(ctx, 'AUS').parts.find((p) => p.key === 'herdeiro')).toBeUndefined();
    }
    expect(son).toBe(true);
  });
});

describe('fam-2 — ties between houses', () => {
  it('a princess at another court is a tie in the baseline of the two states, and it ends with her death', () => {
    const s = fresh('court-tie', 'BRA');
    run(s, 1);
    const ctx = new Ctx(s);
    // Louise of Orléans, Queen of the Belgians
    const tie = tieBetween(ctx, 'FRA', 'BEL');
    expect(tie?.name).toMatch(/Luísa/);
    expect(baselineParts(ctx, 'FRA', 'BEL').parts.some((p) => p.text.startsWith('laço de família'))).toBe(true);
    killCharacter(ctx, tie!.id);
    expect(tieBetween(ctx, 'FRA', 'BEL')).toBeUndefined();
  });
});

describe('fam-3 — marriages', () => {
  it('the player gets suitors with the effects from the engine; the chosen match marries when the marriage is concluded', () => {
    const s = fresh('court-wed', 'BRA');
    run(s, 13);
    const ctx = new Ctx(s);
    // Januária, the Emperor's sister, is of age
    const jan = courtFamily(ctx, 'BRA').find((c) => c.name === 'Januária')!;
    expect(jan).toBeDefined();
    const sx = suitorsFor(ctx, 'BRA', jan.id);
    expect(sx.length).toBeGreaterThanOrEqual(2);
    const foreign = sx.find((x) => x.house !== 'noble')!;
    expect(foreign.effects.some((e) => e.text.startsWith('relação'))).toBe(true);
    expect(setMatch(ctx, 'BRA', jan.id, foreign.id)).toBeNull();
    const wed = celebrateMarriage(ctx, 'BRA', foreign.house as string);
    expect(wed).toMatch(/Januária/);
    expect(spouseOf(ctx, jan.id)?.id).toBe(foreign.id);
    expect(tieBetween(ctx, 'BRA', foreign.house as string)).toBeDefined();
  });
});

describe('esc-1 — scandals', () => {
  it('hushing leaves the esteem and keeps a risk; admitting costs esteem at once; a leak is news', () => {
    const s = fresh('court-scandal', 'BRA');
    run(s, 1);
    const ctx = new Ctx(s);
    seedCourts(ctx);
    const court = courtOf(ctx, 'BRA');
    court.scandals = [
      { id: 'sc1', theme: 'debts', who: s.states.BRA.ruler, turn: ctx.turn },
      { id: 'sc2', theme: 'duel', who: s.states.BRA.ruler, turn: ctx.turn },
    ];
    const before = esteemParts(ctx, 'BRA').target;
    resolveScandal(ctx, 'BRA', 'sc1', 'hush');
    expect(esteemParts(ctx, 'BRA').target).toBeCloseTo(before, 5);
    expect(court.scandals[0].risk).toBeGreaterThan(0);
    resolveScandal(ctx, 'BRA', 'sc2', 'admit');
    expect(esteemParts(ctx, 'BRA').target).toBeLessThan(before);
    // a certain leak in the next January
    court.scandals[0].risk = 1;
    run(s, 12);
    expect(s.chronicle.some((e) => e.kind === 'court' && /vem à tona/.test(e.text))).toBe(true);
  });
});
