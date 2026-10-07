// Deterministic fallback Director (docs/04 § 10): parametric templates filled with real anchors.
import type { Ambition, StateId } from '@mp/shared';
import { sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import type { ProposalItem } from './validate';
import { validateItem, worldIndex, signature } from './validate';
import type { GeneratorTemplate } from '@mp/content';
import { prestigeRanking } from '../systems/rank';

/** province ids mentioned anywhere in a condition */
function provincesIn(c: unknown, out: Set<string>): void {
  if (Array.isArray(c)) c.forEach((x) => provincesIn(x, out));
  else if (typeof c === 'string' && c.startsWith('PROV_')) out.add(c);
  else if (typeof c === 'string' && c.includes('province.PROV_')) out.add(c.split('.')[1]);
}

export interface Slots {
  $PROVINCE?: string;
  $ANTAGONIST?: string;
  $CHARACTER?: string;
  $MOVEMENT?: string;
  $ALLY?: string;
  $RIVAL?: string;
}

export function fillSlots(ctx: Ctx, player: StateId, amb: Ambition | undefined): Slots {
  const st = ctx.s.states[player];
  const slots: Slots = {};
  // province: the next milestone's provinces, owned or not; else the most developed own province
  const next = amb?.milestones.find((m) => !m.achievedOn);
  const provs = new Set<string>();
  if (next) provincesIn(next.condition, provs);
  const resolved = [...provs].map((p) => ctx.resolveProvince(p)).filter((p) => ctx.s.provinces[p]);
  slots.$PROVINCE =
    resolved.sort()[0] ??
    ctx
      .provincesOf(player)
      .slice()
      .sort((a, b) => ctx.s.provinces[b].development * ctx.s.provinces[b].population - ctx.s.provinces[a].development * ctx.s.provinces[a].population || (a < b ? -1 : 1))[0];
  // antagonist: strongest existing antagonist; else the rival with worst relations
  const ants = (amb?.antagonists ?? []).map((a) => a.state).filter((x): x is string => !!x && ctx.exists(x));
  const ranking = prestigeRanking(ctx);
  slots.$ANTAGONIST = ants.sort((a, b) => ranking.indexOf(a) - ranking.indexOf(b))[0];
  const others = ctx.liveStates().filter((x) => x !== player && ctx.s.states[x].tier !== 'insurgent' && !ctx.s.states[x].flags.rebel);
  const byRel = others.slice().sort((a, b) => ctx.relation(player, a) - ctx.relation(player, b) || (a < b ? -1 : 1));
  slots.$RIVAL = byRel.find((x) => ctx.neighbors(player).includes(x)) ?? byRel[0];
  slots.$ALLY = byRel[byRel.length - 1];
  if (!slots.$ANTAGONIST) slots.$ANTAGONIST = slots.$RIVAL;
  const chars = [st.headOfGovernment, st.foreignMinister, st.heir, ...st.army.generals].filter((c): c is string => !!c && !!ctx.s.characters[c] && !ctx.s.characters[c].died);
  slots.$CHARACTER = chars[0] ?? st.ruler;
  const mvs = st.movements.map((m) => ctx.s.movements[m]).filter((m) => m && !m.dead).sort((a, b) => b.strength - a.strength || (a.id < b.id ? -1 : 1));
  slots.$MOVEMENT = mvs[0]?.id;
  return slots;
}

function fillText(ctx: Ctx, t: string, slots: Slots, player: StateId): string {
  const st = ctx.s.states[player];
  const name = (k: keyof Slots) => {
    const v = slots[k];
    if (!v) return '';
    if (k === '$PROVINCE') return ctx.provinceName(v);
    if (k === '$CHARACTER') return ctx.s.characters[v]?.name ?? v;
    if (k === '$MOVEMENT') return ctx.s.movements[v]?.name ?? v;
    return ctx.stateName(v);
  };
  return t
    .replaceAll('{STATE}', st.name)
    .replaceAll('{CAPITAL}', ctx.provinceName(st.capital))
    .replaceAll('{PROVINCE}', name('$PROVINCE'))
    .replaceAll('{ANTAGONIST}', name('$ANTAGONIST'))
    .replaceAll('{CHARACTER}', name('$CHARACTER'))
    .replaceAll('{MOVEMENT}', name('$MOVEMENT'))
    .replaceAll('{ALLY}', name('$ALLY'))
    .replaceAll('{RIVAL}', name('$RIVAL'))
    .replaceAll('{YEAR}', String(ctx.date.year));
}

function bindDeep(v: unknown, slots: Slots, player: StateId): unknown {
  if (Array.isArray(v)) return v.map((x) => bindDeep(x, slots, player));
  if (typeof v === 'string') {
    if (v === '$THIS' || v === '$PLAYER') return player;
    if (v in slots) return (slots as Record<string, string | undefined>)[v] ?? v;
  }
  return v;
}

/** Produces fallback proposal items for this call, already validated. */
export function fallbackProposals(ctx: Ctx, amb: Ambition | undefined, budget: { opportunities: number; complications: number }): ProposalItem[] {
  const player = ctx.player;
  const templates = ctx.content.generators as GeneratorTemplate[];
  if (!templates.length) return [];
  const slots = fillSlots(ctx, player, amb);
  const rng = ctx.rng('director/fallback');
  const themes = new Set(amb?.themes ?? []);
  const idx = worldIndex(ctx);
  const out: ProposalItem[] = [];
  const make = (kind: 'opportunity' | 'complication', remaining: number) => {
    const pool = templates.filter((t) => t.kind === kind && t.slots.every((s) => (slots as Record<string, string | undefined>)[`$${s}`]));
    const scored = rng.shuffle(pool.slice()).sort((a, b) => {
      const sa = a.themes.filter((x) => themes.has(x as never)).length - (ctx.s.director.themeCounts[a.themes[0] as never] ?? 0) * 0.1;
      const sb = b.themes.filter((x) => themes.has(x as never)).length - (ctx.s.director.themeCounts[b.themes[0] as never] ?? 0) * 0.1;
      return sb - sa;
    });
    for (const t of scored) {
      const anchors = t.slots.map((s) => (slots as Record<string, string | undefined>)[`$${s}`]).filter((x): x is string => !!x);
      anchors.unshift(player);
      const item: ProposalItem = {
        kind,
        title: fillText(ctx, t.title, slots, player).slice(0, 80),
        text: fillText(ctx, t.text, slots, player),
        anchors: [...new Set(anchors)],
        theme: (t.themes.find((x) => themes.has(x as never)) ?? t.themes[0]) as ProposalItem['theme'],
        image: t.image as ProposalItem['image'],
        expiresInTurns: 4,
        choices: t.choices.map((c) => ({ id: c.id, label: fillText(ctx, c.label, slots, player).slice(0, 60), effects: bindDeep(c.effects, slots, player) as unknown[] })),
      };
      // a template's signature uses its id to avoid repeating it too often
      const sig = signature({ kind, anchors: [t.id], theme: item.theme });
      if (ctx.s.director.proposals.some((p) => p.signature === sig && ctx.turn - p.turn <= ctx.bal.director.dedupeMonths)) continue;
      const v = validateItem(ctx, idx, item);
      if ('code' in v) continue;
      if (v.weight > remaining) continue;
      (item as ProposalItem & { _sig?: string })._sig = sig;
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

void sortedIds;
