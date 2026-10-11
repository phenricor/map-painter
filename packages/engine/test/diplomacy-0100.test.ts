// spec 0.10.0 dip-1..dip-5: links between states, the distance that shrinks with the era, the marriage of crowns,
// isolation, and the geography of military access and customs unions.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, acceptance } from '../src/index';
import { distancePenalty, hasLink, linksBetween } from '../src/systems/links';

function game(player = 'SAR', seed = 'd0100') {
  const h = new GameHost();
  h.newGame({ seed: `${seed}-${player}`, playerState: player });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}

describe('dip-1 links', () => {
  it('Britain and Japan in 1840: no link, so the treaties are impossible with the reason; improving relations is not', () => {
    const { ctx } = game();
    expect(hasLink(ctx, 'GBR', 'JAP')).toBe(false);
    for (const a of ['alliance', 'customs_union', 'dynastic_marriage'] as const) {
      const r = acceptance(ctx, 'GBR', 'JAP', a);
      expect(r.impossible, a).toBe(true);
      expect(r.reason, a).toBeTruthy();
    }
    expect(acceptance(ctx, 'GBR', 'JAP', 'improve_relations').impossible).toBe(false);
  });

  it('France and Prussia: a link by the border', () => {
    const { ctx } = game();
    expect(linksBetween(ctx, 'FRA', 'PRU').map((l) => l.kind)).toContain('border');
  });
});

describe('dip-2 distance and era', () => {
  it('the same distance weighs less in 1900 than in 1850', () => {
    const { s, ctx } = game();
    s.meta.date = { year: 1850, month: 1 } as never;
    const early = distancePenalty(new Ctx(s), 'GBR', 'JAP');
    s.meta.date = { year: 1900, month: 1 } as never;
    const late = distancePenalty(new Ctx(s), 'GBR', 'JAP');
    expect(early.km).toBeGreaterThan(8000);
    expect(late.value).toBeGreaterThan(early.value);
    expect(ctx).toBeDefined();
  });
});

describe('dip-3 and dip-4 marriage and isolation', () => {
  it('an Asian crown does not marry a European house before 1880', () => {
    const { s, ctx } = game();
    s.states.JAP.flags = { ...s.states.JAP.flags };
    delete s.states.JAP.flags.isolated;
    const r = acceptance(ctx, 'RUS', 'JAP', 'dynastic_marriage');
    expect(r.impossible).toBe(true);
    expect(r.reason).toMatch(/1880|interesse|monarquias/);
  });

  it('isolated Japan refuses any treaty with the reason', () => {
    const { s, ctx } = game();
    s.states.JAP.flags.isolated = true;
    const r = acceptance(ctx, 'CHN', 'JAP', 'alliance');
    expect(r.impossible).toBe(true);
    expect(r.reason).toMatch(/fechado/);
  });
});

describe('dip-5 geography', () => {
  it('Prussia and Japan cannot form a customs union; Prussia and Bavaria are not blocked by geography', () => {
    const { ctx } = game();
    expect(acceptance(ctx, 'PRU', 'JAP', 'customs_union').reason).toMatch(/fronteira|rota|fechado|interesse/);
    const bav = acceptance(ctx, 'PRU', 'BAV', 'customs_union');
    expect(bav.reason ?? '').not.toMatch(/rota marítima|tarifas dos dois/);
  });
});
