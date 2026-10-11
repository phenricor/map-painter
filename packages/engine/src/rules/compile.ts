// DSL compiler/validator (docs/04-director.md § 7). Pure functions; no state mutation.
import { CONDITIONS, EFFECTS, VALUE_PATHS, TRAITS, normalizeCbType, normalizeWarGoal } from '@mp/shared';
import type { ArgKind } from '@mp/shared';
import {
  CHARACTER_ROLES,
  ERAS,
  GOVERNMENTS,
  IDEOLOGIES,
  GROUP_TYPES,
  LAW_IDS,
  MOVEMENT_GOALS,
  MOVEMENT_KINDS,
  REFORM_IDS,
  TECH_AREAS,
  TIERS,
  RANK_CATEGORIES,
  TREATY_TYPES,
} from '@mp/shared';

/** Sets of valid ids the compiler checks references against. */
export interface WorldIndex {
  states: Set<string>;
  provinces: Set<string>;
  characters: Set<string>;
  movements: Set<string>;
  nations: Set<string>;
  cultures: Set<string>;
  religions: Set<string>;
  colonies: Set<string>;
  externalPowers: Set<string>;
  events: Set<string>;
  /** interest groups and parties (docs/03 § 3.7) */
  groups?: Set<string>;
  parties?: Set<string>;
  /** province alias → real id */
  provinceAliases?: Record<string, string>;
}

export interface CompileOptions {
  /** milestones forbid `random` */
  forbidRandom?: boolean;
  /** director proposals forbid some effects */
  director?: boolean;
  /** allow `$THIS`, `$PLAYER`, `$FROM` placeholders */
  allowPlaceholders?: boolean;
  /** ids created earlier in the same proposal (character.spawn), accepted as valid characters */
  extraCharacters?: Set<string>;
  extraMovements?: Set<string>;
  /** enforce effect caps (director) */
  enforceCaps?: boolean;
  /** spec 0.11.0 pau-9: a free bill's caps scale with its size */
  capScale?: number;
}

export class DslError extends Error {
  constructor(
    message: string,
    public code: string,
  ) {
    super(message);
  }
}

const CRISIS_KINDS = ['oriental_crisis', 'border_incident', 'succession', 'colonial_clash', 'opium', 'unequal_treaty'];
const PLACEHOLDERS = new Set(['$THIS', '$PLAYER', '$FROM', '$TARGET', '$PROVINCE', '$ANTAGONIST', '$CHARACTER', '$MOVEMENT', '$ALLY', '$RIVAL', '$OWN_PROVINCE', '$TARGET_PROVINCE', '$COLONY_PROVINCE', '$RULER', '$HEIR', '$MINISTER']);

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = new Array(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[n];
}

function suggest(id: string, set: Set<string>): string {
  let best = '';
  let bestD = Infinity;
  for (const s of set) {
    const d = levenshtein(id, s);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best && bestD <= Math.max(3, id.length / 3) ? `; did you mean ${best}?` : '';
}

function checkId(kind: string, id: unknown, set: Set<string>, opts: CompileOptions, idx?: WorldIndex): void {
  if (typeof id !== 'string') throw new DslError(`${kind} id must be a string, got ${JSON.stringify(id)}`, 'bad_arg');
  if (opts.allowPlaceholders && PLACEHOLDERS.has(id)) return;
  if (kind === 'Province' && idx?.provinceAliases && idx.provinceAliases[id]) return;
  if (!set.has(id)) throw new DslError(`${kind} ${id} not found${suggest(id, set)}`, 'unknown_id');
}

function checkEnum(kind: string, v: unknown, values: readonly string[]): void {
  if (typeof v !== 'string' || !values.includes(v))
    throw new DslError(`${kind} must be one of ${values.join(', ')}; got ${JSON.stringify(v)}`, 'bad_enum');
}

function checkNumber(v: unknown, what: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new DslError(`${what} must be a number, got ${JSON.stringify(v)}`, 'bad_arg');
  return v;
}

export function checkValuePath(path: unknown, idx: WorldIndex, opts: CompileOptions): void {
  if (typeof path !== 'string') throw new DslError('get path must be a string', 'bad_path');
  const parts = path.split('.');
  const scope = parts[0];
  if (scope === 'world') {
    if (!(VALUE_PATHS.world as readonly string[]).includes(parts.slice(1).join('.')))
      throw new DslError(`Unknown world path ${path}`, 'bad_path');
    return;
  }
  if (scope === 'state') {
    checkId('State', parts[1], idx.states, opts, idx);
    const field = parts.slice(2).join('.');
    if (!(VALUE_PATHS.state as readonly string[]).includes(field))
      throw new DslError(`Unknown state field ${field} in ${path}; allowed: ${VALUE_PATHS.state.join(', ')}`, 'bad_path');
    return;
  }
  if (scope === 'province') {
    checkId('Province', parts[1], idx.provinces, opts, idx);
    const field = parts.slice(2).join('.');
    if (!(VALUE_PATHS.province as readonly string[]).includes(field))
      throw new DslError(`Unknown province field ${field} in ${path}`, 'bad_path');
    return;
  }
  if (scope === 'diplomacy' && parts[1] === 'relations') {
    const [a, b] = (parts[2] ?? '').split(':');
    checkId('State', a, idx.states, opts, idx);
    checkId('State', b, idx.states, opts, idx);
    return;
  }
  throw new DslError(`Unknown path ${path}`, 'bad_path');
}

function checkValue(v: unknown, idx: WorldIndex, opts: CompileOptions): void {
  if (typeof v === 'number' || typeof v === 'string') return;
  if (Array.isArray(v) && v[0] === 'get' && v.length === 2) return checkValuePath(v[1], idx, opts);
  throw new DslError(`Invalid value ${JSON.stringify(v)}`, 'bad_value');
}

function checkArg(kind: ArgKind, v: unknown, idx: WorldIndex, opts: CompileOptions): void {
  switch (kind) {
    case 'state':
      return checkId('State', v, idx.states, opts, idx);
    case 'states':
      if (!Array.isArray(v)) throw new DslError('expected array of states', 'bad_arg');
      v.forEach((x) => checkId('State', x, idx.states, opts, idx));
      return;
    case 'province':
      return checkId('Province', v, idx.provinces, opts, idx);
    case 'provinces':
      if (!Array.isArray(v) || v.length === 0) throw new DslError('expected non-empty array of provinces', 'bad_arg');
      v.forEach((x) => checkId('Province', x, idx.provinces, opts, idx));
      return;
    case 'nation':
      return checkId('Nation', v, idx.nations, opts, idx);
    case 'religion':
      return checkId('Religion', v, idx.religions, opts, idx);
    case 'culture':
      return checkId('Culture', v, idx.cultures, opts, idx);
    case 'cultureOrNull':
      if (v === null) return;
      return checkId('Culture', v, idx.cultures, opts, idx);
    case 'government':
      return checkEnum('Government', v, GOVERNMENTS);
    case 'ideology':
      return checkEnum('Ideology', v, IDEOLOGIES);
    case 'reform':
      return checkEnum('Reform', v, REFORM_IDS);
    case 'number':
      checkNumber(v, 'argument');
      return;
    case 'string':
      if (typeof v !== 'string') throw new DslError(`expected string, got ${JSON.stringify(v)}`, 'bad_arg');
      return;
    case 'value':
      return checkValue(v, idx, opts);
    case 'treatyType':
      return checkEnum('Treaty type', v, TREATY_TYPES);
    case 'tier':
      return checkEnum('Tier', v, TIERS);
    case 'rankCat':
      return checkEnum('Ranking category', v, RANK_CATEGORIES);
    case 'movementKind':
      return checkEnum('Movement kind', v, MOVEMENT_KINDS);
    case 'movement': {
      const set = opts.extraMovements ? new Set([...idx.movements, ...opts.extraMovements]) : idx.movements;
      return checkId('Movement', v, set, opts, idx);
    }
    case 'goal':
      return checkEnum('Movement goal', v, MOVEMENT_GOALS);
    case 'character': {
      const set = opts.extraCharacters ? new Set([...idx.characters, ...opts.extraCharacters]) : idx.characters;
      return checkId('Character', v, set, opts, idx);
    }
    case 'role':
      return checkEnum('Role', v, CHARACTER_ROLES);
    case 'trait':
      return checkEnum('Trait', v, TRAITS as unknown as string[]);
    case 'yearMonth':
      if (typeof v !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw new DslError(`expected YYYY-MM, got ${JSON.stringify(v)}`, 'bad_arg');
      return;
    case 'era':
      return checkEnum('Era', v, ERAS.map((e) => e.id));
    case 'techArea':
      return checkEnum('Tech area', v, TECH_AREAS);
    case 'colony':
      return checkId('Colony', v, idx.colonies, opts, idx);
    case 'externalPower':
      return checkId('External power', v, idx.externalPowers, opts, idx);
    case 'addRemove':
      return checkEnum('add/remove', v, ['add', 'remove']);
    case 'cbType':
      if (!normalizeCbType(v)) throw new DslError(`Unknown CB type ${JSON.stringify(v)}`, 'bad_enum');
      return;
    case 'warGoal':
      if (!normalizeWarGoal(v)) throw new DslError(`Unknown war goal ${JSON.stringify(v)}`, 'bad_enum');
      return;
    case 'eventId':
      return checkId('Event', v, idx.events, opts, idx);
    case 'object':
      if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new DslError('expected object', 'bad_arg');
      return;
    case 'group':
      return checkId('Group', v, idx.groups ?? new Set(), opts, idx);
    case 'party':
      return checkId('Party', v, idx.parties ?? new Set(), opts, idx);
    case 'law':
      return checkEnum('Law', v, LAW_IDS);
    case 'cond':
      return compileCondition(v, idx, opts);
    case 'conds':
    case 'any':
      return;
  }
}

/** Validates a condition. Throws DslError with a readable message. */
export function compileCondition(c: unknown, idx: WorldIndex, opts: CompileOptions = {}): void {
  if (!Array.isArray(c) || c.length === 0 || typeof c[0] !== 'string')
    throw new DslError(`Condition must be a non-empty array starting with an operator; got ${JSON.stringify(c)}`, 'bad_shape');
  const [op, ...args] = c as [string, ...unknown[]];
  const def = CONDITIONS[op];
  if (!def) throw new DslError(`Unknown condition operator "${op}"`, 'unknown_op');
  if (op === 'random' && opts.forbidRandom) throw new DslError('random is forbidden in milestones', 'random_forbidden');
  if (op === 'and' || op === 'or') {
    if (args.length === 0) throw new DslError(`${op} needs at least one argument`, 'bad_arity');
    args.forEach((a) => compileCondition(a, idx, opts));
    return;
  }
  if (args.length !== def.args.length)
    throw new DslError(`${op} expects ${def.args.length} arguments (${def.args.join(', ')}), got ${args.length}`, 'bad_arity');
  def.args.forEach((k, i) => checkArg(k, args[i], idx, opts));
  if (op === 'random') {
    const p = args[0] as number;
    if (p < 0 || p > 1) throw new DslError('random probability must be within 0..1', 'bad_arg');
  }
}

const STATE_SCOPED = (name: string) => name.startsWith('state.');

/** Validates an effect. Returns its budget weight. */
export function compileEffect(e: unknown, idx: WorldIndex, opts: CompileOptions = {}): number {
  if (!Array.isArray(e) || e.length === 0 || typeof e[0] !== 'string')
    throw new DslError(`Effect must be a non-empty array starting with its name; got ${JSON.stringify(e)}`, 'bad_shape');
  const [name, ...args] = e as [string, ...unknown[]];
  const def = EFFECTS[name];
  if (!def) throw new DslError(`Unknown effect "${name}"`, 'unknown_effect');
  if (opts.director && def.directorForbidden) throw new DslError(`Effect ${name} is forbidden to the Director`, 'forbidden_effect');
  if (name === 'as') {
    if (args.length < 2) throw new DslError('as needs a state and at least one effect', 'bad_arity');
    checkArg('state', args[0], idx, opts);
    let w = 0;
    for (const inner of args.slice(1)) {
      // spec 0.12.0 ord-1: a bill opens in the state named by `as` (a law stirred in a dependency)
      if (!Array.isArray(inner) || typeof inner[0] !== 'string' || !(STATE_SCOPED(inner[0]) || inner[0] === 'bill.open'))
        throw new DslError('as only wraps state.* effects and bill.open', 'bad_shape');
      w += compileEffect(inner, idx, opts);
    }
    return w;
  }
  const minArgs = def.args.length - (def.optional ?? 0);
  if (args.length < minArgs || args.length > def.args.length)
    throw new DslError(`${name} expects ${minArgs === def.args.length ? def.args.length : `${minArgs}–${def.args.length}`} arguments (${def.args.join(', ')}), got ${args.length}`, 'bad_arity');
  def.args.forEach((k, i) => i < args.length && checkArg(k, args[i], idx, opts));
  if (name === 'diplo.convokeCongress' && args.length > 2) {
    const o = args[2] as Record<string, unknown>;
    for (const k of Object.keys(o)) if (k !== 'war' && k !== 'subject') throw new DslError(`diplo.convokeCongress options take only war and subject; got ${k}`, 'bad_arg');
    if (o.war !== undefined && (typeof o.war !== 'string' || !o.war.startsWith('war_'))) throw new DslError('diplo.convokeCongress war must be a war id (war_…)', 'bad_arg');
    if (o.subject !== undefined) checkId('State', o.subject, idx.states, opts, idx);
  }
  if (name === 'diplo.mediate' && args[0] === args[1]) throw new DslError('diplo.mediate needs two different states', 'bad_arg');
  if (name === 'diplo.declareWar' && opts.director && args[1] === '$PLAYER')
    throw new DslError('Director cannot declare war on the player', 'forbidden_effect');
  // magnitude for weight and caps: last numeric arg
  const numeric = args.filter((a) => typeof a === 'number') as number[];
  // movement.target [movement, shift, months]: the cap bounds the shift; months have their own bound
  const magnitude = name === 'movement.target' ? Math.abs(Number(args[1])) : numeric.length ? Math.abs(numeric[numeric.length - 1]) : 1;
  if (name === 'movement.target' && !(Number(args[2]) >= 1 && Number(args[2]) <= (opts.director ? 120 : 240))) throw new DslError(`movement.target months must be 1..${opts.director ? 120 : 240}`, 'bad_arg');
  if (opts.enforceCaps && def.cap !== undefined && magnitude > def.cap * (opts.capScale ?? 1) + 1e-9)
    throw new DslError(`${name} magnitude ${magnitude} exceeds cap ±${def.cap * (opts.capScale ?? 1)}`, 'cap_exceeded');
  if (name === 'state.loan' && !(Number(args[0]) > 0)) throw new DslError('state.loan takes a positive amount (to repay or forgive, use state.debt)', 'bad_arg');
  if (name === 'diplo.cohesion' && !['europe', 'americas', 'asia', 'africa'].includes(String(args[0]))) throw new DslError('diplo.cohesion area must be one of europe, americas, asia, africa', 'bad_enum');
  if (name === 'diplo.convokeCrisis' && !CRISIS_KINDS.includes(String(args[0]))) throw new DslError(`crisis kind must be one of ${CRISIS_KINDS.join(', ')}`, 'bad_enum');
  if (name === 'group.transform' || name === 'group.split') {
    const spec = args[1] as Record<string, unknown>;
    if (name === 'group.split') {
      if (typeof spec.name !== 'string' || !spec.name.trim()) throw new DslError('group.split needs name', 'bad_arg');
      if (typeof spec.share !== 'number' || spec.share < 0.1 || spec.share > 0.6) throw new DslError('group.split share must be 0.1–0.6', 'bad_arg');
    }
    if (spec.name !== undefined && (typeof spec.name !== 'string' || spec.name.length > 60)) throw new DslError('group name must be a string up to 60 chars', 'bad_arg');
    if (spec.ideals !== undefined) {
      if (typeof spec.ideals !== 'object' || spec.ideals === null) throw new DslError('ideals must be {law: level}', 'bad_arg');
      for (const [k, lv] of Object.entries(spec.ideals as Record<string, unknown>)) {
        checkEnum('Law', k, LAW_IDS);
        if (typeof lv !== 'number' || lv < 0 || lv > (k === 'tariff' ? 2 : 3)) throw new DslError(`ideal for ${k} out of range`, 'bad_arg');
      }
    }
  }
  if (name === 'bill.open') {
    // spec 0.11.0 pau-9: a bill's own effects compile with the caps scaled by its size; wars, borders, regimes and laws are not bills
    const spec = args[0] as { title?: unknown; size?: unknown; effects?: unknown; clauses?: { effects?: unknown }[] };
    if (!spec || typeof spec !== 'object' || typeof spec.title !== 'string' || !spec.title.trim()) throw new DslError('bill.open needs a draft with a title', 'bad_arg');
    const scale = { small: 0.5, medium: 1, large: 1.5 }[String(spec.size)];
    if (!scale) throw new DslError('bill.open size must be small, medium or large', 'bad_enum');
    if (!Array.isArray(spec.effects) || !spec.effects.length) throw new DslError('bill.open needs effects', 'bad_arg');
    const inner = [...spec.effects, ...(spec.clauses ?? []).flatMap((c) => (Array.isArray(c.effects) ? c.effects : []))];
    for (const e of inner) if (Array.isArray(e) && FORBIDDEN_IN_BILL.test(String(e[0]))) throw new DslError(`${String(e[0])} is forbidden in a bill`, 'forbidden_effect');
    compileEffects(inner, idx, { ...opts, capScale: scale });
  }
  if (name === 'party.found') {
    const spec = args[1] as Record<string, unknown>;
    if (typeof spec.name !== 'string' || !spec.name.trim() || spec.name.length > 60) throw new DslError('party.found needs name', 'bad_arg');
    checkEnum('Ideology', spec.ideology, IDEOLOGIES);
    // spec 0.6.3: the base is optional — without it, the party takes its ideology's usual base (newParty)
    if (spec.base !== undefined && (typeof spec.base !== 'object' || spec.base === null)) throw new DslError('party.found base must be {groupType: weight}', 'bad_arg');
    for (const [k, w] of Object.entries((spec.base ?? {}) as Record<string, unknown>)) {
      checkEnum('Group type', k, GROUP_TYPES);
      if (typeof w !== 'number' || w < 0 || w > 1) throw new DslError('base weights are 0–1', 'bad_arg');
    }
  }
  if (name === 'character.spawn') {
    const spec = args[0] as Record<string, unknown>;
    if (typeof spec.id !== 'string' || !/^CHAR_[A-Z0-9_]+$/.test(spec.id))
      throw new DslError('character.spawn needs id CHAR_*', 'bad_arg');
    checkId('State', spec.state, idx.states, opts, idx);
    if (spec.role !== undefined) checkEnum('Role', spec.role, CHARACTER_ROLES);
    if (typeof spec.name !== 'string') throw new DslError('character.spawn needs name', 'bad_arg');
  }
  const flat = ['state.treasury', 'state.armySize', 'state.loan', 'state.debt'].includes(name);
  const usesMagnitude = numeric.length > 0 && !['diplo.grantCb', 'diplo.treaty', 'event.schedule', 'movement.spawn'].includes(name);
  return usesMagnitude ? def.weight * magnitude * (flat ? 1 : 1) : def.weight;
}

/** spec 0.11.0 pau-9: what a free bill may not do (wars, treaties, borders, regimes, laws: those have their own roads) */
export const FORBIDDEN_IN_BILL = /^(diplo\.|state\.(annex|release|government|reform|law|rulingIdeology|religion|setRuler|rename|flag|declare)|nation\.|character\.kill|event\.|ambition\.|colony\.|exterior\.|province\.(transfer|addCore|removeCore)|bill\.)/;

export function compileEffects(effects: unknown[], idx: WorldIndex, opts: CompileOptions = {}): number {
  let w = 0;
  const extraCharacters = new Set(opts.extraCharacters ?? []);
  for (const e of effects) {
    if (Array.isArray(e) && e[0] === 'character.spawn' && typeof (e[1] as { id?: string })?.id === 'string')
      extraCharacters.add((e[1] as { id: string }).id);
  }
  for (const e of effects) w += compileEffect(e, idx, { ...opts, extraCharacters });
  return w;
}

const KIND_PT: Record<string, string> = { State: 'Estado', Province: 'província', Character: 'personagem', Movement: 'movimento', War: 'guerra', Nation: 'nação', Religion: 'religião', Culture: 'cultura', Event: 'evento', Colony: 'colônia', Group: 'grupo', Party: 'partido', 'External power': 'potência externa' };
/** spec 0.6.3: a DSL refusal in words the player reads (the English message stays for the Director's feedback) */
export function dslErrorPt(message: string, code?: string): string {
  const got = /got (".*?"|\S+)\s*$/.exec(message)?.[1] ?? /"(.*?)"/.exec(message)?.[1];
  if (/^Unknown CB type/.test(message)) return `motivo de guerra que o jogo não conhece (${got ?? '?'})`;
  if (/^Unknown war goal/.test(message)) return `objetivo de guerra que o jogo não conhece (${got ?? '?'})`;
  if (/party\.found base must be/.test(message)) return 'base do partido malformada (grupos e pesos de 0 a 1)';
  if (/needs name/.test(message)) return 'falta o nome';
  if (/cannot declare war on the player/.test(message)) return 'o Diretor não declara guerra ao jogador';
  // spec 0.12.2 dsl-6: the shape errors, in words
  if (/as only wraps/.test(message)) return '"as" só vale para efeitos do Estado (state.*) e pautas; os demais já dizem o alvo';
  if (/as needs a state/.test(message)) return '"as" precisa de um Estado e de pelo menos um efeito';
  if (/must be a non-empty array starting with its name/.test(message)) return 'o efeito não está no formato ["nome", argumentos…]';
  switch (code) {
    case 'unknown_id': {
      const kind = Object.keys(KIND_PT).find((k) => message.startsWith(k));
      return `${kind ? KIND_PT[kind] : 'algo citado'} que não existe no mundo`;
    }
    case 'bad_enum':
      return `valor que o jogo não aceita${got ? ` (${got.replace(/"/g, '')})` : ''}`;
    case 'bad_arity':
      return 'faltam ou sobram informações no efeito';
    case 'unknown_effect':
    case 'unknown_op':
      return 'efeito que o jogo não conhece';
    case 'forbidden_effect':
      return 'efeito proibido ao Diretor';
    case 'cap_exceeded':
      return 'passa do limite permitido';
    case 'random_forbidden':
      return 'sorteio não é permitido aqui';
    case 'bad_arg':
      return /must be a number/.test(message) ? 'número inválido' : 'informação inválida no efeito';
    default:
      return 'efeito malformado';
  }
}
