// Spec 0.17.0 Parte G (sub-1 to sub-5): the subgroups of each interest group, the hegemony, the group's face and the
// Interior's policy for the subgroups. Everything comes from generic rules in politics.json: the religions and cultures
// present, and the level of a law (landholding, conscription, banking, the economy, the press). No country is special.
import type { Character, CharacterId, Faction, GroupType, InterestGroup, LawId, Ministry, StateId } from '@mp/shared';
import { loadContent, type FactionRule } from '@mp/content';
import type { Ctx } from '../ctx';
import { lawMin } from './lawbook';
import { lawLevel } from './factions';
import { generateCharacter } from './characters';
import { addGrudge } from './grudge';
import { namePool } from './names';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

function rules() {
  return loadContent().politics.factions;
}
function ruleOf(t: GroupType): FactionRule | undefined {
  return rules()?.[t] as FactionRule | undefined;
}

// ------------------------------------------------------------------------------------------------ names

/** "Católica" → "católico", "Armênia apostólica" → "armênio apostólico" (the clergy is masculine) */
function masculine(name: string): string {
  return name
    .split(' ')
    .map((w) => (w.length > 3 && /(ica|xa|ia|ana)$/.test(w) ? `${w.slice(0, -1)}o` : w))
    .join(' ')
    .toLowerCase();
}
/** "Alemão" → "alemães", "Inglês" → "ingleses", "Sueco" → "suecos" */
function plural(name: string): string {
  return name
    .split(' ')
    .map((w) => {
      const l = w.toLowerCase();
      if (l.endsWith('ão')) return `${l.slice(0, -2)}ães`;
      if (l.endsWith('ês')) return `${l.slice(0, -2)}eses`;
      if (/[aeiou]$/.test(l)) return `${l}s`;
      return l;
    })
    .join(' ');
}

// ------------------------------------------------------------------------------------------------ sub-1 the bases

interface Target {
  kind: string;
  base: Faction['base'];
  name: string;
  share: number;
  ideals: Partial<Record<LawId, number>>;
}

function popShares(ctx: Ctx, id: StateId, field: 'religions' | 'cultures'): Record<string, number> {
  const tot: Record<string, number> = {};
  let all = 0;
  for (const pid of ctx.provincesOf(id)) {
    const p = ctx.s.provinces[pid];
    const m = p[field];
    for (const k of Object.keys(m).sort()) tot[k] = (tot[k] ?? 0) + p.population * m[k];
    all += p.population;
  }
  if (all <= 0) return {};
  const out: Record<string, number> = {};
  for (const k of Object.keys(tot).sort()) out[k] = tot[k] / all;
  return out;
}

/** 0.17.1: the country's development as 0..1 metrics, for the kinds' drivers (politics.json factions) */
export function developmentMetrics(ctx: Ctx, id: StateId): Record<string, number> {
  const st = ctx.s.states[id];
  let pop = 0;
  let ind = 0;
  let inf = 0;
  for (const pid of ctx.provincesOf(id)) {
    const p = ctx.s.provinces[pid];
    pop += p.population;
    ind += p.population * p.industry;
    inf += p.population * p.infrastructure;
  }
  const era = (v: number) => clamp((v - 0.5) / 6.5, 0, 1);
  return {
    industry: pop > 0 ? clamp(ind / pop / 10, 0, 1) : 0,
    infrastructure: pop > 0 ? clamp(inf / pop / 5, 0, 1) : 0,
    literacy: clamp(ctx.avgLiteracy(id), 0, 1),
    tech: era(st.tech.industry),
    milTech: era(st.tech.military),
  };
}

/** sub-1: where each subgroup of a group should stand now (shares add up to 1) */
export function factionTargets(ctx: Ctx, id: StateId, t: GroupType): Target[] {
  const r = ruleOf(t);
  const st = ctx.s.states[id];
  if (!r || !st) return [];
  const content = loadContent();
  let out: Target[] = [];
  if (r.by === 'law' && r.law && r.kinds) {
    const law = r.law as LawId;
    const i = clamp(lawLevel(ctx, id, law) - lawMin(law), 0, 99);
    // 0.17.1: the law sets the base share; the country's development moves it (industry, literacy, technology…)
    const m = r.kinds.some((k) => k.drivers) ? developmentMetrics(ctx, id) : {};
    const centers = rules()?.centers ?? {};
    const drive = (k: (typeof r.kinds)[number]) => clamp(1 + Object.entries(k.drivers ?? {}).reduce((t, [key, w]) => t + w * ((m[key] ?? 0) - (centers[key] ?? 0.3)), 0), 0.2, 3);
    out = r.kinds.map((k) => ({ kind: k.id, base: { kind: 'law', key: `${law}:${k.id}` }, name: k.name, share: (k.shares[Math.min(i, k.shares.length - 1)] ?? 0) * drive(k), ideals: k.ideals as Partial<Record<LawId, number>> }));
  } else if (r.by === 'religion') {
    const sh = popShares(ctx, id, 'religions');
    for (const rel of Object.keys(sh).sort()) {
      const own = rel === st.stateReligion;
      if (!own && sh[rel] < (r.min ?? 0.05)) continue;
      const name = content.religions.find((x) => x.id === rel)?.name ?? rel;
      out.push({ kind: rel, base: { kind: 'religion', key: rel }, name: rel === 'other' ? 'Clero de outras fés' : `Clero ${masculine(name)}`, share: sh[rel], ideals: (own ? r.stateIdeals : r.otherIdeals) as Partial<Record<LawId, number>> });
    }
  } else if (r.by === 'culture') {
    const sh = popShares(ctx, id, 'cultures');
    for (const c of Object.keys(sh).sort()) {
      const own = c === st.primaryCulture || st.acceptedCultures.includes(c);
      if (c !== st.primaryCulture && sh[c] < (r.min ?? 0.05)) continue;
      const name = content.cultures.find((x) => x.id === c)?.name ?? c;
      out.push({ kind: c, base: { kind: 'culture', key: c }, name: `${r.prefix ?? ''} ${plural(name)}`.trim(), share: sh[c], ideals: own ? {} : ((r.otherIdeals ?? {}) as Partial<Record<LawId, number>>) });
    }
  }
  out = out.filter((x) => x.share > 0).sort((a, b) => b.share - a.share || (a.kind < b.kind ? -1 : 1)).slice(0, rules()?.maxPerGroup ?? 4);
  const sum = out.reduce((s, x) => s + x.share, 0);
  return sum > 0 ? out.map((x) => ({ ...x, share: x.share / sum })) : [];
}

function newFaction(g: InterestGroup, t: Target, share: number, seed: string): Faction {
  const h = hash(`${seed}/${g.id}/${t.kind}`);
  return { id: `${g.id}:${t.kind}`, name: t.name, share: r3(share), base: t.base, ideals: Object.keys(t.ideals).length ? t.ideals : undefined, approval: Math.round(g.approval), grudge: 0, loyalty: 25 + (h % 51), temper: 25 + ((h >>> 8) % 51) };
}

function normalize(fs: Faction[]): void {
  const sum = fs.reduce((s, f) => s + f.share, 0);
  if (sum <= 0) return;
  for (const f of fs) f.share = r3(f.share / sum);
  // rounding: the remainder goes to the biggest
  const rest = r3(1 - fs.reduce((s, f) => s + f.share, 0));
  if (rest && fs.length) fs.slice().sort((a, b) => b.share - a.share || (a.id < b.id ? -1 : 1))[0].share = r3(fs.slice().sort((a, b) => b.share - a.share || (a.id < b.id ? -1 : 1))[0].share + rest);
}

/** sub-2: the hegemonic subgroup (share > 50%), if any */
export function hegemonOf(g: InterestGroup): Faction | undefined {
  return g.factions?.find((f) => f.share > 0.5);
}

/** sub-1: the group's ideals as the weighted mean of its subgroups' (the hegemon ×1,5), only where some subgroup has one */
export function recomputeIdeals(g: InterestGroup, typeIdeal: (law: LawId) => number): void {
  g.factionIdeals = idealsWith(g, hegemonOf(g), typeIdeal);
}
/** the group's ideals as the subgroups' weighted mean, with `heg` weighing more (0.17.2: also "if X were hegemonic") */
export function idealsWith(g: InterestGroup, heg: Faction | undefined, typeIdeal: (law: LawId) => number): Partial<Record<LawId, number>> | undefined {
  const fs = g.factions ?? [];
  const laws = new Set<LawId>();
  for (const f of fs) for (const l of Object.keys(f.ideals ?? {}) as LawId[]) laws.add(l);
  if (!laws.size) return undefined;
  const hw = rules()?.hegemonWeight ?? 1.5;
  const out: Partial<Record<LawId, number>> = {};
  for (const law of [...laws].sort()) {
    let tot = 0;
    let w = 0;
    for (const f of fs) {
      const k = f.share * (f === heg ? hw : 1);
      tot += k * (f.ideals?.[law] ?? typeIdeal(law));
      w += k;
    }
    if (w > 0) out[law] = Math.round((tot / w) * 10) / 10;
  }
  return out;
}

/** a new game or an old save: every group gets its subgroups at their target shares */
export function ensureFactions(ctx: Ctx, id: StateId, typeIdeal: (t: GroupType, law: LawId) => number): void {
  const P = ctx.s.states[id]?.politics;
  if (!P) return;
  for (const g of P.groups) {
    if (g.factions?.length) continue;
    const ts = factionTargets(ctx, id, g.type);
    if (!ts.length) continue;
    g.factions = ts.map((t) => newFaction(g, t, t.share, ctx.s.meta.seed));
    normalize(g.factions);
    recomputeIdeals(g, (law) => typeIdeal(g.type, law));
  }
}

// ------------------------------------------------------------------------------------------------ sub-4 the face

export interface FactionLeader {
  id: string;
  name: string;
  culture: string;
  sex: 'm' | 'f';
  role: Character['role'];
  /** a real character (the player's groups) or a face drawn from the seed */
  real: boolean;
  prestige: number;
}

const ROLE_OF: Record<GroupType, Character['role']> = { clergy: 'cleric', military: 'general', industry: 'industrialist', capital: 'industrialist', landed: 'none', intelligentsia: 'none', peasantry: 'none', workers: 'none' };

/** 0..1: the person's own weight (competence and traits) */
function prestigeOf(c: Pick<Character, 'competence' | 'traits'>): number {
  const avg = (c.competence.admin + c.competence.diplo + c.competence.mil) / 3;
  let p = (avg - 1) / 4;
  if (c.traits.includes('charismatic')) p += 0.25;
  if (c.traits.includes('brilliant')) p += 0.1;
  if (c.traits.includes('incompetent')) p -= 0.2;
  return clamp(p, 0, 1);
}

/** the leader of a subgroup: its real character, or a face drawn from the seed (same seed, same face; no state kept) */
export function factionLeader(ctx: Ctx, id: StateId, g: InterestGroup, f: Faction): FactionLeader {
  const c = f.leader ? ctx.s.characters[f.leader] : undefined;
  if (c && !c.died) return { id: c.id, name: c.name, culture: c.culture, sex: (c as { sex?: 'm' | 'f' }).sex ?? 'm', role: c.role, real: true, prestige: prestigeOf(c) };
  const st = ctx.s.states[id];
  const h = hash(`${ctx.s.meta.seed}/face/${f.id}`);
  const culture = f.base.kind === 'culture' ? f.base.key : st.primaryCulture;
  const pool = namePool(culture);
  const first = pool.first.length ? pool.first[h % pool.first.length] : 'Dom';
  const last = pool.last.length ? pool.last[(h >>> 7) % pool.last.length] : g.name.split(' ')[0];
  const competence = { admin: 1 + (h % 5), diplo: 1 + ((h >>> 3) % 5), mil: 1 + ((h >>> 6) % 5) };
  const traits = (h >>> 9) % 7 === 0 ? ['charismatic'] : [];
  return { id: `${f.id}#leader`, name: `${first} ${last}`, culture, sex: 'm', role: ROLE_OF[g.type], real: false, prestige: prestigeOf({ competence, traits }) };
}

/** sub-4: influence 0..100 = the subgroup's share × 60 + the person's prestige × 40 */
export function influenceOf(ctx: Ctx, id: StateId, g: InterestGroup, f: Faction): number {
  return Math.round(f.share * 60 + factionLeader(ctx, id, g, f).prestige * 40);
}

/** sub-4: who leads the group (the highest influence) and who challenges (within 5 points) */
export function groupFace(ctx: Ctx, id: StateId, g: InterestGroup): { faction: Faction; leader: FactionLeader; influence: number; challenger?: { faction: Faction; leader: FactionLeader; influence: number } } | null {
  const fs = g.factions ?? [];
  if (!fs.length) return null;
  const ranked = fs.map((f) => ({ faction: f, leader: factionLeader(ctx, id, g, f), influence: influenceOf(ctx, id, g, f) })).sort((a, b) => b.influence - a.influence || (a.faction.id < b.faction.id ? -1 : 1));
  const top = ranked[0];
  const second = ranked[1];
  return { ...top, challenger: second && top.influence - second.influence <= 5 ? second : undefined };
}

/** the player's groups get real characters for their subgroup leaders (share ≥ 15%, at most 3 a group) */
export function ensureFactionLeaders(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const P = st?.politics;
  if (!P) return;
  for (const g of P.groups) {
    const fs = (g.factions ?? []).filter((f) => f.share >= 0.15).slice(0, 3);
    for (const f of fs) {
      if (f.leader && ctx.s.characters[f.leader] && !ctx.s.characters[f.leader].died) continue;
      // the group's old leader (0.16.0) leads the biggest subgroup
      const old = g.leader && ctx.s.characters[g.leader] && !ctx.s.characters[g.leader].died && !(g.factions ?? []).some((x) => x.leader === g.leader) ? g.leader : undefined;
      if (old && f === fs[0]) {
        f.leader = old;
        continue;
      }
      const face = factionLeader(ctx, id, g, f);
      const c = generateCharacter(ctx, {
        state: id,
        role: ROLE_OF[g.type],
        culture: face.culture,
        religion: f.base.kind === 'religion' ? f.base.key : st.stateReligion,
        ideology: g.type === 'clergy' ? 'clerical' : g.type === 'landed' ? 'conservative' : g.type === 'military' ? 'nationalist' : g.type === 'workers' ? 'socialist' : g.type === 'peasantry' ? 'radical' : 'liberal',
        minAge: 35,
        maxAge: 70,
      });
      f.leader = c.id;
    }
    const face = groupFace(ctx, id, g);
    if (face?.leader.real) g.leader = face.leader.id;
    g.challenger = face?.challenger?.leader.real ? face.challenger.leader.id : undefined;
  }
}

/** sub-4: the ladder's fuse moves with the hegemonic subgroup's leader (−1 month disloyal and hot, +1 loyal) */
export function fuseShift(g: InterestGroup): number {
  const f = hegemonOf(g) ?? g.factions?.[0];
  return f ? fuseOf(f) : 0;
}
/** the fuse a subgroup's leader would give the ladder if it led the group */
export function fuseOf(f: Faction): number {
  if (f.loyalty < 40 && f.temper > 60) return -1;
  if (f.loyalty > 70) return 1;
  return 0;
}

// ------------------------------------------------------------------------------------------------ sub-2 hegemony

export interface HegemonyPart {
  group: string;
  faction: string;
  text: string;
  key: string;
  value: number;
}

/** sub-2: the effects of every hegemony in a state, as parts (data: politics.json hegemony) */
const hegPartsCache = new WeakMap<object, { sig: string; parts: HegemonyPart[] }>();
/** the hegemons and what decides a culture or religion is "own": when unchanged, the parts are the same */
function hegemonySig(st: { stateReligion: string; primaryCulture: string; acceptedCultures: string[]; politics?: { groups: InterestGroup[] } }): string {
  let sig = `${st.stateReligion}|${st.primaryCulture}|${st.acceptedCultures.join(',')}`;
  for (const g of st.politics?.groups ?? []) sig += `|${g.banned ? '' : (hegemonOf(g)?.id ?? '')}`;
  return sig;
}
export function hegemonyParts(ctx: Ctx, id: StateId): HegemonyPart[] {
  const st = ctx.s.states[id];
  const P = st?.politics;
  if (!P) return [];
  // 0.17.3: read every month by many systems; recomputed only when a hegemon (or the state's identity) changes
  const sig = hegemonySig(st);
  const hit = hegPartsCache.get(P);
  if (hit && hit.sig === sig) return hit.parts;
  const parts = computeHegemonyParts(ctx, id);
  hegPartsCache.set(P, { sig, parts });
  return parts;
}
function computeHegemonyParts(ctx: Ctx, id: StateId): HegemonyPart[] {
  const st = ctx.s.states[id];
  const P = st?.politics;
  const data = loadContent().politics.hegemony ?? {};
  const out: HegemonyPart[] = [];
  for (const g of P?.groups ?? []) {
    if (g.banned) continue;
    const h = hegemonOf(g);
    if (!h) continue;
    for (const x of hegemonyFxFor(ctx, id, g, h, data)) out.push({ group: g.id, faction: h.id, text: `${h.name} hegemônicos`, key: x.key, value: x.value });
  }
  return out;
}
/** sub-2: what a subgroup gives (a benefit and a cost) while hegemonic — the sheet shows it for every subgroup */
export function hegemonyFxFor(ctx: Ctx, id: StateId, g: InterestGroup, f: Faction, data = loadContent().politics.hegemony ?? {}): { key: string; value: number }[] {
  const kind = f.id.split(':').pop()!;
  const st = ctx.s.states[id];
  // the clergy by the state religion; the subgroups of a culture (peasants, workers) by whether it is accepted
  const key =
    g.type === 'clergy'
      ? `clergy.${kind === st.stateReligion ? 'state' : 'other'}`
      : f.base.kind === 'culture'
        ? `${g.type}.${f.base.key === st.primaryCulture || st.acceptedCultures.includes(f.base.key) ? 'own' : 'other'}`
        : `${g.type}.${kind}`;
  return Object.entries((data as Record<string, Record<string, number>>)[key] ?? {})
    .filter(([k]) => k !== 'note')
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([k, v]) => ({ key: k, value: v }));
}
/** the keys applied where they are used (legitimacy, stability, army quality, the peasants, coups) */
const HEG_DIRECT = new Set(['stability', 'legitimacy', 'armyQuality', 'peasantApproval', 'peasantGrudgeYear', 'coupRisk']);
const hegFxCache = new WeakMap<HegemonyPart[], Record<string, number>>();
/** 0.17.2: the hegemonies' effects that go through the laws' keys (research, revenue, unrest…), summed with them */
export function hegemonyLawFx(ctx: Ctx, id: StateId): Record<string, number> {
  const parts = hegemonyParts(ctx, id);
  const hit = hegFxCache.get(parts);
  if (hit) return hit;
  const fx: Record<string, number> = {};
  for (const p of parts) if (!HEG_DIRECT.has(p.key)) fx[p.key] = (fx[p.key] ?? 0) + p.value;
  hegFxCache.set(parts, fx);
  return fx;
}
export function hegemonyFxOf(ctx: Ctx, id: StateId, key: string): number {
  return hegemonyParts(ctx, id)
    .filter((p) => p.key === key)
    .reduce((t, p) => t + p.value, 0);
}

// ------------------------------------------------------------------------------------------------ sub-5 the Interior

/** sub-5: the yearly cost of favoring a subgroup (0,5 to 1 month of income, by its share) */
export function favorCost(ctx: Ctx, id: StateId, f: Faction): number {
  const d = loadContent().politics.interior;
  const [lo, hi] = d?.costMonths ?? [0.5, 1];
  return Math.max(5, Math.round(Math.max(0, ctx.s.states[id].income) * (lo + (hi - lo) * clamp(f.share, 0, 1))));
}

/** player (or the Interior minister): favor a subgroup, or the balance (null) */
export function setFavor(ctx: Ctx, id: StateId, gid: string, fid: string | null): { ok: boolean; text: string } {
  const P = ctx.s.states[id]?.politics;
  const g = P?.groups.find((x) => x.id === gid);
  if (!P || !g) return { ok: false, text: 'Grupo inexistente.' };
  if (fid === null) {
    if (P.favor) delete P.favor[gid];
    return { ok: true, text: `Interior: equilíbrio entre ${g.name.toLowerCase()}.` };
  }
  const f = g.factions?.find((x) => x.id === fid);
  if (!f) return { ok: false, text: 'Subgrupo inexistente.' };
  (P.favor ??= {})[gid] = fid;
  return { ok: true, text: `Interior: favorece ${f.name.toLowerCase()} (${favorCost(ctx, id, f)} por ano).` };
}

/** the minister's own pick when the portfolio is autonomous (or for the AI): order backs the hegemon, reform the
 *  biggest of the rest; anyone else keeps the balance */
function ministerFavor(ctx: Ctx, id: StateId, g: InterestGroup, conviction: string | undefined): string | null {
  const fs = (g.factions ?? []).slice().sort((a, b) => b.share - a.share || (a.id < b.id ? -1 : 1));
  if (fs.length < 2) return null;
  if (conviction === 'order') return (hegemonOf(g) ?? fs[0]).id;
  if (conviction === 'reformer') return fs.find((f) => f !== hegemonOf(g))?.id ?? null;
  return null;
}

// ------------------------------------------------------------------------------------------------ sub-3 the year

/** January: the shares walk toward their targets (±10 a year), the favored grows, subgroups are born and die, the
 *  hegemony may change hands; the group's ideals follow */
export function factionsYearly(ctx: Ctx, typeIdeal: (t: GroupType, law: LawId) => number, conviction: (id: StateId, m: Ministry) => string | undefined): void {
  const R = rules();
  if (!R) return;
  const I = loadContent().politics.interior;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    const P = st.politics;
    if (!P) continue;
    // the AI's (or an autonomous) Interior picks by the minister's conviction
    const auto = !ctx.isPlayer(id) || st.cabinet?.portfolios['interior.groups'] === 'auto';
    for (const g of P.groups) {
      if (g.banned) continue;
      const ts = factionTargets(ctx, id, g.type);
      if (!ts.length) continue;
      if (!g.factions?.length) {
        g.factions = ts.map((t) => newFaction(g, t, t.share, ctx.s.meta.seed));
        normalize(g.factions);
      }
      if (auto) {
        const pick = ministerFavor(ctx, id, g, conviction(id, 'interior'));
        if (pick) (P.favor ??= {})[g.id] = pick;
        else if (P.favor) delete P.favor[g.id];
      }
      g.hegemon ??= hegemonOf(g)?.id;
      // 0.17.3: the favour is paid from the treasury; without the money it lapses this year (never turns into debt)
      const wish = P.favor?.[g.id];
      const wishF = wish ? g.factions.find((f) => f.id === wish) : undefined;
      const favored = wishF && st.treasury >= favorCost(ctx, id, wishF) ? wish : undefined;
      if (wishF && !favored && ctx.isPlayer(id)) ctx.chronicle('news', [id], `${st.name}: sem dinheiro no Tesouro, o Interior não favorece ${wishF.name.toLowerCase()} este ano.`, { group: g.id, faction: wishF.id }, 1);
      // births: a base that appears with a real share (it starts at 0 and walks like the others)
      for (const t of ts) {
        const fid = `${g.id}:${t.kind}`;
        if (g.factions.some((f) => f.id === fid) || t.share < R.deathBelow || g.factions.length >= R.maxPerGroup) continue;
        const nf = newFaction(g, t, 0, ctx.s.meta.seed);
        g.factions.push(nf);
        if (ctx.isPlayer(id)) ctx.chronicle('news', [id], `${st.name}: nasce um subgrupo entre ${g.name.toLowerCase()}, ${nf.name.toLowerCase()}.`, { group: g.id, faction: nf.id }, 1);
      }
      // every share walks the same fraction of the way to its target (the total stays 1), at most maxShift a year;
      // 0.17.1: a subgroup with grudge loses ground (its target shrinks by up to grudgeDrag), the others take it
      const drag = R.grudgeDrag ?? 0;
      const raw = (f: Faction) => (ts.find((x) => `${g.id}:${x.kind}` === f.id)?.share ?? 0) * (1 - (drag * clamp(f.grudge, 0, 100)) / 100);
      const rawSum = g.factions.reduce((t, f) => t + raw(f), 0);
      const want = (f: Faction) => (rawSum > 0 ? raw(f) / rawSum : 0);
      const gap = Math.max(0, ...g.factions.map((f) => Math.abs(want(f) - f.share)));
      const k = gap > R.maxShift ? R.maxShift / gap : 1;
      for (const f of g.factions) {
        const d = (want(f) - f.share) * k + (f.id === favored ? I?.share ?? 0.04 : 0);
        f.trend = r3(d);
        f.share = r3(clamp(f.share + d, 0, 1));
      }
      // deaths: under the line for five years
      for (const f of g.factions) {
        if (f.share < R.deathBelow) f.lowSince ??= ctx.turn;
        else f.lowSince = undefined;
      }
      const dead = g.factions.filter((f) => f.lowSince !== undefined && ctx.turn - f.lowSince >= R.deathYears * 12);
      if (dead.length && g.factions.length > dead.length) g.factions = g.factions.filter((f) => !dead.includes(f));
      normalize(g.factions);
      g.factions.sort((a, b) => b.share - a.share || (a.id < b.id ? -1 : 1));
      // the favored: approval, and the rivals' grudge (conflict: another religion or culture)
      if (favored) {
        const fav = g.factions.find((f) => f.id === favored);
        if (fav) {
          fav.approval = clamp(fav.approval + (I?.approval ?? 10), -100, 100);
          const cost = favorCost(ctx, id, fav);
          st.treasury -= cost;
          for (const o of g.factions) {
            if (o === fav) continue;
            const conflict = o.base.kind !== 'law' && o.base.kind === fav.base.kind;
            const v = conflict ? I?.conflictGrudge ?? 6 : I?.grudge ?? 3;
            o.grudge = clamp(o.grudge + v, 0, 100);
            addGrudge(ctx, g, v * o.share, `${fav.name.toLowerCase()} favorecidos pelo Interior`);
          }
        } else if (P.favor) delete P.favor[g.id];
      }
      // sub-2: the hegemony changes hands (from the last hegemon the group remembers)
      const after = hegemonOf(g);
      const before = g.hegemon ? g.factions.find((f) => f.id === g.hegemon) : undefined;
      if (after) g.hegemon = after.id;
      if (before && after && before.id !== after.id) {
        before.grudge = clamp(before.grudge + R.lostHegemonyGrudge, 0, 100);
        addGrudge(ctx, g, R.lostHegemonyGrudge * before.share, `${before.name.toLowerCase()} perderam a hegemonia`);
        const text = `${st.name}: ${after.name.toLowerCase()} assumem a hegemonia entre ${g.name.toLowerCase()}.`;
        ctx.chronicle('news', [id], text, { group: g.id, faction: after.id }, ctx.isPlayer(id) ? 2 : 1);
        if (ctx.isPlayer(id)) ctx.ticker(text, { kind: 'state', id }, 2, true);
      }
      // sub-2: the latifundia's hegemony angers the peasants a little every year
      if (after && g.type === 'landed') {
        const v = hegemonyFxOf(ctx, id, 'peasantGrudgeYear');
        if (v) for (const p of P.groups) if (p.type === 'peasantry' && !p.banned) addGrudge(ctx, p, v, `${after.name.toLowerCase()} hegemônicos`);
      }
      recomputeIdeals(g, (law) => typeIdeal(g.type, law));
    }
    if (ctx.isPlayer(id)) ensureFactionLeaders(ctx, id);
  }
}

/** sub-4: name the group's leader minister: the group's approval +10, the rival subgroup's grudge +10 */
export function cooptLeader(ctx: Ctx, id: StateId, gid: string, m: Ministry): { ok: boolean; text: string } {
  const st = ctx.s.states[id];
  const P = st?.politics;
  const g = P?.groups.find((x) => x.id === gid);
  const cab = st?.cabinet;
  if (!g || !cab) return { ok: false, text: 'Sem gabinete ou grupo.' };
  ensureFactionLeaders(ctx, id);
  const face = groupFace(ctx, id, g);
  const cid = face?.leader.real ? (face.leader.id as CharacterId) : g.leader;
  const c = cid ? ctx.s.characters[cid] : undefined;
  if (!c || c.died) return { ok: false, text: 'O grupo não tem um líder que possa ser nomeado.' };
  if (Object.values(cab.ministers).includes(c.id)) return { ok: false, text: `${c.name} já é ministro.` };
  const I = loadContent().politics.interior;
  const old = ctx.s.characters[cab.ministers[m]];
  if (old && !old.died) old.role = 'minister';
  cab.ministers[m] = c.id;
  if (m === 'foreign') st.foreignMinister = c.id;
  g.approval = clamp(g.approval + (I?.coopt ?? 10), -100, 100);
  g.coopted = { character: c.id, ministry: m };
  const rival = (g.factions ?? []).find((f) => f.id !== face?.faction.id);
  if (rival) {
    rival.grudge = clamp(rival.grudge + (I?.cooptRival ?? 10), 0, 100);
    addGrudge(ctx, g, (I?.cooptRival ?? 10) * rival.share, `${c.name} cooptado pelo governo`);
  }
  return { ok: true, text: `${c.name}, de ${g.name.toLowerCase()}, assume a pasta.` };
}

// ------------------------------------------------------------------------------------------------ sub-3 the Director

/** faction.create: a new subgroup (a name, a base word, ideals, at most 15% of the group), taken from the others */
export function createFaction(ctx: Ctx, gid: string, spec: { id?: string; name?: string; share?: number; ideals?: Partial<Record<LawId, number>> }): boolean {
  const g = ctx.s.states[gid.split('.')[0]]?.politics?.groups.find((x) => x.id === gid);
  if (!g || !spec.name) return false;
  const fs = (g.factions ??= []);
  if (fs.length >= (rules()?.maxPerGroup ?? 4)) return false;
  const slug = (spec.id ?? spec.name).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) || `f${fs.length}`;
  if (fs.some((f) => f.id === `${g.id}:${slug}`)) return false;
  const share = clamp(spec.share ?? 0.1, 0.02, 0.15);
  for (const f of fs) f.share = r3(f.share * (1 - share));
  const ideals = Object.fromEntries(Object.entries(spec.ideals ?? {}).filter(([l, v]) => typeof v === 'number' && l.length < 40)) as Partial<Record<LawId, number>>;
  fs.push({ ...newFaction(g, { kind: slug, base: { kind: 'law', key: `director:${slug}` }, name: spec.name.slice(0, 60), share, ideals }, share, ctx.s.meta.seed), trend: share });
  normalize(fs);
  return true;
}
/** faction.shift: ±n points of share (at most 10), from or to the others in proportion */
export function shiftFaction(ctx: Ctx, fid: string, points: number): boolean {
  const gid = fid.split(':')[0];
  const g = ctx.s.states[gid.split('.')[0]]?.politics?.groups.find((x) => x.id === gid);
  const f = g?.factions?.find((x) => x.id === fid);
  if (!g || !f) return false;
  const d = clamp(points, -10, 10) / 100;
  f.share = r3(clamp(f.share + d, 0.01, 0.99));
  f.trend = r3((f.trend ?? 0) + d);
  normalize(g.factions!);
  return true;
}
export function renameFaction(ctx: Ctx, fid: string, name: string): boolean {
  const gid = fid.split(':')[0];
  const f = ctx.s.states[gid.split('.')[0]]?.politics?.groups.find((x) => x.id === gid)?.factions?.find((x) => x.id === fid);
  if (!f || !name) return false;
  f.name = name.slice(0, 60);
  return true;
}

/** for the Director's briefing and the views: one line per group with subgroups */
export function factionsLine(ctx: Ctx, id: StateId): string[] {
  const P = ctx.s.states[id]?.politics;
  const out: string[] = [];
  for (const g of P?.groups ?? []) {
    if (!g.factions || g.factions.length < 2) continue;
    const h = hegemonOf(g);
    out.push(`${g.id}: ${g.factions.map((f) => `${f.id.split(':').pop()} "${f.name}" ${Math.round(f.share * 100)}%${f === h ? ' ♛' : ''}`).join(', ')}`);
  }
  return out;
}

