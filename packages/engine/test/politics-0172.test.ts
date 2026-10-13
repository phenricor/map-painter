// Spec 0.17.2: every subgroup kind has a benefit and a cost when hegemonic, applied through the laws' keys; the group
// is named by its hegemonic subgroup; "Se ♛" compares the group with another subgroup on top; law names round.
import { describe, expect, it } from 'vitest';
import { loadContent } from '@mp/content';
import { Ctx, GameHost } from '../src/index';
import { politicsLive } from '../src/views-politics';
import { hegemonyLawFx, hegemonOf } from '../src/systems/subgroups';
import { lawLevelName } from '../src/systems/factions';
import { LAW_FX } from '../src/systems/lawbook';

describe('rev-5 — hegemony effects for every kind', () => {
  it('each kind of the law-based types, and own/other for clergy, peasants and workers, has a benefit and a cost with known keys', () => {
    const c = loadContent().politics;
    const heg = c.hegemony as Record<string, Record<string, number>>;
    const special = new Set(['peasantApproval', 'peasantGrudgeYear', 'coupRisk']);
    const keys: string[] = ['clergy.state', 'clergy.other', 'peasantry.own', 'peasantry.other', 'workers.own', 'workers.other'];
    for (const [t, r] of Object.entries(c.factions ?? {})) if (r && typeof r === 'object' && 'kinds' in r && Array.isArray(r.kinds)) for (const k of r.kinds as { id: string }[]) keys.push(`${t}.${k.id}`);
    for (const k of keys) {
      const fx = heg[k];
      expect(fx, k).toBeTruthy();
      for (const key of Object.keys(fx)) expect(special.has(key) || key in LAW_FX, `${k}: ${key}`).toBe(true);
      expect(Object.keys(fx).length, k).toBeGreaterThanOrEqual(2);
    }
  });

  it('a hegemony with a law key adds to the laws’ effect (research for the scientists)', () => {
    const h = new GameHost();
    h.newGame({ seed: 'rev5', playerState: 'GBR' });
    const g = h.state.states.GBR.politics!.groups.find((x) => x.type === 'intelligentsia')!;
    const sci = g.factions!.find((f) => f.id.endsWith(':scientists'))!;
    const before = (hegemonyLawFx(new Ctx(h.state), 'GBR').research ?? 0) - (hegemonOf(g)?.id.endsWith(':liberal') ? 5 : hegemonOf(g)?.id.endsWith(':traditional') ? -2 : 0);
    for (const f of g.factions!) f.share = f === sci ? 0.8 : 0.2 / (g.factions!.length - 1);
    expect(hegemonOf(g)).toBe(sci);
    expect(hegemonyLawFx(new Ctx(h.state), 'GBR').research).toBe(before + 10);
  });
});

describe('rev-6 — the group on the screen', () => {
  it('the title is the hegemonic subgroup, or the type when divided; non-hegemons carry "Se ♛"', () => {
    const h = new GameHost();
    h.newGame({ seed: 'rev6', playerState: 'JAP' });
    const live = politicsLive(new Ctx(h.state), 'JAP', true)!;
    for (const g of live.groups) {
      const heg = g.factions.find((f) => f.hegemon);
      if (heg) expect(g.title).toBe(heg.name);
      else if (g.factions.length > 1) expect(g.divided).toBe(true);
      for (const f of g.factions) if (!f.hegemon) expect(f.ifHeg).toBeDefined();
    }
    expect(lawLevelName('tariff', 1.2)).toBe(lawLevelName('tariff', 1));
  });
});

describe('rev-7 — a failed bill takes the demand off the desk', () => {
  it('the bill fails: the demand for its law goes, the law waits 16 months, and no new demand asks for it meanwhile', async () => {
    const { openBill, decideBill } = await import('../src/systems/bills');
    const h = new GameHost();
    h.newGame({ seed: 'rev7', playerState: 'GBR' });
    const ctx = new Ctx(h.state);
    const P = h.state.states.GBR.politics!;
    let opened: { law: string; dir: 1 | -1 } | undefined;
    for (const law of ['public_education', 'press_freedom', 'association', 'labor_laws'] as const)
      for (const dir of [1, -1] as const) if (!opened && openBill(ctx, 'GBR', { law, dir, origin: 'player' }).ok) opened = { law, dir };
    expect(opened).toBeDefined();
    const b = P.bills!.find((x) => x.law === opened!.law)!;
    P.demand = { by: P.parties[0].id, law: b.law!, dir: opened!.dir, until: ctx.turn + 24 };
    b.result = { yes: 0, no: 100, passed: false, turn: ctx.turn };
    expect(decideBill(ctx, 'GBR', b.id, 'accept').ok).toBe(true);
    expect(P.demand).toBeUndefined();
    expect(ctx.bal.politics.bills.cooldown).toBe(16);
    expect(openBill(ctx, 'GBR', { law: b.law!, dir: opened!.dir, origin: 'player' }).ok).toBe(false);
  });
});

describe('rev-8 — a vetoed proposal leaves the council for 12 months', () => {
  it('an option vetoed in the minutes is off the table for 12 months, then comes back', async () => {
    const { councilOptions } = await import('../src/systems/council');
    const h = new GameHost();
    h.newGame({ seed: 'rev8', playerState: 'GBR' });
    const ctx = new Ctx(h.state);
    const o = councilOptions(ctx, 'GBR')[0];
    expect(o).toBeDefined();
    h.state.states.GBR.flags[`council_veto:${o.id}`] = ctx.turn;
    expect(councilOptions(ctx, 'GBR').some((x) => x.id === o.id)).toBe(false);
    h.state.states.GBR.flags[`council_veto:${o.id}`] = ctx.turn - 12;
    expect(councilOptions(ctx, 'GBR').some((x) => x.id === o.id)).toBe(true);
  });
});

describe('rev-9 — a purchase is not a conquest to revise', () => {
  it('the Crônica’s transfer (source editor) leaves no mark for a revision congress; a plain transfer still does', async () => {
    const { applyEffect } = await import('../src/rules/effects');
    const { transferProvince } = await import('../src/systems/territory');
    const h = new GameHost();
    h.newGame({ seed: 'rev9', playerState: 'GBR' });
    const ctx = new Ctx(h.state);
    const [a, b] = ctx.provincesOf('USA');
    applyEffect(['province.transfer', a, 'GBR'], ctx, 'GBR', { $THIS: 'GBR' }, { source: 'editor', label: 'Crônica' });
    expect(h.state.provinces[a].owner).toBe('GBR');
    expect(h.state.worldFlags[`acq:${a}`]).toBeUndefined();
    transferProvince(ctx, b, 'GBR');
    expect(h.state.worldFlags[`acq:${b}`]).toBeDefined();
  });
});
