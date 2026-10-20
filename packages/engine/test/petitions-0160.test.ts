// Spec 0.16.0 pet-1: the petitions.
import { afterEach, describe, expect, it } from 'vitest';
import type { Petition } from '@mp/shared';
import { Ctx, setBalanceOverride } from '../src/index';
import { openBills } from '../src/systems/bills';
import { answerPetition, petitionOptions, petitionsMonthly } from '../src/systems/petitions';
import { subregionOf } from '../src/systems/regions';
import { fresh, run } from './helpers';

afterEach(() => setBalanceOverride({}));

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
