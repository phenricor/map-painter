// Downloads real (public-domain) portraits of historical characters from Wikimedia Commons, slowly (spec 0.8.0 ret-2).
// The Commons API is rate-limited from the build server: we hit the upload thumbnails directly, by the md5 path of each
// candidate file name in portraits/real/sources.json, with long pauses. Writes real/<id>.jpg and real/credits.json.
// Usage: node packages/content/scripts/fetch-portraits.mjs [pauseSeconds=30]
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'portraits', 'real');
const pause = Number(process.argv[2] ?? 30) * 1000;
const UA = 'map-painter-portrait-fetch/0.1 (https://github.com/phenricor/map-painter)';
const sources = JSON.parse(readFileSync(join(dir, 'sources.json'), 'utf8'));
const creditsPath = join(dir, 'credits.json');
const credits = existsSync(creditsPath) ? JSON.parse(readFileSync(creditsPath, 'utf8')) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

for (const [id, names] of Object.entries(sources)) {
  if (id.startsWith('_') || existsSync(join(dir, `${id}.jpg`))) continue;
  for (const name of names) {
    const h = createHash('md5').update(name).digest('hex');
    const q = encodeURIComponent(name);
    const url = `https://upload.wikimedia.org/wikipedia/commons/thumb/${h[0]}/${h.slice(0, 2)}/${q}/250px-${q}`;
    let res;
    try {
      res = await fetch(url, { headers: { 'User-Agent': UA } });
    } catch (e) {
      console.log(id, name, 'error', String(e).slice(0, 80));
      await sleep(pause);
      continue;
    }
    console.log(id, name, res.status);
    if (res.ok && (res.headers.get('content-type') ?? '').startsWith('image/')) {
      writeFileSync(join(dir, `${id}.jpg`), Buffer.from(await res.arrayBuffer()));
      credits[id] = { file: name, source: `https://commons.wikimedia.org/wiki/File:${q}`, license: 'Domínio público (Wikimedia Commons)' };
      writeFileSync(creditsPath, JSON.stringify(credits, null, 1) + '\n');
      await sleep(pause);
      break;
    }
    await sleep(res.status === 429 ? pause * 4 : pause);
  }
}
console.log('done');
