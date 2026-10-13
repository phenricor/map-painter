// Spec 0.17.1 (the review of 0.17.0): the law's options show the engine's own effects and the groups' mood change; the
// law row's seal compares the option in force with the agenda; the row names at most two groups for and against.
import { describe, expect, it } from 'vitest';
import { LAW_IDS } from '@mp/shared';
import { Ctx, GameHost } from '../src/index';
import { lawOptionsView, lawRowFit, lawSides } from '../src/views-politics';
import { governmentAgenda, type AgendaItem } from '../src/systems/govagenda';
import { lawLevel } from '../src/systems/factions';

function game(seed: string): GameHost {
  const h = new GameHost();
  h.newGame({ seed, playerState: 'GBR' });
  return h;
}

describe('rev-1 — every option of every law says what it does', () => {
  it('an option that is not in force has effects, locks, unlocks or groups for and against', () => {
    const h = game('rev1');
    const ctx = new Ctx(h.state);
    const empty: string[] = [];
    for (const law of LAW_IDS) {
      const v = lawOptionsView(ctx, 'GBR', law)!;
      expect(v.options.length).toBeGreaterThanOrEqual(2);
      for (const o of v.options) {
        if (o.now) continue;
        if (!o.effects.length && !o.locks.length && !o.unlocks.length && !o.backers.length && !o.opponents.length) empty.push(`${law}:${o.level}`);
        for (const b of o.backers) expect(b.value).toBeGreaterThan(0);
        for (const b of o.opponents) expect(b.value).toBeLessThan(0);
      }
    }
    expect(empty).toEqual([]);
  });
});

describe('rev-2 — the row: the option in force against the agenda, and the faces', () => {
  it('a law already at the agenda’s target seals positive; one away from it, negative', () => {
    const h = game('rev2');
    const ctx = new Ctx(h.state);
    const now = lawLevel(ctx, 'GBR', 'tariff');
    const at: AgendaItem[] = [{ id: 'law:tariff', kind: 'law', law: 'tariff', level: now, weight: 2, source: 'directive', text: 't' }];
    const far: AgendaItem[] = [{ id: 'law:tariff', kind: 'law', law: 'tariff', level: now === 0 ? 2 : 0, weight: 2, source: 'directive', text: 't' }];
    expect(lawRowFit(ctx, 'GBR', 'tariff', at).score).toBeGreaterThan(0);
    expect(lawRowFit(ctx, 'GBR', 'tariff', far).score).toBeLessThan(0);
    expect(governmentAgenda(ctx, 'GBR').length).toBeGreaterThan(0);
    for (const law of LAW_IDS) {
      const s = lawSides(ctx, 'GBR', law);
      expect(s.favor.length).toBeLessThanOrEqual(2);
      expect(s.against.length).toBeLessThanOrEqual(2);
      expect(s.favor.some((x) => s.against.some((y) => y.id === x.id))).toBe(false);
    }
  });
});

describe('rev-3 — subgroups follow the country', () => {
  it('more technology raises iron and coal and the scientists; more grudge makes a subgroup lose ground', async () => {
    const { factionTargets, factionsYearly } = await import('../src/systems/subgroups');
    const { typeIdeal } = await import('../src/systems/lawbook');
    const h = game('rev3');
    const ctx = new Ctx(h.state);
    const share = (t: 'industry' | 'intelligentsia', kind: string) => factionTargets(ctx, 'GBR', t).find((x) => x.kind === kind)?.share ?? 0;
    const heavy0 = share('industry', 'heavy');
    const sci0 = share('intelligentsia', 'scientists');
    h.state.states.GBR.tech.industry += 2;
    expect(share('industry', 'heavy')).toBeGreaterThan(heavy0);
    expect(share('intelligentsia', 'scientists')).toBeGreaterThan(sci0);
    // grudge drag: the same group, one subgroup with grudge 100, walks below its target
    const g = h.state.states.FRA.politics!.groups.find((x) => (x.factions?.length ?? 0) > 1 && x.type !== 'clergy')!;
    const f = g.factions![0];
    const t = factionTargets(ctx, 'FRA', g.type).find((x) => `${g.id}:${x.kind}` === f.id)!.share;
    f.share = t;
    f.grudge = 100;
    factionsYearly(ctx, (ty, law) => typeIdeal(ty, law)[0], () => undefined);
    expect(f.share).toBeLessThan(t);
  });
});
