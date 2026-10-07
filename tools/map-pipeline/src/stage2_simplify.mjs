// Stage 2: topology-preserving simplification with mapshaper (Visvalingam, keep shapes).
import mapshaper from 'mapshaper';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pct = process.env.MAP_SIMPLIFY ?? '4%';
await mapshaper.runCommands(
  `-i ${join(root, 'work/stage1.geojson')} -simplify visvalingam ${pct} keep-shapes planar -clean -o ${join(root, 'work/stage2.geojson')} precision=100 force`,
);
console.error('stage2 ok', pct);
