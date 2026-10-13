// Spec 0.17.0 Parte J: the law groups and their options, read from content/laws.json. A law's level is the position of
// its option on the group's axis (the foreign policy starts at −1, isolation). The engine knows a fixed vocabulary of
// effects (LAW_FX below) and of locks on diplomatic actions; everything a law option does beyond the 14 older laws'
// engine rules comes from the content.
import { loadContent, type LawDef, type LawLock, type LawOption } from '@mp/content';
import type { DiploActionKind, GroupType, LawId, StateId } from '@mp/shared';
import { LAW_IDS, NEW_LAW_IDS } from '@mp/shared';
import type { Ctx } from '../ctx';
import { regionOf } from './regions';
import { hegemonyLawFx } from './subgroups';

// read lazily, through hoisted functions only: the modules that import this one load in a cycle (factions ↔
// politics ↔ lawbook), and factions builds LAW_PT while this module's body has not run yet
type Book = ReturnType<typeof loadContent>['laws'];
function book(): Book {
  const f = book as unknown as { cache?: Book };
  return (f.cache ??= loadContent().laws);
}

export function lawDef(law: LawId): LawDef {
  return book().laws[law] ?? { name: '', pillar: 'power', options: [], ideals: {} };
}
export function lawPillars(): { id: string; name: string; laws: LawId[] }[] {
  const b = book();
  return Object.entries(b.order).map(([id, laws]) => ({ id, name: b.pillars[id] ?? id, laws: laws.filter((l): l is LawId => LAW_IDS.includes(l as LawId)) }));
}

export function lawMin(law: LawId): number {
  return lawDef(law).min ?? 0;
}
export function lawMax(law: LawId): number {
  const o = lawDef(law).options;
  return o.length ? o[o.length - 1].level : 3;
}
export function lawOption(law: LawId, level: number): LawOption | undefined {
  return lawDef(law).options.find((o) => o.level === level);
}
export function lawOptionName(law: LawId, level: number): string {
  return lawOption(law, level)?.name ?? `nível ${level}`;
}
/** what a group type wants of a law: [level, weight 0..2.5] */
export function typeIdeal(t: GroupType, law: LawId): [number, number] {
  return lawDef(law).ideals[t] ?? [0, 0];
}

const TARIFF: Record<string, number> = { low: 0, medium: 1, high: 2, closed: 3 };
export const TARIFF_LEVELS = ['low', 'medium', 'high', 'closed'] as const;

/** the level of a law in force (an absent new law reads its starting level; pure) */
export function levelOf(ctx: Ctx, id: StateId, law: LawId): number {
  const st = ctx.s.states[id];
  if (!st) return 0;
  if (law === 'tariff') return TARIFF[st.tariffLevel] ?? 1;
  const v = (st.reforms as Record<string, number | undefined>)[law];
  return v ?? (NEW_LAW_IDS.includes(law as never) ? initialLevel(ctx, id, law) : law === 'foreign_policy' ? 1 : 0);
}

/** the starting level of a law the state file does not set: by state, government, continent, colonies, default */
export function initialLevel(ctx: Ctx, id: StateId, law: LawId): number {
  const st = ctx.s.states[id];
  const ini = lawDef(law).initial;
  if (!st || !ini) return 0;
  const byState = ini.states?.[id];
  if (byState !== undefined) return byState;
  const byGov = ini.byGovernment?.[st.government];
  if (byGov !== undefined) return byGov;
  const cont = st.capital ? regionOf(ctx, st.capital) : '';
  const byCont = ini.byContinent?.[cont];
  if (byCont !== undefined) return byCont;
  if (ini.colonial !== undefined && st.colonies.length) return ini.colonial;
  const byTier = ini.byTier?.[st.tier];
  if (byTier !== undefined) return byTier;
  return ini.default ?? 0;
}

/** new laws absent from a state (a new game, or a save from before 0.17.0) take their starting level */
export function ensureLaws(ctx: Ctx): void {
  for (const id of Object.keys(ctx.s.states)) {
    const st = ctx.s.states[id];
    if (st.dead) continue;
    const r = st.reforms as Record<string, number | undefined>;
    for (const law of NEW_LAW_IDS) if (r[law] === undefined) r[law] = initialLevel(ctx, id, law);
  }
}

// ------------------------------------------------------------------------------------------------ effects

/** the vocabulary of law effects and where the engine applies each (grep the key) [AJUSTÁVEL in laws.json] */
export const LAW_FX: Record<string, { pt: string; unit: '' | '%' | 'pts'; good: 1 | -1 }> = {
  stability: { pt: 'estabilidade', unit: '', good: 1 },
  legitimacy: { pt: 'legitimidade', unit: '', good: 1 },
  admin: { pt: 'eficiência da administração', unit: '%', good: 1 },
  research: { pt: 'pesquisa', unit: '%', good: 1 },
  literacy: { pt: 'alfabetização por ano', unit: 'pts', good: 1 },
  revenue: { pt: 'receita', unit: '%', good: 1 },
  socialSpending: { pt: 'gasto social (da receita)', unit: '%', good: -1 },
  interest: { pt: 'juros', unit: 'pts', good: -1 },
  loanCap: { pt: 'teto de empréstimos', unit: '%', good: 1 },
  armyQuality: { pt: 'qualidade do exército', unit: '%', good: 1 },
  armyCost: { pt: 'custo por soldado', unit: '%', good: -1 },
  movements: { pt: 'força dos movimentos', unit: '', good: -1 },
  movementSocialist: { pt: 'força do movimento socialista', unit: '', good: -1 },
  repression: { pt: 'eficácia da repressão', unit: '%', good: 1 },
  unrest: { pt: 'agitação nas províncias', unit: '', good: -1 },
  minorityUnrest: { pt: 'agitação das minorias', unit: '', good: -1 },
  assimilation: { pt: 'assimilação', unit: '%', good: 1 },
  poverty: { pt: 'pobreza', unit: '', good: -1 },
  epidemic: { pt: 'chance de epidemia', unit: '%', good: -1 },
  investors: { pt: 'confiança dos investidores', unit: '%', good: 1 },
  industry: { pt: 'crescimento da indústria', unit: '%', good: 1 },
  colonize: { pt: 'velocidade de colonização', unit: '%', good: 1 },
  colonialRevenue: { pt: 'receita colonial', unit: '%', good: 1 },
  colonialUnrest: { pt: 'agitação nas colônias', unit: '', good: -1 },
  prestige: { pt: 'prestígio por ano', unit: '', good: 1 },
  neighbors: { pt: 'relação dos vizinhos por ano', unit: '', good: 1 },
  crisis: { pt: 'chance de pânico financeiro', unit: '%', good: -1 },
};

const fxCache = new WeakMap<object, { sig: string; fx: Record<string, number> }>();
/** the sum of the effects of every option in force (pure; cached on the state's laws) */
export function lawFx(ctx: Ctx, id: StateId): Record<string, number> {
  const st = ctx.s.states[id];
  if (!st) return {};
  const levels = LAW_IDS.map((l) => levelOf(ctx, id, l));
  const sig = levels.join(',');
  const hit = fxCache.get(st.reforms);
  if (hit && hit.sig === sig) return hit.fx;
  const fx: Record<string, number> = {};
  LAW_IDS.forEach((law, i) => {
    for (const [k, v] of Object.entries(lawOption(law, levels[i])?.effects ?? {})) fx[k] = (fx[k] ?? 0) + v;
  });
  fxCache.set(st.reforms, { sig, fx });
  return fx;
}
/** 0.17.2: the laws' effects plus the hegemonic subgroups' that use the same keys */
const mergedFx = new WeakMap<object, { h: object; out: Record<string, number> }>();
export function stateFx(ctx: Ctx, id: StateId): Record<string, number> {
  const a = lawFx(ctx, id);
  const h = hegemonyLawFx(ctx, id);
  const keys = Object.keys(h);
  if (!keys.length) return a;
  // 0.17.3: both sides are cached objects; the sum is kept while neither changes
  const hit = mergedFx.get(a);
  if (hit && hit.h === h) return hit.out;
  const out = { ...a };
  for (const k of keys) out[k] = (out[k] ?? 0) + h[k];
  mergedFx.set(a, { h, out });
  return out;
}
export function lawFxOf(ctx: Ctx, id: StateId, key: keyof typeof LAW_FX): number {
  return stateFx(ctx, id)[key] ?? 0;
}
/** the laws whose option in force has this effect, for the parts of a breakdown */
export function lawFxParts(ctx: Ctx, id: StateId, key: string): { law: LawId; name: string; value: number }[] {
  const out: { law: LawId; name: string; value: number }[] = [];
  for (const law of LAW_IDS) {
    const lv = levelOf(ctx, id, law);
    const v = lawOption(law, lv)?.effects?.[key];
    if (v) out.push({ law, name: `${lawDef(law).name}: ${lawOptionName(law, lv)}`, value: v });
  }
  return out;
}
/** an effect line in pt-BR ("pesquisa +5%") */
export function fxText(key: string, v: number): string {
  const d = LAW_FX[key];
  const n = String(Math.abs(Math.round(v * 10) / 10)).replace('.', ',');
  return `${d?.pt ?? key} ${v > 0 ? '+' : '−'}${n}${d?.unit === '%' ? '%' : ''}`;
}

// ------------------------------------------------------------------------------------------------ requirements

/** why an option cannot be asked for now (a technology of the era, another law), or null */
export function missingRequirement(ctx: Ctx, id: StateId, law: LawId, level: number): string | null {
  const req = lawOption(law, level)?.requires;
  if (!req) return null;
  if (req.year !== undefined && ctx.date.year < req.year) return `só a partir de ${req.year}`;
  for (const [l, n] of Object.entries(req.law ?? {})) if (levelOf(ctx, id, l as LawId) < n) return `exige ${lawDef(l as LawId).name}: ${lawOptionName(l as LawId, n)}${n < lawMax(l as LawId) ? ' ou acima' : ''}`;
  for (const [l, n] of Object.entries(req.lawMax ?? {})) if (levelOf(ctx, id, l as LawId) > n) return `exige ${lawDef(l as LawId).name}: ${lawOptionName(l as LawId, n)}${n > lawMin(l as LawId) ? ' ou abaixo' : ''}`;
  return null;
}

// ------------------------------------------------------------------------------------------------ locks (leg-5)

/** the treaties that need both sides: a lock of the other state's laws binds them too */
const BILATERAL: string[] = ['alliance', 'defensive_pact', 'guarantee', 'military_access', 'customs_union', 'join_union', 'dynastic_marriage', 'immigration_treaty'];

export interface LawLockHit {
  /** the state whose law locks it */
  by: StateId;
  law: LawId;
  level: number;
  /** the levels of the law that would unlock it (for "Ver a lei") */
  unlockAt: number[];
  text: string;
}

function condition(ctx: Ctx, lock: LawLock, self: StateId, other: StateId | undefined, actor: boolean, params: Record<string, unknown>): boolean {
  if (!lock.if) return true;
  const A = ctx.s.states[self];
  const B = other ? ctx.s.states[other] : undefined;
  switch (lock.if) {
    case 'other_religion':
      return !!B && B.stateReligion !== A.stateReligion;
    case 'other_culture':
      return !!B && B.primaryCulture !== A.primaryCulture && !A.acceptedCultures.includes(B.primaryCulture);
    case 'outside_continent':
      return !!B && regionOf(ctx, B.capital) !== regionOf(ctx, A.capital);
    case 'slaver':
      return !!other && levelOf(ctx, other, 'slavery') === 0;
    case 'settlement':
      return params.port !== true;
    case 'destination':
      return actor;
    case 'origin':
      return !actor;
    default:
      return false;
  }
}
function locksAt(ctx: Ctx, self: StateId, law: LawId, level: number, action: string, other: StateId | undefined, actor: boolean, params: Record<string, unknown>): boolean {
  return (lawOption(law, level)?.locks ?? []).some((l) => l.action === action && condition(ctx, l, self, other, actor, params));
}

/**
 * leg-5: the law (of the actor, or of the other side for a treaty) that forbids this action, or null. Pure. The same
 * check runs for the player, the AI and the LLM's tools (diplomacy.ts diploBlocked, factions.ts warBlocked,
 * colonize.ts colonizeBlocked).
 */
export function lawLock(ctx: Ctx, from: StateId, to: StateId | undefined, action: DiploActionKind | 'colonize' | 'declare_war', params: Record<string, unknown> = {}): LawLockHit | null {
  const sides: [StateId, StateId | undefined, boolean][] = [[from, to, true]];
  if (to && BILATERAL.includes(action)) sides.push([to, from, false]);
  for (const [self, other, actor] of sides) {
    if (!ctx.s.states[self]?.politics && !actor) continue;
    for (const law of LAW_IDS) {
      const lv = levelOf(ctx, self, law);
      if (!locksAt(ctx, self, law, lv, action, other, actor, params)) continue;
      const unlockAt = lawDef(law)
        .options.map((o) => o.level)
        .filter((x) => !locksAt(ctx, self, law, x, action, other, actor, params));
      const what = `${lawDef(law).name}: ${lawOptionName(law, lv)}`;
      const text = actor ? `Travado por lei: ${what}.` : `Travado pela lei de ${ctx.s.states[self].name}: ${what}.`;
      return { by: self, law, level: lv, unlockAt, text };
    }
  }
  return null;
}

/**
 * leg-5: the law of `me` that keeps it out of a running war beside `friends` on `side` (null: none). Only a state with
 * politics is bound. Neutrality (foreign_policy 0) still lets it defend a state that guarantees it (spec 0.17.0 leg-5:
 * "só a defesa de quem nos garante"); isolation lets nothing through. `asker` set: the text names `me`'s law, for
 * the state that asked it in.
 */
export function joinWarLock(ctx: Ctx, me: StateId, friends: StateId[], side: 'att' | 'def', asker?: StateId): LawLockHit | null {
  if (!ctx.s.states[me]?.politics) return null;
  const lock = lawLock(ctx, me, undefined, 'join_war');
  if (!lock) return null;
  const guarantor = (f: StateId) =>
    ctx.s.diplomacy.treaties.some((t) => (t.type === 'guarantee' && t.members[0] === f && t.members[1] === me) || (t.type === 'neutrality_guarantee' && t.members[0] === me && t.members.includes(f)));
  if (lock.law === 'foreign_policy' && lock.level === 0 && side === 'def' && friends.some(guarantor)) return null;
  if (!asker || asker === me) return lock;
  return { ...lock, text: `Travado pela lei de ${ctx.s.states[me].name}: ${lawDef(lock.law).name}: ${lawOptionName(lock.law, lock.level)}.` };
}

/** what an option locks (for the law's modal): the action ids */
export function optionLocks(law: LawId, level: number): LawLock[] {
  return lawOption(law, level)?.locks ?? [];
}

/** the actions a law can lock, in pt-BR (the law's modal and the lock's text) */
export const LOCK_ACTION_PT: Record<string, string> = {
  alliance: 'aliança',
  defensive_pact: 'pacto defensivo',
  guarantee: 'garantia',
  sphere: 'esfera de influência',
  customs_union: 'união aduaneira',
  join_union: 'entrar numa união aduaneira',
  convoke_congress: 'convocar congresso',
  mediate: 'mediar',
  subsidy: 'subsídio',
  mission: 'missão diplomática',
  join_war: 'entrar em guerra alheia',
  declare_war: 'declarar guerra',
  fabricate_claim: 'fabricar reivindicação',
  demand_province: 'exigir província',
  colonize: 'colonizar',
  offer_subjection: 'oferecer sujeição',
  integrate: 'integração por plebiscito',
  dynastic_marriage: 'casamento dinástico',
  immigration_treaty: 'tratado de imigração',
  support_movement: 'apoiar movimento no exterior',
};
const IF_PT: Record<string, string> = {
  other_religion: 'com outra religião',
  other_culture: 'de outra cultura',
  outside_continent: 'fora do continente',
  slaver: 'com quem mantém a escravidão',
  settlement: 'de povoamento',
  destination: 'como destino',
  origin: 'como origem',
};
/** a lock in pt-BR ("aliança com outra religião") */
export function lockText(l: LawLock): string {
  return `${LOCK_ACTION_PT[l.action] ?? l.action}${l.if ? ` ${IF_PT[l.if] ?? l.if}` : ''}`;
}
