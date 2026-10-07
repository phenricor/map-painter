// Zod schemas for every LLM output (docs/01 § 3 "Fronteira do LLM", docs/04 § 8.1, docs/05 § 2).
// Structural checks only: the engine re-validates semantics (ids, caps, budget, dedupe…) before applying.
// zod/v4 (shipped inside zod 3.25) is used here because it has a native JSON Schema exporter.
import * as z from 'zod/v4';
import { THEMES, TREATY_TYPES, REFORM_IDS } from '@mp/shared';

const wordCount = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
const maxWords = (n: number) => (t: string) => wordCount(t) <= n;

// ---------------------------------------------------------------- DSL (docs/04 § 7)
// JSON s-expressions. Structured outputs cannot rely on recursive schemas, so the nesting is unrolled to a
// fixed depth (6 levels is more than any milestone or effect in the docs uses).
const Scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);

/** Free-form spec objects used by character.spawn / ambition.addMilestone / ambition.addAntagonist. */
function specObject(cond: z.ZodType) {
  return z.strictObject({
    id: z.string().optional(),
    name: z.string().optional(),
    state: z.string().optional(),
    role: z.string().optional(),
    title: z.string().optional(),
    traits: z.array(z.string()).optional(),
    ideology: z.string().optional(),
    culture: z.string().optional(),
    religion: z.string().optional(),
    persona: z.string().optional(),
    age: z.number().optional(),
    description: z.string().optional(),
    condition: cond.optional(),
    requires: z.array(z.string()).optional(),
    hint: z.string().optional(),
    movement: z.string().optional(),
    character: z.string().optional(),
    why: z.string().optional(),
  });
}

function buildDsl(depth: number): z.ZodType {
  let node: z.ZodType = z.array(Scalar);
  for (let i = 1; i < depth; i++) node = z.array(z.union([Scalar, node]));
  return node;
}
/** Any DSL expression: ["op", arg…] with nested sub-expressions. */
export const DslExpr = buildDsl(6).refine((e) => Array.isArray(e) && e.length > 0 && typeof e[0] === 'string', {
  message: 'expressão DSL deve ser uma lista começando pelo nome do operador',
});
const Spec = specObject(buildDsl(5));
/** An effect: ["name", args…] where args may also be spec objects (character.spawn). */
export const EffectExpr = z
  .array(z.union([Scalar, Spec, buildDsl(3)]))
  .refine((e) => e.length > 0 && typeof e[0] === 'string', { message: 'efeito deve começar pelo nome' });

// ---------------------------------------------------------------- enums
export const ThemeEnum = z.enum(THEMES as [string, ...string[]]);
export const ImageEnum = z.enum(['court', 'battle', 'port', 'parliament', 'church', 'factory', 'street', 'palace', 'ship', 'countryside']);
export const MoodEnum = z.enum(['warm', 'cordial', 'neutral', 'cold', 'irritated', 'offended']);
const TreatyEnum = z.enum(TREATY_TYPES as [string, ...string[]]);
const ReformEnum = z.enum(REFORM_IDS as [string, ...string[]]);
const GameDate = z.strictObject({ year: z.number().int().min(1800).max(2000), month: z.number().int().min(1).max(12) });

// ---------------------------------------------------------------- campaign memory
/** A note the model wants remembered in later (stateless) calls; the engine validates scope ids and caps. */
export const MemoryNoteSchema = z.strictObject({
  scope: z.string().regex(/^(world|thread|state:[A-Za-z0-9_]+|character:[A-Za-z0-9_.-]+)$/, 'scope: world | thread | state:<id> | character:<id>'),
  text: z.string().min(1).max(280),
});
const MemoryList = z.array(MemoryNoteSchema).max(3);

// ---------------------------------------------------------------- Director proposal (docs/04 § 8.1)
export const ProposalChoiceSchema = z.strictObject({
  id: z.string().min(1).max(40),
  label: z.string().min(1).max(60),
  effects: z.array(EffectExpr),
  requires: DslExpr.optional(),
});

export const ProposalItemSchema = z.strictObject({
  kind: z.enum(['opportunity', 'complication', 'twist']).optional(),
  title: z.string().min(1).max(80),
  text: z.string().min(1).refine(maxWords(180), { message: 'texto com mais de 180 palavras' }),
  anchors: z.array(z.string()).min(1),
  choices: z.array(ProposalChoiceSchema).min(1).max(4),
  expiresInTurns: z.number().int().min(3).max(24).optional(),
  theme: ThemeEnum.optional(),
  image: ImageEnum.optional(),
});

export const DirectorProposalSchema = z.strictObject({
  opportunities: z.array(ProposalItemSchema).max(4),
  complications: z.array(ProposalItemSchema).max(4),
  twists: z.array(ProposalItemSchema).max(1).optional(),
  characters: z.array(z.strictObject({ spec: Spec, reason: z.string().optional() })).max(2).optional(),
  aiNudges: z.array(z.strictObject({ state: z.string(), ambition: z.string(), reason: z.string().min(1) })).max(1).optional(),
  notes: z.string().optional(),
  memory: MemoryList.optional(),
});
export type DirectorProposalOut = z.infer<typeof DirectorProposalSchema>;

// ---------------------------------------------------------------- Ambition draft (docs/04 § 2)
export const MilestoneSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9_]+$/, 'id em snake_case'),
  title: z.string().min(1).max(80),
  description: z.string(),
  condition: DslExpr,
  requires: z.array(z.string()),
  hint: z.string(),
});

export const AntagonistSchema = z
  .strictObject({ state: z.string().optional(), movement: z.string().optional(), character: z.string().optional(), why: z.string().min(1) })
  .refine((a) => [a.state, a.movement, a.character].filter(Boolean).length === 1, { message: 'antagonista precisa de exatamente um de state|movement|character' });

export const AmbitionDraftSchema = z
  .strictObject({
    title: z.string().min(1).max(80),
    plausibility: z.number().int().min(0).max(100),
    themes: z.array(ThemeEnum).min(1).max(4),
    deadline: GameDate.optional(),
    antagonists: z.array(AntagonistSchema).min(1).max(6),
    milestones: z.array(MilestoneSchema).min(3).max(7),
  })
  .refine((a) => a.milestones.every((m, i) => m.requires.every((r) => a.milestones.slice(0, i).some((p) => p.id === r))), {
    message: '`requires` só pode citar marcos anteriores',
  });
export type AmbitionDraft = z.infer<typeof AmbitionDraftSchema>;

// ---------------------------------------------------------------- Audience reply (docs/05 § 2)
export const CounterproposalSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('subsidy'), amount: z.number().positive(), months: z.number().int().positive() }),
  z.strictObject({ kind: z.literal('province'), id: z.string() }),
  z.strictObject({ kind: z.literal('support_in_congress'), congressId: z.string().optional(), topic: z.string() }),
  z.strictObject({ kind: z.literal('marriage') }),
  z.strictObject({ kind: z.literal('reform'), id: ReformEnum, level: z.number().int().min(1).max(3) }),
  z.strictObject({ kind: z.literal('treaty'), type: TreatyEnum, months: z.number().int().min(0) }),
  z.strictObject({ kind: z.literal('break_treaty'), withState: z.string() }),
  z.strictObject({ kind: z.literal('colony'), id: z.string() }),
  z.strictObject({ kind: z.literal('military_access') }),
]);

export const AudienceReplySchema = z.strictObject({
  reply: z.string().min(1).refine(maxWords(120), { message: 'resposta com mais de 120 palavras' }),
  delta: z.number().int().min(-5).max(5),
  reason: z.string().min(1),
  asks: z.array(CounterproposalSchema).max(4),
  mood: MoodEnum,
  promiseDetected: z.strictObject({ summary: z.string().min(1), condition: DslExpr.optional() }).optional(),
  argumentTags: z.array(z.string().max(60)).max(6),
  memory: MemoryList.optional(),
});
export type AudienceReply = z.infer<typeof AudienceReplySchema>;

// ---------------------------------------------------------------- Chronicle, advisor, retcon
export const ChapterSchema = z.strictObject({
  title: z.string().min(1).max(120),
  prose: z.string().min(1).refine((t) => wordCount(t) <= 1100, { message: 'capítulo longo demais' }),
  memory: MemoryList.optional(),
});
export type Chapter = z.infer<typeof ChapterSchema>;

/** A concrete move the Advisor suggests; the engine validates it and the player decides (one click). */
export const AdvisorActionSchema = z.strictObject({
  kind: z.enum(['diplo', 'audience', 'invest', 'reform', 'nation', 'colony', 'tax', 'tariff', 'budget']),
  why: z.string().min(1).max(200),
  target: z.string().optional(),
  action: z.string().optional(),
  topic: z.string().optional(),
  province: z.string().optional(),
  price: z.number().optional(),
  invest: z.enum(['railway', 'industry', 'schools', 'fortress', 'port']).optional(),
  reform: ReformEnum.optional(),
  direction: z.number().int().min(-1).max(1).optional(),
  nation: z.string().optional(),
  colony: z.string().optional(),
  level: z.enum(['low', 'medium', 'high']).optional(),
  focus: z.enum(['army', 'navy', 'education', 'infrastructure', 'industry']).optional(),
});
export type AdvisorAction = z.infer<typeof AdvisorActionSchema>;
export const AdvisorSchema = z.strictObject({
  text: z.string().min(1).refine((t) => wordCount(t) <= 260, { message: 'resposta longa demais' }),
  actions: z.array(AdvisorActionSchema).max(3).optional(),
});

export const RetconSchema = z.strictObject({
  narration: z.string().min(1).refine((t) => wordCount(t) <= 150, { message: 'narração > 120 palavras' }),
  complications: z.array(ProposalItemSchema).max(2),
});
export type Retcon = z.infer<typeof RetconSchema>;

export const SCHEMAS = {
  'director.propose': DirectorProposalSchema,
  'director.compile': AmbitionDraftSchema,
  'director.advisor': AdvisorSchema,
  'director.retcon': RetconSchema,
  audience: AudienceReplySchema,
  'chronicle.chapter': ChapterSchema,
} as const;
export type LlmFn = keyof typeof SCHEMAS;
export const LLM_FNS = Object.keys(SCHEMAS) as LlmFn[];

/** Parse helper: never throws; returns a human-readable reason (fed back to the model on retry). */
export function parseOutput<T>(schema: z.ZodType<T>, raw: unknown): { ok: true; value: T } | { ok: false; reason: string } {
  const r = schema.safeParse(raw);
  if (r.success) return { ok: true, value: r.data };
  const issues = r.error.issues.slice(0, 6).map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`);
  return { ok: false, reason: issues.join('; ') };
}

/** Parses a JSON string (the structured-output text block). Truncated/invalid JSON is a schema failure. */
export function parseJsonOutput<T>(schema: z.ZodType<T>, text: string): { ok: true; value: T } | { ok: false; reason: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { ok: false, reason: `JSON inválido: ${(e as Error).message}` };
  }
  return parseOutput(schema, raw);
}
