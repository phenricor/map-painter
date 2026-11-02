// Colonization of native lands (docs/11 § 9.2): an action, not a war; gated by reach, interest and technology;
// the colony starts restless and without a core.
import { describe, expect, it } from 'vitest';
import { CONTINENTS } from '@mp/shared';
import { Ctx, colonizeBlocked, colonyTech, concertView, declareWar, overseasProvinces, recentAcquisitions, startColony, stepInPlace } from '../src/index';
import { fresh, giveAmbition } from './helpers';

describe('colonization', () => {
  it('native land is not a war target', () => {
    const s = fresh('col-war', 'PRU');
    const ctx = new Ctx(s);
    expect(declareWar(ctx, 'GBR', 'XAU', { kind: 'conquest' } as never)).toBeUndefined();
  });

  it('Britain establishes a colony in New Zealand: restless, no core, counted overseas', () => {
    const s = fresh('col-nz', 'PRU');
    const ctx = new Ctx(s);
    expect(s.provinces.PROV_AUCKLAND.owner).toBe('XAU');
    expect(colonizeBlocked(ctx, 'GBR', 'PROV_AUCKLAND')).toBeNull();
    const before = overseasProvinces(ctx, 'GBR');
    expect(startColony(ctx, 'GBR', 'PROV_AUCKLAND')).toBeNull();
    expect(colonizeBlocked(ctx, 'FRA', 'PROV_AUCKLAND')).toMatch(/já coloniza/);
    // finish next month
    s.exterior.colonizations![0].until = s.meta.turn + 1;
    stepInPlace(s);
    stepInPlace(s);
    const p = s.provinces.PROV_AUCKLAND;
    expect(p.owner).toBe('GBR');
    expect(p.cores).not.toContain('GBR');
    expect(p.colonizedAt).toBeDefined();
    expect(p.unrest).toBeGreaterThanOrEqual(40);
    expect(overseasProvinces(new Ctx(s), 'GBR')).toBe(before + 1);
  });

  it('equatorial land needs quinine or tropical medicine; no money, no colony', () => {
    const s = fresh('col-tech', 'PRU');
    const ctx = new Ctx(s);
    giveAmbition(s, 'GBR', 'colonial', { scale: 'continent', id: 'africa' });
    const need = colonyTech(ctx, 'PROV_KONGO');
    expect(need && ['Quinino', 'Medicina tropical']).toContain(need!.label);
    expect(colonizeBlocked(ctx, 'GBR', 'PROV_KONGO')).toMatch(/Quinino|Medicina tropical|alcance/);
    s.states.GBR.treasury = 0;
    expect(colonizeBlocked(ctx, 'GBR', 'PROV_AUCKLAND')).toMatch(/tesouro/);
  });

  it('a state without interest in the region or a dependency overseas cannot colonize', () => {
    const s = fresh('col-interest', 'PRU');
    const ctx = new Ctx(s);
    expect(colonizeBlocked(ctx, 'SWI', 'PROV_AUCKLAND')).toBeTruthy();
    expect(colonizeBlocked(ctx, 'EIC', 'PROV_AUCKLAND')).toBeTruthy();
  });

  it('a colony is not a conquest: no congress can review it; the concert shows the player\'s own area first', () => {
    const s = fresh('col-congress', 'BRA');
    const ctx = new Ctx(s);
    expect(startColony(ctx, 'GBR', 'PROV_AUCKLAND')).toBeNull();
    s.exterior.colonizations![0].until = s.meta.turn + 1;
    stepInPlace(s);
    stepInPlace(s);
    expect(s.provinces.PROV_AUCKLAND.owner).toBe('GBR');
    expect(recentAcquisitions(new Ctx(s), 'GBR').some((a) => a.pid === 'PROV_AUCKLAND')).toBe(false);
    const v = concertView(s);
    expect(v.areas[0].id).toBe('south_america');
    expect(v.areas.map((a) => a.id).sort()).toEqual([...CONTINENTS].sort());
    expect(v.areas.flatMap((a) => a.issues).some((i) => i.subject === 'GBR' && i.detail.includes('Auckland'))).toBe(false);
  });
});
