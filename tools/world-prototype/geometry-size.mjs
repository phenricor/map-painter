// World-map prototype: how heavy would the map geometry be for the web client?
// Simplifies work/<scenario>.geojson like tools/map-pipeline/src/stage2_simplify.mjs (Visvalingam, keep-shapes, planar) and
// (km, one decimal), then reports bytes and vertex counts.
// Usage (from the repo root): node tools/world-prototype/geometry-size.mjs europe-uniform asia-tiered world-tiered world-uniform
import mapshaper from '../map-pipeline/node_modules/mapshaper/mapshaper.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const work = join(dirname(fileURLToPath(import.meta.url)), 'work');
// A percentage is relative to each file's own detail, so it is not comparable across scenarios: use a fixed
// interval in metres (MAP_INTERVAL), calibrated so europe-uniform matches the real map's vertex count (1800 m → 62.6k vs 62.8k).
const interval = process.env.MAP_INTERVAL ?? '1800';
const rows = [];
for (const name of process.argv.slice(2)) {
  const src = join(work, `${name}.geojson`);
  const dst = join(work, `${name}.simplified.geojson`);
  // applyCommands in memory (runCommands with -clean and -o left the geometry unsimplified here)
  const out = await mapshaper.applyCommands(`-i in.json -simplify visvalingam interval=${interval} keep-shapes planar -o out.json precision=100`, {
    'in.json': readFileSync(src, 'utf8'),
  });
  writeFileSync(dst, out['out.json']);
  const fc = JSON.parse(readFileSync(dst, 'utf8'));
  let vertices = 0;
  const paths = {};
  for (const f of fc.features) {
    const g = f.geometry;
    if (!g) continue;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    let d = '';
    for (const poly of polys) for (const ring of poly) {
      vertices += ring.length;
      d += 'M' + ring.map(([x, y]) => `${+(x / 1000).toFixed(1)} ${+(-y / 1000).toFixed(1)}`).join('L') + 'Z';
    }
    paths[`P${f.properties.pid}`] = d;
  }
  const json = JSON.stringify({ paths });
  writeFileSync(join(work, `${name}.paths.json`), json);
  rows.push({ name, provinces: fc.features.length, vertices, pathsKB: Math.round(json.length / 1024), gzKB: Math.round(gzipSync(json).length / 1024) });
}
console.table(rows);
