// Spec 0.14.0 geo-1: every province has a region (inside its modern country) and a continent; regions are whole by land.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CONTINENTS } from '@mp/shared';
import { loadContent } from '@mp/content';
import { Ctx, deserialize, serialize } from '../src/index';
import { congressMembers } from '../src/systems/congress';
import { peaceOptions, startWar } from '../src/systems/war';
import { checkOrder, expandRegionEffects } from '../src/systems/orders';
import { neighbourhoodShare, regionOf, subregionName, subregionOf, subregionProvinces } from '../src/systems/regions';
import { provinceDef } from '../src/systems/colonize';
import { fresh } from './helpers';

const content = loadContent();
const cfg = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../content/subregions.json'), 'utf8')) as { anchors: Record<string, { provinces?: string[] }[]> };
const PINNED = new Set(Object.values(cfg.anchors).flatMap((list) => list.flatMap((a) => a.provinces ?? [])));
const MAX = 30;

describe('geo-1 — provinces, regions, continents', () => {
  it('every province has a region of the content and one of the six continents', () => {
    const ids = new Set(content.subregions.map((r) => r.id));
    for (const p of content.provinces) {
      expect(ids.has(p.subregion!), p.id).toBe(true);
      expect((CONTINENTS as readonly string[]).includes(p.region!), p.id).toBe(true);
    }
    expect(new Set(content.provinces.map((p) => p.region))).toEqual(new Set(CONTINENTS));
  });

  it(`no region is empty or has more than ${MAX} provinces; a region stays inside one modern country and one continent`, () => {
    for (const r of content.subregions) {
      const ps = content.provinces.filter((p) => p.subregion === r.id);
      expect(ps.length, r.id).toBeGreaterThan(0);
      expect(ps.length, r.id).toBeLessThanOrEqual(MAX);
      expect(new Set(ps.map((p) => p.country)), r.id).toEqual(new Set([r.country]));
      expect(new Set(ps.map((p) => p.region)), r.id).toEqual(new Set([r.continent]));
    }
  });

  it('a region is whole by land: a piece cut off from the rest has no land border with its country (an island)', () => {
    const byId = new Map(content.provinces.map((p) => [p.id, p]));
    for (const r of content.subregions) {
      const list = content.provinces.filter((p) => p.subregion === r.id).map((p) => p.id);
      const set = new Set(list);
      const seen = new Set<string>();
      const comps: string[][] = [];
      for (const s of list) {
        if (seen.has(s)) continue;
        const comp: string[] = [];
        const stack = [s];
        seen.add(s);
        while (stack.length) {
          const x = stack.pop()!;
          comp.push(x);
          for (const n of content.adjacency[x] ?? []) if (set.has(n) && !seen.has(n)) (seen.add(n), stack.push(n));
        }
        comps.push(comp);
      }
      comps.sort((a, b) => b.length - a.length);
      for (const comp of comps.slice(1)) {
        // a piece apart borders no other region of its country by land, or was placed there by hand (subregions.json)
        const landToCountry = comp.some((x) => (content.adjacency[x] ?? []).some((n) => !set.has(n) && byId.get(n)?.country === r.country));
        const pinned = comp.some((x) => PINNED.has(x));
        expect(!landToCountry || pinned, `${r.id}: ${comp.join(',')}`).toBe(true);
      }
    }
  });

  it('Brazil has its five regions; Spain has Andalusia; Russia is split between Europe and Asia at the Urals', () => {
    const names = (cc: string) => content.subregions.filter((r) => r.country === cc).map((r) => r.name);
    expect(names('BRA').sort()).toEqual(['Centro-Oeste', 'Nordeste', 'Norte do Brasil', 'Sudeste', 'Sul do Brasil'].sort());
    expect(names('ESP')).toContain('Andaluzia');
    const rus = content.provinces.filter((p) => p.country === 'RUS');
    expect(new Set(rus.map((p) => p.region))).toEqual(new Set(['europe', 'asia']));
    const moscow = content.provinces.find((p) => p.name === 'Moscou')!;
    const irkutsk = content.provinces.find((p) => p.name === 'Irkutsk')!;
    expect(moscow.region).toBe('europe');
    expect(irkutsk.region).toBe('asia');
  });

  it('the engine reads them: region, name, members, continent and climate by latitude', () => {
    const ctx = new Ctx(fresh('geo1'));
    const pa = content.provinces.find((p) => p.name === 'Porto Alegre')!;
    const r = subregionOf(ctx, pa.id);
    expect(subregionName(ctx, r)).toBe('Sul do Brasil');
    expect(subregionProvinces(ctx, r)).toContain(pa.id);
    expect(regionOf(ctx, pa.id)).toBe('south_america');
    expect(provinceDef(ctx, pa.id).tropical).toBe(false);
    const manaus = content.provinces.find((p) => p.name === 'Manaus')!;
    expect(provinceDef(ctx, manaus.id)).toMatchObject({ tropical: true, equatorial: true, area: 'south_america' });
    // the neighbourhood of Porto Alegre is Brazil's and its neighbours'
    expect(neighbourhoodShare(ctx, 'BRA', pa.id)).toBeGreaterThan(0.3);
  });
});

describe('con-1 — the continent is the region of interest', () => {
  it('a war between two Asian states calls to the congress the great powers with land or interest in Asia', () => {
    const ctx = new Ctx(fresh('con1', 'SAR'));
    const members = congressMembers(ctx, 'asia', ['JAP', 'CHN'], 'asia');
    for (const g of ['GBR', 'FRA', 'RUS', 'NLD']) expect(members, g).toContain(g);
    expect(members).toContain('JAP');
    expect(members).toContain('CHN');
    // a power with no stake in Asia stays home
    expect(members).not.toContain('URU');
  });

  it('a save from before 0.14.0 opens with its interests, colonial rule and concerts by continent', () => {
    const s = fresh('con1-save', 'GBR');
    const G = s.states.GBR;
    G.interests = ['japan_korea', 'china'];
    G.pendingInterests = [{ region: 'plata', turn: s.meta.turn + 6 }];
    const rule = Object.values(G.colonialRule ?? {})[0] ?? ({ regime: 'protectorate', extraction: 'moderate' } as never);
    G.colonialRule = { africa_west: rule, africa_east: rule };
    s.diplomacy.concert.areas = { americas: 55, asia: 40 };
    const g = deserialize(JSON.parse(JSON.stringify(serialize(s))));
    expect(g.states.GBR.interests).toEqual(['asia']);
    expect(g.states.GBR.pendingInterests).toEqual([{ region: 'south_america', turn: s.meta.turn + 6 }]);
    expect(Object.keys(g.states.GBR.colonialRule!)).toEqual(['africa']);
    expect(g.diplomacy.concert.areas).toEqual({ asia: 40, north_america: 55, south_america: 55 });
  });
});

describe('geo-2 — the region as a scope', () => {
  it('a peace asks for a region whole: every province of it the enemy holds', () => {
    const ctx = new Ctx(fresh('geo2-peace', 'ARG'));
    const w = startWar(ctx, 'ARG', 'BRA', { kind: 'conquest' } as never, 'none', true);
    const opt = peaceOptions(ctx, w, 'ARG')!;
    const south = opt.regions.find((r) => r.id === 'bra_south')!;
    expect(south).toBeDefined();
    const held = subregionProvinces(ctx, 'bra_south').filter((p) => ctx.s.provinces[p].owner === 'BRA');
    expect([...south.provinces].sort()).toEqual([...held].sort());
    expect(south.name).toBe('Sul do Brasil');
    for (const pid of south.provinces) expect(opt.provinces.find((p) => p.id === pid)?.region).toBe('bra_south');
  });

  it('an order on "region:<id>" acts on each province of the region in reach, up to the limit', () => {
    const ctx = new Ctx(fresh('geo2-dsl', 'BRA'));
    const mine = subregionProvinces(ctx, 'bra_south').filter((p) => ctx.s.provinces[p].owner === 'BRA');
    const out = expandRegionEffects(ctx, 'BRA', [['province.unrest', 'region:bra_south', -5]]);
    expect(out).toEqual(mine.slice(0, ctx.bal.geography.regionEffectMax).map((p) => ['province.unrest', p, -5]));
    // a region of another country is out of reach: the effect stays as written and the order is refused
    expect(expandRegionEffects(ctx, 'BRA', [['province.unrest', 'region:esp_andalusia', -5]])).toEqual([['province.unrest', 'region:esp_andalusia', -5]]);
    const pv = checkOrder(ctx, 'BRA', { kind: 'action', title: 'Acalmar o Sul', effects: [['province.unrest', 'region:bra_south', -5]] } as never);
    expect(pv.ok, pv.text).toBe(true);
    expect(pv.effects.length).toBe(Math.min(mine.length, ctx.bal.geography.regionEffectMax));
  });
});
