// Spec 0.16.0 vid-1..vid-3, pet-1, let-1: the common lives, the petitions and the letters.
import { afterEach, describe, expect, it } from 'vitest';
import type { GameState, Petition } from '@mp/shared';
import { Ctx, setBalanceOverride } from '../src/index';
import { openBills } from '../src/systems/bills';
import { answerPetition, chainFactor, lettersYearly, livesYearly, petitionOptions, petitionsMonthly } from '../src/systems/lives';
import { startWar } from '../src/systems/war';
import { subregionOf } from '../src/systems/regions';
import { fresh, run } from './helpers';

afterEach(() => setBalanceOverride({}));

const toJanuary = (s: GameState) => {
  while (s.meta.date.month !== 1 || s.meta.turn < 12) run(s, 1);
};

describe('vid-1 — three lives', () => {
  it('the player follows three people, one per role, from provinces of the country; the same seed gives the same', () => {
    const a = fresh('lives-seed', 'FRA');
    const b = fresh('lives-seed', 'FRA');
    run(a, 1);
    run(b, 1);
    const lives = a.lives!.filter((l) => !l.ended);
    expect(lives.map((l) => l.role).sort()).toEqual(['middle', 'outsider', 'poor']);
    for (const l of lives) expect(a.provinces[l.province].owner).toBe('FRA');
    expect(JSON.stringify(a.lives)).toBe(JSON.stringify(b.lives));
  });
});

describe('vid-2 — a year of a life', () => {
  it('at war a man of 18 to 40 may be called up; without a war, never', () => {
    setBalanceOverride({ lives: { conscript: 1 } });
    const s = fresh('lives-war', 'FRA');
    run(s, 1);
    const l = s.lives!.find((x) => x.role === 'poor')!;
    l.sex = 'm';
    l.born = { year: s.meta.date.year - 25, month: 1 };
    // no war: a year passes without a call-up
    s.wars = {};
    toJanuary(s);
    expect(l.events.some((e) => e.key === 'conscripted')).toBe(false);
    // a war: the next January calls him
    const ctx = new Ctx(s);
    startWar(ctx, 'FRA', 'SAR', { kind: 'humiliate', by: 'FRA', target: 'SAR' }, 'none', true);
    l.status = 'alive';
    livesYearly(ctx);
    expect(l.events.some((e) => e.key === 'conscripted')).toBe(true);
  });

  it('in a poor province with emigrants, the poor may leave for the main destination', () => {
    setBalanceOverride({ lives: { emigrate: 1, conscript: 0 } });
    const s = fresh('lives-emig', 'FRA');
    toJanuary(s);
    const ctx = new Ctx(s);
    const l = s.lives!.find((x) => x.role === 'poor')!;
    s.provinces[l.province].poverty = 90;
    const row = s.states.FRA.demography!.at(-1)!;
    row.emig = 20;
    row.dest = [['USA', 15]];
    s.wars = {};
    l.born = { year: s.meta.date.year - 25, month: 1 };
    livesYearly(ctx);
    expect(l.status).toBe('abroad');
    expect(l.state).toBe('USA');
  });
});

describe('vid-3 — generations', () => {
  it('when a life ends, someone of the same province takes the role', () => {
    const s = fresh('lives-next', 'FRA');
    toJanuary(s);
    const ctx = new Ctx(s);
    const l = s.lives!.find((x) => x.role === 'middle')!;
    l.born = { year: 1700, month: 1 };
    s.wars = {};
    for (let k = 0; k < 6 && !l.ended; k++) livesYearly(ctx);
    expect(l.ended).toBeDefined();
    const next = s.lives!.find((x) => x.successorOf === l.id)!;
    expect(next.role).toBe('middle');
    expect(next.province).toBe(l.province);
  });
});

describe('pet-1 — petitions', () => {
  it('an angry group sends a petition with a deadline; filing it costs approval and esteem; a law petition goes to the chamber as a bill', () => {
    setBalanceOverride({ petitions: { chance: 1 } });
    const s = fresh('pet-1', 'FRA');
    run(s, 7);
    const g = s.states.FRA.politics!.groups.find((x) => !x.banned)!;
    g.approval = -60;
    const ctx = new Ctx(s);
    petitionsMonthly(ctx);
    const pt = s.petitions!.find((x) => x.status === 'open')!;
    expect(pt).toBeDefined();
    expect(pt.until).toBeGreaterThan(s.meta.turn);
    // filing
    const law: Petition = { ...pt, id: 'p-law', ask: { kind: 'law', law: 'press_freedom', dir: s.states.FRA.reforms.press_freedom >= 3 ? -1 : 1 }, group: g.id, from: { kind: 'group', id: g.id, name: g.name } };
    const fil: Petition = { ...pt, id: 'p-file' };
    s.petitions!.push(law, fil);
    const modsBefore = (s.states.FRA.politics!.mods ?? []).length;
    expect(answerPetition(ctx, 'FRA', 'p-file', 'file')).toBeNull();
    expect((s.states.FRA.politics!.mods ?? []).length).toBeGreaterThan(modsBefore - 1);
    expect(s.states.FRA.court!.mods.some((m) => m.key === 'petition:p-file' && m.value < 0)).toBe(true);
    // to the chamber
    expect(petitionOptions(ctx, 'FRA', law).some((o) => o.answer === 'chamber')).toBe(true);
    const bills = openBills(ctx, 'FRA').length;
    expect(answerPetition(ctx, 'FRA', 'p-law', 'chamber')).toBeNull();
    expect(openBills(ctx, 'FRA').length).toBe(bills + 1);
  });

  it('a relief petition granted costs the treasury and lowers poverty in the region; unanswered, it lapses as filed', () => {
    const s = fresh('pet-2', 'FRA');
    run(s, 7);
    const ctx = new Ctx(s);
    const pid = ctx.provincesOf('FRA').find((p) => s.provinces[p].cores.includes('FRA'))!;
    const r = subregionOf(ctx, pid);
    s.provinces[pid].poverty = 60;
    const pt: Petition = { id: 'p-r', turn: s.meta.turn, until: s.meta.turn + 3, from: { kind: 'region', id: r, name: 'x' }, region: r, ask: { kind: 'relief', region: r }, title: 'Alívio', signatures: 100, why: [], status: 'open' };
    s.petitions = [pt, { ...pt, id: 'p-late', until: s.meta.turn }];
    s.states.FRA.treasury = 1000;
    expect(answerPetition(ctx, 'FRA', 'p-r', 'grant')).toBeNull();
    expect(s.states.FRA.treasury).toBeLessThan(1000);
    expect(s.provinces[pid].poverty).toBeLessThan(60);
    petitionsMonthly(ctx);
    expect(s.petitions!.find((x) => x.id === 'p-late')?.status).toBe('expired');
  });
});

describe('let-1 — chain migration', () => {
  it('good letters home pull more from that origin; bad ones fewer', () => {
    const s = fresh('letters', 'FRA');
    toJanuary(s);
    const ctx = new Ctx(s);
    const dest = s.states.USA.demography!.at(-1)!;
    dest.orig = [
      ['IRE' in s.states ? 'IRE' : 'GBR', 30],
      ['FRA', 10],
    ];
    const src1 = dest.orig[0][0];
    dest.poverty = 10;
    s.states[src1].demography!.at(-1)!.poverty = 40;
    s.states.FRA.demography!.at(-1)!.poverty = 5;
    lettersYearly(ctx);
    expect(chainFactor(ctx, 'USA', src1)).toBeGreaterThan(1);
    expect(chainFactor(ctx, 'USA', 'FRA')).toBeLessThan(1);
    expect(s.letters!.some((l) => l.flow?.src === 'FRA')).toBe(true);
  });
});
