// Spec 0.17.0 Parte G and H (sub-1 to sub-5, ai-2): subgroups, hegemony, faces, the Interior, and the AI's rules.
import { describe, expect, it } from 'vitest';
import type { StateId } from '@mp/shared';
import { Ctx, GameHost } from '../src/index';
import { createFaction, factionLeader, factionsYearly, groupFace, hegemonOf, hegemonyParts, setFavor, shiftFaction } from '../src/systems/subgroups';
import { typeIdeal } from '../src/systems/lawbook';
import { idealOf } from '../src/systems/factions';
import { legitimacyBreakdown } from '../src/systems/politics';
import { governmentYearly, leadingParty } from '../src/systems/government';
import { setLaw } from '../src/systems/factions';

function game(seed: string, player: StateId): GameHost {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  return h;
}
const yearly = (h: GameHost) => factionsYearly(new Ctx(h.state), (t, law) => typeIdeal(t, law)[0], () => undefined);

describe('sub-1 — subgroups from generic bases', () => {
  it('the clergy is born with a subgroup per religion present; the shares add up to 1; the ideals are the weighted mean', () => {
    const h = game('sub1', 'GBR');
    for (const id of ['GBR', 'RUS', 'OTT', 'JAP'] as StateId[]) {
      for (const g of h.state.states[id].politics!.groups) {
        const fs = g.factions ?? [];
        expect(fs.length).toBeGreaterThan(0);
        expect(fs.reduce((s, f) => s + f.share, 0)).toBeCloseTo(1, 2);
      }
    }
    const rus = h.state.states.RUS.politics!.groups.find((g) => g.type === 'clergy')!;
    expect(rus.factions!.length).toBeGreaterThan(1);
    expect(rus.factions![0].base).toEqual({ kind: 'religion', key: 'orthodox' });
    // the hegemon weighs ×1,5 in the group's ideal
    const heg = hegemonOf(rus)!;
    let tot = 0;
    let w = 0;
    for (const f of rus.factions!) {
      const k = f.share * (f === heg ? 1.5 : 1);
      tot += k * (f.ideals?.religious_tolerance ?? typeIdeal('clergy', 'religious_tolerance')[0]);
      w += k;
    }
    expect(rus.factionIdeals?.religious_tolerance).toBeCloseTo(Math.round((tot / w) * 10) / 10, 5);
    expect(idealOf(rus, 'religious_tolerance')).toBe(rus.factionIdeals?.religious_tolerance);
  });

  it('leg-2: the minority clergy wants full separation while the hegemonic one wants a state religion', () => {
    const h = game('leg2', 'OTT');
    const c = h.state.states.OTT.politics!.groups.find((g) => g.type === 'clergy')!;
    const heg = hegemonOf(c)!;
    const minority = c.factions!.find((f) => f !== heg)!;
    expect(heg.ideals?.religious_tolerance).toBe(0);
    expect(minority.ideals?.religious_tolerance).toBe(3);
  });
});

describe('sub-2 — hegemony', () => {
  it('a subgroup over 50% is hegemonic and gives its parts; the change of hegemony gives the loser +15 grudge', () => {
    const h = game('sub2', 'GBR');
    const ctx = new Ctx(h.state);
    expect(hegemonyParts(ctx, 'GBR').some((p) => p.key === 'legitimacy' && p.value === 5)).toBe(true);
    expect(Object.entries(legitimacyBreakdown(ctx, 'GBR').parts).some(([k, v]) => /hegemônicos/.test(k) && v === 5)).toBe(true);
    // the landholding law moves: the feudal lords lose ground year after year
    const landed = h.state.states.RUS.politics!.groups.find((g) => g.type === 'landed')!;
    const before = hegemonOf(landed)!;
    setLaw(ctx, 'RUS', 'serfdom_abolition', 4, 'teste');
    for (let y = 0; y < 12; y++) yearly(h);
    const after = hegemonOf(landed);
    expect(after?.id).not.toBe(before.id);
    expect(landed.factions!.find((f) => f.id === before.id)!.grudge).toBeGreaterThanOrEqual(15);
  });
});

describe('sub-3 — dynamics', () => {
  it('the shares move at most 10 points a year; faction.create is limited to 15%', () => {
    const h = game('sub3', 'GBR');
    const ctx = new Ctx(h.state);
    const landed = h.state.states.RUS.politics!.groups.find((g) => g.type === 'landed')!;
    const s0 = Object.fromEntries(landed.factions!.map((f) => [f.id, f.share]));
    setLaw(ctx, 'RUS', 'serfdom_abolition', 4, 'teste');
    yearly(h);
    for (const f of landed.factions!) if (s0[f.id] !== undefined) expect(Math.abs(f.share - s0[f.id])).toBeLessThanOrEqual(0.12);
    const g = h.state.states.GBR.politics!.groups.find((x) => x.type === 'clergy')!;
    const n = g.factions!.length;
    expect(createFaction(ctx, g.id, { name: 'Clero reformista', share: 0.6 })).toBe(true);
    const nf = g.factions!.find((f) => f.name === 'Clero reformista')!;
    expect(g.factions!.length).toBe(n + 1);
    expect(nf.share).toBeLessThanOrEqual(0.151);
    expect(shiftFaction(ctx, nf.id, 50)).toBe(true);
    expect(g.factions!.reduce((s, f) => s + f.share, 0)).toBeCloseTo(1, 2);
  });
});

describe('sub-4 — the face', () => {
  it('every group has a leader with a portrait of its culture and dress; the same seed gives the same leader; a challenger within 5 points', () => {
    const a = game('sub4', 'GBR');
    const b = game('sub4', 'GBR');
    for (const id of ['GBR', 'FRA'] as StateId[])
      for (const g of a.state.states[id].politics!.groups) {
        const fa = groupFace(new Ctx(a.state), id, g)!;
        const fb = groupFace(new Ctx(b.state), id, b.state.states[id].politics!.groups.find((x) => x.id === g.id)!)!;
        expect(fa.leader.name).toBe(fb.leader.name);
        expect(fa.leader.culture).toBeTruthy();
        if (g.type === 'clergy') expect(fa.leader.role).toBe('cleric');
        if (fa.challenger) expect(fa.influence - fa.challenger.influence).toBeLessThanOrEqual(5);
      }
    // the player's are real characters
    const g = a.state.states.GBR.politics!.groups[0];
    expect(factionLeader(new Ctx(a.state), 'GBR', g, g.factions![0]).real).toBe(true);
  });

  it('naming the leader minister gives the group +10 approval and the rival subgroup +10 grudge', () => {
    const h = game('sub4b', 'GBR');
    const g = h.state.states.GBR.politics!.groups.find((x) => (x.factions?.length ?? 0) > 1)!;
    const a0 = g.approval;
    const face = groupFace(new Ctx(h.state), 'GBR', g)!;
    const rival = g.factions!.find((f) => f.id !== face.faction.id)!;
    const r0 = rival.grudge;
    const r = h.act({ type: 'group.coopt', group: g.id, ministry: 'interior' });
    expect(r.ok, r.text).toBe(true);
    expect(g.approval).toBe(Math.min(100, a0 + 10));
    expect(rival.grudge).toBe(Math.min(100, r0 + 10));
  });
});

describe('sub-5 — the Interior', () => {
  it('favoring a subgroup costs what is shown, lifts its share +4 a year above its drift, and gives the others +3 grudge', () => {
    const h = game('sub5', 'GBR');
    const g = h.state.states.GBR.politics!.groups.find((x) => x.type === 'clergy')!;
    const small = g.factions!.slice().sort((a, b) => a.share - b.share)[0];
    const other = g.factions!.find((f) => f !== small)!;
    expect(setFavor(new Ctx(h.state), 'GBR', g.id, small.id).ok).toBe(true);
    const t0 = h.state.states.GBR.treasury;
    const s0 = small.share;
    const o0 = other.grudge;
    yearly(h);
    expect(h.state.states.GBR.treasury).toBeLessThan(t0);
    expect(small.share).toBeGreaterThan(s0);
    expect(other.grudge).toBeGreaterThanOrEqual(o0 + 3);
    expect(h.state.states.GBR.cabinet?.portfolios['interior.groups']).toBeDefined();
  });
});

describe('ai-2 — the AI’s fixed rules', () => {
  it('with a restrictive association law the AI bans a party outside the government’s family; it changes its backed party after 10 years', () => {
    const h = game('ai2', 'SWI');
    const ctx = new Ctx(h.state);
    const id = (['FRA', 'GBR', 'SAR', 'BEL', 'NLD', 'ESP', 'POR'] as StateId[]).find((x) => h.state.states[x]?.parliament && h.state.states[x].politics!.parties.filter((p) => !p.banned).length >= 3)!;
    expect(id).toBeTruthy();
    const st = h.state.states[id];
    const lead = leadingParty(ctx, id)!;
    setLaw(ctx, id, 'association', 0, 'teste');
    const far = st.politics!.parties.filter((p) => !p.banned && !st.parliament!.cabinet.includes(p.id));
    const before = far.filter((p) => p.banned).length;
    governmentYearly(ctx, id);
    const banned = st.politics!.parties.filter((p) => p.banned).length;
    if (far.some((p) => Math.abs(['reactionary', 'clerical', 'conservative', 'nationalist', 'liberal', 'radical', 'socialist'].indexOf(p.ideology) - ['reactionary', 'clerical', 'conservative', 'nationalist', 'liberal', 'radical', 'socialist'].indexOf(lead.ideology)) >= 3 && (st.parliament!.seats[p.id] ?? 0) > 0))
      expect(banned).toBeGreaterThan(before);
    expect(st.politics!.preferred).toBe(lead.id);
    lead.fatigue = 12;
    governmentYearly(ctx, id);
    expect(st.politics!.preferred).not.toBe(lead.id);
  });
});
