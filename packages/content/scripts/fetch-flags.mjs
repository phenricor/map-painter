// Fetches the real flags listed in flags/sources.json from Wikimedia Commons (docs/03 § 3.8):
// - reads each file page (wikitext) for its license and author, following redirects;
// - downloads the SVG, optimizes it (svgo) into flags/svg/<key>.svg;
// - renders a light PNG for lists and the map (flags/png/<key>.png, 64 px tall);
// - writes flags/CREDITS.md and flags/credits.json. Files under a license we cannot ship are skipped and reported.
// Usage: node scripts/fetch-flags.mjs [KEY ...]   (no keys: every missing file)
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { optimize } from 'svgo';
import { Resvg } from '@resvg/resvg-js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'flags');
const UA = 'map-painter-flag-fetch/0.1 (https://github.com/phenricor/map-painter)';
const sources = JSON.parse(readFileSync(join(ROOT, 'sources.json'), 'utf8'));
const creditsPath = join(ROOT, 'credits.json');
const credits = existsSync(creditsPath) ? JSON.parse(readFileSync(creditsPath, 'utf8')) : {};
for (const d of ['svg', 'png']) mkdirSync(join(ROOT, d), { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function get(url, binary = false) {
  // Wikimedia answers 429 when the shared egress is busy: back off and retry
  for (let i = 0; ; i++) {
    try {
      return execFileSync('curl', ['-sSL', '--fail', '-A', UA, url], { maxBuffer: 64 << 20, encoding: binary ? 'buffer' : 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      const notFound = /\b404\b/.test(String(e.stderr ?? e.message));
      if (notFound || i >= 4) throw e;
      execFileSync('sleep', [String([10, 30, 60, 120][i])]);
    }
  }
}
const norm = (name) => name.replace(/ /g, '_');
function uploadUrl(name) {
  const n = norm(name);
  const h = createHash('md5').update(n).digest('hex');
  return `https://upload.wikimedia.org/wikipedia/commons/${h[0]}/${h.slice(0, 2)}/${encodeURIComponent(n)}`;
}
/** licenses we can ship: public domain, CC0, CC BY, CC BY-SA (with attribution) */
function licenseOf(wikitext) {
  const t = wikitext.replace(/<!--[\s\S]*?-->/g, '');
  const found = [];
  for (const m of t.matchAll(/\{\{\s*([^|}]+)/g)) {
    const name = m[1].trim();
    if (/^(PD|Public domain|CC-zero|Cc-zero|CC0)/i.test(name)) found.push(name);
    else if (/^(Cc-by|CC-BY)/i.test(name)) found.push(name);
    else if (/^(GFDL|LGPL|GPL)/i.test(name)) found.push(name);
    else if (/^self$/i.test(name)) {
      const inner = t.slice(m.index).match(/\{\{\s*self\s*\|([^}]*)\}\}/i);
      if (inner) for (const p of inner[1].split('|').map((x) => x.trim())) if (/^(cc|pd|gfdl)/i.test(p)) found.push(p);
    }
  }
  const ok = found.find((l) => /^(PD|Public domain|CC-zero|Cc-zero|CC0|Cc-by|CC-BY)/i.test(l));
  return { licenses: [...new Set(found)], ok: ok ?? null };
}
function authorOf(wikitext) {
  const m = wikitext.match(/\|\s*[Aa]uthor\s*=\s*([^\n]*)/);
  if (!m) return 'unknown';
  return m[1].replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/\{\{[^}]*\}\}/g, '').replace(/\[https?:\S+\s([^\]]*)\]/g, '$1').replace(/''+/g, '').trim().slice(0, 160) || 'unknown';
}

const creditsOnly = process.argv.includes('--credits');
const only = process.argv.slice(2).filter((x) => !x.startsWith('--'));
const skipped = [];
for (const [key, file] of Object.entries(sources)) {
  if (key.startsWith('_')) continue;
  // --credits: only fill the credits of files already on disk (no download)
  if (creditsOnly ? !existsSync(join(ROOT, 'svg', `${key}.svg`)) || credits[key] : only.length ? !only.includes(key) : existsSync(join(ROOT, 'svg', `${key}.svg`))) continue;
  try {
    let name = file;
    let wikitext = '';
    for (let i = 0; i < 3; i++) {
      wikitext = get(`https://commons.wikimedia.org/w/index.php?title=${encodeURIComponent(`File:${norm(name)}`)}&action=raw`);
      const r = wikitext.match(/^#REDIRECT\s*\[\[(?:File|Image):([^\]]+)\]\]/i);
      if (!r) break;
      name = r[1].trim();
      await sleep(800);
    }
    const lic = licenseOf(wikitext);
    if (!lic.ok) {
      skipped.push(`${key}: ${name} (${lic.licenses.join(', ') || 'no license found'})`);
      continue;
    }
    if (creditsOnly) {
      credits[key] = { file: name, url: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(norm(name))}`, author: authorOf(wikitext), license: lic.ok, all: lic.licenses };
      console.log(`${key}: credits · ${lic.ok}`);
      await sleep(1500);
      continue;
    }
    await sleep(800);
    const svg = get(uploadUrl(name));
    const small = optimize(svg, { multipass: true, plugins: [{ name: 'preset-default', params: { overrides: { removeViewBox: false } } }] }).data;
    writeFileSync(join(ROOT, 'svg', `${key}.svg`), small);
    const png = new Resvg(small, { fitTo: { mode: 'height', value: 64 } }).render().asPng();
    writeFileSync(join(ROOT, 'png', `${key}.png`), png);
    credits[key] = { file: name, url: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(norm(name))}`, author: authorOf(wikitext), license: lic.ok, all: lic.licenses };
    writeFileSync(creditsPath, JSON.stringify(credits, null, 1) + '\n');
    console.log(`${key}: ${name} · ${lic.ok} · svg ${(small.length / 1024).toFixed(1)} KB · png ${(png.length / 1024).toFixed(1)} KB`);
  } catch (e) {
    skipped.push(`${key}: ${file} (${String(e.message).split('\n')[0].slice(0, 120)})`);
  }
  // FLAG_PAUSE (ms): a long pause between files keeps a shared egress IP under the upload server's rate limit
  await sleep(Number(process.env.FLAG_PAUSE ?? 3000));
}
writeFileSync(creditsPath, JSON.stringify(credits, null, 1) + '\n');
const md = ['# Créditos das bandeiras', '', 'Bandeiras históricas do Wikimedia Commons, otimizadas (svgo) e com miniaturas PNG geradas pelo `scripts/fetch-flags.mjs`. Cada arquivo segue a licença da origem.', '', '| Estado | Arquivo | Autor | Licença |', '|---|---|---|---|'];
for (const [k, c] of Object.entries(credits).sort()) md.push(`| ${k} | [${c.file}](${c.url}) | ${c.author.replace(/\|/g, '/')} | ${c.license} |`);
writeFileSync(join(ROOT, 'CREDITS.md'), md.join('\n') + '\n');
if (skipped.length) console.log(`\nSkipped (${skipped.length}):\n${skipped.join('\n')}`);
