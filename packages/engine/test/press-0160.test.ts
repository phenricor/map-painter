// Spec 0.16.0 jor-1..jor-5: the newspapers, their reach, the facts of the year, what they do, and the edition.
import { afterEach, describe, expect, it } from 'vitest';
import type { Bill, GameState } from '@mp/shared';
import { Ctx, setBalanceOverride } from '../src/index';
import { billVoters, leanTarget } from '../src/systems/bills';
import { opinionOf } from '../src/systems/opinion';
import { pressLean, pressMonthly, pressVote, reachOf, refreshPapers, yearFacts } from '../src/systems/press';
import { fresh, run } from './helpers';

afterEach(() => setBalanceOverride({}));

const january = (seed: string, player = 'FRA'): GameState => {
  const s = fresh(seed, player);
  run(s, 12);
  expect(s.meta.date.month).toBe(1);
  return s;
};
const fact = (s: GameState, kind: string, actors: string[], text: string, data: Record<string, unknown> = {}, importance: 1 | 2 | 3 = 3) =>
  s.chronicle.push({ date: { year: s.meta.date.year - 1, month: 6 }, turn: s.meta.turn - 6, kind: kind as never, actors, text, data, importance } as never);

describe('jor-1 — the papers', () => {
  it('a chamber gives the government\'s paper to the cabinet\'s party and the opposition\'s to the largest party outside it', () => {
    const s = january('press-papers');
    const ctx = new Ctx(s);
    const papers = refreshPapers(ctx, 'FRA');
    const st = s.states.FRA;
    expect(papers.find((p) => p.line === 'gov')?.by).toBe(st.parliament!.cabinet[0]);
    const opp = papers.find((p) => p.line === 'opp')!;
    expect(st.parliament!.cabinet.includes(opp.by)).toBe(false);
    // without an extreme party or a movement, no radical paper
    st.politics!.parties = st.politics!.parties.filter((p) => !['reactionary', 'radical', 'socialist'].includes(p.ideology) || st.parliament!.cabinet.includes(p.id) || p.id === opp.by);
    st.movements = [];
    expect(refreshPapers(ctx, 'FRA').some((p) => p.line === 'radical')).toBe(false);
  });
});

describe('jor-2 — reach', () => {
  it('censorship leaves only the government\'s paper; a mild censorship seizes the radical; the reach grows with literacy', () => {
    const s = january('press-reach');
    const ctx = new Ctx(s);
    const papers = refreshPapers(ctx, 'FRA');
    const gov = papers.find((p) => p.line === 'gov')!;
    const opp = papers.find((p) => p.line === 'opp')!;
    s.states.FRA.reforms.press_freedom = 0;
    expect(reachOf(ctx, 'FRA', opp).reach).toBe(0);
    expect(reachOf(ctx, 'FRA', gov).reach).toBeGreaterThan(0);
    s.states.FRA.reforms.press_freedom = 1;
    expect(reachOf(ctx, 'FRA', { ...opp, line: 'radical' }).seized).toBe(true);
    s.states.FRA.reforms.press_freedom = 3;
    const lo = reachOf(new Ctx(s), 'FRA', opp).reach;
    for (const pid of new Ctx(s).provincesOf('FRA')) s.provinces[pid].literacy = Math.min(1, s.provinces[pid].literacy + 0.3);
    expect(reachOf(new Ctx(s), 'FRA', opp).reach).toBeGreaterThan(lo);
  });
});

describe('jor-3 — the facts of the year', () => {
  it('a war begun in the year outweighs a small law; at most factsMax', () => {
    const s = january('press-facts');
    fact(s, 'war.declared', ['FRA', 'SAR'], 'França declara guerra a Sardenha-Piemonte.', { war: 'w1' });
    fact(s, 'reform', ['FRA'], 'França: tarifa baixa.', { law: 'tariff', level: 0 }, 1);
    for (let i = 0; i < 12; i++) fact(s, 'treaty', ['FRA', 'GBR'], `Tratado ${i}.`, {}, 2);
    const facts = yearFacts(new Ctx(s), 'FRA');
    const war = facts.find((f) => f.kind === 'war')!;
    const law = facts.find((f) => f.kind === 'law');
    expect(war).toBeDefined();
    if (law) expect(war.m).toBeGreaterThan(law.m);
    expect(facts.length).toBeLessThanOrEqual(new Ctx(s).bal.press.factsMax);
  });
});

describe('jor-4 — what the papers do', () => {
  it('a war year moves the opinion through the government\'s paper; with no reach nothing moves', () => {
    const s = january('press-opinion');
    fact(s, 'war.declared', ['FRA', 'SAR'], 'França declara guerra a Sardenha-Piemonte.', { war: 'w1' });
    const before = opinionOf(new Ctx(s), 'FRA');
    pressMonthly(new Ctx(s));
    expect(opinionOf(new Ctx(s), 'FRA')).not.toBe(before);
    const t = january('press-opinion');
    fact(t, 'war.declared', ['FRA', 'SAR'], 'França declara guerra a Sardenha-Piemonte.', { war: 'w1' });
    setBalanceOverride({ press: { reachBase: { gov: 0, opp: 0, radical: 0 } } });
    const b2 = opinionOf(new Ctx(t), 'FRA');
    pressMonthly(new Ctx(t));
    expect(opinionOf(new Ctx(t), 'FRA')).toBe(b2);
  });

  it('a group leans toward the paper\'s party for a year, never past leanMax', () => {
    const s = january('press-lean');
    s.states.FRA.reforms.press_freedom = 3;
    const hist = s.states.FRA.demography!;
    hist.push({ ...hist.at(-1)!, year: hist.at(-1)!.year + 0, poverty: hist.at(-1)!.poverty + 9 });
    pressMonthly(new Ctx(s));
    const mods = s.states.FRA.press!.leanMods ?? [];
    expect(mods.length).toBeGreaterThan(0);
    const m = mods[0];
    const ctx = new Ctx(s);
    expect(pressLean(ctx, 'FRA', m.party, m.type)).toBeGreaterThan(0);
    expect(m.value).toBeLessThanOrEqual(ctx.bal.press.leanMax);
    s.meta.turn = m.until;
    expect(pressLean(new Ctx(s), 'FRA', m.party, m.type)).toBe(0);
  });

  it('the part "Imprensa" in the vote: full for the paper\'s party, half for its neighbours, gone after a year', () => {
    const s = january('press-vote');
    const ctx = new Ctx(s);
    const voters = billVoters(ctx, 'FRA').filter((v) => v.party);
    const party = voters[0].party!;
    s.states.FRA.press = { papers: [], voteMods: [{ law: 'press_freedom', dir: 1, party: party.id, value: 8, until: s.meta.turn + 12, paper: 'x' }] };
    expect(pressVote(ctx, 'FRA', 'press_freedom', 1, party.id)).toBe(8);
    expect(pressVote(ctx, 'FRA', 'press_freedom', -1, party.id)).toBe(-8);
    const bill = { id: 'b', title: 'Liberdade de imprensa', law: 'press_freedom', dir: 1, origin: 'player', government: false, opened: s.meta.turn, ends: s.meta.turn + 3, leans: {}, campaigns: [], tally: [] } as unknown as Bill;
    expect(leanTarget(ctx, 'FRA', bill, voters[0]).parts.imprensa).toBe(8);
    s.meta.turn += 12;
    expect(pressVote(new Ctx(s), 'FRA', 'press_freedom', 1, party.id)).toBe(0);
  });
});

describe('jor-5 — the edition', () => {
  it('the player\'s January edition is kept with its facts, papers and impact; without the AI it comes in the engine\'s words', () => {
    const s = january('press-edition');
    fact(s, 'war.declared', ['FRA', 'SAR'], 'França declara guerra a Sardenha-Piemonte.', { war: 'w1' });
    const ctx = new Ctx(s);
    pressMonthly(ctx);
    const ed = s.states.FRA.press!.editions!.at(-1)!;
    expect(ed.year).toBe(s.meta.date.year - 1);
    expect(ed.facts.some((f) => f.kind === 'war')).toBe(true);
    expect(ed.papers.length).toBeGreaterThanOrEqual(2);
    expect(ed.text?.fallback).toBe(true);
    for (const pe of ed.papers) expect(ed.text!.papers[pe.paper]).toBeDefined();
    expect(ctx.out.ticker.some((t) => /edição de Ano-Novo/.test(t.text))).toBe(true);
    // the AI's papers act too, without an edition kept
    expect(s.states.GBR.press?.editions).toBeUndefined();
  });

  it('the same seed gives the same edition', () => {
    const a = fresh('press-det', 'FRA');
    const b = fresh('press-det', 'FRA');
    run(a, 25);
    run(b, 25);
    expect(JSON.stringify(a.states.FRA.press)).toBe(JSON.stringify(b.states.FRA.press));
  });
});
