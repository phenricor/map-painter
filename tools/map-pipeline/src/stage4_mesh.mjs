// Stage 4: triangulated mesh for the WebGL map (docs/11 § 10.2), derived from packages/content/map/geometry.json.
// Output: packages/content/map/mesh.bin (little-endian)
//   0  'MPM1' magic
//   4  uint32 provinces (P), vertices (V), indices (I)
//  16  Float32[V*2] positions (viewBox km)
//      Uint16[V] province index (sorted province ids) + padding to 4 bytes
//      Uint32[I] triangle indices, grouped by province
//      Uint32[P*2] first index and index count of each province
// Rings in a path are an exterior followed by its holes; a ring with the opposite winding of the last exterior is a hole.
import earcut from 'earcut';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const mapDir = process.argv[2] ?? join(root, 'packages', 'content', 'map');
const geo = JSON.parse(readFileSync(join(mapDir, 'geometry.json'), 'utf8'));
const ids = Object.keys(geo.paths).sort();
if (ids.length > 65535) throw new Error('too many provinces for Uint16 indices');

export function parseRings(d) {
  const rings = [];
  for (const part of d.split('Z')) {
    const nums = part.match(/-?\d+(?:\.\d+)?/g);
    if (!nums || nums.length < 6) continue;
    const ring = [];
    for (let i = 0; i + 1 < nums.length; i += 2) ring.push(+nums[i], +nums[i + 1]);
    rings.push(ring);
  }
  return rings;
}

function signedArea(r) {
  let a = 0;
  for (let i = 0, n = r.length / 2; i < n; i++) {
    const j = (i + 1) % n;
    a += r[2 * i] * r[2 * j + 1] - r[2 * j] * r[2 * i + 1];
  }
  return a / 2;
}

const pos = [];
const prov = [];
const idx = [];
const ranges = [];
let failed = 0;
ids.forEach((id, p) => {
  const first = idx.length;
  const rings = parseRings(geo.paths[id]);
  // group: exterior + following opposite-winding rings
  const polys = [];
  let sign = 0;
  for (const r of rings) {
    const a = signedArea(r);
    if (!polys.length || Math.sign(a) === sign || sign === 0) {
      polys.push([r]);
      sign = Math.sign(a);
    } else polys[polys.length - 1].push(r);
  }
  for (const poly of polys) {
    const flat = [];
    const holes = [];
    for (const [k, r] of poly.entries()) {
      if (k > 0) holes.push(flat.length / 2);
      flat.push(...r);
    }
    const tris = earcut(flat, holes, 2);
    if (!tris.length) failed++;
    const base = pos.length / 2;
    for (let i = 0; i < flat.length; i += 2) {
      pos.push(flat[i], flat[i + 1]);
      prov.push(p);
    }
    for (const t of tris) idx.push(base + t);
  }
  ranges.push(first, idx.length - first);
});

const V = pos.length / 2;
const I = idx.length;
const P = ids.length;
const provBytes = Math.ceil((V * 2) / 4) * 4;
const size = 16 + V * 8 + provBytes + I * 4 + P * 8;
const buf = Buffer.alloc(size);
buf.write('MPM1', 0, 'ascii');
buf.writeUInt32LE(P, 4);
buf.writeUInt32LE(V, 8);
buf.writeUInt32LE(I, 12);
let o = 16;
for (const v of pos) (buf.writeFloatLE(v, o), (o += 4));
for (const v of prov) (buf.writeUInt16LE(v, o), (o += 2));
o = 16 + V * 8 + provBytes;
for (const v of idx) (buf.writeUInt32LE(v, o), (o += 4));
for (const v of ranges) (buf.writeUInt32LE(v, o), (o += 4));
writeFileSync(join(mapDir, 'mesh.bin'), buf);
console.error(`stage4 mesh: ${P} provinces, ${V} vertices, ${I / 3} triangles, ${(size / 1024).toFixed(0)} KB${failed ? `, ${failed} rings failed` : ''}`);
