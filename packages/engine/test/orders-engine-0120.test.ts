// Spec 0.12.0 ord-1..ord-5, prg-1..prg-3, ses-4: the government's orders and programs.
import { describe, expect, it } from 'vitest';
import type { OrderDraft, StateId } from '@mp/shared';
import { Ctx, GameHost } from '../src/index';
import { checkOrder, efficacyIn, issueOrder, normalizeOrderEffects, programLines } from '../src/systems/orders';
import { openBills } from '../src/systems/bills';
import { serialize } from '../src/state/save';

/** the Ottomans with Egypt as a vassal, Norway a Swedish dominion and Greece a free state */
function game(seed: string): GameHost {
  const h = new GameHost();
  h.newGame({ seed, playerState: 'OTT' });
  h.state.states.EGY.autonomy = 'vassal';
  h.state.states.OTT.treasury = 5000;
  return h;
}
const prov = (h: GameHost, id: StateId) => new Ctx(h.state).provincesOf(id)[0];
const action = (effects: unknown[], title = 'Ordem'): OrderDraft => ({ kind: 'action', title, effects });
const program = (effects: unknown[], months = 12, title = 'Programa'): OrderDraft => ({ kind: 'program', title, effects, months });

describe('ord-1 — who governs where', () => {
  it('an order on a vassal passes; the same on a dominion or a free state is refused with the reason', () => {
    const h = game('ord1');
    const ctx = new Ctx(h.state);
    expect(checkOrder(ctx, 'OTT', action([['province.literacy', prov(h, 'EGY'), 0.05]])).ok).toBe(true);
    const dom = checkOrder(ctx, 'OTT', action([['province.literacy', prov(h, 'NOR'), 0.05]]));
    expect(dom.ok).toBe(false);
    expect(dom.text).toMatch(/não depende de você|não é seu/);
    h.state.states.NOR.overlord = 'OTT';
    h.state.states.NOR.autonomy = 'dominion';
    const dom2 = checkOrder(new Ctx(h.state), 'OTT', action([['province.literacy', prov(h, 'NOR'), 0.05]]));
    expect(dom2.ok).toBe(false);
    expect(dom2.text).toMatch(/domínio.*pauta/);
    const free = checkOrder(ctx, 'OTT', action([['province.literacy', prov(h, 'GRE'), 0.05]]));
    expect(free.ok).toBe(false);
  });

  it('the government of a vassal is reachable, never one\'s own', () => {
    const h = game('ord1b');
    const ctx = new Ctx(h.state);
    expect(checkOrder(ctx, 'OTT', action([['as', 'EGY', ['state.rulingIdeology', 'conservative']]])).ok).toBe(true);
    const own = checkOrder(ctx, 'OTT', action([['state.rulingIdeology', 'conservative']]));
    expect(own.ok).toBe(false);
    expect(own.text).toMatch(/próprio regime/);
  });

  it('"stirring a law in the vassal" opens a bill in the vassal\'s chamber or court', () => {
    const h = game('ord1c');
    const ctx = new Ctx(h.state);
    const draft = { title: 'Reforma das escolas', summary: 'escolas', size: 'small', effects: [['state.stability', 2]], stances: [] };
    const before = openBills(ctx, 'EGY').length;
    const r = issueOrder(ctx, 'OTT', action([['as', 'EGY', ['bill.open', draft]]], 'Estimular a reforma das escolas no Egito'));
    expect(r.ok).toBe(true);
    expect(openBills(new Ctx(h.state), 'EGY').length).toBe(before + 1);
  });
});

describe('ord-2 — what an order never does', () => {
  it('war, borders and mortality are refused', () => {
    const h = game('ord2');
    const ctx = new Ctx(h.state);
    expect(checkOrder(ctx, 'OTT', action([['diplo.declareWar', 'OTT', 'GRE', 'conquest']])).ok).toBe(false);
    expect(checkOrder(ctx, 'OTT', action([['province.transfer', prov(h, 'EGY'), 'OTT']])).ok).toBe(false);
    const m = checkOrder(ctx, 'OTT', action([['province.mortality', [prov(h, 'EGY')], 0.05]]));
    expect(m.ok).toBe(false);
    expect(m.text).toMatch(/mata gente/);
  });
});

describe('ord-3 — cost and efficacy', () => {
  it('efficacy is lower with a weaker state and a more autonomous rung', () => {
    const h = game('ord3');
    const ctx = new Ctx(h.state);
    const own = efficacyIn(ctx, 'OTT', 'OTT');
    const vassal = efficacyIn(ctx, 'OTT', 'EGY');
    h.state.states.EGY.autonomy = 'protected';
    const protectedE = efficacyIn(new Ctx(h.state), 'OTT', 'EGY');
    expect(vassal).toBeLessThan(own);
    expect(protectedE).toBeLessThan(vassal);
    h.state.states.OTT.tech.admin = 0;
    for (const pid of new Ctx(h.state).provincesOf('OTT')) h.state.provinces[pid].literacy = 0;
    expect(efficacyIn(new Ctx(h.state), 'OTT', 'OTT')).toBeLessThanOrEqual(own);
  });

  it('at most 2 actions a month', () => {
    const h = game('ord3b');
    const ctx = new Ctx(h.state);
    const o = action([['province.unrest', prov(h, 'EGY'), -2]]);
    expect(issueOrder(ctx, 'OTT', o).ok).toBe(true);
    expect(issueOrder(ctx, 'OTT', o).ok).toBe(true);
    const third = issueOrder(ctx, 'OTT', o);
    expect(third.ok).toBe(false);
    expect(third.text).toMatch(/2 ações/);
  });
});

describe('ord-4 — reactions, the same in the preview and the application', () => {
  it('a forced conversion raises unrest and infamy, and costs the vassal satisfaction', () => {
    const h = game('ord4');
    const ctx = new Ctx(h.state);
    const pid = ctx.provincesOf('EGY').find((p) => h.state.provinces[p].religion !== 'orthodox')!;
    h.state.provinces[pid].unrest = 0;
    h.state.states.EGY.satisfaction = 60;
    const infamy = h.state.states.OTT.infamy;
    const o = action([['province.convert', pid, 'orthodox', 0.1]], 'Missões ortodoxas');
    const pv = checkOrder(ctx, 'OTT', o);
    expect(pv.ok).toBe(true);
    const unrest = pv.reactions.find((e) => (e as unknown[])[0] === 'province.unrest') as unknown[];
    const sat = pv.reactions.find((e) => (e as unknown[])[0] === 'state.satisfaction') as unknown[];
    expect(unrest[2]).toBeGreaterThan(0);
    expect(sat[2]).toBeLessThan(0);
    expect(pv.reactions.some((e) => (e as unknown[])[0] === 'state.infamy')).toBe(true);
    expect(pv.reactionLines.length).toBeGreaterThan(0);
    expect(issueOrder(ctx, 'OTT', o).ok).toBe(true);
    expect(h.state.provinces[pid].unrest).toBeCloseTo(unrest[2] as number, 1);
    expect(h.state.states.EGY.satisfaction).toBeCloseTo(60 + (sat[2] as number), 1);
    expect(h.state.states.OTT.infamy).toBeGreaterThan(infamy);
  });

  it('the preview does not change the game', () => {
    const h = game('ord4b');
    const before = JSON.stringify(serialize(h.state));
    h.orderPreview(action([['province.convert', prov(h, 'EGY'), 'orthodox', 0.1]]));
    h.orderPreview(program([['province.settle', 'OTT', prov(h, 'EGY'), 5]]));
    h.programsView();
    expect(JSON.stringify(serialize(h.state))).toBe(before);
  });
});

describe('prg-1..prg-3 — programs', () => {
  it('a settlement program raises the share month by month, pays, and ends at its term', () => {
    const h = game('prg1');
    const pid = prov(h, 'EGY');
    const culture = h.state.states.OTT.primaryCulture;
    const r = h.act({ type: 'order.issue', order: program([['province.settle', 'OTT', pid, 5]], 6, 'Colonos turcos') });
    expect(r.ok).toBe(true);
    const shares: number[] = [];
    const spent: number[] = [];
    for (let i = 0; i < 6; i++) {
      h.advance(1);
      shares.push(h.state.provinces[pid].cultures[culture] ?? 0);
      spent.push(h.state.states.OTT.programs?.[0]?.spent ?? -1);
    }
    expect(shares[3]).toBeGreaterThan(shares[0]);
    expect(spent[2]).toBeGreaterThan(spent[0]);
    expect(h.state.states.OTT.programs ?? []).toHaveLength(0);
    expect(h.state.chronicle.some((e) => /Programa concluído: Colonos turcos/.test(e.text))).toBe(true);
  });

  it('a fourth program is refused; without money a program pauses; with the vassal gone it ends', () => {
    const h = game('prg2');
    const pid = prov(h, 'EGY');
    for (let i = 0; i < 3; i++) expect(h.act({ type: 'order.issue', order: program([['province.unrest', pid, -1]], 12, `P${i}`) }).ok).toBe(true);
    const fourth = h.act({ type: 'order.issue', order: program([['province.unrest', pid, -1]], 12, 'P3') });
    expect(fourth.ok).toBe(false);
    expect(fourth.text).toMatch(/3 programas/);
    expect(programLines(new Ctx(h.state), 'OTT')).toHaveLength(3);
    h.state.states.OTT.treasury = -1000;
    h.advance(1);
    expect(h.state.states.OTT.programs!.every((p) => p.paused === 'money')).toBe(true);
    h.state.states.OTT.treasury = 5000;
    for (const p of h.state.states.OTT.programs!) h.act({ type: 'program.pause', program: p.id, pause: false });
    delete h.state.states.EGY.overlord;
    h.advance(1);
    expect(h.state.states.OTT.programs ?? []).toHaveLength(0);
  });

  it('a program repeats only effects with a number', () => {
    const h = game('prg3');
    const pv = checkOrder(new Ctx(h.state), 'OTT', program([['as', 'EGY', ['state.rulingIdeology', 'conservative']]]));
    expect(pv.ok).toBe(false);
    expect(pv.text).toMatch(/ação/);
  });
});

describe('dsl-6 (0.12.2) — the AI\'s usual slips are fixed, and a refusal names the effect', () => {
  it('a province or a dependency gesture written inside "as" comes out of it, and the order passes', () => {
    const h = game('dsl6a');
    const pid = prov(h, 'EGY');
    const o = action([['as', 'EGY', ['province.unrest', pid, -5], ['state.satisfaction', 'EGY', 5], ['state.stability', 2]]], 'Acalmar o Egito');
    expect(normalizeOrderEffects(o.effects)).toEqual([['as', 'EGY', ['state.stability', 2]], ['province.unrest', pid, -5], ['state.satisfaction', 'EGY', 5]]);
    const pv = checkOrder(new Ctx(h.state), 'OTT', o);
    expect(pv.ok, pv.text).toBe(true);
  });

  it('numbers as text, an effect as an object and a list of effects inside "as" are read', () => {
    expect(normalizeOrderEffects([{ effect: 'province.unrest', args: ['P1', '-5'] }, ['as', 'EGY', [['state.stability', '2'], ['state.legitimacy', 3]]]])).toEqual([
      ['province.unrest', 'P1', -5],
      ['as', 'EGY', ['state.stability', 2], ['state.legitimacy', 3]],
    ]);
  });

  it('a refusal says which effect failed and why', () => {
    const h = game('dsl6b');
    const pv = checkOrder(new Ctx(h.state), 'OTT', action([['state.stability', 2], ['province.unrest', 'PROV_NOWHERE', -5]]));
    expect(pv.ok).toBe(false);
    expect(pv.text).toMatch(/2º efeito/);
    expect(pv.text).toMatch(/não existe/);
  });
});
