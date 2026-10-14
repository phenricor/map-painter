// Generates map/coastal.json: the provinces whose outline is open to the sea (spec 0.18.0 tea-2, mar-5). A province's
// perimeter minus the borders it shares with other provinces is its coastline; `port` alone also marks river and lake
// ports (Munich, Zurich), which no fleet can land on or blockade.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'map');
const g = JSON.parse(readFileSync(join(root, 'geometry.json'), 'utf8'));
const provinces = JSON.parse(readFileSync(join(root, 'provinces.json'), 'utf8'));
const MIN_SHARE = 0.15;

function length(d) {
  let L = 0;
  let prev = null;
  let start = null;
  for (const m of d.matchAll(/([MLZ])\s*(-?[\d.]+)?[ ,]?(-?[\d.]+)?/g)) {
    if (m[1] === 'Z') {
      if (prev && start) L += Math.hypot(prev[0] - start[0], prev[1] - start[1]);
      prev = start;
      continue;
    }
    const pt = [Number(m[2]), Number(m[3])];
    if (m[1] === 'M') start = prev = pt;
    else {
      L += Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
      prev = pt;
    }
  }
  return L;
}
const shared = new Map();
for (const [a, b, d] of g.edges) {
  const l = length(d);
  shared.set(a, (shared.get(a) ?? 0) + l);
  shared.set(b, (shared.get(b) ?? 0) + l);
}
const out = [];
for (const p of provinces) {
  if (!p.port) continue;
  const per = length(g.paths[p.id] ?? '');
  if (per > 0 && (per - (shared.get(p.id) ?? 0)) / per >= MIN_SHARE) out.push(p.id);
}
out.sort();
writeFileSync(join(root, 'coastal.json'), JSON.stringify(out) + '\n');
console.log(`coastal: ${out.length} of ${provinces.filter((p) => p.port).length} ports`);
