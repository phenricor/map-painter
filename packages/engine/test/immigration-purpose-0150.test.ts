// Spec 0.15.0 pur-1..pur-5: immigration with a purpose — settlers, contract labour, technicians.
import { describe, expect, it } from 'vitest';
import { Ctx } from '../src/index';
import { arrivalWeight, contractShare, immigrationFocus, laborShortage, populationYearly, regionPurpose, setImmigrationFocus, setImmigrationPurpose, technicianBonus, tensionShare, vitalRates } from '../src/systems/population';
import { researchPoints } from '../src/systems/research';
import { acceptance } from '../src/systems/diplomacy';
import { subregionOf, subregionProvinces } from '../src/systems/regions';
import { fresh } from './helpers';

const bra = () => new Ctx(fresh('pur0150', 'BRA'));
const braRegion = (ctx: Ctx) => subregionOf(ctx, ctx.provincesOf('BRA').find((p) => ctx.s.provinces[p].population > 50)!);

describe('pur-1 — the labour shortage', () => {
  it('rich work with few hands has a shortage; a dense farming province has little or none', () => {
    const ctx = bra();
    const ps = ctx.provincesOf('BRA').slice().sort((a, b) => ctx.s.provinces[b].population - ctx.s.provinces[a].population);
    const dense = ps[0];
    const thin = ps[ps.length - 1];
    ctx.s.provinces[thin].mines = 3;
    ctx.s.provinces[thin].development = Math.max(ctx.s.provinces[thin].development, 6);
    ctx.s.provinces[thin].population = 20;
    expect(laborShortage(ctx, thin)).toBeGreaterThan(laborShortage(ctx, dense));
    expect(laborShortage(ctx, thin)).toBeGreaterThan(0);
    expect(laborShortage(ctx, thin)).toBeLessThanOrEqual(ctx.bal.population.purpose.laborMax);
  });
});

describe('pur-2/pur-3 — a Mão de obra focus', () => {
  it('weighs arrivals toward the shortage, and those who arrive come under contract', () => {
    const ctx = bra();
    const region = braRegion(ctx);
    expect(setImmigrationFocus(ctx, 'BRA', region, true).ok).toBe(true);
    expect(regionPurpose(ctx, 'BRA', region)).toBe('settle');
    const mine = subregionProvinces(ctx, region).filter((p) => ctx.s.provinces[p].owner === 'BRA');
    const short = mine.find((p) => laborShortage(ctx, p) > 0) ?? mine[0];
    ctx.s.provinces[short].mines = 3;
    const focus = immigrationFocus(ctx, 'BRA');
    const settle = arrivalWeight(ctx, short, focus);
    expect(setImmigrationPurpose(ctx, 'BRA', region, 'labor').ok).toBe(true);
    const labor = arrivalWeight(ctx, short, focus);
    if (laborShortage(ctx, short) > 0) expect(labor).toBeGreaterThan(settle);
    // a year: the arrivals in the region are contract workers
    ctx.s.states.BRA.reforms.immigration = 2;
    populationYearly(ctx);
    const contracted = mine.reduce((t, p) => t + (ctx.s.provinces[p].contract?.n ?? 0), 0);
    expect(contracted).toBeGreaterThan(0);
    // the purpose stays when another focus changes
    expect(regionPurpose(ctx, 'BRA', region)).toBe('labor');
  });

  it('contracts end: a share goes home each year, the origin gets remittances', () => {
    const ctx = bra();
    const pid = ctx.provincesOf('BRA')[0];
    const p = ctx.s.provinces[pid];
    p.immigrant = { [ctx.s.states.SAR.primaryCulture]: 0.05 };
    p.cultures[ctx.s.states.SAR.primaryCulture] = (p.cultures[ctx.s.states.SAR.primaryCulture] ?? 0) + 0.05;
    p.contract = { n: 10, from: { SAR: 10 } };
    const P = ctx.bal.population.purpose;
    populationYearly(ctx);
    const left = 10 * (1 - 1 / P.contractYears);
    expect(p.contract?.from.SAR ?? 0).toBeCloseTo(left, 2);
    expect(ctx.s.states.SAR.remittances).toBeCloseTo(Math.round(left * P.remittance * 100) / 100, 2);
  });

  it('the contracted have fewer children and weigh more in the tension', () => {
    const ctx = bra();
    const pid = ctx.provincesOf('BRA')[0];
    const p = ctx.s.provinces[pid];
    const before = vitalRates(ctx, pid).birth.value;
    p.immigrant = { [p.culture]: 0.2 };
    p.contract = { n: p.population * 0.2, from: { SAR: p.population * 0.2 } };
    expect(contractShare(p)).toBeCloseTo(0.2, 3);
    const after = vitalRates(ctx, pid);
    expect(after.birth.value).toBeLessThan(before);
    expect(after.birth.parts.contratados).toBeLessThan(0);
    expect(tensionShare(ctx, p)).toBeGreaterThan(0.2);
  });
});

describe('pur-4 — technicians', () => {
  it('a stock of technicians speeds research', () => {
    const ctx = bra();
    const before = researchPoints(ctx, 'BRA');
    ctx.s.states.BRA.technicians = ctx.population('BRA') / 1000 * ctx.bal.population.purpose.techFull;
    expect(technicianBonus(ctx, 'BRA').research).toBeCloseTo(ctx.bal.population.purpose.techResearchMax, 5);
    expect(researchPoints(ctx, 'BRA')).toBeGreaterThan(before);
  });
});

describe('pur-5 — treaties with a purpose', () => {
  it('a Técnicos treaty is harder to accept than a Mão de obra one, all else equal; old treaties are Povoamento', () => {
    const ctx = bra();
    const region = braRegion(ctx);
    const labor = acceptance(ctx, 'BRA', 'SAR', 'immigration_treaty', { region, years: 10, purpose: 'labor' });
    const tech = acceptance(ctx, 'BRA', 'SAR', 'immigration_treaty', { region, years: 10, purpose: 'tech' });
    expect(tech.S).toBeLessThan(labor.S);
    expect(labor.parts.proposito).toBe(ctx.bal.population.purpose.treatyLabor);
    expect(tech.parts.proposito).toBeLessThan(0);
    // a 0.14.0 focus has no purpose: Povoamento
    expect(regionPurpose(ctx, 'BRA', 'nowhere')).toBe('settle');
  });
});
