// Downloads public-domain engravings by theme from Wikimedia Commons, slowly (spec 0.16.0 cen-3). The Commons API is
// rate-limited from the build server, so each candidate file name in engravings/sources.json is fetched directly
// (Special:FilePath at 640 px) with long pauses. Writes engravings/<theme>-<n>.jpg and engravings/credits.json.
// Usage: node packages/content/scripts/fetch-engravings.mjs [pauseSeconds=30]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'engravings');
const pause = Number(process.argv[2] ?? 30) * 1000;
const UA = 'map-painter-engraving-fetch/0.1 (https://github.com/phenricor/map-painter)';
const sources = JSON.parse(readFileSync(join(dir, 'sources.json'), 'utf8'));
const creditsPath = join(dir, 'credits.json');
const credits = existsSync(creditsPath) ? JSON.parse(readFileSync(creditsPath, 'utf8')) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const have = new Set(Object.values(credits).map((c) => c.file));

for (const [theme, names] of Object.entries(sources)) {
  if (theme.startsWith('_')) continue;
  for (const name of names) {
    if (have.has(name)) continue;
    let n = 1;
    while (existsSync(join(dir, `${theme}-${n}.jpg`))) n++;
    const q = encodeURIComponent(name);
    let res;
    try {
      res = await fetch(`https://commons.wikimedia.org/wiki/Special:FilePath/${q}?width=640`, { headers: { 'User-Agent': UA }, redirect: 'follow' });
    } catch (e) {
      console.log(theme, name, 'error', String(e).slice(0, 80));
      await sleep(pause);
      continue;
    }
    console.log(theme, name, res.status);
    if (res.ok && (res.headers.get('content-type') ?? '').startsWith('image/')) {
      const id = `${theme}-${n}`;
      writeFileSync(join(dir, `${id}.jpg`), Buffer.from(await res.arrayBuffer()));
      credits[id] = { theme, file: name, source: `https://commons.wikimedia.org/wiki/File:${q}`, title: name.replace(/_/g, ' ').replace(/\.\w+$/, ''), license: 'Domínio público (Wikimedia Commons)' };
      writeFileSync(creditsPath, JSON.stringify(credits, null, 2) + '\n');
      have.add(name);
    }
    await sleep(res.status === 429 ? pause * 4 : pause);
  }
}
console.log('done');
