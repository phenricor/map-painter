// Characters and court (docs/03 § 4): generation, mortality, succession, waiting historical figures.
import type { Character, CharacterRole, Ideology, StateId, WaitingCharacterDef } from '@mp/shared';
import { ageAt, dateToIndex, parseYearMonth, sortedIds, TRAITS } from '@mp/shared';
import type { Ctx } from '../ctx';
import { Rng } from '../rng';
import { namePool } from './names';
import { evaluate } from '../rules/evaluate';
import { successionCrisisEvent } from './statecraft';
import { afterSuccession, onRoyalDeath } from './court';
import { hasTech } from './research';

export interface CharSpec {
  state: StateId;
  role: CharacterRole;
  culture: string;
  religion: string;
  ideology: Ideology;
  minAge: number;
  maxAge: number;
  name?: string;
  id?: string;
  traits?: string[];
  persona?: string;
}

const IDEO_TRAITS: Record<Ideology, string[]> = {
  reactionary: ['authoritarian', 'pious', 'stubborn', 'reactionary'],
  conservative: ['cautious', 'pragmatic', 'proud', 'pious'],
  liberal: ['reformer', 'liberal', 'cosmopolitan', 'honest'],
  radical: ['charismatic', 'reformer', 'ambitious', 'liberal'],
  socialist: ['charismatic', 'scholar', 'honest', 'stubborn'],
  nationalist: ['nationalist', 'ambitious', 'warlike', 'proud'],
  clerical: ['pious', 'stubborn', 'just', 'cautious'],
};

export function generateCharacter(ctx: Ctx, spec: CharSpec): Character {
  const id = spec.id ?? ctx.uid('CHAR_GEN').toUpperCase();
  const rng = new Rng(`${ctx.s.meta.seed}/char/${id}`);
  const pool = namePool(spec.culture);
  // 0.8.1: never a living person's name (two "Ramón Cabrera" in one cabinet read as one man in two posts)
  const taken = new Set(Object.values(ctx.s.characters).filter((c) => !c.died).map((c) => c.name));
  let name = spec.name ?? `${rng.pick(pool.first)} ${rng.pick(pool.last)}`;
  for (let k = 0; !spec.name && taken.has(name) && k < 12; k++) name = `${rng.pick(pool.first)} ${rng.pick(pool.last)}`;
  const age = Math.round(rng.range(spec.minAge, spec.maxAge));
  const born = { year: ctx.date.year - age, month: (1 + rng.int(12)) as Character['born']['month'] };
  const traits = spec.traits ?? [rng.pick(IDEO_TRAITS[spec.ideology]), rng.pick(TRAITS as unknown as string[])].filter((t, i, a) => a.indexOf(t) === i && t !== 'offended');
  const c: Character = {
    id,
    name,
    born,
    state: spec.state,
    role: spec.role,
    traits,
    ideology: spec.ideology,
    religion: spec.religion,
    culture: spec.culture,
    competence: { admin: 1 + rng.int(5), diplo: 1 + rng.int(5), mil: 1 + rng.int(5) },
    health: Math.round(rng.range(55, 95)),
    persona:
      spec.persona ??
      `${name} fala com a cautela de quem conhece a corte. Tem convicções ${ideologyAdj(spec.ideology)} e não esquece desfeitas. Prefere acordos concretos a promessas vagas.`,
    memory: [],
    opinionOf: {},
    historical: false,
  };
  ctx.s.characters[id] = c;
  return c;
}

export function ideologyAdj(i: Ideology): string {
  return { reactionary: 'reacionárias', conservative: 'conservadoras', liberal: 'liberais', radical: 'radicais', socialist: 'socialistas', nationalist: 'nacionalistas', clerical: 'clericais' }[i];
}

function annualMortality(ctx: Ctx, c: Character): number {
  const b = ctx.bal.characters;
  const age = ageAt(c.born, ctx.date);
  let q = b.baseAnnualMortality * Math.pow(2, (age - 30) / b.mortalityDoublingYears);
  q *= 1.5 - c.health / 100;
  const vol = ctx.s.settings.volatility / 100;
  q *= 0.7 + 0.8 * vol;
  const def = ctx.content.characters.find((d) => d.id === c.id);
  if (def?.diesAround && dateToIndex(ctx.date) >= dateToIndex(parseYearMonth(def.diesAround))) q *= b.historicalDeathFactor * (0.5 + ctx.s.settings.historicalFidelity / 100);
  return Math.min(0.9, q);
}

export function killCharacter(ctx: Ctx, id: string, cause = 'morre'): void {
  const c = ctx.s.characters[id];
  if (!c || c.died) return;
  c.died = { ...ctx.date };
  const st = ctx.s.states[c.state];
  if (!st || !ctx.exists(c.state)) return;
  if (st.ruler === id) {
    succession(ctx, c.state, c, cause);
  } else {
    if (st.heir === id) st.heir = undefined;
    // spec 0.16.0 fam-1: a member of the reigning family — the heir, the ties, a short mourning
    if (c.role === 'royal' || c.house) onRoyalDeath(ctx, c, cause === 'morre' ? 'morre' : cause);
    if (st.headOfGovernment === id) st.headOfGovernment = undefined;
    if (st.foreignMinister === id) st.foreignMinister = undefined;
    st.army.generals = st.army.generals.filter((g) => g !== id);
    if (c.role === 'head_of_government' || c.role === 'minister' || c.historical)
      ctx.chronicle('succession', [c.state], `Morre ${c.name}, figura de ${st.name}.`, { id }, 1);
  }
  for (const mid of sortedIds(ctx.s.movements)) if (ctx.s.movements[mid].leader === id) ctx.s.movements[mid].leader = undefined;
}

function inheritMemory(ctx: Ctx, from: Character, to: Character): void {
  const limit = dateToIndex(ctx.date) - 120;
  to.memory.push(...from.memory.filter((m) => ['treaty', 'war', 'betrayal'].includes(m.kind) && dateToIndex(m.date) >= limit));
}

export function succession(ctx: Ctx, stateId: StateId, dead: Character, cause: string): void {
  const st = ctx.s.states[stateId];
  const rng = ctx.rng(`succession/${stateId}`);
  const religion = st.stateReligion;
  let heir = st.heir ? ctx.s.characters[st.heir] : undefined;
  if (heir?.died) heir = undefined;
  const monarchy = ['absolute_monarchy', 'constitutional_monarchy', 'parliamentary_monarchy'].includes(st.government);
  let next: Character;
  if (monarchy && heir) {
    next = heir;
    next.role = 'ruler';
    st.heir = undefined;
    ctx.chronicle('succession', [stateId], `${dead.name} ${cause}; ${next.name} sobe ao trono de ${st.name}.`, { dead: dead.id, next: next.id }, 2);
    st.legitimacy = Math.min(100, st.legitimacy + 2);
  } else if (monarchy) {
    next = generateCharacter(ctx, { state: stateId, role: 'ruler', culture: st.primaryCulture, religion, ideology: st.rulingIdeology, minAge: 18, maxAge: 55 });
    st.legitimacy = Math.max(0, st.legitimacy - 20);
    st.stability = Math.max(-100, st.stability - 15);
    ctx.chronicle('succession', [stateId], `${dead.name} ${cause} sem herdeiro direto; crise sucessória em ${st.name}: ${next.name} assume, contestado.`, { dead: dead.id, next: next.id, crisis: true }, 3);
    // the player answers the crisis (spec 0.5.0 pol-9); elsewhere the pretender rises by chance
    if (ctx.isPlayer(stateId) && !ctx.s.meta.autopilot) successionCrisisEvent(ctx, stateId, next);
    else if (rng.chance(0.35)) spawnPretenderMovement(ctx, stateId);
    if (ctx.isPlayer(stateId)) ctx.s.director.pendingTriggers.push({ kind: 'succession_crisis', turn: ctx.turn });
  } else {
    const role: CharacterRole = 'ruler';
    next = generateCharacter(ctx, { state: stateId, role, culture: st.primaryCulture, religion, ideology: st.rulingIdeology, minAge: st.government === 'theocracy' ? 55 : 40, maxAge: st.government === 'theocracy' ? 75 : 65 });
    const what = st.government === 'theocracy' ? 'o conclave elege' : st.government === 'republic' ? 'é eleito' : 'assume';
    ctx.chronicle('succession', [stateId], `${dead.name} ${cause}; em ${st.name}, ${what} ${next.name}.`, { dead: dead.id, next: next.id }, 2);
  }
  inheritMemory(ctx, dead, next);
  st.ruler = next.id;
  // spec 0.16.0 fam-1: the new ruler's family gives the heir by the rule of succession
  afterSuccession(ctx, stateId);
  if (monarchy && !st.heir) {
    const h = generateCharacter(ctx, { state: stateId, role: 'heir', culture: st.primaryCulture, religion, ideology: rng.pick(['conservative', 'liberal', 'reactionary', 'nationalist'] as Ideology[]), minAge: 0, maxAge: 25 });
    st.heir = h.id;
  }
  if (ctx.isPlayer(stateId)) {
    ctx.s.director.pendingTriggers.push({ kind: 'ruler_died', turn: ctx.turn, detail: dead.id });
    ctx.out.interrupts.push(`Morte de ${dead.name}`);
  }
}

export function spawnPretenderMovement(ctx: Ctx, stateId: StateId, strength = 30, radicalism = 50): void {
  const st = ctx.s.states[stateId];
  const id = `${stateId}.pretenders_${ctx.turn}`;
  if (ctx.s.movements[id]) return;
  ctx.s.movements[id] = {
    id,
    state: stateId,
    name: 'Partidários do pretendente',
    kind: 'reactionary',
    goal: 'restoration',
    strength,
    radicalism,
    supportProvinces: ctx.provincesOf(stateId).slice(0, 6),
  };
  st.movements.push(id);
}

/** Monthly: aging/mortality, waiting characters, rotation of heads of government. */
export function charactersMonthly(ctx: Ctx): void {
  const rng = ctx.rng('characters');
  for (const cid of sortedIds(ctx.s.characters)) {
    const c = ctx.s.characters[cid];
    if (c.died) continue;
    if (!ctx.exists(c.state)) continue;
    const q = annualMortality(ctx, c);
    if (rng.chance(1 - Math.pow(1 - q, 1 / 12))) killCharacter(ctx, cid);
    else if (ctx.date.month === 1) {
      const age = ageAt(c.born, ctx.date);
      if (age > 55) c.health = Math.max(5, c.health - rng.range(0, 3));
    }
  }
  if (ctx.date.month === 1 || ctx.date.month === 7) waitingCharacters(ctx);
  if (ctx.date.month === 1) rotateGovernments(ctx);
  if (ctx.date.month === 1) generalsYearly(ctx);
}

/** spec 0.19.3 gen-1: the army raises its own generals. Each January a state short of its tier's number may get one;
 *  war and a general staff make it likelier and the man better (military 1–4, +1 with the staff, +1 half the time at
 *  war; at most 6). */
export function generalsYearly(ctx: Ctx): void {
  const B = ctx.bal.war.generals;
  const rng = ctx.rng('generals');
  const atWar = new Set(Object.values(ctx.s.wars).flatMap((w) => [...w.attackers, ...w.defenders]));
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.flags.rebel || st.army.size < B.minArmy) continue;
    const alive = st.army.generals.filter((g) => ctx.s.characters[g] && !ctx.s.characters[g].died).length;
    if (alive >= (B.target[st.tier] ?? 0)) continue;
    const staff = hasTech(ctx, id, 'general_staff');
    const war = atWar.has(id);
    if (!rng.chance(B.chance + (war ? B.warChance : 0) + (staff ? B.staffChance : 0))) continue;
    const c = generateCharacter(ctx, { state: id, role: 'general', culture: st.primaryCulture, religion: st.stateReligion, ideology: st.rulingIdeology, minAge: 38, maxAge: 58 });
    c.competence.mil = Math.min(6, 1 + rng.int(4) + (staff ? 1 : 0) + (war && rng.chance(0.5) ? 1 : 0));
    st.army.generals.push(c.id);
    if (ctx.isPlayer(id)) ctx.chronicle('succession', [id], `Novo general no exército de ${st.name}: ${c.name} (militar ${c.competence.mil}).`, { id: c.id }, 1);
  }
}

function waitingCharacters(ctx: Ctx): void {
  for (const def of ctx.content.waiting) {
    if (ctx.s.characters[def.id]) continue;
    const jitterKey = `waiting_${def.id}`;
    if (ctx.s.worldFlags[jitterKey] === undefined) {
      const r = new Rng(`${ctx.s.meta.seed}/waiting/${def.id}`);
      const fidelity = ctx.s.settings.historicalFidelity / 100;
      ctx.s.worldFlags[jitterKey] = Math.round((r.next() * 2 - 1) * 60 * (1.2 - fidelity)); // months
    }
    const entry = dateToIndex(parseYearMonth(def.entry)) + (ctx.s.worldFlags[jitterKey] as number);
    if (dateToIndex(ctx.date) < entry) continue;
    if (def.condition && !evaluate(def.condition, ctx, {})) continue;
    enterWaiting(ctx, def);
  }
}

export function enterWaiting(ctx: Ctx, def: WaitingCharacterDef): void {
  let stateId = def.state;
  if (!ctx.exists(stateId)) {
    // the institution is gone: the Director may reposition later; agitators move to the strongest matching movement
    if (def.slot !== 'agitator') return;
  }
  const c: Character = {
    id: def.id,
    name: def.name,
    title: def.title,
    born: parseYearMonth(def.born),
    state: stateId,
    role: def.role as CharacterRole,
    traits: def.traits,
    ideology: def.ideology as Ideology,
    religion: def.religion,
    culture: def.culture,
    competence: def.competence,
    health: def.health,
    persona: def.persona,
    ...(def.sex ? { sex: def.sex } : {}),
    memory: [],
    opinionOf: {},
    historical: true,
  };
  if (ageAt(c.born, ctx.date) > 85) return;
  const st = ctx.s.states[stateId];
  switch (def.slot) {
    case 'heir':
      if (st && ['absolute_monarchy', 'constitutional_monarchy', 'parliamentary_monarchy'].includes(st.government)) {
        if (st.heir && ctx.s.characters[st.heir] && !ctx.s.characters[st.heir].historical) ctx.s.characters[st.heir].role = 'none';
        st.heir = c.id;
        c.role = 'heir';
      }
      break;
    case 'ruler':
      if (st) {
        const cur = ctx.s.characters[st.ruler];
        if (!cur || cur.died) st.ruler = c.id;
        else if (!st.heir || !ctx.s.characters[st.heir]?.historical) {
          st.heir = c.id;
          c.role = 'heir';
        }
      }
      break;
    case 'head_of_government':
      if (st) {
        st.headOfGovernment = c.id;
        c.role = 'head_of_government';
      }
      break;
    case 'foreign_minister':
      if (st) {
        st.foreignMinister = c.id;
        c.role = 'foreign_minister';
      }
      break;
    case 'general':
      if (st) st.army.generals.push(c.id);
      c.role = 'general';
      break;
    case 'agitator': {
      const kind = def.movementKind;
      let best: string | undefined;
      let bestS = -1;
      for (const mid of sortedIds(ctx.s.movements)) {
        const m = ctx.s.movements[mid];
        if (m.dead || (kind && m.kind !== kind)) continue;
        if (m.state !== stateId && ctx.exists(stateId) && m.state !== def.state) continue;
        if (m.strength > bestS && !m.leader) {
          best = mid;
          bestS = m.strength;
        }
      }
      if (best) {
        ctx.s.movements[best].leader = c.id;
        c.state = ctx.s.movements[best].state;
        ctx.s.movements[best].strength = Math.min(100, ctx.s.movements[best].strength + 5);
      } else if (!ctx.exists(stateId)) return;
      c.role = 'agitator';
      break;
    }
    default:
      break;
  }
  ctx.s.characters[c.id] = c;
  ctx.chronicle('news', [c.state], `${c.name} entra em cena em ${ctx.stateName(c.state)}.`, { id: c.id }, 1);
}

function rotateGovernments(ctx: Ctx): void {
  const rng = ctx.rng('cabinets');
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (!['parliamentary_monarchy', 'republic', 'constitutional_monarchy'].includes(st.government)) continue;
    const hog = st.headOfGovernment ? ctx.s.characters[st.headOfGovernment] : undefined;
    // with an elected chamber, cabinets change with elections and votes of confidence (parliament.ts); here only a death
    if (st.parliament && hog && !hog.died) continue;
    const p = st.government === 'constitutional_monarchy' ? 0.12 : 0.25;
    if (!hog || hog.died || rng.chance(p + (st.stability < 0 ? 0.15 : 0))) {
      if (hog?.historical && !hog.died && rng.chance(0.5)) continue;
      const ideology: Ideology = st.rulingIdeology;
      const n = generateCharacter(ctx, { state: id, role: 'head_of_government', culture: st.primaryCulture, religion: st.stateReligion, ideology, minAge: 40, maxAge: 68 });
      if (hog && !hog.died) hog.role = 'minister';
      st.headOfGovernment = n.id;
      if (ctx.isPlayer(id) || st.tier === 'great_power') ctx.chronicle('regime.change', [id], `Novo gabinete em ${st.name}: ${n.name} assume a chefia do governo.`, { id: n.id, cabinet: true }, 1);
    }
  }
}

/** 0.8.1: a save from before the fix may hold two living people with one name — the historical one keeps it, a
 *  generated one gets a new name (deterministic: drawn from its own id). Returns how many were renamed. */
export function dedupeNames(ctx: Ctx): number {
  const living = sortedIds(ctx.s.characters)
    .map((id) => ctx.s.characters[id])
    .filter((c) => !c.died)
    .sort((a, b) => Number(!!b.historical) - Number(!!a.historical));
  const taken = new Set<string>();
  let n = 0;
  for (const c of living) {
    if (!taken.has(c.name) || c.historical) {
      taken.add(c.name);
      continue;
    }
    const pool = namePool(c.culture);
    const rng = new Rng(`${ctx.s.meta.seed}/rename/${c.id}`);
    let name = c.name;
    for (let k = 0; taken.has(name) && k < 24; k++) name = `${rng.pick(pool.first)} ${rng.pick(pool.last)}`;
    if (taken.has(name)) continue;
    c.name = name;
    taken.add(name);
    n++;
  }
  return n;
}
