// GameHost: owns the current GameState and exposes a message-friendly API (used by the Web Worker,
// the server-side tests and the smoke tests). Every mutation goes through logged actions → replayable.
import type { Ambition, EditorOp, GameState, LlmRequest, PlayerAction, Settings, StateId } from '@mp/shared';
import { Ctx, type TickerItem } from './ctx';
import { applyAction, stepInPlace, type ActionResult } from './tick';
import { createInitialState } from './state/create';
import { deserialize, serialize, type SaveFile } from './state/save';
import { applyEditorOp } from './systems/editor';
import { hashState } from './state/hash';
import * as V from './views';
import { clampReplyDelta } from './systems/audience';
import type { DiploActionKind } from '@mp/shared';
import { acceptance } from './systems/diplomacy';
import { compileCondition, DslError } from './rules/compile';
import { worldIndex } from './director/validate';
import { buildBriefing } from './director/briefing';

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

  undoEditor(): boolean {
    if (!this.beforeEditor) return false;
    this.state = this.beforeEditor;
    this.beforeEditor = undefined;
    return true;
  }

  // ------------------------------------------------------------ views
  topBar() {
    return V.topBar(this.state);
  }
  mapData() {
    return V.mapData(this.state);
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
  wars() {
    return V.warsView(this.state);
  }
  ambitions() {
    return V.ambitionView(this.state);
  }
  events() {
    return V.eventsView(this.state);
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
  colonies() {
    return V.coloniesView(this.state);
  }
  playable() {
    return V.playableStates(this.state);
  }
  settings(): Settings {
    return this.state.settings;
  }
  briefing() {
    return buildBriefing(new Ctx(this.state), Math.max(0, this.state.meta.turn - 6));
  }

  // ------------------------------------------------------------ audiences (docs/05)
  audienceScore(target: StateId, topic: DiploActionKind) {
    const a = acceptance(new Ctx(this.state), this.state.meta.playerState, target, topic);
    return { S: a.S, T: a.T, parts: a.parts };
  }
  clampAudienceReply(target: StateId, topic: DiploActionKind, delta: number, tags: string[], sessionSoFar: number) {
    return clampReplyDelta(new Ctx(this.state), target, topic, delta, tags, sessionSoFar);
  }
  usedArguments(target: StateId): string[] {
    return this.state.audiences.used[`${this.state.meta.playerState}:${target}`] ?? [];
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
