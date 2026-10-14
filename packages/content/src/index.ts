// Content bundle for the 1840 scenario. Validates every file with Zod on load.
import {
  AmbitionDefSchema,
  CharacterDefSchema,
  ColonyDefSchema,
  TechDefSchema,
  CultureDefSchema,
  NationDefSchema,
  ReligionDefSchema,
  ScriptedEventSchema,
  StateDefSchema,
  TraitDefSchema,
  TreatyDefSchema,
  WaitingCharacterDefSchema,
} from '@mp/shared';
import type { AmbitionDef, CharacterDef, NationDef, ScriptedEventDef, StateDef, TechDef, WaitingCharacterDef } from '@mp/shared';
import { z } from 'zod';
import * as gen from './generated';

export interface MapProvinceData {
  id: string;
  name: string;
  modernName: string;
  owner: string;
  cores?: string[];
  culture: string;
  cultures: Record<string, number>;
  religion: string;
  religions: Record<string, number>;
  population: number;
  development: number;
  industry?: number;
  infrastructure?: number;
  literacy?: number;
  terrain: 'plains' | 'hills' | 'mountains' | 'forest' | 'marsh' | 'desert' | 'coast';
  capitalOf?: string;
  port: boolean;
  fortLevel?: number;
  seaZone?: string;
  area: number;
  centroid: [number, number];
  /** spec 0.14.0 con-1: the continent, the region of interest (docs/11 § 5.1), assigned at load from map/province-regions.json */
  region?: string;
  /** spec 0.14.0 geo-1: the region inside its modern country (Andaluzia, Sul do Brasil), from map/province-regions.json */
  subregion?: string;
  /** the natives who take the land back when a colony is given up (the old strategic region's native state) */
  native?: string;
  lonlat?: [number, number];
  /** modern country code (source unit), used to place the province in a region */
  country?: string;
}

/** spec 0.14.0 geo-1: a region inside a modern country of the map */
export interface SubregionDef {
  id: string;
  name: string;
  /** modern country code of its provinces */
  country: string;
  continent: string;
}

/** Region of interest (docs/11 § 5.1): since 0.14.0, a continent. Provinces get it from map/province-regions.json. */
export interface RegionDef {
  id: string;
  name: string;
  /** abstract region of the Exterior (colonies), no provinces on the map yet */
  exterior?: boolean;
  /** concert area (cohesion and congresses): europe by default */
  area?: string;
  /** tropical: armies from elsewhere suffer attrition until quinine and tropical medicine (docs/11 § 6.3) */
  tropical?: boolean;
  /** equatorial: colonizing needs tropical medicine (docs/11 § 9.2) */
  equatorial?: boolean;
  /** state id holding the region's stateless native lands */
  native?: string;
  rules: { countries: string[]; latMin?: number; latMax?: number; lonMin?: number; lonMax?: number }[];
}

export interface ExternalPowerDef {
  id: string;
  name: string;
  power: number;
  attitude: Record<string, number>;
  interests: string[];
}

export interface GeneratorTemplate {
  id: string;
  kind: 'opportunity' | 'complication';
  themes: string[];
  title: string;
  text: string;
  image?: string;
  /** slot requirements: which anchors the generator must find */
  slots: string[];
  choices: { id: string; label: string; effects: unknown[]; default?: boolean }[];
  /**
   * Conditions per slot (spec 0.5.0 evt-1/evt-4), in the DSL with $THIS = the player and the slots filled so far
   * bound: the generator takes, for each slot, the first candidate that satisfies its condition, and drops the
   * template when none does. The key THIS holds a condition on the player alone (coast, colonies, at war…).
   */
  requires?: Record<string, unknown>;
  /** the kinds of movement $MOVEMENT may be (spec 0.5.0 evt-3); any when absent */
  movementKinds?: string[];
  /** Director trigger families the template answers (spec 0.5.0 evt-13): defeat, war, revolution, succession, editor_borders, editor_regime, editor */
  families?: string[];
  /** only when the trigger asks for one of its families (the text presupposes the event: a coronation, a revolution) */
  familyOnly?: boolean;
}

export interface StraitDef {
  id: string;
  name: string;
  between?: [string, string];
  zone?: string;
  shore: string[];
}

export interface ContentBundle {
  states: StateDef[];
  characters: CharacterDef[];
  waiting: WaitingCharacterDef[];
  ambitions: AmbitionDef[];
  events: ScriptedEventDef[];
  nations: NationDef[];
  cultures: z.infer<typeof CultureDefSchema>[];
  religions: z.infer<typeof ReligionDefSchema>[];
  colonies: z.infer<typeof ColonyDefSchema>[];
  techs: TechDef[];
  treaties: z.infer<typeof TreatyDefSchema>[];
  traits: z.infer<typeof TraitDefSchema>[];
  provinces: MapProvinceData[];
  adjacency: Record<string, string[]>;
  aliases: Record<string, string>;
  mapMeta: Record<string, unknown>;
  seaZones: Record<string, { name: string; provinces: string[]; neighbors: string[] }>;
  balance: Record<string, unknown>;
  externalPowers: ExternalPowerDef[];
  fronts: Record<string, string>;
  /** spec 0.18.0 mar-6: straits between two zones (`between`) or that are a zone (`zone`), with their shores */
  straits: StraitDef[];
  /** spec 0.18.0: ports open to the sea (map/coastal.json, from the outlines); the other ports are river or lake ports */
  coastal: string[];
  generators: GeneratorTemplate[];
  regions: RegionDef[];
  /** spec 0.14.0 geo-1: the regions inside the countries, in id order */
  subregions: SubregionDef[];
  /** spec 0.10.0 pib-5: resource tags by province */
  resources: { tags: Record<string, string[]> };
  politics: PoliticsContent;
  flags: FlagsContent;
  /** spec 0.16.0: historical families, succession, the public agenda and scandal themes */
  court: CourtContent;
  /** spec 0.17.0 Parte J: law groups with options */
  laws: LawsContent;
  /** spec 0.16.0 jor-1, jor-6: newspaper names, voices and advertisements */
  press: PressContent;
  /** spec 0.16.0 vid-1, pet-1, let-1: jobs, names, the events of a life, petitions and letters */
  lives: LivesContent;
}

export interface LivesJob {
  id: string;
  m: string;
  f: string;
  dress: string;
  port?: boolean;
}
export interface LivesContent {
  jobs: Record<string, Record<'rural' | 'urban', LivesJob[]>>;
  femaleNames: Record<string, string[]>;
  surnames?: Record<string, string[]>;
  events: Record<string, string>;
  petitions: Record<string, string>;
  letters: Record<string, string>;
}

export interface PressContent {
  names: Record<string, string[]>;
  mottos: Record<string, string[]>;
  voices: Record<string, string>;
  ads: { id: string; title: string; body: string; requires?: 'port' | 'immigration' | 'literacy' | 'railway' | 'telegraph' | 'industry' }[];
}

/** spec 0.16.0 fam-1, est-2, esc-1 */
export interface CourtFamilyMember {
  rel: 'consort' | 'child' | 'sibling' | 'parent';
  /** a character already in the content (an heir) */
  existing?: string;
  name?: string;
  sex?: 'm' | 'f';
  born?: string;
  /** the house the person was born into (default: the family's state) */
  house?: string;
  /** lives in another court, married to that state's ruler */
  livesIn?: string;
  spouseOfRuler?: string;
}
export interface CourtAgendaDef {
  id: string;
  name: string;
  months: number;
  costMonths: number;
  esteem: number;
  unrest?: number;
  poverty?: number;
  health?: number;
  risk?: number;
  away?: boolean;
  needsRegion?: boolean;
  requires?: 'epidemic' | 'war';
  groupApproval?: Record<string, number>;
  text: string;
}
export interface CourtContent {
  succession: Record<string, 'male' | 'male_pref'>;
  families: Record<string, { ruler: string; members: CourtFamilyMember[] }>;
  agenda: CourtAgendaDef[];
  scandals: { id: string; name: string; text: string; traits: string[] }[];
}

/** Real flags available, their variants by regime or year, and state names (docs/03 § 3.8). */
export interface FlagsContent {
  keys: string[];
  variants: Record<string, { key: string; government?: string[]; fromYear?: number; untilYear?: number }[]>;
  names: Record<string, { short?: string; prep?: string; monarchy?: string; republic?: string; theocracy?: string }>;
}

/** Historical parties, group names and initial laws (docs/03 § 3.7). Everything else comes from the generic templates. */
/** spec 0.17.0 Parte J: a lock on a diplomatic action (the condition is on the other state) */
export interface LawLock {
  action: string;
  if?: string;
  mode?: string;
  note?: string;
}
export interface LawOption {
  level: number;
  name: string;
  desc?: string;
  effects?: Record<string, number>;
  locks?: LawLock[];
  requires?: { law?: Record<string, number>; lawMax?: Record<string, number>; year?: number };
}
export interface LawDef {
  name: string;
  pillar: string;
  /** the engine computes this law's effects itself (the 14 older laws) */
  engine?: boolean;
  /** the lowest level (default 0) */
  min?: number;
  /** once in force, nobody wants to go back below it */
  settled?: number;
  options: LawOption[];
  ideals: Record<string, [number, number]>;
  initial?: { default?: number; colonial?: number; byGovernment?: Record<string, number>; byContinent?: Record<string, number>; byTier?: Record<string, number>; states?: Record<string, number> };
}
export interface LawsContent {
  pillars: Record<string, string>;
  order: Record<string, string[]>;
  laws: Record<string, LawDef>;
}

export interface PoliticsContent {
  parties: Record<string, { id: string; name: string; short: string; ideology: string; color: string; base: Record<string, number> }[]>;
  groups: Record<string, Record<string, string>>;
  laws: Record<string, Record<string, number>>;
  /** spec 0.17.0 ran-2: the retaliation ladders by group type */
  ladders?: { thresholds: number[]; minClout: number[]; fuse: number[]; minMonths: number[]; steps: Record<string, { name: string; threat: string; fx: Record<string, number> }[]> };
  /** ran-1: grudge from the year's events, by group type */
  grudgeSources?: Record<string, Record<string, number>>;
  /** spec 0.17.0 sub-1: the subgroups of each group type, by a generic base */
  factions?: FactionsContent;
  /** sub-2: the effects of each hegemony ("<type>.<kind>", or "clergy.state" / "clergy.other") */
  hegemony?: Record<string, Record<string, number>>;
  /** sub-5: favoring a subgroup from the Interior */
  interior?: { costMonths: number[]; share: number; approval: number; grudge: number; conflictGrudge: number; coopt: number; cooptRival: number };
}
export interface FactionKindDef {
  id: string;
  name: string;
  ideals: Record<string, number>;
  /** target share at each level of the base law (index = level − the law's minimum) */
  shares: number[];
  /** 0.17.1: the country's development moves the target: share × (1 + Σ weight × (metric − center)) */
  drivers?: Record<string, number>;
}
export interface FactionRule {
  by: 'religion' | 'culture' | 'law';
  law?: string;
  kinds?: FactionKindDef[];
  min?: number;
  prefix?: string;
  stateIdeals?: Record<string, number>;
  otherIdeals?: Record<string, number>;
}
export type FactionsContent = Partial<Record<string, FactionRule>> & {
  maxPerGroup: number;
  maxShift: number;
  birth: number;
  deathBelow: number;
  deathYears: number;
  hegemonWeight: number;
  lostHegemonyGrudge: number;
  /** 0.17.1: each metric's center (0..1) for the kinds' drivers */
  centers?: Record<string, number>;
  /** 0.17.1: a subgroup's grudge (0..100) shrinks its target by up to this fraction */
  grudgeDrag?: number;
};

function regionOfProvince(p: MapProvinceData, regions: RegionDef[]): string {
  const [lon, lat] = p.lonlat ?? [NaN, NaN];
  for (const r of regions)
    for (const rule of r.rules) {
      if (!p.country || !rule.countries.includes(p.country)) continue;
      if (rule.latMin !== undefined && !(lat >= rule.latMin)) continue;
      if (rule.latMax !== undefined && !(lat <= rule.latMax)) continue;
      if (rule.lonMin !== undefined && !(lon >= rule.lonMin)) continue;
      if (rule.lonMax !== undefined && !(lon <= rule.lonMax)) continue;
      return r.id;
    }
  return 'other';
}

function parseList<S extends z.ZodTypeAny>(schema: S, data: unknown, where: string): z.output<S>[] {
  if (data === undefined) return [];
  const arr = Array.isArray(data) ? data : [data];
  return arr.map((item, i) => {
    const r = schema.safeParse(item);
    if (!r.success) {
      const id = (item as { id?: string })?.id ?? `#${i}`;
      throw new Error(`Invalid content in ${where} (${id}): ${r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`);
    }
    return r.data as z.output<S>;
  });
}

let cached: ContentBundle | undefined;

export function loadContent(): ContentBundle {
  if (cached) return cached;
  void z;
  const states: StateDef[] = [];
  for (const [f, data] of Object.entries(gen.statesFiles)) states.push(...parseList(StateDefSchema, data, `states/${f}`));
  const characters: CharacterDef[] = [];
  const waiting: WaitingCharacterDef[] = [];
  for (const [f, data] of Object.entries(gen.charactersFiles)) {
    if (f.startsWith('waiting')) waiting.push(...parseList(WaitingCharacterDefSchema, data, `characters/${f}`));
    else characters.push(...parseList(CharacterDefSchema, data, `characters/${f}`));
  }
  const ambitions: AmbitionDef[] = [];
  for (const [f, data] of Object.entries(gen.ambitionsFiles)) ambitions.push(...parseList(AmbitionDefSchema, data, `ambitions/${f}`));
  const events: ScriptedEventDef[] = [];
  for (const [f, data] of Object.entries(gen.eventsFiles)) events.push(...parseList(ScriptedEventSchema, data, `events/${f}`));
  states.sort((a, b) => (a.id < b.id ? -1 : 1));
  characters.sort((a, b) => (a.id < b.id ? -1 : 1));
  waiting.sort((a, b) => (a.id < b.id ? -1 : 1));
  ambitions.sort((a, b) => (a.id < b.id ? -1 : 1));
  events.sort((a, b) => (a.id < b.id ? -1 : 1));
  cached = {
    states,
    characters,
    waiting,
    ambitions,
    events,
    nations: parseList(NationDefSchema, gen.nationsData, 'nations.json'),
    cultures: parseList(CultureDefSchema, gen.culturesData, 'cultures.json'),
    religions: parseList(ReligionDefSchema, gen.religionsData, 'religions.json'),
    colonies: parseList(ColonyDefSchema, gen.coloniesData, 'colonies.json'),
    techs: parseList(TechDefSchema, gen.techsData, 'techs.json'),
    treaties: parseList(TreatyDefSchema, gen.treatiesData, 'treaties.json'),
    traits: parseList(TraitDefSchema, gen.traitsData, 'traits.json'),
    provinces: ((gen.provincesData as MapProvinceData[] | undefined) ?? []).slice(),
    adjacency: (gen.adjacencyData as Record<string, string[]>) ?? {},
    aliases: (gen.aliasesData as Record<string, string>) ?? {},
    mapMeta: (gen.mapMetaData as Record<string, unknown>) ?? {},
    seaZones: (gen.seaZonesData as ContentBundle['seaZones']) ?? {},
    balance: (gen.balanceData as Record<string, unknown>) ?? {},
    externalPowers: (gen.externalPowersData as ExternalPowerDef[]) ?? [],
    fronts: (gen.frontsData as Record<string, string>) ?? {},
    straits: (gen.straitsData as StraitDef[] | undefined) ?? [],
    coastal: (gen.coastalData as string[] | undefined) ?? [],
    generators: (gen.generatorsData as GeneratorTemplate[]) ?? [],
    regions: (gen.regionsData as RegionDef[] | undefined) ?? [],
    subregions: ((gen.provinceRegionsData as { regions?: SubregionDef[] } | undefined)?.regions ?? []).slice(),
    resources: (gen.resourcesData as { tags: Record<string, string[]> } | undefined) ?? { tags: {} },
    politics: (gen.politicsData as PoliticsContent | undefined) ?? { parties: {}, groups: {}, laws: {} },
    laws: (gen.lawsData as LawsContent | undefined) ?? { pillars: {}, order: {}, laws: {} },
    court: (gen.courtData as CourtContent | undefined) ?? { succession: {}, families: {}, agenda: [], scandals: [] },
    press: (gen.pressData as PressContent | undefined) ?? { names: {}, mottos: {}, voices: {}, ads: [] },
    lives: (gen.livesData as LivesContent | undefined) ?? { jobs: {}, femaleNames: {}, events: {}, petitions: {}, letters: {} },
    flags: { keys: gen.flagKeys, variants: {}, names: {}, ...((gen.flagsData as Partial<FlagsContent> | undefined) ?? {}) },
  };
  // spec 0.14.0 geo-1: the region and the continent of every province (regions.json rules stay for content that has them)
  const placed = (gen.provinceRegionsData as { provinces?: Record<string, [string, string, string?]> } | undefined)?.provinces ?? {};
  for (const p of cached.provinces) {
    const at = placed[p.id];
    if (at) {
      p.subregion ??= at[0];
      p.region ??= at[1];
      if (at[2]) p.native ??= at[2];
    }
    if (!p.region) p.region = regionOfProvince(p, cached.regions);
  }
  return cached!;
}

export function resetContentCache(): void {
  cached = undefined;
}
