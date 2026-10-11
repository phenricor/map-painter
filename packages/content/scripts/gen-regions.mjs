// Spec 0.14.0 geo-1: builds map/province-regions.json — the region (inside a modern country) and the continent of every
// province — from subregions.json, map/provinces.json and map/adjacency.json. Deterministic: same input, same output.
//   node packages/content/scripts/gen-regions.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
const cfg = read('subregions.json');
const provinces = read('map/provinces.json');
const adjacency = read('map/adjacency.json');
// the natives of the lands nobody holds, by the old strategic regions (until 0.13.0), kept per province
const legacy = read('scripts/legacy-regions.json');

const SINGLE_MAX = 8; // a country with up to this many provinces is one region
const AUTO_SIZE = 8; // otherwise, split into groups of about this many
const DIRS = ['Leste', 'Nordeste', 'Norte', 'Noroeste', 'Oeste', 'Sudoeste', 'Sul', 'Sudeste'];

const byId = new Map(provinces.map((p) => [p.id, p]));
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** planar distance on lon/lat, lon scaled by the latitude and wrapped at the date line */
function dist([lo1, la1], [lo2, la2]) {
  const dl = ((((lo1 - lo2 + 540) % 360) + 360) % 360) - 180;
  const dx = dl * Math.cos((((la1 + la2) / 2) * Math.PI) / 180);
  return Math.hypot(dx, la1 - la2);
}

function continentOf(p) {
  const [lon, lat] = p.lonlat;
  for (const r of cfg.continentSplits[p.country] ?? []) {
    if (r.lonMin !== undefined && !(lon >= r.lonMin)) continue;
    if (r.lonMax !== undefined && !(lon <= r.lonMax)) continue;
    if (r.latMin !== undefined && !(lat >= r.latMin)) continue;
    if (r.latMax !== undefined && !(lat <= r.latMax)) continue;
    return r.is;
  }
  for (const [c, list] of Object.entries(cfg.continents)) if (list.includes(p.country)) return c;
  throw new Error(`no continent for ${p.id} (${p.country})`);
}

function legacyNative(p) {
  const [lon, lat] = p.lonlat;
  for (const r of legacy)
    for (const rule of r.rules) {
      if (!rule.countries.includes(p.country)) continue;
      if (rule.latMin !== undefined && !(lat >= rule.latMin)) continue;
      if (rule.latMax !== undefined && !(lat <= rule.latMax)) continue;
      if (rule.lonMin !== undefined && !(lon >= rule.lonMin)) continue;
      if (rule.lonMax !== undefined && !(lon <= rule.lonMax)) continue;
      return r.native;
    }
  return undefined;
}

/** deterministic k-means on lon/lat (farthest-point start from the northernmost province) */
function cluster(ps, k) {
  const sorted = ps.slice().sort((a, b) => b.lonlat[1] - a.lonlat[1] || cmp(a.id, b.id));
  const centers = [sorted[0].lonlat];
  while (centers.length < k) {
    let best = null;
    let bd = -1;
    for (const p of sorted) {
      const d = Math.min(...centers.map((c) => dist(c, p.lonlat)));
      if (d > bd) [best, bd] = [p, d];
    }
    centers.push(best.lonlat);
  }
  let assign = new Map();
  for (let it = 0; it < 30; it++) {
    assign = new Map(sorted.map((p) => [p.id, centers.map((c, i) => [dist(c, p.lonlat), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0][1]]));
    for (let i = 0; i < k; i++) {
      const m = sorted.filter((p) => assign.get(p.id) === i);
      if (m.length) centers[i] = [m.reduce((t, p) => t + p.lonlat[0], 0) / m.length, m.reduce((t, p) => t + p.lonlat[1], 0) / m.length];
    }
  }
  return { assign, centers };
}

const regions = new Map(); // id -> { id, name, country, members: [] }
const regionOf = new Map(); // pid -> region id
const pinned = new Set(); // listed by name in subregions.json: never moved
const byCountry = new Map();
for (const p of provinces) {
  if (!byCountry.has(p.country)) byCountry.set(p.country, []);
  byCountry.get(p.country).push(p);
}
const of = (cc) => {
  const n = cfg.names[cc];
  if (!n) throw new Error(`no name for country ${cc}`);
  return n;
};

for (const cc of [...byCountry.keys()].sort()) {
  const ps = byCountry.get(cc).sort((a, b) => cmp(a.id, b.id));
  const [name, prep] = of(cc);
  const anchors = cfg.anchors[cc];
  if (anchors) {
    for (const a of anchors) regions.set(`${cc.toLowerCase()}_${a.id}`, { id: `${cc.toLowerCase()}_${a.id}`, name: a.name, country: cc, members: [] });
    for (const p of ps) {
      const forced = anchors.find((a) => a.provinces?.includes(p.id));
      if (forced) {
        regionOf.set(p.id, `${cc.toLowerCase()}_${forced.id}`);
        pinned.add(p.id);
        continue;
      }
      let best = null;
      let bd = Infinity;
      for (const a of anchors) for (const pt of a.at) {
        const d = dist(pt, p.lonlat);
        if (d < bd) [best, bd] = [a, d];
      }
      regionOf.set(p.id, `${cc.toLowerCase()}_${best.id}`);
    }
  } else if (ps.length <= SINGLE_MAX) {
    const id = cc.toLowerCase();
    regions.set(id, { id, name, country: cc, members: [] });
    for (const p of ps) regionOf.set(p.id, id);
  } else {
    const k = Math.ceil(ps.length / AUTO_SIZE);
    const { assign, centers } = cluster(ps, k);
    const mid = [ps.reduce((t, p) => t + p.lonlat[0], 0) / ps.length, ps.reduce((t, p) => t + p.lonlat[1], 0) / ps.length];
    const spread = Math.sqrt(ps.reduce((t, p) => t + dist(p.lonlat, mid) ** 2, 0) / ps.length);
    const used = new Set();
    for (let i = 0; i < k; i++) {
      const c = centers[i];
      const dx = c[0] - mid[0];
      const dy = c[1] - mid[1];
      let dir = dist(c, mid) < 0.3 * spread ? 'Centro' : DIRS[(Math.round(Math.atan2(dy, dx * Math.cos((mid[1] * Math.PI) / 180)) / (Math.PI / 4)) + 8) % 8];
      let label = `${dir} ${prep} ${name}`;
      for (let n = 2; used.has(label); n++) label = `${dir} ${prep} ${name} ${n}`;
      used.add(label);
      const slug = dir.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      let id = `${cc.toLowerCase()}_${slug}`;
      for (let n = 2; regions.has(id); n++) id = `${cc.toLowerCase()}_${slug}${n}`;
      regions.set(id, { id, name: label, country: cc, members: [], k: i });
    }
    const idOfK = new Map([...regions.values()].filter((r) => r.country === cc).map((r) => [r.k, r.id]));
    for (const p of ps) regionOf.set(p.id, idOfK.get(assign.get(p.id)));
  }
}

// connectivity: a piece of a region cut off from the rest by land goes to the region of the same country it borders most
for (let pass = 0; pass < 12; pass++) {
  let moved = 0;
  const members = new Map();
  for (const p of provinces) {
    const r = regionOf.get(p.id);
    if (!members.has(r)) members.set(r, []);
    members.get(r).push(p.id);
  }
  for (const [r, list] of [...members.entries()].sort((a, b) => cmp(a[0], b[0]))) {
    const set = new Set(list);
    const seen = new Set();
    const comps = [];
    for (const s of list.slice().sort()) {
      if (seen.has(s)) continue;
      const comp = [];
      const stack = [s];
      seen.add(s);
      while (stack.length) {
        const x = stack.pop();
        comp.push(x);
        for (const n of adjacency[x] ?? []) if (set.has(n) && !seen.has(n)) (seen.add(n), stack.push(n));
      }
      comps.push(comp.sort());
    }
    if (comps.length < 2) continue;
    comps.sort((a, b) => b.length - a.length || cmp(a[0], b[0]));
    for (const comp of comps.slice(1)) {
      const cc = byId.get(comp[0]).country;
      const votes = new Map();
      for (const x of comp)
        for (const n of adjacency[x] ?? []) {
          const q = byId.get(n);
          if (!q || q.country !== cc || set.has(n)) continue;
          votes.set(regionOf.get(n), (votes.get(regionOf.get(n)) ?? 0) + 1);
        }
      const best = [...votes.entries()].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]))[0];
      if (!best || comp.some((x) => pinned.has(x))) continue; // an island, or placed by hand: it stays
      for (const x of comp) regionOf.set(x, best[0]);
      moved += comp.length;
    }
  }
  if (!moved) break;
}

const out = { regions: [], provinces: {} };
for (const p of provinces) regions.get(regionOf.get(p.id)).members.push(p);
for (const r of [...regions.values()].sort((a, b) => cmp(a.id, b.id))) {
  if (!r.members.length) {
    console.warn(`empty region ${r.id} (${r.name})`);
    continue;
  }
  const count = new Map();
  for (const p of r.members) count.set(continentOf(p), (count.get(continentOf(p)) ?? 0) + 1);
  const continent = [...count.entries()].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]))[0][0];
  out.regions.push({ id: r.id, name: r.name, country: r.country, continent });
}
// a province is on its region's continent (one scope, one answer)
const contOf = new Map(out.regions.map((r) => [r.id, r.continent]));
for (const p of provinces.slice().sort((a, b) => cmp(a.id, b.id))) {
  const native = legacyNative(p);
  const r = regionOf.get(p.id);
  out.provinces[p.id] = native ? [r, contOf.get(r), native] : [r, contOf.get(r)];
}
writeFileSync(join(root, 'map/province-regions.json'), JSON.stringify(out) + '\n');

const sizes = out.regions.map((r) => Object.values(out.provinces).filter((x) => x[0] === r.id).length);
console.log(`${out.regions.length} regions, ${provinces.length} provinces; largest ${Math.max(...sizes)}, single-province ${sizes.filter((n) => n === 1).length}`);
if (process.argv.includes('--list'))
  for (const r of out.regions) {
    const names = Object.entries(out.provinces).filter(([, x]) => x[0] === r.id).map(([pid]) => byId.get(pid).name);
    console.log(`${r.id} · ${r.name} · ${r.continent} · ${names.length}: ${names.join(', ')}`);
  }
