// World-map prototype: how much heavier is a turn if the map grows beyond Europe?
//
// Throwaway measurement tool (see README.md). Injects the provinces produced by provinces.py (only those
// outside the Europe box, which the real map already covers) into the cached content bundle as synthetic
// provinces and states, then runs the same headless loop as tools/autorun (observer mode, LLM off).
//
// Usage (from the repo root):
//   tools/autorun/node_modules/.bin/tsx tools/world-prototype/bench.ts <scenario> [years] [seed]
//   scenario: baseline | asia-tiered | world-tiered | world-uniform   (a work/<scenario>.geojson file)
//
// Synthetic content is deliberately bland: one state per modern country, generic culture and ambition,
// population and development by density tier. It measures load, not gameplay.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent } from '../../packages/content/src/index.ts';
import { createInitialState, stepInPlace, hashState } from '../../packages/engine/src/index.ts';

const here = dirname(fileURLToPath(import.meta.url));
const scenario = process.argv[2] ?? 'baseline';
const years = Number(process.argv[3] ?? 20);
const seed = process.argv[4] ?? 'world-bench-1';

interface Feature {
  properties: {
    pid: number; country: string; tier: 'dense' | 'default' | 'sparse'; area_km2: number;
    neighbors: number[]; coast_km: number; lon: number; lat: number; inEurope: boolean; cx: number; cy: number;
  };
}

const c = loadContent();
const extra = { provinces: 0, states: 0, coastal: 0, landEdges: 0 };

if (scenario !== 'baseline') {
  const fc = JSON.parse(readFileSync(join(here, 'work', `${scenario}.geojson`), 'utf8')) as { features: Feature[] };
  const feats = fc.features.map((f) => f.properties).filter((p) => !p.inEurope);
  const keep = new Set(feats.map((p) => p.pid));
  const pidToId = (pid: number) => `PROV_W${pid}`;

  // --- states: one per modern country ---
  const countries = [...new Set(feats.map((p) => p.country))].sort();
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const stateOf = new Map(countries.map((cc, i) => [cc, 'Z' + letters[Math.floor(i / 26)] + letters[i % 26]]));
  const provCount = new Map<string, number>();
  for (const p of feats) provCount.set(p.country, (provCount.get(p.country) ?? 0) + 1);

  for (const cc of countries) {
    c.cultures.push({ id: `w_${cc.toLowerCase()}`, name: `Cultura ${cc}`, group: `w_${cc.toLowerCase()}`, color: '#888888' } as never);
  }

  // --- sea zones for the rest of the world, linked to the existing Atlantic and Gulf ---
  const zoneNames: Record<string, string> = {
    SEA_W_ARCTIC: 'Ártico', SEA_W_NATL: 'Atlântico Norte ocidental', SEA_W_CARIB: 'Caribe', SEA_W_SATL: 'Atlântico Sul',
    SEA_W_WAFR: 'Golfo da Guiné', SEA_W_EAFR: 'Costa Suaíli', SEA_W_RED: 'Mar Vermelho', SEA_W_INDIAN: 'Índico',
    SEA_W_SCS: 'Mar da China Meridional', SEA_W_JAPAN: 'Mar da China Oriental', SEA_W_NPAC: 'Pacífico Norte',
    SEA_W_SPAC: 'Pacífico Sul', SEA_W_AUS: 'Mares australianos',
  };
  const links: [string, string][] = [
    ['SEA_ATLANTIC', 'SEA_W_NATL'], ['SEA_ATLANTIC', 'SEA_W_WAFR'], ['SEA_ATLANTIC', 'SEA_W_ARCTIC'], ['SEA_GULF', 'SEA_W_INDIAN'],
    ['SEA_W_NATL', 'SEA_W_CARIB'], ['SEA_W_NATL', 'SEA_W_SATL'], ['SEA_W_NATL', 'SEA_W_ARCTIC'], ['SEA_W_CARIB', 'SEA_W_SATL'],
    ['SEA_W_SATL', 'SEA_W_WAFR'], ['SEA_W_SATL', 'SEA_W_SPAC'], ['SEA_W_SATL', 'SEA_W_EAFR'], ['SEA_W_EAFR', 'SEA_W_RED'],
    ['SEA_W_EAFR', 'SEA_W_INDIAN'], ['SEA_W_INDIAN', 'SEA_W_SCS'], ['SEA_W_INDIAN', 'SEA_W_AUS'], ['SEA_W_SCS', 'SEA_W_JAPAN'],
    ['SEA_W_SCS', 'SEA_W_AUS'], ['SEA_W_SCS', 'SEA_W_SPAC'], ['SEA_W_JAPAN', 'SEA_W_NPAC'], ['SEA_W_NPAC', 'SEA_W_SPAC'],
    ['SEA_W_NPAC', 'SEA_W_ARCTIC'], ['SEA_W_SPAC', 'SEA_W_AUS'],
  ];
  for (const [id, name] of Object.entries(zoneNames)) c.seaZones[id] = { name, provinces: [], neighbors: [] };
  for (const [a, b] of links) {
    c.seaZones[a].neighbors.push(b);
    c.seaZones[b].neighbors.push(a);
  }
  const zoneFor = (lon: number, lat: number): string => {
    if (lat > 66) return 'SEA_W_ARCTIC';
    if (lon < -30) {
      if (lon < -100 || (lat < 8 && lon < -76)) return lat >= 15 ? 'SEA_W_NPAC' : 'SEA_W_SPAC';
      if (lat >= 25) return 'SEA_W_NATL';
      return lat >= 8 ? 'SEA_W_CARIB' : 'SEA_W_SATL';
    }
    if (lon < 20) return lat >= 0 ? 'SEA_W_WAFR' : 'SEA_W_SATL';
    if (lon < 60) return lat >= 12 && lon >= 32 ? 'SEA_W_RED' : 'SEA_W_EAFR';
    if (lon < 100) return 'SEA_W_INDIAN';
    if (lat < -10) return 'SEA_W_AUS';
    if (lon < 125 && lat < 25) return 'SEA_W_SCS';
    if (lon < 150 && lat >= 20) return 'SEA_W_JAPAN';
    return lat >= 15 ? 'SEA_W_NPAC' : 'SEA_W_SPAC';
  };

  // --- provinces ---
  const density = { dense: 0.06, default: 0.015, sparse: 0.002 }; // thousand people per km²
  const dev = { dense: 6, default: 3, sparse: 1 };
  const capitalTaken = new Set<string>();
  const byBigFirst = [...feats].sort((a, b) => b.area_km2 - a.area_km2 || a.pid - b.pid);
  const capitals = new Set<number>();
  for (const p of byBigFirst.filter((p) => p.tier !== 'sparse').concat(byBigFirst)) {
    if (!capitalTaken.has(p.country)) { capitalTaken.add(p.country); capitals.add(p.pid); }
  }
  for (const p of feats) {
    const owner = stateOf.get(p.country)!;
    const coastal = p.coast_km > 20;
    const culture = `w_${p.country.toLowerCase()}`;
    const religion = p.lon < -30 ? 'catholic' : p.lon < 60 && p.lat > 0 ? 'sunni' : 'other';
    const id = pidToId(p.pid);
    const zone = coastal ? zoneFor(p.lon, p.lat) : undefined;
    if (zone) { c.seaZones[zone].provinces.push(id); extra.coastal++; }
    c.provinces.push({
      id, name: `${p.country} ${p.pid}`, modernName: `${p.country} ${p.pid}`, owner, culture, cultures: { [culture]: 1 },
      religion, religions: { [religion]: 1 }, population: Math.max(5, Math.round(p.area_km2 * density[p.tier])),
      development: dev[p.tier], terrain: coastal ? 'coast' : 'plains', port: coastal, seaZone: zone,
      area: p.area_km2, centroid: [p.cx, p.cy], ...(capitals.has(p.pid) ? { capitalOf: owner } : {}),
    });
    c.adjacency[id] = p.neighbors.filter((n) => keep.has(n)).map(pidToId);
    extra.landEdges += c.adjacency[id].length;
  }
  extra.landEdges /= 2;
  extra.provinces = feats.length;

  for (const cc of countries) {
    const id = stateOf.get(cc)!;
    const n = provCount.get(cc)!;
    const tier = n >= 60 ? 'secondary' : 'minor';
    const neighbours = new Set<string>();
    for (const p of feats) if (p.country === cc) for (const nb of p.neighbors) {
      const q = fc.features[nb]?.properties;
      if (q && keep.has(nb) && q.country !== cc) neighbours.add(pidToId(nb));
    }
    c.states.push({
      id, name: `Estado ${cc}`, adjective: cc.toLowerCase(), color: '#999999', tier, government: 'absolute_monarchy',
      rulingIdeology: 'conservative', primaryCulture: `w_${cc.toLowerCase()}`, acceptedCultures: [], stateReligion: 'other',
      tolerance: 40, ruler: `CHAR_${id}_RULER`, taxLevel: 'medium', tariffLevel: 'medium', stability: 20, legitimacy: 60,
      prestige: tier === 'secondary' ? 30 : 5, army: { size: Math.min(400, 10 + n * 4), quality: 35 },
      navy: { ships: Math.min(30, Math.round(n / 4)), quality: 25, steam: false }, literacy: 0.08, industry: 0,
      tech: { industry: 0.2, military: 0.3, naval: 0.2, admin: 0.3 }, reforms: {}, flags: {}, movements: [], colonies: [],
      debtMonths: 0, playable: true,
    } as never);
    c.ambitions.push({
      id: `${id}.synthetic.regional_power`, state: id, historical: true, weight: 1, title: 'Potência regional', text: '',
      themes: ['expansion'],
      milestones: [
        { id: 'order', title: 'Ordem', description: '', condition: ['stability', id, 30], requires: [], hint: '' },
        { id: 'peace', title: 'Paz', description: '', condition: ['atPeace', id], requires: ['order'], hint: '' },
      ],
      strategy: { expand: 0.5, industrialize: 0.3, reform: 0.2, align: [], contain: [], riskTolerance: 0.4 },
      redLines: [], antagonists: [], targets: [...neighbours].sort().slice(0, 6),
    } as never);
  }
  extra.states = countries.length;
}

// --- run ---
const t0 = performance.now();
const s = createInitialState({ seed, playerState: 'LUX', observer: true,
  settings: { models: { director: 'off', audience: 'off', chronicle: 'off', routine: 'off' } } as never });
const createMs = performance.now() - t0;

const turns: number[] = [];
const yearMs: number[] = [];
let yearAcc = 0;
const until = 1840 + years;
while (s.meta.date.year < until) {
  const a = performance.now();
  stepInPlace(s, []);
  const dt = performance.now() - a;
  turns.push(dt);
  yearAcc += dt;
  if (s.meta.date.month === 1) { yearMs.push(yearAcc); yearAcc = 0; }
}
const sorted = [...turns].sort((x, y) => x - y);
const json = JSON.stringify(s);
const h0 = performance.now();
hashState(s);
const hashMs = performance.now() - h0;
const live = Object.values(s.states).filter((x) => !(x as { dead?: boolean }).dead).length;

const result = {
  scenario, years, seed,
  provinces: Object.keys(s.provinces).length, statesAtStart: c.states.length, liveStatesAtEnd: live,
  added: extra,
  createMs: Math.round(createMs),
  msPerTurn: { avg: +(turns.reduce((x, y) => x + y, 0) / turns.length).toFixed(1), p50: +sorted[Math.floor(sorted.length / 2)].toFixed(1),
    p95: +sorted[Math.floor(sorted.length * 0.95)].toFixed(1), max: +sorted[sorted.length - 1].toFixed(1) },
  msPerYearMax: Math.round(Math.max(...yearMs)),
  saveKB: Math.round(json.length / 1024), saveGzKB: Math.round(gzipSync(json).length / 1024), hashMs: Math.round(hashMs),
  wars: Object.keys(s.wars).length,
};
console.log(JSON.stringify(result));
