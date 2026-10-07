// Saves on disk (docs/01 § 5): ~/.map-painter/saves/<slug>-<timestamp>.mps.gz (gzip JSON).
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { dataDir } from '@mp/llm/node';

const EXT = '.mps.gz';
const NAME_RE = /^[a-z0-9][a-z0-9._-]{0,120}$/;

export function savesDir(): string {
  return join(dataDir(), 'saves');
}

export function slugify(s: string): string {
  return (
    String(s ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'partida'
  );
}

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export interface SaveInfo {
  name: string;
  time: string;
  size: number;
}

export function listSaves(): SaveInfo[] {
  const dir = savesDir();
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(EXT))
    .map((f) => {
      const st = statSync(join(dir, f));
      return { name: f.slice(0, -EXT.length), time: st.mtime.toISOString(), size: st.size };
    })
    .sort((a, b) => b.time.localeCompare(a.time));
}

export function writeSave(name: string, file: unknown): SaveInfo {
  if (file === undefined || file === null || typeof file !== 'object') throw new Error('save sem conteúdo');
  mkdirSync(savesDir(), { recursive: true });
  const full = `${slugify(name)}-${stamp()}`;
  const path = join(savesDir(), full + EXT);
  writeFileSync(path, gzipSync(Buffer.from(JSON.stringify(file))));
  return { name: full, time: new Date().toISOString(), size: statSync(path).size };
}

/** Returns the parsed JSON, or null when the name is invalid / missing. */
export function readSave(name: string): unknown | null {
  const n = name.endsWith(EXT) ? name.slice(0, -EXT.length) : name;
  if (!NAME_RE.test(n)) return null;
  const path = join(savesDir(), n + EXT);
  if (!existsSync(path)) return null;
  return JSON.parse(gunzipSync(readFileSync(path)).toString('utf8'));
}
