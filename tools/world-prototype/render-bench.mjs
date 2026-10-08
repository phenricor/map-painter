// World-map prototype: SVG render cost in Chromium for a given set of province paths.
// Loads work/<name>.paths.json (from geometry-size.mjs) or the real packages/content/map/geometry.json ("real-europe"),
// draws one <path> per province in a plain page, and measures first paint, a full recolour (the map-mode switch),
// and a pan/zoom transform, each followed by a forced frame. Desktop viewport and a throttled "phone" profile (4× CPU).
// Usage (from the repo root): node tools/world-prototype/render-bench.mjs real-europe europe-uniform asia-tiered world-tiered world-uniform
import { chromium } from '../../apps/web/node_modules/@playwright/test/index.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const load = (name) =>
  name === 'real-europe'
    ? JSON.parse(readFileSync(join(here, '../../packages/content/map/geometry.json'), 'utf8')).paths
    : JSON.parse(readFileSync(join(here, 'work', `${name}.paths.json`), 'utf8')).paths;

const browser = await chromium.launch();
const rows = [];
for (const name of process.argv.slice(2)) {
  const paths = load(name);
  for (const profile of ['desktop', 'phone-4x']) {
    const page = await browser.newPage({ viewport: profile === 'desktop' ? { width: 1440, height: 900 } : { width: 400, height: 860 } });
    if (profile !== 'desktop') {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    }
    await page.setContent('<html><body style="margin:0"><svg id="m" width="100%" height="100%" style="position:fixed;inset:0"><g id="g"></g></svg></body></html>');
    const r = await page.evaluate(async (paths) => {
      const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const g = document.getElementById('g');
      const ids = Object.keys(paths);
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const d of Object.values(paths)) for (const m of d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)) {
        const x = +m[1], y = +m[2];
        if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y;
      }
      document.getElementById('m').setAttribute('viewBox', `${minX} ${minY} ${maxX - minX} ${maxY - minY}`);
      let t = performance.now();
      const ns = 'http://www.w3.org/2000/svg';
      for (const id of ids) {
        const p = document.createElementNS(ns, 'path');
        p.setAttribute('d', paths[id]);
        p.setAttribute('fill', '#c8b88a');
        p.setAttribute('stroke', '#5a4a3a');
        p.setAttribute('stroke-width', '0.6');
        p.setAttribute('vector-effect', 'non-scaling-stroke');
        g.appendChild(p);
      }
      await frame();
      const firstPaint = performance.now() - t;
      const recolor = [];
      for (let k = 0; k < 5; k++) {
        t = performance.now();
        let i = 0;
        for (const p of g.children) p.setAttribute('fill', `hsl(${(i++ * 37 + k * 50) % 360} 40% 60%)`);
        await frame();
        recolor.push(performance.now() - t);
      }
      const pan = [];
      for (let k = 0; k < 10; k++) {
        t = performance.now();
        g.setAttribute('transform', `translate(${k * 13} ${k * 7}) scale(${1 + k * 0.15})`);
        await frame();
        pan.push(performance.now() - t);
      }
      const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
      return { provinces: ids.length, firstPaint: Math.round(firstPaint), recolorMed: Math.round(med(recolor)), panMed: Math.round(med(pan)) };
    }, paths);
    rows.push({ name, profile, ...r });
    await page.close();
  }
}
await browser.close();
console.table(rows);
