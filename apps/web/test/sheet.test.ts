// 0.19.4 the 1840 sheet: rings wound inside-left, the coast and the border bands found from the shared edges, and the
// projection the graticule uses.
import { describe, expect, it } from 'vitest';
import type { Geometry } from '../src/lib/geometry';
import { bandLines, coastLines, countryOutline, latToY, lonToX, sheetRings, xToLon, yToLat } from '../src/lib/sheet';

// two squares side by side, A wound one way and B the other; they share the edge x=10
const geo = {
  viewBox: [0, 0, 40, 20],
  ids: ['A', 'B'],
  paths: { A: 'M0 0L10 0L10 10L0 10Z', B: 'M10 0L10 10L20 10L20 0Z' },
  edges: [['A', 'B', 'M10 0L10 10']],
  centroids: { A: [5, 5], B: [15, 5] },
} as unknown as Geometry;

describe('sheet geometry', () => {
  it('winds every ring so the one-sided band grows inside, and finds the neighbour across each segment', () => {
    const rings = sheetRings(geo);
    expect(rings).toHaveLength(2);
    for (const r of rings) {
      // a point just off the first segment, on the left normal (-dy, dx), is inside the square
      const [x0, y0, x1, y1] = r.pts;
      const len = Math.hypot(x1 - x0, y1 - y0);
      const mx = (x0 + x1) / 2 - ((y1 - y0) / len) * 0.5;
      const my = (y0 + y1) / 2 + ((x1 - x0) / len) * 0.5;
      const xs = [r.pts[0], r.pts[2], r.pts[4], r.pts[6]];
      const ys = [r.pts[1], r.pts[3], r.pts[5], r.pts[7]];
      expect(mx > Math.min(...xs) && mx < Math.max(...xs) && my > Math.min(...ys) && my < Math.max(...ys)).toBe(true);
      // one segment borders the other square, three face the sea
      expect([...r.nb].filter((n) => n >= 0)).toHaveLength(1);
    }
  });
  it('draws the coast everywhere but the shared edge, and bands only where owners differ', () => {
    const rings = sheetRings(geo);
    const coast = coastLines(rings).data.length / 6 / 6; // quads (6 vertices of 6 floats)
    expect(coast).toBe(6);
    const same = bandLines(rings, () => 'X').data.length / 36;
    const diff = bandLines(rings, (p) => (p === 0 ? 'X' : 'Y')).data.length / 36;
    expect(diff - same).toBe(2);
    expect(countryOutline(rings, (p) => (p === 0 ? 'X' : 'Y'), 'X').data.length / 36).toBe(4);
  });
  it('projects and unprojects the graticule (Miller, the map pipeline)', () => {
    for (const [lon, lat] of [
      [13.4, 52.5],
      [-43.2, -22.9],
      [139.7, 35.7],
    ]) {
      expect(xToLon(lonToX(lon))).toBeCloseTo(lon, 6);
      expect(yToLat(latToY(lat))).toBeCloseTo(lat, 6);
    }
    // Berlin's province sits about where Berlin is
    expect(Math.abs(lonToX(13.4) - 21550)).toBeLessThan(120);
  });
});
