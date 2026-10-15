// Saves in SQLite (docs/01 § 5): one database file, ~/.map-painter/map-painter.db (MP_DB changes it).
// Uses node:sqlite, built into Node 22.13+: nothing native to install, and the release bundle carries no binary.
// Each row is one save: gzip JSON of the SaveFile plus metadata read from it (state, date, turn), so the menu
// lists saves without opening them. Autosave keeps three rows per campaign (seed + starting state) in rotation: the
// oldest is overwritten (spec 0.5.0 ui-10).
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { dataDir } from '@mp/llm/node';

type Row = Record<string, unknown>;
interface Stmt {
  run(...a: unknown[]): { lastInsertRowid: number | bigint; changes: number | bigint };
  get(...a: unknown[]): Row | undefined;
  all(...a: unknown[]): Row[];
}
export interface Db {
  exec(sql: string): void;
  prepare(sql: string): Stmt;
  close(): void;
}

export type SaveKind = 'manual' | 'auto';
export interface SaveInfo {
  id: number;
  kind: SaveKind;
  label: string;
  campaign: string;
  state: string;
  stateName: string;
  /** in-game date, pt-BR ("jun 1840") */
  date: string;
  turn: number;
  createdAt: string;
  updatedAt: string;
  size: number;
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const SCHEMA_VERSION = 2;
/** autosaves kept per campaign, in rotation (spec 0.5.0 ui-10) */
export const AUTOSAVE_SLOTS = 3;

export function dbPath(): string {
  return process.env.MP_DB ?? join(dataDir(), 'map-painter.db');
}
export function savesDir(): string {
  return join(dataDir(), 'saves');
}

let db: Db | null = null;
let openedAt: string | null = null;

/** node:sqlite is loaded lazily so a too-old Node gets a clear message instead of an import crash. */
function sqlite(): { DatabaseSync: new (path: string) => Db } {
  try {
    return createRequire(import.meta.url)('node:sqlite');
  } catch {
    throw new Error(`Os saves usam o SQLite embutido no Node 22.13 ou mais novo; este é o ${process.version}. Atualize em https://nodejs.org.`);
  }
}

/** spec 0.19.0: the same database keeps the AI's jobs and traces (llm-store.ts) */
export function openDb(): Db {
  return open();
}

function open(): Db {
  const path = dbPath();
  if (db && openedAt === path) return db;
  db?.close();
  mkdirSync(dirname(path), { recursive: true });
  const d = new (sqlite().DatabaseSync)(path);
  d.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS saves (
      id INTEGER PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('manual', 'auto')),
      label TEXT NOT NULL,
      campaign TEXT NOT NULL,
      state TEXT NOT NULL,
      state_name TEXT NOT NULL,
      game_date TEXT NOT NULL,
      turn INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      size INTEGER NOT NULL,
      data BLOB NOT NULL
    );
    DROP INDEX IF EXISTS saves_one_auto;
    CREATE INDEX IF NOT EXISTS saves_auto ON saves (campaign, kind);
    CREATE INDEX IF NOT EXISTS saves_updated ON saves (updated_at DESC);
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    PRAGMA user_version = ${SCHEMA_VERSION};
  `);
  db = d;
  openedAt = path;
  importLegacy(d);
  return d;
}

/** For tests: closes the database (the next call reopens it, at MP_DB if it changed). */
export function closeDb(): void {
  db?.close();
  db = null;
  openedAt = null;
}

interface Meta {
  campaign: string;
  state: string;
  stateName: string;
  date: string;
  turn: number;
}

/** Reads what the menu needs from a SaveFile ({ format, version, state: GameState }). */
function metaOf(file: unknown): Meta {
  const s = (file as { state?: Record<string, unknown> } | null)?.state as
    | { meta?: { seed?: string; date?: { year?: number; month?: number }; turn?: number; playerState?: string; log0Player?: string }; states?: Record<string, { name?: string }> }
    | undefined;
  const m = s?.meta;
  if (!m || typeof m.seed !== 'string' || !m.date) throw new Error('save sem estado de partida');
  const state = String(m.playerState ?? '');
  const month = Number(m.date.month ?? 1);
  return {
    campaign: `${m.seed}:${m.log0Player ?? state}`,
    state,
    stateName: s?.states?.[state]?.name ?? state,
    date: `${MONTHS[(month - 1 + 12) % 12]} ${m.date.year ?? ''}`.trim(),
    turn: Number(m.turn ?? 0),
  };
}

const COLS = 'id, kind, label, campaign, state, state_name, game_date, turn, created_at, updated_at, size';
function info(r: Row): SaveInfo {
  return {
    id: Number(r.id),
    kind: r.kind as SaveKind,
    label: String(r.label),
    campaign: String(r.campaign),
    state: String(r.state),
    stateName: String(r.state_name),
    date: String(r.game_date),
    turn: Number(r.turn),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    size: Number(r.size),
  };
}

export function listSaves(): SaveInfo[] {
  return open().prepare(`SELECT ${COLS} FROM saves ORDER BY updated_at DESC, id DESC`).all().map(info);
}

/** ISO time that never repeats in this process (the autosave rotation orders by it) */
let lastStamp = 0;
function stamp(): string {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return new Date(lastStamp).toISOString();
}

/** Manual saves add a row; the autosaves of a campaign rotate over AUTOSAVE_SLOTS rows (the oldest is overwritten). */
export function writeSave(file: unknown, opts: { kind?: SaveKind; label?: string } = {}): SaveInfo {
  if (file === undefined || file === null || typeof file !== 'object') throw new Error('save sem conteúdo');
  const m = metaOf(file);
  const kind: SaveKind = opts.kind === 'auto' ? 'auto' : 'manual';
  const label = String(opts.label ?? '').trim().slice(0, 120) || (kind === 'auto' ? `Autosave — ${m.stateName}` : `${m.stateName}, ${m.date}`);
  const data = gzipSync(Buffer.from(JSON.stringify(file)));
  const now = stamp();
  const d = open();
  if (kind === 'auto') {
    const autos = d.prepare(`SELECT id FROM saves WHERE kind = 'auto' AND campaign = ? ORDER BY updated_at ASC, id ASC`).all(m.campaign).map((r) => Number(r.id));
    if (autos.length >= AUTOSAVE_SLOTS) {
      const oldest = autos[0];
      for (const extra of autos.slice(1, autos.length - AUTOSAVE_SLOTS + 1)) d.prepare('DELETE FROM saves WHERE id = ?').run(extra);
      d.prepare(`UPDATE saves SET label = ?, state = ?, state_name = ?, game_date = ?, turn = ?, created_at = ?, updated_at = ?, size = ?, data = ? WHERE id = ?`).run(
        label,
        m.state,
        m.stateName,
        m.date,
        m.turn,
        now,
        now,
        data.length,
        data,
        oldest,
      );
      return info(d.prepare(`SELECT ${COLS} FROM saves WHERE id = ?`).get(oldest)!);
    }
    const r = d
      .prepare(`INSERT INTO saves (kind, label, campaign, state, state_name, game_date, turn, created_at, updated_at, size, data) VALUES ('auto', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(label, m.campaign, m.state, m.stateName, m.date, m.turn, now, now, data.length, data);
    return info(d.prepare(`SELECT ${COLS} FROM saves WHERE id = ?`).get(Number(r.lastInsertRowid))!);
  }
  const r = d
    .prepare(`INSERT INTO saves (kind, label, campaign, state, state_name, game_date, turn, created_at, updated_at, size, data) VALUES ('manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(label, m.campaign, m.state, m.stateName, m.date, m.turn, now, now, data.length, data);
  return info(d.prepare(`SELECT ${COLS} FROM saves WHERE id = ?`).get(Number(r.lastInsertRowid))!);
}

/** The SaveFile JSON, or null when there is no such save. */
export function readSave(id: number): unknown | null {
  if (!Number.isInteger(id) || id <= 0) return null;
  const r = open().prepare('SELECT data FROM saves WHERE id = ?').get(id);
  if (!r) return null;
  return JSON.parse(gunzipSync(Buffer.from(r.data as Uint8Array)).toString('utf8'));
}

export function deleteSave(id: number): boolean {
  if (!Number.isInteger(id) || id <= 0) return false;
  return Number(open().prepare('DELETE FROM saves WHERE id = ?').run(id).changes) > 0;
}

/** Saves written by earlier versions (~/.map-painter/saves/*.mps.gz) enter the database once, as manual saves. */
function importLegacy(d: Db): void {
  if (d.prepare("SELECT value FROM kv WHERE key = 'legacy_imported'").get()) return;
  const dir = savesDir();
  let n = 0;
  if (existsSync(dir)) {
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.mps.gz')).sort()) {
      try {
        const file = JSON.parse(gunzipSync(readFileSync(join(dir, f))).toString('utf8'));
        const m = metaOf(file);
        const data = gzipSync(Buffer.from(JSON.stringify(file)));
        const t = statSync(join(dir, f)).mtime.toISOString();
        d.prepare(`INSERT INTO saves (kind, label, campaign, state, state_name, game_date, turn, created_at, updated_at, size, data) VALUES ('manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
          f.slice(0, -'.mps.gz'.length),
          m.campaign,
          m.state,
          m.stateName,
          m.date,
          m.turn,
          t,
          t,
          data.length,
          data,
        );
        n++;
      } catch {
        /* unreadable legacy file: left on disk untouched */
      }
    }
  }
  d.prepare("INSERT INTO kv (key, value) VALUES ('legacy_imported', ?)").run(String(n));
}
