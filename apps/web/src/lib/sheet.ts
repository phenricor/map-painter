// The 1840 sheet (docs/08-ui § 10, "Folha de 1840"): the geometry behind the hand-coloured look — the coast (for the
// water-lines), the border bands inside each country, a country's outline, the graticule and the scale.
import type { Geometry } from './geometry';
import { LineBuilder, parsePath } from './mapgl';

/** one province ring: its points, wound so its inside is on the side LineBuilder's one-sided lines grow to, and the
 *  province across each segment (-1: the sea) */
export interface SheetRing {
  p: number;
  pts: number[];
  nb: Int32Array;
}

function inside(pts: number[], x: number, y: number): boolean {
  let c = false;
  const n = pts.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[2 * i];
    const yi = pts[2 * i + 1];
    const xj = pts[2 * j];
    const yj = pts[2 * j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** every province ring with its neighbour across each segment (the shared edges match the rings point for point) */
export function sheetRings(geo: Geometry): SheetRing[] {
  const index = new Map(geo.ids.map((id, i) => [id, i]));
  const across = new Map<string, number>();
  for (const [a, b, d] of geo.edges) {
    const ia = index.get(a) ?? -1;
    const ib = index.get(b) ?? -1;
    for (const r of parsePath(d))
      for (let i = 0; i + 3 < r.length; i += 2) {
        // the segment seen from a has b across, and the other way round
        across.set(`${a}|${r[i]},${r[i + 1]},${r[i + 2]},${r[i + 3]}`, ib);
        across.set(`${a}|${r[i + 2]},${r[i + 3]},${r[i]},${r[i + 1]}`, ib);
        across.set(`${b}|${r[i]},${r[i + 1]},${r[i + 2]},${r[i + 3]}`, ia);
        across.set(`${b}|${r[i + 2]},${r[i + 3]},${r[i]},${r[i + 1]}`, ia);
      }
  }
  const out: SheetRing[] = [];
  geo.ids.forEach((id, p) => {
    for (let pts of parsePath(geo.paths[id] ?? '')) {
      const n = pts.length / 2;
      if (n < 3) continue;
      // wind it so the left normal of LineBuilder (-dy, dx) points inside: test a point just off the longest segment
      let best = 0;
      let bl = -1;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const l = Math.hypot(pts[2 * j] - pts[2 * i], pts[2 * j + 1] - pts[2 * i + 1]);
        if (l > bl) [bl, best] = [l, i];
      }
      const j = (best + 1) % n;
      const dx = pts[2 * j] - pts[2 * best];
      const dy = pts[2 * j + 1] - pts[2 * best + 1];
      const e = Math.min(bl * 0.25, 2) / (bl || 1);
      const mx = (pts[2 * best] + pts[2 * j]) / 2 - dy * e;
      const my = (pts[2 * best + 1] + pts[2 * j + 1]) / 2 + dx * e;
      if (!inside(pts, mx, my)) {
        const rev: number[] = [];
        for (let i = n - 1; i >= 0; i--) rev.push(pts[2 * i], pts[2 * i + 1]);
        pts = rev;
      }
      const nb = new Int32Array(n);
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n;
        nb[i] = across.get(`${id}|${pts[2 * i]},${pts[2 * i + 1]},${pts[2 * k]},${pts[2 * k + 1]}`) ?? -1;
      }
      out.push({ p, pts, nb });
    }
  });
  return out;
}

/** the runs of a ring's segments that pass `keep` (a whole ring kept is closed) */
function runs(r: SheetRing, keep: (nb: number) => boolean, emit: (pts: number[], closed: boolean) => void): void {
  const n = r.nb.length;
  let start = -1;
  for (let i = 0; i < n; i++)
    if (!keep(r.nb[i])) {
      start = i;
      break;
    }
  if (start < 0) return emit(r.pts, true);
  let cur: number[] = [];
  for (let s = 1; s <= n; s++) {
    const i = (start + s) % n;
    if (keep(r.nb[i])) {
      if (!cur.length) cur.push(r.pts[2 * i], r.pts[2 * i + 1]);
      const k = (i + 1) % n;
      cur.push(r.pts[2 * k], r.pts[2 * k + 1]);
    } else if (cur.length) {
      emit(cur, false);
      cur = [];
    }
  }
  if (cur.length) emit(cur, false);
}

/** the coastline (segments with the sea across), as ring lines facing the sea (LineStyle.offset) */
export function coastLines(rings: SheetRing[]): LineBuilder {
  const lb = new LineBuilder();
  for (const r of rings) runs(r, (nb) => nb < 0, (pts, closed) => lb.polyline(pts, -1, closed, 'out'));
  return lb;
}

/** the band inside every country border and coast, coloured per province (LineStyle.band) */
export function bandLines(rings: SheetRing[], ownerOf: (p: number) => string | undefined): LineBuilder {
  const lb = new LineBuilder();
  for (const r of rings) {
    const o = ownerOf(r.p);
    if (!o) continue;
    runs(r, (nb) => nb < 0 || ownerOf(nb) !== o, (pts, closed) => lb.polyline(pts, r.p, closed, true));
  }
  return lb;
}

/** a country's outline (its borders and coasts), for the country picked on the map */
export function countryOutline(rings: SheetRing[], ownerOf: (p: number) => string | undefined, sid: string): LineBuilder {
  const lb = new LineBuilder();
  for (const r of rings) {
    if (ownerOf(r.p) !== sid) continue;
    runs(r, (nb) => nb < 0 || ownerOf(nb) !== sid, (pts, closed) => lb.polyline(pts, -1, closed));
  }
  return lb;
}

// ---------------------------------------------------------------- projection (Miller, the map pipeline's stage 3)
const R = 6378.137;
const X0 = 20051.95;
const Y1 = 9885.58;
export const lonToX = (lon: number) => R * ((lon * Math.PI) / 180) + X0;
export const latToY = (lat: number) => Y1 - R * 1.25 * Math.log(Math.tan(Math.PI / 4 + (0.4 * lat * Math.PI) / 180));
export const yToLat = (y: number) => ((Math.atan(Math.exp((Y1 - y) / (R * 1.25))) - Math.PI / 4) / 0.4) * (180 / Math.PI);
export const xToLon = (x: number) => (((x - X0) / R) * 180) / Math.PI;

/** meridians and parallels every `step` degrees, over the drawn latitudes */
export function graticule(step: number): LineBuilder {
  const lb = new LineBuilder();
  for (let lon = -180; lon <= 180; lon += step) {
    const x = lonToX(lon);
    lb.polyline([x, latToY(72), x, latToY(-56)]);
  }
  for (let lat = -50; lat <= 70; lat += step) {
    if (Math.abs(lat) > 72) continue;
    const y = latToY(lat);
    lb.polyline([lonToX(-180), y, lonToX(180), y]);
  }
  return lb;
}

/** the graticule step for a zoom (degrees) */
export const gridStep = (z: number) => (z < 2.5 ? 20 : z < 6 ? 10 : z < 20 ? 5 : 2);

/** German geographic miles (15 to the degree), the unit of the sheets of the 1840s */
export const GEO_MILE_KM = 7.4204;

/** a scale bar for the view: a round number of geographic miles 50–110 px long at the latitude of `y` */
export function scaleBar(k: number, y: number): { miles: number; px: number } {
  const kmPerPx = Math.cos((yToLat(y) * Math.PI) / 180) / k;
  const nice = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  let miles = nice[0];
  for (const m of nice) if ((m * GEO_MILE_KM) / kmPerPx <= 110) miles = m;
  return { miles, px: Math.round((miles * GEO_MILE_KM) / kmPerPx) };
}

/** the seas and oceans the sheet names, from the zoom each appears at */
export const SEAS: { name: string; lon: number; lat: number; z: number; angle?: number }[] = [
  { name: 'Oceano Atlântico', lon: -35, lat: 32, z: 1 },
  { name: 'Oceano Pacífico', lon: -145, lat: 12, z: 1 },
  { name: 'Oceano Pacífico', lon: 165, lat: 25, z: 1 },
  { name: 'Oceano Índico', lon: 78, lat: -22, z: 1 },
  { name: 'Oceano Glacial Ártico', lon: 40, lat: 76, z: 1.6 },
  { name: 'Mar Mediterrâneo', lon: 18, lat: 34.5, z: 2.5 },
  { name: 'Mar do Norte', lon: 3.5, lat: 56, z: 4 },
  { name: 'Mar Báltico', lon: 19, lat: 56.5, z: 4, angle: -35 },
  { name: 'Mar Negro', lon: 34.5, lat: 43.3, z: 4 },
  { name: 'Mar Cáspio', lon: 50.5, lat: 42, z: 4, angle: -70 },
  { name: 'Mar Vermelho', lon: 38.3, lat: 20, z: 4, angle: -58 },
  { name: 'Golfo Pérsico', lon: 51, lat: 27.2, z: 5, angle: -30 },
  { name: 'Mar Arábico', lon: 63, lat: 15, z: 3 },
  { name: 'Golfo de Bengala', lon: 88, lat: 15, z: 3 },
  { name: 'Mar da China', lon: 114, lat: 14, z: 3 },
  { name: 'Mar do Japão', lon: 135, lat: 40.5, z: 4, angle: 40 },
  { name: 'Mar das Caraíbas', lon: -75, lat: 15, z: 3 },
  { name: 'Golfo do México', lon: -90, lat: 25, z: 3 },
  { name: 'Baía de Hudson', lon: -85, lat: 59.5, z: 3 },
  { name: 'Mar Adriático', lon: 15.4, lat: 43, z: 6, angle: -40 },
  { name: 'Mar Egeu', lon: 25, lat: 38.6, z: 6, angle: 75 },
  { name: 'Golfo da Biscaia', lon: -5, lat: 45.5, z: 6 },
  { name: 'Mar Tirreno', lon: 12, lat: 40, z: 7, angle: -60 },
  { name: 'Mar de Mármara', lon: 28, lat: 40.75, z: 14 },
  { name: 'Canal da Mancha', lon: -2.5, lat: 50, z: 8, angle: -12 },
];
