// State identity (docs/03 § 3.8): the short and the official name, which follows the regime, and the flag — a real
// one from the bundle (the regime's or year's variant first), or a composed one for special cases (a FlagSpec string
// set by the Director or the Intervention, or, for a state with no real flag, one composed from its colour and id).
import type { Government, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';

export type Family = 'monarchy' | 'republic' | 'theocracy';
export function familyOf(gov: Government): Family {
  if (gov === 'theocracy') return 'theocracy';
  if (gov === 'republic' || gov === 'confederation' || gov === 'dictatorship') return 'republic';
  return 'monarchy';
}

const PREFIXES = [
  'Império do ', 'Império da ', 'Império de ', 'Reino do ', 'Reino da ', 'Reino das ', 'Reino dos ', 'Reino de ', 'Grão-Ducado da ', 'Grão-Ducado de ',
  'Ducado de ', 'Principado da ', 'Principado de ', 'Cidade Livre de ', 'Sultanato de ', 'Sultanato do ', 'Emirado de ', 'Canato de ', 'Califado de ',
  'Imamato do ', 'Imamato de ', 'República do ', 'República da ', 'República de ', 'Confederação ',
];

/** the short name: from the content table, else the official name without its title ("Cidade Livre de Hamburgo" → "Hamburgo") */
export function shortNameOf(ctx: Ctx, id: StateId, official: string): string {
  const t = ctx.content.flags.names[id]?.short;
  if (t) return t;
  for (const p of PREFIXES) if (official.startsWith(p) && official.length > p.length + 2) return official.slice(p.length);
  return official;
}

function prepOf(ctx: Ctx, id: StateId, official: string): string {
  const t = ctx.content.flags.names[id]?.prep;
  if (t) return t;
  const m = official.match(/ (do|da|dos|das|de) /);
  return m ? m[1] : 'de';
}

/** the official name a state takes under a regime (docs/03 § 3.8): the table's, the founding name, or a built one */
export function officialName(ctx: Ctx, id: StateId, gov: Government): string {
  const st = ctx.s.states[id];
  const fam = familyOf(gov);
  const row = ctx.content.flags.names[id];
  if (row?.[fam]) return row[fam]!;
  const def = ctx.content.states.find((d) => d.id === id);
  const founding = def ? familyOf(def.government as Government) : fam;
  const base = def?.name ?? st.name;
  if (fam === founding) return base;
  const short = st.shortName ?? shortNameOf(ctx, id, base);
  const prep = prepOf(ctx, id, base);
  if (fam === 'republic') return `República ${prep} ${short}`;
  if (fam === 'theocracy') return `${short} (teocracia)`;
  return `Reino ${prep} ${short}`;
}

/** after a regime change: the official name follows unless the state was renamed by hand (flags.renamed) */
export function renameForRegime(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  if (!st || st.flags.renamed !== undefined) return;
  st.shortName ??= shortNameOf(ctx, id, st.name);
  st.name = officialName(ctx, id, st.government);
}

// ---------------------------------------------------------------------------------------------- flags

export const FLAG_LAYOUTS = ['tri_v', 'tri_h', 'bi_h', 'bi_v', 'cross', 'nordic', 'saltire', 'canton', 'border', 'diagonal', 'plain'] as const;
export const FLAG_EMBLEMS = ['star', 'crescent', 'sun', 'crown', 'eagle', 'cross', 'wreath', 'circle'] as const;
export type FlagLayout = (typeof FLAG_LAYOUTS)[number];
export type FlagEmblem = (typeof FLAG_EMBLEMS)[number];
export interface FlagSpec {
  layout: FlagLayout;
  colors: string[];
  emblem?: FlagEmblem;
}

/** parses "layout:#c1,#c2[,#c3][:emblem]"; null if invalid */
export function parseFlagSpec(s: string): FlagSpec | null {
  const [layout, cols, emblem] = String(s).trim().split(':');
  if (!(FLAG_LAYOUTS as readonly string[]).includes(layout)) return null;
  const colors = (cols ?? '').split(',').map((c) => c.trim().toLowerCase());
  if (!colors.length || colors.length > 4 || !colors.every((c) => /^#[0-9a-f]{6}$/.test(c))) return null;
  if (emblem !== undefined && emblem !== '' && !(FLAG_EMBLEMS as readonly string[]).includes(emblem)) return null;
  return { layout: layout as FlagLayout, colors, emblem: emblem ? (emblem as FlagEmblem) : undefined };
}
export function flagSpecString(f: FlagSpec): string {
  return `${f.layout}:${f.colors.join(',')}${f.emblem ? `:${f.emblem}` : ''}`;
}

const TINCTURES = ['#ffffff', '#1f2a44', '#b22234', '#1f4e9c', '#2e7d32', '#f2c14e', '#111111'];
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** a composed flag from a state's colour and id, the same every time (no randomness) */
export function composedFlag(id: StateId, color: string): FlagSpec {
  const h = hash(id);
  const layout = (['tri_v', 'tri_h', 'bi_h', 'cross', 'nordic', 'canton', 'border', 'diagonal'] as const)[h % 8];
  const base = /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : '#888888';
  const a = TINCTURES[(h >> 3) % TINCTURES.length];
  const b = TINCTURES[(h >> 7) % TINCTURES.length];
  const colors = layout === 'tri_v' || layout === 'tri_h' ? [base, a === base ? '#ffffff' : a, b === a ? '#111111' : b] : [base, a === base ? '#ffffff' : a];
  const emblem = (h >> 11) % 3 === 0 ? FLAG_EMBLEMS[(h >> 13) % FLAG_EMBLEMS.length] : undefined;
  return { layout, colors, emblem };
}

export type FlagRef = { key: string } | { spec: string };

/** Pure: the flag a state flies now. */
export function flagOf(ctx: Ctx, id: StateId): FlagRef {
  const st = ctx.s.states[id];
  if (!st) return { spec: flagSpecString(composedFlag(id, '#888888')) };
  if (st.flagSpec && parseFlagSpec(st.flagSpec)) return { spec: st.flagSpec };
  const keys = ctx.content.flags.keys;
  if (st.flagKey && keys.includes(st.flagKey)) return { key: st.flagKey };
  const year = ctx.s.meta.date.year;
  for (const v of ctx.content.flags.variants[id] ?? []) {
    if (v.government && !v.government.includes(st.government)) continue;
    if (v.fromYear !== undefined && year < v.fromYear) continue;
    if (v.untilYear !== undefined && year >= v.untilYear) continue;
    if (keys.includes(v.key)) return { key: v.key };
  }
  if (keys.includes(id)) return { key: id };
  return { spec: flagSpecString(composedFlag(id, st.color)) };
}
