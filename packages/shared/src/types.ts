// Core game types shared by engine, llm, server and web.
// Mirrors docs/01-architecture.md § 4. Deviations are recorded in docs/DECISIONS.md.

export type StateId = string; // 3 uppercase letters, e.g. "PRU"
export type ProvinceId = string; // "PROV_" + ASCII slug, e.g. "PROV_LEMBERG"
export type CharacterId = string; // "CHAR_" + slug
export type MovementId = string; // "<STATE>.<slug>", e.g. "OTT.reactionary_ulema"
export type CultureId = string;
export type ReligionId = string;
export type NationId = string;
export type WarId = string;
export type AmbitionId = string;
export type ColonyId = string;
export type SeaZoneId = string;
export type TraitId = string;
export type ReformId =
  | 'suffrage'
  | 'press_freedom'
  | 'association'
  | 'serfdom_abolition'
  | 'religious_tolerance'
  | 'public_education'
  | 'labor_laws'
  | 'regional_autonomy'
  | 'constitution'
  /** −1 isolation (spec 0.17.0), 0 neutrality, 1 balance, 2 intervention, 3 expansion (docs/03 § 3.7.1) */
  | 'foreign_policy'
  /** the army (spec 0.17.0): 0 feudal levies, 1 professional, 2 mass conscription, 3 national militia */
  | 'conscription'
  /** spec 0.9.0 pop-6: 0 closed, 1 selective (same faith), 2 open */
  | 'immigration'
  /** spec 0.9.0 pop-6: 0 restricted, 1 free */
  | 'emigration';
export const REFORM_IDS: ReformId[] = [
  'suffrage',
  'press_freedom',
  'association',
  'serfdom_abolition',
  'religious_tolerance',
  'public_education',
  'labor_laws',
  'regional_autonomy',
  'constitution',
  'foreign_policy',
  'conscription',
  'immigration',
  'emigration',
];
/** spec 0.17.0 Parte J: the law groups added to the older reforms (options and effects in content/laws.json) */
export type NewLawId =
  | 'citizenship'
  | 'bureaucracy'
  | 'policing'
  | 'justice'
  | 'colonies'
  | 'economic_system'
  | 'taxation'
  | 'banking'
  | 'slavery'
  | 'welfare'
  | 'public_health'
  | 'women_rights';
export const NEW_LAW_IDS: NewLawId[] = ['citizenship', 'bureaucracy', 'policing', 'justice', 'colonies', 'economic_system', 'taxation', 'banking', 'slavery', 'welfare', 'public_health', 'women_rights'];
/** Laws parties fight over (docs/03 § 3.7.1): the reforms, the tariff (0 free trade, 1 moderate, 2 protection,
 *  3 closed ports) and the law groups of spec 0.17.0. */
export type LawId = ReformId | 'tariff' | NewLawId;
export const LAW_IDS: LawId[] = [...REFORM_IDS, 'tariff', ...NEW_LAW_IDS];

/** Interest group types (docs/03 § 3.7.2): what the engine reasons with; the identity (name, ideals) is local. */
export type GroupType = 'landed' | 'clergy' | 'military' | 'capital' | 'industry' | 'intelligentsia' | 'peasantry' | 'workers';
export const GROUP_TYPES: GroupType[] = ['landed', 'clergy', 'military', 'capital', 'industry', 'intelligentsia', 'peasantry', 'workers'];

export type Month = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
export interface GameDate {
  year: number;
  month: Month;
}

export type Government =
  | 'absolute_monarchy'
  | 'constitutional_monarchy'
  | 'parliamentary_monarchy'
  | 'republic'
  | 'dictatorship'
  | 'theocracy'
  | 'confederation';
export const GOVERNMENTS: Government[] = [
  'absolute_monarchy',
  'constitutional_monarchy',
  'parliamentary_monarchy',
  'republic',
  'dictatorship',
  'theocracy',
  'confederation',
];

export type Ideology =
  | 'reactionary'
  | 'conservative'
  | 'liberal'
  | 'radical'
  | 'socialist'
  | 'nationalist'
  | 'clerical';
export const IDEOLOGIES: Ideology[] = [
  'reactionary',
  'conservative',
  'liberal',
  'radical',
  'socialist',
  'nationalist',
  'clerical',
];

export type Tier = 'great_power' | 'secondary' | 'minor' | 'insurgent';
export const TIERS: Tier[] = ['great_power', 'secondary', 'minor', 'insurgent'];
/** spec 0.10.0 rnk-1: the ten ranking categories */
export type RankCategory = 'gdp' | 'wealth' | 'industry' | 'population' | 'army' | 'navy' | 'influence' | 'stability' | 'liberty' | 'education';
export const RANK_CATEGORIES: RankCategory[] = ['gdp', 'wealth', 'industry', 'population', 'army', 'navy', 'influence', 'stability', 'liberty', 'education'];

export type Terrain = 'plains' | 'hills' | 'mountains' | 'forest' | 'marsh' | 'desert' | 'coast';

export type TreatyType =
  | 'alliance'
  | 'defensive_pact'
  | 'guarantee'
  | 'non_aggression'
  | 'truce'
  | 'vassalage'
  | 'sphere'
  | 'customs_union'
  | 'personal_union'
  | 'military_access'
  | 'confederation'
  | 'neutrality_guarantee'
  /** spec 0.10.0 gue-4: a peace that limits the loser (members[0] the limited state, the rest its guarantors) */
  | 'limitation'
  /** spec 0.10.0 col-1: an unequal treaty (members[0] the power that imposed it, members[1] the state that suffers it) */
  | 'unequal'
  /** spec 0.14.0 imi-8: members[0] the destination, members[1] the country of origin; `immigration` holds the region */
  | 'immigration';
export const TREATY_TYPES: TreatyType[] = [
  'alliance',
  'defensive_pact',
  'guarantee',
  'non_aggression',
  'truce',
  'vassalage',
  'sphere',
  'customs_union',
  'personal_union',
  'military_access',
  'confederation',
  'neutrality_guarantee',
  'limitation',
  'unequal',
];

export type MovementKind =
  | 'liberal'
  | 'nationalist'
  | 'socialist'
  | 'reactionary'
  | 'clerical'
  | 'separatist'
  | 'pan_national';
export const MOVEMENT_KINDS: MovementKind[] = [
  'liberal',
  'nationalist',
  'socialist',
  'reactionary',
  'clerical',
  'separatist',
  'pan_national',
];
export type MovementGoal =
  | 'reform'
  | 'independence'
  | 'unification'
  | 'restoration'
  | 'republic'
  | 'autonomy';
export const MOVEMENT_GOALS: MovementGoal[] = [
  'reform',
  'independence',
  'unification',
  'restoration',
  'republic',
  'autonomy',
];

export type CharacterRole =
  | 'ruler'
  | 'heir'
  | 'minister'
  | 'general'
  | 'admiral'
  | 'diplomat'
  | 'agitator'
  | 'cleric'
  | 'industrialist'
  | 'pretender'
  | 'head_of_government'
  | 'foreign_minister'
  | 'minister_war'
  | 'minister_interior'
  | 'minister_foreign'
  | 'minister_navy'
  | 'minister_finance'
  /** spec 0.16.0 fam-1: a member of a reigning family (consort, child, sibling) */
  | 'royal'
  | 'none';
export const CHARACTER_ROLES: CharacterRole[] = [
  'ruler',
  'heir',
  'minister',
  'general',
  'admiral',
  'diplomat',
  'agitator',
  'cleric',
  'industrialist',
  'pretender',
  'head_of_government',
  'foreign_minister',
  'minister_war',
  'minister_interior',
  'minister_foreign',
  'minister_navy',
  'minister_finance',
  'royal',
  'none',
];

export type Theme =
  | 'religion'
  | 'unification'
  | 'industrialization'
  | 'reform'
  | 'expansion'
  | 'independence'
  | 'colonial'
  | 'dynastic'
  | 'naval'
  | 'hegemony'
  | 'neutrality';
export const THEMES: Theme[] = [
  'religion',
  'unification',
  'industrialization',
  'reform',
  'expansion',
  'independence',
  'colonial',
  'dynastic',
  'naval',
  'hegemony',
  'neutrality',
];

export type EraId = 'railway' | 'rifle' | 'breech' | 'second_industrial' | 'modern';
export const ERAS: { id: EraId; year: number; name: string }[] = [
  { id: 'railway', year: 1840, name: 'Ferrovia e telégrafo' },
  { id: 'rifle', year: 1850, name: 'Rifles e vapor' },
  { id: 'breech', year: 1865, name: 'Retrocarga e aço' },
  { id: 'second_industrial', year: 1880, name: 'Segunda revolução industrial' },
  { id: 'modern', year: 1895, name: 'Era moderna' },
];

export type TechArea = 'industry' | 'military' | 'naval' | 'admin';
export const TECH_AREAS: TechArea[] = ['industry', 'military', 'naval', 'admin'];

export type ColonyRegion =
  | 'india'
  | 'east_indies'
  | 'caribbean'
  | 'africa_west'
  | 'africa_south'
  | 'africa_north'
  | 'levant_ports'
  | 'pacific'
  | 'americas_other';

export type ImageKey =
  | 'court'
  | 'battle'
  | 'port'
  | 'parliament'
  | 'church'
  | 'factory'
  | 'street'
  | 'palace'
  | 'ship'
  | 'countryside';

// ---------------------------------------------------------------------------
// DSL (docs/04-director.md § 7). JSON s-expressions.
// ---------------------------------------------------------------------------
export type DslValue = number | string | ['get', string];
export type ConditionExpr = [string, ...unknown[]];
export type EffectExpr = [string, ...unknown[]];

// ---------------------------------------------------------------------------
// Settings (docs/06 § 4)
// ---------------------------------------------------------------------------
export type DirectorPace = 'monthly' | 'quarterly' | 'yearly';
export type ModelChoice = 'claude-opus-5-5' | 'claude-sonnet-5-5' | 'claude-haiku-4-5' | 'off';
export interface Settings {
  resistance: number; // 0..100
  historicalFidelity: number; // 0..100
  volatility: number; // 0..100
  directorPace: DirectorPace;
  /** model per LLM function; advisor (Conselheiro) falls back to the director's when unset */
  models: { director: ModelChoice; audience: ModelChoice; chronicle: ModelChoice; routine: ModelChoice; advisor?: ModelChoice };
  economyDetail: 'simple' | 'full';
  /** spec 0.16.0 cen-1: illustrated scenes at the great moments (default on) */
  scenes?: boolean;
  autoWar: boolean;
  /** the automatic allocation may send the player's troops on landings overseas (fronts with no land border) */
  overseasExpeditions?: boolean;
  /** internal politics on autopilot: cabinets form by themselves after elections and falls (docs/03 § 3.6) */
  autoPolitics?: boolean;
  showAiAmbitions: boolean;
  showAiCost: boolean;
  /** player may annex a defeated state whole (capital and most land occupied, war score ≥ 90); off by default */
  totalAnnexation?: boolean;
  /** spec 0.5.0 eco-1: pay the debt down by itself when the treasury passes 12 months of income (off by default; the AI always does) */
  autoRepay?: boolean;
  /** spec 0.7.0 aut-2: the government balances the budget, taxes and the tariff by itself */
  autoEconomy?: boolean;
  /** spec 0.8.0 gab-6: the council of ministers meets every 3 or 6 months */
  councilEvery?: 3 | 6;
  /** spec 0.8.0 gab-11: the cabinet may take the state into debt (off: never below the reserve, never a loan) */
  cabinetMayBorrow?: boolean;
  /** spec 0.20.0 bal-6: the review every 12 months (January) or 6 (January and July); and whether it opens by itself */
  reviewEvery?: 6 | 12;
  reviewOpen?: boolean;
}

// ---------------------------------------------------------------------------
// Map / provinces (docs/02-map.md § 3)
// ---------------------------------------------------------------------------
/** spec 0.9.0 pop-8: one year of a state's demography */
export interface DemographyYear {
  year: number;
  /** thousands */
  pop: number;
  births: number;
  deaths: number;
  emig: number;
  immig: number;
  /** moved between its own provinces (rural exodus) */
  internal: number;
  /** population-weighted average poverty */
  poverty: number;
  /** main destinations and origins: [state, thousands] */
  dest: [StateId, number][];
  orig: [StateId, number][];
  /** of the deaths, those from shocks (epidemics, famines) */
  shock?: number;
}

export interface Province {
  id: ProvinceId;
  name: string;
  modernName: string;
  owner: StateId;
  controller: StateId;
  cores: StateId[];
  culture: CultureId;
  cultures: Record<CultureId, number>;
  religion: ReligionId;
  religions: Record<ReligionId, number>;
  population: number; // thousands
  development: number; // 1..20
  industry: number; // 0..10
  infrastructure: number; // 0..5
  literacy: number; // 0..1
  unrest: number; // 0..100
  terrain: Terrain;
  capitalOf?: StateId;
  port: boolean;
  fortLevel: 0 | 1 | 2 | 3;
  /** universities built (docs/11 § 8.1: research points) */
  university?: number;
  /** spec 0.8.0 paz-1: barracks levels (0..2), the state's arsenal, a naval base, a Guarda Civil post */
  barracks?: number;
  arsenal?: boolean;
  navalBase?: boolean;
  police?: boolean;
  /** spec 0.10.1 rec-3: mine levels opened by the state (0..3), each one more extraction */
  mines?: number;
  /** spec 0.9.0 pop-2: poverty 0..100, drifting toward a target with visible parts */
  poverty?: number;
  /** spec 0.9.0 pop-4: share of the province's people who came from abroad, by culture (only these assimilate) */
  immigrant?: Record<CultureId, number>;
  /** spec 0.15.0 pur-3: contract workers in the province (thousands), by the state they came from */
  contract?: { n: number; from: Record<StateId, number> };
  /** spec 0.9.0 pop-7: a time-boxed pull on immigrants (gold rush): multiplier, until the end of that year */
  attract?: { mult: number; until: number };
  seaZone?: SeaZoneId;
  area: number;
  centroid: [number, number];
  /** month counter for sieges/occupation; engine bookkeeping */
  occupiedSince?: number;
  /** turn the province was colonized: the colonizer gets the core after coreYears (docs/11 § 9.2) */
  colonizedAt?: number;
  /** spec 0.10.0 gue-3: the highest industry, infrastructure and development it has had (rebuilding up to it is cheaper) */
  peak?: { industry: number; infrastructure: number; development: number };
  /** gue-1: the devastation under way (the war, who devastates, months so far, development lost in this war) */
  devastation?: { war: WarId; by: StateId; months: number; dev: number; since: number };
  /** gue-1: the last turn it was devastated (mortality for a year; the screen) */
  devastatedAt?: number;
}

// ---------------------------------------------------------------------------
// State (nation)
// ---------------------------------------------------------------------------
export interface Army {
  size: number; // thousands of soldiers
  quality: number; // 0..100
  generals: CharacterId[];
  doctrine: 'linear' | 'rifled' | 'breech' | 'modern';
  mobilized: boolean;
  mobilizedMonths: number;
}
export interface Navy {
  ships: number;
  quality: number;
  steam: boolean;
}
export interface TechState {
  industry: number;
  military: number;
  naval: number;
  admin: number;
}
export interface BudgetPriorities {
  army: 0 | 1 | 2;
  navy: 0 | 1 | 2;
  education: 0 | 1 | 2;
  infrastructure: 0 | 1 | 2;
  industry: 0 | 1 | 2;
}
export type InvestmentKind = 'railway' | 'industry' | 'schools' | 'fortress' | 'port' | 'university' | 'barracks' | 'arsenal' | 'naval_base' | 'police' | 'mine';
/** spec 0.8.0 paz-1: the peacetime works (barracks, arsenal, naval base, Guarda Civil) */
export const PEACE_WORKS: InvestmentKind[] = ['barracks', 'arsenal', 'naval_base', 'police'];
export interface Investment {
  id: string;
  kind: InvestmentKind;
  province: ProvinceId;
  monthsLeft: number;
  cost: number;
  /** the investment offer this work came from (docs/03 § 2.6) */
  offer?: string;
  /** spec 0.5.0 eco-5: construction time when it started (default: balance investMonths[kind]) */
  months?: number;
  /** spec 0.5.0 eco-12: started by the government on its own (simple mode) */
  auto?: boolean;
  /** spec 0.10.0 pib-8: built by the private fund, not by the state */
  private?: boolean;
  /** spec 0.20.0 bal-1: the decision that started it */
  decision?: number;
}

// ---------------------------------------------------------------------------
// Cabinet and council (spec 0.8.0 § 4)
// ---------------------------------------------------------------------------
/** spec 0.10.0 min-1: a fifth ministry, Foreign; `interior` is shown as Interior */
export type Ministry = 'war' | 'interior' | 'navy' | 'finance' | 'foreign';
export const MINISTRIES: Ministry[] = ['war', 'interior', 'navy', 'finance', 'foreign'];
export type PortfolioId =
  | 'war.fronts'
  | 'war.army'
  | 'war.works'
  | 'navy.war'
  | 'navy.fleet'
  | 'navy.works'
  | 'interior.order'
  | 'interior.deals'
  | 'interior.elections'
  | 'interior.schools'
  | 'finance.budget'
  | 'finance.works'
  | 'finance.tariff'
  | 'foreign.relations'
  | 'foreign.rivals'
  | 'foreign.crises'
  | 'interior.press'
  | 'finance.trade'
  | 'finance.industry'
  | 'navy.coaling'
  /** spec 0.10.0 gue-6 and col-3..col-5 */
  | 'war.devastation'
  | 'foreign.limitations'
  | 'navy.colonies'
  | 'foreign.congress'
  | 'interior.groups';
export const PORTFOLIO_IDS: PortfolioId[] = ['war.fronts', 'war.army', 'war.works', 'navy.war', 'navy.fleet', 'navy.works', 'interior.order', 'interior.deals', 'interior.elections', 'interior.schools', 'finance.budget', 'finance.works', 'finance.tariff', 'foreign.relations', 'foreign.rivals', 'foreign.crises', 'foreign.congress', 'interior.press', 'finance.trade', 'finance.industry', 'navy.coaling', 'war.devastation', 'foreign.limitations', 'navy.colonies', 'interior.groups'];
/** auto: the minister decides and acts; ask: he proposes and the ruler approves; advise: he recommends, the ruler picks */
export type Autonomy = 'auto' | 'ask' | 'advise';
export type DirectiveKind = 'defeat' | 'pacify' | 'contain' | 'balance_budget' | 'no_tax_rise' | 'expand_fleet' | 'industrialize' | 'reform' | 'free_trade' | 'protect_industry' | 'avoid_war' | 'never_yield' | 'open_markets';
export interface Directive {
  id: string;
  kind: DirectiveKind;
  /** a state (defeat), a region (pacify), a movement (contain), a law (reform) */
  target?: string;
  /** reform: the level wanted */
  level?: number;
  since: number;
}
/** One thing a minister may do at the council: an ordinary action with its cost and the engine's value of it. */
export interface CouncilOption {
  /** `${portfolio}:${kind}` — stable across games, so the LLM (and its fixtures) can name it */
  id: string;
  portfolio: PortfolioId;
  label: string;
  action: PlayerAction;
  /** more actions done with it (a bundle of civil works) */
  more?: PlayerAction[];
  /** money spent now (works, manoeuvres) */
  cost: number;
  /** monthly change of the balance it brings (budget and tax steps; negative = spends) */
  monthly?: number;
  /** spec 0.11.0: it opens a bill (and needs a free slot: at most 2 in debate) */
  bill?: boolean;
  /** the engine's value of it, 0..100, before conviction and directives */
  value: number;
  effects: string[];
}
/** spec 0.10.2 gab-14: 'deferred' — what the reserve cut, shown with "Aprovar mesmo assim" */
export type MinutesMode = 'done' | 'ask' | 'advise' | 'dispute' | 'deferred';
export interface MinutesItem {
  id: string;
  portfolio: PortfolioId;
  ministry: Ministry;
  minister: CharacterId;
  mode: MinutesMode;
  options: CouncilOption[];
  /** the option the minister picked or recommends */
  pick?: string;
  /** dispute: the minister who refuses it (Finance) */
  against?: CharacterId;
  text?: string;
  /** the ruler's decision: 'approve' | 'veto' | an option id | 'none' | 'minister' | 'opponent' */
  decided?: string;
  result?: string;
  /** the minister picked it against the engine's best (competence) */
  error?: boolean;
}
export interface CouncilMinutes {
  id: string;
  turn: number;
  strategy: string;
  /** the directive the strategy followed, or the ambition */
  followed?: string;
  items: MinutesItem[];
  /** spec 0.10.2 gab-13: the word of each minister with no item, so every minister has a line */
  positions?: { ministry: Ministry; minister: CharacterId; text: string }[];
  /** spec 0.12.0 ses-4: the programs in course, one line each, under their ministry */
  programs?: { ministry: Ministry; text: string }[];
  source: 'llm' | 'rule';
  /** the money at the meeting: the treasury, the reserve the cabinet keeps (reserveMonths of expenses), the monthly
   *  expenses — so a "deferred" line can say why */
  budget?: { treasury: number; reserve: number; months: number; expenses: number };
  /** open: asks the ruler something this month; closed: decided or lapsed */
  status: 'open' | 'closed';
  extraordinary?: boolean;
}
/** The LLM's answer for a council (validated by the engine). */
export interface CouncilLlmAnswer {
  strategy: string;
  decisions: { option: string; priority: number; text?: string }[];
  disputes?: string[];
}
export interface Cabinet {
  ministers: Record<Ministry, CharacterId>;
  portfolios: Record<PortfolioId, Autonomy>;
  /** turn of the next ordinary council */
  nextCouncil: number;
  directives: Directive[];
  /** the options prepared the month before the council, and the LLM's answer once it lands */
  agenda?: { id: string; turn: number; llm?: CouncilLlmAnswer; extraordinary?: boolean };
  /** the latest minutes */
  minutes?: CouncilMinutes;
  /** what each minister did, newest first (the minister's file) */
  record: { turn: number; ministry: Ministry; minister: CharacterId; text: string; error?: boolean }[];
}

/** Elected chamber (docs/03 § 3.6): 100 seats by party id (docs/03 § 3.7.3). */
export interface Parliament {
  seats: Partial<Record<string, number>>;
  /** seats at the previous election (swing) */
  previous?: Partial<Record<string, number>>;
  /** governing parties (ids); the first leads and its family sets the ruling ideology */
  cabinet: string[];
  lastElection: number;
  nextElection: number;
  /** the player must choose who forms the government (an event is open) */
  pending?: boolean;
  /** party backed with official candidates at the next election */
  backed?: string;
  /** last turn the crown dismissed a cabinet */
  lastDismissal?: number;
}

/** An interest group (docs/03 § 3.7.2). Ids are unique in the world: "<STATE>.<type>" or "<STATE>.<type>_<n>". */
export interface InterestGroup {
  id: string;
  type: GroupType;
  /** player-facing name (pt-BR), e.g. "Barões do café do Vale" */
  name: string;
  leader?: CharacterId;
  /** share of the state's power, 0..100 (the groups of a state add up to 100) */
  clout: number;
  /** −100..100 */
  approval: number;
  /** desired level per law, overriding the type's (a transformed identity wants other things) */
  ideals?: Partial<Record<LawId, number>>;
  /** banned: no vote, no place at court, its anger feeds the movements */
  banned?: boolean;
  /** an old identity fading: loses 30% of its share of the type per year */
  declining?: boolean;
  /** repressed until this turn */
  repressedUntil?: number;
  since: number;
  /** spec 0.17.0 ran-1: grudge 0..100 (separate from the mood): it only falls with concessions, or slowly when content */
  grudge?: number;
  /** ran-1: why the grudge rose (newest last, at most 6) */
  grievances?: { turn: number; text: string; value: number }[];
  /** neg-3: the government's credibility with it (0..3) */
  credibility?: number;
  /** ran-2: its retaliation ladder: the step (1..3) as a threat (with its fuse) or an action */
  ladder?: { step: number; phase: 'threat' | 'action'; until: number; since: number; suspendedUntil?: number; concede?: LawId };
  /** spec 0.17.0 sub-1: the subgroups (shares add up to 1), the hegemonic one first when there is one */
  factions?: Faction[];
  /** sub-1: the group's ideals as the subgroups' weighted mean (recomputed in January; the type's ideals fill the rest) */
  factionIdeals?: Partial<Record<LawId, number>>;
  /** sub-2: the last hegemonic subgroup (kept while no subgroup holds more than half) */
  hegemon?: string;
  /** sub-4: the leader's challenger (a subgroup leader within 5 points of influence) */
  challenger?: CharacterId;
  /** sub-4: the leader was named minister (co-opted) */
  coopted?: { character: CharacterId; ministry: string };
}

/** spec 0.17.0 sub-1: a subgroup of an interest group (a religion, a culture, a kind of landholding, of officer…) */
export interface Faction {
  /** "<group id>:<kind>" */
  id: string;
  name: string;
  /** 0..1 of the group's weight */
  share: number;
  base: { kind: 'religion' | 'culture' | 'law'; key: string };
  ideals?: Partial<Record<LawId, number>>;
  approval: number;
  grudge: number;
  /** a real character for the player's groups; the AI's subgroups get a face only when one is needed */
  leader?: CharacterId;
  /** the leader's loyalty to the Crown and temper, 0..100 (sub-4) */
  loyalty: number;
  temper: number;
  /** the last year's change of share, for the arrow (↑↓) */
  trend?: number;
  /** turn since it is under the death line */
  lowSince?: number;
}

/** A political party (docs/03 § 3.7.3). Ids are unique in the world: "<STATE>.<slug>". */
export interface Party {
  id: string;
  name: string;
  /** short name for the chamber (e.g. "Luzias") */
  short: string;
  /** family on the left–right axis; the leading party's family is the ruling ideology */
  ideology: Ideology;
  color: string;
  /** weight of each group type in the party's base, 0..1 */
  base: Partial<Record<GroupType, number>>;
  leader?: CharacterId;
  /** trust in the Crown (the player's state), 0..100 */
  trust: number;
  banned?: boolean;
  founded: number;
  /** consecutive elections under the survival threshold */
  weakElections?: number;
  /** vote share at the last election (0..1) */
  votes?: number;
  /** spec 0.17.0 par-1: what the party stands for, kept (it no longer follows the groups' mood) */
  platform?: PartyPlatform;
  /** par-4: share of the seats in the hard wing (0.1..0.6); it wants one level further on every law */
  hard?: number;
  /** par-4: 0..100; under the split threshold the hard wing may leave */
  cohesion?: number;
  /** par-3: the leader's loyalty to the government (0..100) and temper (0 pragmatic .. 100 dogmatic) */
  loyalty?: number;
  temper?: number;
  /** par-3: consecutive elections with fewer seats */
  defeats?: number;
  /** in the cabinet since this turn (wear after 8 years) */
  govSince?: number;
  /** par-2: what changed in the platform, newest last (at most 8) */
  history?: { turn: number; text: string }[];
  /** the party this one split from, or merged into it */
  splitFrom?: string;
  /** par-6: it broke with the government and sits in no cabinet before this turn */
  outUntil?: number;
  /** gov-4: years in a row leading the cabinet, and the turn it left it */
  fatigue?: number;
  outSince?: number;
  /** gov-3: its demands missed in a row */
  missed?: number;
  /** neg-3: the government's credibility with it (0..3) */
  credibility?: number;
}
/** spec 0.17.0 par-1: a party's platform */
export interface PartyPlatform {
  /** per law: [the level it wants, how much it cares 0..2.5] */
  laws: Partial<Record<LawId, [number, number]>>;
  /** −2 pacifist .. +2 belligerent */
  war: number;
  /** −30..30 toward a few states (at most 4) */
  affinity: Partial<Record<StateId, number>>;
  /** −1..1 */
  colonial: number;
  /** turn of the last yearly review, and how many laws it moved this year */
  reviewed?: number;
}

/** A law change somebody demands or vetoes. */
export interface LawChange {
  law: LawId;
  dir: 1 | -1;
}
/** The government's demand (docs/03 § 3.7.4). */
export interface PoliticalDemand extends LawChange {
  /** party id, or group id when there is no chamber */
  by: string;
  until: number;
}
/** A commitment won in a deal: vote for / lift the veto on a law change, or allow an offensive war. */
export interface PoliticalPledge {
  by: string;
  law: LawId | 'war';
  dir: 1 | -1;
  until: number;
}
/** The Crown's promise in a deal: pass this law change before `until`. */
export interface PoliticalPromise extends LawChange {
  to: string;
  until: number;
}

/** spec 0.11.0 pau-1: a bill in debate, in the chamber (parties vote by seats) or at court (groups vote by clout). */
export type BillSize = 'small' | 'medium' | 'large';
/** what the AI writes for a free bill (spec 0.11.0 pau-8); the engine checks it (pau-9) */
export interface BillDraft {
  title: string;
  summary?: string;
  size: BillSize;
  effects: unknown[];
  stances: { group: string; stance: number; why: string }[];
  clauses?: { id: string; label: string; effects: unknown[]; stanceShift?: { group: string; delta: number }[] }[];
  months?: number;
}
export type BillOrigin = 'player' | 'cabinet' | 'ai' | 'director' | 'advisor' | 'intervention';
export type BillCampaignKind = 'speeches' | 'patronage' | 'crown' | 'movement' | 'group' | 'director';
/** a campaign moves the voters' target lean until the vote: voter id → points (+ toward yes) */
export interface BillCampaign {
  kind: BillCampaignKind;
  /** 'gov', a group id, a movement id or 'director' */
  by: string;
  label: string;
  turn: number;
  fx: Record<string, number>;
}
/** an amendment the player turns on or off until the vote (spec 0.11.0 pau-9) */
export interface BillClause {
  id: string;
  label: string;
  effects: unknown[];
  stanceShift: { group: string; delta: number }[];
  on: boolean;
}
export interface Bill {
  id: string;
  title: string;
  summary?: string;
  /** a law bill moves one law a level, or to the option `to` (spec 0.17.0 leg-6: a jump) */
  law?: LawId;
  dir?: 1 | -1;
  to?: number;
  /** a free bill: effects in the Director's DSL, and each group's stance (−2..2) */
  size?: BillSize;
  effects?: unknown[];
  stances?: { group: string; stance: number; why: string }[];
  clauses?: BillClause[];
  origin: BillOrigin;
  /** the government's bill: it may be extended, and the government's parties (or the circle) are disciplined for it */
  government: boolean;
  opened: number;
  /** the vote is held on this turn */
  ends: number;
  extended?: boolean;
  /** voter id (party or group) → lean −100..100 */
  leans: Record<string, number>;
  campaigns: BillCampaign[];
  /** the count at the end of each month */
  tally: { turn: number; yes: number; no: number; undecided: number }[];
  /** the vote; the ruler then decides (sanction/veto when it passed, accept/impose when it failed) */
  result?: { yes: number; no: number; passed: boolean; turn: number };
  /** spec 0.17.0 par-6: the preferred party's answer to a bill against its platform, and "forçar o voto" */
  answer?: { party: string; choice: 'follow' | 'free' | 'break' };
  forced?: string;
  /** par-5: seats that voted against their own government (by party) */
  rebels?: Record<string, number>;
}

/** Internal politics of a state (docs/03 § 3.7). Laws pass by bills (spec 0.11.0); there is no political capital. */
export interface PoliticsState {
  groups: InterestGroup[];
  parties: Party[];
  demand?: PoliticalDemand;
  /** no new demand before this turn */
  demandAfter?: number;
  pledges: PoliticalPledge[];
  promises: PoliticalPromise[];
  /** the player's preferred party */
  preferred?: string;
  /** spec 0.17.0 gov-3: the leading party's other demands (a budget line, a foreign move), each with its deadline */
  asks?: { by: string; kind: 'budget' | 'foreign'; key?: string; action?: 'alliance' | 'break'; target?: string; until: number }[];
  /** gov-3: a party threatens to leave the cabinet before this turn */
  leaveThreat?: { party: string; until: number };
  /** neg-1: the government's deputies vote yes on the party's next bill, until this turn */
  swaps?: Record<string, number>;
  /** spec 0.17.0 evi-1: whether the cabinet had a majority last month, the turns government bills failed, the last motion */
  majority?: boolean;
  failed?: number[];
  motionAt?: number;
  /** evi-1: a minority cabinet named by the Crown holds until this turn */
  crownUntil?: number;
  /** evi-5: exception laws — automatic repression of every threat until this turn */
  exceptionUntil?: number;
  /** evi-3: a split of the government party was announced (party id → turn) */
  splitWarned?: Record<string, number>;
  /** spec 0.17.0 age-1: agenda items the player removed (ambition, directives, goals) and pinned to the top */
  agendaOff?: string[];
  agendaPins?: string[];
  /** spec 0.17.0 sub-5: the subgroup the Interior favors, by group id (absent: the balance) */
  favor?: Record<string, string>;
  /** temporary approval modifiers: group id → { value, until } */
  mods?: { group: string; value: number; until: number; why: string }[];
  /** clout by type ten years ago (signals for the Director) */
  cloutHistory?: { turn: number; byType: Partial<Record<GroupType, number>> }[];
  /** party slugs used so far (new ids never reuse an old one) */
  serial?: number;
  /** the religion the clergy group stands for (a change is a signal for the Director) */
  religion?: string;
  /** the State's agenda: up to 3 laws the player wants to reach, and the level (docs/03 § 3.7.9) */
  agenda?: { law: LawId; target: number }[];
  /** a group that seized power in a coup sits in the circle of power until `until` (spec 0.5.0 pol-7) */
  coup?: { group: string; until: number };
  /** spec 0.11.0 pau-1: the bills in debate (at most 2), and those voted that wait for the ruler */
  bills?: Bill[];
}

/** Who brings the capital (docs/03 § 2.6). */
export type InvestorOrigin = 'local' | 'national' | 'foreign';

/** A private investor's proposal to the state: works in one or more provinces, part paid by the treasury. */
export interface InvestOffer {
  id: string;
  origin: InvestorOrigin;
  /** player-facing name of the investor (pt-BR) */
  investor: string;
  /** foreign capital: the great power it comes from */
  investorState?: StateId;
  kind: InvestmentKind;
  provinces: ProvinceId[];
  /** player-facing project name (pt-BR) */
  name: string;
  /** total cost of the works */
  total: number;
  /** what the treasury pays on signing */
  share: number;
  /** construction time */
  months: number;
  /** projected extra net revenue per month once finished, at the time of the offer */
  gain: number;
  /** ongoing obligation once the works are finished: interest guarantee (national) or remittance of profits (foreign) */
  obligation?: { kind: 'guarantee' | 'remit'; perMonth: number; months: number };
  created: number;
  /** last turn the offer can be signed */
  expires: number;
  /** spec 0.5.0 eco-6: not works the state builds itself but a concession (mine, bank, telegraph, shipping line);
   *  `kind` is then only nominal */
  concession?: ConcessionKind;
}

/** spec 0.5.0 eco-6: investment offers with their own effect and political price. */
export type ConcessionKind = 'mining' | 'bank' | 'telegraph' | 'shipping';
/** A signed concession: its effect lasts from `from` to `until` (turns). */
export interface InvestConcession {
  id: string;
  kind: ConcessionKind;
  offer: string;
  name: string;
  investor: string;
  investorState?: StateId;
  /** mining: the province of the mines */
  province?: ProvinceId;
  from: number;
  until: number;
}

/** An obligation signed with an offer, paid monthly after the works are finished. */
export interface InvestContract {
  id: string;
  offer: string;
  name: string;
  investor: string;
  investorState?: StateId;
  kind: 'guarantee' | 'remit';
  perMonth: number;
  /** months until the works are finished and payments begin */
  startsIn: number;
  monthsLeft: number;
  provinces: ProvinceId[];
}

export interface StrategyWeights {
  expand: number;
  industrialize: number;
  reform: number;
  align: StateId[];
  contain: StateId[];
  riskTolerance: number;
}

// ---------------------------------------------------------------------------
// Research (docs/11 § 8)
// ---------------------------------------------------------------------------
export type TechBranch = 'production' | 'military' | 'society';
export const TECH_BRANCHES: TechBranch[] = ['production', 'military', 'society'];
export interface ResearchState {
  /** completed technologies, sorted */
  known: string[];
  /** what each branch is researching */
  current: Partial<Record<TechBranch, { id: string; progress: number; cost: number }>>;
  /** the player's choice for the next tech of a branch (absent = automatic) */
  queue?: Partial<Record<TechBranch, string>>;
  /** research points of the last month */
  points: number;
}
export type StateDecision = 'open_country' | 'isolate' | 'modernize_missions' | 'modernize_advisors' | 'modernize_arms' | 'modernize_arsenal';

/** spec 0.10.0 rnk-1: a state's place in the world, category by category */
export interface StateRanks {
  year: number;
  value: Record<string, number>;
  /** 0..100 */
  note: Record<string, number>;
  /** 1 = first; the ten categories, 'power' and 'score' */
  pos: Record<string, number>;
  /** rnk-6: with the commanded dependencies' army, navy, GDP, industry and population */
  power: number;
  /** rnk-6: the state alone, on the same scale (only when it commands dependencies) */
  ownPower?: number;
  /** rnk-6: the hard grades with the dependencies (only when it commands dependencies) */
  blocNote?: Record<string, number>;
  /** rnk-6: the dependencies counted */
  subjects?: string[];
  /** 0..1000 */
  score: number;
  /** last January's places, for the year's change */
  prevPos?: Record<string, number>;
}

export interface State {
  id: StateId;
  /** long, official name; follows the regime (docs/03 § 3.8) */
  name: string;
  /** short name for the map and lists ("Brasil"); absent in old saves until migrated */
  shortName?: string;
  /** a real flag picked by an event or nation (a key of the flags bundle), overriding the regime's variant */
  flagKey?: string;
  /** a composed flag for special cases (Director, Intervention), as a FlagSpec string; wins over everything */
  flagSpec?: string;
  adjective: string;
  color: string;
  tier: Tier;
  capital: ProvinceId;
  primaryCulture: CultureId;
  acceptedCultures: CultureId[];
  stateReligion: ReligionId;
  tolerance: number;
  government: Government;
  ruler: CharacterId;
  heir?: CharacterId;
  headOfGovernment?: CharacterId;
  foreignMinister?: CharacterId;
  treasury: number;
  income: number;
  expenses: number;
  debt: number;
  interestRate: number;
  taxLevel: 'low' | 'medium' | 'high';
  tariffLevel: 'low' | 'medium' | 'high' | 'closed';
  highTaxMonths: number;
  budgetPriorities: BudgetPriorities;
  stability: number; // -100..100
  legitimacy: number; // 0..100
  /** spec 0.10.0 gue-5: the wish for revenge against each state, 0..100 */
  revanchism?: Record<StateId, number>;
  /** gue-4: rearming past a treaty's limits in secret */
  secretRearm?: boolean;
  /** spec 0.10.0 col-3..col-5: the rule of each colonial holding (the provinces of a region outside the home area
   *  whose people are not of an accepted culture), by region; absent = direct rule, normal extraction */
  colonialRule?: Record<string, ColonialRule>;
  /** spec 0.10.0 rnk-1..rnk-3: the ranks kept in January (values, grades, places, Power and Score) */
  ranks?: StateRanks;
  /** rnk-3: one line a year (Power place, Score and its place; the grades for the top of the Power ranking; 0.19.7 the
   *  place in each of the ten categories, in RANK_CATS order) */
  rankHistory?: { year: number; power: number; score: number; scorePos: number; notes?: number[]; pos?: number[] }[];
  prestige: number;
  infamy: number; // 0..100
  warExhaustion: number; // 0..100
  army: Army;
  navy: Navy;
  tech: TechState;
  /** technologies (docs/11 § 8); `tech` keeps the derived level per area */
  research?: ResearchState;
  /** the level of every law but the tariff (spec 0.17.0: the new law groups too; absent = the content's starting level) */
  reforms: Record<ReformId, number> & Partial<Record<NewLawId, number>>;
  rulingIdeology: Ideology;
  movements: MovementId[];
  colonies: ColonyId[];
  overlord?: StateId;
  vassals: StateId[];
  sphereOf?: StateId;
  flags: Record<string, true | number | string>;
  aiAmbition?: AmbitionId;
  investments: Investment[];
  /** elected chamber of a constitutional or parliamentary state (docs/03 § 3.6) */
  parliament?: Parliament;
  /** interest groups, parties and the agenda (docs/03 § 3.7) */
  politics?: PoliticsState;
  /** open investment offers (player only; the AI decides on the spot) */
  offers?: InvestOffer[];
  /** signed obligations from accepted offers */
  contracts?: InvestContract[];
  /** smoothed monthly net (income − expenses): what investors project */
  netTrend?: number;
  /** spec 0.5.0 eco-6: signed concessions (mines, national bank, telegraph, shipping company) */
  concessions?: InvestConcession[];
  /** strategy weights from the AI ambition */
  strategy?: StrategyWeights;
  /** spec 0.10.0 riv-1: declared rivals (up to 3 by tier), with the turn each was declared */
  rivals?: StateId[];
  /** spec 0.10.0 pib-3..pib-8: the economy of the GDP — the inputs industry found last month (0..1), the yearly record,
   *  the private fund and what it built this year */
  economy?: { inputs?: number; fiscal?: number; perHead?: number; tariffFiscal?: number; trade?: { exports: number; imports: number; scarce?: string[]; opium?: number; opiumIn?: number }; gdp?: number; history?: { year: number; gdp: number; perHead: number }[]; fund?: number; built?: string[]; incentive?: boolean };
  /** spec 0.10.0 opi-1: public opinion, −100 (pacifist) .. +100 (belligerent), and what moved it in the last year */
  opinion?: number;
  opinionLog?: { turn: number; text: string; value: number }[];
  /** opi-5: a press campaign toward war (+1) or peace (−1) until a turn; censorship on */
  pressCampaign?: { dir: 1 | -1; until: number };
  censorship?: boolean;
  rivalsSince?: Record<StateId, number>;
  /** spec 0.8.0 § 4: the cabinet (the player and the great powers) */
  cabinet?: Cabinet;
  /** spec 0.9.0 pop-6: the poor relief programme (monthly cost by population) */
  poorRelief?: boolean;
  /** spec 0.9.0 pop-8: the yearly record, newest last, at most 80 years */
  demography?: DemographyYear[];
  /** spec 0.9.0 pop-7: deaths from shocks since January, counted in the next yearly record */
  shockDeaths?: number;
  /** months since the state lost a hard peace (revanchism) */
  defaulted?: boolean;
  /** bookkeeping: last month the state took a diplomatic action */
  lastDiploTurn?: number;
  /** nation id this state represents if formed */
  formedNation?: NationId;
  /** dead states remain in record with this flag so history references resolve */
  dead?: boolean;
  /** last computed income breakdown for UI tooltips */
  incomeBreakdown?: Record<string, number>;
  expenseBreakdown?: Record<string, number>;
  /** derived stability delta breakdown */
  stabilityBreakdown?: Record<string, number>;
  /** spec 0.18.0: the orders in force for troops and ships (player; the AI recomputes them monthly) */
  warOrders?: WarOrders;
  /** spec 0.19.3 gen-3: the general the player put at the head of its men in a theater (`war/theater` → character);
   *  the theaters left out get one from the War minister */
  theaterGenerals?: Record<string, string>;
  /** spec 0.18.0 pla-1: the player's quarterly war plan */
  warPlan?: WarPlan;
  // ---- docs/11 §§ 5 and 7: interests, spheres, dependencies
  /** declared regions of interest (beyond its own and land-adjacent regions) */
  interests?: string[];
  /** declarations still maturing: active from `turn` */
  pendingInterests?: { region: string; turn: number }[];
  /** influence of each great power over this state, 0..100 */
  influence?: Record<StateId, number>;
  /** great power: how much its protection is believed, 0..100 (default 60) */
  credibility?: number;
  /** subject of an overlord: how autonomous it is */
  autonomy?: AutonomyLevel;
  /** subject: contentment with the overlord, 0..100 */
  satisfaction?: number;
  /** spec 0.12.0 dsl-3: the overlord's troops stationed here (thousands) */
  garrison?: { by: StateId; size: number };
  /** spec 0.13.0 imi-1/imi-2: whom the state prefers among immigrants, and its focus provinces */
  /** spec 0.13.0/0.14.0 imi-6/imi-7: the preferred countries of origin (`from`, with prefer 'list') and the focus
   *  regions (a 0.13.0 save may hold province ids: read as their regions) */
  immigrationPolicy?: { prefer?: ImmigrationPrefer; from?: StateId[]; focus: string[]; changed?: number; /** spec 0.15.0 pur-2: the purpose of each focus region (default settle) */ purpose?: Record<string, ImmigrationPurpose> };
  /** spec 0.15.0 pur-4: the technicians who came by a Técnicos focus or treaty (thousands) */
  technicians?: number;
  /** spec 0.15.0 pur-3: what its contract workers abroad send home each month (income) */
  remittances?: number;
  /** spec 0.12.0 prg-1: the government's programs in course (the Session) */
  programs?: Program[];
  /** spec 0.12.0 ord-3: actions ordered this month */
  ordersMonth?: { turn: number; n: number };
  /** subject: tribute share agreed in a negotiated dominion (spec 0.6.0 blk-10); else the rung's usual one */
  tribute?: number;
  /** infamy counted by strategic region (decays like the global one) */
  infamyByRegion?: Record<string, number>;
  /** spec 0.16.0 est-1..esc-1: the court — public esteem, its fading parts, the public agenda and the scandals */
  court?: CourtState;
  /** spec 0.16.0 jor-1..jor-5: the newspapers, the yearly editions (the player's) and the year's press effects */
  press?: PressState;
}

/** spec 0.16.0 jor-1: a newspaper and its line */
export type PressLine = 'gov' | 'opp' | 'radical';
export interface PressPaper {
  id: string;
  line: PressLine;
  /** pt-BR name and motto */
  name: string;
  motto: string;
  /** the party, group or movement it speaks for */
  by: string;
  kind: 'party' | 'group' | 'movement';
  family?: Ideology;
  founded: number;
}
export type PressFactKind = 'war' | 'peace' | 'territory' | 'law' | 'poverty' | 'shock' | 'migration' | 'court' | 'scandal' | 'revolt' | 'regime' | 'treaty' | 'petition' | 'world' | 'prices';
/** jor-3: a fact of the year, chosen by the engine */
export interface PressFact {
  id: string;
  kind: PressFactKind;
  /** pt-BR, what happened (the engine's words; the chronicler rewrites them) */
  text: string;
  /** magnitude 0..1 */
  m: number;
  /** the number behind it ("pobreza 35 → 41") */
  num?: string;
  ref?: { kind: 'province' | 'state' | 'war' | 'character' | 'region'; id: string };
  /** an act of the government; good (+1) or bad (−1) news for it */
  gov?: boolean;
  good?: number;
  law?: LawId;
  dir?: 1 | -1;
  groups?: GroupType[];
  /** a war fact: our war */
  war?: boolean;
  /** news about the ruler and the family: + good, − bad */
  crown?: number;
  foreign?: boolean;
}
/** jor-4: one effect of an edition, as the screen shows it */
export interface PressImpact {
  kind: 'opinion' | 'lean' | 'vote' | 'esteem' | 'seizure';
  text: string;
  note?: string;
  value: number;
}
export interface PressPaperEdition {
  paper: string;
  reach: number;
  /** printed copies (display only) */
  copies: number;
  why: string;
  seized?: boolean;
  /** stance on each fact, −1..1 (favourable to the government > 0) */
  stances: Record<string, number>;
  impact: PressImpact[];
  voices: { group: string; who: string; approval: number }[];
  ads: string[];
}
/** what the chronicler wrote (or the fallback), per paper */
export interface PressText {
  papers: Record<string, { head: string; deck: string; sections: { name: string; items: { h: string; body: string; fact?: string }[] }[]; voices: { who: string; q: string }[]; ads: { title: string; body: string }[] }>;
  fallback?: boolean;
}
export interface PressEdition {
  year: number;
  turn: number;
  facts: PressFact[];
  papers: PressPaperEdition[];
  prices: { good: string; change: number; series: number[] }[];
  text?: PressText;
}
export interface PressState {
  papers: PressPaper[];
  /** the player's editions, newest last */
  editions?: PressEdition[];
  /** jor-4: a group type leaning toward a party, for a year */
  leanMods?: { party: string; type: GroupType; value: number; until: number }[];
  /** jor-4: the part "Imprensa" in the vote on a law, for a year */
  voteMods?: { law: LawId; dir: 1 | -1; party: string; value: number; until: number; paper: string }[];
}

/** spec 0.16.0 est-1: a part of the public esteem that fades (agenda, scandal, press, events) */
export interface EsteemMod {
  key: string;
  /** pt-BR, what the screen shows ("Viagem às províncias do Norte") */
  text: string;
  value: number;
  /** the turn it was set; it fades linearly to 0 at `until` */
  turn: number;
  until: number;
}
/** spec 0.16.0 esc-1: a scandal and how it was handled */
export interface Scandal {
  id: string;
  theme: string;
  who: CharacterId;
  turn: number;
  choice?: 'hush' | 'deny' | 'admit';
  /** hushed or denied: the yearly chance it comes out, until a turn */
  risk?: number;
  until?: number;
  leaked?: number;
}
export interface CourtState {
  /** 0..100: how the people see the ruler (not the right to rule: that is legitimacy) */
  esteem: number;
  /** the esteem at each of the last 12 months, oldest first */
  log?: number[];
  mods: EsteemMod[];
  /** est-2: the turn of the last public agenda action (one per quarter), and the turn a journey ends */
  agendaTurn?: number;
  away?: number;
  scandals?: Scandal[];
  /** fam-3: the match the player chose, waiting for the marriage with that house */
  match?: { ours: CharacterId; theirs: CharacterId; house: StateId; turn: number };
  /** fam-1: the family was set up (content or generated) */
  seeded?: boolean;
}

/** docs/11 § 7.7 */
/** spec 0.13.0 imi-1: open to all, European immigrants preferred (the Latin "branqueamento"), or the same people */
/** spec 0.14.0 imi-6: open, or a list of preferred countries of origin ('european' and 'kin' are 0.13.0 saves) */
export type ImmigrationPrefer = 'open' | 'list' | 'european' | 'kin';
/** spec 0.15.0 pur-2: why a focus region or a treaty brings people — families that stay, contract labour, technicians */
export type ImmigrationPurpose = 'settle' | 'labor' | 'tech';
export const IMMIGRATION_PURPOSES: ImmigrationPurpose[] = ['settle', 'labor', 'tech'];

/** spec 0.12.0 ia-5: why a reserve event came without AI */
export type LlmFallbackReason = 'timeout' | 'rejected' | 'offline' | 'skipped' | 'off' | 'error';

/** spec 0.12.0 ord-1..ord-5: an order of the government, written by the Session in the effects DSL */
export interface OrderDraft {
  kind: 'action' | 'program';
  /** pt-BR, short ("Missionários budistas em Busan") */
  title: string;
  /** the ministry that answers for it */
  ministry?: Ministry;
  /** the effects (a program: those of one month); placeholders $THIS/$PLAYER are the player */
  effects: unknown[];
  /** a program's term, in months */
  months?: number;
  /** up to 2 consequences, in the Director's item format */
  consequences?: unknown[];
  /** why the government does it (pt-BR, one line) */
  why?: string;
}

/** spec 0.12.0 prg-1: an order repeated every month for a term */
export interface Program {
  id: string;
  title: string;
  ministry?: Ministry;
  /** the effects of one month, as ordered (the month's efficacy scales them) */
  effects: unknown[];
  months: number;
  /** months applied so far */
  done: number;
  started: number;
  /** paused by the player, or for want of money */
  paused?: 'player' | 'money';
  /** money spent so far */
  spent: number;
  /** what it moves, for the hook: a culture's or religion's share in a province, from the start */
  tracks?: { province: string; kind: 'culture' | 'religion'; id: string; from: number }[];
  history?: { turn: number; text: string }[];
  why?: string;
}

export type AutonomyLevel = 'dominion' | 'company' | 'protected' | 'protectorate' | 'vassal';

/** Diplomatic play (docs/11 § 5.3): a demand with a deadline before any offensive war between sovereign states. */
export interface DiploPlay {
  id: string;
  by: StateId;
  target: StateId;
  goal: WarGoal;
  /** what is demanded, in words (pt-BR) */
  demand: string;
  startTurn: number;
  deadlineTurn: number;
  /** backers of each side (the two principals included) */
  att: StateId[];
  def: StateId[];
  /** third parties and protector that already decided (for the player's events) */
  decided: StateId[];
  /** protector's choice when the target is in a sphere */
  protector?: { id: StateId; choice: 'intervene' | 'mediate' | 'support' | 'abandon' | 'pending' };
  status: 'open' | 'backed_down' | 'conceded' | 'compromise' | 'war' | 'expired';
  /** the war it became, if any */
  warId?: WarId;
  /** spec 0.5.0 war-3: the player's demand reached its deadline and waits for "Ir à guerra" / "Recuar" */
  awaiting?: boolean;
  /** the player answered that event (an expired one is "decidido por omissão") */
  answered?: boolean;
  /** spec 0.10.0 cri-2: the step of the ladder (1 note, 2 ultimatum, 3 mobilization), since when, and the tension */
  step?: 1 | 2 | 3;
  stepTurn?: number;
  tension?: number;
  /** cri-1b: the share of the target demanded, 0..1 (1: full annexation) */
  weight?: number;
  /** cri-5: a crisis without decision ends here */
  expiresTurn?: number;
  /** cri-5: a compromise refused once is not offered again by the same side */
  refused?: StateId[];
  /** cri-7: what opened it, when not a demand */
  origin?: 'border_incident' | 'succession' | 'colonial_clash' | 'oriental_crisis' | 'opium' | 'treaty_violation' | 'unequal_treaty' | 'treaty_revision';
}
export type CrisisChoice = 'raise' | 'hold' | 'back' | 'compromise' | 'concede';

// ---------------------------------------------------------------------------
// Characters
// ---------------------------------------------------------------------------
export interface MemoryEntry {
  date: GameDate;
  kind: 'audience' | 'promise' | 'betrayal' | 'gift' | 'insult' | 'war' | 'treaty' | 'congress' | 'longterm';
  summary: string;
  sentiment: -2 | -1 | 0 | 1 | 2;
  withState: StateId;
  /** for promises: condition checked at deadline */
  condition?: ConditionExpr;
  deadline?: GameDate;
  resolved?: boolean;
}

export interface Character {
  id: CharacterId;
  name: string;
  born: GameDate;
  died?: GameDate;
  state: StateId;
  role: CharacterRole;
  traits: TraitId[];
  ideology: Ideology;
  religion: ReligionId;
  culture: CultureId;
  competence: { admin: number; diplo: number; mil: number };
  health: number;
  persona: string;
  memory: MemoryEntry[];
  opinionOf: Record<StateId, number>;
  historical: boolean;
  title?: string;
  /** spec 0.8.0 gab-1: the party a minister belongs to, the sex (default 'm'), loyalty to the ruler (0..10) */
  party?: string;
  sex?: 'm' | 'f';
  loyalty?: number;
  /** spec 0.16.0 fam-1: the reigning house the person was born into (a state id); a royal living abroad links the two */
  house?: StateId;
  /** the royal parent (the family tree is read from parent and spouse) */
  parent?: CharacterId;
  spouse?: CharacterId;
}

// ---------------------------------------------------------------------------
// Movements
// ---------------------------------------------------------------------------
export interface Movement {
  id: MovementId;
  state: StateId;
  name: string;
  kind: MovementKind;
  culture?: CultureId;
  goal: MovementGoal;
  strength: number;
  radicalism: number;
  leader?: CharacterId;
  supportProvinces: ProvinceId[];
  funds?: number;
  cells?: Record<ProvinceId, number>;
  /** nation the movement wants to create (independence/unification) */
  nation?: NationId;
  /** months since last revolt, to avoid spam */
  cooldown?: number;
  dead?: boolean;
  /** temporary shifts of the strength it tends to (concessions, repression), so a blow is not undone next month */
  mods?: { value: number; until: number; why: string }[];
  /** consecutive months below the dissolution threshold */
  lowMonths?: number;
  /** turn it dispersed (dead by weakness, not by reaching its goal): it may come back if its causes return */
  dissolvedAt?: number;
}

// ---------------------------------------------------------------------------
// Diplomacy and war
// ---------------------------------------------------------------------------
/** spec 0.6.0 blk-1: power blocs. The empire's members come from the overlord's dependencies and sphere, the league's
 * from its customs-union treaty; only the pact keeps its own list. */
export type BlocKind = 'empire' | 'pact' | 'league';
/** spec 0.6.2 conf-2: a confederation is a pact of its own kind (defence only, each keeps its ruler) */
export type PactIdentity = 'military' | 'ideological' | 'religious' | 'confederation';
export type BlocStance = 'expand' | 'consolidate' | 'defend' | 'contain';
/** a rung of the empire's ladder: the sphere, then the autonomy levels */
export type BlocRung = 'sphere' | AutonomyLevel;
export interface BlocAgenda {
  stance: BlocStance;
  /** whom to invite (pact, league) or take into the sphere (empire) */
  targets: StateId[];
  /** whom to treat as the enemy */
  rivals: StateId[];
  /** one sentence in pt-BR */
  why: string;
  /** turn the next agenda is due (the modifiers last until then) */
  until: number;
  source: 'llm' | 'engine' | 'editor';
}
export interface Bloc {
  id: string;
  kind: BlocKind;
  name?: string;
  leader: StateId;
  /** pact only */
  identity?: PactIdentity;
  /** pact only (a confederation pact reads its treaty instead) */
  members?: StateId[];
  /** league and confederation pact: the treaty behind it */
  treatyId?: string;
  founded: GameDate;
  /** pact and league, 0..100 */
  cohesion?: number;
  agenda?: BlocAgenda;
}

export interface Treaty {
  id: string;
  type: TreatyType;
  members: StateId[]; // bilateral: [a,b] (for vassalage/personal_union/sphere/guarantee: [overlord/guarantor, subject])
  leader?: StateId; // multilateral leader (customs union, confederation)
  name?: string;
  started: GameDate;
  expires?: GameDate;
  /** spec 0.10.0 tra-1/tra-2: the term chosen (years) and the extra clauses */
  years?: number;
  clauses?: TreatyClause[];
  /** tra-1: the expiry alert was given */
  warned?: boolean;
  /** spec 0.10.0 gue-4 (limitation): the caps on the limited state; army in thousands, navy in ships */
  limits?: { army?: number; navy?: number; demilitarized?: ProvinceId[]; reparations?: number; discovered?: boolean };
  /** spec 0.10.0 col-1 (unequal): the treaty ports, extraterritoriality, the tariff cap, the indemnity left */
  unequal?: { ports: ProvinceId[]; extraterritoriality?: boolean; tariffCap?: boolean; indemnity?: { perMonth: number; until: number } };
  /** spec 0.14.0 imi-8: the destination region, the monthly subsidy the destination pays, the thousands who came by it */
  immigration?: { region: string; subsidy: number; arrived: number; /** spec 0.15.0 pur-5 (default settle) */ purpose?: ImmigrationPurpose };
}

/** spec 0.10.0 tra-2/tra-3: an extra clause; `by` is the signatory that benefits (or pays the subsidy) */
export interface TreatyClause {
  kind: 'neutrality' | 'support' | 'partition' | 'subsidy';
  by: StateId;
  /** support: the rival named; partition: the third state whose land is shared */
  against?: StateId;
  /** subsidy: per month */
  amount?: number;
  secret?: boolean;
  leaked?: boolean;
}

export type CasusBelliType =
  | 'core'
  | 'fabricated'
  | 'ally_protection'
  | 'liberation'
  | 'humiliation'
  | 'counter_revolution'
  | 'succession'
  | 'treaty_violation'
  | 'revanche'
  | 'containment'
  | 'red_line'
  | 'director'
  /** an overlord against a vassal that acted alone (spec 0.5.0 vas-2) */
  | 'rebellion'
  /** spec 0.6.2 cgr-3: a power that voted a congress ruling, against the party that refused it */
  | 'congress'
  /** a state against the power that funded a movement inside it (spec 0.5.0 dip-12) */
  | 'subversion';
export interface CasusBelli {
  id: string;
  from: StateId;
  to: StateId;
  type: CasusBelliType;
  expires: GameDate;
  province?: ProvinceId;
  /** 'congress': the ruling it enforces */
  congress?: string;
}

export interface Congress {
  id: string;
  topic: string;
  city: string;
  convokedBy: StateId;
  members: StateId[];
  round: number;
  rounds: number;
  started: GameDate;
  /** spec 0.6.2: 'awaiting' — adopted, waiting for the obliged party's answer; 'defied' — refused by it */
  status: 'open' | 'succeeded' | 'failed' | 'awaiting' | 'defied';
  kind: 'oriental_crisis' | 'infamy' | 'war' | 'generic' | 'settlement' | 'union';
  /** state(s) under scrutiny */
  subject?: StateId;
  proposals: CongressProposal[];
  warId?: WarId;
  /** concert area whose cohesion the congress draws on and affects (docs/DECISIONS "Congressos") */
  area?: string;
  /** states the settlement protects for ten years once adopted (belligerents, despoiled neighbours) */
  parties?: StateId[];
  /** votes bought or pledged: "member/proposal" → who obtained it; the AI does not revise them */
  pledged?: Record<string, StateId>;
  /** "Reafirmar o concerto": called to rebuild a divided concert, allowed below the usual floor (spec 0.4.2 § 3) */
  refound?: boolean;
  /** kind 'union': a consented annexation the powers protested (spec 0.5.0 con-6): recognize it or condemn it */
  union?: { joined: string; infamyBefore: number; infamyAdded: number; objectors: StateId[] };
  /** spec 0.6.2 cgr-1: an adopted settlement that takes something from a party waits for its answer */
  ruling?: CongressRuling;
  /** spec 0.10.0 con-2: the region of the dispute (seats go to the powers with interest there) */
  region?: string;
  /** spec 0.10.0 con-3: invited powers that did not send a delegation, with the reason (pt-BR) */
  absent?: Record<StateId, string>;
  /** spec 0.10.0 con-6: members that withdrew their delegation */
  withdrew?: StateId[];
  /** spec 0.10.0 con-4: threats made in the corridors (voting against costs more, con-5) */
  threats?: { by: StateId; target: StateId; proposal: string }[];
}
export interface CongressRuling {
  proposal: string;
  /** who loses by it and must accept it (the subject, or the beaten side's leader in an imposed peace) */
  obligated: StateId;
  /** the members that voted for it: they sanction a refusal and may enforce it */
  yes: StateId[];
  /** turn the answer is due (silence counts as acceptance) */
  deadline: number;
  decided?: 'accepted' | 'defied';
  /** after a refusal: when the sanctions and the casus belli end */
  until?: number;
  /** the war that enforces it, once a coalition declares one */
  war?: string;
}
/** A congress settlement guaranteed by its members (docs/DECISIONS "Congressos"): an aggression by a bound state
 * against a protected party within the term calls the guarantors into a coalition. */
export interface CongressGuarantee {
  id: string;
  congress: string;
  city: string;
  area: string;
  /** protected states */
  parties: StateId[];
  /** states bound not to attack the parties (the parties themselves and the settlement's subject) */
  bound: StateId[];
  guarantors: StateId[];
  until: number;
  broken?: { by: StateId; turn: number; honored: StateId[]; refused: StateId[] };
}
export interface CongressProposal {
  id: string;
  by: StateId;
  description: string;
  effects: EffectExpr[];
  votes: Record<StateId, 'yes' | 'no' | 'abstain'>;
  /** restores the balance (white peace, restitution, compensation to the victim): adopting it knits the concert */
  just?: boolean;
  /** a single question put to the congress (revise the treaty? a joint declaration?): yes adopts it, otherwise the
   * status quo stands; a decision is reached either way */
  motion?: boolean;
}

/** spec 0.7.0 aut-1: a standing order the government carries out month after month */
export type StandingOrderKind = 'improve' | 'subsidy' | 'influence';
export interface StandingOrder {
  id: string;
  kind: StandingOrderKind;
  target: StateId;
  /** the relation (improve, subsidy) or the influence (influence) to reach */
  goal: number;
  /** subsidy: the amount of each payment */
  amount?: number;
  since: number;
  /** what it did last, or why it waits */
  last?: { turn: number; text: string };
}
export interface Automation {
  orders: StandingOrder[];
  /** spec 0.7.0 aut-2: the government's last budget decisions */
  economyLog: { turn: number; text: string }[];
}

/** spec 0.7.0 cmp-1: the acts a commitment watches (a closed vocabulary) */
export type CommitmentAct =
  | 'autonomy_down'
  | 'annex'
  | 'war'
  | 'demand'
  | 'take_province'
  | 'break_treaty'
  | 'ally'
  | 'support_movement'
  | 'insult'
  | 'sphere'
  | 'leave_bloc'
  | 'colonize'
  /** spec 0.15.0 ali-5: refusing the call to arms of the party (target: the enemy; none: any enemy) */
  | 'refuse_call';
export const COMMITMENT_ACTS: CommitmentAct[] = ['autonomy_down', 'annex', 'war', 'demand', 'take_province', 'break_treaty', 'ally', 'support_movement', 'insult', 'sphere', 'leave_bloc', 'colonize', 'refuse_call'];

/** spec 0.7.0 cmp-1: one guarded rule of a commitment */
export interface CommitmentClause {
  /** the act it watches, or "deadline": an obligation checked by the end of the commitment */
  on: CommitmentAct | 'deadline';
  /** the state the act is done to (default: the other party); for colonize, a region id */
  target?: string;
  /** DSL condition read at the act ($THIS = the bound state, $FROM = the other party, $TARGET = the act's target);
   * for a deadline, what must hold by the end */
  if?: unknown;
  /** DSL effects applied when it fires ($THIS = the bound state, $FROM = the other party) */
  then: unknown[];
  /** the consequence in pt-BR: "relações −40; o Canadá ganha motivo de guerra por 24 meses" */
  text: string;
  /** false: an encouragement that does not break the commitment (it may fire again) */
  breaks?: boolean;
}

/** spec 0.7.0 cmp-1: an agreement the engine keeps and checks */
export interface Commitment {
  id: string;
  /** who is bound by it */
  bound: StateId;
  /** the other side, who cares */
  party: StateId;
  /** pt-BR: "Não reduzir a autonomia do Canadá" */
  text: string;
  source: { kind: 'audience' | 'event' | 'intervention' | 'peace' | 'engine'; title: string };
  made: number;
  until: number;
  clauses: CommitmentClause[];
  status: 'active' | 'kept' | 'broken';
  /** when it was broken, and by which clause */
  broken?: { turn: number; clause: number };
}

/** spec 0.7.0 rel-1: a wrong `from` remembers against `to` */
export interface Grievance {
  from: StateId;
  to: StateId;
  value: number;
  /** pt-BR, shown as is: "Paz de 1852: perdeu Alsácia, Lorena" */
  why: string;
  turn: number;
  months: number;
}

export interface DiplomacyState {
  relations: Record<string, number>;
  /** spec 0.16.0 fam-2: family ties between reigning houses (pair key "A|B" → the person who links them), kept in January and on a marriage or a death */
  ties?: Record<string, CharacterId>;
  treaties: Treaty[];
  rivalries: Record<StateId, StateId[]>;
  congresses: Congress[];
  casusBelli: CasusBelli[];
  concert: { active: boolean; members: StateId[]; cohesion: number; /** cohesion outside Europe, by concert area */ areas?: Record<string, number> };
  guarantees?: CongressGuarantee[];
  /** spec 0.6.0: power blocs */
  blocs?: Bloc[];
  /** pending AI→player proposals the player must answer */
  incoming: DiploMessage[];
  /** favors owed: key "A>B" means A owes B */
  favors: Record<string, number>;
  /** lasting goodwill (or grudge) between a pair, key pairKey(a, b): shifts the baseline relations drift toward
   * it, so sustained diplomacy is not undone by the monthly drift; fades 2 points a year */
  goodwill?: Record<string, number>;
  /** spec 0.7.0 cmp-1: agreements the engine keeps and checks */
  commitments?: Commitment[];
  /** spec 0.7.0 rel-1: wrongs remembered — each lowers the pair's baseline by its value, fading to nothing by its end */
  grievances?: Grievance[];
  /** spec 0.7.0 rel-7: infamy already spread to the others' relations */
  infamySeen?: Record<StateId, number>;
  /** repeat limits for one-shot gestures, key "action:from:to[:extra]" → turn until which it cannot be repeated */
  cooldowns?: Record<string, number>;
  /** diplomatic plays, open and recently resolved (docs/11 § 5.3) */
  plays?: DiploPlay[];
  /** foreign funding of movements inside the player's state, newest last (spec 0.5.0 dip-12) */
  agents?: AgentFunding[];
  /** favours the player owes for votes bought in the corridors: the creditor calls them in (spec 0.5.0 con-4) */
  favorDebts?: { debtor: StateId; creditor: StateId; turn: number; city: string }[];
  /** "support in the next congress" promised in an audience: a pledged vote in the next congress both attend */
  congressPledges?: { by: StateId; to: StateId; turn: number; congress?: string; proposal?: string; vote?: 'yes' | 'no' }[];
}

/** A power funded a movement in the player's state (spec 0.5.0 dip-12): the alert, the protest and its answer. */
export interface AgentFunding {
  id: string;
  by: StateId;
  target: StateId;
  movement: string;
  from: number;
  to: number;
  turn: number;
  /** the player protested: the funder's answer */
  protest?: 'stopped' | 'refused';
}

export interface DiploMessage {
  id: string;
  from: StateId;
  to: StateId;
  action: DiploActionKind;
  turn: number;
  expiresTurn: number;
  text: string;
  params?: Record<string, unknown>;
}

/** A counterpart the player concedes in an audience (docs/05 § 2 "asks"), validated and priced by the engine. */
export type Concession =
  | { kind: 'subsidy'; amount: number; months?: number }
  | { kind: 'province'; id: ProvinceId }
  | { kind: 'support_in_congress'; congressId?: string; topic: string }
  | { kind: 'marriage' }
  | { kind: 'reform'; id: ReformId; level: number }
  | { kind: 'treaty'; type: TreatyType; months?: number }
  | { kind: 'break_treaty'; withState: StateId }
  | { kind: 'colony'; id: ColonyId }
  | { kind: 'military_access' };

export type DiploActionKind =
  | 'alliance'
  | 'defensive_pact'
  | 'guarantee'
  | 'non_aggression'
  | 'military_access'
  | 'customs_union'
  | 'dynastic_marriage'
  | 'sphere'
  | 'support_movement'
  | 'recognize'
  | 'mediate'
  | 'convoke_congress'
  | 'insult'
  | 'demand_province'
  | 'demand_tribute'
  | 'subsidy'
  | 'fabricate_claim'
  | 'improve_relations'
  | 'break_treaty'
  | 'declare_war'
  | 'propose_peace'
  | 'join_war'
  | 'buy_province'
  | 'request_independence'
  /** negotiated integration: params.level confederation | personal_union | annex; params.terms title | plebiscite */
  | 'integrate'
  /** open agenda: params.package = { asks: { action, params }[] } framed from the player's own words */
  | 'open_agenda'
  /** diplomatic mission: spends treasury for influence (docs/11 § 7.1) */
  | 'mission'
  /** spec 0.14.0 imi-8: an immigration treaty (params.region of the proposer, params.years) */
  | 'immigration_treaty'
  /** spec 0.5.0 § 2: ask to join the union `to` leads (dip-8) */
  | 'join_union'
  /** a smaller state asks a great power for a guarantee / for its protection (dip-9) */
  | 'request_guarantee'
  | 'request_sphere'
  /** a vassal asks its overlord for more autonomy (dip-3) */
  | 'request_autonomy'
  /** a protest to the power that funds a movement inside us: stop it (dip-12) */
  | 'protest'
  /** spec 0.6.1 imp-2: propose that a sovereign enter the proposer's empire; params.rung, params.tribute */
  | 'offer_subjection'
  /** the protected state leaves the sphere; the protector releases it (dip-2) */
  | 'leave_sphere'
  | 'release_sphere'
  /** the overlord frees a vassal (dip-3) */
  | 'grant_independence'
  /** an AI calls in a favour the player owes (spec 0.5.0 con-4): params.favor = { kind, congress?, proposal?, play?, rival? } */
  | 'call_favor';

/** spec 0.18.0 tea-5: Atacar, Segurar, Apoiar (the old siege and raid read as attack) */
export type TheaterPosture = 'attack' | 'hold' | 'support';
/** spec 0.18.0 tea-1: a contact line between the two sides of a war inside one region (or a landing, tea-2) */
export interface Theater {
  /** the region id, or `landing:<port>` */
  id: string;
  name: string;
  region: string;
  /** provinces on the line held by each war side (attackers' side, defenders' side) */
  attProvinces: ProvinceId[];
  defProvinces: ProvinceId[];
  /** tea-4: who commands each side here */
  command: { att: StateId; def: StateId };
  /** the commander's posture on each side */
  posture: { att: TheaterPosture; def: TheaterPosture };
  /** tea-2: a landing from a dominated sea zone by `side` */
  landing?: { side: 'att' | 'def'; zone: string; by: StateId };
  /** turn it opened */
  opened: number;
  /** tea-7: consecutive months without a line (closes at theaterCloseMonths) */
  idle?: number;
  last?: TheaterResolution;
}
export interface TheaterContingent {
  id: StateId;
  troops: number;
  force: number;
  quality: number;
  /** under the commander (dependency, or an ally that gave the command) */
  under: boolean;
  posture: TheaterPosture;
}
export interface TheaterResolution {
  att: TheaterContingent[];
  def: TheaterContingent[];
  force: [number, number];
  /** the commanders' breakdown of the force (for the tooltip) */
  breakdown: [Record<string, number>, Record<string, number>];
  unified: [boolean, boolean];
  cap: [number, number];
  noise: number;
  winner: 'att' | 'def' | 'none';
  occupied: ProvinceId[];
  casualties: [number, number];
  /** spec 0.19.3 gen-4: each side's force had its commander attacked (what "Atacar" would bring) */
  attack?: [number, number];
  /** spec 0.19.3 gen-3: the general at the head of each commander's men (character id) */
  generals?: [string | null, string | null];
}
/** spec 0.18.0 mar-3 */
export type SeaMission = 'battle' | 'block' | 'escort' | 'coast' | 'bar';
/** spec 0.18.0 mar-4: one sea zone (or strait) in a war, as it stood after the month */
export interface WarSea {
  zone: string;
  strait?: boolean;
  squadrons: { id: StateId; side: 'att' | 'def'; ships: number; quality: number; force: number; mission: SeaMission }[];
  force: [number, number];
  dominance: 'att' | 'def' | null;
  /** mar-5: enemy ports blockaded in this zone */
  blockaded: ProvinceId[];
  /** mar-7: the battle of this month */
  battle?: { winner: 'att' | 'def'; lost: [number, number]; odds: number };
}
/** spec 0.18.0 tea-2/pla-5: a landing under way or planned */
export interface LandingOp {
  id: string;
  side: 'att' | 'def';
  by: StateId;
  zone: string;
  port: ProvinceId;
  troops: number;
  since: number;
  /** pla-5: the condition (the zone dominated) has not held yet */
  waiting?: boolean;
  /** the last turn the plan allows it to start */
  until?: number;
}
/** spec 0.18.0 tea-5/mar-1: a state's orders for its troops and ships in its wars */
export interface WarOrders {
  /** thousands per `war/theater`, the posture (if it commands) and whether an ally keeps its own command */
  land: Record<string, { troops: number; posture?: TheaterPosture; own?: boolean }>;
  /** ships and mission per sea zone (or strait id) */
  sea: Record<string, { ships: number; mission: SeaMission }>;
}
/** spec 0.18.0 pla-1: the quarterly war plan of the ministers of War and Navy */
export interface WarPlan {
  /** first and last turn it covers, and the deadline to answer */
  from: number;
  until: number;
  deadline: number;
  status: 'proposed' | 'approved';
  by: 'ministers' | 'commission' | 'player';
  /** spec 0.20.0 bal-1: the decision that put it in force (its quarter's war is judged on it) */
  decision?: number;
  /** the player changed the orders while the plan waited: the deadline keeps those changes (pla-4) */
  edited?: boolean;
  orders: WarOrders;
  ops: { warId: string; side: 'att' | 'def'; zone: string; port: ProvinceId; troops: number }[];
  /** the ministers' lines (pt-BR) and the numbers behind them */
  lines: { war: string; warInfo: string; navy: string; navyInfo: string };
  forecast: { score: [number, number]; risk: string; casualties: [number, number]; ships: [number, number]; cost: number };
}

export type WarGoalKind =
  | 'conquer'
  | 'liberate'
  | 'vassalize'
  | 'humiliate'
  | 'independence'
  | 'regime'
  | 'unify'
  | 'contain'
  /** spec 0.6.2 cgr-3: enforce a congress ruling its obliged party refused (goal.congress) */
  | 'enforce';
export interface WarGoal {
  kind: WarGoalKind;
  by: StateId;
  target: StateId;
  provinces?: ProvinceId[];
  nation?: NationId;
  /** 'enforce': the congress whose ruling is enforced */
  congress?: string;
  /** spec 0.10.0 cri-1b: a demand for the whole state (conquer every province; settings.totalAnnexation) */
  annex?: boolean;
}

export interface War {
  id: WarId;
  name: string;
  started: GameDate;
  startTurn: number;
  /** spec 0.20.0 bal-1: the player's decision that started it */
  decision?: number;
  attackers: StateId[];
  defenders: StateId[];
  leaders: [StateId, StateId];
  goals: WarGoal[];
  /** spec 0.18.0 tea-1 */
  theaters: Theater[];
  /** spec 0.18.0 mar-4 */
  seas: WarSea[];
  /** tea-2 */
  landings?: LandingOp[];
  /** spec 0.18.0 paz-1: will to fight of each belligerent, 0..100 */
  will?: Record<StateId, number>;
  /** paz-11: the last turn each belligerent had contact with an enemy */
  contact?: Record<StateId, number>;
  /** paz-1: battles lost by each belligerent, with the turn (the last 12 months count) */
  defeats?: Record<StateId, number[]>;
  /** tea-7: theaters that opened and closed for the player, the last few */
  theaterLog?: { id: string; name: string; kind: 'open' | 'close'; turn: number; troops?: number }[];
  /** paz-9: no new proposal to this enemy before the turn */
  peaceWait?: Record<StateId, number>;
  warScore: number;
  exhaustion: Record<StateId, number>;
  battlesWon: [number, number];
  monthsAdvantage: [number, number];
  /** civil war: the movement and the insurgent state that fights for it */
  civil?: { movement: MovementId; rebel?: StateId };
  exhaustionPeaceOffered?: boolean;
  cb?: CasusBelliType | 'none';
  /** spec 0.5.0 war-6: great powers that will join the defenders unless peace is made by `deadline` (a turn) */
  ultimatums?: WarUltimatum[];
  /** spec 0.5.0 war-7: the terms of a pending capitulation or exhaustion peace offered to the player */
  pendingTerms?: { kind: 'capitulation' | 'exhaustion'; terms: PeaceTerm[]; winner: 'att' | 'def' | 'none'; turn: number; /** spec 0.18.0: a capitulation of one enemy bloc to `signer` */ enemy?: StateId; signer?: StateId };
  /** spec 0.10.0 gue-1: the devastation orders of each side's state (all its occupied land, or the provinces named) */
  devastate?: Record<StateId, { all?: boolean; provinces?: ProvinceId[] }>;
  /** gue-1/gue-2: the provinces each state devastated in this war (retaliation, revanchism) and the loot it took */
  devastated?: Record<StateId, ProvinceId[]>;
  loot?: Record<StateId, number>;
  /** spec 0.15.0 ali-2: the calls to arms made in this war, and how each ended */
  calls?: WarCall[];
}
/** spec 0.15.0 ali-2: a call to arms from a member of a side to a treaty partner */
export interface WarCall {
  by: StateId;
  ally: StateId;
  turn: number;
  result: 'pending' | 'joined' | 'refused';
}
export interface WarUltimatum {
  by: StateId;
  /** the side it would join */
  side: 'att' | 'def';
  deadline: number;
  issued: number;
}

// ---------------------------------------------------------------------------
// Exterior
// ---------------------------------------------------------------------------
export interface Colony {
  id: ColonyId;
  name: string;
  owner: StateId | null;
  region: ColonyRegion;
  value: number;
  unrest: number;
  claimableFrom?: number; // year
  /** a garrison and an administration paid monthly by the owner: unrest falls every month (spec 0.5.0 con-11) */
  garrison?: boolean;
  /** value and unrest at each new year, oldest first (last 8), for the trend on the Colonies tab */
  history?: { value: number[]; unrest: number[] };
}
/** spec 0.10.0 col-3..col-5 */
export interface ColonialRule {
  /** indirect (through local chiefs) or direct rule, and a change under way (until that turn) */
  regime: 'indirect' | 'direct';
  regimeChange?: number;
  /** col-4: how hard the export crop is driven */
  extraction: 'mild' | 'normal' | 'harsh';
  /** col-5: months above the revolt line, and the revolt under way (since that turn) */
  restless?: number;
  revolt?: number;
}
export interface ExternalPower {
  id: string;
  name: string;
  power: number;
  attitude: Record<StateId, number>;
  interests: string[];
}
export interface ExteriorState {
  colonies: Record<ColonyId, Colony>;
  powers: Record<string, ExternalPower>;
  scramble: boolean;
  /** colonies being established on native lands (docs/11 § 9.2) */
  colonizations?: Colonization[];
}

/** a colony being established on a native province (docs/11 § 9.2) */
export interface Colonization {
  state: StateId;
  province: ProvinceId;
  start: number;
  until: number;
  cost: number;
}

// ---------------------------------------------------------------------------
// Ambitions
// ---------------------------------------------------------------------------
export interface Milestone {
  id: string;
  title: string;
  description: string;
  condition: ConditionExpr;
  requires: string[];
  hint: string;
  achievedOn?: GameDate;
  /** evt-11: why the map made it impossible as written (checked monthly; cleared if it becomes possible again) */
  impossible?: string;
  /** passed over by the player at a prestige cost (counts as reached for the milestones after it) */
  skipped?: boolean;
  /** rewritten by the Director's template after it became impossible: what changed */
  rewritten?: string;
}
export interface AmbitionAntagonist {
  state?: StateId;
  movement?: MovementId;
  character?: CharacterId;
  why: string;
}
/** spec 0.8.0 amb-1: a step of the road to an ambition (laws, groups, techs, ties, works) */
export type PathStep =
  | { kind: 'law'; law: LawId; level: number; atMost?: boolean }
  | { kind: 'group'; group: GroupType; clout: number }
  | { kind: 'tech'; tech: string }
  | { kind: 'tie'; anyOf: StateId[]; tie: 'alliance' | 'guarantee' | 'sphere' }
  | { kind: 'build'; investment: InvestmentKind; count: number };
export interface Ambition {
  id: AmbitionId;
  owner: StateId | MovementId;
  text: string;
  title: string;
  plausibility: number;
  deadline?: GameDate;
  milestones: Milestone[];
  antagonists: AmbitionAntagonist[];
  themes: Theme[];
  status: 'active' | 'achieved' | 'failed' | 'abandoned';
  progress: number;
  createdOn: GameDate;
  historical?: boolean;
  strategy?: StrategyWeights;
  redLines?: { description: string; condition: ConditionExpr; against?: StateId[] }[];
  /** when it stopped being active (achieved, failed or abandoned) */
  endedOn?: GameDate;
  /** spec 0.8.0 amb-1: what leads to it */
  path?: PathStep[];
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
export type EventSource = 'scripted' | 'director' | 'system' | 'fallback';
export type EventKind =
  | 'opportunity'
  | 'complication'
  | 'twist'
  | 'character'
  | 'news'
  | 'crisis'
  | 'congress'
  | 'milestone';
export interface Choice {
  id: string;
  label: string;
  tooltipEffects?: string;
  effects: EffectExpr[];
  aiWeight?: number;
  requires?: ConditionExpr;
  default?: boolean;
  /** spec 0.7.0 cmp-4: choosing it binds `bound` toward `party` (state ids or placeholders: $THIS, $PLAYER, $FROM…) */
  commitment?: { bound: string; party: string; text: string; clauses: CommitmentClause[]; months?: number };
}
export interface GameEvent {
  id: string;
  source: EventSource;
  kind: EventKind;
  target: StateId | MovementId;
  title: string;
  text: string;
  image?: ImageKey;
  anchors: string[];
  choices: Choice[];
  expiresInTurns: number;
  theme?: Theme;
  /** evt-12: "Por que agora" — the milestone or trigger behind it, in pt-BR */
  why?: string;
  /** spec 0.12.0 ia-5: a reserve event says why it came without AI (pt-BR) */
  noAi?: string;
}
export interface ScriptedEvent extends Omit<GameEvent, 'target' | 'source'> {
  /** who receives the event: a fixed state id, or a role resolved at fire time */
  target: StateId | '$ANY';
  trigger: ConditionExpr;
  meanTimeToHappenMonths: number;
  once: boolean;
  historical: boolean;
  /** if target is $ANY, condition evaluated with $THIS bound to each candidate state */
  candidates?: StateId[] | 'all';
  /** variant used when the historical actor doesn't exist */
  variantOf?: string;
}
export interface PendingEvent {
  uid: string;
  event: GameEvent;
  firedTurn: number;
  expiresTurn: number;
  /** placeholder bindings ($THIS, $PROVINCE…) used to resolve the choice effects */
  bindings?: Record<string, string>;
}

// ---------------------------------------------------------------------------
// Director, chronicle, log
// ---------------------------------------------------------------------------
export interface DirectorTrigger {
  kind: string;
  turn: number;
  detail?: string;
}
export interface ProposalRecord {
  id: string;
  turn: number;
  kind: EventKind;
  title: string;
  anchors: string[];
  theme?: Theme;
  choice?: string;
  signature: string;
  source: EventSource;
}
export interface DirectorState {
  nextScheduledTurn: number;
  pendingTriggers: DirectorTrigger[];
  proposals: ProposalRecord[];
  rejections: { turn: number; reason: string; payloadHash: string }[];
  introducedCharacters: CharacterId[];
  themeCounts: Partial<Record<Theme, number>>;
  worldSummary: { year: number; text: string };
  budgetSpent: { opportunities: number; complications: number; quarter: string };
  nudgesThisQuarter: number;
  lastTwistYear?: number;
  /** evt-12: why the last call happened (milestone / trigger), stamped on the events it produces */
  lastWhy?: string;
}

export type ChronicleKind =
  | 'war.declared'
  | 'war.peace'
  | 'battle'
  | 'revolt'
  | 'regime.change'
  | 'reform'
  | 'treaty'
  | 'congress'
  | 'succession'
  | 'nation.formed'
  | 'nation.released'
  | 'milestone'
  | 'director.offer'
  | 'director.choice'
  | 'editor.intervention'
  | 'economy.crisis'
  | 'colony'
  | 'exterior'
  | 'news'
  /** spec 0.16.0: births, deaths, weddings and scandals of a reigning family */
  | 'court'
  | 'chapter';
export interface ChronicleEntry {
  date: GameDate;
  turn: number;
  kind: ChronicleKind;
  actors: string[];
  summaryTemplate: string;
  data: Record<string, unknown>;
  text: string; // rendered pt-BR sentence
  prose?: string;
  fallback?: boolean;
  importance: 1 | 2 | 3;
}

export type ActionLogEntry =
  | { turn: number; kind: 'player'; action: PlayerAction }
  | { turn: number; kind: 'llm'; requestId: string; requestHash: string; response: unknown }
  | { turn: number; kind: 'llm.timeout'; requestId: string }
  | { turn: number; kind: 'editor'; op: EditorOp };

// Player actions ------------------------------------------------------------
export type PlayerAction =
  | { type: 'event.choose'; uid: string; choiceId: string }
  | { type: 'budget.set'; priorities: BudgetPriorities }
  | { type: 'tax.set'; level: 'low' | 'medium' | 'high' }
  | { type: 'tariff.set'; level: 'low' | 'medium' | 'high' }
  /** spec 0.10.0 gue-1: devastate the occupied land in a war (all of it, or the provinces named), or stop */
  | { type: 'war.devastate'; warId: WarId; on: boolean; all?: boolean; provinces?: ProvinceId[] }
  /** gue-4: rearm past a treaty's limits in secret, or stop */
  | { type: 'limits.rearm'; on: boolean }
  /** spec 0.10.0 col-3/col-4/col-5: a colony's regime, its extraction, and the answer to a revolt */
  | { type: 'colony.regime'; region: string; regime: 'indirect' | 'direct' }
  | { type: 'colony.extraction'; region: string; level: 'mild' | 'normal' | 'harsh' }
  | { type: 'colony.revolt'; region: string; answer: 'troops' | 'negotiate' }
  /** col-2: ask for the revision of an unequal treaty the state suffers (opens a crisis) */
  | { type: 'unequal.revise'; treaty: string }
  /** col-1/min-3: demand an unequal treaty of a state not westernized (opens a crisis) */
  | { type: 'unequal.demand'; target: StateId }
  /** spec 0.10.0 pib-11: enact or repeal the Corn Laws */
  | { type: 'cornLaws.set'; on: boolean }
  /** spec 0.10.0 pib-8/min-2: the state's incentives to the private fund */
  | { type: 'fund.incentive'; on: boolean }
  // spec 0.7.0 aut-1: standing orders
  | { type: 'order.set'; kind: StandingOrderKind; target: StateId; goal: number; amount?: number }
  | { type: 'order.remove'; id: string }
  /** spec 0.10.0 riv-1: declare or drop a rival */
  | { type: 'rival.declare'; target: StateId }
  | { type: 'rival.remove'; target: StateId }
  /** spec 0.10.0 opi-5: a press campaign (toward war or peace, 6 months) or censorship */
  | { type: 'press.campaign'; dir: 1 | -1 | 0 }
  | { type: 'press.censor'; on: boolean }
  /** spec 0.10.0 cri-2: a move in a crisis the player is a party to */
  | { type: 'crisis.act'; playId: string; choice: CrisisChoice }
  /** borrow: take what the treasury lacks as a loan first (spec 0.5.0 eco-6) */
  | { type: 'invest'; kind: InvestmentKind; province: ProvinceId; borrow?: boolean }
  | { type: 'army.maneuvers'; scope: 'general' | 'capital' }
  /** spec 0.9.0 pop-6: the poor relief programme on or off */
  | { type: 'poorRelief.set'; on: boolean }
  | { type: 'cabinet.appoint'; ministry: Ministry; character: CharacterId }
  | { type: 'cabinet.portfolio'; portfolio: PortfolioId; autonomy: Autonomy }
  | { type: 'cabinet.directive.add'; kind: DirectiveKind; target?: string; level?: number }
  | { type: 'cabinet.directive.remove'; id: string }
  | { type: 'cabinet.minutes'; requestId: string; answer: CouncilLlmAnswer }
  | { type: 'cabinet.decide'; item: string; choice: string }
  | { type: 'parliament.dissolve' }
  | { type: 'parliament.cabinet'; parties: string[] }
  | { type: 'parliament.back'; party: string }
  /** force a vetoed law change (docs/03 § 3.7.4) */
  | { type: 'politics.decree'; law: LawId | 'war'; direction: 1 | -1 }
  /** ban (or legalize) a party or an interest group */
  | { type: 'politics.ban'; party?: string; group?: string; ban: boolean }
  | { type: 'politics.repress'; group: string }
  /** a deal with a party or group leader (docs/03 § 3.7.6) */
  | { type: 'politics.deal'; party?: string; group?: string; ask: string; offers: string[]; characterId?: string; summary?: string; mood?: string }
  | { type: 'politics.prefer'; party: string | null }
  | { type: 'politics.agenda'; law: LawId; target: number | null }
  | { type: 'offer.accept'; id: string }
  | { type: 'offer.decline'; id: string }
  /** spec 0.17.0 leg-6: `to` asks for any option (a jump of several levels); absent = one step */
  | { type: 'reform.propose'; reform: LawId; direction: 1 | -1; to?: number }
  /** spec 0.17.0 ran-3: concede, buy or repress a group's threat */
  | { type: 'grudge.defuse'; group: string; how: 'concede' | 'buy' | 'repress' }
  | { type: 'government.agenda'; item: string; off?: boolean; pin?: boolean }
  | { type: 'interior.favor'; group: string; faction: string | null }
  | { type: 'group.coopt'; group: string; ministry: Ministry }
  /** spec 0.11.0 pau-4/pau-5/pau-9: work a bill in debate */
  /** spec 0.17.0 par-6: 'force' disciplines the preferred party on this bill, at a price */
  | { type: 'bill.campaign'; bill: string; kind: 'speeches' | 'patronage' | 'crown' | 'force'; target?: string }
  | { type: 'bill.extend'; bill: string }
  | { type: 'bill.clause'; bill: string; clause: string; on: boolean }
  | { type: 'bill.decide'; bill: string; choice: 'sanction' | 'veto' | 'accept' | 'impose' }
  /** spec 0.11.0 pau-7: open a free bill drafted by the AI (Intervention or advisor), after the engine checked it */
  | { type: 'bill.open'; draft: BillDraft; origin?: 'player' | 'advisor' | 'intervention' }
  /** spec 0.11.0 mov-1: the government supports one of its movements */
  | { type: 'movement.support'; movement: MovementId }
  /** spec 0.12.0 ord-1..prg-3: an order of the Session (an action now, or a program), and the programs in course */
  | { type: 'order.issue'; order: OrderDraft }
  | { type: 'program.pause'; program: string; pause: boolean }
  | { type: 'program.end'; program: string }
  /** spec 0.13.0 imi-1/imi-2: the immigration preference, and a focus province on or off */
  | { type: 'immigration.prefer'; prefer: 'open' | 'list'; from?: StateId[] }
  /** a focus region (or the region of a province) */
  | { type: 'immigration.focus'; region?: string; province?: ProvinceId; on: boolean }
  /** spec 0.15.0 pur-2: the purpose of a focus region */
  | { type: 'immigration.purpose'; region: string; purpose: ImmigrationPurpose }
  | { type: 'diplo'; action: DiploActionKind; target: StateId; params?: Record<string, unknown> }
  /** price: a counter-offer to a purchase proposal (spec 0.5.0 dip-4) */
  | { type: 'diplo.reply'; messageId: string; accept: boolean; price?: number }
  /** defy: a vassal acts alone and pays for it (spec 0.5.0 vas-2) */
  | { type: 'war.declare'; target: StateId; cb?: string; goal: WarGoal; defy?: boolean; /** spec 0.15.0 ali-2: partners to call at once */ call?: StateId[] }
  /** spec 0.15.0 ali-2: call a treaty partner into a war the player fights */
  | { type: 'war.call'; war: WarId; ally: StateId }
  /** docs/11 § 5.3: demand with a deadline; war only if nobody yields */
  | { type: 'play.start'; target: StateId; goal: WarGoal; defy?: boolean }
  | { type: 'play.withdraw'; playId: string }
  | { type: 'interest.declare'; region: string }
  | { type: 'interest.withdraw'; region: string }
  /** change the autonomy of one of the player's dependencies (docs/11 § 7.7) */
  | { type: 'dependency.autonomy'; subject: StateId; level: AutonomyLevel }
  | { type: 'research.choose'; branch: TechBranch; tech: string | null }
  | { type: 'capital.move'; province: ProvinceId }
  | { type: 'decision.take'; decision: StateDecision }
  /** spec 0.18.0 tea-5: troops (thousands, absolute or a change) and posture in one theater */
  | { type: 'war.troops'; warId: WarId; theater: string; delta?: number; troops?: number; posture?: TheaterPosture }
  /** spec 0.18.0 mar-1/mar-3: ships and mission in one sea zone (or strait) */
  | { type: 'war.ships'; zone: string; delta?: number; ships?: number; mission?: SeaMission }
  /** spec 0.18.0 tea-4: ask for the command of a theater, give one's troops to its commander, or take them back */
  | { type: 'war.command'; warId: WarId; theater: string; op: 'ask' | 'give' | 'keep' }
  /** spec 0.18.0 pla-2/com-3: approve the plan in force, or adopt the Commission's plan */
  | { type: 'war.plan'; op: 'approve' } | { type: 'war.plan'; op: 'adopt'; orders: WarOrders; ops?: WarPlan['ops'] }
  | { type: 'war.mobilize'; mobilize: boolean }
  /** spec 0.18.0 paz-5..paz-9: peace with one enemy (and its dependencies). `terms`: what it cedes; `give`: what the
   *  proposer cedes; `asks`: the allies whose asks are included. A side leader signs for its side; a member makes a
   *  separate peace. */
  | { type: 'peace.propose'; warId: WarId; enemy?: StateId; terms: PeaceTerm[]; give?: PeaceTerm[]; asks?: StateId[]; /** spec 0.10.0 gue-7: the disposition earned in the peace audience (clamped to ±5 by the engine) */ shift?: number }
  /** spec 0.18.0 paz-13: the general peace — the side leader proposes to every enemy bloc at once, each with its own
   *  terms; it is signed only when every one accepts, and the war ends */
  | { type: 'peace.general'; warId: WarId; deals: { enemy: StateId; terms: PeaceTerm[]; give?: PeaceTerm[] }[]; asks?: StateId[] }
  /** spec 0.19.1 lid-2: the side leader hands the leadership (and the general peace) to an ally on its side */
  | { type: 'war.leader'; warId: WarId; to: StateId }
  /** spec 0.19.3 gen-3: put a general at the head of one's men in a theater (null: leave it to the War minister) */
  | { type: 'war.general'; warId: WarId; theater: string; general: string | null }
  | { type: 'nation.form'; nation: NationId }
  | { type: 'ambition.set'; ambition: Ambition }
  | { type: 'ambition.abandon'; id: AmbitionId }
  | { type: 'settings.set'; settings: Partial<Settings> }
  | { type: 'movement.repress'; movement: MovementId }
  | {
      type: 'audience.apply';
      target: StateId;
      topic: DiploActionKind;
      delta: number;
      argumentTags: string[];
      promise?: { summary: string; condition?: ConditionExpr };
      mood?: string;
      characterId?: CharacterId;
      memory?: MemoryNoteInput[];
      /** topic parameters (province and price for a purchase, ransom for independence) */
      params?: Record<string, unknown>;
      /** close the deal now: the engine executes the topic if S ≥ T after the session (and the concessions) */
      conclude?: boolean;
      /** what the player gives in exchange (the interlocutor's asks); applied only if the deal is concluded */
      concessions?: Concession[];
      /** spec 0.7.0 cmp-4: the commitments the deal carries (written by the LLM, validated by the engine), made only if
       * the deal is concluded; `bound` says who promises: the player ("player") or the other side ("them") */
      commitments?: { bound: 'player' | 'them'; text: string; clauses: CommitmentClause[]; months?: number }[];
    }
  | { type: 'congress.propose'; congressId: string; proposal: { description: string; effects: EffectExpr[] } }
  | { type: 'congress.vote'; congressId: string; proposalId: string; vote: 'yes' | 'no' | 'abstain' }
  | { type: 'congress.withdraw'; congressId: string }
  | { type: 'congress.request'; warId?: string; subject?: StateId }
  | { type: 'concert.convene'; area: string }
  | { type: 'war.join'; war: string; side: 'att' | 'def' }
  | { type: 'debt.repay'; amount: number }
  | { type: 'debt.borrow'; amount: number }
  | { type: 'debt.renegotiate'; option: 'extend' | 'commission' }
  | { type: 'congress.lobby'; congressId: string; proposalId: string; target: StateId; offer: 'favor' | 'subsidy'; vote?: 'yes' | 'no' }
  | { type: 'director.proposal'; proposal: unknown; requestId: string }
  | { type: 'colony.claim'; colony: ColonyId }
  | { type: 'colony.establish'; province: ProvinceId }
  | { type: 'colony.abandon'; province: ProvinceId }
  | { type: 'chronicle.prose'; year: number; prose: string; memory?: MemoryNoteInput[] }
  | { type: 'director.retcon'; requestId: string; narration: string; proposal?: unknown }
  /** spec 0.6.0 blk-12: the Director's yearly agendas for the AI blocs */
  | { type: 'director.blocs'; requestId: string; response: unknown }
  | {
      type: 'intervention.apply';
      requestId: string;
      /** decree: editor operations, it happens now · nudge: Director-capped effects, the world decides */
      mode: 'decree' | 'nudge';
      request: string;
      narration: string;
      ops: EditorOp[];
      effects: unknown[];
      /** consequences the player confirmed one by one (Director event specs) */
      consequences: unknown[];
      memory?: MemoryNoteInput[];
      /** spec 0.15.0 cro-5: a Crônica proposal — the engine applies its price with it */
      priced?: boolean;
    }
  | { type: 'memory.note'; notes: MemoryNoteInput[]; source?: MemorySource; pinned?: boolean }
  | { type: 'memory.forget'; id: string }
  /** spec 0.12.0 ia-5: why the AI did not answer (timeout by default) */
  | { type: 'llm.timeout'; requestId: string; reason?: LlmFallbackReason }
  | { type: 'llm.available'; on: boolean }
  | { type: 'noop' }
  /** spec 0.5.0 war-4 / dip-11: the target of a demand yields now (`partial`: offers an indemnity instead) */
  | { type: 'play.concede'; playId: string; partial?: boolean }
  /** spec 0.5.0 war-6: enter someone else's war where the player has an interest (in a civil war, 'att' backs the rising) */
  | { type: 'war.intervene'; war: WarId; side: 'att' | 'def' }
  /** spec 0.5.0 usr-2: the loser offers concessions (its own provinces, indemnity, humiliation, the enemy's debt) */
  | { type: 'peace.offer'; warId: WarId; terms: PeaceTerm[]; mode?: 'coalition' | 'separate' }
  /** spec 0.5.0 war-5: the government negotiates with the rebels */
  | { type: 'civil.talks'; warId: WarId; option: 'concede' | 'amnesty' | 'independence' }
  /** spec 0.5.0 eco-5: cancel works in progress, part of what is still to spend comes back */
  | { type: 'invest.cancel'; id: string }
  // spec 0.5.0 § 4 (internal politics)
  /** recognize a minority culture (pol-1) */
  | { type: 'culture.accept'; culture: CultureId }
  /** regime decisions outside the constitution's ladder (pol-2) */
  | { type: 'regime.decide'; decision: RegimeDecision; target?: Government }
  /** the court: ruling ideology (pol-3), head of government, heir, abdication (pol-9) */
  | { type: 'court.ideology'; ideology: Ideology }
  | { type: 'court.appoint'; character?: CharacterId }
  | { type: 'court.heir'; character: CharacterId }
  /** spec 0.16.0 est-2: a public agenda action of the ruler (one per quarter) */
  | { type: 'court.agenda'; action: string; region?: string }
  /** spec 0.16.0 fam-3: choose the match for a child (the marriage is then negotiated with that house) */
  | { type: 'court.match'; ours: CharacterId; theirs: CharacterId }
  /** spec 0.16.0 jor-5: the chronicler's text for a yearly edition */
  | { type: 'press.text'; year: number; text: PressText }
  /** spec 0.16.0 pet-1: answer a petition */
  | { type: 'petition.answer'; petition: string; answer: 'grant' | 'receive' | 'chamber' | 'file' }
  /** spec 0.16.0 vid-2 / let-2: the chronicler's chapters and letters of the year */
  | { type: 'lives.text'; year: number; entries: { life: string; text: string; letter?: string }[] }
  /** spec 0.16.0 cen-2: the chronicler's text for a scene */
  | { type: 'scene.text'; id: string; title: string; text: string }
  | { type: 'court.abdicate' }
  /** lift the repression of a group early (pol-12) */
  | { type: 'politics.unrepress'; group: string }
  /** evt-11: an impossible milestone — skip it (prestige cost) or have the Director's template rewrite it */
  | { type: 'ambition.milestone'; ambition: AmbitionId; milestone: string; op: 'skip' | 'rewrite' }
  /** con-1: put an engine-built proposal template on the congress table */
  | { type: 'congress.template'; congressId: string; template: string }
  /** name the bloc the player leads (`treatyId`: a bloc id, or the treaty of a league or confederation) */
  | { type: 'bloc.rename'; treatyId: string; name: string }
  /** spec 0.6.0: found a pact, invite, leave, expel, dissolve */
  | { type: 'bloc.found'; identity: PactIdentity; name: string; invites: StateId[] }
  | { type: 'bloc.invite'; bloc: string; target: StateId }
  | { type: 'bloc.leave'; bloc: string }
  | { type: 'bloc.expel'; bloc: string; target: StateId }
  | { type: 'bloc.dissolve'; bloc: string }
  /** spec 0.6.0 blk-10: grant a people of the realm a state of its own, on a rung, for a tribute */
  | { type: 'empire.release'; nation: string; rung: 'sphere' | AutonomyLevel; tribute: number }
  /** spec 0.5.0 bug-6: take back a proposal the player tabled */
  | { type: 'congress.unpropose'; congressId: string; proposalId: string }
  /** spec 0.5.0 con-11: a garrison on a colony beyond the map (monthly cost, unrest falls), or its sale to a power */
  | { type: 'colony.garrison'; colony: ColonyId; on: boolean }
  | { type: 'colony.sell'; colony: ColonyId; to: StateId }
  /** after losing the state (exile or annexation), take another throne (spec 0.5.0 ui-8) */
  | { type: 'player.switch'; state: StateId };

/** spec 0.5.0 pol-2 */
export type RegimeDecision = 'proclaim_republic' | 'self_coup' | 'restore_constitution';

export type PeaceTerm =
  | { kind: 'province'; province: ProvinceId; to: StateId }
  | { kind: 'liberate'; nation: NationId }
  | { kind: 'release'; state: StateId }
  | { kind: 'vassalize' }
  | { kind: 'humiliate' }
  /** spec 0.18.0 paz-4: years of the loser's income (default 1) */
  | { kind: 'indemnity'; years?: number }
  | { kind: 'debt_transfer' }
  | { kind: 'reform'; reform: ReformId }
  | { kind: 'white_peace' }
  /** total annexation of one enemy state (settings.totalAnnexation) */
  | { kind: 'annex'; state: StateId }
  /** spec 0.6.2 cgr-3: the congress ruling the loser refused, now imposed */
  | { kind: 'enforce'; congress: string }
  /** spec 0.6.3: the regime a coup or revolution deposed comes back (a counter-revolution war) */
  | { kind: 'restore'; state: StateId }
  /** spec 0.10.0 gue-4: terms that limit the loser for 10, 15 or 20 years */
  | { kind: 'limit_army'; share: 0.25 | 0.5; years: 10 | 15 | 20 }
  | { kind: 'limit_navy'; years: 10 | 15 | 20 }
  | { kind: 'demilitarize'; years: 10 | 15 | 20 }
  | { kind: 'reparations'; pct: number; years: 10 | 15 | 20 }
  /** spec 0.10.0 col-1: an unequal treaty on a state not westernized */
  | { kind: 'unequal'; ports: number; extraterritoriality?: boolean; tariffCap?: boolean; indemnity?: boolean };

export type EditorOp =
  | { op: 'transfer_province'; province: ProvinceId; to: StateId; controller?: StateId }
  /** a whole region (subregion id or name) in one operation; only the provinces `from` owns when given */
  | { op: 'transfer_region'; region: string; to: StateId; from?: StateId }
  /** money from one treasury to another (a price, an indemnity) */
  | { op: 'payment'; from: StateId; to: StateId; amount: number }
  | { op: 'state_religion'; state: StateId; religion: ReligionId }
  | { op: 'province_religion'; province: ProvinceId; religion: ReligionId; share: number }
  | { op: 'province_culture'; province: ProvinceId; culture: CultureId; share: number }
  | { op: 'government'; state: StateId; government: Government }
  | { op: 'ideology'; state: StateId; ideology: Ideology }
  | { op: 'set_ruler'; state: StateId; character?: CharacterId; name?: string; traits?: TraitId[] }
  | { op: 'create_state'; id: StateId; name: string; color: string; provinces: ProvinceId[]; culture: CultureId; religion: ReligionId; government: Government; rulerName: string }
  | { op: 'dissolve_state'; state: StateId; to: StateId }
  | { op: 'treaty_add'; type: TreatyType; members: StateId[]; name?: string }
  /** name (or rename) a treaty or bloc */
  | { op: 'treaty_rename'; id: string; name: string }
  | { op: 'treaty_remove'; id: string }
  /** spec 0.5.0 bug-3: a member leaves a multilateral treaty; the overlord bond ends; relations set */
  | { op: 'treaty_leave'; id: string; state: StateId }
  | { op: 'independence'; state: StateId }
  | { op: 'relations'; a: StateId; b: StateId; value: number }
  /** spec 0.6.0 blk-13: every move of the bloc system ("bloc" is the bloc id, the treaty id behind it, or its name) */
  | { op: 'bloc_create'; kind: BlocKind; identity?: PactIdentity; leader: StateId; members: StateId[]; name: string }
  // spec 0.7.0 cmp-4: commitments by the Intervention
  | { op: 'commitment_add'; bound: StateId; party: StateId; text: string; clauses: CommitmentClause[]; months?: number }
  | { op: 'commitment_remove'; id: string }
  | { op: 'bloc_dissolve'; bloc: string }
  | { op: 'bloc_join'; bloc: string; state: StateId; rung?: BlocRung }
  | { op: 'bloc_leave'; bloc: string; state: StateId }
  | { op: 'bloc_rename'; bloc: string; name: string }
  | { op: 'bloc_leader'; bloc: string; state: StateId }
  | { op: 'bloc_rung'; bloc: string; state: StateId; rung: BlocRung }
  | { op: 'bloc_cohesion'; bloc: string; value: number }
  | { op: 'bloc_agenda'; bloc: string; stance: BlocStance; targets?: StateId[]; rivals?: StateId[]; why: string }
  | { op: 'release_dominion'; nation: string; from: StateId; rung: BlocRung; tribute?: number }
  | { op: 'numbers'; state: StateId; field: EditorNumberField; value: number }
  | { op: 'kill_character'; character: CharacterId }
  | { op: 'character_trait'; character: CharacterId; trait: TraitId; add: boolean }
  | { op: 'force_peace'; war: WarId }
  | { op: 'concert_cohesion'; area: string; value: number }
  | { op: 'force_event'; eventId: string; target?: StateId }
  | { op: 'advance_era'; area?: TechArea }
  | { op: 'reform'; state: StateId; reform: ReformId; level: number }
  | { op: 'movement_strength'; movement: MovementId; strength: number }
  | { op: 'movement_create'; state: StateId; kind: MovementKind; goal: MovementGoal; culture?: CultureId; strength: number }
  // internal politics (docs/03 § 3.7.8): the Intervention has full power over laws, groups, parties and votes
  | { op: 'law'; state: StateId; law: LawId; level: number }
  | { op: 'group_set'; state: StateId; group: string; name?: string; clout?: number; approval?: number; ideals?: Partial<Record<LawId, number>>; banned?: boolean; declining?: boolean; leaderName?: string }
  | { op: 'group_create'; state: StateId; type: GroupType; name: string; clout: number; approval?: number; ideals?: Partial<Record<LawId, number>>; leaderName?: string }
  | { op: 'group_remove'; state: StateId; group: string }
  | { op: 'party_set'; state: StateId; party: string; name?: string; short?: string; ideology?: Ideology; color?: string; base?: Partial<Record<GroupType, number>>; trust?: number; banned?: boolean; leaderName?: string }
  | { op: 'party_create'; state: StateId; name: string; short?: string; ideology: Ideology; base: Partial<Record<GroupType, number>>; color?: string; leaderName?: string; seats?: number }
  | { op: 'party_remove'; state: StateId; party: string }
  | { op: 'state_identity'; state: StateId; name?: string; shortName?: string; flag?: string }
  | { op: 'seats'; state: StateId; seats: Record<string, number> }
  | { op: 'cabinet'; state: StateId; parties: string[] }
  | { op: 'election'; state: StateId }
  /** spec 0.11.0: open a bill (a law step or a free bill), move a voter's target, or end a debate (dropped, or voted now) */
  | { op: 'bill_open'; state: StateId; law?: LawId; dir?: 1 | -1; draft?: BillDraft; government?: boolean }
  | { op: 'bill_sway'; state: StateId; bill: string; voter: string; value: number }
  | { op: 'bill_close'; state: StateId; bill: string; vote?: boolean }
  | { op: 'demand'; state: StateId; by?: string; law?: LawId; dir?: 1 | -1; months?: number }
  | { op: 'pledge'; state: StateId; by: string; law: LawId | 'war'; dir: 1 | -1; months: number };
export type EditorNumberField =
  | 'treasury'
  | 'debt'
  | 'stability'
  | 'legitimacy'
  | 'prestige'
  | 'infamy'
  | 'armySize'
  | 'armyQuality'
  | 'navyShips'
  | 'techIndustry'
  | 'techMilitary'
  | 'techNaval'
  | 'techAdmin';

// LLM requests emitted by the engine ---------------------------------------
export interface LlmRequest {
  id: string;
  fn: 'director.propose' | 'director.compile' | 'director.retcon' | 'director.advisor' | 'director.blocs' | 'cabinet.minutes' | 'chronicle.chapter' | 'routine.headlines' | 'routine.eventText' | 'press.edition' | 'lives.chapter' | 'scene.text';
  turn: number;
  payload: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// GameState
// ---------------------------------------------------------------------------
export interface GameMeta {
  seed: string;
  date: GameDate;
  turn: number;
  version: number;
  playerState: StateId | MovementId;
  scenario: string;
  /** observer mode: no human player (autorun) */
  observer?: boolean;
  nextUid: number;
  /** settings at creation, for replay */
  createSettings?: Partial<Settings>;
  /** heuristic player: the AI also takes decisions for the player state (autorun A8) */
  autopilot?: boolean;
  /** player state at creation (the id may change after forming a nation) */
  log0Player?: StateId;
  gameName?: string;
}

export interface Stats {
  wars: number;
  revolutions: number;
  revolutionWaves: number;
  regimeChanges: number;
  unifications: number;
  dissolutions: number;
  congresses: number;
  congressesSucceeded: number;
  /** wars ended by a congress's peace */
  congressPeace?: number;
  /** congresses convened to mediate a war */
  mediations?: number;
  bankruptcies: number;
  provincesChangedOwner: string[]; // province ids that changed owner at least once
  /** every change of owner (spec 0.10.0: the interest levels follow the map) */
  transfers?: number;
  revolutionsByYear: Record<string, StateId[]>;
  /** revolt outbreaks per year (successful or not) — revolutionary waves */
  revoltsByYear?: Record<string, StateId[]>;
  /** diplomatic plays started and those that ended without war (docs/11 W-A4) */
  plays?: number;
  playsPeaceful?: number;
  /** offensive plays/wars against states in a sphere vs. free minors/secondaries, and the months each kind existed (W-A8) */
  attacksOnProtected?: number;
  attacksOnFree?: number;
  monthsProtected?: number;
  monthsFree?: number;
  /** conquests outside the conqueror's regions of interest (W-A2) */
  outOfInterestConquests?: number;
  /** internal politics (docs/03 § 3.7) */
  partiesFounded?: number;
  partiesDissolved?: number;
  /** spec 0.17.0 par-4: splits and mergers of parties */
  partySplits?: number;
  /** ran-2/ran-4: the groups' actions, pronunciamentos and jacqueries */
  groupActions?: number;
  pronunciamentos?: number;
  jacqueries?: number;
  /** spec 0.17.0 Parte D: motions of no confidence, attempts, ministers' scandals; the player's internal events (evi-7) */
  motions?: number;
  /** ai-2: parties the AI banned */
  aiBans?: number;
  attempts?: number;
  ministerScandals?: number;
  internalEvents?: number;
  partyMergers?: number;
  /** par-5: the government's bills that fell in the chamber, and those voted */
  govBillsFailed?: number;
  govBillsVoted?: number;
  coups?: number;
  decrees?: number;
  /** spec 0.11.0: bills opened and bills that became law */
  billsOpened?: number;
  billsPassed?: number;
  /** every law that moved a level, by any road (the autorun's measure of reform) */
  lawChanges?: number;
  partiesBanned?: number;
  /** spec 0.5.0 § 4 (pol-8): vetoes the AI met on its own bills, its decrees, and coups born of conspiracies */
  aiVetoes?: number;
  aiDecrees?: number;
  conspiracyCoups?: number;
}

// ---------------------------------------------------------------------------
// Campaign memory: durable narrative facts the LLM cannot keep between stateless calls.
// Written by validated LLM outputs (Director, audiences, chronicle) or by the player; the engine
// owns it, caps it, and renders the relevant slice into every prompt (docs/DECISIONS.md).
// ---------------------------------------------------------------------------
export type MemorySource = 'director' | 'audience' | 'chronicle' | 'player' | 'engine';
export interface MemoryNote {
  id: string;
  /** 'world' | 'thread' | 'state:<id>' | 'character:<id>' */
  scope: string;
  text: string;
  turn: number;
  date: GameDate;
  source: MemorySource;
  /** pinned notes are never evicted by the per-scope cap */
  pinned?: boolean;
}
export interface MemoryNoteInput {
  scope: string;
  text: string;
}

/** spec 0.16.0 vid-1: a common life the player follows */
export type LifeRole = 'poor' | 'middle' | 'outsider';
export interface LifeEvent {
  year: number;
  key: string;
  /** pt-BR */
  text: string;
}
export interface CommonLife {
  id: string;
  role: LifeRole;
  name: string;
  sex: 'm' | 'f';
  born: GameDate;
  province: ProvinceId;
  /** the country the life is told from (the player's), and where the person lives now */
  home: StateId;
  state: StateId;
  culture: CultureId;
  religion: ReligionId;
  /** occupation key (lives.json) and its pt-BR label */
  job: string;
  jobPt: string;
  dress: string;
  status: 'alive' | 'conscripted' | 'abroad' | 'dead' | 'gone';
  /** −2 (miserable) .. 2 (comfortable) */
  wealth: number;
  literate: boolean;
  married: boolean;
  children: number;
  /** an immigrant: the country of origin */
  from?: StateId;
  events: LifeEvent[];
  /** the chronicler's chapter of each year, and the letter home */
  chapters?: { year: number; text: string }[];
  letters?: { year: number; to: string; text: string }[];
  successorOf?: string;
  ended?: number;
}
/** spec 0.16.0 pet-1: a petition to the government */
export type PetitionAsk =
  | { kind: 'relief'; region: string }
  | { kind: 'law'; law: LawId; dir: 1 | -1 }
  | { kind: 'troops'; region: string }
  | { kind: 'unrepress'; group: string }
  | { kind: 'culture'; culture: CultureId; region: string };
export interface Petition {
  id: string;
  turn: number;
  until: number;
  from: { kind: 'group' | 'region'; id: string; name: string };
  group?: string;
  region?: string;
  ask: PetitionAsk;
  title: string;
  signatures: number;
  why: { text: string; num: string }[];
  status: 'open' | 'granted' | 'received' | 'chamber' | 'filed' | 'expired';
  answered?: number;
  /** the chronicler's petition text, if any */
  text?: string;
}
/** spec 0.16.0 let-1: a letter that travels (an emigrant writing home, a life writing to family) */
export interface Letter {
  id: string;
  year: number;
  kind: 'emigrant' | 'life';
  from: string;
  to: string;
  /** +1 good news (pulls people), −1 bad */
  tone: 1 | -1;
  flow?: { dest: StateId; src: StateId };
  text?: string;
}

/** spec 0.16.0 cen-1: an illustrated scene of a great moment of the player */
export interface Scene {
  id: string;
  turn: number;
  kind: 'war' | 'peace' | 'revolution' | 'coronation' | 'wedding' | 'funeral' | 'unification' | 'railway' | 'epidemic';
  /** the engraving theme (cen-3) */
  theme: string;
  title: string;
  where: string;
  date: string;
  facts: string[];
  text?: string;
  fallback?: boolean;
}

export interface GameState {
  meta: GameMeta;
  /** spec 0.16.0 vid-1..vid-3: the three common lives of the player's country (and the ended ones) */
  lives?: CommonLife[];
  /** spec 0.16.0 pet-1: the petitions to the player's government */
  petitions?: Petition[];
  /** spec 0.16.0 let-1: letters of the year (the player's) and the chain-migration factor by "dest|src" */
  letters?: Letter[];
  chain?: Record<string, number>;
  /** spec 0.16.0 cen-1: the scenes of the player, newest last (at most one a month) */
  scenes?: Scene[];
  /** spec 0.10.0 pib-7: the world market — prices, the 1840 normalization of demand, the yearly prices */
  markets?: { prices: Record<string, number>; norm?: Record<string, number>; worldPerHead?: number; history?: { year: number; prices: Record<string, number> }[] };
  /** spec 0.10.0 con-1: the interest levels, computed in January and when the map changes (epoch: year and transfers) */
  /** spec 0.10.0 rnk-1: January's largest value of each ranking category (a state born during the year is graded
   *  against them) */
  rankTops?: Record<string, number>;
  /** spec 0.20.0 bal-1/bal-2: the player's decisions and the causes of the period's changes */
  review?: ReviewState;
  /** spec 0.20.0 bal-5: the reviews of the past periods, newest last */
  reviews?: Review[];
  interestCache?: { epoch: string; levels: Record<StateId, Record<string, { points: number; parts: Record<string, number> }>>; dirty?: StateId[] };
  /** campaign memory (save v2+) */
  memory: { notes: MemoryNote[]; seq: number };
  settings: Settings;
  provinces: Record<ProvinceId, Province>;
  states: Record<StateId, State>;
  characters: Record<CharacterId, Character>;
  movements: Record<MovementId, Movement>;
  /** spec 0.7.0 aut-1/aut-2: the player's standing orders and the automatic budget's log */
  automation?: Automation;
  diplomacy: DiplomacyState;
  wars: Record<WarId, War>;
  exterior: ExteriorState;
  ambitions: { player: Ambition[]; ai: Record<StateId, Ambition> };
  director: DirectorState;
  chronicle: ChronicleEntry[];
  pendingEvents: PendingEvent[];
  log: ActionLogEntry[];
  /** scripted events that already fired (once:true) */
  firedEvents: Record<string, number>;
  /** world-level flags (e.g. crisis cycles) */
  worldFlags: Record<string, true | number | string>;
  stats: Stats;
  /** audiences: used argument tags per "PLAYER:STATE" and per-topic yearly delta */
  audiences: {
    used: Record<string, string[]>;
    yearlyDelta: Record<string, number>;
    lastTurn: Record<StateId, number>;
    sOffsets: Record<string, number>;
  };
}

// ---------------------------------------------------------------------------
// World facts for LLM tools (audiences): who holds what, today. Shipped with the request, never put in the
// prompt: the model reads it only through tool calls (consultar_estado / consultar_provincia).
// ---------------------------------------------------------------------------
export interface WorldFactsState {
  id: StateId;
  name: string;
  tier: string;
  government: string;
  ruler?: string;
  capital?: string;
  provinces: number;
  overlord?: StateId;
  autonomy?: string;
  sphereOf?: StateId;
  allies: StateId[];
  atWarWith: StateId[];
  formedNation?: string;
  /** spec 0.9.0 pop-9: thousands; the player's emigrants it took in over the last 20 years (thousands) */
  population?: number;
  fromPlayer?: number;
  /** 0.17.5: common names the player uses ("China" for the Qing empire) */
  aka?: string[];
}
export interface WorldFacts {
  date: string;
  states: WorldFactsState[];
  /** [id, name, modern name, owner, controller (if occupied), culture, population (thousands), poverty 0..100] */
  provinces: [string, string, string, StateId, StateId | '', string, number?, number?][];
  /** states that no longer exist: id → name */
  gone: Record<StateId, string>;
}

// ---------------------------------------------------------------------------
// spec 0.20.0 — Balanço do ano: decisions with an author, the causes of the numbers, the review of a period
// ---------------------------------------------------------------------------
export type DecisionArea = 'law' | 'diplo' | 'war' | 'eco' | 'army' | 'event';
/** who decided: the player, a minister within the portfolio's autonomy, the War Commission, the automation (works,
 *  budget, standing orders, an event's deadline) or a program of the Administration */
export type DecisionWho = 'player' | 'cabinet' | 'commission' | 'auto' | 'program';
export interface Decision {
  id: number;
  turn: number;
  area: DecisionArea;
  who: DecisionWho;
  /** the minister, the program, the standing order (pt-BR) */
  by?: string;
  /** the portfolio of a minister's decision */
  ministry?: string;
  /** pt-BR, built by the engine */
  title: string;
  /** the action type, when it came from one */
  action?: string;
  /** what the game showed before the decision: metric → expected change */
  preview?: Record<string, number>;
  /** the lasting thing it made: "inv:<id>", "war:<id>", "law:<law>" */
  ref?: string;
  /** bal-2: what it moved in the targets the numbers drift to ("stability:leis" → points) */
  impulse?: Record<string, number>;
}
/** the period being recorded: the numbers at its start and every change by cause (key → metric → amount) */
export interface ReviewLedger {
  from: number;
  start: Record<string, number>;
  causes: Record<string, Record<string, number>>;
  /** the decisions' changes month by month (key → metric → amount per month of the period) */
  months: Record<string, Record<string, number[]>>;
  /** the targets the numbers drift to: their parts at the start and now (metric → part → value) */
  parts0: Record<string, Record<string, number>>;
  parts1: Record<string, Record<string, number>>;
  /** pt-BR names of the keys that are not decisions */
  labels: Record<string, string>;
  /** the ranks at the start of the period (the January ones) */
  ranks0?: Record<string, number>;
}
export interface ReviewState {
  seq: number;
  decisions: Decision[];
  ledger?: ReviewLedger;
  /** the finished works' monthly yield, claimed from the taxes (bal-2), and how much each has paid back */
  yields?: { decision: number; gain: number; until: number; paid?: number }[];
}
export type Verdict = 'paid' | 'costly' | 'yielding' | 'early' | 'none';
export interface ReviewDecision {
  id: number;
  turn: number;
  area: DecisionArea;
  who: DecisionWho;
  by?: string;
  ministry?: string;
  title: string;
  /** metric → change in the period */
  fx: Record<string, number>;
  /** the main metric month by month (cumulative) */
  curve?: { metric: string; points: number[] };
  preview?: Record<string, number>;
  verdict: Verdict;
  why: string;
  /** made in an earlier period */
  old?: boolean;
}
export interface ReviewCause {
  key: string;
  label: string;
  who: DecisionWho | 'world';
  value: number;
  decision?: number;
}
export interface ReviewRank {
  key: string;
  from?: number;
  to: number;
  noteFrom?: number;
  noteTo: number;
  causes: ReviewCause[];
  passed: StateId[];
  passedBy: StateId[];
}
export interface Review {
  /** "1855" or "1855-2" */
  id: string;
  year: number;
  half?: 1 | 2;
  from: number;
  to: number;
  state: StateId;
  top: { key: string; label: string; from: number; to: number }[];
  /** metric → causes, biggest first */
  numbers: Record<string, ReviewCause[]>;
  decisions: ReviewDecision[];
  world: { label: string; fx: Record<string, number> }[];
  /** share of the changes explained by decisions, 0..1 */
  explained: number;
  ranks: ReviewRank[];
  authors: { who: DecisionWho; by?: string; ministry?: string; decisions: number[]; fx: Record<string, number> }[];
  best?: number;
  worst?: number;
  hooks: string[];
  /** the names of the metrics this review mentions (pt-BR) */
  metrics: Record<string, string>;
  /** the opening sentence (the chronicler's, or the engine's) */
  verdict?: string;
  /** only the top numbers, the highlights and the sentence are kept */
  slim?: boolean;
}
