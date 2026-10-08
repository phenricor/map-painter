// Stage 2: topology-preserving simplification with mapshaper (Visvalingam, keep shapes). A fixed interval in metres
// (Equal Earth) keeps the detail even across the world; 1 800 m matched the old Europe-only map (docs/11 § 3), the
// world uses a little more so the whole map stays light on phones. -clean runs first: it closes the gaps between
// countries' borders (without it France and Prussia did not touch); after -simplify it would undo the simplification.
import mapshaper from 'mapshaper';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const interval = process.env.MAP_INTERVAL ?? '2500';
const out = await mapshaper.applyCommands(`-i in.json -clean -simplify visvalingam interval=${interval} keep-shapes planar -o out.json precision=100`, {
  'in.json': readFileSync(join(root, 'work/stage1.geojson'), 'utf8'),
});
writeFileSync(join(root, 'work/stage2.geojson'), out['out.json']);
console.error('stage2 ok', `interval=${interval}`);
