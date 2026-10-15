// Zod schemas for every LLM output (docs/01 § 3 "Fronteira do LLM", docs/04 § 8.1, docs/05 § 2).
// Structural checks only: the engine re-validates semantics (ids, caps, budget, dedupe…) before applying.
// zod/v4 (shipped inside zod 3.25) is used here because it has a native JSON Schema exporter.
import * as z from 'zod/v4';
import { CONTINENTS, GROUP_TYPES, LAW_IDS, THEMES, TREATY_TYPES, REFORM_IDS, GOVERNMENTS, IDEOLOGIES, MOVEMENT_KINDS, MOVEMENT_GOALS, TECH_AREAS } from '@mp/shared';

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

/** spec 0.7.0 cmp-4: a commitment the deal carries — guarded clauses the engine checks at every act */
export const COMMITMENT_ACT_NAMES = ['autonomy_down', 'annex', 'war', 'demand', 'take_province', 'break_treaty', 'ally', 'support_movement', 'insult', 'sphere', 'leave_bloc', 'colonize', 'refuse_call', 'deadline'] as const;
export const CommitmentClauseSchema = z.strictObject({
  on: z.enum(COMMITMENT_ACT_NAMES),
  target: z.string().optional(),
  if: DslExpr.optional(),
  then: z.array(DslExpr).min(1).max(5),
  text: z.string().min(1).max(200),
  breaks: z.boolean().optional(),
});
export const CommitmentSchema = z.strictObject({
  bound: z.enum(['player', 'them']),
  text: z.string().min(1).max(200),
  clauses: z.array(CommitmentClauseSchema).min(1).max(3),
  months: z.number().int().min(6).max(360).optional(),
});
export type CommitmentOut = z.infer<typeof CommitmentSchema>;
// ---------------------------------------------------------------- Director proposal (docs/04 § 8.1)
export const ProposalChoiceSchema = z.strictObject({
  id: z.string().min(1).max(40),
  label: z.string().min(1).max(60),
  effects: z.array(EffectExpr),
  requires: DslExpr.optional(),
  /** spec 0.7.0 cmp-4: choosing it binds a state ($PLAYER, $THIS or an id) toward another */
  commitment: z.strictObject({ bound: z.string(), party: z.string(), text: z.string().min(1).max(200), clauses: z.array(CommitmentClauseSchema).min(1).max(3), months: z.number().int().min(6).max(360).optional() }).optional(),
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
    /** spec 0.8.0 amb-2: the road (validated and trimmed by the engine) */
    path: z.array(z.record(z.string(), z.unknown())).max(8).optional(),
  })
  .refine((a) => a.milestones.every((m, i) => m.requires.every((r) => a.milestones.slice(0, i).some((p) => p.id === r))), {
    message: '`requires` só pode citar marcos anteriores',
  });
export type AmbitionDraft = z.infer<typeof AmbitionDraftSchema>;

// ---------------------------------------------------------------- feature requests (out of game)
/** Something the player asked for that the game does not offer; the player may file it for the developer. */
export const FeatureRequestSchema = z.strictObject({
  summary: z.string().min(1).max(160),
  detail: z.string().min(1).max(800),
});
export type FeatureRequest = z.infer<typeof FeatureRequestSchema>;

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

/** Open audience agenda: the player's words framed as up to three ordinary asks (the engine judges them). */
export const AGENDA_ACTIONS = ['alliance', 'defensive_pact', 'non_aggression', 'military_access', 'customs_union', 'dynastic_marriage', 'guarantee', 'join_war', 'buy_province', 'request_independence', 'integrate', 'offer_subjection'] as const;
export const AgendaAskSchema = z.strictObject({
  action: z.enum(AGENDA_ACTIONS),
  province: z.string().optional(),
  price: z.number().min(0).optional(),
  level: z.enum(['confederation', 'personal_union', 'annex']).optional(),
  terms: z.enum(['title', 'plebiscite']).optional(),
  rung: z.enum(['dominion', 'protected', 'protectorate', 'vassal']).optional(),
  tribute: z.number().min(0).max(0.5).optional(),
});
export type AgendaAsk = z.infer<typeof AgendaAskSchema>;
export const AudienceReplySchema = z.strictObject({
  reply: z.string().min(1).refine(maxWords(120), { message: 'resposta com mais de 120 palavras' }),
  delta: z.number().int().min(-5).max(5),
  reason: z.string().min(1),
  asks: z.array(CounterproposalSchema).max(4),
  mood: MoodEnum,
  promiseDetected: z.strictObject({ summary: z.string().min(1), condition: DslExpr.optional() }).optional(),
  argumentTags: z.array(z.string().max(60)).max(6),
  memory: MemoryList.optional(),
  featureRequest: FeatureRequestSchema.optional(),
  /** a different deal the interlocutor would rather sign (not something asked in exchange): the player may switch to it */
  counterOffer: AgendaAskSchema.optional(),
  /** spec 0.7.0 cmp-4: what each side promises if the deal is closed, as rules the engine keeps */
  commitments: z.array(CommitmentSchema).max(2).optional(),
});
export type AudienceReply = z.infer<typeof AudienceReplySchema>;

// ---------------------------------------------------------------- Chronicle, advisor, retcon
/** spec 0.6.0 blk-12: the AI blocs' yearly agenda (the engine validates ids and limits again) */
const StanceEnum = z.enum(['expand', 'consolidate', 'defend', 'contain']);
export const BlocsAgendaSchema = z.strictObject({
  agendas: z.array(z.strictObject({ bloc: z.string(), stance: StanceEnum, targets: z.array(z.string()).max(4).default([]), rivals: z.array(z.string()).max(3).default([]), why: z.string().min(1).max(240) })).max(30),
  found: z.array(z.strictObject({ leader: z.string(), identity: z.enum(['military', 'ideological', 'religious']), invites: z.array(z.string()).max(6).default([]), name: z.string().min(1).max(60) })).max(2).optional(),
  dissolve: z.array(z.strictObject({ bloc: z.string(), why: z.string().max(160).default('') })).max(2).optional(),
});
export type BlocsAgenda = z.infer<typeof BlocsAgendaSchema>;

/** spec 0.8.0 gab-8: the council's minutes — options picked by id (the engine validates and cuts), or none */
export const CabinetMinutesSchema = z.strictObject({
  strategy: z.string().max(400).default(''),
  decisions: z.array(z.strictObject({ option: z.string().min(1).max(80), priority: z.number().int().min(1).max(9), text: z.string().max(220).optional() })).max(12),
  disputes: z.array(z.string().max(80)).max(2).optional(),
});
export type CabinetMinutes = z.infer<typeof CabinetMinutesSchema>;

export const ChapterSchema = z.strictObject({
  title: z.string().min(1).max(120),
  prose: z.string().min(1).refine((t) => wordCount(t) <= 1100, { message: 'capítulo longo demais' }),
  memory: MemoryList.optional(),
});
export type Chapter = z.infer<typeof ChapterSchema>;

/** spec 0.11.0 pau-8: a free bill the AI drafts (the engine checks it: caps by size, forbidden effects, stances) */
export const BillDraftSchema = z.strictObject({
  title: z.string().min(3).max(80),
  summary: z.string().max(400).optional(),
  size: z.enum(['small', 'medium', 'large']),
  effects: z.array(EffectExpr).min(1).max(8),
  stances: z.array(z.strictObject({ group: z.string(), stance: z.number().int().min(-2).max(2), why: z.string().max(160) })).max(8),
  clauses: z
    .array(z.strictObject({ id: z.string().min(1).max(30), label: z.string().min(1).max(80), effects: z.array(EffectExpr).max(4), stanceShift: z.array(z.strictObject({ group: z.string(), delta: z.number().int().min(-1).max(1) })).max(4).optional() }))
    .max(2)
    .optional(),
  months: z.number().int().min(2).max(12).optional(),
});
export type BillDraftOut = z.infer<typeof BillDraftSchema>;

/** A concrete move the Advisor suggests; the engine validates it and the player decides (one click). */
export const AdvisorActionSchema = z.strictObject({
  kind: z.enum(['diplo', 'audience', 'invest', 'reform', 'nation', 'colony', 'tax', 'tariff', 'budget', 'law', 'decree', 'deal', 'politics_audience', 'cabinet', 'dissolve', 'back', 'prefer', 'repress', 'ban', 'agenda', 'debt', 'bill', 'campaign', 'movement_support']),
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
  debt: z.enum(['repay', 'borrow', 'extend', 'commission']).optional(),
  // internal politics (docs/03 § 3.7.9)
  law: z.string().optional(),
  party: z.string().optional(),
  group: z.string().optional(),
  ask: z.string().optional(),
  offers: z.array(z.string()).max(4).optional(),
  parties: z.array(z.string()).max(4).optional(),
  ban: z.boolean().optional(),
  goal: z.number().int().min(0).max(3).nullable().optional(),
  // spec 0.11.0: a free bill, a campaign on a bill in debate, a movement to support
  draft: BillDraftSchema.optional(),
  bill: z.string().optional(),
  campaign: z.enum(['speeches', 'patronage', 'crown']).optional(),
  movement: z.string().optional(),
});
export type AdvisorAction = z.infer<typeof AdvisorActionSchema>;
/** spec 0.12.0 ses-3: an order the Session writes (an action now, or a program by the month); the engine checks it */
export const OrderDraftSchema = z.strictObject({
  kind: z.enum(['action', 'program']),
  title: z.string().min(1).max(80),
  ministry: z.enum(['war', 'interior', 'navy', 'finance', 'foreign']).optional(),
  effects: z.array(EffectExpr).min(1).max(8),
  months: z.number().int().min(6).max(240).optional(),
  consequences: z.array(ProposalItemSchema).max(2).optional(),
  why: z.string().min(1).max(200),
});
export type OrderDraftOut = z.infer<typeof OrderDraftSchema>;
export const AdvisorSchema = z
  .strictObject({
    text: z.string().min(1).refine((t) => wordCount(t) <= 260, { message: 'resposta longa demais' }),
    /** spec 0.12.0 ses-2: who answers (the ministry of the matter; none: the head of government) */
    speaker: z.enum(['war', 'interior', 'navy', 'finance', 'foreign']).optional(),
    actions: z.array(AdvisorActionSchema).max(3).optional(),
    orders: z.array(OrderDraftSchema).max(3).optional(),
    featureRequest: FeatureRequestSchema.optional(),
  })
  .refine((a) => (a.actions?.length ?? 0) + (a.orders?.length ?? 0) <= 3, { message: 'no máximo 3 cartões (conselhos + ordens)' });

/** spec 0.18.0 com-1..com-3: the War Commission — the ministers answer; the conversation may end with a plan */
export const WarCommissionSchema = z.strictObject({
  text: z.string().min(1).refine((t) => wordCount(t) <= 180, { message: 'resposta longa demais' }),
  speaker: z.enum(['war', 'navy', 'foreign']),
  tools: z.array(z.string()).max(6).optional(),
  proposal: z
    .strictObject({
      summary: z.array(z.string().min(1).max(160)).min(1).max(4),
      terra: z.array(z.strictObject({ teatro: z.string(), tropas: z.number().min(0), postura: z.enum(['attack', 'hold', 'support']).optional() })).max(12),
      mar: z.array(z.strictObject({ zona: z.string(), navios: z.number().min(0), missao: z.enum(['battle', 'block', 'escort', 'coast', 'bar']) })).max(12),
      desembarques: z.array(z.strictObject({ zona: z.string(), porto: z.string(), tropas: z.number().min(0) })).max(2).optional(),
    })
    .optional(),
});
export type WarCommission = z.infer<typeof WarCommissionSchema>;

export const RetconSchema = z.strictObject({
  narration: z.string().min(1).refine((t) => wordCount(t) <= 150, { message: 'narração > 120 palavras' }),
  complications: z.array(ProposalItemSchema).max(2),
});
export type Retcon = z.infer<typeof RetconSchema>;

// ---------------------------------------------------------------- Conversational intervention (editor)
const GovEnum = z.enum(GOVERNMENTS as [string, ...string[]]);
const NUMBER_FIELDS = ['treasury', 'debt', 'stability', 'legitimacy', 'prestige', 'infamy', 'armySize', 'armyQuality', 'navyShips', 'techIndustry', 'techMilitary', 'techNaval', 'techAdmin'] as const;
const LawEnum = z.enum(LAW_IDS as [string, ...string[]]);
const GroupTypeEnum = z.enum(GROUP_TYPES as [string, ...string[]]);
const Ideals = z.record(z.string(), z.number().int().min(0).max(3));
const Base = z.record(z.string(), z.number().min(0).max(1));
const BlocKindEnum = z.enum(['empire', 'pact', 'league']);
const IdentityEnum = z.enum(['military', 'ideological', 'religious']);
const RungEnum = z.enum(['sphere', 'dominion', 'protected', 'protectorate', 'vassal']);
/** The editor's closed vocabulary (packages/shared EditorOp); the engine re-validates every id and value. */
export const EditorOpSchema = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('transfer_province'), province: z.string(), to: z.string(), controller: z.string().optional() }),
  z.strictObject({ op: z.literal('transfer_region'), region: z.string(), to: z.string(), from: z.string().optional() }),
  z.strictObject({ op: z.literal('payment'), from: z.string(), to: z.string(), amount: z.number().positive() }),
  z.strictObject({ op: z.literal('state_religion'), state: z.string(), religion: z.string() }),
  z.strictObject({ op: z.literal('province_religion'), province: z.string(), religion: z.string(), share: z.number().min(0).max(1) }),
  z.strictObject({ op: z.literal('province_culture'), province: z.string(), culture: z.string(), share: z.number().min(0).max(1) }),
  z.strictObject({ op: z.literal('government'), state: z.string(), government: GovEnum }),
  z.strictObject({ op: z.literal('ideology'), state: z.string(), ideology: z.enum(IDEOLOGIES as [string, ...string[]]) }),
  z.strictObject({ op: z.literal('set_ruler'), state: z.string(), character: z.string().optional(), name: z.string().optional(), traits: z.array(z.string()).max(3).optional() }),
  z.strictObject({ op: z.literal('create_state'), id: z.string().regex(/^[A-Z]{3}$/), name: z.string(), color: z.string(), provinces: z.array(z.string()).min(1).max(30), culture: z.string(), religion: z.string(), government: GovEnum, rulerName: z.string() }),
  z.strictObject({ op: z.literal('dissolve_state'), state: z.string(), to: z.string() }),
  z.strictObject({ op: z.literal('treaty_add'), type: TreatyEnum, members: z.array(z.string()).min(2).max(8), name: z.string().min(1).max(60).optional() }),
  z.strictObject({ op: z.literal('treaty_rename'), id: z.string(), name: z.string().min(1).max(60) }),
  z.strictObject({ op: z.literal('treaty_remove'), id: z.string() }),
  z.strictObject({ op: z.literal('treaty_leave'), id: z.string(), state: z.string() }),
  z.strictObject({ op: z.literal('independence'), state: z.string() }),
  z.strictObject({ op: z.literal('relations'), a: z.string(), b: z.string(), value: z.number().min(-100).max(100) }),
  // spec 0.6.0 blk-13: the bloc system ("bloc": the bloc id from [IDS], or its name)
  z.strictObject({ op: z.literal('bloc_create'), kind: BlocKindEnum, identity: IdentityEnum.optional(), leader: z.string(), members: z.array(z.string()).min(1).max(12), name: z.string().min(1).max(60) }),
  z.strictObject({ op: z.literal('bloc_dissolve'), bloc: z.string() }),
  z.strictObject({ op: z.literal('bloc_join'), bloc: z.string(), state: z.string(), rung: RungEnum.optional() }),
  z.strictObject({ op: z.literal('bloc_leave'), bloc: z.string(), state: z.string() }),
  z.strictObject({ op: z.literal('bloc_rename'), bloc: z.string(), name: z.string().min(1).max(60) }),
  z.strictObject({ op: z.literal('bloc_leader'), bloc: z.string(), state: z.string() }),
  z.strictObject({ op: z.literal('bloc_rung'), bloc: z.string(), state: z.string(), rung: RungEnum }),
  z.strictObject({ op: z.literal('bloc_cohesion'), bloc: z.string(), value: z.number().min(0).max(100) }),
  z.strictObject({ op: z.literal('bloc_agenda'), bloc: z.string(), stance: StanceEnum, targets: z.array(z.string()).max(4).optional(), rivals: z.array(z.string()).max(3).optional(), why: z.string().min(1).max(240) }),
  z.strictObject({ op: z.literal('commitment_add'), bound: z.string(), party: z.string(), text: z.string().min(1).max(200), clauses: z.array(CommitmentClauseSchema).min(1).max(3), months: z.number().int().min(6).max(360).optional() }),
  z.strictObject({ op: z.literal('commitment_remove'), id: z.string() }),
  z.strictObject({ op: z.literal('release_dominion'), nation: z.string(), from: z.string(), rung: RungEnum, tribute: z.number().min(0).max(0.5).optional() }),
  z.strictObject({ op: z.literal('numbers'), state: z.string(), field: z.enum(NUMBER_FIELDS), value: z.number() }),
  z.strictObject({ op: z.literal('kill_character'), character: z.string() }),
  z.strictObject({ op: z.literal('character_trait'), character: z.string(), trait: z.string(), add: z.boolean() }),
  z.strictObject({ op: z.literal('force_peace'), war: z.string() }),
  z.strictObject({ op: z.literal('concert_cohesion'), area: z.enum(CONTINENTS), value: z.number().min(0).max(100) }),
  z.strictObject({ op: z.literal('force_event'), eventId: z.string(), target: z.string().optional() }),
  z.strictObject({ op: z.literal('advance_era'), area: z.enum(TECH_AREAS as [string, ...string[]]).optional() }),
  z.strictObject({ op: z.literal('reform'), state: z.string(), reform: ReformEnum, level: z.number().int().min(0).max(3) }),
  z.strictObject({ op: z.literal('movement_strength'), movement: z.string(), strength: z.number().min(0).max(100) }),
  z.strictObject({ op: z.literal('movement_create'), state: z.string(), kind: z.enum(MOVEMENT_KINDS as [string, ...string[]]), goal: z.enum(MOVEMENT_GOALS as [string, ...string[]]), culture: z.string().optional(), strength: z.number().min(0).max(100) }),
  // internal politics (docs/03 § 3.7.8)
  z.strictObject({ op: z.literal('law'), state: z.string(), law: LawEnum, level: z.number().int().min(0).max(3) }),
  z.strictObject({ op: z.literal('group_set'), state: z.string(), group: z.string(), name: z.string().max(60).optional(), clout: z.number().min(0).max(100).optional(), approval: z.number().min(-100).max(100).optional(), ideals: Ideals.optional(), banned: z.boolean().optional(), declining: z.boolean().optional(), leaderName: z.string().max(60).optional() }),
  z.strictObject({ op: z.literal('group_create'), state: z.string(), type: GroupTypeEnum, name: z.string().min(1).max(60), clout: z.number().min(0).max(100), approval: z.number().min(-100).max(100).optional(), ideals: Ideals.optional(), leaderName: z.string().max(60).optional() }),
  z.strictObject({ op: z.literal('group_remove'), state: z.string(), group: z.string() }),
  z.strictObject({ op: z.literal('party_set'), state: z.string(), party: z.string(), name: z.string().max(60).optional(), short: z.string().max(30).optional(), ideology: z.enum(IDEOLOGIES as [string, ...string[]]).optional(), color: z.string().optional(), base: Base.optional(), trust: z.number().min(0).max(100).optional(), banned: z.boolean().optional(), leaderName: z.string().max(60).optional() }),
  z.strictObject({ op: z.literal('party_create'), state: z.string(), name: z.string().min(1).max(60), short: z.string().max(30).optional(), ideology: z.enum(IDEOLOGIES as [string, ...string[]]), base: Base, color: z.string().optional(), leaderName: z.string().max(60).optional(), seats: z.number().int().min(0).max(100).optional() }),
  z.strictObject({ op: z.literal('party_remove'), state: z.string(), party: z.string() }),
  z.strictObject({ op: z.literal('state_identity'), state: z.string(), name: z.string().max(60).optional(), shortName: z.string().max(30).optional(), flag: z.string().max(80).optional() }),
  z.strictObject({ op: z.literal('seats'), state: z.string(), seats: z.record(z.string(), z.number().int().min(0).max(100)) }),
  z.strictObject({ op: z.literal('cabinet'), state: z.string(), parties: z.array(z.string()).min(1).max(4) }),
  z.strictObject({ op: z.literal('election'), state: z.string() }),
  z.strictObject({ op: z.literal('bill_open'), state: z.string(), law: LawEnum.optional(), dir: z.union([z.literal(1), z.literal(-1)]).optional(), draft: BillDraftSchema.optional(), government: z.boolean().optional() }),
  z.strictObject({ op: z.literal('bill_sway'), state: z.string(), bill: z.string(), voter: z.string(), value: z.number().min(-20).max(20) }),
  z.strictObject({ op: z.literal('bill_close'), state: z.string(), bill: z.string(), vote: z.boolean().optional() }),
  z.strictObject({ op: z.literal('demand'), state: z.string(), by: z.string().optional(), law: LawEnum.optional(), dir: z.union([z.literal(1), z.literal(-1)]).optional(), months: z.number().int().min(1).max(120).optional() }),
  z.strictObject({ op: z.literal('pledge'), state: z.string(), by: z.string(), law: z.union([LawEnum, z.literal('war')]), dir: z.union([z.literal(1), z.literal(-1)]), months: z.number().int().min(1).max(120) }),
]);
/** spec 0.15.0 cro-3: one proposal of the Crônica — the chronicler picks its form */
export const ChronicleProposalSchema = z
  .strictObject({
    title: z.string().min(1).max(80),
    kind: z.enum(['decree', 'nudge', 'order', 'program']),
    /** decree: editor operations */
    ops: z.array(EditorOpSchema).max(10).optional(),
    /** nudge: capped DSL effects */
    effects: z.array(EffectExpr).max(8).optional(),
    /** order or program of the Administração */
    order: OrderDraftSchema.optional(),
    narration: z.string().refine(maxWords(150), { message: 'narração > 150 palavras' }),
    consequences: z.array(ProposalItemSchema).max(2).optional(),
    /** the chronicler may make the engine's price harsher, never lighter (effects of the decree/nudge, locked) */
    harsher: z.array(EffectExpr).max(4).optional(),
  })
  .refine((p) => (p.kind === 'decree' ? (p.ops?.length ?? 0) > 0 : p.kind === 'nudge' ? (p.effects?.length ?? 0) > 0 : !!p.order), { message: 'a forma não bate com o conteúdo (decree→ops, nudge→effects, order/program→order)' });
export type ChronicleProposal = z.infer<typeof ChronicleProposalSchema>;
export const InterventionSchema = z.strictObject({
  reply: z.string().min(1).refine(maxWords(160), { message: 'resposta com mais de 160 palavras' }),
  question: z.boolean(),
  proposals: z.array(ChronicleProposalSchema).max(2),
  /** a short title for a new session (the first answer) */
  title: z.string().max(60).optional(),
  memory: MemoryList.optional(),
});
export type Intervention = z.infer<typeof InterventionSchema>;

export const AgendaFrameSchema = z.strictObject({
  summary: z.string().min(1).max(240),
  asks: z.array(AgendaAskSchema).max(3),
  question: z.string().max(300).optional(),
  featureRequest: FeatureRequestSchema.optional(),
});
export type AgendaFrame = z.infer<typeof AgendaFrameSchema>;

/** Internal audience (docs/03 § 3.7.6): a leader's reply, maybe a deal from the engine's menu (ids only). */
export const PoliticsReplySchema = z.strictObject({
  reply: z.string().min(1).refine(maxWords(140), { message: 'resposta com mais de 140 palavras' }),
  mood: z.enum(['warm', 'cordial', 'neutral', 'cold', 'irritated']),
  deal: z.strictObject({ ask: z.string().min(1), offers: z.array(z.string()).max(4) }).optional(),
});
export type PoliticsReply = z.infer<typeof PoliticsReplySchema>;

/** spec 0.16.0 jor-5: the yearly edition — each paper in its own voice, over the engine's facts */
const PressItemSchema = z.strictObject({ h: z.string().min(1).max(110), body: z.string().min(1).refine(maxWords(120), { message: 'notícia longa demais' }), fact: z.string().max(8).optional() });
export const EditionSchema = z.strictObject({
  papers: z
    .array(
      z.strictObject({
        id: z.string().min(1),
        head: z.string().min(1).max(110),
        deck: z.string().min(1).refine(maxWords(45), { message: 'linha fina longa demais' }),
        sections: z.array(z.strictObject({ name: z.string().min(1).max(40), items: z.array(PressItemSchema).min(1).max(4) })).max(4),
        voices: z.array(z.strictObject({ who: z.string().min(1).max(80), q: z.string().min(1).refine(maxWords(35), { message: 'voz longa demais' }) })).max(3),
        ads: z.array(z.strictObject({ title: z.string().min(1).max(40), body: z.string().min(1).refine(maxWords(30), { message: 'anúncio longo demais' }) })).max(3),
      }),
    )
    .min(1)
    .max(3),
});
export type Edition = z.infer<typeof EditionSchema>;

/** spec 0.16.0 vid-2 / let-2: the year of each common life, and a letter home */
export const LivesChapterSchema = z.strictObject({
  lives: z.array(z.strictObject({ id: z.string().min(1), text: z.string().min(1).refine(maxWords(140), { message: 'capítulo longo demais' }), letter: z.string().refine(maxWords(80), { message: 'carta longa demais' }).optional() })).max(3),
});
export type LivesChapter = z.infer<typeof LivesChapterSchema>;

/** spec 0.16.0 cen-2: the text of an illustrated scene */
export const SceneSchema = z.strictObject({
  title: z.string().min(1).max(90),
  text: z.string().min(1).refine(maxWords(130), { message: 'cena longa demais' }),
});
export type SceneText = z.infer<typeof SceneSchema>;

export const SCHEMAS = {
  'director.propose': DirectorProposalSchema,
  'director.compile': AmbitionDraftSchema,
  'director.advisor': AdvisorSchema,
  'director.retcon': RetconSchema,
  'director.intervene': InterventionSchema,
  audience: AudienceReplySchema,
  'audience.frame': AgendaFrameSchema,
  'politics.audience': PoliticsReplySchema,
  'chronicle.chapter': ChapterSchema,
  'director.blocs': BlocsAgendaSchema,
  'cabinet.minutes': CabinetMinutesSchema,
  'war.commission': WarCommissionSchema,
  'press.edition': EditionSchema,
  'lives.chapter': LivesChapterSchema,
  'scene.text': SceneSchema,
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
