// GameHost: owns the current GameState and exposes a message-friendly API (used by the Web Worker,
// the server-side tests and the smoke tests). Every mutation goes through logged actions → replayable.
import { lawOptionsView } from './views-politics';
import { choiceAdvice } from './systems/govagenda';
import { storyRecap, storySnapshot, storySuggestions, testProposal, type StorySnapshot } from './systems/story';
import { checkOrder } from './systems/orders';
import { peaceRevanchism } from './systems/punitive';
import { envoyLine, evaluateDraft } from './systems/peaceTalks';
import { clampTalksShift, describeTerms, sideOf } from './systems/war';
import { interlocutors } from './systems/audience';
import { populationView, provincePopulation } from './populationViews';
import { automationView } from './systems/automation';
import type { Ambition, BillDraft, EditorOp, GameState, LawId, LlmRequest, OrderDraft, PlayerAction, Settings, StateId, WarGoalKind } from '@mp/shared';
import { Ctx, type TickerItem } from './ctx';
import { debtView } from './systems/debt';
import { taxPreview, worksPlanner } from './economyViews';
import { reviewList, reviewView } from './views-review';
import { playPreview } from './systems/plays';
import { applyAction, stepInPlace, type ActionResult } from './tick';
import { createInitialState } from './state/create';
import { deserialize, serialize, type SaveFile } from './state/save';
import { applyEditorOp } from './systems/editor';
import { hashState } from './state/hash';
import * as V from './views';
import { immersionAlerts, lettersView, livesView, pressView, royalView, scenesView } from './views-immersion';
import * as R from './views-resources';
import * as T from './views-research';
import { gdpDetailView, gdpLineView, placeView, powerWhy, rankingsView } from './views-econ';
import { colonialView, conductView, limitsView, provinceRuinView } from './views-punitive';
import { agentsView, blocsView, commitmentsWith, relationWhy, treatiesWith, unilateralEffect } from './views-diplo';
import { blocDetail, blocScreen, empireWays, inviteDetail, releaseOffer, subjectionOffer, warCalls } from './views-blocs';
import type { Rung } from './systems/blocs';
import { enforceOption } from './systems/rulings';
import { deposedRegime } from './systems/politics';
import { GOVERNMENT_PT } from './rules/describe';
import { disloyaltyCost, warBond } from './systems/loyalty';
import { audienceKey, audienceTopics, clampReplyDelta, concessionsCheck, concessionsValue } from './systems/audience';
import { dealCheck, dealMenu, politicsAudienceContext } from './systems/factions';
import { courtView } from './systems/statecraft';
import { ambitionPathView, cabinetView, lawDetailView, minutesView } from './cabinetViews';
import { TREATY_PT } from './rules/describe';
import { agendaMenu, agendaPreview, askLabelPt, counterOfferPreview, packageAsks } from './systems/agenda';
import { INTEGRATION_LEVELS, INTEGRATION_PT, abdicationCost, powerConcerns } from './systems/integration';
import type { Concession, DiploActionKind, PeaceTerm } from '@mp/shared';
import { acceptance, provincePrice } from './systems/diplomacy';
import { compileCondition, DslError } from './rules/compile';
import { worldIndex } from './director/validate';
import { buildBriefing, anchorIds } from './director/briefing';
import { attitude } from './systems/diplomacy';
import { positionLabel } from './systems/audience';
import { DIPLO_ACTION_PT } from './views';
import { memoryBlock, scopeLabel } from './systems/memory';
import { evaluateOffer, evaluatePeaceProposal, evaluateSeparatePeace, leaderConsent, warForecast } from './systems/war';
import { humanizeIds, interventionMenu, previewIntervention, type InterventionBundle } from './systems/intervention';
import { ageAt, formatDatePt } from '@mp/shared';
import { llmToolDefs, runLlmTool } from './llm-tools';
import { commissionPreview, warCommissionContext } from './llm-war-tools';
import { campaignPreview, draftPreview, movementSupportPreview } from './views-bills';
import { orderPreview, programsView } from './views-orders';
import { crisisOutcomes } from './systems/crises';

export interface AdvanceResult {
  months: number;
  ticker: TickerItem[];
  interrupts: string[];
  llmRequests: LlmRequest[];
  results: ActionResult[];
}

export class GameHost {
  state!: GameState;
  /** snapshot before the last editor intervention (undo) */
  private beforeEditor?: GameState;

  newGame(opts: { seed: string; playerState: StateId; settings?: Partial<Settings>; name?: string }): void {
    this.state = createInitialState({ seed: opts.seed, playerState: opts.playerState, settings: opts.settings, gameName: opts.name });
    this.beforeEditor = undefined;
  }

  load(file: unknown): void {
    this.state = deserialize(file);
    this.beforeEditor = undefined;
  }

  save(): SaveFile {
    return serialize(this.state);
  }

  hash(): string {
    return hashState(this.state);
  }

  /** Applies a player action now; it is logged at the current turn (replay applies it before that turn's step). */
  act(action: PlayerAction): ActionResult {
    const ctx = new Ctx(this.state);
    this.state.log.push({ turn: this.state.meta.turn, kind: 'player', action });
    return applyAction(ctx, action);
  }

  /** Advance up to `months`; with `untilSomething` it stops at the first interrupt (docs/03 § 1.1). */
  advance(months = 1, untilSomething = false): AdvanceResult {
    const res: AdvanceResult = { months: 0, ticker: [], interrupts: [], llmRequests: [], results: [] };
    for (let i = 0; i < months; i++) {
      const r = stepInPlace(this.state, []);
      res.months++;
      res.ticker.push(...r.out.ticker);
      res.interrupts.push(...r.out.interrupts);
      res.llmRequests.push(...r.out.llmRequests);
      if (untilSomething && (r.out.interrupts.length || this.state.pendingEvents.length || this.state.meta.date.month === 1)) break;
      if (!untilSomething && (this.state.pendingEvents.some((p) => p.event.choices.length > 1) || r.out.llmRequests.length)) break;
    }
    return res;
  }

  editor(op: EditorOp): string | null {
    const before = structuredClone(this.state);
    const err = applyEditorOp(new Ctx(this.state), op);
    if (err) {
      this.state = before;
      return err;
    }
    this.beforeEditor = before;
    this.state.log.push({ turn: this.state.meta.turn, kind: 'editor', op });
    return null;
  }

  /**
   * Retcon request for the last editor intervention (docs/06 § 1.5): the diff and a fresh briefing.
   * Read-only: with the LLM available the editor does not queue the Director's extra "editor" call,
   * the retcon takes its place.
   */
  retconRequest(): { id: string; fn: 'director.retcon'; turn: number; payload: { diff: string; briefing: ReturnType<GameHost['briefing']>; model: string } } | null {
    const last = [...this.state.chronicle].reverse().find((e) => e.kind === 'editor.intervention');
    if (!last || last.data.retcon) return null;
    return {
      id: `retcon_${this.state.meta.turn}_${this.state.chronicle.length}`,
      fn: 'director.retcon',
      turn: this.state.meta.turn,
      payload: { diff: last.text, briefing: this.briefing(), model: this.state.settings.models.director },
    };
  }

  /** Conversational intervention: applied as one logged action; "undo" restores the state before it. */
  intervene(action: Extract<PlayerAction, { type: 'intervention.apply' }>): ActionResult {
    const before = structuredClone(this.state);
    const r = this.act(action);
    if (!r.ok) this.state = before;
    else this.beforeEditor = before;
    return r;
  }
  /** Pure: item-by-item preview of a proposed intervention. */
  interventionPreview(bundle: InterventionBundle) {
    return previewIntervention(this.state, bundle);
  }
  /** spec 0.15.0 cro-4/cro-5: what the engine takes of a Crônica proposal, the numbers it moves and its price */
  testProposal(bundle: InterventionBundle) {
    return testProposal(this.state, bundle);
  }
  /** spec 0.15.0 cro-7: the numbers of the states a session involves, and what changed since a snapshot */
  storySnapshot(ids: StateId[]) {
    return storySnapshot(this.state, ids);
  }
  storyRecap(snap: StorySnapshot, programs: string[] = []) {
    return storyRecap(this.state, snap, programs);
  }
  /** spec 0.15.0 cro-8: three requests from the moment, for a new session */
  storySuggestions() {
    return storySuggestions(this.state);
  }
  /** spec 0.15.0 cro-3: an order or program of the Crônica, checked as the Session's (title, effects, cost, months) */
  checkStoryOrder(order: OrderDraft) {
    return checkOrder(new Ctx(this.state), this.state.meta.playerState, order);
  }
  /** spec 0.5.0 bug-3: the Editor's words without internal ids */
  humanizeIds(text: string) {
    return humanizeIds(this.state, text);
  }
  /** Everything the intervention prompt needs: briefing (with campaign memory) and the ids the request mentions. */
  interventionContext(text: string) {
    return { briefing: this.briefing(), menu: interventionMenu(this.state, text), model: this.state.settings.models.director, date: formatDatePt(this.state.meta.date) };
  }
  /** 0.17.5: the map snapshot the server's lookup tools answer from (claude -p mode, where the engine tools are absent) */
  worldFacts() {
    return V.worldFacts(this.state);
  }

  undoEditor(): boolean {
    if (!this.beforeEditor) return false;
    this.state = this.beforeEditor;
    this.beforeEditor = undefined;
    return true;
  }

  // ------------------------------------------------------------ LLM tools (spec 0.10.0 llm-2, llm-3)
  /** the tool definitions a client-side tool loop offers the model */
  llmToolDefs(names?: string[]) {
    return llmToolDefs(names);
  }
  /** runs one tool the model asked for, against the live state (never mutates) */
  llmTool(name: string, args: Record<string, unknown>) {
    return runLlmTool(this.state, name, args);
  }

  /** spec 0.18.0 com-1: the war's snapshot for the War Commission */
  warCommissionContext(warId: string) {
    return warCommissionContext(new Ctx(this.state), warId);
  }
  /** spec 0.18.0 com-3: a Commission proposal checked by the engine (adopted with war.plan adopt) */
  commissionPreview(warId: string, proposal: Parameters<typeof commissionPreview>[2]) {
    return commissionPreview(new Ctx(this.state), warId, proposal);
  }

  // ------------------------------------------------------------ views
  topBar() {
    return V.topBar(this.state);
  }
  mapData() {
    return V.mapData(this.state);
  }
  mapFocus(id: StateId) {
    return V.mapFocus(this.state, id);
  }
  /** spec 0.10.1 rec-2..rec-4, pib-16 */
  provinceResources(pid: string) {
    return R.provinceResourcesView(this.state, pid);
  }
  good(good: string) {
    return R.goodView(this.state, good);
  }
  gdpCompare(compare?: StateId[]) {
    return R.gdpCompareView(this.state, compare);
  }
  /** spec 0.10.2 pes-1..pes-3: what a tech does in the player's country */
  techImpact(techId: string) {
    return T.techImpactView(this.state, techId);
  }
  province(id: string) {
    return V.provinceView(this.state, id);
  }
  stateInfo(id: StateId) {
    return V.stateView(this.state, id);
  }
  diplomacy() {
    return V.diplomacyOverview(this.state);
  }
  diplomacyOptions(target: StateId) {
    return V.diplomacyOptions(this.state, target);
  }
  concert() {
    return V.concertView(this.state);
  }
  /** spec 0.10.0 rnk-5 and pib-15 */
  rankings() {
    return rankingsView(this.state);
  }
  /** spec 0.10.0 gue-6 and col-7 */
  limits(id?: StateId) {
    return limitsView(this.state, id);
  }
  conduct(warId: string) {
    return conductView(this.state, warId);
  }
  provinceRuin(pid: string) {
    return provinceRuinView(this.state, pid);
  }
  colonial(id?: StateId) {
    return colonialView(this.state, id);
  }
  powerWhy(id: StateId) {
    return powerWhy(this.state, id);
  }
  place(id?: StateId) {
    return placeView(this.state, id);
  }
  gdpLine(id?: StateId) {
    return gdpLineView(this.state, id);
  }
  gdpDetail(id?: StateId) {
    return gdpDetailView(this.state, id);
  }
  powers() {
    return V.powersView(this.state);
  }
  /** internal politics of a state (docs/03 § 3.7) */
  politics(id?: StateId) {
    const ctx = new Ctx(this.state);
    const me = this.state.meta.playerState;
    return V.politicsView(ctx, id ?? me, (id ?? me) === me);
  }
  /** spec 0.11.0 pau-4: what a campaign does to a bill's count, on a copy */
  campaignPreview(bill: string, kind: 'speeches' | 'patronage' | 'crown', target?: string) {
    return campaignPreview(this.state, bill, kind, target);
  }
  /** spec 0.11.0 pau-9: a free bill the AI drafted, checked and counted on a copy */
  draftPreview(draft: BillDraft) {
    return draftPreview(this.state, draft);
  }
  /** spec 0.11.0 mov-1 */
  movementSupportPreview(movement: string) {
    return movementSupportPreview(this.state, movement);
  }
  /** spec 0.12.0 ses-3: an order of the Session, checked and priced without touching the game */
  orderPreview(draft: OrderDraft) {
    return orderPreview(this.state, draft);
  }
  /** spec 0.12.0 ses-4 */
  programsView() {
    return programsView(this.state);
  }
  /** what can be asked of and offered to a party or group leader, and whether a deal closes */
  /** `mood`: the leader's validated mood in this audience (spec 0.5.0 pol-11) */
  dealMenu(w: { party?: string; group?: string }, mood?: string) {
    return dealMenu(new Ctx(this.state), this.state.meta.playerState, w, mood);
  }
  dealCheck(a: { party?: string; group?: string; ask: string; offers: string[]; mood?: string }) {
    return dealCheck(new Ctx(this.state), this.state.meta.playerState, a);
  }
  /** context for the internal audience (the LLM plays the leader; the engine owns the menu) */
  /** spec 0.17.0 leg-3: every option of a law, with effects, locks, support, jump, fit and balance */
  lawOptions(law: LawId) {
    return lawOptionsView(new Ctx(this.state), this.state.meta.playerState, law);
  }
  /** spec 0.17.0 age-3: the agenda seal and the balance of each choice of a pending event */
  choiceAdvice(uid: string) {
    const pe = this.state.pendingEvents.find((x) => x.uid === uid);
    if (!pe) return null;
    return choiceAdvice(new Ctx(this.state), pe.event.target, pe.event.choices.map((c) => ({ id: c.id, effects: (c.effects ?? []) as unknown[] })));
  }
  politicsAudienceContext(w: { party?: string; group?: string }) {
    return politicsAudienceContext(new Ctx(this.state), this.state.meta.playerState, w);
  }
  research() {
    return V.researchView(this.state);
  }
  plays() {
    return V.playsView(this.state);
  }
  /** spec 0.19.0 crs-1: what ceding and the compromise would change, before answering a crisis */
  crisisOutcomes(playId: string) {
    return crisisOutcomes(this.state, playId, this.state.meta.playerState);
  }
  interestOptions() {
    return V.interestOptions(this.state);
  }
  cessionOptions(target: StateId) {
    return V.cessionOptions(this.state, target);
  }
  progression() {
    return V.progressionView(this.state);
  }
  budgetPreview() {
    return V.budgetPreview(this.state);
  }
  /** 0.19.6: every work the player can start, for "Onde investir" */
  worksPlanner() {
    return worksPlanner(this.state);
  }
  /** spec 0.20.0 bal-6: the reviews kept, and one of them */
  reviews() {
    return reviewList(this.state);
  }
  review(id?: string) {
    return reviewView(this.state, id);
  }
  /** spec 0.5.0 eco-7: taxes and tariff with gains and losses per level */
  taxPreview() {
    return taxPreview(this.state);
  }
  playPreview(target: StateId, goal: { kind: WarGoalKind; provinces?: string[] }) {
    const by = this.state.meta.playerState;
    return playPreview(new Ctx(this.state), by, target, { kind: goal.kind, by, target, provinces: goal.provinces });
  }
  debt() {
    const id = this.state.meta.playerState;
    return this.state.states[id] ? debtView(new Ctx(this.state), id) : null;
  }
  attention() {
    const id = this.state.meta.playerState;
    return this.state.states[id] ? V.attentionView(new Ctx(this.state), id) : { items: [], byTab: {} };
  }
  military(id: StateId) {
    return V.militaryView(this.state, id);
  }
  /** spec 0.9.0 pop-10 */
  population(id: StateId) {
    return populationView(this.state, id);
  }
  provincePopulation(pid: string) {
    return provincePopulation(this.state, pid);
  }
  politicsDesk() {
    const id = this.state.meta.playerState;
    return this.state.states[id]?.politics ? V.deskView(this.state, id) : null;
  }
  politicsLaw(law: LawId, dir: 1 | -1) {
    return V.politicsLawView(this.state, law, dir);
  }
  politicsGroup(gid: string) {
    return V.politicsGroupView(this.state, gid);
  }
  politicsParty(pid: string) {
    return V.politicsPartyView(this.state, pid);
  }
  /** spec 0.8.0 gab-12: the cabinet of a state (the player's, or a great power's to read) */
  cabinet(id?: StateId) {
    return cabinetView(this.state, id ?? this.state.meta.playerState);
  }
  /** spec 0.8.0 gab-9: the open minutes of the council (null when nothing is asked this month) */
  openMinutes() {
    const id = this.state.meta.playerState;
    const m = this.state.states[id]?.cabinet?.minutes;
    return m && m.status === 'open' ? minutesView(new Ctx(this.state), id, m) : null;
  }
  /** spec 0.8.0 lei-2: every level of a law, from the engine's rules */
  lawDetail(law: LawId) {
    return lawDetailView(this.state, law);
  }
  /** spec 0.8.0 amb-5: the road to the player's ambition */
  ambitionPath() {
    return ambitionPathView(this.state);
  }
  /** the court of the player's state: ruler, heir, head of government and the moves on them (spec 0.5.0 pol-9) */
  court() {
    const id = this.state.meta.playerState;
    return this.state.states[id] ? courtView(new Ctx(this.state), id) : null;
  }
  advisorMenu() {
    return V.advisorMenu(this.state);
  }
  advisorActions(list: V.AdvisorSuggestion[]) {
    return V.advisorActions(this.state, list);
  }
  opportunities() {
    return V.opportunitiesView(this.state);
  }
  wars() {
    return V.warsView(this.state);
  }
  ambitions() {
    return V.ambitionView(this.state);
  }
  events() {
    return V.eventsView(this.state);
  }
  // spec 0.16.0: the court, the newspapers, the lives, the letters and petitions, the scenes
  royal(id?: StateId) {
    return royalView(this.state, id ?? this.state.meta.playerState);
  }
  press(id?: StateId) {
    return pressView(this.state, id ?? this.state.meta.playerState);
  }
  lives() {
    return livesView(this.state);
  }
  letters() {
    return lettersView(this.state);
  }
  scenes() {
    return scenesView(this.state);
  }
  immersionAlerts() {
    return immersionAlerts(this.state);
  }
  chronicle(opts?: Parameters<typeof V.chronicleView>[1]) {
    return V.chronicleView(this.state, opts);
  }
  congresses() {
    return V.congressesView(this.state);
  }
  incoming() {
    return V.incomingView(this.state);
  }
  // spec 0.5.0 § 2: blocs, treaties with a state, the cost line of an action, foreign agents, the vassal's bond
  blocs() {
    return blocsView(this.state);
  }
  // spec 0.6.0 blk-14: the bloc screen, the dominion audience, who comes to a war, a bloc invitation
  blocScreen() {
    return blocScreen(this.state);
  }
  /** spec 0.6.4 blk-15: the page of one bloc */
  blocDetail(id: string) {
    return blocDetail(this.state, id);
  }
  releaseOffer(nation: string, rung: Rung, tribute: number) {
    return releaseOffer(this.state, nation, rung, tribute);
  }
  warCalls(target: StateId) {
    return warCalls(this.state, target);
  }
  blocInvite(blocId: string) {
    return inviteDetail(this.state, blocId);
  }
  // spec 0.6.1: entering the empire, and the ways in
  subjectionOffer(target: StateId, rung: string, tribute: number) {
    return subjectionOffer(this.state, target, rung, tribute);
  }
  empireWays() {
    return empireWays(this.state);
  }
  // spec 0.6.2: a refused congress ruling the player may enforce, and where a ruling stands
  /** spec 0.6.3: the regime a coup or revolution deposed in `target`, which a war can restore */
  restoreOption(target: StateId) {
    const d = deposedRegime(new Ctx(this.state), target);
    return d ? { government: GOVERNMENT_PT[d.government], years: d.years } : null;
  }
  enforceOption(target: StateId) {
    return enforceOption(new Ctx(this.state), this.state.meta.playerState, target);
  }
  /** spec 0.7.0 aut-1/aut-2 */
  automation(target?: StateId) {
    return automationView(new Ctx(this.state), target);
  }
  /** spec 0.7.0 cmp-5 */
  commitmentsWith(target: StateId) {
    return commitmentsWith(this.state, target);
  }
  /** spec 0.10.0 opi-6 */
  opinionView() {
    return V.opinionView(this.state);
  }
  /** spec 0.10.0 riv-5 */
  rivalsView() {
    return V.rivalsView(this.state);
  }
  rivalCandidates() {
    return V.rivalCandidates(this.state);
  }
  /** spec 0.7.0 rel-10 */
  relationWhy(target: StateId) {
    return relationWhy(this.state, target);
  }
  treatiesWith(target: StateId) {
    return treatiesWith(this.state, target);
  }
  diploEffect(target: StateId, action: DiploActionKind, params: Record<string, unknown> = {}) {
    return unilateralEffect(new Ctx(this.state), this.state.meta.playerState, target, action, params);
  }
  agents() {
    return agentsView(this.state);
  }
  /** the player as a vassal: why a war or demand against `target` is blocked, and what acting anyway costs */
  vassalBond(target: StateId) {
    const ctx = new Ctx(this.state);
    const me = this.state.meta.playerState;
    const why = warBond(ctx, me, target);
    return why ? { why, cost: disloyaltyCost(ctx, me)?.lines ?? [] } : null;
  }
  colonies() {
    return V.coloniesView(this.state);
  }
  playable() {
    return V.playableStates(this.state);
  }
  settings(): Settings {
    return this.state.settings;
  }
  /** the campaign key the server groups saves by (seed + starting state; spec 0.5.0 ui-10 "Recarregar o último") */
  campaign(): string {
    return `${this.state.meta.seed}:${this.state.meta.log0Player ?? this.state.meta.playerState}`;
  }
  /** Read-only: the world-summary cache that buildBriefing refreshes is restored, so UI calls never change state. */
  briefing() {
    const saved = this.state.director.worldSummary;
    try {
      return buildBriefing(new Ctx(this.state), Math.max(0, this.state.meta.turn - 6));
    } finally {
      this.state.director.worldSummary = saved;
    }
  }

  /** War forecast against `target` (declare-war box): both coalitions, strengths, chances, fronts, cost. */
  /** Peace table: what the enemy and (for a non-leader) the side leader would say to these terms. Pure. */
  peacePreview(warId: string, terms: PeaceTerm[], mode: 'coalition' | 'separate' = 'coalition') {
    const ctx = new Ctx(this.state);
    const w = this.state.wars[warId];
    const me = this.state.meta.playerState;
    if (!w) return null;
    if (mode === 'separate') return { mode, enemy: evaluateSeparatePeace(ctx, w, me, terms), leader: null, revanchism: undefined };
    const enemy = evaluatePeaceProposal(ctx, w, me, terms);
    // spec 0.10.0 gue-6: the loser's revanchism these terms would leave ("Alemanha: revanchismo +45")
    const loser = w.attackers.includes(me) ? w.leaders[1] : w.leaders[0];
    const rv = ctx.bal.features.punitive ? peaceRevanchism(ctx, terms, loser, enemy.cost) : 0;
    return { mode, enemy, leader: leaderConsent(ctx, w, me, terms), revanchism: rv ? { name: ctx.stateName(loser), value: rv } : undefined };
  }
  /** spec 0.5.0 usr-2: what the enemy says to the player's offer (Oferecer), before it is sent. Pure. */
  offerPreview(warId: string, terms: PeaceTerm[]) {
    const w = this.state.wars[warId];
    return w ? evaluateOffer(new Ctx(this.state), w, this.state.meta.playerState, terms) : null;
  }
  warForecast(target: StateId, mobilize = false) {
    return warForecast(new Ctx(this.state), this.state.meta.playerState, target, { mobilize });
  }

  /** Campaign memory notes, newest first (Diary → Memória). */
  memory() {
    const ctx = new Ctx(this.state);
    return [...(this.state.memory?.notes ?? [])].reverse().map((n) => ({ ...n, scopeLabel: scopeLabel(ctx, n.scope) }));
  }

  // ------------------------------------------------------------ audiences (docs/05)
  audienceScore(target: StateId, topic: DiploActionKind, params: Record<string, unknown> = {}) {
    const ctx = new Ctx(this.state);
    const a = acceptance(ctx, this.state.meta.playerState, target, topic, params);
    // how much conversation can still move (session band, yearly band per topic)
    const b = ctx.bal.audience;
    const usedYear = this.state.audiences.yearlyDelta[`${audienceKey(this.state.meta.playerState, target, topic)}:${ctx.date.year}`] ?? 0;
    const room = { session: b.deltaPerAudience, yearLeft: Math.max(0, b.deltaPerYear - usedYear) };
    return { S: a.S, T: a.T, parts: a.parts, impossible: !!a.impossible, reason: a.impossible ? a.reason : undefined, room };
  }
  /** Agendas that make sense with `target` now (and why the others do not). */
  audienceTopics(target: StateId) {
    return audienceTopics(new Ctx(this.state), target);
  }
  /** Integration agenda: each level (and annexation terms) with its verdict, cost and the powers that would mind. */
  integrationOptions(target: StateId) {
    const ctx = new Ctx(this.state);
    const me = this.state.meta.playerState;
    const levels = INTEGRATION_LEVELS.map((level) => {
      const terms = level === 'annex' ? (['plebiscite', 'title'] as const).map((t) => ({ terms: t, ...pick(acceptance(ctx, me, target, 'integrate', { level, terms: t })) })) : undefined;
      const a = acceptance(ctx, me, target, 'integrate', { level, terms: 'plebiscite' });
      return { level, label: INTEGRATION_PT[level], ...pick(a), ok: terms ? terms.some((t) => t.ok) : !a.impossible, terms };
    });
    return { levels, cost: abdicationCost(ctx, target), concerns: powerConcerns(ctx, me, target) };
  }
  /** A deal the interlocutor proposed instead of the agenda, as a topic the player can switch to. */
  counterOffer(target: StateId, offer: { action: string; province?: string; price?: number; level?: string; terms?: string }) {
    return counterOfferPreview(new Ctx(this.state), this.state.meta.playerState, target, offer);
  }
  /** Open agenda: the state of every possible ask with `target`, for the framing prompt. */
  agendaMenu(target: StateId) {
    return agendaMenu(new Ctx(this.state), this.state.meta.playerState, target);
  }
  /** Open agenda: the framed asks as package params, with the engine's verdict on each and on the whole. */
  agendaPreview(target: StateId, asks: { action: string; province?: string; price?: number; level?: string; terms?: string }[]) {
    return agendaPreview(new Ctx(this.state), this.state.meta.playerState, target, asks);
  }
  /** Each ask on its own: what it is worth, or why it cannot be given. */
  concessionsCheck(target: StateId, concessions: Concession[]) {
    return concessionsCheck(new Ctx(this.state), target, concessions);
  }
  /** What a set of concessions is worth to `target` (bonus to S), or why one of them is invalid. */
  concessionsValue(target: StateId, concessions: Concession[]) {
    return concessionsValue(new Ctx(this.state), target, concessions);
  }
  clampAudienceReply(target: StateId, topic: DiploActionKind, delta: number, tags: string[], sessionSoFar: number) {
    return clampReplyDelta(new Ctx(this.state), target, topic, delta, tags, sessionSoFar);
  }
  usedArguments(target: StateId): string[] {
    return this.state.audiences.used[`${this.state.meta.playerState}:${target}`] ?? [];
  }

  /** Everything the audience prompt needs (docs/05, PROMPTS.md § 2), built deterministically by the engine. */
  /** spec 0.10.0 gue-7: the peace audience's draft card — each term with its cost, the war score the talk can use,
   *  the engine's verdict, the revanchism, the envoy's line without the LLM, and who speaks for the enemy. Pure. */
  peaceTalks(warId: string, terms: PeaceTerm[], shift = 0) {
    const ctx = new Ctx(this.state);
    const w = this.state.wars[warId];
    const me = this.state.meta.playerState;
    const side = w ? sideOf(w, me) : null;
    if (!w || !side) return null;
    const enemy = side === 'att' ? w.leaders[1] : w.leaders[0];
    const v = evaluateDraft(ctx, w, me, terms, shift);
    return {
      warId,
      warName: w.name,
      enemy: { id: enemy, name: ctx.stateName(enemy) },
      envoys: interlocutors(ctx, enemy),
      shift: clampTalksShift(ctx, shift),
      maxShift: ctx.bal.warFlow.talksShift,
      items: v.items.map((i) => ({ term: i.term, cost: i.cost, label: describeTerms(ctx, [i.term]) })),
      cost: v.cost,
      budget: v.budget,
      margin: v.margin,
      accept: v.accept,
      reason: v.reason,
      leader: v.leader,
      revanchism: v.revanchism,
      line: envoyLine(ctx, w, me, v),
      /** for the prompt: the draft and the verdict in one line each */
      draftText: v.items.map((i) => `${describeTerms(ctx, [i.term])} (${i.cost})`).join('; '),
      verdictText: `${v.accept ? 'aceitaria' : 'recusaria'}: ${v.reason}${v.revanchism ? `; revanchismo previsto +${v.revanchism.value}` : ''}`,
    };
  }
  audienceContext(target: StateId, topic: DiploActionKind, characterId: string, params: Record<string, unknown> = {}, withWorld = true) {
    const ctx = new Ctx(this.state);
    const s = this.state;
    const player = s.meta.playerState;
    const ch = s.characters[characterId];
    const st = s.states[target];
    const acc = acceptance(ctx, player, target, topic, params);
    const pid = typeof params.province === 'string' ? params.province : undefined;
    const detail =
      topic === 'buy_province' && pid
        ? `: ${s.provinces[pid]?.name ?? pid} por ${params.price ?? '?'} (preço de referência ${provincePrice(ctx, pid)})`
        : topic === 'request_independence'
          ? `${params.price ? ` mediante indenização de ${params.price}` : ''}`
          : topic === 'integrate'
            ? `: ${askLabelPt(ctx, { action: 'integrate', params })}`
            : topic === 'open_agenda'
              ? `: ${packageAsks(params).map((a) => askLabelPt(ctx, a)).join(' + ') || 'a definir'}`
              : '';
    const amb = s.ambitions.ai[target];
    const att = attitude(ctx, target, player);
    return {
      date: formatDatePt(s.meta.date),
      year: s.meta.date.year,
      player,
      playerName: s.states[player]?.name ?? player,
      playerGovernment: s.states[player]?.government,
      target,
      targetName: st?.name ?? target,
      topic,
      topicName: `${DIPLO_ACTION_PT[topic] ?? topic}${detail}`,
      character: ch
        ? { id: ch.id, name: ch.name, role: ch.role, title: ch.title, persona: ch.persona, traits: ch.traits, ideology: ch.ideology, age: ageAt(ch.born, s.meta.date) }
        : undefined,
      S: acc.S,
      T: acc.T,
      position: positionLabel(acc.S, acc.T),
      topicBlocked: acc.impossible ? acc.reason ?? 'Inegociável.' : undefined,
      ties: tiesBetween(ctx, player, target),
      relations: Math.round(ctx.relation(player, target)),
      playerTreasury: Math.round(s.states[player]?.treasury ?? 0),
      attitude: att.attitude,
      interests: [amb ? `Inclinação: ${amb.title}.` : '', ...(amb?.redLines ?? []).map((r) => `Linha vermelha: ${r.description}`)].filter(Boolean).join(' '),
      memory: (ch?.memory ?? []).filter((m) => m.withState === player).slice(-10).map((m) => `${formatDatePt(m.date)} (${m.kind}): ${m.summary}`),
      usedArguments: this.usedArguments(target),
      campaignMemory: memoryBlock(ctx, [...(ch ? [`character:${ch.id}`] : []), `state:${target}`, `state:${player}`, 'thread'], 5),
      provinces: ctx.provincesOf(target).slice(0, 40).map((p) => ({ id: p, name: s.provinces[p].name })),
      playerProvinces: ctx.provincesOf(player).slice(0, 40).map((p) => ({ id: p, name: s.provinces[p].name })),
      model: s.settings.models.audience,
      /** consulted by the model through tools, not put in the prompt (packages/llm/src/world-tools.ts); with the
       * engine tools (spec 0.10.0 llm-3) the snapshot is not needed and stays home */
      world: withWorld ? V.worldFacts(s) : undefined,
    };
  }

  /** Context for compiling a free-text ambition (docs/04 § 2, PROMPTS.md § 1.2). */
  compileContext(text: string) {
    const b = this.briefing();
    const s = this.state;
    const ctx = new Ctx(s);
    const player = s.meta.playerState;
    return {
      text,
      state: player,
      stateName: s.states[player]?.name ?? player,
      date: formatDatePt(s.meta.date),
      dateShort: { ...s.meta.date },
      worldSummary: b.stable,
      anchors: anchorIds(ctx, player),
      nations: ctx.content.nations.map((n) => ({ id: n.id, name: n.name, formable: n.formable })),
      model: s.settings.models.director,
    };
  }

  /** Validates a player-written or LLM-compiled ambition (DSL compile, docs/04 § 2). */
  validateAmbition(a: Ambition): { ok: boolean; errors: string[] } {
    const idx = worldIndex(new Ctx(this.state));
    const errors: string[] = [];
    if (a.milestones.length < 2 || a.milestones.length > 7) errors.push('A ambição precisa de 2 a 7 marcos.');
    for (const m of a.milestones) {
      try {
        compileCondition(m.condition, idx, { forbidRandom: true, allowPlaceholders: true });
      } catch (e) {
        errors.push(`${m.title}: ${(e as DslError).message}`);
      }
    }
    return { ok: errors.length === 0, errors };
  }
}

/** What already binds the two states, in words, so the interlocutor does not ask for what exists. */
function tiesBetween(ctx: Ctx, a: StateId, b: StateId): string[] {
  const out: string[] = [];
  for (const t of ctx.s.diplomacy.treaties) {
    if (!t.members.includes(a) || !t.members.includes(b)) continue;
    out.push(t.name ? `${TREATY_PT[t.type] ?? t.type} (${t.name})` : TREATY_PT[t.type] ?? t.type);
  }
  for (const [x, y] of [[a, b], [b, a]] as const) {
    if (ctx.s.states[x]?.overlord === y) out.push(`${ctx.stateName(x)} é vassalo de ${ctx.stateName(y)}`);
    const u = ctx.s.diplomacy.treaties.find((t) => t.type === 'customs_union' && t.members.includes(x) && !t.members.includes(y));
    if (u) out.push(`${ctx.stateName(x)} está na ${u.name ?? 'união aduaneira'}`);
  }
  if (ctx.atWarWith(a, b)) out.push('em guerra entre si');
  return [...new Set(out)];
}

function pick(a: { S: number; T: number; impossible?: boolean; reason?: string }) {
  return { S: a.S, T: a.T, ok: !a.impossible, reason: a.impossible ? a.reason : undefined };
}

