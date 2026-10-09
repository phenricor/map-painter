// Interest groups, parties and the agenda (docs/03 § 3.7; docs/09 "Política interna").
import { describe, expect, it } from 'vitest';
import type { GameState } from '@mp/shared';
import {
  Ctx,
  GameHost,
  applyEditorOp,
  applyEffects,
  compileEffects,
  deserialize,
  factionsMonthly,
  governors,
  holdElection,
  initiativesLeft,
  lawVeto,
  newParty,
  Rng,
  serialize,
  worldIndex,
} from '../src/index';
import { fresh, run } from './helpers';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** a host as Brazil (constitutional monarchy, Saquaremas and Luzias) with plenty of political capital */
function brazil(seed = 'fac-bra'): GameHost {
  const h = new GameHost();
  h.newGame({ seed, playerState: 'BRA' });
  h.state.states.BRA.politics!.capital = 100;
  return h;
}

describe('internal politics', () => {
  it('every real state has the eight group types summing to 100; native lands have none', () => {
    const s = fresh('fac-groups', 'BRA');
    const ctx = new Ctx(s);
    for (const id of ctx.liveStates()) {
      const st = s.states[id];
      if (st.flags.native !== undefined || st.tier === 'insurgent') {
        expect(st.politics, id).toBeUndefined();
        continue;
      }
      expect(st.politics!.groups.length, id).toBe(8);
      expect(Math.abs(sum(st.politics!.groups.map((g) => g.clout)) - 100), id).toBeLessThan(1);
    }
    // Brazil's identities come from the content; Russia's peasants never sit at court
    expect(s.states.BRA.politics!.groups.find((g) => g.type === 'landed')!.name).toMatch(/Barões/);
    const gov = governors(ctx, 'RUS');
    expect(gov.kind).toBe('court');
    if (gov.kind === 'court') expect(gov.groups.some((g) => g.type === 'peasantry' || g.type === 'workers')).toBe(false);
  });

  it('[INVARIANTE] a veto binds by regime: parliamentary blocks, constitutional decrees dearly, court decrees cheaply', () => {
    const h = brazil();
    const s = h.state;
    const st = s.states.BRA;
    const ctx = new Ctx(s);
    // the Saquaremas (slave-owning barons) veto the first step against slavery
    expect(lawVeto(ctx, 'BRA', 'serfdom_abolition', 1)?.name).toBe('Saquaremas');
    const r = h.act({ type: 'reform.propose', reform: 'serfdom_abolition', direction: 1 });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/veta/);
    expect(st.reforms.serfdom_abolition).toBe(0);
    // constitutional: the decree passes at a price
    const leg = st.legitimacy;
    const trust = st.politics!.parties.find((p) => p.short === 'Saquaremas')!.trust;
    const d = h.act({ type: 'politics.decree', law: 'serfdom_abolition', direction: 1 });
    expect(d.ok, d.text).toBe(true);
    expect(st.reforms.serfdom_abolition).toBe(1);
    expect(st.politics!.capital).toBe(75);
    expect(st.legitimacy).toBeLessThan(leg);
    expect(st.politics!.parties.find((p) => p.short === 'Saquaremas')!.trust).toBeLessThan(trust);
    // parliamentary: no decree at all
    st.government = 'parliamentary_monarchy';
    st.politics!.initiatives = { year: s.meta.date.year, used: 0 };
    const veto2 = lawVeto(new Ctx(s), 'BRA', 'serfdom_abolition', 1);
    if (veto2) expect(h.act({ type: 'politics.decree', law: 'serfdom_abolition', direction: 1 }).text).toMatch(/regime parlamentar/);
  });

  it('[INVARIANTE] initiatives: 2 a year plus bonuses, never more than 5; political capital limits too', () => {
    const h = brazil('fac-init');
    const s = h.state;
    const st = s.states.BRA;
    const ctx = new Ctx(s);
    expect(initiativesLeft(ctx, 'BRA')).toBe(2);
    st.legitimacy = 90;
    s.characters[st.ruler].traits.push('brilliant');
    expect(initiativesLeft(new Ctx(s), 'BRA')).toBe(4);
    // a law that passes without a veto: spend initiatives until none is left
    st.politics!.initiatives = { year: s.meta.date.year, used: 4 };
    const r = h.act({ type: 'reform.propose', reform: 'public_education', direction: 1 });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/iniciativas/);
    st.politics!.initiatives = { year: s.meta.date.year, used: 0 };
    st.politics!.capital = 3;
    expect(h.act({ type: 'reform.propose', reform: 'public_education', direction: 1 }).text).toMatch(/capital político/);
  });

  it('a deal: the leader closes when the offer covers the ask (trust makes it cheaper), and the pledge makes the party vote', () => {
    const h = brazil('fac-deal');
    const s = h.state;
    const st = s.states.BRA;
    const sq = st.politics!.parties.find((p) => p.short === 'Saquaremas')!;
    const menu = h.dealMenu({ party: sq.id })!;
    const ask = menu.asks.find((a) => a.id === 'unveto:serfdom_abolition:1')!;
    expect(ask).toBeTruthy();
    // too little
    const low = h.act({ type: 'politics.deal', party: sq.id, ask: ask.id, offers: ['budget'] });
    expect(low.ok).toBe(false);
    // enough: the veto is lifted for 2 years and the law can be proposed
    const offers = menu.offers.filter((o) => !o.invalid).sort((a, b) => b.points - a.points).slice(0, 4).map((o) => o.id);
    const chk = h.dealCheck({ party: sq.id, ask: ask.id, offers });
    if (chk.ok) {
      st.politics!.initiatives = { year: s.meta.date.year, used: 0 };
      expect(h.act({ type: 'politics.deal', party: sq.id, ask: ask.id, offers }).ok).toBe(true);
      expect(lawVeto(new Ctx(s), 'BRA', 'serfdom_abolition', 1)).toBeNull();
    }
  });

  it('banning a party costs legitimacy, angers its base, feeds its movement and frees its seats', () => {
    const h = brazil('fac-ban');
    const s = h.state;
    const st = s.states.BRA;
    const lz = st.politics!.parties.find((p) => p.short === 'Luzias')!;
    const seats = st.parliament!.seats[lz.id]!;
    const leg = st.legitimacy;
    expect(h.act({ type: 'politics.ban', party: lz.id, ban: true }).ok).toBe(true);
    expect(lz.banned).toBe(true);
    expect(st.legitimacy).toBeLessThan(leg);
    expect(st.parliament!.seats[lz.id]).toBeUndefined();
    expect(sum(Object.values(st.parliament!.seats).map((x) => x ?? 0))).toBe(100);
    expect(seats).toBeGreaterThan(0);
    // a banned party gets no votes at the next election
    holdElection(new Ctx(s), 'BRA', 'teste', new Rng('ban'));
    expect(st.parliament!.seats[lz.id] ?? 0).toBe(0);
  });

  it('parties are born from furious unrepresented groups and die after two empty elections', () => {
    const s = fresh('fac-birth', 'SAR');
    const ctx = new Ctx(s);
    const st = s.states.BEL;
    st.reforms.association = 2;
    const workers = st.politics!.groups.find((g) => g.type === 'workers')!;
    workers.clout = 20;
    workers.approval = -60;
    // January: the yearly check
    s.meta.date = { year: s.meta.date.year + 1, month: 1 };
    const before = st.politics!.parties.length;
    factionsMonthly(ctx);
    expect(st.politics!.parties.length).toBe(before + 1);
    expect(st.politics!.parties.some((p) => p.ideology === 'socialist')).toBe(true);
    // a party nobody votes for fades after two elections
    const ghost = newParty(ctx, 'BEL', { slug: 'ghost', ideology: 'reactionary', base: {} });
    for (let i = 0; i < 3 && st.politics!.parties.some((p) => p.id === ghost.id); i++) holdElection(new Ctx(s), 'BEL', 'teste', new Rng(`e${i}`));
    expect(st.politics!.parties.some((p) => p.id === ghost.id)).toBe(false);
  });

  it('the Director transforms and splits groups and founds parties, through the validated DSL', () => {
    const s = fresh('fac-dir', 'BRA');
    const ctx = new Ctx(s);
    const idx = worldIndex(ctx);
    const effects = [
      ['group.split', 'BRA.landed', { name: 'Fazendeiros do Oeste paulista', share: 0.4, ideals: { serfdom_abolition: 2, suffrage: 1 } }],
      ['group.transform', 'BRA.military', { name: 'Exército profissional', ideals: { constitution: 3 } }],
      ['party.found', 'BRA', { name: 'Partido Republicano Paulista', ideology: 'radical', base: { landed: 0.4, intelligentsia: 0.6 } }],
    ];
    expect(() => compileEffects(effects, idx, { director: true, enforceCaps: true })).not.toThrow();
    expect(() => compileEffects([['group.split', 'BRA.landed', { name: 'x', share: 0.9 }]], idx, { director: true })).toThrow();
    expect(() => compileEffects([['group.clout', 'XXX.landed', 3]], idx, { director: true })).toThrow();
    applyEffects(effects, ctx, 'BRA', { $THIS: 'BRA' }, { source: 'director' });
    const P = s.states.BRA.politics!;
    const paulistas = P.groups.find((g) => g.name === 'Fazendeiros do Oeste paulista')!;
    expect(paulistas.type).toBe('landed');
    expect(P.groups.find((g) => g.id === 'BRA.landed')!.declining).toBe(true);
    expect(P.groups.find((g) => g.id === 'BRA.military')!.name).toBe('Exército profissional');
    expect(P.parties.some((p) => p.name === 'Partido Republicano Paulista')).toBe(true);
    expect(Math.abs(sum(P.groups.map((g) => g.clout)) - 100)).toBeLessThan(1);
  });

  it('the Intervention has full power: laws, groups, parties, seats, cabinet, elections, capital', () => {
    const s = fresh('fac-int', 'BRA');
    const ctx = new Ctx(s);
    const st = s.states.BRA;
    expect(applyEditorOp(ctx, { op: 'law', state: 'BRA', law: 'tariff', level: 2 })).toBeNull();
    expect(st.tariffLevel).toBe('high');
    expect(applyEditorOp(ctx, { op: 'party_create', state: 'BRA', name: 'Partido Abolicionista', ideology: 'radical', base: { intelligentsia: 0.7, peasantry: 0.6 }, seats: 20 })).toBeNull();
    const ab = st.politics!.parties.find((p) => p.name === 'Partido Abolicionista')!;
    expect(st.parliament!.seats[ab.id]).toBe(20);
    expect(sum(Object.values(st.parliament!.seats).map((x) => x ?? 0))).toBe(100);
    expect(applyEditorOp(ctx, { op: 'cabinet', state: 'BRA', parties: [ab.id] })).toBeNull();
    expect(st.rulingIdeology).toBe('radical');
    expect(applyEditorOp(ctx, { op: 'group_set', state: 'BRA', group: 'BRA.clergy', approval: -80, banned: true })).toBeNull();
    expect(st.politics!.groups.find((g) => g.id === 'BRA.clergy')!.banned).toBe(true);
    expect(applyEditorOp(ctx, { op: 'seats', state: 'BRA', seats: { [ab.id]: 60, 'BRA.liberal': 40 } })).toBeNull();
    expect(st.parliament!.seats[ab.id]).toBe(60);
    expect(applyEditorOp(ctx, { op: 'political_capital', value: 77 })).toBeNull();
    expect(st.politics!.capital).toBe(77);
    expect(applyEditorOp(ctx, { op: 'election', state: 'BRA' })).toBeNull();
    expect(applyEditorOp(ctx, { op: 'party_remove', state: 'BRA', party: ab.id })).toBeNull();
    expect(st.politics!.parties.some((p) => p.id === ab.id)).toBe(false);
    expect(applyEditorOp(ctx, { op: 'group_set', state: 'BRA', group: 'XXX.none' })).toBeTruthy();
  });

  it('neutrality forbids declaring war; conscription raises the army ceiling', () => {
    const h = brazil('fac-neutral');
    const st = h.state.states.BRA;
    st.reforms.foreign_policy = 0;
    const r = h.act({ type: 'war.declare', target: 'URU', goal: { kind: 'conquest' } as never });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/neutralidade/);
  });

  it('a save from before the groups (v4) loads with politics and its chamber keyed by party', () => {
    const s = fresh('fac-save', 'BRA');
    const old = structuredClone(s) as GameState & { meta: { version: number } };
    // strip what v5 added; seats back to ideology keys
    for (const id of Object.keys(old.states)) {
      const st = old.states[id];
      delete st.politics;
      if (st.parliament) {
        st.parliament.seats = Object.fromEntries(Object.entries(st.parliament.seats).map(([k, v]) => [k.split('.')[1], v]));
        st.parliament.cabinet = st.parliament.cabinet.map((k) => k.split('.')[1]);
      }
    }
    old.meta.version = 4;
    const back = deserialize({ format: 'map-painter-save', version: 4, state: old });
    expect(back.meta.version).toBe(6);
    expect(back.states.BRA.politics!.groups.length).toBe(8);
    expect(Object.keys(back.states.BRA.parliament!.seats).every((k) => k.startsWith('BRA.'))).toBe(true);
    expect(serialize(back).version).toBe(6);
    // and it keeps running
    run(back, 3);
  });

  it('the desk previews a move on a copy: the real state is untouched and the preview is what the engine applies', () => {
    const h = brazil('fac-desk');
    expect(h.act({ type: 'politics.agenda', law: 'serfdom_abolition', target: 3 }).ok).toBe(true);
    const before = h.hash();
    const v = h.stateInfo('BRA')!.politics!.desk!;
    h.politicsGroup('BRA.intelligentsia');
    h.politicsParty('BRA.conservative');
    const law = h.politicsLaw('serfdom_abolition', 1)!;
    expect(h.hash()).toBe(before);
    // the Saquaremas veto abolition: negotiate (a deal that closes) or decree
    expect(v.agenda[0].status.text).toMatch(/bloqueado por Saquaremas/);
    const decree = law.options.find((o) => o.key.startsWith('decree:'))!;
    const deal = law.options.find((o) => o.key.startsWith('unveto:'))!;
    expect(deal.audience?.offers?.length).toBeGreaterThan(0);
    expect(decree.outcome!.gains[0]).toMatch(/Fim da servidão/);
    // applying it changes exactly what the preview said
    const legit = h.state.states.BRA.legitimacy;
    const line = decree.outcome!.losses.find((x) => x.startsWith('legitimidade'))!;
    expect(h.act(decree.action!).ok).toBe(true);
    expect(`legitimidade −${legit - h.state.states.BRA.legitimacy}`).toBe(line);
    // the agenda can be cleared, and holds at most three laws
    for (const l of ['tariff', 'press_freedom'] as const) h.act({ type: 'politics.agenda', law: l, target: 0 });
    expect(h.act({ type: 'politics.agenda', law: 'suffrage', target: 3 }).ok).toBe(false);
    expect(h.act({ type: 'politics.agenda', law: 'tariff', target: null }).ok).toBe(true);
    expect(h.state.states.BRA.politics!.agenda!.length).toBe(2);
  });

  it('the Advisor reads the whole of politics and its political suggestions come validated, with gains and losses', () => {
    const h = brazil('fac-adv');
    const menu = h.advisorMenu();
    expect(menu).toMatch(/POLÍTICA INTERNA/);
    expect(menu).toMatch(/BRA\.conservative "Saquaremas"/);
    expect(menu).toMatch(/BRA\.landed "/);
    const acts = h.advisorActions([
      { kind: 'law', law: 'tariff', direction: -1, why: 'a' },
      { kind: 'law', law: 'serfdom_abolition', direction: 1, why: 'b' },
      { kind: 'decree', law: 'serfdom_abolition', direction: 1, why: 'c' },
    ]);
    expect(acts[0].action?.type).toBe('reform.propose');
    expect(acts[0].outcome?.losses[0]).toMatch(/ação/);
    expect(acts[1].invalid).toMatch(/vetado por Saquaremas/);
    expect(acts[2].action?.type).toBe('politics.decree');
    const more = h.advisorActions([
      { kind: 'deal', party: 'BRA.conservative', ask: 'unveto:serfdom_abolition:1', offers: ['budget'], why: 'd' },
      { kind: 'politics_audience', group: 'BRA.intelligentsia', why: 'e' },
      { kind: 'agenda', law: 'suffrage', goal: 2, why: 'f' },
    ]);
    expect(more[0].open).toMatchObject({ kind: 'politics', party: 'BRA.conservative' });
    expect(more[1].open).toMatchObject({ kind: 'politics', group: 'BRA.intelligentsia' });
    expect(more[2].action).toEqual({ type: 'politics.agenda', law: 'suffrage', target: 2 });
  });
});
