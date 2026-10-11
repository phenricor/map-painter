// Spec 0.13.0 imi-3/imi-4 and 0.14.0 imi-6..imi-8: whom a country prefers (a list of countries), its focus regions, the
// immigration treaties, arrivals spread under a cap, and the tension of provinces with more immigrants than natives.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CONTINENTS } from '@mp/shared';
import { loadContent } from '@mp/content';
import { Ctx, GameHost, stepInPlace } from '../src/index';
import { arrivalWeight, assimilationRate, destinations, emigrationRate, focusRegions, immigrantShare, immigrationFocus, immigrationPrefer, immigrationTreaty, preferFactor, preferList, spreadArrivals, topDestinations, attraction, type Pending } from '../src/systems/population';
import { subregionOf, subregionProvinces } from '../src/systems/regions';
import { acceptance, executeAction } from '../src/systems/diplomacy';
import { computeEconomy } from '../src/systems/economy';
import { politicsMonthly } from '../src/systems/politics';
import { fresh } from './helpers';

const homeOf = (ctx: Ctx, id: string) => destinations(ctx).find((d) => d.id === id && !d.overseas)!;
const regionsOfBra = (ctx: Ctx) => [...new Set(ctx.provincesOf('BRA').map((p) => subregionOf(ctx, p)))].sort();

describe('imi-6 — the preference is a list of countries (spec 0.14.0)', () => {
  it('where immigration starts open the list comes from the ties (Brazil: Portugal, not China); elsewhere it is open', () => {
    const ctx = new Ctx(fresh('imi1a'));
    for (const id of ['BRA', 'ARG', 'USA']) expect(immigrationPrefer(ctx, id), id).toBe('list');
    for (const id of ['CHN', 'GBR']) expect(immigrationPrefer(ctx, id), id).toBe('open');
    expect(preferList(ctx, 'BRA')).toContain('POR');
    expect(preferList(ctx, 'BRA')).not.toContain('CHN');
    expect(preferList(ctx, 'USA')).toContain('GBR');
    expect(preferList(ctx, 'BRA').length).toBeLessThanOrEqual(ctx.bal.population.policy.preferMax);
  });

  it('a country on the list pulls more and one off it less', () => {
    const s = fresh('imi1b');
    const ctx = new Ctx(s);
    const b = ctx.bal.population.policy;
    expect(preferFactor(ctx, 'BRA', 'CHN')).toBe(b.preferOthers);
    expect(preferFactor(ctx, 'BRA', 'POR')).toBe(b.preferBonus);
    const pref = { chn: attraction(ctx, 'CHN', homeOf(ctx, 'BRA').agg), por: attraction(ctx, 'POR', homeOf(ctx, 'BRA').agg) };
    s.states.BRA.immigrationPolicy = { prefer: 'open', focus: [] };
    const ctx2 = new Ctx(s);
    const open = { chn: attraction(ctx2, 'CHN', homeOf(ctx2, 'BRA').agg), por: attraction(ctx2, 'POR', homeOf(ctx2, 'BRA').agg) };
    expect(pref.chn).toBeLessThan(open.chn);
    expect(pref.por).toBeGreaterThan(open.por);
    expect(pref.chn / open.chn).toBeCloseTo(b.preferOthers, 5);
    // any country can be on a list: Brazil preferring the Chinese pulls them
    s.states.BRA.immigrationPolicy = { prefer: 'list', from: ['CHN'], focus: [] };
    expect(preferFactor(new Ctx(s), 'BRA', 'CHN')).toBe(b.preferBonus);
  });

  it('the player chooses the list (up to preferMax), then waits', () => {
    const h = new GameHost();
    h.newGame({ seed: 'imi1c', playerState: 'BRA' });
    const max = new Ctx(h.state).bal.population.policy.preferMax;
    expect(h.act({ type: 'immigration.prefer', prefer: 'list', from: ['ITA', 'POR', 'ESP', 'FRA', 'AUS', 'PRU', 'GBR'].slice(0, max + 1) }).ok).toBe(false);
    expect(h.act({ type: 'immigration.prefer', prefer: 'list', from: ['SAR', 'POR'] }).ok).toBe(true);
    expect(preferList(new Ctx(h.state), 'BRA')).toEqual(['SAR', 'POR']);
    expect(h.act({ type: 'immigration.prefer', prefer: 'open' }).ok).toBe(false);
  });

  it('no rule of the immigration system names a country, a people or a continent (only data does)', () => {
    const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/systems/population.ts'), 'utf8');
    const strings = [...src.matchAll(/'([^'\\]*)'/g)].map((m) => m[1]);
    const states = new Set(Object.keys(fresh('imi-scan').states));
    const cultures = new Set(loadContent().cultures.map((c) => c.id));
    const groups = new Set<string>(loadContent().cultures.map((c) => c.group));
    const continents = new Set(CONTINENTS as readonly string[]);
    // the new-world continents (frontier land, the open law at the start) are the one geography the rules name (pop-6)
    const named = strings.filter((x) => states.has(x) || cultures.has(x) || groups.has(x) || (continents.has(x) && !['north_america', 'south_america', 'oceania'].includes(x)));
    expect(named).toEqual([]);
  });
});

describe('imi-7 — focus regions', () => {
  it('a focus region weighs all its provinces focusArrival times more, pulls a little more and costs', () => {
    const h = new GameHost();
    h.newGame({ seed: 'imi2', playerState: 'BRA' });
    const ctx = new Ctx(h.state);
    const b = ctx.bal.population.policy;
    const pid = ctx.provincesOf('BRA')[0];
    const region = subregionOf(ctx, pid);
    const others = subregionProvinces(ctx, region).filter((p) => h.state.provinces[p].owner === 'BRA');
    const w0 = arrivalWeight(ctx, pid, new Set());
    const a0 = attraction(ctx, 'POR', homeOf(ctx, 'BRA').agg);
    computeEconomy(ctx, true, 'BRA');
    const exp0 = h.state.states.BRA.expenses;
    // a province stands for its region
    expect(h.act({ type: 'immigration.focus', province: pid, on: true }).ok).toBe(true);
    const ctx2 = new Ctx(h.state);
    expect(focusRegions(ctx2, 'BRA')).toEqual([region]);
    for (const p of others) expect(immigrationFocus(ctx2, 'BRA').has(p)).toBe(true);
    expect(arrivalWeight(ctx2, pid, immigrationFocus(ctx2, 'BRA'))).toBeCloseTo(w0 * b.focusArrival, 6);
    expect(attraction(ctx2, 'POR', homeOf(ctx2, 'BRA').agg)).toBeGreaterThan(a0);
    computeEconomy(ctx2, true, 'BRA');
    expect(h.state.states.BRA.expenseBreakdown?.imigracao).toBeGreaterThan(0);
    expect(h.state.states.BRA.expenses).toBeGreaterThan(exp0);
  });

  it('no more than maxFocus regions, and only where the state holds land', () => {
    const h = new GameHost();
    h.newGame({ seed: 'imi2b', playerState: 'BRA' });
    const ctx = new Ctx(h.state);
    const mine = regionsOfBra(ctx);
    const max = ctx.bal.population.policy.maxFocus;
    for (let i = 0; i < max; i++) expect(h.act({ type: 'immigration.focus', region: mine[i], on: true }).ok).toBe(true);
    expect(h.act({ type: 'immigration.focus', region: mine[max], on: true }).ok).toBe(false);
    expect(h.act({ type: 'immigration.focus', province: ctx.provincesOf('ARG')[0], on: true }).ok).toBe(false);
    expect(h.act({ type: 'immigration.focus', region: mine[0], on: false }).ok).toBe(true);
    expect(focusRegions(new Ctx(h.state), 'BRA')).toHaveLength(max - 1);
  });
});

describe('imi-8 — the immigration treaty', () => {
  it('more emigration from the origin to the destination, arrivals in the treaty region, the subsidy paid; it ends when it expires', () => {
    const h = new GameHost();
    h.newGame({ seed: 'imi8', playerState: 'BRA' });
    const s = h.state;
    const south = regionsOfBra(new Ctx(s)).find((r) => r === 'bra_south')!;
    expect(south).toBeDefined();
    // Prussia lets its people go; its poorest provinces emigrate a little more once the treaty is signed
    const ctx0 = new Ctx(s);
    const poor = ctx0.provincesOf('PRU').map((p) => s.provinces[p]).sort((a, b) => (b.poverty ?? 0) - (a.poverty ?? 0))[0];
    poor.poverty = 60;
    const before = emigrationRate(new Ctx(s), poor.id).value;
    const pull0 = attraction(new Ctx(s), 'PRU', homeOf(new Ctx(s), 'BRA').agg);
    // signed in December 1860, a month before the year's flows
    s.meta.date = { year: 1860, month: 12 };
    const r = executeAction(new Ctx(s), 'BRA', 'PRU', 'immigration_treaty', { region: south, years: 5 });
    expect(r).toMatch(/tratado de imigração/);
    const t = s.diplomacy.treaties.find((x) => x.type === 'immigration')!;
    expect(t.members).toEqual(['BRA', 'PRU']);
    expect(t.immigration!.region).toBe(south);
    const ctx = new Ctx(s);
    expect(immigrationTreaty(ctx, 'BRA', 'PRU')).toBe(t);
    expect(emigrationRate(ctx, poor.id).value).toBeGreaterThan(before);
    expect(attraction(ctx, 'PRU', homeOf(ctx, 'BRA').agg)).toBeGreaterThan(pull0);
    // the subsidy: an expense of Brazil, an income of Prussia
    computeEconomy(ctx, true);
    expect(s.states.BRA.expenseBreakdown?.imigracao).toBeGreaterThanOrEqual(t.immigration!.subsidy - 0.01);
    expect(s.states.PRU.incomeBreakdown?.imigracao).toBeCloseTo(t.immigration!.subsidy, 2);
    // a year of flows: the Prussians who come land in the South (the treaty puts Brazil among Prussia's destinations)
    expect(topDestinations(ctx, 'PRU', undefined, false).some((d) => d.id === 'BRA')).toBe(true);
    const southPop = (x: typeof s) => subregionProvinces(new Ctx(x), south).filter((p) => x.provinces[p].owner === 'BRA').reduce((sum, p) => sum + (x.provinces[p].cultures.german ?? 0) * x.provinces[p].population, 0);
    const g0 = southPop(s);
    // the demographic year runs in the January turn
    stepInPlace(s);
    stepInPlace(s);
    expect(t.immigration!.arrived).toBeGreaterThan(0);
    expect(southPop(s)).toBeGreaterThan(g0);
    // expiry
    for (let i = 0; i < 12 * 5 + 1; i++) stepInPlace(s);
    expect(s.diplomacy.treaties.some((x) => x.type === 'immigration' && x.members[0] === 'BRA' && x.members[1] === 'PRU' && x.id === t.id)).toBe(false);
  });

  it('refused when the origin keeps its people home, or the region is not the proposer\'s', () => {
    const ctx = new Ctx(fresh('imi8b', 'BRA'));
    ctx.s.states.RUS.reforms.emigration = 0;
    expect(acceptance(ctx, 'BRA', 'RUS', 'immigration_treaty', { region: 'bra_south' }).impossible).toBe(true);
    expect(acceptance(ctx, 'BRA', 'PRU', 'immigration_treaty', { region: subregionOf(ctx, ctx.provincesOf('ARG')[0]) }).impossible).toBe(true);
    expect(acceptance(ctx, 'BRA', 'PRU', 'immigration_treaty', { region: 'bra_south' }).impossible).toBeFalsy();
  });
});

describe('imi-3 — the intake cap', () => {
  it('a province takes at most intakeCap of its people; the rest goes to the owner\'s other provinces', () => {
    const ctx = new Ctx(fresh('imi3'));
    const cap = ctx.bal.population.policy.intakeCap;
    const provs = ctx.provincesOf('ARG');
    expect(provs.length).toBeGreaterThan(2);
    const pid = provs[0];
    const pop = ctx.s.provinces[pid].population;
    const n = pop * cap * 3;
    const pending: Pending = { [pid]: { cult: { italian: n }, rel: { catholic: n }, imm: { italian: n } } };
    spreadArrivals(ctx, pending);
    const imm = (q?: Pending[string]) => Object.values(q?.imm ?? {}).reduce((t, v) => t + v, 0);
    expect(imm(pending[pid])).toBeLessThanOrEqual(pop * cap + 1e-6);
    // nobody lost: what one could not take, the others did
    const total = Object.values(pending).reduce((t, q) => t + imm(q), 0);
    expect(total).toBeCloseTo(n, 6);
    const cult = Object.values(pending).reduce((t, q) => t + (q.cult.italian ?? 0), 0);
    expect(cult).toBeCloseTo(n, 6);
    for (const p of provs.filter((x) => x !== pid)) expect(imm(pending[p])).toBeLessThanOrEqual(ctx.s.provinces[p].population * cap + 1e-6);
  });
});

describe('imi-4 — tension', () => {
  it('above tensionFrom, the unrest of a province climbs toward a higher target', () => {
    const base = fresh('imi4');
    const pid = new Ctx(base).provincesOf('ARG')[0];
    const run = (share: number) => {
      const s = structuredClone(base);
      const p = s.provinces[pid];
      // only the immigrant mark changes: the same people, counted as come from abroad
      const c = Object.keys(p.cultures)[0];
      p.immigrant = share ? { [c]: share } : undefined;
      p.unrest = 0;
      politicsMonthly(new Ctx(s));
      return s.provinces[pid].unrest;
    };
    const none = run(0);
    const low = run(0.3);
    const high = run(0.8);
    expect(low).toBeCloseTo(none, 5);
    expect(high).toBeGreaterThan(none);
  });

  it('with more immigrants than natives, assimilation slows', () => {
    const s = fresh('imi4b');
    const ctx = new Ctx(s);
    const pid = ctx.provincesOf('ARG')[0];
    const p = s.provinces[pid];
    p.cultures = { ...p.cultures, italian: 0.4 };
    p.immigrant = { italian: 0.4 };
    const at40 = assimilationRate(ctx, pid, 'italian').value;
    p.immigrant = { italian: 0.8 };
    expect(immigrantShare(p)).toBeCloseTo(0.8, 6);
    const at80 = assimilationRate(ctx, pid, 'italian');
    expect(at80.value).toBeLessThan(at40);
    expect(at80.value).toBeCloseTo(at40 * Math.max(ctx.bal.population.policy.enclaveMin, 1 - 2 * 0.3), 6);
    expect(at80.parts.enclave).toBeLessThan(0);
  });
});
