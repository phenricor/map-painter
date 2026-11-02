// Deterministic heuristic player (docs/09 § 6; spec 0.30.0): declares an ambition (field + area) and follows it.
import type { AmbitionField, AreaRef, GameState, PlayerAction, StateId } from '@mp/shared';
import { Ctx, canFormNation, declareAmbition, leadAmbition, rivalAmbitions } from '@mp/engine';
import { loadContent } from '@mp/content';

export interface HeuristicSpec {
  state: StateId;
  /** ambition id from content (ambitions/*.json) or an inline field + area */
  ambition: string | { field: AmbitionField; area: AreaRef };
}

export function heuristicPlayerActions(s: GameState, spec: HeuristicSpec, init: boolean): PlayerAction[] {
  const actions: PlayerAction[] = [];
  const ctx = new Ctx(s);
  if (init) {
    const def = typeof spec.ambition === 'string' ? loadContent().ambitions.find((a) => a.id === spec.ambition) : undefined;
    const want = def ? { field: def.field, area: def.area as AreaRef } : typeof spec.ambition === 'string' ? undefined : spec.ambition;
    // apply immediately (setup): the ambition, the autopilot for the rest
    if (want && !s.power.ambitions.some((a) => a.owner === spec.state && a.status === 'active' && a.field === want.field && a.area.id === want.area.id)) declareAmbition(ctx, spec.state, want.field, want.area, 'gain', { quiet: true });
    s.settings.autoWar = true;
    s.meta.autopilot = true;
    return [];
  }
  const me = s.meta.playerState;
  // events: an opportunity's active choice, else the default
  const amb = leadAmbition(ctx, me);
  const foes = new Set(amb ? rivalAmbitions(ctx, amb).map((r) => r.owner) : []);
  for (const pe of s.pendingEvents) {
    // allies keep allies: honour calls to arms unless the caller is an antagonist
    const honor = pe.event.id === 'system.call_to_arms' && !foes.has(pe.event.anchors[1]) ? pe.event.choices.find((c) => c.id === 'honor') : undefined;
    const ch = honor ?? pe.event.choices.find((c) => c.effects.length > 0 && pe.event.kind === 'opportunity') ?? pe.event.choices.find((c) => c.default) ?? pe.event.choices[0];
    if (ch) actions.push({ type: 'event.choose', uid: pe.uid, choiceId: ch.id });
  }
  // incoming proposals: accept alliances with non-antagonists, accept peace offers
  const antagonists = foes;
  for (const m of s.diplomacy.incoming) {
    const accept = m.action === 'propose_peace' ? true : !antagonists.has(m.from);
    actions.push({ type: 'diplo.reply', messageId: m.id, accept });
  }
  // the Cavour play: court a great power that also wants to contain our main antagonist, then ally with it
  if (amb && s.meta.date.month % 3 === 0 && !ctx.allies(me).some((a) => s.states[a]?.tier === 'great_power')) {
    const main = [...antagonists].find((x) => s.states[x]?.tier === 'great_power');
    const patron = s.diplomacy.concert.members
      .filter((g) => g !== me && g !== main && ctx.exists(g) && !antagonists.has(g) && (!main || rivalAmbitions(ctx, leadAmbition(ctx, g) ?? amb).some((r) => r.owner === main)))
      .sort((a, b) => ctx.relation(me, b) - ctx.relation(me, a))[0];
    if (patron) actions.push({ type: 'diplo', action: ctx.relation(me, patron) > 50 ? 'alliance' : 'improve_relations', target: patron });
  }
  // form nations when possible
  for (const n of loadContent().nations) if (n.formable && canFormNation(ctx, me, n.id).ok) actions.push({ type: 'nation.form', nation: n.id });
  // AI-like budget: the engine's AI already manages army; set priorities from the ambition's field once a year
  if (s.meta.date.month === 1 && amb) {
    const f = amb.field;
    actions.push({ type: 'budget.set', priorities: { army: f === 'territorial' ? 2 : 1, navy: f === 'naval' || f === 'colonial' ? 2 : 0, education: 1, infrastructure: f === 'commercial' ? 2 : 1, industry: f === 'commercial' || f === 'ascent' ? 2 : 1 } });
  }
  return actions;
}
