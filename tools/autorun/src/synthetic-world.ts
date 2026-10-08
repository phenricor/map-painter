// Synthetic world for engine load tests (docs/11 § 4.1): injects ~1 600 provinces and ~190 states outside the Europe
// box into the cached content bundle, one bland state per modern country. Not game content: it measures load only.
// Call before the first createInitialState in the process (the content bundle and nation caches are process-wide).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent } from '@mp/content';

type Row = [number, string, 'd' | 'f' | 's', number, number[], number, number, number, number, number];

let injected = false;

export function injectSyntheticWorld(): { provinces: number; states: number } {
  const c = loadContent();
  const here = dirname(fileURLToPath(import.meta.url));
  const rows = (JSON.parse(readFileSync(join(here, '..', 'fixtures', 'synthetic-world.json'), 'utf8')) as { rows: Row[] }).rows;
  if (injected) return { provinces: rows.length, states: new Set(rows.map((r) => r[1])).size };
  injected = true;
  const keep = new Set(rows.map((r) => r[0]));
  const pidToId = (pid: number) => `PROV_W${pid}`;
  const countries = [...new Set(rows.map((r) => r[1]))].sort();
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const stateOf = new Map(countries.map((cc, i) => [cc, 'Z' + letters[Math.floor(i / 26)] + letters[i % 26]]));
  const countryOf = new Map(rows.map((r) => [r[0], r[1]]));

  for (const cc of countries) c.cultures.push({ id: `w_${cc.toLowerCase()}`, name: `Cultura ${cc}`, group: `w_${cc.toLowerCase()}`, color: '#888888' } as never);

  // sea zones: a 15° × 12° grid over coastal provinces (about the size of the European zones), each linked to its
  // eight neighbours; the cells next to Europe link to the Atlantic and to the Gulf
  const cellOf = (lon: number, lat: number) => [Math.floor((lon + 180) / 15), Math.floor((lat + 90) / 12)] as const;
  const zoneId = (cx: number, cy: number) => `SEA_W_${cx}_${cy}`;
  const cells = new Set<string>();
  for (const r of rows) if (r[5] > 20) {
    const [cx, cy] = cellOf(r[6], r[7]);
    cells.add(zoneId(cx, cy));
  }
  for (const z of [...cells].sort()) c.seaZones[z] = { name: `Mar ${z.slice(6)}`, provinces: [], neighbors: [] };
  const link = (x: string, y: string) => {
    if (!c.seaZones[x] || !c.seaZones[y] || x === y || c.seaZones[x].neighbors.includes(y)) return;
    c.seaZones[x].neighbors.push(y);
    c.seaZones[y].neighbors.push(x);
  };
  for (const z of [...cells].sort()) {
    const [cx, cy] = z.slice(6).split('_').map(Number);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) link(z, zoneId((cx + dx + 24) % 24, cy + dy));
    const lon = cx * 15 - 180;
    const lat = cy * 12 - 90;
    if (lon >= -45 && lon <= -15 && lat >= 12 && lat <= 60) link(z, 'SEA_ATLANTIC');
    if (lon >= 45 && lon <= 60 && lat >= 12 && lat <= 30) link(z, 'SEA_GULF');
  }
  const zoneFor = (lon: number, lat: number): string => zoneId(...cellOf(lon, lat));

  const density = { d: 0.06, f: 0.015, s: 0.002 };
  const dev = { d: 6, f: 3, s: 1 };
  const capitals = new Set<number>();
  const taken = new Set<string>();
  const big = [...rows].sort((a, b) => b[3] - a[3] || a[0] - b[0]);
  for (const r of big.filter((r) => r[2] !== 's').concat(big)) if (!taken.has(r[1])) {
    taken.add(r[1]);
    capitals.add(r[0]);
  }
  const provCount = new Map<string, number>();
  for (const [pid, cc, tier, area, nbrs, coast, lon, lat, cx, cy] of rows) {
    provCount.set(cc, (provCount.get(cc) ?? 0) + 1);
    const owner = stateOf.get(cc)!;
    const coastal = coast > 20;
    const culture = `w_${cc.toLowerCase()}`;
    const religion = lon < -30 ? 'catholic' : lon < 60 && lat > 0 ? 'sunni' : 'other';
    const id = pidToId(pid);
    const zone = coastal ? zoneFor(lon, lat) : undefined;
    if (zone) c.seaZones[zone].provinces.push(id);
    c.provinces.push({
      id, name: `${cc} ${pid}`, modernName: `${cc} ${pid}`, owner, culture, cultures: { [culture]: 1 }, religion, religions: { [religion]: 1 },
      population: Math.max(5, Math.round(area * density[tier])), development: dev[tier], terrain: coastal ? 'coast' : 'plains', port: coastal,
      seaZone: zone, area, centroid: [cx, cy], ...(capitals.has(pid) ? { capitalOf: owner } : {}),
    });
    c.adjacency[id] = nbrs.filter((n) => keep.has(n)).map(pidToId);
  }
  // real content is generated in id order; keep the bundle sorted so sortedIds stays on its fast path
  c.provinces.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const cc of countries) {
    const id = stateOf.get(cc)!;
    const n = provCount.get(cc)!;
    const tier = n >= 60 ? 'secondary' : 'minor';
    const targets = new Set<string>();
    for (const r of rows) if (r[1] === cc) for (const nb of r[4]) if (keep.has(nb) && countryOf.get(nb) !== cc) targets.add(pidToId(nb));
    c.states.push({
      id, name: `Estado ${cc}`, adjective: cc.toLowerCase(), color: '#999999', tier, government: 'absolute_monarchy', rulingIdeology: 'conservative',
      primaryCulture: `w_${cc.toLowerCase()}`, acceptedCultures: [], stateReligion: 'other', tolerance: 40, ruler: `CHAR_${id}_RULER`, taxLevel: 'medium',
      tariffLevel: 'medium', stability: 20, legitimacy: 60, prestige: tier === 'secondary' ? 30 : 5, army: { size: Math.min(400, 10 + n * 4), quality: 35 },
      navy: { ships: Math.min(30, Math.round(n / 4)), quality: 25, steam: false }, literacy: 0.08, industry: 0,
      tech: { industry: 0.2, military: 0.3, naval: 0.2, admin: 0.3 }, reforms: {}, flags: {}, movements: [], colonies: [], debtMonths: 0, playable: true,
    } as never);
    c.ambitions.push({
      id: `${id}.synthetic.regional_power`, state: id, historical: true, weight: 1, title: 'Potência regional', text: '', themes: ['expansion'],
      milestones: [
        { id: 'order', title: 'Ordem', description: '', condition: ['stability', id, 30], requires: [], hint: '' },
        { id: 'peace', title: 'Paz', description: '', condition: ['atPeace', id], requires: ['order'], hint: '' },
      ],
      strategy: { expand: 0.5, industrialize: 0.3, reform: 0.2, align: [], contain: [], riskTolerance: 0.4 },
      redLines: [], antagonists: [], targets: [...targets].sort().slice(0, 6),
    } as never);
  }
  return { provinces: rows.length, states: countries.length };
}
