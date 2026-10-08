// World-map prototype: PNG preview of a scenario's provinces, coloured by modern country (stand-in owner),
// with provinces outside the Europe box outlined in a darker stroke. Needs geometry-size.mjs to have run first.
// Usage (from the repo root): node tools/world-prototype/preview.mjs world-tiered   → work/world-tiered.png
import { chromium } from '../../apps/web/node_modules/@playwright/test/index.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const work = join(dirname(fileURLToPath(import.meta.url)), 'work');
const name = process.argv[2] ?? 'world-tiered';
const { paths } = JSON.parse(readFileSync(join(work, `${name}.paths.json`), 'utf8'));
const props = Object.fromEntries(
  JSON.parse(readFileSync(join(work, `${name}.geojson`), 'utf8')).features.map((f) => [`P${f.properties.pid}`, f.properties]),
);
const hue = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
for (const d of Object.values(paths)) for (const m of d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)) {
  minX = Math.min(minX, +m[1]); maxX = Math.max(maxX, +m[1]); minY = Math.min(minY, +m[2]); maxY = Math.max(maxY, +m[2]);
}
const body = Object.entries(paths)
  .map(([id, d]) => {
    const p = props[id];
    const fill = `hsl(${hue(p.country)} ${p.tier === 'sparse' ? 25 : 45}% ${p.tier === 'dense' ? 62 : 72}%)`;
    return `<path d="${d}" fill="${fill}" stroke="${p.inEurope ? '#8a7a6a' : '#3a3028'}" stroke-width="0.5" vector-effect="non-scaling-stroke"/>`;
  })
  .join('');
const W = 2400, H = Math.round((W * (maxY - minY)) / (maxX - minX));
const html = `<html><body style="margin:0;background:#dfe7ea"><svg width="${W}" height="${H}" viewBox="${minX} ${minY} ${maxX - minX} ${maxY - minY}">${body}</svg></body></html>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.setContent(html);
await page.screenshot({ path: join(work, `${name}.png`) });
await browser.close();
console.log(join(work, `${name}.png`));
