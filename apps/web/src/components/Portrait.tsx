// Spec 0.8.0 ret-1: a person's portrait — the real one (public domain, credited) for a historical figure who has it,
// else one of the generated engravings by culture, then sex, then the dress of the post; always the same for the same
// person (hash of the id); a list may pass `taken` so two people on one screen do not share a face. Without a set for
// the culture, the closest set of the same cultural group; last, the composed medal.
import generic from '../../../../packages/content/portraits/generic.json';
import cultures from '../../../../packages/content/cultures.json';
import type { PersonV } from '../game/types';

const GEN = import.meta.glob('../../../../packages/content/portraits/generic/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const REAL = import.meta.glob('../../../../packages/content/portraits/real/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const CREDITS = import.meta.glob('../../../../packages/content/portraits/real/credits.json', { eager: true, import: 'default' }) as Record<string, Record<string, { file: string; source: string; license: string }>>;
const byName = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).map(([p, u]) => [p.split('/').pop()!.replace(/\.jpg$/, ''), u]));
const GEN_URL = byName(GEN);
const REAL_URL = byName(REAL);
export const REAL_CREDITS: Record<string, { file: string; source: string; license: string }> = Object.values(CREDITS)[0] ?? {};

type Dress = 'military' | 'naval' | 'court' | 'civil' | 'rural' | 'traditional' | 'warrior';
interface Generic {
  id: string;
  file: string;
  sex: 'm' | 'f';
  dress: Dress;
  cultures: string[];
}
const POOL = (generic as { portraits: Generic[] }).portraits;
const GROUP: Record<string, string> = Object.fromEntries((cultures as { id: string; group: string }[]).map((c) => [c.id, c.group]));

const DRESS_BY_ROLE: Record<string, Dress[]> = {
  admiral: ['naval', 'military'],
  minister_navy: ['naval', 'military', 'civil'],
  general: ['military'],
  minister_war: ['military', 'civil'],
  ruler: ['court', 'military'],
  heir: ['court', 'military', 'civil'],
  // spec 0.16.0 fam-1: the royal family (consort, children, siblings) in court dress
  royal: ['court', 'civil', 'traditional'],
  pretender: ['court', 'military'],
  agitator: ['rural', 'warrior', 'civil'],
  cleric: ['civil', 'traditional'],
};
const CIVIL: Dress[] = ['civil', 'court', 'traditional'];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/** Pure: the portrait of a person (url and whether it is a real one), or null for the composed medal. */
export function portraitOf(p: Pick<PersonV, 'id' | 'culture' | 'sex' | 'role'>, taken?: Set<string>): { url: string; real: boolean; key: string } | null {
  const real = REAL_URL[p.id];
  if (real) return { url: real, real: true, key: `real:${p.id}` };
  const sex = p.sex ?? 'm';
  let pool = POOL.filter((x) => x.cultures.includes(p.culture));
  if (!pool.length) {
    const g = GROUP[p.culture];
    pool = POOL.filter((x) => x.cultures.some((c) => GROUP[c] === g));
  }
  pool = pool.filter((x) => x.sex === sex);
  if (!pool.length) return null;
  const dresses = DRESS_BY_ROLE[p.role] ?? CIVIL;
  let fit: Generic[] = [];
  for (const d of dresses) {
    fit = pool.filter((x) => x.dress === d);
    if (fit.length) break;
  }
  if (!fit.length) fit = pool;
  const free = taken ? fit.filter((x) => !taken.has(x.id)) : fit;
  const pick = (free.length ? free : fit).slice().sort((a, b) => (a.id < b.id ? -1 : 1))[hash(p.id) % (free.length ? free.length : fit.length)];
  const url = GEN_URL[pick.id];
  if (!url) return null;
  taken?.add(pick.id);
  return { url, real: false, key: pick.id };
}

/** the portrait in an oval frame; `size` is the width (the frame is 5:4 tall) */
export function Portrait(props: { person: Pick<PersonV, 'id' | 'name' | 'culture' | 'sex' | 'role'>; size?: number; taken?: Set<string>; className?: string }) {
  const w = props.size ?? 56;
  const h = Math.round(w * 1.25);
  const p = portraitOf(props.person, props.taken);
  return (
    <span className={`portrait ${p?.real ? 'real' : ''} ${props.className ?? ''}`} style={{ width: w, height: h }} title={props.person.name}>
      {p ? <img src={p.url} alt={`Retrato de ${props.person.name}`} loading="lazy" decoding="async" draggable={false} /> : <span className="portrait-initial">{props.person.name.slice(0, 1)}</span>}
    </span>
  );
}
