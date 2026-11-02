// Zod schemas for content files in packages/content (validated at build/test time).
import { z } from 'zod';
import {
  CHARACTER_ROLES,
  GOVERNMENTS,
  IDEOLOGIES,
  MOVEMENT_GOALS,
  MOVEMENT_KINDS,
  REFORM_IDS,
  THEMES,
  TIERS,
  TREATY_TYPES,
} from './types';

const yearMonth = z.string().regex(/^\d{4}-\d{2}$/);
const stateId = z.string().regex(/^[A-Z]{3}$/);
const provinceId = z.string().regex(/^PROV_[A-Z0-9_]+$/);
const charId = z.string().regex(/^CHAR_[A-Z0-9_]+$/);
const cond: z.ZodType<unknown> = z.array(z.unknown()).min(1);
const effect: z.ZodType<unknown> = z.array(z.unknown()).min(1);

export const MovementDefSchema = z.object({
  id: z.string().regex(/^[A-Z]{3}\.[a-z0-9_]+$/),
  name: z.string(),
  kind: z.enum(MOVEMENT_KINDS as [string, ...string[]]),
  culture: z.string().optional(),
  goal: z.enum(MOVEMENT_GOALS as [string, ...string[]]),
  strength: z.number().min(0).max(100),
  radicalism: z.number().min(0).max(100),
  leader: charId.optional(),
  nation: z.string().optional(),
  /** provinces where the movement is supported; if omitted, derived from culture or all provinces */
  supportProvinces: z.array(provinceId).optional(),
});
export type MovementDef = z.infer<typeof MovementDefSchema>;

export const StateDefSchema = z.object({
  id: stateId,
  name: z.string(),
  adjective: z.string(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  tier: z.enum(TIERS as [string, ...string[]]),
  government: z.enum(GOVERNMENTS as [string, ...string[]]),
  rulingIdeology: z.enum(IDEOLOGIES as [string, ...string[]]),
  primaryCulture: z.string(),
  acceptedCultures: z.array(z.string()),
  stateReligion: z.string(),
  tolerance: z.number().min(0).max(100),
  ruler: charId,
  heir: charId.optional(),
  headOfGovernment: charId.optional(),
  foreignMinister: charId.optional(),
  taxLevel: z.enum(['low', 'medium', 'high']),
  tariffLevel: z.enum(['low', 'medium', 'high']),
  stability: z.number().min(-100).max(100),
  legitimacy: z.number().min(0).max(100),
  prestige: z.number().min(0),
  army: z.object({ size: z.number().min(0), quality: z.number().min(0).max(100) }),
  navy: z.object({ ships: z.number().min(0), quality: z.number().min(0).max(100), steam: z.boolean().default(false) }),
  /** literacy target average; province literacy is scaled toward it at scenario build */
  literacy: z.number().min(0).max(1),
  /** total industry target; distributed to provinces by development at scenario build */
  industry: z.number().min(0),
  tech: z.object({ industry: z.number(), military: z.number(), naval: z.number(), admin: z.number() }),
  reforms: z.record(z.enum(REFORM_IDS as [string, ...string[]]), z.number().int().min(0).max(3)).default({}),
  overlord: stateId.optional(),
  /** dependency level under the overlord (docs/11 § 7.7) */
  autonomy: z.enum(['dominion', 'company', 'protected', 'protectorate', 'vassal']).optional(),
  /** great power whose sphere the state is in at the start (docs/11 § 7) */
  sphereOf: stateId.optional(),
  /** great powers' influence at the start, 0..100 */
  influence: z.record(z.number().min(0).max(100)).default({}),
  flags: z.record(z.union([z.literal(true), z.number(), z.string()])).default({}),
  movements: z.array(MovementDefSchema).default([]),
  colonies: z.array(z.string()).default([]),
  /** debt in months of income */
  debtMonths: z.number().min(0).default(0),
  playable: z.boolean().default(true),
  notes: z.string().optional(),
});
export type StateDef = z.infer<typeof StateDefSchema>;

export const CharacterDefSchema = z.object({
  id: charId,
  name: z.string(),
  title: z.string().optional(),
  born: yearMonth,
  state: stateId,
  role: z.enum(CHARACTER_ROLES as [string, ...string[]]),
  traits: z.array(z.string()).max(4),
  ideology: z.enum(IDEOLOGIES as [string, ...string[]]),
  religion: z.string(),
  culture: z.string(),
  competence: z.object({
    admin: z.number().int().min(1).max(6),
    diplo: z.number().int().min(1).max(6),
    mil: z.number().int().min(1).max(6),
  }),
  health: z.number().min(0).max(100),
  persona: z.string().min(20),
  /** spec 0.8.0 ret-1: for the portrait (absent = 'm') */
  sex: z.enum(['m', 'f']).optional(),
  /** for historical deaths: year-month after which the character dies with high probability */
  diesAround: yearMonth.optional(),
});
export type CharacterDef = z.infer<typeof CharacterDefSchema>;

export const WaitingCharacterDefSchema = CharacterDefSchema.extend({
  entry: yearMonth,
  condition: cond.optional(),
  /** what slot the character fills on entry */
  slot: z.enum(['heir', 'head_of_government', 'foreign_minister', 'general', 'agitator', 'minister', 'ruler', 'pretender', 'none']),
  /** state is a preference; "ANY" agitators may appear in the state with the strongest matching movement */
  movementKind: z.enum(MOVEMENT_KINDS as [string, ...string[]]).optional(),
});
export type WaitingCharacterDef = z.infer<typeof WaitingCharacterDefSchema>;

/** spec 0.30.0 AMB-14/AMB-15: a starting ambition (field × area), converted from the 1840 content; the disposition is
 *  the country's temper (the old strategy weights) */
export const DispositionSchema = z.object({
  expand: z.number().min(0).max(1),
  industrialize: z.number().min(0).max(1),
  reform: z.number().min(0).max(1),
  riskTolerance: z.number().min(0).max(1),
});
export const AmbitionDefSchema = z.object({
  id: z.string(),
  state: stateId,
  historical: z.boolean(),
  weight: z.number().min(0).default(1),
  title: z.string(),
  text: z.string().default(''),
  field: z.enum(['territorial', 'influence', 'commercial', 'colonial', 'naval', 'ascent']),
  area: z.object({ scale: z.enum(['subregion', 'nation', 'area', 'sea', 'trade', 'continent', 'league']), id: z.string() }),
  variant: z.enum(['gain', 'keep']).default('gain'),
  pretext: z.enum(['dynastic', 'religious', 'ideological', 'ethnic']).optional(),
  /** a second ambition of the same starting choice (an old ambition with two disputable parts) */
  also: z
    .array(z.object({ field: z.enum(['territorial', 'influence', 'commercial', 'colonial', 'naval', 'ascent']), area: z.object({ scale: z.enum(['subregion', 'nation', 'area', 'sea', 'trade', 'continent', 'league']), id: z.string() }), variant: z.enum(['gain', 'keep']).default('gain'), title: z.string() }))
    .default([]),
  disposition: DispositionSchema,
});
export type AmbitionDef = z.infer<typeof AmbitionDefSchema>;
export const NamedAreaSchema = z.object({ id: z.string(), name: z.string(), provinces: z.array(provinceId).min(1) });
export const TradeRegionSchema = z.object({ id: z.string(), name: z.string(), zones: z.array(z.string()).min(1) });

export const ChoiceDefSchema = z.object({
  id: z.string(),
  label: z.string().max(60),
  effects: z.array(effect),
  aiWeight: z.number().optional(),
  requires: cond.optional(),
  default: z.boolean().optional(),
});
export const ScriptedEventSchema = z.object({
  id: z.string().regex(/^scripted\.[a-z0-9_]+$/),
  kind: z.enum(['opportunity', 'complication', 'twist', 'character', 'news', 'crisis', 'congress', 'milestone']),
  target: z.union([stateId, z.literal('$ANY')]),
  candidates: z.union([z.array(stateId), z.literal('all')]).optional(),
  title: z.string().max(80),
  text: z.string(),
  image: z.enum(['court', 'battle', 'port', 'parliament', 'church', 'factory', 'street', 'palace', 'ship', 'countryside']).optional(),
  anchors: z.array(z.string()).default([]),
  choices: z.array(ChoiceDefSchema).min(1).max(4),
  expiresInTurns: z.number().int().min(1).default(6),
  trigger: cond,
  meanTimeToHappenMonths: z.number().min(0),
  once: z.boolean().default(true),
  historical: z.boolean().default(true),
  variantOf: z.string().optional(),
  theme: z.enum(THEMES as [string, ...string[]]).optional(),
});
export type ScriptedEventDef = z.infer<typeof ScriptedEventSchema>;

export const NationDefSchema = z.object({
  id: z.string().regex(/^[a-z_]+$/),
  name: z.string(),
  adjective: z.string(),
  newStateId: stateId,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  cultures: z.array(z.string()),
  /** extra provinces included in cores regardless of culture */
  include: z.array(provinceId).default([]),
  exclude: z.array(provinceId).default([]),
  /** states that can form it; empty = any state with primary culture in cultures */
  formableBy: z.array(stateId).default([]),
  plausibility: z.number().min(0).max(100),
  /** pseudo-nations are regions used only by conditions (e.g. north_germany) */
  formable: z.boolean().default(true),
  government: z.enum(GOVERNMENTS as [string, ...string[]]).optional(),
  /** spec 0.6.0 blk-9: a people the sovereign can grant a state of its own (dominion), not only form by unification */
  releasable: z.boolean().optional(),
});
export type NationDef = z.infer<typeof NationDefSchema>;

export const CultureDefSchema = z.object({
  id: z.string().regex(/^[a-z_]+$/),
  name: z.string(),
  group: z.enum(['germanic', 'latin', 'slavic', 'american', 'asian', 'indian', 'african', 'oceanian', 'other']),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});
export const ReligionDefSchema = z.object({
  id: z.string().regex(/^[a-z_]+$/),
  name: z.string(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  group: z.enum(['christian', 'muslim', 'jewish', 'other']),
});
export const ColonyDefSchema = z.object({
  id: z.string().regex(/^COL_[A-Z0-9_]+$/),
  name: z.string(),
  owner: z.union([stateId, z.null()]),
  region: z.enum(['india', 'east_indies', 'caribbean', 'africa_west', 'africa_south', 'africa_north', 'levant_ports', 'pacific', 'americas_other']),
  value: z.number().min(0),
  claimableFrom: z.number().optional(),
});
/** A technology (docs/11 § 8). `unlocks` keys are read by the engine (systems/research.ts). */
export const TechUnlocksSchema = z
  .object({
    doctrine: z.enum(['rifled', 'breech', 'modern']).optional(),
    steam: z.boolean().optional(),
    rivers: z.boolean().optional(),
    reachKm: z.number().optional(),
    transport: z.number().optional(),
    seaPower: z.number().optional(),
    coastDefense: z.number().optional(),
    influenceReach: z.number().optional(),
    quality: z.number().optional(),
    supply: z.number().optional(),
    attrition: z.number().optional(),
    firepower: z.number().optional(),
    defense: z.number().optional(),
    armyCap: z.number().optional(),
    morale: z.number().optional(),
    tropical: z.number().optional(),
    colonize: z.enum(['interior', 'equatorial']).optional(),
    railCost: z.number().optional(),
    investCost: z.number().optional(),
    investment: z.enum(['university']).optional(),
    tax: z.number().optional(),
    colonyIncome: z.number().optional(),
    literacy: z.number().optional(),
    stability: z.number().optional(),
    unrest: z.number().optional(),
    radicalism: z.number().optional(),
    population: z.number().optional(),
    research: z.number().optional(),
  })
  .strict();
export const TechDefSchema = z.object({
  id: z.string().regex(/^[a-z0-9_]+$/),
  name: z.string(),
  branch: z.enum(['production', 'military', 'society']),
  area: z.enum(['industry', 'military', 'naval', 'admin']),
  year: z.number().int(),
  requires: z.array(z.string()).default([]),
  cost: z.number().optional(),
  text: z.string(),
  unlocks: TechUnlocksSchema.default({}),
});
export type TechDef = z.infer<typeof TechDefSchema>;
export type TechUnlocks = z.infer<typeof TechUnlocksSchema>;
export const TreatyDefSchema = z.object({
  id: z.string(),
  type: z.enum(TREATY_TYPES as [string, ...string[]]),
  members: z.array(stateId).min(2),
  leader: stateId.optional(),
  name: z.string().optional(),
  expires: yearMonth.optional(),
});
export const TraitDefSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
});
