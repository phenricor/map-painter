// Deterministic fallback Director (docs/04 § 10): parametric templates filled with real anchors.
// Spec 0.5.0 (evt-1..evt-5, evt-13): each slot is filled by role and owner ($OWN_PROVINCE is the player's,
// $TARGET_PROVINCE the antagonist's, $RULER/$HEIR/$MINISTER by office), a template may ask conditions of each slot
// (`requires`) and the kinds of movement it speaks of (`movementKinds`), and the trigger of the call picks the family
// of templates first (a defeat brings revanche, reform or armed neutrality, not a colonial charter).
import type { Ambition, DirectorTrigger, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import type { ProposalItem } from './validate';
import { validateItem, worldIndex, signature } from './validate';
import type { GeneratorTemplate } from '@mp/content';
import { prestigeRanking } from '../systems/rank';
import { evaluate, type Bindings } from '../rules/evaluate';
import { releaseTarget } from '../rules/effects';

/** province ids mentioned anywhere in a condition */
function provincesIn(c: unknown, out: Set<string>): void {
  if (Array.isArray(c)) c.forEach((x) => provincesIn(x, out));
  else if (typeof c === 'string' && c.startsWith('PROV_')) out.add(c);
  else if (typeof c === 'string' && c.includes('province.PROV_')) out.add(c.split('.')[1]);
}

export interface Slots {
  $PROVINCE?: string;
  $OWN_PROVINCE?: string;
  $TARGET_PROVINCE?: string;
  $COLONY_PROVINCE?: string;
  $ANTAGONIST?: string;
  $CHARACTER?: string;
  $MOVEMENT?: string;
  $ALLY?: string;
  $RIVAL?: string;
  $RULER?: string;
  $HEIR?: string;
  $MINISTER?: string;
}
type SlotKey = keyof Slots;

/** the order slots are filled in: later slots may ask conditions of earlier ones */
const SLOT_ORDER = ['RULER', 'HEIR', 'MINISTER', 'CHARACTER', 'MOVEMENT', 'ANTAGONIST', 'RIVAL', 'ALLY', 'OWN_PROVINCE', 'PROVINCE', 'TARGET_PROVINCE', 'COLONY_PROVINCE'] as const;
/** how many condition checks one template may spend looking for a combination of slots */
const SEARCH_BUDGET = 400;
const STATE_SLOTS = new Set(['ANTAGONIST', 'RIVAL', 'ALLY']);
/** implicit bounds on the state slots: an ally is a friend, a rival is not */
const ALLY_MIN_RELATION = 25;
const RIVAL_MAX_RELATION = 0;
const MAX_PROVINCE_CANDIDATES = 40;

/** the family of templates a Director trigger asks for (spec 0.5.0 evt-13) */
export function triggerFamily(t: Pick<DirectorTrigger, 'kind' | 'detail'> | undefined): string | undefined {
  if (!t) return undefined;
  switch (t.kind) {
    case 'peace':
      return t.detail === 'lost' ? 'defeat' : undefined;
    case 'player_lost_state':
      return 'defeat';
    case 'war_declared':
      return 'war';
    case 'revolution':
    case 'revolution_won':
    case 'revolution_crushed':
    case 'regime_change':
      return 'revolution';
    case 'ruler_died':
    case 'succession_crisis':
      return 'succession';
    case 'editor': {
      const op = String(t.detail ?? '').split(':')[0];
      if (['transfer_province', 'transfer_region', 'create_state', 'dissolve_state', 'treaty_add', 'treaty_remove', 'force_peace'].includes(op)) return 'editor_borders';
      if (['government', 'ideology', 'set_ruler', 'state_religion', 'reform', 'law', 'cabinet', 'election', 'seats', 'demand', 'pledge', 'party_set', 'party_create', 'party_remove', 'group_set', 'group_create', 'group_remove', 'state_identity'].includes(op)) return 'editor_regime';
      return 'editor';
    }
    default:
      return undefined;
  }
}

export interface FillContext {
  ctx: Ctx;
  player: StateId;
  amb: Ambition | undefined;
  /** the state that beat the player most recently (defeat family) */
  victor?: StateId;
  ranking: StateId[];
  byRel: StateId[];
  milestoneProvinces: string[];
}

export function fillContext(ctx: Ctx, player: StateId, amb: Ambition | undefined): FillContext {
  const next = amb?.milestones.find((m) => !m.achievedOn);
  const provs = new Set<string>();
  if (next) provincesIn(next.condition, provs);
  const milestoneProvinces = [...provs].map((p) => ctx.resolveProvince(p)).filter((p) => ctx.s.provinces[p]).sort();
  const others = ctx.liveStates().filter((x) => x !== player && ctx.s.states[x].tier !== 'insurgent' && !ctx.s.states[x].flags.rebel && ctx.s.states[x].flags.native === undefined);
  const byRel = others.slice().sort((a, b) => ctx.relation(player, a) - ctx.relation(player, b) || (a < b ? -1 : 1));
  let victor: StateId | undefined;
  let when = -1;
  for (const k of Object.keys(ctx.s.worldFlags).sort()) {
    if (!k.startsWith(`beaten:${player}:`)) continue;
    const t = Number(ctx.s.worldFlags[k]);
    const w = k.split(':')[2];
    if (t > when && ctx.turn - t <= 24 && ctx.exists(w)) {
      when = t;
      victor = w;
    }
  }
  return { ctx, player, amb, victor, ranking: prestigeRanking(ctx), byRel, milestoneProvinces };
}

const devScore = (ctx: Ctx, pid: string) => ctx.s.provinces[pid].development * ctx.s.provinces[pid].population;
const byDev = (ctx: Ctx) => (a: string, b: string) => devScore(ctx, b) - devScore(ctx, a) || (a < b ? -1 : 1);

/** the ordered candidates for a slot, before the template's own conditions */
function candidates(f: FillContext, slot: string, filled: Slots, t: GeneratorTemplate): string[] {
  const { ctx, player } = f;
  const st = ctx.s.states[player];
  const alive = (id: string | undefined) => !!id && !!ctx.s.characters[id] && !ctx.s.characters[id].died;
  const usedStates = new Set([filled.$ANTAGONIST, filled.$RIVAL, filled.$ALLY].filter(Boolean));
  switch (slot) {
    case 'ANTAGONIST': {
      const ants = (f.amb?.antagonists ?? []).map((a) => a.state).filter((x): x is string => !!x && ctx.exists(x) && x !== player);
      ants.sort((a, b) => f.ranking.indexOf(a) - f.ranking.indexOf(b));
      const neigh = ctx.neighbors(player);
      const near = new Set(ctx.horizon(player));
      const rest = [...f.byRel.filter((x) => neigh.includes(x)), ...f.byRel.filter((x) => !neigh.includes(x) && near.has(x) && ctx.relation(player, x) < 0)];
      return [...new Set([...(f.victor ? [f.victor] : []), ...ants, ...rest])];
    }
    case 'RIVAL': {
      // a rival is someone the player deals with (land, sea, treaties, wars), never a stranger at the other end of the world
      const neigh = ctx.neighbors(player);
      const near = new Set(ctx.horizon(player));
      return [...f.byRel.filter((x) => neigh.includes(x)), ...f.byRel.filter((x) => !neigh.includes(x) && near.has(x))].filter((x) => ctx.relation(player, x) <= RIVAL_MAX_RELATION && !usedStates.has(x));
    }
    case 'ALLY': {
      const near = new Set(ctx.horizon(player));
      return f.byRel
        .slice()
        .reverse()
        .filter((x) => near.has(x) && ctx.relation(player, x) >= ALLY_MIN_RELATION && !usedStates.has(x) && !ctx.atWarWith(player, x));
    }
    case 'RULER':
      return alive(st.ruler) ? [st.ruler] : [];
    case 'HEIR':
      return alive(st.heir) ? [st.heir!] : [];
    case 'MINISTER':
      return alive(st.headOfGovernment) && st.headOfGovernment !== st.ruler ? [st.headOfGovernment!] : [];
    case 'CHARACTER':
      return [...new Set([st.headOfGovernment, st.foreignMinister, st.heir, ...st.army.generals, st.ruler].filter((c): c is string => alive(c)))];
    case 'MOVEMENT': {
      const kinds = t.movementKinds;
      return st.movements
        .map((m) => ctx.s.movements[m])
        .filter((m) => m && !m.dead && (!kinds?.length || kinds.includes(m.kind)))
        .sort((a, b) => b.strength - a.strength || (a.id < b.id ? -1 : 1))
        .map((m) => m.id);
    }
    case 'OWN_PROVINCE':
    case 'PROVINCE': {
      // the capital is named by {CAPITAL}; the province of a scene is another one, unless there is no other
      const all = ctx.provincesOf(player);
      const mine = all.length > 1 ? all.filter((p) => p !== st.capital) : all;
      const set = new Set(mine);
      const first = f.milestoneProvinces.filter((p) => set.has(p));
      const support = filled.$MOVEMENT ? (ctx.s.movements[filled.$MOVEMENT]?.supportProvinces ?? []).filter((p) => set.has(p)) : [];
      const rest = mine.slice().sort(byDev(ctx));
      return [...new Set([...first, ...support, ...rest])].slice(0, MAX_PROVINCE_CANDIDATES);
    }
    case 'TARGET_PROVINCE': {
      const ant = filled.$ANTAGONIST;
      if (!ant) return [];
      const theirs = ctx.provincesOf(ant);
      const set = new Set(theirs);
      const first = f.milestoneProvinces.filter((p) => set.has(p));
      const border = theirs.filter((p) => ctx.adjacency(p).some((n) => ctx.s.provinces[n]?.owner === player)).sort(byDev(ctx));
      const rest = theirs.slice().sort(byDev(ctx));
      return [...new Set([...first, ...border, ...rest])].slice(0, MAX_PROVINCE_CANDIDATES);
    }
    case 'COLONY_PROVINCE':
      return ctx
        .provincesOf(player)
        .filter((p) => !!releaseTarget(ctx, p))
        .sort((a, b) => ctx.s.provinces[b].unrest - ctx.s.provinces[a].unrest || (a < b ? -1 : 1))
        .slice(0, MAX_PROVINCE_CANDIDATES);
    default:
      return [];
  }
}

/** Fills the slots a template needs, honouring its per-slot conditions; undefined when one cannot be filled. */
export function fillTemplateSlots(ctx: Ctx, t: GeneratorTemplate, f: FillContext = fillContext(ctx, ctx.player, ctx.s.ambitions.player.find((a) => a.status === 'active'))): Slots | undefined {
  const req = (t.requires ?? {}) as Record<string, unknown>;
  const needed = new Set([...t.slots, ...Object.keys(req).filter((k) => k !== 'THIS')]);
  const order = SLOT_ORDER.filter((s) => needed.has(s));
  // the player's offices are known to every condition (e.g. "no heir alive"), filled or not by the template
  const st = ctx.s.states[f.player];
  const alive = (id: string | undefined) => (id && ctx.s.characters[id] && !ctx.s.characters[id].died ? id : undefined);
  const roles: Bindings = { $RULER: alive(st?.ruler), $HEIR: alive(st?.heir), $MINISTER: alive(st?.headOfGovernment) };
  for (const k of Object.keys(roles) as (keyof Bindings)[]) if (!roles[k]) delete roles[k];
  const filled: Slots = {};
  const binds = (): Bindings => ({ ...roles, $THIS: f.player, $PLAYER: f.player, ...filled }) as Bindings;
  let budget = SEARCH_BUDGET;
  // a condition on the player alone is checked before any search
  const own = (c: unknown): boolean => (Array.isArray(c) ? c.every(own) : typeof c !== 'string' || !c.includes('$') || /^\$(THIS|PLAYER|RULER|HEIR|MINISTER)$|^(state|province)\.\$(THIS|PLAYER)\./.test(c));
  if (req.THIS !== undefined && own(req.THIS) && !evaluate(req.THIS, ctx, binds())) return undefined;
  // depth-first over the slots: a pair condition (ALLY in dispute with RIVAL) may need another candidate upstream
  const fill = (i: number): boolean => {
    if (i === order.length) return req.THIS === undefined || evaluate(req.THIS, ctx, binds());
    const slot = order[i];
    const key = `$${slot}` as SlotKey;
    const cond = req[slot];
    for (const c of candidates(f, slot, filled, t)) {
      if (budget-- <= 0) return false;
      if (STATE_SLOTS.has(slot) && c === f.player) continue;
      filled[key] = c;
      if ((cond === undefined || evaluate(cond, ctx, binds())) && fill(i + 1)) return true;
      delete filled[key];
    }
    return false;
  };
  return fill(0) ? filled : undefined;
}

/** The slots of the classic generator (kept for callers that want a picture of the player's anchors). */
export function fillSlots(ctx: Ctx, player: StateId, amb: Ambition | undefined): Slots {
  const f = fillContext(ctx, player, amb);
  const any: GeneratorTemplate = { id: 'any', kind: 'opportunity', themes: [], title: '', text: '', slots: [], choices: [] };
  const out: Slots = {};
  for (const slot of SLOT_ORDER) {
    const c = candidates(f, slot, out, any)[0];
    if (c) out[`$${slot}` as SlotKey] = c;
  }
  if (!out.$ANTAGONIST) out.$ANTAGONIST = out.$RIVAL;
  return out;
}

function fillText(ctx: Ctx, t: string, slots: Slots, player: StateId): string {
  const st = ctx.s.states[player];
  const name = (k: SlotKey) => {
    const v = slots[k];
    if (!v) return '';
    if (k === '$PROVINCE' || k === '$OWN_PROVINCE' || k === '$TARGET_PROVINCE' || k === '$COLONY_PROVINCE') return ctx.provinceName(v);
    if (k === '$CHARACTER' || k === '$RULER' || k === '$HEIR' || k === '$MINISTER') return ctx.s.characters[v]?.name ?? v;
    if (k === '$MOVEMENT') return ctx.s.movements[v]?.name ?? v;
    return ctx.stateName(v);
  };
  let out = t.replaceAll('{STATE}', st.name).replaceAll('{CAPITAL}', ctx.provinceName(st.capital)).replaceAll('{YEAR}', String(ctx.date.year));
  for (const slot of SLOT_ORDER) out = out.replaceAll(`{${slot}}`, name(`$${slot}` as SlotKey));
  return out;
}

function bindDeep(v: unknown, slots: Slots, player: StateId): unknown {
  if (Array.isArray(v)) return v.map((x) => bindDeep(x, slots, player));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, bindDeep(x, slots, player)]));
  if (typeof v === 'string') {
    if (v === '$THIS' || v === '$PLAYER') return player;
    if (v in slots) return (slots as Record<string, string | undefined>)[v] ?? v;
  }
  return v;
}

/** Produces fallback proposal items for this call, already validated. */
export function fallbackProposals(ctx: Ctx, amb: Ambition | undefined, budget: { opportunities: number; complications: number }, trigger?: Pick<DirectorTrigger, 'kind' | 'detail'>): ProposalItem[] {
  const player = ctx.player;
  const templates = ctx.content.generators as GeneratorTemplate[];
  if (!templates.length) return [];
  const f = fillContext(ctx, player, amb);
  const rng = ctx.rng('director/fallback');
  const themes = new Set(amb?.themes ?? []);
  const family = triggerFamily(trigger);
  const idx = worldIndex(ctx);
  const out: ProposalItem[] = [];
  const make = (kind: 'opportunity' | 'complication', remaining: number) => {
    const pool = templates.filter((t) => t.kind === kind && (!t.familyOnly || (!!family && !!t.families?.includes(family))));
    const scored = rng.shuffle(pool.slice()).sort((a, b) => {
      const sa = a.themes.filter((x) => themes.has(x as never)).length - (ctx.s.director.themeCounts[a.themes[0] as never] ?? 0) * 0.1;
      const sb = b.themes.filter((x) => themes.has(x as never)).length - (ctx.s.director.themeCounts[b.themes[0] as never] ?? 0) * 0.1;
      return sb - sa;
    });
    // the trigger's family first, then the ambition's themes
    const ordered = family ? [...scored.filter((t) => t.families?.includes(family)), ...scored.filter((t) => !t.families?.includes(family))] : scored;
    for (const t of ordered) {
      // a template's signature uses its id to avoid repeating it too often
      const theme = (t.themes.find((x) => themes.has(x as never)) ?? t.themes[0]) as ProposalItem['theme'];
      const sig = signature({ kind, anchors: [t.id], theme });
      if (ctx.s.director.proposals.some((p) => p.signature === sig && ctx.turn - p.turn <= ctx.bal.director.dedupeMonths)) continue;
      const slots = fillTemplateSlots(ctx, t, f);
      if (!slots) continue;
      const anchors = Object.values(slots).filter((x): x is string => !!x);
      anchors.unshift(player);
      const item: ProposalItem = {
        kind,
        title: fillText(ctx, t.title, slots, player).slice(0, 80),
        text: fillText(ctx, t.text, slots, player),
        anchors: [...new Set(anchors)],
        theme,
        image: t.image as ProposalItem['image'],
        expiresInTurns: 4,
        choices: t.choices.map((c) => ({ id: c.id, label: fillText(ctx, c.label, slots, player).slice(0, 60), effects: bindDeep(c.effects, slots, player) as unknown[] })),
      };
      const v = validateItem(ctx, idx, item);
      if ('code' in v) continue;
      if (v.weight > remaining) continue;
      (item as ProposalItem & { _sig?: string; _template?: string })._sig = sig;
      (item as ProposalItem & { _template?: string })._template = t.id;
      return { item, weight: v.weight };
    }
    return undefined;
  };
  const opp = make('opportunity', budget.opportunities);
  if (opp) out.push(opp.item);
  const resistance = ctx.s.settings.resistance / 100;
  if (rng.chance(0.25 + resistance * 0.7)) {
    const comp = make('complication', budget.complications + 4);
    if (comp) out.push(comp.item);
  }
  return out;
}
