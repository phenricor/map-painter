// Deterministic heuristic player (docs/09 § 6): follows an ambition greedily.
import type { Ambition, GameState, PlayerAction, StateId } from '@mp/shared';
import { Ctx, evaluate, canFormNation, investmentAllowed, ambitionFromDef } from '@mp/engine';
import { loadContent } from '@mp/content';

export interface HeuristicSpec {
  state: StateId;
  /** ambition id from content (ambitions/*.json) or an inline ambition */
  ambition: string | Ambition;
}

export function heuristicPlayerActions(s: GameState, spec: HeuristicSpec, init: boolean): PlayerAction[] {
  const actions: PlayerAction[] = [];
  const ctx = new Ctx(s);
  if (init) {
    const amb = typeof spec.ambition === 'string' ? ambitionFromDef(loadContent().ambitions.find((a) => a.id === spec.ambition)!, spec.state) : spec.ambition;
    // apply immediately (setup)
    s.ambitions.player.push({ ...amb, owner: spec.state, status: 'active', progress: 0, createdOn: { ...s.meta.date } });
    s.settings.autoWar = true;
    s.meta.autopilot = true;
    const st = s.states[spec.state];
    const t = new Set(amb.themes);
    st.strategy = { expand: t.has('expansion') || t.has('unification') ? 0.8 : 0.4, industrialize: t.has('industrialization') ? 0.8 : 0.5, reform: t.has('reform') ? 0.8 : 0.4, align: st.strategy?.align ?? [], contain: amb.antagonists.map((a) => a.state).filter((x): x is string => !!x), riskTolerance: 0.6 };
    return [];
  }
  const me = s.meta.playerState;
  // events: choose the option whose effects most help the next milestone, else the default
  const amb0 = s.ambitions.player.find((a) => a.status === 'active');
  const foes = new Set((amb0?.antagonists ?? []).map((a) => a.state));
  for (const pe of s.pendingEvents) {
    // allies keep allies: honour calls to arms unless the caller is an antagonist
    const honor = pe.event.id === 'system.call_to_arms' && !foes.has(pe.event.anchors[1]) ? pe.event.choices.find((c) => c.id === 'honor') : undefined;
    const ch = honor ?? pe.event.choices.find((c) => c.effects.length > 0 && pe.event.kind === 'opportunity') ?? pe.event.choices.find((c) => c.default) ?? pe.event.choices[0];
    if (ch) actions.push({ type: 'event.choose', uid: pe.uid, choiceId: ch.id });
  }
  // incoming proposals: accept alliances with non-antagonists, accept peace offers
  const amb = s.ambitions.player.find((a) => a.status === 'active');
  const antagonists = new Set((amb?.antagonists ?? []).map((a) => a.state));
  for (const m of s.diplomacy.incoming) {
    const accept = m.action === 'propose_peace' ? true : !antagonists.has(m.from);
    actions.push({ type: 'diplo.reply', messageId: m.id, accept });
  }
  // the Cavour play: court a great power that also wants to contain our main antagonist, then ally with it
  if (amb && s.meta.date.month % 3 === 0 && !ctx.allies(me).some((a) => s.states[a]?.tier === 'great_power')) {
    const main = amb.antagonists.map((a) => a.state).find((x): x is string => !!x && s.states[x]?.tier === 'great_power');
    const patron = s.diplomacy.concert.members
      .filter((g) => g !== me && g !== main && ctx.exists(g) && !antagonists.has(g) && (!main || s.states[g].strategy?.contain.includes(main)))
      .sort((a, b) => ctx.relation(me, b) - ctx.relation(me, a))[0];
    if (patron) actions.push({ type: 'diplo', action: ctx.relation(me, patron) > 50 ? 'alliance' : 'improve_relations', target: patron });
  }
  // form nations when possible
  for (const n of loadContent().nations) if (n.formable && canFormNation(ctx, me, n.id).ok) actions.push({ type: 'nation.form', nation: n.id });
  // AI-like budget: the engine's AI already manages army; set priorities from the ambition themes once a year
  if (s.meta.date.month === 1 && amb) {
    const t = new Set(amb.themes);
    actions.push({ type: 'budget.set', priorities: { army: t.has('expansion') || t.has('unification') ? 2 : 1, navy: t.has('naval') || t.has('colonial') ? 2 : 0, education: t.has('reform') ? 2 : 1, infrastructure: t.has('industrialization') ? 2 : 1, industry: t.has('industrialization') ? 2 : 1 } });
  }
  void evaluate;
  void investmentAllowed;
  return actions;
}
