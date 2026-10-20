// Spec 0.10.0 rnk-1..rnk-4: the ten categories, Power deciding the tiers, the Score, and who reads them.
import { describe, expect, it } from 'vitest';
import { Ctx, stepInPlace } from '../src/index';
import { computeRanks, RANK_CATS, rankingsYearly } from '../src/systems/rankings';
import { evaluate } from '../src/rules/evaluate';
import { runLlmTool } from '../src/llm-tools';
import { placeView } from '../src/views-econ';
import { fresh, run } from './helpers';

describe('rnk-1/rnk-2 — the world of 1840', () => {
  const s = fresh('rnk-1840', 'SAR');
  const w = computeRanks(new Ctx(s));
  const r = (id: string) => w.ranks.get(id)!;

  it('China is first in population and GDP, sixth to tenth in Power, a secondary power', () => {
    expect(r('CHN').pos.population).toBe(1);
    expect(r('CHN').pos.gdp).toBe(1);
    expect(r('CHN').pos.power).toBeGreaterThanOrEqual(6);
    expect(r('CHN').pos.power).toBeLessThanOrEqual(10);
    expect(s.states.CHN.tier).toBe('secondary');
  });

  it('at least four of the five historical great powers are in the top 5 of Power, the fifth in the top 7', () => {
    const pos = ['GBR', 'FRA', 'RUS', 'AUS', 'PRU'].map((id) => r(id).pos.power).sort((a, b) => a - b);
    expect(pos.filter((p) => p <= 5).length).toBeGreaterThanOrEqual(4);
    expect(pos[4]).toBeLessThanOrEqual(7);
  });

  it('every grade is 0..100, the leader of each category has 100, places run 1..n', () => {
    for (const c of RANK_CATS) {
      const grades = w.ids.map((id) => r(id).note[c]);
      expect(Math.max(...grades)).toBeCloseTo(100, 5);
      expect(Math.min(...grades)).toBeGreaterThanOrEqual(0);
      expect(new Set(w.ids.map((id) => r(id).pos[c])).size).toBe(w.ids.length);
    }
    for (const id of w.ids) expect(r(id).score).toBeGreaterThanOrEqual(0);
    for (const id of w.ids) expect(r(id).score).toBeLessThanOrEqual(1000);
  });

  it('Power asks for balance: a giant without industry or fleet trails a smaller, complete country', () => {
    // China has more GDP, population and army than Prussia, and less Power
    expect(r('CHN').note.gdp).toBeGreaterThan(r('PRU').note.gdp);
    expect(r('CHN').power).toBeLessThan(r('PRU').power);
  });
});

describe('rnk-2 — the tier follows the place in Power', () => {
  it('after two Januaries: great powers in the top 8, secondaries up to 30th, minors below', () => {
    const s = run(fresh('rnk-tiers', 'SAR'), 25);
    for (const id of Object.keys(s.states)) {
      const st = s.states[id];
      if (!st.ranks || st.tier === 'insurgent' || st.dead) continue;
      const p = st.ranks.pos.power;
      if (st.tier === 'great_power') expect(p, id).toBeLessThanOrEqual(8);
      if (st.tier === 'secondary') expect(p, id).toBeLessThanOrEqual(30);
      if (st.tier === 'minor') expect(p, id).toBeGreaterThan(30);
    }
  });
});

describe('rnk-3/rnk-4 — history, the DSL and the tool', () => {
  const s = run(fresh('rnk-use', 'SAR'), 13);

  it('January keeps the ranks and one line of history a year', () => {
    const st = s.states.GBR;
    expect(st.ranks?.year).toBe(1841);
    expect(st.rankHistory?.map((h) => h.year)).toEqual([1840, 1841]);
    expect(st.rankHistory?.[1].notes?.length).toBe(RANK_CATS.length);
  });

  it('0.19.7: every state keeps its place in each category a year, and the place view shows the change since then', () => {
    const me = s.states.SAR;
    const last = me.rankHistory!.at(-1)!;
    expect(last.pos).toEqual(RANK_CATS.map((c) => me.ranks!.pos[c]));
    const v = placeView(s, 'SAR')!;
    expect(v.next).toBe(1842);
    const first = me.rankHistory![0];
    v.ten.forEach((t, i) => expect(t.since).toEqual({ year: 1840, delta: first.pos![i] - t.pos }));
    expect(v.history[0].points.map((p) => p.pos?.length)).toEqual([RANK_CATS.length, RANK_CATS.length]);
  });

  it('the DSL reads the places kept in January', () => {
    const ctx = new Ctx(s);
    const top = s.states.GBR.ranks!.pos.power;
    expect(evaluate(['rankPower', 'GBR', top], ctx)).toBe(true);
    if (top > 1) expect(evaluate(['rankPower', 'GBR', top - 1], ctx)).toBe(false);
    const navy = s.states.GBR.ranks!.pos.navy;
    expect(evaluate(['rankCategory', 'GBR', 'navy', navy], ctx)).toBe(true);
  });

  it('the rankings tool lists a category in order and a state in all of them', () => {
    const list = JSON.parse(runLlmTool(s, 'rankings', { categoria: 'marinha', quantos: 5 })) as { pos: number; id: string }[];
    expect(list.map((x) => x.pos)).toEqual([1, 2, 3, 4, 5]);
    const one = JSON.parse(runLlmTool(s, 'rankings', { estado: 'GBR' })) as { poder: number; categorias: Record<string, { pos: number }> };
    expect(one.poder).toBe(s.states.GBR.ranks!.pos.power);
    expect(Object.keys(one.categorias)).toHaveLength(RANK_CATS.length);
  });

  it('rnk-5: with historico, a state year by year and a category for the leaders', () => {
    const one = JSON.parse(runLlmTool(s, 'rankings', { estado: 'GBR', historico: true, desde: 1840 })) as { anos: { ano: number; poder: number; notas?: Record<string, number> }[] };
    expect(one.anos.map((x) => x.ano)).toEqual([1840, 1841]);
    expect(one.anos[1].poder).toBe(s.states.GBR.rankHistory![1].power);
    expect(Object.keys(one.anos[1].notas ?? {})).toContain('pib');
    const cat = JSON.parse(runLlmTool(s, 'rankings', { categoria: 'pib', historico: true, quantos: 3 })) as { estados: { id: string; serie: [number, number][] }[] };
    expect(cat.estados).toHaveLength(3);
    expect(cat.estados[0].serie.length).toBe(2);
  });

  it('the rankings cost little of a January turn', () => {
    const t = fresh('rnk-cost', 'SAR');
    for (let i = 0; i < 12; i++) stepInPlace(t, []);
    const t0 = performance.now();
    stepInPlace(t, []);
    const turn = performance.now() - t0;
    // in the tick the month's GDP is already known: warm it as the tick has it
    const c = new Ctx(t);
    computeRanks(c);
    let ranks = Infinity;
    for (let i = 0; i < 3; i++) {
      const t1 = performance.now();
      rankingsYearly(c);
      ranks = Math.min(ranks, performance.now() - t1);
    }
    // the spec asks for less than 1% of the turn; the timer of a test machine gets a wide margin
    expect(ranks).toBeLessThan(turn * 0.05);
  });
});
