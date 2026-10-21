// Spec 0.20.0 Balanço do ano: decisions with an author (bal-1), the causes of the numbers (bal-2), the verdicts (bal-3),
// the ranks (bal-4) and the review of the period (bal-5).
import { describe, expect, it } from 'vitest';
import type { GameState, PlayerAction } from '@mp/shared';
import { setBalanceOverride, stepInPlace } from '../src/index';
import { runLlmTool } from '../src/llm-tools';
import { fresh } from './helpers';

function year(seed: string, acts: Record<number, PlayerAction[]>, turns = 13, setup?: (s: GameState) => void): GameState {
  const s = fresh(seed, 'SAR');
  s.states.SAR.treasury = 600;
  setup?.(s);
  // the setup edits the game from outside: the period opens after it
  delete s.review;
  for (let t = 0; t < turns; t++) stepInPlace(s, acts[t] ?? []);
  return s;
}

const sarProvince = (s: GameState) => Object.values(s.provinces).find((p) => p.owner === 'SAR' && p.id !== s.states.SAR.capital)!.id;

describe('bal — a year of Sardinia', () => {
  let prov = '';
  const s = year('rev-1', {}, 13, (x) => {
    prov = sarProvince(x);
  });
  // the same seed again, with the player's work and the high taxes
  const t = year('rev-1', { 1: [{ type: 'invest', kind: 'railway', province: prov } as PlayerAction], 2: [{ type: 'tax.set', level: 'high' } as PlayerAction] });
  const rv = t.reviews![0];

  it('bal-5: January closes the review of 1840, with the top numbers, the ranks and the sentence', () => {
    expect(s.reviews?.length).toBe(1);
    expect(rv.id).toBe('1840');
    expect(rv.top.map((x) => x.key).slice(0, 5)).toEqual(['treasury', 'stability', 'prestige', 'debt', 'legitimacy']);
    expect(rv.ranks.map((r) => r.key).slice(0, 2)).toEqual(['power', 'score']);
    expect(rv.ranks).toHaveLength(12);
    expect(rv.verdict).toMatch(/Poder/);
    // the next period started
    expect(t.review?.ledger?.from).toBe(t.meta.turn - 1);
  });

  it('bal-1: the player\'s work and taxes, and the ministers\' own works, each with its author', () => {
    const work = rv.decisions.find((d) => d.title.startsWith('Ferrovia'))!;
    expect(work).toMatchObject({ who: 'player', area: 'eco', verdict: 'early' });
    expect(work.fx.treasury).toBeLessThan(0);
    const tax = rv.decisions.find((d) => d.title === 'Impostos: altos')!;
    expect(tax.who).toBe('player');
    expect(tax.fx.stability).toBeLessThan(0);
    // the cabinet's autonomous portfolios (interior.schools, finance.works…) started works on their own
    const cab = rv.decisions.filter((d) => d.who === 'cabinet');
    expect(cab.length).toBeGreaterThan(0);
    for (const d of cab) expect(d.by && d.ministry).toBeTruthy();
    expect(rv.authors.some((a) => a.who === 'cabinet')).toBe(true);
  });

  it('bal-2a: the causes of each top number add up to its change in the year', () => {
    for (const m of ['treasury', 'stability', 'prestige', 'legitimacy', 'debt']) {
      const top = rv.top.find((x) => x.key === m)!;
      const sum = (rv.numbers[m] ?? []).reduce((a, c) => a + c.value, 0);
      const tol = m === 'treasury' ? Math.max(1, Math.abs(top.to - top.from) * 0.01) + 0.5 : 1;
      expect(Math.abs(sum - (top.to - top.from)), m).toBeLessThanOrEqual(tol);
    }
    // the high taxes are the stability's biggest cause, through the target's "impostos" part
    expect(rv.numbers.stability[0].label).toBe('Impostos: altos');
    // the budget is one cause; its lines are kept apart
    expect(rv.numbers.treasury.some((c) => c.key === 'b:net')).toBe(true);
    expect(rv.numbers.budget.some((c) => c.label === 'Impostos')).toBe(true);
  });

  it('bal-3: the taxes cost stability: "Saiu caro"; the work still in construction: "Cedo para dizer"', () => {
    expect(rv.decisions.find((d) => d.title === 'Impostos: altos')!.verdict).toBe('costly');
    expect(rv.worst).toBe(rv.decisions.find((d) => d.title === 'Impostos: altos')!.id);
  });

  it('bal-4: who passed whom matches the two Januaries', () => {
    for (const r of rv.ranks) {
      if (r.from === undefined) continue;
      // the places lost are the ones who passed us minus the ones we passed
      expect(r.to - r.from, r.key).toBe(r.passedBy.length - r.passed.length);
    }
  });

  it('bal-7: the Advisor and the Chronicle read the review through a tool', () => {
    const r = JSON.parse(runLlmTool(t, 'balanco_do_ano', {})) as { ano: string; decisoes: { titulo: string; quem: string }[] };
    expect(r.ano).toBe('1840');
    expect(r.decisoes.some((d) => d.titulo === 'Impostos: altos' && d.quem === 'player')).toBe(true);
    const now = JSON.parse(runLlmTool(t, 'balanco_do_ano', { ano: 'atual' })) as { periodo: string };
    expect(now.periodo).toBe('em curso');
  });

  it('bal-7: with the AI on, the review asks the chronicler for the sentence, which replaces the engine\'s', () => {
    const x = fresh('rev-3', 'SAR');
    x.worldFlags.llm_available = 1;
    x.settings.models.routine = 'claude-sonnet-5-5' as never;
    let req: { id: string; fn: string } | undefined;
    for (let i = 0; i < 13; i++) req = stepInPlace(x).out.llmRequests.find((r) => r.fn === 'review.verdict') ?? req;
    expect(req?.id).toBe('rev_1840');
    const r = stepInPlace(x, [{ type: 'review.text', id: req!.id, text: 'Um ano de espera.' } as PlayerAction]);
    expect(r.out.results[0].ok).toBe(true);
    expect(x.reviews![0]).toMatchObject({ verdict: 'Um ano de espera.', verdictLlm: true });
  });

  it('bal-2c: the ledger does not change the game', () => {
    const run = (on: boolean) => {
      setBalanceOverride({ review: { on } });
      try {
        const x = fresh('rev-2', 'SAR');
        x.states.SAR.treasury = 600;
        for (let i = 0; i < 6; i++) stepInPlace(x, i === 1 ? [{ type: 'invest', kind: 'railway', province: sarProvince(x) } as PlayerAction] : []);
        return x;
      } finally {
        setBalanceOverride({});
      }
    };
    const strip = (x: GameState) =>
      JSON.stringify({
        ...x,
        review: undefined,
        reviews: undefined,
        states: Object.fromEntries(Object.entries(x.states).map(([k, v]) => [k, { ...v, investments: v.investments?.map(({ decision: _d, ...i }) => i) }])),
        wars: Object.fromEntries(Object.entries(x.wars).map(([k, { decision: _d, ...w }]) => [k, w])),
      });
    expect(strip(run(true))).toBe(strip(run(false)));
  });
});
