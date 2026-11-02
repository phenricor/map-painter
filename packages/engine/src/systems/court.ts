// Spec 0.16.0 est-1..esc-1: the court — the ruler's public esteem (how the people see the person, apart from the right
// to rule), the reigning family (consort, children, siblings, with births, deaths and marriages), the ties between
// houses, the public agenda and the scandals. Everything is decided here, deterministically; the AI only writes text.
import { rivalsOf } from './rivals';
import { noteDrift } from './review';
import type { Character, CourtState, EsteemMod, GameDate, Ideology, Scandal, StateId } from '@mp/shared';
import { ageAt, dateToIndex, parseYearMonth, sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { Rng } from '../rng';
import { namePool } from './names';
import { deliverEvent, instantiate } from './events';
import { subregionName, subregionOf } from './regions';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
export const MONARCHY_GOVS = ['absolute_monarchy', 'constitutional_monarchy', 'parliamentary_monarchy'];
export const isMonarchy = (ctx: Ctx, id: StateId): boolean => MONARCHY_GOVS.includes(ctx.s.states[id]?.government ?? '');
const pairKey = (a: StateId, b: StateId) => (a < b ? `${a}|${b}` : `${b}|${a}`);

// ------------------------------------------------------------------------------------------------ names
const ROYAL_M = ['Pedro', 'Luís', 'Carlos', 'Fernando', 'Francisco', 'Guilherme', 'Frederico', 'Henrique', 'Jorge', 'Alberto', 'Leopoldo', 'Afonso', 'Miguel', 'João', 'Augusto', 'Maximiliano', 'Oto', 'Rodolfo', 'Alexandre', 'Constantino', 'Vítor', 'Eduardo', 'Filipe', 'Antônio'];
const ROYAL_F = ['Maria', 'Isabel', 'Leopoldina', 'Teresa', 'Carlota', 'Amélia', 'Luísa', 'Vitória', 'Augusta', 'Sofia', 'Alexandra', 'Elisabete', 'Clementina', 'Matilde', 'Adelaide', 'Helena', 'Olga', 'Margarida', 'Josefina', 'Cristina', 'Beatriz', 'Antônia'];
const MUSLIM_M = ['Ahmad', 'Mehmed', 'Abdul', 'Hasan', 'Ali', 'Selim', 'Murad', 'Yusuf', 'Ismail', 'Omar'];
const EAST_M = ['Wei', 'Jun', 'Hiroshi', 'Taro', 'Minh', 'Chen', 'Kenji', 'Long'];
const MUSLIM_F = ['Fátima', 'Aixa', 'Zainab', 'Khadija', 'Mihrimah', 'Esma', 'Adile', 'Nur', 'Leila'];
const EAST_F = ['Mei', 'Lan', 'Hua', 'Yoko', 'Sachiko', 'Kazu', 'Ling', 'Yuki'];

const CHRISTIAN = ['catholic', 'protestant', 'orthodox', 'anglican', 'lutheran', 'calvinist', 'coptic'];
/** royal houses marry within a faith (the Christian churches marry across, at a price in esteem) */
export const faithGroup = (religion: string): string => (CHRISTIAN.includes(religion) ? 'christian' : religion);

function royalName(culture: string, religion: string, sex: 'm' | 'f', rng: Rng): string {
  const christian = CHRISTIAN.includes(religion);
  if (christian) return rng.pick(sex === 'm' ? ROYAL_M : ROYAL_F);
  const muslim = ['sunni', 'shia', 'ibadi'].includes(religion);
  if (sex === 'm') {
    const pool = namePool(culture);
    return rng.pick(pool === namePool('__none__') ? (muslim ? MUSLIM_M : EAST_M) : pool.first);
  }
  return rng.pick(muslim ? MUSLIM_F : EAST_F);
}

// ------------------------------------------------------------------------------------------------ the court
export function courtOf(ctx: Ctx, id: StateId): CourtState {
  const st = ctx.s.states[id];
  if (!st.court) {
    st.court = { esteem: 50, mods: [] };
    st.court.esteem = Math.round(esteemParts(ctx, id).target);
  }
  return st.court;
}

/** fam-1: who gets a family — a monarchy among the great and secondary powers, the player, or one the content names */
export function wantsFamily(ctx: Ctx, id: StateId): boolean {
  const st = ctx.s.states[id];
  if (!st || st.dead || !isMonarchy(ctx, id) || st.flags.rebel || st.flags.native !== undefined || st.tier === 'insurgent') return false;
  if (ctx.content.court.families[id]?.ruler === st.ruler) return true;
  return ctx.isPlayer(id) || ctx.bal.court.familyTiers.includes(st.tier);
}

export const isRoyal = (c: Character | undefined): c is Character => !!c && c.role === 'royal';
const alive = (c: Character | undefined): c is Character => !!c && !c.died;

/** the living family at this court (not the ruler); the heir counts when he is the ruler's child or sibling */
export function courtFamily(ctx: Ctx, id: StateId): Character[] {
  const st = ctx.s.states[id];
  const out: Character[] = [];
  // a fallen dynasty is no longer the court (the republic's president has no court family)
  if (!st || !isMonarchy(ctx, id)) return out;
  for (const cid of sortedIds(ctx.s.characters)) {
    const c = ctx.s.characters[cid];
    if (c.died || c.state !== id || cid === st.ruler) continue;
    // the royals, the heir, and the ruler's parent or consort who hold an office (a regent mother)
    const ruler = ctx.s.characters[st.ruler];
    if (c.role === 'royal' || (cid === st.heir && c.house) || (ruler && (cid === ruler.parent || cid === ruler.spouse))) out.push(c);
  }
  return out.sort((a, b) => dateToIndex(a.born) - dateToIndex(b.born) || (a.id < b.id ? -1 : 1));
}

/** fam-2: born into this house, living at another court */
export function abroadOf(ctx: Ctx, id: StateId): Character[] {
  const out: Character[] = [];
  for (const cid of sortedIds(ctx.s.characters)) {
    const c = ctx.s.characters[cid];
    if (!c.died && c.house === id && c.state !== id && (c.role === 'royal' || c.role === 'ruler')) out.push(c);
  }
  return out;
}

export function spouseOf(ctx: Ctx, cid: string | undefined): Character | undefined {
  const c = cid ? ctx.s.characters[cid] : undefined;
  const sp = c?.spouse ? ctx.s.characters[c.spouse] : undefined;
  return alive(sp) ? sp : undefined;
}

const kidsIndex = new WeakMap<object, { sig: string; byParent: Map<string, string[]> }>();
export function childrenOf(ctx: Ctx, cid: string): Character[] {
  // 0.17.3: an index of parent → children, rebuilt when characters are added or removed (or the month turns); the
  // living are filtered at the call, in id order as before
  const chars = ctx.s.characters;
  const ids = Object.keys(chars);
  const sig = `${ctx.turn}:${ids.length}:${ids[ids.length - 1] ?? ''}`;
  let idx = kidsIndex.get(chars);
  if (!idx || idx.sig !== sig) {
    const byParent = new Map<string, string[]>();
    for (const id of sortedIds(chars)) {
      const p = chars[id].parent;
      if (p) byParent.set(p, [...(byParent.get(p) ?? []), id]);
    }
    idx = { sig, byParent };
    kidsIndex.set(chars, idx);
  }
  const out: Character[] = [];
  for (const id of idx.byParent.get(cid) ?? []) {
    const c = chars[id];
    if (c && !c.died && c.parent === cid) out.push(c);
  }
  return out.sort((a, b) => dateToIndex(a.born) - dateToIndex(b.born));
}

/** pt-BR: what the person is to the ruler of `id` */
export function relationLabel(ctx: Ctx, id: StateId, c: Character): string {
  const st = ctx.s.states[id];
  const ruler = ctx.s.characters[st.ruler];
  const f = c.sex === 'f';
  if (ruler && c.spouse === ruler.id) return f ? 'Consorte' : 'Príncipe consorte';
  if (ruler && c.parent === ruler.id) return f ? 'Filha' : 'Filho';
  if (ruler && c.id === ruler.parent) return f ? 'Mãe' : 'Pai';
  if (ruler?.parent && ruler.parent === ctx.s.characters[c.spouse ?? '']?.id) return f ? 'Mãe' : 'Pai';
  if (ruler?.parent && c.parent === ruler.parent) return f ? 'Irmã' : 'Irmão';
  const sp = c.spouse ? ctx.s.characters[c.spouse] : undefined;
  if (sp && ruler && sp.parent === ruler.id) return f ? 'Nora' : 'Genro';
  if (sp && ruler?.parent && sp.parent === ruler.parent) return f ? 'Cunhada' : 'Cunhado';
  if (ruler?.parent && c.parent && ctx.s.characters[c.parent]?.parent === ruler.parent) return f ? 'Sobrinha' : 'Sobrinho';
  if (ruler && c.parent && ctx.s.characters[c.parent]?.parent === ruler.id) return f ? 'Neta' : 'Neto';
  return f ? 'Parente' : 'Parente';
}

// ------------------------------------------------------------------------------------------------ making people
interface RoyalSpec {
  state: StateId;
  house?: StateId;
  name?: string;
  sex: 'm' | 'f';
  born: GameDate;
  parent?: string;
  spouse?: string;
}

/** 0.8.1 one name, one person: a generated royal never takes a living person's name (the save's loader would rename
 *  it, and the replay after a load would part from the one without) */
function freshRoyalName(ctx: Ctx, home: { name: string; shortName?: string }, culture: string, religion: string, sex: 'm' | 'f', rng: Rng): string {
  const taken = new Set<string>();
  for (const c of Object.values(ctx.s.characters)) if (!c.died) taken.add(c.name);
  let first = royalName(culture, religion, sex, rng);
  for (let k = 0; k < 8 && taken.has(first); k++) first = royalName(culture, religion, sex, rng);
  if (!taken.has(first)) return first;
  const of = `${first} de ${home.shortName ?? home.name}`;
  if (!taken.has(of)) return of;
  for (const n of ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII']) if (!taken.has(`${of} ${n}`)) return `${of} ${n}`;
  return `${of} ${ctx.uid('n')}`;
}

function makeRoyal(ctx: Ctx, spec: RoyalSpec, rng: Rng): Character {
  const home = ctx.s.states[spec.house ?? spec.state] ?? ctx.s.states[spec.state];
  const culture = home.primaryCulture;
  const religion = home.stateReligion;
  const id = ctx.uid('CHAR_ROY').toUpperCase();
  const ideology: Ideology = rng.pick(['conservative', 'liberal', 'reactionary', 'nationalist', 'clerical'] as Ideology[]);
  const name = spec.name ?? freshRoyalName(ctx, home, culture, religion, spec.sex, rng);
  const c: Character = {
    id,
    name,
    born: spec.born,
    state: spec.state,
    role: 'royal',
    traits: [rng.pick(['pious', 'proud', 'charismatic', 'cautious', 'ambitious', 'scholar', 'stubborn', 'honest', 'cosmopolitan'])],
    ideology,
    religion,
    culture,
    competence: { admin: 1 + rng.int(5), diplo: 1 + rng.int(5), mil: 1 + rng.int(5) },
    health: Math.round(rng.range(55, 95)),
    persona: `${name}, da casa reinante de ${home.name}.`,
    memory: [],
    opinionOf: {},
    historical: false,
    sex: spec.sex,
    house: spec.house,
    parent: spec.parent,
    spouse: spec.spouse,
  };
  ctx.s.characters[id] = c;
  return c;
}

const bornAt = (year: number, month: number): GameDate => ({ year, month: clamp(month, 1, 12) as GameDate['month'] });
const sexOf = (c: Character | undefined): 'm' | 'f' => (c?.sex === 'f' ? 'f' : 'm');

function marry(a: Character, b: Character): void {
  a.spouse = b.id;
  b.spouse = a.id;
}

/** fam-1: the content's historical families first (they may live at other courts), then the generated ones */
export function seedCourts(ctx: Ctx): void {
  if (ctx.s.worldFlags.court_seeded !== undefined) return;
  ctx.s.worldFlags.court_seeded = ctx.turn;
  const fams = ctx.content.court.families;
  for (const id of Object.keys(fams).sort()) {
    const st = ctx.s.states[id];
    if (!st || st.dead || st.ruler !== fams[id].ruler || !ctx.s.characters[st.ruler]) continue;
    seedFromContent(ctx, id);
  }
  for (const id of ctx.liveStates()) if (wantsFamily(ctx, id)) seedFamily(ctx, id);
  // the esteem starts at its target, family included
  for (const id of ctx.liveStates()) courtOf(ctx, id).esteem = Math.round(esteemParts(ctx, id).target);
}

function seedFromContent(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const court = courtOf(ctx, id);
  court.seeded = true;
  const ruler = ctx.s.characters[st.ruler];
  ruler.house ??= id;
  ruler.parent ??= `${ruler.id}#P`;
  const rng = new Rng(`${ctx.s.meta.seed}/family/${id}`);
  for (const m of ctx.content.court.families[id].members) {
    // a member already in the game (by id, or a living person of the same name: the regent, a minister) is linked, not copied
    const same = !m.existing && m.name ? Object.values(ctx.s.characters).find((c) => !c.died && c.name === m.name && (c.state === id || c.state === m.livesIn)) : undefined;
    const existing = m.existing ?? same?.id;
    if (existing) {
      const c = ctx.s.characters[existing];
      if (!c) continue;
      c.house ??= m.house ?? id;
      if (m.rel === 'child') c.parent = ruler.id;
      else if (m.rel === 'sibling') c.parent = ruler.parent;
      else if (m.rel === 'parent') ruler.parent = c.id;
      else if (m.rel === 'consort') marry(c, ruler);
      continue;
    }
    if (!m.name || !m.born) continue;
    const born = parseYearMonth(m.born);
    const lives = m.livesIn && ctx.s.states[m.livesIn] && !ctx.s.states[m.livesIn].dead ? m.livesIn : id;
    const house = m.house ?? id;
    const parent = m.rel === 'child' ? ruler.id : m.rel === 'sibling' ? ruler.parent : undefined;
    const c = makeRoyal(ctx, { state: lives, house, name: m.name, sex: m.sex ?? 'f', born, parent }, rng);
    // the content's members are real people
    c.historical = true;
    if (m.rel === 'consort') marry(c, ruler);
    if (m.rel === 'parent') ruler.parent = c.id;
    if (m.spouseOfRuler && lives === m.spouseOfRuler) {
      const other = ctx.s.characters[ctx.s.states[lives].ruler];
      if (other && !other.spouse) {
        marry(c, other);
        other.house ??= lives;
        // the other court's children are hers too
        courtOf(ctx, lives).seeded = true;
      }
    }
    const parentOf = (m as { royalParentOf?: string }).royalParentOf;
    if (parentOf && ctx.s.states[parentOf]) c.parent = ctx.s.states[parentOf].ruler;
  }
  fixHeir(ctx, id);
}

/** fam-1: a generated family: a consort (most rulers past twenty are married), the children of the marriage that
 *  survived, and a few siblings; the heir already in the game stays the eldest son */
export function seedFamily(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const court = courtOf(ctx, id);
  if (court.seeded) return;
  court.seeded = true;
  const ruler = ctx.s.characters[st.ruler];
  if (!ruler || ruler.died) return;
  const b = ctx.bal.court;
  const rng = new Rng(`${ctx.s.meta.seed}/family/${id}/${ruler.id}`);
  ruler.house ??= id;
  ruler.parent ??= `${ruler.id}#P`;
  const age = ageAt(ruler.born, ctx.date);
  const heir = st.heir ? ctx.s.characters[st.heir] : undefined;
  const heirAge = heir && !heir.died ? ageAt(heir.born, ctx.date) : undefined;
  const heirIsChild = heir && heirAge !== undefined && heirAge <= age - 16;
  if (heir && heirAge !== undefined) {
    heir.house ??= id;
    heir.parent = heirIsChild ? ruler.id : ruler.parent;
  }
  // siblings
  const nSib = rng.int(b.siblingsMax + 1);
  for (let k = 0; k < nSib; k++) {
    const y = ruler.born.year + Math.round(rng.range(-8, 10));
    if (y >= ctx.date.year) continue;
    makeRoyal(ctx, { state: id, house: id, sex: rng.chance(0.5) ? 'm' : 'f', born: bornAt(y, 1 + rng.int(12)), parent: ruler.parent }, rng);
  }
  if (ruler.spouse || age < 20 || !rng.chance(b.marriedAtStart)) return;
  // the consort: of another reigning house of the same faith, or of the high nobility at home
  const female = sexOf(ruler) === 'm';
  const cAge = female ? Math.max(b.fertileFrom, age - Math.round(rng.range(0, 10))) : age + Math.round(rng.range(0, 6));
  const houses = ctx.liveStates().filter((x) => x !== id && isMonarchy(ctx, x) && faithGroup(ctx.s.states[x].stateReligion) === faithGroup(st.stateReligion) && !ctx.s.states[x].flags.rebel);
  const house = houses.length && rng.chance(0.55) ? rng.pick(houses) : undefined;
  const consort = makeRoyal(ctx, { state: id, house, sex: female ? 'f' : 'm', born: bornAt(ctx.date.year - cAge, 1 + rng.int(12)) }, rng);
  marry(consort, ruler);
  // the children: a birth a year with the usual chance while the mother is fertile, after the heir if he is a son
  const mother = female ? consort : ruler;
  const wedYear = Math.max(mother.born.year + b.fertileFrom + 2, ctx.date.year - 25);
  const fromYear = heirIsChild && heir ? Math.max(wedYear, heir.born.year + 1) : wedYear;
  let n = heirIsChild ? 1 : 0;
  for (let y = fromYear; y < ctx.date.year && n < b.childrenMaxGen; y++) {
    if (y - mother.born.year > b.fertileAge) break;
    if (!rng.chance(b.birthChance)) continue;
    // the children who did not survive infancy are not kept
    if (rng.chance(b.childMortality * b.childAge)) continue;
    makeRoyal(ctx, { state: id, house: id, sex: rng.chance(0.5) ? 'm' : 'f', born: bornAt(y, 1 + rng.int(12)), parent: ruler.id }, rng);
    n++;
  }
  fixHeir(ctx, id);
}

/** fam-1: the heir by the rule of succession — the ruler's sons by age (then the daughters where they may reign);
 *  without children, the heir in place (a brother, a nephew) */
export function fixHeir(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  if (!isMonarchy(ctx, id)) return;
  const ruler = ctx.s.characters[st.ruler];
  if (!ruler) return;
  const chosen = st.flags.heir_designated;
  if (typeof chosen === 'string' && chosen === st.heir && ctx.s.characters[chosen] && !ctx.s.characters[chosen].died) return;
  const rule = ctx.content.court.succession[id] ?? (faithGroup(st.stateReligion) === 'christian' ? 'male_pref' : 'male');
  const kids = childrenOf(ctx, ruler.id).filter((c) => c.state === id || c.id === st.heir);
  const sons = kids.filter((c) => c.sex !== 'f');
  const daughters = kids.filter((c) => c.sex === 'f');
  const next = sons[0] ?? (rule === 'male_pref' ? daughters[0] : undefined);
  if (!next) {
    const cur = st.heir ? ctx.s.characters[st.heir] : undefined;
    if (cur && !cur.died) return;
    // a brother, then (where women may reign) a sister
    const sibs = ruler.parent ? childrenOf(ctx, ruler.parent).filter((c) => c.id !== ruler.id && c.state === id) : [];
    const sib = sibs.find((c) => c.sex !== 'f') ?? (rule === 'male_pref' ? sibs[0] : undefined);
    if (sib) setHeir(ctx, id, sib);
    return;
  }
  if (st.heir !== next.id) setHeir(ctx, id, next);
}

function setHeir(ctx: Ctx, id: StateId, c: Character): void {
  const st = ctx.s.states[id];
  const prev = st.heir ? ctx.s.characters[st.heir] : undefined;
  if (prev && !prev.died && prev.id !== c.id && prev.house) prev.role = 'royal';
  st.heir = c.id;
  c.role = 'heir';
}

/** the heir is the ruler's own child */
export function directHeir(ctx: Ctx, id: StateId): boolean {
  const st = ctx.s.states[id];
  const h = st.heir ? ctx.s.characters[st.heir] : undefined;
  return !!h && !h.died && h.parent === st.ruler;
}

// ------------------------------------------------------------------------------------------------ esteem
export interface EsteemPart {
  key: string;
  text: string;
  value: number;
  note?: string;
}

const povertyMemo = new WeakMap<Ctx, Map<StateId, number>>();
function meanPoverty(ctx: Ctx, id: StateId): number {
  let m = povertyMemo.get(ctx);
  if (!m) {
    m = new Map();
    const sum = new Map<StateId, [number, number]>();
    for (const pid of ctx.provinceIds()) {
      const p = ctx.s.provinces[pid];
      const x = sum.get(p.owner) ?? [0, 0];
      x[0] += (p.poverty ?? 0) * p.population;
      x[1] += p.population;
      sum.set(p.owner, x);
    }
    for (const [k, [a, b]] of sum) m.set(k, b ? a / b : 0);
    povertyMemo.set(ctx, m);
  }
  return m.get(id) ?? 0;
}

/** what a fading part is worth now */
export const modNow = (ctx: Ctx, m: EsteemMod): number => (m.until <= ctx.turn ? 0 : m.value * Math.min(1, (m.until - ctx.turn) / Math.max(1, m.until - m.turn)));

/** est-1: the target of the esteem, in named parts (the screen shows exactly these) */
export function esteemParts(ctx: Ctx, id: StateId): { parts: EsteemPart[]; target: number } {
  const st = ctx.s.states[id];
  const b = ctx.bal.court;
  const parts: EsteemPart[] = [];
  const add = (key: string, text: string, value: number, note?: string) => {
    if (Math.abs(value) >= 0.5) parts.push({ key, text, value: r1(value), note });
  };
  add('base', 'Base', b.base[st.government] ?? 50, govNote(st.government));
  if (st.warExhaustion > 0) add('cansaco', 'Cansaço da guerra', -st.warExhaustion / b.exhaustionDiv);
  const ruler = ctx.s.characters[st.ruler];
  if (ruler && isMonarchy(ctx, id)) {
    const sp = spouseOf(ctx, ruler.id);
    const kids = childrenOf(ctx, ruler.id).filter((c) => c.state === id);
    const fam = (sp ? b.married : 0) + Math.min(kids.length, b.childrenMax) * b.perChild;
    if (fam) add('familia', 'Família', fam, `${sp ? `${sp.name}` : 'sem consorte'}${kids.length ? ` · ${kids.length} ${kids.length === 1 ? 'filho' : 'filhos'}` : ''}`);
    if (!directHeir(ctx, id) && ageAt(ruler.born, ctx.date) >= 25) add('herdeiro', 'Sem herdeiro direto', -b.noHeir);
  }
  const pov = meanPoverty(ctx, id);
  if (pov > b.povertyFrom) add('pobreza', 'Pobreza', -(pov - b.povertyFrom) / b.povertyDiv, `média do país ${Math.round(pov)}`);
  const pop = ctx.population(id);
  if (st.shockDeaths && pop > 0) add('flagelos', 'Epidemias e fome', -clamp((st.shockDeaths / pop) * 200, 0, 6), `${Math.round(st.shockDeaths)} mil mortos no ano`);
  if (ruler) {
    const age = ageAt(ruler.born, ctx.date);
    if (age >= b.oldAge) add('idade', 'Idade do governante', -b.oldPenalty, `${age} anos`);
    if (ruler.health < b.sickBelow) add('saude', 'Saúde do governante', -b.sickPenalty);
  }
  for (const m of st.court?.mods ?? []) {
    const v = modNow(ctx, m);
    if (Math.abs(v) >= 0.5) parts.push({ key: m.key, text: m.text, value: r1(v) });
  }
  const target = clamp(parts.reduce((t, p) => t + p.value, 0), 0, 100);
  return { parts, target };
}

function govNote(g: string): string {
  return g === 'republic' ? 'república' : g === 'dictatorship' ? 'ditadura' : g === 'theocracy' ? 'teocracia' : g === 'absolute_monarchy' ? 'monarquia absoluta' : 'monarquia constitucional';
}

export function esteemWord(v: number): string {
  return v >= 75 ? 'adorado' : v >= 60 ? 'querido' : v >= 45 ? 'respeitado' : v >= 30 ? 'tolerado' : v >= 15 ? 'malquisto' : 'odiado';
}

/** a fading part of the esteem (agenda, scandal, a birth, a war) */
export function addEsteemMod(ctx: Ctx, id: StateId, key: string, text: string, value: number, months: number = ctx.bal.court.modMonths): void {
  const st = ctx.s.states[id];
  if (!st || !value) return;
  const court = courtOf(ctx, id);
  court.mods = court.mods.filter((m) => m.until > ctx.turn && m.key !== key);
  court.mods.push({ key, text, value: r1(value), turn: ctx.turn, until: ctx.turn + months });
}

// ------------------------------------------------------------------------------------------------ monthly
export function courtMonthly(ctx: Ctx): void {
  seedCourts(ctx);
  const b = ctx.bal.court;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.flags.rebel) continue;
    if (!st.court?.seeded && wantsFamily(ctx, id)) seedFamily(ctx, id);
    const court = courtOf(ctx, id);
    court.mods = court.mods.filter((m) => m.until > ctx.turn);
    const ep = esteemParts(ctx, id);
    const d = ep.target - court.esteem;
    const before = court.esteem;
    court.esteem = r1(clamp(court.esteem + Math.sign(d) * Math.min(Math.abs(d), b.esteemStep), 0, 100));
    if (ctx.isPlayer(id)) noteDrift(ctx, 'esteem', court.esteem - before, Object.fromEntries(ep.parts.map((p) => [p.text, p.value])));
    court.log = [...(court.log ?? []), court.esteem].slice(-12);
    // what the esteem does
    // (the legitimacy: a part of its target, in legitimacyBreakdown)
    if (court.esteem <= b.esteemLow) {
      const goal = isMonarchy(ctx, id) ? 'republic' : 'restoration';
      for (const mid of st.movements) {
        const mv = ctx.s.movements[mid];
        if (mv && mv.goal === goal) mv.strength = clamp(mv.strength + b.movementUp, 0, 100);
      }
    }
    if (court.away && court.away <= ctx.turn) delete court.away;
  }
  if (ctx.date.month === 1) courtYearly(ctx);
}

// ------------------------------------------------------------------------------------------------ yearly
function courtYearly(ctx: Ctx): void {
  const b = ctx.bal.court;
  const rng = ctx.rng('court');
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (!st.court?.seeded || !isMonarchy(ctx, id)) continue;
    const ruler = ctx.s.characters[st.ruler];
    if (!ruler || ruler.died) continue;
    // children who do not survive infancy
    for (const c of courtFamily(ctx, id)) {
      if (ageAt(c.born, ctx.date) < b.childAge && rng.chance(b.childMortality)) {
        c.died = { ...ctx.date };
        onRoyalDeath(ctx, c, 'morre ainda criança');
      }
    }
    // a birth to the ruling couple
    const sp = spouseOf(ctx, ruler.id);
    const mother = sp && sexOf(ruler) === 'm' ? sp : sp ? ruler : undefined;
    if (sp && mother) {
      const mAge = ageAt(mother.born, ctx.date);
      if (mAge >= b.fertileFrom && mAge <= b.fertileAge && rng.chance(b.birthChance)) birth(ctx, id, ruler, rng);
    }
    // scandals
    scandalYearly(ctx, id, rng);
    // the AI marries its princes and princesses; the player is offered suitors
    if (ctx.isPlayer(id)) ensureSuitors(ctx, id);
    else if (ctx.turn >= 12) aiMarriages(ctx, id, rng);
    if (!ctx.isPlayer(id)) aiAgenda(ctx, id);
  }
  leakYearly(ctx, rng);
  recomputeTies(ctx);
  pruneRoyals(ctx);
}

function birth(ctx: Ctx, id: StateId, ruler: Character, rng: Rng): void {
  const st = ctx.s.states[id];
  const hadDirect = directHeir(ctx, id);
  const sex = rng.chance(0.5) ? 'm' : 'f';
  const c = makeRoyal(ctx, { state: id, house: id, sex, born: { ...ctx.date }, parent: ruler.id }, rng);
  fixHeir(ctx, id);
  const heirNow = st.heir === c.id;
  addEsteemMod(ctx, id, `birth:${c.id}`, `Nascimento de ${c.name}`, heirNow && !hadDirect ? 6 : 3, 18);
  const what = heirNow ? `nasce o herdeiro, ${c.name}` : `nasce ${sex === 'f' ? 'a princesa' : 'o príncipe'} ${c.name}`;
  ctx.chronicle('court', [id], `${st.name}: ${what}.`, { birth: c.id, heir: heirNow }, heirNow ? 2 : 1);
  if (ctx.isPlayer(id)) ctx.ticker(`Na corte, ${what}.`, { kind: 'state', id }, 2, heirNow);
}

/** a royal died: the heir, the ties and a short mourning */
export function onRoyalDeath(ctx: Ctx, c: Character, cause = 'morre'): void {
  const id = c.state;
  const st = ctx.s.states[id];
  if (!st || st.dead) return;
  if (st.heir === c.id) st.heir = undefined;
  fixHeir(ctx, id);
  if (c.house && c.house !== id) recomputeTies(ctx);
  const near = c.spouse === st.ruler || c.parent === st.ruler;
  if (near) {
    addEsteemMod(ctx, id, `mourning:${c.id}`, `Luto por ${c.name}`, 3, 6);
    ctx.chronicle('court', [id], `${st.name}: ${c.name} ${cause}.`, { death: c.id }, 1);
    if (ctx.isPlayer(id)) ctx.ticker(`Luto na corte: ${c.name} ${cause}.`, { kind: 'state', id }, 2);
  }
}

/** after a succession: the new ruler's family and heir; the esteem starts halfway back to the middle */
export function afterSuccession(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  if (!st.court) return;
  st.court.esteem = r1(50 + (st.court.esteem - 50) / 2);
  st.court.mods = st.court.mods.filter((m) => m.key.startsWith('war'));
  const ruler = ctx.s.characters[st.ruler];
  if (ruler) {
    ruler.house ??= id;
    ruler.parent ??= `${ruler.id}#P`;
  }
  fixHeir(ctx, id);
}

// ------------------------------------------------------------------------------------------------ ties (fam-2)
export function recomputeTies(ctx: Ctx): void {
  const ties: Record<string, string> = {};
  for (const cid of sortedIds(ctx.s.characters)) {
    const c = ctx.s.characters[cid];
    if (c.died || !c.house || c.house === c.state) continue;
    const a = ctx.s.states[c.house];
    const b = ctx.s.states[c.state];
    if (!a || !b || a.dead || b.dead || !MONARCHY_GOVS.includes(a.government) || !MONARCHY_GOVS.includes(b.government)) continue;
    const k = pairKey(c.house, c.state);
    ties[k] ??= cid;
  }
  ctx.s.diplomacy.ties = ties;
}

export function tieBetween(ctx: Ctx, a: StateId, b: StateId): Character | undefined {
  const cid = ctx.s.diplomacy.ties?.[pairKey(a, b)];
  const c = cid ? ctx.s.characters[cid] : undefined;
  return alive(c) ? c : undefined;
}

// ------------------------------------------------------------------------------------------------ marriages (fam-3)
/** unmarried princes and princesses of `id` of marrying age (the ruler too, if unmarried) */
export function eligible(ctx: Ctx, id: StateId, minAge = ctx.bal.court.marriageAge): Character[] {
  const st = ctx.s.states[id];
  const out: Character[] = [];
  const ruler = ctx.s.characters[st.ruler];
  if (ruler && !ruler.died && isMonarchy(ctx, id) && !spouseOf(ctx, ruler.id) && ageAt(ruler.born, ctx.date) >= minAge && ageAt(ruler.born, ctx.date) <= 60) out.push(ruler);
  for (const c of courtFamily(ctx, id)) {
    const age = ageAt(c.born, ctx.date);
    if (!c.house || spouseOf(ctx, c.id) || age < minAge || age > (c.sex === 'f' ? 38 : 45)) continue;
    // the ruler's parents and their generation do not marry again
    if (ruler && (c.id === ruler.parent || c.spouse === ruler.parent || ageAt(c.born, ctx.date) > ageAt(ruler.born, ctx.date) + 14)) continue;
    out.push(c);
  }
  return out;
}

export interface Suitor {
  id: string;
  name: string;
  house: StateId | 'noble';
  age: number;
  effects: { text: string; value: number }[];
}

/** fam-3: the suitors for one of ours, with the effects the engine computes */
export function suitorsFor(ctx: Ctx, id: StateId, ourId: string): Suitor[] {
  const st = ctx.s.states[id];
  const our = ctx.s.characters[ourId];
  if (!our) return [];
  const b = ctx.bal.court;
  const ourAge = ageAt(our.born, ctx.date);
  const want = sexOf(our) === 'm' ? 'f' : 'm';
  const out: Suitor[] = [];
  for (const h of ctx.liveStates()) {
    if (h === id || !isMonarchy(ctx, h) || ctx.atWarWith(id, h) || faithGroup(ctx.s.states[h].stateReligion) !== faithGroup(st.stateReligion)) continue;
    for (const c of eligible(ctx, h, b.marriageAge - 2)) {
      if (sexOf(c) !== want || c.id === ctx.s.states[h].ruler || ctx.s.states[h].heir === c.id) continue;
      const age = ageAt(c.born, ctx.date);
      if (Math.abs(age - ourAge) > 12) continue;
      const fx: { text: string; value: number }[] = [{ text: `relação com ${ctx.stateName(h)}`, value: b.marriageRelation }];
      if (ctx.s.states[h].stateReligion !== st.stateReligion) fx.push({ text: 'outra religião', value: -b.otherReligion });
      else fx.push({ text: 'estima', value: 2 });
      if (c.culture === st.primaryCulture) fx.push({ text: 'mesma cultura', value: b.ownCulture });
      if (rivalsOf(ctx, id).includes(h)) fx.push({ text: 'casa rival', value: -4 });
      if (tieBetween(ctx, id, h)) fx.push({ text: 'já há laço', value: -1 });
      out.push({ id: c.id, name: c.name, house: h, age, effects: fx });
    }
  }
  out.sort((a, b2) => sumFx(b2) - sumFx(a) || (a.id < b2.id ? -1 : 1));
  const top = out.slice(0, 4);
  top.push({ id: 'noble', name: 'Um nobre do país', house: 'noble', age: ourAge, effects: [{ text: 'estima', value: b.ownCulture * 2 }, { text: 'sem laço externo', value: 0 }, { text: 'legitimidade', value: -3 }] });
  return top;
}
const sumFx = (s: Suitor) => s.effects.filter((e) => e.text.startsWith('estima') || e.text.startsWith('relação')).reduce((t, e) => t + e.value, 0);

/** the player always has someone to choose from: a suitor at a few friendly courts of the same faith */
function ensureSuitors(ctx: Ctx, id: StateId): void {
  const ours = eligible(ctx, id, ctx.bal.court.marriageAge - 1);
  if (!ours.length) return;
  const rng = new Rng(`${ctx.s.meta.seed}/suitors/${id}/${ctx.date.year}`);
  for (const our of ours.slice(0, 2)) {
    if (suitorsFor(ctx, id, our.id).length >= 4) continue;
    const want = sexOf(our) === 'm' ? 'f' : 'm';
    const courts = ctx
      .liveStates()
      .filter((h) => h !== id && isMonarchy(ctx, h) && !ctx.atWarWith(id, h) && ctx.s.states[h].tier !== 'insurgent' && ctx.s.states[h].flags.native === undefined && faithGroup(ctx.s.states[h].stateReligion) === faithGroup(ctx.s.states[id].stateReligion))
      .sort((a, b) => ctx.relation(id, b) - ctx.relation(id, a) + (ctx.s.states[b].stateReligion === ctx.s.states[id].stateReligion ? 30 : 0) - (ctx.s.states[a].stateReligion === ctx.s.states[id].stateReligion ? 30 : 0) || (a < b ? -1 : 1))
      .slice(0, 3);
    for (const h of courts) {
      const hr = ctx.s.characters[ctx.s.states[h].ruler];
      const age = Math.max(ctx.bal.court.marriageAge - 1, ageAt(our.born, ctx.date) + Math.round(rng.range(-4, 4)));
      makeRoyal(ctx, { state: h, house: h, sex: want, born: bornAt(ctx.date.year - age, 1 + rng.int(12)), parent: hr?.id }, rng);
    }
  }
}

/** fam-3: the player picks the match; the marriage is then negotiated with that house (a dynastic marriage) */
export function setMatch(ctx: Ctx, id: StateId, ours: string, theirs: string): string | null {
  const our = ctx.s.characters[ours];
  if (!our || our.died || !eligible(ctx, id, ctx.bal.court.marriageAge - 2).some((c) => c.id === ours)) return 'Essa pessoa não pode casar agora.';
  const court = courtOf(ctx, id);
  if (theirs === 'noble') {
    const rng = new Rng(`${ctx.s.meta.seed}/noble/${ours}`);
    const age = ageAt(our.born, ctx.date);
    const sp = makeRoyal(ctx, { state: id, sex: sexOf(our) === 'm' ? 'f' : 'm', born: bornAt(ctx.date.year - age, 1 + rng.int(12)) }, rng);
    marry(our, sp);
    ctx.s.states[id].legitimacy = clamp(ctx.s.states[id].legitimacy - 3, 0, 100);
    addEsteemMod(ctx, id, `wedding:${our.id}`, `Casamento de ${our.name}`, ctx.bal.court.ownCulture * 2, 18);
    ctx.chronicle('court', [id], `${ctx.stateName(id)}: ${our.name} casa-se com ${sp.name}, da nobreza do país.`, { wedding: our.id }, 1);
    return null;
  }
  const their = ctx.s.characters[theirs];
  if (!their || their.died || spouseOf(ctx, theirs) || !isMonarchy(ctx, their.state)) return 'Esse pretendente não está disponível.';
  court.match = { ours, theirs, house: their.state, turn: ctx.turn };
  return null;
}

/** called when a dynastic marriage is concluded between two states: the chosen match, else the best pair */
export function celebrateMarriage(ctx: Ctx, a: StateId, b: StateId): string | undefined {
  const pick = (): [Character, Character] | undefined => {
    for (const [x, y] of [
      [a, b],
      [b, a],
    ] as const) {
      const m = ctx.s.states[x]?.court?.match;
      if (m && m.house === y) {
        const o = ctx.s.characters[m.ours];
        const t = ctx.s.characters[m.theirs];
        if (alive(o) && alive(t) && !spouseOf(ctx, o.id) && !spouseOf(ctx, t.id)) return [o, t];
      }
    }
    const A = eligible(ctx, a, ctx.bal.court.marriageAge - 2);
    const B = eligible(ctx, b, ctx.bal.court.marriageAge - 2);
    for (const x of A) {
      const y = B.find((c) => sexOf(c) !== sexOf(x) && Math.abs(ageAt(c.born, ctx.date) - ageAt(x.born, ctx.date)) <= 14);
      if (y) return [x, y];
    }
    return undefined;
  };
  const pair = pick();
  if (!pair) return undefined;
  const [x, y] = pair;
  marry(x, y);
  // the bride goes to the groom's court, unless she reigns or will reign
  const [bride, groom] = sexOf(x) === 'f' ? [x, y] : [y, x];
  const reigns = (c: Character) => ctx.s.states[c.state]?.ruler === c.id || ctx.s.states[c.state]?.heir === c.id;
  if (!reigns(bride)) bride.state = groom.state;
  else if (!reigns(groom)) groom.state = bride.state;
  for (const s of [a, b]) {
    const m = ctx.s.states[s]?.court?.match;
    if (m && (m.ours === x.id || m.ours === y.id)) delete ctx.s.states[s].court!.match;
    addEsteemMod(ctx, s, `wedding:${s === a ? x.id : y.id}`, `Casamento de ${(x.state === s || x.house === s ? x : y).name}`, 4, 18);
    fixHeir(ctx, s);
  }
  recomputeTies(ctx);
  const text = `${x.name} (${ctx.stateName(x.house ?? a)}) casa-se com ${y.name} (${ctx.stateName(y.house ?? b)}).`;
  ctx.chronicle('court', [a, b], text, { wedding: [x.id, y.id] }, 2);
  return text;
}

function aiMarriages(ctx: Ctx, id: StateId, rng: Rng): void {
  if (!ctx.s.states[id].court?.seeded) return;
  for (const c of eligible(ctx, id)) {
    if (c.id === ctx.s.states[id].ruler && ageAt(c.born, ctx.date) > 50) continue;
    if (!rng.chance(0.2)) continue;
    // a partner at the friendliest court of the same faith; else the high nobility at home
    const want = sexOf(c) === 'm' ? 'f' : 'm';
    const age = ageAt(c.born, ctx.date);
    let partner: Character | undefined;
    let other: StateId | undefined;
    const faith = faithGroup(ctx.s.states[id].stateReligion);
    const courts = ctx.liveStates().filter((h) => h !== id && ctx.s.states[h].court?.seeded && isMonarchy(ctx, h) && !ctx.atWarWith(id, h) && faithGroup(ctx.s.states[h].stateReligion) === faith);
    courts.sort((a, b) => ctx.relation(id, b) - ctx.relation(id, a) || (a < b ? -1 : 1));
    for (const h of courts.slice(0, 6)) {
      const y = eligible(ctx, h).find((x) => sexOf(x) === want && x.id !== ctx.s.states[h].ruler && x.id !== ctx.s.states[h].heir && Math.abs(ageAt(x.born, ctx.date) - age) <= 12);
      if (y) {
        partner = y;
        other = h;
        break;
      }
    }
    if (partner && other) {
      ctx.addRelation(id, other, 10);
      courtOf(ctx, id).match = { ours: c.id, theirs: partner.id, house: other, turn: ctx.turn };
      celebrateMarriage(ctx, id, other);
    } else {
      const sp = makeRoyal(ctx, { state: id, sex: want, born: bornAt(ctx.date.year - age, 1 + rng.int(12)) }, rng);
      marry(c, sp);
    }
    return;
  }
}

/** dead royals of long ago leave the save (the chronicle keeps their names) */
function pruneRoyals(ctx: Ctx): void {
  const limit = dateToIndex(ctx.date) - 120;
  for (const cid of sortedIds(ctx.s.characters)) {
    const c = ctx.s.characters[cid];
    if (c.role === 'royal' && c.died && dateToIndex(c.died) < limit) delete ctx.s.characters[cid];
  }
}

// ------------------------------------------------------------------------------------------------ agenda (est-2)
export function agendaBlock(ctx: Ctx, id: StateId, actionId: string): string | null {
  const st = ctx.s.states[id];
  const def = ctx.content.court.agenda.find((a) => a.id === actionId);
  if (!def) return 'Ação desconhecida.';
  const court = courtOf(ctx, id);
  if (court.agendaTurn !== undefined && ctx.turn - court.agendaTurn < ctx.bal.court.agendaMonths) return `Uma ação por trimestre; a próxima em ${ctx.bal.court.agendaMonths - (ctx.turn - court.agendaTurn)} ${ctx.bal.court.agendaMonths - (ctx.turn - court.agendaTurn) === 1 ? 'mês' : 'meses'}.`;
  if (court.away && court.away > ctx.turn) return 'O governante está em viagem.';
  if (def.requires === 'epidemic' && !(st.shockDeaths && st.shockDeaths > 0)) return 'Só durante uma epidemia ou fome.';
  if (def.requires === 'war' && !ctx.atWar(id)) return 'Só em guerra.';
  if (st.treasury < agendaCost(ctx, id, actionId)) return 'Tesouro insuficiente.';
  return null;
}

export function agendaCost(ctx: Ctx, id: StateId, actionId: string): number {
  const def = ctx.content.court.agenda.find((a) => a.id === actionId);
  return def ? Math.round(def.costMonths * Math.max(10, ctx.s.states[id].income)) : 0;
}

export function doAgenda(ctx: Ctx, id: StateId, actionId: string, region?: string): string | null {
  const why = agendaBlock(ctx, id, actionId);
  if (why) return why;
  const def = ctx.content.court.agenda.find((a) => a.id === actionId)!;
  const st = ctx.s.states[id];
  const court = courtOf(ctx, id);
  const provinces = ctx.provincesOf(id);
  const regionProvs = def.needsRegion && region ? provinces.filter((p) => subregionOf(ctx, p) === region) : [];
  if (def.needsRegion && !regionProvs.length) return 'Escolha uma região do país.';
  st.treasury -= agendaCost(ctx, id, actionId);
  court.agendaTurn = ctx.turn;
  const regionName = regionProvs.length ? regionLabel(ctx, region!) : '';
  const text = def.text.replace('{REGION}', regionName);
  addEsteemMod(ctx, id, `agenda:${def.id}`, text, def.esteem, ctx.bal.court.modMonths);
  if (def.unrest) for (const p of regionProvs) ctx.s.provinces[p].unrest = clamp(ctx.s.provinces[p].unrest + def.unrest, 0, 100);
  if (def.poverty) for (const p of provinces) {
    const pr = ctx.s.provinces[p];
    if (pr.poverty !== undefined) pr.poverty = clamp(pr.poverty + def.poverty, 0, 100);
  }
  const ruler = ctx.s.characters[st.ruler];
  if (def.health && ruler) ruler.health = clamp(ruler.health + def.health, 0, 100);
  if (def.risk && ruler && ctx.rng(`agenda/${id}`).chance(def.risk)) {
    ruler.health = clamp(ruler.health - 25, 0, 100);
    ctx.chronicle('court', [id], `${ruler.name} adoece depois de visitar os doentes.`, {}, 1);
  }
  if (def.groupApproval && st.politics) {
    for (const [type, v] of Object.entries(def.groupApproval)) {
      for (const g of st.politics.groups.filter((x) => x.type === type)) (st.politics.mods ??= []).push({ group: g.id, value: v, until: ctx.turn + 12, why: text } as never);
    }
  }
  if (def.away) court.away = ctx.turn + def.months;
  return null;
}

function regionLabel(ctx: Ctx, region: string): string {
  return subregionName(ctx, region);
}

function aiAgenda(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  if (!st.court || st.court.esteem >= 45 || st.tier === 'minor' || st.tier === 'insurgent') return;
  for (const a of ['alms', 'gala']) if (!agendaBlock(ctx, id, a) && st.treasury > agendaCost(ctx, id, a) * 3) {
    doAgenda(ctx, id, a);
    return;
  }
}

// ------------------------------------------------------------------------------------------------ scandals (esc-1)
function scandalYearly(ctx: Ctx, id: StateId, rng: Rng): void {
  const b = ctx.bal.court;
  const st = ctx.s.states[id];
  const ruler = ctx.s.characters[st.ruler];
  if (!ruler) return;
  const people = [ruler, ...courtFamily(ctx, id).filter((c) => ageAt(c.born, ctx.date) >= 16)];
  const themes = ctx.content.court.scandals;
  if (!themes.length) return;
  const prone = people.some((c) => themes.some((t) => t.traits.some((tr) => c.traits.includes(tr))));
  const chance = b.scandalChance * (prone ? b.scandalTraitMult : 1) * Math.min(2, 0.6 + people.length * 0.2);
  if (!rng.chance(chance)) return;
  const who = rng.pick(people);
  const fit = themes.filter((t) => t.traits.some((tr) => who.traits.includes(tr)));
  const theme = rng.pick(fit.length ? fit : themes);
  const sc: Scandal = { id: ctx.uid('scandal'), theme: theme.id, who: who.id, turn: ctx.turn };
  const court = courtOf(ctx, id);
  court.scandals = [...(court.scandals ?? []).filter((x) => x.until === undefined || x.until > ctx.turn || x.leaked), sc].slice(-8);
  const text = theme.text.replace('{WHO}', who.name);
  if (ctx.isPlayer(id) && !ctx.s.meta.autopilot) {
    scandalEvent(ctx, id, sc, text);
    return;
  }
  // the AI hushes it when it can pay, denies it otherwise
  resolveScandal(ctx, id, sc.id, st.treasury > hushCost(ctx, id) * 4 ? 'hush' : 'deny');
}

export function hushCost(ctx: Ctx, id: StateId): number {
  return Math.max(10, Math.round(ctx.bal.court.hushCostMonths * Math.max(0, ctx.s.states[id].income)));
}

function scandalEvent(ctx: Ctx, id: StateId, sc: Scandal, text: string): void {
  const b = ctx.bal.court;
  const ev = instantiate(
    ctx,
    {
      id: 'system.scandal',
      kind: 'crisis',
      title: 'Escândalo na corte',
      text: `${text}. A notícia ainda não saiu do palácio, mas os jornais já fazem perguntas.`,
      image: 'court',
      anchors: [sc.id],
      expiresInTurns: 3,
      choices: [
        { id: 'hush', label: 'Abafar', effects: [] },
        { id: 'deny', label: 'Negar', effects: [], default: true },
        { id: 'admit', label: 'Admitir', effects: [] },
      ],
    } as never,
    id,
    'system',
  );
  const tip: Record<string, string> = {
    hush: `tesouro −${hushCost(ctx, id)} · estima sem mudança agora · ${Math.round(b.leakChance * 100)}% ao ano de vir à tona por ${b.leakYears} anos (estima −${Math.round(b.scandalBase * b.leakMult)})`,
    deny: `estima −${b.denyEsteem} · ${Math.round(b.denyLeak * 100)}% ao ano de vir à tona`,
    admit: `estima −${b.admitEsteem} agora · o assunto acaba`,
  };
  for (const c of ev.choices) c.tooltipEffects = tip[c.id];
  deliverEvent(ctx, ev);
}

export function resolveScandal(ctx: Ctx, id: StateId, scandalId: string, choice: 'hush' | 'deny' | 'admit'): void {
  const b = ctx.bal.court;
  const st = ctx.s.states[id];
  const sc = st.court?.scandals?.find((x) => x.id === scandalId);
  if (!sc || sc.choice) return;
  sc.choice = choice;
  const theme = ctx.content.court.scandals.find((t) => t.id === sc.theme);
  const who = ctx.s.characters[sc.who];
  const label = theme ? theme.text.replace('{WHO}', who?.name ?? '?') : 'Escândalo';
  if (choice === 'hush') {
    st.treasury -= hushCost(ctx, id);
    sc.risk = b.leakChance;
    sc.until = ctx.turn + b.leakYears * 12;
  } else if (choice === 'deny') {
    addEsteemMod(ctx, id, `scandal:${sc.id}`, label, -b.denyEsteem, b.scandalMonths);
    sc.risk = b.denyLeak;
    sc.until = ctx.turn + b.leakYears * 12;
  } else {
    addEsteemMod(ctx, id, `scandal:${sc.id}`, label, -b.admitEsteem, b.scandalMonths);
    sc.until = ctx.turn;
  }
}

function leakYearly(ctx: Ctx, rng: Rng): void {
  const b = ctx.bal.court;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    for (const sc of st.court?.scandals ?? []) {
      if (!sc.risk || sc.leaked || (sc.until ?? 0) <= ctx.turn) continue;
      if (!rng.chance(sc.risk)) continue;
      sc.leaked = ctx.turn;
      const theme = ctx.content.court.scandals.find((t) => t.id === sc.theme);
      const who = ctx.s.characters[sc.who];
      const label = `${theme ? theme.text.replace('{WHO}', who?.name ?? '?') : 'Escândalo'} (veio à tona)`;
      addEsteemMod(ctx, id, `scandal:${sc.id}`, label, -b.scandalBase * b.leakMult, b.scandalMonths);
      ctx.chronicle('court', [id], `${st.name}: vem à tona o escândalo — ${label.replace(' (veio à tona)', '')}.`, { scandal: sc.id, leaked: true }, ctx.isPlayer(id) ? 2 : 1);
      if (ctx.isPlayer(id)) ctx.ticker(`Escândalo vem à tona: ${label.replace(' (veio à tona)', '')}.`, { kind: 'state', id }, 2, true);
    }
  }
}

// ------------------------------------------------------------------------------------------------ wars
/** est-1: a war won or lost stays in the esteem for three years */
export function warEsteem(ctx: Ctx, winners: StateId[], losers: StateId[], warName: string): void {
  const b = ctx.bal.court;
  for (const w of winners) addEsteemMod(ctx, w, `war:${warName}`, `Vitória: ${warName}`, b.warWon, 36);
  for (const l of losers) addEsteemMod(ctx, l, `war:${warName}`, `Derrota: ${warName}`, -b.warLost, 36);
}

/** used by the view: the months left for a fading part */
export const monthsLeft = (ctx: Ctx, m: EsteemMod): number => Math.max(0, m.until - ctx.turn);

/** for the AI tools and the Director: the court in one line */
export function courtLine(ctx: Ctx, id: StateId): string {
  const st = ctx.s.states[id];
  const c = st.court;
  if (!c) return '';
  const ruler = ctx.s.characters[st.ruler];
  const fam = courtFamily(ctx, id);
  const sp = spouseOf(ctx, st.ruler);
  return `${ruler?.name ?? '?'} · estima ${Math.round(c.esteem)} (${esteemWord(c.esteem)})${sp ? ` · consorte ${sp.name}` : ''}${fam.length ? ` · família: ${fam.map((x) => `${x.name} (${relationLabel(ctx, id, x).toLowerCase()})`).join(', ')}` : ''}`;
}
