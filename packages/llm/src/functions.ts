// High-level LLM functions used by the server and the record script. Each one: build prompt → call backend →
// zod-validate → (1 retry with the reason appended) → typed result. They never touch game state:
// the engine validates and decides (docs/04 § 1, docs/05 § 2).
import type { Ambition, Milestone, Theme, WorldFacts } from '@mp/shared';
import type * as z from 'zod/v4';
import { LlmCallError, clipStep, type CallSpec, type CallTools, type ClientTools, type Effort, type LlmBackend, type LlmStep, type PendingTools } from './client';
import { DIRECTOR_LOOKUP_TOOLS, WORLD_TOOLS, runWorldTool } from './world-tools';
import { DEFAULT_MODEL, MODELS, type UsageRecord } from './pricing';
import { EditionSchema, type Edition, LivesChapterSchema, type LivesChapter, SceneSchema, type SceneText, PoliticsReplySchema, type PoliticsReply, AgendaFrameSchema, type AgendaFrame, AdvisorSchema, InterventionSchema, type Intervention, type AdvisorAction, type OrderDraftOut, type FeatureRequest, AmbitionDraftSchema, AudienceReplySchema, ChapterSchema, BlocsAgendaSchema, type BlocsAgenda, CabinetMinutesSchema, type CabinetMinutes, WarCommissionSchema, type WarCommission, DirectorProposalSchema, RetconSchema, parseOutput, type AmbitionDraft, type AudienceReply, type Chapter, type DirectorProposalOut, type LlmFn } from './schemas';
import { buildAdvisorPrompt } from './prompts/advisor';
import { buildAudiencePrompt, type AudienceContext, type AudienceTurn } from './prompts/audience';
import { buildPoliticsAudiencePrompt, type PoliticsAudienceContext, type PoliticsTurn } from './prompts/politics';
import { buildAgendaFramePrompt } from './prompts/agenda';
import { buildChapterPrompt, type ChapterPayload } from './prompts/chronicle';
import { buildEditionPrompt, buildLivesPrompt, buildScenePrompt, type EditionPayload, type LivesPayload, type ScenePayload } from './prompts/press';
import { buildBlocsPrompt, type BlocsPayload } from './prompts/blocs';
import { buildCabinetPrompt, type CabinetPayload } from './prompts/cabinet';
import { buildWarCommissionPrompt, type WarCommissionPayload } from './prompts/war';
import { buildCompilePrompt, type CompileContext } from './prompts/compile';
import { buildDirectorPrompt } from './prompts/director';
import { buildRetconPrompt } from './prompts/retcon';
import { buildInterventionPrompt, type InterventionTurn } from './prompts/intervene';
import type { BriefingLike, BuiltPrompt } from './prompts/types';

export interface FnConfig {
  effort: Effort;
  thinking: boolean;
  maxTokens: number;
  /** spec 0.12.0 ia-4: the long calls wait 180 s at the API (the others keep the backend's 60 s) */
  timeoutMs?: number;
}
/** docs/01 § 6: Director family = high effort + adaptive thinking; audiences/chronicle = medium. */
export const FN_CONFIG: Record<LlmFn, FnConfig> = {
  // spec 0.10.0 llm-5: the monthly events and the advisor at medium effort (the player waits on the advisor; the
  // events run in the background); intervention and compile keep high
  'director.propose': { effort: 'medium', thinking: true, maxTokens: 16000, timeoutMs: 180_000 },
  'director.compile': { effort: 'high', thinking: true, maxTokens: 16000 },
  'director.advisor': { effort: 'medium', thinking: true, maxTokens: 8000, timeoutMs: 180_000 },
  'director.retcon': { effort: 'high', thinking: true, maxTokens: 12000 },
  'director.intervene': { effort: 'high', thinking: true, maxTokens: 14000 },
  audience: { effort: 'medium', thinking: false, maxTokens: 2000 },
  'audience.frame': { effort: 'low', thinking: false, maxTokens: 1500 },
  'politics.audience': { effort: 'medium', thinking: false, maxTokens: 2000 },
  'chronicle.chapter': { effort: 'medium', thinking: false, maxTokens: 8000, timeoutMs: 180_000 },
  'director.blocs': { effort: 'medium', thinking: false, maxTokens: 6000 },
  'cabinet.minutes': { effort: 'medium', thinking: false, maxTokens: 3000, timeoutMs: 180_000 },
  'war.commission': { effort: 'medium', thinking: false, maxTokens: 4000, timeoutMs: 180_000 },
  // spec 0.16.0: the yearly papers and lives, and the scenes (text only: the engine decided everything)
  'press.edition': { effort: 'medium', thinking: false, maxTokens: 8000, timeoutMs: 180_000 },
  'lives.chapter': { effort: 'low', thinking: false, maxTokens: 4000, timeoutMs: 180_000 },
  'scene.text': { effort: 'low', thinking: false, maxTokens: 1500 },
};

/** The model for a call. 'off' (the player turned this function off) is refused, never silently upgraded to the
 * default: the caller falls back (the engine's own text or events). */
export function pickModel(m: unknown): string {
  if (m === 'off') throw new LlmCallError('model_off', 'a IA desta função está desligada nas Configurações', 400);
  return typeof m === 'string' && MODELS.includes(m) ? m : DEFAULT_MODEL;
}

export interface Meta {
  game?: string;
  turn?: number;
}
export interface FnResult<T> {
  value: T;
  model: string;
  attempts: number;
  usage: UsageRecord[];
  /** llm-3: the model asked for client tools; `value` is empty until the client calls again with the results */
  pending?: PendingTools;
  /** spec 0.19.0 aud-1: the steps of the call (every attempt), for the audit */
  trace?: LlmStep[];
}

/** Calls the backend and validates with zod; on failure retries once with the rejection reason appended. */
export async function runStructured<T>(backend: LlmBackend, fn: LlmFn, prompt: BuiltPrompt, schema: z.ZodType<T>, model: string, meta: Meta = {}, retries = 1, tools?: CallTools, clientTools?: ClientTools): Promise<FnResult<T>> {
  const cfg = FN_CONFIG[fn];
  const usage: UsageRecord[] = [];
  let p = prompt;
  let lastReason = '';
  const t0 = Date.now();
  const promptChars = prompt.system.reduce((a, b) => a + b.text.length, 0) + prompt.messages.reduce((a, m) => a + m.content.length, 0);
  const trace: LlmStep[] = clientTools?.results?.length ? [] : [{ kind: 'note', t: 0, name: 'prompt', chars: promptChars, text: `${fn} · ${model}` }];
  for (let attempt = 0; attempt <= retries; attempt++) {
    const spec: CallSpec = { fn, model, prompt: p, schema, maxTokens: cfg.maxTokens, effort: cfg.effort, thinking: cfg.thinking, meta, ...(cfg.timeoutMs ? { timeoutMs: cfg.timeoutMs } : {}), ...(tools ? { tools } : {}), ...(clientTools ? { clientTools } : {}) };
    const a0 = Date.now() - t0;
    const r = await backend.call(spec);
    usage.push(r.usage);
    trace.push(...(r.trace ?? [{ kind: 'model' as const, t: a0, ms: r.usage.ms ?? Date.now() - t0 - a0, name: r.model, tokens: { in: r.usage.input_tokens, out: r.usage.output_tokens } }]).map((s) => ({ ...s, t: s.t + a0 })));
    if (r.pending) return { value: undefined as T, model: r.model, attempts: attempt + 1, usage, pending: r.pending, trace };
    const parsed = r.unparsed ? ({ ok: false, reason: 'JSON inválido ou truncado' } as const) : parseOutput(schema, r.output);
    const outText = typeof r.output === 'string' ? r.output : JSON.stringify(r.output ?? null);
    trace.push({ kind: 'output', t: Date.now() - t0, chars: outText.length, text: clipStep(outText), ...(parsed.ok ? {} : { name: `rejeitada: ${parsed.reason}`.slice(0, 200) }) });
    if (parsed.ok) return { value: parsed.value, model: r.model, attempts: attempt + 1, usage, trace };
    lastReason = parsed.reason;
    const msgs = p.messages.map((m) => ({ ...m }));
    const last = msgs[msgs.length - 1];
    last.content += `\n\n[CORREÇÃO] A resposta anterior foi rejeitada pela validação: ${parsed.reason}. Gere novamente o objeto completo, corrigido.`;
    p = { ...p, messages: msgs };
  }
  throw new LlmCallError('schema', `saída fora do schema após ${retries + 1} tentativa(s): ${lastReason}`);
}

// ------------------------------------------------------------------ director.propose
export interface ProposeRequest {
  id?: string;
  fn?: string;
  turn?: number;
  payload: { briefing: BriefingLike; trigger?: string; model?: string } & Record<string, unknown>;
}
export async function directorPropose(backend: LlmBackend, req: ProposeRequest, meta: Meta = {}): Promise<FnResult<DirectorProposalOut>> {
  if (!req?.payload?.briefing) throw new LlmCallError('schema', 'pedido sem briefing', 400);
  const prompt = buildDirectorPrompt(req.payload);
  return runStructured(backend, 'director.propose', prompt, DirectorProposalSchema, pickModel(req.payload.model), { turn: req.turn, ...meta });
}

// ------------------------------------------------------------------ director.compile
export async function directorCompile(backend: LlmBackend, context: CompileContext, opts: { feedback?: string[]; instruction?: string } = {}, meta: Meta = {}): Promise<FnResult<AmbitionDraft>> {
  if (!context?.text || !context.state) throw new LlmCallError('schema', 'contexto de compilação incompleto', 400);
  const prompt = buildCompilePrompt(context, opts);
  return runStructured(backend, 'director.compile', prompt, AmbitionDraftSchema, pickModel(context.model), meta);
}

function slug(s: string): string {
  return (
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 40) || 'ambicao'
  );
}

/** Draft → Ambition ready for `act({ type: 'ambition.set' })` (the engine re-sets owner/status/progress anyway). */
export function draftToAmbition(d: AmbitionDraft, c: Pick<CompileContext, 'state' | 'text' | 'dateShort'>): Ambition {
  const deadline = d.deadline ? { year: d.deadline.year, month: d.deadline.month as Ambition['createdOn']['month'] } : undefined;
  return {
    id: `player.${slug(d.title)}`,
    owner: c.state,
    text: c.text,
    title: d.title,
    plausibility: d.plausibility,
    ...(deadline ? { deadline } : {}),
    milestones: d.milestones.map((m) => ({ id: m.id, title: m.title, description: m.description, condition: m.condition as Milestone['condition'], requires: m.requires, hint: m.hint })),
    antagonists: d.antagonists.map((a) => ({ ...(a.state ? { state: a.state } : {}), ...(a.movement ? { movement: a.movement } : {}), ...(a.character ? { character: a.character } : {}), why: a.why })),
    themes: d.themes as Theme[],
    status: 'active',
    progress: 0,
    createdOn: { year: c.dateShort.year, month: c.dateShort.month as Ambition['createdOn']['month'] },
    // spec 0.8.0 amb-2: the road, raw; the engine validates it on ambition.set
    ...(d.path?.length ? { path: d.path as unknown as Ambition['path'] } : {}),
  };
}

// ------------------------------------------------------------------ audience
export interface AudienceInput {
  context: AudienceContext;
  history: AudienceTurn[];
  message: string;
  mood?: string;
  /** llm-3: engine tools run by the client (replaces the WorldFacts snapshot) */
  clientTools?: ClientTools;
}
export async function audienceReply(backend: LlmBackend, input: AudienceInput, meta: Meta = {}): Promise<FnResult<AudienceReply>> {
  if (!input?.context?.target || typeof input.message !== 'string' || !input.message.trim()) throw new LlmCallError('schema', 'audiência sem contexto ou mensagem', 400);
  const prompt = buildAudiencePrompt(input);
  // the map is consulted on demand, not put in the prompt (world-tools.ts)
  const world = input.context.world;
  const tools: CallTools | undefined = !input.clientTools && world ? { defs: WORLD_TOOLS, run: (name, args) => runWorldTool(world, name, args) } : undefined;
  return runStructured(backend, 'audience', prompt, AudienceReplySchema, pickModel(input.context.model), meta, 1, tools, input.clientTools);
}

/** Internal audience (docs/03 § 3.7.6): a party or group leader answers; a deal, if any, uses the engine's menu ids. */
export async function politicsAudience(backend: LlmBackend, input: { context: PoliticsAudienceContext; history: PoliticsTurn[]; message: string; mood?: string }, meta: Meta = {}): Promise<FnResult<PoliticsReply>> {
  if (!input?.context?.who || typeof input.message !== 'string' || !input.message.trim()) throw new LlmCallError('schema', 'audiência interna sem contexto ou mensagem', 400);
  const r = await runStructured(backend, 'politics.audience', buildPoliticsAudiencePrompt(input), PoliticsReplySchema, pickModel(input.context.model), meta);
  // a deal outside the menu is dropped, never "fixed" (the engine re-checks anyway)
  const d = r.value.deal;
  if (d && (!input.context.menu.asks.some((a) => a.id === d.ask) || d.offers.some((o) => !input.context.menu.offers.some((x) => x.id === o)))) r.value.deal = undefined;
  return r;
}

/** Open agenda: frames the player's words as a package of asks. A quick classification (routine model). */
export async function audienceFrame(backend: LlmBackend, input: { context: AudienceContext; message: string; menu: string; model?: string }, meta: Meta = {}): Promise<FnResult<AgendaFrame>> {
  if (!input?.context?.target || typeof input.message !== 'string' || !input.message.trim()) throw new LlmCallError('schema', 'pauta aberta sem contexto ou mensagem', 400);
  return runStructured(backend, 'audience.frame', buildAgendaFramePrompt({ ...input, menu: String(input.menu ?? '') }), AgendaFrameSchema, pickModel(input.model), meta);
}

// ------------------------------------------------------------------ chronicle
export async function chronicleChapter(backend: LlmBackend, req: { turn?: number; payload: ChapterPayload }, meta: Meta = {}): Promise<FnResult<Chapter>> {
  if (!req?.payload?.year) throw new LlmCallError('schema', 'pedido de capítulo sem ano', 400);
  return runStructured(backend, 'chronicle.chapter', buildChapterPrompt(req.payload), ChapterSchema, pickModel(req.payload.model), { turn: req.turn, ...meta });
}

// ------------------------------------------------------------------ spec 0.16.0: press, lives, scenes
export async function pressEdition(backend: LlmBackend, req: { turn?: number; payload: EditionPayload }, meta: Meta = {}): Promise<FnResult<Edition>> {
  if (!req?.payload?.year || !Array.isArray(req.payload.papers)) throw new LlmCallError('schema', 'pedido de edição sem ano ou jornais', 400);
  return runStructured(backend, 'press.edition', buildEditionPrompt(req.payload), EditionSchema, pickModel(req.payload.model), { turn: req.turn, ...meta });
}
export async function livesChapter(backend: LlmBackend, req: { turn?: number; payload: LivesPayload }, meta: Meta = {}): Promise<FnResult<LivesChapter>> {
  if (!req?.payload?.year || !Array.isArray(req.payload.lives)) throw new LlmCallError('schema', 'pedido de vidas sem ano', 400);
  return runStructured(backend, 'lives.chapter', buildLivesPrompt(req.payload), LivesChapterSchema, pickModel(req.payload.model), { turn: req.turn, ...meta });
}
export async function sceneText(backend: LlmBackend, req: { turn?: number; payload: ScenePayload }, meta: Meta = {}): Promise<FnResult<SceneText>> {
  if (!req?.payload?.kind) throw new LlmCallError('schema', 'pedido de cena sem tipo', 400);
  return runStructured(backend, 'scene.text', buildScenePrompt(req.payload), SceneSchema, pickModel(req.payload.model), { turn: req.turn, ...meta });
}

// ------------------------------------------------------------------ the AI blocs' agenda (spec 0.6.0 blk-12)
export async function directorBlocs(backend: LlmBackend, req: { turn?: number; payload: BlocsPayload }, meta: Meta = {}): Promise<FnResult<BlocsAgenda>> {
  if (!req?.payload?.briefing) throw new LlmCallError('schema', 'pedido de agenda dos blocos sem briefing', 400);
  return runStructured(backend, 'director.blocs', buildBlocsPrompt(req.payload), BlocsAgendaSchema, pickModel(req.payload.model), { turn: req.turn, ...meta });
}

// ------------------------------------------------------------------ the council's minutes (spec 0.8.0 gab-8)
export async function cabinetMinutes(backend: LlmBackend, req: { turn?: number; payload: CabinetPayload }, meta: Meta = {}): Promise<FnResult<CabinetMinutes>> {
  if (!req?.payload?.briefing) throw new LlmCallError('schema', 'pedido de ata sem briefing', 400);
  return runStructured(backend, 'cabinet.minutes', buildCabinetPrompt(req.payload), CabinetMinutesSchema, pickModel(req.payload.model), { turn: req.turn, ...meta });
}

// ------------------------------------------------------------------ the War Commission (spec 0.18.0 § 5)
export async function warCommission(backend: LlmBackend, input: WarCommissionPayload & { clientTools?: ClientTools }, meta: Meta = {}): Promise<FnResult<WarCommission>> {
  if (!input?.context || !input.question) throw new LlmCallError('schema', 'Comissão sem contexto ou pergunta', 400);
  return runStructured(backend, 'war.commission', buildWarCommissionPrompt({ ...input, tools: !!input.clientTools }), WarCommissionSchema, pickModel(input.model), meta, 1, undefined, input.clientTools);
}

// ------------------------------------------------------------------ advisor
export async function directorAdvisor(backend: LlmBackend, input: { briefing: BriefingLike; question: string; model?: string; menu?: string; clientTools?: ClientTools; world?: WorldFacts }, meta: Meta = {}): Promise<FnResult<{ text: string; speaker?: string; actions?: AdvisorAction[]; orders?: OrderDraftOut[]; featureRequest?: FeatureRequest }>> {
  if (!input?.briefing || !input.question) throw new LlmCallError('schema', 'conselheiro sem briefing ou pergunta', 400);
  const tools = lookupTools(input.clientTools, input.world);
  return runStructured(backend, 'director.advisor', buildAdvisorPrompt(input.briefing, input.question, input.menu, !!input.clientTools, !!tools), AdvisorSchema, pickModel(input.model), meta, 1, tools, input.clientTools);
}

// ------------------------------------------------------------------ retcon
export async function directorRetcon(backend: LlmBackend, req: { turn?: number; payload: { diff: string; briefing: BriefingLike; model?: string } }, meta: Meta = {}) {
  if (!req?.payload?.briefing || !req.payload.diff) throw new LlmCallError('schema', 'retcon sem diff ou briefing', 400);
  const r = await runStructured(backend, 'director.retcon', buildRetconPrompt(req.payload), RetconSchema, pickModel(req.payload.model), { turn: req.turn, ...meta });
  return { ...r, value: { narration: r.value.narration, proposal: { opportunities: [], complications: r.value.complications.map((c) => ({ ...c, kind: 'complication' as const })) } } };
}

// ------------------------------------------------------------------ conversational intervention
export async function directorIntervene(
  backend: LlmBackend,
  input: { briefing: BriefingLike; menu: string; request: string; history?: InterventionTurn[]; session?: string; model?: string; clientTools?: ClientTools; world?: WorldFacts },
  meta: Meta = {},
): Promise<FnResult<Intervention>> {
  if (!input?.briefing || !input.request) throw new LlmCallError('schema', 'crônica sem briefing ou pedido', 400);
  const tools = lookupTools(input.clientTools, input.world);
  return runStructured(backend, 'director.intervene', buildInterventionPrompt({ ...input, menu: String(input.menu ?? ''), tools: !!input.clientTools, lookups: !!tools }), InterventionSchema, pickModel(input.model), meta, 1, tools, input.clientTools);
}

/** 0.17.5: without the engine tools (claude -p), the map lookups run here, on the facts that came with the request */
function lookupTools(clientTools: ClientTools | undefined, world: WorldFacts | undefined): CallTools | undefined {
  if (clientTools || !world || !Array.isArray(world.provinces)) return undefined;
  return { defs: DIRECTOR_LOOKUP_TOOLS, run: (name, args) => runWorldTool(world, name, args) };
}
